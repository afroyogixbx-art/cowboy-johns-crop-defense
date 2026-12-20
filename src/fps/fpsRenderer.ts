import * as THREE from "three";
import { EYE_HEIGHT, FIELD_D, FIELD_W, FPS_OFF_X, FPS_OFF_Z, getEnemy3DHeight, PLANT_3D, simToFpsX, simToFpsZ, WORLD_SCALE } from "./fpsEngine";
import { animatePestModel, buildPestModel, disposePestModel } from "./fpsPestModels";
import type { PestModelRig } from "./fpsPestModels";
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

interface EnemyVisual {
  group: THREE.Group;
  rig: PestModelRig;
  shadow: THREE.Mesh;
  kind: string;
  prevX: number;
  prevZ: number;
  heading: number;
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

  private enemyVisuals = new Map<number, EnemyVisual>();
  private towerVisuals = new Map<number, THREE.Group>();
  private cropVisuals = new Map<number, THREE.Group>();
  private tracerGroup: THREE.Group;
  private shotGroup: THREE.Group;
  private fxGroup: THREE.Group;
  private dmgSprites: THREE.Sprite[] = [];

  private webglOk = false;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, _drawEnemySprite: DrawEnemySpriteFn) {
    this.canvas = canvas;
    void _drawEnemySprite;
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
    const sun = new THREE.DirectionalLight("#fff3d4", 1.25);
    sun.position.set(22, 34, 14);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight("#90b4d8", 0.52);
    rim.position.set(-24, 16, -20);
    this.scene.add(rim);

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

    // Sync Enemies (animated 3D procedural pest models; no health bars in first-person)
    const aliveIds = new Set<number>();
    for (const e of inp.enemies) {
      if (e.hp <= 0) continue;
      aliveIds.add(e.id);
      const ex = simToFpsX(e.x);
      const ez = simToFpsZ(e.y);
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        const group = new THREE.Group();
        const rig = buildPestModel(e.kind, e.flying);
        group.add(rig.root);

        const shadowR = Math.max(0.24, rig.scale * 0.44);
        const shadow = new THREE.Mesh(
          new THREE.CircleGeometry(shadowR, 14),
          new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: e.flying || e.kind === "king" ? 0.34 : 0.48 }),
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.04;
        group.add(shadow);

        const initHeading = Math.atan2(PLANT_3D.x - ex, PLANT_3D.z - ez);
        group.rotation.y = initHeading;
        this.scene.add(group);
        vis = { group, rig, shadow, kind: e.kind, prevX: ex, prevZ: ez, heading: initHeading };
        this.enemyVisuals.set(e.id, vis);
      }

      const meta = inp.fps.enemyMeta.get(e.id);
      const ey = getEnemy3DHeight(e, meta, inp.time);
      const dx = ex - vis.prevX;
      const dz = ez - vis.prevZ;
      if (dx * dx + dz * dz > 1e-6) {
        const targetHeading = Math.atan2(dx, dz);
        const diff = ((targetHeading - vis.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        vis.heading += diff * 0.32;
        vis.prevX = ex;
        vis.prevZ = ez;
      }

      vis.group.position.set(ex, 0, ez);
      vis.group.rotation.y = vis.heading;
      vis.rig.root.position.y = vis.rig.flying ? ey : 0;

      animatePestModel(vis.rig, inp.time, e.id, {
        hurt: e.hitT > 0,
        camoHidden: e.camo && inp.fps.gun.scope < 1,
        moving: e.stun <= 0,
        slowFactor: 1 - Math.min(0.65, e.slow || 0),
      });
    }
    for (const [id, vis] of this.enemyVisuals) {
      if (!aliveIds.has(id)) {
        this.scene.remove(vis.group);
        disposePestModel(vis.rig);
        vis.shadow.geometry.dispose();
        (vis.shadow.material as THREE.Material).dispose();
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

  getEnemyVisualDebug(): {
    id: number;
    kind: string;
    scale: number;
    meshCount: number;
    hasSprite: boolean;
    heading: number;
    legRot: number;
    wingRot: number;
    segY: number;
  }[] {
    const out: {
      id: number;
      kind: string;
      scale: number;
      meshCount: number;
      hasSprite: boolean;
      heading: number;
      legRot: number;
      wingRot: number;
      segY: number;
    }[] = [];
    for (const [id, vis] of this.enemyVisuals) {
      let hasSprite = false;
      vis.group.traverse((obj) => {
        if ((obj as THREE.Sprite).isSprite) hasSprite = true;
      });
      out.push({
        id,
        kind: vis.kind,
        scale: vis.rig.scale,
        meshCount: vis.rig.meshCount,
        hasSprite,
        heading: vis.heading,
        legRot: vis.rig.legs[0]?.pivot.rotation.y ?? vis.rig.legs[0]?.pivot.rotation.x ?? 0,
        wingRot: vis.rig.wings[0]?.pivot.rotation.z ?? 0,
        segY: vis.rig.segments[1]?.node.position.y ?? 0,
      });
    }
    return out;
  }

  dispose(): void {
    for (const vis of this.enemyVisuals.values()) {
      disposePestModel(vis.rig);
      vis.shadow.geometry.dispose();
      (vis.shadow.material as THREE.Material).dispose();
    }
    this.enemyVisuals.clear();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
