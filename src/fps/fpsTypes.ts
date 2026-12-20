export type GameMode = "td" | "fps";

export interface FpsLookSettings {
  sensX: number;      // 0.3 .. 3.0, default 1.0
  sensY: number;      // 0.3 .. 3.0, default 0.85
  invertY: boolean;   // default false
  smoothing: number;  // 0 .. 0.75, default 0.25
  deadzone: number;   // 0.05 .. 0.35, default 0.14
  aimAssist: boolean; // mild reticle slowdown + soft pull, default true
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
export type FpsWeaponId = "revolver" | "shotgun" | "carbine" | "smg" | "slug";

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
  color: string;
}

export const FPS_WEAPONS: FpsWeaponDef[] = [
  {
    id: "revolver", name: "Farm Revolver", short: "Revolver",
    desc: "Dependable starter sidearm. Crisp shots and a sturdy brass grip.",
    shopTier: 1, cost: 0, baseDmg: 10, baseRof: 3.2, pellets: 1, spread: 0.015, range: 84,
    bonusPierce: 0, bonusCrit: 0, meleeDmg: 26, color: "#c8a048",
  },
  {
    id: "shotgun", name: "Buckshot Shotgun", short: "Shotgun",
    desc: "Double-barrel scattergun. Blasts 5 pellets to shred close swarms.",
    shopTier: 1, cost: 180, baseDmg: 7, baseRof: 1.55, pellets: 5, spread: 0.075, range: 64,
    bonusPierce: 1, bonusCrit: 0, meleeDmg: 36, color: "#7a4d2c",
  },
  {
    id: "carbine", name: "Lever-Action Carbine", short: "Carbine",
    desc: "Long-range ranch rifle with built-in armor pierce for beetles.",
    shopTier: 2, cost: 340, baseDmg: 24, baseRof: 2.4, pellets: 1, spread: 0.008, range: 84,
    bonusPierce: 2, bonusCrit: 0.08, meleeDmg: 40, color: "#9a6c3a",
  },
  {
    id: "smg", name: "Rapid Pest-SMG", short: "Pest-SMG",
    desc: "Full-auto spray machine for mowing down fast aphids and flyers.",
    shopTier: 2, cost: 420, baseDmg: 9, baseRof: 8.4, pellets: 1, spread: 0.032, range: 52,
    bonusPierce: 0, bonusCrit: 0, meleeDmg: 28, color: "#3b424c",
  },
  {
    id: "slug", name: "Heavy Slug Rifle", short: "Slug Rifle",
    desc: "Massive anti-armor cannon built to crack Armored Beetles and bosses.",
    shopTier: 3, cost: 680, baseDmg: 58, baseRof: 1.2, pellets: 1, spread: 0.005, range: 98,
    bonusPierce: 4, bonusCrit: 0.2, meleeDmg: 68, color: "#2a2e38",
  },
];

export const FPS_WEAPON_MAP: Record<FpsWeaponId, FpsWeaponDef> = Object.fromEntries(
  FPS_WEAPONS.map((w) => [w.id, w]),
) as Record<FpsWeaponId, FpsWeaponDef>;

export interface FpsShopTierDef {
  tier: 1 | 2 | 3;
  name: string;
  cost: number;
  maxUpgradeLv: number;
  summary: string;
}

export const FPS_SHOP_TIERS: FpsShopTierDef[] = [
  { tier: 1, name: "Tier 1 · Roadside Stand", cost: 0, maxUpgradeLv: 2, summary: "Farm Revolver, Buckshot Shotgun, Gun Upgrades Lv 1–2, Timber Wall, Supplies." },
  { tier: 2, name: "Tier 2 · Barn Workshop", cost: 260, maxUpgradeLv: 4, summary: "Unlocks Lever Carbine, Pest-SMG, Gun Upgrades Lv 3–4, Reinforced Wall, Overdrive." },
  { tier: 3, name: "Tier 3 · Master Armory", cost: 540, maxUpgradeLv: 5, summary: "Unlocks Heavy Slug Rifle, Max Gun Upgrades (Lv 5), Iron-Clad Wall, 15% off supplies." },
];

export interface FpsWallTierDef {
  tier: 1 | 2 | 3;
  name: string;
  cost: number;
  hp: number;
  width: number;
  desc: string;
}

export const FPS_WALL_TIERS: FpsWallTierDef[] = [
  { tier: 1, name: "Timber Barricade", cost: 60, hp: 180, width: 3.6, desc: "Sturdy plank wall that halts ground bugs and blocks bug shots." },
  { tier: 2, name: "Reinforced Hay Wall", cost: 130, hp: 380, width: 4.0, desc: "Braced timber & hay barricade. Holds back armored beetles." },
  { tier: 3, name: "Iron-Clad Barricade", cost: 240, hp: 720, width: 4.4, desc: "Steel-plated farm fortress wall built for bosses." },
];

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
  blessingBonusDmg: number;
  blessingBonusHp: number;
}

export const DEFAULT_GUN: FpsGunState = {
  damage: 0, rof: 0, spread: 0, scope: 0, sap: 0,
  weapon: "revolver", ownedWeapons: ["revolver"], shopTier: 1,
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
    id: "rof", name: "Rapid Lever Action", short: "Fire Rate",
    desc: "Cycle shots faster for steady suppressive fire.",
    costs: [90, 175, 300, 480, 720],
    statAt: (lv) => Math.round(([1, 1.3, 1.65, 2.05, 2.5, 3.0][lv] ?? 3.0) * 100) + "% ROF",
  },
  {
    id: "spread", name: "Buckshot Choke", short: "Pellets",
    desc: "Adds extra pellets per shot to shred swarms and flyers.",
    costs: [140, 280, 500, 820],
    statAt: (lv) => "+" + lv + " extra pellet" + (lv === 1 ? "" : "s"),
  },
  {
    id: "scope", name: "UV Spotter Sight", short: "UV & Crit",
    desc: "Lv 1 hits hidden Mildew. Lv 2 adds crits. Lv 3 shreds flyers & bosses.",
    costs: [110, 240, 450],
    statAt: (lv) => ["Iron sight", "UV sight", "UV + 25% crit", "UV + 25% crit + 50% Air/Boss"][lv] ?? "Max",
  },
  {
    id: "sap", name: "Sticky Sap Rounds", short: "Splash",
    desc: "Rounds burst in sticky sap that damages and slows nearby pests.",
    costs: [160, 340, 620],
    statAt: (lv) => ["None", "1.8m sap", "2.8m sap", "4.0m sap"][lv] ?? "Max",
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

export const FPS_STRAIN_PERKS: Record<"sativa" | "indica" | "ruderalis", FpsStrainPerks> = {
  sativa: {
    label: "Sativa — Quickdraw Runner", summary: "+25% move speed, +25% gun fire rate",
    moveMul: 1.25, rofMul: 1.25, dmgMul: 1.0, critBonus: 0, towerDiscount: 0, calmSlow: 0, bonusLives: 0,
  },
  indica: {
    label: "Indica — Heavy Calm", summary: "+20 max plant lives, +35% gun damage, shots slow pests 15%",
    moveMul: 1.0, rofMul: 1.0, dmgMul: 1.35, critBonus: 0, towerDiscount: 0, calmSlow: 0.15, bonusLives: 20,
  },
  ruderalis: {
    label: "Ruderalis (Hybrid) — Wild Marksman", summary: "+18% crit chance, +12% speed & fire rate, 15% cheaper towers",
    moveMul: 1.12, rofMul: 1.12, dmgMul: 1.08, critBonus: 0.18, towerDiscount: 0.15, calmSlow: 0, bonusLives: 10,
  },
};

export function normalizeGunState(raw: Partial<FpsGunState> | null | undefined): FpsGunState {
  const o = raw ?? {};
  const validWeapons: FpsWeaponId[] = ["revolver", "shotgun", "carbine", "smg", "slug"];
  const owned: FpsWeaponId[] = Array.isArray(o.ownedWeapons)
    ? Array.from(new Set(o.ownedWeapons.filter((w): w is FpsWeaponId => validWeapons.includes(w as FpsWeaponId))))
    : ["revolver"];
  if (!owned.includes("revolver")) owned.unshift("revolver");
  const weapon: FpsWeaponId = validWeapons.includes(o.weapon as FpsWeaponId) && owned.includes(o.weapon as FpsWeaponId)
    ? (o.weapon as FpsWeaponId) : "revolver";
  const st = o.shopTier === 3 ? 3 : o.shopTier === 2 ? 2 : 1;
  return {
    damage: typeof o.damage === "number" ? clampNum(Math.floor(o.damage), 0, 5) : 0,
    rof: typeof o.rof === "number" ? clampNum(Math.floor(o.rof), 0, 5) : 0,
    spread: typeof o.spread === "number" ? clampNum(Math.floor(o.spread), 0, 4) : 0,
    scope: typeof o.scope === "number" ? clampNum(Math.floor(o.scope), 0, 3) : 0,
    sap: typeof o.sap === "number" ? clampNum(Math.floor(o.sap), 0, 3) : 0,
    weapon,
    ownedWeapons: owned,
    shopTier: st,
    blessingBonusDmg: typeof o.blessingBonusDmg === "number" && Number.isFinite(o.blessingBonusDmg) ? clampNum(o.blessingBonusDmg, 0, 2) : 0,
    blessingBonusHp: typeof o.blessingBonusHp === "number" && Number.isFinite(o.blessingBonusHp) ? clampNum(Math.floor(o.blessingBonusHp), 0, 200) : 0,
  };
}
