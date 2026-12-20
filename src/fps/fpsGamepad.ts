import { clampNum } from "./fpsTypes";
import type { FpsLookSettings } from "./fpsTypes";

export interface GamepadInputState {
  connected: boolean;
  name: string;
  /** Browser mapping string ("standard" or ""). */
  mapping: string;
  /** True when a non-standard axis layout (right stick on axes 3/4) was detected. */
  altLayout: boolean;
  moveX: number;      // -1..1 (left stick X)
  moveY: number;      // -1..1 (left stick Y, -1 = forward)
  lookX: number;      // -1..1 (right stick X, curved & deadzoned)
  lookY: number;      // -1..1 (right stick Y, curved & deadzoned)
  rawLookX: number;   // -1..1 raw
  rawLookY: number;   // -1..1 raw
  shoot: boolean;     // RT
  aim: boolean;       // LT
  justA: boolean;     // A (confirm / place / start)
  justB: boolean;     // B (cancel / back)
  justX: boolean;     // X (build / interact)
  justY: boolean;     // Y (shop)
  justLB: boolean;    // LB (prev tower)
  justRB: boolean;    // RB (next tower)
  justStart: boolean; // Start (pause)
  justView: boolean;  // View/Back (start wave)
  justDUp: boolean;
  justDDown: boolean;
  justDLeft: boolean;
  justDRight: boolean;
}

export interface VirtualGamepadOverride {
  connected?: boolean;
  name?: string;
  axes?: number[]; // [lx, ly, rx, ry]
  buttons?: Record<number, boolean | number>;
}

/**
 * Radial deadzone + smooth nonlinear response curve so small right-stick
 * deflections give fine precision without clunky snapping.
 */
export function applyStickCurve(rawX: number, rawY: number, deadzone: number): { x: number; y: number } {
  const mag = Math.hypot(rawX, rawY);
  if (mag <= deadzone || mag < 1e-6) return { x: 0, y: 0 };
  const norm = clampNum((mag - deadzone) / Math.max(0.05, 1 - deadzone), 0, 1);
  // Smooth hybrid power curve: gentle near center, brisk at full tilt
  const curved = Math.pow(norm, 1.85);
  const scale = curved / mag;
  return { x: rawX * scale, y: rawY * scale };
}

/**
 * Frame-rate independent exponential smoothing for look velocity.
 * smoothing = 0 -> immediate; smoothing = 0.75 -> silky buffered motion.
 */
export function smoothLookVelocity(
  prevVel: number,
  targetVel: number,
  dt: number,
  smoothing: number,
): number {
  const s = clampNum(smoothing, 0, 0.85);
  if (s <= 0.001) return targetVel;
  // Cutoff rate decreases smoothly as smoothing increases
  const rate = 4 + (1 - s) * 28;
  const alpha = 1 - Math.exp(-Math.max(0, dt) * rate);
  return prevVel + (targetVel - prevVel) * alpha;
}

/** Compute target yaw/pitch angular velocities (rad/s) from curved right-stick input. */
export function computeLookTargetVel(
  lookX: number,
  lookY: number,
  settings: FpsLookSettings,
  aiming: boolean,
): { yawVel: number; pitchVel: number } {
  const BASE_YAW = 2.65;   // rad/s at sens 1.0 full stick
  const BASE_PITCH = 1.95; // rad/s at sens 1.0 full stick
  const aimMul = aiming ? 0.52 : 1.0;
  const ySign = settings.invertY ? 1 : -1;
  return {
    yawVel: -lookX * BASE_YAW * settings.sensX * aimMul,
    pitchVel: lookY * ySign * BASE_PITCH * settings.sensY * aimMul,
  };
}

export class FpsGamepadPoller {
  private prevBtn: boolean[] = new Array(20).fill(false);
  private virtual: VirtualGamepadOverride | null = null;
  /** Pads that have sent input since connecting (sticks/buttons seen active). */
  private seenActive = new Set<number>();
  private altLayoutPads = new Map<number, boolean>();
  private listenersBound = false;
  /** Index of the pad that fired gamepadconnected most recently (-1 = none). */
  private lastConnectedIndex = -1;

  private bindListeners(): void {
    if (this.listenersBound || typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    this.listenersBound = true;
    try {
      window.addEventListener("gamepadconnected", (ev: Event) => {
        const gp = (ev as GamepadEvent).gamepad;
        if (gp) this.lastConnectedIndex = gp.index;
      });
      window.addEventListener("gamepaddisconnected", (ev: Event) => {
        const gp = (ev as GamepadEvent).gamepad;
        if (gp) { this.seenActive.delete(gp.index); this.altLayoutPads.delete(gp.index); }
        if (gp && gp.index === this.lastConnectedIndex) this.lastConnectedIndex = -1;
      });
    } catch { /* ignore */ }
  }

  /** Pick the gamepad to use: prefer one that has been used, then the most recently connected. */
  private pickPad(): Gamepad | null {
    if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return null;
    let pads: (Gamepad | null)[] = [];
    try { pads = Array.from(navigator.getGamepads() || []); } catch { return null; }
    const live = pads.filter((g): g is Gamepad => !!g && g.connected !== false);
    if (live.length === 0) return null;
    const used = live.find((g) => this.seenActive.has(g.index));
    if (used) return used;
    const recent = live.find((g) => g.index === this.lastConnectedIndex);
    if (recent) return recent;
    const xbox = live.find((g) => /xbox|xinput|045e|microsoft/i.test(g.id || ""));
    return xbox ?? live[0];
  }

  setVirtual(v: VirtualGamepadOverride | null): void {
    this.virtual = v;
  }

  poll(deadzone: number): GamepadInputState {
    const out: GamepadInputState = {
      connected: false,
      name: "",
      mapping: "",
      altLayout: false,
      moveX: 0,
      moveY: 0,
      lookX: 0,
      lookY: 0,
      rawLookX: 0,
      rawLookY: 0,
      shoot: false,
      aim: false,
      justA: false,
      justB: false,
      justX: false,
      justY: false,
      justLB: false,
      justRB: false,
      justStart: false,
      justView: false,
      justDUp: false,
      justDDown: false,
      justDLeft: false,
      justDRight: false,
    };

    let axes: readonly number[] = [0, 0, 0, 0];
    this.bindListeners();
    const btnVal = (i: number): number => {
      if (this.virtual) {
        const b = this.virtual.buttons?.[i];
        return typeof b === "number" ? b : b ? 1 : 0;
      }
      if (!pad) return 0;
      const b = pad.buttons[i];
      if (!b) return 0;
      return typeof b.value === "number" ? b.value : b.pressed ? 1 : 0;
    };
    const btnPressed = (i: number): boolean => {
      if (this.virtual) return btnVal(i) > 0.5;
      if (!pad) return false;
      const b = pad.buttons[i];
      return !!b && (b.pressed || (typeof b.value === "number" && b.value > 0.5));
    };

    const pad: Gamepad | null = this.virtual ? null : this.pickPad();

    if (this.virtual && this.virtual.connected !== false) {
      out.connected = true;
      out.name = this.virtual.name ?? "Xbox Wireless Controller (Virtual)";
      axes = this.virtual.axes ?? [0, 0, 0, 0];
    } else if (pad) {
      out.connected = true;
      out.name = pad.id || "Xbox Controller";
      out.mapping = pad.mapping || "";
      axes = pad.axes;
      for (let i = 0; i < pad.buttons.length; i++) if (btnPressed(i)) { this.seenActive.add(pad.index); break; }
      for (let i = 0; i < axes.length; i++) if (Math.abs(axes[i]) > 0.5 && !(pad.mapping !== "standard" && axes.length >= 6 && (i === 2 || i === 5))) { this.seenActive.add(pad.index); break; }
    } else {
      this.prevBtn.fill(false);
      return out;
    }

    const lx = axes[0] ?? 0;
    const ly = axes[1] ?? 0;
    let rx = axes[2] ?? 0;
    let ry = axes[3] ?? 0;
    // Non-standard layouts (some Android / Linux drivers): axes 2 and 5 are the triggers,
    // which rest at -1 (or 0..1), and the right stick is on axes 3 and 4.
    if (pad && pad.mapping !== "standard" && axes.length >= 6) {
      const a2 = axes[2] ?? 0, a5 = axes[5] ?? 0;
      const trigRest = (v: number): boolean => v < -0.6 || v > 0.6;
      if (trigRest(a2) && trigRest(a5)) this.altLayoutPads.set(pad.index, true);
      if (this.altLayoutPads.get(pad.index)) {
        rx = axes[3] ?? 0;
        ry = axes[4] ?? 0;
        out.altLayout = true;
      }
    }

    const mv = applyStickCurve(lx, ly, Math.min(0.18, deadzone));
    out.moveX = mv.x;
    out.moveY = mv.y;

    out.rawLookX = rx;
    out.rawLookY = ry;
    const lk = applyStickCurve(rx, ry, deadzone);
    out.lookX = lk.x;
    out.lookY = lk.y;

    // Standard Xbox mapping:
    // 0: A, 1: B, 2: X, 3: Y, 4: LB, 5: RB, 6: LT, 7: RT, 8: View, 9: Menu/Start
    // 12: D-Up, 13: D-Down, 14: D-Left, 15: D-Right
    out.aim = btnVal(6) > 0.25;
    out.shoot = btnVal(7) > 0.25;

    const edge = (idx: number): boolean => {
      const now = btnVal(idx) > 0.5;
      const was = this.prevBtn[idx] ?? false;
      this.prevBtn[idx] = now;
      return now && !was;
    };

    out.justA = edge(0);
    out.justB = edge(1);
    out.justX = edge(2);
    out.justY = edge(3);
    out.justLB = edge(4);
    out.justRB = edge(5);
    out.justView = edge(8);
    out.justStart = edge(9);
    out.justDUp = edge(12);
    out.justDDown = edge(13);
    out.justDLeft = edge(14);
    out.justDRight = edge(15);

    // Non-standard pads may expose the D-pad as a hat on axes 6/7 (or 9/10) instead of buttons 12-15.
    if (pad && pad.mapping !== "standard" && pad.buttons.length < 16) {
      let hx = 0, hy = 0;
      if (axes.length >= 8) { hx = axes[6] ?? 0; hy = axes[7] ?? 0; }
      else if (axes.length >= 10) { hx = axes[9] ?? 0; hy = axes[10] ?? 0; }
      const hat = (slot: number, on: boolean): boolean => {
        const was = this.prevBtn[slot] ?? false;
        this.prevBtn[slot] = on;
        return on && !was;
      };
      out.justDLeft = hat(16, hx < -0.5) || out.justDLeft;
      out.justDRight = hat(17, hx > 0.5) || out.justDRight;
      out.justDUp = hat(18, hy < -0.5) || out.justDUp;
      out.justDDown = hat(19, hy > 0.5) || out.justDDown;
    }
    // Non-standard pads with triggers on axes 2/5: a trigger resting at -1 reads pushed as it rises toward +1.
    if (pad && out.altLayout && axes.length >= 6) {
      out.aim = out.aim || (axes[2] ?? -1) > -0.4;
      out.shoot = out.shoot || (axes[5] ?? -1) > -0.4;
    }
    return out;
  }
}
