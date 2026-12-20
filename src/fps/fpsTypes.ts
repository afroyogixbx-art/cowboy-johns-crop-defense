export type GameMode = "td" | "fps";

export interface FpsLookSettings {
  sensX: number;      // 0.3 .. 3.0, default 1.0
  sensY: number;      // 0.3 .. 3.0, default 0.85
  invertY: boolean;   // default false
  smoothing: number;  // 0 .. 0.75, default 0.25
  deadzone: number;   // 0.05 .. 0.35, default 0.14
  aimAssist: boolean; // sticky single-target aim assist, default true
}

export const DEFAULT_FPS_LOOK: FpsLookSettings = {
  sensX: 1.0,
  sensY: 0.85,
  invertY: false,
  smoothing: 0.25,
  deadzone: 0.14,
  aimAssist: true,
};

export function clampNum(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

export function normalizeLookSettings(raw: Partial<FpsLookSettings> | null | undefined): FpsLookSettings {
  const o = raw ?? {};
  return {
    sensX: typeof o.sensX === "number" && Number.isFinite(o.sensX) ? clampNum(o.sensX, 0.3, 3.0) : DEFAULT_FPS_LOOK.sensX,
    sensY: typeof o.sensY === "number" && Number.isFinite(o.sensY) ? clampNum(o.sensY, 0.3, 3.0) : DEFAULT_FPS_LOOK.sensY,
    invertY: typeof o.invertY === "boolean" ? o.invertY : DEFAULT_FPS_LOOK.invertY,
    smoothing: typeof o.smoothing === "number" && Number.isFinite(o.smoothing) ? clampNum(o.smoothing, 0, 0.75) : DEFAULT_FPS_LOOK.smoothing,
    deadzone: typeof o.deadzone === "number" && Number.isFinite(o.deadzone) ? clampNum(o.deadzone, 0.05, 0.35) : DEFAULT_FPS_LOOK.deadzone,
    aimAssist: typeof o.aimAssist === "boolean" ? o.aimAssist : DEFAULT_FPS_LOOK.aimAssist,
  };
}

export type GunUpgradeId = "damage" | "rof" | "spread" | "scope" | "sap";
export type FpsWeaponId = "pistol" | "shotgun" | "carbine" | "smg" | "slug";

export interface FpsWeaponDef {
  id: FpsWeaponId;
  name: string;
  short: string;
  desc: string;
  shopTier: 1 | 2 | 3;
  cost: number;
  baseDmg: number;
  baseRof: number;
  pellets: number;
  spread: number;
  range: number;
  bonusPierce: number;
  bonusCrit: number;
  meleeDmg: number;
  magSize: number;
  maxReserve: number;
  reloadTime: number;
  ammoRefillCost: number;
  color: string;
}

export const FPS_WEAPONS: FpsWeaponDef[] = [
  {
    id: "pistol", name: "Farm Pistol", short: "Pistol",
    desc: "Compact starter sidearm. Snappy handling, fast reload, and cheap ammo.",
    shopTier: 1, cost: 0, baseDmg: 10, baseRof: 3.4, pellets: 1, spread: 0.014, range: 64,
    bonusPierce: 0, bonusCrit: 0, meleeDmg: 26,
    magSize: 12, maxReserve: 96, reloadTime: 1.15, ammoRefillCost: 15, color: "#4e5662",
  },
  {
    id: "shotgun", name: "Buckshot Shotgun", short: "Shotgun",
    desc: "Double-barrel scattergun. Blasts 5 pellets to shred close swarms.",
    shopTier: 1, cost: 180, baseDmg: 7, baseRof: 1.55, pellets: 5, spread: 0.075, range: 36,
    bonusPierce: 1, bonusCrit: 0, meleeDmg: 36,
    magSize: 6, maxReserve: 42, reloadTime: 1.6, ammoRefillCost: 25, color: "#7a4d2c",
  },
  {
    id: "carbine", name: "Lever-Action Carbine", short: "Carbine",
    desc: "Long-range ranch rifle with built-in armor pierce for beetles.",
    shopTier: 2, cost: 340, baseDmg: 24, baseRof: 2.4, pellets: 1, spread: 0.008, range: 84,
    bonusPierce: 2, bonusCrit: 0.08, meleeDmg: 40,
    magSize: 10, maxReserve: 70, reloadTime: 1.5, ammoRefillCost: 30, color: "#9a6c3a",
  },
  {
    id: "smg", name: "Rapid Pest-SMG", short: "Pest-SMG",
    desc: "Full-auto spray machine for mowing down fast aphids and flyers.",
    shopTier: 2, cost: 420, baseDmg: 9, baseRof: 8.4, pellets: 1, spread: 0.032, range: 52,
    bonusPierce: 0, bonusCrit: 0, meleeDmg: 28,
    magSize: 28, maxReserve: 168, reloadTime: 1.4, ammoRefillCost: 35, color: "#3b424c",
  },
  {
    id: "slug", name: "Heavy Slug Rifle", short: "Slug Rifle",
    desc: "Massive anti-armor cannon built to crack Armored Beetles and bosses.",
    shopTier: 3, cost: 680, baseDmg: 58, baseRof: 1.2, pellets: 1, spread: 0.005, range: 98,
    bonusPierce: 4, bonusCrit: 0.2, meleeDmg: 68,
    magSize: 4, maxReserve: 28, reloadTime: 1.85, ammoRefillCost: 40, color: "#2a2e38",
  },
];

export const FPS_WEAPON_MAP: Record<FpsWeaponId, FpsWeaponDef> = Object.fromEntries(
  FPS_WEAPONS.map((w) => [w.id, w]),
) as Record<FpsWeaponId, FpsWeaponDef>;

export function normalizeWeaponId(id: string | undefined): FpsWeaponId {
  if (id === "revolver") return "pistol";
  if (id && id in FPS_WEAPON_MAP) return id as FpsWeaponId;
  return "pistol";
}

export interface FpsShopTierDef {
  tier: 1 | 2 | 3;
  name: string;
  cost: number;
  maxUpgradeLv: number;
  summary: string;
}

export const FPS_SHOP_TIERS: FpsShopTierDef[] = [
  { tier: 1, name: "Tier 1 · Roadside Stand", cost: 0, maxUpgradeLv: 2, summary: "Farm Pistol, Buckshot Shotgun, Gun Upgrades Lv 1–2, Ammo, Grenades & Lures." },
  { tier: 2, name: "Tier 2 · Barn Workshop", cost: 260, maxUpgradeLv: 4, summary: "Unlocks Lever Carbine, Pest-SMG, Gun Upgrades Lv 3–4, Overdrive." },
  { tier: 3, name: "Tier 3 · Master Armory", cost: 540, maxUpgradeLv: 5, summary: "Unlocks Heavy Slug Rifle, Max Gun Upgrades (Lv 5), 15% off supplies & ammo." },
];

export interface FpsWallTierDef {
  tier: 1 | 2 | 3;
  name: string;
  cost: number;        // cost to place one wall
  upgradeCost: number; // explicit shop upgrade cost to reach this tier
  hp: number;
  width: number;
  desc: string;
}

export const FPS_WALL_TIERS: FpsWallTierDef[] = [
  { tier: 1, name: "Timber Barricade", cost: 28, upgradeCost: 0, hp: 180, width: 3.6, desc: "Affordable wooden plank barricade that halts ground bugs and blocks shots." },
  { tier: 2, name: "Reinforced Hay-Iron Wall", cost: 35, upgradeCost: 140, hp: 380, width: 4.0, desc: "Braced timber & hay-iron wall. Upgrades ALL placed walls and future walls." },
  { tier: 3, name: "Iron-Clad Metal Wall", cost: 45, upgradeCost: 280, hp: 720, width: 4.4, desc: "Steel-plated fortress wall built for bosses. Upgrades ALL placed walls." },
];

export type FpsConsumableKind = "grenade" | "lure";

export interface FpsConsumableDef {
  kind: FpsConsumableKind;
  name: string;
  short: string;
  cost: number;
  maxCarry: number;
  desc: string;
}

export const FPS_CONSUMABLES: Record<FpsConsumableKind, FpsConsumableDef> = {
  grenade: {
    kind: "grenade",
    name: "Neem Frag Grenade",
    short: "Frag",
    cost: 35,
    maxCarry: 6,
    desc: "Throwable pest-blast grenade (G / LB). Explodes in a wide AoE burst.",
  },
  lure: {
    kind: "lure",
    name: "Sweet Bud Lure",
    short: "Lure",
    cost: 55,
    maxCarry: 4,
    desc: "Farm monkey-bomb decoy (Q / RB). Glows & attracts nearby pests for 4.5s, then booms!",
  },
};

export type FpsPowerupKind = "rapid" | "damage" | "speed" | "heal" | "cash";

export interface FpsPowerupDef {
  kind: FpsPowerupKind;
  name: string;
  short: string;
  color: string;
  duration: number;
}

export const FPS_POWERUP_DEFS: Record<FpsPowerupKind, FpsPowerupDef> = {
  rapid: { kind: "rapid", name: "Rapid Fire", short: "RAPID", color: "#f5c542", duration: 12 },
  damage: { kind: "damage", name: "Double Damage", short: "2x DMG", color: "#ff4838", duration: 12 },
  speed: { kind: "speed", name: "Speed Boost", short: "SPEED", color: "#42d8f5", duration: 12 },
  heal: { kind: "heal", name: "Field Medkit", short: "HEAL", color: "#52e068", duration: 0 },
  cash: { kind: "cash", name: "Cash Surge", short: "+$75", color: "#ffd84a", duration: 0 },
};

export interface FpsGunState {
  damage: number;
  rof: number;
  spread: number;
  scope: number;
  sap: number;
  weapon: FpsWeaponId;
  ownedWeapons: FpsWeaponId[];
  shopTier: 1 | 2 | 3;
  wallTier: 1 | 2 | 3;
  ammoMag: Record<FpsWeaponId, number>;
  ammoReserve: Record<FpsWeaponId, number>;
  grenades: number;
  lures: number;
  blessingBonusDmg: number;
  blessingBonusHp: number;
}

function makeDefaultAmmoMag(): Record<FpsWeaponId, number> {
  return {
    pistol: FPS_WEAPON_MAP.pistol.magSize,
    shotgun: FPS_WEAPON_MAP.shotgun.magSize,
    carbine: FPS_WEAPON_MAP.carbine.magSize,
    smg: FPS_WEAPON_MAP.smg.magSize,
    slug: FPS_WEAPON_MAP.slug.magSize,
  };
}

function makeDefaultAmmoReserve(): Record<FpsWeaponId, number> {
  return {
    pistol: FPS_WEAPON_MAP.pistol.maxReserve,
    shotgun: FPS_WEAPON_MAP.shotgun.maxReserve,
    carbine: FPS_WEAPON_MAP.carbine.maxReserve,
    smg: FPS_WEAPON_MAP.smg.maxReserve,
    slug: FPS_WEAPON_MAP.slug.maxReserve,
  };
}

export const DEFAULT_GUN: FpsGunState = {
  damage: 0, rof: 0, spread: 0, scope: 0, sap: 0,
  weapon: "pistol", ownedWeapons: ["pistol"], shopTier: 1, wallTier: 1,
  ammoMag: makeDefaultAmmoMag(),
  ammoReserve: makeDefaultAmmoReserve(),
  grenades: 0,
  lures: 0,
  blessingBonusDmg: 0, blessingBonusHp: 0,
};

export interface GunUpgradeDef {
  id: GunUpgradeId;
  name: string;
  short: string;
  desc: string;
  costs: number[];
  statAt: (lv: number) => string;
}

export const GUN_UPGRADES: GunUpgradeDef[] = [
  {
    id: "damage", name: "Heavy Bore Barrel", short: "Damage",
    desc: "More punch per shot. Lv 3+ pierces beetle armor.",
    costs: [80, 160, 280, 450, 700],
    statAt: (lv) => {
      const mul = [1.0, 1.45, 2.0, 2.75, 3.65, 4.8][lv] ?? 4.8;
      const pierce = lv >= 3 ? (lv >= 5 ? 4 : lv >= 4 ? 3 : 2) : 0;
      return pierce ? Math.round(mul * 100) + "% dmg · " + pierce + " AP" : Math.round(mul * 100) + "% dmg";
    },
  },
  {
    id: "rof", name: "Rapid Trigger", short: "Fire Rate",
    desc: "Cycle shots faster for steady suppressive fire.",
    costs: [90, 175, 300, 480, 720],
    statAt: (lv) => Math.round(([1, 1.3, 1.65, 2.05, 2.5, 3.0][lv] ?? 3.0) * 100) + "% ROF",
  },
  {
    id: "spread", name: "Buckshot Choke", short: "Pellets",
    desc: "Adds extra pellets per trigger pull for tight crowd control.",
    costs: [110, 210, 360, 560],
    statAt: (lv) => (lv === 0 ? "Base pellets" : "+" + lv + " extra pellet" + (lv > 1 ? "s" : "")),
  },
  {
    id: "scope", name: "Eagle-Eye Optics", short: "Crit & Camo",
    desc: "Boosts crit chance; Lv 1+ reveals and hits camo pests.",
    costs: [100, 190, 320, 500],
    statAt: (lv) => {
      const crit = [8, 18, 28, 38, 50][lv] ?? 50;
      return crit + "% crit" + (lv >= 1 ? " · Camo" : "");
    },
  },
  {
    id: "sap", name: "Sticky Sap Rounds", short: "Slow & Splash",
    desc: "Coats pests in slowing sap; Lv 2+ adds splash impact.",
    costs: [120, 220, 380, 580],
    statAt: (lv) => {
      const slow = [0, 22, 34, 44, 54][lv] ?? 54;
      const splash = [0, 0, 28, 46, 68][lv] ?? 68;
      return lv === 0 ? "None" : slow + "% slow" + (splash ? " · " + splash + " splash" : "");
    },
  },
];

export interface FpsStrainPerks {
  label: string;
  summary: string;
  moveMul: number;
  rofMul: number;
  dmgMul: number;
  critBonus: number;
  towerDiscount: number;
  calmSlow: number;
  bonusLives: number;
}

export const FPS_STRAIN_PERKS: Record<string, FpsStrainPerks> = {
  sativa: {
    label: "Sativa — Sun Runner",
    summary: "+20% move speed, +25% gun fire rate",
    moveMul: 1.2, rofMul: 1.25, dmgMul: 1.0, critBonus: 0, towerDiscount: 0, calmSlow: 0, bonusLives: 0,
  },
  indica: {
    label: "Indica — Heavy Calm",
    summary: "+20 max plant lives, +35% gun damage, shots slow pests 15%",
    moveMul: 1.0, rofMul: 1.0, dmgMul: 1.35, critBonus: 0, towerDiscount: 0, calmSlow: 0.15, bonusLives: 20,
  },
  ruderalis: {
    label: "Ruderalis — Hardy Hybrid",
    summary: "+15% gun crit chance, 15% cheaper towers & walls",
    moveMul: 1.08, rofMul: 1.08, dmgMul: 1.08, critBonus: 0.15, towerDiscount: 0.15, calmSlow: 0, bonusLives: 0,
  },
};

export function normalizeGunState(raw: Partial<FpsGunState> | null | undefined): FpsGunState {
  const o = (raw ?? {}) as Partial<FpsGunState> & { weapon?: string; ownedWeapons?: string[]; ammoMag?: Record<string, number>; ammoReserve?: Record<string, number> };
  const ownedRaw = Array.isArray(o.ownedWeapons)
    ? o.ownedWeapons.map((w) => normalizeWeaponId(w))
    : ["pistol" as FpsWeaponId];
  const owned: FpsWeaponId[] = Array.from(new Set(["pistol" as FpsWeaponId, ...ownedRaw]));
  const weapon = normalizeWeaponId(o.weapon);
  const shopTier: 1 | 2 | 3 = o.shopTier === 3 ? 3 : o.shopTier === 2 ? 2 : 1;
  const wallTier: 1 | 2 | 3 = o.wallTier === 3 ? 3 : o.wallTier === 2 ? 2 : 1;

  const ammoMag = makeDefaultAmmoMag();
  const ammoReserve = makeDefaultAmmoReserve();
  if (o.ammoMag && typeof o.ammoMag === "object") {
    for (const w of FPS_WEAPONS) {
      const v = o.ammoMag[w.id] ?? (w.id === "pistol" ? o.ammoMag["revolver"] : undefined);
      if (typeof v === "number" && Number.isFinite(v)) ammoMag[w.id] = clampNum(Math.floor(v), 0, w.magSize);
    }
  }
  if (o.ammoReserve && typeof o.ammoReserve === "object") {
    for (const w of FPS_WEAPONS) {
      const v = o.ammoReserve[w.id] ?? (w.id === "pistol" ? o.ammoReserve["revolver"] : undefined);
      if (typeof v === "number" && Number.isFinite(v)) ammoReserve[w.id] = clampNum(Math.floor(v), 0, w.maxReserve);
    }
  }

  return {
    damage: clampNum((o.damage ?? 0) | 0, 0, 5),
    rof: clampNum((o.rof ?? 0) | 0, 0, 5),
    spread: clampNum((o.spread ?? 0) | 0, 0, 4),
    scope: clampNum((o.scope ?? 0) | 0, 0, 4),
    sap: clampNum((o.sap ?? 0) | 0, 0, 4),
    weapon: owned.includes(weapon) ? weapon : "pistol",
    ownedWeapons: owned,
    shopTier,
    wallTier,
    ammoMag,
    ammoReserve,
    grenades: clampNum((o.grenades ?? 0) | 0, 0, FPS_CONSUMABLES.grenade.maxCarry),
    lures: clampNum((o.lures ?? 0) | 0, 0, FPS_CONSUMABLES.lure.maxCarry),
    blessingBonusDmg: typeof o.blessingBonusDmg === "number" && Number.isFinite(o.blessingBonusDmg) ? clampNum(o.blessingBonusDmg, 0, 2.5) : 0,
    blessingBonusHp: typeof o.blessingBonusHp === "number" && Number.isFinite(o.blessingBonusHp) ? clampNum(o.blessingBonusHp | 0, 0, 200) : 0,
  };
}
