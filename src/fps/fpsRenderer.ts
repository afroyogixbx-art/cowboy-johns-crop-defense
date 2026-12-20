import * as THREE from "three";
import { EYE_HEIGHT, FIELD_D, FIELD_W, FPS_OFF_X, FPS_OFF_Z, FPS_PEST_SCALE, getEnemy3DHeight, PLANT_3D, simToFpsX, simToFpsZ, WORLD_SCALE } from "./fpsEngine";
import type { FpsSimEnemy, FpsSimTower, FpsState } from "./fpsEngine";

export type DrawEnemySpriteFn = (
  c: CanvasRenderingContext2D,
  kind: string,
  t: number,
  hurt: boolean,
) => void;

export interface FpsRenderInput {
  fps: FpsState;
  enemies: FpsSimEnemy[];
  towers: FpsSimTower[];
  crops: { id: number; kind: string; x: number; y: number }[];
  shots: { id: number; x: number; y: number; color: string; r: number }[];
  strain: string | null;
  mut: string | null;
  lives: number;
  maxLives: number;
  time: number;
  towerColors: Record<string, string>;
  towerRanges: Record<number, number>;
}

const SPRITE_FRAMES = 4;

interface EnemyVisual {
  group: THREE.Group;
  sprite: THREE.Sprite;
  shadow: THREE.Mesh;
  hpBg: THREE.Mesh;
  hpFill: THREE.Mesh;
  kind: string;
}

/** Draw a damage number into a canvas texture. */
function makeDamageTexture(text: string, crit: boolean, kill: boolean): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 128;
  const ctx = cv.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 256, 128);
    ctx.font = "900 84px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 14;
    ctx.strokeStyle = "rgba(20,4,2,0.95)";
    const label = crit ? text + "!" : text;
    ctx.strokeText(label, 128, 66);
    ctx.fillStyle = crit ? "#ffd23a" : kill ? "#ff6a4a" : "#fff4e0";
    ctx.fillText(label, 128, 66);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * First-person only post-process of a pest billboard (the shared 2D drawing code is untouched):
 * darker, desaturated, sickly tones, harsher contrast, a dark jagged outline with spikes,
 * and glowing red eyes, so the bugs read as monsters rather than cartoons.
 */
function monsterizePestTexture(cv: HTMLCanvasElement, isHurt: boolean): void {
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  const w = cv.width, h = cv.height;
  const src = ctx.getImageData(0, 0, w, h);
  const s = src.data;
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alpha[i] = s[i * 4 + 3];
  const out = ctx.createImageData(w, h);
  const o = out.data;
  const R = 3;
  // Dark outline + spikes around the silhouette
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (alpha[i] > 40) continue;
      let near = 0;
      for (let dy = -R; dy <= R && !near; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          if (alpha[yy * w + xx] > 90 && dx * dx + dy * dy <= R * R) { near = 1; break; }
        }
      }
      if (!near) continue;
      const spike = ((x * 7 + y * 13) % 11 === 0) ? 1 : 0;
      if (spike) {
        // extend a thin spike outward by checking a farther ring
        let far = false;
        for (let dy = -R - 3; dy <= R + 3 && !far; dy++) for (let dx = -R - 3; dx <= R + 3; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          if (alpha[yy * w + xx] > 90 && ((x * 3 + y) % 5 === 0)) { far = true; break; }
        }
        if (!far) continue;
      }
      o[i * 4] = 14; o[i * 4 + 1] = 8; o[i * 4 + 2] = 8; o[i * 4 + 3] = 235;
    }
  }
  // Body recolor
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (alpha[i] <= 40) continue;
      let r = s[i * 4], g = s[i * 4 + 1], b = s[i * 4 + 2];
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      // desaturate
      r = lum + (r - lum) * 0.55; g = lum + (g - lum) * 0.55; b = lum + (b - lum) * 0.55;
      // harsher contrast and darken
      const c = (v: number): number => Math.max(0, Math.min(255, (v - 128) * 1.35 + 128)) * 0.62;
      r = c(r); g = c(g); b = c(b);
      // sickly tint: push toward dark olive / bruised purple
      r = r * 0.95 + 10; g = g * 0.9 + 8; b = b * 0.8 + 12;
      // bright cartoon highlights (eyes / whites) become glowing red
      const bright = lum > 205 && Math.abs(s[i * 4] - s[i * 4 + 1]) < 50 && Math.abs(s[i * 4 + 1] - s[i * 4 + 2]) < 50;
      if (bright) { r = 235; g = 30 + lum * 0.05; b = 18; }
      if (isHurt) { r = Math.min(255, r + 40); }
      o[i * 4] = r; o[i * 4 + 1] = g; o[i * 4 + 2] = b; o[i * 4 + 3] = alpha[i];
    }
  }
  ctx.putImageData(out, 0, 0);
}

export class FpsWorldRenderer {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private gunGroup: THREE.Group;
  private muzzleMesh: THREE.Mesh;
  private scopeMesh: THREE.Mesh;
  private barrelMesh: THREE.Mesh;
  private plantGroup: THREE.Group;
  private mutGroup: THREE.Group;
  private previewGroup: THREE.Group;
  private previewRing: THREE.Mesh;
  private previewPillar: THREE.Mesh;
  private lookRing: THREE.Mesh;

  private enemyTexNormal = new Map<string, THREE.CanvasTexture[]>();
  private enemyTexHurt = new Map<string, THREE.CanvasTexture>();
  private enemyVisuals = new Map<number, EnemyVisual>();
  private towerVisuals = new Map<number, THREE.Group>();
  private cropVisuals = new Map<number, THREE.Group>();
  private tracerGroup: THREE.Group;
  private shotGroup: THREE.Group;
  private fxGroup: THREE.Group;
  private dmgSprites: THREE.Sprite[] = [];

  private drawEnemySprite: DrawEnemySpriteFn;
  private webglOk = false;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, drawEnemySprite: DrawEnemySpriteFn) {
    this.canvas = canvas;
    this.drawEnemySprite = drawEnemySprite;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#8ec5eb");
    this.scene.fog = new THREE.Fog("#b8d9c8", 60, 165);

    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 240);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);

    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.webglOk = true;
    } catch {
      this.renderer = null;
      this.webglOk = false;
    }

    // Lights
    const hemi = new THREE.HemisphereLight("#e8f4ff", "#4a6b30", 0.95);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight("#fff3d4", 1.15);
    sun.position.set(22, 34, 14);
    this.scene.add(sun);

    this.buildFarmEnvironment();

    // Hemp plant + mutation sprout
    this.plantGroup = this.buildHempPlant(1.0, "#4ea836");
    this.plantGroup.position.set(PLANT_3D.x, 0, PLANT_3D.z);
    this.scene.add(this.plantGroup);

    this.mutGroup = this.buildHempPlant(0.62, "#c89038");
    this.mutGroup.position.set(PLANT_3D.x - 1.35, 0, PLANT_3D.z + 1.45);
    this.mutGroup.visible = false;
    this.scene.add(this.mutGroup);

    // Build preview indicator
    this.previewGroup = new THREE.Group();
    const pRingGeo = new THREE.RingGeometry(0.65, 0.95, 24);
    pRingGeo.rotateX(-Math.PI / 2);
    this.previewRing = new THREE.Mesh(pRingGeo, new THREE.MeshBasicMaterial({ color: "#52e068", side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    this.previewRing.position.y = 0.06;
    this.previewGroup.add(this.previewRing);

    this.previewPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.55, 1.1, 12),
      new THREE.MeshLambertMaterial({ color: "#52e068", transparent: true, opacity: 0.45 }),
    );
    this.previewPillar.position.y = 0.55;
    this.previewGroup.add(this.previewPillar);
    this.previewGroup.visible = false;
    this.scene.add(this.previewGroup);

    // Looked-at tower highlight ring
    const lGeo = new THREE.RingGeometry(0.85, 1.1, 24);
    lGeo.rotateX(-Math.PI / 2);
    this.lookRing = new THREE.Mesh(lGeo, new THREE.MeshBasicMaterial({ color: "#ffe066", side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
    this.lookRing.position.y = 0.08;
    this.lookRing.visible = false;
    this.scene.add(this.lookRing);

    this.tracerGroup = new THREE.Group();
    this.scene.add(this.tracerGroup);

    this.shotGroup = new THREE.Group();
    this.scene.add(this.shotGroup);

    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);

    // First-person rifle viewmodel attached to camera
    const gunBuilt = this.buildGunViewmodel();
    this.gunGroup = gunBuilt.group;
    this.muzzleMesh = gunBuilt.muzzle;
    this.scopeMesh = gunBuilt.scope;
    this.barrelMesh = gunBuilt.barrel;
    this.camera.add(this.gunGroup);
  }

  isWebglOk(): boolean {
    return this.webglOk;
  }

  resize(width: number, height: number): void {
    if (!this.renderer || width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private buildFarmEnvironment(): void {
    // Ground texture with grass & dirt track
    const texCanvas = document.createElement("canvas");
    texCanvas.width = 512;
    texCanvas.height = 512;
    const ctx = texCanvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#56963a";
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2400; i++) {
        const x = ((i * 73) % 512);
        const y = ((i * 137) % 512);
        ctx.fillStyle = i % 3 === 0 ? "rgba(116,176,66,0.28)" : "rgba(54,104,34,0.25)";
        ctx.fillRect(x, y, 4, 4);
      }
      // Subtle dirt road accent
      ctx.strokeStyle = "#b89058";
      ctx.lineWidth = 28;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(0, 160);
      ctx.quadraticCurveTo(260, 160, 290, 260);
      ctx.quadraticCurveTo(100, 360, 85, 440);
      ctx.quadraticCurveTo(340, 480, 488, 262);
      ctx.stroke();
    }
    const groundTex = new THREE.CanvasTexture(texCanvas);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    groundTex.wrapS = THREE.RepeatWrapping;
    groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set((FIELD_W + 44) / 74, (FIELD_D + 44) / 64);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_W + 44, FIELD_D + 44),
      new THREE.MeshLambertMaterial({ map: groundTex }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(FIELD_W / 2, 0, FIELD_D / 2);
    this.scene.add(ground);

    // Distant rolling hills horizon ring
    const hillMat = new THREE.MeshLambertMaterial({ color: "#4e7c3e" });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(14 + (i % 3) * 5, 12, 8), hillMat);
      hill.scale.set(1.6, 0.35, 1.2);
      hill.position.set(FIELD_W / 2 + Math.cos(ang) * (FIELD_W / 2 + 27), -1.5, FIELD_D / 2 + Math.sin(ang) * (FIELD_D / 2 + 26));
      this.scene.add(hill);
    }

    // Wooden fence around South Field
    const postMat = new THREE.MeshLambertMaterial({ color: "#7d5530" });
    const railMat = new THREE.MeshLambertMaterial({ color: "#96693c" });
    const postGeo = new THREE.BoxGeometry(0.22, 1.25, 0.22);
    for (let x = 1; x <= FIELD_W - 1; x += 3.5) {
      for (const z of [1.0, FIELD_D - 1.0]) {
        const p = new THREE.Mesh(postGeo, postMat);
        p.position.set(x, 0.62, z);
        this.scene.add(p);
      }
    }
    for (let z = 1; z <= FIELD_D - 1; z += 3.5) {
      for (const x of [1.0, FIELD_W - 1.0]) {
        const p = new THREE.Mesh(postGeo, postMat);
        p.position.set(x, 0.62, z);
        this.scene.add(p);
      }
    }
    for (const ry of [0.45, 0.92]) {
      const nRail = new THREE.Mesh(new THREE.BoxGeometry(FIELD_W - 2, 0.1, 0.1), railMat);
      nRail.position.set(FIELD_W / 2, ry, 1.0);
      this.scene.add(nRail);
      const sRail = nRail.clone();
      sRail.position.z = FIELD_D - 1.0;
      this.scene.add(sRail);
      const wRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, FIELD_D - 2), railMat);
      wRail.position.set(1.0, ry, FIELD_D / 2);
      this.scene.add(wRail);
      const eRail = wRail.clone();
      eRail.position.x = FIELD_W - 1.0;
      this.scene.add(eRail);
    }

    // Classic Red Barn at BARN (x: 36..46.5, z: 0.9..8.4)
    const barn = new THREE.Group();
    const barnBody = new THREE.Mesh(new THREE.BoxGeometry(9.6, 5.2, 6.8), new THREE.MeshLambertMaterial({ color: "#9e2c22" }));
    barnBody.position.y = 2.6;
    barn.add(barnBody);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.3, 3.0, 4), new THREE.MeshLambertMaterial({ color: "#5c4a3a" }));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.1, 1, 0.85);
    roof.position.y = 6.7;
    barn.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, 0.15), new THREE.MeshLambertMaterial({ color: "#f0e4cc" }));
    door.position.set(0, 1.6, 3.45);
    barn.add(door);
    barn.position.set(41.2 + FPS_OFF_X, 0, 4.8 + FPS_OFF_Z);
    this.scene.add(barn);

    // Farm Pond at POND (x: 3.9, z: 20.9)
    const bank = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.6, 0.08, 24), new THREE.MeshLambertMaterial({ color: "#bfa06a" }));
    bank.position.set(3.9 + FPS_OFF_X, 0.02, 20.9 + FPS_OFF_Z);
    this.scene.add(bank);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.05, 0.1, 24), new THREE.MeshLambertMaterial({ color: "#3b88b5" }));
    water.position.set(3.9 + FPS_OFF_X, 0.05, 20.9 + FPS_OFF_Z);
    this.scene.add(water);

    // Scattered golden hay bales
    const hayMat = new THREE.MeshLambertMaterial({ color: "#d8b04c" });
    const haySpots: [number, number][] = ([[31, 7], [33, 6.5], [44, 32], [18, 35], [14, 7]] as [number, number][])
      .map(([hx, hz]) => [hx + FPS_OFF_X, hz + FPS_OFF_Z] as [number, number])
      .concat([[8, 10], [82, 12], [10, 62], [80, 62], [45, 66], [84, 36]]);
    for (const [hx, hz] of haySpots) {
      const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.25, 12), hayMat);
      bale.rotation.z = Math.PI / 2;
      bale.position.set(hx, 0.7, hz);
      this.scene.add(bale);
    }

    // Plant defense perimeter ring on ground
    const plantAura = new THREE.Mesh(
      new THREE.RingGeometry(2.4, 2.75, 32),
      new THREE.MeshBasicMaterial({ color: "#7ce068", side: THREE.DoubleSide, transparent: true, opacity: 0.45 }),
    );
    plantAura.rotation.x = -Math.PI / 2;
    plantAura.position.set(PLANT_3D.x, 0.05, PLANT_3D.z);
    this.scene.add(plantAura);
  }

  private buildHempPlant(scale: number, leafHex: string): THREE.Group {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.1 * scale, 0.82 * scale, 1.0 * scale, 14), new THREE.MeshLambertMaterial({ color: "#b85b35" }));
    pot.position.y = 0.5 * scale;
    g.add(pot);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(1.02 * scale, 1.02 * scale, 0.12 * scale, 14), new THREE.MeshLambertMaterial({ color: "#4a321e" }));
    soil.position.y = 0.98 * scale;
    g.add(soil);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.18 * scale, 3.2 * scale, 8), new THREE.MeshLambertMaterial({ color: "#3d7a28" }));
    stem.position.y = 2.45 * scale;
    g.add(stem);

    const leafMat = new THREE.MeshLambertMaterial({ color: leafHex });
    const budMat = new THREE.MeshLambertMaterial({ color: "#7fd455" });
    for (let tier = 0; tier < 4; tier++) {
      const y = (1.65 + tier * 0.68) * scale;
      const r = (1.25 - tier * 0.22) * scale;
      const count = 6;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + tier * 0.45;
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.28 * scale, r * 1.4, 5), leafMat);
        leaf.rotation.z = -Math.PI / 2.4;
        leaf.rotation.y = a;
        leaf.position.set(Math.cos(a) * r * 0.55, y, Math.sin(a) * r * 0.55);
        g.add(leaf);
      }
    }
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 * scale, 0), budMat);
    crown.position.y = 4.1 * scale;
    g.add(crown);
    return g;
  }

  private buildGunViewmodel(): { group: THREE.Group; muzzle: THREE.Mesh; scope: THREE.Mesh; barrel: THREE.Mesh } {
    const g = new THREE.Group();
    g.position.set(0.32, -0.28, -0.55);

    const woodMat = new THREE.MeshLambertMaterial({ color: "#7c4724" });
    const brassMat = new THREE.MeshLambertMaterial({ color: "#d4a438" });
    const steelMat = new THREE.MeshLambertMaterial({ color: "#384048" });

    // Stock
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.34), woodMat);
    stock.position.set(0, -0.04, 0.22);
    g.add(stock);

    // Brass receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.10, 0.22), brassMat);
    receiver.position.set(0, 0, 0);
    g.add(receiver);

    // Forend wood
    const forend = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.28), woodMat);
    forend.position.set(0, -0.02, -0.24);
    g.add(forend);

    // Barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.62, 10), steelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.025, -0.34);
    g.add(barrel);

    // Optional UV scope (visible when scope >= 1)
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.22, 10), new THREE.MeshLambertMaterial({ color: "#6a48b8" }));
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.082, -0.04);
    scope.visible = false;
    g.add(scope);

    // Muzzle flash burst
    const muzzle = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: "#fff090", transparent: true, opacity: 0.92 }),
    );
    muzzle.position.set(0, 0.025, -0.68);
    muzzle.visible = false;
    g.add(muzzle);

    return { group: g, muzzle, scope, barrel };
  }

  private getEnemyTextures(kind: string): { frames: THREE.CanvasTexture[]; hurt: THREE.CanvasTexture } {
    let frames = this.enemyTexNormal.get(kind);
    let hurt = this.enemyTexHurt.get(kind);
    if (frames && hurt) return { frames, hurt };

    const makeTex = (t: number, isHurt: boolean): THREE.CanvasTexture => {
      const cv = document.createElement("canvas");
      cv.width = 128;
      cv.height = 128;
      const ctx = cv.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, 128, 128);
        ctx.save();
        ctx.translate(64, 64);
        // Scale up crisp 2D pest sprite (which draws around +/-22..30px) to fill 128x128 billboard
        const sc = kind === "king" || kind === "joe" ? 1.85 : kind === "queen" ? 2.1 : 2.55;
        ctx.scale(sc, sc);
        this.drawEnemySprite(ctx, kind, t, isHurt);
        ctx.restore();
        // First-person only: turn the cartoon pest into a larger, darker, monster-like creature.
        monsterizePestTexture(cv, isHurt);
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    frames = [];
    for (let i = 0; i < SPRITE_FRAMES; i++) {
      frames.push(makeTex((i / SPRITE_FRAMES) * 0.8, false));
    }
    hurt = makeTex(0, true);
    this.enemyTexNormal.set(kind, frames);
    this.enemyTexHurt.set(kind, hurt);
    return { frames, hurt };
  }

  private buildTowerMesh(kind: string, colorHex: string): THREE.Group {
    const g = new THREE.Group();
    const col = new THREE.Color(colorHex || "#c47a2c");
    const baseMat = new THREE.MeshLambertMaterial({ color: "#6d553a" });
    const mainMat = new THREE.MeshLambertMaterial({ color: col });

    if (kind === "sticky") {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.0, 0.1, 16), mainMat);
      pad.position.y = 0.05;
      g.add(pad);
      return g;
    }

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.78, 0.35, 12), baseMat);
    base.position.y = 0.175;
    g.add(base);

    if (kind === "martin" || kind === "hummingbird" || kind === "uv") {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.2, 8), baseMat);
      pole.position.y = 1.2;
      g.add(pole);
      const top = new THREE.Mesh(
        kind === "uv" ? new THREE.OctahedronGeometry(0.42, 0) : new THREE.BoxGeometry(0.75, 0.65, 0.75),
        kind === "uv" ? new THREE.MeshBasicMaterial({ color: "#c088ff" }) : mainMat,
      );
      top.position.y = 2.4;
      g.add(top);
    } else if (kind === "scarecrow") {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 1.5, 8), mainMat);
      body.position.y = 1.05;
      g.add(body);
      const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.65, 0.35, 12), new THREE.MeshLambertMaterial({ color: "#6b4220" }));
      hat.position.y = 1.95;
      g.add(hat);
    } else {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 1.05, 10), mainMat);
      body.position.y = 0.85;
      g.add(body);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), mainMat);
      cap.position.y = 1.38;
      g.add(cap);
    }
    return g;
  }

  private buildCropMesh(kind: string): THREE.Group {
    const g = new THREE.Group();
    const col = kind === "sativaCrop" ? "#f0c830" : kind === "indicaCrop" ? "#9d7ce0" : kind === "ruderalCrop" ? "#c8683a" : "#4eb850";
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), new THREE.MeshLambertMaterial({ color: col }));
    bush.position.y = 0.45;
    g.add(bush);
    return g;
  }

  render(inp: FpsRenderInput): void {
    if (!this.renderer) return;
    const p = inp.fps.player;

    // Camera transform + walk bob
    const bobY = Math.sin(p.bob) * 0.045 * Math.min(1, Math.hypot(p.vx, p.vz) / 6);
    this.camera.position.set(p.x, EYE_HEIGHT + bobY, p.z);
    this.camera.rotation.y = p.yaw;
    this.camera.rotation.x = p.pitch;
    this.camera.fov = p.aiming ? 54 : 70;
    this.camera.updateProjectionMatrix();

    // Gun viewmodel animation & visual upgrades
    this.gunGroup.position.set(
      (p.aiming ? 0.14 : 0.32) + Math.cos(p.bob * 0.5) * 0.008,
      (p.aiming ? -0.22 : -0.28) + Math.abs(Math.sin(p.bob * 0.5)) * 0.008,
      -0.55 + p.recoil * 0.09,
    );
    this.gunGroup.rotation.x = p.recoil * 0.16;
    this.muzzleMesh.visible = p.muzzleT > 0;
    this.muzzleMesh.rotation.z = inp.time * 40;
    this.scopeMesh.visible = inp.fps.gun.scope >= 1;
    const bScale = 1 + inp.fps.gun.damage * 0.06;
    this.barrelMesh.scale.set(bScale, 1, bScale);

    // Plant sway & mutation visibility
    this.plantGroup.rotation.z = Math.sin(inp.time * 1.4) * 0.03;
    this.mutGroup.visible = !!inp.mut;
    if (inp.mut) this.mutGroup.rotation.z = Math.sin(inp.time * 1.7 + 1) * 0.04;

    // Sync Enemies (exact drawEnemySprite billboards!)
    const aliveIds = new Set<number>();
    const frameIdx = Math.floor(inp.time * 6) % SPRITE_FRAMES;
    for (const e of inp.enemies) {
      if (e.hp <= 0) continue;
      aliveIds.add(e.id);
      let vis = this.enemyVisuals.get(e.id);
      const texSet = this.getEnemyTextures(e.kind);
      if (!vis) {
        const group = new THREE.Group();
        const mat = new THREE.SpriteMaterial({ map: texSet.frames[0], transparent: true, alphaTest: 0.08 });
        const sprite = new THREE.Sprite(mat);
        const sz = (e.kind === "king" || e.kind === "joe" ? 2.8 : e.kind === "queen" ? 2.1 : Math.max(1.05, (e.r / WORLD_SCALE) * 2.5)) * FPS_PEST_SCALE;
        sprite.scale.set(sz, sz, 1);
        group.add(sprite);

        const shadow = new THREE.Mesh(
          new THREE.CircleGeometry(sz * 0.36, 12),
          new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.32 }),
        );
        shadow.rotation.x = -Math.PI / 2;
        (shadow.material as THREE.MeshBasicMaterial).opacity = 0.5;
        shadow.position.y = 0.04;
        group.add(shadow);

        const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(sz * 0.65, 0.12), new THREE.MeshBasicMaterial({ color: "#221810", side: THREE.DoubleSide }));
        const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(sz * 0.62, 0.08), new THREE.MeshBasicMaterial({ color: "#5ce060", side: THREE.DoubleSide }));
        group.add(hpBg);
        group.add(hpFill);

        this.scene.add(group);
        vis = { group, sprite, shadow, hpBg, hpFill, kind: e.kind };
        this.enemyVisuals.set(e.id, vis);
      }

      const meta = inp.fps.enemyMeta.get(e.id);
      const ex = simToFpsX(e.x);
      const ez = simToFpsZ(e.y);
      const ey = getEnemy3DHeight(e, meta, inp.time);
      vis.group.position.set(ex, 0, ez);
      vis.sprite.position.y = ey;

      const smat = vis.sprite.material as THREE.SpriteMaterial;
      smat.map = e.hitT > 0 ? texSet.hurt : texSet.frames[(frameIdx + (e.id % SPRITE_FRAMES)) % SPRITE_FRAMES];
      smat.opacity = e.camo && inp.fps.gun.scope < 1 ? 0.38 : 1.0;

      // No health bars on creatures in first-person mode: hits show damage numbers instead.
      const showHp = false;
      vis.hpBg.visible = false;
      vis.hpFill.visible = false;
      if (showHp) {
        const hpY = ey + vis.sprite.scale.y * 0.56;
        vis.hpBg.position.set(0, hpY, 0);
        vis.hpBg.lookAt(this.camera.position);
        const pct = Math.max(0.02, e.hp / Math.max(1, e.max));
        vis.hpFill.scale.x = pct;
        vis.hpFill.position.set(0, hpY, 0);
        vis.hpFill.lookAt(this.camera.position);
        (vis.hpFill.material as THREE.MeshBasicMaterial).color.set(pct > 0.5 ? "#5ce060" : pct > 0.25 ? "#f0b840" : "#e84838");
      }
    }
    for (const [id, vis] of this.enemyVisuals) {
      if (!aliveIds.has(id)) {
        this.scene.remove(vis.group);
        this.enemyVisuals.delete(id);
      }
    }

    // Sync Towers
    const towerIds = new Set<number>();
    for (const tw of inp.towers) {
      towerIds.add(tw.id);
      let mesh = this.towerVisuals.get(tw.id);
      if (!mesh) {
        mesh = this.buildTowerMesh(tw.kind, inp.towerColors[tw.kind] ?? "#c47a2c");
        this.scene.add(mesh);
        this.towerVisuals.set(tw.id, mesh);
      }
      mesh.position.set(simToFpsX(tw.x), 0, simToFpsZ(tw.y));
      const tierScale = 1 + (tw.a + tw.b) * 0.04;
      mesh.scale.set(tierScale, tierScale, tierScale);
    }
    for (const [id, mesh] of this.towerVisuals) {
      if (!towerIds.has(id)) {
        this.scene.remove(mesh);
        this.towerVisuals.delete(id);
      }
    }

    // Looked-at tower highlight
    if (inp.fps.build.lookedTowerId !== null) {
      const ltw = inp.towers.find((t) => t.id === inp.fps.build.lookedTowerId);
      if (ltw) {
        this.lookRing.visible = true;
        this.lookRing.position.set(simToFpsX(ltw.x), 0.08, simToFpsZ(ltw.y));
      } else {
        this.lookRing.visible = false;
      }
    } else {
      this.lookRing.visible = false;
    }

    // Build preview indicator
    if (inp.fps.build.active && inp.fps.build.towerKind) {
      this.previewGroup.visible = true;
      this.previewGroup.position.set(simToFpsX(inp.fps.build.previewX), 0, simToFpsZ(inp.fps.build.previewY));
      const c = inp.fps.build.valid ? "#52e068" : "#e84838";
      (this.previewRing.material as THREE.MeshBasicMaterial).color.set(c);
      (this.previewPillar.material as THREE.MeshLambertMaterial).color.set(c);
    } else {
      this.previewGroup.visible = false;
    }

    // Sync Crops
    const cropIds = new Set<number>();
    for (const cr of inp.crops) {
      cropIds.add(cr.id);
      let mesh = this.cropVisuals.get(cr.id);
      if (!mesh) {
        mesh = this.buildCropMesh(cr.kind);
        mesh.position.set(simToFpsX(cr.x), 0, simToFpsZ(cr.y));
        this.scene.add(mesh);
        this.cropVisuals.set(cr.id, mesh);
      }
    }
    for (const [id, mesh] of this.cropVisuals) {
      if (!cropIds.has(id)) {
        this.scene.remove(mesh);
        this.cropVisuals.delete(id);
      }
    }

    // Gun tracers
    while (this.tracerGroup.children.length > 0) {
      const ch = this.tracerGroup.children.pop() as THREE.Line;
      ch.geometry.dispose();
    }
    for (const tr of inp.fps.tracers) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(tr.x0, tr.y0, tr.z0),
        new THREE.Vector3(tr.x1, tr.y1, tr.z1),
      ]);
      const mat = new THREE.LineBasicMaterial({ color: tr.color, transparent: true, opacity: Math.max(0.15, 1 - tr.t / tr.max) });
      this.tracerGroup.add(new THREE.Line(geo, mat));
    }

    // Tower projectiles as bright 3D bolts
    while (this.shotGroup.children.length > 0) {
      const ch = this.shotGroup.children.pop() as THREE.Mesh;
      ch.geometry.dispose();
    }
    for (const sh of inp.shots.slice(0, 40)) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.14, sh.r / WORLD_SCALE), 6, 6),
        new THREE.MeshBasicMaterial({ color: sh.color || "#ffe080" }),
      );
      dot.position.set(simToFpsX(sh.x), 1.05, simToFpsZ(sh.y));
      this.shotGroup.add(dot);
    }

    this.syncHitEffects(inp);

    this.renderer.render(this.scene, this.camera);
  }

  /** Damage numbers and little red hit particles from the player's gun. */
  private syncHitEffects(inp: FpsRenderInput): void {
    while (this.fxGroup.children.length > 0) {
      const ch = this.fxGroup.children.pop() as THREE.Mesh;
      ch.geometry?.dispose();
      const m = ch.material as THREE.Material | undefined;
      m?.dispose();
    }
    for (const q of inp.fps.particles) {
      const k = Math.max(0, 1 - q.t / q.max);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(q.size * (0.6 + 0.4 * k), 5, 4),
        new THREE.MeshBasicMaterial({ color: k > 0.55 ? "#ff2a1a" : "#b3120c", transparent: true, opacity: 0.35 + 0.65 * k, depthWrite: false, depthTest: false }),
      );
      mesh.position.set(q.x, Math.max(0.03, q.y), q.z);
      mesh.renderOrder = 15;
      this.fxGroup.add(mesh);
    }
    const nums = inp.fps.damageNumbers;
    while (this.dmgSprites.length < nums.length) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
      sp.renderOrder = 20;
      this.scene.add(sp);
      this.dmgSprites.push(sp);
    }
    for (let i = 0; i < this.dmgSprites.length; i++) {
      const sp = this.dmgSprites[i];
      if (i >= nums.length) { sp.visible = false; continue; }
      const d = nums[i];
      const mat = sp.material as THREE.SpriteMaterial;
      const key = d.text + (d.crit ? "!" : "") + (d.kill ? "k" : "");
      if (mat.userData.key !== key || !mat.map) {
        if (mat.map) mat.map.dispose();
        mat.map = makeDamageTexture(d.text, d.crit, d.kill);
        mat.userData.key = key;
        mat.needsUpdate = true;
      }
      const k = d.t / d.max;
      mat.opacity = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
      const distCam = Math.hypot(d.x - this.camera.position.x, d.y - this.camera.position.y, d.z - this.camera.position.z);
      const distScale = Math.max(1, Math.min(3.2, distCam / 7));
      const base = (d.crit ? 1.25 : 0.95) * distScale;
      const pop = d.t < 0.12 ? 0.7 + 0.3 * (d.t / 0.12) + 0.25 * Math.sin((d.t / 0.12) * Math.PI) : 1;
      sp.scale.set(base * 2 * pop, base * pop, 1);
      sp.position.set(d.x + d.drift * k, d.y, d.z);
      sp.visible = true;
    }
  }

  dispose(): void {
    for (const list of this.enemyTexNormal.values()) for (const tx of list) tx.dispose();
    for (const tx of this.enemyTexHurt.values()) tx.dispose();
    this.enemyTexNormal.clear();
    this.enemyTexHurt.clear();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
