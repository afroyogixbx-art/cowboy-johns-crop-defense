import { clampNum } from "./fpsTypes";

/** 12-minute real-time day (720 seconds) mapped to 6:00 AM .. 8:00 PM in-game farm clock. */
export const FPS_DAY_DURATION = 720;

/** Walk-in Alchemy & Hash Lab building on the south-east side of the farm (clear of bug paths & shop). */
export const FPS_LAB = {
  cx: 108,
  cz: 76,
  w: 8.0,
  d: 9.0,
  wallT: 0.45,
  entranceW: 4.0, // wide open WEST entrance
};

/** Explorable Mine connected to the north-east edge of the farm, extending north into a lit cavern. */
export const FPS_MINE = {
  entranceX: 90,
  entranceZ: 4.0,
  minX: 80.5,
  maxX: 99.5,
  minZ: -23.0, // deep back cavern wall
  maxZ: 4.2,   // threshold into ranch
};

/** 3D Dwarf Ore Buyer standing right outside the mine entrance. */
export const FPS_DWARF = {
  name: "Borin the Dwarf",
  x: 85.4,
  z: 7.4,
  preciousPrice: 55, // $55 per precious ore
};

export interface FpsFenceJob {
  id: number;
  x: number;
  z: number;
  rotY: number;
  repaired: boolean;
  reward: number;
}

export interface FpsHerbPatch {
  id: number;
  x: number;
  z: number;
  ready: boolean;
  regrowT: number;
}

export type FpsRestorationId = "windmill" | "bridge" | "greenhouse";

export interface FpsRestorationDef {
  id: FpsRestorationId;
  name: string;
  x: number;
  z: number;
  r: number;
  cashCost: number;
  mineralCost: number;
  benefit: string;
}

export const FPS_RESTORATION_DEFS: FpsRestorationDef[] = [
  {
    id: "windmill",
    name: "Old Windmill & Water Pump",
    x: 76,
    z: 26,
    r: 2.2,
    cashCost: 80,
    mineralCost: 4,
    benefit: "+$18 passive farm income every 30s & +$35 wave bonus",
  },
  {
    id: "bridge",
    name: "Irrigation Bridge Shortcut",
    x: 62,
    z: 34,
    r: 2.4,
    cashCost: 65,
    mineralCost: 3,
    benefit: "Opens central farm shortcut & +18% roaming sprint speed",
  },
  {
    id: "greenhouse",
    name: "Drying Shed & Greenhouse",
    x: 82,
    z: 76,
    r: 2.5,
    cashCost: 95,
    mineralCost: 5,
    benefit: "Doubles wild herb harvests & +$24 passive income every 30s",
  },
];

export interface FpsOreNode {
  id: number;
  kind: "mineral" | "precious";
  oreName: string;
  color: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  respawnT: number;
}

export interface FpsCaveMonster {
  id: number;
  kind: "cave_crawler" | "crystal_brute";
  name: string;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  hp: number;
  maxHp: number;
  spd: number;
  dmg: number;
  r: number;
  meleeCd: number;
  hitT: number;
  respawnT: number;
  ang: number;
}

export interface FpsLabTierDef {
  tier: 1 | 2 | 3;
  name: string;
  cashCost: number;
  mineralCost: number;
  passivePer30s: number;
  batchTime: number;    // seconds to cook 1 sellable hash/alchemy batch
  batchValue: number;   // $ per finished batch
  maxBatches: number;
}

export const FPS_LAB_TIERS: FpsLabTierDef[] = [
  { tier: 1, name: "Lv 1 · Homestead Still", cashCost: 85, mineralCost: 5, passivePer30s: 20, batchTime: 36, batchValue: 75, maxBatches: 4 },
  { tier: 2, name: "Lv 2 · Terpene Extractor", cashCost: 190, mineralCost: 9, passivePer30s: 40, batchTime: 26, batchValue: 130, maxBatches: 6 },
  { tier: 3, name: "Lv 3 · Master Alchemy Lab", cashCost: 340, mineralCost: 14, passivePer30s: 70, batchTime: 18, batchValue: 210, maxBatches: 10 },
];

export interface FpsLabState {
  tier: 0 | 1 | 2 | 3; // 0 = run-down / unbuilt
  mineralSupply: number;
  herbSupply: number;
  batchProgress: number; // 0..1
  finishedBatches: number;
  passiveAccT: number;
}

export interface FpsWorldLifePersist {
  day: number;
  dayTime: number; // 0 .. FPS_DAY_DURATION
  minerals: number;
  preciousOres: number;
  herbs: number;
  restored: Record<FpsRestorationId, boolean>;
  lab: FpsLabState;
  choresDone: number;
}

export interface FpsNearbyInteract {
  kind: "fence" | "herb" | "chore" | "restoration" | "ore" | "dwarf" | "lab";
  id: string;
  label: string;
  detail: string;
  x: number;
  z: number;
}

export interface FpsWorldLifeState {
  day: number;
  dayTime: number;
  minerals: number;
  preciousOres: number;
  herbs: number;
  fences: FpsFenceJob[];
  herbsPatches: FpsHerbPatch[];
  chorePos: { x: number; z: number };
  choreCd: number;
  choresDone: number;
  restored: Record<FpsRestorationId, boolean>;
  restorationPassiveT: number;
  ores: FpsOreNode[];
  caveMonsters: FpsCaveMonster[];
  lab: FpsLabState;
  nearLab: boolean;
  nearDwarf: boolean;
  inMine: boolean;
  nearby: FpsNearbyInteract | null;
  totalPassiveEarned: number;
  totalOreSold: number;
  totalBatchesSold: number;
}

function makeDefaultFences(): FpsFenceJob[] {
  return [
    { id: 1, x: 50, z: 2.6, rotY: 0, repaired: false, reward: 35 },
    { id: 2, x: 28, z: 2.6, rotY: 0, repaired: false, reward: 35 },
    { id: 3, x: 127.6, z: 36, rotY: Math.PI / 2, repaired: false, reward: 40 },
    { id: 4, x: 127.6, z: 70, rotY: Math.PI / 2, repaired: false, reward: 40 },
  ];
}

function makeDefaultHerbPatches(): FpsHerbPatch[] {
  return [
    { id: 1, x: 68, z: 62, ready: true, regrowT: 0 },
    { id: 2, x: 54, z: 22, ready: true, regrowT: 0 },
    { id: 3, x: 96, z: 30, ready: true, regrowT: 0 },
    { id: 4, x: 90, z: 86, ready: true, regrowT: 0 },
    { id: 5, x: 44, z: 74, ready: true, regrowT: 0 },
  ];
}

function makeDefaultOres(): FpsOreNode[] {
  return [
    { id: 1, kind: "mineral", oreName: "Iron-Stone Vein", color: "#8c96a4", x: 83.2, z: -2.0, hp: 2, maxHp: 2, respawnT: 0 },
    { id: 2, kind: "mineral", oreName: "Quartz-Rock Vein", color: "#b6c0cc", x: 96.8, z: -3.5, hp: 2, maxHp: 2, respawnT: 0 },
    { id: 3, kind: "precious", oreName: "Gold Vein", color: "#ffd23f", x: 83.0, z: -9.5, hp: 3, maxHp: 3, respawnT: 0 },
    { id: 4, kind: "mineral", oreName: "Iron-Stone Vein", color: "#8c96a4", x: 97.0, z: -10.5, hp: 2, maxHp: 2, respawnT: 0 },
    { id: 5, kind: "precious", oreName: "Amethyst Crystal", color: "#c258ff", x: 84.5, z: -16.5, hp: 3, maxHp: 3, respawnT: 0 },
    { id: 6, kind: "mineral", oreName: "Quartz-Rock Vein", color: "#b6c0cc", x: 95.5, z: -17.0, hp: 2, maxHp: 2, respawnT: 0 },
    { id: 7, kind: "precious", oreName: "Emerald Cluster", color: "#36e888", x: 87.5, z: -21.0, hp: 3, maxHp: 3, respawnT: 0 },
    { id: 8, kind: "precious", oreName: "Royal Gold Lode", color: "#ffbf28", x: 93.2, z: -21.2, hp: 3, maxHp: 3, respawnT: 0 },
  ];
}

function makeDefaultCaveMonsters(): FpsCaveMonster[] {
  return [
    { id: 1, kind: "cave_crawler", name: "Cave Crawler", x: 88, z: -7.5, homeX: 88, homeZ: -7.5, hp: 42, maxHp: 42, spd: 3.6, dmg: 9, r: 0.72, meleeCd: 0.5, hitT: 0, respawnT: 0, ang: 0 },
    { id: 2, kind: "cave_crawler", name: "Cave Crawler", x: 93.5, z: -13.0, homeX: 93.5, homeZ: -13.0, hp: 48, maxHp: 48, spd: 3.8, dmg: 10, r: 0.75, meleeCd: 0.5, hitT: 0, respawnT: 0, ang: 0 },
    { id: 3, kind: "crystal_brute", name: "Crystal Brute", x: 90.0, z: -19.2, homeX: 90.0, homeZ: -19.2, hp: 95, maxHp: 95, spd: 2.8, dmg: 15, r: 1.05, meleeCd: 0.8, hitT: 0, respawnT: 0, ang: 0 },
  ];
}

export function normalizeWorldLife(raw?: Partial<FpsWorldLifePersist> | null): FpsWorldLifeState {
  const o = raw ?? {};
  const restored: Record<FpsRestorationId, boolean> = {
    windmill: !!o.restored?.windmill,
    bridge: !!o.restored?.bridge,
    greenhouse: !!o.restored?.greenhouse,
  };
  const lt = o.lab?.tier;
  const labTier: 0 | 1 | 2 | 3 = lt === 3 ? 3 : lt === 2 ? 2 : lt === 1 ? 1 : 0;
  const lab: FpsLabState = {
    tier: labTier,
    mineralSupply: Math.max(0, Math.floor(o.lab?.mineralSupply ?? 0)),
    herbSupply: Math.max(0, Math.floor(o.lab?.herbSupply ?? 0)),
    batchProgress: clampNum(o.lab?.batchProgress ?? 0, 0, 1),
    finishedBatches: Math.max(0, Math.floor(o.lab?.finishedBatches ?? 0)),
    passiveAccT: Math.max(0, o.lab?.passiveAccT ?? 0),
  };

  return {
    day: Math.max(1, Math.floor(o.day ?? 1)),
    dayTime: clampNum(o.dayTime ?? 120, 0, FPS_DAY_DURATION), // starts at ~8:20 AM sunny morning
    minerals: Math.max(0, Math.floor(o.minerals ?? 0)),
    preciousOres: Math.max(0, Math.floor(o.preciousOres ?? 0)),
    herbs: Math.max(0, Math.floor(o.herbs ?? 0)),
    fences: makeDefaultFences(),
    herbsPatches: makeDefaultHerbPatches(),
    chorePos: { x: 103.5, z: 45.2 },
    choreCd: 0,
    choresDone: Math.max(0, Math.floor(o.choresDone ?? 0)),
    restored,
    restorationPassiveT: 0,
    ores: makeDefaultOres(),
    caveMonsters: makeDefaultCaveMonsters(),
    lab,
    nearLab: false,
    nearDwarf: false,
    inMine: false,
    nearby: null,
    totalPassiveEarned: 0,
    totalOreSold: 0,
    totalBatchesSold: 0,
  };
}

export function serializeWorldLife(wl: FpsWorldLifeState): FpsWorldLifePersist {
  return {
    day: wl.day,
    dayTime: Math.round(wl.dayTime * 10) / 10,
    minerals: wl.minerals,
    preciousOres: wl.preciousOres,
    herbs: wl.herbs,
    restored: { ...wl.restored },
    lab: { ...wl.lab },
    choresDone: wl.choresDone,
  };
}

/** Format 0..FPS_DAY_DURATION as 6:00 AM .. 8:00 PM + phase label. */
export function formatDayClock(day: number, dayTime: number): { clock: string; phase: string; progress: number } {
  const progress = clampNum(dayTime / FPS_DAY_DURATION, 0, 0.9999);
  const totalMinutes = 6 * 60 + Math.floor(progress * 14 * 60); // 6:00 AM -> 8:00 PM
  const h24 = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const mm = mins < 10 ? "0" + mins : String(mins);
  const phase = progress < 0.25 ? "Morning" : progress < 0.62 ? "Midday" : progress < 0.84 ? "Afternoon" : "Dusk";
  return { clock: "Day " + day + " · " + h12 + ":" + mm + " " + ampm, phase, progress };
}

export function isInsideMineArea(x: number, z: number): boolean {
  return x >= FPS_MINE.minX && x <= FPS_MINE.maxX && z <= FPS_MINE.maxZ && z >= FPS_MINE.minZ - 1;
}

export function isInsideLabArea(x: number, z: number): boolean {
  const hw = FPS_LAB.w * 0.5 + 1.4;
  const hd = FPS_LAB.d * 0.5 + 1.0;
  return x >= FPS_LAB.cx - hw && x <= FPS_LAB.cx + hw && z >= FPS_LAB.cz - hd && z <= FPS_LAB.cz + hd;
}

export function isNearDwarf(x: number, z: number): boolean {
  return Math.hypot(x - FPS_DWARF.x, z - FPS_DWARF.z) <= 4.0;
}

export function getLabTierDef(tier: number): FpsLabTierDef {
  return FPS_LAB_TIERS[clampNum(tier - 1, 0, FPS_LAB_TIERS.length - 1)];
}

/** Advance Day clock, passive farm/Lab income, Lab alchemy/hash batches, ore/herb respawns, and cave monsters. */
export function stepWorldLife(
  wl: FpsWorldLifeState,
  player: { x: number; y: number; z: number },
  dt: number,
  cb: {
    addCash: (amount: number, reason: string) => void;
    damagePlayer: (dmg: number) => void;
    onHint: (msg: string) => void;
  },
): void {
  // 1. Day clock (12-minute days)
  wl.dayTime += dt;
  if (wl.dayTime >= FPS_DAY_DURATION) {
    wl.dayTime -= FPS_DAY_DURATION;
    wl.day += 1;
    // New day refreshes fences, wild herbs, mine ore veins, and cave monsters
    for (const f of wl.fences) f.repaired = false;
    for (const h of wl.herbsPatches) { h.ready = true; h.regrowT = 0; }
    for (const o of wl.ores) { o.hp = o.maxHp; o.respawnT = 0; }
    for (const m of wl.caveMonsters) { m.hp = m.maxHp; m.respawnT = 0; m.x = m.homeX; m.z = m.homeZ; }
    cb.onHint("Dawn of Day " + wl.day + "! Mine veins, herbs & farm chores refreshed.");
  }

  // 2. Cooldowns & respawns
  if (wl.choreCd > 0) wl.choreCd = Math.max(0, wl.choreCd - dt);
  for (const h of wl.herbsPatches) {
    if (!h.ready) {
      h.regrowT -= dt;
      if (h.regrowT <= 0) { h.ready = true; h.regrowT = 0; }
    }
  }
  for (const o of wl.ores) {
    if (o.hp <= 0) {
      o.respawnT -= dt;
      if (o.respawnT <= 0) { o.hp = o.maxHp; o.respawnT = 0; }
    }
  }

  // 3. Restored farm landmarks passive income (every 30s)
  const farmPassive = (wl.restored.windmill ? 18 : 0) + (wl.restored.greenhouse ? 24 : 0);
  if (farmPassive > 0) {
    wl.restorationPassiveT += dt;
    if (wl.restorationPassiveT >= 30) {
      wl.restorationPassiveT -= 30;
      wl.totalPassiveEarned += farmPassive;
      cb.addCash(farmPassive, "Farm restoration income +$" + farmPassive);
    }
  }

  // 4. The Lab alchemy / hash-making passive income + finished sellable batches (runs while supplied!)
  if (wl.lab.tier >= 1 && wl.lab.mineralSupply > 0 && wl.lab.herbSupply > 0) {
    const def = getLabTierDef(wl.lab.tier);
    wl.lab.passiveAccT += dt;
    if (wl.lab.passiveAccT >= 30) {
      wl.lab.passiveAccT -= 30;
      wl.totalPassiveEarned += def.passivePer30s;
      cb.addCash(def.passivePer30s, "The Lab passive income +$" + def.passivePer30s);
    }
    if (wl.lab.finishedBatches < def.maxBatches) {
      wl.lab.batchProgress += dt / def.batchTime;
      if (wl.lab.batchProgress >= 1) {
        wl.lab.batchProgress -= 1;
        wl.lab.finishedBatches += 1;
        wl.lab.mineralSupply = Math.max(0, wl.lab.mineralSupply - 1);
        wl.lab.herbSupply = Math.max(0, wl.lab.herbSupply - 1);
        cb.onHint("The Lab finished a Hash/Alchemy Batch! Collect & sell at The Lab.");
      }
    }
  }

  // 5. Location flags
  wl.inMine = isInsideMineArea(player.x, player.z);
  wl.nearLab = isInsideLabArea(player.x, player.z);
  wl.nearDwarf = isNearDwarf(player.x, player.z);

  // 6. Cave Monsters patrolling & guarding the mine (never leave the mine or leak the hemp plant!)
  for (const m of wl.caveMonsters) {
    if (m.hitT > 0) m.hitT = Math.max(0, m.hitT - dt);
    if (m.meleeCd > 0) m.meleeCd = Math.max(0, m.meleeCd - dt);
    if (m.hp <= 0) {
      m.respawnT -= dt;
      if (m.respawnT <= 0) {
        m.hp = m.maxHp;
        m.x = m.homeX;
        m.z = m.homeZ;
      }
      continue;
    }
    const distP = Math.hypot(player.x - m.x, player.z - m.z);
    const aggro = wl.inMine && distP <= 13.5;
    const tx = aggro ? clampNum(player.x, FPS_MINE.minX + 1.2, FPS_MINE.maxX - 1.2) : m.homeX;
    const tz = aggro ? clampNum(player.z, FPS_MINE.minZ + 1.2, FPS_MINE.maxZ - 2.0) : m.homeZ;
    const dx = tx - m.x;
    const dz = tz - m.z;
    const rem = Math.hypot(dx, dz);
    if (aggro && distP <= m.r + 1.05 && player.y < 0.9) {
      if (m.meleeCd <= 0) {
        m.meleeCd = 1.15;
        cb.damagePlayer(m.dmg);
      }
    } else if (rem > 0.25) {
      const step = Math.min(rem, m.spd * dt);
      m.x = clampNum(m.x + (dx / rem) * step, FPS_MINE.minX + 1.0, FPS_MINE.maxX - 1.0);
      m.z = clampNum(m.z + (dz / rem) * step, FPS_MINE.minZ + 1.0, FPS_MINE.maxZ - 1.6);
      m.ang = Math.atan2(dx, dz);
    }
  }

  // 7. Compute closest proximity interactable for clean HUD prompt
  let best: FpsNearbyInteract | null = null;
  let bestD = 4.2;

  if (wl.nearDwarf) {
    const d = Math.hypot(player.x - FPS_DWARF.x, player.z - FPS_DWARF.z);
    if (d < bestD) {
      bestD = d;
      best = {
        kind: "dwarf",
        id: "dwarf",
        label: wl.preciousOres > 0
          ? "Sell " + wl.preciousOres + " Precious Ore to " + FPS_DWARF.name + " (+$" + (wl.preciousOres * FPS_DWARF.preciousPrice) + ")"
          : "Talk to " + FPS_DWARF.name + " (Bring Precious Ores from the mine!)",
        detail: "Press E / X",
        x: FPS_DWARF.x,
        z: FPS_DWARF.z,
      };
    }
  }

  if (wl.nearLab) {
    best = {
      kind: "lab",
      id: "lab",
      label: wl.lab.tier === 0 ? "Inspect Run-Down Lab (Build with Minerals)" : "Open The Lab (Lv " + wl.lab.tier + " · " + wl.lab.finishedBatches + " ready)",
      detail: "Press E / X",
      x: FPS_LAB.cx,
      z: FPS_LAB.cz,
    };
    bestD = 0;
  }

  for (const o of wl.ores) {
    if (o.hp <= 0) continue;
    const d = Math.hypot(player.x - o.x, player.z - o.z);
    if (d < Math.min(bestD, 3.6)) {
      bestD = d;
      best = {
        kind: "ore",
        id: String(o.id),
        label: "Mine " + o.oreName + " (" + o.hp + "/" + o.maxHp + ")",
        detail: "Press E / Bash",
        x: o.x,
        z: o.z,
      };
    }
  }

  for (const f of wl.fences) {
    if (f.repaired) continue;
    const d = Math.hypot(player.x - f.x, player.z - f.z);
    if (d < bestD) {
      bestD = d;
      best = {
        kind: "fence",
        id: String(f.id),
        label: "Repair Broken Fence (+$" + f.reward + ")",
        detail: "Press E / X",
        x: f.x,
        z: f.z,
      };
    }
  }

  for (const h of wl.herbsPatches) {
    if (!h.ready) continue;
    const d = Math.hypot(player.x - h.x, player.z - h.z);
    if (d < Math.min(bestD, 3.6)) {
      bestD = d;
      const qty = wl.restored.greenhouse ? 4 : 2;
      best = {
        kind: "herb",
        id: String(h.id),
        label: "Gather Wild Herbs (+$15 & +" + qty + " Herbs)",
        detail: "Press E / X",
        x: h.x,
        z: h.z,
      };
    }
  }

  {
    const d = Math.hypot(player.x - wl.chorePos.x, player.z - wl.chorePos.z);
    if (d < Math.min(bestD, 3.8) && wl.choreCd <= 0) {
      bestD = d;
      best = {
        kind: "chore",
        id: "john-chore",
        label: "Help Cowboy John Haul Feed Sacks (+$45)",
        detail: "Press E / X",
        x: wl.chorePos.x,
        z: wl.chorePos.z,
      };
    }
  }

  for (const r of FPS_RESTORATION_DEFS) {
    if (wl.restored[r.id]) continue;
    const d = Math.hypot(player.x - r.x, player.z - r.z);
    if (d < Math.min(bestD, r.r + 2.4)) {
      bestD = d;
      best = {
        kind: "restoration",
        id: r.id,
        label: "Restore " + r.name + " ($" + r.cashCost + " & " + r.mineralCost + " Minerals)",
        detail: r.benefit,
        x: r.x,
        z: r.z,
      };
    }
  }

  wl.nearby = best;
}

/** Execute the current nearby world interaction (fence repair, herb gather, chore, restoration, ore mining, dwarf sale, or lab open). */
export function performWorldInteract(
  wl: FpsWorldLifeState,
  cash: number,
  cb: {
    deltaCash: (delta: number) => void;
    onOpenLab: () => void;
    onHint: (msg: string) => void;
  },
): { ok: boolean; kind?: FpsNearbyInteract["kind"]; msg?: string } {
  const n = wl.nearby;
  if (!n) return { ok: false };

  if (n.kind === "lab") {
    cb.onOpenLab();
    return { ok: true, kind: "lab" };
  }

  if (n.kind === "dwarf") {
    if (wl.preciousOres <= 0) {
      const msg = "Borin: 'Bring me Gold, Amethyst, or Emerald from the mine and I'll pay top dollar!'";
      cb.onHint(msg);
      return { ok: false, kind: "dwarf", msg };
    }
    const sold = wl.preciousOres;
    const earn = sold * FPS_DWARF.preciousPrice;
    wl.preciousOres = 0;
    wl.totalOreSold += sold;
    cb.deltaCash(earn);
    const msg = "Sold " + sold + " Precious Ore to Borin for +$" + earn + "!";
    cb.onHint(msg);
    return { ok: true, kind: "dwarf", msg };
  }

  if (n.kind === "fence") {
    const f = wl.fences.find((x) => String(x.id) === n.id && !x.repaired);
    if (!f) return { ok: false };
    f.repaired = true;
    cb.deltaCash(f.reward);
    const msg = "Patched broken fence! +$" + f.reward;
    cb.onHint(msg);
    return { ok: true, kind: "fence", msg };
  }

  if (n.kind === "herb") {
    const h = wl.herbsPatches.find((x) => String(x.id) === n.id && x.ready);
    if (!h) return { ok: false };
    h.ready = false;
    h.regrowT = 75;
    const qty = wl.restored.greenhouse ? 4 : 2;
    wl.herbs += qty;
    cb.deltaCash(15);
    const msg = "Gathered +" + qty + " Wild Herbs & +$15!";
    cb.onHint(msg);
    return { ok: true, kind: "herb", msg };
  }

  if (n.kind === "chore") {
    if (wl.choreCd > 0) return { ok: false };
    wl.choreCd = 45;
    wl.choresDone += 1;
    cb.deltaCash(45);
    const msg = "Helped Cowboy John haul feed sacks! +$45";
    cb.onHint(msg);
    return { ok: true, kind: "chore", msg };
  }

  if (n.kind === "ore") {
    const o = wl.ores.find((x) => String(x.id) === n.id && x.hp > 0);
    if (!o) return { ok: false };
    o.hp -= 1;
    if (o.hp <= 0) {
      o.respawnT = 90;
      if (o.kind === "mineral") {
        wl.minerals += 3;
        const msg = "Mined " + o.oreName + "! +3 Minerals (for Farm & Lab)";
        cb.onHint(msg);
        return { ok: true, kind: "ore", msg };
      } else {
        wl.preciousOres += 2;
        const msg = "Mined " + o.oreName + "! +2 Precious Ores (sell to Borin!)";
        cb.onHint(msg);
        return { ok: true, kind: "ore", msg };
      }
    }
    const msg = "Struck " + o.oreName + " (" + o.hp + " hits left)";
    cb.onHint(msg);
    return { ok: true, kind: "ore", msg };
  }

  if (n.kind === "restoration") {
    const def = FPS_RESTORATION_DEFS.find((r) => r.id === n.id);
    if (!def || wl.restored[def.id]) return { ok: false };
    if (cash < def.cashCost || wl.minerals < def.mineralCost) {
      const msg = "Need $" + def.cashCost + " & " + def.mineralCost + " Minerals to restore " + def.name + ".";
      cb.onHint(msg);
      return { ok: false, kind: "restoration", msg };
    }
    cb.deltaCash(-def.cashCost);
    wl.minerals -= def.mineralCost;
    wl.restored[def.id] = true;
    const msg = "Restored " + def.name + "! " + def.benefit;
    cb.onHint(msg);
    return { ok: true, kind: "restoration", msg };
  }

  return { ok: false };
}

/** Build or upgrade The Lab using mined minerals + cash. */
export function buildOrUpgradeLab(
  wl: FpsWorldLifeState,
  cash: number,
  deltaCash: (d: number) => void,
): { ok: boolean; msg: string } {
  const nextTier = (wl.lab.tier + 1) as 1 | 2 | 3;
  const def = FPS_LAB_TIERS.find((t) => t.tier === nextTier);
  if (!def) return { ok: false, msg: "The Lab is already at max level!" };
  if (cash < def.cashCost || wl.minerals < def.mineralCost) {
    return { ok: false, msg: "Need $" + def.cashCost + " & " + def.mineralCost + " Minerals for " + def.name + "." };
  }
  deltaCash(-def.cashCost);
  wl.minerals -= def.mineralCost;
  wl.lab.tier = nextTier;
  return { ok: true, msg: (nextTier === 1 ? "Built " : "Upgraded to ") + def.name + "!" };
}

/** Supply The Lab with mined minerals & gathered herbs so it runs alchemy/hash batches. */
export function supplyTheLab(wl: FpsWorldLifeState): { ok: boolean; msg: string } {
  if (wl.lab.tier < 1) return { ok: false, msg: "Build The Lab first using mine minerals!" };
  const addMin = Math.min(wl.minerals, 5);
  const addHerb = Math.min(wl.herbs, 5);
  if (addMin <= 0 && addHerb <= 0) {
    return { ok: false, msg: "Gather Wild Herbs on the farm and mine Minerals to supply The Lab!" };
  }
  wl.minerals -= addMin;
  wl.herbs -= addHerb;
  wl.lab.mineralSupply += addMin;
  wl.lab.herbSupply += addHerb;
  return { ok: true, msg: "Supplied The Lab (+" + addMin + " Minerals, +" + addHerb + " Herbs)!" };
}

/** Collect & sell all finished Hash/Alchemy batches from The Lab for cash. */
export function sellLabBatches(
  wl: FpsWorldLifeState,
  deltaCash: (d: number) => void,
): { ok: boolean; sold: number; earn: number; msg: string } {
  if (wl.lab.tier < 1 || wl.lab.finishedBatches <= 0) {
    return { ok: false, sold: 0, earn: 0, msg: "No finished batches ready to sell yet." };
  }
  const def = getLabTierDef(wl.lab.tier);
  const sold = wl.lab.finishedBatches;
  const earn = sold * def.batchValue;
  wl.lab.finishedBatches = 0;
  wl.totalBatchesSold += sold;
  deltaCash(earn);
  return { ok: true, sold, earn, msg: "Sold " + sold + " Hash/Alchemy batch" + (sold > 1 ? "es" : "") + " for +$" + earn + "!" };
}
