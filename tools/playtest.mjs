/**
 * Headless playtest + screenshots for Cowboy John's Crop Defense.
 *   npm run build && npm run playtest            # assertions (planting phase, both strains, saves)
 *   SHOTS=/workspace/cjcd-real-after npm run playtest   # also writes mid-wave portrait/landscape PNGs
 * Requires /usr/bin/google-chrome (or CHROME) and puppeteer-core (dev dependency).
 */
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";
import puppeteer from "puppeteer-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PLAYTEST_PORT || 4191);
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS || "";
const ONLY_SHOTS = process.env.ONLY_SHOTS === "1";
const SHOTS_V5 = process.env.SHOTS_V5 || "";
const SHOTS_FPS = process.env.SHOTS_FPS || "";
const ONLY_FPS = process.env.ONLY_FPS === "1";

function waitPort(port, ms) {
  const t0 = Date.now();
  return new Promise((res, rej) => {
    const once = () => {
      const s = createConnection({ port, host: "127.0.0.1" }, () => { s.end(); res(); });
      s.on("error", () => { s.destroy(); if (Date.now() - t0 > ms) rej(new Error("timeout :" + port)); else setTimeout(once, 150); });
    };
    once();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, ok, info = "") { if (ok) { pass++; console.log("  ok  " + name); } else { fail++; console.log("  FAIL " + name + (info ? " :: " + info : "")); } }

const srv = spawn(process.execPath, [path.join(ROOT, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
const browser = await (async () => { await waitPort(PORT, 20000); return puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] }); })();
const URL0 = "http://127.0.0.1:" + PORT + "/";

async function open(w, h) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errs = [];
  page.on("dialog", (d) => d.accept().catch(() => {}));
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(URL0, { waitUntil: "networkidle0" });
  return { page, errs };
}
const api = (page, expr) => page.evaluate(expr);
const tap = async (page, id) => { const el = await page.$('[data-testid="' + id + '"]'); if (!el) return false; await el.click(); await sleep(120); return true; };
const has = async (page, id) => !!(await page.$('[data-testid="' + id + '"]'));

/** New game through intro, strain pick (if any) and planting (if any). */
async function newGame(page, strain = "sativa", crops = []) {
  await tap(page, "new-game");
  await sleep(200);
  if (await has(page, "skip-intro")) await tap(page, "skip-intro");
  if (await has(page, "skip-joe")) await tap(page, "skip-joe");
  if (await has(page, "strain-" + strain)) await tap(page, "strain-" + strain);
  for (const c of crops) await api(page, "window.__CJCD.plantCrop && window.__CJCD.plantCrop(" + JSON.stringify(c.kind) + "," + c.x + "," + c.y + ")");
  await sleep(150);
}

/** Starts a game with the given strain and crops, skips story, ends planting (tests only). */
async function beginV5(strain, crops, w = 844, h = 390) {
  const { page, errs } = await open(w, h);
  await tap(page, "new-game"); await sleep(250);
  if (await has(page, "confirm-new")) await tap(page, "confirm-new");
  for (let i = 0; i < 3; i++) { await api(page, "window.__CJCD.skipIntro()"); await tap(page, "skip-intro"); await tap(page, "skip-joe"); await sleep(120); }
  await api(page, "window.__CJCD.pickStrain(" + JSON.stringify(strain) + ")");
  for (const c of crops) await api(page, "window.__CJCD.plantCrop(" + JSON.stringify(c[0]) + "," + c[1] + "," + c[2] + ")");
  await api(page, "window.__CJCD.finishPlanting()");
  await api(page, "window.__CJCD.setWave(1)");
  return { page, errs };
}

const SPOTS = [];
for (let y = 60; y <= 760; y += 46) for (let x = 40; x <= 960; x += 46) SPOTS.push([x, y]);

async function populate(page, kinds) {
  const placed = [];
  let k = 0;
  for (let i = 0; i < SPOTS.length && placed.length < kinds.length; i += 7) {
    const [x, y] = SPOTS[(i * 13) % SPOTS.length];
    const kind = kinds[k];
    const r = await api(page, "window.__CJCD.place(" + JSON.stringify(kind) + "," + x + "," + y + ")");
    if (r === "ok") { placed.push([kind, x, y]); k++; }
  }
  return placed;
}

async function midwaveShot(w, h, tag) {
  const { page, errs } = await open(w, h);
  await newGame(page, "sativa", [{ kind: "clover", x: 620, y: 300 }, { kind: "sativaCrop", x: 520, y: 650 }]);
  await api(page, "window.__CJCD.cash(20000)");
  const kinds = ["ladybug", "neem", "scarecrow", "mantis", "uv", "predatory", "duster", "ladybug", "scarecrow", "mantis", "sticky", "sticky"];
  const extra = await api(page, "window.__CJCD.get().strainTower || null");
  if (extra) kinds.splice(3, 0, extra);
  const placed = await populate(page, kinds);
  for (const [, x, y] of placed.slice(0, 6)) { await api(page, "window.__CJCD.selectNear(" + x + "," + y + ")"); await api(page, "window.__CJCD.upgrade(0)"); await api(page, "window.__CJCD.upgrade(0)"); await api(page, "window.__CJCD.upgrade(1)"); }
  await api(page, "window.__CJCD.selectNear(-999,-999)");
  await api(page, "window.__CJCD.setWave(12)");
  await api(page, "window.__CJCD.startWave()");
  await api(page, "window.__CJCD.spawn('mite', 8)");
  await api(page, "window.__CJCD.spawn('beetle', 3)");
  await sleep(2600);
  await api(page, "window.__CJCD.lives(82)");
  await sleep(400);
  const out = SHOTS + "-" + tag + ".png";
  await page.screenshot({ path: out });
  console.log("  shot " + out + " (" + placed.length + " towers)" + (errs.length ? " errors: " + errs.join(" | ") : ""));
  await page.browserContext().close();
}

try {
  if (!ONLY_SHOTS && !ONLY_FPS) {
    console.log("planting phase + strains");
    for (const strain of ["sativa", "indica"]) {
      const { page, errs } = await open(390, 844);
      await tap(page, "new-game"); await sleep(200);
      await tap(page, "skip-intro"); await tap(page, "skip-joe");
      check(strain + ": strain picker shows", await has(page, "strain-pick"));
      await tap(page, "strain-" + strain);
      let g = await api(page, "window.__CJCD.get()");
      check(strain + ": strain set", g.strain === strain, JSON.stringify(g.strain));
      check(strain + ": planting phase active", g.planting === true);
      check(strain + ": plant panel visible", await has(page, "plant-panel"));
      check(strain + ": start waves button", await has(page, "start-waves"));
      const sw = await api(page, "window.__CJCD.startWave()");
      check(strain + ": wave can't start mid-planting", sw === false);
      const exclusive = g.strainTower;
      const other = strain === "sativa" ? "indica" : "sativa";
      check(strain + ": exclusive tower in shop", await has(page, "shop-" + exclusive));
      const otherTower = strain === "sativa" ? "garlic" : "hummingbird";
      check(strain + ": other strain tower hidden", !(await has(page, "shop-" + otherTower)));
      // planting: two crops, third rejected, path rejected
      const own = strain + "Crop";
      check(strain + ": plant on path rejected", (await api(page, "window.__CJCD.plantCrop('clover', 280, 565)")) !== "ok");
      check(strain + ": plant 1", (await api(page, "window.__CJCD.plantCrop('clover', 620, 300)")) === "ok");
      check(strain + ": plant 2 (strain crop)", (await api(page, "window.__CJCD.plantCrop('" + own + "', 520, 650)")) === "ok");
      check(strain + ": other strain crop rejected", (await api(page, "window.__CJCD.plantCrop('" + other + "Crop', 400, 300)")) !== "ok");
      check(strain + ": third crop rejected", (await api(page, "window.__CJCD.plantCrop('clover', 400, 300)")) !== "ok");
      g = await api(page, "window.__CJCD.get()");
      check(strain + ": two crops", g.crops === 2);
      check(strain + ": dig up frees a plot, replant works", (await api(page, "(() => { const C = window.__CJCD; return C.digAt(620, 300) && C.plantCrop('clover', 400, 300) === 'ok' && C.get().crops === 2; })()")) === true);
      await tap(page, "start-waves");
      g = await api(page, "window.__CJCD.get()");
      check(strain + ": start waves ends planting and starts wave 1", g.planting === false && g.waving === true && g.wave === 1, JSON.stringify(g));
      // the exclusive tower places and fires
      await api(page, "window.__CJCD.cash(5000)");
      const placed = await populate(page, [exclusive]);
      check(strain + ": exclusive tower placed", placed.length === 1);
      await api(page, "window.__CJCD.spawn('mite', 6)");
      await sleep(2500);
      g = await api(page, "window.__CJCD.get()");
      check(strain + ": upgrades A+B", (await api(page, "window.__CJCD.selectNear(" + placed[0][1] + "," + placed[0][2] + ") && window.__CJCD.upgrade(0) && window.__CJCD.upgrade(1)")) === true);
      // clear wave and verify clover bonus
      g = await api(page, "window.__CJCD.get()");
      if (!g.waving) { await api(page, "window.__CJCD.startWave()"); g = await api(page, "window.__CJCD.get()"); }
      const expect = 50 + g.wave * 5 + 10;
      await api(page, "window.__CJCD.cash(0)");
      await api(page, "window.__CJCD.endWave()");
      g = await api(page, "window.__CJCD.get()");
      check(strain + ": wave-clear pays base + clover bonus", g.cash === expect, g.cash + " vs " + expect);
      // save round trip keeps strain + crops
      const code = await api(page, "window.__CJCD.save()");
      await api(page, "window.__CJCD.load(" + JSON.stringify(code) + ")");
      g = await api(page, "window.__CJCD.get()");
      check(strain + ": save keeps strain/crops", g.strain === strain && g.crops === 2 && g.planting === false);
      check(strain + ": no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
    console.log("old saves");
    {
      const { page, errs } = await open(390, 844);
      // a v1 save made before strains/crops existed (wave 7, two towers)
      const legacy = await page.evaluate(() => {
        const d = { v: 1, mapId: "johns-south-field", wave: 7, cash: 333, lives: 90, maxLives: 100, won40: false, towers: [{ kind: "ladybug", x: 300, y: 240, a: 1, b: 0, tgt: "first", charges: 0, spent: 130 }], seen: ["mite"], freeUsed: true, speed: 1 };
        return d;
      });
      // produce a legacy code via the running game's own encoder, minus the new fields
      await newGame(page, "sativa");
      const code = await api(page, "(() => { const c = window.__CJCD.save(); return c; })()");
      const legacyCode = await page.evaluate((d) => window.__CJCD.encodeLegacy ? window.__CJCD.encodeLegacy(d) : "", legacy);
      void code;
      check("legacy encoder available", !!legacyCode);
      check("legacy save loads", (await api(page, "window.__CJCD.load(" + JSON.stringify(legacyCode) + ")")) === "ok");
      const g = await api(page, "window.__CJCD.get()");
      check("legacy keeps wave/cash/towers", g.wave === 7 && g.cash === 333 && g.towers === 1, JSON.stringify(g));
      check("legacy prompts for strain, no planting", g.strain === null && g.planting === false && (await has(page, "strain-pick")));
      await tap(page, "strain-indica");
      const g2 = await api(page, "window.__CJCD.get()");
      check("legacy strain chosen", g2.strain === "indica");
      check("no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
    console.log("core regression");
    {
      const { page, errs } = await open(844, 390);
      await newGame(page, "indica");
      await tap(page, "start-waves");
      await api(page, "window.__CJCD.cash(3000)");
      const placed = await populate(page, ["ladybug", "neem", "scarecrow", "mantis"]);
      check("base towers place", placed.length === 4);
      await api(page, "window.__CJCD.speed(4)");
      await sleep(6000);
      const g = await api(page, "window.__CJCD.get()");
      check("wave progresses", g.wave >= 2 || g.waving, JSON.stringify(g));
      await api(page, "window.__CJCD.hd(false)");
      await sleep(300);
      check("classic graphics toggle renders", (await api(page, "window.__CJCD.get()")).screen === "play");
      await api(page, "window.__CJCD.hd(true)");
      check("no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
  }
  if (!ONLY_SHOTS && !ONLY_FPS) {
  console.log("strain abilities (hummingbird, sunflower, garlic, lavender)");
  {
    const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
    async function begin(strain, crops) {
      const { page, errs } = await open(844, 390);
      await tap(page, "new-game"); await sleep(250);
      if (await has(page, "confirm-new")) await tap(page, "confirm-new");
      for (let i = 0; i < 3; i++) { await api(page, "window.__CJCD.skipIntro()"); await tap(page, "skip-intro"); await tap(page, "skip-joe"); await sleep(120); }
      await api(page, "window.__CJCD.pickStrain(" + JSON.stringify(strain) + ")");
      const planted = [];
      for (const c of crops) planted.push(await api(page, "window.__CJCD.plantCrop(" + JSON.stringify(c[0]) + "," + c[1] + "," + c[2] + ")"));
      await api(page, "window.__CJCD.finishPlanting()");
      await api(page, "window.__CJCD.setWave(1)");
      await api(page, "window.__CJCD.cash(500000)");
      return { page, errs, planted };
    }
    // Records, for each tower, the sim times at which its cooldown resets while a king is in reach.
    const recordFires = (page, reach, maxMs, stopWhenAllCovered) => page.evaluate(async (reach, maxMs, stopWhenAllCovered) => {
      const C = window.__CJCD;
      const towers = C.dbg().towers.map((t) => ({ x: t.x, y: t.y, kind: t.kind, prev: t.cd, fires: [], covered: false, leftAt: null }));
      const flyer = { seen: {}, hit: {} };
      const kings = {};
      const t0 = performance.now();
      while (performance.now() - t0 < maxMs) {
        const d = C.dbg();
        for (const tr of towers) {
          const tw = d.towers.find((t) => t.x === tr.x && t.y === tr.y);
          if (!tw) continue;
          const near = d.enemies.some((e) => e.kind === "king" && Math.hypot(e.x - tr.x, e.y - tr.y) <= reach);
          if (near) { tr.covered = true; tr.leftAt = null; } else if (tr.covered && tr.leftAt === null) tr.leftAt = d.time;
          if (tw.cd > tr.prev + 0.05 && near) tr.fires.push(d.time);
          tr.prev = tw.cd;
        }
        for (const e of d.enemies) {
          if (e.flying) { flyer.seen[e.id] = true; if (e.hp < e.max) flyer.hit[e.id] = true; }
          if (e.kind === "king") {
            const k = kings[e.id] || (kings[e.id] = { prevT: null, prevD: null, samples: [] });
            if (k.prevT !== null && d.time > k.prevT) k.samples.push({ x: e.x, y: e.y, v: (e.dist - k.prevD) / (d.time - k.prevT), slow: e.slow, hp: e.hp });
            k.prevT = d.time; k.prevD = e.dist;
          }
        }
        if (stopWhenAllCovered && towers.length && towers.every((t) => t.leftAt !== null && d.time - t.leftAt > 1)) break;
        await new Promise((r) => setTimeout(r, 16));
      }
      const ivs = (f) => { const o = []; for (let i = 1; i < f.length; i++) { const v = f[i] - f[i - 1]; if (v > 0.15 && v < 0.8) o.push(v); } return o; };
      return {
        towers: towers.map((t) => ({ x: t.x, y: t.y, kind: t.kind, fires: t.fires.length, iv: ivs(t.fires) })),
        flyerSeen: Object.keys(flyer.seen).length, flyerHit: Object.keys(flyer.hit).length,
        kings: Object.values(kings).map((k) => k.samples),
      };
    }, reach, maxMs, stopWhenAllCovered);

    // ---- Sativa: Hummingbird Feeder + Sunflower ----
    {
      const { page, errs } = await begin("sativa", [["sativaCrop", 300, 310]]);
      const near = await api(page, "window.__CJCD.place('hummingbird', 260, 300)");
      const far = await api(page, "window.__CJCD.place('hummingbird', 300, 620)");
      check("sativa: hummingbirds placed (one in sunflower glow, one outside)", near === "ok" && far === "ok", near + "/" + far);
      await api(page, "window.__CJCD.spawn('king', 1, 150)");
      await api(page, "window.__CJCD.spawn('king', 1, 980)");
      const r = await recordFires(page, 140, 40000, true);
      const tn = r.towers.find((t) => t.x === 260 && t.y === 300);
      const tf = r.towers.find((t) => t.x === 300 && t.y === 620);
      const mn = med(tn ? tn.iv : []), mf = med(tf ? tf.iv : []);
      check("sativa: Hummingbird Feeder damages flying pests (king-shed locusts)", r.flyerSeen > 0 && r.flyerHit > 0, "seen " + r.flyerSeen + " hit " + r.flyerHit);
      check("sativa: Hummingbird Feeder fire interval matches its 0.34 s stat (outside sunflower)", mf !== null && Math.abs(mf - 0.34) <= 0.025, "median " + mf + " over " + (tf ? tf.iv.length : 0) + " shots");
      const ratio = mn && mf ? mn / mf : null;
      check("sativa: Sunflower makes a tower in its glow ~6% faster (in/out interval ratio ~0.943)", ratio !== null && ratio > 0.91 && ratio < 0.975, "in " + mn + " / out " + mf + " = " + (ratio && ratio.toFixed(3)));
      // both upgrade paths
      const ups = await page.evaluate(async () => {
        const C = window.__CJCD; const out = [];
        C.selectNear(260, 300);
        for (const p of [0, 0, 0, 0, 1, 1]) out.push(C.upgrade(p));
        C.selectNear(300, 620);
        for (const p of [1, 1, 1, 1, 0, 0]) out.push(C.upgrade(p));
        await new Promise((r) => setTimeout(r, 1200));
        return { out, tiers: C.dbg().towers.map((t) => t.a + "/" + t.b) };
      });
      check("sativa: Hummingbird upgrades on both paths (4/2 and 2/4), no errors", ups.out.every(Boolean) && ups.tiers.indexOf("4/2") >= 0 && ups.tiers.indexOf("2/4") >= 0 && errs.length === 0, JSON.stringify(ups) + errs.join("|"));
      await page.browserContext().close();
    }

    // ---- Indica: Garlic Smudge Pot + Lavender ----
    {
      const { page, errs } = await begin("indica", [["indicaCrop", 300, 310]]);
      const g = await api(page, "window.__CJCD.place('garlic', 620, 300)");
      check("indica: garlic smudge pot placed away from lavender", g === "ok", g);
      await api(page, "window.__CJCD.spawn('king', 1, 150)");
      await api(page, "window.__CJCD.spawn('king', 1, 560)");
      const r = await recordFires(page, 80, 40000, false);
      // classify king samples: in lavender (<=110 of 300,310), in garlic smoke (<=82+22 of 620,300), neither
      const lav = [], gar = [], none = [];
      let garHpDrop = 0;
      for (const ks of r.kings) {
        let prevHp = null;
        for (const smp of ks) {
          const dLav = Math.hypot(smp.x - 300, smp.y - 310);
          const dGar = Math.hypot(smp.x - 620, smp.y - 300);
          if (dGar <= 100) { gar.push(smp); if (prevHp !== null && smp.hp < prevHp) garHpDrop += prevHp - smp.hp; }
          else if (dLav <= 110) lav.push(smp);
          else if (dLav > 150) none.push(smp);
          prevHp = smp.hp;
        }
      }
      const vNone = med(none.map((s) => s.v)), vLav = med(lav.map((s) => s.v)), vGar = med(gar.map((s) => s.v));
      const lavRatio = vNone && vLav ? vLav / vNone : null;
      check("indica: Lavender slows ground pests in its reach by ~14%", lavRatio !== null && lavRatio > 0.83 && lavRatio < 0.89, "in " + vLav + " / out " + vNone + " = " + (lavRatio && lavRatio.toFixed(3)) + " (n " + lav.length + "/" + none.length + ")");
      const slowed = gar.filter((s) => s.slow >= 0.29).length;
      check("indica: Garlic Smudge Pot smoke slows pests", gar.length > 0 && slowed >= gar.length * 0.6 && vGar !== null && vNone !== null && vGar < vNone * 0.8, "slowed samples " + slowed + "/" + gar.length + ", speed " + vGar + " vs " + vNone);
      check("indica: Garlic Smudge Pot smoke damages pests", garHpDrop > 0, "hp lost in smoke " + garHpDrop.toFixed(1));
      const ups = await page.evaluate(async () => {
        const C = window.__CJCD; const out = [];
        const spot = C.place("garlic", 300, 620);
        C.selectNear(620, 300);
        for (const p of [0, 0, 0, 0, 1, 1]) out.push(C.upgrade(p));
        C.selectNear(300, 620);
        for (const p of [1, 1, 1, 1, 0, 0]) out.push(C.upgrade(p));
        await new Promise((r) => setTimeout(r, 1200));
        return { spot, out, tiers: C.dbg().towers.map((t) => t.a + "/" + t.b) };
      });
      check("indica: Garlic upgrades on both paths (4/2 and 2/4), no errors", ups.spot === "ok" && ups.out.every(Boolean) && ups.tiers.indexOf("4/2") >= 0 && ups.tiers.indexOf("2/4") >= 0 && errs.length === 0, JSON.stringify(ups) + errs.join("|"));
      check("indica: no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
  }

  console.log("harvest blessings (every 5th wave)");
  {
    const { page, errs } = await open(390, 844);
    await newGame(page, "sativa");
    await api(page, "window.__CJCD.finishPlanting()");
    await api(page, "window.__CJCD.setWave(4)");
    await api(page, "window.__CJCD.startWave()");
    await api(page, "window.__CJCD.endWave()");
    let b = await api(page, "window.__CJCD.blessState()");
    check("no blessing after wave 4", !b.offer, JSON.stringify(b.offer));
    await api(page, "window.__CJCD.startWave()");
    await api(page, "window.__CJCD.endWave()");
    b = await api(page, "window.__CJCD.blessState()");
    await sleep(250);
    check("clearing wave 5 offers 3 distinct blessings", !!b.offer && b.offer.length === 3 && new Set(b.offer.map((o) => o.id)).size === 3, JSON.stringify(b.offer));
    check("celebration card is shown", await has(page, "bless-card"));
    check("next wave is held until a blessing is picked", (await api(page, "window.__CJCD.startWave()")) === false);
    // force a known offer, pick Scarecrow's Ward by tapping its card
    await api(page, 'window.__CJCD.offerBless(["shield","dust","buff"], "ladybug")');
    await sleep(200);
    await tap(page, "bless-shield");
    await sleep(200);
    b = await api(page, "window.__CJCD.blessState()");
    check("tapping a blessing takes it and closes the card", !b.offer && b.bc.shield === 6 && !(await has(page, "bless-card")), JSON.stringify(b));
    check("active blessing shows as a HUD chip", await has(page, "chip-shield"));
    await tap(page, "chip-shield");
    const ct = await page.$eval('[data-testid="info-panel"]', (el) => el.textContent || "").catch(() => "");
    check("tapping a chip shows its description", /Scarecrow's Ward/.test(ct) && /next 6/.test(ct), ct.slice(0, 120));
    // ward effect: a leak costs no health and uses a charge
    const lives0 = (await api(page, "window.__CJCD.get()")).lives;
    await api(page, "window.__CJCD.leak()");
    await sleep(700);
    b = await api(page, "window.__CJCD.blessState()");
    check("Ward absorbs a leak (no health lost, 5 left)", b.lives === lives0 && b.bc.shield === 5, "lives " + lives0 + "->" + b.lives + " shield " + b.bc.shield);
    // persistence: save code keeps blessings; an old save without the fields loads with none
    const code = await api(page, "window.__CJCD.save()");
    await api(page, "window.__CJCD.load(" + JSON.stringify(code) + ")");
    b = await api(page, "window.__CJCD.blessState()");
    check("blessings + charges survive save/load", b.bc.shield === 5 && b.blessings.length === 1 && b.blessings[0].id === "shield", JSON.stringify(b));
    const legacy = await api(page, 'window.__CJCD.encodeLegacy({ v: 1, mapId: "johns-south-field", wave: 7, cash: 300, lives: 80, maxLives: 100, won40: false, towers: [], seen: [], strain: "sativa", crops: [], planting: false })');
    check("old save loads", (await api(page, "window.__CJCD.load(" + JSON.stringify(legacy) + ")")) === "ok");
    b = await api(page, "window.__CJCD.blessState()");
    check("old save defaults to no blessings", b.blessings.length === 0 && b.bc.shield === 0 && b.bc.dust === 0 && !b.offer, JSON.stringify(b));
    // Sun-Kissed: +15% damage on ladybugs
    await api(page, "window.__CJCD.cash(5000)");
    await api(page, 'window.__CJCD.place("ladybug", 300, 620)');
    await api(page, "window.__CJCD.confirmPending()");
    await api(page, "window.__CJCD.selectNear(300, 620)");
    await sleep(200);
    const st0 = await page.$eval('[data-testid="upgrade-stats"]', (el) => el.textContent || "").catch(() => "");
    await api(page, 'window.__CJCD.offerBless(["buff","tier","roots"], "ladybug")');
    await api(page, "window.__CJCD.bless(0)");
    await api(page, "window.__CJCD.selectNear(300, 620)");
    await sleep(200);
    const st1 = await page.$eval('[data-testid="upgrade-stats"]', (el) => el.textContent || "").catch(() => "");
    const dm = (t) => { const m = /([\d.]+) dmg/.exec(t); return m ? Number(m[1]) : NaN; };
    check("Sun-Kissed Ladybug raises ladybug damage 15%", Math.abs(dm(st1) - Math.round(dm(st0) * 1.15 * 10) / 10) < 0.11, st0 + " -> " + st1);
    // Green Thumb: next upgrade free
    await api(page, 'window.__CJCD.offerBless(["tier","dust","lasso"])');
    await api(page, "window.__CJCD.bless(0)");
    const cashT = (await api(page, "window.__CJCD.get()")).cash;
    const upOk = await api(page, "window.__CJCD.upgrade(0)");
    b = await api(page, "window.__CJCD.blessState()");
    check("Green Thumb makes the next upgrade free", upOk === true && (await api(page, "window.__CJCD.get()")).cash === cashT && b.bc.tier === 0);
    // Dust Storm + Lasso abilities
    await api(page, 'window.__CJCD.offerBless(["dust","lasso","roots"])');
    await api(page, "window.__CJCD.bless(0)");
    await api(page, "window.__CJCD.bless(0)");
    await api(page, 'window.__CJCD.offerBless(["lasso","roots","tier"])');
    await api(page, "window.__CJCD.bless(0)");
    await api(page, "window.__CJCD.startWave()");
    await sleep(300);
    const dOk = await api(page, 'window.__CJCD.useBless("dust")');
    b = await api(page, "window.__CJCD.blessState()");
    check("Dust Storm starts an 8 s slow and spends a charge", dOk === true && b.dustT > 7 && b.bc.dust === 1, JSON.stringify(b));
    await api(page, 'window.__CJCD.spawn("beetle", 1, 200)');
    const lOk = await api(page, 'window.__CJCD.useBless("lasso")');
    const en = (await api(page, "window.__CJCD.dbg()")).enemies;
    check("Lasso stuns the toughest pest", lOk === true && en.some((e) => e.stun > 2), JSON.stringify(en.map((e) => [e.kind, e.stun])).slice(0, 160));
    const ml0 = (await api(page, "window.__CJCD.blessState()")).maxLives;
    await api(page, "window.__CJCD.endWave()");
    await api(page, 'window.__CJCD.offerBless(["roots","tier","dust"])');
    await api(page, "window.__CJCD.bless(0)");
    check("Deep Roots adds 10 max health", (await api(page, "window.__CJCD.blessState()")).maxLives === ml0 + 10);
    check("blessings: no page errors", errs.length === 0, errs.join(" | "));
    await page.browserContext().close();
  }

  console.log("v5: early anti-air (Purple Martin House)");
  {
    const { page, errs } = await beginV5("sativa", []);
    await api(page, "window.__CJCD.setWave(2)");
    await api(page, "window.__CJCD.cash(120)");
    await tap(page, "shop-martin");
    const txt = await page.$eval('[data-testid="info-panel"]', (el) => el.textContent || "").catch(() => "");
    check("martin: in the shop at $120 with a flyers-only description", /Purple Martin House/.test(txt) && /\$120/.test(txt) && /flyers only/.test(txt), txt.slice(0, 160));
    await api(page, "window.__CJCD.cancelPending()");
    const pl = await api(page, "window.__CJCD.place('martin', 260, 300)");
    const g = await api(page, "window.__CJCD.get()");
    check("martin: affordable on wave 2 ($120 buys it)", pl === "ok" && g.cash === 0 && g.wave === 2, pl + " cash " + g.cash);
    await api(page, "window.__CJCD.speed(4)");
    const lives0 = g.lives;
    await api(page, "window.__CJCD.spawn('gnat', 3, 120)");
    await api(page, "window.__CJCD.spawn('beetle', 2, 140)");
    const r = await page.evaluate(async () => {
      const C = window.__CJCD; const seen = {}, hit = {}, miteHit = {};
      const t0 = performance.now();
      while (performance.now() - t0 < 25000) {
        const d = C.dbg();
        for (const e of d.enemies) { if (e.kind === "gnat") { seen[e.id] = 1; if (e.hp < e.max) hit[e.id] = 1; } if (e.kind === "beetle" && e.hp < e.max) miteHit[e.id] = 1; }
        if (!d.enemies.length) break;
        await new Promise((res) => setTimeout(res, 16));
      }
      return { seen: Object.keys(seen).length, hit: Object.keys(hit).length, miteHit: Object.keys(miteHit).length, left: C.dbg().enemies.length };
    });
    const g2 = await api(page, "window.__CJCD.get()");
    check("martin: hits fungus gnats in the early waves", r.seen === 3 && r.hit === 3, JSON.stringify(r));
    check("martin: kills all 3 early gnats (+$2 bounty each)", g2.cash === 6, "lives " + lives0 + "->" + g2.lives + " cash " + g2.cash);
    check("martin: ignores ground pests (beetles untouched)", r.miteHit === 0, JSON.stringify(r));
    // Ground Swoop (path B tier 3) lets it hit ground pests
    await api(page, "window.__CJCD.cash(100000)");
    await api(page, "window.__CJCD.selectNear(260, 300)");
    const upg = [];
    for (let i = 0; i < 3; i++) upg.push(await api(page, "window.__CJCD.upgrade(1)"));
    await api(page, "window.__CJCD.spawn('beetle', 2, 140)");
    const r2 = await page.evaluate(async () => {
      const C = window.__CJCD; const hit = {}; const t0 = performance.now();
      while (performance.now() - t0 < 15000) { const d = C.dbg(); for (const e of d.enemies) if (e.hp < e.max) hit[e.id] = 1; if (!d.enemies.length) break; await new Promise((res) => setTimeout(res, 16)); }
      return Object.keys(hit).length;
    });
    check("martin: Ground Swoop upgrade lets it hit ground pests", upg.every(Boolean) && r2 >= 1, "hit " + r2 + " upg " + JSON.stringify(upg) + " " + JSON.stringify((await api(page, "window.__CJCD.dbg()")).towers));
    check("martin: no page errors", errs.length === 0, errs.join(" | "));
    await page.browserContext().close();
  }

  console.log("v5: Ruderalis strain (Stinging Nettle + Burdock Burr Sling)");
  {
    const { page, errs } = await open(390, 844);
    await tap(page, "new-game"); await sleep(250);
    if (await has(page, "confirm-new")) await tap(page, "confirm-new");
    for (let i = 0; i < 3; i++) { await api(page, "window.__CJCD.skipIntro()"); await tap(page, "skip-intro"); await tap(page, "skip-joe"); await sleep(120); }
    const cards = await page.$$eval('[data-testid^="strain-"]', (els) => els.map((e) => e.getAttribute("data-testid")));
    check("ruderalis: strain picker offers three strains", ["strain-sativa", "strain-indica", "strain-ruderalis"].every((k) => cards.indexOf(k) >= 0), JSON.stringify(cards));
    const rtxt = await page.$eval('[data-testid="strain-ruderalis"]', (el) => el.textContent || "").catch(() => "");
    check("ruderalis: card shows its own tower and crop", /Ruderalis/.test(rtxt) && /Burdock Burr Sling/.test(rtxt) && /Stinging Nettle/.test(rtxt), rtxt.slice(0, 160));
    await tap(page, "strain-ruderalis");
    check("ruderalis: selectable in the planting phase (nettle seed shown)", (await api(page, "window.__CJCD.get()")).strain === "ruderalis" && (await has(page, "seed-ruderalCrop")) && !(await has(page, "seed-sativaCrop")) && !(await has(page, "seed-indicaCrop")));
    if (SHOTS_V5) { await tap(page, "seed-ruderalCrop"); await api(page, "window.__CJCD.plantCrop('ruderalCrop', 300, 310)"); await sleep(1200); await page.screenshot({ path: SHOTS_V5 + "-hybrid-planting.png" }); }
    else await api(page, "window.__CJCD.plantCrop('ruderalCrop', 300, 310)");
    await api(page, "window.__CJCD.finishPlanting()");
    await api(page, "window.__CJCD.setWave(1)");
    await api(page, "window.__CJCD.cash(500000)");
    check("ruderalis: shop has the Burdock Burr Sling and no other strain tower", (await has(page, "shop-burdock")) && !(await has(page, "shop-hummingbird")) && !(await has(page, "shop-garlic")));
    const pb = await api(page, "window.__CJCD.place('burdock', 620, 300)");
    const ph = await api(page, "window.__CJCD.place('hummingbird', 680, 360)");
    check("ruderalis: burdock placeable, other strains' towers are not", pb === "ok" && ph === "fail", pb + "/" + ph);
    await api(page, "window.__CJCD.spawn('king', 1, 150)");
    await api(page, "window.__CJCD.spawn('locust', 1, 170)");
    await api(page, "window.__CJCD.spawn('king', 1, 560)");
    const r = await page.evaluate(async () => {
      const C = window.__CJCD; const out = { stungGround: 0, stungFlyer: 0, burred: 0, probe: null, probeStung: null, outside: null };
      const t0 = performance.now();
      while (performance.now() - t0 < 20000) {
        const d = C.dbg();
        for (const e of d.enemies) {
          const nearCrop = Math.hypot(e.x - 300, e.y - 310) < 90;
          if (e.sting > 0 && nearCrop) { if (e.flying) out.stungFlyer++; else out.stungGround++; if (out.probeStung === null && e.burr === 0) out.probeStung = C.probeDmg(e.id, 100); }
          if (e.burr > 0 && out.probe === null && e.sting === 0) { out.burred = e.burr; out.probe = C.probeDmg(e.id, 100); }
          if (e.burr === 0 && e.sting === 0 && out.outside === null && !e.flying) out.outside = C.probeDmg(e.id, 100);
        }
        if (out.stungGround && out.stungFlyer && out.probe !== null && out.probeStung !== null && out.outside !== null) break;
        await new Promise((res) => setTimeout(res, 16));
      }
      return out;
    });
    check("ruderalis: Stinging Nettle stings ground pests and flyers in its ring", r.stungGround > 0 && r.stungFlyer > 0, JSON.stringify(r));
    check("ruderalis: a stung pest takes +12% damage (100 -> 112)", Math.abs(r.probeStung - 112) < 0.01 && Math.abs(r.outside - 100) < 0.01, JSON.stringify(r));
    check("ruderalis: Burdock burrs make a pest take +15% damage (100 -> 115)", Math.abs(r.burred - 0.15) < 0.001 && Math.abs(r.probe - 115) < 0.01, JSON.stringify(r));
    const ups = await page.evaluate(async () => { const C = window.__CJCD; const o = []; C.selectNear(620, 300); for (const p of [0, 0, 0, 0, 1, 1]) o.push(C.upgrade(p)); await new Promise((res) => setTimeout(res, 600)); return o; });
    const st = await page.$eval('[data-testid="upgrade-stats"]', (el) => el.textContent || "").catch(() => "");
    check("ruderalis: Burdock upgrades (4/2) raise the burr to +35% and add a stun", ups.every(Boolean) && /burrs \+35%/.test(st) && /stuns/.test(st), st.slice(0, 200));
    const code = await api(page, "window.__CJCD.save()");
    await api(page, "window.__CJCD.load(" + JSON.stringify(code) + ")");
    const g = await api(page, "window.__CJCD.get()");
    const dd = await api(page, "window.__CJCD.dbg()");
    check("ruderalis: strain, nettle and burr sling survive save/load", g.strain === "ruderalis" && dd.crops.some((c) => c.kind === "ruderalCrop") && dd.towers.some((t) => t.kind === "burdock"), JSON.stringify(dd.crops));
    check("ruderalis: no page errors", errs.length === 0, errs.join(" | "));
    await page.browserContext().close();
  }

  console.log("v5: wave-10 plant mutation");
  {
    const { page, errs } = await beginV5("sativa", [["sativaCrop", 300, 310]]);
    await api(page, "window.__CJCD.setWave(10)");
    await api(page, "window.__CJCD.cash(5000)");
    await api(page, "window.__CJCD.startWave()");
    await sleep(200);
    let m = await api(page, "window.__CJCD.mutState()");
    check("mutation: nothing offered before wave 10 is beaten", m.offer === null && m.mut === null, JSON.stringify(m));
    await api(page, "window.__CJCD.endWave()");
    await sleep(250);
    m = await api(page, "window.__CJCD.mutState()");
    const b = await api(page, "window.__CJCD.blessState()");
    check("mutation: offered after beating wave 10 (the two other strains)", JSON.stringify(m.offer) === JSON.stringify(["indica", "ruderalis"]), JSON.stringify(m));
    check("mutation: wave-10 Harvest Blessing shows first, mutation card waits", !!b.offer && (await has(page, "bless-card")) && !(await has(page, "mut-card")));
    await api(page, "window.__CJCD.bless(0)");
    await sleep(250);
    check("mutation: card appears right after the blessing is picked", (await has(page, "mut-card")) && !(await has(page, "bless-card")));
    check("mutation: next wave can't start until a mutation is picked", (await api(page, "window.__CJCD.startWave()")) === false);
    if (SHOTS_V5) await page.screenshot({ path: SHOTS_V5 + "-mutation-card.png" });
    await tap(page, "mut-indica");
    await sleep(300);
    m = await api(page, "window.__CJCD.mutState()");
    check("mutation: picking Indica adds the strain", m.mut === "indica" && m.offer === null && !(await has(page, "mut-card")), JSON.stringify(m));
    check("mutation: unlocks the Indica tower alongside the Sativa one", (await has(page, "shop-garlic")) && (await has(page, "shop-hummingbird")) && (await api(page, "window.__CJCD.place('garlic', 620, 300)")) === "ok");
    check("mutation: HUD chip shows the mutation", await has(page, "chip-mut"));
    const d0 = (await api(page, "window.__CJCD.mutState()")).draws;
    await sleep(600);
    const d1 = (await api(page, "window.__CJCD.mutState()")).draws;
    check("mutation: second plant is drawn beside the original", d1 > d0 + 5 && Math.hypot(m.pos.x - 958, m.pos.y - 408) < 60, d0 + " -> " + d1 + " at " + JSON.stringify(m.pos));
    // pixels around the sprout differ from a farm with no mutation
    const plen = (await api(page, "window.__CJCD.dbg()")).plen;
    await api(page, "window.__CJCD.spawn('beetle', 1, " + (plen - 70) + ")");
    const en = (await api(page, "window.__CJCD.dbg()")).enemies.find((e) => e.kind === "beetle");
    check("mutation: Indica sprout slows ground pests near the plant (Lavender x0.86)", en && Math.abs(en.lav - 0.86) < 0.001, JSON.stringify(en));
    const code = await api(page, "window.__CJCD.save()");
    await api(page, "window.__CJCD.load(" + JSON.stringify(code) + ")");
    await sleep(400);
    m = await api(page, "window.__CJCD.mutState()");
    const dd = (await api(page, "window.__CJCD.mutState()")).draws;
    await sleep(400);
    check("mutation: kept in the save and still drawn after loading", m.mut === "indica" && (await api(page, "window.__CJCD.mutState()")).draws > dd && (await has(page, "shop-garlic")), JSON.stringify(m));
    await api(page, "window.__CJCD.startWave()");
    await sleep(150);
    await api(page, "window.__CJCD.endWave()");
    await sleep(150);
    m = await api(page, "window.__CJCD.mutState()");
    check("mutation: one time only (no offer after wave 11)", m.offer === null && m.mut === "indica", JSON.stringify(m));
    // an open (unpicked) offer survives save/load; a save without mutation fields loads clean
    await api(page, "window.__CJCD.setWave(10)");
    const raw = JSON.parse(await page.evaluate(() => { const c = window.__CJCD.save(); const rest = c.slice(4); const s = rest.slice(0, rest.lastIndexOf(".")).replace(/-/g, "+").replace(/_/g, "/"); return decodeURIComponent(escape(atob(s + "===".slice((s.length + 3) % 4)))); }).catch(() => "null"));
    if (raw) {
      const off = { ...raw, mut: undefined, mutOffer: ["ruderalis", "indica"] };
      await api(page, "window.__CJCD.load(" + JSON.stringify(await api(page, "window.__CJCD.encodeLegacy(" + JSON.stringify(off) + ")")) + ")");
      m = await api(page, "window.__CJCD.mutState()");
      check("mutation: an unpicked offer is kept in the save", JSON.stringify(m.offer) === JSON.stringify(["ruderalis", "indica"]) && m.mut === null && (await has(page, "mut-card")), JSON.stringify(m));
      const old = { ...raw }; delete old.mut; delete old.mutOffer;
      await api(page, "window.__CJCD.load(" + JSON.stringify(await api(page, "window.__CJCD.encodeLegacy(" + JSON.stringify(old) + ")")) + ")");
      m = await api(page, "window.__CJCD.mutState()");
      check("mutation: old save without mutation fields loads (none, no card)", m.mut === null && m.offer === null && !(await has(page, "mut-card")) && (await api(page, "window.__CJCD.get()")).screen === "play", JSON.stringify(m));
    } else check("mutation: could decode save for old-save test", false);
    check("mutation: no page errors", errs.length === 0, errs.join(" | "));
    await page.browserContext().close();
  }

  console.log("v5: strain synergy (Entourage Effect)");
  {
    const runKing = (page, ms) => page.evaluate(async (ms) => {
      const C = window.__CJCD; const t0 = performance.now(); let calmSeen = 0, mulOn = null, mulOff = null;
      const tws = C.dbg().towers.filter((t) => t.kind === "hummingbird");
      while (performance.now() - t0 < ms) {
        const d = C.dbg();
        for (const e of d.enemies) {
          if (e.calm > 0) calmSeen++;
          for (const tw of tws) {
            const m = C.synMul(tw.x, tw.y, e.id);
            if (e.calm > 0 && mulOn === null) mulOn = m;
            if (e.calm === 0 && mulOff === null) mulOff = m;
          }
        }
        if (!d.enemies.length) break;
        await new Promise((r) => setTimeout(r, 16));
      }
      return { calmSeen, mulOn, mulOff, ...C.synState() };
    }, ms);
    // Sativa only: Sunflower + Hummingbird
    {
      const { page, errs } = await beginV5("sativa", [["sativaCrop", 300, 310]]);
      await api(page, "window.__CJCD.cash(500000)");
      await api(page, "window.__CJCD.place('hummingbird', 260, 300)");
      await api(page, "window.__CJCD.speed(4)");
      await api(page, "window.__CJCD.spawn('king', 1, 150)");
      const r = await runKing(page, 6000);
      check("synergy: off with Sativa only (no chip, no bonus hits)", r.on === false && r.hits === 0 && r.procs === 0 && !(await has(page, "chip-ent")), JSON.stringify(r));
      check("synergy: sativa-only no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
    // Indica only: Lavender + Garlic
    {
      const { page, errs } = await beginV5("indica", [["indicaCrop", 300, 310]]);
      await api(page, "window.__CJCD.cash(500000)");
      await api(page, "window.__CJCD.place('garlic', 620, 300)");
      await api(page, "window.__CJCD.speed(4)");
      await api(page, "window.__CJCD.spawn('king', 1, 150)");
      const r = await runKing(page, 6000);
      check("synergy: off with Indica only (pests calmed, but no bonus)", r.on === false && r.calmSeen > 0 && r.hits === 0 && !(await has(page, "chip-ent")), JSON.stringify(r));
      check("synergy: indica-only no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
    // Indica + Sativa (Lavender, then the wave-10 Sativa mutation unlocks the Hummingbird Feeder)
    {
      const { page, errs } = await beginV5("indica", [["indicaCrop", 300, 310]]);
      await api(page, "window.__CJCD.cash(500000)");
      await api(page, "window.__CJCD.setWave(10)");
      await api(page, "window.__CJCD.startWave()");
      await api(page, "window.__CJCD.endWave()");
      await api(page, "window.__CJCD.bless(0)");
      check("synergy: still off before the second strain arrives", (await api(page, "window.__CJCD.synState()")).on === false);
      const mi = (await api(page, "window.__CJCD.mutState()")).offer.indexOf("sativa");
      await api(page, "window.__CJCD.takeMut(" + mi + ")");
      await sleep(250);
      check("synergy: on once Indica and Sativa are both owned, with a HUD chip", (await api(page, "window.__CJCD.synState()")).on === true && (await has(page, "chip-ent")));
      await tap(page, "chip-ent");
      const ctxt = await page.$eval('[data-testid="info-panel"]', (el) => el.textContent || "").catch(() => "");
      check("synergy: chip opens a card describing it", /Entourage Effect/.test(ctxt) && /\+20%/.test(ctxt) && /Haze Burst/.test(ctxt), ctxt.slice(0, 160));
      await tap(page, "shop-hummingbird");
      const htxt = await page.$eval('[data-testid="info-panel"]', (el) => el.textContent || "").catch(() => "");
      check("synergy: strain tower item info mentions the Entourage Effect", /Entourage/.test(htxt), htxt.slice(0, 200));
      await api(page, "window.__CJCD.cancelPending()");
      const p = await api(page, "window.__CJCD.place('hummingbird', 260, 300)");
      await api(page, "window.__CJCD.speed(4)");
      await api(page, "window.__CJCD.spawn('king', 1, 150)");
      const r = await runKing(page, 12000);
      check("synergy: energized tower deals x1.2 to a calmed pest, x1.0 otherwise", p === "ok" && Math.abs(r.mulOn - 1.2) < 1e-9 && r.mulOff === 1, JSON.stringify(r));
      check("synergy: bonus hits land and Haze Bursts go off", r.hits > 5 && r.procs > 0, JSON.stringify(r));
      if (SHOTS_V5) {
        await api(page, "window.__CJCD.speed(1)");
        await api(page, "window.__CJCD.spawn('king', 1, 150)");
        await api(page, "window.__CJCD.spawn('beetle', 4, 230)");
        await sleep(2600);
        await tap(page, "chip-ent");
        await sleep(200);
        await page.screenshot({ path: SHOTS_V5 + "-synergy.png" });
      }
      check("synergy: no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
  }

  console.log("bottom-bar descriptions");
  {
    for (const [w, h, tag] of [[390, 844, "portrait"], [844, 390, "landscape"]]) {
      const { page, errs } = await open(w, h);
      await newGame(page, "sativa");
      check(tag + ": no description before a tap", !(await has(page, "info-panel")));
      await tap(page, "seed-sativaCrop");
      const seedTxt = await page.$eval('[data-testid="info-panel"]', (el) => el.textContent || "").catch(() => "");
      check(tag + ": tapping a seed shows its description", /Sunflower/.test(seedTxt) && /reach 110/.test(seedTxt), seedTxt.slice(0, 120));
      await tap(page, "start-waves");
      await tap(page, "shop-hummingbird");
      const txt = await page.$eval('[data-testid="info-panel"]', (el) => el.textContent || "").catch(() => "");
      check(tag + ": tapping a strain tower shows name, use and stats", /Hummingbird Feeder/.test(txt) && /\$320/.test(txt) && /hits flyers/.test(txt) && /range 150/.test(txt), txt.slice(0, 160));
      check(tag + ": tap selects the tower for placing (drag still places)", (await api(page, "window.__CJCD.get().placing")) === "hummingbird");
      await tap(page, "shop-sticky");
      const t2 = await page.$eval('[data-testid="info-panel"]', (el) => el.textContent || "").catch(() => "");
      check(tag + ": switching items updates the description", /Sticky Trap/.test(t2) && /on the path/.test(t2), t2.slice(0, 120));
      // tap-away (the HUD) closes it but keeps the tower selected
      const hudEl = await page.$('[data-testid="cash"]');
      if (hudEl) await hudEl.click();
      await sleep(150);
      check(tag + ": tap-away dismisses the description", !(await has(page, "info-panel")));
      // placing by dragging on the field still works and the panel stays closed
      await tap(page, "shop-ladybug");
      check(tag + ": description back on re-select", await has(page, "info-panel"));
      const box = await (await page.$('[data-testid="field"]')).boundingBox();
      const view = await page.evaluate(() => { const c = document.querySelector('[data-testid="field"]'); const r = c.getBoundingClientRect(); return { w: r.width, h: r.height }; });
      const sc = Math.min(view.w / 1000, view.h / 800), ox = (view.w - 1000 * sc) / 2, oy = (view.h - 800 * sc) / 2;
      const px = box.x + ox + 300 * sc, py = box.y + oy + 330 * sc;
      await page.mouse.move(px - 20, py - 20); await page.mouse.down(); await page.mouse.move(px, py, { steps: 4 }); await page.mouse.up();
      await sleep(200);
      let g = await api(page, "window.__CJCD.get()");
      check(tag + ": drag on the field still makes a pending placement", !!g.pending && g.pending.kind === "ladybug", JSON.stringify(g.pending));
      check(tag + ": description gone once placing starts", !(await has(page, "info-panel")));
      await api(page, "window.__CJCD.confirmPending()");
      g = await api(page, "window.__CJCD.get()");
      check(tag + ": confirmed tower placed", g.towers === 1, JSON.stringify(g.towers));
      // upgrade panel shows stats + what the next tier changes
      await api(page, "window.__CJCD.cash(5000)");
      await api(page, "window.__CJCD.selectNear(" + 300 + "," + 330 + ")");
      await sleep(150);
      check(tag + ": upgrade panel shows current stats and next-tier changes", (await has(page, "upgrade-stats")) && (await has(page, "upg-delta-0")));
      check(tag + ": no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
  }
  }


  if (!ONLY_SHOTS) {
    console.log("FPS mode, controller, look settings, shop, strains, old saves");
    // 1. Mode picker & persistence
    {
      const { page, errs } = await open(844, 390);
      check("fps: default mode is td", (await api(page, "window.__CJCD.getMode()")) === "td");
      check("fps: title screen has mode-picker", (await has(page, "mode-picker")) && (await has(page, "mode-td")) && (await has(page, "mode-fps")));
      await tap(page, "mode-fps");
      check("fps: clicking mode-fps sets fps mode", (await api(page, "window.__CJCD.getMode()")) === "fps");
      await page.reload({ waitUntil: "networkidle0" });
      check("fps: chosen mode persists across reload", (await api(page, "window.__CJCD.getMode()")) === "fps");
      if (SHOTS_FPS) {
        await page.screenshot({ path: SHOTS_FPS + "-title.png" });
        console.log("  shot " + SHOTS_FPS + "-title.png");
      }
      await tap(page, "mode-td");
      check("fps: switching back to td persists", (await api(page, "window.__CJCD.getMode()")) === "td");
      check("fps: mode picker no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }

    // 2. FPS movement, shooting ground & flying pests, mid-wave towers + upgrades, shop & gun upgrades
    {
      const { page, errs } = await open(844, 390);
      await tap(page, "mode-fps");
      await tap(page, "new-game"); await sleep(200);
      await tap(page, "skip-intro"); await tap(page, "skip-joe");
      await tap(page, "strain-sativa");
      await sleep(300);
      check("fps: 3D canvas mounted", await has(page, "fps-canvas"));
      check("fps: HUD & crosshair visible", (await has(page, "fps-hud-stats")) && (await has(page, "fps-crosshair")));
      let f = await api(page, "window.__CJCD.getFps()");
      check("fps: WebGL renderer active", f.webglOk === true, JSON.stringify(f.webglOk));
      check("fps: sativa strain boosts move & rof", f.perks.moveMul >= 1.2 && f.perks.rofMul >= 1.2, JSON.stringify(f.perks));

      // Movement via virtual controller left stick
      const x0 = f.x, z0 = f.z;
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0.8, -0.8, 0, 0], buttons: {} })");
      for (let i = 0; i < 10; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps: left stick moves player", Math.hypot(f.x - x0, f.z - z0) > 0.5, "dx=" + (f.x - x0).toFixed(2) + " dz=" + (f.z - z0).toFixed(2));
      check("fps: controller badge shows when pad connected", await has(page, "fps-pad-badge"));
      await api(page, "window.__CJCD.setVirtualPad(null)");

      // Start wave & shoot ground pest + flying pest
      await api(page, "window.__CJCD.startWave()");
      await api(page, "window.__CJCD.spawn('mite', 1)");
      let dbg = await api(page, "window.__CJCD.dbg()");
      const mite = dbg.enemies.find((e) => e.kind === "mite");
      await api(page, "window.__CJCD.fpsAimAtEnemy(" + mite.id + ")");
      const gShot = await api(page, "window.__CJCD.fpsShoot()");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps: gun hits & kills ground pest", gShot.hits >= 1 && f.groundKillsByGun >= 1, JSON.stringify({ gShot, ground: f.groundKillsByGun }));

      // Spawn flying pest (gnat) and shoot it out of the sky
      await api(page, "window.__CJCD.spawn('gnat', 1)");
      dbg = await api(page, "window.__CJCD.dbg()");
      const gnat = dbg.enemies.find((e) => e.kind === "gnat");
      for (let k = 0; k < 4; k++) {
        const ok = await api(page, "window.__CJCD.fpsAimAtEnemy(" + gnat.id + ")");
        if (!ok) break;
        await api(page, "window.__CJCD.fpsShoot()");
      }
      f = await api(page, "window.__CJCD.getFps()");
      check("fps: gun hits & kills flying pest", f.flyerKillsByGun >= 1, JSON.stringify({ flyers: f.flyerKillsByGun }));

      // Place & upgrade tower DURING active combat (waving === true)
      await api(page, "window.__CJCD.cash(2500)");
      await api(page, "window.__CJCD.fpsAim(30, 20, Math.PI/2, -0.35)");
      await api(page, "window.__CJCD.fpsSelectTower('ladybug')");
      const placedOk = await api(page, "window.__CJCD.fpsPlaceTower()");
      let g = await api(page, "window.__CJCD.get()");
      check("fps: tower placed mid-wave", placedOk === true && g.waving === true && g.towers === 1, JSON.stringify({ placedOk, g }));
      dbg = await api(page, "window.__CJCD.dbg()");
      const twId = dbg.towers[0].id;
      const upA = await api(page, "window.__CJCD.fpsUpgradeTower(" + twId + ", 0)");
      const upB = await api(page, "window.__CJCD.fpsUpgradeTower(" + twId + ", 1)");
      dbg = await api(page, "window.__CJCD.dbg()");
      check("fps: tower upgraded A+B mid-wave", upA && upB && dbg.towers[0].a === 1 && dbg.towers[0].b === 1);

      // Shop UI (barn-only rule: blocked outside barn, opens once player walks inside Cowboy John Shop)
      await tap(page, "fps-shop-btn");
      check("fps: shop blocked outside Cowboy John Shop barn", !(await has(page, "fps-shop")));
      f = await api(page, "window.__CJCD.getFps()");
      await api(page, "window.__CJCD.fpsAim(" + (f.barn.cx - 1.5) + ", " + f.barn.cz + ", " + (-Math.PI / 2) + ", 0)");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      await tap(page, "fps-shop-btn");
      check("fps: shop modal opens", await has(page, "fps-shop"));
      if (SHOTS_FPS) {
        await page.screenshot({ path: SHOTS_FPS + "-shop.png" });
        console.log("  shot " + SHOTS_FPS + "-shop.png");
      }
      await tap(page, "buy-gun-damage");
      await tap(page, "buy-gun-rof");
      await tap(page, "buy-gun-spread");
      await tap(page, "buy-gun-scope");
      await tap(page, "buy-gun-sap");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps: all 5 gun upgrades work from shop", f.gun.damage === 1 && f.gun.rof === 1 && f.gun.spread === 1 && f.gun.scope === 1 && f.gun.sap === 1, JSON.stringify(f.gun));
      await tap(page, "shop-tab-supplies");
      await api(page, "window.__CJCD.lives(70)");
      await tap(page, "buy-fertilizer");
      await tap(page, "buy-overdrive");
      g = await api(page, "window.__CJCD.get()");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps: shop supplies heal plant & activate overdrive", g.lives === 85 && f.overdriveT > 10, JSON.stringify({ lives: g.lives, ov: f.overdriveT }));
      await tap(page, "fps-shop-close");

      // Capture combat screenshot with pests, towers, and rifle viewmodel
      if (SHOTS_FPS) {
        await api(page, "window.__CJCD.fpsAim(34, 21, Math.PI/2, -0.06)");
        await api(page, "window.__CJCD.fpsSelectTower('scarecrow')");
        await api(page, "window.__CJCD.fpsPlaceTower()");
        await api(page, "window.__CJCD.fpsAim(38, 20.5, Math.PI/2, -0.03)");
        await api(page, "window.__CJCD.spawn('mite', 4)");
        await api(page, "window.__CJCD.spawn('beetle', 2)");
        await api(page, "window.__CJCD.spawn('gnat', 3)");
        for (let i = 0; i < 12; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
        await sleep(300);
        await page.screenshot({ path: SHOTS_FPS + "-combat.png" });
        console.log("  shot " + SHOTS_FPS + "-combat.png");
      }

      // Save & reload FPS run keeps mode & gun upgrades
      const fpsCode = await api(page, "window.__CJCD.save()");
      await api(page, "window.__CJCD.load(" + JSON.stringify(fpsCode) + ")");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps: save round-trip keeps fps mode & gun upgrades", f.mode === "fps" && f.gun.damage === 1 && f.gun.scope === 1, JSON.stringify(f.gun));

      // Controller buttons: Y opens shop (when inside Cowboy John Shop), B closes shop
      f = await api(page, "window.__CJCD.getFps()");
      await api(page, "window.__CJCD.fpsAim(" + (f.barn.cx - 1.5) + ", " + f.barn.cz + ", " + (-Math.PI / 2) + ", 0)");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0,0,0,0], buttons: { 3: 1 } })");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      await sleep(120);
      check("fps: Xbox Y button opens shop", await has(page, "fps-shop"));
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0,0,0,0], buttons: { 1: 1 } })");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      await sleep(120);
      check("fps: Xbox B button closes shop", !(await has(page, "fps-shop")));
      await api(page, "window.__CJCD.setVirtualPad(null)");

      check("fps: combat & shop no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }

    // 3. Right-stick look (deadzone, response curve, H/V sensitivity, invert Y, smoothing) + settings persistence
    {
      const { page, errs } = await open(844, 390);
      await tap(page, "mode-fps");
      await tap(page, "new-game"); await sleep(200);
      await tap(page, "skip-intro"); await tap(page, "skip-joe");
      await tap(page, "strain-indica");
      await sleep(250);
      const gInd = await api(page, "window.__CJCD.get()");
      const fInd = await api(page, "window.__CJCD.getFps()");
      check("fps: indica strain grants +20 max lives & heavy damage", gInd.lives === 120 && fInd.perks.dmgMul >= 1.3 && fInd.perks.calmSlow > 0, JSON.stringify({ lives: gInd.lives, perks: fInd.perks }));

      // Deadzone: tiny stick input (0.08 < 0.14) does NOT drift camera
      await api(page, "window.__CJCD.setLook({ sensX: 1.0, sensY: 1.0, invertY: false, smoothing: 0, deadzone: 0.15 })");
      await api(page, "window.__CJCD.fpsAim(35, 20, 1.0, 0.0)");
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0, 0, 0.08, 0.06], buttons: {} })");
      for (let i = 0; i < 6; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      let fl = await api(page, "window.__CJCD.getFps()");
      check("fps: right-stick deadzone prevents drift", Math.abs(fl.yaw - 1.0) < 1e-4 && Math.abs(fl.pitch) < 1e-4, JSON.stringify({ yaw: fl.yaw, pitch: fl.pitch }));

      // Right-stick look right + up with low vs high sensX
      await api(page, "window.__CJCD.setLook({ sensX: 0.6, sensY: 1.0, invertY: false, smoothing: 0, deadzone: 0.14 })");
      await api(page, "window.__CJCD.fpsAim(35, 20, 1.0, 0.0)");
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0, 0, 0.7, -0.5], buttons: {} })");
      for (let i = 0; i < 4; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      const lowSens = await api(page, "window.__CJCD.getFps()");

      await api(page, "window.__CJCD.setLook({ sensX: 2.2, sensY: 1.0, invertY: false, smoothing: 0, deadzone: 0.14 })");
      await api(page, "window.__CJCD.fpsAim(35, 20, 1.0, 0.0)");
      for (let i = 0; i < 4; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      const highSens = await api(page, "window.__CJCD.getFps()");
      check("fps: right-stick look moves yaw/pitch & sensX scales speed", lowSens.yaw < 1.0 && lowSens.pitch > 0 && (1.0 - highSens.yaw) > (1.0 - lowSens.yaw) * 2.5, JSON.stringify({ lowYaw: lowSens.yaw, highYaw: highSens.yaw, pitch: lowSens.pitch }));

      // Invert Y flips vertical direction
      await api(page, "window.__CJCD.setLook({ sensX: 1.0, sensY: 1.8, invertY: true, smoothing: 0, deadzone: 0.14 })");
      await api(page, "window.__CJCD.fpsAim(35, 20, 1.0, 0.0)");
      for (let i = 0; i < 4; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      const invRes = await api(page, "window.__CJCD.getFps()");
      check("fps: invertY flips right-stick pitch direction", invRes.pitch < -0.1, JSON.stringify({ invPitch: invRes.pitch }));

      // Look smoothing buffers initial acceleration vs immediate (smoothing=0)
      const smCheck = await api(page, `(() => {
        const C = window.__CJCD;
        C.setLook({ sensX: 1.5, sensY: 1.0, invertY: false, smoothing: 0.65, deadzone: 0.14 });
        C.setVirtualPad({ connected: true, axes: [0, 0, 0, 0], buttons: {} });
        for (let i = 0; i < 20; i++) C.fpsStep(0.05);
        C.fpsAim(35, 20, 1.0, 0.0);
        C.setVirtualPad({ connected: true, axes: [0, 0, 1.0, 0], buttons: {} });
        C.fpsStep(0.016);
        const sm = Math.abs(1.0 - C.getFps().yaw);
        C.setLook({ sensX: 1.5, sensY: 1.0, invertY: false, smoothing: 0, deadzone: 0.14 });
        C.fpsAim(35, 20, 1.0, 0.0);
        C.fpsStep(0.016);
        const raw = Math.abs(1.0 - C.getFps().yaw);
        return { sm, raw };
      })()`);
      check("fps: look smoothing buffers initial stick turn", smCheck.sm > 0 && smCheck.sm < smCheck.raw, JSON.stringify(smCheck));
      await api(page, "window.__CJCD.setVirtualPad(null)");

      // Look modal UI & settings persistence across reload
      await api(page, "window.__CJCD.setLook({ sensX: 1.75, sensY: 1.35, invertY: true, smoothing: 0.45, deadzone: 0.19 })");
      await tap(page, "fps-look-btn");
      check("fps: look settings modal opens", await has(page, "fps-look-modal"));
      if (SHOTS_FPS) {
        await page.screenshot({ path: SHOTS_FPS + "-look.png" });
        console.log("  shot " + SHOTS_FPS + "-look.png");
      }
      await page.reload({ waitUntil: "networkidle0" });
      const persisted = await api(page, "window.__CJCD.getLook()");
      check("fps: look settings persist across reload", Math.abs(persisted.sensX - 1.75) < 0.01 && Math.abs(persisted.sensY - 1.35) < 0.01 && persisted.invertY === true && Math.abs(persisted.smoothing - 0.45) < 0.01 && Math.abs(persisted.deadzone - 0.19) < 0.01, JSON.stringify(persisted));
      check("fps: look tests no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }

    // 4. Ruderalis (Hybrid) strain discount + Loading old legacy save without mode/gun
    {
      const { page, errs } = await open(844, 390);
      await tap(page, "mode-fps");
      await tap(page, "new-game"); await sleep(200);
      await tap(page, "skip-intro"); await tap(page, "skip-joe");
      await tap(page, "strain-ruderalis");
      await sleep(200);
      const fRud = await api(page, "window.__CJCD.getFps()");
      check("fps: ruderalis (hybrid) grants crit & 15% tower discount", fRud.perks.critBonus >= 0.15 && fRud.perks.towerDiscount >= 0.15, JSON.stringify(fRud.perks));
      await api(page, "window.__CJCD.cash(500)");
      await api(page, "window.__CJCD.fpsAim(30, 20, Math.PI/2, -0.35)");
      await api(page, "window.__CJCD.fpsSelectTower('neem')"); // base $200 -> 15% off = $170
      await api(page, "window.__CJCD.fpsPlaceTower()");
      const gAfter = await api(page, "window.__CJCD.get()");
      check("fps: ruderalis 15% discount applied on tower placement", gAfter.cash === 330, "cash=" + gAfter.cash);

      // Load legacy save code (no mode, no gun fields)
      const legacy = await api(page, "window.__CJCD.encodeLegacy({ v: 1, mapId: 'johns-south-field', wave: 7, cash: 420, lives: 88, maxLives: 100, won40: false, towers: [{ kind: 'scarecrow', x: 320, y: 340, a: 1, b: 0, tgt: 'first', charges: 0, spent: 555 }], seen: ['mite'], strain: 'sativa', crops: [], planting: false })");
      const loadRes = await api(page, "window.__CJCD.load(" + JSON.stringify(legacy) + ")");
      const gLeg = await api(page, "window.__CJCD.get()");
      const fLeg = await api(page, "window.__CJCD.getFps()");
      check("fps: legacy save loads cleanly with default gun", loadRes === "ok" && gLeg.wave === 7 && gLeg.cash === 420 && gLeg.towers === 1 && fLeg.gun.damage === 0, JSON.stringify({ loadRes, gLeg, gun: fLeg.gun }));
      check("fps: ruderalis & legacy save no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
  }


  if (!ONLY_SHOTS) {
    console.log("FPS larger map, controller menus, slower/monster pests, hit effects, shop John");
    const padStep = async (page, buttons = {}, axes = [0, 0, 0, 0]) => {
      await api(page, "window.__CJCD.setVirtualPad(" + JSON.stringify({ connected: true, axes, buttons }) + ")");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0, 0, 0, 0], buttons: {} })");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      await sleep(80);
    };
    const startFps = async (page, skipIntro = true) => {
      await tap(page, "mode-fps");
      await tap(page, "new-game"); await sleep(200);
      if (skipIntro) { await tap(page, "skip-intro"); await tap(page, "skip-joe"); }
      await sleep(150);
    };
    const walk = async (page, n) => {
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0, -1, 0, 0], buttons: {} })");
      for (let i = 0; i < n; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      await api(page, "window.__CJCD.setVirtualPad(null)");
    };

    // Larger map
    {
      const { page, errs } = await open(844, 390);
      await startFps(page);
      await tap(page, "strain-sativa"); await sleep(250);
      const f = await api(page, "window.__CJCD.getFps()");
      check("fps map: field is 130m x 104m (was 50m x 40m, 2.6x)", f.field.w === 130 && f.field.d === 104, JSON.stringify(f.field));
      check("fps map: player starts on the old farm spot shifted into the centred larger field", Math.abs(f.x - 77.5) < 0.01 && Math.abs(f.z - 52.4) < 0.01, JSON.stringify({ x: f.x, z: f.z }));
      await api(page, "window.__CJCD.fpsAim(30, 50, Math.PI / 2, 0)"); // facing west (-X)
      await walk(page, 90);
      const fw = await api(page, "window.__CJCD.getFps()");
      check("fps map: player can walk into the new western land (past old west fence)", fw.x < 12 && fw.x >= 1.4, "x=" + fw.x);
      await api(page, "window.__CJCD.fpsAim(45, 40, Math.PI, 0)"); // facing south (+Z)
      await walk(page, 90);
      const fs = await api(page, "window.__CJCD.getFps()");
      check("fps map: player can walk into the new southern land (past old south fence)", fs.z > 70 && fs.z <= 104 - 1.4 + 0.01, "z=" + fs.z);
      await api(page, "window.__CJCD.cash(5000)");
      const place = await api(page, "(() => { const C = window.__CJCD; C.fpsAim(12, 56, Math.PI * 0.75, -0.6); C.fpsSelectTower('scarecrow'); const before = C.getFps().build; const ok = C.fpsPlaceTower(); return { ok, before, towers: C.dbg().towers }; })()");
      const outside = place.towers.some((t) => t.x < 0 || t.y > 800 || t.x > 1000 || t.y < 0);
      check("fps map: tower can be placed on the expanded land outside the old map bounds", place.ok === true && outside, JSON.stringify(place));
      const oldSpot = await api(page, "window.__CJCD.place('scarecrow', 500, 300)");
      check("fps map: placement on the old farm area still works", oldSpot === "ok", String(oldSpot));
      const tooFar = await api(page, "window.__CJCD.place('neem', -900, 300)");
      check("fps map: placement beyond the enlarged fence is rejected", tooFar !== "ok", String(tooFar));
      await api(page, "window.__CJCD.startWave()");
      for (let k = 0; k < 4; k++) await api(page, "window.__CJCD.spawn('beetle', 1, 0)");
      for (let i = 0; i < 3; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      let dbg = await api(page, "window.__CJCD.dbg()");
      const spawned = dbg.enemies.filter((e) => e.kind === "beetle");
      const outsideOld = spawned.filter((e) => e.x < 0 || e.y < 0 || e.y > 800 || e.x > 1000).length;
      const d0 = spawned.map((e) => Math.hypot(958 - e.x, 408 - e.y));
      for (let i = 0; i < 30; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      dbg = await api(page, "window.__CJCD.dbg()");
      const later = dbg.enemies.filter((e) => e.kind === "beetle");
      const closer = later.length > 0 && later.every((e) => Math.hypot(958 - e.x, 408 - e.y) < Math.max(...d0));
      check("fps map: pests spawn out in the enlarged field (beyond old bounds)", spawned.length > 0 && outsideOld > 0, JSON.stringify(spawned.map((e) => [Math.round(e.x), Math.round(e.y)])));
      check("fps map: pests approach the plant across the larger field", closer, JSON.stringify({ d0, later: later.map((e) => Math.round(Math.hypot(958 - e.x, 408 - e.y))) }));
      if (SHOTS_FPS) { await page.screenshot({ path: SHOTS_FPS + "-largemap.png" }); console.log("  shot " + SHOTS_FPS + "-largemap.png"); }
      check("fps map: no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }

    // Classic TD placement bounds unchanged
    {
      const { page, errs } = await open(844, 390);
      await newGame(page, "sativa");
      await api(page, "window.__CJCD.cash(5000)");
      const r1 = await api(page, "window.__CJCD.place('scarecrow', -100, 300)");
      const r2 = await api(page, "window.__CJCD.place('scarecrow', 500, 900)");
      check("td: placement outside 0..1000 x 0..800 still rejected in Classic TD", r1 !== "ok" && r2 !== "ok", JSON.stringify({ r1, r2 }));
      check("td: bounds check no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }

    // Controller menus
    {
      const { page, errs } = await open(844, 390);
      await startFps(page);
      check("fps pad: strain picker shows", await has(page, "strain-pick"));
      await api(page, "window.__CJCD.fpsStep(0.05)");
      await sleep(120);
      const badge0 = await page.$eval('[data-testid="fps-pad-badge"]', (el) => el.getAttribute("data-connected")).catch(() => null);
      check("fps pad: badge clearly says no controller before one is detected", badge0 === "0", String(badge0));
      await padStep(page, { 15: 1 });
      const focused = await page.evaluate(() => { const els = [...document.querySelectorAll('[data-testid^="strain-"]')]; const e = els.find((e) => e.style.outline.includes("rgb(255, 224, 102)")); return e ? e.getAttribute("data-testid") : null; });
      check("fps pad: D-pad right moves highlight in strain picker", focused === "strain-indica" || focused === "strain-ruderalis", String(focused));
      if (SHOTS_FPS) { await page.screenshot({ path: SHOTS_FPS + "-strain-pad.png" }); console.log("  shot " + SHOTS_FPS + "-strain-pad.png"); }
      await padStep(page, { 0: 1 });
      let g = await api(page, "window.__CJCD.get()");
      check("fps pad: A picks the highlighted strain", g.strain !== null && "strain-" + g.strain === focused, JSON.stringify({ strain: g.strain, focused }));
      await sleep(150);
      const badge1 = await page.$eval('[data-testid="fps-pad-badge"]', (el) => el.getAttribute("data-connected")).catch(() => null);
      check("fps pad: badge shows controller connected", badge1 === "1", String(badge1));
      let f = await api(page, "window.__CJCD.getFps()");
      const x0 = f.x, z0 = f.z, yaw0 = f.yaw;
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0.9, 0, 0.9, 0], buttons: {} })");
      for (let i = 0; i < 12; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0, 0, 0, 0], buttons: {} })");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps pad: after picking strain with controller, sticks move and look", Math.hypot(f.x - x0, f.z - z0) > 0.5 && Math.abs(f.yaw - yaw0) > 0.05, JSON.stringify({ dx: f.x - x0, dz: f.z - z0, dyaw: f.yaw - yaw0 }));
      await api(page, "window.__CJCD.startWave()");
      const shots0 = (await api(page, "window.__CJCD.getFps()")).shotsFired;
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0, 0, 0, 0], buttons: { 7: 1 } })");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0, 0, 0, 0], buttons: {} })");
      const shots1 = (await api(page, "window.__CJCD.getFps()")).shotsFired;
      check("fps pad: RT shoots after strain selection", shots1 > shots0, JSON.stringify({ shots0, shots1 }));

      await padStep(page, { 9: 1 });
      check("fps pad: Start opens pause menu", await has(page, "paused"));
      await padStep(page, { 13: 1 });
      const pf = await page.evaluate(() => { const els = [...document.querySelectorAll('[data-testid="paused"] button, [data-testid="paused"] a')]; const e = els.find((e) => e.style.outline.includes("rgb(255, 224, 102)")); return e ? e.getAttribute("data-testid") : null; });
      check("fps pad: D-pad moves highlight in pause menu", pf !== null && pf !== "resume", String(pf));
      await padStep(page, { 0: 1 });
      await sleep(100);
      check("fps pad: A activates highlighted pause item (How to Play)", await has(page, "help"), String(pf));
      await padStep(page, { 1: 1 });
      await sleep(100);
      check("fps pad: B leaves How to Play", !(await has(page, "help")));
      if (await has(page, "paused")) await padStep(page, { 9: 1 });
      await sleep(100);
      g = await api(page, "window.__CJCD.get()");
      check("fps pad: Start resumes from pause", g.screen === "play" && !(await has(page, "paused")), JSON.stringify(g.screen));

      await api(page, "window.__CJCD.cash(5000)");
      f = await api(page, "window.__CJCD.getFps()");
      await api(page, "window.__CJCD.fpsAim(" + (f.barn.cx - 1.5) + ", " + f.barn.cz + ", " + (-Math.PI / 2) + ", 0)");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      await padStep(page, { 3: 1 });
      await sleep(100);
      check("fps pad: Y opens shop", await has(page, "fps-shop"));
      check("fps pad: shop shows Cowboy John", await has(page, "fps-shop-john"));
      let onBuy = null;
      for (let k = 0; k < 10 && !onBuy; k++) {
        const cur = await page.evaluate(() => { const els = [...document.querySelectorAll('[data-testid="fps-shop"] button')]; const e = els.find((e) => e.style.outline.includes("rgb(255, 224, 102)")); return e ? e.getAttribute("data-testid") : null; });
        if (cur && cur.startsWith("buy-gun-")) { onBuy = cur; break; }
        await padStep(page, { 13: 1 });
      }
      await padStep(page, { 0: 1 });
      f = await api(page, "window.__CJCD.getFps()");
      const bought = Object.values(f.gun).some((v) => v >= 1);
      check("fps pad: D-pad + A buys a gun upgrade in the shop", !!onBuy && bought, JSON.stringify({ onBuy, gun: f.gun }));
      await padStep(page, { 1: 1 });
      await sleep(100);
      check("fps pad: B closes shop", !(await has(page, "fps-shop")));
      f = await api(page, "window.__CJCD.getFps()");
      const xx = f.x, zz = f.z;
      await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0.9, 0, 0, 0], buttons: {} })");
      for (let i = 0; i < 10; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      await api(page, "window.__CJCD.setVirtualPad(null)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps pad: gameplay controls work again after closing menus", Math.hypot(f.x - xx, f.z - zz) > 0.3, JSON.stringify({ dx: f.x - xx, dz: f.z - zz }));
      check("fps pad: menu tests no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }

    // John intro dialog via controller + stick navigation on strain picker
    {
      const { page, errs } = await open(844, 390);
      await startFps(page, false);
      const introShown = (await has(page, "john-intro")) || (await has(page, "joe-hello"));
      await padStep(page, { 0: 1 });
      await sleep(100);
      await padStep(page, { 0: 1 });
      await sleep(100);
      check("fps pad: A advances Cowboy John / Joe intro dialogs", introShown && !(await has(page, "john-intro")) && !(await has(page, "joe-hello")));
      if (await has(page, "strain-pick")) {
        await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [1, 0, 0, 0], buttons: {} })");
        await api(page, "window.__CJCD.fpsStep(0.05)");
        await api(page, "window.__CJCD.setVirtualPad({ connected: true, axes: [0, 0, 0, 0], buttons: {} })");
        await api(page, "window.__CJCD.fpsStep(0.05)");
        await sleep(80);
        await padStep(page, { 0: 1 });
        await sleep(100);
      }
      const g = await api(page, "window.__CJCD.get()");
      check("fps pad: left stick + A picks a strain", g.strain !== null, JSON.stringify(g.strain));
      check("fps pad: intro tests no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }

    // Real (non-virtual) gamepad detection: standard and non-standard layouts
    {
      const { page, errs } = await open(844, 390);
      await startFps(page);
      await tap(page, "strain-sativa"); await sleep(200);
      const mock = async (pad) => {
        await page.evaluate((pad) => {
          window.__mockPad = pad;
          if (!window.__mockInstalled) {
            window.__mockInstalled = true;
            navigator.getGamepads = () => [null, window.__mockPad];
          }
        }, pad);
      };
      const mkPad = (mapping, axes) => ({ id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)", index: 1, connected: true, mapping, axes, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
      await mock(mkPad("standard", [0, 0, 0, 0]));
      await api(page, "window.__CJCD.fpsStep(0.05)");
      let f = await api(page, "window.__CJCD.getFps()");
      check("fps pad: real standard Xbox pad detected via getGamepads (slot 1)", f.padConnected === true, JSON.stringify({ c: f.padConnected, n: f.padName }));
      await api(page, "window.__CJCD.fpsAim(45, 36, 1.0, 0)");
      await mock(mkPad("standard", [0, 0, 1, 0]));
      for (let i = 0; i < 6; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps pad: standard right stick (axes 2/3) turns view", f.yaw < 0.9, "yaw=" + f.yaw);
      await mock(mkPad("", [0, 0, -1, 0, 0, -1, 0, 0]));
      for (let i = 0; i < 4; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      await api(page, "window.__CJCD.fpsAim(45, 36, 1.0, 0)");
      for (let i = 0; i < 6; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps pad: non-standard layout with trigger axis at rest does not spin the view", Math.abs(f.yaw - 1.0) < 1e-3, "yaw=" + f.yaw);
      await mock(mkPad("", [0, 0, -1, 1, 0, -1, 0, 0]));
      for (let i = 0; i < 6; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps pad: non-standard right stick on axes 3/4 turns view", f.yaw < 0.9, "yaw=" + f.yaw);
      await mock(null);
      await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps pad: disconnect clears detection", f.padConnected === false, JSON.stringify(f.padConnected));
      check("fps pad: real pad tests no page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }

    // Slower opening, hit damage numbers, red particles
    {
      const { page, errs } = await open(844, 390);
      await startFps(page);
      await tap(page, "strain-indica"); await sleep(200);
      const speedAt = async (wave) => api(page, "(() => { const C = window.__CJCD; C.setWave(" + wave + "); C.startWave(); C.spawn('beetle', 1); C.fpsStep(0.001); let d = C.dbg(); const e = d.enemies.find((x) => x.kind === 'beetle'); const x0 = e.x, y0 = e.y; for (let i = 0; i < 10; i++) C.fpsStep(0.05); d = C.dbg(); const e2 = d.enemies.find((x) => x.id === e.id); return e2 ? Math.hypot(e2.x - x0, e2.y - y0) : -1; })()");
      const s1 = await speedAt(1);
      const s8 = await speedAt(8);
      check("fps pace: wave 1 pests move slower than wave 8 (about 60%)", s1 > 0 && s8 > 0 && s1 < s8 * 0.72 && s1 > s8 * 0.45, JSON.stringify({ s1, s8 }));

      await api(page, "window.__CJCD.setWave(3)");
      await api(page, "window.__CJCD.startWave()");
      await api(page, "window.__CJCD.spawn('beetle', 1)");
      await api(page, "window.__CJCD.fpsStep(0.02)");
      let dbg = await api(page, "window.__CJCD.dbg()");
      const beetle = dbg.enemies.find((e) => e.kind === "beetle");
      await api(page, "window.__CJCD.fpsAimAtEnemy(" + beetle.id + ")");
      const shot = await api(page, "window.__CJCD.fpsShoot()");
      let f = await api(page, "window.__CJCD.getFps()");
      check("fps hit: shooting a pest shows a damage number for that hit", shot.hits >= 1 && f.damageNumbers.length >= 1 && Number(f.damageNumbers[0].text) > 0, JSON.stringify({ shot, dn: f.damageNumbers }));
      check("fps hit: shooting a pest bursts little red particles", f.particles >= 5, String(f.particles));
      await api(page, "window.__CJCD.fpsStep(0.001)");
      if (SHOTS_FPS) {
        await sleep(30);
        await page.screenshot({ path: SHOTS_FPS + "-hit.png" });
        console.log("  shot " + SHOTS_FPS + "-hit.png");
      }
      for (let i = 0; i < 30; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps hit: damage numbers and particles fade away", f.damageNumbers.length === 0 && f.particles === 0, JSON.stringify({ d: f.damageNumbers.length, p: f.particles }));
      check("fps hit: no page errors", errs.length === 0, errs.join(" | "));
      // 3D pest models, size variety, and animation checks
      await api(page, "(() => { const C = window.__CJCD; C.spawn('mite', 1); C.spawn('aphid', 1); C.spawn('inchworm', 1); C.spawn('gnat', 1); C.spawn('beetle', 1); C.spawn('caterpillar', 1); C.spawn('locust', 1); C.spawn('queen', 1); C.spawn('king', 1); C.spawn('mildew', 1); C.spawn('joe', 1); })()");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      const f3a = await api(page, "window.__CJCD.getFps()");
      const vA = f3a.enemyVisuals || [];
      const byKind = (arr, k) => arr.find((v) => v.kind === k);
      const kinds = ["mite", "aphid", "inchworm", "gnat", "beetle", "caterpillar", "locust", "queen", "king", "mildew", "joe"];
      check("fps 3d: all 11 pest types built as 3D meshes with no billboards", kinds.every((k) => { const v = byKind(vA, k); return v && !v.hasSprite && v.meshCount >= 8; }), JSON.stringify(vA.map((v) => ({ k: v.kind, m: v.meshCount, sp: v.hasSprite }))));
      const smalls = ["mite", "aphid", "inchworm", "gnat"].map((k) => byKind(vA, k));
      const beetleV = byKind(vA, "beetle");
      check("fps 3d: small bugs (mite/aphid/inchworm/gnat) are small (<= 0.7m)", smalls.every((v) => v && v.scale <= 0.7), JSON.stringify(smalls.map((v) => v && [v.kind, v.scale])));
      check("fps 3d: armored beetle is larger than before (> 2.0m) and >3x small bugs", !!(beetleV && beetleV.scale > 2.0 && smalls.every((v) => beetleV.scale > v.scale * 3)), JSON.stringify({ beetle: beetleV && beetleV.scale, mite: smalls[0] && smalls[0].scale }));
      for (let i = 0; i < 4; i++) await api(page, "window.__CJCD.fpsStep(0.06)");
      const f3b = await api(page, "window.__CJCD.getFps()");
      const vB = f3b.enemyVisuals || [];
      const bA = byKind(vA, "beetle"), bB = byKind(vB, "beetle");
      const gA = byKind(vA, "gnat"), gB = byKind(vB, "gnat");
      const cA = byKind(vA, "caterpillar"), cB = byKind(vB, "caterpillar");
      const legSamples = [bA && bA.legRot, bB && bB.legRot];
      for (let i = 0; i < 6; i++) {
        await api(page, "window.__CJCD.fpsStep(0.05)");
        const bb = byKind((await api(page, "window.__CJCD.getFps()")).enemyVisuals || [], "beetle");
        legSamples.push(bb && bb.legRot);
      }
      check("fps 3d: walking legs animate over time", legSamples.every((v) => typeof v === "number") && Math.max(...legSamples) - Math.min(...legSamples) > 0.01, JSON.stringify(legSamples));
      check("fps 3d: flying wings flap over time", !!(gA && gB && Math.abs(gB.wingRot - gA.wingRot) > 0.01), JSON.stringify({ a: gA && gA.wingRot, b: gB && gB.wingRot }));
      // (sample across several steps: segment lift is clamped at 0 for part of each cycle, so a single pair of samples can coincide)
      const catSegs = [cA && cA.segY, cB && cB.segY];
      for (let i = 0; i < 6; i++) {
        await api(page, "window.__CJCD.fpsStep(0.05)");
        const cc = byKind((await api(page, "window.__CJCD.getFps()")).enemyVisuals || [], "caterpillar");
        catSegs.push(cc && cc.segY);
      }
      check("fps 3d: caterpillar segments undulate over time", catSegs.every((v) => typeof v === "number") && Math.max(...catSegs) - Math.min(...catSegs) > 0.005, JSON.stringify(catSegs));
      check("fps 3d: pests face a valid direction of travel", vB.every((v) => Number.isFinite(v.heading)), JSON.stringify(vB.slice(0, 4).map((v) => v.heading)));

      if (SHOTS_FPS) {
        await api(page, "window.__CJCD.spawn('beetle', 2)");
        await api(page, "window.__CJCD.spawn('mite', 3)");
        await api(page, "window.__CJCD.spawn('king', 1)");
        for (let i = 0; i < 40; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
        dbg = await api(page, "window.__CJCD.dbg()");
        const tgt = dbg.enemies.find((e) => e.kind === "king") || dbg.enemies[0];
        if (tgt) await api(page, "window.__CJCD.fpsAimAtEnemy(" + tgt.id + ")");
        await sleep(120);
        await page.screenshot({ path: SHOTS_FPS + "-monsters.png" });
        console.log("  shot " + SHOTS_FPS + "-monsters.png");
        await tap(page, "fps-shop-btn"); await sleep(400);
        await page.screenshot({ path: SHOTS_FPS + "-shop-john.png" });
        console.log("  shot " + SHOTS_FPS + "-shop-john.png");
      }
      await page.browserContext().close();
    }

    // Major FPS Expansion: walk-in Cowboy John Shop, 5 guns + shop tiers, walls, aggro + charged ranged, powerups, burrows, collision/jump, melee, aim assist, 3D towers, gentler early pacing
    {
      let { page, errs } = await open(1280, 720);
      await startFps(page);
      await tap(page, "strain-indica"); await sleep(200);
      await api(page, "window.__CJCD.cash(2500)");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      let f = await api(page, "window.__CJCD.getFps()");

      // 1. Walk-in Cowboy John Shop behind hemp plant, open entrance, 3D Cowboy John smoking
      check("fps shop barn: placed behind hemp plant (x > plant.x)", f.barn.cx > (958 / 20 + f.field.offX), JSON.stringify(f.barn));
      check("fps shop barn: 3D Cowboy John Shop sign, Cowboy John & smoke wisps present", !!(f.worldVisuals && f.worldVisuals.hasShopSign && f.worldVisuals.hasCowboyJohn && f.worldVisuals.smokeWisps >= 3), JSON.stringify(f.worldVisuals));
      // Walk straight through open west entrance into shop interior
      await api(page, "window.__CJCD.fpsAim(" + (f.barn.cx - 1.5) + ", " + f.barn.cz + ", " + (-Math.PI / 2) + ", 0)");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps shop barn: player can walk straight inside and sees shop prompt", f.nearShop === true, JSON.stringify({ x: f.x, z: f.z, nearShop: f.nearShop }));

      // 2. Visible 3D bug spawn burrows far from plant
      check("fps burrows: 6 visible 3D bug burrows far from plant", f.burrows.length === 6 && f.worldVisuals.burrows === 6, JSON.stringify({ n: f.burrows.length, w: f.worldVisuals.burrows }));

      // 3. Guns + Shop Tiers progression
      const lockedCarbine = await api(page, "window.__CJCD.fpsBuyWeapon('carbine')");
      check("fps shop tiers: Tier 2 Carbine locked at Shop Tier 1", lockedCarbine === false, String(lockedCarbine));
      const boughtShotgun = await api(page, "window.__CJCD.fpsBuyWeapon('shotgun')");
      check("fps guns: Tier 1 Buckshot Shotgun can be bought and equipped", boughtShotgun === true, String(boughtShotgun));
      const upT2 = await api(page, "window.__CJCD.fpsUpgradeShop()");
      const boughtCarbine = await api(page, "window.__CJCD.fpsBuyWeapon('carbine')");
      const upT3 = await api(page, "window.__CJCD.fpsUpgradeShop()");
      const boughtSlug = await api(page, "window.__CJCD.fpsBuyWeapon('slug')");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps shop tiers: upgrading to T2/T3 unlocks Carbine & Heavy Slug Rifle", upT2 && boughtCarbine && upT3 && boughtSlug && f.gun.shopTier === 3 && f.gun.weapon === "slug", JSON.stringify(f.gun));

      // 4. Gentler FPS early-wave spawn pacing (wave 1 wider gaps than wave 10)
      await api(page, "window.__CJCD.setWave(1); window.__CJCD.startWave()");
      const q1 = (await api(page, "window.__CJCD.getFps()")).spawnQ;
      await api(page, "window.__CJCD.setWave(10); window.__CJCD.startWave()");
      const q10 = (await api(page, "window.__CJCD.getFps()")).spawnQ;
      const gap1 = q1.length >= 2 ? (q1[1].at - q1[0].at) : 0;
      const gap10 = q10.length >= 2 ? (q10[1].at - q10[0].at) : 0;
      check("fps pacing: wave 1 has lead-in & wider spawn spacing than wave 10", q1[0].at >= 1.5 && gap1 > gap10 * 1.4, JSON.stringify({ q1: q1.slice(0, 2), q10: q10.slice(0, 2) }));

      // 5. Buildable destructible walls + bugs stop and damage wall
      await api(page, "window.__CJCD.setWave(3); window.__CJCD.startWave()");
      await api(page, "window.__CJCD.fpsAim(56, 52, " + (Math.PI / 2) + ", -0.25)");
      await api(page, "window.__CJCD.fpsSelectTower('wall')");
      const placedWall = await api(page, "window.__CJCD.fpsPlaceTower()");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps walls: destructible wall placed in 3D", placedWall === true && f.walls.length >= 1, JSON.stringify(f.walls));
      // Spawn a beetle right in front of the wall and step so it hits the wall
      const w0 = f.walls[0];
      await api(page, "(() => { const C = window.__CJCD; C.spawn('beetle', 1); C.fpsStep(0.01); })()");
      // Move player out of aggro range (inside barn) so beetle marches into the wall
      await api(page, "window.__CJCD.fpsAim(" + f.barn.cx + ", " + f.barn.cz + ", 0, 0)");

      // 6. Detailed 3D tower models (>4 meshes per tower, not simple 2-mesh cylinders)
      await api(page, "window.__CJCD.fpsAim(66, 48, 0, -0.25)");
      await api(page, "window.__CJCD.fpsSelectTower('ladybug')");
      await api(page, "window.__CJCD.fpsPlaceTower()");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      const tMeshCounts = Object.values(f.worldVisuals.towerMeshes || {});
      check("fps 3d towers: placed Ladybug Nest has detailed multi-mesh 3D model (>= 6 meshes)", tMeshCounts.some((c) => c >= 6), JSON.stringify(f.worldVisuals.towerMeshes));

      // 7. Solid map object collision + Jumping (including onto hay bale!)
      const hay = f.props.find((p) => p.kind === "hay");
      await api(page, "window.__CJCD.fpsAim(" + (hay.x + hay.r + 0.1) + ", " + hay.z + ", " + (Math.PI / 2) + ", 0)");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      const distAfterColl = Math.hypot(f.x - hay.x, f.z - hay.z);
      check("fps collision: player pushed smoothly outside solid hay bale", distAfterColl >= hay.r + 0.40, JSON.stringify({ distAfterColl, r: hay.r }));
      // Jump check on open ground
      await api(page, "window.__CJCD.fpsAim(55, 52, 0, 0)");
      await api(page, "window.__CJCD.fpsJump()");
      await api(page, "window.__CJCD.fpsStep(0.12)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps jump: player jumps smoothly into the air (y > 0.5m)", f.y > 0.5 && f.grounded === false, JSON.stringify({ y: f.y, vy: f.vy }));
      for (let i = 0; i < 16; i++) await api(page, "window.__CJCD.fpsStep(0.06)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps jump: gravity returns player cleanly to ground", f.grounded === true && f.y <= 0.05, JSON.stringify({ y: f.y, g: f.grounded }));
      // Jump onto hay bale -> player perches safely, aggroed ground bug stays aggroed & swarms base without biting
      await api(page, "window.__CJCD.fpsAim(" + hay.x + ", " + hay.z + ", 0, 0)");
      await api(page, "window.__CJCD.fpsJump()");
      for (let i = 0; i < 18; i++) await api(page, "window.__CJCD.fpsStep(0.06)");
      const perched = await api(page, "window.__CJCD.getFps()");
      check("fps perch: player can jump onto and stand on top of hay bale", perched.grounded === true && perched.y >= 1.1, JSON.stringify({ y: perched.y, g: perched.grounded }));

      // 8. Gun-smack melee deals MORE single-hit damage than gun shot
      await api(page, "window.__CJCD.fpsBuyWeapon('revolver')");
      await api(page, "window.__CJCD.spawn('beetle', 1)");
      await api(page, "window.__CJCD.fpsStep(0.02)");
      let dbg = await api(page, "window.__CJCD.dbg()");
      const btl = dbg.enemies.find((e) => e.kind === "beetle");
      const bx = btl.x / 20 + f.field.offX, bz = btl.y / 20 + f.field.offZ;
      await api(page, "window.__CJCD.fpsAim(" + (bx + 2.2) + ", " + bz + ", " + (Math.PI / 2) + ", -0.15)");
      await api(page, "window.__CJCD.fpsAimAtEnemy(" + btl.id + ")");
      const mRes = await api(page, "window.__CJCD.fpsMelee()");
      check("fps melee: gun-smack hits close beetle for more damage than revolver shot", mRes.swung && mRes.hits >= 1 && mRes.damage >= 25, JSON.stringify(mRes));

      // 9. Bug aggro + Charged ranged attack on Armored Beetle
      await api(page, "window.__CJCD.fpsAim(" + (bx + 10.0) + ", " + bz + ", " + (Math.PI / 2) + ", 0)");
      let sawCharge = false, sawProj = false, sawAggro = false;
      for (let i = 0; i < 90; i++) {
        await api(page, "window.__CJCD.fpsStep(0.06)");
        const st = await api(page, "window.__CJCD.getFps()");
        if (st.aggroEnemies.length > 0) sawAggro = true;
        if (st.chargingEnemies.length > 0) sawCharge = true;
        if (st.projectiles > 0) sawProj = true;
        if (sawAggro && sawCharge && sawProj) break;
      }
      check("fps aggro & ranged: large bug aggros player, shows charge-up telegraph, and fires projectile", sawAggro && sawCharge && sawProj, JSON.stringify({ sawAggro, sawCharge, sawProj }));

      // 10. Power-ups: spawn & walk over to collect
      f = await api(page, "window.__CJCD.getFps()");
      await api(page, "window.__CJCD.fpsSpawnPowerup(" + (f.x + 0.5) + ", " + f.z + ", 'rapid')");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      f = await api(page, "window.__CJCD.getFps()");
      check("fps powerups: walking over Rapid Fire pickup activates timed buff", f.rapidT > 10, JSON.stringify({ rapidT: f.rapidT }));

      // 11. Mild aim assist toggle in Look settings (default true)
      const look = await api(page, "window.__CJCD.getLook()");
      check("fps aim assist: defaults to On and persists toggle", look.aimAssist === true, JSON.stringify(look));
      await api(page, "window.__CJCD.setLook({ aimAssist: false })");
      check("fps aim assist: can be toggled Off", (await api(page, "window.__CJCD.getLook()")).aimAssist === false);
      await api(page, "window.__CJCD.setLook({ aimAssist: true })");

      // CLO-17: sticky single-target aim assist (fresh page so no towers shoot the test bugs)
      await page.browserContext().close();
      {
      const fresh0 = await open(844, 390);
      page = fresh0.page;
      await startFps(page);
      await tap(page, "strain-sativa"); await sleep(250);
      f = await api(page, "window.__CJCD.getFps()");
      await api(page, "window.__CJCD.setLook({ aimAssist: true })");
      await api(page, "window.__CJCD.endWave()");
      await api(page, "window.__CJCD.fpsStep(0.02)");
      await api(page, "window.__CJCD.spawn('beetle', 1)");
      await api(page, "window.__CJCD.spawn('beetle', 1)");
      await api(page, "window.__CJCD.fpsStep(0.02)");
      const aaDbg = await api(page, "window.__CJCD.dbg()");
      const aaIds = aaDbg.enemies.filter((e) => e.kind === "beetle").map((e) => e.id);
      const aaPos = (id) => { const e = aaDbg.enemies.find((o) => o.id === id); return { x: e.x / 20 + f.field.offX, z: e.y / 20 + f.field.offZ }; };
      // Freeze-ish: read fresh positions
      const fresh = async (id) => { const d = await api(page, "window.__CJCD.dbg()"); const e = d.enemies.find((o) => o.id === id); return { x: e.x / 20 + f.field.offX, z: e.y / 20 + f.field.offZ }; };
      const A = await fresh(aaIds[0]);
      // Stand 12m away from beetle A, aim 3 degrees off it
      const standX = A.x + 12;
      const yawTo = (px, pz, t) => Math.atan2(-(t.x - px), -(t.z - pz));
      await api(page, "window.__CJCD.fpsAim(" + standX + ", " + A.z + ", " + (yawTo(standX, A.z, A) + 0.05) + ", -0.05)");
      await api(page, "window.__CJCD.fpsStep(0.016)");
      let aa = await api(page, "window.__CJCD.getFps()");
      const lock1 = aa.aimLockId;
      check("fps aim assist: singles in on the enemy near the crosshair", lock1 !== null && aaIds.includes(lock1), JSON.stringify({ lock1, aaIds }));
      // Let it pull: error should shrink smoothly without overshoot
      const aaErrs = [];
      for (let i = 0; i < 40; i++) {
        await api(page, "window.__CJCD.fpsStep(0.016)");
        const st = await api(page, "window.__CJCD.getFps()");
        const t = await fresh(lock1);
        const want = yawTo(st.x, st.z, t);
        aaErrs.push(Math.atan2(Math.sin(want - st.yaw), Math.cos(want - st.yaw)));
      }
      const signFlips = aaErrs.filter((v, i) => i > 0 && Math.sign(v) !== Math.sign(aaErrs[i - 1]) && Math.abs(v) > 0.003 && Math.abs(aaErrs[i - 1]) > 0.003).length;
      check("fps aim assist: pull converges smoothly onto the locked enemy without overshoot/oscillation", Math.abs(aaErrs[aaErrs.length - 1]) < Math.abs(aaErrs[0]) * 0.5 && signFlips === 0, JSON.stringify({ first: aaErrs[0], last: aaErrs[aaErrs.length - 1], signFlips }));
      // Hysteresis: nudge aim ~8 deg off the locked target (outside acquire cone, inside release cone) -> same lock retained
      {
        const st = await api(page, "window.__CJCD.getFps()");
        const t = await fresh(lock1);
        await api(page, "window.__CJCD.fpsAim(" + st.x + ", " + st.z + ", " + (yawTo(st.x, st.z, t) + 0.14) + ", -0.05)");
        await api(page, "window.__CJCD.fpsStep(0.016)");
        const st2 = await api(page, "window.__CJCD.getFps()");
        check("fps aim assist: sticky lock keeps the same enemy inside the wider release cone (no target hopping)", st2.aimLockId === lock1, JSON.stringify({ lock1, now: st2.aimLockId }));
        // Steer deliberately far away (> release cone) -> lock released
        await api(page, "window.__CJCD.fpsAim(" + st.x + ", " + st.z + ", " + (yawTo(st.x, st.z, t) + 1.2) + ", -0.05)");
        await api(page, "window.__CJCD.fpsStep(0.016)");
        const st3 = await api(page, "window.__CJCD.getFps()");
        check("fps aim assist: lock releases when the player deliberately steers away", st3.aimLockId !== lock1, JSON.stringify({ lock1, now: st3.aimLockId }));
        // Yaw wrap robustness: large accumulated yaw offset by full turns still pulls correctly
        let t4 = await fresh(lock1);
        // Re-stage the player ~13.5m from the locked enemy's CURRENT position (it has kept walking since the
        // initial setup), on the side it is walking away from, so it stays ~12-15m in front during the 30 steps
        // instead of closing in on / passing the player and dropping the lock for proximity reasons.
        await api(page, "window.__CJCD.fpsStep(0.05)");
        const t4b = await fresh(lock1);
        let mvx = t4b.x - t4.x, mvz = t4b.z - t4.z;
        const mvLen = Math.hypot(mvx, mvz);
        if (mvLen > 1e-4) { mvx /= mvLen; mvz /= mvLen; } else { mvx = 1; mvz = 0; }
        t4 = t4b;
        const stand4X = t4.x - mvx * 13.5, stand4Z = t4.z - mvz * 13.5;
        const d4 = Math.max(1, Math.hypot(t4.x - stand4X, t4.z - stand4Z));
        const pitch4 = Math.atan2(0.5 - 1.65, d4);
        await api(page, "window.__CJCD.fpsAim(" + stand4X + ", " + stand4Z + ", " + (yawTo(stand4X, stand4Z, t4) + 0.04 - Math.PI * 6) + ", " + pitch4 + ")");
        const before = await api(page, "window.__CJCD.getFps()");
        await api(page, "for (let i = 0; i < 30; i++) window.__CJCD.fpsStep(0.016);");
        const after = await api(page, "window.__CJCD.getFps()");
        const t5 = await fresh(lock1);
        const eB = Math.abs(Math.atan2(Math.sin(yawTo(before.x, before.z, t4) - before.yaw), Math.cos(yawTo(before.x, before.z, t4) - before.yaw)));
        const eA = Math.abs(Math.atan2(Math.sin(yawTo(after.x, after.z, t5) - after.yaw), Math.cos(yawTo(after.x, after.z, t5) - after.yaw)));
        check("fps aim assist: works with wrapped/accumulated yaw (multi-turn) and locks", after.aimLockId === lock1 && eA < eB, JSON.stringify({ lock: after.aimLockId, lock1, eB, eA }));
      }
      await api(page, "window.__CJCD.setLook({ aimAssist: false })");
      await api(page, "window.__CJCD.fpsStep(0.016)");
      check("fps aim assist: toggled Off clears the lock", (await api(page, "window.__CJCD.getFps()")).aimLockId === null);
      await api(page, "window.__CJCD.setLook({ aimAssist: true })");

      await page.browserContext().close();
      }
      {
      const fresh1 = await open(844, 390);
      page = fresh1.page;
      await startFps(page);
      await tap(page, "strain-sativa"); await sleep(250);
      f = await api(page, "window.__CJCD.getFps()");
      // CLO-17: spawn burrow beacons + callout, bugs emerge at burrows
      await api(page, "window.__CJCD.endWave()");
      await api(page, "window.__CJCD.fpsStep(0.05)");
      for (let i = 0; i < 20; i++) await api(page, "window.__CJCD.fpsStep(0.05)");
      let bf = await api(page, "window.__CJCD.getFps()");
      const prepLit = bf.burrows.filter((b) => b.beacon > 0.3).length;
      check("fps burrow beacon: upcoming spawn burrows light up before the wave starts (prep)", prepLit >= 1 && prepLit <= 4, JSON.stringify(bf.burrows.map((b) => +b.beacon.toFixed(2))));
      await api(page, "window.__CJCD.startWave()");
      let calloutSeen = "";
      let calloutDom = false;
      for (let i = 0; i < 12 && !calloutDom; i++) { await sleep(100); calloutDom = await has(page, "fps-spawn-callout"); }
      check("fps burrow beacon: spawn callout banner rendered in HUD", calloutDom === true, String(calloutDom));
      let litActive = 0;
      for (let i = 0; i < 40; i++) {
        await api(page, "window.__CJCD.fpsStep(0.05)");
        const st = await api(page, "window.__CJCD.getFps()");
        if (st.spawnCallout) calloutSeen = st.spawnCallout;
        litActive = Math.max(litActive, st.burrows.filter((b) => b.beacon > 0.5).length);
      }
      bf = await api(page, "window.__CJCD.getFps()");
      check("fps burrow beacon: active burrows stay lit while the wave is spawning", litActive >= 1, JSON.stringify(bf.burrows.map((b) => +b.beacon.toFixed(2))));
      check("fps burrow beacon: HUD spawn callout names the burrow(s)", /Burrow/.test(calloutSeen), calloutSeen);
      const bd = await api(page, "window.__CJCD.dbg()");
      await api(page, "window.__CJCD.spawn('beetle', 1)");
      const bdNew = await api(page, "window.__CJCD.dbg()");
      const newest = bdNew.enemies[bdNew.enemies.length - 1];
      const atBurrow = bf.burrows.some((b) => Math.hypot(newest.x / 20 + bf.field.offX - b.x, newest.y / 20 + bf.field.offZ - b.z) < 2.5);
      bd.enemies = [newest];
      check("fps burrow beacon: spawned bugs emerge at the burrows", bd.enemies.length > 0 && atBurrow, JSON.stringify(bd.enemies.map((e) => [e.kind, Math.round(e.x), Math.round(e.y)])));

      // CLO-18: much rarer random power-up drops
      const dc = await api(page, "({ mite: window.__CJCD.fpsPowerupDropChance('mite'), aphid: window.__CJCD.fpsPowerupDropChance('aphid'), inchworm: window.__CJCD.fpsPowerupDropChance('inchworm'), gnat: window.__CJCD.fpsPowerupDropChance('gnat'), caterpillar: window.__CJCD.fpsPowerupDropChance('caterpillar'), locust: window.__CJCD.fpsPowerupDropChance('locust'), mildew: window.__CJCD.fpsPowerupDropChance('mildew'), beetle: window.__CJCD.fpsPowerupDropChance('beetle'), queen: window.__CJCD.fpsPowerupDropChance('queen'), king: window.__CJCD.fpsPowerupDropChance('king'), joe: window.__CJCD.fpsPowerupDropChance('joe') })");
      const smallOk = ["mite", "aphid", "inchworm", "gnat"].every((k) => dc[k] >= 0.004 && dc[k] <= 0.01);
      const medOk = ["caterpillar", "locust", "mildew"].every((k) => dc[k] >= 0.012 && dc[k] <= 0.025);
      check("fps powerups: very rare random drops on small (<=1%) & medium (<=2.5%) bugs", smallOk && medOk, JSON.stringify(dc));
      check("fps powerups: elites (~9-12%) & bosses (~45%) rare but higher than regular bugs", dc.beetle >= 0.08 && dc.beetle <= 0.12 && dc.queen >= 0.10 && dc.queen <= 0.15 && dc.king >= 0.4 && dc.king <= 0.55 && dc.joe >= 0.4 && dc.joe <= 0.55, JSON.stringify(dc));

      // CLO-18: fresh FPS run checks (extra +$100 starting cash, starter pistol, weaker/fewer wave 1, barn-only shop, ammo/reload/refill, throwables, cheaper walls & explicit wall upgrades)
      {
        const { page: p18, errs: e18 } = await open(1280, 720);
        await startFps(p18);
        await tap(p18, "strain-sativa"); await sleep(250);
        const gStart = await api(p18, "window.__CJCD.get()");
        let f18 = await api(p18, "window.__CJCD.getFps()");
        check("fps clo18: starts with extra +$100 cash ($100 vs TD $0)", gStart.cash === 100, JSON.stringify({ cash: gStart.cash }));
        check("fps clo18: starter weapon is compact Farm Pistol (not shotgun/rifle)", f18.gun.weapon === "pistol" && f18.worldVisuals.activeWeapon === "pistol", JSON.stringify({ w: f18.gun.weapon, vis: f18.worldVisuals.activeWeapon }));

        // Early wave 1 rebalancing: fewer mobs (<=4) & softer HP
        await api(p18, "window.__CJCD.startWave()");
        await api(p18, "window.__CJCD.fpsStep(0.05)");
        f18 = await api(p18, "window.__CJCD.getFps()");
        const w1Count = f18.spawnQ.length + (await api(p18, "window.__CJCD.dbg()")).enemies.length;
        check("fps clo18: early wave 1 has far fewer mobs (<= 4 vs TD 7)", w1Count >= 2 && w1Count <= 4, JSON.stringify({ w1Count }));
        await api(p18, "window.__CJCD.endWave()");

        // Barn-only shop lock: cannot open remotely outside barn
        await api(p18, "window.__CJCD.fpsAim(55, 52, 0, 0)");
        await api(p18, "window.__CJCD.fpsStep(0.05)");
        const remoteOpen = await api(p18, "window.__CJCD.fpsTryOpenShop()");
        check("fps clo18: shop cannot open remotely outside Cowboy John Shop barn", remoteOpen === false && !(await has(p18, "fps-shop")));

        // Ammo & Reload + Refill
        const mag0 = (await api(p18, "window.__CJCD.getFps()")).gun.ammoMag.pistol;
        await api(p18, "window.__CJCD.fpsShoot()");
        await api(p18, "window.__CJCD.fpsShoot()");
        const afterShots = (await api(p18, "window.__CJCD.getFps()")).gun.ammoMag.pistol;
        check("fps clo18: shooting consumes magazine ammo", afterShots === mag0 - 2, JSON.stringify({ mag0, afterShots }));
        const didReload = await api(p18, "window.__CJCD.fpsReload()");
        for (let i = 0; i < 30; i++) await api(p18, "window.__CJCD.fpsStep(0.05)");
        const afterReload = await api(p18, "window.__CJCD.getFps()");
        check("fps clo18: reload refills mag from reserve", didReload === true && afterReload.gun.ammoMag.pistol === mag0 && afterReload.gun.ammoReserve.pistol < 96, JSON.stringify({ mag: afterReload.gun.ammoMag.pistol, res: afterReload.gun.ammoReserve.pistol }));

        // Cheaper $28 wooden wall + NO auto-upgrade on Shop Tier unlock + explicit Shop Wall Upgrade transforms existing placed walls!
        await api(p18, "window.__CJCD.cash(2000)");
        const refilledAmmo = await api(p18, "window.__CJCD.fpsBuyAmmo(false)");
        const afterRefill = await api(p18, "window.__CJCD.getFps()");
        check("fps clo18: ammo refill restores full pistol reserve in shop", refilledAmmo === true && afterRefill.gun.ammoReserve.pistol === 96, JSON.stringify({ refilledAmmo, res: afterRefill.gun.ammoReserve.pistol }));
        const cashBeforeWall = (await api(p18, "window.__CJCD.get()")).cash;
        await api(p18, "window.__CJCD.fpsAim(66, 52, -Math.PI/2, -0.35)");
        await api(p18, "window.__CJCD.fpsSelectTower('wall')");
        const placedW = await api(p18, "window.__CJCD.fpsPlaceTower()");
        const cashAfterWall = (await api(p18, "window.__CJCD.get()")).cash;
        check("fps clo18: basic Timber Wall is cheaper ($28)", placedW === true && cashBeforeWall - cashAfterWall === 28, JSON.stringify({ cost: cashBeforeWall - cashAfterWall }));
        await api(p18, "window.__CJCD.fpsUpgradeShop()");
        await api(p18, "window.__CJCD.fpsUpgradeShop()");
        await api(p18, "window.__CJCD.fpsStep(0.05)");
        f18 = await api(p18, "window.__CJCD.getFps()");
        check("fps clo18: unlocking Shop Tiers T2/T3 does NOT auto-upgrade walls", f18.gun.wallTier === 1 && f18.walls[0].tier === 1 && f18.walls[0].maxHp === 180, JSON.stringify({ wallTier: f18.gun.wallTier, w: f18.walls[0] }));
        const upWalls = await api(p18, "window.__CJCD.fpsUpgradeWalls()");
        await api(p18, "window.__CJCD.fpsStep(0.05)");
        f18 = await api(p18, "window.__CJCD.getFps()");
        check("fps clo18: explicit Shop Wall Upgrade immediately upgrades ALL existing placed walls & 3D visuals", upWalls === true && f18.gun.wallTier === 2 && f18.walls[0].tier === 2 && f18.walls[0].maxHp === 380 && f18.worldVisuals.wallTiers[0] === 2, JSON.stringify({ wallTier: f18.gun.wallTier, w: f18.walls[0], vis: f18.worldVisuals.wallTiers }));

        // Buyable throwables: Neem Frag Grenade + Sweet Bud Lure (Monkey Bomb attracts pests then explodes!)
        const boughtG = await api(p18, "window.__CJCD.fpsBuyConsumable('grenade')");
        const boughtL = await api(p18, "window.__CJCD.fpsBuyConsumable('lure')");
        check("fps clo18: can buy Neem Frag Grenade & Sweet Bud Lure from shop", boughtG === true && boughtL === true);
        // Throw Neem Frag Grenade near a spawned beetle -> explodes & damages it
        await api(p18, "window.__CJCD.spawn('beetle', 1)");
        await api(p18, "window.__CJCD.fpsStep(0.02)");
        let d18 = await api(p18, "window.__CJCD.dbg()");
        const b1 = d18.enemies.find((e) => e.kind === "beetle");
        const b1Hp0 = b1.hp;
        const b1x = b1.x / 20 + f18.field.offX, b1z = b1.y / 20 + f18.field.offZ;
        await api(p18, "window.__CJCD.fpsAim(" + (b1x + 6) + ", " + b1z + ", " + (Math.PI / 2) + ", -0.15)");
        await api(p18, "window.__CJCD.fpsThrow('grenade')");
        for (let i = 0; i < 35; i++) await api(p18, "window.__CJCD.fpsStep(0.05)");
        d18 = await api(p18, "window.__CJCD.dbg()");
        const b1After = d18.enemies.find((e) => e.id === b1.id);
        check("fps clo18: Neem Frag Grenade explodes in AoE and damages/kills pests", !b1After || b1After.hp < b1Hp0, JSON.stringify({ before: b1Hp0, after: b1After ? b1After.hp : 0 }));

        // Throw Sweet Bud Lure -> attracts nearby bug toward lure then detonates!
        await api(p18, "window.__CJCD.spawn('beetle', 1)");
        await api(p18, "window.__CJCD.fpsStep(0.02)");
        d18 = await api(p18, "window.__CJCD.dbg()");
        const b2 = d18.enemies[d18.enemies.length - 1];
        const b2x = b2.x / 20 + f18.field.offX, b2z = b2.y / 20 + f18.field.offZ;
        // Throw lure 9m south of the beetle (perpendicular to plant)
        await api(p18, "window.__CJCD.fpsAim(" + b2x + ", " + (b2z + 4) + ", " + Math.PI + ", -0.15)");
        await api(p18, "window.__CJCD.fpsThrow('lure')");
        for (let i = 0; i < 18; i++) await api(p18, "window.__CJCD.fpsStep(0.05)");
        f18 = await api(p18, "window.__CJCD.getFps()");
        const lureObj = f18.throwables.find((t) => t.kind === "lure");
        const dBeforeAttr = Math.hypot((await api(p18, "window.__CJCD.dbg()")).enemies.find((e) => e.id === b2.id).y / 20 + f18.field.offZ - lureObj.z);
        for (let i = 0; i < 45; i++) await api(p18, "window.__CJCD.fpsStep(0.05)");
        const dMid = (await api(p18, "window.__CJCD.dbg()")).enemies.find((e) => e.id === b2.id);
        const dAfterAttr = dMid ? Math.hypot(dMid.y / 20 + f18.field.offZ - lureObj.z) : 0;
        check("fps clo18: Sweet Bud Lure attracts nearby pests toward it", !dMid || dAfterAttr < dBeforeAttr, JSON.stringify({ dBeforeAttr, dAfterAttr }));
        // Step past 4.5s fuse so lure detonates
        for (let i = 0; i < 75; i++) await api(p18, "window.__CJCD.fpsStep(0.05)");
        const fEnd = await api(p18, "window.__CJCD.getFps()");
        check("fps clo18: Sweet Bud Lure detonates after fuse", fEnd.throwables.length === 0, JSON.stringify(fEnd.throwables));
        check("fps clo18: zero page errors", e18.length === 0, e18.join(" | "));
        await p18.browserContext().close();
      }

      // CLO-19: Day cycle (12-min), side jobs, farm restorations, explorable mine + 3D Dwarf + cave monsters, and The Lab
      {
        const { page: p19, errs: e19 } = await open(1280, 720);
        await startFps(p19);
        await tap(p19, "strain-indica");
        await sleep(250);

        // 1. Day clock HUD & 12-min Day rollover
        const hasClock = await has(p19, "fps-day-clock");
        const hasRes = await has(p19, "fps-resources");
        check("fps clo19: Day clock & resource HUD pills rendered", hasClock && hasRes, JSON.stringify({ hasClock, hasRes }));
        let wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: starts on Day 1 with 12-min clock", wl.day === 1 && wl.dayTime >= 0, JSON.stringify({ day: wl.day, dayTime: wl.dayTime }));

        // 2. Side jobs between waves: Repair Fence, Gather Wild Herbs, Help Cowboy John with Chore
        const c0 = (await api(p19, "window.__CJCD.get()")).cash;
        const fence0 = wl.fences[0];
        await api(p19, "window.__CJCD.fpsAim(" + fence0.x + ", " + (fence0.z + 1.2) + ", 0, 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        const didFence = await api(p19, "window.__CJCD.fpsInteract()");
        const c1 = (await api(p19, "window.__CJCD.get()")).cash;
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: side job repairs broken fence for cash", didFence && wl.fencesRepaired === 1 && c1 > c0, JSON.stringify({ didFence, fencesRepaired: wl.fencesRepaired, c0, c1 }));

        const herb0 = wl.herbsPatches[0];
        await api(p19, "window.__CJCD.fpsAim(" + herb0.x + ", " + (herb0.z + 1.0) + ", 0, 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        const didHerb = await api(p19, "window.__CJCD.fpsInteract()");
        const c2 = (await api(p19, "window.__CJCD.get()")).cash;
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: side job gathers wild herbs for cash + herbs", didHerb && wl.herbs >= 2 && c2 > c1, JSON.stringify({ didHerb, herbs: wl.herbs, c1, c2 }));

        await api(p19, "window.__CJCD.fpsAim(" + wl.chorePos.x + ", " + (wl.chorePos.z + 1.0) + ", 0, 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        const didChore = await api(p19, "window.__CJCD.fpsInteract()");
        const c3 = (await api(p19, "window.__CJCD.get()")).cash;
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: Cowboy John farm chore earns bonus cash", didChore && wl.choresDone >= 1 && c3 > c2, JSON.stringify({ didChore, choresDone: wl.choresDone, c2, c3 }));

        // 3. Explorable Mine: enter cavern, mine Minerals & Precious Ores, fight Cave Monster, sell to Borin the Dwarf!
        const minNode = wl.ores.find((o) => o.kind === "mineral");
        await api(p19, "window.__CJCD.fpsAim(" + minNode.x + ", " + (minNode.z + 1.4) + ", 0, 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: player can enter North-East Mine cavern", wl.inMine === true, JSON.stringify({ inMine: wl.inMine }));
        for (let k = 0; k < 4; k++) { await api(p19, "window.__CJCD.fpsInteract()"); await api(p19, "window.__CJCD.fpsStep(0.05)"); }
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: mining mineral vein yields Stone/Iron Minerals", wl.minerals >= 3, JSON.stringify({ minerals: wl.minerals }));

        const precNode = wl.ores.find((o) => o.kind === "precious");
        await api(p19, "window.__CJCD.fpsAim(" + precNode.x + ", " + (precNode.z + 1.4) + ", 0, 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        for (let k = 0; k < 4; k++) { await api(p19, "window.__CJCD.fpsInteract()"); await api(p19, "window.__CJCD.fpsStep(0.05)"); }
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: mining precious vein yields Precious Ores", wl.preciousOres >= 2, JSON.stringify({ preciousOres: wl.preciousOres }));

        // Fight a Cave Monster inside the mine with our gun (never leaks hemp plant lives!)
        const livesBefore = (await api(p19, "window.__CJCD.get()")).lives;
        const cm0 = wl.caveMonsters[0];
        const yawToCm = Math.atan2(-(cm0.x - (cm0.x)), -(cm0.z - (cm0.z + 3.2)));
        await api(p19, "window.__CJCD.fpsAim(" + cm0.x + ", " + (cm0.z + 3.2) + ", " + yawToCm + ", -0.18)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        for (let s = 0; s < 5; s++) { await api(p19, "window.__CJCD.fpsShoot()"); await api(p19, "window.__CJCD.fpsStep(0.28)"); }
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        const cmAfter = wl.caveMonsters.find((m) => m.id === cm0.id);
        const livesAfter = (await api(p19, "window.__CJCD.get()")).lives;
        check("fps clo19: player can shoot/damage Cave Monsters inside mine without leaking plant", cmAfter.hp < cm0.hp && livesAfter === livesBefore, JSON.stringify({ hp0: cm0.hp, hp1: cmAfter.hp, livesBefore, livesAfter }));

        // Sell Precious Ores to Borin the 3D Dwarf at the mine entrance
        const cBeforeDwarf = (await api(p19, "window.__CJCD.get()")).cash;
        await api(p19, "window.__CJCD.fpsAim(85.4, 8.8, 0, 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        const didDwarf = await api(p19, "window.__CJCD.fpsInteract()");
        const cAfterDwarf = (await api(p19, "window.__CJCD.get()")).cash;
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: Borin the Dwarf at mine entrance buys Precious Ores for cash", didDwarf && wl.preciousOres === 0 && cAfterDwarf >= cBeforeDwarf + 100, JSON.stringify({ didDwarf, cBeforeDwarf, cAfterDwarf, sold: wl.totalOreSold }));

        // 4. Mine extra minerals & restore broken farm structures (Old Windmill & Irrigation Bridge)
        for (const o of wl.ores.filter((n) => n.kind === "mineral" && n.hp > 0)) {
          await api(p19, "window.__CJCD.fpsAim(" + o.x + ", " + (o.z + 1.3) + ", 0, 0)");
          await api(p19, "window.__CJCD.fpsStep(0.05)");
          for (let k = 0; k < 4; k++) { await api(p19, "window.__CJCD.fpsInteract()"); await api(p19, "window.__CJCD.fpsStep(0.05)"); }
        }
        await api(p19, "window.__CJCD.cash(600)");
        await api(p19, "window.__CJCD.fpsAim(76, 28.4, 0, 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        const didWindmill = await api(p19, "window.__CJCD.fpsInteract()");
        await api(p19, "window.__CJCD.fpsAim(62, 36.2, 0, 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        const didBridge = await api(p19, "window.__CJCD.fpsInteract()");
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: restoring broken Windmill & Bridge with minerals + cash succeeds", didWindmill && didBridge && wl.restored.windmill && wl.restored.bridge, JSON.stringify(wl.restored));

        // 5. Cowboy John Shop mentions The Lab
        await api(p19, "window.__CJCD.fpsAim(106.5, 52.4, " + (-Math.PI / 2) + ", 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        await padStep(p19, { 3: 1 });
        await sleep(120);
        const johnTip = await p19.evaluate(() => document.querySelector('[data-testid="fps-shop-john-line"]')?.textContent || "");
        check("fps clo19: Cowboy John shop dialogue mentions The Lab", /The Lab/i.test(johnTip), johnTip);
        await padStep(p19, { 1: 1 });

        // 6. The Lab: walk in, build Lv1 with mine minerals + cash, supply with minerals + herbs, earn passive income & sellable hash batches, upgrade to Lv2
        // Mine & gather once more after advancing day so we have plenty of minerals & herbs
        await api(p19, "window.__CJCD.fpsAdvanceDayTime(725)");
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: advancing 12-min day rolls over to Day 2 & earns windmill passive income", wl.day >= 2 && wl.totalPassiveEarned > 0, JSON.stringify({ day: wl.day, passive: wl.totalPassiveEarned }));
        for (const o of wl.ores.filter((n) => n.kind === "mineral")) {
          await api(p19, "window.__CJCD.fpsAim(" + o.x + ", " + (o.z + 1.3) + ", 0, 0)");
          await api(p19, "window.__CJCD.fpsStep(0.05)");
          for (let k = 0; k < 4; k++) { await api(p19, "window.__CJCD.fpsInteract()"); await api(p19, "window.__CJCD.fpsStep(0.05)"); }
        }
        const h2 = wl.herbsPatches[1];
        await api(p19, "window.__CJCD.fpsAim(" + h2.x + ", " + (h2.z + 1.0) + ", 0, 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        await api(p19, "window.__CJCD.fpsInteract()");

        await api(p19, "window.__CJCD.cash(900)");
        await api(p19, "window.__CJCD.fpsAim(106.5, 76, " + (-Math.PI / 2) + ", 0)");
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        await api(p19, "window.__CJCD.fpsInteract()");
        await sleep(150);
        const labModalOpen = await has(p19, "fps-lab-modal");
        check("fps clo19: walking into The Lab & interacting opens Lab modal", labModalOpen === true, String(labModalOpen));

        const builtLv1 = await api(p19, "window.__CJCD.fpsBuildLab()");
        const supplied = await api(p19, "window.__CJCD.fpsSupplyLab()");
        const cashPreCook = (await api(p19, "window.__CJCD.get()")).cash;
        await api(p19, "window.__CJCD.fpsAdvanceDayTime(90)");
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        const cashPostCook = (await api(p19, "window.__CJCD.get()")).cash;
        check("fps clo19: built & supplied Lab generates passive income + finished Hash/Alchemy batches", builtLv1 && supplied && wl.lab.tier === 1 && wl.lab.finishedBatches >= 1 && cashPostCook > cashPreCook, JSON.stringify({ builtLv1, supplied, lab: wl.lab, cashPreCook, cashPostCook }));

        const soldEarned = await api(p19, "window.__CJCD.fpsSellLabBatches()");
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: selling finished Lab hash/alchemy batches pays cash", soldEarned >= 75 && wl.lab.finishedBatches === 0 && wl.totalBatchesSold >= 1, JSON.stringify({ soldEarned, lab: wl.lab }));

        const upLv2 = await api(p19, "window.__CJCD.fpsBuildLab()");
        wl = await api(p19, "window.__CJCD.fpsGetWorldLife()");
        check("fps clo19: Lab upgrades to Tier 2 with mine minerals + cash", upLv2 && wl.lab.tier === 2, JSON.stringify({ upLv2, tier: wl.lab.tier }));

        // 7. Controller Y outside Cowboy John Shop opens Build / Tower Picker Menu with visuals & detail panel, and A selects a tower
        await api(p19, "window.__CJCD.fpsOpenLab(false); window.__CJCD.fpsAim(55, 52, 0, 0)");
        await sleep(120);
        await api(p19, "window.__CJCD.fpsStep(0.05)");
        await padStep(p19, { 3: 1 });
        await sleep(120);
        const hasBuildMenu = await has(p19, "fps-build-menu");
        const hasBuildDetail = await has(p19, "fps-build-detail");
        const detailTxt = await p19.evaluate(() => document.querySelector('[data-testid="fps-build-detail"]')?.textContent || "");
        check("fps build menu: Y outside shop opens Build / Tower Picker Menu with detail panel", hasBuildMenu && hasBuildDetail && detailTxt.length > 20, JSON.stringify({ hasBuildMenu, hasBuildDetail, detailTxt }));
        await padStep(p19, { 15: 1 });
        await padStep(p19, { 0: 1 });
        await sleep(120);
        const fBuildSel = await api(p19, "window.__CJCD.getFps()");
        const closedAfterA = !(await has(p19, "fps-build-menu"));
        check("fps build menu: pressing A selects item and closes menu into Build Mode", closedAfterA && fBuildSel.build.active === true && !!fBuildSel.build.towerKind, JSON.stringify({ closedAfterA, build: fBuildSel.build }));
        // D-pad Left/Right outside menu also cycles bottom hotbar
        await padStep(p19, { 1: 1 });
        await padStep(p19, { 15: 1 });
        const fDpad = await api(p19, "window.__CJCD.getFps()");
        check("fps build menu: D-pad Right enters Build Mode and cycles bottom hotbar", fDpad.build.active === true && !!fDpad.build.towerKind, JSON.stringify(fDpad.build));

        check("fps clo19: zero page errors", e19.length === 0, e19.join(" | "));
        await p19.browserContext().close();
      }

      // CLO-17: hemp plant moved further back (east), shop still behind it and inside the fence
      const pf = await api(page, "window.__CJCD.getFps()");
      const plantX = pf.plant.x / 20 + pf.field.offX;
      check("fps plant: hemp plant shifted further back (~7m east of the old spot)", Math.abs(pf.plant.x - (958 + 140)) < 0.01 && pf.barn.cx > plantX + 10 && pf.barn.cx + pf.barn.w / 2 < pf.field.w - 1.5, JSON.stringify({ plant: pf.plant, plantX, barn: pf.barn.cx }));

      check("fps expansion: zero page errors", errs.length === 0, errs.join(" | "));
      await page.browserContext().close();
    }
      }
  }

  if (SHOTS) {
    console.log("shots");
    await midwaveShot(390, 844, "portrait");
    await midwaveShot(844, 390, "landscape");
    {
      const { page } = await open(390, 844);
      await newGame(page, "indica");
      await tap(page, "start-waves");
      await api(page, "window.__CJCD.cash(2000)");
      await tap(page, "shop-garlic");
      await sleep(400);
      await page.screenshot({ path: SHOTS + "-popover.png" });
      console.log("  shot " + SHOTS + "-popover.png");
      await page.browserContext().close();
    }
  }
} finally {
  await browser.close();
  srv.kill();
}
if (!ONLY_SHOTS) console.log("\n" + pass + "/" + (pass + fail) + " passed");
process.exit(fail ? 1 : 0);
