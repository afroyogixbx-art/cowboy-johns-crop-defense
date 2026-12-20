import { clampNum } from "./fpsTypes";
import type { FpsLookSettings } from "./fpsTypes";

export interface GamepadInputState {
  connected: boolean;
  name: string;
  altAxes: boolean;
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  shoot: boolean;
  aim: boolean;
  justA: boolean;
  justB: boolean;
  justX: boolean;
  justY: boolean;
  justLB: boolean;
  justRB: boolean;
  justR3: boolean;
  justStart: boolean;
  justView: boolean;
  justDpadUp: boolean;
  justDpadDown: boolean;
  justDpadLeft: boolean;
  justDpadRight: boolean;
  justDUp: boolean;
  justDDown: boolean;
  justDLeft: boolean;
  justDRight: boolean;
}

export interface VirtualGamepadOverride {
  axes?: number[];
  buttons?: Record<number, boolean | number>;
  name?: string;
}

export function applyStickCurve(rawX: number, rawY: number, deadzone: number): { x: number; y: number } {
  const dz = clampNum(deadzone, 0.04, 0.45);
  const mag = Math.hypot(rawX, rawY);
  if (mag <= dz) return { x: 0, y: 0 };
  const norm = clampNum((mag - dz) / (1 - dz), 0, 1);
  const curved = Math.pow(norm, 1.55);
  const scale = curved / mag;
  return { x: rawX * scale, y: rawY * scale };
}

export function smoothLookVelocity(prevVel: number, targetVel: number, smoothing: number, dt: number): number {
  const s = clampNum(smoothing, 0, 0.85);
  if (s <= 0.001) return targetVel;
  const tau = s * 0.21;
  const alpha = 1 - Math.exp(-Math.max(0.001, dt) / Math.max(0.004, tau));
  return prevVel + (targetVel - prevVel) * alpha;
}

export function computeLookTargetVel(
  lookX: number,
  lookY: number,
  settings: FpsLookSettings,
  aiming: boolean,
): { yawVel: number; pitchVel: number } {
  const aimMul = aiming ? 0.52 : 1.0;
  const baseYawRadPerSec = 2.65;
  const basePitchRadPerSec = 1.95;
  const ySign = settings.invertY ? 1 : -1;
  return {
    yawVel: -lookX * baseYawRadPerSec * settings.sensX * aimMul,
    pitchVel: lookY * ySign * basePitchRadPerSec * settings.sensY * aimMul,
  };
}

export class FpsGamepadPoller {
  private prevBtn: boolean[] = new Array(20).fill(false);
  private virtual: VirtualGamepadOverride | null = null;
  private seenActive = new Set<number>();

  setVirtual(v: VirtualGamepadOverride | null): void {
    this.virtual = v;
  }

  poll(deadzone: number): GamepadInputState {
    const out: GamepadInputState = {
      connected: false, name: "", altAxes: false,
      moveX: 0, moveY: 0, lookX: 0, lookY: 0,
      shoot: false, aim: false,
      justA: false, justB: false, justX: false, justY: false,
      justLB: false, justRB: false, justR3: false,
      justStart: false, justView: false,
      justDpadUp: false, justDpadDown: false, justDpadLeft: false, justDpadRight: false,
      justDUp: false, justDDown: false, justDLeft: false, justDRight: false,
    };

    let pad: Gamepad | null = null;
    if (!this.virtual && typeof navigator !== "undefined" && typeof navigator.getGamepads === "function") {
      try {
        const raw = navigator.getGamepads() || [];
        const live: Gamepad[] = [];
        for (let i = 0; i < raw.length; i++) {
          const g = raw[i];
          if (g && g.connected) live.push(g);
        }
        if (live.length > 0) {
          pad = live.find((g) => this.seenActive.has(g.index))
            ?? live.find((g) => g.mapping === "standard" && /xbox|xinput|controller|gamepad|wireless/i.test(g.id))
            ?? live.find((g) => g.mapping === "standard")
            ?? live[0];
        }
      } catch {
        pad = null;
      }
    }

    let axes: readonly number[] = [0, 0, 0, 0];
    const btnVal = (i: number): number => {
      if (this.virtual) {
        const b = this.virtual.buttons?.[i];
        return typeof b === "number" ? b : b ? 1 : 0;
      }
      if (!pad || !pad.buttons[i]) return 0;
      const b = pad.buttons[i];
      return typeof b.value === "number" ? b.value : b.pressed ? 1 : 0;
    };
    const btnPressed = (i: number): boolean => {
      if (this.virtual) return btnVal(i) > 0.5;
      if (!pad || !pad.buttons[i]) return false;
      const b = pad.buttons[i];
      return !!b && (b.pressed || (typeof b.value === "number" && b.value > 0.5));
    };

    if (this.virtual) {
      out.connected = true;
      out.name = this.virtual.name || "Xbox Wireless Controller (Virtual)";
      axes = this.virtual.axes ?? [0, 0, 0, 0];
    } else if (pad) {
      out.connected = true;
      out.name = pad.id || "Gamepad";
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
    if (pad && pad.mapping !== "standard" && axes.length >= 6) {
      const a2 = axes[2] ?? 0, a5 = axes[5] ?? 0;
      if (a2 < -0.7 || a5 < -0.7 || (axes.length >= 8 && Math.abs(axes[2]) > 0.85)) {
        out.altAxes = true;
        rx = axes[3] ?? 0;
        ry = axes[4] ?? 0;
      }
    }

    const move = applyStickCurve(lx, ly, deadzone);
    const look = applyStickCurve(rx, ry, deadzone);
    out.moveX = move.x;
    out.moveY = move.y;
    out.lookX = look.x;
    out.lookY = look.y;

    const ltAxis = out.altAxes ? ((axes[2] ?? -1) + 1) * 0.5 : 0;
    const rtAxis = out.altAxes ? ((axes[5] ?? -1) + 1) * 0.5 : 0;
    out.aim = btnVal(6) > 0.25 || ltAxis > 0.3;
    out.shoot = btnVal(7) > 0.25 || rtAxis > 0.3;

    const edge = (idx: number): boolean => {
      const now = btnPressed(idx);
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
    out.justR3 = edge(11);
    out.justDpadUp = edge(12);
    out.justDpadDown = edge(13);
    out.justDpadLeft = edge(14);
    out.justDpadRight = edge(15);

    if (out.altAxes && axes.length >= 8) {
      const hx = axes[6] ?? 0, hy = axes[7] ?? 0;
      const edgeHat = (slot: number, active: boolean): boolean => {
        const was = this.prevBtn[slot] ?? false;
        this.prevBtn[slot] = active;
        return active && !was;
      };
      if (edgeHat(16, hy < -0.5)) out.justDpadUp = true;
      if (edgeHat(17, hy > 0.5)) out.justDpadDown = true;
      if (edgeHat(18, hx < -0.5)) out.justDpadLeft = true;
      if (edgeHat(19, hx > 0.5)) out.justDpadRight = true;
    }

    out.justDUp = out.justDpadUp; out.justDDown = out.justDpadDown;
    out.justDLeft = out.justDpadLeft; out.justDRight = out.justDpadRight;
    return out;
  }
}
