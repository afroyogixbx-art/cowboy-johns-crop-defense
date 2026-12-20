import { clampNum } from "./fpsTypes";
import type { FpsLookSettings } from "./fpsTypes";

export interface GamepadInputState {
  connected: boolean;
  name: string;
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

  setVirtual(v: VirtualGamepadOverride | null): void {
    this.virtual = v;
  }

  poll(deadzone: number): GamepadInputState {
    const out: GamepadInputState = {
      connected: false,
      name: "",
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

    let pad: Gamepad | null = null;
    if (!this.virtual && typeof navigator !== "undefined" && typeof navigator.getGamepads === "function") {
      try {
        const pads = navigator.getGamepads();
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i]!.connected) { pad = pads[i]!; break; }
        }
      } catch { /* ignore */ }
    }

    if (this.virtual && this.virtual.connected !== false) {
      out.connected = true;
      out.name = this.virtual.name ?? "Xbox Wireless Controller (Virtual)";
      axes = this.virtual.axes ?? [0, 0, 0, 0];
    } else if (pad) {
      out.connected = true;
      out.name = pad.id || "Xbox Controller";
      axes = pad.axes;
    } else {
      this.prevBtn.fill(false);
      return out;
    }

    const lx = axes[0] ?? 0;
    const ly = axes[1] ?? 0;
    const rx = axes[2] ?? 0;
    const ry = axes[3] ?? 0;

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

    return out;
  }
}
