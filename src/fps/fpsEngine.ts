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

export const WORLD_SCALE = 20; // 20 sim px = 1 meter (sizes and the original 50m x 40m farm)
/**
 * First-person map enlargement. The original 50m x 40m farm (sim 0..1000 x 0..800) keeps its
 * size and is centred inside a larger 90m x 72m field (1.8x in each dimension). Extra land is
 * added on every side, so the sim coordinates of that outer land lie outside 0..WW / 0..WH.
 */
export const FPS_MAP_MUL = 1.8;
export const FIELD_W = 50 * FPS_MAP_MUL; // 90 m
export const FIELD_D = 40 * FPS_MAP_MUL; // 72 m
export const FPS_OFF_X = (FIELD_W - 50) / 2; // 20 m of new land west of the old farm
export const FPS_OFF_Z = (FIELD_D - 40) / 2; // 16 m of new land north of the old farm
/** Sim px -> first-person meters. */
export function simToFpsX(sx: number): number { return sx / WORLD_SCALE + FPS_OFF_X; }
export function simToFpsZ(sy: number): number { return sy / WORLD_SCALE + FPS_OFF_Z; }
/** First-person meters -> sim px. */
export function fpsToSimX(x: number): number { return (x - FPS_OFF_X) * WORLD_SCALE; }
export function fpsToSimZ(z: number): number { return (z - FPS_OFF_Z) * WORLD_SCALE; }
/** Sim-space bounds of the enlarged first-person field (inside the fence). */
export const FPS_SIM_BOUNDS = {
  minX: fpsToSimX(1.0), maxX: fpsToSimX(FIELD_W - 1.0),
  minY: fpsToSimZ(1.0), maxY: fpsToSimZ(FIELD_D - 1.0),
};
/** First-person pests are drawn this much larger (and scarier) than the original billboards. */
export const FPS_PEST_SCALE = 1.35;
export const EYE_HEIGHT = 1.65;
export const PLANT_3D = { x: simToFpsX(958), z: simToFpsZ(408) };

/** Floating damage number shown where a player shot hit a pest (first-person only). */
export interface FpsDamageNumber {
  x: number; y: number; z: number;
  text: string;
  crit: boolean;
  kill: boolean;
  t: number;
  max: number;
  drift: number;
}
/** Small red hit particle (first-person only). */
export interface FpsParticle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  t: number;
  max: number;
  size: number;
}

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
  damageNumbers: FpsDamageNumber[];
  particles: FpsParticle[];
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
      x: 37.5 + FPS_OFF_X,
      z: 20.4 + FPS_OFF_Z,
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
    damageNumbers: [],
    particles: [],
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
  if (p.x > 35.4 + FPS_OFF_X && p.x < 47.0 + FPS_OFF_X && p.z < 9.0 + FPS_OFF_Z) p.z = 9.0 + FPS_OFF_Z;
  const pondDx = p.x - (3.9 + FPS_OFF_X), pondDz = p.z - (20.9 + FPS_OFF_Z);
  const pondD = Math.hypot(pondDx, pondDz);
  if (pondD < 3.6 && pondD > 0.01) {
    p.x = 3.9 + FPS_OFF_X + (pondDx / pondD) * 3.6;
    p.z = 20.9 + FPS_OFF_Z + (pondDz / pondD) * 3.6;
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
  for (let i = fps.damageNumbers.length - 1; i >= 0; i--) {
    const d = fps.damageNumbers[i];
    d.t += dt;
    d.y += dt * 1.6;
    if (d.t >= d.max) fps.damageNumbers.splice(i, 1);
  }
  for (let i = fps.particles.length - 1; i >= 0; i--) {
    const q = fps.particles[i];
    q.t += dt;
    q.vy -= dt * 7.5;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if (q.t >= q.max) fps.particles.splice(i, 1);
  }
}

/** Record a player gun hit: a floating damage number plus a small burst of red particles. */
export function addFpsHitEffect(fps: FpsState, x: number, y: number, z: number, amount: number, crit: boolean, kill: boolean): void {
  const shown = Math.max(1, Math.round(amount));
  fps.damageNumbers.push({
    x: x + (Math.random() - 0.5) * 0.3, y: y + 0.9, z,
    text: String(shown), crit, kill, t: 0, max: crit ? 1.05 : 0.85,
    drift: (Math.random() - 0.5) * 0.6,
  });
  if (fps.damageNumbers.length > 40) fps.damageNumbers.splice(0, fps.damageNumbers.length - 40);
  const n = kill ? 12 : 7;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 1.2 + Math.random() * 2.2;
    fps.particles.push({
      x, y, z,
      vx: Math.cos(a) * sp, vy: 1.0 + Math.random() * 2.4, vz: Math.sin(a) * sp,
      t: 0, max: 0.32 + Math.random() * 0.28,
      size: 0.16 + Math.random() * 0.08,
    });
  }
  if (fps.particles.length > 300) fps.particles.splice(0, fps.particles.length - 300);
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
  fps.build.previewX = fpsToSimX(gx);
  fps.build.previewY = fpsToSimZ(gz);
  fps.build.valid = fps.build.active && !!fps.build.towerKind
    ? canPlaceFn(fps.build.towerKind, fps.build.previewX, fps.build.previewY)
    : false;

  // Check if crosshair is aimed near an existing placed tower (within 12m)
  let bestId: number | null = null;
  let bestScore = 0.96; // min dot product (~16 deg cone)
  for (const tw of towers) {
    const tx = simToFpsX(tw.x);
    const tz = simToFpsZ(tw.y);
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
      const ex = simToFpsX(e.x);
      const ey = getEnemy3DHeight(e, meta, time);
      const ez = simToFpsZ(e.y);
      const hr = Math.max(0.58, (e.r / WORLD_SCALE) * 1.45) * (e.flying ? 1.25 : 1.0) * FPS_PEST_SCALE;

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

      const hpBefore = hitEnemy.hp;
      const killed = cb.damageEnemy(hitEnemy, perPelletDmg, pierce, bonusMul);
      addFpsHitEffect(fps, hitPos.x, hitPos.y, hitPos.z, Math.max(0, hpBefore - hitEnemy.hp), isCrit, killed);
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
          const ox = simToFpsX(o.x), oz = simToFpsZ(o.y);
          const oy = getEnemy3DHeight(o, fps.enemyMeta.get(o.id), time);
          if (Math.hypot(ox - hitPos.x, oy - hitPos.y, oz - hitPos.z) <= splashR) {
            o.slow = Math.max(o.slow, 0.25);
            o.slowT = Math.max(o.slowT, 1.4);
            const oHpBefore = o.hp;
            const sk = cb.damageEnemy(o, perPelletDmg * 0.55, pierce, 1.0);
            addFpsHitEffect(fps, ox, oy, oz, Math.max(0, oHpBefore - o.hp), false, sk);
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
  const hash2 = ((e.id * 40503 + 7919) % 1000) / 1000;
  const edge = e.id % 5;
  // Spawn just inside the enlarged fence, in first-person meters, then convert to sim px.
  // The plant sits near the east side, so pests mostly pour in from the west, north and south.
  const inW = FIELD_W - 5, inD = FIELD_D - 5;
  let mx = 3.5;
  let mz = 5 + hash * (inD - 5);
  if (edge === 1) { mx = 5 + hash * (inW - 12); mz = 3.5; }
  else if (edge === 2) { mx = 5 + hash * (inW - 12); mz = FIELD_D - 3.5; }
  else if (edge === 3) { mx = 3.0; mz = 8 + hash * (FIELD_D - 16); }
  else if (edge === 4) { mx = 6 + hash * (FIELD_W * 0.3); mz = 5 + hash2 * (FIELD_D - 10); }
  let sx = fpsToSimX(mx);
  let sy = fpsToSimZ(mz);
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
