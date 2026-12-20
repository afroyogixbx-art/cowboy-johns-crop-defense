export type GameMode = "td" | "fps";

export interface FpsLookSettings {
  sensX: number;      // 0.3 .. 3.0, default 1.0
  sensY: number;      // 0.3 .. 3.0, default 0.85
  invertY: boolean;   // default false
  smoothing: number;  // 0 .. 0.75, default 0.25
  deadzone: number;   // 0.05 .. 0.35, default 0.14
}

export const DEFAULT_FPS_LOOK: FpsLookSettings = {
  sensX: 1.0,
  sensY: 0.85,
  invertY: false,
  smoothing: 0.25,
  deadzone: 0.14,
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
  };
}

export type GunUpgradeId = "damage" | "rof" | "spread" | "scope" | "sap";

export interface FpsGunState {
  damage: number; // 0..5
  rof: number;    // 0..5
  spread: number; // 0..4
  scope: number;  // 0..3
  sap: number;    // 0..3
}

export const DEFAULT_GUN: FpsGunState = {
  damage: 0,
  rof: 0,
  spread: 0,
  scope: 0,
  sap: 0,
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
    id: "damage",
    name: "Heavy Bore Barrel",
    short: "Damage",
    desc: "More punch per shot. Lv 3+ pierces beetle armor.",
    costs: [80, 160, 280, 450, 700],
    statAt: (lv) => {
      const dmg = [10, 15, 22, 32, 46, 65][lv] ?? 65;
      const pierce = lv >= 3 ? (lv >= 5 ? 4 : lv >= 4 ? 3 : 2) : 0;
      return pierce ? `${dmg} dmg · ${pierce} AP` : `${dmg} dmg`;
    },
  },
  {
    id: "rof",
    name: "Rapid Lever Action",
    short: "Fire Rate",
    desc: "Cycle shots faster for steady suppressive fire.",
    costs: [90, 175, 300, 480, 720],
    statAt: (lv) => `${([3.2, 4.2, 5.4, 6.8, 8.5, 10.5][lv] ?? 10.5).toFixed(1)}/s`,
  },
  {
    id: "spread",
    name: "Buckshot Choke",
    short: "Pellets",
    desc: "Fires extra pellets per shot to shred swarms and flyers.",
    costs: [140, 280, 500, 820],
    statAt: (lv) => `${lv + 1} pellet${lv > 0 ? "s" : ""}`,
  },
  {
    id: "scope",
    name: "UV Spotter Sight",
    short: "UV & Crit",
    desc: "Lv 1 hits hidden Mildew. Lv 2 adds crits. Lv 3 shreds flyers & bosses.",
    costs: [110, 240, 450],
    statAt: (lv) => ["Iron sight", "UV sight", "UV + 25% crit", "UV + 25% crit + 50% Air/Boss"][lv] ?? "Max",
  },
  {
    id: "sap",
    name: "Sticky Sap Rounds",
    short: "Splash",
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
    label: "Sativa — Quickdraw Runner",
    summary: "+25% move speed, +25% gun fire rate",
    moveMul: 1.25,
    rofMul: 1.25,
    dmgMul: 1.0,
    critBonus: 0,
    towerDiscount: 0,
    calmSlow: 0,
    bonusLives: 0,
  },
  indica: {
    label: "Indica — Heavy Calm",
    summary: "+35% gun damage, shots calm/slow pests, +20 max plant HP",
    moveMul: 0.96,
    rofMul: 1.0,
    dmgMul: 1.35,
    critBonus: 0,
    towerDiscount: 0,
    calmSlow: 0.18,
    bonusLives: 20,
  },
  ruderalis: {
    label: "Ruderalis (Hybrid) — Hardy Tinkerer",
    summary: "+12% move, +15% dmg, +15% crit, 15% cheaper towers & upgrades",
    moveMul: 1.12,
    rofMul: 1.05,
    dmgMul: 1.15,
    critBonus: 0.15,
    towerDiscount: 0.15,
    calmSlow: 0,
    bonusLives: 0,
  },
};

export function normalizeGunState(raw: Partial<FpsGunState> | null | undefined): FpsGunState {
  const g = raw ?? {};
  return {
    damage: typeof g.damage === "number" ? clampNum(Math.floor(g.damage), 0, 5) : 0,
    rof: typeof g.rof === "number" ? clampNum(Math.floor(g.rof), 0, 5) : 0,
    spread: typeof g.spread === "number" ? clampNum(Math.floor(g.spread), 0, 4) : 0,
    scope: typeof g.scope === "number" ? clampNum(Math.floor(g.scope), 0, 3) : 0,
    sap: typeof g.sap === "number" ? clampNum(Math.floor(g.sap), 0, 3) : 0,
  };
}
