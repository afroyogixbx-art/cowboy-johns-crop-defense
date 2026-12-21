import { useState, useEffect, useRef, useCallback, useGrokTheme } from "./grok";
import type { CSSProperties, ChangeEvent, ReactNode } from "./grok";
import { DEFAULT_FPS_LOOK, FPS_CONSUMABLES, FPS_SHOP_TIERS, FPS_STRAIN_PERKS, FPS_WALL_TIERS, FPS_WEAPON_MAP, FPS_WEAPONS, GUN_UPGRADES, normalizeGunState, normalizeLookSettings, normalizeWeaponId } from "./fps/fpsTypes";
import type { FpsConsumableKind, FpsGunState, FpsLookSettings, FpsPowerupKind, FpsWeaponId, GameMode, GunUpgradeId } from "./fps/fpsTypes";
import { FpsGamepadPoller } from "./fps/fpsGamepad";
import type { VirtualGamepadOverride } from "./fps/fpsGamepad";
import { canOpenFpsShop, createFpsState, ensureFpsEmergencyAmmo, ensureFpsEnemyMeta, FIELD_D as FPS_FIELD_D, FIELD_W as FPS_FIELD_W, fireFpsGun, FPS_BARN, FPS_BURROWS, FPS_OFF_X, FPS_OFF_Z, FPS_PROPS, FPS_SIM_BOUNDS, fpsEnemyHpMul, fpsScaleWaveGroups, fpsSpawnGapMul, fpsWaveLeadIn, FPS_PLANT_SIM, updateFpsBurrowAlerts, fpsPowerupDropChance, getCombinedStrainPerks, getWallTierDef, gunUpgradeCost, isGunUpgradeLockedByShopTier, maybeDropPowerup, performFpsMelee, placeFpsWall, refillAllFpsAmmo, refillFpsWeaponAmmo, simToFpsX, simToFpsZ, spawnFpsPowerup, startFpsReload, stepFpsEnemyBehavior, stepFpsPowerups, stepFpsProjectiles, stepFpsThrowables, stepPlayerMovementAndLook, throwFpsConsumable, updateFpsAimTargets, upgradeAllFpsWalls } from "./fps/fpsEngine";
import type { FpsSimEnemy, FpsState } from "./fps/fpsEngine";
import { FpsWorldRenderer } from "./fps/fpsRenderer";
import { FpsHud } from "./fps/fpsHud";
import { buildOrUpgradeLab, performWorldInteract, sellLabBatches, serializeWorldLife, stepWorldLife, supplyTheLab } from "./fps/fpsWorldLife";
import type { FpsWorldLifePersist } from "./fps/fpsWorldLife";
import type { FpsPlacedTowerInfo, FpsTowerOption } from "./fps/fpsHud";

/* ============================================================
   Cowboy John's Crop Defense
   Mobile-first tower defense. Import surface matches grok/canvas.
   ============================================================ */

type Screen = "title" | "help" | "play" | "paused" | "victory" | "defeat";
type TowerId = "ladybug" | "neem" | "sticky" | "scarecrow" | "mantis" | "predatory" | "uv" | "duster" | "hummingbird" | "garlic" | "martin" | "burdock";
type Strain = "sativa" | "indica" | "ruderalis";
type CropId = "clover" | "sativaCrop" | "indicaCrop" | "ruderalCrop";
interface Crop { id: number; kind: CropId; x: number; y: number; born: number }
type EnemyId = "mite" | "aphid" | "beetle" | "caterpillar" | "inchworm" | "gnat" | "mildew" | "queen" | "locust" | "king" | "joe";
type Speaker = "john" | "joe" | "narrator";
type TargetMode = "first" | "last" | "close" | "strong";
type PendingPlace = { kind: TowerId; x: number; y: number; okX: number; okY: number; drag: boolean };
type Pt = { x: number; y: number };

interface Upg { name: string; desc: string; cost: number }
interface TowerDef {
  id: TowerId; name: string; short: string; cost: number; role: string; onPath: boolean; key: string; color: string;
  paths: [Upg[], Upg[]]; strain?: Strain;
}
interface EnemyDef {
  id: EnemyId; name: string; hp: number; spd: number; reward: number; leak: number; r: number;
  flying?: boolean; camo?: boolean; armor?: number; split?: { id: EnemyId; n: number }; boss?: boolean;
}
interface TStats {
  range: number; rof: number; dmg: number; air: boolean; camo: boolean; pierce: number; slow: number; slowT: number;
  cone: number; targets: number; detectAura: number; dot: number; dotT: number; stacks: number; splash: number;
  projectile: boolean; pSpeed: number; onPath: boolean; charges: number; planeCd: number; planeDmg: number; planeN: number;
  execute: number; stun: number; bounce: number; bonus: Partial<Record<EnemyId, number>>; instaSmall: boolean;
  spread: number; burn: number; camoDmg: number; permanent: boolean;
  /** Only targets flying pests (Purple Martin House until Ground Swoop). */
  airOnly: boolean;
  /** Burdock burrs: extra damage taken by a burred pest (0.15 = +15%) and how long a burr sticks. */
  burr: number; burrT: number;
}
interface Tower {
  id: number; kind: TowerId; x: number; y: number; a: number; b: number; tgt: TargetMode;
  cd: number; charges: number; spent: number; lastAng: number; anim?: number;
  /** Entourage Effect hit counter toward the next Haze Burst (not saved). */
  combo?: number;
}
interface Enemy {
  id: number; kind: EnemyId; dist: number; hp: number; max: number; r: number; slow: number; slowT: number;
  stun: number; dots: { dps: number; t: number }[]; armor: number; born: number; leak: number; reward: number;
  flying: boolean; camo: boolean; split?: { id: EnemyId; n: number }; boss: boolean; spawnT: number; hitT: number;
  x: number; y: number; ang: number; spd: number;
  /** Ruderalis: burr (Burdock) and nettle-sting damage-taken bonuses, with their timers. */
  vuln?: number; vulnT?: number; stingT?: number;
  /** Entourage Effect: how long this pest stays "calmed" (Lavender / Garlic / Haze Burst). */
  calmT?: number;
}
interface Shot {
  id: number; x: number; y: number; vx: number; vy: number; dmg: number; pierce: number; splash: number;
  life: number; kind: "bullet" | "beam" | "slash" | "bomb" | "spray" | "dust"; target?: number; bounce: number; camoOk: boolean; airOk: boolean; color: string; r: number;
  /** Tower that fired it (for the Entourage Effect). */
  from?: number;
}
interface Plane { id: number; x: number; y: number; vx: number; vy: number; drops: number; gap: number; t: number; dmg: number; splash: number; pierce: number; camoOk: boolean; pathDust: boolean; ang: number }
interface FloatT { id: number; x: number; y: number; text: string; c: string; t: number; max: number }
interface Fx { id: number; x: number; y: number; t: number; max: number; kind: "puff" | "flash" | "ring" | "slash" | "spark" | "splat" | "spray" | "bug"; c: string; r: number; ang?: number }
interface SpawnG { kind: EnemyId; n: number; gap: number; delay: number }
interface JohnMsg { text: string; t: number; modal: boolean; who?: Speaker; beat?: "intro" | "joeHello" | "reveal" | "johnReact" }
interface Cutscene { kind: "betrayal"; t: number; phase: 0 | 1 | 2 }
interface SaveData {
  v: 1; mapId: string; wave: number; cash: number; lives: number; maxLives: number; won40: boolean;
  towers: { kind: TowerId; x: number; y: number; a: number; b: number; tgt: TargetMode; charges: number; spent: number }[];
  seen: EnemyId[]; revealed?: boolean; freeUsed?: boolean; speed?: number;
  strain?: Strain; crops?: { kind: CropId; x: number; y: number }[]; planting?: boolean;
  /** Harvest Blessings (added later; old saves simply have none). */
  blessings?: BlessPick[]; bc?: BlessCharges; blessOffer?: BlessPick[] | null;
  /** Wave-10 plant mutation (added later; old saves have none). */
  mut?: Strain; mutOffer?: Strain[] | null;
  /** Optional First-Person mode & gun upgrades (old saves omit these). */
  mode?: GameMode; gun?: FpsGunState; worldLife?: FpsWorldLifePersist;
}
type BlessId = "tier" | "dust" | "shield" | "buff" | "lasso" | "roots";
interface BlessPick { id: BlessId; kind?: TowerId }
interface BlessCharges { tier: number; dust: number; lasso: number; shield: number }
interface Sim {
  screen: Screen; mapId: string; wave: number; waving: boolean; cash: number; lives: number; maxLives: number;
  speed: number; towers: Tower[]; enemies: Enemy[]; shots: Shot[]; planes: Plane[]; floats: FloatT[]; fx: Fx[];
  spawnQ: { at: number; kind: EnemyId }[]; waveT: number; selected: number | null; placing: TowerId | null;
  pendingPlace: PendingPlace | null; hover: Pt | null; john: JohnMsg | null; intro: boolean; won40: boolean; time: number; uid: number;
  seen: EnemyId[]; dirty: boolean; over: boolean; pendingEnd: number; shake: number;
  revealed: boolean; joeHere: boolean; johnHere: boolean;
  freeUsed: boolean; cut: Cutscene | null;
  strain: Strain | null; crops: Crop[]; planting: boolean; placingCrop: CropId | null;
  /** Crop whose reach ring is shown because the player tapped it (not saved). */
  selCrop: number | null;
  /** Harvest Blessings picked so far, their charges, the open pick-1-of-3 card, and the Dust Storm timer. */
  blessings: BlessPick[]; bc: BlessCharges; blessOffer: BlessPick[] | null; dustT: number;
  /** Wave-10 plant mutation: the second strain growing beside the plant, the open pick card, and when it sprouted (not saved). */
  mut: Strain | null; mutOffer: Strain[] | null; mutBorn: number;
  /** First-Person shooter mode flag and runtime FPS state. */
  fpsMode: boolean; fps: FpsState;
}

const WW = 1000, WH = 800, PATH_W = 44, START_CASH = 0, START_LIVES = 100, MAX_WAVE = 40, SAVE_KEY = "cjcd-save-v1", CODE_PFX = "CJ1.";
const TARGETS: TargetMode[] = ["first", "last", "close", "strong"];
const MAP_ID = "johns-south-field";

const PATH_RAW: Pt[] = [
  { x: -30, y: 250 }, { x: 90, y: 250 }, { x: 280, y: 248 }, { x: 470, y: 250 },
  { x: 550, y: 280 }, { x: 590, y: 350 }, { x: 588, y: 450 }, { x: 540, y: 520 },
  { x: 430, y: 555 }, { x: 280, y: 565 }, { x: 180, y: 568 }, { x: 130, y: 610 },
  { x: 118, y: 680 }, { x: 170, y: 735 }, { x: 280, y: 758 }, { x: 480, y: 762 },
  { x: 680, y: 740 }, { x: 800, y: 680 }, { x: 860, y: 580 }, { x: 885, y: 490 },
  { x: 920, y: 430 }, { x: 970, y: 410 },
];
const PLANT: Pt = { x: 958, y: 408 };
const JOE_SPOT: Pt = { x: 108, y: 198 };
const JOHN_SPOT: Pt = { x: 655, y: 195 };
const JOE_LINE = "A cup of Joe never hurt anything, right?";
const BARN = { x: 720, y: 18, w: 210, h: 150 };
const POND = { x: 78, y: 418, r: 64 };
const NOBUILD: { x: number; y: number; r?: number; w?: number; h?: number }[] = [
  { x: BARN.x, y: BARN.y, w: BARN.w, h: BARN.h },
  { x: PLANT.x, y: PLANT.y, r: 62 },
  { x: POND.x, y: POND.y, r: POND.r },
];

const TOWERS: TowerDef[] = [
  { id: "ladybug", name: "Ladybug Nest", short: "Ladybug", cost: 140, role: "Eats mites and small pests.", onPath: false, key: "1", color: "#c43c2c",
    paths: [
      [{ name: "Hungry Brood", desc: "Ladybugs strike 30% faster.", cost: 130 }, { name: "Swarm", desc: "Two ladybugs hunt at once.", cost: 270 }, { name: "Colony", desc: "Three hunters and a wider range.", cost: 680 }, { name: "Blight Feast", desc: "Tiny pests are snapped up instantly.", cost: 1870 }],
      [{ name: "Strong Jaws", desc: "+4 damage per bite.", cost: 135 }, { name: "Iron Mandibles", desc: "Chew through armor.", cost: 325 }, { name: "Sky Leap", desc: "Ladybugs can pounce on flying pests.", cost: 810 }, { name: "Apex Predator", desc: "Brutal bites that finish wounded foes.", cost: 2210 }],
    ] },
  { id: "neem", name: "Neem Oil Sprayer", short: "Neem", cost: 200, role: "Cone of oil that slows a pack.", onPath: false, key: "2", color: "#5a8a2a",
    paths: [
      [{ name: "Wide Fan", desc: "A much broader spray cone.", cost: 155 }, { name: "Heavy Mist", desc: "The mist reaches flying pests and clings longer.", cost: 340 }, { name: "Sap Flood", desc: "Pests crawl through heavy, lasting sap.", cost: 810 }, { name: "Amber Prison", desc: "Soaked pests are briefly stuck fast.", cost: 2380 }],
      [{ name: "Caustic Mix", desc: "The oil burns as it coats.", cost: 170 }, { name: "Toxin Vat", desc: "Stronger burn, longer tick.", cost: 385 }, { name: "Blight Sight", desc: "Reveals mildew and scorches it.", cost: 850 }, { name: "Harvest Burn", desc: "A devastating, widening spray.", cost: 2550 }],
    ] },
  { id: "sticky", name: "Sticky Trap", short: "Trap", cost: 50, role: "On-path glue. Slows, then wears out.", onPath: true, key: "3", color: "#e0a84a",
    paths: [
      [{ name: "Extra Glue", desc: "Holds twice as many pests.", cost: 70 }, { name: "Tarpit", desc: "A deep, lasting pit of sap.", cost: 170 }, { name: "Webbed Pit", desc: "Pests that step in are briefly stopped.", cost: 425 }, { name: "Endless Sap", desc: "The trap no longer wears out.", cost: 1020 }],
      [{ name: "Barbs", desc: "Glue-covered thorns deal damage.", cost: 70 }, { name: "Spike Pot", desc: "Heavier spikes, some armor bite.", cost: 185 }, { name: "Bear Trap", desc: "A sharp snap stuns the caught.", cost: 470 }, { name: "Thresher", desc: "A grinding damage zone on the path.", cost: 1190 }],
    ] },
  { id: "scarecrow", name: "Scarecrow Gunslinger", short: "Gunslinger", cost: 340, role: "Long-range revolver, one shot at a time.", onPath: false, key: "4", color: "#c47a2c",
    paths: [
      [{ name: "Quick Draw", desc: "Fires much faster.", cost: 215 }, { name: "Fan the Hammer", desc: "Faster still, and can wing flying pests.", cost: 470 }, { name: "Dual Wield", desc: "Two revolvers, two shots.", cost: 1105 }, { name: "Ricochet", desc: "Bullets bounce to a nearby pest.", cost: 2720 }],
      [{ name: "Long Barrel", desc: "More range and punch.", cost: 240 }, { name: "Hollow Point", desc: "Pierces armor.", cost: 555 }, { name: "Deadeye", desc: "Sees mildew. Chance of a critical shot.", cost: 1275 }, { name: "High Noon", desc: "A long, heavy snipe.", cost: 3230 }],
    ] },
  { id: "mantis", name: "Praying Mantis Post", short: "Mantis", cost: 280, role: "Short-range melee slashes.", onPath: false, key: "5", color: "#6a9a3a",
    paths: [
      [{ name: "Fast Claws", desc: "Strikes much faster.", cost: 185 }, { name: "Cleave", desc: "Hits up to three pests in reach.", cost: 425 }, { name: "Whirlwind", desc: "Slices every pest in range.", cost: 935 }, { name: "Dance of Blades", desc: "A blur of claws and a longer reach.", cost: 2380 }],
      [{ name: "Piercing Hook", desc: "Heavier blades.", cost: 215 }, { name: "Armor Crack", desc: "Rips through shells.", cost: 510 }, { name: "Execute", desc: "Finishes wounded (non-boss) pests.", cost: 1190 }, { name: "Reaper", desc: "Devastating slashes, even on bosses.", cost: 2975 }],
    ] },
  { id: "predatory", name: "Predatory Mite Release", short: "Predators", cost: 240, role: "Releases mites that chew over time.", onPath: false, key: "6", color: "#8a5a2a",
    paths: [
      [{ name: "Brood Box", desc: "Two stacks of mites at once.", cost: 170 }, { name: "Infest", desc: "Three stacks, applied faster.", cost: 410 }, { name: "Plague Jump", desc: "Mites leap to a nearby pest on death.", cost: 935 }, { name: "Pandemic", desc: "Longer infestations that jump farther.", cost: 2465 }],
      [{ name: "Vicious Strain", desc: "Much stronger chewing.", cost: 185 }, { name: "Winged Mites", desc: "They can catch flying pests.", cost: 440 }, { name: "Burrowers", desc: "Ignore armor and find mildew.", cost: 1020 }, { name: "Hemorrhage", desc: "Brutal chew, bursting as they finish.", cost: 2635 }],
    ] },
  { id: "uv", name: "UV Lamp", short: "UV Lamp", cost: 380, role: "Reveals mildew and burns pests.", onPath: false, key: "7", color: "#7a5cff",
    paths: [
      [{ name: "Floodlight", desc: "A wider detection and burn range.", cost: 240 }, { name: "Beacon", desc: "Nearby towers can see mildew too.", cost: 525 }, { name: "Watchtower", desc: "A large detect aura and a hotter lamp.", cost: 1275 }, { name: "Sunburst", desc: "Periodic pulse that scorches hidden pests.", cost: 3060 }],
      [{ name: "UV Burn", desc: "Hotter light, especially on mildew.", cost: 255 }, { name: "Sterilizer", desc: "A lingering burn.", cost: 595 }, { name: "Scorch Beam", desc: "The beam leaps to a second pest.", cost: 1360 }, { name: "Solar Flare", desc: "A fierce, chaining flare.", cost: 3400 }],
    ] },
  { id: "duster", name: "Crop Duster", short: "Duster", cost: 640, role: "A biplane runs the field on a timer.", onPath: false, key: "8", color: "#4a7ab0",
    paths: [
      [{ name: "Frequent Runs", desc: "The plane comes around sooner.", cost: 340 }, { name: "Crop Cover", desc: "More drops, and they find mildew.", cost: 765 }, { name: "Carpet Run", desc: "Bombs the whole dirt path.", cost: 1870 }, { name: "Air Show", desc: "Two planes, very often.", cost: 4250 }],
      [{ name: "Payload", desc: "Heavier dust charges.", cost: 385 }, { name: "Bunker Buster", desc: "Bigger blasts that bite armor.", cost: 850 }, { name: "Tank Buster", desc: "Devastating vs shells and bosses.", cost: 2040 }, { name: "Harvest Moon", desc: "A massive, burning payload.", cost: 4760 }],
    ] },
  { id: "martin", name: "Purple Martin House", short: "Martins", cost: 120, role: "Cheap anti-air. Martins only hunt flying pests — they ignore anything on the ground.", onPath: false, key: "9", color: "#5a4a9a",
    paths: [
      [{ name: "Bigger Colony", desc: "Martins dive 25% more often.", cost: 110 }, { name: "Second Gourd", desc: "Two martins hunt at once.", cost: 260 }, { name: "Dawn Patrol", desc: "Three martins and a wider sky.", cost: 640 }, { name: "Sky Sweep", desc: "Relentless, harder-hitting dives.", cost: 1600 }],
      [{ name: "Sharp Beaks", desc: "+4 damage per dive.", cost: 130 }, { name: "Locust Hunters", desc: "Beaks punch through armor; extra damage to locusts.", cost: 300 }, { name: "Ground Swoop", desc: "Martins also snatch pests off the ground.", cost: 720 }, { name: "Raptor Martins", desc: "Huge dives that shred bosses.", cost: 1800 }],
    ] },
  { id: "hummingbird", name: "Hummingbird Feeder", short: "Hummer", cost: 320, role: "Sativa only. Quick, long-reaching jabs that catch flyers.", onPath: false, key: "0", color: "#d0405a", strain: "sativa",
    paths: [
      [{ name: "Nectar Rush", desc: "Jabs 25% faster.", cost: 190 }, { name: "Second Feeder", desc: "Two hummingbirds dart at once.", cost: 430 }, { name: "Hover Swarm", desc: "Three birds and a wider patrol.", cost: 1020 }, { name: "Sugar High", desc: "A blur of beaks — much faster, harder jabs.", cost: 2650 }],
      [{ name: "Keen Eyes", desc: "More range and a sharper beak.", cost: 210 }, { name: "Needle Beak", desc: "Pierces armor.", cost: 470 }, { name: "Glint Sight", desc: "Spots mildew.", cost: 1100 }, { name: "Ruby Throat", desc: "Huge reach and punishing jabs.", cost: 2900 }],
    ] },
  { id: "garlic", name: "Garlic Smudge Pot", short: "Smudge Pot", cost: 320, role: "Indica only. Heavy, calming smoke slows and stings every pest nearby.", onPath: false, key: "0", color: "#8a8478", strain: "indica",
    paths: [
      [{ name: "Deep Calm", desc: "The smoke slows pests harder and longer.", cost: 180 }, { name: "Heavy Haze", desc: "A wider cloud that reaches flying pests.", cost: 420 }, { name: "Drowsy Fog", desc: "Pests in the smoke nod off for a moment.", cost: 990 }, { name: "Couch Lock", desc: "A thick, lasting stupor.", cost: 2600 }],
      [{ name: "Pungent", desc: "Stronger, stinging smoke.", cost: 200 }, { name: "Sulfur Mix", desc: "Bites armor and lingers.", cost: 460 }, { name: "Wide Plume", desc: "A bigger cloud that finds mildew.", cost: 1080 }, { name: "Knockout Blend", desc: "A brutal, burning cloud.", cost: 2850 }],
    ] },
  { id: "burdock", name: "Burdock Burr Sling", short: "Burr Sling", cost: 320, role: "Ruderalis only. Slings hooked burrs that stick to pests — a burred pest takes extra damage from everything.", onPath: false, key: "0", color: "#a0642e", strain: "ruderalis",
    paths: [
      [{ name: "Hooked Barbs", desc: "Burrs cling longer and weaken more.", cost: 180 }, { name: "Twin Sling", desc: "Two burrs at once.", cost: 420 }, { name: "Burr Storm", desc: "Burrs burst and stick to every pest nearby.", cost: 1000 }, { name: "Velcro Lock", desc: "Burred pests get stuck fast for a moment.", cost: 2600 }],
      [{ name: "Heavy Burrs", desc: "+5 damage per burr.", cost: 200 }, { name: "Barbed Hooks", desc: "Burrs tear through armor.", cost: 450 }, { name: "Long Sling", desc: "More range; reaches flyers and mildew.", cost: 1050 }, { name: "Thornstorm", desc: "Brutal burrs that keep tearing.", cost: 2800 }],
    ] },
];

/* ---------- strains & crops (pre-game planting) ---------- */
interface CropDef { id: CropId; name: string; short: string; desc: string; strain?: Strain; r: number }
const CROPS: Record<CropId, CropDef> = {
  clover: { id: "clover", name: "Clover Cover", short: "Clover", desc: "+$10 every time you clear a wave.", r: 0 },
  sativaCrop: { id: "sativaCrop", name: "Sunflower", short: "Sunflower", desc: "Towers in its glow strike 6% faster.", strain: "sativa", r: 110 },
  indicaCrop: { id: "indicaCrop", name: "Lavender", short: "Lavender", desc: "Pests passing its scent crawl 14% slower.", strain: "indica", r: 110 },
  ruderalCrop: { id: "ruderalCrop", name: "Stinging Nettle", short: "Nettle", desc: "Pests brushing its stinging hairs take 12% more damage from everything.", strain: "ruderalis", r: 100 },
};
const CIDS = Object.keys(CROPS) as CropId[];
const MAX_CROPS = 2, CLOVER_BONUS = 10, SUN_MUL = 1.06, LAV_MUL = 0.86, NETTLE_VULN = 0.12;
const STRAINS: Record<Strain, { name: string; tag: string; tower: TowerId; crop: CropId }> = {
  sativa: { name: "Sativa", tag: "Tall, airy and energetic — speed and reach.", tower: "hummingbird", crop: "sativaCrop" },
  indica: { name: "Indica", tag: "Short, dense and calming — slow, area and staying power.", tower: "garlic", crop: "indicaCrop" },
  ruderalis: { name: "Ruderalis", tag: "Wild, hardy and self-flowering — thorns and burrs that weaken anything they touch.", tower: "burdock", crop: "ruderalCrop" },
};
const STRAIN_IDS: Strain[] = ["sativa", "indica", "ruderalis"];
/** Card edge, card fill and shop-outline colours per strain (Ruderalis is copper). */
const STRAIN_COL: Record<Strain, { edge: string; bg: string; line: string }> = {
  sativa: { edge: "#c8a040", bg: "#33301a", line: "#e0c050" },
  indica: { edge: "#8a70b8", bg: "#2a2238", line: "#a890d0" },
  ruderalis: { edge: "#c0683a", bg: "#36221a", line: "#d88050" },
};
function cropsFor(strain: Strain | null): CropId[] { return CIDS.filter((k) => !CROPS[k].strain || CROPS[k].strain === strain); }
function towersFor(strain: Strain | null, mut: Strain | null = null): TowerDef[] { return TOWERS.filter((d) => !d.strain || d.strain === strain || d.strain === mut); }

const TDEF: Record<TowerId, TowerDef> = Object.fromEntries(TOWERS.map((d) => [d.id, d])) as Record<TowerId, TowerDef>;
const TIDS = TOWERS.map((d) => d.id);

const EDEFS: Record<EnemyId, EnemyDef> = {
  mite: { id: "mite", name: "Spider Mite", hp: 10, spd: 58, reward: 1, leak: 1, r: 8 },
  aphid: { id: "aphid", name: "Fast Aphid", hp: 7, spd: 100, reward: 1, leak: 1, r: 7 },
  beetle: { id: "beetle", name: "Armored Beetle", hp: 48, spd: 40, reward: 3, leak: 2, r: 11, armor: 4 },
  caterpillar: { id: "caterpillar", name: "Split Caterpillar", hp: 32, spd: 50, reward: 2, leak: 2, r: 12, split: { id: "inchworm", n: 2 } },
  inchworm: { id: "inchworm", name: "Inchworm", hp: 12, spd: 72, reward: 1, leak: 1, r: 7 },
  gnat: { id: "gnat", name: "Fungus Gnat", hp: 18, spd: 84, reward: 2, leak: 2, r: 9, flying: true },
  mildew: { id: "mildew", name: "Powdery Mildew", hp: 26, spd: 62, reward: 3, leak: 2, r: 13, camo: true },
  queen: { id: "queen", name: "Mite Queen", hp: 220, spd: 34, reward: 22, leak: 5, r: 16 },
  locust: { id: "locust", name: "Locust", hp: 28, spd: 78, reward: 3, leak: 2, r: 10, flying: true },
  king: { id: "king", name: "Locust Swarm King", hp: 900, spd: 32, reward: 80, leak: 20, r: 22, armor: 3, boss: true },
  joe: { id: "joe", name: "Joe", hp: 1400, spd: 30, reward: 120, leak: 25, r: 22, armor: 4, boss: true },
};
const EIDS = Object.keys(EDEFS) as EnemyId[];

const JOHN_INTRO = "Howdy, farmhand. Name's Cowboy John, and this here's my hemp farm. Them spider mites been eatin' us out of house and home. I'll stake you one Ladybug Nest on the house — it's marked FREE in the shop. Plant it beside the dirt path. After that, cash comes from squashed pests and cleared waves. Hold the line, partner.";
const JOHN_TIPS = [
  "Towers sit beside the path, not on it — except Sticky Traps, which belong right in the dirt.",
  "Each tower has two upgrade paths. You can take one path all the way and the other up to tier 2.",
  "Tap a placed tower to upgrade, change its target, or sell it back for a full refund.",
  "Space starts the next wave. You can also hammer that Start Wave button.",
  "A half-pushed plan is still a plan. Place a couple towers before you open the gate.",
  "If it flies, a regular nest can't catch it. A cheap Purple Martin House, UV Lamps, the Crop Duster, or the right upgrades will.",
  "Mildew hides in plain sight. A UV Lamp lights it up, and a Beacon lets nearby towers see it too.",
  "Armored beetles shrug off light bites. Gunslingers, mantises, and iron mandibles crack shells.",
  "Caterpillars split when they drop. Finish the little ones or they'll sneak through.",
  "The Mite Queen sheds mites as she waddles. Burn her down or you'll be swimming in 'em.",
  "Every tenth wave, the Locust Swarm King comes stompin'. He sheds flying locusts — be ready.",
  "Sell a tower if you placed it wrong. You'll get every dollar you spent on it back.",
  "The plant wilts as it takes hits. Don't let that crop go brown on my watch.",
  "Two-times speed is there when you trust your line. I still watch with both eyes.",
  "Your farm autosaves between waves. Copy a save code if you want a spare in your pocket.",
];
const JOHN_NEW: Partial<Record<EnemyId, string>> = {
  aphid: "Aphids comin' — quick little green meanies. They'll slip a slow nest if you aren't covering the bends.",
  beetle: "Armored beetles on the path. Light bites just bounce off that shell. Bring some punch.",
  caterpillar: "Split caterpillars. Squash one and two inchworms wriggle out. Don't celebrate early.",
  gnat: "Fungus gnats in the air, farmhand. Regular nests can't jump that high — grab a Purple Martin House, a lamp, a duster, or upgrade a gunslinger.",
  mildew: "Powdery mildew — you can't hit what you can't see. A UV Lamp is the cure.",
  queen: "Mite Queen comin' through. She'll birth a stream of mites unless you put her down quick.",
  king: "That's the Locust Swarm King. Big, ugly, and he sheds flyers. Everything you've got, now.",
};

const JOE_AWAY = [4, 8, 10, 14, 18, 20, 24, 28, 30, 34, 36, 38, 40];
function joeAwayFor(wave: number): boolean { return JOE_AWAY.indexOf(wave) >= 0; }

const JOE_HELLO = JOE_LINE + " Name's Joe. I lend a hand on South Field when John needs one — fence line, mostly.";
const JOE_REVEAL = "You finally noticed. I was wonderin' how many walks it'd take. Those mites? They've always been mine to send. This farm just didn't know it yet. " + JOE_LINE;
const JOHN_ON_REVEAL = "Joe... you were on my payroll. Get off my land. Farmhand — take him down. That's an order.";

function joeHereAt(wave: number, revealed: boolean, won40: boolean, waving: boolean): boolean {
  if (won40) return false;
  if (revealed && wave >= 40) return !waving; // on the porch for the reveal, then he's the boss
  if (revealed) return false;
  return !joeAwayFor(wave);
}

function visitAfter(cleared: number): { text: string; who: Speaker } | null {
  const next = cleared + 1;
  if (joeAwayFor(next)) {
    const leaves: Record<number, { text: string; who: Speaker }> = {
      3: { who: "joe", text: "Path looks fine from here. I'll go walk the north fence — holler if you need me." },
      7: { who: "joe", text: "I'm gonna stretch my legs down the far line. You hold the gate." },
      9: { who: "joe", text: "Something I want to check in the far field. Won't be long." },
      13: { who: "joe", text: "Routine walk. I'll be back before the next bunch, I'm sure." },
      17: { who: "joe", text: "Fence ain't gonna check itself. You keep supper on the plant." },
      19: { who: "joe", text: "I'll just be out a spell. Don't wait on me." },
      23: { who: "joe", text: "Same walk as always. See you in a bit." },
      27: { who: "joe", text: "I know the way. You know the gate." },
      29: { who: "joe", text: "Don't follow me on my rounds, farmhand. Just hold the line." },
      33: { who: "joe", text: "I've got business down the fence. That's all you need to know." },
      35: { who: "joe", text: "I'll be out. Try not to lose the crop while I'm gone." },
      37: { who: "joe", text: "One more walk. You'll manage." },
    };
    return leaves[cleared] ?? { who: "joe", text: "I'm gonna walk the fence. Won't be long." };
  }
  const visits: Record<number, { text: string; who: Speaker }> = {
    1: { who: "joe", text: "Just makin' my usual stop. You keep those ladybugs fed, I'll keep the fence honest." },
    2: { who: "joe", text: "Same time as yesterday. That's how a farm runs — routine." },
    4: { who: "joe", text: "Miss anything? I was down the fence line. Darn things always sneak in when I've just walked off." },
    5: { who: "john", text: "Joe stopped by again. He's a good hand, even if he's got his own clock." },
    6: { who: "joe", text: "Nice line you've built. I'll be around the usual spot if you want a second set of eyes." },
    8: { who: "joe", text: "Back again. Rotten luck, those mites waitin' till I stepped out." },
    10: { who: "john", text: "Locusts the minute Joe takes a walk. Rotten timing... or a funny clock." },
    11: { who: "joe", text: "You held the king without me. Almost like they knew I'd be gone, huh?" },
    12: { who: "john", text: "Joe's leanin' on that fence like always. Can't shake how quiet it gets when he isn't." },
    14: { who: "joe", text: "See? I take one walk and they come pourin' in. Farm life's like that." },
    15: { who: "john", text: "I walked the fence Joe said he was checkin'. Didn't see him out there." },
    16: { who: "joe", text: "Don't you worry what I get up to on my rounds. You just keep the plant green." },
    18: { who: "john", text: "There it is again. Joe's usual spot is empty, and the path fills. I don't love that pattern." },
    19: { who: "john", text: "Joe's back, smilin' like nothin' happened. Keep your eyes open, farmhand." },
    20: { who: "john", text: "Every tenth wave, he's gone, and a king comes stompin'. I don't like how this lines up." },
    21: { who: "joe", text: "You keep lookin' at me like that. I was checkin' the fence, that's all." },
    22: { who: "john", text: "I want you workin' this farm, farmhand — and I want you noticin' things I might miss." },
    24: { who: "john", text: "Same story. He leaves. They come. I ain't callin' a good hand a liar yet, but..." },
    25: { who: "joe", text: "A man can't be two places. You handle the path; I handle the walk." },
    26: { who: "john", text: "If that pattern holds, he'll vanish before the next bad wave. Watch the fence post." },
    28: { who: "john", text: "Empty post, full path. I'm startin' to think it ain't luck." },
    30: { who: "john", text: "I don't think it's luck, farmhand. Keep your eyes on Joe." },
    31: { who: "joe", text: "You and John can stare all you want. I've got rounds." },
    32: { who: "john", text: "He's still comin' around like a neighbor. I don't trust that smile anymore." },
    39: { who: "john", text: "If he shows his face after this, I want you standin' with me." },
  };
  return visits[cleared] ?? null;
}

function awayLine(wave: number): { text: string; who: Speaker } {
  if (wave <= 8) return { who: "narrator", text: "Joe hasn't stopped by the fence. The dirt path is already stirring." };
  if (wave === 10 || wave === 20 || wave === 30) return { who: "john", text: "Joe's usual spot is empty — and something big is on the wind. Hold the line." };
  if (wave < 20) return { who: "narrator", text: "The usual spot by the fence is empty. Then the path starts to tremble." };
  if (wave < 30) return { who: "john", text: "Same as last time. Joe's gone. They're not." };
  return { who: "john", text: "He's gone again. I think we know what that means. Get ready." };
}

function clamp(n: number, a: number, b: number): number { return n < a ? a : n > b ? b : n; }
function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }
function dist(ax: number, ay: number, bx: number, by: number): number { return Math.hypot(bx - ax, by - ay); }
function angOf(ax: number, ay: number, bx: number, by: number): number { return Math.atan2(by - ay, bx - ax); }
function rint(n: number): number { return Math.round(n); }
function mulberry(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

type Lut = { x: number; y: number; ang: number; d: number };
const LUT: Lut[] = [];
let PLEN = 0;
(function buildPath(): void {
  LUT.length = 0;
  let d = 0;
  LUT.push({ x: PATH_RAW[0].x, y: PATH_RAW[0].y, ang: 0, d: 0 });
  for (let i = 1; i < PATH_RAW.length; i++) {
    const a = PATH_RAW[i - 1], b = PATH_RAW[i];
    const seg = dist(a.x, a.y, b.x, b.y);
    const ang = angOf(a.x, a.y, b.x, b.y);
    const steps = Math.max(1, Math.ceil(seg));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      d += seg / steps;
      LUT.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), ang, d });
    }
  }
  PLEN = d;
  if (LUT.length) LUT[0].ang = LUT[Math.min(2, LUT.length - 1)].ang;
})();

function posAt(d: number): Lut {
  if (d <= 0) return LUT[0];
  if (d >= PLEN) return LUT[LUT.length - 1];
  let lo = 0, hi = LUT.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (LUT[m].d < d) lo = m + 1; else hi = m;
  }
  return LUT[lo];
}

function nearPath(x: number, y: number): { d: number; s: number } {
  let best = 1e9, s = 0;
  // sample every 4px
  for (let i = 0; i < LUT.length; i += 3) {
    const p = LUT[i];
    const dd = dist(x, y, p.x, p.y);
    if (dd < best) { best = dd; s = p.d; }
  }
  return { d: best, s };
}

function inBarn(x: number, y: number): boolean {
  return x > BARN.x - 8 && x < BARN.x + BARN.w + 8 && y > BARN.y - 8 && y < BARN.y + BARN.h + 8;
}

function blockedLand(x: number, y: number): boolean {
  if (x < 18 || y < 18 || x > WW - 18 || y > WH - 18) return true;
  if (inBarn(x, y)) return true;
  if (dist(x, y, PLANT.x, PLANT.y) < 62) return true;
  if (dist(x, y, POND.x, POND.y) < POND.r - 4) return true;
  return false;
}

function canPlaceAt(s: Sim, kind: TowerId, x: number, y: number, ignoreId?: number): boolean {
  if (s.fpsMode) {
    // The enlarged first-person field extends past the classic 0..WW x 0..WH map.
    if (x < FPS_SIM_BOUNDS.minX || y < FPS_SIM_BOUNDS.minY || x > FPS_SIM_BOUNDS.maxX || y > FPS_SIM_BOUNDS.maxY) return false;
  } else if (x < 0 || y < 0 || x > WW || y > WH) return false;
  const def = TDEF[kind];
  const np = nearPath(x, y);
  if (s.fpsMode) {
    if (inBarn(x, y)) return false;
    if (dist(x, y, POND.x, POND.y) < POND.r - 4) return false;
    if (dist(x, y, FPS_PLANT_SIM.x, FPS_PLANT_SIM.y) < 58) return false;
  } else if (def.onPath) {
    if (np.d > PATH_W * 0.42) return false;
    if (blockedLand(x, y) && dist(x, y, PLANT.x, PLANT.y) >= 62) {
      // still allow path under the gate
    }
    if (dist(x, y, PLANT.x, PLANT.y) < 50) return false;
  } else {
    if (np.d < PATH_W * 0.55 + 16) return false;
    if (blockedLand(x, y)) return false;
  }
  for (const tw of s.towers) {
    if (ignoreId !== undefined && tw.id === ignoreId) continue;
    const min = def.onPath || TDEF[tw.kind].onPath ? 28 : 46;
    if (dist(x, y, tw.x, tw.y) < min) return false;
  }
  for (const cr of s.crops) if (dist(x, y, cr.x, cr.y) < 34) return false;
  return true;
}

function canPlantAt(s: Sim, kind: CropId, x: number, y: number): boolean {
  if (!s.strain || cropsFor(s.strain).indexOf(kind) < 0) return false;
  if (blockedLand(x, y)) return false;
  if (nearPath(x, y).d < PATH_W * 0.55 + 12) return false;
  for (const cr of s.crops) if (dist(x, y, cr.x, cr.y) < 40) return false;
  for (const tw of s.towers) if (dist(x, y, tw.x, tw.y) < 34) return false;
  return true;
}
function plantCrop(s: Sim, kind: CropId, x: number, y: number): boolean {
  if (!s.planting || s.crops.length >= MAX_CROPS || !canPlantAt(s, kind, x, y)) return false;
  s.crops.push({ id: nid(s), kind, x, y, born: s.time });
  if (s.crops.length >= MAX_CROPS) s.placingCrop = null;
  s.dirty = true;
  persist(s);
  return true;
}
function digCrop(s: Sim, x: number, y: number): CropDef | null {
  if (!s.planting) return null;
  const i = s.crops.findIndex((c) => dist(x, y, c.x, c.y) < 20);
  if (i < 0) return null;
  const k = s.crops[i].kind;
  s.crops.splice(i, 1);
  persist(s);
  return CROPS[k];
}
function pickStrain(s: Sim, st: Strain): void {
  if (s.strain) return;
  s.strain = st;
  if (s.fpsMode) {
    s.planting = false;
    s.placingCrop = null;
    if (st === "indica") { s.maxLives += 20; s.lives += 20; }
    say(s, (st === "sativa" ? "Sativa locked in — quick feet and fast lever!" : st === "indica" ? "Indica locked in — heavy shots and +20 plant HP!" : "Ruderalis (Hybrid) locked in — crits and 15% off towers!") + " Grab your rifle and start the wave when ready.", false, 8, "john");
    persist(s);
    return;
  }
  if (s.planting) say(s, (st === "sativa" ? "Sativa — tall and quick, like the hummingbirds. " : st === "indica" ? "Indica — stout and steady, like a slow Sunday. " : "Ruderalis — wild and stubborn, flowers on its own schedule. ") + "Now plant a couple crops on open ground, then hit Start Waves.", false, 9, "john");
  else say(s, (st === "sativa" ? "Sativa it is. " : st === "indica" ? "Indica it is. " : "Ruderalis it is. ") + "Your new gear's in the shop, farmhand.", false, 7, "john");
  persist(s);
}
function finishPlanting(s: Sim): boolean {
  if (!s.planting || !s.strain) return false;
  s.planting = false;
  s.placingCrop = null;
  persist(s);
  return startWave(s);
}
function sunMul(s: Sim, tw: Tower): number {
  for (const c of s.crops) if (c.kind === "sativaCrop" && dist(c.x, c.y, tw.x, tw.y) <= CROPS.sativaCrop.r) return SUN_MUL;
  if (mutCrop(s) === "sativaCrop" && dist(MUT_POS.x, MUT_POS.y, tw.x, tw.y) <= CROPS.sativaCrop.r) return SUN_MUL;
  return 1;
}
/** Stinging Nettle: any pest (flyers too) inside its ring is stung for a moment: +12% damage taken. */
function nettleSting(s: Sim, e: Enemy): void {
  for (const c of s.crops) {
    if (c.kind !== "ruderalCrop" || dist(c.x, c.y, e.x, e.y) > CROPS.ruderalCrop.r) continue;
    if (!e.stingT) addFx(s, e.x, e.y - e.r, "spark", "#e89060", 6, 0.2);
    e.stingT = 0.3;
    return;
  }
  if (mutCrop(s) === "ruderalCrop" && dist(MUT_POS.x, MUT_POS.y, e.x, e.y) <= CROPS.ruderalCrop.r) {
    if (!e.stingT) addFx(s, e.x, e.y - e.r, "spark", "#e89060", 6, 0.2);
    e.stingT = 0.3;
  }
}
function lavMul(s: Sim, e: Enemy): number {
  if (e.flying) return 1;
  for (const c of s.crops) if (c.kind === "indicaCrop" && dist(c.x, c.y, e.x, e.y) <= CROPS.indicaCrop.r) return LAV_MUL;
  if (mutCrop(s) === "indicaCrop" && dist(MUT_POS.x, MUT_POS.y, e.x, e.y) <= CROPS.indicaCrop.r) return LAV_MUL;
  return 1;
}

/* ---------- save / load ---------- */
function getLS(): Storage | null { try { return window.localStorage; } catch { return null; } }
function getSS(): Storage | null { try { return window.sessionStorage; } catch { return null; } }
function kvGet(k: string): string | null {
  try { const v = getLS()?.getItem(k); if (v) return v; } catch { /* ignore */ }
  try { const v = getSS()?.getItem(k); if (v) return v; } catch { /* ignore */ }
  return MEM_SAVE;
}
function kvSet(k: string, v: string | null): boolean {
  let ok = false;
  for (const st of [getLS(), getSS()]) {
    if (!st) continue;
    try { if (v === null) st.removeItem(k); else st.setItem(k, v); ok = true; } catch { /* ignore */ }
  }
  MEM_SAVE = v;
  return ok;
}
let MEM_SAVE: string | null = null;

function b64url(s: string): string {
  const b = btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return b;
}
function unb64url(s: string): string {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  return atob(t);
}
function checksum(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function simToSave(s: Sim): SaveData {
  return {
    v: 1, mapId: s.mapId, wave: s.wave, cash: s.cash, lives: s.lives, maxLives: s.maxLives, won40: s.won40,
    towers: s.towers.map((t) => ({ kind: t.kind, x: t.x, y: t.y, a: t.a, b: t.b, tgt: t.tgt, charges: t.charges, spent: t.spent })),
    seen: s.seen.slice(), revealed: s.revealed, freeUsed: s.freeUsed, speed: s.speed,
    strain: s.strain ?? undefined, crops: s.crops.map((c) => ({ kind: c.kind, x: c.x, y: c.y })), planting: s.planting,
    blessings: s.blessings.map((b) => ({ ...b })), bc: { ...s.bc }, blessOffer: s.blessOffer ? s.blessOffer.map((b) => ({ ...b })) : null,
    mut: s.mut ?? undefined, mutOffer: s.mutOffer ? s.mutOffer.slice() : null,
    mode: s.fpsMode ? "fps" : "td", gun: { ...s.fps.gun }, worldLife: serializeWorldLife(s.fps.worldLife),
  };
}
function exportCodeFrom(data: SaveData): string {
  const raw = JSON.stringify(data);
  return CODE_PFX + b64url(raw) + "." + checksum(raw).toString(36);
}
function parseCode(code: string): SaveData | null {
  const c = code.trim().replace(/\s+/g, "");
  if (!c.startsWith(CODE_PFX)) return null;
  const rest = c.slice(CODE_PFX.length);
  const dot = rest.lastIndexOf(".");
  if (dot < 0) return null;
  const body = rest.slice(0, dot), sum = rest.slice(dot + 1);
  try {
    const raw = unb64url(body);
    if (checksum(raw).toString(36) !== sum) return null;
    const j: unknown = JSON.parse(raw);
    if (!j || typeof j !== "object") return null;
    const d = j as SaveData;
    if (d.v !== 1 || typeof d.wave !== "number" || typeof d.cash !== "number" || typeof d.lives !== "number") return null;
    if (!Array.isArray(d.towers)) return null;
    return d;
  } catch { return null; }
}
function persist(s: Sim): void {
  if (s.screen === "defeat") { kvSet(SAVE_KEY, null); return; }
  try { kvSet(SAVE_KEY, exportCodeFrom(simToSave(s))); s.dirty = false; } catch { /* ignore */ }
}
function loadSaved(): SaveData | null {
  const raw = kvGet(SAVE_KEY);
  if (!raw) return null;
  return parseCode(raw);
}

const SETTINGS_KEY = "cjcd-settings-v1";
type SpeedX = 1 | 2 | 4;
type Settings = { speed: SpeedX; hd: boolean; mode: GameMode; look: FpsLookSettings };
function normSpeed(n: unknown): SpeedX { return n === 4 || n === 2 ? n : 1; }
function normMode(m: unknown): GameMode { return m === "fps" ? "fps" : "td"; }
function loadSettings(): Settings {
  const d: Settings = { speed: 1, hd: true, mode: "td", look: { ...DEFAULT_FPS_LOOK } };
  try {
    const raw = kvGet(SETTINGS_KEY);
    if (!raw) return d;
    const j: unknown = JSON.parse(raw);
    if (j && typeof j === "object") {
      const o = j as { speed?: unknown; hd?: unknown; mode?: unknown; look?: Partial<FpsLookSettings> };
      d.speed = normSpeed(o.speed);
      if (typeof o.hd === "boolean") d.hd = o.hd;
      d.mode = normMode(o.mode);
      if (o.look && typeof o.look === "object") d.look = normalizeLookSettings(o.look);
    }
  } catch { /* ignore */ }
  return d;
}
const SETTINGS: Settings = loadSettings();
function saveSettings(): void {
  try { kvSet(SETTINGS_KEY, JSON.stringify(SETTINGS)); } catch { /* ignore */ }
}
function cycleSpeed(cur: number): SpeedX { return cur === 1 ? 2 : cur === 2 ? 4 : 1; }
function setSpeedPref(n: number): SpeedX {
  SETTINGS.speed = normSpeed(n);
  saveSettings();
  return SETTINGS.speed;
}
function spriteScale(): number {
  // HD: prerender grass & bugs at 2× (dpr-or-2x-min, capped for perf). Off: original 1× caches.
  if (!SETTINGS.hd) return 1;
  return 2;
}
function playDpr(): number {
  const dpr = typeof window !== "undefined" ? (window.devicePixelRatio || 1) : 1;
  return Math.min(1.5, dpr);
}


/* ---------- Harvest Blessings (a non-cash gift after every 5th wave) ---------- */
const BLESS_EVERY = 5, BLESS_BUFF = 0.15, DUST_T = 8, DUST_MUL = 0.6, DUST_BOSS_MUL = 0.8, LASSO_STUN = 3, LASSO_BOSS_STUN = 1;
const BLESS_GIVE = { tier: 1, dust: 2, lasso: 3, shield: 6, roots: 10, rootsHeal: 15 };
const BLESS_IDS: BlessId[] = ["tier", "dust", "shield", "buff", "lasso", "roots"];
const BLESS: Record<BlessId, { name: string; icon: string; line1: string; line2: string }> = {
  tier: { name: "Green Thumb", icon: "⭐", line1: "Your next tower upgrade is free — any tower, either path.", line2: "One free tier (no cash spent). Stacks if you pick it again." },
  dust: { name: "Dust Storm", icon: "🌪️", line1: "John kicks up a storm: every pest crawls at 60% speed for 8 s.", line2: "2 charges, used from the blessing chips during a wave. Bosses only drop to 80%." },
  shield: { name: "Scarecrow's Ward", icon: "🛡️", line1: "The plant shrugs off the next 6 pests that reach it.", line2: "Blocks regular pests only — bosses still hurt. Ward charges stack." },
  buff: { name: "Sun-Kissed", icon: "☀️", line1: "+15% damage forever for one tower type.", line2: "Every tower of that type gets it, old and new. Stacks." },
  lasso: { name: "John's Lasso", icon: "🪢", line1: "John ropes the toughest pest on the field and holds it still.", line2: "3 charges. Stuns 3 s (bosses 1 s). Use it from the blessing chips." },
  roots: { name: "Deep Roots", icon: "🌱", line1: "+10 max plant health and heal 15 right now.", line2: "Permanent. Best when leaks have been piling up." },
};
/** The live sim, so statsFor can apply Sun-Kissed buffs everywhere (combat, shop cards, upgrade panel). */
let BLESS_SIM: Sim | null = null;
function blessBuff(s: Sim | null, kind: TowerId): number {
  if (!s) return 0;
  let k = 0;
  for (const b of s.blessings) if (b.id === "buff" && b.kind === kind) k += BLESS_BUFF;
  return k;
}
function statsFor(kind: TowerId, a: number, b: number): TStats {
  const st = statsForBase(kind, a, b);
  const k = blessBuff(BLESS_SIM, kind);
  if (k > 0) {
    const m = (v: number): number => Math.round(v * (1 + k) * 10) / 10;
    st.dmg = m(st.dmg); st.dot = m(st.dot); st.planeDmg = m(st.planeDmg); st.burn = m(st.burn);
  }
  return st;
}
function blessTitle(b: BlessPick): string {
  return b.id === "buff" && b.kind ? "Sun-Kissed " + TDEF[b.kind].name : BLESS[b.id].name;
}
function blessInfo(b: BlessPick): { icon: string; title: string; line1: string; line2: string } {
  const d = BLESS[b.id];
  const line1 = b.id === "buff" && b.kind ? "+15% damage forever for every " + TDEF[b.kind].name + "." : d.line1;
  return { icon: d.icon, title: blessTitle(b), line1, line2: d.line2 };
}
function rollBlessings(s: Sim, rnd: () => number = Math.random): BlessPick[] {
  const pool = BLESS_IDS.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  const owned = Array.from(new Set(s.towers.map((t) => t.kind)));
  const kinds = owned.length ? owned : towersFor(s.strain, s.mut).map((d) => d.id);
  return pool.slice(0, 3).map((id) => id === "buff" ? { id, kind: kinds[Math.floor(rnd() * kinds.length)] } : { id });
}
function takeBlessing(s: Sim, i: number): boolean {
  const o = s.blessOffer ? s.blessOffer[i] : undefined;
  if (!o) return false;
  s.blessings.push({ ...o });
  if (o.id === "tier") s.bc.tier += BLESS_GIVE.tier;
  else if (o.id === "dust") s.bc.dust += BLESS_GIVE.dust;
  else if (o.id === "lasso") s.bc.lasso += BLESS_GIVE.lasso;
  else if (o.id === "shield") s.bc.shield += BLESS_GIVE.shield;
  else if (o.id === "roots") { s.maxLives += BLESS_GIVE.roots; s.lives = Math.min(s.maxLives, s.lives + BLESS_GIVE.rootsHeal); }
  s.blessOffer = null;
  if (s.fpsMode) {
    if (s.fps.gun.shopTier < 3) {
      s.fps.gun.shopTier = (s.fps.gun.shopTier + 1) as 1 | 2 | 3;
      s.fps.hintText = "5-Wave Special Unlock: Cowboy John Shop Tier " + s.fps.gun.shopTier + " unlocked free!";
      s.fps.hintT = 4.2;
    } else {
      s.fps.gun.blessingBonusDmg = Number((s.fps.gun.blessingBonusDmg + 0.15).toFixed(2));
      s.fps.gun.blessingBonusHp += 20;
      s.fps.player.maxHp = 100 + s.fps.gun.blessingBonusHp;
      s.fps.player.hp = Math.min(s.fps.player.maxHp, s.fps.player.hp + 30);
      s.cash += 120;
      s.fps.hintText = "5-Wave Special Unlock: +15% Gun Damage, +20 Max HP & +$120!";
      s.fps.hintT = 4.2;
    }
  }
  addFloat(s, PLANT.x, PLANT.y - 70, blessTitle(o) + "!", "#f0d060");
  addFx(s, PLANT.x, PLANT.y - 20, "ring", "#f0d060", 44, 0.6);
  s.dirty = true;
  persist(s);
  return true;
}
function useDust(s: Sim): boolean {
  if (s.bc.dust <= 0 || !s.waving || s.dustT > 0) return false;
  s.bc.dust -= 1; s.dustT = DUST_T;
  addFloat(s, WW * 0.5, 120, "Dust Storm!", "#e0c890");
  s.dirty = true; persist(s);
  return true;
}
function useLasso(s: Sim): boolean {
  if (s.bc.lasso <= 0) return false;
  let tgt: Enemy | null = null;
  for (const e of s.enemies) if (e.hp > 0 && (!tgt || e.hp > tgt.hp)) tgt = e;
  if (!tgt) return false;
  s.bc.lasso -= 1;
  tgt.stun = Math.max(tgt.stun, tgt.boss ? LASSO_BOSS_STUN : LASSO_STUN);
  addFx(s, tgt.x, tgt.y, "ring", "#d8b060", 24, 0.5);
  addFloat(s, tgt.x, tgt.y - 20, "Roped!", "#f0d060");
  s.dirty = true; persist(s);
  return true;
}
/* ---------- wave-10 plant mutation (one time): a second strain sprouts beside John's plant ---------- */
const MUT_WAVE = 10;
/** Where the mutated sprout grows: just behind and left of the potted plant, clear of the path. */
const MUT_POS: Pt = { x: PLANT.x - 54, y: PLANT.y - 18 };
function mutCrop(s: Sim): CropId | null { return s.mut ? STRAINS[s.mut].crop : null; }
function takeMutation(s: Sim, i: number): boolean {
  const st = s.mutOffer ? s.mutOffer[i] : undefined;
  if (!st || s.mut) return false;
  s.mut = st; s.mutOffer = null; s.mutBorn = s.time;
  addFloat(s, MUT_POS.x - 30, MUT_POS.y - 70, STRAINS[st].name + " sprout!", STRAIN_COL[st].line);
  addFx(s, MUT_POS.x, MUT_POS.y, "ring", STRAIN_COL[st].line, 40, 0.7);
  say(s, "Well I'll be — the plant threw " + (/^[AEIOU]/.test(STRAINS[st].name) ? "an " : "a ") + STRAINS[st].name + " sprout. That's " + CROPS[STRAINS[st].crop].name + " round the plant now, and the " + TDEF[STRAINS[st].tower].name + " is in the shop.", false, 8, "john");
  s.dirty = true;
  persist(s);
  return true;
}
function mutInfo(st: Strain, base: Strain | null = null): { title: string; line1: string; line2: string } {
  const cr = CROPS[STRAINS[st].crop], tw = TDEF[STRAINS[st].tower];
  return { title: STRAINS[st].name + " sprout", line1: cr.name + " grows beside John's plant (reach " + cr.r + "): " + cr.desc, line2: "Unlocks the " + tw.name + " ($" + tw.cost + ") in the shop. Permanent, one time only." + ((st === "indica" && base === "sativa") || (st === "sativa" && base === "indica") ? " Sativa + Indica together switch on the 🌀 Entourage Effect." : "") };
}
function blessKeyOf(s: Sim): string {
  return JSON.stringify([s.blessOffer, s.bc, s.blessings.length, s.dustT > 0, s.mut, s.mutOffer, entourageOn(s)]);
}
function sanBless(d: SaveData): { blessings: BlessPick[]; bc: BlessCharges; offer: BlessPick[] | null } {
  const okPick = (b: unknown): b is BlessPick => !!b && typeof b === "object" && BLESS_IDS.indexOf((b as BlessPick).id) >= 0 && ((b as BlessPick).id !== "buff" || TIDS.indexOf((b as BlessPick).kind as TowerId) >= 0);
  const n = (v: unknown): number => typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(99, Math.floor(v))) : 0;
  const bc = d.bc || { tier: 0, dust: 0, lasso: 0, shield: 0 };
  const offer = Array.isArray(d.blessOffer) ? d.blessOffer.filter(okPick) : [];
  return {
    blessings: Array.isArray(d.blessings) ? d.blessings.filter(okPick).map((b) => b.id === "buff" ? { id: b.id, kind: b.kind } : { id: b.id }) : [],
    bc: { tier: n(bc.tier), dust: n(bc.dust), lasso: n(bc.lasso), shield: n(bc.shield) },
    offer: offer.length ? offer : null,
  };
}
/** Ground-level dust swirls while a Dust Storm is active (drawn under towers and pests). */
function drawDustStorm(c: CanvasRenderingContext2D, t: number, left: number): void {
  const a = Math.min(1, left / 1.2) * Math.min(1, (DUST_T - left) / 0.6 + 0.2);
  c.save();
  for (let i = 0; i < 9; i++) {
    const x = ((i * 137 + t * (40 + i * 6)) % (WW + 300)) - 150, y = 120 + ((i * 97) % 640) + Math.sin(t * 0.8 + i) * 20, r = 90 + (i % 3) * 40;
    const g = c.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, "rgba(210,180,120," + (0.22 * a).toFixed(3) + ")"); g.addColorStop(1, "rgba(210,180,120,0)");
    c.fillStyle = g; c.beginPath(); c.ellipse(x, y, r, r * 0.55, 0.3, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

/* ---------- waves ---------- */
/** Early-game relief (middle setting): pest HP ×0.81 on wave 1, easing in a straight line to ×1.0 by wave 19 and after. */
function earlyEase(wave: number): number {
  if (wave >= EASE_END) return 1;
  return EASE_START + (1 - EASE_START) * (Math.max(1, wave) - 1) / (EASE_END - 1);
}
const EASE_START = 0.81, EASE_END = 19;
/** Early-game relief: non-boss pest speed ×0.92 on wave 1, easing to ×1.0 by wave 16. */
/** First-person opening pace: 60% speed on wave 1, easing linearly to 100% by wave 8. */
function fpsOpeningSpeed(wave: number): number {
  const w = Math.max(1, wave);
  if (w === 1) return 0.52;
  if (w === 2) return 0.58;
  if (w === 3) return 0.65;
  if (w === 4) return 0.72;
  if (w < 10) return 0.80 + 0.025 * (w - 5);
  return 1;
}

function earlySpeed(wave: number): number {
  if (wave >= SPD_END) return 1;
  return SPD_START + (1 - SPD_START) * (Math.max(1, wave) - 1) / (SPD_END - 1);
}
const SPD_START = 0.92, SPD_END = 16;
/** Early-game relief: non-boss leak damage ×0.75 on wave 1, easing to ×1.0 by wave 20. */
function earlyLeak(wave: number): number {
  if (wave >= LEAK_END) return 1;
  return LEAK_START + (1 - LEAK_START) * (Math.max(1, wave) - 1) / (LEAK_END - 1);
}
const LEAK_START = 0.75, LEAK_END = 20;
/** The wave-10 Locust Swarm King sheds locusts ~1.29× slower (every 3.1 s instead of 2.4 s); back to normal from wave 20. */
function bossShedEase(wave: number): number {
  if (wave >= 20) return 1;
  return 1.29 - 0.29 * (Math.max(10, wave) - 10) / 10;
}
function scaleHp(base: number, wave: number): number {
  const w = wave <= MAX_WAVE ? wave : MAX_WAVE + (wave - MAX_WAVE);
  const extra = wave > MAX_WAVE ? Math.pow(1.08, wave - MAX_WAVE) : 1;
  return Math.max(1, Math.round(base * (1 + (Math.min(w, MAX_WAVE) - 1) * 0.13) * extra * earlyEase(wave)));
}
function scaleKing(wave: number): number {
  const tier = Math.max(1, Math.ceil(wave / 10));
  const free = wave > MAX_WAVE ? Math.pow(1.1, wave - MAX_WAVE) : 1;
  return Math.max(1, Math.round(EDEFS.king.hp * Math.pow(1.48, tier - 1) * free));
}

function waveGroups(wave: number): SpawnG[] {
  const w = wave < 1 ? 1 : wave;
  const loop = w > MAX_WAVE ? ((w - 1) % 10) + 31 : w;
  const n = (base: number): number => w > MAX_WAVE ? Math.round(base * (1 + (w - MAX_WAVE) * 0.06)) : base;
  const g: SpawnG[] = [];
  const add = (kind: EnemyId, count: number, gap = 0.5, delay = 0): void => { g.push({ kind, n: n(count), gap, delay }); };

  if (loop === 1) add("mite", 7, 0.7);
  else if (loop === 2) add("mite", 10, 0.55);
  else if (loop === 3) { add("mite", 8, 0.5); add("aphid", 5, 0.4, 5); }
  else if (loop === 4) add("aphid", 12, 0.38);
  else if (loop === 5) { add("mite", 9, 0.45); add("aphid", 8, 0.35, 3.5); }
  else if (loop === 6) { add("mite", 8, 0.4); add("beetle", 4, 0.9, 3); }
  else if (loop === 7) { add("beetle", 6, 0.7); add("aphid", 10, 0.3, 2); }
  else if (loop === 8) { add("mite", 10, 0.35); add("gnat", 6, 0.5, 3); add("aphid", 8, 0.3, 5); }
  else if (loop === 9) { add("beetle", 6, 0.65); add("gnat", 8, 0.4, 2); add("mite", 12, 0.3, 4); }
  else if (loop === 10 || loop === 20 || loop === 30) {
    add("mite", 12 + (loop / 10) * 4, 0.28);
    add("locust", 6 + loop / 10, 0.55, 2);
    add("king", 1, 1, 5);
    add("locust", 8 + loop / 5, 0.45, 8);
    if (loop >= 20) add("beetle", 8, 0.5, 6);
    if (loop >= 30) add("mildew", 6, 0.5, 7);
  } else if (loop === 40) {
    add("mite", 16, 0.28);
    add("locust", 10, 0.5, 2);
    add("joe", 1, 1, 5);
    add("locust", 12, 0.4, 8);
    add("beetle", 8, 0.5, 6);
    add("queen", 2, 1.2, 9);
  } else if (loop === 11) { add("caterpillar", 6, 0.7); add("mite", 10, 0.35, 3); }
  else if (loop === 12) { add("caterpillar", 8, 0.55); add("aphid", 12, 0.28, 2); }
  else if (loop === 13) { add("gnat", 10, 0.4); add("caterpillar", 6, 0.6, 3); add("beetle", 5, 0.7, 4); }
  else if (loop === 14) { add("beetle", 8, 0.55); add("mite", 16, 0.25, 2); }
  else if (loop === 15) { add("caterpillar", 10, 0.45); add("gnat", 10, 0.35, 3); }
  else if (loop === 16) { add("gnat", 14, 0.32); add("aphid", 16, 0.22, 2); }
  else if (loop === 17) { add("mildew", 6, 0.6); add("mite", 12, 0.3, 2); }
  else if (loop === 18) { add("mildew", 8, 0.45); add("beetle", 6, 0.6, 3); add("gnat", 8, 0.4, 4); }
  else if (loop === 19) { add("mildew", 10, 0.4); add("caterpillar", 8, 0.5, 2); add("aphid", 14, 0.25, 5); }
  else if (loop === 21) { add("queen", 1, 1); add("mite", 16, 0.25, 1); add("aphid", 10, 0.3, 4); }
  else if (loop === 22) { add("queen", 2, 2.2); add("beetle", 8, 0.5, 2); }
  else if (loop === 23) { add("mildew", 10, 0.35); add("gnat", 12, 0.3, 2); add("caterpillar", 8, 0.45, 4); }
  else if (loop === 24) { add("beetle", 12, 0.4); add("queen", 1, 1, 4); add("mite", 20, 0.2, 2); }
  else if (loop === 25) { add("mildew", 12, 0.35); add("gnat", 14, 0.28, 2); add("beetle", 8, 0.5, 4); }
  else if (loop === 26) { add("queen", 2, 1.6); add("caterpillar", 10, 0.4, 2); add("aphid", 18, 0.2, 3); }
  else if (loop === 27) { add("gnat", 18, 0.25); add("mildew", 10, 0.35, 2); add("beetle", 10, 0.45, 4); }
  else if (loop === 28) { add("queen", 2, 1.4); add("mildew", 10, 0.35, 1); add("caterpillar", 10, 0.4, 3); }
  else if (loop === 29) { add("beetle", 14, 0.35); add("gnat", 16, 0.25, 2); add("mildew", 10, 0.3, 4); add("queen", 1, 1, 6); }
  else if (loop === 31) { add("mite", 24, 0.18); add("aphid", 20, 0.18, 2); add("beetle", 10, 0.4, 4); }
  else if (loop === 32) { add("caterpillar", 14, 0.35); add("gnat", 16, 0.25, 2); add("mildew", 10, 0.3, 4); }
  else if (loop === 33) { add("queen", 3, 1.3); add("beetle", 12, 0.35, 2); add("aphid", 18, 0.2, 3); }
  else if (loop === 34) { add("mildew", 14, 0.28); add("gnat", 18, 0.22, 2); add("caterpillar", 12, 0.35, 4); }
  else if (loop === 35) { add("beetle", 16, 0.3); add("queen", 2, 1.2, 3); add("mildew", 12, 0.28, 5); }
  else if (loop === 36) { add("gnat", 22, 0.2); add("locust", 12, 0.3, 2); add("aphid", 20, 0.16, 3); }
  else if (loop === 37) { add("queen", 3, 1.1); add("caterpillar", 14, 0.3, 2); add("beetle", 12, 0.35, 4); }
  else if (loop === 38) { add("mildew", 16, 0.24); add("gnat", 18, 0.2, 2); add("locust", 12, 0.28, 4); }
  else if (loop === 39) { add("queen", 3, 1); add("beetle", 16, 0.28, 1); add("mildew", 14, 0.24, 3); add("gnat", 16, 0.2, 5); }
  else { add("mite", 16, 0.25); add("aphid", 12, 0.25, 2); }
  return g;
}

function newEnemyLine(wave: number, seen: EnemyId[]): string | null {
  const groups = waveGroups(wave);
  const kinds: EnemyId[] = [];
  for (const g of groups) if (kinds.indexOf(g.kind) < 0) kinds.push(g.kind);
  for (const k of kinds) {
    if (k === "joe") continue;
    if (seen.indexOf(k) < 0 && JOHN_NEW[k]) return JOHN_NEW[k] as string;
  }
  if ((wave === 10 || wave === 20 || wave === 30) && seen.indexOf("king") < 0) return JOHN_NEW.king as string;
  return null;
}
function waveHint(wave: number, seen: EnemyId[]): string | null {
  const neu = newEnemyLine(wave, seen);
  if (neu) return neu;
  if (wave === MAX_WAVE + 1) return "The land's quieter without Joe. The pests aren't. Freeplay starts now — stay sharp.";
  if (joeAwayFor(wave)) return null;
  return JOHN_TIPS[(wave - 1) % JOHN_TIPS.length];
}

/* ---------- tower stats ---------- */
function baseStats(kind: TowerId): TStats {
  const z: TStats = {
    range: 90, rof: 0.7, dmg: 6, air: false, camo: false, pierce: 0, slow: 0, slowT: 0, cone: 0, targets: 1,
    detectAura: 0, dot: 0, dotT: 0, stacks: 1, splash: 0, projectile: false, pSpeed: 420, onPath: false, charges: 0,
    planeCd: 0, planeDmg: 0, planeN: 0, execute: 0, stun: 0, bounce: 0, bonus: {}, instaSmall: false, spread: 0, burn: 0, camoDmg: 1, permanent: false, airOnly: false, burr: 0, burrT: 0,
  };
  if (kind === "ladybug") { z.range = 92; z.rof = 0.7; z.dmg = 6; z.bonus = { mite: 1.6, aphid: 1.45, inchworm: 1.4 }; }
  if (kind === "neem") { z.range = 112; z.rof = 1.1; z.dmg = 3; z.slow = 0.3; z.slowT = 1.5; z.cone = 48; z.targets = 8; }
  if (kind === "sticky") { z.range = 24; z.rof = 0.25; z.dmg = 1; z.slow = 0.7; z.slowT = 0.5; z.onPath = true; z.charges = 10; z.camo = true; }
  if (kind === "scarecrow") { z.range = 188; z.rof = 0.85; z.dmg = 13; z.projectile = true; z.pSpeed = 520; }
  if (kind === "mantis") { z.range = 58; z.rof = 0.65; z.dmg = 20; }
  if (kind === "predatory") { z.range = 102; z.rof = 1.15; z.dmg = 1; z.dot = 5; z.dotT = 3.5; z.stacks = 1; }
  if (kind === "uv") { z.range = 126; z.rof = 0.5; z.dmg = 5; z.air = true; z.camo = true; z.camoDmg = 1.35; }
  if (kind === "duster") { z.range = 40; z.rof = 7; z.dmg = 10; z.air = true; z.planeCd = 7; z.planeDmg = 10; z.planeN = 8; z.splash = 28; }
  if (kind === "burdock") { z.range = 125; z.rof = 0.9; z.dmg = 6; z.burr = 0.15; z.burrT = 3; }
  if (kind === "martin") { z.range = 140; z.rof = 0.6; z.dmg = 8; z.air = true; z.airOnly = true; z.bonus = { gnat: 1.25, locust: 1.25 }; }
  if (kind === "hummingbird") { z.range = 150; z.rof = 0.34; z.dmg = 5; z.air = true; }
  if (kind === "garlic") { z.range = 82; z.rof = 1.6; z.dmg = 4; z.targets = 12; z.slow = 0.3; z.slowT = 1.6; }
  return z;
}

function statsForBase(kind: TowerId, a: number, b: number): TStats {
  const s = baseStats(kind);
  const A = clamp(a, 0, 4), B = clamp(b, 0, 4);
  if (kind === "ladybug") {
    if (A >= 1) s.rof *= 0.7;
    if (A >= 2) s.targets = 2;
    if (A >= 3) { s.targets = 3; s.range += 18; }
    if (A >= 4) { s.instaSmall = true; s.rof *= 0.8; }
    if (B >= 1) s.dmg += 4;
    if (B >= 2) { s.pierce += 3; s.dmg += 3; }
    if (B >= 3) { s.air = true; s.range += 16; }
    if (B >= 4) { s.dmg += 14; s.execute = 0.25; }
  } else if (kind === "neem") {
    if (A >= 1) s.cone = 70;
    if (A >= 2) { s.air = true; s.slowT += 0.7; s.slow += 0.08; }
    if (A >= 3) { s.slow = 0.6; s.slowT = 2.6; }
    if (A >= 4) s.stun = 0.45;
    if (B >= 1) { s.dmg += 2; s.dot = 3; s.dotT = 2; }
    if (B >= 2) { s.dot = 6; s.dotT = 3; s.dmg += 1; }
    if (B >= 3) { s.camo = true; s.camoDmg = 1.5; s.dot += 2; }
    if (B >= 4) { s.dmg += 8; s.cone = Math.max(s.cone, 80); s.range += 16; }
  } else if (kind === "sticky") {
    if (A >= 1) s.charges = 20;
    if (A >= 2) { s.charges = 40; s.slow = 0.8; s.range = 28; }
    if (A >= 3) { s.charges = 80; s.stun = 0.35; }
    if (A >= 4) { s.permanent = true; s.charges = 9999; }
    if (B >= 1) s.dmg = 5;
    if (B >= 2) { s.dmg = 12; s.pierce = 3; }
    if (B >= 3) { s.dmg = 18; s.stun = Math.max(s.stun, 0.6); }
    if (B >= 4) { s.dmg = 28; s.rof = 0.18; }
  } else if (kind === "scarecrow") {
    if (A >= 1) s.rof = 0.55;
    if (A >= 2) { s.rof = 0.4; s.air = true; }
    if (A >= 3) s.targets = 2;
    if (A >= 4) s.bounce = 2;
    if (B >= 1) { s.range += 40; s.dmg += 6; }
    if (B >= 2) { s.pierce = 5; s.dmg += 6; }
    if (B >= 3) { s.camo = true; s.dmg += 4; } // crit handled in fire
    if (B >= 4) { s.dmg += 28; s.range += 50; s.rof *= 1.05; }
  } else if (kind === "mantis") {
    if (A >= 1) s.rof = 0.4;
    if (A >= 2) s.targets = 3;
    if (A >= 3) { s.targets = 12; s.rof *= 0.9; }
    if (A >= 4) { s.range += 16; s.rof = 0.22; }
    if (B >= 1) s.dmg += 8;
    if (B >= 2) { s.pierce = 8; s.dmg += 4; }
    if (B >= 3) s.execute = 0.2;
    if (B >= 4) { s.dmg += 22; s.execute = 0.22; }
  } else if (kind === "predatory") {
    if (A >= 1) s.stacks = 2;
    if (A >= 2) { s.stacks = 3; s.rof = 0.8; }
    if (A >= 3) s.spread = 90;
    if (A >= 4) { s.spread = 140; s.dotT += 1.6; }
    if (B >= 1) s.dot = 9;
    if (B >= 2) s.air = true;
    if (B >= 3) { s.pierce = 99; s.camo = true; }
    if (B >= 4) { s.dot = 18; s.burn = 22; }
  } else if (kind === "uv") {
    if (A >= 1) s.range += 34;
    if (A >= 2) s.detectAura = 110;
    if (A >= 3) { s.detectAura = 170; s.dmg += 4; s.range += 16; }
    if (A >= 4) { s.splash = 1; } // sunburst flag via splash===1 + planeCd unused; handled in fire
    if (B >= 1) { s.dmg += 4; s.camoDmg = 2; }
    if (B >= 2) { s.dot = 4; s.dotT = 2; }
    if (B >= 3) s.targets = 2;
    if (B >= 4) { s.targets = 4; s.dmg += 10; }
  } else if (kind === "duster") {
    if (A >= 1) { s.planeCd = 5; s.rof = 5; }
    if (A >= 2) { s.planeN = 12; s.camo = true; }
    if (A >= 3) { s.planeN = 22; } // carpet: drop along path
    if (A >= 4) { s.planeCd = 3.2; s.rof = 3.2; s.targets = 2; }
    if (B >= 1) { s.planeDmg = 18; s.dmg = 18; }
    if (B >= 2) { s.pierce = 6; s.splash = 38; }
    if (B >= 3) { s.planeDmg += 16; s.bonus = { beetle: 1.6, king: 1.5, queen: 1.3 }; }
    if (B >= 4) { s.planeDmg += 22; s.dot = 8; s.dotT = 2.5; s.splash = 46; }
  } else if (kind === "burdock") {
    if (A >= 1) { s.burr = 0.25; s.burrT = 4; }
    if (A >= 2) s.targets = 2;
    if (A >= 3) s.splash = 40;
    if (A >= 4) { s.stun = 0.4; s.burr = 0.35; }
    if (B >= 1) s.dmg += 5;
    if (B >= 2) { s.pierce = 3; s.dmg += 2; }
    if (B >= 3) { s.range += 30; s.air = true; s.camo = true; }
    if (B >= 4) { s.dmg += 18; s.dot = 6; s.dotT = 2; }
  } else if (kind === "martin") {
    if (A >= 1) s.rof *= 0.75;
    if (A >= 2) s.targets = 2;
    if (A >= 3) { s.targets = 3; s.range += 20; }
    if (A >= 4) { s.rof *= 0.7; s.dmg += 6; }
    if (B >= 1) s.dmg += 4;
    if (B >= 2) { s.pierce = 3; s.bonus = { gnat: 1.25, locust: 1.6, king: 1.2 }; }
    if (B >= 3) s.airOnly = false;
    if (B >= 4) { s.dmg += 14; s.bonus = { gnat: 1.25, locust: 1.6, king: 1.6, joe: 1.4 }; }
  } else if (kind === "hummingbird") {
    if (A >= 1) s.rof *= 0.75;
    if (A >= 2) s.targets = 2;
    if (A >= 3) { s.targets = 3; s.range += 20; }
    if (A >= 4) { s.rof *= 0.7; s.dmg += 4; }
    if (B >= 1) { s.range += 30; s.dmg += 2; }
    if (B >= 2) { s.pierce = 4; s.dmg += 4; }
    if (B >= 3) { s.camo = true; s.dmg += 4; }
    if (B >= 4) { s.dmg += 18; s.range += 40; }
  } else if (kind === "garlic") {
    if (A >= 1) { s.slow = 0.45; s.slowT = 2.2; }
    if (A >= 2) { s.range += 20; s.air = true; }
    if (A >= 3) s.stun = 0.3;
    if (A >= 4) { s.slow = 0.65; s.slowT = 3; s.stun = 0.5; }
    if (B >= 1) s.dmg += 4;
    if (B >= 2) { s.pierce = 4; s.dmg += 2; s.dot = 3; s.dotT = 2; }
    if (B >= 3) { s.range += 24; s.camo = true; }
    if (B >= 4) { s.dmg += 16; s.dot = 8; s.dotT = 2.5; }
  }
  return s;
}

function investOf(t: Tower): number {
  const def = TDEF[t.kind];
  let n = def.cost;
  for (let i = 0; i < t.a; i++) n += def.paths[0][i].cost;
  for (let i = 0; i < t.b; i++) n += def.paths[1][i].cost;
  return n;
}
function refundOf(t: Tower): number { return Math.max(0, Math.floor(t.spent)); }
function canUpgrade(t: Tower, path: 0 | 1): boolean {
  const cur = path === 0 ? t.a : t.b;
  const other = path === 0 ? t.b : t.a;
  if (cur >= 4) return false;
  if (cur >= 2 && other >= 3) return false;
  return true;
}

function hpMultWave(wave: number, kind: EnemyId): number {
  if (kind === "king" || kind === "joe") return scaleKing(wave) / EDEFS.king.hp;
  return scaleHp(EDEFS[kind].hp, wave) / EDEFS[kind].hp;
}


/* ---------- art helpers ---------- */
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}
function ellipse(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}
function goldGrad(c: CanvasRenderingContext2D, x: number, y: number, r: number, a: string, b: string): CanvasGradient {
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, a); g.addColorStop(1, b); return g;
}

/* ---------- realism helpers (plant, defenders, lighting — pest art is untouched) ---------- */
let SHADOW_IMG: HTMLCanvasElement | null = null;
/** Soft directional drop shadow. The sun sits top-left, so callers offset shadows down-right. */
function castShadow(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.32): void {
  if (!SHADOW_IMG) {
    const cv = document.createElement("canvas"); cv.width = 64; cv.height = 64;
    const g = cv.getContext("2d");
    if (g) {
      const gr = g.createRadialGradient(32, 32, 3, 32, 32, 32);
      gr.addColorStop(0, "rgba(28,18,6,1)"); gr.addColorStop(0.5, "rgba(28,18,6,0.72)"); gr.addColorStop(1, "rgba(28,18,6,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    }
    SHADOW_IMG = cv;
  }
  const ga = c.globalAlpha;
  c.globalAlpha = ga * a;
  c.drawImage(SHADOW_IMG, x - rx * 1.3, y - ry * 1.3, rx * 2.6, ry * 2.6);
  c.globalAlpha = ga;
}
function easeOutCubic(k: number): number { const u = 1 - clamp(k, 0, 1); return 1 - u * u * u; }
/** Gentle wind with slow gusts, shared by the plant, crops, windsock and smoke. */
function windAt(t: number, x = 0): number {
  const gust = Math.max(0, Math.sin(t * 0.23 + x * 0.001));
  return Math.sin(t * 0.9 + x * 0.004) * 0.55 + Math.sin(t * 2.3 + x * 0.011) * 0.25 + gust * gust * gust * 0.5;
}
function mixHex(a: string, b: string, k: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p: number, sh: number): number => (p >> sh) & 255;
  const m = (sh: number): number => Math.round(ch(pa, sh) + (ch(pb, sh) - ch(pa, sh)) * clamp(k, 0, 1));
  return "#" + ((1 << 24) + (m(16) << 16) + (m(8) << 8) + m(0)).toString(16).slice(1);
}

/** Palmate hemp fan leaf: 5–7 serrated lance leaflets with midribs, pointing up (-y) at ang = 0. */
function drawHempLeaf(c: CanvasRenderingContext2D, x: number, y: number, s: number, ang: number, col: string, wilt: number, broad = 0.35): void {
  c.save(); c.translate(x, y); c.rotate(ang);
  const droop = wilt * 0.85;
  c.rotate(droop * (ang >= 0 ? 1 : -1) * 0.25);
  const leaflets = s < 13 ? 5 : 7;
  const mid = (leaflets - 1) / 2;
  const steps = SETTINGS.hd ? 9 : 5;
  const dark = mixHex(col, "#0c240a", 0.4), light = mixHex(col, "#eaffb8", 0.28);
  for (let i = 0; i < leaflets; i++) {
    const off = i - mid;
    const a = off * (0.34 + wilt * 0.14) * (1 + broad * 0.1);
    const rel = 1 - Math.abs(off) / (mid + 1.1);
    const len = s * (0.36 + rel * 0.84) * (1 - wilt * 0.22);
    const w = len * (0.085 + broad * 0.095);
    const bend = wilt * 0.55 * (off === 0 ? 0.4 : Math.sign(off));
    c.save(); c.rotate(a);
    const px = (u: number, side: number, wd: number): number => side * wd + bend * u * u * len * 0.35;
    const wAt = (u: number): number => Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.7)) * w;
    c.beginPath(); c.moveTo(0, 0);
    for (let k = 0; k < steps; k++) {
      const u0 = (k + 0.45) / steps, u1 = (k + 1) / steps;
      c.lineTo(px(u0, -1, wAt(u0) * 0.8), -u0 * len);
      if (k < steps - 1) c.lineTo(px(u1, -1, wAt(u1 - 0.12 / steps)), -u1 * len + len * 0.02);
    }
    c.lineTo(px(1, 0, 0), -len);
    for (let k = steps - 1; k >= 0; k--) {
      const u0 = (k + 0.45) / steps, u1 = (k + 1) / steps;
      if (k < steps - 1) c.lineTo(px(u1, 1, wAt(u1 - 0.12 / steps)), -u1 * len + len * 0.02);
      c.lineTo(px(u0, 1, wAt(u0) * 0.8), -u0 * len);
    }
    c.closePath();
    const g = c.createLinearGradient(-w, 0, w * 0.6, -len);
    g.addColorStop(0, dark); g.addColorStop(0.55, col); g.addColorStop(1, light);
    c.fillStyle = g; c.fill();
    c.strokeStyle = SETTINGS.hd ? "rgba(14,30,8,0.26)" : "rgba(14,30,8,0.55)"; c.lineWidth = Math.max(0.5, s * 0.022); c.lineJoin = "round"; c.stroke();
    c.strokeStyle = "rgba(236,255,200,0.55)"; c.lineWidth = Math.max(0.4, s * 0.02);
    c.beginPath(); c.moveTo(0, -len * 0.04); c.quadraticCurveTo(bend * len * 0.1, -len * 0.5, px(0.92, 0, 0), -len * 0.92); c.stroke();
    c.restore();
  }
  c.restore();
}

const INK = "#1a1008";
const HILL_H = 112;
function ink(c: CanvasRenderingContext2D, w = 2.4): void {
  c.strokeStyle = INK; c.lineWidth = w; c.lineJoin = "round"; c.lineCap = "round";
}
function fillStroke(c: CanvasRenderingContext2D, fill: string, w = 2.4): void {
  c.fillStyle = fill; c.fill(); ink(c, w); c.stroke();
}
function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, w = 2.2): void {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); fillStroke(c, fill, w);
}
function oval(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, w = 2.2): void {
  ellipse(c, x, y, rx, ry); fillStroke(c, fill, w);
}
function shadowBlob(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.28): void {
  c.fillStyle = `rgba(40,24,8,${a})`; ellipse(c, x, y, rx, ry); c.fill();
}
function toonEyes(c: CanvasRenderingContext2D, x: number, y: number, s: number, blink = false, lx = 0, ly = 0, mad = false): void {
  const gap = s * 0.72;
  for (const side of [-1, 1]) {
    const ex = x + side * gap, ey = y;
    if (blink) {
      ink(c, Math.max(1.6, s * 0.22));
      c.beginPath(); c.moveTo(ex - s * 0.55, ey); c.quadraticCurveTo(ex, ey + s * 0.12, ex + s * 0.55, ey); c.stroke();
      continue;
    }
    oval(c, ex, ey, s * 0.62, s * 0.72, "#fffdf0", Math.max(1.6, s * 0.18));
    const px = ex + lx * s * 0.25, py = ey + ly * s * 0.22 + (mad ? s * 0.08 : 0);
    c.fillStyle = INK; c.beginPath(); c.arc(px, py, s * 0.28, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(px - s * 0.1, py - s * 0.12, s * 0.1, 0, Math.PI * 2); c.fill();
    if (mad) {
      ink(c, Math.max(1.8, s * 0.2));
      c.beginPath();
      c.moveTo(ex - side * s * 0.7, ey - s * 0.95);
      c.lineTo(ex + side * s * 0.15, ey - s * 0.3);
      c.stroke();
    }
  }
}
function toonMouth(c: CanvasRenderingContext2D, x: number, y: number, w: number, open: number, smile = true): void {
  ink(c, 2.1);
  if (open > 0.12) {
    c.fillStyle = "#4a1020";
    c.beginPath(); c.ellipse(x, y, w * 0.48, w * 0.18 + open * w * 0.32, 0, 0, Math.PI * 2);
    c.fill(); c.stroke();
    if (open > 0.35) {
      c.fillStyle = "#e07080";
      c.beginPath(); c.ellipse(x, y + w * 0.14, w * 0.22, w * 0.1, 0, 0, Math.PI * 2); c.fill();
    }
  } else {
    c.beginPath();
    if (smile) c.arc(x, y - w * 0.02, w * 0.36, 0.2, Math.PI - 0.2);
    else c.arc(x, y + w * 0.18, w * 0.28, Math.PI + 0.25, -0.25);
    c.stroke();
  }
}

function drawPlantPot(c: CanvasRenderingContext2D, wilt: number): void {
  castShadow(c, 8, 22, 38, 12, 0.4);
  c.save(); c.translate(0, 8); c.scale(0.86, 0.86); c.translate(0, -8);
  const pg = c.createLinearGradient(-26, 0, 26, 0);
  pg.addColorStop(0, "#d48a56"); pg.addColorStop(0.45, "#b8643a"); pg.addColorStop(1, "#6e3418");
  c.beginPath(); c.moveTo(-26, 6); c.lineTo(-21, 26); c.quadraticCurveTo(0, 31, 21, 26); c.lineTo(26, 6); c.closePath();
  c.fillStyle = pg; c.fill(); c.strokeStyle = SETTINGS.hd ? "rgba(40,16,6,0.35)" : "rgba(40,16,6,0.7)"; c.lineWidth = SETTINGS.hd ? 0.8 : 1.6; c.stroke();
  if (SETTINGS.hd) { c.fillStyle = "rgba(90,40,18,0.22)"; for (let i = 0; i < 26; i++) { const a = i * 1.37, rr3 = (i * 5.3) % 22; c.beginPath(); c.arc(Math.cos(a) * rr3 * 0.9, 16 + Math.sin(a * 1.7) * 8, 0.55, 0, Math.PI * 2); c.fill(); } }
  c.beginPath(); c.ellipse(0, 6, 29, 9, 0, 0, Math.PI * 2);
  c.fillStyle = goldGrad(c, -6, 2, 30, "#e8a070", "#9a4e28"); c.fill(); c.stroke();
  c.beginPath(); c.ellipse(0, 6.5, 24.5, 6.6, 0, 0, Math.PI * 2);
  const sg = c.createRadialGradient(-4, 4, 2, 0, 6, 25);
  sg.addColorStop(0, wilt > 0.55 ? "#6a4e30" : "#4e3420"); sg.addColorStop(1, "#20140a");
  c.fillStyle = sg; c.fill();
  c.fillStyle = "rgba(235,230,215,0.7)";
  for (let i = 0; i < 9; i++) { const a = i * 2.39, r = 6 + (i * 7) % 15; c.beginPath(); c.arc(Math.cos(a) * r, 6.5 + Math.sin(a) * r * 0.24, 0.8, 0, Math.PI * 2); c.fill(); }
  c.restore();
}

/** John's hemp plant: pot (optional), a real stalk with opposite leaf pairs, a top cola, and the little face. */
function drawPlant(c: CanvasRenderingContext2D, wilt: number, t: number, strain: Strain | null = null, withPot = true): void {
  const ind = strain === "indica", sat = strain === "sativa", rud = strain === "ruderalis";
  const broad = ind ? 0.9 : sat ? 0.12 : rud ? 0.55 : 0.4;
  const H = 64 * (ind ? 0.86 : sat ? 1.06 : rud ? 0.78 : 1);
  const healthy = ind ? "#2e7a36" : sat ? "#5cb83e" : rud ? "#7a9e2e" : "#44a23a";
  const col = wilt < 0.25 ? healthy : wilt < 0.5 ? mixHex(healthy, "#a8b030", 0.55) : wilt < 0.75 ? "#b89a32" : "#8a6228";
  const sway = Math.sin(t * 1.6) * 0.04;
  c.save();
  if (withPot) drawPlantPot(c, wilt);
  const stemAt = (u: number): Pt => ({ x: Math.sin(u * Math.PI * 0.5) * wilt * 12 + sway * u * 20, y: 6 - u * H * (1 - wilt * 0.12) });
  // stalk
  c.lineCap = "round";
  for (const [w, cl] of [[5.2, "rgba(30,40,12,0.6)"], [3.6, mixHex(col, "#6a5a2a", 0.45)]] as [number, string][]) {
    c.strokeStyle = cl; c.lineWidth = w; c.beginPath();
    for (let k = 0; k <= 8; k++) { const p = stemAt(k / 8); if (k === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); }
    c.stroke();
  }
  // opposite leaf pairs; each node turns 90° from the last (decussate), lower leaves biggest
  const nodes = ind ? 4 : rud ? 3 : 5;
  for (let i = 0; i < nodes; i++) {
    const u = 0.16 + i * (0.66 / (nodes - 1));
    const p = stemAt(u);
    const size = (ind ? 33 : 31) * (1 - u * 0.5);
    const side = i % 2 === 0;
    for (const sd of [-1, 1]) {
      let th = sd * (side ? 1.2 - u * 0.35 : 0.55 + u * 0.1);
      th += sd * wilt * 0.9;
      const pet = size * (side ? 0.32 : 0.18);
      const bx = p.x + Math.sin(th) * pet, by = p.y - Math.cos(th) * pet * (side ? 1 : 0.6);
      c.strokeStyle = mixHex(col, "#2a3a10", 0.3); c.lineWidth = 1.3;
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(bx, by); c.stroke();
      c.save(); c.translate(bx, by); if (!side) c.scale(1, 0.78);
      drawHempLeaf(c, 0, 0, side ? size : size * 0.82, th, side ? col : mixHex(col, "#0c240a", 0.12), wilt, broad);
      c.restore();
    }
  }
  // top cola: small leaves around a dense bud with pistils
  const top = stemAt(1);
  for (const a of [-0.75, 0.75, -0.25, 0.25]) drawHempLeaf(c, top.x, top.y + 3, 11, a + wilt * 0.6 * Math.sign(a), col, wilt, broad);
  const budC = wilt < 0.5 ? (ind ? "#6aa850" : rud ? "#c8a050" : "#96d070") : "#b8a860";
  for (let k = 0; k < 6; k++) {
    const by = top.y + 4 - k * 2.6, bx = top.x + Math.sin(k * 2.1) * 1.6;
    c.beginPath(); c.ellipse(bx, by, 5.4 - k * 0.45, 3.4, 0, 0, Math.PI * 2);
    c.fillStyle = goldGrad(c, bx, by, 6, mixHex(budC, "#ffffff", 0.25), mixHex(budC, "#1a3a10", 0.35)); c.fill();
  }
  if (wilt < 0.6) {
    c.strokeStyle = wilt < 0.3 ? "rgba(236,150,70,0.9)" : "rgba(170,110,60,0.9)"; c.lineWidth = 0.7;
    for (let k = 0; k < 10; k++) {
      const a = k * 2.4, bx = top.x + Math.cos(a) * 4, by = top.y - 4 + Math.sin(a) * 6;
      c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo(bx + Math.cos(a) * 2, by - 2, bx + Math.cos(a) * 3, by - 3.2); c.stroke();
    }
    if (SETTINGS.hd) { c.fillStyle = "rgba(255,255,245,0.8)"; for (let k = 0; k < 8; k++) { c.beginPath(); c.arc(top.x + Math.cos(k * 1.7) * 3.5, top.y - 2 + Math.sin(k * 2.3) * 6, 0.45, 0, Math.PI * 2); c.fill(); } }
  }
  // the little face lives on the cola
  const blink = ((t * 0.7) % 4.2) > 4.0;
  toonEyes(c, top.x, top.y + 6, 2.5, blink || wilt > 0.8, 0, wilt * 0.8, false);
  toonMouth(c, top.x, top.y + 10.5, 4, wilt > 0.7 ? 0 : 0.05, wilt < 0.5);
  c.restore();
}

let PLANT_SPR: { key: string; frames: HTMLCanvasElement[] } | null = null;
/** Foliage-only plant frames for this strain, cached per wilt stage and render size. */
function plantFrame(strain: Strain | null, wilt: number, worldScale: number, dpr: number): HTMLCanvasElement | null {
  const sc = spriteScale();
  const destP = SETTINGS.hd ? Math.max(1, Math.round(140 * worldScale * dpr)) : 0;
  const key = String(strain) + "|" + sc + "|" + destP;
  if (!PLANT_SPR || PLANT_SPR.key !== key) {
    const frames: HTMLCanvasElement[] = [];
    for (let i = 0; i < 5; i++) {
      const p = makeC(Math.round(140 * sc), Math.round(140 * sc));
      const pc = p.getContext("2d");
      if (pc) { prepCtx(pc, true); pc.scale(sc, sc); pc.translate(70, 84); drawPlant(pc, i / 4, 0, strain, false); }
      frames.push(destP ? downscaleC(p, destP, destP) : p);
    }
    PLANT_SPR = { key, frames };
  }
  return PLANT_SPR.frames[clamp(Math.floor(wilt * 4.999), 0, 4)] ?? null;
}

/** Sun from the top-left and a soft vignette, baked once into the HD farm layer (never drawn over pests). */
function drawSunlight(c: CanvasRenderingContext2D): void {
  const g = c.createRadialGradient(120, -60, 40, 120, -60, 1050);
  g.addColorStop(0, "rgba(255,240,190,0.24)"); g.addColorStop(0.45, "rgba(255,228,168,0.07)"); g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g; c.fillRect(0, 0, WW, WH);
  const v = c.createRadialGradient(WW * 0.42, WH * 0.42, Math.min(WW, WH) * 0.38, WW * 0.5, WH * 0.5, Math.max(WW, WH) * 0.78);
  v.addColorStop(0, "rgba(10,22,6,0)"); v.addColorStop(1, "rgba(10,24,6,0.26)");
  c.fillStyle = v; c.fillRect(0, 0, WW, WH);
}

/* ---------- crops planted before wave 1 ---------- */
function drawTrefoil(c: CanvasRenderingContext2D, x: number, y: number, r: number, ang: number): void {
  c.save(); c.translate(x, y); c.rotate(ang);
  for (let k = 0; k < 3; k++) {
    c.rotate(Math.PI * 2 / 3);
    c.beginPath(); c.ellipse(0, -r * 0.55, r * 0.5, r * 0.6, 0, 0, Math.PI * 2);
    c.fillStyle = goldGrad(c, 0, -r * 0.6, r * 0.7, "#6cc458", "#2a7a2a"); c.fill();
    c.strokeStyle = "rgba(230,255,220,0.55)"; c.lineWidth = 0.6;
    c.beginPath(); c.moveTo(-r * 0.25, -r * 0.45); c.lineTo(0, -r * 0.62); c.lineTo(r * 0.25, -r * 0.45); c.stroke();
  }
  c.restore();
}
function drawCrop(c: CanvasRenderingContext2D, kind: CropId, t: number, grow: number): void {
  const g = Math.max(0.12, easeOutCubic(grow));
  castShadow(c, 4, 6, 14 * g + 3, 6 * g + 2, 0.3);
  c.beginPath(); c.ellipse(0, 3, 11, 4.6, 0, 0, Math.PI * 2);
  c.fillStyle = goldGrad(c, -2, 2, 12, "#8a6440", "#3a2414"); c.fill();
  c.save(); c.translate(0, 3); c.scale(g, g); c.translate(0, -3);
  const w = windAt(t, 0);
  if (kind === "clover") {
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.3, r = 4 + (i % 3) * 3; drawTrefoil(c, Math.cos(a) * r, Math.sin(a) * r * 0.55 - 1, 3.3, a + w * 0.12); }
    for (const [fx, fy] of [[-3, -7], [6, -5]]) {
      for (let k = 0; k < 9; k++) { const a = k * 2.4, rr2 = (k % 3) * 0.9; c.beginPath(); c.arc(fx + w * 0.8 + Math.cos(a) * rr2, fy + Math.sin(a) * rr2, 1.1, 0, Math.PI * 2); c.fillStyle = k % 2 ? "#fff6f8" : "#f0c8d8"; c.fill(); }
    }
  } else if (kind === "sativaCrop") {
    for (const sd of [-1, 1]) {
      c.save(); c.translate(sd * 5, 0); c.rotate(sd * 0.9 + w * 0.05);
      c.beginPath(); c.ellipse(0, -4, 3.6, 6, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, 0, -5, 7, "#7ac84c", "#2e6a1e"); c.fill();
      c.restore();
    }
    const hx = -2 + w * 1.4, hy = -13;
    c.strokeStyle = "#4a7a22"; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 2); c.quadraticCurveTo(0, -6, hx, hy); c.stroke();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      c.save(); c.translate(hx, hy); c.rotate(a);
      c.beginPath(); c.ellipse(0, -6.3, 1.5, 3, 0, 0, Math.PI * 2); c.fillStyle = k % 2 ? "#ffd23a" : "#f4b820"; c.fill();
      c.restore();
    }
    c.beginPath(); c.arc(hx, hy, 4.4, 0, Math.PI * 2); c.fillStyle = goldGrad(c, hx, hy, 5, "#7a4a1c", "#2a1606"); c.fill();
    if (SETTINGS.hd) { c.fillStyle = "rgba(240,200,120,0.5)"; for (let k = 0; k < 14; k++) { const a = k * 2.4, r = Math.sqrt(k) * 1.1; c.beginPath(); c.arc(hx + Math.cos(a) * r, hy + Math.sin(a) * r, 0.4, 0, Math.PI * 2); c.fill(); } }
  } else if (kind === "ruderalCrop") {
    // stinging nettle: upright stems with opposite, saw-toothed leaves, fine hairs and drooping green catkins
    for (const [sx, sh] of [[-4, 15], [1, 18], [5, 13]] as [number, number][]) {
      const tip = sx * 1.3 + w * 2 * (sh / 16);
      c.strokeStyle = "#3e5a22"; c.lineWidth = 1.2; c.beginPath(); c.moveTo(sx * 0.5, 2); c.quadraticCurveTo(sx, -sh * 0.5, tip, -sh); c.stroke();
      for (let j = 0; j < 3; j++) {
        const u = 0.35 + j * 0.22, nx = sx * 0.5 + (tip - sx * 0.5) * u, ny = 2 - (sh + 2) * u, ls = 4.2 - j * 0.9;
        for (const sd of [-1, 1]) {
          c.save(); c.translate(nx, ny); c.rotate(sd * (1.0 - j * 0.15) + w * 0.05);
          c.beginPath(); c.moveTo(0, 0);
          for (let k = 0; k <= 4; k++) { const v = k / 4; c.lineTo(-ls * 0.55 * Math.sin(v * Math.PI) - (k % 2) * 0.6, -ls * 1.6 * v); }
          for (let k = 4; k >= 0; k--) { const v = k / 4; c.lineTo(ls * 0.55 * Math.sin(v * Math.PI) + (k % 2) * 0.6, -ls * 1.6 * v); }
          c.closePath(); c.fillStyle = goldGrad(c, 0, -ls * 0.8, ls * 1.2, "#6a9a3a", "#24461a"); c.fill();
          c.restore();
        }
        if (j === 1) { c.strokeStyle = "#9ab860"; c.lineWidth = 0.6; c.beginPath(); c.moveTo(nx, ny); c.quadraticCurveTo(nx + 3, ny + 1, nx + 3.5, ny + 4); c.stroke(); }
      }
      if (SETTINGS.hd) { c.strokeStyle = "rgba(240,250,220,0.55)"; c.lineWidth = 0.4; for (let k = 0; k < 5; k++) { const v = 0.2 + k * 0.15, hx = sx * 0.5 + (tip - sx * 0.5) * v, hy = 2 - (sh + 2) * v; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx + 1.2, hy - 0.8); c.stroke(); } }
    }
  } else {
    c.lineCap = "round";
    for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * 0.28; c.strokeStyle = k % 2 ? "#8aa888" : "#6a8a6a"; c.lineWidth = 1.3; c.beginPath(); c.moveTo(0, 2); c.lineTo(Math.cos(a) * 9, 2 + Math.sin(a) * 6); c.stroke(); }
    for (let k = 0; k < 7; k++) {
      const bx = (k - 3) * 2.2, len = 13 + (k % 3) * 2.5, tip = bx * 1.6 + w * 2.2 * (len / 14);
      c.strokeStyle = "#6a8a5a"; c.lineWidth = 0.9; c.beginPath(); c.moveTo(bx * 0.4, 2); c.quadraticCurveTo(bx, -len * 0.5, tip, -len); c.stroke();
      for (let j = 0; j < 4; j++) { const u = 0.68 + j * 0.1; c.beginPath(); c.ellipse(bx * 0.4 + (tip - bx * 0.4) * u, 2 - (len + 2) * u, 1.3, 1.8, 0, 0, Math.PI * 2); c.fillStyle = j % 2 ? "#9a7ae0" : "#7a5ac8"; c.fill(); }
    }
  }
  c.restore();
}

function drawPathDirt(c: CanvasRenderingContext2D): void {
  c.lineJoin = "round"; c.lineCap = "round";
  const stroke = (w: number, col: string): void => {
    c.strokeStyle = col; c.lineWidth = w;
    c.beginPath();
    c.moveTo(PATH_RAW[0].x, PATH_RAW[0].y);
    for (let i = 1; i < PATH_RAW.length; i++) c.lineTo(PATH_RAW[i].x, PATH_RAW[i].y);
    c.stroke();
  };
  stroke(PATH_W + 14, INK);
  stroke(PATH_W + 8, "#6a3e14");
  stroke(PATH_W, "#d4a054");
  stroke(PATH_W - 10, "#e8b86a");
  const rng = mulberry(77);
  for (let i = 0; i < 90; i++) {
    const d = rng() * PLEN;
    const p = posAt(d);
    const ox = (rng() - 0.5) * PATH_W * 0.55, oy = (rng() - 0.5) * PATH_W * 0.4;
    c.fillStyle = rng() > 0.5 ? "#c4843c" : "#f0c878";
    c.beginPath(); c.ellipse(p.x + ox, p.y + oy, 2 + rng() * 3, 1.2 + rng() * 2, rng() * 4, 0, Math.PI * 2); c.fill();
  }
}

function drawHillside(c: CanvasRenderingContext2D): void {
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(WW, 0);
  c.lineTo(WW, 70);
  c.quadraticCurveTo(820, 128, 640, 100);
  c.quadraticCurveTo(480, 78, 300, 118);
  c.quadraticCurveTo(160, 142, 0, 96);
  c.closePath();
  fillStroke(c, "#4aa83c", 3.2);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(WW, 0);
  c.lineTo(WW, 36);
  c.quadraticCurveTo(700, 70, 400, 44);
  c.quadraticCurveTo(180, 28, 0, 52);
  c.closePath();
  fillStroke(c, "#6fd24a", 2.4);
  const rng = mulberry(19);
  for (let i = 0; i < 40; i++) {
    const x = 16 + rng() * (WW - 32), y = 10 + rng() * 90;
    c.fillStyle = rng() > 0.5 ? "rgba(46,120,36,0.28)" : "rgba(150,230,90,0.28)";
    c.beginPath(); c.ellipse(x, y, 14 + rng() * 28, 7 + rng() * 14, rng() * 3, 0, Math.PI * 2); c.fill();
  }
  for (let i = 0; i < 55; i++) {
    const x = 20 + rng() * (WW - 40), y = 14 + rng() * 80;
    c.fillStyle = rng() > 0.5 ? "#2e8a28" : "#8ae05a";
    c.beginPath();
    c.moveTo(x, y + 6);
    c.quadraticCurveTo(x + 3 + rng() * 3, y - 7 - rng() * 6, x + 7, y + 5);
    c.quadraticCurveTo(x + 2, y - 2, x, y + 6);
    c.fill();
  }
  // little dirt crease where the swarm will pour over
  c.beginPath();
  c.moveTo(80, 86);
  c.quadraticCurveTo(400, 60, 900, 78);
  ink(c, 2.2); c.strokeStyle = "#5a3810"; c.stroke();
}

function drawBarnRoof(c: CanvasRenderingContext2D): void {
  const { x, y, w, h } = BARN;
  shadowBlob(c, x + w * 0.5, y + h * 0.7, w * 0.48, 16, 0.25);
  // top-down barn: rectangle with peaked ridge and south doors
  c.beginPath(); rr(c, x + 6, y + 10, w - 12, h - 16, 8);
  fillStroke(c, "#c43c2c", 3.2);
  // ridge
  c.beginPath(); c.moveTo(x + 10, y + 18); c.lineTo(x + w - 10, y + 18);
  ink(c, 4); c.strokeStyle = "#8a2018"; c.stroke();
  // roof boards
  ink(c, 1.6); c.strokeStyle = "#8a2018";
  for (let i = 1; i < 6; i++) {
    const yy = y + 22 + i * ((h - 36) / 6);
    c.beginPath(); c.moveTo(x + 14, yy); c.lineTo(x + w - 14, yy); c.stroke();
  }
  // south door
  c.beginPath(); rr(c, x + w * 0.38, y + h - 38, w * 0.24, 26, 4);
  fillStroke(c, "#6a3a18", 2.2);
  disc(c, x + w * 0.58, y + h - 24, 2.4, "#e8c050", 1);
  // weather vane
  disc(c, x + w * 0.5, y + 12, 4, "#e8c050", 2);
  c.beginPath(); c.moveTo(x + w * 0.5, y + 12); c.lineTo(x + w * 0.5, y - 6); ink(c, 2); c.stroke();
  c.beginPath(); c.moveTo(x + w * 0.5, y - 6); c.lineTo(x + w * 0.5 + 12, y - 2); c.lineTo(x + w * 0.5, y + 2); c.closePath();
  fillStroke(c, "#f0d060", 1.6);
}

function drawPondBasin(c: CanvasRenderingContext2D): void {
  shadowBlob(c, POND.x + 4, POND.y + 8, POND.r + 4, POND.r * 0.72, 0.22);
  oval(c, POND.x, POND.y, POND.r, POND.r * 0.78, "#1a6a8a", 3);
  oval(c, POND.x - 6, POND.y - 4, POND.r * 0.72, POND.r * 0.52, "#2ab0c8", 2);
  oval(c, POND.x - 12, POND.y - 8, POND.r * 0.32, POND.r * 0.2, "#8ae8f0", 0);
  // lily pads
  for (const p of [{ x: -18, y: 8 }, { x: 16, y: -6 }, { x: 6, y: 18 }]) {
    oval(c, POND.x + p.x, POND.y + p.y, 10, 7, "#3cb848", 2);
    disc(c, POND.x + p.x + 2, POND.y + p.y, 2.2, "#f0d060", 1.2);
  }
  // cattails
  for (const p of [{ x: -48, y: -20 }, { x: 44, y: 16 }, { x: -36, y: 28 }]) {
    ink(c, 2.2);
    c.beginPath(); c.moveTo(POND.x + p.x, POND.y + p.y); c.lineTo(POND.x + p.x + 2, POND.y + p.y - 16); c.stroke();
    oval(c, POND.x + p.x + 2, POND.y + p.y - 20, 3.2, 6, "#8a3a18", 1.6);
  }
}

function drawTractor(c: CanvasRenderingContext2D, x: number, y: number): void {
  shadowBlob(c, x, y + 8, 28, 12, 0.28);
  c.save(); c.translate(x, y); c.rotate(-0.25);
  // body top-down
  c.beginPath(); rr(c, -22, -10, 36, 20, 5); fillStroke(c, "#d43c28", 2.6);
  c.beginPath(); rr(c, 6, -8, 16, 16, 4); fillStroke(c, "#f0d24a", 2.2);
  disc(c, -16, 8, 8, "#2a2418", 2.4);
  disc(c, -16, 8, 3.5, "#c4b090", 1.5);
  disc(c, 14, 9, 6, "#2a2418", 2.2);
  disc(c, 14, 9, 2.6, "#c4b090", 1.4);
  disc(c, 12, -2, 3, "#7ad4f0", 1.6);
  c.restore();
}

function drawHay(c: CanvasRenderingContext2D, x: number, y: number, rot: number): void {
  c.save(); c.translate(x, y); c.rotate(rot);
  shadowBlob(c, 2, 6, 16, 8, 0.25);
  c.beginPath(); rr(c, -16, -10, 32, 20, 6); fillStroke(c, "#e8c04a", 2.4);
  ink(c, 1.5); c.strokeStyle = "#b88820";
  for (let i = -8; i <= 8; i += 5) { c.beginPath(); c.moveTo(-14, i); c.lineTo(14, i); c.stroke(); }
  c.beginPath(); c.moveTo(0, -10); c.lineTo(0, 10); c.stroke();
  c.restore();
}

function drawFenceSeg(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  ink(c, 3.2); c.strokeStyle = "#6a3e18";
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  const n = Math.max(2, Math.round(dist(x1, y1, x2, y2) / 28));
  for (let i = 0; i <= n; i++) {
    const u = i / n, x = x1 + (x2 - x1) * u, y = y1 + (y2 - y1) * u;
    c.beginPath(); rr(c, x - 3, y - 8, 6, 16, 1.5); fillStroke(c, "#8a5a28", 1.8);
  }
}

function drawCropTuft(c: CanvasRenderingContext2D, x: number, y: number, phase: number, col: string): void {
  c.save(); c.translate(x, y);
  const sway = Math.sin(phase) * 0.35;
  c.rotate(sway * 0.25);
  for (let i = -1; i <= 1; i++) {
    c.beginPath();
    c.moveTo(i * 3, 5);
    c.quadraticCurveTo(i * 3 + sway * 6, -6, i * 4 + sway * 8, -14);
    ink(c, 2); c.strokeStyle = col; c.stroke();
    // tiny top-down hemp star
    c.fillStyle = col;
    c.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI / 2 + k * 0.45 + sway * 0.2;
      const len = 7;
      c.moveTo(i * 4, -12);
      c.lineTo(i * 4 + Math.cos(a) * len, -12 + Math.sin(a) * len * 0.7);
    }
    c.fill();
  }
  c.restore();
}

function cropAllowed(x: number, y: number): boolean {
  if (y < HILL_H + 8) return false;
  if (nearPath(x, y).d < PATH_W * 0.7 + 8) return false;
  if (inBarn(x, y)) return false;
  if (dist(x, y, POND.x, POND.y) < POND.r + 18) return false;
  if (dist(x, y, PLANT.x, PLANT.y) < 70) return false;
  if (dist(x, y, 250, 155) < 40) return false;
  return true;
}

function grassOk(x: number, y: number): boolean {
  if (nearPath(x, y).d < PATH_W * 0.55 + 2) return false;
  if (inBarn(x, y)) return false;
  if (dist(x, y, POND.x, POND.y) < POND.r + 8) return false;
  return true;
}

function drawGrassBlade(c: CanvasRenderingContext2D, x: number, y: number, h: number, col: string, lean: number): void {
  c.strokeStyle = col; c.lineWidth = 1.15; c.lineCap = "round";
  c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + lean, y - h * 0.55, x + lean * 1.4, y - h); c.stroke();
}

function drawGrassDetails(c: CanvasRenderingContext2D): void {
  const rng = mulberry(33);
  // tufts and blades
  for (let i = 0; i < 220; i++) {
    const x = 12 + rng() * (WW - 24), y = 20 + rng() * (WH - 30);
    if (!grassOk(x, y)) continue;
    const col = i % 3 === 0 ? "#2f8a30" : i % 3 === 1 ? "#5ed24a" : "#3aa336";
    const h = 5 + rng() * 8;
    const lean = (rng() - 0.5) * 4;
    const n = 2 + (i % 3);
    for (let k = 0; k < n; k++) drawGrassBlade(c, x + k * 1.6 - 1.6, y, h + rng() * 3, col, lean + (k - 1) * 1.1);
  }
  // tiny flowers
  const petals = ["#fff6e0", "#ffe36a", "#ff8eb8", "#fffaf0", "#ffd0e8"];
  for (let i = 0; i < 70; i++) {
    const x = 16 + rng() * (WW - 32), y = 24 + rng() * (WH - 36);
    if (!grassOk(x, y)) continue;
    const col = petals[i % petals.length];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      c.fillStyle = col;
      c.beginPath(); c.ellipse(x + Math.cos(a) * 2.2, y + Math.sin(a) * 2.0, 1.7, 1.15, a, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = "#f0c020"; c.beginPath(); c.arc(x, y, 1.15, 0, Math.PI * 2); c.fill();
  }
  // clover
  for (let i = 0; i < 36; i++) {
    const x = 16 + rng() * (WW - 32), y = 24 + rng() * (WH - 36);
    if (!grassOk(x, y)) continue;
    c.fillStyle = "#2f9a38";
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + k * (Math.PI * 2 / 3);
      c.beginPath(); c.ellipse(x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.2, 2.3, 1.8, a, 0, Math.PI * 2); c.fill();
    }
  }
  // pebbles
  for (let i = 0; i < 50; i++) {
    const x = 16 + rng() * (WW - 32), y = 24 + rng() * (WH - 36);
    if (!grassOk(x, y)) continue;
    c.fillStyle = i % 2 ? "rgba(130,120,110,0.85)" : "rgba(90,86,80,0.8)";
    c.beginPath(); c.ellipse(x, y, 2.2 + rng() * 2.4, 1.3 + rng() * 1.4, rng() * 3, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,0.25)";
    c.beginPath(); c.ellipse(x - 0.6, y - 0.4, 0.8, 0.45, 0, 0, Math.PI * 2); c.fill();
  }
  // little weeds / dandelion puffs
  for (let i = 0; i < 22; i++) {
    const x = 16 + rng() * (WW - 32), y = 24 + rng() * (WH - 36);
    if (!grassOk(x, y)) continue;
    c.strokeStyle = "#3a7a28"; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rng() - 0.5) * 2, y - 7); c.stroke();
    c.fillStyle = "rgba(240,235,210,0.85)";
    c.beginPath(); c.arc(x, y - 8, 2.6, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(80,70,40,0.35)"; c.lineWidth = 0.6;
    c.beginPath(); c.arc(x, y - 8, 2.6, 0, Math.PI * 2); c.stroke();
  }
}

const PAD_TILE = 256;

function drawGrassPad(c: CanvasRenderingContext2D, w: number, h: number): void {
  if (SETTINGS.hd) { drawGrassPadReal(c, w, h); return; }
  c.fillStyle = "#48b53a";
  c.fillRect(0, 0, w, h);
  const rng = mulberry(91);
  const patches = ["#3aa332", "#5ccc48", "#2e8a2a", "#6ad24c", "#459c38", "#7ad85a", "#348028", "#58c044"];
  const stamp = (x: number, y: number, rad: number, draw: (sx: number, sy: number) => void): void => {
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        const sx = x + ox, sy = y + oy;
        if (sx > -rad && sx < w + rad && sy > -rad && sy < h + rad) draw(sx, sy);
      }
    }
  };
  for (let i = 0; i < 80; i++) {
    const x = rng() * w, y = rng() * h;
    const rx = 16 + rng() * 48, ry = 9 + rng() * 26, rot = rng() * 3;
    const col = patches[i % patches.length];
    const a = 0.55 + rng() * 0.35;
    stamp(x, y, rx + ry, (sx, sy) => {
      c.fillStyle = col; c.globalAlpha = a;
      c.beginPath(); c.ellipse(sx, sy, rx, ry, rot, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
    });
  }
  for (let i = 0; i < 1400; i++) {
    const x = rng() * w, y = rng() * h;
    c.fillStyle = rng() > 0.5 ? "rgba(20,70,18,0.16)" : "rgba(210,255,160,0.13)";
    c.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 2);
  }
  for (let i = 0; i < 50; i++) {
    const x = rng() * w, y = rng() * h;
    const col = i % 3 === 0 ? "#2f8a30" : i % 3 === 1 ? "#5ed24a" : "#3aa336";
    const hh = 5 + rng() * 8;
    const lean = (rng() - 0.5) * 4;
    const n = 2 + (i % 3);
    stamp(x, y, hh + 6, (sx, sy) => {
      for (let k = 0; k < n; k++) drawGrassBlade(c, sx + k * 1.6 - 1.6, sy, hh + rng() * 3, col, lean + (k - 1) * 1.1);
    });
  }
}

function fillGrassMargins(c: CanvasRenderingContext2D, cssW: number, cssH: number, scale: number, ox: number, oy: number): void {
  const pad = SPR.pad;
  const x0 = Math.floor((-ox / scale) / PAD_TILE) * PAD_TILE;
  const y0 = Math.floor((-oy / scale) / PAD_TILE) * PAD_TILE;
  const x1 = (cssW - ox) / scale;
  const y1 = (cssH - oy) / scale;
  if (pad) {
    for (let y = y0; y < y1; y += PAD_TILE) {
      for (let x = x0; x < x1; x += PAD_TILE) {
        c.drawImage(pad, x, y, PAD_TILE, PAD_TILE);
      }
    }
    return;
  }
  c.fillStyle = SETTINGS.hd ? REAL.grass : "#48b53a";
  c.fillRect(x0, y0, x1 - x0, y1 - y0);
}

function drawFarmBg(c: CanvasRenderingContext2D): void {
  if (SETTINGS.hd) { drawFarmBgReal(c); return; }
  c.fillStyle = "#48b53a";
  c.fillRect(0, 0, WW, WH);
  const rng = mulberry(4);
  const patches = ["#3aa332", "#5ccc48", "#2e8a2a", "#6ad24c", "#459c38", "#7ad85a", "#348028", "#58c044"];
  for (let i = 0; i < 320; i++) {
    const x = rng() * WW, y = rng() * WH;
    c.fillStyle = patches[i % patches.length];
    c.globalAlpha = 0.55 + rng() * 0.35;
    c.beginPath(); c.ellipse(x, y, 16 + rng() * 48, 9 + rng() * 26, rng() * 3, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
  }
  // fine tonal noise (prerendered once)
  for (let i = 0; i < 7000; i++) {
    const x = rng() * WW, y = rng() * WH;
    c.fillStyle = rng() > 0.5 ? "rgba(20,70,18,0.16)" : "rgba(210,255,160,0.13)";
    c.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 2);
  }
  drawHillside(c);
  // field soil patches between crop rows
  for (let i = 0; i < 16; i++) {
    const x = 40 + rng() * 900, y = 160 + rng() * 580;
    if (!cropAllowed(x, y)) continue;
    c.fillStyle = i % 2 ? "#8a5a28" : "#6a4020";
    c.globalAlpha = 0.18;
    c.beginPath(); c.ellipse(x, y, 50, 18, rng() * 2, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
  }
  drawPathDirt(c);
  drawGrassDetails(c);
  drawPondBasin(c);
  drawBarnRoof(c);
  drawTractor(c, 250, 155);
  drawHay(c, 390, 205, -0.3);
  drawHay(c, 428, 222, 0.4);
  drawHay(c, 362, 228, 0.1);
  // fences
  drawFenceSeg(c, 16, HILL_H + 4, 220, HILL_H + 10);
  drawFenceSeg(c, 300, HILL_H - 2, 500, HILL_H + 6);
  drawFenceSeg(c, 18, 200, 18, 360);
  drawFenceSeg(c, 620, 30, 700, 30);
  drawFenceSeg(c, 980, 480, 980, 760);
  drawFenceSeg(c, 20, 780, 200, 780);
  // windmill base (blades live)
  disc(c, 522, 86, 8, "#e8d8c0", 2.4);
  c.beginPath(); rr(c, 514, 86, 16, 22, 3); fillStroke(c, "#d0c0a0", 2);
  // little sign near entrance
  c.beginPath(); rr(c, 54, 212, 66, 30, 6); fillStroke(c, "#f0dca0", 2.5);
  c.fillStyle = INK; c.font = "bold 12px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText("SOUTH", 87, 222); c.fillText("FIELD", 87, 234);
}

function drawCropLayer(c: CanvasRenderingContext2D, frame: number): void {
  if (SETTINGS.hd) { drawCropLayerReal(c, frame); return; }
  const rng = mulberry(21);
  let n = 0;
  for (let i = 0; i < 220 && n < 120; i++) {
    const x = 30 + rng() * 940, y = 130 + rng() * 640;
    if (!cropAllowed(x, y)) continue;
    n++;
    const col = n % 3 === 0 ? "#2f9a32" : n % 3 === 1 ? "#4cd05a" : "#7ae048";
    drawCropTuft(c, x, y, frame * 1.1 + n * 0.4, col);
  }
}

function blinkAt(t: number, seed = 0): boolean {
  return ((t * 0.85 + seed) % 3.6) > 3.38;
}
function talkOpen(t: number, talking: boolean): number {
  if (!talking) return 0;
  const p = (t * 6.5) % 1;
  return p < 0.55 ? 0.15 + Math.sin(p * Math.PI * 2) * 0.55 : 0.05;
}

/* ---------- HD realism layer (non-pest art only; classic keeps the cartoon versions above) ----------
 * Everything here is pre-rendered once into SPR.farm / SPR.pad or cached sprites, so phones only pay
 * a blit per frame. None of these touch the pest helpers (ink, oval, disc, shadowBlob, toon*, bug*). */
const REAL = { grass: "#5f7e34", grassDk: "#3c5626", grassLt: "#86a052", dry: "#a29a5a", soil: "#6a4e34", soilDk: "#46321f", dirt: "#b69466", dirtDk: "#7c6242", dirtLt: "#d2b484" };
let REAL_NOISE: HTMLCanvasElement | null = null;
/** 256px tileable fractal value noise (grey), generated once. */
function realNoise(): HTMLCanvasElement {
  if (REAL_NOISE) return REAL_NOISE;
  const N = 256, cv = makeC(N, N), x = cv.getContext("2d");
  REAL_NOISE = cv;
  if (!x) return cv;
  const img = x.createImageData(N, N), acc = new Float32Array(N * N);
  const rng = mulberry(1234);
  let amp = 1, tot = 0;
  for (const P of [4, 8, 16, 32, 64, 128]) {
    const lat = new Float32Array(P * P);
    for (let i = 0; i < lat.length; i++) lat[i] = rng();
    const cell = N / P;
    for (let py = 0; py < N; py++) {
      const gy = py / cell, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy);
      const r0 = (y0 % P) * P, r1 = ((y0 + 1) % P) * P;
      for (let px = 0; px < N; px++) {
        const gx = px / cell, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx);
        const c0 = x0 % P, c1 = (x0 + 1) % P;
        const a = lat[r0 + c0] + (lat[r0 + c1] - lat[r0 + c0]) * sx;
        const b = lat[r1 + c0] + (lat[r1 + c1] - lat[r1 + c0]) * sx;
        acc[py * N + px] += (a + (b - a) * sy) * amp;
      }
    }
    tot += amp; amp *= 0.58;
  }
  for (let i = 0; i < N * N; i++) {
    const v = Math.round(clamp((acc[i] / tot - 0.5) * 2.4 + 0.5, 0, 1) * 255), k = i * 4;
    img.data[k] = v; img.data[k + 1] = v; img.data[k + 2] = v; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return cv;
}
/** Lay the noise over a w×h area with a blend mode; k scales the grain, (ox, oy) decorrelates layers. */
function realTexture(c: CanvasRenderingContext2D, w: number, h: number, k: number, alpha: number, op: GlobalCompositeOperation, ox = 0, oy = 0): void {
  const pat = c.createPattern(realNoise(), "repeat");
  if (!pat) return;
  c.save(); c.globalCompositeOperation = op; c.globalAlpha = alpha;
  c.translate(ox, oy); c.scale(k, k); c.fillStyle = pat; c.fillRect(-ox / k, -oy / k, w / k, h / k);
  c.restore();
}
/** Short grass blades, batched into one path per colour. wrap>0 repeats blades across tile edges. */
function realBlades(c: CanvasRenderingContext2D, n: number, seed: number, w: number, h: number, ok: (x: number, y: number) => boolean, cols: string[], hMin: number, hMax: number, lw: number, wrap = 0): void {
  const rng = mulberry(seed);
  c.lineCap = "round";
  for (let ci = 0; ci < cols.length; ci++) {
    c.strokeStyle = cols[ci]; c.lineWidth = lw;
    c.beginPath();
    for (let i = 0; i < n / cols.length; i++) {
      const x = rng() * w, y = rng() * h, hh = hMin + rng() * (hMax - hMin), lean = (rng() - 0.5) * hh * 0.7;
      if (!ok(x, y)) continue;
      const offs = wrap ? [[0, 0], [-wrap, 0], [wrap, 0], [0, -wrap], [0, wrap]] : [[0, 0]];
      for (const [dx, dy] of offs) {
        const bx = x + dx, by = y + dy;
        if (dx || dy) { if (bx < -12 || bx > w + 12 || by < -12 || by > h + 12) continue; }
        c.moveTo(bx, by); c.quadraticCurveTo(bx + lean * 0.4, by - hh * 0.6, bx + lean, by - hh);
      }
    }
    c.stroke();
  }
}
/** Soft blotches of drier and lusher grass. */
function realBlotches(c: CanvasRenderingContext2D, n: number, seed: number, w: number, h: number, wrap = 0): void {
  const rng = mulberry(seed);
  const tones = ["rgba(150,152,64,", "rgba(46,74,26,", "rgba(118,142,58,", "rgba(64,96,34,"];
  for (let i = 0; i < n; i++) {
    const x = rng() * w, y = rng() * h, r = 30 + rng() * 90, a = 0.08 + rng() * 0.14, tone = tones[i % tones.length];
    const offs = wrap ? [[0, 0], [-wrap, 0], [wrap, 0], [0, -wrap], [0, wrap], [-wrap, -wrap], [wrap, wrap], [-wrap, wrap], [wrap, -wrap]] : [[0, 0]];
    for (const [dx, dy] of offs) {
      const bx = x + dx, by = y + dy;
      if (bx < -r || bx > w + r || by < -r || by > h + r) continue;
      const g = c.createRadialGradient(bx, by, 0, bx, by, r);
      g.addColorStop(0, tone + a + ")"); g.addColorStop(1, tone + "0)");
      c.fillStyle = g; c.fillRect(bx - r, by - r, r * 2, r * 2);
    }
  }
}
/** Natural meadow ground: base, large/small noise, blotches, then thousands of fine blades. */
function realGround(c: CanvasRenderingContext2D, w: number, h: number, seed: number, ok: (x: number, y: number) => boolean, wrap = 0): void {
  c.fillStyle = REAL.grass; c.fillRect(0, 0, w, h);
  realBlotches(c, Math.round(w * h / 9000), seed, w, h, wrap);
  realTexture(c, w, h, wrap ? 1 : 3, 0.18, "overlay", 0, 0);
  realTexture(c, w, h, wrap ? 0.5 : 0.75, 0.22, "soft-light", 37, 91);
  const area = w * h / 1000;
  realBlades(c, area * 9, seed + 1, w, h, ok, ["#3e5a22", "#4c6e2a", "#5a7c30", "#34501e"], 3, 7, 0.8, wrap);
  realBlades(c, area * 4, seed + 2, w, h, ok, ["#7e9a4c", "#94ac5c", "#6e8a40"], 2.5, 6, 0.6, wrap);
  realBlades(c, area * 0.35, seed + 3, w, h, ok, ["#a8ac60", "#98a050"], 3, 6, 0.5, wrap);
}
function realPolyline(c: CanvasRenderingContext2D, off: number): void {
  // sample the track densely and offset along a smoothed normal so ruts and edges bend softly at corners
  c.beginPath();
  const step = 4;
  for (let d = 0; d <= PLEN + 0.01; d += step) {
    const dd = Math.min(d, PLEN), p = posAt(dd), a = posAt(Math.max(0, dd - 10)), b = posAt(Math.min(PLEN, dd + 10));
    let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    const x = p.x - dy * off, y = p.y + dx * off;
    if (d === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  if (off === 0) { const e = PATH_RAW[PATH_RAW.length - 1]; c.lineTo(e.x, e.y); }
}
/** Packed-dirt farm track with wheel ruts, a grassy hump, pebbles and soft worn edges (no outline). */
function realPath(c: CanvasRenderingContext2D): void {
  const sc = c.getTransform().a || 1;
  c.save(); c.lineJoin = "round"; c.lineCap = "round";
  // worn, trampled grass either side
  for (const [wd, col] of [[PATH_W + 26, "rgba(120,110,60,0.10)"], [PATH_W + 16, "rgba(110,92,56,0.16)"], [PATH_W + 8, "rgba(84,66,40,0.22)"]] as [number, string][]) {
    realPolyline(c, 0); c.strokeStyle = col; c.lineWidth = wd; c.stroke();
  }
  c.restore();
  const layer = makeC(Math.round(WW * sc), Math.round(WH * sc));
  const lc = layer.getContext("2d");
  if (lc) {
    prepCtx(lc, true); lc.scale(sc, sc); lc.lineJoin = "round"; lc.lineCap = "round";
    realPolyline(lc, 0); lc.strokeStyle = REAL.dirt; lc.lineWidth = PATH_W + 2; lc.stroke();
    lc.globalCompositeOperation = "source-atop";
    realTexture(lc, WW, WH, 0.7, 0.26, "multiply", 11, 5);
    lc.globalCompositeOperation = "source-atop";
    realTexture(lc, WW, WH, 2.2, 0.25, "overlay", 71, 13);
    lc.globalCompositeOperation = "source-atop";
    // darker, compacted edges and lighter dusty crown
    for (const off of [-(PATH_W / 2), PATH_W / 2]) { realPolyline(lc, off); lc.strokeStyle = "rgba(80,56,30,0.22)"; lc.lineWidth = 7; lc.stroke(); }
    // wheel ruts with a lit lip
    for (const off of [-10, 10]) {
      realPolyline(lc, off); lc.strokeStyle = "rgba(96,70,40,0.26)"; lc.lineWidth = 7; lc.stroke();
      realPolyline(lc, off - 3.5); lc.strokeStyle = "rgba(240,222,180,0.22)"; lc.lineWidth = 1.6; lc.stroke();
    }
    realPolyline(lc, 0); lc.strokeStyle = "rgba(200,180,140,0.14)"; lc.lineWidth = 9; lc.stroke();
    // sparse grass on the hump between the ruts
    lc.strokeStyle = "rgba(92,112,52,0.55)"; lc.lineWidth = 0.7; lc.beginPath();
    const rng = mulberry(707);
    for (let i = 0; i < 520; i++) {
      const d = rng() * PLEN, p = posAt(d), q = posAt(Math.min(PLEN, d + 2));
      let nx = -(q.y - p.y), ny = q.x - p.x; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
      const o = (rng() - 0.5) * 6, x = p.x + nx * o, y = p.y + ny * o, hh = 2 + rng() * 3;
      lc.moveTo(x, y); lc.lineTo(x + (rng() - 0.5) * 2, y - hh);
    }
    lc.stroke();
    // pebbles and clods
    for (let i = 0; i < 340; i++) {
      const d = rng() * PLEN, p = posAt(d);
      const x = p.x + (rng() - 0.5) * PATH_W * 0.9, y = p.y + (rng() - 0.5) * PATH_W * 0.9, r = 0.6 + rng() * 1.8;
      const g = lc.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r);
      const base = rng() > 0.6 ? "#8a7f72" : rng() > 0.5 ? "#9c8a6c" : "#6e5a40";
      g.addColorStop(0, mixHex(base, "#ffffff", 0.35)); g.addColorStop(1, mixHex(base, "#000000", 0.3));
      lc.fillStyle = "rgba(40,28,14,0.25)"; lc.beginPath(); lc.ellipse(x + 0.6, y + 0.7, r, r * 0.7, 0, 0, Math.PI * 2); lc.fill();
      lc.fillStyle = g; lc.beginPath(); lc.ellipse(x, y, r, r * 0.75, rng() * 3, 0, Math.PI * 2); lc.fill();
    }
    // keep every texture/rut/pebble strictly inside the track
    lc.globalCompositeOperation = "destination-in";
    realPolyline(lc, 0); lc.strokeStyle = "#000"; lc.lineWidth = PATH_W + 2; lc.stroke();
    lc.globalCompositeOperation = "source-over";
    c.drawImage(layer, 0, 0, WW, WH);
  }
  // grass creeping over the edges
  const rng = mulberry(808);
  c.lineCap = "round";
  for (const col of ["#3e5a26", "#5a7a34", "#6e8c40"]) {
    c.strokeStyle = col; c.lineWidth = 0.8; c.beginPath();
    for (let i = 0; i < 700; i++) {
      const d = rng() * PLEN, p = posAt(d), q = posAt(Math.min(PLEN, d + 2));
      let nx = -(q.y - p.y), ny = q.x - p.x; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
      const side = rng() > 0.5 ? 1 : -1, o = side * (PATH_W / 2 - 2 + rng() * 6);
      const x = p.x + nx * o, y = p.y + ny * o, hh = 3 + rng() * 5, lean = -side * (1 + rng() * 2);
      c.moveTo(x, y); c.quadraticCurveTo(x + nx * lean * 0.5, y - hh * 0.6, x + nx * lean, y - hh);
    }
    c.stroke();
  }
}
function realHill(c: CanvasRenderingContext2D): void {
  const shape = (): void => {
    c.beginPath(); c.moveTo(0, 0); c.lineTo(WW, 0); c.lineTo(WW, 70);
    c.quadraticCurveTo(820, 128, 640, 100); c.quadraticCurveTo(480, 78, 300, 118); c.quadraticCurveTo(160, 142, 0, 96); c.closePath();
  };
  // upper meadow is a touch cooler and darker (further away, catching less light)
  shape();
  const g = c.createLinearGradient(0, 0, 0, 140);
  g.addColorStop(0, "rgba(44,66,34,0.45)"); g.addColorStop(0.7, "rgba(60,84,40,0.22)"); g.addColorStop(1, "rgba(60,84,40,0.05)");
  c.fillStyle = g; c.fill();
  // soft shadow under the crest instead of an ink line
  c.save(); shape(); c.clip();
  c.lineJoin = "round";
  for (const [wd, a] of [[22, 0.06], [12, 0.08], [5, 0.1]] as [number, number][]) {
    c.beginPath(); c.moveTo(WW, 70); c.quadraticCurveTo(820, 128, 640, 100); c.quadraticCurveTo(480, 78, 300, 118); c.quadraticCurveTo(160, 142, 0, 96);
    c.strokeStyle = "rgba(18,28,10," + a + ")"; c.lineWidth = wd; c.stroke();
  }
  c.restore();
  c.beginPath(); c.moveTo(WW, 74); c.quadraticCurveTo(820, 132, 640, 104); c.quadraticCurveTo(480, 82, 300, 122); c.quadraticCurveTo(160, 146, 0, 100);
  c.strokeStyle = "rgba(210,214,150,0.14)"; c.lineWidth = 3; c.stroke();
  // the eroded dirt crease the swarm pours over
  c.beginPath(); c.moveTo(80, 86); c.quadraticCurveTo(400, 60, 900, 78);
  c.strokeStyle = "rgba(96,72,44,0.28)"; c.lineWidth = 6; c.lineCap = "round"; c.stroke();
  c.strokeStyle = "rgba(60,42,24,0.3)"; c.lineWidth = 1.6; c.stroke();
  // distant hedgerow along the very top
  const rng = mulberry(55);
  for (let i = 0; i < 46; i++) {
    const x = rng() * WW, y = 4 + rng() * 14, r = 9 + rng() * 14;
    const gg = c.createRadialGradient(x - r * 0.3, y - r * 0.35, 1, x, y, r);
    gg.addColorStop(0, "rgba(96,122,58,0.9)"); gg.addColorStop(0.6, "rgba(52,74,34,0.9)"); gg.addColorStop(1, "rgba(30,44,22,0)");
    c.fillStyle = gg; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
}
/** A tilled bed: clipped furrows with light ridges, textured soil, soft margin. */
function realSoilPatch(c: CanvasRenderingContext2D, x: number, y: number, rot: number, w: number, h: number): void {
  c.save(); c.translate(x, y); c.rotate(rot);
  const edge = c.createRadialGradient(0, 0, h * 0.6, 0, 0, w * 1.05);
  edge.addColorStop(0, "rgba(84,62,40,0.22)"); edge.addColorStop(1, "rgba(84,62,40,0)");
  c.save(); c.scale(1, h / w); c.fillStyle = edge; c.beginPath(); c.arc(0, 0, w * 1.05, 0, Math.PI * 2); c.fill(); c.restore();
  c.beginPath(); c.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); c.clip();
  c.fillStyle = "rgba(106,78,52,0.5)"; c.fillRect(-w, -h, w * 2, h * 2);
  for (let yy = -h; yy < h; yy += 5) {
    c.fillStyle = "rgba(52,36,20,0.28)"; c.fillRect(-w, yy, w * 2, 2);
    c.fillStyle = "rgba(200,170,120,0.12)"; c.fillRect(-w, yy + 2.4, w * 2, 1);
  }
  c.restore();
}
function realPond(c: CanvasRenderingContext2D): void {
  const { x, y, r } = POND, ry = r * 0.78;
  c.save(); c.translate(x, y);
  // muddy bank fading into the grass
  c.save(); c.scale(1, 0.8);
  const bank = c.createRadialGradient(0, 0, r * 0.85, 0, 0, r * 1.32);
  bank.addColorStop(0, "rgba(92,72,44,0.75)"); bank.addColorStop(0.5, "rgba(110,92,58,0.35)"); bank.addColorStop(1, "rgba(110,92,58,0)");
  c.fillStyle = bank; c.beginPath(); c.arc(0, 0, r * 1.32, 0, Math.PI * 2); c.fill();
  c.restore();
  // water body: deep centre, shallow muddy-green rim
  c.beginPath(); c.ellipse(0, 0, r, ry, 0, 0, Math.PI * 2);
  c.save(); c.clip();
  c.save(); c.scale(1, 0.78);
  const wg = c.createRadialGradient(-r * 0.1, -r * 0.05, r * 0.05, 0, 0, r);
  wg.addColorStop(0, "#1c3a40"); wg.addColorStop(0.55, "#29545a"); wg.addColorStop(0.86, "#47705e"); wg.addColorStop(1, "#6a7448");
  c.fillStyle = wg; c.fillRect(-r, -r, r * 2, r * 2);
  c.restore();
  // sky reflection from the top-left, soft
  const sk = c.createLinearGradient(-r, -ry, r * 0.4, ry * 0.6);
  sk.addColorStop(0, "rgba(206,226,232,0.38)"); sk.addColorStop(0.45, "rgba(170,200,210,0.12)"); sk.addColorStop(1, "rgba(170,200,210,0)");
  c.fillStyle = sk; c.fillRect(-r, -ry, r * 2, ry * 2);
  // bank shadow on the far (top) edge
  c.beginPath(); c.ellipse(0, ry * 0.18, r * 1.04, ry, 0, 0, Math.PI * 2); c.rect(r * 2, -ry * 2, -r * 4, ry * 4);
  c.fillStyle = "rgba(10,22,18,0.35)"; c.fill("evenodd");
  // faint ripple rings
  c.strokeStyle = "rgba(220,240,240,0.13)"; c.lineWidth = 0.7;
  for (const [cx, cy, rr2] of [[-14, 6, 9], [-14, 6, 15], [18, -10, 6], [18, -10, 11]] as [number, number, number][]) { c.beginPath(); c.ellipse(cx, cy, rr2, rr2 * 0.55, 0, 0, Math.PI * 2); c.stroke(); }
  c.restore();
  // wet edge highlight
  c.beginPath(); c.ellipse(0, 0, r, ry, 0, 0.15, Math.PI - 0.15); c.strokeStyle = "rgba(230,236,210,0.22)"; c.lineWidth = 1.2; c.stroke();
  // lily pads with a notch and veins
  for (const p of [{ x: -18, y: 8, s: 10, a: 0.4 }, { x: 16, y: -6, s: 8, a: 2.2 }, { x: 6, y: 18, s: 7, a: 4 }, { x: -30, y: -12, s: 6, a: 1.2 }]) {
    c.save(); c.translate(p.x, p.y); c.rotate(p.a);
    c.fillStyle = "rgba(8,20,14,0.35)"; c.beginPath(); c.ellipse(1.2, 1.4, p.s, p.s * 0.8, 0, 0, Math.PI * 2); c.fill();
    const lg = c.createRadialGradient(-p.s * 0.3, -p.s * 0.3, 0, 0, 0, p.s);
    lg.addColorStop(0, "#7a9c4a"); lg.addColorStop(1, "#3a5a26");
    c.fillStyle = lg; c.beginPath(); c.moveTo(0, 0); c.ellipse(0, 0, p.s, p.s * 0.8, 0, 0.32, Math.PI * 2 - 0.05); c.closePath(); c.fill();
    c.strokeStyle = "rgba(190,210,140,0.35)"; c.lineWidth = 0.5; c.beginPath();
    for (let k = 0; k < 6; k++) { const a = 0.6 + k * 0.95; c.moveTo(0, 0); c.lineTo(Math.cos(a) * p.s * 0.85, Math.sin(a) * p.s * 0.68); }
    c.stroke();
    c.restore();
  }
  // a single water lily
  c.fillStyle = "rgba(250,244,236,0.95)";
  for (let k = 0; k < 7; k++) { const a = k * 0.9; c.beginPath(); c.ellipse(-16 + Math.cos(a) * 2.2, 6 + Math.sin(a) * 1.8, 2.2, 1.1, a, 0, Math.PI * 2); c.fill(); }
  c.fillStyle = "#e8c050"; c.beginPath(); c.arc(-16, 6, 1.1, 0, Math.PI * 2); c.fill();
  // reeds and cattails on the bank
  const rng = mulberry(66);
  for (const p of [{ x: -50, y: -18 }, { x: 46, y: 14 }, { x: -38, y: 28 }, { x: 30, y: -34 }]) {
    for (let k = 0; k < 9; k++) {
      const bx = p.x + (rng() - 0.5) * 10, by = p.y + (rng() - 0.5) * 6, hh = 12 + rng() * 12, lean = (rng() - 0.5) * 8;
      c.strokeStyle = "rgba(20,30,12,0.25)"; c.lineWidth = 1; c.beginPath(); c.moveTo(bx + 1, by + 1); c.quadraticCurveTo(bx + lean * 0.4 + 3, by - hh * 0.4 + 2, bx + lean + 4, by - hh + 3); c.stroke();
      c.strokeStyle = k % 3 ? "#5e7a34" : "#86964c"; c.lineWidth = 0.9; c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo(bx + lean * 0.4, by - hh * 0.6, bx + lean, by - hh); c.stroke();
      if (k % 3 === 0) {
        c.save(); c.translate(bx + lean * 0.85, by - hh * 0.85); c.rotate(Math.atan2(lean, hh));
        const cg = c.createLinearGradient(-1.6, 0, 1.6, 0); cg.addColorStop(0, "#8a5a34"); cg.addColorStop(1, "#4a2c16");
        c.fillStyle = cg; c.beginPath(); c.ellipse(0, 0, 1.6, 4.2, 0, 0, Math.PI * 2); c.fill();
        c.restore();
      }
    }
  }
  c.restore();
}
/** Corrugated, weathered metal barn roof seen from above, with a planked south wall and soft AO. */
function realBarn(c: CanvasRenderingContext2D): void {
  const { x, y, w, h } = BARN;
  const rx = x + 6, ry = y + 10, rw = w - 12, rh = h - 40, ridge = ry + rh * 0.46;
  // soft cast shadow down-right (sun is top-left)
  for (let i = 0; i < 6; i++) { c.fillStyle = "rgba(14,20,8,0.07)"; c.beginPath(); rr(c, rx + 4 + i * 2.2, ry + 6 + i * 2.2, rw, rh + 26, 6 + i * 2); c.fill(); }
  // south wall (barn red boards) — the bit of wall you see under the eave
  const wy = ry + rh, wh = 24;
  const wall = c.createLinearGradient(0, wy, 0, wy + wh);
  wall.addColorStop(0, "#5a1e16"); wall.addColorStop(0.25, "#8e3426"); wall.addColorStop(1, "#7a2c20");
  c.fillStyle = wall; c.fillRect(rx + 4, wy, rw - 8, wh);
  c.save(); c.beginPath(); c.rect(rx + 4, wy, rw - 8, wh); c.clip();
  realTexture(c, WW, WH, 0.35, 0.3, "multiply", 3, 9);
  c.strokeStyle = "rgba(40,10,6,0.45)"; c.lineWidth = 0.7;
  for (let xx = rx + 8; xx < rx + rw - 4; xx += 5) { c.beginPath(); c.moveTo(xx, wy); c.lineTo(xx, wy + wh); c.stroke(); }
  c.restore();
  // barn door with white trim and X brace
  const dx = x + w * 0.38, dw = w * 0.24;
  c.fillStyle = "#6e261c"; c.fillRect(dx, wy + 2, dw, wh - 2);
  c.strokeStyle = "rgba(236,228,210,0.9)"; c.lineWidth = 1.4;
  c.strokeRect(dx + 0.7, wy + 2.7, dw - 1.4, wh - 3.4);
  c.beginPath(); c.moveTo(dx + 1, wy + 3); c.lineTo(dx + dw - 1, wy + wh - 1); c.moveTo(dx + dw - 1, wy + 3); c.lineTo(dx + 1, wy + wh - 1); c.moveTo(dx + dw / 2, wy + 3); c.lineTo(dx + dw / 2, wy + wh - 1); c.stroke();
  // eave shadow on the wall
  const ev = c.createLinearGradient(0, wy, 0, wy + 7); ev.addColorStop(0, "rgba(0,0,0,0.45)"); ev.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = ev; c.fillRect(rx + 4, wy, rw - 8, 7);
  // roof planes: the north plane faces away from the sun a little
  c.save(); c.beginPath(); rr(c, rx, ry, rw, rh, 3); c.clip();
  const n = c.createLinearGradient(0, ry, 0, ridge); n.addColorStop(0, "#7a2a20"); n.addColorStop(1, "#9a3a2a");
  c.fillStyle = n; c.fillRect(rx, ry, rw, ridge - ry);
  const sgr = c.createLinearGradient(0, ridge, 0, ry + rh); sgr.addColorStop(0, "#b8503a"); sgr.addColorStop(1, "#8e3626");
  c.fillStyle = sgr; c.fillRect(rx, ridge, rw, ry + rh - ridge);
  // corrugation: alternating lit/shaded ribs
  for (let xx = rx + 2; xx < rx + rw; xx += 4) {
    c.fillStyle = "rgba(255,226,200,0.10)"; c.fillRect(xx, ry, 1.2, rh);
    c.fillStyle = "rgba(30,6,2,0.18)"; c.fillRect(xx + 1.8, ry, 1.2, rh);
  }
  // rust, dirt and weathering
  realTexture(c, WW, WH, 0.5, 0.45, "multiply", 51, 17);
  realTexture(c, WW, WH, 1.6, 0.25, "overlay", 9, 33);
  const rng = mulberry(31);
  for (let i = 0; i < 14; i++) {
    const sx = rx + rng() * rw, sy = ry + rng() * rh * 0.8, len = 10 + rng() * 26;
    const st = c.createLinearGradient(0, sy, 0, sy + len); st.addColorStop(0, "rgba(90,40,14,0.35)"); st.addColorStop(1, "rgba(90,40,14,0)");
    c.fillStyle = st; c.fillRect(sx, sy, 1.5 + rng() * 2, len);
  }
  // overlapping panel seams
  c.strokeStyle = "rgba(40,10,6,0.35)"; c.lineWidth = 0.8;
  for (let i = 1; i < 4; i++) { const yy = ry + (rh * i) / 4 + (i === 2 ? 4 : 0); c.beginPath(); c.moveTo(rx, yy); c.lineTo(rx + rw, yy); c.stroke(); }
  c.restore();
  // galvanised ridge cap
  const cap = c.createLinearGradient(0, ridge - 4, 0, ridge + 4);
  cap.addColorStop(0, "#8a9096"); cap.addColorStop(0.45, "#d8dde0"); cap.addColorStop(1, "#5a6066");
  c.fillStyle = cap; c.fillRect(rx + 1, ridge - 3.5, rw - 2, 7);
  // eave edge
  c.strokeStyle = "rgba(30,8,4,0.55)"; c.lineWidth = 1; c.beginPath(); rr(c, rx, ry, rw, rh, 3); c.stroke();
  // weather vane with its own shadow
  const vx = x + w * 0.5, vy = ridge;
  c.strokeStyle = "rgba(10,14,6,0.3)"; c.lineWidth = 1.4; c.beginPath(); c.moveTo(vx + 3, vy + 3); c.lineTo(vx + 15, vy - 1); c.stroke();
  c.strokeStyle = "#2a2a2a"; c.lineWidth = 1.2; c.beginPath(); c.moveTo(vx - 10, vy - 6); c.lineTo(vx + 10, vy - 6); c.moveTo(vx, vy); c.lineTo(vx, vy - 12); c.stroke();
  c.fillStyle = "#2a2a2a"; c.beginPath(); c.moveTo(vx + 10, vy - 6); c.lineTo(vx + 6, vy - 8.5); c.lineTo(vx + 6, vy - 3.5); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(vx - 10, vy - 6); c.lineTo(vx - 13, vy - 9); c.lineTo(vx - 8, vy - 6); c.lineTo(vx - 13, vy - 3); c.closePath(); c.fill();
}
function realTractor(c: CanvasRenderingContext2D, x: number, y: number): void {
  castShadow(c, x + 5, y + 8, 30, 14, 0.42);
  c.save(); c.translate(x, y); c.rotate(-0.25);
  const tire = (tx: number, ty: number, tw: number, th: number): void => {
    const g = c.createLinearGradient(tx - tw / 2, 0, tx + tw / 2, 0);
    g.addColorStop(0, "#1a1a18"); g.addColorStop(0.5, "#3a3a36"); g.addColorStop(1, "#121210");
    c.fillStyle = g; c.beginPath(); rr(c, tx - tw / 2, ty - th / 2, tw, th, 3); c.fill();
    c.strokeStyle = "rgba(120,120,110,0.35)"; c.lineWidth = 0.7;
    for (let k = -th / 2 + 1.5; k < th / 2; k += 2.4) { c.beginPath(); c.moveTo(tx - tw / 2 + 0.8, ty + k); c.lineTo(tx + tw / 2 - 0.8, ty + k + 1); c.stroke(); }
  };
  tire(-14, -13, 9, 13); tire(-14, 13, 9, 13); tire(13, -10, 6, 8); tire(13, 10, 6, 8);
  // chassis & hood
  const body = c.createLinearGradient(0, -9, 0, 9);
  body.addColorStop(0, "#e06a4e"); body.addColorStop(0.35, "#c23a26"); body.addColorStop(1, "#7a1c12");
  c.fillStyle = body; c.beginPath(); rr(c, -6, -6, 26, 12, 4); c.fill();
  c.fillStyle = "rgba(255,240,220,0.35)"; c.fillRect(-4, -4.6, 22, 1.4);
  c.strokeStyle = "rgba(40,10,6,0.5)"; c.lineWidth = 0.6;
  for (let k = 8; k < 19; k += 2.4) { c.beginPath(); c.moveTo(k, -5); c.lineTo(k, 5); c.stroke(); }
  // rear fenders and cab floor
  c.fillStyle = body; c.beginPath(); rr(c, -21, -9, 15, 18, 3); c.fill();
  c.fillStyle = "#2a2622"; c.beginPath(); rr(c, -17, -4, 7, 8, 2); c.fill();
  c.fillStyle = "#4a3a2a"; c.beginPath(); rr(c, -19, -3, 4, 6, 1.5); c.fill();
  // exhaust stack & air intake
  c.fillStyle = "#1a1a1a"; c.beginPath(); c.arc(4, -3, 1.8, 0, Math.PI * 2); c.fill();
  c.fillStyle = "rgba(255,255,255,0.3)"; c.beginPath(); c.arc(3.5, -3.5, 0.6, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#c8c0a8"; c.beginPath(); c.arc(9, 3, 1.4, 0, Math.PI * 2); c.fill();
  c.restore();
}
function realHay(c: CanvasRenderingContext2D, x: number, y: number, rot: number): void {
  c.save(); c.translate(x, y); c.rotate(rot);
  castShadow(c, 4, 6, 19, 12, 0.48);
  c.save(); c.beginPath(); rr(c, -16, -10, 32, 20, 4); c.clip();
  const g = c.createLinearGradient(-10, -12, 8, 12);
  g.addColorStop(0, "#e6cc84"); g.addColorStop(0.5, "#c8a656"); g.addColorStop(1, "#8e7032");
  c.fillStyle = g; c.fillRect(-16, -10, 32, 20);
  const rng = mulberry(Math.round(x * 7 + y));
  const straw = ["rgba(240,220,150,0.8)", "rgba(196,160,80,0.75)", "rgba(150,114,48,0.7)", "rgba(250,236,180,0.6)"];
  c.lineWidth = 0.55; c.lineCap = "round";
  for (let s = 0; s < straw.length; s++) {
    c.strokeStyle = straw[s]; c.beginPath();
    for (let i = 0; i < 26; i++) { const sy = -10 + rng() * 20, sx = -17 + rng() * 10, len = 10 + rng() * 20, a = (rng() - 0.5) * 0.25; c.moveTo(sx, sy); c.lineTo(sx + Math.cos(a) * len, sy + Math.sin(a) * len); }
    c.stroke();
  }
  // twine and ambient occlusion along the bottom/right
  c.strokeStyle = "rgba(90,58,28,0.6)"; c.lineWidth = 0.9;
  for (const tx of [-6, 6]) { c.beginPath(); c.moveTo(tx, -10); c.lineTo(tx + 0.6, 10); c.stroke(); }
  const ao = c.createLinearGradient(0, 3, 0, 10); ao.addColorStop(0, "rgba(40,28,8,0)"); ao.addColorStop(1, "rgba(40,28,8,0.35)");
  c.fillStyle = ao; c.fillRect(-16, 3, 32, 7);
  c.restore();
  // loose straw on the ground
  c.strokeStyle = "rgba(220,196,120,0.7)"; c.lineWidth = 0.5; c.beginPath();
  for (let i = 0; i < 10; i++) { const a = rng() * Math.PI * 2, d = 17 + rng() * 5; c.moveTo(Math.cos(a) * d, Math.sin(a) * d * 0.7); c.lineTo(Math.cos(a) * d + (rng() - 0.5) * 6, Math.sin(a) * d * 0.7 + (rng() - 0.5) * 3); }
  c.stroke();
  c.restore();
}
function realFence(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  const n = Math.max(2, Math.round(dist(x1, y1, x2, y2) / 28));
  c.lineCap = "round";
  // rail shadows, then two weathered rails
  c.strokeStyle = "rgba(16,22,8,0.22)"; c.lineWidth = 3; c.beginPath(); c.moveTo(x1 + 3, y1 + 4); c.lineTo(x2 + 3, y2 + 4); c.stroke();
  for (const [off, col] of [[-2, "#8a7458"], [2, "#7a6448"]] as [number, string][]) {
    const vert = Math.abs(x2 - x1) < Math.abs(y2 - y1);
    const ox = vert ? off : 0, oy = vert ? 0 : off;
    c.strokeStyle = col; c.lineWidth = 2.2; c.beginPath(); c.moveTo(x1 + ox, y1 + oy); c.lineTo(x2 + ox, y2 + oy); c.stroke();
    c.strokeStyle = "rgba(220,206,180,0.3)"; c.lineWidth = 0.6; c.beginPath(); c.moveTo(x1 + ox, y1 + oy - 0.6); c.lineTo(x2 + ox, y2 + oy - 0.6); c.stroke();
  }
  for (let i = 0; i <= n; i++) {
    const u = i / n, x = x1 + (x2 - x1) * u, y = y1 + (y2 - y1) * u;
    castShadow(c, x + 3, y + 4, 4, 3, 0.4);
    const g = c.createRadialGradient(x - 1, y - 1, 0.3, x, y, 4);
    g.addColorStop(0, "#b8a07c"); g.addColorStop(0.6, "#8a7052"); g.addColorStop(1, "#5a4630");
    c.fillStyle = g; c.beginPath(); c.arc(x, y, 3.4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(70,52,30,0.55)"; c.lineWidth = 0.4;
    c.beginPath(); c.arc(x, y, 1.6, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(x, y, 2.6, 0.5, 4.2); c.stroke();
  }
}
/** Wooden board with grain and painted lettering. */
function realSign(c: CanvasRenderingContext2D): void {
  castShadow(c, 92, 236, 38, 10, 0.45);
  const g = c.createLinearGradient(54, 212, 54, 242);
  g.addColorStop(0, "#c8a678"); g.addColorStop(1, "#8a6a44");
  c.fillStyle = g; c.beginPath(); rr(c, 54, 212, 66, 30, 2.5); c.fill();
  c.save(); c.beginPath(); rr(c, 54, 212, 66, 30, 2.5); c.clip();
  c.strokeStyle = "rgba(80,52,24,0.35)"; c.lineWidth = 0.5;
  for (let i = 0; i < 9; i++) { const yy = 214 + i * 3.3; c.beginPath(); c.moveTo(54, yy); c.bezierCurveTo(74, yy + 1.4, 98, yy - 1.2, 120, yy + 0.6); c.stroke(); }
  c.strokeStyle = "rgba(60,36,16,0.5)"; c.beginPath(); c.moveTo(54, 227); c.lineTo(120, 227); c.stroke();
  c.restore();
  c.fillStyle = "#3a2614"; c.font = "bold 11px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText("SOUTH", 87, 221); c.fillText("FIELD", 87, 234);
  for (const nx of [58, 116]) for (const ny of [216, 238]) { c.fillStyle = "#4a4440"; c.beginPath(); c.arc(nx, ny, 0.9, 0, Math.PI * 2); c.fill(); }
}
function realWindmillBase(c: CanvasRenderingContext2D): void {
  castShadow(c, 528, 100, 18, 10, 0.4);
  c.fillStyle = "#9a948a"; c.beginPath(); rr(c, 510, 82, 24, 24, 2); c.fill();
  realTexture(c, WW, WH, 0.4, 0.3, "multiply", 4, 4);
  c.strokeStyle = "#5a5852"; c.lineWidth = 1.1;
  c.beginPath(); c.moveTo(512, 84); c.lineTo(532, 104); c.moveTo(532, 84); c.lineTo(512, 104); c.stroke();
  c.strokeStyle = "rgba(255,255,255,0.25)"; c.lineWidth = 0.6; c.strokeRect(510.5, 82.5, 23, 23);
  const g = c.createRadialGradient(520, 72, 1, 522, 74, 9);
  g.addColorStop(0, "#d8dcdc"); g.addColorStop(1, "#5a6064");
  c.fillStyle = g; c.beginPath(); c.arc(522, 74, 7, 0, Math.PI * 2); c.fill();
}
/** Young hemp seen from above (serrated leaflet fans), cached per tone. */
const REAL_TUFT: Record<string, HTMLCanvasElement> = {};
function realTuftSprite(tone: number): HTMLCanvasElement {
  const sc = spriteScale(), key = tone + "|" + sc;
  const hit = REAL_TUFT[key];
  if (hit) return hit;
  const S = 40, cv = makeC(Math.round(S * sc), Math.round(S * sc)), c = cv.getContext("2d");
  REAL_TUFT[key] = cv;
  if (!c) return cv;
  prepCtx(c, true); c.scale(sc, sc); c.translate(S / 2, S / 2);
  const base = ["#4a6e2a", "#5a8232", "#68903a"][tone % 3];
  const rng = mulberry(500 + tone);
  const fans = 3;
  for (let f = 0; f < fans; f++) {
    const fa = (f / fans) * Math.PI * 2 + rng() * 0.6, fx = Math.cos(fa) * 3, fy = Math.sin(fa) * 3;
    const n = 5 + (f % 2) * 2;
    for (let i = 0; i < n; i++) {
      const off = i - (n - 1) / 2, a = fa + off * 0.36, len = 10 + (1 - Math.abs(off) / n) * 6;
      c.save(); c.translate(fx, fy); c.rotate(a + Math.PI / 2);
      // shadow pass, then the leaflet with a light midrib
      for (const pass of [0, 1]) {
        c.save();
        if (!pass) { c.translate(1.2, 1.4); c.fillStyle = "rgba(14,22,6,0.28)"; }
        else { const g = c.createLinearGradient(0, 0, 0, -len); g.addColorStop(0, mixHex(base, "#10200a", 0.35)); g.addColorStop(1, mixHex(base, "#d8f0a0", 0.22)); c.fillStyle = g; }
        c.beginPath(); c.moveTo(0, 0);
        const w = len * 0.13;
        for (let k = 1; k <= 5; k++) { const u = k / 5; c.lineTo(-w * Math.sin(Math.PI * Math.pow(u, 0.7)) * (k % 2 ? 1 : 0.75), -u * len); }
        for (let k = 4; k >= 1; k--) { const u = k / 5; c.lineTo(w * Math.sin(Math.PI * Math.pow(u, 0.7)) * (k % 2 ? 1 : 0.75), -u * len); }
        c.closePath(); c.fill();
        c.restore();
      }
      c.strokeStyle = "rgba(220,240,180,0.35)"; c.lineWidth = 0.35; c.beginPath(); c.moveTo(0, -1); c.lineTo(0, -len * 0.85); c.stroke();
      c.restore();
    }
  }
  const core = c.createRadialGradient(0, 0, 0, 0, 0, 3);
  core.addColorStop(0, "#9ab860"); core.addColorStop(1, "rgba(60,90,30,0)");
  c.fillStyle = core; c.beginPath(); c.arc(0, 0, 3, 0, Math.PI * 2); c.fill();
  return cv;
}
function realTuft(c: CanvasRenderingContext2D, x: number, y: number, phase: number, tone: number, size = 1): void {
  const spr = realTuftSprite(tone);
  c.save(); c.translate(x, y); c.rotate(Math.sin(phase) * 0.08 + tone * 1.7);
  castShadow(c, 2, 3, 9 * size, 6 * size, 0.16);
  c.drawImage(spr, -20 * size, -20 * size, 40 * size, 40 * size);
  c.restore();
}
function drawFarmBgReal(c: CanvasRenderingContext2D): void {
  realGround(c, WW, WH, 4, grassOk);
  realHill(c);
  const rng = mulberry(4);
  for (let i = 0; i < 16; i++) {
    const x = 40 + rng() * 900, y = 160 + rng() * 580, rot = rng() * 0.6 - 0.3;
    if (!cropAllowed(x, y)) continue;
    realSoilPatch(c, x, y, rot, 46, 16);
  }
  realPath(c);
  // a few wildflowers, clover and pebbles in natural colours
  const r2 = mulberry(33);
  for (let i = 0; i < 70; i++) {
    const x = 16 + r2() * (WW - 32), y = 24 + r2() * (WH - 36);
    if (!grassOk(x, y)) continue;
    const col = ["#f4efe2", "#e8d470", "#c8a0d8", "#f8f4ee"][i % 4];
    c.fillStyle = "rgba(20,30,10,0.25)"; c.beginPath(); c.arc(x + 0.8, y + 0.8, 1.8, 0, Math.PI * 2); c.fill();
    c.fillStyle = col;
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + i; c.beginPath(); c.ellipse(x + Math.cos(a) * 1.3, y + Math.sin(a) * 1.2, 1.1, 0.7, a, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = "#c89a20"; c.beginPath(); c.arc(x, y, 0.6, 0, Math.PI * 2); c.fill();
  }
  for (let i = 0; i < 60; i++) {
    const x = 16 + r2() * (WW - 32), y = 24 + r2() * (WH - 36);
    if (!grassOk(x, y)) continue;
    const rad = 1.2 + r2() * 2.2;
    const g = c.createRadialGradient(x - rad * 0.4, y - rad * 0.4, 0, x, y, rad);
    g.addColorStop(0, "#c4bcae"); g.addColorStop(1, "#6a645a");
    c.fillStyle = "rgba(20,26,10,0.3)"; c.beginPath(); c.ellipse(x + 0.8, y + 1, rad, rad * 0.7, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = g; c.beginPath(); c.ellipse(x, y, rad, rad * 0.75, r2() * 3, 0, Math.PI * 2); c.fill();
  }
  realPond(c);
  realBarn(c);
  realTractor(c, 250, 155);
  realHay(c, 390, 205, -0.3);
  realHay(c, 428, 222, 0.4);
  realHay(c, 362, 228, 0.1);
  realFence(c, 16, HILL_H + 4, 220, HILL_H + 10);
  realFence(c, 300, HILL_H - 2, 500, HILL_H + 6);
  realFence(c, 18, 200, 18, 360);
  realFence(c, 620, 30, 700, 30);
  realFence(c, 980, 480, 980, 760);
  realFence(c, 20, 780, 200, 780);
  realWindmillBase(c);
  realSign(c);
}
function drawCropLayerReal(c: CanvasRenderingContext2D, frame: number): void {
  const rng = mulberry(21);
  let n = 0;
  for (let i = 0; i < 220 && n < 120; i++) {
    const x = 30 + rng() * 940, y = 130 + rng() * 640;
    if (!cropAllowed(x, y)) continue;
    n++;
    realTuft(c, x, y, frame * 1.1 + n * 0.4, n % 3, 0.75 + (n % 5) * 0.08);
  }
}
/** Warm late-afternoon grade baked into the farm (never over pests). */
function realGrade(c: CanvasRenderingContext2D): void {
  c.save(); c.globalCompositeOperation = "soft-light";
  const g = c.createLinearGradient(0, 0, WW, WH);
  g.addColorStop(0, "rgba(255,222,150,0.4)"); g.addColorStop(1, "rgba(70,90,110,0.12)");
  c.fillStyle = g; c.fillRect(0, 0, WW, WH);
  c.restore();
}
function drawGrassPadReal(c: CanvasRenderingContext2D, w: number, h: number): void {
  realGround(c, w, h, 91, () => true, w);
}
/** Ambient occlusion where a defender meets the ground. */
function realContactShadow(c: CanvasRenderingContext2D): void {
  castShadow(c, 3, 9, 19, 9, 0.3);
  castShadow(c, 1, 6, 11, 5, 0.25);
}
function drawPlaneReal(c: CanvasRenderingContext2D, p: Plane): void {
  c.save(); c.translate(p.x + 10, p.y + 26); c.rotate(p.ang);
  c.globalAlpha = 0.3; castShadow(c, 0, 0, 30, 12, 0.9); c.globalAlpha = 1;
  c.restore();
  c.save(); c.translate(p.x, p.y); c.rotate(p.ang + Math.sin(p.x * 0.025) * 0.05);
  // wings (leading edge lit)
  const wg = c.createLinearGradient(-6, 0, 6, 0);
  wg.addColorStop(0, "#b89a2a"); wg.addColorStop(0.6, "#e8cc54"); wg.addColorStop(1, "#fff0a0");
  c.fillStyle = wg; c.beginPath(); rr(c, -5, -20, 11, 40, 2.5); c.fill();
  c.strokeStyle = "rgba(60,44,10,0.5)"; c.lineWidth = 0.5;
  c.beginPath(); c.moveTo(-3.5, -18); c.lineTo(-3.5, -7); c.moveTo(-3.5, 7); c.lineTo(-3.5, 18); c.stroke();
  // tailplane
  c.fillStyle = wg; c.beginPath(); rr(c, -21, -7, 5, 14, 1.5); c.fill();
  // fuselage
  const fg = c.createLinearGradient(0, -5, 0, 5);
  fg.addColorStop(0, "#fff2a8"); fg.addColorStop(0.45, "#e2c044"); fg.addColorStop(1, "#8a6a14");
  c.fillStyle = fg; c.beginPath(); c.ellipse(0, 0, 22, 4.6, 0, 0, Math.PI * 2); c.fill();
  // engine cowl and canopy
  const eg = c.createLinearGradient(12, -4, 12, 4); eg.addColorStop(0, "#9aa0a4"); eg.addColorStop(0.5, "#e0e4e6"); eg.addColorStop(1, "#4a5054");
  c.fillStyle = eg; c.beginPath(); c.ellipse(16, 0, 6, 4, 0, 0, Math.PI * 2); c.fill();
  const cg = c.createLinearGradient(-2, -3, 4, 3); cg.addColorStop(0, "#d8f0f8"); cg.addColorStop(0.5, "#5a8aa0"); cg.addColorStop(1, "#1a3040");
  c.fillStyle = cg; c.beginPath(); c.ellipse(1, 0, 4.6, 2.8, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = "rgba(255,255,255,0.6)"; c.beginPath(); c.ellipse(0, -1.2, 1.8, 0.6, -0.2, 0, Math.PI * 2); c.fill();
  // red stripe and spinning prop
  c.fillStyle = "rgba(170,40,24,0.85)"; c.fillRect(-16, -0.8, 10, 1.6);
  c.fillStyle = "rgba(220,220,214,0.3)"; c.beginPath(); c.ellipse(23, 0, 1.4, 9.5 + Math.sin(p.x * 0.9) * 0.8, 0, 0, Math.PI * 2); c.fill();
  c.restore();
}
/** Joe's field sprite in the same painted style as drawJohnWorld (no outlines, soft shading). */
function drawJoeWorldReal(c: CanvasRenderingContext2D, t: number, act: FarmAct): void {
  c.save(); c.scale(1.5, 1.5);
  castShadow(c, 3, 15, 13, 6, 0.42);
  c.translate(0, 14); c.scale(1, 1 + Math.sin(t * 2.0) * 0.014); c.rotate(Math.sin(t * 0.6) * 0.02); c.translate(0, -14);
  // boots & jeans
  c.fillStyle = "#3a2616"; c.beginPath(); c.ellipse(-3.6, 13.6, 2.8, 1.8, -0.2, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(3.6, 13.6, 2.8, 1.8, 0.2, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#34465e"; c.fillRect(-4.6, 8, 3.6, 5.5); c.fillRect(1, 8, 3.6, 5.5);
  // flannel shirt: green plaid with soft shading
  c.save(); c.beginPath(); c.ellipse(0, 6, 10.5, 8.6, 0, 0, Math.PI * 2); c.clip();
  const sh = c.createLinearGradient(-10, -2, 10, 14); sh.addColorStop(0, "#7a9a48"); sh.addColorStop(1, "#3a5424");
  c.fillStyle = sh; c.fillRect(-11, -3, 22, 18);
  c.fillStyle = "rgba(20,36,14,0.35)"; for (let k = -10; k < 11; k += 4) c.fillRect(k, -3, 1.4, 18);
  c.fillStyle = "rgba(20,36,14,0.25)"; for (let k = -2; k < 15; k += 4) c.fillRect(-11, k, 22, 1.2);
  c.fillStyle = "rgba(220,200,120,0.18)"; for (let k = -8; k < 11; k += 4) c.fillRect(k, -3, 0.5, 18);
  const ao = c.createRadialGradient(-3, 2, 2, 0, 6, 11); ao.addColorStop(0, "rgba(255,255,230,0.12)"); ao.addColorStop(1, "rgba(0,0,0,0.3)");
  c.fillStyle = ao; c.fillRect(-11, -3, 22, 18);
  c.restore();
  // head
  const face = c.createRadialGradient(-2, -4.5, 1, 0, -2, 8.5);
  face.addColorStop(0, "#f0c8a0"); face.addColorStop(1, "#b07a52");
  c.fillStyle = face; c.beginPath(); c.arc(0, -2, 8, 0, Math.PI * 2); c.fill();
  c.fillStyle = "rgba(200,90,70,0.22)"; c.beginPath(); c.ellipse(-4.4, 0.2, 1.8, 1.1, 0, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(4.4, 0.2, 1.8, 1.1, 0, 0, Math.PI * 2); c.fill();
  // eyes & brows
  const mad = act === "mean", blink = blinkAt(t, 31);
  for (const sd of [-1, 1]) {
    const ex = sd * 2.7, ey = -3;
    if (blink) { c.strokeStyle = "#3a2214"; c.lineWidth = 0.7; c.beginPath(); c.moveTo(ex - 1.2, ey); c.lineTo(ex + 1.2, ey); c.stroke(); }
    else {
      c.fillStyle = "#f4ece0"; c.beginPath(); c.ellipse(ex, ey, 1.35, 1, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#4a3420"; c.beginPath(); c.arc(ex + 0.15, ey + 0.05, 0.75, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#0e0a06"; c.beginPath(); c.arc(ex + 0.15, ey + 0.05, 0.35, 0, Math.PI * 2); c.fill();
      c.fillStyle = "rgba(255,255,255,0.8)"; c.beginPath(); c.arc(ex - 0.2, ey - 0.3, 0.22, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = "#5a3a1c"; c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(ex - 1.5 * sd, ey - 2.1 + (mad ? -0.6 : 0)); c.lineTo(ex + 1.4 * sd, ey - 2.1 + (mad ? 0.7 : -0.2)); c.stroke();
  }
  c.fillStyle = "rgba(150,90,60,0.5)"; c.beginPath(); c.ellipse(0.3, -0.6, 0.9, 1.2, 0, 0, Math.PI * 2); c.fill();
  // mouth
  const open = act === "sip" ? 0.35 : talkOpen(t, act === "talk");
  if (open > 0.08) { c.fillStyle = "#5a2a1a"; c.beginPath(); c.ellipse(0, 2.6, 1.8, 0.4 + open * 1.4, 0, 0, Math.PI * 2); c.fill(); }
  else { c.strokeStyle = "#7a3a24"; c.lineWidth = 0.75; c.beginPath(); if (mad) c.arc(0, 4.2, 2, Math.PI + 0.5, -0.5); else c.arc(0, 1.2, 2.2, 0.45, Math.PI - 0.45); c.stroke(); }
  // straw hat: woven rings, shaded crown
  const tip = act === "hat" ? -10 - Math.sin(t * 6) * 2 : 0, tilt = act === "hat" ? -0.35 : 0;
  c.save(); c.translate(0, -6 + tip); c.rotate(tilt);
  c.fillStyle = "rgba(30,20,6,0.25)"; c.beginPath(); c.ellipse(1, 4, 13.5, 5.4, 0, 0, Math.PI * 2); c.fill();
  const brim = c.createRadialGradient(-3, 0, 2, 0, 2, 14); brim.addColorStop(0, "#f0d898"); brim.addColorStop(1, "#b08a40");
  c.fillStyle = brim; c.beginPath(); c.ellipse(0, 2, 14, 6, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = "rgba(120,86,30,0.45)"; c.lineWidth = 0.4;
  for (let k = 7; k < 14; k += 1.6) { c.beginPath(); c.ellipse(0, 2, k, k * 0.43, 0, 0, Math.PI * 2); c.stroke(); }
  const crown = c.createLinearGradient(-6, -5, 6, 2); crown.addColorStop(0, "#f4dc9c"); crown.addColorStop(1, "#a8823a");
  c.fillStyle = crown; c.beginPath(); rr(c, -6, -5, 12, 7, 2.5); c.fill();
  c.fillStyle = "#6a4020"; c.fillRect(-6, 0.2, 12, 1.4);
  c.restore();
  // enamel mug
  const sip = act === "sip";
  c.save(); c.translate(sip ? 4 : 10, sip ? -2 : 8); c.rotate(sip ? -0.9 : 0.4);
  const mg = c.createLinearGradient(-5, 0, 4, 0); mg.addColorStop(0, "#e8ecee"); mg.addColorStop(0.5, "#b8c0c6"); mg.addColorStop(1, "#6a7278");
  c.fillStyle = mg; c.beginPath(); rr(c, -5, -4, 9, 8, 1.6); c.fill();
  c.strokeStyle = "#8a9298"; c.lineWidth = 1.2; c.beginPath(); c.arc(5, 0, 2.6, -0.9, 0.9); c.stroke();
  c.fillStyle = "#3a2410"; c.beginPath(); c.ellipse(-0.5, -3.3, 3.8, 0.9, 0, 0, Math.PI * 2); c.fill();
  if (sip) { c.fillStyle = "rgba(240,240,236,0.35)"; c.beginPath(); c.ellipse(0, -7, 2.4, 1.4, 0, 0, Math.PI * 2); c.fill(); }
  c.restore();
  c.restore();
}
/** Moving cloud shadows sliding over the field, softer than white blobs. */
function drawCloudsReal(c: CanvasRenderingContext2D, t: number): void {
  for (const cl of [{ x: 80, y: 160, s: 1, v: 8 }, { x: 520, y: 520, s: 1.4, v: 5 }, { x: 860, y: 320, s: 0.9, v: 7 }]) {
    const x = ((cl.x + t * cl.v) % (WW + 400)) - 200;
    const g = c.createRadialGradient(x, cl.y, 10, x, cl.y, 150 * cl.s);
    g.addColorStop(0, "rgba(18,30,24,0.10)"); g.addColorStop(1, "rgba(18,30,24,0)");
    c.fillStyle = g; c.beginPath(); c.ellipse(x, cl.y, 150 * cl.s, 95 * cl.s, 0, 0, Math.PI * 2); c.fill();
  }
}
function drawWindmillBladesReal(c: CanvasRenderingContext2D, t: number): void {
  for (const pass of [0, 1]) {
    c.save(); c.translate(522 + (pass ? 0 : 10), 74 + (pass ? 0 : 16)); c.rotate(t * 1.2);
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      if (!pass) { c.fillStyle = "rgba(14,22,8,0.16)"; c.fillRect(-5, 4, 10, 24); continue; }
      const g = c.createLinearGradient(-6, 0, 6, 0); g.addColorStop(0, "#c8c2b2"); g.addColorStop(0.5, "#ece6d6"); g.addColorStop(1, "#9a9484");
      c.fillStyle = g; c.fillRect(-5, 4, 10, 24);
      c.strokeStyle = "rgba(70,62,50,0.55)"; c.lineWidth = 0.5;
      for (let k = 8; k < 28; k += 3.2) { c.beginPath(); c.moveTo(-5, k); c.lineTo(5, k); c.stroke(); }
      c.strokeStyle = "#6a6458"; c.lineWidth = 0.9; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 28); c.stroke();
    }
    if (pass) { const hg = c.createRadialGradient(-1.5, -1.5, 0.5, 0, 0, 5); hg.addColorStop(0, "#e8ecec"); hg.addColorStop(1, "#4a5054"); c.fillStyle = hg; c.beginPath(); c.arc(0, 0, 4.5, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }
}
function drawPondShimmerReal(c: CanvasRenderingContext2D, t: number): void {
  c.save(); c.lineCap = "round";
  for (let k = 0; k < 6; k++) {
    const ph = t * 0.9 + k * 1.7, a = 0.5 + 0.5 * Math.sin(ph);
    const x = POND.x - 30 + ((k * 23) % 56), y = POND.y - 22 + ((k * 17) % 40) + Math.sin(ph * 0.7) * 2;
    c.strokeStyle = "rgba(235,248,250," + (0.06 + a * 0.16).toFixed(3) + ")"; c.lineWidth = 0.9;
    c.beginPath(); c.moveTo(x - 4 - a * 2, y); c.lineTo(x + 4 + a * 2, y); c.stroke();
  }
  c.restore();
}

/* ---------- enemies (top-down cartoon) ---------- */
function bugFill(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, light: string, mid: string, dark: string, lw = 2.2, rot = 0): void {
  c.save(); c.translate(x, y); c.rotate(rot);
  const g = c.createRadialGradient(-rx * 0.35, -ry * 0.4, ry * 0.1, 0, 0, rx);
  g.addColorStop(0, light); g.addColorStop(0.45, mid); g.addColorStop(1, dark);
  c.fillStyle = g;
  c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); c.fill();
  ink(c, lw); c.stroke();
  c.fillStyle = "rgba(255,255,255,0.28)";
  c.beginPath(); c.ellipse(-rx * 0.28, -ry * 0.32, rx * 0.28, ry * 0.18, -0.4, 0, Math.PI * 2); c.fill();
  c.restore();
}
function bugLeg(c: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number, t: number, phase: number): void {
  const kick = Math.sin(t * 10 + phase) * 0.38;
  const a = ang + kick;
  ink(c, 1.7);
  c.beginPath();
  c.moveTo(x, y);
  const mx = x + Math.cos(a) * len * 0.55, my = y + Math.sin(a) * len * 0.55;
  c.lineTo(mx, my);
  c.lineTo(mx + Math.cos(a + 0.7) * len * 0.5, my + Math.sin(a + 0.7) * len * 0.5);
  c.stroke();
  c.fillStyle = INK; c.beginPath(); c.arc(mx, my, 0.8, 0, Math.PI * 2); c.fill();
}
function bugAntenna(c: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number, t: number, seed: number): void {
  const w = Math.sin(t * 8 + seed) * 0.25;
  ink(c, 1.35);
  c.beginPath(); c.moveTo(x, y);
  c.quadraticCurveTo(x + Math.cos(ang + w) * len * 0.5, y + Math.sin(ang + w) * len * 0.5 - 3,
    x + Math.cos(ang + w) * len, y + Math.sin(ang + w) * len - 2);
  c.stroke();
  c.fillStyle = INK; c.beginPath(); c.arc(x + Math.cos(ang + w) * len, y + Math.sin(ang + w) * len - 2, 1.15, 0, Math.PI * 2); c.fill();
}

function drawMite(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  const bob = Math.sin(t * 14) * 0.08;
  c.save(); c.scale(1 + bob, 1 - bob);
  shadowBlob(c, 0, 8, 9, 4.2, 0.26);
  for (let i = 0; i < 8; i++) {
    const base = (i / 8) * Math.PI * 2 + 0.2;
    bugLeg(c, Math.cos(base) * 4, Math.sin(base) * 3, base, 8.5, t, i * 0.9);
  }
  const mid = hurt ? "#f07070" : "#d03028";
  bugFill(c, -1, 0.4, 8.4, 6.6, hurt ? "#ffb0b0" : "#ff6a58", mid, hurt ? "#a02828" : "#7a1010", 2.3);
  bugFill(c, 6.2, 0, 4.6, 4.3, hurt ? "#ffc0c0" : "#ff8a78", hurt ? "#f08080" : "#e04838", "#8a2018", 2.05);
  // abdomen stripes
  c.strokeStyle = "rgba(80,10,10,0.35)"; c.lineWidth = 1;
  for (const sx of [-4, -1.2, 1.6]) { c.beginPath(); c.ellipse(-1, 0.4, 5.2, 4.5, 0, 0.4, 2.7); c.stroke(); void sx; }
  toonEyes(c, 6.4, -0.6, 2.15, blinkAt(t, 1), 0.65, 0);
  toonMouth(c, 8.6, 2.3, 2.7, 0.1, true);
  bugAntenna(c, 9.2, -2.2, -0.9, 6, t, 1);
  bugAntenna(c, 8.6, -1.4, -0.45, 5.5, t, 2);
  c.restore();
}
function drawAphid(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  const bob = Math.sin(t * 16) * 0.1;
  c.save(); c.scale(1 + bob, 1 - bob);
  shadowBlob(c, 0, 8, 8, 3.6, 0.22);
  for (let i = 0; i < 6; i++) bugLeg(c, -2 + (i % 3) * 2.5, (i < 3 ? -3.2 : 3.2), (i < 3 ? -1.1 : 1.1) + (i % 3) * 0.15, 7, t, i);
  bugFill(c, -1, 0, 8.8, 5.6, hurt ? "#e8ff90" : "#b8f868", hurt ? "#c8e050" : "#6ed832", "#2a7a18", 2.15);
  // segments
  c.strokeStyle = "rgba(30,80,16,0.35)"; c.lineWidth = 1;
  for (const sx of [-4, -1, 2]) { c.beginPath(); c.moveTo(sx, -4.4); c.lineTo(sx, 4.4); c.stroke(); }
  bugFill(c, 6.4, 0, 3.8, 3.5, "#d8ff90", "#9ae050", "#3a8a20", 1.8);
  toonEyes(c, 6.5, -0.5, 1.95, blinkAt(t, 2), 0.7, 0);
  bugAntenna(c, 8.4, -2, -0.95, 7, t, 3);
  bugAntenna(c, 8.2, -1.2, -0.55, 6.5, t, 4);
  // cornicles
  ink(c, 1.6); c.beginPath(); c.moveTo(-8, -2); c.lineTo(-11, -5); c.stroke();
  c.beginPath(); c.moveTo(-8, 2); c.lineTo(-11, 5); c.stroke();
  c.restore();
}
function drawBeetle(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  const bob = Math.sin(t * 9) * 0.05;
  c.save(); c.scale(1 + bob, 1 - bob);
  shadowBlob(c, 0, 10, 12, 5, 0.28);
  for (let i = 0; i < 6; i++) bugLeg(c, -2, (i < 3 ? -5 : 5), (i < 3 ? -1.2 : 1.2) + (i % 3 - 1) * 0.35, 9, t, i * 1.1);
  const shellL = hurt ? "#8a8ab0" : "#5a6a9a";
  const shellM = hurt ? "#4a4a70" : "#2e3458";
  bugFill(c, -1, 1, 11.4, 8.4, hurt ? "#9aa0c8" : "#6a7ab0", shellM, "#161428", 2.6);
  // elytra split + highlight ridges
  ink(c, 2.1); c.beginPath(); c.moveTo(2, -7.2); c.lineTo(-2, 8.5); c.stroke();
  c.strokeStyle = "rgba(160,200,255,0.28)"; c.lineWidth = 1.2;
  c.beginPath(); c.ellipse(-1, 0, 7, 6, 0, 2.2, 4.2); c.stroke();
  // glossy spots
  bugFill(c, -4, -3.2, 2.3, 2, "#b8f0ff", "#70d8f0", "#2a6080", 1.1);
  bugFill(c, -4, 3.4, 2.3, 2, "#b8f0ff", "#70d8f0", "#2a6080", 1.1);
  bugFill(c, 8.2, 0, 5.2, 4.8, hurt ? "#6a6a88" : "#3a3a58", "#222238", "#0c0c18", 2.15);
  toonEyes(c, 8.4, -0.2, 2.35, blinkAt(t, 3), 0.55, 0);
  bugAntenna(c, 11, -2.4, -0.85, 6, t, 5);
  bugAntenna(c, 11, 2.2, 0.85, 6, t, 6);
  c.restore();
}
function drawCaterpillar(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  shadowBlob(c, 0, 9, 15, 4.2, 0.22);
  const col = hurt ? "#f0c070" : "#f09810";
  const lit = hurt ? "#ffe8a8" : "#ffd060";
  const dk = hurt ? "#b07020" : "#a05808";
  for (let i = 3; i >= 0; i--) {
    const squ = Math.sin(t * 9 + i) * 1.6;
    const y = Math.sin(t * 9 + i) * 0.9;
    bugFill(c, -9 + i * 6.2 + squ * 0.35, y, i === 3 ? 5.6 : 5.3, i === 3 ? 5.8 : 5.5, i === 3 ? "#ffe08a" : lit, i === 3 ? "#ffc04a" : col, dk, 2.05);
    // prolegs
    if (i < 3) {
      ink(c, 1.5);
      c.beginPath(); c.moveTo(-9 + i * 6.2, y + 4.5); c.lineTo(-9 + i * 6.2 + Math.sin(t * 9 + i) * 1.2, y + 7); c.stroke();
    }
  }
  toonEyes(c, 12.4, -1.1, 2.25, blinkAt(t, 4), 0.6, 0);
  toonMouth(c, 15.4, 2.1, 3.1, 0.18, true);
  bugAntenna(c, 14.5, -3.6, -1.05, 5.5, t, 7);
  bugAntenna(c, 13.6, -2.8, -0.6, 5, t, 8);
}
function drawInchworm(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  const arch = 3.2 + Math.sin(t * 12) * 3.4;
  shadowBlob(c, 0, 8, 9, 3, 0.2);
  const mid = hurt ? "#c0f080" : "#7cdb40";
  c.save();
  ink(c, 2.35);
  const g = c.createLinearGradient(0, -arch, 0, 6);
  g.addColorStop(0, hurt ? "#e8ffb0" : "#c8ff70"); g.addColorStop(0.6, mid); g.addColorStop(1, "#2e7a16");
  c.fillStyle = g;
  c.beginPath(); c.moveTo(-9, 3.2); c.quadraticCurveTo(0, -arch, 9, 3.2); c.quadraticCurveTo(0, 6.4 - arch * 0.2, -9, 3.2); c.fill(); c.stroke();
  // segments along the arch
  c.strokeStyle = "rgba(30,80,16,0.35)"; c.lineWidth = 1;
  for (const u of [-0.45, 0, 0.45]) {
    const px = u * 8, py = -arch * (1 - u * u) + 1;
    c.beginPath(); c.moveTo(px, py - 2); c.lineTo(px, py + 3); c.stroke();
  }
  bugFill(c, 8.4, 2.1, 3.4, 3.3, "#d0ff88", "#9ae050", "#3a8a1c", 1.65);
  toonEyes(c, 8.5, 1.2, 1.55, blinkAt(t, 5), 0.55, 0);
  c.restore();
}
function drawGnat(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  const flap = Math.sin(t * 28) * 0.55;
  shadowBlob(c, 0, 15, 7.5, 3.2, 0.18);
  c.save(); c.translate(0, Math.sin(t * 10) * -2.4);
  // wings with veins
  const wing = (side: number, f: number): void => {
    c.save(); c.rotate(side * (0.7 - f));
    const wg = c.createLinearGradient(0, 0, 10, 0);
    wg.addColorStop(0, "rgba(230,245,255,0.92)"); wg.addColorStop(1, "rgba(180,210,230,0.35)");
    c.fillStyle = wg;
    c.beginPath(); c.ellipse(5, side * 2, 9.2, 3.6, 0, 0, Math.PI * 2); c.fill();
    ink(c, 1.15); c.strokeStyle = "rgba(40,40,60,0.45)"; c.stroke();
    c.strokeStyle = "rgba(40,40,70,0.3)"; c.lineWidth = 0.7;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(12, side * 1.5); c.moveTo(2, 0); c.lineTo(9, side * 3); c.stroke();
    c.restore();
  };
  wing(-1, flap); wing(1, -flap);
  bugFill(c, 0, 0, 6.2, 4.6, hurt ? "#e0c0f0" : "#9a7ab0", hurt ? "#a080c0" : "#634878", "#2a1a38", 2.05);
  bugFill(c, 4.6, 0, 3.3, 3.1, "#c8a8d8", "#8a68a8", "#3a2850", 1.7);
  toonEyes(c, 4.7, -0.5, 1.85, blinkAt(t, 6), 0.7, 0);
  bugAntenna(c, 6.4, -1.8, -1.0, 5.5, t, 9);
  bugAntenna(c, 6.2, -1.1, -0.5, 5, t, 10);
  c.restore();
}
function drawMildew(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  c.globalAlpha = 0.86;
  const j = Math.sin(t * 4) * 1.6;
  bugFill(c, 0, j, 12.4, 9.2, hurt ? "#fff8d8" : "#f4eed8", hurt ? "#e8dca8" : "#e0d8c0", "#a89c78", 2.05);
  for (let i = 0; i < 8; i++) {
    const a = i * 0.85 + t * 0.3;
    bugFill(c, Math.cos(a) * 6.5, j + Math.sin(a * 1.3) * 4.2, 2.6, 2.3, "#fffdf4", "#efe8c8", "#c8c09a", 1.1);
  }
  toonEyes(c, 2.2, j - 1.2, 2.45, blinkAt(t, 7), 0.2, 0);
  toonMouth(c, 3.2, j + 3.2, 3.6, 0.22, false);
  c.globalAlpha = 1;
}
function drawQueen(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  const bob = Math.sin(t * 8) * 0.05;
  c.save(); c.scale(1 + bob, 1 - bob);
  shadowBlob(c, 0, 13, 15, 6, 0.3);
  for (let i = 0; i < 8; i++) bugLeg(c, -1, 1, (i / 8) * Math.PI * 2, 11, t, i);
  bugFill(c, -2, 2.2, 13.6, 10.2, hurt ? "#ff90b0" : "#f04878", hurt ? "#e04070" : "#b01450", "#5a0828", 2.7);
  c.strokeStyle = "rgba(80,0,30,0.3)"; c.lineWidth = 1.2;
  for (const sx of [-6, -2, 2]) { c.beginPath(); c.ellipse(-2, 2.2, 9, 7, 0, 0.3, 2.8); c.stroke(); void sx; }
  // crown
  c.beginPath(); c.moveTo(4, -10); c.lineTo(7, -17); c.lineTo(10, -9.5); c.lineTo(13.5, -16.5); c.lineTo(16.5, -8.5);
  const cg = c.createLinearGradient(8, -18, 14, -8);
  cg.addColorStop(0, "#ffe680"); cg.addColorStop(1, "#c49010");
  c.fillStyle = cg; c.fill(); ink(c, 2); c.stroke();
  disc(c, 7, -16.4, 1.4, "#fff0a0", 0.8); disc(c, 13.5, -16, 1.4, "#fff0a0", 0.8);
  bugFill(c, 10.4, -1.6, 6.4, 6, "#ff9ab0", "#ff6a8a", "#8a1838", 2.15);
  toonEyes(c, 10.5, -3.1, 2.65, blinkAt(t, 8), 0.4, 0);
  toonMouth(c, 13.6, 1.2, 4.1, 0.22, true);
  bugAntenna(c, 13.5, -6, -1.05, 6, t, 11);
  bugAntenna(c, 12.4, -5.2, -0.55, 5.5, t, 12);
  c.restore();
}
function drawLocust(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  const flap = Math.sin(t * 16) * 0.4;
  shadowBlob(c, 0, 15, 10, 4.2, 0.2);
  c.save(); c.translate(0, Math.sin(t * 8) * -2.2);
  c.save(); c.rotate(-0.72 + flap);
  bugFill(c, 1, -3.4, 11, 4.2, "#e8ff9a", "#c8e878", "#5a8a20", 2.0);
  c.strokeStyle = "rgba(40,70,16,0.35)"; c.lineWidth = 0.8;
  c.beginPath(); c.moveTo(-6, -3); c.lineTo(10, -4); c.moveTo(-4, -1); c.lineTo(8, -6); c.stroke();
  c.restore();
  for (let i = 0; i < 4; i++) bugLeg(c, -2, (i < 2 ? -4 : 4), (i < 2 ? -1 : 1) + (i % 2) * 0.3, 8, t, i);
  bugFill(c, 0, 0, 9.4, 6.2, hurt ? "#d8e870" : "#9ccc48", hurt ? "#a0b838" : "#5a9220", "#2a5010", 2.25);
  // thorax stripes
  c.strokeStyle = "rgba(30,60,10,0.35)"; c.lineWidth = 1.1;
  c.beginPath(); c.moveTo(-2, -4); c.lineTo(-2, 4); c.moveTo(2, -4.5); c.lineTo(2, 4.5); c.stroke();
  bugFill(c, 7.4, 0, 4.3, 3.9, "#c4e860", "#7ab028", "#3a6010", 2.0);
  toonEyes(c, 7.5, -0.6, 2.05, blinkAt(t, 9), 0.6, 0);
  bugAntenna(c, 9.6, -2.2, -0.9, 6, t, 13);
  bugAntenna(c, 9.4, -1.3, -0.45, 5.5, t, 14);
  c.restore();
}
function drawKing(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  const bob = Math.sin(t * 7) * 0.05;
  c.save(); c.scale(1 + bob, 1 - bob);
  shadowBlob(c, 0, 17, 19, 7, 0.32);
  const flap = Math.sin(t * 12) * 0.25;
  c.save(); c.rotate(-0.5 + flap); bugFill(c, -2, -10, 12, 5, "#d8f070", "#8ab830", "#3a6010", 2); c.restore();
  c.save(); c.rotate(0.5 - flap); bugFill(c, -2, 10, 12, 5, "#d8f070", "#8ab830", "#3a6010", 2); c.restore();
  for (let i = 0; i < 6; i++) bugLeg(c, -2, 2, (i / 6) * Math.PI * 2, 14, t, i);
  bugFill(c, 0, 2, 18.4, 13.2, hurt ? "#e0d060" : "#7ab038", hurt ? "#b0a030" : "#3a6a18", "#1a3008", 3);
  c.strokeStyle = "rgba(20,50,8,0.4)"; c.lineWidth = 1.4;
  for (const r of [8, 12]) { c.beginPath(); c.ellipse(0, 2, r, r * 0.7, 0, 0, Math.PI * 2); c.stroke(); }
  bugFill(c, 12.4, 0, 8.2, 7.4, "#b8d850", "#5a8a20", "#243810", 2.35);
  toonEyes(c, 12.5, -1.2, 3.25, blinkAt(t, 10), 0.5, 0, true);
  toonMouth(c, 16.6, 4.1, 6.1, 0.36, false);
  c.fillStyle = "#f0c030"; c.font = "bold 9px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle";
  c.strokeStyle = "rgba(0,0,0,0.45)"; c.lineWidth = 3; c.strokeText("KING", 0, 7); c.fillText("KING", 0, 7);
  bugAntenna(c, 16, -5, -1.0, 7, t, 15);
  bugAntenna(c, 15, -4, -0.5, 6.5, t, 16);
  c.restore();
}

function drawJoeBoss(c: CanvasRenderingContext2D, t: number, hurt: boolean): void {
  shadowBlob(c, 0, 16, 16, 7, 0.3);
  // top-down Joe with mean face and straw hat brim
  oval(c, 0, 4, 13, 11, hurt ? "#f0b090" : "#e0a070", 2.6);
  oval(c, 0, -2, 16, 8, "#d8b04a", 2.6); // hat brim
  disc(c, 0, -2, 6, "#c49028", 2);
  toonEyes(c, 0, 3, 2.8, blinkAt(t, 11), 0, 0.4, true);
  toonMouth(c, 0, 8, 5, 0.25, false);
  // tin cup
  c.save(); c.translate(10, 8); c.rotate(0.3);
  c.beginPath(); rr(c, -5, -4, 10, 8, 2); fillStroke(c, "#c0c8d0", 1.6);
  c.restore();
}

function drawEnemySprite(c: CanvasRenderingContext2D, kind: EnemyId, t: number, hurt: boolean): void {
  if (kind === "mite") drawMite(c, t, hurt);
  else if (kind === "aphid") drawAphid(c, t, hurt);
  else if (kind === "beetle") drawBeetle(c, t, hurt);
  else if (kind === "caterpillar") drawCaterpillar(c, t, hurt);
  else if (kind === "inchworm") drawInchworm(c, t, hurt);
  else if (kind === "gnat") drawGnat(c, t, hurt);
  else if (kind === "mildew") drawMildew(c, t, hurt);
  else if (kind === "queen") drawQueen(c, t, hurt);
  else if (kind === "locust") drawLocust(c, t, hurt);
  else if (kind === "king") drawKing(c, t, hurt);
  else if (kind === "joe") drawJoeBoss(c, t, hurt);
}

/* ---------- towers ---------- */
function starBurst(c: CanvasRenderingContext2D, x: number, y: number, r: number, n: number, fill: string): void {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.closePath(); fillStroke(c, fill, 2);
}

/** A seven-spot ladybird seen from above, facing +x after rotation. open > 0 shows its flight wings. */
function drawLadybug(c: CanvasRenderingContext2D, x: number, y: number, r: number, ang: number, open: number, t: number): void {
  c.save(); c.translate(x, y); c.rotate(ang);
  if (open > 0) {
    const fl = Math.sin(t * 80) * 0.35;
    c.fillStyle = "rgba(232,238,246," + (0.35 * open).toFixed(3) + ")";
    c.beginPath(); c.ellipse(-r * 0.2, -r * 0.95, r * 1.15, r * 0.42, -0.5 + fl, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(-r * 0.2, r * 0.95, r * 1.15, r * 0.42, 0.5 - fl, 0, Math.PI * 2); c.fill();
  }
  c.strokeStyle = "#1a1008"; c.lineWidth = Math.max(0.5, r * 0.13); c.lineCap = "round";
  for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) { const lx = r * (0.45 - k * 0.45); c.beginPath(); c.moveTo(lx, sd * r * 0.6); c.lineTo(lx - r * 0.18, sd * r * 1.08); c.stroke(); }
  c.beginPath(); c.ellipse(r * 0.72, 0, r * 0.42, r * 0.6, 0, 0, Math.PI * 2); c.fillStyle = "#16100a"; c.fill();
  c.fillStyle = "#f4f0e0";
  c.beginPath(); c.ellipse(r * 0.78, -r * 0.33, r * 0.14, r * 0.12, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(r * 0.78, r * 0.33, r * 0.14, r * 0.12, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(-r * 0.1, 0, r, r * 0.9, 0, 0, Math.PI * 2);
  const g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, -r * 0.1, 0, r * 1.05);
  g.addColorStop(0, "#ff7a5a"); g.addColorStop(0.55, "#d8261a"); g.addColorStop(1, "#7a0e08");
  c.fillStyle = g; c.fill();
  c.strokeStyle = "rgba(30,6,2,0.7)"; c.lineWidth = Math.max(0.4, r * 0.08);
  c.beginPath(); c.moveTo(r * 0.36, 0); c.lineTo(-r * 1.05, 0); c.stroke();
  c.fillStyle = "#16100a";
  c.beginPath(); c.arc(r * 0.32, 0, r * 0.2, 0, Math.PI * 2); c.fill();
  for (const sd of [-1, 1]) {
    c.beginPath(); c.arc(-r * 0.15, sd * r * 0.48, r * 0.2, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(-r * 0.68, sd * r * 0.3, r * 0.15, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(r * 0.18, sd * r * 0.62, r * 0.12, 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = "rgba(255,255,255,0.5)";
  c.beginPath(); c.ellipse(-r * 0.25, -r * 0.42, r * 0.28, r * 0.12, -0.3, 0, Math.PI * 2); c.fill();
  c.restore();
}

function drawLadybugTower(c: CanvasRenderingContext2D, a: number, b: number, t: number, anim: number, ang: number): void {
  const R = 15 + Math.min(4, a + b) * 0.9;
  castShadow(c, 5, 9, R + 3, R * 0.62, 0.36);
  c.beginPath(); c.ellipse(0, 3, R, R * 0.74, 0, 0, Math.PI * 2);
  c.fillStyle = goldGrad(c, 0, 3, R * 1.1, "#e4b86c", "#7a4e1c"); c.fill();
  c.lineCap = "round";
  for (let i = 0; i < 14; i++) {
    const rr2 = R * (0.5 + (i % 5) * 0.11), a0 = (i * 2.39) % 6.28;
    c.strokeStyle = i % 3 === 0 ? "rgba(90,52,18,0.8)" : i % 3 === 1 ? "rgba(244,212,150,0.75)" : "rgba(150,98,42,0.85)";
    c.lineWidth = 1.1;
    c.beginPath(); c.ellipse(0, 3, rr2, rr2 * 0.74, 0, a0, a0 + 1.3); c.stroke();
  }
  c.beginPath(); c.ellipse(0, 2.5, R * 0.48, R * 0.32, 0, 0, Math.PI * 2);
  const hg = c.createRadialGradient(1, 3.5, 1, 0, 2.5, R * 0.5);
  hg.addColorStop(0, "rgba(22,12,4,0.9)"); hg.addColorStop(1, "rgba(70,40,14,0.6)");
  c.fillStyle = hg; c.fill();
  c.strokeStyle = "rgba(40,22,8,0.6)"; c.lineWidth = 1.2; c.beginPath(); c.ellipse(0, 3, R, R * 0.74, 0, 0, Math.PI * 2); c.stroke();
  if (b > 0) {
    const hr = 2 + b * 0.45;
    c.beginPath(); c.arc(R * 0.42, -R * 0.12, hr, 0, Math.PI * 2); c.fillStyle = goldGrad(c, R * 0.42, -R * 0.12, hr, "#ffe89a", "#c88a10"); c.fill();
    c.fillStyle = "rgba(255,255,255,0.7)"; c.beginPath(); c.arc(R * 0.42 - hr * 0.35, -R * 0.12 - hr * 0.35, hr * 0.3, 0, Math.PI * 2); c.fill();
  }
  const bugs = 1 + (a >= 2 ? 1 : 0) + (a >= 3 ? 1 : 0);
  const br = 4.2 + (b >= 2 ? 0.6 : 0);
  for (let i = 0; i < bugs; i++) {
    const home = i * 2.1 + 0.6 + Math.sin(t * 0.55 + i * 1.7) * 0.45;
    let x = Math.cos(home) * R * 0.66, y = 2 + Math.sin(home) * R * 0.48;
    let head = home + Math.PI / 2 * (Math.cos(t * 0.55 + i * 1.7) >= 0 ? 1 : -1);
    let open = 0;
    if (anim > 0 && i === 0) {
      const k = 1 - anim / 0.32;
      const d = easeOutCubic(k) * 22;
      x += Math.cos(ang) * d; y += Math.sin(ang) * d - Math.sin(Math.PI * k) * 4;
      head = ang; open = 1;
    }
    drawLadybug(c, x, y, br, head, open, t + i);
  }
}

function drawNeemTower(c: CanvasRenderingContext2D, a: number, b: number, t: number, anim: number, ang: number): void {
  castShadow(c, 5, 10, 16, 9, 0.36);
  const tank: [string, string] = b >= 1 ? ["#e8c050", "#8a6410"] : ["#86c850", "#2c661a"];
  c.beginPath(); rr(c, -11, -12, 22, 24, 8);
  c.fillStyle = goldGrad(c, 0, 0, 17, tank[0], tank[1]); c.fill();
  c.strokeStyle = "rgba(20,30,8,0.65)"; c.lineWidth = 1.4; c.stroke();
  c.beginPath(); c.ellipse(0, -10.5, 9.5, 3.6, 0, 0, Math.PI * 2); c.fillStyle = mixHex(tank[0], "#ffffff", 0.25); c.fill();
  c.fillStyle = "rgba(255,250,224,0.9)"; c.fillRect(-11, -2, 22, 7);
  c.fillStyle = "#2a4a14"; c.font = "bold 6px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("NEEM", 0, 1.6);
  const pump = c.createLinearGradient(-2, 0, 2, 0); pump.addColorStop(0, "#d8dce0"); pump.addColorStop(1, "#6a7078");
  c.fillStyle = pump; c.fillRect(-1.6, -20, 3.2, 9);
  c.fillStyle = "#1a1a1a"; c.fillRect(-5, -21.5, 10, 2.4);
  if (a >= 2) {
    c.beginPath(); c.arc(7, -8, 3, 0, Math.PI * 2); c.fillStyle = "#f4f4ee"; c.fill(); c.strokeStyle = "#4a4a4a"; c.lineWidth = 0.8; c.stroke();
    c.beginPath(); c.moveTo(7, -8); c.lineTo(7 + Math.cos(-0.8 + Math.sin(t * 3) * 0.1) * 2.4, -8 + Math.sin(-0.8) * 2.4); c.stroke();
  }
  c.fillStyle = "rgba(255,255,255,0.35)"; c.beginPath(); rr(c, -8, -9, 3, 15, 1.5); c.fill();
  c.save(); c.rotate(ang);
  c.strokeStyle = "#1e1e1e"; c.lineWidth = 2; c.lineCap = "round";
  c.beginPath(); c.moveTo(4, 7); c.quadraticCurveTo(12, 8, 15, 0); c.stroke();
  const brass = c.createLinearGradient(0, -1.5, 0, 1.5); brass.addColorStop(0, "#f8e090"); brass.addColorStop(1, "#8a6a20");
  c.strokeStyle = brass; c.lineWidth = 2.6; c.beginPath(); c.moveTo(14, 0); c.lineTo(25 + (a >= 4 ? 3 : 0), 0); c.stroke();
  c.fillStyle = "#3a3a3a"; c.beginPath(); c.moveTo(25, -1.8); c.lineTo(28, -2.6); c.lineTo(28, 2.6); c.lineTo(25, 1.8); c.closePath(); c.fill();
  if (anim > 0) {
    const k = 1 - anim / 0.32;
    const tint = b >= 1 ? "220,200,90" : "190,230,110";
    for (let j = 0; j < 12; j++) {
      const dx = 28 + easeOutCubic(k) * (14 + j * 2.6), dy = (j - 5.5) * k * (2.4 + a * 0.3);
      c.fillStyle = "rgba(" + tint + "," + ((1 - k) * 0.6).toFixed(3) + ")";
      c.beginPath(); c.arc(dx, dy, 1.3 + k * 1.4, 0, Math.PI * 2); c.fill();
    }
  }
  c.restore();
}

function drawStickyTower(c: CanvasRenderingContext2D, a: number, b: number, t = 0, anim = 0): void {
  const W = a >= 2 ? 19 : 16;
  castShadow(c, 3, 5, W + 2, W * 0.6, 0.24);
  c.beginPath(); c.ellipse(0, 2, W + 3, W * 0.58, 0, 0, Math.PI * 2);
  c.fillStyle = a >= 4 ? "rgba(214,140,30,0.5)" : "rgba(240,200,80,0.32)"; c.fill();
  c.beginPath(); rr(c, -W * 0.75, -W * 0.45, W * 1.5, W * 0.9, 2);
  const cg = c.createLinearGradient(-W, -W, W, W); cg.addColorStop(0, "#fff48a"); cg.addColorStop(1, "#d8b420");
  c.fillStyle = cg; c.fill(); c.strokeStyle = "rgba(110,80,10,0.7)"; c.lineWidth = 1; c.stroke();
  c.strokeStyle = "rgba(120,96,20,0.28)"; c.lineWidth = 0.6;
  for (let gx = -W * 0.75 + 4; gx < W * 0.75; gx += 4) { c.beginPath(); c.moveTo(gx, -W * 0.45); c.lineTo(gx, W * 0.45); c.stroke(); }
  for (let gy = -W * 0.45 + 4; gy < W * 0.45; gy += 4) { c.beginPath(); c.moveTo(-W * 0.75, gy); c.lineTo(W * 0.75, gy); c.stroke(); }
  const wob = Math.sin(t * 4) * 0.6;
  c.fillStyle = "rgba(60,36,10,0.6)";
  c.beginPath(); c.arc(-4 + wob, -2, 1.4, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(5, 2, 1.1, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(1, -4, 0.9, 0, Math.PI * 2); c.fill();
  c.fillStyle = "rgba(255,255,255,0.4)"; c.beginPath(); c.moveTo(-W * 0.6, -W * 0.4); c.lineTo(-W * 0.2, -W * 0.4); c.lineTo(-W * 0.5, W * 0.4); c.lineTo(-W * 0.72, W * 0.4); c.closePath(); c.fill();
  if (b > 0) {
    for (let k = 0; k < 8; k++) {
      const an = (k / 8) * Math.PI * 2, rx = W * 0.98, ry = W * 0.62;
      const px = Math.cos(an) * rx, py = Math.sin(an) * ry + 1;
      c.save(); c.translate(px, py); c.rotate(an);
      c.beginPath(); c.moveTo(-1.4, 0); c.lineTo(3.4 + b * 0.4, 0); c.lineTo(-1.4, 1.6); c.closePath();
      c.fillStyle = b >= 2 ? "#5a5e66" : "#7a5228"; c.fill();
      c.restore();
    }
  }
  if (b >= 3) { c.strokeStyle = "#8a9098"; c.lineWidth = 1.6; c.beginPath(); c.ellipse(0, 1, W * 0.95, W * 0.6, 0, 0, Math.PI * 2); c.stroke(); }
  void anim;
}

function drawScarecrowTower(c: CanvasRenderingContext2D, a: number, b: number, t: number, anim: number, ang: number): void {
  castShadow(c, 6, 10, 15, 8, 0.38);
  const rec = anim > 0 ? -5 * Math.sin(Math.PI * (anim / 0.32)) : 0;
  c.save(); c.rotate(ang + Math.sin(t * 1.3) * 0.03);
  c.translate(rec, 0);
  c.beginPath(); c.ellipse(-1, 0, 9, 13, 0, 0, Math.PI * 2);
  c.fillStyle = goldGrad(c, -1, 0, 14, "#d8683e", "#6a2410"); c.fill();
  c.save(); c.clip();
  c.strokeStyle = "rgba(40,10,0,0.3)"; c.lineWidth = 1.2;
  for (let k = -12; k <= 12; k += 4) { c.beginPath(); c.moveTo(-10, k); c.lineTo(9, k); c.stroke(); }
  for (let k = -9; k <= 9; k += 4) { c.beginPath(); c.moveTo(k, -13); c.lineTo(k, 13); c.stroke(); }
  c.restore();
  c.strokeStyle = "#e8c860"; c.lineWidth = 0.9;
  for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(-2 + k, sd * 12); c.lineTo(-3 + k * 1.6, sd * (15 + (k % 2) * 1.5)); c.stroke(); }
  const gun = (gy: number): void => {
    const L = 13 + (b >= 1 ? 4 : 0);
    const mg = c.createLinearGradient(0, gy - 2.5, 0, gy + 2.5); mg.addColorStop(0, "#9aa0a8"); mg.addColorStop(0.5, "#3a3e44"); mg.addColorStop(1, "#16181c");
    c.fillStyle = "#5a3a1e"; c.beginPath(); rr(c, 6, gy - 2.2, 5, 4.4, 1.2); c.fill();
    c.fillStyle = mg; c.beginPath(); rr(c, 9, gy - 1.6, L, 3.2, 1); c.fill();
    c.beginPath(); c.arc(11.5, gy, 2.5, 0, Math.PI * 2); c.fill();
    if (b >= 4) { c.fillStyle = "#22262a"; c.fillRect(12, gy - 3.6, 8, 1.6); }
    if (anim > 0) { c.globalAlpha = anim / 0.32; starBurst(c, 9 + L + 3, gy, 5 + (0.32 - anim) * 12, 6, "#fff3a0"); c.globalAlpha = 1; }
  };
  c.strokeStyle = "#a88a5a"; c.lineWidth = 3; c.lineCap = "round";
  c.beginPath(); c.moveTo(0, 5); c.lineTo(8, 1); c.stroke();
  gun(0);
  if (a >= 3) { c.beginPath(); c.moveTo(0, -5); c.lineTo(7, -6); c.stroke(); gun(-7); }
  c.beginPath(); c.ellipse(5.5, 0, 3.6, 4.6, 0, 0, Math.PI * 2); c.fillStyle = "#d8c49a"; c.fill();
  c.beginPath(); c.ellipse(0, 0, 12.5, 11.5, 0, 0, Math.PI * 2);
  c.fillStyle = goldGrad(c, 0, 0, 13, "#f4dc96", "#a8782c"); c.fill();
  c.strokeStyle = "rgba(120,80,20,0.4)"; c.lineWidth = 0.7;
  for (const r2 of [10, 8.2]) { c.beginPath(); c.ellipse(0, 0, r2, r2 * 0.92, 0, 0, Math.PI * 2); c.stroke(); }
  c.beginPath(); c.ellipse(-0.5, 0, 6, 5.4, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, -1, -1, 6.5, "#e8c878", "#8a6020"); c.fill();
  c.strokeStyle = "#8a1e14"; c.lineWidth = 1.3; c.beginPath(); c.ellipse(-0.5, 0, 6, 5.4, 0, 0, Math.PI * 2); c.stroke();
  c.restore();
}

function drawMantisTower(c: CanvasRenderingContext2D, a: number, b: number, t: number, anim: number, ang: number): void {
  castShadow(c, 6, 10, 13, 7, 0.36);
  c.beginPath(); c.arc(0, 4, 9, 0, Math.PI * 2);
  c.fillStyle = goldGrad(c, 0, 4, 10, "#c09458", "#5a3a1a"); c.fill();
  c.strokeStyle = "rgba(60,36,14,0.45)"; c.lineWidth = 0.7;
  for (const r2 of [6.5, 4, 1.8]) { c.beginPath(); c.arc(0.4, 4.2, r2, 0, Math.PI * 2); c.stroke(); }
  c.beginPath(); c.moveTo(0, 4); c.lineTo(6, 8); c.stroke();
  const strike = anim > 0 ? Math.sin(Math.PI * (anim / 0.32)) : 0;
  const sway = Math.sin(t * 2.1) * 0.12 + windAt(t) * 0.05;
  c.save(); c.translate(0, 1); c.rotate(ang + sway * (1 - strike));
  const body: [string, string] = b >= 4 ? ["#e0c8d8", "#8a5a7a"] : b >= 2 ? ["#a8d058", "#3a6a18"] : ["#b4e468", "#3f7a1e"];
  c.strokeStyle = mixHex(body[1], "#000000", 0.2); c.lineWidth = 0.8; c.lineCap = "round";
  for (const sd of [-1, 1]) {
    const st2 = Math.sin(t * 3 + sd) * 0.6;
    c.beginPath(); c.moveTo(-1, sd * 1); c.lineTo(-4 + st2, sd * 6.5); c.lineTo(-7 + st2, sd * 8); c.stroke();
    c.beginPath(); c.moveTo(1, sd * 1); c.lineTo(2 - st2, sd * 6.5); c.lineTo(0 - st2, sd * 8.5); c.stroke();
  }
  c.beginPath(); c.ellipse(-8, 0, 9, 4.2, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, -8, -1, 9, body[0], body[1]); c.fill();
  c.beginPath(); c.ellipse(-7, 0, 8, 3.1, 0, 0, Math.PI * 2); c.fillStyle = "rgba(210,245,170,0.45)"; c.fill();
  c.strokeStyle = "rgba(30,60,10,0.35)"; c.lineWidth = 0.5;
  for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(-13 + k * 3, -3); c.lineTo(-13 + k * 3, 3); c.stroke(); }
  c.strokeStyle = body[1]; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-1, 0); c.lineTo(7, 0); c.stroke();
  c.strokeStyle = body[0]; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-1, 0); c.lineTo(7, 0); c.stroke();
  c.beginPath(); c.moveTo(7.5, -3.4); c.lineTo(12.5, 0); c.lineTo(7.5, 3.4); c.closePath(); c.fillStyle = body[0]; c.fill();
  for (const sd of [-1, 1]) {
    c.beginPath(); c.arc(8.2, sd * 3, 1.6, 0, Math.PI * 2); c.fillStyle = "#d8c870"; c.fill();
    c.beginPath(); c.arc(8.6, sd * 3, 0.5, 0, Math.PI * 2); c.fillStyle = "#1a1008"; c.fill();
  }
  c.strokeStyle = body[1]; c.lineWidth = 1.7; c.lineJoin = "round";
  for (const sd of [-1, 1]) {
    const ex = 9 + strike * 9, tx = 13 + strike * 13;
    c.beginPath(); c.moveTo(5, sd * 1.2); c.lineTo(ex, sd * (4.6 - strike * 2)); c.lineTo(tx, sd * (1.6 - strike * 0.6)); c.stroke();
    c.strokeStyle = mixHex(body[1], "#000000", 0.3); c.lineWidth = 0.6;
    for (let k = 1; k <= 3; k++) { const u = k / 4, sx = ex + (tx - ex) * u, sy = sd * ((4.6 - strike * 2) + ((1.6 - strike * 0.6) - (4.6 - strike * 2)) * u); c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx - 0.6, sy - sd * 1.2); c.stroke(); }
    c.strokeStyle = body[1]; c.lineWidth = 1.7;
  }
  if (anim > 0) {
    c.globalAlpha = anim / 0.32;
    c.strokeStyle = "rgba(220,255,160,0.85)"; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, 22 + a * 1.5, -0.9, 0.9); c.stroke();
    c.globalAlpha = 1;
  }
  c.restore();
}

function drawPredMite(c: CanvasRenderingContext2D, x: number, y: number, h: number, col: string): void {
  c.save(); c.translate(x, y); c.rotate(h);
  c.strokeStyle = "rgba(120,40,10,0.8)"; c.lineWidth = 0.4;
  for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) { const lx = 1.4 - k * 0.9; c.beginPath(); c.moveTo(lx, 0); c.lineTo(lx + (k < 2 ? 0.8 : -0.8), sd * 2.6); c.stroke(); }
  c.beginPath(); c.ellipse(0, 0, 1.9, 1.4, 0, 0, Math.PI * 2); c.fillStyle = col; c.fill();
  c.fillStyle = "rgba(255,240,220,0.6)"; c.beginPath(); c.arc(-0.4, -0.5, 0.45, 0, Math.PI * 2); c.fill();
  c.restore();
}

function drawPredatoryTower(c: CanvasRenderingContext2D, a: number, b: number, t: number): void {
  castShadow(c, 5, 10, 15, 8, 0.34);
  c.fillStyle = "#7a5228"; c.beginPath(); rr(c, -12, 2, 24, 9, 2); c.fill();
  c.beginPath(); rr(c, -12, -11, 24, 17, 3); c.fillStyle = goldGrad(c, -2, -4, 16, "#e0bc86", "#8a6030"); c.fill();
  c.strokeStyle = "rgba(60,36,12,0.55)"; c.lineWidth = 1; c.stroke();
  c.fillStyle = "rgba(255,252,240,0.9)"; c.fillRect(-9, 4, 18, 4.5);
  c.fillStyle = "rgba(60,80,40,0.7)"; for (let k = 0; k < 4; k++) c.fillRect(-7 + k * 4, 5.5, 2.6, 0.7);
  c.fillStyle = "#3a2410";
  for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(-7 + (k % 3) * 7, -7 + Math.floor(k / 3) * 7, 1, 0, Math.PI * 2); c.fill(); }
  if (a >= 2) {
    c.save(); c.translate(14, -4); c.rotate(0.2 + Math.sin(t * 1.4) * 0.06);
    c.beginPath(); rr(c, -3, -5, 6, 10, 1.5); c.fillStyle = goldGrad(c, -1, -2, 7, "#f4ecd8", "#b0a080"); c.fill();
    c.restore();
  }
  const n = 3 + Math.min(3, a);
  const col = b >= 1 ? "#e0502a" : "#e8783a";
  for (let i = 0; i < n; i++) {
    const p = t * (0.8 + i * 0.07) + i * 2.1;
    const x = Math.cos(p) * 8 + Math.sin(p * 1.9 + i) * 2, y = Math.sin(p * 1.2 + i * 1.3) * 5 - 2;
    const dx = -Math.sin(p) * 8 + Math.cos(p * 1.9 + i) * 3.8, dy = Math.cos(p * 1.2 + i * 1.3) * 6;
    drawPredMite(c, x, y, Math.atan2(dy, dx), col);
  }
}

function drawUvTower(c: CanvasRenderingContext2D, a: number, b: number, t: number, anim: number): void {
  castShadow(c, 6, 10, 12, 7, 0.34);
  c.beginPath(); c.ellipse(0, 8, 6, 3.4, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, -1, 7, 7, "#9aa0a8", "#2a2e34"); c.fill();
  const pole = c.createLinearGradient(-2, 0, 2, 0); pole.addColorStop(0, "#c8ccd4"); pole.addColorStop(1, "#4a4e56");
  c.fillStyle = pole; c.fillRect(-1.6, -12, 3.2, 20);
  const pul = 0.75 + 0.25 * Math.sin(t * 6) + (anim > 0 ? 0.35 : 0);
  c.save();
  c.globalCompositeOperation = "lighter";
  const gr = 15 + a * 3;
  const glow = c.createRadialGradient(0, -15, 2, 0, -15, gr);
  glow.addColorStop(0, "rgba(180,150,255," + (0.5 * pul).toFixed(3) + ")"); glow.addColorStop(1, "rgba(120,90,255,0)");
  c.fillStyle = glow; c.fillRect(-gr, -15 - gr, gr * 2, gr * 2);
  c.restore();
  c.beginPath(); rr(c, -10, -21, 20, 9, 3); c.fillStyle = goldGrad(c, -3, -19, 12, "#5a4a8a", "#1a1430"); c.fill();
  const tubes = b >= 3 ? 2 : 1;
  for (let k = 0; k < tubes; k++) {
    const ty = tubes === 2 ? -18.6 + k * 3 : -17.2;
    c.beginPath(); rr(c, -8, ty - 1.4, 16, 2.8, 1.4); c.fillStyle = "rgba(236,228,255," + Math.min(1, 0.7 + pul * 0.3).toFixed(3) + ")"; c.fill();
  }
  if (a >= 2) { c.beginPath(); c.arc(0, -23, 1.4, 0, Math.PI * 2); c.fillStyle = Math.sin(t * 4) > 0 ? "#ff5040" : "#6a1810"; c.fill(); }
}

function drawDusterTower(c: CanvasRenderingContext2D, a: number, b: number, t: number): void {
  castShadow(c, 4, 8, 17, 9, 0.24);
  c.beginPath(); c.ellipse(0, 3, 16, 10, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, -3, 1, 17, "#cdb27c", "#7e6234"); c.fill();
  c.strokeStyle = "rgba(255,255,240,0.55)"; c.lineWidth = 1.6; c.setLineDash([3, 2.5]);
  c.beginPath(); c.ellipse(0, 3, 12, 7.4, 0, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
  if (b >= 1) {
    const drum = (dx: number, dy: number): void => {
      c.beginPath(); c.ellipse(dx, dy, 3.6, 2.4, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, dx - 1, dy - 1, 4, "#e86048", "#7a1a10"); c.fill();
      c.strokeStyle = "rgba(40,10,4,0.6)"; c.lineWidth = 0.6; c.beginPath(); c.ellipse(dx, dy, 2.2, 1.4, 0, 0, Math.PI * 2); c.stroke();
    };
    drum(9, 5); if (a >= 4 || b >= 3) drum(5, 9);
  }
  c.strokeStyle = "#8a8e96"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-7, 2); c.lineTo(-7, -20); c.stroke();
  const base = -0.25 + windAt(t) * 0.25;
  let px = -7, py = -19, w0 = 3.2;
  for (let j = 0; j < 4; j++) {
    const an = base + Math.sin(t * 7 - j * 1.1) * 0.1 * (j + 1);
    const L = 4.4;
    const nx = px + Math.cos(an) * L, ny = py + Math.sin(an) * L;
    const w1 = w0 * 0.82;
    const ox = -Math.sin(an), oy = Math.cos(an);
    c.beginPath();
    c.moveTo(px + ox * w0, py + oy * w0); c.lineTo(nx + ox * w1, ny + oy * w1); c.lineTo(nx - ox * w1, ny - oy * w1); c.lineTo(px - ox * w0, py - oy * w0); c.closePath();
    c.fillStyle = j % 2 ? "#f4f0e8" : "#f07020"; c.fill();
    px = nx; py = ny; w0 = w1;
  }
}

function drawHummingbird(c: CanvasRenderingContext2D, x: number, y: number, h: number, t: number, ruby: boolean): void {
  c.save(); c.translate(x, y); c.rotate(h);
  const wb = 0.5 + 0.5 * Math.sin(t * 110);
  c.fillStyle = "rgba(220,236,240," + (0.22 + 0.2 * wb).toFixed(3) + ")";
  for (const sd of [-1, 1]) { c.beginPath(); c.ellipse(-0.5, sd * 4.4, 2.2, 5.4, sd * (0.45 + wb * 0.45), 0, Math.PI * 2); c.fill(); }
  c.beginPath(); c.moveTo(-4.4, 0); c.lineTo(-8, -1.8); c.lineTo(-8, 1.8); c.closePath(); c.fillStyle = "#1e3a28"; c.fill();
  c.beginPath(); c.ellipse(-0.5, 0, 4.6, 2.3, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, -1, -1, 5, "#7ae0a0", "#145a30"); c.fill();
  c.beginPath(); c.arc(2.6, 0, 1.6, 0, Math.PI * 2); c.fillStyle = ruby ? "#e0204a" : "#eef2e4"; c.fill();
  c.beginPath(); c.arc(3.8, 0, 1.9, 0, Math.PI * 2); c.fillStyle = "#2a7a4a"; c.fill();
  c.fillStyle = "#0c0c0c"; c.beginPath(); c.arc(4.3, -0.9, 0.45, 0, Math.PI * 2); c.fill();
  c.strokeStyle = "#1a1408"; c.lineWidth = 0.7; c.beginPath(); c.moveTo(5.5, 0); c.lineTo(10, 0.3); c.stroke();
  c.restore();
}

function drawHummingbirdTower(c: CanvasRenderingContext2D, a: number, b: number, t: number, anim: number, ang: number): void {
  castShadow(c, 6, 10, 13, 7, 0.34);
  c.strokeStyle = "#2a2a2a"; c.lineWidth = 1.4; c.beginPath(); c.moveTo(0, 9); c.lineTo(0, 2); c.stroke();
  c.beginPath(); c.ellipse(0, 1, 11, 7.6, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, -2, -1, 12, "#ff7080", "#8a1020"); c.fill();
  c.beginPath(); c.ellipse(0, 0, 6, 3.8, 0, 0, Math.PI * 2); c.fillStyle = "rgba(255,150,170,0.75)"; c.fill();
  c.fillStyle = "rgba(255,255,255,0.55)"; c.beginPath(); c.ellipse(-2, -1.2, 2.4, 0.9, -0.3, 0, Math.PI * 2); c.fill();
  for (let k = 0; k < 4; k++) {
    const an = (k / 4) * Math.PI * 2 + 0.4, fx = Math.cos(an) * 8.4, fy = 1 + Math.sin(an) * 5.6;
    for (let p = 0; p < 5; p++) { const pa = p * 1.256; c.beginPath(); c.arc(fx + Math.cos(pa) * 1.1, fy + Math.sin(pa) * 1.1, 0.9, 0, Math.PI * 2); c.fillStyle = "#ffd840"; c.fill(); }
    c.beginPath(); c.arc(fx, fy, 0.6, 0, Math.PI * 2); c.fillStyle = "#c86010"; c.fill();
  }
  const birds = 1 + (a >= 2 ? 1 : 0) + (a >= 3 ? 1 : 0);
  for (let i = 0; i < birds; i++) {
    const home = i * 2.1 + 0.4;
    let x = Math.cos(home) * 14 + Math.sin(t * 1.7 + i) * 1.5;
    let y = Math.sin(home) * 9 - 5 + Math.sin(t * 2.9 + i * 1.3) * 1.2;
    let head = Math.atan2(-y, -x);
    if (anim > 0 && i === 0) {
      const dart = Math.sin(Math.PI * (anim / 0.32)) * 16;
      x += Math.cos(ang) * dart; y += Math.sin(ang) * dart; head = ang;
    }
    drawHummingbird(c, x, y, head, t + i * 0.37, b >= 4);
  }
}

function drawGarlicTower(c: CanvasRenderingContext2D, a: number, b: number, t: number, anim: number): void {
  castShadow(c, 6, 10, 15, 8, 0.38);
  const bulb = (bx: number, by: number, s: number): void => {
    c.beginPath(); c.moveTo(bx, by - s * 1.5); c.quadraticCurveTo(bx + s * 1.3, by - s * 0.2, bx, by + s * 0.9); c.quadraticCurveTo(bx - s * 1.3, by - s * 0.2, bx, by - s * 1.5);
    c.fillStyle = goldGrad(c, bx - s * 0.4, by - s * 0.4, s * 1.5, "#fffaf2", "#d8c0c8"); c.fill();
    c.strokeStyle = "rgba(150,110,120,0.55)"; c.lineWidth = 0.5;
    c.beginPath(); c.moveTo(bx, by - s * 1.3); c.lineTo(bx, by + s * 0.8); c.moveTo(bx - s * 0.5, by - s * 0.6); c.quadraticCurveTo(bx - s * 0.6, by, bx - s * 0.2, by + s * 0.7); c.stroke();
  };
  bulb(-11, 7, 3.2); bulb(11, 8, 2.8); if (b >= 2) bulb(-3, 12, 2.6);
  c.beginPath(); c.ellipse(0, 2, 11, 9, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, -3, -1, 13, "#6a6a66", "#141414"); c.fill();
  c.beginPath(); c.ellipse(0, -3, 9, 3.4, 0, 0, Math.PI * 2); c.fillStyle = "#2a2a28"; c.fill();
  const ch = c.createLinearGradient(-3, 0, 3, 0); ch.addColorStop(0, "#8a8a86"); ch.addColorStop(1, "#262624");
  c.fillStyle = ch; c.fillRect(-2.6, -16, 5.2, 13);
  c.fillStyle = "#1a1a18"; c.fillRect(-3.6, -17.5, 7.2, 2.2);
  const fl = 0.6 + 0.4 * Math.sin(t * 13) * Math.sin(t * 7.3);
  c.save(); c.globalCompositeOperation = "lighter";
  const eg = c.createRadialGradient(0, -17, 0.5, 0, -17, 5);
  eg.addColorStop(0, "rgba(255,170,60," + (0.55 * fl).toFixed(3) + ")"); eg.addColorStop(1, "rgba(255,120,20,0)");
  c.fillStyle = eg; c.fillRect(-5, -22, 10, 10);
  c.restore();
  const N = SETTINGS.hd ? 7 : 4;
  const tint = b >= 1 ? "205,220,165" : "220,215,205";
  for (let j = 0; j < N; j++) {
    const life = ((t * 0.32 + j / N) % 1);
    const rise = life * (28 + a * 4);
    const drift = windAt(t) * life * 10 + Math.sin(t * 0.8 + j * 2) * 2;
    const r = 3 + life * 8 * (1 + a * 0.15);
    c.fillStyle = "rgba(" + tint + "," + ((1 - life) * 0.32 * (anim > 0 ? 1.5 : 1)).toFixed(3) + ")";
    c.beginPath(); c.arc(drift, -18 - rise, r, 0, Math.PI * 2); c.fill();
  }
}

function drawMartinBird(c: CanvasRenderingContext2D, x: number, y: number, h: number, t: number, big: boolean): void {
  c.save(); c.translate(x, y); c.rotate(h); if (big) c.scale(1.2, 1.2);
  const flap = Math.sin(t * 13);
  c.fillStyle = "#2a2450";
  for (const sd of [-1, 1]) {
    c.beginPath(); c.moveTo(1, 0); c.quadraticCurveTo(-2, sd * (5 + flap * 2.5), -7, sd * (6.5 + flap * 1.5)); c.quadraticCurveTo(-3, sd * 1.6, 1, 0); c.fill();
  }
  c.beginPath(); c.moveTo(-3.5, 0); c.lineTo(-8, -2.4); c.lineTo(-6.2, 0); c.lineTo(-8, 2.4); c.closePath(); c.fill();
  c.beginPath(); c.ellipse(0, 0, 4.6, 2.1, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, 1, -1, 5, "#5a50a8", "#1e1840"); c.fill();
  c.beginPath(); c.moveTo(4.4, -0.5); c.lineTo(6.2, 0); c.lineTo(4.4, 0.5); c.fillStyle = "#1a1410"; c.fill();
  c.fillStyle = "#c8c0f0"; c.beginPath(); c.arc(3.2, -0.6, 0.55, 0, Math.PI * 2); c.fill();
  c.restore();
}

/** Purple Martin House: a white multi-room bird house on a pole; martins circle it and dive at flying pests. */
function drawMartinTower(c: CanvasRenderingContext2D, a: number, b: number, t: number, anim: number, ang: number): void {
  castShadow(c, 6, 10, 12, 6, 0.34);
  c.fillStyle = goldGrad(c, -1, 0, 3, "#a8acb4", "#4a4c54"); c.fillRect(-1.5, -10, 3, 20);
  c.beginPath(); c.ellipse(0, 9, 4, 1.6, 0, 0, Math.PI * 2); c.fillStyle = "#3a3c40"; c.fill();
  c.fillStyle = goldGrad(c, -4, -17, 14, "#ffffff", "#b4b8c6"); c.fillRect(-10, -21, 20, 12);
  c.strokeStyle = "rgba(40,40,70,0.5)"; c.lineWidth = 0.8; c.strokeRect(-10, -21, 20, 12);
  c.fillStyle = "#d8dce6"; c.fillRect(-11, -15.6, 22, 1.2);
  c.beginPath(); c.moveTo(-12, -21); c.lineTo(0, -27); c.lineTo(12, -21); c.closePath(); c.fillStyle = goldGrad(c, -3, -25, 10, "#8a6ad0", "#3e2a78"); c.fill(); c.stroke();
  c.fillStyle = "#16121e";
  for (const hx of [-5.5, 0, 5.5]) for (const hy of [-18.2, -12.2]) { c.beginPath(); c.arc(hx, hy, 1.6, 0, Math.PI * 2); c.fill(); }
  if (a >= 2) {
    for (const sd of [-1, 1]) { c.beginPath(); c.ellipse(sd * 13, -6, 3.2, 4, 0, 0, Math.PI * 2); c.fillStyle = goldGrad(c, sd * 12, -7, 4, "#f4eedc", "#b8a878"); c.fill(); c.fillStyle = "#16121e"; c.beginPath(); c.arc(sd * 13, -6, 1.1, 0, Math.PI * 2); c.fill(); }
  }
  const birds = 1 + (a >= 2 ? 1 : 0) + (a >= 3 ? 1 : 0);
  for (let i = 0; i < birds; i++) {
    const ph = t * 1.9 + i * (Math.PI * 2 / birds);
    let x = Math.cos(ph) * 17, y = -24 + Math.sin(ph) * 6;
    let head = ph + Math.PI / 2;
    if (anim > 0 && i === 0) {
      const dive = Math.sin(Math.PI * (anim / 0.32)) * 20;
      x += Math.cos(ang) * dive; y += Math.sin(ang) * dive; head = ang;
    }
    drawMartinBird(c, x, y, head, t + i * 0.41, b >= 4);
  }
}

/** Burdock Burr Sling: a forked-branch sling in a clump of broad burdock leaves, loaded with hooked burrs. */
function drawBurr(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = goldGrad(c, x - r * 0.3, y - r * 0.3, r * 1.3, "#c08a50", "#4a2a12"); c.fill();
  c.strokeStyle = "#5a3616"; c.lineWidth = 0.6;
  for (let k = 0; k < 10; k++) { const a = k * 0.628; c.beginPath(); c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.lineTo(x + Math.cos(a) * (r + 1.8), y + Math.sin(a) * (r + 1.8)); c.stroke(); }
  c.fillStyle = "#b070c0"; c.beginPath(); c.arc(x, y - r * 0.7, r * 0.38, 0, Math.PI * 2); c.fill();
}
function drawBurdockTower(c: CanvasRenderingContext2D, a: number, b: number, t: number, anim: number, ang: number): void {
  castShadow(c, 6, 10, 15, 7, 0.36);
  const w = Math.sin(t * 1.3) * 0.06;
  for (const [lx, la, ls] of [[-8, -0.9, 1], [8, 0.9, 1], [-3, -0.3, 0.8], [4, 0.4, 0.75]] as [number, number, number][]) {
    c.save(); c.translate(lx * 0.4, 7); c.rotate(la + w); c.scale(ls, ls);
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-7, -7, 0, -16); c.quadraticCurveTo(7, -7, 0, 0);
    c.fillStyle = goldGrad(c, -2, -8, 10, "#7aa850", "#2e5a1e"); c.fill();
    c.strokeStyle = "rgba(220,240,190,0.5)"; c.lineWidth = 0.6; c.beginPath(); c.moveTo(0, -1); c.lineTo(0, -14); c.stroke();
    c.restore();
  }
  // forked branch sling
  c.strokeStyle = "#5a3a1c"; c.lineCap = "round"; c.lineWidth = 3;
  c.beginPath(); c.moveTo(0, 8); c.lineTo(0, -6); c.moveTo(0, -6); c.lineTo(-6, -15); c.moveTo(0, -6); c.lineTo(6, -15); c.stroke();
  const pull = anim > 0 ? -Math.sin(Math.PI * (anim / 0.32)) * 5 : 2;
  const px = Math.cos(ang) * pull, py = -13 + Math.sin(ang) * pull;
  c.strokeStyle = "#d8c8a0"; c.lineWidth = 0.9;
  c.beginPath(); c.moveTo(-6, -15); c.lineTo(px, py); c.lineTo(6, -15); c.stroke();
  if (!(anim > 0.16)) drawBurr(c, px, py, 2.6);
  const pile = 2 + (a >= 2 ? 1 : 0) + (b >= 2 ? 1 : 0);
  for (let i = 0; i < pile; i++) drawBurr(c, -9 + i * 5.5, 7.5 - (i % 2) * 2, 2.2);
}

function drawTowerSprite(c: CanvasRenderingContext2D, kind: TowerId, a: number, b: number, t = 0, anim = 0, ang = 0): void {
  if (kind === "ladybug") drawLadybugTower(c, a, b, t, anim, ang);
  else if (kind === "neem") drawNeemTower(c, a, b, t, anim, ang);
  else if (kind === "sticky") drawStickyTower(c, a, b, t, anim);
  else if (kind === "scarecrow") drawScarecrowTower(c, a, b, t, anim, ang);
  else if (kind === "mantis") drawMantisTower(c, a, b, t, anim, ang);
  else if (kind === "predatory") drawPredatoryTower(c, a, b, t);
  else if (kind === "uv") drawUvTower(c, a, b, t, anim);
  else if (kind === "duster") drawDusterTower(c, a, b, t);
  else if (kind === "hummingbird") drawHummingbirdTower(c, a, b, t, anim, ang);
  else if (kind === "garlic") drawGarlicTower(c, a, b, t, anim);
  else if (kind === "martin") drawMartinTower(c, a, b, t, anim, ang);
  else if (kind === "burdock") drawBurdockTower(c, a, b, t, anim, ang);
}

function drawPlane(c: CanvasRenderingContext2D, p: Plane): void {
  if (SETTINGS.hd) { drawPlaneReal(c, p); return; }
  // flyover shadow first
  c.save();
  c.translate(p.x + 8, p.y + 22);
  c.rotate(p.ang);
  c.fillStyle = "rgba(20,12,4,0.35)";
  c.beginPath(); c.ellipse(0, 0, 28, 10, 0, 0, Math.PI * 2); c.fill();
  c.restore();
  c.save();
  c.translate(p.x, p.y);
  c.rotate(p.ang + Math.sin(p.x * 0.025) * 0.05);
  // top-down cartoon biplane
  oval(c, 0, 0, 22, 7, "#f0d24a", 2.4);
  c.beginPath(); rr(c, -6, -16, 12, 32, 3); fillStroke(c, "#e8c040", 2.2);
  c.beginPath(); rr(c, 8, -5, 14, 10, 2); fillStroke(c, "#d43c28", 2);
  disc(c, -16, 0, 5, "#c0d8e8", 2);
  disc(c, 2, 0, 3, "#7ad4f0", 1.5);
  c.fillStyle = "rgba(230,230,230,0.4)";
  c.beginPath(); c.ellipse(24, 0, 1.6, 9 + Math.sin(p.x * 0.9) * 0.8, 0, 0, Math.PI * 2); c.fill();
  c.restore();
}

type FarmAct = "idle" | "talk" | "hat" | "sip" | "mean";
function drawFarmhand(c: CanvasRenderingContext2D, who: "john" | "joe", t: number, act: FarmAct = "idle"): void {
  if (who === "john") { drawJohnWorld(c, t, act); return; }
  if (SETTINGS.hd) { drawJoeWorldReal(c, t, act); return; }
  c.save(); c.scale(1.5, 1.5);
  castShadow(c, 3, 15, 13, 6, 0.4);
  c.translate(0, 14); c.scale(1, 1 + Math.sin(t * 2.0) * 0.014); c.rotate(Math.sin(t * 0.6) * 0.02); c.translate(0, -14);
  oval(c, 0, 6, 11, 9, "#6a8a3a", 2.4);
  disc(c, 0, -2, 8.5, "#e8b888", 2.2);
  const tip = act === "hat" ? -10 - Math.sin(t * 6) * 2 : 0;
  const tilt = act === "hat" ? -0.35 : 0;
  c.save(); c.translate(0, -6 + tip); c.rotate(tilt);
  oval(c, 0, 2, 14, 6, "#d8b04a", 2.3);
  c.beginPath(); rr(c, -6, -5, 12, 7, 2); fillStroke(c, "#c49028", 2);
  c.restore();
  const mad = act === "mean";
  toonEyes(c, 0, -3, 2.4, blinkAt(t, 31), 0, mad ? 0.4 : 0, mad);
  const open = talkOpen(t, act === "talk" || act === "sip");
  toonMouth(c, 0, 3.4, 4.2, act === "sip" ? 0.4 : open, !mad);
  const sip = act === "sip";
  c.save();
  c.translate(sip ? 4 : 10, sip ? -2 : 8);
  c.rotate(sip ? -0.9 : 0.4);
  c.beginPath(); rr(c, -5, -4, 9, 8, 2); fillStroke(c, "#c8d0d6", 1.6);
  c.beginPath(); c.arc(5, 0, 3, -0.8, 0.8); ink(c, 1.6); c.stroke();
  if (sip) {
    c.fillStyle = "#5a3a18"; c.globalAlpha = 0.5;
    c.beginPath(); c.ellipse(0, -6, 3, 2, 0, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
  }
  c.restore();
  c.restore();
}

function goldMetal(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, "#fff4c4");
  g.addColorStop(0.18, "#f0d060");
  g.addColorStop(0.45, "#c49218");
  g.addColorStop(0.72, "#8a6010");
  g.addColorStop(1, "#e8c850");
  return g;
}

function drawGoldChain(c: CanvasRenderingContext2D, cx: number, neckY: number, chestY: number, halfW: number, t = 0, scale = 1): void {
  const s = scale;
  const samples: Array<{ x: number; y: number }> = [];
  const N = 80;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    samples.push({
      x: cx + Math.cos(Math.PI + u * Math.PI) * halfW,
      y: neckY + Math.pow(Math.sin(u * Math.PI), 1.12) * (chestY - neckY),
    });
  }
  const dist = [0];
  for (let i = 1; i <= N; i++) {
    dist.push(dist[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y));
  }
  const len = dist[N];
  // Chunky flattened Cuban links, spaced so each one threads the next
  const ow = 6.2 * s, oh = 3.05 * s, wall = 2.15 * s;
  const spacing = ow * 1.18;
  const n = Math.max(8, Math.round(len / spacing));
  const at = (sLen: number): { x: number; y: number } => {
    const target = Math.max(0, Math.min(len, sLen));
    for (let i = 1; i <= N; i++) {
      if (dist[i] >= target) {
        const u = (target - dist[i - 1]) / Math.max(1e-6, dist[i] - dist[i - 1]);
        return { x: samples[i - 1].x + (samples[i].x - samples[i - 1].x) * u, y: samples[i - 1].y + (samples[i].y - samples[i - 1].y) * u };
      }
    }
    return samples[N];
  };
  const pts: Array<{ x: number; y: number; ang: number }> = [];
  for (let i = 0; i <= n; i++) pts.push({ ...at((i / n) * len), ang: 0 });
  for (let i = 0; i < pts.length; i++) {
    const a = i === 0 ? Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
      : i === pts.length - 1 ? Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x)
      : Math.atan2(pts[i + 1].y - pts[i - 1].y, pts[i + 1].x - pts[i - 1].x);
    pts[i].ang = a;
  }
  const addRR = (x: number, y: number, w: number, h: number, r: number): void => {
    const rad = Math.min(r, w / 2, h / 2);
    c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad);
    c.arcTo(x + w, y + h, x, y + h, rad);
    c.arcTo(x, y + h, x, y, rad);
    c.arcTo(x, y, x + w, y, rad);
    c.closePath();
  };
  const drawLink = (p: { x: number; y: number; ang: number }, i: number, edge: boolean): void => {
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.ang + (edge ? Math.PI / 2 : 0));
    const g = goldMetal(c, -ow, -oh, ow, oh);
    c.fillStyle = g;
    c.beginPath();
    addRR(-ow, -oh, ow * 2, oh * 2, oh * 0.92);
    addRR(-(ow - wall), -(oh - wall * 0.82), (ow - wall) * 2, (oh - wall * 0.82) * 2, Math.max(0.4 * s, (oh - wall * 0.82) * 0.85));
    c.fill("evenodd");
    c.strokeStyle = "rgba(55,32,4,0.8)"; c.lineWidth = 0.55 * s;
    c.beginPath(); addRR(-ow, -oh, ow * 2, oh * 2, oh * 0.92); c.stroke();
    const ix = ow - wall, iy = oh - wall * 0.82;
    c.strokeStyle = "rgba(35,20,4,0.75)"; c.lineWidth = 0.65 * s;
    c.beginPath(); addRR(-ix, -iy, ix * 2, iy * 2, Math.max(0.4 * s, iy * 0.85)); c.stroke();
    // rim shine along the gold, not a spherical pearl
    c.strokeStyle = `rgba(255,248,214,${0.5 + Math.sin(t * 2.2 + i) * 0.2})`;
    c.lineWidth = 0.75 * s; c.lineCap = "round";
    c.beginPath(); c.ellipse(0, 0, ow * 0.68, oh * 0.48, 0, -2.35, -0.55); c.stroke();
    c.restore();
  };
  for (let i = 0; i < pts.length; i += 2) drawLink(pts[i], i, false);
  for (let i = 1; i < pts.length; i += 2) drawLink(pts[i], i, true);
}

function drawJohnShades(c: CanvasRenderingContext2D, cx: number, cy: number, t: number, scale = 1): void {
  const s = scale;
  const glint = 0.5 + 0.35 * Math.sin(t * 1.7);
  // temples back to the ears
  const gold = goldMetal(c, cx - 28 * s, cy, cx + 28 * s, cy);
  c.strokeStyle = gold; c.lineWidth = 1.35 * s; c.lineCap = "round";
  c.beginPath(); c.moveTo(cx - 15 * s, cy - 1.5 * s); c.quadraticCurveTo(cx - 22 * s, cy - 2 * s, cx - 28 * s, cy - 0.5 * s); c.stroke();
  c.beginPath(); c.moveTo(cx + 15 * s, cy - 1.5 * s); c.quadraticCurveTo(cx + 22 * s, cy - 2 * s, cx + 28 * s, cy - 0.5 * s); c.stroke();
  const lens = (lx: number, flip: number): void => {
    c.save();
    c.translate(lx, cy);
    c.scale(flip, 1);
    c.beginPath();
    c.moveTo(-6.2 * s, -5.2 * s);
    c.quadraticCurveTo(2 * s, -7.2 * s, 8.4 * s, -3.2 * s);
    c.quadraticCurveTo(10.2 * s, 1.5 * s, 6.2 * s, 7.2 * s);
    c.quadraticCurveTo(0.5 * s, 9.4 * s, -5.4 * s, 5.2 * s);
    c.quadraticCurveTo(-8.6 * s, 0.6 * s, -6.2 * s, -5.2 * s);
    // dark tint — eyes underneath stay faintly visible (~25%)
    const lg = c.createLinearGradient(-6 * s, -6 * s, 6 * s, 8 * s);
    lg.addColorStop(0, "rgba(36,28,24,0.72)");
    lg.addColorStop(0.28, "rgba(8,6,6,0.78)");
    lg.addColorStop(0.65, "rgba(16,14,14,0.74)");
    lg.addColorStop(1, "rgba(4,4,6,0.82)");
    c.fillStyle = lg; c.fill();
    c.strokeStyle = goldMetal(c, -8 * s, -7 * s, 8 * s, 8 * s);
    c.lineWidth = 1.85 * s; c.lineJoin = "round"; c.stroke();
    // glossy reflection on top of the tint
    c.fillStyle = `rgba(230,240,255,${0.16 + glint * 0.12})`;
    c.beginPath(); c.ellipse(-0.6 * s, -2.1 * s, 4.2 * s, 1.7 * s, -0.55, 0, Math.PI * 2); c.fill();
    c.fillStyle = `rgba(255,252,240,${0.45 + glint * 0.4})`;
    c.beginPath(); c.ellipse(-2.0 * s, -2.6 * s, 1.35 * s, 0.6 * s, -0.5, 0, Math.PI * 2); c.fill();
    c.restore();
  };
  lens(cx - 9.2 * s, -1);
  lens(cx + 9.2 * s, 1);
  // gold top bar + double bridge
  c.fillStyle = goldMetal(c, cx - 6 * s, cy - 6 * s, cx + 6 * s, cy);
  c.beginPath(); rr(c, cx - 5.6 * s, cy - 6.1 * s, 11.2 * s, 2.0 * s, 0.7 * s); c.fill();
  c.strokeStyle = goldMetal(c, cx - 2 * s, cy - 4 * s, cx + 2 * s, cy);
  c.lineWidth = 1.05 * s;
  c.beginPath(); c.moveTo(cx - 2.4 * s, cy - 2.8 * s); c.lineTo(cx + 2.4 * s, cy - 2.8 * s); c.stroke();
  c.beginPath(); c.moveTo(cx - 2.2 * s, cy - 1.3 * s); c.lineTo(cx + 2.2 * s, cy - 1.3 * s); c.stroke();
}

function drawJohnBrows(c: CanvasRenderingContext2D, cx: number, cy: number): void {
  const brows: Array<{ x: number; flip: number }> = [{ x: cx - 11.5, flip: -1 }, { x: cx + 11.5, flip: 1 }];
  for (const e of brows) {
    c.strokeStyle = "#2a1c12"; c.lineWidth = 2.1; c.lineCap = "round";
    c.beginPath();
    c.moveTo(e.x + e.flip * 8.5, cy - 8.2);
    c.quadraticCurveTo(e.x, cy - 10.2, e.x - e.flip * 7.5, cy - 6.4);
    c.stroke();
  }
}

function drawCigar(c: CanvasRenderingContext2D, x: number, y: number, ang: number, t: number, scale = 1, smoke = true): void {
  c.save();
  c.translate(x, y);
  c.rotate(ang);
  c.scale(scale, scale);
  // wrapper
  const body = c.createLinearGradient(0, -3, 0, 3);
  body.addColorStop(0, "#c49a62");
  body.addColorStop(0.4, "#8a5a28");
  body.addColorStop(1, "#4a2e14");
  c.fillStyle = body;
  rr(c, -2, -2.1, 22, 4.2, 1.2); c.fill();
  // band
  c.fillStyle = "#7a1c18";
  c.fillRect(4, -2.2, 2.2, 4.4);
  c.fillStyle = "#d8b850";
  c.fillRect(4.5, -2.2, 0.5, 4.4);
  // ash
  c.fillStyle = "#c8c0b4";
  rr(c, 17.5, -1.7, 3.2, 3.4, 0.8); c.fill();
  // glowing tip
  const pulse = 0.65 + 0.35 * Math.sin(t * 5.2);
  const ember = c.createRadialGradient(21.2, 0, 0.2, 21.2, 0, 3.4);
  ember.addColorStop(0, `rgba(255,240,180,${0.95 * pulse})`);
  ember.addColorStop(0.35, `rgba(255,110,30,${0.9 * pulse})`);
  ember.addColorStop(0.7, `rgba(180,30,0,${0.55 * pulse})`);
  ember.addColorStop(1, "rgba(80,10,0,0)");
  c.fillStyle = ember;
  c.beginPath(); c.arc(21.2, 0, 3.4, 0, Math.PI * 2); c.fill();
  c.restore();
  if (smoke) {
    const tipX = x + Math.cos(ang) * 21 * scale;
    const tipY = y + Math.sin(ang) * 21 * scale;
    drawCigarSmoke(c, tipX, tipY, t, scale);
  }
}

function drawCigarSmoke(c: CanvasRenderingContext2D, x: number, y: number, t: number, scale = 1): void {
  for (let i = 0; i < 5; i++) {
    const phase = (t * 0.55 + i * 0.37) % 1.6;
    const rise = phase * 22 * scale;
    const drift = Math.sin(t * 1.1 + i * 1.7) * 5 * scale;
    const w = (2.2 + phase * 5.5) * scale;
    const a = Math.max(0, 0.42 * (1 - phase / 1.55));
    c.fillStyle = `rgba(220,216,210,${a})`;
    c.beginPath();
    c.ellipse(x + drift, y - 2 * scale - rise, w, w * 1.35, drift * 0.08, 0, Math.PI * 2);
    c.fill();
  }
}

function drawJohnStubble(c: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  c.save();
  c.beginPath(); c.ellipse(cx, cy + ry * 0.22, rx * 0.96, ry * 0.78, 0, 0, Math.PI * 2); c.clip();
  for (let i = 0; i < 90; i++) {
    const u = ((i * 97) % 1000) / 1000;
    const v = ((i * 53) % 1000) / 1000;
    const x = cx + (u - 0.5) * rx * 2;
    const y = cy + 4 + v * ry * 0.85;
    const dy = (y - cy) / ry;
    if (dy < 0.08 && Math.abs(x - cx) < rx * 0.3) continue;
    const shade = 0.12 + (i % 5) * 0.05;
    c.fillStyle = `rgba(42,26,16,${shade})`;
    c.fillRect(x, y, i % 4 === 0 ? 1.1 : 0.7, i % 3 === 0 ? 1.1 : 0.6);
  }
  c.restore();
}

function drawJohnEyes(c: CanvasRenderingContext2D, cx: number, cy: number, blink: boolean): void {
  const eyes: Array<{ x: number; flip: number }> = [{ x: cx - 11.5, flip: -1 }, { x: cx + 11.5, flip: 1 }];
  for (const e of eyes) {
    // brow — heavy, serious
    c.strokeStyle = "#2a1c12"; c.lineWidth = 2.1; c.lineCap = "round";
    c.beginPath();
    c.moveTo(e.x + e.flip * 8.5, cy - 8.2);
    c.quadraticCurveTo(e.x, cy - 10.2, e.x - e.flip * 7.5, cy - 6.4);
    c.stroke();
    // socket
    const sock = c.createRadialGradient(e.x, cy, 1, e.x, cy + 1, 9);
    sock.addColorStop(0, "rgba(90,50,32,0.05)");
    sock.addColorStop(1, "rgba(60,32,18,0.28)");
    c.fillStyle = sock;
    c.beginPath(); c.ellipse(e.x, cy, 8.4, 5.2, 0, 0, Math.PI * 2); c.fill();
    if (blink) {
      c.strokeStyle = "#3a2418"; c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(e.x - 6.5, cy + 0.4);
      c.quadraticCurveTo(e.x, cy + 1.6, e.x + 6.5, cy + 0.4);
      c.stroke();
      c.strokeStyle = "#1a1008"; c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(e.x - 6.5, cy - 0.6);
      c.quadraticCurveTo(e.x, cy - 1.4, e.x + 6.5, cy - 0.6);
      c.stroke();
      continue;
    }
    // narrow aperture
    c.save();
    c.beginPath(); c.ellipse(e.x, cy, 6.6, 2.55, 0, 0, Math.PI * 2); c.clip();
    c.fillStyle = "#d8c8b4";
    c.fillRect(e.x - 7, cy - 4, 14, 8);
    // steel iris
    const iris = c.createRadialGradient(e.x + 0.4, cy, 0.4, e.x, cy, 3.1);
    iris.addColorStop(0, "#c8d0d4");
    iris.addColorStop(0.35, "#6a7c88");
    iris.addColorStop(0.75, "#3a4a54");
    iris.addColorStop(1, "#1a2428");
    c.fillStyle = iris;
    c.beginPath(); c.arc(e.x + 0.3, cy + 0.15, 3.05, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#0c0e10";
    c.beginPath(); c.arc(e.x + 0.4, cy + 0.15, 1.25, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,0.7)";
    c.beginPath(); c.arc(e.x - 0.7, cy - 0.6, 0.7, 0, Math.PI * 2); c.fill();
    c.restore();
    // heavy lids
    c.strokeStyle = "rgba(32,18,10,0.85)"; c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(e.x - 6.8, cy - 1.1);
    c.quadraticCurveTo(e.x, cy - 3.15, e.x + 6.8, cy - 1.1);
    c.stroke();
    c.strokeStyle = "rgba(50,28,16,0.55)"; c.lineWidth = 1;
    c.beginPath();
    c.moveTo(e.x - 6.4, cy + 1.9);
    c.quadraticCurveTo(e.x, cy + 3.0, e.x + 6.4, cy + 1.9);
    c.stroke();
  }
}

function drawJohnPortrait(c: CanvasRenderingContext2D, w: number, h: number, t = 0, talk = false, hatTip = false): void {
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#2a2218");
  bg.addColorStop(0.45, "#3a2a1c");
  bg.addColorStop(1, "#1a120c");
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  // soft barn light
  const glow = c.createRadialGradient(w * 0.35, h * 0.2, 4, w * 0.45, h * 0.45, w * 0.7);
  glow.addColorStop(0, "rgba(180,130,60,0.16)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = glow; c.fillRect(0, 0, w, h);

  const s = Math.min(w / 132, h / 148);
  c.save();
  c.translate(w / 2, h * 0.58);
  c.scale(s, s);

  const talkAmt = talk ? (0.25 + 0.75 * Math.abs(Math.sin(t * 7.2))) : 0;
  const jaw = talkAmt * 2.2;
  const blink = blinkAt(t, 40);

  // ——— duster / denim ———
  const coat = c.createLinearGradient(-70, 10, 70, 80);
  coat.addColorStop(0, "#4a3a2c");
  coat.addColorStop(0.45, "#2c2218");
  coat.addColorStop(1, "#1a140e");
  c.fillStyle = coat;
  c.beginPath();
  c.moveTo(-72, 86); c.lineTo(-64, 22); c.quadraticCurveTo(-20, 10, 0, 16);
  c.quadraticCurveTo(20, 10, 64, 22); c.lineTo(72, 86); c.closePath();
  c.fill();
  c.strokeStyle = "rgba(10,8,6,0.7)"; c.lineWidth = 1.4; c.stroke();
  // lapels
  c.fillStyle = "#3a2c20";
  c.beginPath(); c.moveTo(-8, 18); c.lineTo(-28, 18); c.lineTo(-18, 48); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(8, 18); c.lineTo(28, 18); c.lineTo(18, 48); c.closePath(); c.fill();
  // denim shirt placket
  const denim = c.createLinearGradient(-10, 20, 10, 70);
  denim.addColorStop(0, "#4a6490");
  denim.addColorStop(1, "#2a3c5c");
  c.fillStyle = denim;
  c.beginPath(); c.moveTo(-11, 28); c.lineTo(11, 28); c.lineTo(10, 86); c.lineTo(-10, 86); c.closePath(); c.fill();
  c.strokeStyle = "rgba(200,210,230,0.2)"; c.lineWidth = 0.7;
  c.beginPath(); c.moveTo(0, 30); c.lineTo(0, 86); c.stroke();
  // snaps
  c.fillStyle = "#c8b060";
  for (const sy of [38, 52, 66]) { c.beginPath(); c.arc(0, sy, 1.3, 0, Math.PI * 2); c.fill(); }

  // bandana
  const band = c.createLinearGradient(-20, 14, 20, 36);
  band.addColorStop(0, "#8a2020");
  band.addColorStop(0.5, "#5a1010");
  band.addColorStop(1, "#3a0c0c");
  c.fillStyle = band;
  c.beginPath();
  c.moveTo(-22, 20); c.quadraticCurveTo(0, 32, 22, 20); c.quadraticCurveTo(0, 14, -22, 20);
  c.fill();
  c.beginPath(); c.moveTo(10, 26); c.lineTo(22, 42); c.lineTo(4, 32); c.closePath(); c.fill();

  // neck
  const neck = c.createLinearGradient(-10, 8, 10, 26);
  neck.addColorStop(0, "#c49870");
  neck.addColorStop(0.5, "#a07048");
  neck.addColorStop(1, "#7a4c30");
  c.fillStyle = neck;
  c.beginPath(); c.ellipse(0, 16, 11, 9, 0, 0, Math.PI * 2); c.fill();

  drawGoldChain(c, 0, 24, 56, 18, t, 1);

  // ——— head ———
  // ears (behind jaw slightly)
  const ear = c.createLinearGradient(0, -8, 0, 8);
  ear.addColorStop(0, "#c49268");
  ear.addColorStop(1, "#8a5a38");
  c.fillStyle = ear;
  c.beginPath(); c.ellipse(-29, -2, 5.2, 8.2, -0.15, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(29, -2, 5.2, 8.2, 0.15, 0, Math.PI * 2); c.fill();

  const face = c.createRadialGradient(-8, -18, 6, 0, 0, 38);
  face.addColorStop(0, "#f0c49a");
  face.addColorStop(0.35, "#d4a070");
  face.addColorStop(0.72, "#b07a50");
  face.addColorStop(1, "#8a5a38");
  c.fillStyle = face;
  c.beginPath(); c.ellipse(0, -4 + jaw * 0.15, 28, 34 + jaw * 0.2, 0, 0, Math.PI * 2); c.fill();
  // cheek hollows
  c.fillStyle = "rgba(90,48,28,0.22)";
  c.beginPath(); c.ellipse(-18, 2, 8, 10, 0.2, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(18, 2, 8, 10, -0.2, 0, Math.PI * 2); c.fill();
  // under-hat shadow
  c.fillStyle = "rgba(40,22,12,0.12)";
  c.beginPath(); c.ellipse(0, -30, 22, 7, 0, 0, Math.PI * 2); c.fill();

  // nose — lean, straight, weathered
  c.fillStyle = "#b88860";
  c.beginPath();
  c.moveTo(-2.2, -16); c.lineTo(-3.6, 2); c.quadraticCurveTo(0, 6, 3.6, 2); c.lineTo(2.2, -16);
  c.closePath(); c.fill();
  c.fillStyle = "rgba(255,220,190,0.28)";
  c.beginPath(); c.moveTo(-0.6, -14); c.lineTo(-1.2, 1); c.lineTo(0.8, 1); c.lineTo(0.8, -14); c.fill();
  c.fillStyle = "rgba(80,40,24,0.35)";
  c.beginPath(); c.ellipse(-3.2, 2.4, 1.5, 1.1, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(3.2, 2.4, 1.5, 1.1, 0, 0, Math.PI * 2); c.fill();

  drawJohnStubble(c, 0, 2, 26, 26);
  // eyes first, then dark aviators so the irises show faintly through the tint
  drawJohnEyes(c, 0, -12, false);
  drawJohnShades(c, 0, -12, t, 1);

  // short weathered mustache
  c.fillStyle = "rgba(42,28,16,0.85)";
  c.beginPath(); c.ellipse(-6.5, 8.2, 7.2, 2.4, -0.15, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(6.5, 8.2, 7.2, 2.4, 0.15, 0, Math.PI * 2); c.fill();

  // mouth pinched on a cigar in the viewer's-right corner; left side may open to talk
  const my = 13.45 + jaw * 0.25;
  const open = talkAmt * 1.55;
  const cigarAng = 0.22 + (talkAmt * 0.02) + (hatTip ? -0.03 : 0);
  const lipX = 5.55, lipY = my;
  const cigarX = lipX + Math.cos(cigarAng) * 1.85;
  const cigarY = lipY + Math.sin(cigarAng) * 1.85;
  c.fillStyle = "#3a1814";
  c.beginPath();
  c.moveTo(-9.2, my);
  c.quadraticCurveTo(-3.2, my - 0.2 - open, 1.6, my - 0.05);
  c.quadraticCurveTo(4.0, my + 0.05, lipX, lipY);
  c.quadraticCurveTo(4.0, my + 0.7 + open, 1.2, my + 0.55 + open * 1.15);
  c.quadraticCurveTo(-3.6, my + 0.7 + open * 1.55, -9.2, my);
  c.closePath();
  c.fill();
  c.strokeStyle = "#5a3020"; c.lineWidth = 1.15; c.lineCap = "round"; c.stroke();
  drawCigar(c, cigarX, cigarY, cigarAng, t, 1, true);
  // lips wrapping the butt so the cigar is clenched, not floating
  const lip = "#c08a64";
  c.fillStyle = lip;
  c.beginPath(); c.ellipse(lipX - 0.2, lipY - 1.05, 2.7, 1.25, 0.18, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#a07050";
  c.beginPath(); c.ellipse(lipX - 0.1, lipY + 1.15, 2.35, 1.05, -0.12, 0, Math.PI * 2); c.fill();
  c.strokeStyle = "rgba(80,42,28,0.55)"; c.lineWidth = 0.8;
  c.beginPath();
  c.moveTo(lipX - 2.4, lipY - 0.15);
  c.quadraticCurveTo(lipX, lipY + 0.35, lipX + 1.7, lipY + 0.05);
  c.stroke();

  // ——— weathered Stetson ———
  const tipY = hatTip ? -6 - Math.sin(t * 3.2) * 1.2 : 0;
  const tipR = hatTip ? -0.11 : 0;
  c.save();
  c.translate(0, -48 + tipY);
  c.rotate(tipR);
  // brim (wide, sides lifted)
  const brim = c.createLinearGradient(0, -4, 0, 16);
  brim.addColorStop(0, "#6a5030");
  brim.addColorStop(0.45, "#3a2814");
  brim.addColorStop(1, "#1e140a");
  c.fillStyle = brim;
  c.beginPath(); c.ellipse(0, 8, 58, 13, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = "rgba(12,8,4,0.7)"; c.lineWidth = 1.2; c.stroke();
  // brim underside shadow
  c.fillStyle = "rgba(20,12,6,0.35)";
  c.beginPath(); c.ellipse(0, 10, 52, 8, 0, 0, Math.PI); c.fill();
  // crown
  const crown = c.createLinearGradient(-20, -28, 24, 8);
  crown.addColorStop(0, "#5a4228");
  crown.addColorStop(0.4, "#3a2816");
  crown.addColorStop(1, "#1c120a");
  c.fillStyle = crown;
  c.beginPath();
  c.moveTo(-22, 4);
  c.quadraticCurveTo(-24, -22, -8, -28);
  c.lineTo(8, -28);
  c.quadraticCurveTo(24, -22, 22, 4);
  c.closePath(); c.fill();
  c.strokeStyle = "rgba(12,8,4,0.55)"; c.lineWidth = 1; c.stroke();
  // cattleman crease
  c.strokeStyle = "rgba(20,12,6,0.55)"; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(0, -27); c.quadraticCurveTo(0, -8, 0, 2); c.stroke();
  c.strokeStyle = "rgba(200,170,110,0.12)"; c.lineWidth = 1;
  c.beginPath(); c.moveTo(-12, -20); c.lineTo(-10, 2); c.stroke();
  // hat band
  c.fillStyle = "#2a1a0c";
  c.beginPath(); rr(c, -21, 0, 42, 6, 1); c.fill();
  c.fillStyle = goldMetal(c, -8, 0, 8, 6);
  c.beginPath(); rr(c, -5, 0.6, 10, 4.6, 0.8); c.fill();
  c.fillStyle = "rgba(255,245,200,0.55)";
  c.fillRect(-3.5, 1.2, 2, 3.2);
  c.restore();

  c.restore();
}

function drawJohnWorld(c: CanvasRenderingContext2D, t: number, act: FarmAct = "idle"): void {
  const bob = Math.sin(t * 1.5) * 0.45;
  const tip = act === "hat" ? -3.2 - Math.sin(t * 3) * 0.6 : 0;
  const tipR = act === "hat" ? -0.1 : 0;
  c.save();
  c.translate(0, bob);
  c.scale(1.22, 1.22);
  castShadow(c, 3, 17, 12, 5, 0.44);
  const breath = 1 + Math.sin(t * 1.9) * 0.012;
  c.translate(0, 16); c.scale(1 + Math.sin(t * 0.7) * 0.004, breath); c.rotate(Math.sin(t * 0.45) * 0.015); c.translate(0, -16);
  // boots
  const boot = c.createLinearGradient(0, 10, 0, 18);
  boot.addColorStop(0, "#4a2e18"); boot.addColorStop(1, "#1a1008");
  c.fillStyle = boot;
  c.beginPath(); c.ellipse(-4.2, 15.2, 3.4, 2.1, -0.2, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(4.2, 15.2, 3.4, 2.1, 0.2, 0, Math.PI * 2); c.fill();
  // jeans
  c.fillStyle = "#2a3c58";
  c.beginPath(); c.moveTo(-5, 7); c.lineTo(-4.5, 14); c.lineTo(-1.2, 14); c.lineTo(-1.5, 7); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(5, 7); c.lineTo(4.5, 14); c.lineTo(1.2, 14); c.lineTo(1.5, 7); c.closePath(); c.fill();
  // duster
  const coat = c.createLinearGradient(-10, -2, 10, 12);
  coat.addColorStop(0, "#4a3a28"); coat.addColorStop(1, "#24180e");
  c.fillStyle = coat;
  c.beginPath();
  c.moveTo(-9.5, 11); c.lineTo(-8, -1); c.quadraticCurveTo(0, -3, 8, -1); c.lineTo(9.5, 11);
  c.quadraticCurveTo(0, 13, -9.5, 11);
  c.closePath(); c.fill();
  c.strokeStyle = "rgba(10,8,4,0.55)"; c.lineWidth = 0.8; c.stroke();
  // denim placket
  c.fillStyle = "#3a5078";
  c.fillRect(-2, 1, 4, 8);
  // bandana
  c.fillStyle = "#6a1414";
  c.beginPath(); c.ellipse(0, 0.2, 5.2, 2.4, 0, 0, Math.PI * 2); c.fill();
  // cuban gold chain hanging lower on the chest
  drawGoldChain(c, 0, 1.8, 8.8, 5.4, t, 0.42);
  // head
  const face = c.createRadialGradient(-1.5, -8, 1, 0, -6, 8);
  face.addColorStop(0, "#d4a478"); face.addColorStop(1, "#8a5a38");
  c.fillStyle = face;
  c.beginPath(); c.ellipse(0, -6.2, 6.2, 7.2, 0, 0, Math.PI * 2); c.fill();
  // stubble hint
  c.fillStyle = "rgba(40,24,14,0.4)";
  c.beginPath(); c.ellipse(0, -3.2, 5, 3.4, 0, 0, Math.PI * 2); c.fill();
  // faint eyes, then dark gold-rimmed sunglasses (eyes show through the tint)
  c.fillStyle = "#d8c8b4";
  c.beginPath(); c.ellipse(-2.4, -7.15, 1.55, 1.05, -0.15, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(2.4, -7.15, 1.55, 1.05, 0.15, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#3a4a54";
  c.beginPath(); c.arc(-2.3, -7.1, 0.7, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(2.5, -7.1, 0.7, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#0c0e10";
  c.beginPath(); c.arc(-2.25, -7.1, 0.35, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(2.55, -7.1, 0.35, 0, Math.PI * 2); c.fill();
  c.fillStyle = "rgba(10,8,8,0.75)";
  c.beginPath(); c.ellipse(-2.4, -7.15, 2.15, 1.55, -0.15, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(2.4, -7.15, 2.15, 1.55, 0.15, 0, Math.PI * 2); c.fill();
  c.strokeStyle = goldMetal(c, -5, -8, 5, -6); c.lineWidth = 0.85;
  c.beginPath(); c.ellipse(-2.4, -7.15, 2.15, 1.55, -0.15, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.ellipse(2.4, -7.15, 2.15, 1.55, 0.15, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.moveTo(-0.4, -7.6); c.lineTo(0.4, -7.6); c.stroke();
  c.fillStyle = "rgba(255,252,240,0.65)";
  c.beginPath(); c.ellipse(-3.0, -7.5, 0.55, 0.3, -0.4, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(1.8, -7.5, 0.55, 0.3, -0.4, 0, Math.PI * 2); c.fill();
  // thin mouth, pinched at the cigar corner
  c.strokeStyle = "#5a3020"; c.lineWidth = 0.8;
  c.beginPath(); c.moveTo(-2, -3.1); c.lineTo(1.15, -3.02); c.stroke();
  // cigar clenched in the corner, butt overlapping the lip
  drawCigar(c, 1.55, -3.02, 0.32, t, 0.38, true);
  c.strokeStyle = "rgba(120,70,45,0.8)"; c.lineWidth = 0.7;
  c.beginPath(); c.moveTo(0.7, -3.25); c.quadraticCurveTo(1.3, -2.7, 1.9, -3.0); c.stroke();
  // Stetson
  c.save();
  c.translate(0, -12.6 + tip);
  c.rotate(tipR);
  c.fillStyle = "#2e2012";
  c.beginPath(); c.ellipse(0, 2.0, 11.2, 2.8, 0, 0, Math.PI * 2); c.fill();
  const crown = c.createLinearGradient(-4, -6, 5, 3);
  crown.addColorStop(0, "#5a4030"); crown.addColorStop(1, "#24160c");
  c.fillStyle = crown;
  c.beginPath();
  c.moveTo(-5.4, 2); c.quadraticCurveTo(-5.8, -5.2, 0, -6.2); c.quadraticCurveTo(5.8, -5.2, 5.4, 2);
  c.closePath(); c.fill();
  c.fillStyle = "#1a1008";
  c.fillRect(-5.2, 0.6, 10.4, 1.5);
  c.fillStyle = goldMetal(c, -2, 0.6, 2, 2);
  c.fillRect(-1.6, 0.7, 3.2, 1.3);
  c.restore();
  c.restore();
}

function portraitBg(c: CanvasRenderingContext2D, w: number, h: number, mean = false): void {
  const g = c.createLinearGradient(0, 0, 0, h);
  if (mean) { g.addColorStop(0, "#4a2030"); g.addColorStop(1, "#1a0c10"); }
  else { g.addColorStop(0, "#5a9a48"); g.addColorStop(1, "#c4a060"); }
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}

function drawJoePortrait(c: CanvasRenderingContext2D, w: number, h: number, mean = false, t = 0, talk = false, sip = false): void {
  portraitBg(c, w, h, mean);
  const cx = w * 0.5, cy = h * 0.58;
  c.beginPath(); rr(c, cx - 58, cy + 28, 116, 70, 16); fillStroke(c, mean ? "#4a3020" : "#6a8a3a", 3);
  oval(c, cx, cy + 16, 16, 12, "#e8b888", 2);
  disc(c, cx, cy - 4, 36, "#e8b888", 3);
  disc(c, cx - 34, cy + 2, 8, "#e8b888", 2);
  disc(c, cx + 34, cy + 2, 8, "#e8b888", 2);
  c.save(); c.translate(cx, cy - 32);
  oval(c, 0, 12, 60, 14, "#d8b04a", 3);
  c.beginPath(); rr(c, -26, -18, 52, 28, 8); fillStroke(c, "#c49028", 3);
  // straw lines
  ink(c, 1.2); c.strokeStyle = "#8a6010";
  for (let i = -18; i <= 18; i += 6) { c.beginPath(); c.moveTo(i, -14); c.lineTo(i, 8); c.stroke(); }
  c.restore();
  toonEyes(c, cx, cy - 8, 9.5, blinkAt(t, 41), 0, mean ? 0.45 : 0.1, mean);
  toonMouth(c, cx, cy + 16, 18, sip ? 0.55 : talkOpen(t, talk), !mean);
  // tin cup
  c.save();
  const cupX = sip ? cx + 16 : cx + 52, cupY = sip ? cy + 8 : cy + 42;
  c.translate(cupX, cupY); c.rotate(sip ? -0.9 : 0.15);
  c.beginPath(); rr(c, -14, -12, 28, 26, 5); fillStroke(c, "#c8d0d6", 2.4);
  c.beginPath(); rr(c, -10, -8, 20, 10, 3); fillStroke(c, "#5a3a18", 1.6);
  c.beginPath(); c.arc(14, 0, 8, -1, 1); ink(c, 2.4); c.stroke();
  if (sip) {
    c.fillStyle = "rgba(90,50,20,0.4)";
    c.beginPath(); c.ellipse(-2, -16, 8, 5, 0, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

function drawClouds(c: CanvasRenderingContext2D, t: number): void {
  if (SETTINGS.hd) { drawCloudsReal(c, t); return; }
  const clouds = [
    { x: 80, y: 40, s: 1, v: 8 },
    { x: 420, y: 22, s: 1.3, v: 5 },
    { x: 760, y: 50, s: 0.9, v: 7 },
  ];
  c.fillStyle = "rgba(244,240,224,0.5)";
  for (const cl of clouds) {
    const x = ((cl.x + t * cl.v) % (WW + 160)) - 80;
    c.beginPath(); c.ellipse(x, cl.y, 36 * cl.s, 14 * cl.s, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(x + 22 * cl.s, cl.y + 2, 24 * cl.s, 12 * cl.s, 0, 0, Math.PI * 2); c.fill();
  }
}

function drawWindmillBlades(c: CanvasRenderingContext2D, t: number): void {
  if (SETTINGS.hd) { drawWindmillBladesReal(c, t); return; }
  c.save(); c.translate(522, 74); c.rotate(t * 1.2);
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(6, 4); c.lineTo(6, 28); c.lineTo(-6, 28); c.lineTo(-6, 4); c.closePath();
    fillStroke(c, i % 2 ? "#f0e8d0" : "#d0b070", 2);
  }
  disc(c, 0, 0, 5, "#e8c050", 2);
  c.restore();
}

function drawPondShimmer(c: CanvasRenderingContext2D, t: number): void {
  if (SETTINGS.hd) { drawPondShimmerReal(c, t); return; }
  c.globalAlpha = 0.35 + Math.sin(t * 2) * 0.12;
  oval(c, POND.x - 8 + Math.sin(t) * 3, POND.y - 6, 16, 6, "#c8f4ff", 0);
  c.globalAlpha = 0.25;
  oval(c, POND.x + 10, POND.y + 4 + Math.cos(t * 1.3) * 2, 10, 4, "#e8ffff", 0);
  c.globalAlpha = 1;
}

function drawBetrayalSwarm(c: CanvasRenderingContext2D, t: number): void {
  const kinds: EnemyId[] = ["mite", "beetle", "locust", "caterpillar", "aphid", "gnat", "queen"];
  for (let i = 0; i < 36; i++) {
    const lane = (i % 10) / 9;
    const x0 = 30 + lane * 940 + Math.sin(i * 1.7) * 28;
    const delay = (i % 12) * 0.16;
    const prog = Math.max(0, t - delay);
    if (prog <= 0) continue;
    const y = -36 + prog * (48 + (i % 7) * 6);
    if (y > 320) continue;
    const x = x0 + Math.sin(prog * 3.2 + i) * 18;
    c.save();
    c.translate(x, y);
    c.rotate(Math.PI / 2 + Math.sin(prog * 8 + i) * 0.2);
    const sq = 1 + Math.sin(prog * 10 + i) * 0.1;
    c.scale(0.9 * sq, 0.9 / sq);
    drawEnemySprite(c, kinds[i % kinds.length], t + i, false);
    c.restore();
  }
}

const SPR: {
  farm?: HTMLCanvasElement; pad?: HTMLCanvasElement; plant: HTMLCanvasElement[]; enemy: Partial<Record<EnemyId, HTMLCanvasElement[]>>;
  scale: number; hd: boolean;
} = { plant: [], enemy: {}, scale: 0, hd: true };
let FARM_PRESENT: { img: HTMLCanvasElement; dw: number; dh: number; src: HTMLCanvasElement } | null = null;
let SPR_PRESENT: { destE: number; destP: number; plant: HTMLCanvasElement[]; enemy: Partial<Record<EnemyId, HTMLCanvasElement[]>> } | null = null;
function downscaleC(src: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const c = makeC(w, h);
  const x = c.getContext("2d");
  if (x) { prepCtx(x, true); x.drawImage(src, 0, 0, w, h); }
  return c;
}
function makeC(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = w; c.height = h; return c;
}
function prepCtx(c: CanvasRenderingContext2D, smooth: boolean): void {
  c.imageSmoothingEnabled = smooth;
  try { c.imageSmoothingQuality = "high"; } catch { /* ignore */ }
}
function ensureSprites(force = false): void {
  const hd = SETTINGS.hd;
  const scale = spriteScale();
  if (!force && SPR.farm && SPR.hd === hd && SPR.scale === scale) return;
  SPR.farm = undefined;
  SPR.pad = undefined;
  SPR.plant = [];
  SPR.enemy = {};
  SPR.hd = hd;
  SPR.scale = scale;
  FARM_PRESENT = null;
  SPR_PRESENT = null;
  const farm = makeC(Math.round(WW * scale), Math.round(WH * scale));
  const fc = farm.getContext("2d");
  if (fc) {
    prepCtx(fc, true);
    fc.scale(scale, scale);
    drawFarmBg(fc);
    drawCropLayer(fc, 1);
    if (hd) { drawSunlight(fc); realGrade(fc); }
  }
  SPR.farm = farm;
  {
    const pad = makeC(Math.round(PAD_TILE * scale), Math.round(PAD_TILE * scale));
    const pc = pad.getContext("2d");
    if (pc) {
      prepCtx(pc, true);
      pc.scale(scale, scale);
      drawGrassPad(pc, PAD_TILE, PAD_TILE);
    }
    SPR.pad = pad;
  }
  // the hemp plant now has its own per-strain cache (plantFrame), so no generic plant frames here
  for (let i = 0; i < 0; i++) {
    const p = makeC(Math.round(140 * scale), Math.round(140 * scale));
    const pc = p.getContext("2d");
    if (pc) {
      prepCtx(pc, true);
      pc.scale(scale, scale);
      pc.translate(70, 70);
      drawPlant(pc, i / 4, 0);
    }
    SPR.plant.push(p);
  }
  const eFrames = hd ? 8 : 5;
  const eSize = 96;
  for (const kind of EIDS) {
    const frames: HTMLCanvasElement[] = [];
    for (let f = 0; f < eFrames; f++) {
      const p = makeC(Math.round(eSize * scale), Math.round(eSize * scale));
      const pc = p.getContext("2d");
      if (pc) {
        prepCtx(pc, true);
        pc.scale(scale, scale);
        pc.translate(eSize / 2, eSize / 2);
        drawEnemySprite(pc, kind, f * (hd ? 0.14 : 0.18), false);
      }
      frames.push(p);
    }
    SPR.enemy[kind] = frames;
  }
}


function wiltIndex(lives: number, max: number): number {
  const w = 1 - clamp(lives / Math.max(1, max), 0, 1);
  return clamp(Math.floor(w * 4.999), 0, 4);
}

/* ---------- simulation ---------- */
function nid(s: Sim): number { s.uid += 1; return s.uid; }

function say(s: Sim, text: string, modal = false, hold = 7, who: Speaker = "john", beat?: JohnMsg["beat"]): void {
  s.john = { text, t: hold, modal, who, beat };
}

function addFx(s: Sim, x: number, y: number, kind: Fx["kind"], c: string, r = 12, max = 0.35, ang = 0): void {
  if (s.fx.length > 22) s.fx.splice(0, s.fx.length - 22);
  s.fx.push({ id: nid(s), x, y, t: max, max, kind, c, r, ang });
}
function addFloat(s: Sim, x: number, y: number, text: string, col: string): void {
  s.floats.push({ id: nid(s), x, y, text, c: col, t: 1.1, max: 1.1 });
}

function posEnemy(e: Enemy): void {
  const p = posAt(e.dist);
  e.x = p.x; e.y = p.y; e.ang = p.ang;
  if (e.flying) { e.y -= 16; }
}

function spawnEnemy(s: Sim, kind: EnemyId, dist0 = 0): Enemy {
  const d = EDEFS[kind];
  const baseHp = (kind === "king" || kind === "joe") ? scaleKing(s.wave) * (kind === "joe" ? 1.15 : 1) : scaleHp(d.hp, s.wave);
  const hp = s.fpsMode && kind !== "king" && kind !== "joe" ? Math.max(1, Math.round(baseHp * fpsEnemyHpMul(s.wave))) : baseHp;
  const e: Enemy = {
    id: nid(s), kind, dist: dist0, hp, max: hp, r: d.r, slow: 0, slowT: 0, stun: 0, dots: [],
    armor: d.armor ?? 0, born: s.time, leak: d.boss ? d.leak : Math.max(1, Math.round(d.leak * earlyLeak(s.wave))), reward: d.reward, flying: !!d.flying, camo: !!d.camo,
    split: d.split, boss: !!d.boss, spawnT: kind === "queen" || kind === "king" ? 1.8 : 0, hitT: 0,
    x: 0, y: 0, ang: 0, spd: d.spd,
  };
  posEnemy(e);
  s.enemies.push(e);
  if (s.fpsMode) ensureFpsEnemyMeta(s.fps, e as unknown as FpsSimEnemy, FPS_PLANT_SIM.x, FPS_PLANT_SIM.y);
  if (s.seen.indexOf(kind) < 0) s.seen.push(kind);
  return e;
}

function applyDmg(s: Sim, e: Enemy, raw: number, pierce: number, bonus?: number): number {
  let dmg = raw * (bonus ?? 1) * vulnMul(e);
  const mit = Math.max(0, e.armor - pierce);
  dmg = Math.max(1, dmg - mit);
  e.hp -= dmg;
  e.hitT = 0.12;
  return dmg;
}

/** Ruderalis: a burred pest takes +burr damage, a nettle-stung pest +12% (they stack). */
function vulnMul(e: Enemy): number {
  let m = 1;
  if (e.vulnT && e.vulnT > 0) m += e.vuln || 0;
  if (e.stingT && e.stingT > 0) m += NETTLE_VULN;
  return m;
}
function applyBurr(e: Enemy, st: TStats): void {
  if (st.burr <= 0) return;
  e.vuln = Math.max(e.vulnT && e.vulnT > 0 ? e.vuln || 0 : 0, st.burr);
  e.vulnT = Math.max(e.vulnT || 0, st.burrT);
}

function killEnemy(s: Sim, e: Enemy, from: Tower | null): void {
  if (e.hp > 0) return;
  e.hp = 0;
  s.cash += e.reward;
  const pop = e.boss ? "WHAM!" : e.kind === "mildew" ? "POOF!" : e.kind === "gnat" ? "ZAP!" : (e.id % 2 ? "SPLAT!" : "BAM!");
  addFloat(s, e.x, e.y - 18, pop, e.boss ? "#ffcc33" : "#ff3d6e");
  addFloat(s, e.x + 8, e.y - 4, `+$${e.reward}`, "#ffe066");
  addFx(s, e.x, e.y, "splat", e.kind === "mildew" ? "#f4f0d0" : "#ff4d6a", e.r + 16, 0.42);
  if (e.split) {
    for (let i = 0; i < e.split.n; i++) {
      const ch = spawnEnemy(s, e.split.id, Math.max(0, e.dist - 8 + i * 12));
      ch.slow = e.slow; ch.slowT = e.slowT * 0.5;
    }
  }
  // plague jump
  if (from) {
    const st = statsFor(from.kind, from.a, from.b);
    if (st.spread > 0) {
      let best: Enemy | null = null, bd = 1e9;
      for (const o of s.enemies) {
        if (o.id === e.id || o.hp <= 0) continue;
        const dd = dist(e.x, e.y, o.x, o.y);
        if (dd < st.spread && dd < bd) { bd = dd; best = o; }
      }
      if (best) addDot(best, st.dot, st.dotT, st.stacks);
    }
    if (st.burn > 0) {
      applyDmg(s, e, st.burn, st.pierce);
    }
  }
}

function addDot(e: Enemy, dps: number, dur: number, stacks: number): void {
  if (dps <= 0 || dur <= 0) return;
  e.dots.push({ dps, t: dur });
  while (e.dots.length > stacks) {
    // drop weakest
    let wi = 0;
    for (let i = 1; i < e.dots.length; i++) if (e.dots[i].dps < e.dots[wi].dps) wi = i;
    e.dots.splice(wi, 1);
  }
}

function leakEnemy(s: Sim, e: Enemy): void {
  e.hp = 0;
  if (!e.boss && s.bc.shield > 0) {
    s.bc.shield -= 1;
    addFloat(s, PLANT.x, PLANT.y - 50, "Warded", "#f0d060");
    addFx(s, PLANT.x, PLANT.y - 20, "ring", "#f0d060", 30, 0.4);
    s.dirty = true;
    return;
  }
  s.lives = Math.max(0, s.lives - e.leak);
  s.shake = Math.min(0.45, s.shake + 0.18);
  addFloat(s, PLANT.x, PLANT.y - 50, `-${e.leak}`, "#e85d4c");
  addFx(s, PLANT.x, PLANT.y - 20, "ring", "#e85d4c", 30, 0.4);
  if (s.lives <= 0) {
    s.lives = 0;
    s.over = true;
    s.screen = "defeat";
    s.waving = false;
    say(s, s.revealed ? "Joe took the crop. We'll run him off next time, farmhand. That's a promise." : "The crop wilted... We'll plant again, farmhand. Dust yourself off.", true, 99, "john");
    kvSet(SAVE_KEY, null);
  }
}

function enemyRevealed(s: Sim, e: Enemy): boolean {
  if (!e.camo) return true;
  for (const u of s.towers) {
    if (u.kind !== "uv") continue;
    const us = statsFor(u.kind, u.a, u.b);
    if (dist(e.x, e.y, u.x, u.y) <= us.range) return true;
  }
  return false;
}

function canTarget(st: TStats, e: Enemy, detected: boolean): boolean {
  if (e.hp <= 0) return false;
  if (e.flying && !st.air) return false;
  if (st.airOnly && !e.flying) return false;
  if (e.camo && !st.camo && !detected) return false;
  return true;
}

function detectAt(s: Sim, x: number, y: number): boolean {
  for (const tw of s.towers) {
    if (tw.kind !== "uv") continue;
    const st = statsFor(tw.kind, tw.a, tw.b);
    const r = st.detectAura > 0 ? Math.max(st.range, st.detectAura) : st.range;
    // self always detects in range; aura is extra for others — here we check if point is in any UV range
    if (dist(x, y, tw.x, tw.y) <= r) return true;
  }
  return false;
}
function towerDetect(s: Sim, tw: Tower, e: Enemy): boolean {
  const st = statsFor(tw.kind, tw.a, tw.b);
  if (st.camo) return true;
  if (tw.kind === "sticky") return true;
  for (const u of s.towers) {
    if (u.kind !== "uv") continue;
    const us = statsFor(u.kind, u.a, u.b);
    if (us.detectAura > 0 && dist(tw.x, tw.y, u.x, u.y) <= us.detectAura) return true;
    // enemies already in UV self-range are visible to everyone? Only beacon shares. Self UV still needed.
  }
  // if the enemy itself is inside a UV lamp range, the lamp lights it (others still need detect unless we want map-wide reveal in lamp radius)
  // Beacon (A2+) shares; otherwise only the lamp hits camo. Extra: enemy standing in lamp light is revealed to all.
  for (const u of s.towers) {
    if (u.kind !== "uv") continue;
    const us = statsFor(u.kind, u.a, u.b);
    if (dist(e.x, e.y, u.x, u.y) <= us.range) return true;
  }
  void detectAt;
  return false;
}

function pickTargets(s: Sim, tw: Tower, st: TStats, range: number, n: number): Enemy[] {
  const cands: { e: Enemy; score: number }[] = [];
  for (const e of s.enemies) {
    if (!canTarget(st, e, towerDetect(s, tw, e))) continue;
    const dd = dist(tw.x, tw.y, e.x, e.y);
    if (dd > range + e.r) continue;
    let score = 0;
    if (tw.tgt === "first") score = e.dist;
    else if (tw.tgt === "last") score = -e.dist;
    else if (tw.tgt === "close") score = -dd;
    else score = e.hp + (e.boss ? 200 : 0);
    cands.push({ e, score });
  }
  cands.sort((a, b) => b.score - a.score);
  const out: Enemy[] = [];
  for (const c of cands) { out.push(c.e); if (out.length >= n) break; }
  return out;
}

function inCone(tx: number, ty: number, ang: number, cone: number, ex: number, ey: number): boolean {
  const a = angOf(tx, ty, ex, ey);
  let d = a - ang;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d) <= (cone * Math.PI / 180) / 2;
}

/* ---------- Entourage Effect: owning Indica + Sativa together ---------- */
/** Calmed pests (Lavender scent, Garlic smoke, a Haze Burst) take +20% from energized towers (Sunflower glow or Hummingbird Feeder);
 *  every 5th such hit from one tower sets off a Haze Burst. Only while you own an Indica AND a Sativa source. */
const ENT_DMG = 0.2, ENT_EVERY = 5, HAZE_R = 46, HAZE_DMG = 10, HAZE_SLOW = 0.35, HAZE_T = 1.2;
const ENT_INFO = {
  title: "Entourage Effect · Indica + Sativa",
  line1: "Pests calmed by Lavender scent or Garlic smoke take +20% damage from energized towers (inside a Sunflower glow, or Hummingbird Feeders).",
  line2: "Every 5th energized hit on a calmed pest sets off a Haze Burst: 10 dmg and a 35% slow to every pest within 46, flyers too.",
};
let SYN_HITS = 0, SYN_PROCS = 0, HAZE_PENDING = false;
function ownsStrain(s: Sim, st: Strain): boolean {
  if (s.mut === st) return true;
  const d = STRAINS[st];
  for (const c of s.crops) if (c.kind === d.crop) return true;
  for (const t of s.towers) if (t.kind === d.tower) return true;
  return false;
}
function entourageOn(s: Sim): boolean { return ownsStrain(s, "indica") && ownsStrain(s, "sativa"); }
function energized(s: Sim, tw: Tower): boolean { return tw.kind === "hummingbird" || ((s.crops.length > 0 || !!s.mut) && sunMul(s, tw) > 1); }
/** Damage multiplier for this tower hitting this pest; counts the combo and queues a Haze Burst on every 5th. */
function entourageMul(s: Sim, tw: Tower, e: Enemy): number {
  return e.calmT && e.calmT > 0 && energized(s, tw) && entourageOn(s) ? 1 + ENT_DMG : 1;
}
function entourageHit(s: Sim, tw: Tower, e: Enemy): number {
  if (entourageMul(s, tw, e) <= 1) return 1;
  SYN_HITS++;
  tw.combo = (tw.combo || 0) + 1;
  addFx(s, e.x, e.y - 4, "spark", "#e8c0ff", 7, 0.2);
  if (tw.combo >= ENT_EVERY) { tw.combo = 0; HAZE_PENDING = true; }
  return 1 + ENT_DMG;
}
function hazeBurst(s: Sim, tw: Tower | null, x: number, y: number): void {
  HAZE_PENDING = false;
  SYN_PROCS++;
  const near = s.enemies.filter((o) => o.hp > 0 && dist(x, y, o.x, o.y) <= HAZE_R + o.r);
  for (const o of near) {
    applyDmg(s, o, HAZE_DMG, 0);
    o.slow = Math.max(o.slow, HAZE_SLOW); o.slowT = Math.max(o.slowT, HAZE_T);
    o.calmT = Math.max(o.calmT || 0, HAZE_T);
    if (o.hp <= 0) killEnemy(s, o, tw);
  }
  addFx(s, x, y, "ring", "#f0d060", HAZE_R, 0.45);
  addFx(s, x, y, "ring", "#c8a0ff", HAZE_R * 0.7, 0.55);
  addFx(s, x, y, "puff", "#d8c0f0", HAZE_R * 0.6, 0.5);
  addFloat(s, x, y - 26, "Haze Burst!", "#e8c0ff");
}

function hurtWithStats(s: Sim, tw: Tower, st: TStats, e: Enemy, dmgMul = 1): void {
  dmgMul *= entourageHit(s, tw, e);
  let bonus = st.bonus[e.kind] ?? 1;
  if (e.camo) bonus *= st.camoDmg;
  if (st.instaSmall && !e.boss && (e.kind === "mite" || e.kind === "aphid" || e.kind === "inchworm") && e.hp <= 22) {
    e.hp = 0;
  } else if (st.execute > 0 && !e.boss && e.hp / e.max <= st.execute) {
    e.hp = 0;
  } else if (st.execute > 0 && e.boss && e.hp / e.max <= st.execute) {
    applyDmg(s, e, st.dmg * 3 * dmgMul, st.pierce, bonus);
  } else {
    applyDmg(s, e, st.dmg * dmgMul, st.pierce, bonus);
  }
  if (st.slow > 0) { e.slow = Math.max(e.slow, st.slow); e.slowT = Math.max(e.slowT, st.slowT); }
  if (st.stun > 0 && Math.random() < (tw.kind === "neem" ? 0.35 : 1)) e.stun = Math.max(e.stun, st.stun);
  if (st.dot > 0) addDot(e, st.dot, st.dotT, st.stacks);
  if (st.burr > 0) applyBurr(e, st);
  if (tw.kind === "garlic") e.calmT = Math.max(e.calmT || 0, st.slowT);
  if (e.hp <= 0) killEnemy(s, e, tw);
  if (HAZE_PENDING) hazeBurst(s, tw, e.x, e.y);
}

function fireTower(s: Sim, tw: Tower, st: TStats): void {
  tw.anim = 0.32;
  if (tw.kind === "duster") {
    const nPlanes = st.targets >= 2 ? 2 : 1;
    for (let i = 0; i < nPlanes; i++) {
      const startY = 40 + i * 80 + (Math.random() * 40);
      const carpet = tw.a >= 3;
      s.planes.push({
        id: nid(s), x: -40, y: carpet ? 80 + i * 120 : startY, vx: 280 + i * 20, vy: carpet ? 40 : 20,
        drops: st.planeN, gap: carpet ? 0.08 : 0.12, t: 0.1 + i * 0.25, dmg: st.planeDmg, splash: st.splash || 28,
        pierce: st.pierce, camoOk: st.camo, pathDust: carpet, ang: 0.15,
      });
    }
    addFx(s, tw.x, tw.y - 10, "flash", "#cfd6de", 16, 0.25);
    return;
  }
  if (tw.kind === "sticky") return;
  if (tw.kind === "neem") {
    const tg = pickTargets(s, tw, st, st.range, 1);
    if (!tg.length) { tw.cd = 0.05; return; }
    const ang = angOf(tw.x, tw.y, tg[0].x, tg[0].y);
    tw.lastAng = ang;
    for (const e of s.enemies) {
      if (!canTarget(st, e, towerDetect(s, tw, e))) continue;
      if (dist(tw.x, tw.y, e.x, e.y) > st.range + e.r) continue;
      if (!inCone(tw.x, tw.y, ang, st.cone, e.x, e.y)) continue;
      hurtWithStats(s, tw, st, e);
    }
    addFx(s, tw.x + Math.cos(ang) * 20, tw.y + Math.sin(ang) * 20, "spray", "#b6e05a", 22, 0.28, ang);
    return;
  }
  if (tw.kind === "burdock") {
    const tg = pickTargets(s, tw, st, st.range, st.targets);
    if (!tg.length) { tw.cd = 0.05; return; }
    for (const e of tg) {
      tw.lastAng = angOf(tw.x, tw.y, e.x, e.y);
      hurtWithStats(s, tw, st, e);
      addFx(s, e.x, e.y, "spark", "#c08a50", 9, 0.22);
      if (st.splash > 0) {
        for (const o of s.enemies) {
          if (o.id === e.id || !canTarget(st, o, towerDetect(s, tw, o)) || dist(e.x, e.y, o.x, o.y) > st.splash) continue;
          applyBurr(o, st);
        }
        addFx(s, e.x, e.y, "ring", "#c08a50", st.splash, 0.3);
      }
    }
    return;
  }
  if (tw.kind === "garlic") {
    const tg = pickTargets(s, tw, st, st.range, st.targets);
    if (!tg.length) { tw.cd = 0.05; return; }
    for (const e of tg) hurtWithStats(s, tw, st, e);
    addFx(s, tw.x, tw.y - 6, "ring", tw.b >= 1 ? "#c8d8a0" : "#d8d2c4", st.range * 0.9, 0.5);
    return;
  }
  if (tw.kind === "uv" && tw.a >= 4 && Math.floor(s.time * 2) % 8 === 0) {
    // sunburst occasionally — handled below as extra when firing
  }
  const n = st.targets;
  const tg = pickTargets(s, tw, st, st.range, n);
  if (!tg.length) { tw.cd = 0.05; return; }
  for (const e of tg) {
    tw.lastAng = angOf(tw.x, tw.y, e.x, e.y);
    if (st.projectile) {
      let dmg = st.dmg;
      if (tw.kind === "scarecrow" && tw.b >= 3 && Math.random() < 0.25) dmg *= 2;
      const ang = tw.lastAng;
      const sp = st.pSpeed;
      s.shots.push({
        id: nid(s), x: tw.x + Math.cos(ang) * 12, y: tw.y + Math.sin(ang) * 8, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        dmg, pierce: st.pierce, splash: 0, life: 1.2, kind: "bullet", target: e.id, bounce: st.bounce, camoOk: st.camo, airOk: st.air, from: tw.id,
        color: "#e8d080", r: 3,
      });
      addFx(s, tw.x + Math.cos(ang) * 18, tw.y + Math.sin(ang) * 18, "flash", "#fff3a0", 12, 0.14, ang);
    } else if (tw.kind === "mantis") {
      hurtWithStats(s, tw, st, e);
      addFx(s, e.x, e.y, "slash", "#b0d060", 16, 0.18, tw.lastAng);
    } else if (tw.kind === "predatory") {
      addDot(e, st.dot, st.dotT, st.stacks);
      applyDmg(s, e, st.dmg, st.pierce, st.bonus[e.kind]);
      if (e.hp <= 0) killEnemy(s, e, tw);
      addFx(s, e.x, e.y, "spark", "#8a5a2a", 8, 0.2);
    } else if (tw.kind === "uv") {
      hurtWithStats(s, tw, st, e);
      s.shots.push({
        id: nid(s), x: tw.x, y: tw.y - 16, vx: 0, vy: 0, dmg: 0, pierce: 0, splash: 0, life: 0.08, kind: "beam",
        target: e.id, bounce: 0, camoOk: true, airOk: true, color: "#b0a0ff", r: 2,
      });
      if (tw.a >= 4) {
        // sunburst tick: damage camo/air in range occasionally
        if (Math.random() < 0.2) {
          for (const o of s.enemies) {
            if (o.hp <= 0) continue;
            if (!(o.camo || o.flying)) continue;
            if (dist(tw.x, tw.y, o.x, o.y) <= st.range + 40) hurtWithStats(s, tw, st, o, 0.6);
          }
          addFx(s, tw.x, tw.y - 16, "ring", "#b0a0ff", st.range * 0.4, 0.3);
        }
      }
    } else {
      hurtWithStats(s, tw, st, e);
      if (tw.kind === "ladybug") addFx(s, tw.x, tw.y, "bug", "#e23a2c", 10, 0.3, tw.lastAng);
      else if (tw.kind === "hummingbird") addFx(s, e.x, e.y, "spark", "#f0e0ff", 6, 0.16);
      else if (tw.kind === "martin") addFx(s, e.x, e.y, "spark", "#c8b8ff", 7, 0.18);
    }
  }
}

function updateShots(s: Sim, dt: number): void {
  const keep: Shot[] = [];
  for (const sh of s.shots) {
    sh.life -= dt;
    if (sh.kind === "beam") {
      if (sh.life > 0) keep.push(sh);
      continue;
    }
    sh.x += sh.vx * dt; sh.y += sh.vy * dt;
    if (s.fpsMode) {
      if (sh.x < FPS_SIM_BOUNDS.minX - 40 || sh.y < FPS_SIM_BOUNDS.minY - 40 || sh.x > FPS_SIM_BOUNDS.maxX + 40 || sh.y > FPS_SIM_BOUNDS.maxY + 40 || sh.life <= 0) continue;
    } else if (sh.x < -40 || sh.y < -40 || sh.x > WW + 40 || sh.y > WH + 40 || sh.life <= 0) continue;
    let hit: Enemy | null = null;
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      if (e.flying && !sh.airOk) continue;
      if (e.camo && !sh.camoOk && !enemyRevealed(s, e)) continue;
      if (dist(sh.x, sh.y, e.x, e.y) <= e.r + sh.r + 4) { hit = e; break; }
    }
    if (hit) {
      const ftw = sh.from !== undefined ? s.towers.find((t) => t.id === sh.from) : undefined;
      applyDmg(s, hit, sh.dmg * (ftw ? entourageHit(s, ftw, hit) : 1), sh.pierce);
      if (hit.hp <= 0) killEnemy(s, hit, null);
      if (HAZE_PENDING) hazeBurst(s, ftw ?? null, hit.x, hit.y);
      if (sh.splash > 0) {
        for (const o of s.enemies) {
          if (o.id === hit.id || o.hp <= 0) continue;
          if (dist(sh.x, sh.y, o.x, o.y) <= sh.splash) {
            applyDmg(s, o, sh.dmg * 0.5, sh.pierce);
            if (o.hp <= 0) killEnemy(s, o, null);
          }
        }
        addFx(s, sh.x, sh.y, "puff", "#c9b48a", sh.splash * 0.5, 0.25);
      }
      if (sh.bounce > 0) {
        sh.bounce -= 1;
        let best: Enemy | null = null, bd = 1e9;
        for (const o of s.enemies) {
          if (o.id === hit.id || o.hp <= 0) continue;
          const dd = dist(sh.x, sh.y, o.x, o.y);
          if (dd < 140 && dd < bd) { bd = dd; best = o; }
        }
        if (best) {
          const ang = angOf(sh.x, sh.y, best.x, best.y);
          const sp = Math.hypot(sh.vx, sh.vy) || 500;
          sh.vx = Math.cos(ang) * sp; sh.vy = Math.sin(ang) * sp;
          sh.target = best.id; sh.life = 0.8;
          keep.push(sh);
        }
      }
      continue;
    }
    keep.push(sh);
  }
  s.shots = keep;
}

function bombAt(s: Sim, x: number, y: number, dmg: number, splash: number, pierce: number, camoOk: boolean, stBonus?: TStats): void {
  addFx(s, x, y, "puff", "#c9d080", splash * 0.45, 0.3);
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (e.camo && !camoOk && !towerDetect(s, { id: -1, kind: "duster", x, y, a: 0, b: camoOk ? 2 : 0, tgt: "first", cd: 0, charges: 0, spent: 0, lastAng: 0 }, e)) continue;
    if (dist(x, y, e.x, e.y) <= splash + e.r) {
      let bonus = 1;
      if (stBonus) bonus = stBonus.bonus[e.kind] ?? 1;
      applyDmg(s, e, dmg, pierce, bonus);
      if (stBonus && stBonus.dot > 0) addDot(e, stBonus.dot, stBonus.dotT, 2);
      if (e.hp <= 0) killEnemy(s, e, null);
    }
  }
}

function updatePlanes(s: Sim, dt: number): void {
  const keep: Plane[] = [];
  for (const p of s.planes) {
    p.t -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.ang = Math.atan2(p.vy, p.vx);
    if (p.t <= 0 && p.drops > 0) {
      p.drops -= 1;
      p.t = p.gap;
      let x = p.x, y = p.y;
      if (p.pathDust) {
        const d = clamp((p.x / WW) * PLEN, 0, PLEN);
        const at = posAt(d);
        x = at.x; y = at.y;
      }
      bombAt(s, x, y + 8, p.dmg, p.splash, p.pierce, p.camoOk);
    }
    if (p.x < WW + 80 && p.y < WH + 80 && p.x > -80) keep.push(p);
  }
  s.planes = keep;
}

function updateSticky(s: Sim, tw: Tower, st: TStats, dt: number): void {
  void dt;
  tw.cd -= 0; // processed via enemy overlap each frame
  const inside: Enemy[] = [];
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (e.flying) continue;
    if (dist(tw.x, tw.y, e.x, e.y) <= st.range + e.r) inside.push(e);
  }
  for (const e of inside) {
    e.slow = Math.max(e.slow, st.slow);
    e.slowT = Math.max(e.slowT, 0.4);
    if (st.stun > 0) e.stun = Math.max(e.stun, st.stun * 0.25);
  }
  // charges tick when an enemy first enters — use hit flag via spawnT unused? Use a set on tower via lastAng as scratch? Better: decrement on rof vs any inside
  tw.cd -= dt;
  if (inside.length && tw.cd <= 0) {
    tw.cd = st.rof;
    if (!st.permanent) {
      tw.charges -= 1;
    }
    for (const e of inside) {
      applyDmg(s, e, st.dmg, st.pierce);
      if (st.stun > 0 && tw.b >= 3) e.stun = Math.max(e.stun, st.stun);
      if (e.hp <= 0) killEnemy(s, e, tw);
    }
    if (tw.charges <= 0 && !st.permanent) {
      addFx(s, tw.x, tw.y, "puff", "#e0a84a", 16, 0.3);
      addFloat(s, tw.x, tw.y, "spent", "#c9b48a");
      s.towers = s.towers.filter((t) => t.id !== tw.id);
      if (s.selected === tw.id) s.selected = null;
      s.dirty = true;
    }
  }
}

function updateEnemy(s: Sim, e: Enemy, dt: number): void {
  if (e.hp <= 0) return;
  e.hitT = Math.max(0, e.hitT - dt);
  // dots
  if (e.dots.length) {
    const keep: { dps: number; t: number }[] = [];
    for (const d of e.dots) {
      applyDmg(s, e, d.dps * dt, 99);
      d.t -= dt;
      if (d.t > 0) keep.push(d);
    }
    e.dots = keep;
    if (e.hp <= 0) { killEnemy(s, e, null); return; }
  }
  e.slowT -= dt;
  if (e.slowT <= 0) { e.slow = 0; e.slowT = 0; }
  e.stun -= dt;
  if (e.vulnT) e.vulnT = Math.max(0, e.vulnT - dt);
  if (e.stingT) e.stingT = Math.max(0, e.stingT - dt);
  if (e.calmT) e.calmT = Math.max(0, e.calmT - dt);
  if (s.crops.length || s.mut) nettleSting(s, e);
  let spd = e.spd * (1 - clamp(e.slow, 0, 0.85));
  if (!e.boss) spd *= earlySpeed(s.wave);
  if (s.crops.length || s.mut) { const lm = lavMul(s, e); spd *= lm; if (lm < 1) e.calmT = Math.max(e.calmT || 0, 0.3); }
  if (s.dustT > 0) spd *= e.boss ? DUST_BOSS_MUL : DUST_MUL;
  if (e.stun > 0) spd = 0;
  if (s.fpsMode) {
    // Opening waves are slower in first-person; speed ramps back to normal by wave 8.
    spd *= fpsOpeningSpeed(s.wave);
    const px0 = e.x, py0 = e.y;
    const outcome = stepFpsEnemyBehavior(
      s.fps,
      e as unknown as FpsSimEnemy,
      spd,
      dt,
      s.time,
      FPS_PLANT_SIM.x,
      FPS_PLANT_SIM.y,
      () => { s.cash = Math.max(0, s.cash - 35); },
    );
    if (outcome === "leak") { leakEnemy(s, e); return; }
    if (e.x !== px0 || e.y !== py0) e.ang = Math.atan2(e.y - py0, e.x - px0);
  } else {
    e.dist += spd * dt;
    posEnemy(e);
    if (e.dist >= PLEN - 6) { leakEnemy(s, e); return; }
  }
  // queen / king spawn
  if (e.kind === "queen" || e.kind === "king" || e.kind === "joe") {
    e.spawnT -= dt;
    if (e.spawnT <= 0) {
      e.spawnT = e.kind === "joe" ? 2.2 : e.kind === "king" ? 2.4 * bossShedEase(s.wave) : 2.6;
      const k: EnemyId = e.kind === "queen" ? "mite" : "locust";
      spawnEnemy(s, k, Math.max(0, e.dist - 18));
    }
  }
}

function startWave(s: Sim): boolean {
  if (s.waving || s.screen !== "play" || s.over || s.cut || s.planting || !s.strain || s.blessOffer || s.mutOffer) return false;
  const groups = s.fpsMode ? fpsScaleWaveGroups(s.wave, waveGroups(s.wave)) : waveGroups(s.wave);
  s.spawnQ = [];
  if (s.fpsMode) ensureFpsEmergencyAmmo(s.fps);
  const gapMul = s.fpsMode ? fpsSpawnGapMul(s.wave) : 1;
  const leadIn = s.fpsMode ? fpsWaveLeadIn(s.wave) : 0;
  for (const g of groups) {
    for (let i = 0; i < g.n; i++) s.spawnQ.push({ at: leadIn + (g.delay + i * g.gap) * gapMul, kind: g.kind });
  }
  s.spawnQ.sort((a, b) => a.at - b.at);
  s.waving = true;
  s.waveT = 0;
  s.pendingEnd = 0;
  if (s.wave === 40 && s.revealed) {
    s.joeHere = false;
    s.johnHere = true;
    if (!s.john?.modal) say(s, "Take him down, farmhand. That's an order.", false, 7, "john");
  } else if (!s.john?.modal) {
    const hint = waveHint(s.wave, s.seen);
    if (hint) say(s, hint, false, 6.5, "john");
    else if (joeAwayFor(s.wave) && !s.revealed) {
      const a = awayLine(s.wave);
      say(s, a.text, false, 7, a.who);
    }
  }
  if (joeAwayFor(s.wave) && !s.revealed) s.joeHere = false;
  if (s.revealed && s.wave >= 40) s.joeHere = false;
  return true;
}

function endWave(s: Sim): void {
  s.waving = false;
  s.spawnQ = [];
  const bonus = 50 + s.wave * 5;
  const clover = s.crops.filter((c) => c.kind === "clover").length * CLOVER_BONUS;
  const windmillBonus = s.fpsMode && s.fps.worldLife.restored.windmill ? 35 : 0;
  s.cash += bonus + clover + windmillBonus;
  addFloat(s, WW * 0.5, 80, `Wave ${s.wave} cleared  +$${bonus}${clover ? `  (+$${clover} clover)` : ""}`, "#7bc96f");
  if (s.wave === MAX_WAVE && !s.won40) {
    s.won40 = true;
    s.revealed = true;
    s.joeHere = false;
    s.johnHere = true;
    s.screen = "victory";
    say(s, "The crop stands, and that snake is done. You did good work, farmhand. South Field's still ours. Freeplay's open if you've still got fight in you.", true, 99, "john");
  }
  if (s.wave % BLESS_EVERY === 0 && s.screen === "play" && !s.over) s.blessOffer = rollBlessings(s);
  // one-time plant mutation once wave 10 is beaten (shown after the Harvest Blessing card)
  if (s.wave >= MUT_WAVE && s.strain && !s.mut && !s.mutOffer && s.screen === "play" && !s.over) s.mutOffer = STRAIN_IDS.filter((x) => x !== s.strain);
  s.wave += 1;
  applyStoryAfterWave(s);
  s.dirty = true;
  persist(s);
}

function applyStoryAfterWave(s: Sim): void {
  if (s.won40) { s.joeHere = false; s.johnHere = true; return; }
  const next = s.wave;
  s.johnHere = true;
  if (next === 40 && !s.revealed) {
    s.revealed = true;
    s.joeHere = true;
    s.johnHere = true;
    s.cut = { kind: "betrayal", t: 0, phase: 0 };
    s.john = null;
    s.selected = null;
    s.placing = null;
    s.pendingPlace = null;
    return;
  }
  s.joeHere = joeHereAt(next, s.revealed, s.won40, false);
  const beat = visitAfter(next - 1);
  if (beat && !s.john?.modal) say(s, beat.text, false, 7.5, beat.who);
}

function actFor(who: "john" | "joe", s: Sim): FarmAct {
  const j = s.john;
  if (who === "joe") {
    if (s.cut?.kind === "betrayal" && s.cut.phase >= 1) return (s.cut.t % 2.6 < 1.0 && s.cut.phase === 1) ? "sip" : "mean";
    if (j?.who === "joe") return (s.time % 2.8 < 1.05) ? "sip" : "talk";
    return "idle";
  }
  if (j?.who === "john") {
    if (j.beat === "johnReact" || s.cut?.phase === 2) return "hat";
    if (j.beat === "intro") return (s.time % 3.2 < 1.15) ? "hat" : "talk";
    return "talk";
  }
  return "idle";
}

function skipCutscene(s: Sim): void {
  if (!s.cut) return;
  if (s.cut.phase === 0) {
    s.cut.phase = 1;
    s.cut.t = 0;
    say(s, JOE_REVEAL, true, 99, "joe", "reveal");
  } else if (s.cut.phase === 1) {
    s.cut.phase = 2;
    s.cut.t = 0;
    say(s, JOHN_ON_REVEAL, true, 99, "john", "johnReact");
  } else {
    s.cut = null;
    s.john = null;
    s.joeHere = joeHereAt(s.wave, s.revealed, s.won40, false);
  }
}

const SIM_STEP = 1 / 48;
function step(s: Sim, dt: number): void {
  if (s.screen !== "play" || s.over) return;
  if (s.cut) {
    const t = Math.min(0.05, dt);
    s.time += t;
    s.cut.t += t;
    if (s.cut.phase === 0 && s.cut.t >= 2.8) {
      s.cut.phase = 1;
      say(s, JOE_REVEAL, true, 99, "joe", "reveal");
    }
    return;
  }
  // Sub-step so 4× speed doesn't let shots or pests tunnel through collisions.
  const budget = Math.min(0.05, dt) * normSpeed(s.speed);
  let left = budget;
  while (left > 1e-6) {
    const t = Math.min(SIM_STEP, left);
    left -= t;
    stepOnce(s, t);
    if (s.screen !== "play" || s.over || s.cut) break;
  }
}
function stepOnce(s: Sim, t: number): void {
  s.time += t;
  s.shake = Math.max(0, s.shake - t);
  if (s.john && !s.john.modal) {
    s.john.t -= t;
    if (s.john.t <= 0) s.john = null;
  }
  if (s.waving) {
    s.waveT += t;
    const rest: { at: number; kind: EnemyId }[] = [];
    for (const q of s.spawnQ) {
      if (q.at <= s.waveT) spawnEnemy(s, q.kind, 0);
      else rest.push(q);
    }
    s.spawnQ = rest;
  }
  if (s.dustT > 0) s.dustT = Math.max(0, s.dustT - t);
  for (const e of s.enemies) updateEnemy(s, e, t);
  s.enemies = s.enemies.filter((e) => e.hp > 0);
  for (const tw of s.towers.slice()) {
    const st = statsFor(tw.kind, tw.a, tw.b);
    if (tw.anim) tw.anim = Math.max(0, (tw.anim || 0) - t);
    if (tw.kind === "sticky") { updateSticky(s, tw, st, t); continue; }
    tw.cd -= s.crops.length || s.mut ? t * sunMul(s, tw) : t;
    if (tw.cd <= 0) {
      fireTower(s, tw, st);
      if (tw.cd <= 0) tw.cd = st.rof;
    }
  }
  updateShots(s, t);
  updatePlanes(s, t);
  for (const f of s.fx) f.t -= t;
  s.fx = s.fx.filter((f) => f.t > 0);
  for (const f of s.floats) f.t -= t;
  s.floats = s.floats.filter((f) => f.t > 0);
  if (s.waving && s.spawnQ.length === 0 && s.enemies.length === 0 && s.planes.every((p) => p.drops <= 0 || p.x > WW)) {
    s.pendingEnd += t;
    if (s.pendingEnd > 0.4) endWave(s);
  }
}

function isFreeStarter(s: Sim, kind: TowerId): boolean { return !s.freeUsed && kind === "ladybug"; }

function cancelPendingPlace(s: Sim): void { s.pendingPlace = null; }

function confirmPendingPlace(s: Sim): Tower | null {
  const p = s.pendingPlace;
  if (!p) return null;
  const tw = placeTower(s, p.kind, p.x, p.y);
  if (tw) s.pendingPlace = null;
  return tw;
}


function placeTower(s: Sim, kind: TowerId, x: number, y: number): Tower | null {
  if (!canPlaceAt(s, kind, x, y)) return null;
  const def = TDEF[kind];
  if (def.strain && def.strain !== s.strain && def.strain !== s.mut) return null;
  const free = isFreeStarter(s, kind);
  const disc = s.fpsMode ? getCombinedStrainPerks(s.strain, s.mut).towerDiscount : 0;
  const cost = Math.round(def.cost * (1 - disc));
  if (!free && s.cash < cost) return null;
  const st = statsFor(kind, 0, 0);
  const tw: Tower = { id: nid(s), kind, x, y, a: 0, b: 0, tgt: "first", cd: 0.3, charges: st.charges, spent: free ? 0 : cost, lastAng: 0, anim: 0 };
  if (free) s.freeUsed = true;
  else s.cash -= cost;
  s.towers.push(tw);
  s.selected = tw.id;
  s.placing = null;
  s.dirty = true;
  persist(s);
  return tw;
}

function upgradeTower(s: Sim, tw: Tower, path: 0 | 1): boolean {
  if (!canUpgrade(tw, path)) return false;
  const def = TDEF[tw.kind];
  const tier = path === 0 ? tw.a : tw.b;
  const up = def.paths[path][tier];
  const disc = s.fpsMode ? getCombinedStrainPerks(s.strain, s.mut).towerDiscount : 0;
  const upCost = Math.round(up.cost * (1 - disc));
  const free = s.bc.tier > 0;
  if (!free && s.cash < upCost) return false;
  if (free) { s.bc.tier -= 1; addFloat(s, tw.x, tw.y - 24, "Green Thumb!", "#f0d060"); }
  else s.cash -= upCost;
  if (path === 0) tw.a += 1; else tw.b += 1;
  if (!free) tw.spent += upCost;
  const st = statsFor(tw.kind, tw.a, tw.b);
  if (st.charges && tw.kind === "sticky") tw.charges = st.charges;
  s.dirty = true;
  persist(s);
  return true;
}

function sellTower(s: Sim, tw: Tower): void {
  const r = refundOf(tw);
  s.cash += r;
  addFloat(s, tw.x, tw.y, `+$${r}`, "#e8c050");
  s.towers = s.towers.filter((t) => t.id !== tw.id);
  if (s.selected === tw.id) s.selected = null;
  s.dirty = true;
  persist(s);
}

function freshSim(): Sim {
  const s: Sim = {
    screen: "play", mapId: MAP_ID, wave: 1, waving: false, cash: SETTINGS.mode === "fps" ? START_CASH + 100 : START_CASH, lives: START_LIVES, maxLives: START_LIVES,
    speed: SETTINGS.speed, towers: [], enemies: [], shots: [], planes: [], floats: [], fx: [], spawnQ: [], waveT: 0,
    selected: null, placing: null, pendingPlace: null, hover: null, john: null, intro: true, won40: false, time: 0, uid: 1,
    seen: [], dirty: false, over: false, pendingEnd: 0, shake: 0,
    revealed: false, joeHere: true, johnHere: true, freeUsed: false, cut: null,
    strain: null, crops: [], planting: true, placingCrop: null, selCrop: null,
    blessings: [], bc: { tier: 0, dust: 0, lasso: 0, shield: 0 }, blessOffer: null, dustT: 0,
    mut: null, mutOffer: null, mutBorn: -99,
    fpsMode: SETTINGS.mode === "fps", fps: createFpsState(),
  };
  BLESS_SIM = s;
  say(s, JOHN_INTRO, true, 99, "john", "intro");
  return s;
}

function applySave(d: SaveData): Sim {
  const s = freshSim();
  s.intro = false;
  s.john = null;
  s.wave = Math.max(1, d.wave | 0);
  s.cash = Math.max(0, d.cash);
  s.lives = clamp(d.lives, 0, 999);
  s.maxLives = d.maxLives || START_LIVES;
  s.won40 = !!d.won40;
  s.revealed = !!d.revealed || s.won40 || s.wave >= 40;
  s.joeHere = joeHereAt(s.wave, s.revealed, s.won40, false);
  s.johnHere = true;
  s.mapId = d.mapId || MAP_ID;
  s.seen = Array.isArray(d.seen) ? d.seen.filter((k) => EIDS.indexOf(k) >= 0) : [];
  s.towers = [];
  for (const t of d.towers) {
    if (TIDS.indexOf(t.kind) < 0) continue;
    const st = statsFor(t.kind, t.a || 0, t.b || 0);
    s.towers.push({
      id: nid(s), kind: t.kind, x: t.x, y: t.y, a: clamp(t.a || 0, 0, 4), b: clamp(t.b || 0, 0, 4),
      tgt: TARGETS.indexOf(t.tgt) >= 0 ? t.tgt : "first", cd: 0.2, charges: t.charges ?? st.charges, spent: typeof t.spent === "number" ? Math.max(0, t.spent) : TDEF[t.kind].cost, lastAng: 0, anim: 0,
    });
  }
  if (s.lives <= 0) { s.lives = 1; }
  s.cut = null;
  { const b = sanBless(d); s.blessings = b.blessings; s.bc = b.bc; s.blessOffer = b.offer; }
  if (d.freeUsed !== undefined) s.freeUsed = !!d.freeUsed;
  else s.freeUsed = d.towers.length > 0 || d.cash > 0 || d.wave > 1;
  // Saves from before strains/crops: no strain (the game asks for one), no planting phase.
  s.strain = d.strain && STRAIN_IDS.indexOf(d.strain) >= 0 ? d.strain : null;
  s.mut = s.strain && d.mut && STRAIN_IDS.indexOf(d.mut) >= 0 && d.mut !== s.strain ? d.mut : null;
  s.mutOffer = s.strain && !s.mut && Array.isArray(d.mutOffer) ? d.mutOffer.filter((x) => STRAIN_IDS.indexOf(x) >= 0 && x !== s.strain) : null;
  if (s.mutOffer && !s.mutOffer.length) s.mutOffer = null;
  s.crops = [];
  if (Array.isArray(d.crops)) {
    for (const c of d.crops) {
      if (!c || CIDS.indexOf(c.kind) < 0 || typeof c.x !== "number" || typeof c.y !== "number") continue;
      if (s.crops.length >= MAX_CROPS) break;
      s.crops.push({ id: nid(s), kind: c.kind, x: c.x, y: c.y, born: -99 });
    }
  }
  s.fpsMode = d.mode === "fps" ? true : d.mode === "td" ? false : SETTINGS.mode === "fps";
  s.fps = createFpsState(normalizeGunState(d.gun), d.worldLife ?? null);
  s.planting = !s.fpsMode && d.planting === true && s.wave === 1;
  s.speed = d.speed === 2 || d.speed === 4 || d.speed === 1 ? normSpeed(d.speed) : SETTINGS.speed;
  setSpeedPref(s.speed);
  s.screen = "play";
  return s;
}

/** The wave-10 mutation: a smaller plant of the second strain growing in a soil mound beside the pot. */
let MUT_DRAWS = 0;
function drawMutantPlant(c: CanvasRenderingContext2D, s: Sim, wilt: number): void {
  const st = s.mut;
  if (!st) return;
  MUT_DRAWS++;
  const age = s.time - s.mutBorn;
  const grow = s.mutBorn < -50 ? 1 : clamp(age / 3, 0, 1);
  if (age >= 0 && age < 6) {
    c.save(); c.globalAlpha = 0.8 * (1 - age / 6);
    c.setLineDash([5, 5]); c.strokeStyle = STRAIN_COL[st].line; c.lineWidth = 2;
    c.beginPath(); c.arc(MUT_POS.x, MUT_POS.y, CROPS[STRAINS[st].crop].r, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    c.restore();
  }
  c.save();
  c.translate(MUT_POS.x, MUT_POS.y);
  castShadow(c, 4, 6, 15, 6, 0.3);
  c.beginPath(); c.ellipse(0, 5, 14, 5.5, 0, 0, Math.PI * 2);
  c.fillStyle = goldGrad(c, -3, 3, 14, "#8a6440", "#3a2414"); c.fill();
  const sway = Math.sin(s.time * 1.3 + 1.1) * 0.05;
  c.transform(1, 0, -sway, 1, 0, 0);
  const k = 0.7 * Math.max(0.1, easeOutCubic(grow));
  c.translate(0, 4); c.scale(k, k);
  drawPlant(c, wilt, s.time + 1.7, st, false);
  c.restore();
}

/* ---------- draw frame ---------- */
/** Subtle lavender mark under a ground pest slowed by a Lavender crop: soft purple pool + a few drifting motes. */
function drawLavSlowMark(c: CanvasRenderingContext2D, e: Enemy, t: number): void {
  c.save();
  c.globalAlpha = 0.38;
  c.fillStyle = "#a878e6";
  ellipse(c, e.x, e.y + e.r * 0.55, e.r * 1.35, e.r * 0.55);
  c.fill();
  c.globalAlpha = 0.7;
  c.fillStyle = "#d8c2ff";
  for (let i = 0; i < 3; i++) {
    const ph = t * 1.6 + e.id * 1.3 + i * 2.1;
    const mx = e.x + Math.cos(ph) * (e.r * 0.9);
    const my = e.y + e.r * 0.2 - ((ph * 3) % (e.r * 1.6));
    c.beginPath(); c.arc(mx, my, 1.6, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

function drawRange(c: CanvasRenderingContext2D, x: number, y: number, r: number, ok: boolean): void {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = ok ? "rgba(80,200,80,0.14)" : "rgba(200,50,40,0.16)";
  c.fill();
  c.strokeStyle = ok ? "rgba(80,220,90,0.85)" : "rgba(230,70,60,0.85)";
  c.lineWidth = 2; c.stroke();
}

let REND_T = 0;
const REND_ANG = new Map<number, number>();
function drawFrame(c: CanvasRenderingContext2D, s: Sim, cssW: number, cssH: number, dpr: number, fit: "contain" | "cover" = "contain"): { scale: number; ox: number; oy: number } {
  ensureSprites();
  const scale = (fit === "cover" ? Math.max(cssW / WW, cssH / WH) : Math.min(cssW / WW, cssH / WH));
  const ox = (cssW - WW * scale) / 2;
  const oy = (cssH - WH * scale) / 2;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, cssW * dpr, cssH * dpr);
  c.fillStyle = SETTINGS.hd ? REAL.grass : "#48b53a";
  c.fillRect(0, 0, cssW * dpr, cssH * dpr);
  const shx = (s.shake ? (Math.random() - 0.5) * 10 * s.shake : 0);
  const shy = (s.shake ? (Math.random() - 0.5) * 8 * s.shake : 0);
  c.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (ox + shx), dpr * (oy + shy));
  c.imageSmoothingEnabled = false;
  fillGrassMargins(c, cssW, cssH, scale, ox, oy);
  // Prefer a 1:1 present blit of the (possibly 2×) farm so we don't pay a high-quality
  // downscale of a 2000×1600 layer every frame.
  if (SPR.farm) {
    const dw = Math.max(1, Math.round(WW * scale * dpr));
    const dh = Math.max(1, Math.round(WH * scale * dpr));
    if (SETTINGS.hd) {
      if (!FARM_PRESENT || FARM_PRESENT.dw !== dw || FARM_PRESENT.dh !== dh || FARM_PRESENT.src !== SPR.farm) {
        const tmp = makeC(dw, dh);
        const tc = tmp.getContext("2d");
        if (tc) {
          prepCtx(tc, true);
          tc.drawImage(SPR.farm, 0, 0, dw, dh);
        }
        FARM_PRESENT = { img: tmp, dw, dh, src: SPR.farm };
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.imageSmoothingEnabled = false;
      c.drawImage(FARM_PRESENT.img, dpr * (ox + shx), dpr * (oy + shy));
      c.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (ox + shx), dpr * (oy + shy));
    } else {
      c.imageSmoothingEnabled = false;
      c.drawImage(SPR.farm, 0, 0, WW, WH);
    }
  }
  if (SETTINGS.hd) {
    c.imageSmoothingEnabled = true;
    try { c.imageSmoothingQuality = "high"; } catch { /* ignore */ }
  } else {
    c.imageSmoothingEnabled = false;
  }
  // a handful of live swaying tufts (cheap); the field itself is prerendered
  if (SETTINGS.hd) {
    realTuft(c, 200, 330, s.time * 2.2, 1); realTuft(c, 360, 480, s.time * 2.2 + 1, 0); realTuft(c, 700, 300, s.time * 2.2 + 2, 2);
    realTuft(c, 820, 620, s.time * 2.2 + 0.6, 1); realTuft(c, 140, 700, s.time * 2.2 + 1.4, 0);
  } else {
    drawCropTuft(c, 200, 330, s.time * 2.2, "#4cd05a");
    drawCropTuft(c, 360, 480, s.time * 2.2 + 1, "#2f9a32");
    drawCropTuft(c, 700, 300, s.time * 2.2 + 2, "#7ae048");
    drawCropTuft(c, 820, 620, s.time * 2.2 + 0.6, "#4cd05a");
    drawCropTuft(c, 140, 700, s.time * 2.2 + 1.4, "#2f9a32");
  }
  drawWindmillBlades(c, s.time);
  drawPondShimmer(c, s.time);
  drawClouds(c, s.time);
  if (s.dustT > 0) drawDustStorm(c, s.time, s.dustT);
  if (s.cut && s.cut.kind === "betrayal") drawBetrayalSwarm(c, s.cut.t + (s.cut.phase > 0 ? 2.8 : 0));
  if (SETTINGS.hd) {
    const destE = Math.max(1, Math.round(96 * scale * dpr));
    const destP = Math.max(1, Math.round(140 * scale * dpr));
    if (!SPR_PRESENT || SPR_PRESENT.destE !== destE || SPR_PRESENT.destP !== destP) {
      const enemy: Partial<Record<EnemyId, HTMLCanvasElement[]>> = {};
      for (const kind of EIDS) {
        const frames = SPR.enemy[kind] || [];
        enemy[kind] = frames.map((fr) => downscaleC(fr, destE, destE));
      }
      SPR_PRESENT = { destE, destP, plant: SPR.plant.map((p) => downscaleC(p, destP, destP)), enemy };
    }
    c.imageSmoothingEnabled = false;
  }
  // plant: a still pot, foliage that grows over the campaign and sways from its base in the wind
  const wilt = 1 - clamp(s.lives / Math.max(1, s.maxLives), 0, 1);
  const pfr = plantFrame(s.strain, wilt, scale, dpr);
  const grow = 0.82 + 0.18 * clamp((s.wave - 1) / 20, 0, 1);
  const sway = (Math.sin(s.time * 1.1) * 0.05 + windAt(s.time, PLANT.x) * 0.035) * (1 - wilt * 0.45);
  if (s.mut) drawMutantPlant(c, s, wilt);
  c.save();
  c.translate(PLANT.x, PLANT.y);
  if (s.bc.shield > 0) {
    const pa = 0.35 + Math.sin(s.time * 2.4) * 0.12;
    c.strokeStyle = "rgba(240,208,96," + pa.toFixed(3) + ")"; c.lineWidth = 2; c.setLineDash([6, 5]);
    c.beginPath(); c.ellipse(0, 14, 44, 20, 0, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
  }
  drawPlantPot(c, wilt);
  c.translate(0, 6);
  c.transform(1, 0, -sway, 1, 0, 0);
  c.scale(grow, grow);
  if (pfr) {
    const sm = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = true;
    c.drawImage(pfr, -70, -90, 140, 140);
    c.imageSmoothingEnabled = sm;
  } else { c.translate(0, -6); drawPlant(c, wilt, s.time, s.strain, false); }
  c.restore();
  // crops planted before wave 1
  for (const cr of s.crops) {
    c.save(); c.translate(cr.x, cr.y);
    const showRing = CROPS[cr.kind].r > 0 && (s.planting || s.selCrop === cr.id);
    if (showRing) {
      const lav = cr.kind === "indicaCrop", net = cr.kind === "ruderalCrop";
      if (s.selCrop === cr.id) { c.fillStyle = lav ? "rgba(170,120,230,0.12)" : net ? "rgba(216,128,80,0.12)" : "rgba(255,220,90,0.10)"; c.beginPath(); c.arc(0, 0, CROPS[cr.kind].r, 0, Math.PI * 2); c.fill(); }
      c.setLineDash([5, 5]); c.strokeStyle = lav ? "rgba(196,160,255,0.75)" : net ? "rgba(232,150,96,0.75)" : "rgba(255,240,180,0.55)"; c.lineWidth = s.selCrop === cr.id ? 2.5 : 1.5; c.beginPath(); c.arc(0, 0, CROPS[cr.kind].r, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    }
    c.scale(1.3, 1.3);
    drawCrop(c, cr.kind, s.time + cr.id, clamp((s.time - cr.born) / 2.5, 0, 1));
    c.restore();
  }
  if (s.planting && s.placingCrop && s.hover) {
    const ok = canPlantAt(s, s.placingCrop, s.hover.x, s.hover.y) && s.crops.length < MAX_CROPS;
    drawRange(c, s.hover.x, s.hover.y, CROPS[s.placingCrop].r || 22, ok);
    c.globalAlpha = ok ? 0.85 : 0.45;
    c.save(); c.translate(s.hover.x, s.hover.y); c.scale(1.3, 1.3); drawCrop(c, s.placingCrop, s.time, 1); c.restore();
    c.globalAlpha = 1;
  }
  // hired help
  if (s.johnHere && !(s.revealed && s.waving && s.wave >= 40)) {
    c.save(); c.translate(JOHN_SPOT.x, JOHN_SPOT.y); drawFarmhand(c, "john", s.time, actFor("john", s)); c.restore();
  }
  if (s.joeHere && (!s.waving || !!s.cut)) {
    c.save(); c.translate(JOE_SPOT.x, JOE_SPOT.y); drawFarmhand(c, "joe", s.time + 1, actFor("joe", s)); c.restore();
  } else if (!s.revealed && !s.won40 && joeAwayFor(s.wave)) {
    c.fillStyle = "rgba(90,70,40,0.35)"; ellipse(c, JOE_SPOT.x, JOE_SPOT.y + 21, 21, 7.5); c.fill();
  }
  for (const tw of s.towers) {
    if (tw.kind !== "uv") continue;
    const st = statsFor(tw.kind, tw.a, tw.b);
    c.beginPath(); c.arc(tw.x, tw.y, st.range, 0, Math.PI * 2);
    c.fillStyle = "rgba(140,120,255,0.05)"; c.fill();
  }
  const rdt = clamp(s.time - REND_T, 0, 0.1);
  REND_T = s.time;
  if (REND_ANG.size > s.towers.length * 2 + 24) REND_ANG.clear();
  for (const tw of s.towers) {
    c.save();
    const punch = tw.anim || 0;
    // turn toward the target with easing instead of snapping
    let ra = REND_ANG.get(tw.id);
    if (ra === undefined) ra = tw.lastAng;
    let dA = tw.lastAng - ra;
    while (dA > Math.PI) dA -= Math.PI * 2;
    while (dA < -Math.PI) dA += Math.PI * 2;
    ra += dA * (1 - Math.exp(-rdt * 16));
    REND_ANG.set(tw.id, ra);
    c.translate(tw.x, tw.y);
    if (punch > 0) { const k = Math.sin(Math.PI * (punch / 0.32)) * 0.07; c.scale(1 + k, 1 - k * 0.7); }
    if (SETTINGS.hd) realContactShadow(c);
    drawTowerSprite(c, tw.kind, tw.a, tw.b, s.time, punch, ra);
    c.restore();
    if (s.selected === tw.id) drawRange(c, tw.x, tw.y, statsFor(tw.kind, tw.a, tw.b).range, true);
  }
  const ghostKind = s.pendingPlace ? s.pendingPlace.kind : (s.placing && s.hover ? s.placing : null);
  const ghostPt = s.pendingPlace ? { x: s.pendingPlace.x, y: s.pendingPlace.y } : (s.placing && s.hover ? s.hover : null);
  if (ghostKind && ghostPt) {
    const st = statsFor(ghostKind, 0, 0);
    const ok = canPlaceAt(s, ghostKind, ghostPt.x, ghostPt.y) && (isFreeStarter(s, ghostKind) || s.cash >= TDEF[ghostKind].cost);
    drawRange(c, ghostPt.x, ghostPt.y, st.range, ok);
    const pulse = s.pendingPlace && !s.pendingPlace.drag ? 0.72 + 0.16 * Math.sin(s.time * 6) : (ok ? 0.85 : 0.45);
    c.globalAlpha = pulse;
    c.save(); c.translate(ghostPt.x, ghostPt.y);
    drawTowerSprite(c, ghostKind, 0, 0, s.time, 0, 0);
    c.restore();
    c.globalAlpha = 1;
  }
  for (const pass of [false, true]) {
  for (const e of s.enemies) {
    if (e.flying !== pass) continue;
    if (!e.flying && s.crops.length && lavMul(s, e) < 1) drawLavSlowMark(c, e, s.time);
    if (e.camo) c.globalAlpha = 0.55;
    c.save();
    c.translate(e.x, e.y);
    c.rotate(e.ang);
    if (e.flying) c.translate(0, Math.sin(s.time * 10 + e.id) * -3);
    const frames = (SPR_PRESENT && SPR_PRESENT.enemy[e.kind]) || SPR.enemy[e.kind];
    const fr = frames ? frames[Math.floor(s.time * 10 + e.id) % frames.length] : null;
    if (fr) c.drawImage(fr, -48, -48, 96, 96);
    else drawEnemySprite(c, e.kind, s.time + e.id * 0.2, e.hitT > 0);
    c.restore();
    if (e.hitT > 0) { c.fillStyle = "rgba(255,255,255,0.4)"; ellipse(c, e.x, e.y, e.r + 3, e.r + 2); c.fill(); }
    c.globalAlpha = 1;
    if (e.hp < e.max || e.boss) {
      const w = Math.max(16, e.r * 2.2), h = e.boss ? 5 : 3;
      c.fillStyle = "rgba(0,0,0,0.55)"; c.fillRect(e.x - w / 2, e.y - e.r - 10, w, h);
      c.fillStyle = e.boss ? "#e8a03c" : (e.hp / e.max > 0.4 ? "#6bc96f" : "#e85d4c");
      c.fillRect(e.x - w / 2, e.y - e.r - 10, w * clamp(e.hp / e.max, 0, 1), h);
    }
  }
  }
  for (const sh of s.shots) {
    if (sh.kind === "beam") {
      const tgt = s.enemies.find((e) => e.id === sh.target);
      if (tgt) {
        c.strokeStyle = sh.color; c.lineWidth = 2; c.globalAlpha = 0.8;
        c.beginPath(); c.moveTo(sh.x, sh.y); c.lineTo(tgt.x, tgt.y); c.stroke();
        c.globalAlpha = 1;
      }
    } else if (sh.kind === "bullet") {
      c.fillStyle = sh.color; c.beginPath(); c.arc(sh.x, sh.y, sh.r, 0, Math.PI * 2); c.fill();
    }
  }
  for (const p of s.planes) drawPlane(c, p);
  for (const f of s.fx) {
    const k = 1 - f.t / f.max;
    c.globalAlpha = 1 - k;
    if (f.kind === "puff") {
      c.fillStyle = f.c; ellipse(c, f.x, f.y, f.r * (0.6 + k), f.r * (0.4 + k * 0.8)); c.fill();
    } else if (f.kind === "flash") {
      c.fillStyle = f.c; ellipse(c, f.x, f.y, f.r * (1 - k * 0.5), f.r * 0.6); c.fill();
    } else if (f.kind === "ring") {
      c.strokeStyle = f.c; c.lineWidth = 2; c.beginPath(); c.arc(f.x, f.y, f.r * (0.4 + k), 0, Math.PI * 2); c.stroke();
    } else if (f.kind === "slash") {
      c.strokeStyle = f.c; c.lineWidth = 3; c.beginPath();
      c.arc(f.x, f.y, f.r, (f.ang ?? 0) - 0.8, (f.ang ?? 0) + 0.8); c.stroke();
    } else if (f.kind === "splat") {
      c.fillStyle = f.c;
      c.beginPath(); c.arc(f.x, f.y, f.r * (0.5 + k * 0.6), 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(f.x + f.r * k * 0.6, f.y - f.r * k * 0.3, 4, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(f.x - f.r * k * 0.5, f.y + f.r * k * 0.2, 3, 0, Math.PI * 2); c.fill();
    } else if (f.kind === "spray") {
      const ang = f.ang ?? 0;
      c.save(); c.translate(f.x, f.y); c.rotate(ang);
      c.fillStyle = f.c; c.globalAlpha = (1 - k) * 0.5;
      ellipse(c, 12 + k * 20, 0, 14 + k * 16, 8 + k * 8); c.fill();
      c.restore();
    } else if (f.kind === "bug") {
      const ang = f.ang ?? 0;
      const d = easeOutCubic(k) * 28;
      drawLadybug(c, f.x + Math.cos(ang) * d, f.y + Math.sin(ang) * d - Math.sin(Math.PI * k) * 6, 4.6, ang, 1, s.time);
    } else {
      c.fillStyle = f.c; c.fillRect(f.x - 1, f.y - 1, 2, 2);
    }
    c.globalAlpha = 1;
  }
  for (const f of s.floats) {
    const k = 1 - f.t / f.max;
    c.globalAlpha = 1 - k;
    const bang = f.text.charCodeAt(f.text.length - 1) === 33;
    c.fillStyle = f.c; c.font = bang ? "bold 18px Georgia, serif" : "bold 13px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.strokeStyle = "rgba(0,0,0,0.55)"; c.lineWidth = 3;
    c.strokeText(f.text, f.x, f.y - k * 22);
    c.fillText(f.text, f.x, f.y - k * 22);
    c.globalAlpha = 1;
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  return { scale, ox, oy };
}

function worldFromEvent(el: HTMLCanvasElement, ev: { clientX: number; clientY: number }, view: { scale: number; ox: number; oy: number }): Pt {
  const r = el.getBoundingClientRect();
  const x = (ev.clientX - r.left - view.ox) / view.scale;
  const y = (ev.clientY - r.top - view.oy) / view.scale;
  return { x, y };
}

/* ---------- shop / seed descriptions ---------- */
const GOOD_VS: Record<TowerId, string> = {
  ladybug: "Best on mites, aphids and inchworms early on.",
  neem: "Good on packs — the oil cone slows everything it coats.",
  sticky: "Sits on the path at a bend to slow a line of pests; sees mildew.",
  scarecrow: "Picks off single tough pests from long range.",
  mantis: "Hard melee hits on anything that walks past close by.",
  predatory: "Wears down tanky pests with damage over time.",
  uv: "The answer to mildew: reveals and burns hidden pests, hits flyers.",
  duster: "Blankets crowds along the path from the air, flyers too.",
  hummingbird: "Fast, long-reaching jabs that are great against flyers.",
  garlic: "Best at a bend where pests bunch up — it slows whole packs at once.",
  martin: "The early answer to gnats and locusts. Useless on ground pests until Ground Swoop.",
  burdock: "Pairs with your hard hitters: burred pests take extra damage from every tower.",
};
function fmtS(n: number): string { return (Math.round(n * 100) / 100).toString(); }
/** One plain line of key numbers for a tower at a given tier. */
function towerStatLine(kind: TowerId, a = 0, b = 0, withCost = true): string {
  const d = TDEF[kind], st = statsFor(kind, a, b);
  const parts: string[] = [];
  if (withCost) parts.push("$" + d.cost);
  if (kind === "duster") parts.push("plane every " + fmtS(st.planeCd) + "s", st.planeN + " drops × " + st.planeDmg + " dmg");
  else if (kind === "sticky") parts.push("on the path", st.permanent ? "never wears out" : st.charges + " catches", st.dmg > 1 ? st.dmg + " dmg" : "");
  else {
    parts.push("range " + st.range, "every " + fmtS(st.rof) + "s", st.dmg + " dmg");
    if (st.targets > 1) parts.push("up to " + st.targets + " targets");
  }
  if (st.dot > 0) parts.push("+" + st.dot + "/s for " + fmtS(st.dotT) + "s");
  if (st.slow > 0) parts.push("slows " + Math.round(st.slow * 100) + "%");
  if (st.stun > 0) parts.push("stuns");
  if (st.burr > 0) parts.push("burrs +" + Math.round(st.burr * 100) + "% dmg taken for " + fmtS(st.burrT) + "s");
  if (st.pierce > 0) parts.push("pierces armor");
  parts.push(st.airOnly ? "flyers only" : st.air ? "hits flyers" : "can't hit flyers");
  if (st.camo) parts.push("sees mildew");
  return parts.filter(Boolean).join(" · ");
}
/** What changes with the next tier on a path, in plain words. */
function upgradeDeltaLine(kind: TowerId, a: number, b: number, path: 0 | 1): string {
  const s0 = statsFor(kind, a, b), s1 = statsFor(kind, path === 0 ? a + 1 : a, path === 1 ? b + 1 : b);
  const out: string[] = [];
  if (s1.range !== s0.range) out.push("range " + s0.range + "→" + s1.range);
  if (s1.rof !== s0.rof && kind !== "sticky") out.push("every " + fmtS(s0.rof) + "s→" + fmtS(s1.rof) + "s");
  if (s1.dmg !== s0.dmg) out.push("dmg " + s0.dmg + "→" + s1.dmg);
  if (s1.planeDmg !== s0.planeDmg) out.push("drop dmg " + s0.planeDmg + "→" + s1.planeDmg);
  if (s1.planeN !== s0.planeN) out.push("drops " + s0.planeN + "→" + s1.planeN);
  if (s1.targets !== s0.targets) out.push("targets " + s0.targets + "→" + s1.targets);
  if (s1.dot !== s0.dot) out.push("poison " + s0.dot + "→" + s1.dot + "/s");
  if (s1.slow !== s0.slow) out.push("slow " + Math.round(s0.slow * 100) + "→" + Math.round(s1.slow * 100) + "%");
  if (s1.stun > s0.stun) out.push("stun " + fmtS(s1.stun) + "s");
  if (s1.burr !== s0.burr) out.push("burr +" + Math.round(s0.burr * 100) + "→" + Math.round(s1.burr * 100) + "%");
  if (s1.splash !== s0.splash && kind === "burdock") out.push("burrs burst " + s1.splash);
  if (s1.pierce > s0.pierce) out.push("armor pierce " + s1.pierce);
  if (s1.charges !== s0.charges && kind === "sticky") out.push(s1.permanent ? "never wears out" : "catches " + s0.charges + "→" + s1.charges);
  if (s1.air && !s0.air) out.push("now hits flyers");
  if (s0.airOnly && !s1.airOnly) out.push("now hits ground pests too");
  if (s1.camo && !s0.camo) out.push("now sees mildew");
  return out.join(" · ");
}
/** Title + two short lines for the bottom-bar description popover. */
/** Item-card note on the Indica + Sativa synergy. */
function entLine(st?: Strain): string {
  if (st === "sativa") return " 🌀 Entourage (own Indica too, e.g. the wave-10 mutation): its hits on calmed pests deal +20% and build Haze Bursts.";
  if (st === "indica") return " 🌀 Entourage (own Sativa too, e.g. the wave-10 mutation): pests it calms take +20% from energized towers.";
  return "";
}
function itemInfo(key: string): { title: string; line1: string; line2: string } | null {
  const [kind, id] = key.split(":");
  if (kind === "tower" && TIDS.indexOf(id as TowerId) >= 0) {
    const d = TDEF[id as TowerId];
    return { title: d.name + (d.strain ? " · " + STRAINS[d.strain].name + " only" : ""), line1: d.role + " " + GOOD_VS[d.id] + entLine(d.strain), line2: towerStatLine(d.id) };
  }
  if (kind === "crop" && CIDS.indexOf(id as CropId) >= 0) {
    const c = CROPS[id as CropId];
    const line2 = c.r > 0 ? "Planted before wave 1 · reach " + c.r + (c.id === "indicaCrop" ? " · ground pests only" : c.id === "ruderalCrop" ? " · every pest in the ring, flyers too" : " · affects towers inside the ring") : "Planted before wave 1 · works from anywhere on the farm";
    return { title: c.name + (c.strain ? " · " + STRAINS[c.strain].name + " only" : ""), line1: c.desc + entLine(c.strain), line2 };
  }
  return null;
}

/* ---------- React app ---------- */
function CropIcon({ kind }: { kind: CropId }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    el.width = 40 * dpr; el.height = 36 * dpr;
    const c = el.getContext("2d"); if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, 40, 36);
    c.translate(20, 24);
    c.scale(0.95, 0.95);
    drawCrop(c, kind, 0, 1);
  }, [kind]);
  return <canvas ref={ref} style={{ width: 40, height: 36, flex: "0 0 auto" }} />;
}

type Hud = {
  screen: Screen; cash: number; lives: number; maxLives: number; wave: number; waving: boolean; speed: number;
  placing: TowerId | null; pendingPlace: PendingPlace | null; selected: number | null; john: JohnMsg | null; intro: boolean; won40: boolean;
  over: boolean; toast: string; startBanner: string; exitAsk: boolean; exitScreen: boolean; saveOpen: boolean; confirmNew: boolean; confirmRestart: boolean; hasSave: boolean;
  codeMsg: string; showingHelp: boolean; freeUsed: boolean; cut: Cutscene | null; hd: boolean;
  strain: Strain | null; planting: boolean; crops: number; placingCrop: CropId | null;
  blessOffer: BlessPick[] | null; blessings: BlessPick[]; bc: BlessCharges; dusting: boolean; blessKey: string;
  mut: Strain | null; mutOffer: Strain[] | null; ent: boolean;
  mode: GameMode; look: FpsLookSettings;
};

const INIT_HUD: Hud = {
  screen: "title", cash: 0, lives: 0, maxLives: START_LIVES, wave: 1, waving: false, speed: 1,
  placing: null, pendingPlace: null, selected: null, john: null, intro: false, won40: false, over: false, toast: "", startBanner: "",
  exitAsk: false, exitScreen: false, saveOpen: false, confirmNew: false, confirmRestart: false, hasSave: false, codeMsg: "", showingHelp: false, freeUsed: false, cut: null, hd: SETTINGS.hd,
  strain: null, planting: false, crops: 0, placingCrop: null,
  blessOffer: null, blessings: [], bc: { tier: 0, dust: 0, lasso: 0, shield: 0 }, dusting: false, blessKey: "",
  mut: null, mutOffer: null, ent: false,
  mode: SETTINGS.mode, look: { ...SETTINGS.look },
};

function snapHud(s: Sim | null, extra: Partial<Hud> = {}): Hud {
  const base: Hud = { ...INIT_HUD, hasSave: !!loadSaved(), hd: SETTINGS.hd, mode: SETTINGS.mode, look: { ...SETTINGS.look }, ...extra };
  if (!s) return { ...base, screen: extra.screen ?? "title", showingHelp: extra.showingHelp === true || extra.screen === "help" };
  return {
    ...base,
    screen: extra.showingHelp ? "help" : s.screen, cash: s.cash, lives: s.lives, maxLives: s.maxLives, wave: s.wave, waving: s.waving,
    speed: s.speed, placing: s.placing, pendingPlace: s.pendingPlace, selected: s.selected, john: s.john, intro: s.intro, won40: s.won40, over: s.over,
    showingHelp: extra.showingHelp === true, freeUsed: s.freeUsed, cut: s.cut,
    strain: s.strain, planting: s.planting, crops: s.crops.length, placingCrop: s.placingCrop,
    blessOffer: s.blessOffer ? s.blessOffer.map((b) => ({ ...b })) : null, blessings: s.blessings.map((b) => ({ ...b })), bc: { ...s.bc }, dusting: s.dustT > 0, blessKey: blessKeyOf(s),
    mut: s.mut, mutOffer: s.mutOffer ? s.mutOffer.slice() : null, ent: entourageOn(s),
    mode: s.fpsMode ? "fps" : "td", look: { ...SETTINGS.look },
  };
}

function copyCode(text: string, done: (ok: boolean) => void): void {
  if (!text) { done(false); return; }
  let reported = false;
  const report = (ok: boolean): void => { if (reported) return; reported = true; done(ok); };
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.left = "-9999px";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    if (ok) { report(true); return; }
  } catch { /* fall through */ }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(() => report(true), () => report(false));
      return;
    }
  } catch { /* ignore */ }
  report(false);
}

let LEAVING = false;
let TRAP_OK = false;
function trapBack(): void { try { window.history.pushState({ cjcdTrap: Date.now() }, ""); TRAP_OK = true; } catch { TRAP_OK = false; } }
function isStandalonePwa(): boolean {
  try { if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true; } catch { /* ignore */ }
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}
function tryCloseShell(): void {
  try { window.close(); } catch { /* ignore */ }
  const nav = window.navigator as Navigator & { standalone?: boolean; app?: { exitApp?: () => void } };
  const android = /Android/i.test(nav.userAgent || "");
  if (isStandalonePwa() && android) {
    try { nav.app?.exitApp?.(); } catch { /* ignore */ }
    try {
      const n = window.history.length - 1;
      if (n > 0) window.history.go(-n);
    } catch { /* ignore */ }
  }
}

/* ---------- first-person controller menu navigation ---------- */
/** Menus / modals the Xbox controller can drive in first-person mode, highest priority first. */
const FPS_MENU_IDS = [
  "exit-screen", "exit-ask", "save-sheet", "restart-confirm", "help",
  "john-intro", "joe-hello", "joe-reveal",
  "strain-pick", "bless-card", "mut-card",
  "fps-build-menu", "fps-lab-modal", "fps-shop", "fps-look-modal", "fps-tower-modal",
  "paused", "victory", "defeat",
];
interface FpsNavState { menu: string | null; idx: number; dir: number; repeatT: number; el: HTMLElement | null }
function fpsOpenMenu(): { id: string; root: HTMLElement } | null {
  if (typeof document === "undefined") return null;
  for (const id of FPS_MENU_IDS) {
    const el = document.querySelector('[data-testid="' + id + '"]') as HTMLElement | null;
    if (el) return { id, root: el };
  }
  return null;
}
function fpsMenuItems(root: HTMLElement): HTMLElement[] {
  const all = Array.from(root.querySelectorAll<HTMLElement>('button, a[href], input[type="range"], input[type="checkbox"]'));
  return all.filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}
function fpsMarkFocus(nav: FpsNavState, items: HTMLElement[]): void {
  if (nav.el && !items.includes(nav.el)) { nav.el.style.outline = ""; nav.el.style.outlineOffset = ""; nav.el.style.boxShadow = ""; nav.el = null; }
  for (const it of items) if (it !== items[nav.idx] && it.style.outline) { it.style.outline = ""; it.style.outlineOffset = ""; it.style.boxShadow = ""; }
  const el = items[nav.idx];
  if (!el) return;
  el.style.outline = "3px solid #ffe066";
  el.style.outlineOffset = "2px";
  el.style.boxShadow = "0 0 0 6px rgba(255,224,102,0.35)";
  if (nav.menu === "fps-build-menu") el.focus();
  nav.el = el;
  try { el.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch { /* ignore */ }
}
function fpsClearFocus(nav: FpsNavState): void {
  if (nav.el) { nav.el.style.outline = ""; nav.el.style.outlineOffset = ""; nav.el.style.boxShadow = ""; }
  nav.el = null; nav.menu = null; nav.idx = 0; nav.dir = 0; nav.repeatT = 0;
}
function fpsAdjustControl(el: HTMLElement, delta: number): boolean {
  const inp = el as HTMLInputElement;
  if (inp.tagName !== "INPUT" || inp.type !== "range") return false;
  const step = parseFloat(inp.step || "1") || 1;
  const min = parseFloat(inp.min || "0"), max = parseFloat(inp.max || "100");
  const next = Math.min(max, Math.max(min, (parseFloat(inp.value) || 0) + delta * step));
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (setter) setter.call(inp, String(Math.round(next * 1000) / 1000)); else inp.value = String(next);
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  inp.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

export default function CowboyJohnsCropDefense() {
  const theme = useGrokTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const johnCv = useRef<HTMLCanvasElement>(null);
  const sim = useRef<Sim | null>(null);
  const view = useRef({ scale: 1, ox: 0, oy: 0 });
  const [hud, setHud] = useState<Hud>(() => ({ ...INIT_HUD, hasSave: !!loadSaved(), hd: SETTINGS.hd }));
  /** Bottom-bar description popover: "tower:<id>" or "crop:<id>". Hidden on tap-away and once the item is placed. */
  const [info, setInfo] = useState<string | null>(null);
  useEffect(() => {
    if (!info) return;
    const away = (ev: PointerEvent): void => {
      const el = ev.target as Element | null;
      if (el && el.closest && el.closest("[data-keepinfo]")) return;
      setInfo(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [info]);
  const [vp, setVp] = useState({ w: typeof window !== "undefined" ? window.innerWidth : 390, h: typeof window !== "undefined" ? window.innerHeight : 844 });
  const [paste, setPaste] = useState("");
  const hudRef = useRef(hud);
  hudRef.current = hud;
  const bump = useCallback((extra: Partial<Hud> = {}): void => {
    setHud((h) => snapHud(sim.current, { ...h, toast: extra.toast ?? h.toast, startBanner: extra.startBanner ?? h.startBanner, exitAsk: extra.exitAsk ?? h.exitAsk, exitScreen: extra.exitScreen ?? h.exitScreen, saveOpen: extra.saveOpen ?? h.saveOpen, confirmNew: extra.confirmNew ?? h.confirmNew, confirmRestart: extra.confirmRestart ?? h.confirmRestart, codeMsg: extra.codeMsg ?? h.codeMsg, showingHelp: extra.showingHelp ?? h.showingHelp, hd: extra.hd ?? h.hd, hasSave: !!loadSaved(), ...extra }));
  }, []);
  const toast = useCallback((t: string): void => { bump({ toast: t }); window.setTimeout(() => { setHud((h) => h.toast === t ? { ...h, toast: "" } : h); }, 2400); }, [bump]);
  const announceStart = useCallback((kind: "new" | "restart"): void => {
    const startBanner = kind === "restart" ? "Restarted · Wave 1" : "New game · Wave 1";
    const msg = kind === "restart" ? "Restarted from wave 1." : "New game started.";
    bump({ startBanner, toast: msg });
    window.setTimeout(() => { setHud((h) => h.startBanner === startBanner ? { ...h, startBanner: "" } : h); }, 2500);
    window.setTimeout(() => { setHud((h) => h.toast === msg ? { ...h, toast: "" } : h); }, 2400);
  }, [bump]);

  const fpsCanvasRef = useRef<HTMLCanvasElement>(null);
  const fpsRendererRef = useRef<FpsWorldRenderer | null>(null);
  const fpsPadRef = useRef<FpsGamepadPoller>(new FpsGamepadPoller());
  const fpsInputRef = useRef({
    keys: new Set<string>(),
    mouseDx: 0,
    mouseDy: 0,
    mouseShoot: false,
    mouseAim: false,
    touchMoveX: 0,
    touchMoveY: 0,
    touchFire: false,
    jumpQueued: false,
    meleeQueued: false,
    dragId: -1,
    lastX: 0,
    lastY: 0,
  });
  const [fpsShopOpen, setFpsShopOpen] = useState(false);
  const [fpsLabOpen, setFpsLabOpen] = useState(false);
  const [fpsBuildMenuOpen, setFpsBuildMenuOpen] = useState(false);
  const [fpsLookOpen, setFpsLookOpen] = useState(false);
  const [fpsInspectId, setFpsInspectId] = useState<number | null>(null);
  const [, setFpsTick] = useState(0);
  const fpsModalRef = useRef({ shop: false, lab: false, buildMenu: false, look: false, inspect: null as number | null });
  const fpsNavRef = useRef<FpsNavState>({ menu: null, idx: 0, dir: 0, repeatT: 0, el: null });
  fpsModalRef.current = { shop: fpsShopOpen, lab: fpsLabOpen, buildMenu: fpsBuildMenuOpen, look: fpsLookOpen, inspect: fpsInspectId };

  const setModePref = useCallback((m: GameMode): void => {
    SETTINGS.mode = m;
    saveSettings();
    const s = sim.current;
    if (s) {
      s.fpsMode = m === "fps";
      if (s.fpsMode && s.strain && s.planting) s.planting = false;
      persist(s);
    }
    bump({ mode: m });
  }, [bump]);

  const updateLookPref = useCallback((patch: Partial<FpsLookSettings>): void => {
    SETTINGS.look = normalizeLookSettings({ ...SETTINGS.look, ...patch });
    saveSettings();
    bump({ look: { ...SETTINGS.look } });
  }, [bump]);

  const resetLookPref = useCallback((): void => {
    SETTINGS.look = { ...DEFAULT_FPS_LOOK };
    saveSettings();
    bump({ look: { ...SETTINGS.look } });
  }, [bump]);

  const makeFpsCombatCb = (s: Sim) => ({
    isCamoDetected: (e: FpsSimEnemy) => {
      for (const tw of s.towers) {
        const st = statsFor(tw.kind, tw.a, tw.b);
        if (st.detectAura > 0 && dist(tw.x, tw.y, e.x, e.y) <= st.detectAura) return true;
      }
      return false;
    },
    damageEnemy: (e: FpsSimEnemy, raw: number, pierce: number, bonus: number) => {
      const real = e as unknown as Enemy;
      const wasAlive = real.hp > 0;
      applyDmg(s, real, raw, pierce, bonus);
      if (wasAlive && real.hp <= 0) { killEnemy(s, real, null); return true; }
      return false;
    },
    onHint: (msg: string) => { s.fps.hintText = msg; s.fps.hintT = 2.4; },
    onEnemyKilled: (e: FpsSimEnemy) => { maybeDropPowerup(s.fps, e); },
  });

  const fpsShootOnce = useCallback((s: Sim): { fired: boolean; hits: number; kills: number } => {
    const perks = getCombinedStrainPerks(s.strain, s.mut);
    return fireFpsGun(s.fps, s.enemies as unknown as FpsSimEnemy[], perks, s.time, makeFpsCombatCb(s));
  }, []);

  const fpsMeleeOnce = useCallback((s: Sim): { swung: boolean; hits: number; kills: number; damage: number } => {
    const perks = getCombinedStrainPerks(s.strain, s.mut);
    return performFpsMelee(s.fps, s.enemies as unknown as FpsSimEnemy[], perks, s.time, makeFpsCombatCb(s));
  }, []);

  const fpsInteractNow = useCallback((): boolean => {
    const s = sim.current;
    if (!s || !s.fpsMode) return false;
    const res = performWorldInteract(s.fps.worldLife, s.cash, {
      deltaCash: (d) => { s.cash = Math.max(0, s.cash + d); },
      onHint: (txt) => { s.fps.hintText = txt; s.fps.hintT = 3.0; },
      onOpenLab: () => { setFpsLabOpen(true); document.exitPointerLock?.(); },
    });
    if (res.ok) { persist(s); bump(); }
    return res.ok;
  }, [bump]);

  const fpsBuildOrUpgradeLabNow = useCallback((): boolean => {
    const s = sim.current;
    if (!s || !s.fpsMode) return false;
    const res = buildOrUpgradeLab(s.fps.worldLife, s.cash, (d) => { s.cash = Math.max(0, s.cash + d); });
    s.fps.hintText = res.msg; s.fps.hintT = 3.2;
    if (res.ok) { persist(s); bump(); }
    return res.ok;
  }, [bump]);

  const fpsSupplyLabNow = useCallback((): boolean => {
    const s = sim.current;
    if (!s || !s.fpsMode) return false;
    const res = supplyTheLab(s.fps.worldLife);
    s.fps.hintText = res.msg; s.fps.hintT = 2.8;
    if (res.ok) { persist(s); bump(); }
    return res.ok;
  }, [bump]);

  const fpsSellLabBatchesNow = useCallback((): number => {
    const s = sim.current;
    if (!s || !s.fpsMode) return 0;
    const res = sellLabBatches(s.fps.worldLife, (d) => { s.cash = Math.max(0, s.cash + d); });
    s.fps.hintText = res.msg; s.fps.hintT = 3.0;
    if (res.ok) { persist(s); bump(); }
    return res.earn;
  }, [bump]);

  const trySetFpsShopOpen = useCallback((wantOpen: boolean): boolean => {
    if (!wantOpen) {
      setFpsShopOpen(false);
      return true;
    }
    const s = sim.current;
    if (!s || !s.fpsMode) return false;
    if (!canOpenFpsShop(s.fps)) {
      s.fps.hintText = "Walk inside Cowboy John Shop behind the hemp plant to shop!";
      s.fps.hintT = 2.8;
      toast("Walk inside Cowboy John Shop behind the plant!");
      bump();
      return false;
    }
    setFpsShopOpen(true);
    return true;
  }, [bump, toast]);

  const fpsPlaceNow = useCallback((s: Sim): boolean => {
    const kind = s.fps.build.towerKind;
    if (!s.fps.build.active || !kind) return false;
    if (kind === "wall") {
      const def = getWallTierDef(s.fps.gun.wallTier);
      if (s.cash < def.cost) { s.fps.hintText = "Not enough cash for " + def.name + " ($" + def.cost + ")."; s.fps.hintT = 1.8; return false; }
      const wx = simToFpsX(s.fps.build.previewX);
      const wz = simToFpsZ(s.fps.build.previewY);
      const w = placeFpsWall(s.fps, wx, wz, s.fps.build.previewYaw);
      if (w) {
        s.cash -= def.cost;
        s.fps.build.active = false;
        s.fps.build.towerKind = null;
        s.dirty = true;
        persist(s);
        toast("Built " + def.name + "!");
        bump();
        return true;
      }
      s.fps.hintText = "Cannot place wall here.";
      s.fps.hintT = 1.6;
      return false;
    }
    const tid = kind as TowerId;
    const tw = placeTower(s, tid, s.fps.build.previewX, s.fps.build.previewY);
    if (tw) {
      s.fps.build.active = false;
      s.fps.build.towerKind = null;
      toast("Placed " + TDEF[tid].name + "!");
      bump();
      return true;
    }
    s.fps.hintText = "Cannot place here or not enough cash.";
    s.fps.hintT = 1.6;
    return false;
  }, [bump, toast]);

  const fpsBuyGun = useCallback((id: GunUpgradeId): boolean => {
    const s = sim.current; if (!s) return false;
    const cost = gunUpgradeCost(s.fps.gun, id);
    if (cost === null || isGunUpgradeLockedByShopTier(s.fps.gun, id) || s.cash < cost) return false;
    s.cash -= cost;
    s.fps.gun[id] += 1;
    s.dirty = true;
    persist(s);
    toast("Upgraded " + (GUN_UPGRADES.find((u) => u.id === id)?.name ?? id) + "!");
    bump();
    return true;
  }, [bump, toast]);

  const fpsBuyOrEquipWeapon = useCallback((rawId: FpsWeaponId | string): boolean => {
    const s = sim.current; if (!s) return false;
    const id = normalizeWeaponId(rawId);
    const def = FPS_WEAPON_MAP[id];
    if (!def) return false;
    if (s.fps.gun.ownedWeapons.includes(id)) {
      s.fps.gun.weapon = id;
      s.fps.player.reloadingT = 0;
      persist(s);
      toast("Equipped " + def.name + "!");
      bump();
      return true;
    }
    if (def.shopTier > s.fps.gun.shopTier || s.cash < def.cost) return false;
    s.cash -= def.cost;
    s.fps.gun.ownedWeapons.push(id);
    s.fps.gun.weapon = id;
    s.fps.gun.ammoMag[id] = def.magSize;
    s.fps.gun.ammoReserve[id] = def.maxReserve;
    s.fps.player.reloadingT = 0;
    s.dirty = true;
    persist(s);
    toast("Bought & equipped " + def.name + "!");
    bump();
    return true;
  }, [bump, toast]);

  const fpsCycleWeapon = useCallback((dir: 1 | -1 = 1): void => {
    const s = sim.current; if (!s) return;
    const owned = s.fps.gun.ownedWeapons;
    if (owned.length <= 1) return;
    const idx = owned.indexOf(s.fps.gun.weapon);
    const next = owned[(idx + dir + owned.length) % owned.length];
    s.fps.gun.weapon = next;
    s.fps.hintText = "Equipped: " + (FPS_WEAPON_MAP[next]?.name ?? next);
    s.fps.hintT = 1.6;
    bump();
  }, [bump]);

  const fpsUpgradeShopTier = useCallback((): boolean => {
    const s = sim.current; if (!s) return false;
    const next = FPS_SHOP_TIERS.find((t) => t.tier === s.fps.gun.shopTier + 1);
    if (!next || s.cash < next.cost) return false;
    s.cash -= next.cost;
    s.fps.gun.shopTier = next.tier;
    s.dirty = true;
    persist(s);
    toast("Unlocked " + next.name + "!");
    bump();
    return true;
  }, [bump, toast]);

  const fpsUpgradeWalls = useCallback((): boolean => {
    const s = sim.current; if (!s) return false;
    const next = FPS_WALL_TIERS.find((t) => t.tier === s.fps.gun.wallTier + 1);
    if (!next || s.cash < next.upgradeCost) return false;
    s.cash -= next.upgradeCost;
    upgradeAllFpsWalls(s.fps, next.tier);
    s.dirty = true;
    persist(s);
    toast("Upgraded ALL walls to Lv " + next.tier + " · " + next.name + "!");
    bump();
    return true;
  }, [bump, toast]);

  const fpsBuyAmmo = useCallback((all = false): boolean => {
    const s = sim.current; if (!s) return false;
    const disc = s.fps.gun.shopTier >= 3 ? 0.85 : 1.0;
    if (all) {
      const cost = Math.max(15, Math.round(s.fps.gun.ownedWeapons.reduce((acc, wid) => acc + (FPS_WEAPON_MAP[wid]?.ammoRefillCost ?? 20), 0) * 0.75 * disc));
      if (s.cash < cost) return false;
      if (!refillAllFpsAmmo(s.fps)) return false;
      s.cash -= cost;
      persist(s);
      toast("Refilled ammo for all guns!");
      bump();
      return true;
    }
    const wid = normalizeWeaponId(s.fps.gun.weapon);
    const wep = FPS_WEAPON_MAP[wid];
    const cost = Math.max(10, Math.round(wep.ammoRefillCost * disc));
    if (s.cash < cost) return false;
    if (!refillFpsWeaponAmmo(s.fps, wid)) return false;
    s.cash -= cost;
    persist(s);
    toast("Refilled " + wep.short + " ammo!");
    bump();
    return true;
  }, [bump, toast]);

  const fpsBuyConsumable = useCallback((kind: FpsConsumableKind): boolean => {
    const s = sim.current; if (!s) return false;
    const def = FPS_CONSUMABLES[kind];
    const disc = s.fps.gun.shopTier >= 3 ? 0.85 : 1.0;
    const cost = Math.round(def.cost * disc);
    const cur = kind === "grenade" ? s.fps.gun.grenades : s.fps.gun.lures;
    if (cur >= def.maxCarry || s.cash < cost) return false;
    s.cash -= cost;
    if (kind === "grenade") s.fps.gun.grenades += 1;
    else s.fps.gun.lures += 1;
    s.dirty = true;
    persist(s);
    toast("Bought " + def.name + "!");
    bump();
    return true;
  }, [bump, toast]);

  const fpsReloadNow = useCallback((): boolean => {
    const s = sim.current; if (!s) return false;
    const ok = startFpsReload(s.fps);
    if (ok) bump();
    return ok;
  }, [bump]);

  const fpsThrowNow = useCallback((kind: FpsConsumableKind): boolean => {
    const s = sim.current; if (!s) return false;
    const th = throwFpsConsumable(s.fps, kind);
    bump();
    return !!th;
  }, [bump]);

  const fpsBuySupply = useCallback((kind: "fertilizer" | "overdrive" | "medkit"): boolean => {
    const s = sim.current; if (!s) return false;
    const disc = s.fps.gun.shopTier >= 3 ? 0.85 : 1.0;
    if (kind === "fertilizer") {
      const cost = Math.round(120 * disc);
      if (s.cash < cost || s.lives >= s.maxLives) return false;
      s.cash -= cost;
      s.lives = Math.min(s.maxLives, s.lives + 15);
      persist(s);
      toast("+15 Plant HP!");
      bump();
      return true;
    }
    if (kind === "medkit") {
      const cost = Math.round(90 * disc);
      if (s.cash < cost || s.fps.player.hp >= s.fps.player.maxHp) return false;
      s.cash -= cost;
      s.fps.player.hp = Math.min(s.fps.player.maxHp, s.fps.player.hp + 50);
      persist(s);
      toast("+50 Player HP!");
      bump();
      return true;
    }
    const cost = Math.round(150 * disc);
    if (s.cash < cost) return false;
    s.cash -= cost;
    s.fps.player.overdriveT = Math.max(s.fps.player.overdriveT, 15);
    persist(s);
    toast("Ammo Overdrive active for 15s!");
    bump();
    return true;
  }, [bump, toast]);

  /**
   * Drive an open first-person menu with the controller: D-pad / left stick move the highlight,
   * A activates, B goes back / closes. Returns true when a menu consumed the input.
   */
  const stepFpsMenuNav = (s: Sim, pad: ReturnType<FpsGamepadPoller["poll"]>, dt: number): boolean => {
    const nav = fpsNavRef.current;
    const found = fpsOpenMenu();
    if (!found) {
      if (nav.menu !== null || nav.el) fpsClearFocus(nav);
      return false;
    }
    const items = fpsMenuItems(found.root);
    if (nav.menu !== found.id) {
      fpsClearFocus(nav);
      nav.menu = found.id;
      nav.idx = 0;
      // Pause menu: start on Resume. Otherwise first item.
      if (found.id === "paused") {
        const i = items.findIndex((el) => el.getAttribute("data-testid") === "resume");
        if (i >= 0) nav.idx = i;
      } else if (found.id === "fps-build-menu") {
        const i = items.findIndex((el) => el.getAttribute("data-testid") === "fps-build-pick-wall");
        if (i >= 0) nav.idx = i;
      }
    }
    if (items.length === 0) return true;
    if (nav.idx >= items.length) nav.idx = items.length - 1;
    if (nav.idx < 0) nav.idx = 0;

    // Direction: D-pad edges, or left stick with hold-to-repeat.
    let step = 0;
    let horiz = 0;
    if (pad.justDDown || pad.justDRight) { step = 1; horiz = pad.justDRight ? 1 : 0; }
    else if (pad.justDUp || pad.justDLeft) { step = -1; horiz = pad.justDLeft ? -1 : 0; }
    const stick = Math.abs(pad.moveX) > Math.abs(pad.moveY) ? pad.moveX : pad.moveY;
    const stickDir = stick > 0.55 ? 1 : stick < -0.55 ? -1 : 0;
    const stickHoriz = Math.abs(pad.moveX) > Math.abs(pad.moveY) && stickDir !== 0 ? stickDir : 0;
    if (step === 0 && stickDir !== 0) {
      if (nav.dir !== stickDir) { step = stickDir; horiz = stickHoriz; nav.repeatT = 0.42; }
      else {
        nav.repeatT -= dt;
        if (nav.repeatT <= 0) { step = stickDir; horiz = stickHoriz; nav.repeatT = 0.16; }
      }
    }
    if (stickDir === 0) nav.dir = 0; else nav.dir = stickDir;
    if (pad.justDDown || pad.justDRight || pad.justDUp || pad.justDLeft) { nav.repeatT = 0.42; }

    const cur = items[nav.idx];
    if (step !== 0 && horiz !== 0 && cur && fpsAdjustControl(cur, horiz)) {
      // Slider adjusted with left/right.
    } else if (step !== 0) {
      nav.idx = (nav.idx + step + items.length) % items.length;
    }

    if (pad.justA) {
      const el = items[nav.idx];
      if (el) {
        if ((el as HTMLInputElement).type === "range") { /* sliders use left/right */ }
        else el.click();
      }
      fpsClearFocusKeepMenu(nav);
      bump();
      return true;
    }
    if (found.id === "fps-build-menu" && pad.justY) { setFpsBuildMenuOpen(false); fpsClearFocus(nav); bump(); return true; }
    if (pad.justB || pad.justStart) {
      const byTest = (t: string): HTMLElement | undefined => items.find((el) => el.getAttribute("data-testid") === t);
      let handled = false;
      if (found.id === "fps-build-menu") { setFpsBuildMenuOpen(false); handled = true; }
      else if (found.id === "fps-lab-modal") { setFpsLabOpen(false); handled = true; }
      else if (found.id === "fps-shop") { setFpsShopOpen(false); handled = true; }
      else if (found.id === "fps-look-modal") { setFpsLookOpen(false); handled = true; }
      else if (found.id === "fps-tower-modal") { setFpsInspectId(null); handled = true; }
      else if (found.id === "paused" && pad.justStart) { s.screen = "play"; handled = true; }
      else if (found.id === "paused") { s.screen = "play"; handled = true; }
      else {
        const back = byTest("resume") ?? byTest("stay") ?? items.find((el) => /^\s*(back|close|done|cancel)/i.test(el.textContent || ""));
        if (back && found.id !== "strain-pick" && found.id !== "bless-card" && found.id !== "mut-card") { back.click(); handled = true; }
      }
      if (handled) { fpsClearFocus(nav); bump(); }
      else fpsMarkFocus(nav, items);
      return true;
    }
    fpsMarkFocus(nav, items);
    return true;
  };
  const fpsClearFocusKeepMenu = (nav: FpsNavState): void => {
    if (nav.el) { nav.el.style.outline = ""; nav.el.style.outlineOffset = ""; nav.el.style.boxShadow = ""; }
    nav.el = null;
  };

  const stepFpsFrame = useCallback((s: Sim, dt: number): void => {
    const inp = fpsInputRef.current;
    const pad = fpsPadRef.current.poll(SETTINGS.look.deadzone);
    s.fps.padConnected = pad.connected;
    s.fps.padName = pad.name;

    // Menus & modals (strain picker, John's dialogs, blessings, mutation, shop, look, pause, ...)
    if (s.cut && s.screen === "play" && (pad.justA || pad.justB || pad.justStart)) {
      skipCutscene(s); bump();
      inp.mouseDx = 0; inp.mouseDy = 0;
      return;
    }
    const menuOpen = s.screen !== "play" || !!s.john?.modal || !s.strain || !!s.blessOffer || !!s.mutOffer || !!s.cut
      || fpsModalRef.current.shop || fpsModalRef.current.lab || fpsModalRef.current.buildMenu || fpsModalRef.current.look || fpsModalRef.current.inspect !== null
      || hudRef.current.exitAsk || hudRef.current.saveOpen || hudRef.current.confirmRestart || hudRef.current.showingHelp || hudRef.current.exitScreen;
    if (menuOpen && stepFpsMenuNav(s, pad, dt)) {
      inp.mouseDx = 0; inp.mouseDy = 0;
      return;
    }
    if (s.screen !== "play") { inp.mouseDx = 0; inp.mouseDy = 0; return; }

    if (pad.justStart) {
      if (fpsModalRef.current.shop || fpsModalRef.current.look || fpsModalRef.current.inspect !== null) {
        setFpsShopOpen(false); setFpsLookOpen(false); setFpsInspectId(null);
      } else {
        s.screen = "paused"; bump();
      }
      return;
    }
    if (pad.justY && s.strain && !s.john?.modal && !s.blessOffer && !s.mutOffer) {
      if (fpsModalRef.current.shop) setFpsShopOpen(false);
      else if (fpsModalRef.current.buildMenu) setFpsBuildMenuOpen(false);
      else if (s.fps.player.nearShop) trySetFpsShopOpen(true);
      else { setFpsBuildMenuOpen(true); document.exitPointerLock?.(); }
      return;
    }
    if (pad.justB) {
      if (fpsModalRef.current.shop || fpsModalRef.current.lab || fpsModalRef.current.buildMenu || fpsModalRef.current.look || fpsModalRef.current.inspect !== null) {
        setFpsShopOpen(false); setFpsLabOpen(false); setFpsBuildMenuOpen(false); setFpsLookOpen(false); setFpsInspectId(null);
        return;
      } else if (s.fps.build.active) {
        s.fps.build.active = false; s.fps.build.towerKind = null;
        return;
      } else {
        inp.meleeQueued = true;
      }
    }
    if (pad.justView && !s.waving && s.strain && !s.john?.modal && !s.blessOffer && !s.mutOffer) {
      startWave(s); bump();
    }

    const modalBlocked = !!s.john?.modal || !s.strain || !!s.blessOffer || !!s.mutOffer || !!s.cut || fpsModalRef.current.shop || fpsModalRef.current.lab || fpsModalRef.current.buildMenu || fpsModalRef.current.look || fpsModalRef.current.inspect !== null;
    if (modalBlocked) {
      inp.mouseDx = 0; inp.mouseDy = 0;
      return;
    }

    // D-pad Left/Right/Up directly enter Build Mode & cycle the bottom hotbar; D-pad Down switches guns
    const buildList = ["wall", ...towersFor(s.strain, s.mut).map((d) => d.id)];
    if (pad.justDpadLeft && buildList.length > 0) {
      const curIdx = buildList.indexOf(s.fps.build.towerKind ?? "");
      s.fps.build.active = true;
      s.fps.build.towerKind = buildList[curIdx < 0 ? buildList.length - 1 : (curIdx - 1 + buildList.length) % buildList.length];
    } else if ((pad.justDpadRight || pad.justDpadUp) && buildList.length > 0) {
      const curIdx = buildList.indexOf(s.fps.build.towerKind ?? "");
      s.fps.build.active = true;
      s.fps.build.towerKind = buildList[curIdx < 0 ? 0 : (curIdx + 1) % buildList.length];
    } else if (pad.justDpadDown) {
      fpsCycleWeapon(1);
    }
    if (pad.justLB) {
      if (s.fps.build.active && buildList.length > 0) {
        const curIdx = buildList.indexOf(s.fps.build.towerKind ?? "");
        s.fps.build.towerKind = buildList[(curIdx - 1 + buildList.length) % buildList.length];
      } else {
        throwFpsConsumable(s.fps, "grenade");
      }
    }
    if (pad.justRB) {
      if (s.fps.build.active && buildList.length > 0) {
        const curIdx = buildList.indexOf(s.fps.build.towerKind ?? "");
        s.fps.build.towerKind = buildList[(curIdx + 1) % buildList.length];
      } else {
        throwFpsConsumable(s.fps, "lure");
      }
    }
    if (pad.justX) {
      if (s.fps.build.active) fpsPlaceNow(s);
      else if (s.fps.player.nearShop) trySetFpsShopOpen(true);
      else if (s.fps.worldLife.nearby) fpsInteractNow();
      else if (s.fps.build.lookedTowerId !== null) setFpsInspectId(s.fps.build.lookedTowerId);
      else startFpsReload(s.fps);
    }
    const keys = inp.keys;
    const wantJump = keys.has("Space") || inp.jumpQueued || (pad.justA && !s.fps.build.active);
    inp.jumpQueued = false;
    if (pad.justA && s.fps.build.active) {
      fpsPlaceNow(s);
    }

    const kmx = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
    const kmy = (keys.has("KeyS") ? 1 : 0) - (keys.has("KeyW") ? 1 : 0);
    const klx = (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
    const kly = (keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0);
    const perks = getCombinedStrainPerks(s.strain, s.mut);

    stepPlayerMovementAndLook(s.fps, {
      moveX: clamp(kmx + inp.touchMoveX, -1, 1),
      moveY: clamp(kmy + inp.touchMoveY, -1, 1),
      keyLookX: klx,
      keyLookY: kly,
      mouseDx: inp.mouseDx,
      mouseDy: inp.mouseDy,
      shoot: inp.mouseShoot || inp.touchFire,
      aim: inp.mouseAim || keys.has("ShiftLeft") || keys.has("ShiftRight"),
      jump: wantJump,
      pad,
    }, SETTINGS.look, perks, dt, {
      towers: s.towers,
      enemies: s.enemies as unknown as FpsSimEnemy[],
      time: s.time,
    });
    inp.mouseDx = 0; inp.mouseDy = 0;

    stepFpsProjectiles(s.fps, dt, () => { s.cash = Math.max(0, s.cash - 35); });
    stepFpsThrowables(s.fps, s.enemies as unknown as FpsSimEnemy[], dt, s.time, makeFpsCombatCb(s));
    stepFpsPowerups(s.fps, dt, {
      addCash: (n) => { s.cash += n; bump(); },
      healPlant: (n) => { s.lives = Math.min(s.maxLives, s.lives + n); bump(); },
    });
    stepWorldLife(s.fps.worldLife, s.fps.player, dt, {
      addCash: (n) => { s.cash += n; bump(); },
      onHint: (txt) => { s.fps.hintText = txt; s.fps.hintT = 3.0; },
      damagePlayer: (dmg) => {
        s.fps.player.hp = Math.max(0, s.fps.player.hp - dmg);
        s.fps.player.hurtT = 0.35;
        if (s.fps.player.hp <= 0) {
          s.fps.player.hp = s.fps.player.maxHp;
          s.fps.player.x = 85.4;
          s.fps.player.z = 11.5;
          s.fps.hintText = "Knocked out in the mine! Borin pulled you back outside.";
          s.fps.hintT = 3.5;
        }
        bump();
      },
    });

    updateFpsAimTargets(s.fps, s.towers, (kind, x, y) => canPlaceAt(s, kind as TowerId, x, y));

    const wantMelee = pad.justR3 || inp.meleeQueued || keys.has("KeyF") || keys.has("KeyV");
    inp.meleeQueued = false;
    if (wantMelee) {
      fpsMeleeOnce(s);
    }

    const wantShoot = inp.mouseShoot || inp.touchFire || pad.shoot;
    if (wantShoot) {
      if (s.fps.build.active) {
        fpsPlaceNow(s);
        inp.mouseShoot = false;
      } else {
        fpsShootOnce(s);
      }
    }
  }, [bump, fpsCycleWeapon, fpsMeleeOnce, fpsPlaceNow, fpsShootOnce]);

  const flush = useCallback((): void => { const s = sim.current; if (s && s.screen !== "defeat" && s.screen !== "title") persist(s); }, []);

  useEffect(() => {
    ensureSprites();
    const onRs = (): void => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onRs);
    window.addEventListener("orientationchange", onRs);
    const onVis = (): void => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);
    const onBU = (e: BeforeUnloadEvent): void => { flush(); if (LEAVING) return; try { e.preventDefault(); e.returnValue = ""; } catch { /* ignore */ } };
    window.addEventListener("beforeunload", onBU);
    const onPop = (): void => {
      if (LEAVING) return;
      flush();
      trapBack();
      const s = sim.current;
      if (s && (s.screen === "play" || s.screen === "paused" || s.screen === "victory")) {
        if (s.screen === "play") s.screen = "paused";
        bump({ exitAsk: true });
      } else {
        bump({ exitAsk: true });
      }
    };
    window.addEventListener("popstate", onPop);
    trapBack();
    return () => {
      window.removeEventListener("resize", onRs);
      window.removeEventListener("orientationchange", onRs);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", onBU);
      window.removeEventListener("popstate", onPop);
    };
  }, [bump, flush]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number): void => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = sim.current;
      const cv = canvasRef.current;
      if (s && (s.screen === "play" || s.screen === "paused" || s.screen === "victory" || s.screen === "defeat")) {
        if (s.screen === "play") {
          step(s, dt);
          if (s.fpsMode) stepFpsFrame(s, dt);
        } else if (s.fpsMode) {
          // Paused / victory / defeat: keep reading the controller so it can drive those menus.
          stepFpsFrame(s, dt);
        }
        if (s.fpsMode) {
          const fcv = fpsCanvasRef.current;
          if (fcv) {
            if (!fpsRendererRef.current) {
              fpsRendererRef.current = new FpsWorldRenderer(fcv, (c, kind, t, hurt) => drawEnemySprite(c, kind as EnemyId, t, hurt));
            }
            const r = fcv.getBoundingClientRect();
            fpsRendererRef.current.resize(Math.max(1, Math.floor(r.width)), Math.max(1, Math.floor(r.height)));
            updateFpsBurrowAlerts(s.fps, {
            waving: s.waving,
            waveT: s.waveT,
            wave: s.wave,
            spawnQ: s.spawnQ,
            previewCount: !s.waving && s.strain ? Math.min(4, waveGroups(s.wave).reduce((n, g) => n + g.n, 0)) : 0,
          });
          const towerColors: Record<string, string> = {};
            for (const d of TOWERS) towerColors[d.id] = d.color;
            fpsRendererRef.current.render({
              fps: s.fps,
              enemies: s.enemies as unknown as FpsSimEnemy[],
              towers: s.towers,
              crops: s.crops,
              shots: s.shots,
              strain: s.strain,
              mut: s.mut,
              lives: s.lives,
              maxLives: s.maxLives,
              time: s.time,
              towerColors,
              towerRanges: {},
            });
          }
          const lastTick = (window as unknown as { __cjcdFpsTick?: number }).__cjcdFpsTick ?? 0;
          if (now - lastTick > 90) {
            (window as unknown as { __cjcdFpsTick?: number }).__cjcdFpsTick = now;
            setFpsTick((n) => (n + 1) & 1023);
          }
        } else if (fpsRendererRef.current) {
          fpsRendererRef.current.dispose();
          fpsRendererRef.current = null;
        }
        if (cv) {
          const r = cv.getBoundingClientRect();
          const dpr = playDpr();
          const w = Math.max(1, r.width), h = Math.max(1, r.height);
          if (cv.width !== Math.floor(w * dpr) || cv.height !== Math.floor(h * dpr)) { cv.width = Math.floor(w * dpr); cv.height = Math.floor(h * dpr); }
          const ctx = cv.getContext("2d");
          if (ctx) view.current = drawFrame(ctx, s, w, h, dpr);
        }
        const h = hudRef.current;
        const hp = h.pendingPlace, sp = s.pendingPlace;
        const pendingChanged = (!hp && !!sp) || (!!hp && !sp) || (!!hp && !!sp && (hp.kind !== sp.kind || hp.drag !== sp.drag || hp.x !== sp.x || hp.y !== sp.y));
        const need = h.cash !== s.cash || h.lives !== s.lives || h.wave !== s.wave || h.waving !== s.waving || h.screen !== s.screen || h.selected !== s.selected || h.placing !== s.placing || pendingChanged || (h.john?.text !== s.john?.text) || h.speed !== s.speed || h.freeUsed !== s.freeUsed || (h.cut?.phase !== s.cut?.phase) || h.strain !== s.strain || h.planting !== s.planting || h.crops !== s.crops.length || h.placingCrop !== s.placingCrop || h.blessKey !== blessKeyOf(s);
        if (need) {
          const urgent = h.screen !== s.screen || h.selected !== s.selected || h.placing !== s.placing || pendingChanged || h.waving !== s.waving || (h.john?.text !== s.john?.text) || h.strain !== s.strain || h.planting !== s.planting || h.crops !== s.crops.length || h.placingCrop !== s.placingCrop || h.blessKey !== blessKeyOf(s);
          const nowB = now;
          if (urgent || nowB - ((window as unknown as { __cjcdBump?: number }).__cjcdBump ?? 0) > 120) {
            (window as unknown as { __cjcdBump?: number }).__cjcdBump = nowB;
            bump();
          }
        }
      } else if (cv) {
        const r = cv.getBoundingClientRect();
        const dpr = playDpr();
        const w = Math.max(1, r.width), h = Math.max(1, r.height);
        if (cv.width !== Math.floor(w * dpr) || cv.height !== Math.floor(h * dpr)) { cv.width = Math.floor(w * dpr); cv.height = Math.floor(h * dpr); }
        const ctx = cv.getContext("2d");
        if (ctx) {
          ensureSprites();
          const dummy = freshSim(); dummy.john = null; dummy.intro = false; dummy.screen = "play";
          view.current = drawFrame(ctx, dummy, w, h, dpr, "cover");
        }
      }
      const jc = johnCv.current;
      if (jc) {
        const dpr = Math.min(1.5, window.devicePixelRatio || 1);
        const r = jc.getBoundingClientRect();
        const cw = Math.max(1, r.width), ch = Math.max(1, r.height);
        if (jc.width !== Math.floor(cw * dpr) || jc.height !== Math.floor(ch * dpr)) { jc.width = Math.floor(cw * dpr); jc.height = Math.floor(ch * dpr); }
        const jx = jc.getContext("2d");
        if (jx) {
          jx.setTransform(dpr, 0, 0, dpr, 0, 0); jx.clearRect(0, 0, cw, ch);
          const s0 = sim.current;
          const who = s0?.john?.who ?? "john";
          const beat = s0?.john?.beat;
          const time = s0 ? s0.time : now / 1000;
          const talk = !!s0?.john && s0.john.who === who && who !== "narrator";
          if (who === "joe") {
            const mean = beat === "reveal" || (s0?.revealed === true && (s0.cut?.phase ?? 0) >= 1);
            const sip = talk && ((time % 2.8) < 1.05);
            drawJoePortrait(jx, cw, ch, mean, time, talk, sip);
          } else {
            const hat = talk && (beat === "intro" || beat === "johnReact" || (s0?.cut?.phase === 2) || (time % 3.2) < 1.15);
            drawJohnPortrait(jx, cw, ch, time, talk, hat);
          }
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [bump]);

  const startNew = useCallback((): void => {
    const s = freshSim();
    sim.current = s;
    bump({ confirmNew: false, confirmRestart: false, exitAsk: false, saveOpen: false });
    announceStart("new");
  }, [bump, announceStart]);

  const restartFromPlay = useRef(false);
  const askRestart = useCallback((): void => {
    const s = sim.current;
    const h = hudRef.current;
    if (!s || h.screen === "title" || h.showingHelp || h.exitScreen || h.saveOpen || h.confirmRestart) return;
    restartFromPlay.current = s.screen === "play";
    if (s.screen === "play") s.screen = "paused";
    bump({ confirmRestart: true });
  }, [bump]);
  const cancelRestart = useCallback((): void => {
    const s = sim.current;
    if (s && restartFromPlay.current && s.screen === "paused") s.screen = "play";
    restartFromPlay.current = false;
    bump({ confirmRestart: false });
  }, [bump]);
  const doRestart = useCallback((): void => {
    restartFromPlay.current = false;
    const s = freshSim();
    s.intro = false;
    s.john = null;
    persist(s);
    sim.current = s;
    bump({ confirmRestart: false, confirmNew: false, exitAsk: false, saveOpen: false, showingHelp: false });
    announceStart("restart");
  }, [bump, announceStart]);

  const resume = useCallback((): void => {
    const d = loadSaved();
    if (!d) { toast("No farm saved yet."); return; }
    sim.current = applySave(d);
    bump({ exitAsk: false, saveOpen: false });
    toast("Resumed your farm.");
  }, [bump, toast]);

  const goTitle = useCallback((): void => {
    flush();
    sim.current = null;
    bump({ screen: "title", exitAsk: false, exitScreen: false, saveOpen: false, confirmNew: false, confirmRestart: false });
    setHud((h) => ({ ...INIT_HUD, hasSave: !!loadSaved(), hd: SETTINGS.hd }));
  }, [flush, bump]);

  const backToMenu = useCallback((): void => {
    LEAVING = false;
    try { trapBack(); } catch { /* ignore */ }
    flush();
    sim.current = null;
    setHud((h) => ({ ...INIT_HUD, hasSave: !!loadSaved(), hd: SETTINGS.hd, exitScreen: false, exitAsk: false }));
  }, [flush]);

  const leaveNow = useCallback((): void => {
    LEAVING = true;
    flush();
    bump({ exitAsk: false });
    tryCloseShell();
    window.setTimeout(() => {
      // Browsers (and iOS home-screen PWAs) usually ignore window.close() for pages the user opened.
      bump({ exitAsk: false, exitScreen: true });
    }, 300);
  }, [flush, bump]);

  const onCanvasPtr = useCallback((ev: { clientX: number; clientY: number; type: string; preventDefault: () => void }, kind: "down" | "move" | "up"): void => {
    const s = sim.current;
    const el = canvasRef.current;
    if (!s || !el || s.screen === "title" || s.screen === "help") return;
    if (s.screen === "paused" || s.screen === "victory" || s.screen === "defeat") return;
    if (s.john?.modal) return;
    if (!s.strain && !s.cut) return;
    ev.preventDefault();
    const p = worldFromEvent(el, ev, view.current);
    if (kind === "move" || kind === "down") s.hover = p;
    if (s.cut) { if (kind === "up") { skipCutscene(s); bump(); } return; }
    if (s.pendingPlace) {
      if (kind === "down") {
        if (dist(p.x, p.y, s.pendingPlace.x, s.pendingPlace.y) <= 40) s.pendingPlace.drag = true;
        bump();
        return;
      }
      if (kind === "move" && s.pendingPlace.drag) {
        s.pendingPlace.x = p.x;
        s.pendingPlace.y = p.y;
        bump();
        return;
      }
      if (kind === "up" && s.pendingPlace.drag) {
        if (canPlaceAt(s, s.pendingPlace.kind, p.x, p.y)) {
          s.pendingPlace.x = p.x; s.pendingPlace.y = p.y;
          s.pendingPlace.okX = p.x; s.pendingPlace.okY = p.y;
        } else {
          s.pendingPlace.x = s.pendingPlace.okX;
          s.pendingPlace.y = s.pendingPlace.okY;
          toast("Can't plant that there.");
        }
        s.pendingPlace.drag = false;
        bump();
        return;
      }
      return;
    }
    if (kind !== "up") { if (kind === "move" && (s.placing || s.placingCrop)) bump(); return; }
    if (s.planting && s.placingCrop) {
      const ck = s.placingCrop;
      if (!plantCrop(s, ck, p.x, p.y)) toast(s.crops.length >= MAX_CROPS ? "Your two plots are planted." : "Can't plant that there.");
      else toast(`Planted ${CROPS[ck].short}.`);
      bump();
      return;
    }
    if (s.planting && !s.placing) {
      const dug = digCrop(s, p.x, p.y);
      if (dug) { toast(`Dug up the ${dug.short}.`); bump(); return; }
    }
    if (s.placing) {
      if (!canPlaceAt(s, s.placing, p.x, p.y)) { toast("Can't plant that there."); bump(); return; }
      if (!isFreeStarter(s, s.placing) && s.cash < TDEF[s.placing].cost) { toast("Not enough cash."); bump(); return; }
      s.pendingPlace = { kind: s.placing, x: p.x, y: p.y, okX: p.x, okY: p.y, drag: false };
      s.placing = null;
      bump();
      return;
    }
    // tap a planted crop (after the planting phase) to show its reach ring
    if (!s.planting && !s.placing) {
      const cr = s.crops.find((k) => dist(p.x, p.y, k.x, k.y) < 24);
      if (cr) { s.selCrop = s.selCrop === cr.id ? null : cr.id; s.selected = null; bump(); return; }
    }
    // select tower?
    let best: Tower | null = null, bd = 28;
    for (const tw of s.towers) {
      const dd = dist(p.x, p.y, tw.x, tw.y);
      if (dd < bd) { bd = dd; best = tw; }
    }
    s.selected = best ? best.id : null;
    s.selCrop = null;
    bump();
  }, [bump, toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const h = hudRef.current;
      if (h.exitScreen) {
        if (e.key === "Escape" || e.key === "Enter" || e.key === " ") { e.preventDefault(); backToMenu(); }
        return;
      }
      if (h.exitAsk) {
        if (e.key === "Escape") { bump({ exitAsk: false }); e.preventDefault(); }
        return;
      }
      if (h.saveOpen && e.key === "Escape") { bump({ saveOpen: false }); return; }
      if (h.confirmRestart) {
        if (e.key === "Escape") { cancelRestart(); e.preventDefault(); }
        return;
      }
      const s = sim.current;
      if ((e.key === "r" || e.key === "R") && !h.saveOpen && !h.exitAsk && !h.exitScreen && !h.showingHelp && h.screen !== "title") {
        const tgt = e.target;
        if (tgt instanceof HTMLElement && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.isContentEditable)) return;
        if (s) { askRestart(); e.preventDefault(); }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (!s || h.screen === "title" || h.screen === "help") { bump({ exitAsk: true }); return; }
        if (s.cut) { skipCutscene(s); bump(); return; }
        if (s.pendingPlace) { cancelPendingPlace(s); bump(); return; }
        if (s.placing) { s.placing = null; bump(); return; }
        if (s.selected !== null) { s.selected = null; bump(); return; }
        if (s.john?.modal) { s.john = null; s.intro = false; bump(); return; }
        s.screen = s.screen === "paused" ? "play" : (s.screen === "play" ? "paused" : s.screen);
        bump();
        return;
      }
      if (!s || s.screen !== "play") {
        if ((e.key === " " || e.key === "Enter") && s && s.screen === "victory") { s.screen = "play"; bump(); e.preventDefault(); }
        return;
      }
      if (s.cut) {
        if (e.key === " " || e.key === "Enter") { skipCutscene(s); bump(); e.preventDefault(); }
        return;
      }
      if (s.john?.modal) {
        if (e.key === " " || e.key === "Enter") { s.john = null; s.intro = false; bump(); e.preventDefault(); }
        return;
      }
      if (!s.strain) return;
      if (e.key === " " || e.code === "Space") { e.preventDefault(); if (s.planting) { finishPlanting(s); bump(); } else if (!s.waving) { startWave(s); bump(); } return; }
      if (e.key === "f" || e.key === "F") { s.speed = setSpeedPref(cycleSpeed(s.speed)); persist(s); bump(); return; }
      if (e.key === "x" || e.key === "X" || e.key === "Sell" || e.key === "s" && e.shiftKey) {
        const tw = s.towers.find((t) => t.id === s.selected);
        if (tw) { sellTower(s, tw); bump(); }
        return;
      }
      if (e.key === "q" || e.key === "Q") {
        const tw = s.towers.find((t) => t.id === s.selected);
        if (tw) { upgradeTower(s, tw, 0); bump(); }
        return;
      }
      if (e.key === "e" || e.key === "E") {
        const tw = s.towers.find((t) => t.id === s.selected);
        if (tw) { upgradeTower(s, tw, 1); bump(); }
        return;
      }
      if (e.key === "t" || e.key === "T") {
        const tw = s.towers.find((t) => t.id === s.selected);
        if (tw) { tw.tgt = TARGETS[(TARGETS.indexOf(tw.tgt) + 1) % TARGETS.length]; bump(); }
        return;
      }
      const num = e.key;
      const idx = "1234567890-".indexOf(num);
      const vis = towersFor(s.strain, s.mut);
      if (idx >= 0 && idx < vis.length) {
        const id = vis[idx].id;
        s.placingCrop = null;
        if (s.pendingPlace) cancelPendingPlace(s);
        s.placing = s.placing === id ? null : id;
        s.selected = null;
        bump();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bump, backToMenu, askRestart, cancelRestart]);

  useEffect(() => {
    const onDown = (e: KeyboardEvent): void => {
      const s = sim.current;
      if (!s || !s.fpsMode || s.screen !== "play") return;
      if ((e.target as HTMLElement | null)?.tagName === "TEXTAREA" || (e.target as HTMLElement | null)?.tagName === "INPUT") return;
      fpsInputRef.current.keys.add(e.code);
      if (e.code === "Space") { e.preventDefault(); fpsInputRef.current.jumpQueued = true; }
      else if (e.code === "KeyF" || e.code === "KeyV") { fpsInputRef.current.meleeQueued = true; }
      else if (e.code === "KeyR") { fpsReloadNow(); }
      else if (e.code === "KeyB") { e.preventDefault(); if (fpsModalRef.current.shop) setFpsShopOpen(false); else if (fpsModalRef.current.buildMenu) setFpsBuildMenuOpen(false); else if (s.fps.player.nearShop) trySetFpsShopOpen(true); else { setFpsBuildMenuOpen(true); document.exitPointerLock?.(); } }
      else if (e.code === "KeyE") {
        if (fpsModalRef.current.lab) { setFpsLabOpen(false); }
        else if (s.fps.player.nearShop) { if (fpsModalRef.current.shop) setFpsShopOpen(false); else trySetFpsShopOpen(true); }
        else if (s.fps.worldLife.nearby) { fpsInteractNow(); }
        else if (s.fps.build.lookedTowerId !== null) setFpsInspectId(s.fps.build.lookedTowerId);
        else trySetFpsShopOpen(true);
      }
      else if (e.code === "KeyG") { fpsThrowNow("grenade"); }
      else if (e.code === "KeyQ") {
        if (s.fps.build.active) { s.fps.build.active = false; s.fps.build.towerKind = null; bump(); }
        else fpsThrowNow("lure");
      }
      else if (e.code === "KeyC") { fpsCycleWeapon(1); }
      else if (e.code === "KeyN" && !s.waving) { startWave(s); bump(); }
      else if (e.code === "Tab") {
        e.preventDefault();
        const list = ["wall", ...towersFor(s.strain, s.mut).map((d) => d.id)];
        const cur = list.indexOf(s.fps.build.towerKind ?? "");
        s.fps.build.active = true;
        s.fps.build.towerKind = list[(cur + 1) % list.length];
      }
      else if (e.code.startsWith("Digit")) {
        const idx = parseInt(e.code.slice(5), 10) - 1;
        if (idx >= 0 && idx < FPS_WEAPONS.length) {
          const wid = FPS_WEAPONS[idx].id;
          if (s.fps.gun.ownedWeapons.includes(wid)) { s.fps.gun.weapon = wid; bump(); }
        }
      }
    };
    const onUp = (e: KeyboardEvent): void => { fpsInputRef.current.keys.delete(e.code); };
    const onMove = (e: MouseEvent): void => {
      if (document.pointerLockElement === fpsCanvasRef.current) {
        fpsInputRef.current.mouseDx += e.movementX;
        fpsInputRef.current.mouseDy += e.movementY;
      }
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("mousemove", onMove);
      fpsRendererRef.current?.dispose();
      fpsRendererRef.current = null;
    };
  }, [bump]);

  useEffect(() => {
    type Api = {
      get: () => Record<string, unknown>;
      cash: (n: number) => void;
      lives: (n: number) => void;
      place: (id: string, x: number, y: number) => string;
      confirmPending: () => string;
      cancelPending: () => string;
      startWave: () => boolean;
      speed: (n: number) => void;
      hd: (on: boolean) => void;
      leak: (n?: number) => void;
      save: () => string;
      load: (code: string) => string;
      skipIntro: () => void;
      endWave: () => void;
      bless: (i: number) => boolean;
      blessState: () => { offer: BlessPick[] | null; blessings: BlessPick[]; bc: BlessCharges; dustT: number; maxLives: number; lives: number };
      useBless: (k: "dust" | "lasso") => boolean;
      offerBless: (ids: BlessId[], kind?: TowerId) => void;
      sellSelected: () => void;
      upgrade: (path: 0 | 1) => boolean;
      selectNear: (x: number, y: number) => boolean;
      spawn: (id: string, n: number, dist0?: number) => number;
      setWave: (n: number) => void;
      skipCut: () => void;
      playBetrayal: (phase?: number) => void;
      pickStrain: (st: string) => boolean;
      plantCrop: (kind: string, x: number, y: number) => string;
      finishPlanting: () => boolean;
      digAt: (x: number, y: number) => boolean;
      probeDmg: (id: number, raw: number) => number;
      synState: () => { on: boolean; hits: number; procs: number };
      synMul: (x: number, y: number, id: number) => number;
      mutState: () => { mut: Strain | null; offer: Strain[] | null; draws: number; pos: Pt };
      takeMut: (i: number) => boolean;
      dbg: () => Record<string, unknown>;
      encodeLegacy: (d: SaveData) => string;
      setMode: (m: GameMode) => GameMode;
      getMode: () => GameMode;
      setLook: (patch: Partial<FpsLookSettings>) => FpsLookSettings;
      getLook: () => FpsLookSettings;
      setVirtualPad: (v: VirtualGamepadOverride | null) => void;
      getFps: () => Record<string, unknown>;
      fpsAim: (x: number, z: number, yaw: number, pitch: number) => void;
      fpsAimAtEnemy: (enemyId: number) => boolean;
      fpsShoot: () => { fired: boolean; hits: number; kills: number };
      fpsBuyGun: (id: GunUpgradeId) => boolean;
      fpsBuyWeapon: (id: FpsWeaponId) => boolean;
      fpsUpgradeShop: () => boolean;
      fpsMelee: () => { swung: boolean; hits: number; kills: number; damage: number };
      fpsJump: () => void;
      fpsSpawnPowerup: (x: number, z: number, kind?: FpsPowerupKind) => void;
      fpsPowerupDropChance: (kind: string, boss?: boolean) => number;
      fpsPlant: () => { sim: { x: number; y: number } };
      fpsReload: () => boolean;
      fpsBuyAmmo: (all?: boolean) => boolean;
      fpsBuyConsumable: (kind: FpsConsumableKind) => boolean;
      fpsThrow: (kind: FpsConsumableKind) => boolean;
      fpsUpgradeWalls: () => boolean;
      fpsTryOpenShop: () => boolean;
      fpsBuySupply: (kind: "fertilizer" | "overdrive" | "medkit") => boolean;
      fpsSelectTower: (kind: string | null) => void;
      fpsPlaceTower: () => boolean;
      fpsUpgradeTower: (id: number, path: 0 | 1) => boolean;
      fpsStep: (dt: number) => void;
      fpsGetWorldLife: () => unknown;
      fpsInteract: () => boolean;
      fpsOpenLab: (open: boolean) => void;
      fpsBuildLab: () => boolean;
      fpsSupplyLab: () => boolean;
      fpsSellLabBatches: () => number;
      fpsAdvanceDayTime: (secs: number) => void;
    };
    const api: Api = {
      get: () => {
        const s = sim.current;
        if (!s) return { screen: hudRef.current.screen, hasSave: !!loadSaved() };
        return { screen: s.screen, cash: s.cash, lives: s.lives, wave: s.wave, waving: s.waving, towers: s.towers.length, enemies: s.enemies.length, speed: s.speed, selected: s.selected, placing: s.placing, pending: s.pendingPlace ? { kind: s.pendingPlace.kind, x: s.pendingPlace.x, y: s.pendingPlace.y, drag: s.pendingPlace.drag } : null, spent: s.towers.map((t) => t.spent), won40: s.won40, intro: !!s.john?.modal, freeUsed: s.freeUsed, cut: s.cut ? s.cut.phase : null, revealed: s.revealed, who: s.john?.who ?? null, beat: s.john?.beat ?? null, strain: s.strain, planting: s.planting, crops: s.crops.length, strainTower: s.strain ? STRAINS[s.strain].tower : null };
      },
      cash: (n: number) => { const s = sim.current; if (s) { s.cash = n; bump(); } },
      lives: (n: number) => { const s = sim.current; if (s) { s.lives = n; bump(); } },
      place: (id: string, x: number, y: number) => {
        const s = sim.current;
        if (!s) return "no sim";
        if (TIDS.indexOf(id as TowerId) < 0) return "bad id";
        if (s.pendingPlace) cancelPendingPlace(s);
        const tw = placeTower(s, id as TowerId, x, y);
        bump();
        return tw ? "ok" : "fail";
      },
      confirmPending: () => {
        const s = sim.current; if (!s) return "no sim";
        const tw = confirmPendingPlace(s); bump();
        return tw ? "ok" : "fail";
      },
      cancelPending: () => {
        const s = sim.current; if (!s) return "no sim";
        cancelPendingPlace(s); bump(); return "ok";
      },
      startWave: () => { const s = sim.current; if (!s) return false; const ok = startWave(s); bump(); return ok; },
      speed: (n: number) => { const s = sim.current; if (s) { s.speed = setSpeedPref(n); bump(); } },
      hd: (on: boolean) => { SETTINGS.hd = !!on; saveSettings(); ensureSprites(true); bump({ hd: SETTINGS.hd }); },
      leak: (n?: number) => { const s = sim.current; if (!s) return; const e = spawnEnemy(s, "mite", PLEN - 4); if (n && n > 1) e.leak = n; bump(); },
      save: () => { const s = sim.current; if (!s) return ""; persist(s); return exportCodeFrom(simToSave(s)); },
      load: (code: string) => { const d = parseCode(code); if (!d) return "bad"; sim.current = applySave(d); bump(); return "ok"; },
      skipIntro: () => { const s = sim.current; if (s) { s.john = null; s.intro = false; bump(); } },
      pickStrain: (st: string) => { const s = sim.current; if (!s || STRAIN_IDS.indexOf(st as Strain) < 0) return false; pickStrain(s, st as Strain); bump(); return s.strain === st; },
      plantCrop: (kind: string, x: number, y: number) => { const s = sim.current; if (!s || CIDS.indexOf(kind as CropId) < 0) return "bad"; const ok = plantCrop(s, kind as CropId, x, y); bump(); return ok ? "ok" : "fail"; },
      finishPlanting: () => { const s = sim.current; if (!s) return false; const ok = finishPlanting(s); bump(); return ok; },
      dbg: () => { const s = sim.current; if (!s) return {}; return { time: s.time, plen: PLEN, enemies: s.enemies.map((e) => ({ id: e.id, kind: e.kind, dist: e.dist, hp: e.hp, max: e.max, slow: e.slow, stun: e.stun, x: e.x, y: e.y, flying: e.flying, lav: lavMul(s, e), calm: e.calmT || 0, sting: e.stingT || 0, burr: e.vulnT ? e.vuln || 0 : 0 })), towers: s.towers.map((t) => ({ id: t.id, kind: t.kind, x: t.x, y: t.y, cd: t.cd, a: t.a, b: t.b })), crops: s.crops.map((c) => ({ kind: c.kind, x: c.x, y: c.y })) }; },
      probeDmg: (id: number, raw: number) => { const s = sim.current; const e = s?.enemies.find((o) => o.id === id); if (!s || !e) return -1; const hp = e.hp; applyDmg(s, e, raw, 99); const d = hp - e.hp; e.hp = hp; return d; },
      digAt: (x: number, y: number) => { const s = sim.current; if (!s) return false; const ok = !!digCrop(s, x, y); bump(); return ok; },
      encodeLegacy: (d: SaveData) => exportCodeFrom(d),
      setMode: (m: GameMode) => { setModePref(m); return SETTINGS.mode; },
      getMode: () => SETTINGS.mode,
      setLook: (patch: Partial<FpsLookSettings>) => { updateLookPref(patch); return { ...SETTINGS.look }; },
      getLook: () => ({ ...SETTINGS.look }),
      setVirtualPad: (v: VirtualGamepadOverride | null) => { fpsPadRef.current.setVirtual(v); },
      getFps: () => {
        const s = sim.current;
        if (!s) return { mode: SETTINGS.mode, active: false };
        const p = s.fps.player;
        const perks = getCombinedStrainPerks(s.strain, s.mut);
        return {
          mode: s.fpsMode ? "fps" : "td",
          x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch,
          smoothYawVel: p.smoothYawVel, smoothPitchVel: p.smoothPitchVel,
          shotsFired: p.shotsFired, shotsHit: p.shotsHit,
          killsByGun: p.killsByGun, flyerKillsByGun: p.flyerKillsByGun, groundKillsByGun: p.groundKillsByGun,
          overdriveT: p.overdriveT,
          gun: { ...s.fps.gun },
          perks,
          build: { ...s.fps.build },
          padConnected: s.fps.padConnected,
          padName: s.fps.padName,
          webglOk: fpsRendererRef.current?.isWebglOk() ?? false,
          y: p.y, vy: p.vy, grounded: p.grounded,
          hp: p.hp, maxHp: p.maxHp, hurtT: p.hurtT,
          meleeT: p.meleeT, meleeHits: p.meleeHits,
          rapidT: p.rapidT, dmgBoostT: p.dmgBoostT, speedT: p.speedT,
          nearShop: p.nearShop,
          reloadingT: p.reloadingT,
          hintText: s.fps.hintT > 0 ? s.fps.hintText : "",
          throwables: s.fps.throwables.map((th) => ({ id: th.id, kind: th.kind, x: th.x, y: th.y, z: th.z, landed: th.landed, fuseT: th.fuseT, fuseMax: th.fuseMax })),
          barn: { ...FPS_BARN },
          props: FPS_PROPS.map((pr) => ({ ...pr })),
          burrows: FPS_BURROWS.map((b, i) => ({ ...b, pulse: s.fps.burrowPulse[i] ?? 0, beacon: s.fps.burrowBeacon[i] ?? 0, upcoming: !!s.fps.burrowUpcoming[i], activeT: s.fps.burrowActiveT[i] ?? 0 })),
          spawnCallout: s.fps.spawnCalloutT > 0 ? s.fps.spawnCallout : "",
          spawnSerial: s.fps.spawnSerial,
          aimLockId: s.fps.aimLockId,
          plant: { x: FPS_PLANT_SIM.x, y: FPS_PLANT_SIM.y },
          walls: s.fps.walls.map((w) => ({ id: w.id, x: w.x, z: w.z, hp: w.hp, maxHp: w.maxHp, tier: w.tier })),
          projectiles: s.fps.projectiles.length,
          powerups: s.fps.powerups.map((pu) => ({ id: pu.id, kind: pu.kind, x: pu.x, z: pu.z })),
          chargingEnemies: Array.from(s.fps.enemyMeta.entries()).filter(([, m]) => m.charging).map(([id, m]) => ({ id, chargeT: m.chargeT })),
          aggroEnemies: Array.from(s.fps.enemyMeta.entries()).filter(([, m]) => m.aggro).map(([id]) => id),
          spawnQ: s.spawnQ.slice(0, 6).map((q) => ({ at: q.at, kind: q.kind })),
          enemyVisuals: fpsRendererRef.current?.getEnemyVisualDebug() ?? [],
          worldVisuals: fpsRendererRef.current?.getWorldVisualDebug() ?? null,
          field: { w: FPS_FIELD_W, d: FPS_FIELD_D, offX: FPS_OFF_X, offZ: FPS_OFF_Z, simBounds: { ...FPS_SIM_BOUNDS } },
          damageNumbers: s.fps.damageNumbers.map((d) => ({ text: d.text, crit: d.crit, kill: d.kill })),
          particles: s.fps.particles.length,
          screen: s.screen,
          wave: s.wave,
        };
      },
      fpsAim: (x: number, z: number, yaw: number, pitch: number) => {
        const s = sim.current; if (!s) return;
        s.fps.player.x = x; s.fps.player.z = z; s.fps.player.yaw = yaw; s.fps.player.pitch = pitch;
        s.fps.player.fireCd = 0;
        updateFpsAimTargets(s.fps, s.towers, (k, tx, ty) => canPlaceAt(s, k as TowerId, tx, ty));
      },
      fpsAimAtEnemy: (enemyId: number) => {
        const s = sim.current; if (!s) return false;
        const e = s.enemies.find((o) => o.id === enemyId && o.hp > 0);
        if (!e) return false;
        const meta = ensureFpsEnemyMeta(s.fps, e as unknown as FpsSimEnemy, FPS_PLANT_SIM.x, FPS_PLANT_SIM.y);
        const ex = simToFpsX(e.x), ez = simToFpsZ(e.y);
        const ey = e.flying ? (meta.flyY + Math.sin(s.time * 3.1 + meta.weavePhase) * 0.32) : (e.kind === "king" ? 2.4 : e.kind === "joe" ? 1.15 : Math.max(0.42, (e.r / 20) * 0.9 + 0.12));
        const dx = ex - s.fps.player.x;
        const dy = ey - 1.65;
        const dz = ez - s.fps.player.z;
        const horiz = Math.hypot(dx, dz);
        s.fps.player.yaw = Math.atan2(-dx, -dz);
        s.fps.player.pitch = Math.atan2(dy, Math.max(0.001, horiz));
        s.fps.player.fireCd = 0;
        return true;
      },
      fpsShoot: () => { const s = sim.current; if (!s) return { fired: false, hits: 0, kills: 0 }; s.fps.player.fireCd = 0; const r = fpsShootOnce(s); bump(); return r; },
      fpsBuyGun: (id: GunUpgradeId) => fpsBuyGun(id),
      fpsBuyWeapon: (id: FpsWeaponId) => fpsBuyOrEquipWeapon(id),
      fpsUpgradeShop: () => fpsUpgradeShopTier(),
      fpsMelee: () => { const s = sim.current; if (!s) return { swung: false, hits: 0, kills: 0, damage: 0 }; s.fps.player.meleeCd = 0; const r = fpsMeleeOnce(s); bump(); return r; },
      fpsJump: () => { fpsInputRef.current.jumpQueued = true; },
      fpsPowerupDropChance: (kind: string, boss = false) => fpsPowerupDropChance(kind, boss),
      fpsPlant: () => ({ sim: { ...FPS_PLANT_SIM } }),
      fpsReload: () => fpsReloadNow(),
      fpsBuyAmmo: (all = false) => fpsBuyAmmo(all),
      fpsBuyConsumable: (kind: FpsConsumableKind) => fpsBuyConsumable(kind),
      fpsThrow: (kind: FpsConsumableKind) => fpsThrowNow(kind),
      fpsUpgradeWalls: () => fpsUpgradeWalls(),
      fpsTryOpenShop: () => trySetFpsShopOpen(true),
      fpsSpawnPowerup: (x: number, z: number, kind?: FpsPowerupKind) => { const s = sim.current; if (s) { spawnFpsPowerup(s.fps, x, z, kind); bump(); } },
      fpsBuySupply: (kind: "fertilizer" | "overdrive" | "medkit") => fpsBuySupply(kind),
      fpsSelectTower: (kind: string | null) => {
        const s = sim.current; if (!s) return;
        s.fps.build.active = !!kind;
        s.fps.build.towerKind = kind;
        updateFpsAimTargets(s.fps, s.towers, (k, tx, ty) => canPlaceAt(s, k as TowerId, tx, ty));
        bump();
      },
      fpsPlaceTower: () => { const s = sim.current; if (!s) return false; updateFpsAimTargets(s.fps, s.towers, (k, tx, ty) => canPlaceAt(s, k as TowerId, tx, ty)); return fpsPlaceNow(s); },
      fpsUpgradeTower: (id: number, path: 0 | 1) => {
        const s = sim.current; const tw = s?.towers.find((t) => t.id === id);
        if (!s || !tw) return false;
        const ok = upgradeTower(s, tw, path); bump(); return ok;
      },
      fpsStep: (dt: number) => {
        const s = sim.current; if (!s) return;
        step(s, dt);
        if (s.fpsMode) stepFpsFrame(s, dt);
        bump();
      },
      fpsGetWorldLife: () => {
        const s = sim.current;
        if (!s) return null;
        const wl = s.fps.worldLife;
        return {
          day: wl.day, dayTime: wl.dayTime, minerals: wl.minerals, preciousOres: wl.preciousOres, herbs: wl.herbs,
          restored: { ...wl.restored }, lab: { ...wl.lab },
          inMine: wl.inMine, nearLab: wl.nearLab, nearDwarf: wl.nearDwarf,
          nearby: wl.nearby ? { ...wl.nearby } : null,
          fencesRepaired: wl.fences.filter((f) => f.repaired).length,
          fences: wl.fences.map((f) => ({ id: f.id, x: f.x, z: f.z, repaired: f.repaired })),
          herbsPatches: wl.herbsPatches.map((h) => ({ id: h.id, x: h.x, z: h.z, ready: h.ready })),
          chorePos: { ...wl.chorePos }, choresDone: wl.choresDone,
          ores: wl.ores.map((o) => ({ id: o.id, kind: o.kind, oreName: o.oreName, x: o.x, z: o.z, hp: o.hp })),
          caveMonsters: wl.caveMonsters.map((m) => ({ id: m.id, kind: m.kind, name: m.name, x: m.x, z: m.z, hp: m.hp, maxHp: m.maxHp })),
          totalPassiveEarned: wl.totalPassiveEarned, totalOreSold: wl.totalOreSold, totalBatchesSold: wl.totalBatchesSold,
        };
      },
      fpsInteract: () => fpsInteractNow(),
      fpsOpenLab: (open: boolean) => { setFpsLabOpen(open); bump(); },
      fpsBuildLab: () => fpsBuildOrUpgradeLabNow(),
      fpsSupplyLab: () => fpsSupplyLabNow(),
      fpsSellLabBatches: () => fpsSellLabBatchesNow(),
      fpsAdvanceDayTime: (secs: number) => {
        const s = sim.current; if (!s) return;
        let rem = Math.max(0, secs);
        while (rem > 0) {
          const d = Math.min(2.0, rem);
          stepWorldLife(s.fps.worldLife, s.fps.player, d, {
            addCash: (n) => { s.cash += n; },
            onHint: (txt) => { s.fps.hintText = txt; s.fps.hintT = 3.0; },
            damagePlayer: () => {},
          });
          rem -= d;
        }
        bump();
      },
      setWave: (n: number) => { const s = sim.current; if (!s) return; s.planting = false; s.placingCrop = null; s.wave = Math.max(1, n | 0); s.waving = false; s.enemies = []; s.spawnQ = []; s.blessOffer = null; s.mutOffer = null; applyStoryAfterWave(s); bump(); },
      synState: () => { const s = sim.current; return { on: !!s && entourageOn(s), hits: SYN_HITS, procs: SYN_PROCS }; },
      synMul: (x: number, y: number, id: number) => { const s = sim.current; const tw = s?.towers.find((t) => t.x === x && t.y === y); const e = s?.enemies.find((o) => o.id === id); return s && tw && e ? entourageMul(s, tw, e) : -1; },
      mutState: () => { const s = sim.current; return s ? { mut: s.mut, offer: s.mutOffer, draws: MUT_DRAWS, pos: MUT_POS } : { mut: null, offer: null, draws: MUT_DRAWS, pos: MUT_POS }; },
      takeMut: (i: number) => { const s = sim.current; if (!s) return false; const ok = takeMutation(s, i); bump(); return ok; },
      bless: (i: number) => { const s = sim.current; if (!s) return false; const ok = takeBlessing(s, i); bump(); return ok; },
      blessState: () => { const s = sim.current; return s ? { offer: s.blessOffer, blessings: s.blessings, bc: s.bc, dustT: s.dustT, maxLives: s.maxLives, lives: s.lives } : { offer: null, blessings: [], bc: { tier: 0, dust: 0, lasso: 0, shield: 0 }, dustT: 0, maxLives: 0, lives: 0 }; },
      useBless: (k: "dust" | "lasso") => { const s = sim.current; if (!s) return false; const ok = k === "dust" ? useDust(s) : useLasso(s); bump(); return ok; },
      offerBless: (ids: BlessId[], kind?: TowerId) => { const s = sim.current; if (!s) return; s.blessOffer = ids.map((id) => id === "buff" ? { id, kind: kind ?? "ladybug" } : { id }); bump(); },
      endWave: () => { const s = sim.current; if (!s) return; s.enemies = []; s.spawnQ = []; s.planes = []; if (s.waving) endWave(s); bump(); },
      sellSelected: () => { const s = sim.current; const tw = s?.towers.find((t) => t.id === s.selected); if (s && tw) { sellTower(s, tw); bump(); } },
      upgrade: (path: 0 | 1) => { const s = sim.current; const tw = s?.towers.find((t) => t.id === s.selected); if (!s || !tw) return false; const ok = upgradeTower(s, tw, path); bump(); return ok; },
      spawn: (id: string, n: number, dist0?: number) => {
        const s = sim.current; if (!s) return 0;
        if (EIDS.indexOf(id as EnemyId) < 0) return 0;
        const step = PLEN / Math.max(1, n + 1);
        for (let i = 0; i < n; i++) spawnEnemy(s, id as EnemyId, dist0 ?? step * (i + 1));
        bump();
        return n;
      },
      selectNear: (x: number, y: number) => {
        const s = sim.current; if (!s) return false;
        let best: Tower | null = null, bd = 40;
        for (const tw of s.towers) { const dd = dist(x, y, tw.x, tw.y); if (dd < bd) { bd = dd; best = tw; } }
        s.selected = best ? best.id : null; bump(); return !!best;
      },
      skipCut: () => { const s = sim.current; if (s) { skipCutscene(s); bump(); } },
      playBetrayal: (phase?: number) => {
        const s = sim.current; if (!s) return;
        s.revealed = true; s.wave = 40; s.waving = false; s.intro = false; s.enemies = []; s.spawnQ = [];
        s.joeHere = true; s.johnHere = true; s.selected = null; s.placing = null; s.pendingPlace = null;
        const ph = (phase === 1 || phase === 2) ? phase : 0;
        s.cut = { kind: "betrayal", t: ph === 0 ? 1.2 : 0.6, phase: ph };
        if (ph === 1) say(s, JOE_REVEAL, true, 99, "joe", "reveal");
        else if (ph === 2) say(s, JOHN_ON_REVEAL, true, 99, "john", "johnReact");
        else s.john = null;
        bump();
      },
    };
    (window as unknown as { __CJCD: Api }).__CJCD = api;
    return () => { try { delete (window as unknown as { __CJCD?: Api }).__CJCD; } catch { /* ignore */ } };
  }, [bump]);

  const land = vp.w > vp.h;
  const padTop = "max(8px, env(safe-area-inset-top))";
  const padBot = "max(8px, env(safe-area-inset-bottom))";
  const padL = "max(8px, env(safe-area-inset-left))";
  const padR = "max(8px, env(safe-area-inset-right))";
  const t = theme;
  const sel = sim.current && hud.selected !== null ? sim.current.towers.find((tw) => tw.id === hud.selected) : undefined;

  const btn = (label: string, onClick: () => void, opts: { tone?: "pri" | "danger" | "ghost" | "ok"; grow?: boolean; test?: string; disabled?: boolean; small?: boolean; large?: boolean } = {}): JSX.Element => (
    <button
      type="button"
      data-testid={opts.test}
      disabled={opts.disabled}
      onClick={onClick}
      style={{
        flex: opts.grow ? (opts.large ? "1.3 1 140px" : "1 1 120px") : undefined,
        minHeight: opts.large ? 60 : opts.small ? 36 : 48,
        padding: opts.large ? "14px 18px" : opts.small ? "6px 10px" : "10px 14px",
        borderRadius: 12,
        border: `1px solid ${opts.tone === "pri" ? t.border.focus : t.border.default}`,
        background: opts.disabled ? t.fill.secondary : opts.tone === "pri" ? t.fill.primary : opts.tone === "danger" ? t.fill.dangerSubtle : opts.tone === "ok" ? t.fill.successSubtle : t.fill.secondary,
        color: opts.disabled ? t.text.tertiary : opts.tone === "pri" ? t.text.onPrimary : opts.tone === "danger" ? t.text.danger : opts.tone === "ok" ? t.text.success : t.text.primary,
        fontFamily: "inherit", fontSize: opts.large ? 18 : opts.small ? 13 : 15, fontWeight: opts.large ? 800 : 700, cursor: opts.disabled ? "default" : "pointer",
        opacity: opts.disabled ? 0.55 : 1, WebkitTapHighlightColor: "transparent",
        boxShadow: opts.large && opts.tone === "pri" && !opts.disabled ? "0 2px 0 rgba(0,0,0,0.35), 0 0 0 2px rgba(232,192,80,0.35)" : undefined,
      }}
    >{label}</button>
  );

  const root: CSSProperties = {
    height: "100dvh",
    background: t.bg.base, color: t.text.primary, fontFamily: t.font.family,
    display: "flex", flexDirection: "column", overflow: "hidden",
    paddingTop: padTop, paddingBottom: padBot, paddingLeft: padL, paddingRight: padR,
    boxSizing: "border-box", userSelect: "none",
  } as CSSProperties;

  const shopBtn = (d: TowerDef): JSX.Element => {
    const isFree = !hud.freeUsed && d.id === "ladybug";
    const afford = isFree || hud.cash >= d.cost;
    const on = hud.placing === d.id || hud.pendingPlace?.kind === d.id;
    return (
      <button type="button" key={d.id} data-testid={`shop-${d.id}`} data-keepinfo="1" aria-describedby={info === "tower:" + d.id ? "cjcd-info" : undefined} onClick={() => {
        const s = sim.current; if (!s || s.screen !== "play") return;
        if (s.pendingPlace) cancelPendingPlace(s);
        s.placingCrop = null;
        s.placing = s.placing === d.id ? null : d.id; s.selected = null;
        setInfo(s.placing ? "tower:" + d.id : null);
        bump();
      }} style={{
        width: land ? "100%" : 76, minWidth: 70, flex: land ? "0 0 auto" : "0 0 76px",
        borderRadius: 12, border: `2px solid ${on ? t.border.focus : t.border.default}`,
        background: on ? t.fill.accentSubtle : t.fill.secondary, color: t.text.primary,
        padding: 6, cursor: "pointer", textAlign: "center", fontFamily: "inherit",
        opacity: afford ? 1 : 0.55, boxShadow: d.strain ? `inset 0 0 0 1px ${STRAIN_COL[d.strain].line}` : undefined,
      }}>
        <div style={{ height: 36, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <ShopIcon kind={d.id} />
        </div>
        <div style={{ fontSize: 10, fontWeight: 800, lineHeight: 1.15, marginTop: 2 }}>{d.short}</div>
        <div style={{ fontSize: 11, fontWeight: 700, color: isFree ? t.text.success : afford ? t.text.warning : t.text.danger }}>{isFree ? "FREE" : `$${d.cost}`}</div>
        <div style={{ fontSize: 9, color: t.text.tertiary }}>{d.key}</div>
      </button>
    );
  };

  const playHud = hud.screen !== "title" && hud.screen !== "help";

  const topBar = playHud ? (
    <div data-testid="hud" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
      <div style={{ fontWeight: 800, fontSize: 16, color: t.text.warning }} data-testid="cash">${hud.cash}</div>
      <div style={{ fontWeight: 800, fontSize: 16, color: hud.lives < 30 ? t.text.danger : t.text.success }} data-testid="lives">🌿 {hud.lives}/{hud.maxLives}</div>
      <div style={{ fontWeight: 700, fontSize: 14, color: t.text.secondary, flex: 1 }} data-testid="wave">Wave {hud.wave}{hud.wave > MAX_WAVE ? " · Freeplay" : ""}{hud.waving ? " · INCOMING" : ""}</div>
      {btn(hud.speed === 1 ? "1×" : hud.speed === 2 ? "2×" : "4×", () => { const s = sim.current; if (s) { s.speed = setSpeedPref(cycleSpeed(s.speed)); if (s.screen !== "defeat") persist(s); bump(); } }, { test: "speed", small: true })}
      {btn(hud.waving ? "Wave running" : hud.planting ? "Start Waves" : "Start Wave", () => { const s = sim.current; if (s && s.screen === "play") { if (s.planting) finishPlanting(s); else startWave(s); bump(); } }, { tone: "pri", test: "start-wave", disabled: hud.waving || hud.screen !== "play" || !!hud.cut || !hud.strain, small: true })}
      {btn("Menu", () => { const s = sim.current; if (hud.confirmRestart) return; if (s && (s.screen === "play" || s.screen === "paused")) { s.screen = s.screen === "paused" ? "play" : "paused"; bump(); } }, { test: "menu", small: true })}
      {btn("Restart", () => askRestart(), { tone: "danger", small: true, test: "restart" })}
    </div>
  ) : null;

  const selPanel = sel && playHud && hud.screen === "play" && !hud.cut ? (
    <div data-testid="upgrade-panel" style={{ background: t.bg.elevated, border: `1px solid ${t.border.default}`, borderRadius: 14, padding: 10, marginTop: 6 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, flex: 1, fontSize: 14 }}>{TDEF[sel.kind].name}  {sel.a}/{sel.b}</div>
        {btn(`Target: ${sel.tgt}`, () => { sel.tgt = TARGETS[(TARGETS.indexOf(sel.tgt) + 1) % TARGETS.length]; bump(); }, { small: true, test: "targeting" })}
        {btn(`Sell $${refundOf(sel)}`, () => { sellTower(sim.current as Sim, sel); bump(); }, { tone: "danger", small: true, test: "sell" })}
      </div>
      <div data-testid="upgrade-stats" style={{ fontSize: 11, color: t.text.tertiary, marginBottom: 6, lineHeight: 1.3 }}>{towerStatLine(sel.kind, sel.a, sel.b, false)}</div>
      {sel.kind === "sticky" && <div style={{ fontSize: 12, color: t.text.secondary, marginBottom: 6 }}>{statsFor(sel.kind, sel.a, sel.b).permanent ? "Endless sap — this trap stays." : `Charges left: ${sel.charges}`}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {([0, 1] as const).map((path) => {
          const def = TDEF[sel.kind];
          const tier = path === 0 ? sel.a : sel.b;
          const locked = !canUpgrade(sel, path);
          const next = tier < 4 ? def.paths[path][tier] : null;
          return (
            <div key={path} style={{ background: t.bg.subtle, borderRadius: 10, padding: 8, border: `1px solid ${t.border.default}` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: t.text.accent, marginBottom: 4 }}>Path {path === 0 ? "A" : "B"} · {tier}/4</div>
              {next && !locked ? (
                <>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{next.name}</div>
                  <div style={{ fontSize: 11, color: t.text.secondary, margin: "4px 0 2px" }}>{next.desc}</div>
                  {upgradeDeltaLine(sel.kind, sel.a, sel.b, path) ? <div data-testid={`upg-delta-${path}`} style={{ fontSize: 10.5, color: t.text.tertiary, margin: "0 0 6px", lineHeight: 1.3 }}>{upgradeDeltaLine(sel.kind, sel.a, sel.b, path)}</div> : <div style={{ height: 4 }} />}
                  {btn(hud.bc.tier > 0 ? "Upgrade FREE ⭐" : `Upgrade $${next.cost}`, () => { if (sim.current) upgradeTower(sim.current, sel, path); bump(); }, { tone: hud.cash >= next.cost || hud.bc.tier > 0 ? "pri" : "ghost", small: true, test: `upg-${path}`, disabled: hud.cash < next.cost && hud.bc.tier <= 0 })}
                </>
              ) : (
                <div style={{ fontSize: 12, color: t.text.tertiary }}>{tier >= 4 ? "MAX" : "Locked — the other path is past tier 2."}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  ) : null;

  // active Harvest Blessings as small chips (tap for the description; abilities have a Use button in the card)
  const chips: { key: string; label: string; title: string; line1: string; line2: string; use?: "dust" | "lasso"; n?: number }[] = [];
  {
    const add = (id: BlessId, label: string, extra: { use?: "dust" | "lasso"; n?: number } = {}): void => { const b = blessInfo({ id }); chips.push({ key: id, label, title: b.title, line1: b.line1, line2: b.line2, ...extra }); };
    if (hud.bc.tier > 0) add("tier", "⭐ ×" + hud.bc.tier);
    if (hud.bc.dust > 0 || hud.dusting) add("dust", hud.dusting ? "🌪️ on" : "🌪️ ×" + hud.bc.dust, { use: "dust", n: hud.bc.dust });
    if (hud.bc.lasso > 0) add("lasso", "🪢 ×" + hud.bc.lasso, { use: "lasso", n: hud.bc.lasso });
    if (hud.bc.shield > 0) add("shield", "🛡️ " + hud.bc.shield);
    const buffKinds = Array.from(new Set(hud.blessings.filter((b) => b.id === "buff" && b.kind).map((b) => b.kind as TowerId)));
    for (const k of buffKinds) {
      const n = hud.blessings.filter((b) => b.id === "buff" && b.kind === k).length, pct = Math.round(n * BLESS_BUFF * 100);
      const b = blessInfo({ id: "buff", kind: k });
      chips.push({ key: "buff-" + k, label: "☀️ " + TDEF[k].name.split(" ")[0] + " +" + pct + "%", title: b.title, line1: "+" + pct + "% damage for every " + TDEF[k].name + ".", line2: b.line2 });
    }
    const roots = hud.blessings.filter((b) => b.id === "roots").length;
    if (roots) add("roots", "🌱 +" + roots * BLESS_GIVE.roots);
    if (hud.mut) { const m = mutInfo(hud.mut, hud.strain); chips.push({ key: "mut", label: "🧬 " + STRAINS[hud.mut].name, title: "Mutation: " + m.title, line1: m.line1, line2: m.line2 }); }
    if (hud.ent) chips.push({ key: "ent", label: "🌀 Entourage", title: ENT_INFO.title, line1: ENT_INFO.line1, line2: ENT_INFO.line2 });
  }
  const chipFor = info && info.startsWith("bless:") ? chips.find((c) => "bless:" + c.key === info) : undefined;
  const infoKey = info && ((info === "tower:" + hud.placing) || (hud.pendingPlace && info === "tower:" + hud.pendingPlace.kind) || (info === "crop:" + hud.placingCrop) || !!chipFor) ? info : null;
  const infoData: { title: string; line1: string; line2: string; use?: "dust" | "lasso"; n?: number } | null = infoKey && playHud && hud.screen === "play" && !hud.cut ? (chipFor ? chipFor : itemInfo(infoKey)) : null;
  const useOff = !!infoData && !!infoData.use && (!infoData.n || (infoData.use === "dust" && (!hud.waving || hud.dusting)));
  const infoBox = infoData ? (
    <div id="cjcd-info" data-testid="info-panel" data-keepinfo="1" role="note" style={{
      position: "absolute", left: 8, right: 8, bottom: 8, zIndex: 7, background: "rgba(42,30,18,0.94)", border: `1px solid ${t.border.focus}`,
      borderRadius: 12, padding: "8px 10px", color: "#f3e6c8", boxShadow: "0 8px 24px rgba(0,0,0,0.45)", pointerEvents: "auto",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div data-testid="info-title" style={{ fontWeight: 800, fontSize: 14, flex: 1, fontFamily: "Georgia, serif" }}>{infoData.title}</div>
        <button type="button" data-testid="info-close" aria-label="Close" onClick={() => setInfo(null)} style={{ background: "transparent", border: 0, color: "#c9b48a", fontWeight: 800, fontSize: 16, cursor: "pointer", padding: "0 4px" }}>✕</button>
      </div>
      <div data-testid="info-line1" style={{ fontSize: 12, lineHeight: 1.35, marginTop: 2 }}>{infoData.line1}</div>
      <div data-testid="info-line2" style={{ fontSize: 11, lineHeight: 1.35, marginTop: 3, color: "#d8c49a" }}>{infoData.line2}</div>
      {infoData.use ? (
        <button type="button" data-testid="bless-use" disabled={useOff}
          onClick={() => { const s = sim.current; if (!s) return; if (infoData.use === "dust") useDust(s); else useLasso(s); bump(); }}
          style={{ marginTop: 6, background: "#e8c050", color: "#2a1e10", border: 0, borderRadius: 8, padding: "5px 12px", fontWeight: 800, fontSize: 12, cursor: "pointer", opacity: useOff ? 0.5 : 1 }}>
          {infoData.use === "dust" ? (hud.dusting ? "Storm blowing…" : hud.waving ? "Use now" : "Use during a wave") : "Use now"} ({infoData.n ?? 0} left)
        </button>
      ) : null}
    </div>
  ) : null;
  const chipRow = chips.length && playHud && hud.screen === "play" && !hud.cut ? (
    <div data-testid="bless-chips" style={{ position: "absolute", left: 6, top: 6, zIndex: 6, display: "flex", flexWrap: "wrap", gap: 4, maxWidth: "70%", pointerEvents: "auto" }}>
      {chips.map((c) => (
        <button key={c.key} type="button" data-keepinfo="1" data-testid={"chip-" + c.key} aria-label={c.title}
          onClick={() => setInfo(info === "bless:" + c.key ? null : "bless:" + c.key)}
          style={{ background: "rgba(42,30,18,0.82)", color: "#f3e6c8", border: "1px solid rgba(232,192,80,0.7)", borderRadius: 999, padding: "2px 8px", fontSize: 11, fontWeight: 700, cursor: "pointer", lineHeight: 1.4 }}>{c.label}</button>
      ))}
    </div>
  ) : null;
  const blessCard = hud.blessOffer && playHud && hud.screen === "play" && !hud.cut ? (
    <div data-testid="bless-card" style={{ position: "absolute", inset: 0, zIndex: 9, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(10,8,4,0.55)", padding: 10 }}>
      <div style={{ background: "linear-gradient(180deg,#3e2c14,#22170b)", border: "2px solid #e8c050", borderRadius: 16, padding: 12, maxWidth: 620, width: "100%", maxHeight: "100%", overflowY: "auto", color: "#f3e6c8", boxShadow: "0 12px 40px rgba(0,0,0,0.6)" }}>
        <div style={{ textAlign: "center", fontFamily: "Georgia, serif", fontWeight: 800, fontSize: 18, color: "#f0d060" }}>🌾 Harvest Blessing 🌾</div>
        <div style={{ textAlign: "center", fontSize: 12, margin: "2px 0 8px", color: "#d8c49a" }}>Wave {hud.wave - 1} cleared! Pick one gift from the field.</div>
        <div style={{ display: "flex", flexDirection: land ? "row" : "column", gap: 8 }}>
          {hud.blessOffer.map((o, i) => { const b = blessInfo(o); return (
            <button key={i} type="button" data-testid={"bless-" + o.id} onClick={() => { const s = sim.current; if (s) { takeBlessing(s, i); bump(); } }}
              style={{ flex: 1, textAlign: "left", background: "rgba(255,240,200,0.08)", border: "1px solid rgba(232,192,80,0.6)", borderRadius: 12, padding: "8px 10px", color: "#f3e6c8", cursor: "pointer" }}>
              <div style={{ fontWeight: 800, fontSize: 14 }}>{b.icon} {b.title}</div>
              <div style={{ fontSize: 12, lineHeight: 1.35, marginTop: 2 }}>{b.line1}</div>
              <div style={{ fontSize: 11, lineHeight: 1.35, marginTop: 3, color: "#d8c49a" }}>{b.line2}</div>
            </button>
          ); })}
        </div>
      </div>
    </div>
  ) : null;

  const mutCard = hud.mutOffer && !hud.blessOffer && playHud && hud.screen === "play" && !hud.cut ? (
    <div data-testid="mut-card" style={{ position: "absolute", inset: 0, zIndex: 9, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(10,8,4,0.55)", padding: 10 }}>
      <div style={{ background: "linear-gradient(180deg,#24301c,#141a0e)", border: "2px solid #9ad070", borderRadius: 16, padding: 12, maxWidth: 620, width: "100%", maxHeight: "100%", overflowY: "auto", color: "#f3e6c8", boxShadow: "0 12px 40px rgba(0,0,0,0.6)" }}>
        <div style={{ textAlign: "center", fontFamily: "Georgia, serif", fontWeight: 800, fontSize: 18, color: "#b8e890" }}>🧬 Plant Mutation 🧬</div>
        <div style={{ textAlign: "center", fontSize: 12, margin: "2px 0 8px", color: "#c8d8a8" }}>Wave {MUT_WAVE} beaten! John's hemp threw a sprout. Pick the strain it grows into — a second plant joins the first.</div>
        <div style={{ display: "flex", flexDirection: land ? "row" : "column", gap: 8 }}>
          {hud.mutOffer.map((st, i) => { const m = mutInfo(st, hud.strain); return (
            <button key={st} type="button" data-testid={"mut-" + st} onClick={() => { const s = sim.current; if (s) { takeMutation(s, i); bump(); } }}
              style={{ flex: 1, textAlign: "left", background: STRAIN_COL[st].bg, border: "2px solid " + STRAIN_COL[st].edge, borderRadius: 12, padding: "8px 10px", color: "#f3e6c8", cursor: "pointer" }}>
              <div style={{ fontWeight: 800, fontSize: 14 }}>{STRAINS[st].name} sprout</div>
              <div style={{ fontSize: 11, lineHeight: 1.3, color: "#c9b48a" }}>{STRAINS[st].tag}</div>
              <div style={{ fontSize: 12, lineHeight: 1.35, marginTop: 3 }}>{m.line1}</div>
              <div style={{ fontSize: 11, lineHeight: 1.35, marginTop: 3, color: "#d8c49a" }}>{m.line2}</div>
            </button>
          ); })}
        </div>
      </div>
    </div>
  ) : null;

  const shop = playHud && hud.screen === "play" && !hud.cut ? (
    <div data-testid="shop" style={{ display: "flex", flexDirection: land ? "column" : "row", gap: 6, overflowX: land ? "hidden" : "auto", overflowY: land ? "auto" : "hidden", maxHeight: land ? "100%" : undefined, paddingBottom: 2 }}>
      {towersFor(hud.strain, hud.mut).map(shopBtn)}
    </div>
  ) : null;

  const plantPanel = playHud && hud.screen === "play" && !hud.cut && hud.planting && hud.strain ? (
    <div data-testid="plant-panel" style={{ background: t.bg.elevated, border: `1px solid ${t.border.focus}`, borderRadius: 14, padding: 8, marginBottom: 6, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ fontWeight: 800, fontSize: 14, color: t.text.warning }} data-testid="plant-count">Plant your field · {hud.crops}/{MAX_CROPS}</div>
      <div style={{ fontSize: 12, color: t.text.secondary, lineHeight: 1.3 }}>Pick a seed, then tap open ground. Tap a crop to dig it up.</div>
      <div style={{ display: "flex", flexDirection: land ? "column" : "row", gap: 6 }}>
        {cropsFor(hud.strain).map((k) => {
          const cd = CROPS[k];
          const on = hud.placingCrop === k;
          const full = hud.crops >= MAX_CROPS;
          return (
            <button type="button" key={k} data-testid={`seed-${k}`} data-keepinfo="1" disabled={full} onClick={() => {
              const s = sim.current; if (!s || !s.planting) return;
              if (s.pendingPlace) cancelPendingPlace(s);
              s.placing = null; s.selected = null;
              s.placingCrop = s.placingCrop === k ? null : k;
              setInfo(s.placingCrop ? "crop:" + k : null);
              bump();
            }} style={{
              flex: "1 1 0", minWidth: 0, display: "flex", gap: 6, alignItems: "center", textAlign: "left",
              borderRadius: 12, border: `2px solid ${on ? t.border.focus : t.border.default}`, background: on ? t.fill.accentSubtle : t.fill.secondary,
              color: t.text.primary, padding: 6, cursor: full ? "default" : "pointer", fontFamily: "inherit", opacity: full ? 0.5 : 1,
            }}>
              <CropIcon kind={k} />
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontSize: 12, fontWeight: 800 }}>{cd.name}</span>
                <span style={{ fontSize: 10.5, color: t.text.secondary, lineHeight: 1.25 }}>{cd.desc}</span>
              </span>
            </button>
          );
        })}
      </div>
      {btn(hud.crops < MAX_CROPS ? `Start Waves (${hud.crops}/${MAX_CROPS} planted)` : "Start Waves", () => { const s = sim.current; if (s) { finishPlanting(s); bump(); } }, { tone: "pri", test: "start-waves" })}
    </div>
  ) : null;

  const johnBanner = hud.john && !hud.john.modal && playHud && !hud.cut ? (
    <div data-testid="john-tip" onClick={() => { const s = sim.current; if (s) s.john = null; bump(); }} style={{ display: "flex", gap: 8, alignItems: "center", background: t.bg.elevated, border: `1px solid ${t.border.default}`, borderRadius: 12, padding: 8, marginTop: 6, cursor: "pointer" }}>
      <canvas ref={johnCv} width={80} height={90} style={{ width: 48, height: 54, borderRadius: 8, flex: "0 0 auto", background: t.bg.subtle }} />
      <div style={{ fontSize: 13, lineHeight: 1.35, flex: 1, fontStyle: hud.john.who === "narrator" ? "italic" : "normal" }}>{hud.john.who === "narrator" ? null : <b style={{ color: hud.john.who === "joe" ? "#c4d080" : t.text.accent }}>{hud.john.who === "joe" ? "Joe: " : "Cowboy John: "}</b>}{hud.john.text}</div>
    </div>
  ) : null;

  const overlay = (): JSX.Element | null => {
    if (hud.exitScreen) {
      return (
        <div
          data-testid="exit-screen"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cjcd-exit-title"
          style={{
            position: "fixed", inset: 0, zIndex: 80,
            background: "#1a120c", color: "#f3e6c8",
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: "max(24px, env(safe-area-inset-top)) 24px max(24px, env(safe-area-inset-bottom))",
            boxSizing: "border-box", pointerEvents: "auto", touchAction: "manipulation",
            fontFamily: t.font.family,
          }}
        >
          <div style={{ width: "min(420px, 100%)", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
            <div id="cjcd-exit-title" style={{ fontFamily: "Georgia, serif", fontSize: "clamp(22px, 6vw, 32px)", fontWeight: 800, lineHeight: 1.25, textShadow: "0 2px 8px #000" }}>Game saved — thanks for playing, partner!</div>
            <div style={{ fontSize: 15, color: "#c9b48a", lineHeight: 1.45 }}>swipe the app away to close it</div>
            <button
              type="button"
              data-testid="back-to-menu"
              autoFocus
              onClick={backToMenu}
              onPointerUp={(e) => { e.stopPropagation(); if (e.pointerType !== "mouse") backToMenu(); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); backToMenu(); } }}
              style={{
                marginTop: 8, minHeight: 52, minWidth: 200, padding: "12px 20px", borderRadius: 12,
                border: `1px solid ${t.border.focus}`, background: t.fill.primary, color: t.text.onPrimary,
                fontFamily: "inherit", fontSize: 16, fontWeight: 800, cursor: "pointer",
                WebkitTapHighlightColor: "transparent", touchAction: "manipulation", pointerEvents: "auto",
              }}
            >Back to Menu</button>
          </div>
        </div>
      );
    }
    if (hud.showingHelp && !hud.exitAsk && !hud.saveOpen) return null;
    if (hud.exitAsk) {
      return (
        <Modal title="Leave the farm?" test="exit-ask">
          <div style={{ fontSize: 14, color: t.text.secondary, marginBottom: 12 }}>Your progress is saved between waves. Leave Cowboy John's farm?</div>
          <div style={{ display: "flex", gap: 8 }}>{btn("Stay", () => { const s = sim.current; if (s && s.screen === "paused") s.screen = "play"; bump({ exitAsk: false }); }, { grow: true, test: "stay" })}{btn("Leave", leaveNow, { tone: "danger", grow: true, test: "leave" })}</div>
        </Modal>
      );
    }
    if (hud.saveOpen) {
      const code = sim.current ? exportCodeFrom(simToSave(sim.current)) : (kvGet(SAVE_KEY) ?? "");
      return (
        <Modal title="Save code" test="save-sheet" onBack={() => bump({ saveOpen: false })}>
          <div style={{ fontSize: 13, color: t.text.secondary, marginBottom: 8 }}>Copy this code and paste it later to resume this farm. It also autosaves on this device.</div>
          <textarea data-testid="save-code" readOnly value={code} style={taStyle(t)} />
          <div style={{ display: "flex", gap: 8, margin: "8px 0" }}>{btn("Copy code", () => copyCode(code, (ok) => toast(ok ? "Save code copied." : "Couldn't copy — select it yourself.")), { tone: "pri", grow: true, test: "copy-code" })}</div>
          <div style={{ fontSize: 13, fontWeight: 700, margin: "8px 0 4px" }}>Paste a code</div>
          <textarea data-testid="paste-code" value={paste} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setPaste(e.target.value)} placeholder="Paste CJ1.… here" style={taStyle(t)} />
          {hud.codeMsg && <div style={{ color: t.text.danger, fontSize: 13, marginTop: 4 }}>{hud.codeMsg}</div>}
          {btn("Load code", () => {
            const d = parseCode(paste);
            if (!d) { bump({ codeMsg: "Couldn't read that code. Make sure you pasted the whole thing." }); return; }
            sim.current = applySave(d); persist(sim.current); bump({ saveOpen: false, codeMsg: "" }); toast("Farm loaded.");
          }, { grow: true, test: "load-code" })}
        </Modal>
      );
    }
    if (hud.confirmRestart) {
      return (
        <Modal title="Restart from wave 1?" test="restart-confirm">
          <div style={{ display: "flex", gap: 8 }}>
            {btn("Restart", doRestart, { tone: "danger", grow: true, test: "confirm-restart" })}
            {btn("Cancel", cancelRestart, { grow: true, test: "cancel-restart" })}
          </div>
        </Modal>
      );
    }
    if (hud.john?.modal && playHud && !hud.cut && hud.screen !== "victory" && hud.screen !== "defeat") {
      return (
        <Modal title={hud.john?.who === "joe" ? (hud.john?.beat === "reveal" ? "Joe" : "Joe") : "Cowboy John"} test={hud.john?.beat === "reveal" ? "joe-reveal" : hud.john?.beat === "joeHello" ? "joe-hello" : "john-intro"}>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <canvas ref={johnCv} width={160} height={180} style={{ width: 88, height: 100, borderRadius: 10, flex: "0 0 auto", background: t.bg.subtle }} />
            <div style={{ fontSize: 14, lineHeight: 1.45, flex: 1 }}>{hud.john.text}</div>
          </div>
          <div style={{ marginTop: 14 }}>{btn(hud.john?.beat === "reveal" ? "Let's end this" : hud.john?.beat === "joeHello" ? "Alright" : "Let's get to work", () => {
            const s = sim.current; if (!s) { bump(); return; }
            if (s.john?.beat === "intro") { s.intro = false; say(s, JOE_HELLO, true, 99, "joe", "joeHello"); }
            else if (s.john?.beat === "reveal") { say(s, JOHN_ON_REVEAL, false, 8, "john"); }
            else { s.john = null; s.intro = false; }
            bump();
          }, { tone: "pri", grow: true, test: hud.john?.beat === "intro" ? "skip-intro" : hud.john?.beat === "reveal" ? "skip-reveal" : "skip-joe" })}</div>
        </Modal>
      );
    }
    if (playHud && hud.screen === "play" && !hud.strain && !hud.cut) {
      const card = (st: Strain): JSX.Element => {
        const d = STRAINS[st];
        const tw = TDEF[d.tower], cr = CROPS[d.crop];
        return (
          <button type="button" key={st} data-testid={`strain-${st}`} onClick={() => { const s = sim.current; if (s) { pickStrain(s, st); bump(); } }} style={{
            flex: "1 1 0", minWidth: 0, textAlign: "left", borderRadius: 14, padding: 10, cursor: "pointer", fontFamily: "inherit",
            border: `2px solid ${STRAIN_COL[st].edge}`, background: STRAIN_COL[st].bg, color: "#f3e6c8",
            display: "flex", flexDirection: "column", gap: 6,
          }}>
            <span style={{ fontFamily: "Georgia, serif", fontSize: 20, fontWeight: 800 }}>{st === "ruderalis" ? "Ruderalis (Hybrid)" : d.name}</span>
            <span style={{ fontSize: 12, color: "#c9b48a", lineHeight: 1.3 }}>{d.tag}</span>
            {hud.mode === "fps" && <span style={{ fontSize: 11, fontWeight: 700, color: "#9ee078", background: "rgba(20,40,16,0.55)", padding: "4px 6px", borderRadius: 7 }}>🔫 FPS: {FPS_STRAIN_PERKS[st].summary}</span>}
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}><ShopIcon kind={d.tower} /><span style={{ fontSize: 12, lineHeight: 1.3 }}><b>{tw.name}</b> · ${tw.cost}<br />{tw.role.replace(/^\w+ only\. /, "")}</span></span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}><CropIcon kind={d.crop} /><span style={{ fontSize: 12, lineHeight: 1.3 }}><b>{cr.name}</b> crop<br />{cr.desc}</span></span>
          </button>
        );
      };
      return (
        <Modal title="Pick your strain" test="strain-pick">
          <div style={{ fontSize: 13, color: t.text.secondary, marginBottom: 10 }}>{hud.wave > 1 || hud.planting === false ? "This farm was started before strains existed. Pick one — it adds one tower and one crop; nothing you've built changes." : "Your pick sets what John's hemp grows into and unlocks one extra tower and one extra crop. Everything else is shared."}</div>
          <div style={{ display: "flex", flexDirection: vp.w < 420 ? "column" : "row", gap: 8 }}>{STRAIN_IDS.map(card)}</div>
        </Modal>
      );
    }
    if (hud.screen === "paused") {
      return (
        <Modal title="Paused" test="paused">
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {btn("Resume", () => { const s = sim.current; if (s) s.screen = "play"; bump(); }, { tone: "pri", grow: true, test: "resume" })}
            {btn("How to Play", () => { const s = sim.current; if (s && s.screen === "play") s.screen = "paused"; bump({ showingHelp: true }); }, { grow: true, test: "help-from-pause" })}
            {btn("Save code", () => bump({ saveOpen: true }), { grow: true, test: "save-from-pause" })}
            {btn(hud.mode === "fps" ? "🎮 Mode: First-Person FPS (Switch to TD)" : "Mode: Classic TD (Switch to 🎮 FPS)", () => {
              setModePref(hud.mode === "fps" ? "td" : "fps");
            }, { grow: true, test: "mode-toggle-pause" })}
            {hud.mode === "fps" && btn("🎮 Look & Controller Options", () => {
              const s = sim.current; if (s && s.screen === "paused") s.screen = "play";
              setFpsLookOpen(true);
              bump();
            }, { grow: true, test: "fps-look-pause" })}
            {btn(hud.hd ? "HD visuals: On" : "HD visuals: Off", () => {
              SETTINGS.hd = !SETTINGS.hd;
              saveSettings();
              ensureSprites(true);
              bump({ hd: SETTINGS.hd });
            }, { grow: true, test: "hd-toggle-pause" })}
            <a href="./classic/" data-testid="classic-link-pause" style={{
              display: "block", textAlign: "center", fontSize: 13, fontWeight: 700,
              color: t.text.secondary, textDecoration: "underline", cursor: "pointer", padding: 6,
            }}>Play classic version</a>
            {btn("Restart", () => askRestart(), { tone: "danger", grow: true, test: "restart-pause" })}
            {btn("Title screen", () => goTitle(), { grow: true, test: "to-title" })}
            {btn("Quit farm", () => bump({ exitAsk: true }), { tone: "danger", grow: true, test: "quit-farm" })}
          </div>
        </Modal>
      );
    }
    if (hud.screen === "victory") {
      return (
        <Modal title="The crop stands!" test="victory">
          <div style={{ fontSize: 14, color: t.text.secondary, marginBottom: 12 }}>You held South Field through 40 waves, and ran Joe off the land. Cowboy John is proud. Continue into freeplay, or head back to the title.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {btn("Freeplay", () => { const s = sim.current; if (s) { s.screen = "play"; s.john = null; persist(s); } bump(); }, { tone: "pri", grow: true, test: "freeplay" })}
            {btn("Title", goTitle, { grow: true })}
          </div>
        </Modal>
      );
    }
    if (hud.screen === "defeat") {
      return (
        <Modal title="The crop wilted" test="defeat">
          <div style={{ fontSize: 14, color: t.text.secondary, marginBottom: 12 }}>{sim.current?.revealed ? "Joe took the crop this time. John tips his hat. “We run him off next time.”" : "Cowboy John tips his hat. “We'll plant again, farmhand.”"} Your run ended on wave {Math.max(1, hud.wave)}.</div>
          <div style={{ display: "flex", gap: 8 }}>{btn("Try again", startNew, { tone: "pri", grow: true, test: "retry" })}{btn("Title", goTitle, { grow: true })}</div>
        </Modal>
      );
    }
    return null;
  };

  const helpBody = (
    <div data-testid="help" style={{ overflow: "auto", flex: 1, padding: "8px 4px 20px", fontSize: 14, lineHeight: 1.5 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: 22, color: t.text.accent, flex: 1 }}>How to Play</h2>
        {btn("Back", () => {
          if (sim.current) bump({ showingHelp: false });
          else setHud((h) => ({ ...INIT_HUD, hasSave: !!loadSaved(), hd: SETTINGS.hd, showingHelp: false, screen: "title" }));
        }, { tone: "pri", test: "help-back", small: true })}
      </div>
      <p>You're hired help on Cowboy John's hemp farm. Pests march the dirt path toward his plant. Place towers beside the path and don't let the crop wilt. Lives are the plant's health — it droops as it takes hits. John stops by with tips, and other hands on the farm have a routine of their own. There's no forced tutorial.</p>
      <h3 style={{ color: t.text.warning, fontSize: 16 }}>Placing</h3>
      <p>Pick a tower in the shop, then drag it onto the field. A ghost and range circle follow your pointer or finger — green is a valid spot, red is not. Release to set it down, then Confirm ✓ to plant or Cancel ✗ to put it back. You can drag a pending tower again to nudge it before you confirm. Sticky Traps must sit <b>on</b> the path; everything else sits off it. Tap a placed tower to upgrade or sell. Tapping a shop item or seed also shows a short card with what it does, what it is good against and its key numbers; tap anywhere else to close it.</p>
      <h3 style={{ color: t.text.warning, fontSize: 16 }}>Harvest Blessings</h3>
      <p>Every 5th wave you clear (5, 10, 15…) the field offers three random gifts — pick one: <b>Green Thumb</b> (your next upgrade is free), <b>Dust Storm</b> (2 charges: all pests at 60% speed for 8 s), <b>Scarecrow's Ward</b> (the plant ignores the next 6 regular pests that reach it), <b>Sun-Kissed</b> (+15% damage for one tower type), <b>John's Lasso</b> (3 charges: stun the toughest pest) or <b>Deep Roots</b> (+10 max health, heal 15). Active blessings show as small chips in the top-left of the field; tap one for its card, and use abilities from there. They are kept in your save.</p>
      <p>Beat wave 10 and John's plant mutates once: pick one of the other two strains and a second plant of that strain sprouts beside the pot. It spreads that strain's crop effect around the plant and unlocks that strain's tower. The card comes right after the wave-10 Harvest Blessing. If that leaves you owning Sativa and Indica together, the <b>Entourage Effect</b> (🌀 chip) switches on: pests calmed by Lavender or Garlic smoke take +20% from energized towers (in a Sunflower glow, or Hummingbird Feeders), and every 5th such hit sets off a Haze Burst.</p>
      <h3 style={{ color: t.text.warning, fontSize: 16 }}>Strain and planting</h3>
      <p>A new farm starts by picking a strain. <b>Sativa</b> unlocks the Hummingbird Feeder (fast, long-reaching, hits flyers) and the Sunflower crop (nearby towers strike 6% faster). <b>Indica</b> unlocks the Garlic Smudge Pot (calming smoke that slows and stings every pest nearby) and the Lavender crop (pests near it crawl 14% slower). <b>Ruderalis</b>, the wild third strain, unlocks the Burdock Burr Sling (burrs that make pests take extra damage from everything) and the Stinging Nettle crop (every pest in its ring, flyers too, takes 12% more damage). Before wave 1 you plant two crops on open ground — Clover Cover pays $10 per cleared wave — then press <b>Start Waves</b>.</p>
      <h3 style={{ color: t.text.warning, fontSize: 16 }}>Upgrades</h3>
      <p>Each tower has two paths of four tiers. You can take one path all the way to 4 and the other up to 2 (4/2 or 2/4). Selling refunds 100% of what you spent, including every upgrade.</p>
      <h3 style={{ color: t.text.warning, fontSize: 16 }}>Pests</h3>
      <ul style={{ paddingLeft: 18, margin: 0 }}>
        <li>Spider mites — basic.</li>
        <li>Fast aphids — speedy.</li>
        <li>Armored beetles — shells shrug off light damage.</li>
        <li>Split caterpillars — drop two inchworms when killed.</li>
        <li>Fungus gnats — flying; need anti-air.</li>
        <li>Powdery mildew — hidden; needs detection (UV Lamp).</li>
        <li>Mite Queen — sheds mites as she walks.</li>
        <li>Locust Swarm King — every 10 waves, sheds flying locusts.</li>
        <li>Something worse may be waiting at the end of South Field.</li>
      </ul>
      <h3 style={{ color: t.text.warning, fontSize: 16 }}>Waves</h3>
      <p>40 waves on South Field, then freeplay. Press <b>Start Wave</b> or Space when you're ready. Use 1× / 2× / 4× (or F) when you trust the line. There's room later for more plants and maps.</p>
      <h3 style={{ color: t.text.warning, fontSize: 16 }}>Saving</h3>
      <p>The farm autosaves between waves on this device. Copy a save code from the menu if you want a backup or to move to another phone.</p>
      <h3 style={{ color: t.text.warning, fontSize: 16 }}>Keys</h3>
      <p>1–9 and 0 select towers, Space starts a wave, F cycles 1× / 2× / 4×, Q / E upgrade path A / B, T cycles targeting, X or Shift+S sells, R asks to restart from wave 1, Esc pauses or backs out. The phone back button asks before leaving.</p>

    </div>
  );

  const titleBody = (
    <div data-testid="title" style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
      <canvas
        ref={canvasRef}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.55 }}
      />
      <div style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column", justifyContent: vp.h < 500 ? "flex-start" : "center", alignItems: "center", padding: vp.h < 500 ? 10 : 16, overflowY: "auto", background: "linear-gradient(180deg,rgba(28,20,12,0.2),rgba(28,20,12,0.82))" }}>
        <div style={{ fontFamily: "Georgia, 'Palatino Linotype', serif", fontSize: "clamp(28px, 8vw, 46px)", fontWeight: 800, textAlign: "center", color: t.text.warning, textShadow: "0 2px 0 #3a2410, 0 8px 24px rgba(0,0,0,0.5)", lineHeight: 1.05 }}>Cowboy John's</div>
        <div style={{ fontFamily: "Georgia, serif", fontSize: "clamp(22px, 7vw, 40px)", fontWeight: 800, textAlign: "center", color: t.text.primary, marginBottom: 8, textShadow: "0 2px 8px #000" }}>Crop Defense</div>
        <div style={{ fontSize: 14, color: t.text.secondary, marginBottom: 18, textAlign: "center" }}>Hold South Field. Don't let the crop wilt.</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "min(360px, 100%)" }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", width: "100%", alignItems: "stretch" }}>
            {btn("New Game", () => { if (hud.hasSave) bump({ confirmNew: true }); else startNew(); }, { tone: "pri", grow: true, large: true, test: "new-game" })}
            {hud.hasSave && btn(`Continue (Wave ${Math.max(1, (loadSaved()?.wave ?? 1) | 0)})`, resume, { grow: true, large: true, test: "continue" })}
          </div>
          <div data-testid="mode-picker" style={{ background: "rgba(38,26,16,0.9)", border: `1px solid ${t.border.default}`, borderRadius: 12, padding: "8px 10px" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#ffd866", marginBottom: 6, textAlign: "center" }}>🎮 Have a controller? Choose how to play:</div>
            <div style={{ display: "flex", gap: 6 }}>
              {btn("Classic TD", () => setModePref("td"), { tone: hud.mode === "td" ? "pri" : undefined, small: true, grow: true, test: "mode-td" })}
              {btn("🎮 First-Person FPS", () => setModePref("fps"), { tone: hud.mode === "fps" ? "pri" : undefined, small: true, grow: true, test: "mode-fps" })}
            </div>
          </div>
          {btn("How to Play", () => setHud((h) => ({ ...h, screen: "help", showingHelp: true })), { grow: true, test: "how-to-play" })}
          {btn("Paste save code", () => bump({ saveOpen: true }), { grow: true, test: "paste-save" })}
          {btn("Exit", leaveNow, { tone: "danger", grow: true, test: "exit" })}
          {btn(hud.hd ? "HD visuals: On" : "HD visuals: Off", () => {
            SETTINGS.hd = !SETTINGS.hd;
            saveSettings();
            ensureSprites(true);
            bump({ hd: SETTINGS.hd });
          }, { small: true, grow: true, test: "hd-toggle" })}
          <a href="./classic/" data-testid="classic-link" style={{
            display: "block", textAlign: "center", marginTop: 4, fontSize: 13, fontWeight: 700,
            color: t.text.secondary, textDecoration: "underline", cursor: "pointer", padding: 8,
            WebkitTapHighlightColor: "transparent",
          }}>Play classic version</a>
        </div>
        {hud.confirmNew && (
          <div style={{ marginTop: 12, width: "min(360px, 100%)", background: t.bg.elevated, border: `1px solid ${t.border.default}`, borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 13, marginBottom: 8 }}>Start a new farm? This overwrites your saved run.</div>
            <div style={{ display: "flex", gap: 8 }}>{btn("Overwrite", startNew, { tone: "danger", grow: true, test: "confirm-new" })}{btn("Cancel", () => bump({ confirmNew: false }), { grow: true })}</div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div style={root}>
      <style>{`html,body,#root{height:100%;background:${t.bg.base}} textarea{color:${t.text.primary}}`}</style>
      {(hud.startBanner || hud.toast) && (
        <div style={{ position: "fixed", top: "max(12px, env(safe-area-inset-top))", left: "50%", transform: "translateX(-50%)", zIndex: 45, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, pointerEvents: "none", width: "min(340px, calc(100% - 24px))", boxSizing: "border-box" }}>
          {hud.startBanner ? <div data-testid="start-banner" style={{ width: "100%", boxSizing: "border-box", textAlign: "center", background: t.fill.primary, color: t.text.onPrimary, border: `2px solid ${t.border.focus}`, borderRadius: 14, padding: "10px 16px", fontFamily: "Georgia, serif", fontSize: 18, fontWeight: 800, letterSpacing: 0.3, boxShadow: "0 8px 24px rgba(0,0,0,0.45)" }}>{hud.startBanner}</div> : null}
          {hud.toast ? <div data-testid="toast" style={{ background: t.bg.elevated, border: `1px solid ${t.border.focus}`, borderRadius: 12, padding: "8px 14px", fontWeight: 700, boxShadow: "0 8px 24px rgba(0,0,0,0.4)", color: t.text.primary }}>{hud.toast}</div> : null}
        </div>
      )}
      {hud.screen === "title" && !hud.showingHelp && titleBody}
      {(hud.screen === "help" || hud.showingHelp) && <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, padding: 8 }}>{helpBody}</div>}
      {playHud && !hud.showingHelp && hud.mode === "fps" && (() => {
        const s = sim.current;
        const perks = getCombinedStrainPerks(s?.strain ?? null, s?.mut ?? null);
        const disc = perks.towerDiscount;
        const unlocked = towersFor(s?.strain ?? null, s?.mut ?? null);
        const towerOptions: FpsTowerOption[] = unlocked.map((d) => {
          const st0 = statsFor(d.id, 0, 0);
          return {
            id: d.id,
            name: d.name,
            short: d.short,
            cost: Math.round(d.cost * (1 - disc)),
            role: d.role,
            color: d.color,
            free: !!s && isFreeStarter(s, d.id),
            desc: d.role + " — Upgrades: " + d.paths[0][0].name + " / " + d.paths[1][0].name,
            dmg: Math.round(st0.dmg),
            range: Math.round(st0.range),
            rate: Number(st0.rof.toFixed(1)),
          };
        });
        const toPlacedInfo = (tw: Tower): FpsPlacedTowerInfo => {
          const def = TDEF[tw.kind];
          const nA = tw.a < 4 ? def.paths[0][tw.a] : null;
          const nB = tw.b < 4 ? def.paths[1][tw.b] : null;
          const costA = nA ? Math.round(nA.cost * (1 - disc)) : 0;
          const costB = nB ? Math.round(nB.cost * (1 - disc)) : 0;
          return {
            id: tw.id, kind: tw.kind, name: def.name, a: tw.a, b: tw.b, tgt: tw.tgt, spent: tw.spent,
            nextA: nA ? { name: nA.name, desc: nA.desc, cost: costA } : null,
            nextB: nB ? { name: nB.name, desc: nB.desc, cost: costB } : null,
            canA: !!nA && canUpgrade(tw, 0) && ((s?.bc.tier ?? 0) > 0 || (s?.cash ?? 0) >= costA),
            canB: !!nB && canUpgrade(tw, 1) && ((s?.bc.tier ?? 0) > 0 || (s?.cash ?? 0) >= costB),
          };
        };
        const placedTowers = (s?.towers ?? []).map(toPlacedInfo);
        const lookedTower = s?.fps.build.lookedTowerId != null ? placedTowers.find((pt) => pt.id === s.fps.build.lookedTowerId) ?? null : null;
        const inspectTower = fpsInspectId != null ? placedTowers.find((pt) => pt.id === fpsInspectId) ?? null : null;
        return (
          <div style={{ flex: 1, position: "relative", minHeight: 0, overflow: "hidden", borderRadius: 12, border: `1px solid ${t.border.default}`, background: "#23351d" }}>
            <canvas
              ref={fpsCanvasRef}
              data-testid="fps-canvas"
              style={{ width: "100%", height: "100%", display: "block", touchAction: "none" }}
              onPointerDown={(e) => {
                if (fpsShopOpen || fpsLabOpen || fpsBuildMenuOpen || fpsLookOpen || fpsInspectId !== null) return;
                if (e.pointerType === "mouse" && e.button === 0) {
                  if (document.pointerLockElement === e.currentTarget) {
                    fpsInputRef.current.mouseShoot = true;
                  } else {
                    fpsInputRef.current.dragId = e.pointerId;
                    fpsInputRef.current.lastX = e.clientX;
                    fpsInputRef.current.lastY = e.clientY;
                    try { e.currentTarget.requestPointerLock?.(); } catch { /* ignore */ }
                  }
                } else if (e.pointerType === "mouse" && e.button === 2) {
                  fpsInputRef.current.mouseAim = true;
                } else {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  fpsInputRef.current.dragId = e.pointerId;
                  fpsInputRef.current.lastX = e.clientX;
                  fpsInputRef.current.lastY = e.clientY;
                }
              }}
              onPointerMove={(e) => {
                if (fpsInputRef.current.dragId === e.pointerId) {
                  fpsInputRef.current.mouseDx += (e.clientX - fpsInputRef.current.lastX) * 1.4;
                  fpsInputRef.current.mouseDy += (e.clientY - fpsInputRef.current.lastY) * 1.4;
                  fpsInputRef.current.lastX = e.clientX;
                  fpsInputRef.current.lastY = e.clientY;
                }
              }}
              onPointerUp={(e) => {
                if (e.pointerType === "mouse" && e.button === 0) fpsInputRef.current.mouseShoot = false;
                if (e.pointerType === "mouse" && e.button === 2) fpsInputRef.current.mouseAim = false;
                if (fpsInputRef.current.dragId === e.pointerId) fpsInputRef.current.dragId = -1;
              }}
              onPointerCancel={() => { fpsInputRef.current.dragId = -1; fpsInputRef.current.mouseShoot = false; }}
              onContextMenu={(e) => e.preventDefault()}
            />
            {s && (
              <FpsHud
                wave={s.wave}
                waving={s.waving}
                cash={s.cash}
                lives={s.lives}
                maxLives={s.maxLives}
                aimAssistLocked={SETTINGS.look.aimAssist && s.fps.aimLockId !== null}
                spawnCallout={s.fps.spawnCalloutT > 0 ? s.fps.spawnCallout : ""}
                spawnCues={FPS_BURROWS.map((b, i) => ({ idx: i, x: b.x, z: b.z, beacon: s.fps.burrowBeacon[i] ?? 0, spawning: (s.fps.burrowActiveT[i] ?? 0) > 0 })).filter((c) => c.beacon > 0.15)}
                playerX={s.fps.player.x}
                playerZ={s.fps.player.z}
                playerYaw={s.fps.player.yaw}
                playerHp={s.fps.player.hp}
                playerMaxHp={s.fps.player.maxHp}
                playerHurtT={s.fps.player.hurtT}
                enemies={s.enemies.length}
                strainName={s.strain ? (s.strain === "ruderalis" ? "Ruderalis (Hybrid)" : STRAINS[s.strain].name) : null}
                perks={perks}
                gun={s.fps.gun}
                overdriveT={s.fps.player.overdriveT}
                rapidT={s.fps.player.rapidT}
                dmgBoostT={s.fps.player.dmgBoostT}
                speedT={s.fps.player.speedT}
                nearShop={s.fps.player.nearShop}
                wallCount={s.fps.walls.length}
                reloadingT={s.fps.player.reloadingT}
                hitMarkerT={s.fps.player.hitMarkerT}
                hitCrit={s.fps.player.hitCrit}
                aiming={s.fps.player.aiming}
                padConnected={s.fps.padConnected}
                padName={s.fps.padName}
                shopWide={vp.w >= 640 && vp.w > vp.h}
                drawJohn={(c, w, h, t) => drawJohnPortrait(c, w, h, t)}
                hintText={s.fps.hintT > 0 ? s.fps.hintText : ""}
                buildActive={s.fps.build.active}
                buildKind={s.fps.build.towerKind}
                buildValid={s.fps.build.valid}
                lookedTower={lookedTower}
                towerOptions={towerOptions}
                placedTowers={placedTowers}
                lookSettings={hud.look}
                shopOpen={fpsShopOpen}
                lookOpen={fpsLookOpen}
                inspectTower={inspectTower}
                onSetShopOpen={(open) => { trySetFpsShopOpen(open); }}
                onSetLookOpen={setFpsLookOpen}
                onSetInspectTowerId={setFpsInspectId}
                onUpdateLook={updateLookPref}
                onResetLook={resetLookPref}
                onBuyGunUpgrade={fpsBuyGun}
                onBuyOrEquipWeapon={fpsBuyOrEquipWeapon}
                onCycleWeapon={() => fpsCycleWeapon(1)}
                onUpgradeShopTier={fpsUpgradeShopTier}
                onBuyFertilizer={() => fpsBuySupply("fertilizer")}
                onBuyMedkit={() => fpsBuySupply("medkit")}
                onBuyOverdrive={() => fpsBuySupply("overdrive")}
                onBuyAmmoCurrent={() => fpsBuyAmmo(false)}
                onBuyAmmoAll={() => fpsBuyAmmo(true)}
                onBuyConsumable={fpsBuyConsumable}
                onUpgradeWalls={fpsUpgradeWalls}
                onReload={fpsReloadNow}
                onThrowConsumable={fpsThrowNow}
                onSelectTowerToPlace={(kind) => {
                  s.fps.build.active = !!kind;
                  s.fps.build.towerKind = kind;
                  bump();
                }}
                onConfirmPlace={() => fpsPlaceNow(s)}
                onUpgradeTower={(id, p) => {
                  const tw = s.towers.find((x) => x.id === id);
                  if (tw && upgradeTower(s, tw, p)) bump();
                }}
                onCycleTowerTarget={(id) => {
                  const tw = s.towers.find((x) => x.id === id);
                  if (tw) { tw.tgt = TARGETS[(TARGETS.indexOf(tw.tgt) + 1) % TARGETS.length]; persist(s); bump(); }
                }}
                onSellTower={(id) => {
                  const tw = s.towers.find((x) => x.id === id);
                  if (tw) { sellTower(s, tw); bump(); }
                }}
                onStartWave={() => { startWave(s); bump(); }}
                onPause={() => { s.screen = "paused"; bump(); }}
                onTouchMove={(mx, my) => { fpsInputRef.current.touchMoveX = mx; fpsInputRef.current.touchMoveY = my; }}
                onTouchFire={(f) => { fpsInputRef.current.touchFire = f; }}
                onTouchJump={() => { fpsInputRef.current.jumpQueued = true; }}
                onTouchMelee={() => { fpsInputRef.current.meleeQueued = true; }}
                worldLife={s.fps.worldLife}
                labOpen={fpsLabOpen}
                onSetLabOpen={setFpsLabOpen}
                buildMenuOpen={fpsBuildMenuOpen}
                onSetBuildMenuOpen={setFpsBuildMenuOpen}
                onInteract={fpsInteractNow}
                onBuildOrUpgradeLab={fpsBuildOrUpgradeLabNow}
                onSupplyLab={fpsSupplyLabNow}
                onSellLabBatches={fpsSellLabBatchesNow}
              />
            )}
            {blessCard}
            {mutCard}
          </div>
        );
      })()}
      {playHud && !hud.showingHelp && hud.mode !== "fps" && (
        <div style={{ flex: 1, display: "flex", flexDirection: land ? "row" : "column", minHeight: 0, gap: 8 }}>
          <div style={{ flex: "1 1 auto", display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
            {topBar}
            <div style={{ width: "100%", aspectRatio: `${WW} / ${WH}`, flex: "0 1 auto", minHeight: 140, maxHeight: land ? "100%" : "min(58dvh, calc(100dvw * 0.8))", position: "relative", borderRadius: 14, overflow: "hidden", border: `1px solid ${t.border.default}`, background: "#48b53a" }}>
              <canvas
                ref={canvasRef}
                data-testid="field"
                style={{ width: "100%", height: "100%", display: "block", touchAction: "none" }}
                onPointerDown={(e) => { (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId); onCanvasPtr(e, "down"); }}
                onPointerMove={(e) => onCanvasPtr(e, "move")}
                onPointerUp={(e) => onCanvasPtr(e, "up")}
                onPointerCancel={() => { const s = sim.current; if (s) s.hover = null; }}
                onContextMenu={(e) => e.preventDefault()}
              />
              {infoBox}
              {chipRow}
              {blessCard}
              {mutCard}
              {hud.pendingPlace && !hud.pendingPlace.drag && hud.screen === "play" && !hud.cut && (() => {
                const v = view.current;
                const cssW = v.ox * 2 + WW * v.scale;
                const cssH = v.oy * 2 + WH * v.scale;
                let left = v.ox + hud.pendingPlace.x * v.scale;
                let top = v.oy + hud.pendingPlace.y * v.scale + Math.max(28, 36 * v.scale);
                if (top > cssH - 60) top = v.oy + hud.pendingPlace.y * v.scale - 64;
                left = Math.max(52, Math.min(cssW - 52, left));
                top = Math.max(8, Math.min(cssH - 52, top));
                const act = (ok: boolean): void => {
                  const simState = sim.current; if (!simState) return;
                  if (ok) {
                    const tw = confirmPendingPlace(simState);
                    if (!tw) toast("Can't plant that there.");
                  } else cancelPendingPlace(simState);
                  bump();
                };
                const bstyle = (tone: "ok" | "no"): CSSProperties => ({
                  width: 44, height: 44, borderRadius: 22, cursor: "pointer", fontSize: 22, fontWeight: 800,
                  border: `2px solid ${tone === "ok" ? t.border.focus : t.border.default}`,
                  background: tone === "ok" ? t.fill.successSubtle : t.fill.dangerSubtle,
                  color: tone === "ok" ? t.text.success : t.text.danger,
                  fontFamily: "inherit", lineHeight: 1, WebkitTapHighlightColor: "transparent",
                });
                return (
                  <div data-testid="place-actions" onPointerDown={(e) => e.stopPropagation()} style={{
                    position: "absolute", left, top, transform: "translate(-50%, 0)", zIndex: 8,
                    display: "flex", gap: 10, pointerEvents: "auto",
                  }}>
                    <button type="button" data-testid="place-confirm" title="Confirm" aria-label="Confirm" onClick={() => act(true)} style={bstyle("ok")}>✓</button>
                    <button type="button" data-testid="place-cancel" title="Cancel" aria-label="Cancel" onClick={() => act(false)} style={bstyle("no")}>✗</button>
                  </div>
                );
              })()}
              {hud.cut && (
                <div data-testid={hud.cut.phase === 0 ? "betrayal-cut" : (hud.john?.beat === "reveal" ? "joe-reveal" : "john-react")}
                  onClick={() => { const s = sim.current; if (s) { skipCutscene(s); bump(); } }}
                  style={{ position: "absolute", left: 8, right: 8, bottom: 8, zIndex: 6, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, cursor: "pointer" }}>
                  <div style={{ background: "rgba(20,12,4,0.78)", color: "#f3e6c8", padding: "4px 12px", borderRadius: 999, fontSize: 12, fontWeight: 800, border: "1px solid #8a6238" }}>Tap to skip</div>
                  {hud.cut.phase > 0 && hud.john ? (
                    <div style={{ width: "100%", background: "rgba(42,30,18,0.94)", border: "1px solid #8a6238", borderRadius: 14, padding: 10, display: "flex", gap: 10, boxShadow: "0 10px 28px rgba(0,0,0,0.45)" }}>
                      <canvas ref={johnCv} width={160} height={180} style={{ width: 72, height: 82, borderRadius: 10, flex: "0 0 auto", background: t.bg.subtle }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: 16, color: "#f3e6c8", fontFamily: "Georgia, serif", marginBottom: 4 }}>{hud.john.who === "joe" ? "Joe" : "Cowboy John"}</div>
                        <div style={{ fontSize: 13, lineHeight: 1.4, color: "#f3e6c8" }}>{hud.john.text}</div>
                      </div>
                    </div>
                  ) : (
                    <div style={{ width: "100%", background: "rgba(42,30,18,0.92)", border: "1px solid #8a6238", borderRadius: 14, padding: 10, color: "#f3e6c8", fontSize: 14, fontWeight: 700, textAlign: "center" }}>A swarm is pouring over the hillside...</div>
                  )}
                </div>
              )}
            </div>
            {johnBanner}
            {!land && selPanel}
          </div>
          <div style={{ flex: land ? "0 0 168px" : "0 0 auto", display: "flex", flexDirection: "column", minHeight: 0 }}>
            {plantPanel}
            {shop}
            {land && selPanel}
          </div>
        </div>
      )}
      {overlay()}
    </div>
  );
}

function Modal({ title, children, test, onBack }: { title: string; children: ReactNode; test?: string; onBack?: () => void }): ReactNode {
  return (
    <div data-testid={test} style={{ position: "fixed", inset: 0, zIndex: 30, background: "rgba(10,6,2,0.62)", display: "flex", alignItems: "center", justifyContent: "center", padding: "max(16px, env(safe-area-inset-top)) 16px" }}>
      <div style={{ width: "min(460px, 100%)", background: "#2a1e12", border: "1px solid #8a6238", borderRadius: 16, padding: 16, boxShadow: "0 16px 48px rgba(0,0,0,0.5)", maxHeight: "90dvh", overflow: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", marginBottom: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 20, flex: 1, color: "#f3e6c8", fontFamily: "Georgia, serif" }}>{title}</div>
          {onBack && <button type="button" onClick={onBack} style={{ background: "transparent", border: 0, color: "#c9b48a", fontWeight: 700, cursor: "pointer" }}>Close</button>}
        </div>
        {children}
      </div>
    </div>
  );
}

function taStyle(t: { bg: { subtle: string }; border: { default: string }; text: { primary: string }; font: { mono: string } }): CSSProperties {
  return { width: "100%", minHeight: 80, boxSizing: "border-box", borderRadius: 10, border: `1px solid ${t.border.default}`, background: t.bg.subtle, color: t.text.primary, padding: 8, fontFamily: t.font.mono, fontSize: 11, resize: "vertical" };
}

function ShopIcon({ kind }: { kind: TowerId }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    el.width = 48 * dpr; el.height = 36 * dpr;
    const c = el.getContext("2d"); if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, 48, 36);
    c.translate(24, 26);
    c.scale(0.85, 0.85);
    drawTowerSprite(c, kind, 0, 0);
  }, [kind]);
  return <canvas ref={ref} style={{ width: 48, height: 36 }} />;
}
