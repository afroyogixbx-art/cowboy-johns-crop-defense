import {
  clampNum,
  DEFAULT_GUN,
  FPS_STRAIN_PERKS,
  GUN_UPGRADES,
  normalizeGunState,
} from "./fpsTypes";
import type {
  FpsGunState,
  FpsLookSettings,
  FpsStrainPerks,
  GunUpgradeId,
} from "./fpsTypes";
import { computeLookTargetVel, smoothLookVelocity } from "./fpsGamepad";
import type { GamepadInputState } from "./fpsGamepad";

export const WORLD_SCALE = 20; // 20 sim px = 1 meter -> 50m x 40m farm
export const FIELD_W = 50;
export const FIELD_D = 40;
export const EYE_HEIGHT = 1.65;
export const PLANT_3D = { x: 958 / WORLD_SCALE, z: 408 / WORLD_SCALE };

export interface FpsTracer {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  color: string;
  t: number;
  max: number;
}

export interface FpsPlayer {
  x: number;
  z: number;
  yaw: number;          // rad; 0 = -Z (North), +PI/2 = -X (West)
  pitch: number;        // rad; -1.05..+1.15
  vx: number;
  vz: number;
  smoothYawVel: number;
  smoothPitchVel: number;
  bob: number;
  fireCd: number;
  recoil: number;
  muzzleT: number;
  hitMarkerT: number;
  hitCrit: boolean;
  aiming: boolean;
  overdriveT: number;
  shotsFired: number;
  shotsHit: number;
  killsByGun: number;
  flyerKillsByGun: number;
  groundKillsByGun: number;
}

export interface FpsBuildState {
  active: boolean;
  towerKind: string | null;
  previewX: number; // sim px
  previewY: number; // sim px
  valid: boolean;
  lookedTowerId: number | null;
}

export interface FpsState {
  player: FpsPlayer;
  gun: FpsGunState;
  build: FpsBuildState;
  tracers: FpsTracer[];
  /** Per-enemy FPS spawn origin & flight altitude (keyed by enemy.id). */
  enemyMeta: Map<number, { sx: number; sy: number; flyY: number; weavePhase: number; totalD: number }>;
  padConnected: boolean;
  padName: string;
  hintText: string;
  hintT: number;
}

export function createFpsState(gun?: Partial<FpsGunState>): FpsState {
  return {
    player: {
      x: 37.5,
      z: 20.4,
      yaw: Math.PI / 2, // facing West (-X) across South Field toward incoming pests
      pitch: -0.04,
      vx: 0,
      vz: 0,
      smoothYawVel: 0,
      smoothPitchVel: 0,
      bob: 0,
      fireCd: 0,
      recoil: 0,
      muzzleT: 0,
      hitMarkerT: 0,
      hitCrit: false,
      aiming: false,
      overdriveT: 0,
      shotsFired: 0,
      shotsHit: 0,
      killsByGun: 0,
      flyerKillsByGun: 0,
      groundKillsByGun: 0,
    },
    gun: normalizeGunState(gun ?? DEFAULT_GUN),
    build: {
      active: false,
      towerKind: null,
      previewX: 600,
      previewY: 400,
      valid: false,
      lookedTowerId: null,
    },
    tracers: [],
    enemyMeta: new Map(),
    padConnected: false,
    padName: "",
    hintText: "",
    hintT: 0,
  };
}

/** Combined FPS strain perks from primary strain + half of wave-10 mutation strain. */
export function getCombinedStrainPerks(
  strain: "sativa" | "indica" | "ruderalis" | null,
  mut: "sativa" | "indica" | "ruderalis" | null,
): FpsStrainPerks {
  const base: FpsStrainPerks = strain
    ? { ...FPS_STRAIN_PERKS[strain] }
    : { label: "Standard Farmhand", summary: "Pick a strain to boost your gear.", moveMul: 1, rofMul: 1, dmgMul: 1, critBonus: 0, towerDiscount: 0, calmSlow: 0, bonusLives: 0 };
  if (mut && mut !== strain) {
    const m = FPS_STRAIN_PERKS[mut];
    base.moveMul += (m.moveMul - 1) * 0.5;
    base.rofMul += (m.rofMul - 1) * 0.5;
    base.dmgMul += (m.dmgMul - 1) * 0.5;
    base.critBonus += m.critBonus * 0.5;
    base.towerDiscount = Math.min(0.25, base.towerDiscount + m.towerDiscount * 0.5);
    base.calmSlow = Math.max(base.calmSlow, m.calmSlow * 0.65);
  }
  return base;
}

export function gunDamage(gun: FpsGunState): number {
  return [10, 15, 22, 32, 46, 65][gun.damage] ?? 65;
}
export function gunArmorPierce(gun: FpsGunState): number {
  return gun.damage >= 5 ? 4 : gun.damage >= 4 ? 3 : gun.damage >= 3 ? 2 : 0;
}
export function gunRof(gun: FpsGunState): number {
  return [3.2, 4.2, 5.4, 6.8, 8.5, 10.5][gun.rof] ?? 10.5;
}
export function gunPellets(gun: FpsGunState): number {
  return gun.spread + 1;
}
export function gunSplashRadius(gun: FpsGunState): number {
  return [0, 1.8, 2.8, 4.0][gun.sap] ?? 4.0;
}
export function gunUpgradeCost(gun: FpsGunState, id: GunUpgradeId): number | null {
  const def = GUN_UPGRADES.find((u) => u.id === id);
  if (!def) return null;
  const lv = gun[id];
  return lv < def.costs.length ? def.costs[lv] : null;
}

export interface FpsSimEnemy {
  id: number;
  kind: string;
  x: number;
  y: number;
  r: number;
  hp: number;
  max: number;
  flying: boolean;
  camo: boolean;
  boss: boolean;
  armor: number;
  slow: number;
  slowT: number;
  calmT?: number;
  hitT: number;
  dist: number;
  spd: number;
  stun: number;
}

export interface FpsSimTower {
  id: number;
  kind: string;
  x: number;
  y: number;
  a: number;
  b: number;
}

export function getEnemy3DHeight(e: FpsSimEnemy, meta: { flyY: number; weavePhase: number } | undefined, time: number): number {
  if (e.flying) {
    const base = meta?.flyY ?? 2.8;
    const ph = meta?.weavePhase ?? e.id * 1.1;
    return base + Math.sin(time * 3.1 + ph) * 0.32;
  }
  if (e.kind === "king") return 2.4 + Math.sin(time * 2.4 + e.id) * 0.25;
  if (e.kind === "joe") return 1.15;
  return Math.max(0.42, (e.r / WORLD_SCALE) * 0.9 + 0.12);
}

export function cameraForward(yaw: number, pitch: number): { x: number; y: number; z: number } {
  const cp = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cp,
  };
}

export interface FpsInputFrame {
  moveX: number;     // -1..1 (right positive)
  moveY: number;     // -1..1 (forward negative, back positive — same as stick Y)
  keyLookX: number;  // -1..1 keyboard/arrow look
  keyLookY: number;  // -1..1
  mouseDx: number;   // accumulated pointer/touch pixels this frame
  mouseDy: number;
  shoot: boolean;
  aim: boolean;
  pad: GamepadInputState;
}

/**
 * Step player look (right stick with deadzone + response curve + frame-rate independent smoothing,
 * plus mouse/touch/keyboard) and ground movement.
 */
export function stepPlayerMovementAndLook(
  fps: FpsState,
  input: FpsInputFrame,
  lookSettings: FpsLookSettings,
  perks: FpsStrainPerks,
  dt: number,
): void {
  const p = fps.player;
  p.aiming = input.aim || input.pad.aim;

  // Combine right stick + keyboard arrow look into smooth velocity
  const stickX = clampNum(input.pad.lookX + input.keyLookX * 0.85, -1, 1);
  const stickY = clampNum(input.pad.lookY + input.keyLookY * 0.85, -1, 1);

  const target = computeLookTargetVel(stickX, stickY, lookSettings, p.aiming);
  p.smoothYawVel = smoothLookVelocity(p.smoothYawVel, target.yawVel, dt, lookSettings.smoothing);
  p.smoothPitchVel = smoothLookVelocity(p.smoothPitchVel, target.pitchVel, dt, lookSettings.smoothing);

  p.yaw += p.smoothYawVel * dt;
  p.pitch += p.smoothPitchVel * dt;

  // Direct pointer/touch deltas (scaled by sensitivity & invertY)
  if (input.mouseDx !== 0 || input.mouseDy !== 0) {
    const aimMul = p.aiming ? 0.55 : 1.0;
    const ySign = lookSettings.invertY ? 1 : -1;
    p.yaw -= input.mouseDx * 0.0032 * lookSettings.sensX * aimMul;
    p.pitch += input.mouseDy * 0.0026 * lookSettings.sensY * ySign * aimMul;
  }

  // Normalize yaw & clamp pitch so player can aim high at flyers and low at mites
  if (p.yaw > Math.PI) p.yaw -= Math.PI * 2;
  if (p.yaw < -Math.PI) p.yaw += Math.PI * 2;
  p.pitch = clampNum(p.pitch, -1.05, 1.18);

  // Combine left stick + WASD/touch joystick movement
  let mx = clampNum(input.moveX + input.pad.moveX, -1, 1);
  let my = clampNum(input.moveY + input.pad.moveY, -1, 1);
  const mLen = Math.hypot(mx, my);
  if (mLen > 1) { mx /= mLen; my /= mLen; }

  const BASE_SPEED = 9.2; // m/s
  const speed = BASE_SPEED * perks.moveMul * (p.aiming ? 0.65 : 1.0);

  // Forward on XZ plane: (-sin(yaw), -cos(yaw)); Right on XZ plane: (cos(yaw), -sin(yaw))
  const fwdX = -Math.sin(p.yaw);
  const fwdZ = -Math.cos(p.yaw);
  const rightX = Math.cos(p.yaw);
  const rightZ = -Math.sin(p.yaw);

  // my < 0 means forward
  const tvx = (rightX * mx + fwdX * (-my)) * speed;
  const tvz = (rightZ * mx + fwdZ * (-my)) * speed;

  // Smooth acceleration/deceleration
  const accelAlpha = 1 - Math.exp(-dt * 14);
  p.vx += (tvx - p.vx) * accelAlpha;
  p.vz += (tvz - p.vz) * accelAlpha;

  p.x = clampNum(p.x + p.vx * dt, 2.2, FIELD_W - 2.2);
  p.z = clampNum(p.z + p.vz * dt, 2.2, FIELD_D - 2.2);

  // Keep player out of the barn footprint (x: 36..46.5, z: 0.9..8.4) and pond (x: 3.9, z: 20.9, r: 3.2)
  if (p.x > 35.4 && p.x < 47.0 && p.z < 9.0) p.z = 9.0;
  const pondDx = p.x - 3.9, pondDz = p.z - 20.9;
  const pondD = Math.hypot(pondDx, pondDz);
  if (pondD < 3.6 && pondD > 0.01) {
    p.x = 3.9 + (pondDx / pondD) * 3.6;
    p.z = 20.9 + (pondDz / pondD) * 3.6;
  }

  // Subtle walk bob
  const moveSpd = Math.hypot(p.vx, p.vz);
  if (moveSpd > 0.5) p.bob += dt * moveSpd * 1.15;

  // Timers
  p.fireCd = Math.max(0, p.fireCd - dt);
  p.recoil = Math.max(0, p.recoil - dt * 5.5);
  p.muzzleT = Math.max(0, p.muzzleT - dt);
  p.hitMarkerT = Math.max(0, p.hitMarkerT - dt);
  p.overdriveT = Math.max(0, p.overdriveT - dt);
  fps.hintT = Math.max(0, fps.hintT - dt);

  // Update tracers
  for (let i = fps.tracers.length - 1; i >= 0; i--) {
    fps.tracers[i].t += dt;
    if (fps.tracers[i].t >= fps.tracers[i].max) fps.tracers.splice(i, 1);
  }
}

/**
 * Update ground build-preview position & detect which placed tower the player is looking at.
 */
export function updateFpsAimTargets(
  fps: FpsState,
  towers: FpsSimTower[],
  canPlaceFn: (kind: string, x: number, y: number) => boolean,
): void {
  const p = fps.player;
  const fwd = cameraForward(p.yaw, p.pitch);

  // Ground plane intersection for tower placement
  let dist = 7.5;
  if (fwd.y < -0.05) {
    dist = clampNum(-EYE_HEIGHT / fwd.y, 2.5, 15);
  } else {
    dist = 10;
  }
  const gx = clampNum(p.x + fwd.x * dist, 1.5, FIELD_W - 1.5);
  const gz = clampNum(p.z + fwd.z * dist, 1.5, FIELD_D - 1.5);
  fps.build.previewX = gx * WORLD_SCALE;
  fps.build.previewY = gz * WORLD_SCALE;
  fps.build.valid = fps.build.active && !!fps.build.towerKind
    ? canPlaceFn(fps.build.towerKind, fps.build.previewX, fps.build.previewY)
    : false;

  // Check if crosshair is aimed near an existing placed tower (within 12m)
  let bestId: number | null = null;
  let bestScore = 0.96; // min dot product (~16 deg cone)
  for (const tw of towers) {
    const tx = tw.x / WORLD_SCALE;
    const tz = tw.y / WORLD_SCALE;
    const ty = 0.9;
    const dx = tx - p.x;
    const dy = ty - EYE_HEIGHT;
    const dz = tz - p.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > 12 || d < 0.8) continue;
    const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d;
    if (dot > bestScore) {
      bestScore = dot;
      bestId = tw.id;
    }
  }
  fps.build.lookedTowerId = bestId;
}

export interface ShootCallbacks {
  isCamoDetected: (e: FpsSimEnemy) => boolean;
  damageEnemy: (e: FpsSimEnemy, rawDmg: number, pierce: number, bonusMul: number) => boolean; // returns true if killed
  onHint: (msg: string) => void;
}

/**
 * Fire the player's gun in 3D space. Hits both flying and ground pests!
 */
export function fireFpsGun(
  fps: FpsState,
  enemies: FpsSimEnemy[],
  perks: FpsStrainPerks,
  time: number,
  cb: ShootCallbacks,
): { fired: boolean; hits: number; kills: number } {
  const p = fps.player;
  if (p.fireCd > 0) return { fired: false, hits: 0, kills: 0 };

  const overdriveMul = p.overdriveT > 0 ? 1.5 : 1.0;
  const rof = gunRof(fps.gun) * perks.rofMul * overdriveMul;
  p.fireCd = 1 / Math.max(0.5, rof);
  p.recoil = 1.0;
  p.muzzleT = 0.065;
  p.shotsFired += 1;

  const pellets = gunPellets(fps.gun);
  const baseDmg = gunDamage(fps.gun) * perks.dmgMul * (p.overdriveT > 0 ? 2.0 : 1.0);
  const perPelletDmg = pellets === 1 ? baseDmg : baseDmg * (0.62 + 0.38 / pellets);
  const pierce = gunArmorPierce(fps.gun);
  const critChance = (fps.gun.scope >= 2 ? 0.25 : 0) + perks.critBonus;
  const splashR = gunSplashRadius(fps.gun);

  const rightX = Math.cos(p.yaw);
  const rightZ = -Math.sin(p.yaw);
  const mx0 = p.x + rightX * 0.28 + (-Math.sin(p.yaw)) * 0.65;
  const my0 = EYE_HEIGHT - 0.18;
  const mz0 = p.z + rightZ * 0.28 + (-Math.cos(p.yaw)) * 0.65;

  let totalHits = 0;
  let totalKills = 0;
  let anyCrit = false;

  for (let pi = 0; pi < pellets; pi++) {
    const spreadAng = pi === 0 ? 0 : (p.aiming ? 0.022 : 0.042);
    const angle = (pi / Math.max(1, pellets - 1)) * Math.PI * 2;
    const dyaw = pi === 0 ? 0 : Math.cos(angle) * spreadAng;
    const dpitch = pi === 0 ? 0 : Math.sin(angle) * spreadAng;
    const dir = cameraForward(p.yaw + dyaw, clampNum(p.pitch + dpitch, -1.1, 1.2));

    let hitEnemy: FpsSimEnemy | null = null;
    let bestT = 58;
    let hitPos = { x: p.x + dir.x * bestT, y: EYE_HEIGHT + dir.y * bestT, z: p.z + dir.z * bestT };

    for (const e of enemies) {
      if (e.hp <= 0) continue;
      const meta = fps.enemyMeta.get(e.id);
      const ex = e.x / WORLD_SCALE;
      const ey = getEnemy3DHeight(e, meta, time);
      const ez = e.y / WORLD_SCALE;
      const hr = Math.max(0.58, (e.r / WORLD_SCALE) * 1.45) * (e.flying ? 1.25 : 1.0);

      const ocx = ex - p.x;
      const ocy = ey - EYE_HEIGHT;
      const ocz = ez - p.z;
      const proj = ocx * dir.x + ocy * dir.y + ocz * dir.z;
      if (proj < 0.2 || proj > bestT) continue;
      const distSq = ocx * ocx + ocy * ocy + ocz * ocz - proj * proj;
      if (distSq <= hr * hr) {
        bestT = proj;
        hitEnemy = e;
        hitPos = { x: p.x + dir.x * proj, y: EYE_HEIGHT + dir.y * proj, z: p.z + dir.z * proj };
      }
    }

    const tracerCol = p.overdriveT > 0 ? "#ff9840" : fps.gun.sap > 0 ? "#b8f060" : "#ffe48a";
    fps.tracers.push({ x0: mx0, y0: my0, z0: mz0, x1: hitPos.x, y1: hitPos.y, z1: hitPos.z, color: tracerCol, t: 0, max: 0.11 });

    if (hitEnemy) {
      if (hitEnemy.camo && fps.gun.scope < 1 && !cb.isCamoDetected(hitEnemy)) {
        cb.onHint("Hidden Mildew! Upgrade UV Spotter Sight or place a UV Lamp.");
        continue;
      }
      totalHits += 1;
      const isCrit = Math.random() < critChance;
      if (isCrit) anyCrit = true;
      let bonusMul = isCrit ? 1.75 : 1.0;
      if (fps.gun.scope >= 3 && (hitEnemy.flying || hitEnemy.boss)) bonusMul *= 1.5;

      if (perks.calmSlow > 0 && !hitEnemy.boss) {
        hitEnemy.slow = Math.max(hitEnemy.slow, perks.calmSlow);
        hitEnemy.slowT = Math.max(hitEnemy.slowT, 1.5);
        hitEnemy.calmT = Math.max(hitEnemy.calmT ?? 0, 2.0);
      }

      const killed = cb.damageEnemy(hitEnemy, perPelletDmg, pierce, bonusMul);
      if (killed) {
        totalKills += 1;
        p.killsByGun += 1;
        if (hitEnemy.flying) p.flyerKillsByGun += 1;
        else p.groundKillsByGun += 1;
      }

      if (splashR > 0) {
        for (const o of enemies) {
          if (o.id === hitEnemy.id || o.hp <= 0) continue;
          if (o.camo && fps.gun.scope < 1 && !cb.isCamoDetected(o)) continue;
          const ox = o.x / WORLD_SCALE, oz = o.y / WORLD_SCALE;
          const oy = getEnemy3DHeight(o, fps.enemyMeta.get(o.id), time);
          if (Math.hypot(ox - hitPos.x, oy - hitPos.y, oz - hitPos.z) <= splashR) {
            o.slow = Math.max(o.slow, 0.25);
            o.slowT = Math.max(o.slowT, 1.4);
            const sk = cb.damageEnemy(o, perPelletDmg * 0.55, pierce, 1.0);
            if (sk) {
              totalKills += 1;
              p.killsByGun += 1;
              if (o.flying) p.flyerKillsByGun += 1;
              else p.groundKillsByGun += 1;
            }
          }
        }
      }
    }
  }

  if (totalHits > 0) {
    p.shotsHit += 1;
    p.hitMarkerT = 0.16;
    p.hitCrit = anyCrit;
  }

  return { fired: true, hits: totalHits, kills: totalKills };
}

/**
 * Assign an open-field FPS spawn origin & approach metadata for an enemy
 * so pests converge across South Field toward the hemp plant instead of
 * being restricted to a single narrow lane.
 */
export function ensureFpsEnemyMeta(
  fps: FpsState,
  e: FpsSimEnemy,
  plantX: number,
  plantY: number,
): { sx: number; sy: number; flyY: number; weavePhase: number; totalD: number } {
  const existing = fps.enemyMeta.get(e.id);
  if (existing) return existing;
  const hash = ((e.id * 2654435761) >>> 0) / 4294967295;
  const edge = e.id % 5;
  let sx = 35;
  let sy = 120 + hash * 560;
  if (edge === 1) { sx = 80 + hash * 420; sy = 60; }
  else if (edge === 2) { sx = 80 + hash * 420; sy = 740; }
  else if (edge === 3) { sx = 40; sy = 180 + hash * 440; }
  else if (edge === 4) { sx = 120 + hash * 220; sy = 100 + hash * 600; }
  if (e.dist > 40 && e.x > 60) {
    sx = e.x;
    sy = e.y;
  } else {
    e.x = sx;
    e.y = sy;
  }
  const totalD = Math.max(80, Math.hypot(plantX - sx, plantY - sy));
  const flyY = e.flying ? (2.35 + hash * 1.65) : 0;
  const meta = { sx, sy, flyY, weavePhase: hash * Math.PI * 2, totalD };
  fps.enemyMeta.set(e.id, meta);
  return meta;
}
