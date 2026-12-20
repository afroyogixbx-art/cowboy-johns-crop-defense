import {
  clampNum,
  DEFAULT_GUN,
  FPS_POWERUP_DEFS,
  FPS_SHOP_TIERS,
  FPS_STRAIN_PERKS,
  FPS_WALL_TIERS,
  FPS_WEAPON_MAP,
  GUN_UPGRADES,
  normalizeGunState,
} from "./fpsTypes";
import type {
  FpsGunState,
  FpsLookSettings,
  FpsPowerupKind,
  FpsStrainPerks,
  FpsWeaponId,
  GunUpgradeId,
} from "./fpsTypes";
import { computeLookTargetVel, smoothLookVelocity } from "./fpsGamepad";
import type { GamepadInputState } from "./fpsGamepad";

export const WORLD_SCALE = 20; // 20 sim px = 1 meter
/**
 * Expanded first-person map: 130m x 104m (2.6x the original 50m x 40m farm in each dimension).
 * Original farm (sim 0..1000 x 0..800) stays centred inside the larger ranch.
 */
export const FPS_MAP_MUL = 2.6;
export const FIELD_W = 50 * FPS_MAP_MUL; // 130 m
export const FIELD_D = 40 * FPS_MAP_MUL; // 104 m
export const FPS_OFF_X = (FIELD_W - 50) / 2; // 40 m west of old farm
export const FPS_OFF_Z = (FIELD_D - 40) / 2; // 32 m north of old farm

export function simToFpsX(sx: number): number { return sx / WORLD_SCALE + FPS_OFF_X; }
export function simToFpsZ(sy: number): number { return sy / WORLD_SCALE + FPS_OFF_Z; }
export function fpsToSimX(x: number): number { return (x - FPS_OFF_X) * WORLD_SCALE; }
export function fpsToSimZ(z: number): number { return (z - FPS_OFF_Z) * WORLD_SCALE; }

export const FPS_SIM_BOUNDS = {
  minX: fpsToSimX(1.5), maxX: fpsToSimX(FIELD_W - 1.5),
  minY: fpsToSimZ(1.5), maxY: fpsToSimZ(FIELD_D - 1.5),
};

export const FPS_PEST_SCALE = 1.35;
export const EYE_HEIGHT = 1.65;
export const PLAYER_RADIUS = 0.48;
export const PLANT_3D = { x: simToFpsX(958), z: simToFpsZ(408) };

/**
 * Walk-in Barn / "Cowboy John Shop" placed BEHIND the hemp plant (east of PLANT_3D),
 * completely clear of bug burrows and paths, with its wide open entrance facing WEST
 * straight toward the hemp plant and player.
 */
export const FPS_BARN = {
  cx: PLANT_3D.x + 15.5, // ~103.4 m (behind the hemp plant at 87.9 m)
  cz: PLANT_3D.z,        // ~52.4 m
  w: 8.4,                // east-west depth
  d: 10.8,               // north-south width
  wallT: 0.45,
  entranceW: 4.4,        // wide open WEST entrance (no door!)
  counterX: PLANT_3D.x + 15.5 + 1.6, // counter near east back wall
  counterW: 1.0,         // east-west thickness
  counterD: 5.4,         // north-south length
  counterH: 1.12,
};

export interface FpsPropDef {
  kind: "hay" | "barrel";
  x: number;
  z: number;
  r: number;
  h: number;
}

/** Solid props (hay bales & wooden barrels) shared between collision and renderer. */
export const FPS_PROPS: FpsPropDef[] = [
  // Inner farm hay bales
  { kind: "hay", x: 31 + FPS_OFF_X, z: 7 + FPS_OFF_Z, r: 0.85, h: 1.30 },
  { kind: "hay", x: 33.4 + FPS_OFF_X, z: 6.5 + FPS_OFF_Z, r: 0.85, h: 1.30 },
  { kind: "hay", x: 44 + FPS_OFF_X, z: 32 + FPS_OFF_Z, r: 0.85, h: 1.30 },
  { kind: "hay", x: 18 + FPS_OFF_X, z: 35 + FPS_OFF_Z, r: 0.85, h: 1.30 },
  { kind: "hay", x: 14 + FPS_OFF_X, z: 7 + FPS_OFF_Z, r: 0.85, h: 1.30 },
  // Wooden barrels near barn & defense perimeter
  { kind: "barrel", x: FPS_BARN.cx - 5.2, z: FPS_BARN.cz - 4.4, r: 0.54, h: 1.12 },
  { kind: "barrel", x: FPS_BARN.cx - 5.2, z: FPS_BARN.cz + 4.4, r: 0.54, h: 1.12 },
  { kind: "barrel", x: PLANT_3D.x - 8.5, z: PLANT_3D.z - 5.5, r: 0.54, h: 1.12 },
  { kind: "barrel", x: PLANT_3D.x - 8.5, z: PLANT_3D.z + 5.5, r: 0.54, h: 1.12 },
  // Outer expanded ranch hay bales & barrels
  { kind: "hay", x: 22, z: 24, r: 0.85, h: 1.30 },
  { kind: "hay", x: 26, z: 78, r: 0.85, h: 1.30 },
  { kind: "hay", x: 64, z: 16, r: 0.85, h: 1.30 },
  { kind: "hay", x: 68, z: 88, r: 0.85, h: 1.30 },
  { kind: "hay", x: 108, z: 24, r: 0.85, h: 1.30 },
  { kind: "hay", x: 106, z: 82, r: 0.85, h: 1.30 },
  { kind: "barrel", x: 46, z: 54, r: 0.54, h: 1.12 },
  { kind: "barrel", x: 52, z: 42, r: 0.54, h: 1.12 },
];

export interface FpsBurrowDef {
  id: number;
  x: number;
  z: number;
  angle: number; // direction facing toward the plant
}

function makeBurrow(id: number, x: number, z: number): FpsBurrowDef {
  return { id, x, z, angle: Math.atan2(PLANT_3D.x - x, PLANT_3D.z - z) };
}

/** 6 clearly visible 3D bug spawn burrows far from the plant & player on the 130x104m ranch. */
export const FPS_BURROWS: FpsBurrowDef[] = [
  makeBurrow(0, 10, 52),   // Far West
  makeBurrow(1, 14, 24),   // Far Northwest
  makeBurrow(2, 14, 80),   // Far Southwest
  makeBurrow(3, 38, 12),   // North-Northwest
  makeBurrow(4, 38, 92),   // South-Southwest
  makeBurrow(5, 72, 94),   // Far South
];

export function isInsideShopBarn(x: number, z: number): boolean {
  const hw = FPS_BARN.w * 0.5 - 0.3;
  const hd = FPS_BARN.d * 0.5 - 0.3;
  return x >= FPS_BARN.cx - hw && x <= FPS_BARN.cx + hw && z >= FPS_BARN.cz - hd && z <= FPS_BARN.cz + hd;
}

export function isNearShopCounter(x: number, z: number): boolean {
  const dx = x - FPS_BARN.cx;
  const dz = z - FPS_BARN.cz;
  return isInsideShopBarn(x, z) || (dx >= -6.2 && dx <= 4.2 && Math.abs(dz) <= 4.4);
}

/** First-person early-wave spawn gap multiplier (2.0x on wave 1 -> 1.0x by wave 10). */
export function fpsSpawnGapMul(wave: number): number {
  return 1 + Math.max(0, 10 - wave) / 9;
}

/** Comfortable initial delay on early FPS waves before the first bug emerges. */
export function fpsWaveLeadIn(wave: number): number {
  if (wave >= 6) return 0;
  return Number(((6 - wave) * 0.45).toFixed(2));
}

export interface FpsDamageNumber {
  x: number; y: number; z: number;
  text: string;
  crit: boolean;
  kill: boolean;
  t: number;
  max: number;
  drift: number;
}

export interface FpsParticle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  t: number;
  max: number;
  size: number;
  color?: string;
}

export interface FpsTracer {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  color: string;
  t: number;
  max: number;
}

export interface FpsWall {
  id: number;
  x: number;
  z: number;
  yaw: number;
  width: number;
  tier: 1 | 2 | 3;
  hp: number;
  maxHp: number;
  hitT: number;
}

export interface FpsEnemyProjectile {
  id: number;
  kind: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  dmg: number;
  radius: number;
  color: string;
  t: number;
  max: number;
}

export interface FpsPowerup {
  id: number;
  kind: FpsPowerupKind;
  x: number;
  z: number;
  t: number;
  max: number;
}

export interface FpsPlayer {
  x: number;
  y: number;          // feet height above ground (0 on ground)
  z: number;
  yaw: number;        // rad; 0 = -Z (North), +PI/2 = -X (West)
  pitch: number;      // rad; -1.05..+1.15
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  hp: number;
  maxHp: number;
  hurtT: number;
  invulnT: number;
  outOfCombatT: number;
  smoothYawVel: number;
  smoothPitchVel: number;
  bob: number;
  fireCd: number;
  recoil: number;
  muzzleT: number;
  meleeCd: number;
  meleeT: number;
  hitMarkerT: number;
  hitCrit: boolean;
  aiming: boolean;
  overdriveT: number;
  rapidT: number;
  dmgBoostT: number;
  speedT: number;
  nearShop: boolean;
  shotsFired: number;
  shotsHit: number;
  meleeHits: number;
  killsByGun: number;
  flyerKillsByGun: number;
  groundKillsByGun: number;
}

export interface FpsBuildState {
  active: boolean;
  towerKind: string | null; // tower ID or "wall"
  previewX: number;         // sim px
  previewY: number;         // sim px
  previewYaw: number;       // rad (used for wall orientation)
  valid: boolean;
  lookedTowerId: number | null;
}

export interface FpsEnemyMeta {
  sx: number;
  sy: number;
  flyY: number;
  weavePhase: number;
  totalD: number;
  burrowIdx: number;
  aggro: boolean;
  meleeCd: number;
  chargeT: number;   // 0..1 while charging ranged attack
  charging: boolean;
  rangedCd: number;
  wallAtkCd: number;
}

export interface FpsState {
  player: FpsPlayer;
  gun: FpsGunState;
  build: FpsBuildState;
  tracers: FpsTracer[];
  damageNumbers: FpsDamageNumber[];
  particles: FpsParticle[];
  walls: FpsWall[];
  projectiles: FpsEnemyProjectile[];
  powerups: FpsPowerup[];
  burrowPulse: number[];
  nextWallId: number;
  nextProjId: number;
  nextPowerupId: number;
  enemyMeta: Map<number, FpsEnemyMeta>;
  padConnected: boolean;
  padName: string;
  hintText: string;
  hintT: number;
}

export function createFpsState(gun?: Partial<FpsGunState>): FpsState {
  const g = normalizeGunState(gun);
  const maxHp = 100 + g.blessingBonusHp;
  return {
    player: {
      x: 37.5 + FPS_OFF_X,
      y: 0,
      z: 20.4 + FPS_OFF_Z,
      yaw: Math.PI / 2,
      pitch: -0.04,
      vx: 0,
      vy: 0,
      vz: 0,
      grounded: true,
      hp: maxHp,
      maxHp,
      hurtT: 0,
      invulnT: 0,
      outOfCombatT: 0,
      smoothYawVel: 0,
      smoothPitchVel: 0,
      bob: 0,
      fireCd: 0,
      recoil: 0,
      muzzleT: 0,
      meleeCd: 0,
      meleeT: 0,
      hitMarkerT: 0,
      hitCrit: false,
      aiming: false,
      overdriveT: 0,
      rapidT: 0,
      dmgBoostT: 0,
      speedT: 0,
      nearShop: false,
      shotsFired: 0,
      shotsHit: 0,
      meleeHits: 0,
      killsByGun: 0,
      flyerKillsByGun: 0,
      groundKillsByGun: 0,
    },
    gun: g,
    build: {
      active: false,
      towerKind: null,
      previewX: 0,
      previewY: 0,
      previewYaw: 0,
      valid: false,
      lookedTowerId: null,
    },
    tracers: [],
    damageNumbers: [],
    particles: [],
    walls: [],
    projectiles: [],
    powerups: [],
    burrowPulse: FPS_BURROWS.map(() => 0),
    nextWallId: 1,
    nextProjId: 1,
    nextPowerupId: 1,
    enemyMeta: new Map(),
    padConnected: false,
    padName: "",
    hintText: "",
    hintT: 0,
  };
}

export function getCombinedStrainPerks(strain: string | null, mut: string | null): FpsStrainPerks {
  const base = strain && strain in FPS_STRAIN_PERKS
    ? FPS_STRAIN_PERKS[strain as keyof typeof FPS_STRAIN_PERKS]
    : { label: "No Strain", summary: "", moveMul: 1, rofMul: 1, dmgMul: 1, critBonus: 0, towerDiscount: 0, calmSlow: 0, bonusLives: 0 };
  if (!mut || !(mut in FPS_STRAIN_PERKS) || mut === strain) return { ...base };
  const extra = FPS_STRAIN_PERKS[mut as keyof typeof FPS_STRAIN_PERKS];
  return {
    label: base.label + " + " + extra.label.split(" — ")[0],
    summary: base.summary + " · +" + extra.summary,
    moveMul: base.moveMul * (1 + (extra.moveMul - 1) * 0.5),
    rofMul: base.rofMul * (1 + (extra.rofMul - 1) * 0.5),
    dmgMul: base.dmgMul * (1 + (extra.dmgMul - 1) * 0.5),
    critBonus: base.critBonus + extra.critBonus * 0.5,
    towerDiscount: Math.min(0.25, base.towerDiscount + extra.towerDiscount * 0.5),
    calmSlow: Math.max(base.calmSlow, extra.calmSlow * 0.6),
    bonusLives: base.bonusLives + Math.round(extra.bonusLives * 0.5),
  };
}

export function getShopMaxUpgradeLv(shopTier: 1 | 2 | 3): number {
  return FPS_SHOP_TIERS.find((t) => t.tier === shopTier)?.maxUpgradeLv ?? 2;
}

export function gunUpgradeCost(gun: FpsGunState, id: GunUpgradeId): number | null {
  const def = GUN_UPGRADES.find((u) => u.id === id);
  if (!def) return null;
  const lv = gun[id];
  if (lv >= def.costs.length) return null;
  return def.costs[lv];
}

export function isGunUpgradeLockedByShopTier(gun: FpsGunState, id: GunUpgradeId): boolean {
  const lv = gun[id];
  const maxAllowed = getShopMaxUpgradeLv(gun.shopTier);
  return lv >= maxAllowed;
}

export function getWallTierDef(shopTier: 1 | 2 | 3) {
  return FPS_WALL_TIERS[Math.min(FPS_WALL_TIERS.length - 1, Math.max(0, shopTier - 1))];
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

export interface FpsStepInput {
  moveX: number;
  moveY: number;
  keyLookX: number;
  keyLookY: number;
  mouseDx: number;
  mouseDy: number;
  shoot: boolean;
  aim: boolean;
  jump: boolean;
  pad: GamepadInputState;
}

interface AabbBox {
  minX: number; maxX: number;
  minZ: number; maxZ: number;
  h: number;
  walkableTop?: boolean;
}

function getBarnWallBoxes(): AabbBox[] {
  const cx = FPS_BARN.cx, cz = FPS_BARN.cz;
  const hw = FPS_BARN.w * 0.5, hd = FPS_BARN.d * 0.5;
  const t = FPS_BARN.wallT;
  const eHalf = FPS_BARN.entranceW * 0.5;
  return [
    // East (back) wall
    { minX: cx + hw - t, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, h: 5.5 },
    // North (side) wall
    { minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz - hd + t, h: 5.5 },
    // South (side) wall
    { minX: cx - hw, maxX: cx + hw, minZ: cz + hd - t, maxZ: cz + hd, h: 5.5 },
    // West front wall north of open entrance
    { minX: cx - hw, maxX: cx - hw + t, minZ: cz - hd, maxZ: cz - eHalf, h: 5.5 },
    // West front wall south of open entrance
    { minX: cx - hw, maxX: cx - hw + t, minZ: cz + eHalf, maxZ: cz + hd, h: 5.5 },
    // Shop counter inside (along east back wall)
    {
      minX: FPS_BARN.counterX - FPS_BARN.counterW * 0.5,
      maxX: FPS_BARN.counterX + FPS_BARN.counterW * 0.5,
      minZ: cz - FPS_BARN.counterD * 0.5,
      maxZ: cz + FPS_BARN.counterD * 0.5,
      h: FPS_BARN.counterH,
      walkableTop: true,
    },
  ];
}

const BARN_BOXES = getBarnWallBoxes();

/** Smooth circle-vs-AABB and circle-vs-cylinder collision with wall-sliding and jumpable prop tops. */
export function resolvePlayerCollision(
  p: FpsPlayer,
  towers: FpsSimTower[],
  walls: FpsWall[],
): number {
  let supportY = 0;

  const pushCircleOutAabb = (b: AabbBox): void => {
    const cx = clampNum(p.x, b.minX, b.maxX);
    const cz = clampNum(p.z, b.minZ, b.maxZ);
    const dx = p.x - cx;
    const dz = p.z - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq >= PLAYER_RADIUS * PLAYER_RADIUS) return;
    if (b.walkableTop && p.y >= b.h - 0.35 && p.vy <= 0.5) {
      supportY = Math.max(supportY, b.h);
      return;
    }
    if (p.y >= b.h - 0.08) return;
    if (dSq > 1e-8) {
      const d = Math.sqrt(dSq);
      const push = PLAYER_RADIUS - d;
      p.x += (dx / d) * push;
      p.z += (dz / d) * push;
    } else {
      const penL = Math.abs(p.x - b.minX), penR = Math.abs(b.maxX - p.x);
      const penN = Math.abs(p.z - b.minZ), penS = Math.abs(b.maxZ - p.z);
      const m = Math.min(penL, penR, penN, penS);
      if (m === penL) p.x = b.minX - PLAYER_RADIUS;
      else if (m === penR) p.x = b.maxX + PLAYER_RADIUS;
      else if (m === penN) p.z = b.minZ - PLAYER_RADIUS;
      else p.z = b.maxZ + PLAYER_RADIUS;
    }
  };

  const pushCircleOutCyl = (ox: number, oz: number, r: number, h: number, walkableTop: boolean): void => {
    const dx = p.x - ox;
    const dz = p.z - oz;
    const minDist = r + PLAYER_RADIUS;
    const dSq = dx * dx + dz * dz;
    if (dSq >= minDist * minDist) return;
    if (walkableTop && p.y >= h - 0.36 && p.vy <= 0.5) {
      supportY = Math.max(supportY, h);
      return;
    }
    if (p.y >= h - 0.08) return;
    const d = Math.sqrt(Math.max(1e-8, dSq));
    const push = minDist - d;
    p.x += (dx / d) * push;
    p.z += (dz / d) * push;
  };

  // Barn walls + counter
  for (const b of BARN_BOXES) pushCircleOutAabb(b);

  // Hay bales & barrels (walkable tops!)
  for (const pr of FPS_PROPS) {
    pushCircleOutCyl(pr.x, pr.z, pr.r, pr.h, true);
  }

  // Hemp plant pot
  pushCircleOutCyl(PLANT_3D.x, PLANT_3D.z, 1.15, 1.1, false);

  // Placed towers
  for (const tw of towers) {
    if (tw.kind === "sticky") continue;
    pushCircleOutCyl(simToFpsX(tw.x), simToFpsZ(tw.y), 0.72, 1.8, false);
  }

  // Placed destructible walls (oriented boxes approximated by 3 overlapping cylinders along width)
  for (const w of walls) {
    if (w.hp <= 0) continue;
    const tx = Math.cos(w.yaw);
    const tz = -Math.sin(w.yaw);
    const step = w.width * 0.32;
    for (const k of [-1, 0, 1]) {
      pushCircleOutCyl(w.x + tx * step * k, w.z + tz * step * k, 0.52, 1.45, true);
    }
  }

  // Outer ranch fence
  p.x = clampNum(p.x, 1.5, FIELD_W - 1.5);
  p.z = clampNum(p.z, 1.5, FIELD_D - 1.5);

  return supportY;
}

/**
 * Mild aim assist: when enabled and an enemy is near the crosshair (within ~7.5 deg),
 * gently slows reticle sweep and applies a subtle soft pull toward the target.
 */
function computeAimAssist(
  fps: FpsState,
  enemies: FpsSimEnemy[] | undefined,
  time: number,
  activeInput: boolean,
): { slowMul: number; pullYaw: number; pullPitch: number } {
  if (!enemies || enemies.length === 0) return { slowMul: 1, pullYaw: 0, pullPitch: 0 };
  const p = fps.player;
  const eyeY = EYE_HEIGHT + p.y;
  const fwd = cameraForward(p.yaw, p.pitch);
  const coneCos = Math.cos(0.13); // ~7.4 degrees

  let bestCos = coneCos;
  let bestTarget: { dx: number; dy: number; dz: number; dist: number } | null = null;

  for (const e of enemies) {
    if (e.hp <= 0) continue;
    if (e.camo && fps.gun.scope < 1) continue;
    const meta = fps.enemyMeta.get(e.id);
    const ex = simToFpsX(e.x);
    const ey = getEnemy3DHeight(e, meta, time);
    const ez = simToFpsZ(e.y);
    const dx = ex - p.x, dy = ey - eyeY, dz = ez - p.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1.2 || dist > 56) continue;
    const cos = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist;
    if (cos > bestCos) {
      bestCos = cos;
      bestTarget = { dx, dy, dz, dist };
    }
  }

  if (!bestTarget) return { slowMul: 1, pullYaw: 0, pullPitch: 0 };
  const desiredYaw = Math.atan2(-bestTarget.dx, -bestTarget.dz);
  const desiredPitch = Math.asin(clampNum(bestTarget.dy / bestTarget.dist, -0.95, 0.95));
  const dyaw = ((desiredYaw - p.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const dpitch = desiredPitch - p.pitch;

  // Mild slowdown while crossing target; gentle pull only while aiming or turning
  const strength = activeInput || p.aiming ? (p.aiming ? 2.4 : 1.5) : 0.45;
  return {
    slowMul: 0.74,
    pullYaw: clampNum(dyaw * strength, -1.6, 1.6),
    pullPitch: clampNum(dpitch * strength, -1.1, 1.1),
  };
}

export function stepPlayerMovementAndLook(
  fps: FpsState,
  input: FpsStepInput,
  lookSettings: FpsLookSettings,
  perks: FpsStrainPerks,
  dt: number,
  world?: { towers?: FpsSimTower[]; enemies?: FpsSimEnemy[]; time?: number },
): void {
  const p = fps.player;
  p.aiming = input.aim || input.pad.aim;

  // Combine keyboard + gamepad + touch move
  let mx = clampNum(input.moveX + input.pad.moveX, -1, 1);
  let my = clampNum(input.moveY + input.pad.moveY, -1, 1);
  const mLen = Math.hypot(mx, my);
  if (mLen > 1) { mx /= mLen; my /= mLen; }

  const speedBoost = p.speedT > 0 ? 1.45 : 1.0;
  const baseSpeed = 8.4 * perks.moveMul * speedBoost * (p.aiming ? 0.65 : 1.0);
  const sinY = Math.sin(p.yaw);
  const cosY = Math.cos(p.yaw);
  const fwdX = -sinY, fwdZ = -cosY;
  const rightX = cosY, rightZ = -sinY;

  p.vx = (rightX * mx + fwdX * (-my)) * baseSpeed;
  p.vz = (rightZ * mx + fwdZ * (-my)) * baseSpeed;
  p.x += p.vx * dt;
  p.z += p.vz * dt;

  // Jumping & gravity
  const jumpImpulse = p.speedT > 0 ? 9.8 : 8.8;
  if (input.jump && p.grounded) {
    p.vy = jumpImpulse;
    p.grounded = false;
  }
  p.vy -= 24.0 * dt;
  p.y += p.vy * dt;

  // Solid collision with wall-sliding & walkable prop tops
  const supportY = resolvePlayerCollision(p, world?.towers ?? [], fps.walls);
  if (p.y <= supportY) {
    p.y = supportY;
    p.vy = 0;
    p.grounded = true;
  } else {
    p.grounded = false;
  }

  p.nearShop = isNearShopCounter(p.x, p.z);

  if (mLen > 0.08 && p.grounded) {
    p.bob += dt * (8.5 + baseSpeed * 0.5);
  }

  // Right-stick & arrow-key smooth look
  const stickX = clampNum(input.pad.lookX + input.keyLookX * 0.85, -1, 1);
  const stickY = clampNum(input.pad.lookY + input.keyLookY * 0.85, -1, 1);
  const target = computeLookTargetVel(stickX, stickY, lookSettings, p.aiming);

  const activeLookInput = Math.abs(stickX) > 0.02 || Math.abs(stickY) > 0.02 || Math.abs(input.mouseDx) > 0.2 || Math.abs(input.mouseDy) > 0.2;
  const assist = lookSettings.aimAssist
    ? computeAimAssist(fps, world?.enemies, world?.time ?? 0, activeLookInput)
    : { slowMul: 1, pullYaw: 0, pullPitch: 0 };

  p.smoothYawVel = smoothLookVelocity(p.smoothYawVel, target.yawVel * assist.slowMul, lookSettings.smoothing, dt);
  p.smoothPitchVel = smoothLookVelocity(p.smoothPitchVel, target.pitchVel * assist.slowMul, lookSettings.smoothing, dt);

  p.yaw += (p.smoothYawVel + assist.pullYaw) * dt;
  p.pitch += (p.smoothPitchVel + assist.pullPitch) * dt;

  // Mouse / touch-drag look
  const mouseScale = 0.0032 * (p.aiming ? 0.55 : 1.0) * assist.slowMul;
  const ySign = lookSettings.invertY ? 1 : -1;
  p.yaw -= input.mouseDx * mouseScale * lookSettings.sensX;
  p.pitch += input.mouseDy * mouseScale * lookSettings.sensY * ySign;
  p.pitch = clampNum(p.pitch, -1.05, 1.15);

  // Cooldowns & timers
  if (p.fireCd > 0) p.fireCd = Math.max(0, p.fireCd - dt);
  if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - dt * 6.5);
  if (p.muzzleT > 0) p.muzzleT = Math.max(0, p.muzzleT - dt);
  if (p.meleeCd > 0) p.meleeCd = Math.max(0, p.meleeCd - dt);
  if (p.meleeT > 0) p.meleeT = Math.max(0, p.meleeT - dt);
  if (p.hitMarkerT > 0) p.hitMarkerT = Math.max(0, p.hitMarkerT - dt);
  if (p.overdriveT > 0) p.overdriveT = Math.max(0, p.overdriveT - dt);
  if (p.rapidT > 0) p.rapidT = Math.max(0, p.rapidT - dt);
  if (p.dmgBoostT > 0) p.dmgBoostT = Math.max(0, p.dmgBoostT - dt);
  if (p.speedT > 0) p.speedT = Math.max(0, p.speedT - dt);
  if (p.hurtT > 0) p.hurtT = Math.max(0, p.hurtT - dt);
  if (p.invulnT > 0) p.invulnT = Math.max(0, p.invulnT - dt);
  if (fps.hintT > 0) fps.hintT = Math.max(0, fps.hintT - dt);

  // Gentle out-of-combat player health regen
  p.outOfCombatT += dt;
  if (p.outOfCombatT >= 5.0 && p.hp < p.maxHp) {
    p.hp = Math.min(p.maxHp, p.hp + 6.5 * dt);
  }

  // Decay burrow pulses
  for (let i = 0; i < fps.burrowPulse.length; i++) {
    if (fps.burrowPulse[i] > 0) fps.burrowPulse[i] = Math.max(0, fps.burrowPulse[i] - dt * 1.4);
  }

  // Decay wall hit flash
  for (const w of fps.walls) {
    if (w.hitT > 0) w.hitT = Math.max(0, w.hitT - dt);
  }

  // Age tracers, damage numbers, particles
  for (let i = fps.tracers.length - 1; i >= 0; i--) {
    fps.tracers[i].t += dt;
    if (fps.tracers[i].t >= fps.tracers[i].max) fps.tracers.splice(i, 1);
  }
  for (let i = fps.damageNumbers.length - 1; i >= 0; i--) {
    const d = fps.damageNumbers[i];
    d.t += dt;
    d.y += dt * (1.25 - 0.55 * (d.t / d.max));
    if (d.t >= d.max) fps.damageNumbers.splice(i, 1);
  }
  for (let i = fps.particles.length - 1; i >= 0; i--) {
    const q = fps.particles[i];
    q.t += dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.z += q.vz * dt;
    q.vy -= 9.8 * dt;
    if (q.y < 0.03) { q.y = 0.03; q.vy *= -0.25; q.vx *= 0.6; q.vz *= 0.6; }
    if (q.t >= q.max) fps.particles.splice(i, 1);
  }
}

export function addFpsHitEffect(
  fps: FpsState,
  x: number, y: number, z: number,
  amount: number,
  crit: boolean,
  kill: boolean,
  particleColor?: string,
): void {
  const shown = Math.max(1, Math.round(amount));
  if (fps.damageNumbers.length >= 36) fps.damageNumbers.shift();
  fps.damageNumbers.push({
    x: x + (Math.random() - 0.5) * 0.25,
    y: y + 0.35,
    z: z + (Math.random() - 0.5) * 0.25,
    text: String(shown),
    crit,
    kill,
    t: 0,
    max: crit || kill ? 0.95 : 0.78,
    drift: (Math.random() - 0.5) * 0.55,
  });
  const count = kill ? 14 : crit ? 11 : 8;
  for (let i = 0; i < count; i++) {
    if (fps.particles.length >= 160) fps.particles.shift();
    const ang = Math.random() * Math.PI * 2;
    const spd = 1.4 + Math.random() * 3.4;
    fps.particles.push({
      x, y, z,
      vx: Math.cos(ang) * spd,
      vy: 1.5 + Math.random() * 3.2,
      vz: Math.sin(ang) * spd,
      t: 0,
      max: 0.32 + Math.random() * 0.26,
      size: 0.075 + Math.random() * 0.065,
      color: particleColor,
    });
  }
}

export function canPlaceFpsWall(fps: FpsState, wx: number, wz: number): boolean {
  if (wx < 3 || wx > FIELD_W - 3 || wz < 3 || wz > FIELD_D - 3) return false;
  if (isInsideShopBarn(wx, wz)) return false;
  if (Math.hypot(wx - PLANT_3D.x, wz - PLANT_3D.z) < 3.2) return false;
  for (const w of fps.walls) {
    if (w.hp > 0 && Math.hypot(wx - w.x, wz - w.z) < 2.2) return false;
  }
  return true;
}

export function placeFpsWall(fps: FpsState, wx: number, wz: number, yaw: number): FpsWall | null {
  if (!canPlaceFpsWall(fps, wx, wz)) return null;
  const def = getWallTierDef(fps.gun.shopTier);
  const w: FpsWall = {
    id: fps.nextWallId++,
    x: wx,
    z: wz,
    yaw,
    width: def.width,
    tier: def.tier,
    hp: def.hp,
    maxHp: def.hp,
    hitT: 0,
  };
  fps.walls.push(w);
  return w;
}

export function updateFpsAimTargets(
  fps: FpsState,
  towers: FpsSimTower[],
  canPlaceSim: (kind: string, sx: number, sy: number) => boolean,
): void {
  const p = fps.player;
  const eyeY = EYE_HEIGHT + p.y;
  const fwd = cameraForward(p.yaw, p.pitch);

  // Ground intersection for build preview
  if (fps.build.active && fps.build.towerKind) {
    let dist = 8.5;
    if (fwd.y < -0.04) {
      dist = clampNum(-eyeY / fwd.y, 2.5, 22);
    }
    const gx = clampNum(p.x + fwd.x * dist, 1.5, FIELD_W - 1.5);
    const gz = clampNum(p.z + fwd.z * dist, 1.5, FIELD_D - 1.5);
    fps.build.previewX = fpsToSimX(gx);
    fps.build.previewY = fpsToSimZ(gz);
    fps.build.previewYaw = p.yaw;
    fps.build.valid = fps.build.towerKind === "wall"
      ? canPlaceFpsWall(fps, gx, gz)
      : canPlaceSim(fps.build.towerKind, fps.build.previewX, fps.build.previewY);
  } else {
    fps.build.valid = false;
  }

  // Looked-at tower
  let bestId: number | null = null;
  let bestDist = 18;
  for (const tw of towers) {
    const tx = simToFpsX(tw.x);
    const tz = simToFpsZ(tw.y);
    const ty = 1.0;
    const dx = tx - p.x, dy = ty - eyeY, dz = tz - p.z;
    const proj = dx * fwd.x + dy * fwd.y + dz * fwd.z;
    if (proj < 1.2 || proj > bestDist) continue;
    const perpSq = dx * dx + dy * dy + dz * dz - proj * proj;
    if (perpSq < 0.95 * 0.95) {
      bestDist = proj;
      bestId = tw.id;
    }
  }
  fps.build.lookedTowerId = bestId;
}

export interface FireGunCallbacks {
  damageEnemy: (e: FpsSimEnemy, rawDmg: number, pierce: number, bonusMul: number) => boolean;
  isCamoDetected: (e: FpsSimEnemy) => boolean;
  onHint: (msg: string) => void;
  onEnemyKilled?: (e: FpsSimEnemy) => void;
}

export function getCurrentSingleShotDmg(fps: FpsState, perks: FpsStrainPerks): number {
  const wep = FPS_WEAPON_MAP[fps.gun.weapon] ?? FPS_WEAPON_MAP.revolver;
  const dmgMulTable = [1.0, 1.45, 2.0, 2.75, 3.65, 4.8];
  const upgMul = dmgMulTable[fps.gun.damage] ?? 4.8;
  const blessMul = 1 + fps.gun.blessingBonusDmg;
  const boostMul = (fps.player.overdriveT > 0 ? 1.5 : 1.0) * (fps.player.dmgBoostT > 0 ? 2.0 : 1.0);
  return wep.baseDmg * upgMul * perks.dmgMul * blessMul * boostMul;
}

export function fireFpsGun(
  fps: FpsState,
  enemies: FpsSimEnemy[],
  perks: FpsStrainPerks,
  time: number,
  cb: FireGunCallbacks,
): { fired: boolean; hits: number; kills: number } {
  const p = fps.player;
  if (p.fireCd > 0) return { fired: false, hits: 0, kills: 0 };

  const wep = FPS_WEAPON_MAP[fps.gun.weapon] ?? FPS_WEAPON_MAP.revolver;
  const rofMulTable = [1.0, 1.3, 1.65, 2.05, 2.5, 3.0];
  const overMul = (p.overdriveT > 0 ? 1.65 : 1.0) * (p.rapidT > 0 ? 1.6 : 1.0);
  const rof = wep.baseRof * (rofMulTable[fps.gun.rof] ?? 3.0) * perks.rofMul * overMul;
  p.fireCd = 1 / Math.max(0.5, rof);
  p.recoil = Math.min(1, p.recoil + (wep.id === "shotgun" || wep.id === "slug" ? 0.9 : 0.65));
  p.muzzleT = 0.06;
  p.shotsFired += 1;

  const totalPellets = wep.pellets + fps.gun.spread;
  const perPelletDmg = getCurrentSingleShotDmg(fps, perks);
  const pierce = wep.bonusPierce + (fps.gun.damage >= 5 ? 4 : fps.gun.damage >= 4 ? 3 : fps.gun.damage >= 3 ? 2 : 0);
  const critChance = clampNum(wep.bonusCrit + (fps.gun.scope >= 2 ? 0.25 : 0) + perks.critBonus, 0, 0.8);
  const sapRadius = [0, 1.8, 2.8, 4.0][fps.gun.sap] ?? 0;

  const eyeY = EYE_HEIGHT + p.y;
  const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
  const rightX = cosY, rightZ = -sinY;
  const fwd0 = cameraForward(p.yaw, p.pitch);
  const mx0 = p.x + rightX * (p.aiming ? 0.10 : 0.26) + fwd0.x * 0.7;
  const my0 = eyeY - 0.18 + fwd0.y * 0.7;
  const mz0 = p.z + rightZ * (p.aiming ? 0.10 : 0.26) + fwd0.z * 0.7;

  let totalHits = 0;
  let totalKills = 0;
  let anyCrit = false;

  for (let pi = 0; pi < totalPellets; pi++) {
    const spreadBase = wep.spread * (p.aiming ? 0.55 : 1.0);
    const spreadAng = pi === 0 && wep.pellets === 1 ? 0 : spreadBase * (0.45 + (pi % 3) * 0.35);
    const angle = (pi / Math.max(1, totalPellets)) * Math.PI * 2 + pi * 0.7;
    const dyaw = spreadAng * Math.cos(angle);
    const dpitch = spreadAng * Math.sin(angle);
    const dir = cameraForward(p.yaw + dyaw, clampNum(p.pitch + dpitch, -1.1, 1.2));

    let hitEnemy: FpsSimEnemy | null = null;
    let bestT = wep.range;
    let hitPos = { x: p.x + dir.x * bestT, y: eyeY + dir.y * bestT, z: p.z + dir.z * bestT };

    for (const e of enemies) {
      if (e.hp <= 0) continue;
      const meta = fps.enemyMeta.get(e.id);
      const ex = simToFpsX(e.x);
      const ey = getEnemy3DHeight(e, meta, time);
      const ez = simToFpsZ(e.y);
      const hr = Math.max(0.58, (e.r / WORLD_SCALE) * 1.45) * (e.flying ? 1.25 : 1.0) * FPS_PEST_SCALE;

      const ocx = ex - p.x;
      const ocy = ey - eyeY;
      const ocz = ez - p.z;
      const proj = ocx * dir.x + ocy * dir.y + ocz * dir.z;
      if (proj < 0.2 || proj > bestT) continue;
      const distSq = ocx * ocx + ocy * ocy + ocz * ocz - proj * proj;
      if (distSq <= hr * hr) {
        bestT = proj;
        hitEnemy = e;
        hitPos = { x: p.x + dir.x * proj, y: eyeY + dir.y * proj, z: p.z + dir.z * proj };
      }
    }

    const tracerCol = p.dmgBoostT > 0 ? "#ff5238" : p.overdriveT > 0 ? "#ff9840" : fps.gun.sap > 0 ? "#b8f060" : "#ffe48a";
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
        cb.onEnemyKilled?.(hitEnemy);
      }

      if (sapRadius > 0) {
        for (const o of enemies) {
          if (o.id === hitEnemy.id || o.hp <= 0) continue;
          if (o.camo && fps.gun.scope < 1 && !cb.isCamoDetected(o)) continue;
          const ox = simToFpsX(o.x), oz = simToFpsZ(o.y);
          const oy = getEnemy3DHeight(o, fps.enemyMeta.get(o.id), time);
          if (Math.hypot(ox - hitPos.x, oy - hitPos.y, oz - hitPos.z) <= sapRadius) {
            if (!o.boss) { o.slow = Math.max(o.slow, 0.3); o.slowT = Math.max(o.slowT, 2.0); }
            const ob = o.hp;
            const ok = cb.damageEnemy(o, perPelletDmg * 0.45, pierce, 1.0);
            addFpsHitEffect(fps, ox, oy, oz, Math.max(0, ob - o.hp), false, ok);
            if (ok) {
              totalKills += 1;
              p.killsByGun += 1;
              if (o.flying) p.flyerKillsByGun += 1;
              else p.groundKillsByGun += 1;
              cb.onEnemyKilled?.(o);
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
 * Gun-smack melee attack: bashes close bugs with the gun for MORE single-hit damage
 * than a single gun shot, with a snappy viewmodel swing, knockback/stun, damage numbers, and red particles.
 */
export function performFpsMelee(
  fps: FpsState,
  enemies: FpsSimEnemy[],
  perks: FpsStrainPerks,
  time: number,
  cb: FireGunCallbacks,
): { swung: boolean; hits: number; kills: number; damage: number } {
  const p = fps.player;
  if (p.meleeCd > 0) return { swung: false, hits: 0, kills: 0, damage: 0 };

  p.meleeCd = 0.60;
  p.meleeT = 0.28;

  const wep = FPS_WEAPON_MAP[fps.gun.weapon] ?? FPS_WEAPON_MAP.revolver;
  const singleShot = getCurrentSingleShotDmg(fps, perks);
  const meleeDmg = Math.round(Math.max(wep.meleeDmg * (1 + fps.gun.damage * 0.28) * (p.dmgBoostT > 0 ? 2 : 1), singleShot * 1.55));
  const pierce = 2 + wep.bonusPierce;

  const eyeY = EYE_HEIGHT + p.y;
  const fwd = cameraForward(p.yaw, p.pitch);
  let hits = 0;
  let kills = 0;

  // Hit up to 2 closest bugs within 3.6m in a generous forward arc
  const candidates: { e: FpsSimEnemy; d: number; ex: number; ey: number; ez: number }[] = [];
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const meta = fps.enemyMeta.get(e.id);
    const ex = simToFpsX(e.x);
    const ey = getEnemy3DHeight(e, meta, time);
    const ez = simToFpsZ(e.y);
    const dx = ex - p.x, dy = ey - eyeY, dz = ez - p.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > 3.8 + (e.r / WORLD_SCALE)) continue;
    const cos = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / Math.max(0.01, d);
    if (cos < 0.42) continue;
    candidates.push({ e, d, ex, ey, ez });
  }
  candidates.sort((a, b) => a.d - b.d);

  for (const c of candidates.slice(0, 2)) {
    const e = c.e;
    if (e.camo && fps.gun.scope < 1 && !cb.isCamoDetected(e)) {
      cb.onHint("Hidden Mildew! Upgrade UV Spotter Sight or place a UV Lamp.");
      continue;
    }
    hits += 1;
    p.meleeHits += 1;
    if (!e.boss) {
      e.stun = Math.max(e.stun, 0.35);
      // Knockback slightly away from player
      const kx = c.ex - p.x, kz = c.ez - p.z;
      const kd = Math.max(0.1, Math.hypot(kx, kz));
      e.x = clampNum(e.x + (kx / kd) * 1.1 * WORLD_SCALE, FPS_SIM_BOUNDS.minX + 8, FPS_SIM_BOUNDS.maxX - 8);
      e.y = clampNum(e.y + (kz / kd) * 1.1 * WORLD_SCALE, FPS_SIM_BOUNDS.minY + 8, FPS_SIM_BOUNDS.maxY - 8);
    }
    const hpBefore = e.hp;
    const killed = cb.damageEnemy(e, meleeDmg, pierce, 1.0);
    addFpsHitEffect(fps, c.ex, c.ey, c.ez, Math.max(0, hpBefore - e.hp), true, killed);
    if (killed) {
      kills += 1;
      p.killsByGun += 1;
      if (e.flying) p.flyerKillsByGun += 1;
      else p.groundKillsByGun += 1;
      cb.onEnemyKilled?.(e);
    }
  }

  if (hits > 0) {
    p.hitMarkerT = 0.2;
    p.hitCrit = true;
  }
  return { swung: true, hits, kills, damage: meleeDmg };
}

/** Ensure FPS spawn meta exists for an enemy, spawning it at one of the visible 3D bug burrows. */
export function ensureFpsEnemyMeta(
  fps: FpsState,
  e: FpsSimEnemy,
  plantSimX: number,
  plantSimY: number,
): FpsEnemyMeta {
  let meta = fps.enemyMeta.get(e.id);
  if (meta) return meta;

  const burrowIdx = Math.abs(e.id * 7 + (e.kind.charCodeAt(0) || 0)) % FPS_BURROWS.length;
  const burrow = FPS_BURROWS[burrowIdx];
  const jitterX = (Math.sin(e.id * 3.17) * 1.4);
  const jitterZ = (Math.cos(e.id * 2.31) * 1.4);
  const sx = fpsToSimX(clampNum(burrow.x + jitterX, 3, FIELD_W - 3));
  const sy = fpsToSimZ(clampNum(burrow.z + jitterZ, 3, FIELD_D - 3));

  e.x = sx;
  e.y = sy;
  fps.burrowPulse[burrowIdx] = 1.0;

  const flyY = e.flying ? 2.5 + ((e.id * 17) % 10) * 0.14 : 0;
  meta = {
    sx,
    sy,
    flyY,
    weavePhase: (e.id * 1.73) % (Math.PI * 2),
    totalD: Math.max(80, Math.hypot(plantSimX - sx, plantSimY - sy)),
    burrowIdx,
    aggro: false,
    meleeCd: 0.4,
    chargeT: 0,
    charging: false,
    rangedCd: 2.5 + (e.id % 4) * 0.7,
    wallAtkCd: 0,
  };
  fps.enemyMeta.set(e.id, meta);
  return meta;
}

const RANGED_BUG_KINDS = new Set(["beetle", "queen", "king", "joe"]);

export function damageFpsPlayer(fps: FpsState, dmg: number, onRespawn?: () => void): void {
  const p = fps.player;
  if (p.invulnT > 0 || isInsideShopBarn(p.x, p.z)) return;
  p.hp = Math.max(0, p.hp - dmg);
  p.hurtT = 0.35;
  p.outOfCombatT = 0;
  if (p.hp <= 0) {
    // Fair recovery: respawn at Cowboy John Shop entrance with full HP & brief invulnerability
    p.hp = p.maxHp;
    p.x = FPS_BARN.cx - FPS_BARN.w * 0.5 - 2.0;
    p.z = FPS_BARN.cz;
    p.y = 0;
    p.vy = 0;
    p.invulnT = 2.5;
    fps.hintText = "Knocked down! Back on your feet outside Cowboy John Shop.";
    fps.hintT = 3.5;
    onRespawn?.();
  }
}

/**
 * First-person enemy movement + wall-breaking + player aggro + charged ranged attacks for larger bugs.
 * Returns "leak" if the bug reached the hemp plant, otherwise "ok".
 */
export function stepFpsEnemyBehavior(
  fps: FpsState,
  e: FpsSimEnemy,
  spd: number,
  dt: number,
  time: number,
  plantSimX: number,
  plantSimY: number,
  onRespawn?: () => void,
): "ok" | "leak" {
  const meta = ensureFpsEnemyMeta(fps, e, plantSimX, plantSimY);
  const p = fps.player;
  const ex = simToFpsX(e.x);
  const ez = simToFpsZ(e.y);
  const playerSafe = isInsideShopBarn(p.x, p.z);
  const distToPlayer = Math.hypot(p.x - ex, p.z - ez);

  // Update aggro state
  const aggroRange = e.flying || e.boss ? 14.5 : 11.5;
  const leashRange = aggroRange + 5.0;
  if (playerSafe) meta.aggro = false;
  else if (distToPlayer <= aggroRange) meta.aggro = true;
  else if (distToPlayer > leashRange) meta.aggro = false;

  if (meta.meleeCd > 0) meta.meleeCd = Math.max(0, meta.meleeCd - dt);
  if (meta.rangedCd > 0) meta.rangedCd = Math.max(0, meta.rangedCd - dt);
  if (meta.wallAtkCd > 0) meta.wallAtkCd = Math.max(0, meta.wallAtkCd - dt);

  // Larger bugs: charged ranged attack telegraph -> visible dodgeable projectile
  if (RANGED_BUG_KINDS.has(e.kind) && !playerSafe && e.stun <= 0) {
    if (meta.charging) {
      meta.chargeT = Math.min(1, meta.chargeT + dt / 1.15);
      // Pause forward rush while rearing up to shoot
      if (meta.chargeT >= 1) {
        meta.charging = false;
        meta.chargeT = 0;
        meta.rangedCd = e.boss ? 4.2 : 5.4;
        const ey = getEnemy3DHeight(e, meta, time) + 0.25;
        const tx = p.x, ty = EYE_HEIGHT + p.y - 0.25, tz = p.z;
        const dx = tx - ex, dy = ty - ey, dz = tz - ez;
        const d = Math.max(0.1, Math.hypot(dx, dy, dz));
        const pSpd = e.boss ? 15.5 : 13.5;
        fps.projectiles.push({
          id: fps.nextProjId++,
          kind: e.kind,
          x: ex, y: ey, z: ez,
          vx: (dx / d) * pSpd,
          vy: (dy / d) * pSpd,
          vz: (dz / d) * pSpd,
          dmg: e.kind === "joe" || e.kind === "king" ? 18 : e.kind === "queen" ? 14 : 11,
          radius: e.boss ? 0.42 : 0.32,
          color: e.kind === "beetle" ? "#4ae8ff" : e.kind === "queen" ? "#ff4080" : "#b8ff38",
          t: 0,
          max: 3.2,
        });
      }
      return "ok";
    } else if (meta.rangedCd <= 0 && distToPlayer >= 5.5 && distToPlayer <= 26) {
      meta.charging = true;
      meta.chargeT = 0.05;
      return "ok";
    }
  } else {
    meta.charging = false;
    meta.chargeT = 0;
  }

  // Target: player when aggroed, otherwise the hemp plant
  const tgtSimX = meta.aggro ? fpsToSimX(p.x) : plantSimX;
  const tgtSimY = meta.aggro ? fpsToSimZ(p.z) : plantSimY;
  const dx = tgtSimX - e.x;
  const dy = tgtSimY - e.y;
  const rem = Math.hypot(dx, dy);

  if (!meta.aggro && rem <= 28) return "leak";

  // Player contact lunge damage when aggroed (ground bugs cannot bite a player perched high on a hay bale/barrel; flyers still can!)
  const verticalReachOk = e.flying || p.y < 0.85;
  if (meta.aggro && verticalReachOk && distToPlayer <= 1.65 + (e.r / WORLD_SCALE) * 0.6) {
    if (meta.meleeCd <= 0) {
      meta.meleeCd = 1.05;
      const contactDmg = e.boss ? 16 : e.kind === "beetle" ? 12 : 7;
      damageFpsPlayer(fps, contactDmg, onRespawn);
    }
    return "ok";
  }

  const stepD = Math.min(rem, spd * dt);
  let nx = rem > 1e-4 ? dx / rem : 1;
  let ny = rem > 1e-4 ? dy / rem : 0;
  const weave = Math.sin(time * (e.flying ? 2.6 : 1.5) + meta.weavePhase) * (e.flying ? 0.24 : 0.08);

  // Ground bugs steer smoothly around solid map props (hay bales, barrels, barn/shop walls)
  // while NEVER walking around player-built walls (handled below as destructible blockers).
  let nfx = simToFpsX(e.x) + (nx - ny * weave) * (stepD / WORLD_SCALE);
  let nfz = simToFpsZ(e.y) + (ny + nx * weave) * (stepD / WORLD_SCALE);
  if (!e.flying) {
    const bugR = Math.max(0.35, (e.r / WORLD_SCALE) * 0.95);
    // Avoid hay bales & barrels (if player is perched on one, bugs press & swarm around its base!)
    for (const pr of FPS_PROPS) {
      const pdx = nfx - pr.x;
      const pdz = nfz - pr.z;
      const minD = pr.r + bugR;
      const dSq = pdx * pdx + pdz * pdz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(Math.max(1e-6, dSq));
        const push = minD - d;
        nfx += (pdx / d) * push;
        nfz += (pdz / d) * push;
        // Slight tangential slide so non-perched pathing flows smoothly around the prop
        if (!(meta.aggro && p.y >= 0.85 && Math.hypot(p.x - pr.x, p.z - pr.z) <= pr.r + 0.6)) {
          const tx = -pdz / d, tz = pdx / d;
          const side = (tx * nx + tz * ny) >= 0 ? 1 : -1;
          nfx += tx * side * (stepD / WORLD_SCALE) * 0.55;
          nfz += tz * side * (stepD / WORLD_SCALE) * 0.55;
        }
      }
    }
    // Keep bugs strictly outside the Cowboy John Shop barn footprint so they never clip through the shop
    const bMinX = FPS_BARN.cx - FPS_BARN.w * 0.5 - bugR;
    const bMaxX = FPS_BARN.cx + FPS_BARN.w * 0.5 + bugR;
    const bMinZ = FPS_BARN.cz - FPS_BARN.d * 0.5 - bugR;
    const bMaxZ = FPS_BARN.cz + FPS_BARN.d * 0.5 + bugR;
    if (nfx > bMinX && nfx < bMaxX && nfz > bMinZ && nfz < bMaxZ) {
      const penL = Math.abs(nfx - bMinX), penR = Math.abs(bMaxX - nfx);
      const penN = Math.abs(nfz - bMinZ), penS = Math.abs(bMaxZ - nfz);
      const m = Math.min(penL, penR, penN, penS);
      if (m === penL) nfx = bMinX;
      else if (m === penR) nfx = bMaxX;
      else if (m === penN) nfz = bMinZ;
      else nfz = bMaxZ;
    }
  }
  const nextSimX = clampNum(fpsToSimX(nfx), FPS_SIM_BOUNDS.minX + 6, FPS_SIM_BOUNDS.maxX - 6);
  const nextSimY = clampNum(fpsToSimZ(nfz), FPS_SIM_BOUNDS.minY + 6, FPS_SIM_BOUNDS.maxY - 6);

  // Check if a buildable destructible wall blocks this ground bug
  if (!e.flying) {
    const nfx = simToFpsX(nextSimX);
    const nfz = simToFpsZ(nextSimY);
    for (let wi = fps.walls.length - 1; wi >= 0; wi--) {
      const w = fps.walls[wi];
      if (w.hp <= 0) continue;
      // Project bug position into wall's local frame
      const rx = nfx - w.x;
      const rz = nfz - w.z;
      const cosW = Math.cos(w.yaw);
      const sinW = Math.sin(w.yaw);
      const along = rx * cosW - rz * sinW;
      const perp = rx * sinW + rz * cosW;
      if (Math.abs(along) <= w.width * 0.52 + 0.4 && Math.abs(perp) <= 0.85) {
        // Blocked by wall! Stop and attack the wall
        if (meta.wallAtkCd <= 0) {
          meta.wallAtkCd = 0.75;
          const wallDmg = e.boss ? 28 : e.kind === "beetle" ? 16 : 8;
          w.hp = Math.max(0, w.hp - wallDmg);
          w.hitT = 0.16;
          for (let k = 0; k < 4; k++) {
            if (fps.particles.length >= 160) fps.particles.shift();
            fps.particles.push({
              x: w.x + (Math.random() - 0.5) * 1.2,
              y: 0.7 + Math.random() * 0.5,
              z: w.z + (Math.random() - 0.5) * 1.2,
              vx: (Math.random() - 0.5) * 3,
              vy: 1.5 + Math.random() * 2,
              vz: (Math.random() - 0.5) * 3,
              t: 0, max: 0.35, size: 0.08, color: "#c49454",
            });
          }
          if (w.hp <= 0) {
            fps.walls.splice(wi, 1);
            fps.hintText = "A barricade was broken through!";
            fps.hintT = 2.5;
          }
        }
        return "ok";
      }
    }
  }

  e.x = nextSimX;
  e.y = nextSimY;
  const distToPlant = Math.hypot(plantSimX - e.x, plantSimY - e.y);
  e.dist = clampNum((1 - distToPlant / Math.max(80, meta.totalD)) * 1000, 0, 992);
  return "ok";
}

/** Advance enemy ranged projectiles, checking wall blocks, barn blocks, and player hits. */
export function stepFpsProjectiles(fps: FpsState, dt: number, onRespawn?: () => void): void {
  const p = fps.player;
  for (let i = fps.projectiles.length - 1; i >= 0; i--) {
    const pr = fps.projectiles[i];
    pr.t += dt;
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.z += pr.vz * dt;

    let hit = false;
    // Blocked by barn walls (can't shoot through the barn)
    if (isInsideShopBarn(pr.x, pr.z)) hit = true;

    // Blocked by destructible walls
    if (!hit) {
      for (let wi = fps.walls.length - 1; wi >= 0; wi--) {
        const w = fps.walls[wi];
        if (pr.y > 1.65) continue;
        const rx = pr.x - w.x, rz = pr.z - w.z;
        const along = rx * Math.cos(w.yaw) - rz * Math.sin(w.yaw);
        const perp = rx * Math.sin(w.yaw) + rz * Math.cos(w.yaw);
        if (Math.abs(along) <= w.width * 0.52 && Math.abs(perp) <= 0.65) {
          w.hp = Math.max(0, w.hp - pr.dmg * 1.2);
          w.hitT = 0.16;
          if (w.hp <= 0) fps.walls.splice(wi, 1);
          hit = true;
          break;
        }
      }
    }

    // Player hit check (dodgeable by sidestepping or jumping!)
    if (!hit) {
      const playerCenterY = p.y + 1.05;
      const d = Math.hypot(pr.x - p.x, pr.y - playerCenterY, pr.z - p.z);
      if (d <= pr.radius + 0.55) {
        damageFpsPlayer(fps, pr.dmg, onRespawn);
        hit = true;
      }
    }

    if (hit || pr.y <= 0.05 || pr.t >= pr.max || pr.x < 0 || pr.x > FIELD_W || pr.z < 0 || pr.z > FIELD_D) {
      fps.projectiles.splice(i, 1);
    }
  }
}

export function spawnFpsPowerup(fps: FpsState, x: number, z: number, kind?: FpsPowerupKind): FpsPowerup {
  const kinds: FpsPowerupKind[] = ["rapid", "damage", "speed", "heal", "cash"];
  const chosen = kind ?? kinds[Math.floor(Math.random() * kinds.length)];
  if (fps.powerups.length >= 12) fps.powerups.shift();
  const pu: FpsPowerup = {
    id: fps.nextPowerupId++,
    kind: chosen,
    x: clampNum(x, 4, FIELD_W - 4),
    z: clampNum(z, 4, FIELD_D - 4),
    t: 0,
    max: 24,
  };
  fps.powerups.push(pu);
  return pu;
}

export function maybeDropPowerup(fps: FpsState, e: FpsSimEnemy): void {
  const chance = e.boss ? 1.0 : e.kind === "beetle" || e.kind === "queen" ? 0.45 : 0.20;
  if (Math.random() <= chance) {
    spawnFpsPowerup(fps, simToFpsX(e.x), simToFpsZ(e.y));
  }
}

export function stepFpsPowerups(
  fps: FpsState,
  dt: number,
  cb: { addCash: (n: number) => void; healPlant: (n: number) => void },
): void {
  const p = fps.player;
  for (let i = fps.powerups.length - 1; i >= 0; i--) {
    const pu = fps.powerups[i];
    pu.t += dt;
    if (Math.hypot(p.x - pu.x, p.z - pu.z) <= 1.95 && p.y <= 1.8) {
      const def = FPS_POWERUP_DEFS[pu.kind];
      if (pu.kind === "rapid") p.rapidT = Math.max(p.rapidT, def.duration);
      else if (pu.kind === "damage") p.dmgBoostT = Math.max(p.dmgBoostT, def.duration);
      else if (pu.kind === "speed") p.speedT = Math.max(p.speedT, def.duration);
      else if (pu.kind === "heal") {
        p.hp = Math.min(p.maxHp, p.hp + 40);
        cb.healPlant(3);
      } else if (pu.kind === "cash") {
        cb.addCash(75);
      }
      fps.hintText = "Power-up: " + def.name + "!";
      fps.hintT = 2.6;
      fps.powerups.splice(i, 1);
      continue;
    }
    if (pu.t >= pu.max) fps.powerups.splice(i, 1);
  }
}
