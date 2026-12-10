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
const browser = await (async () => { await waitPort(PORT, 20000); return puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox", "--disable-gpu"] }); })();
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
  if (!ONLY_SHOTS) {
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
  if (SHOTS) {
    console.log("shots");
    await midwaveShot(390, 844, "portrait");
    await midwaveShot(844, 390, "landscape");
  }
} finally {
  await browser.close();
  srv.kill();
}
if (!ONLY_SHOTS) console.log("\n" + pass + "/" + (pass + fail) + " passed");
process.exit(fail ? 1 : 0);
