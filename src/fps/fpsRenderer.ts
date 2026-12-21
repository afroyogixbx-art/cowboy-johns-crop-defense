import * as THREE from "three";
import {
  EYE_HEIGHT,
  FIELD_D,
  FIELD_W,
  FPS_BARN,
  FPS_BURROWS,
  FPS_OFF_X,
  FPS_OFF_Z,
  FPS_PROPS,
  getEnemy3DHeight,
  PLANT_3D,
  simToFpsX,
  simToFpsZ,
  WORLD_SCALE,
} from "./fpsEngine";
import type { FpsSimEnemy, FpsSimTower, FpsState } from "./fpsEngine";
import { FPS_POWERUP_DEFS } from "./fpsTypes";
import { FpsWorldLifeVisuals } from "./fpsWorldLifeRenderer";
import type { FpsWeaponId } from "./fpsTypes";
import { animatePestModel, buildPestModel, disposePestModel } from "./fpsPestModels";
import type { PestModelRig } from "./fpsPestModels";
import { buildDetailedTowerMesh, buildWallVisual, updateWallVisualDamage } from "./fpsTowerModels";
import type { WallVisual } from "./fpsTowerModels";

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

interface BurrowVisual {
  group: THREE.Group;
  glowMat: THREE.MeshStandardMaterial;
  dustRing: THREE.Mesh;
  beam: THREE.Mesh;
  beamCore: THREE.Mesh;
  warnRing: THREE.Mesh;
  plume: THREE.Mesh[];
}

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

function makeShopSignTexture(): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 512; cv.height = 128;
  const ctx = cv.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#3b2210";
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = "#e0b054";
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.font = "900 44px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f7df9c";
    ctx.fillText("COWBOY JOHN SHOP", 256, 56);
    ctx.font = "700 20px Georgia, serif";
    ctx.fillStyle = "#d89c46";
    ctx.fillText("GUNS · WALLS · UPGRADES · OPEN", 256, 98);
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
  private weaponMeshes = new Map<FpsWeaponId, THREE.Group>();
  private activeWeaponId: FpsWeaponId = "pistol";
  private muzzleMesh: THREE.Mesh;
  private scopeMesh: THREE.Mesh;
  private plantGroup: THREE.Group;
  private mutGroup: THREE.Group;
  private previewGroup: THREE.Group;
  private previewRing: THREE.Mesh;
  private previewPillar: THREE.Mesh;
  private previewWallBox: THREE.Mesh;
  private lookRing: THREE.Mesh;

  private johnSmokeWisps: THREE.Mesh[] = [];
  private johnEmberMat: THREE.MeshStandardMaterial | null = null;
  private burrowVisuals: BurrowVisual[] = [];
  private hasShopSign = false;
  private hasCowboyJohn = false;

  private enemyVisuals = new Map<number, EnemyVisual>();
  private towerVisuals = new Map<number, THREE.Group>();
  private wallVisuals = new Map<number, WallVisual>();
  private cropVisuals = new Map<number, THREE.Group>();
  private powerupVisuals = new Map<number, THREE.Group>();
  private throwableVisuals = new Map<number, { group: THREE.Group; ring?: THREE.Mesh; core?: THREE.Mesh }>();
  private tracerGroup: THREE.Group;
  private shotGroup: THREE.Group;
  private projGroup: THREE.Group;
  private fxGroup: THREE.Group;
  private dmgSprites: THREE.Sprite[] = [];
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private worldLifeVis!: FpsWorldLifeVisuals;

  private webglOk = false;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, _drawEnemySprite: DrawEnemySpriteFn) {
    this.canvas = canvas;
    void _drawEnemySprite;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#8ec5eb");
    this.scene.fog = new THREE.Fog("#b8d9c8", 82, 220);

    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 290);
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
    this.hemiLight = hemi;
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight("#fff3d4", 1.25);
    this.sunLight = sun;
    sun.position.set(28, 42, 18);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight("#90b4d8", 0.52);
    rim.position.set(-28, 18, -24);
    this.scene.add(rim);

    this.buildFarmEnvironment();
    this.buildWalkInShopBarn();
    this.buildBugBurrows();
    this.worldLifeVis = new FpsWorldLifeVisuals(this.scene);

    // Hemp plant + mutation sprout
    this.plantGroup = this.buildHempPlant(1.0, "#4ea836");
    this.plantGroup.position.set(PLANT_3D.x, 0, PLANT_3D.z);
    this.scene.add(this.plantGroup);

    this.mutGroup = this.buildHempPlant(0.62, "#c89038");
    this.mutGroup.position.set(PLANT_3D.x - 1.35, 0, PLANT_3D.z + 1.45);
    this.mutGroup.visible = false;
    this.scene.add(this.mutGroup);

    // Build preview indicator (tower ring/pillar + wall box)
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

    this.previewWallBox = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 1.45, 0.36),
      new THREE.MeshLambertMaterial({ color: "#52e068", transparent: true, opacity: 0.48 }),
    );
    this.previewWallBox.position.y = 0.72;
    this.previewWallBox.visible = false;
    this.previewGroup.add(this.previewWallBox);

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
    this.projGroup = new THREE.Group();
    this.scene.add(this.projGroup);
    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);

    // First-person weapon viewmodels attached to camera
    const gunBuilt = this.buildGunViewmodels();
    this.gunGroup = gunBuilt.group;
    this.muzzleMesh = gunBuilt.muzzle;
    this.scopeMesh = gunBuilt.scope;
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
    const texCanvas = document.createElement("canvas");
    texCanvas.width = 512; texCanvas.height = 512;
    const ctx = texCanvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#56963a";
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2400; i++) {
        const x = (i * 73) % 512;
        const y = (i * 137) % 512;
        ctx.fillStyle = i % 3 === 0 ? "rgba(116,176,66,0.28)" : "rgba(54,104,34,0.25)";
        ctx.fillRect(x, y, 4, 4);
      }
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
    groundTex.repeat.set((FIELD_W + 60) / 74, (FIELD_D + 60) / 64);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_W + 60, FIELD_D + 60),
      new THREE.MeshLambertMaterial({ map: groundTex }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(FIELD_W / 2, 0, FIELD_D / 2);
    this.scene.add(ground);

    // Distant rolling hills horizon ring
    const hillMat = new THREE.MeshLambertMaterial({ color: "#4e7c3e" });
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(18 + (i % 3) * 6, 12, 8), hillMat);
      hill.scale.set(1.7, 0.36, 1.25);
      hill.position.set(FIELD_W / 2 + Math.cos(ang) * (FIELD_W / 2 + 34), -1.8, FIELD_D / 2 + Math.sin(ang) * (FIELD_D / 2 + 32));
      this.scene.add(hill);
    }

    // Wooden fence around enlarged 130x104m ranch
    const postMat = new THREE.MeshLambertMaterial({ color: "#7d5530" });
    const railMat = new THREE.MeshLambertMaterial({ color: "#96693c" });
    const postGeo = new THREE.BoxGeometry(0.22, 1.25, 0.22);
    for (let x = 1; x <= FIELD_W - 1; x += 4.5) {
      for (const z of [1.0, FIELD_D - 1.0]) {
        const p = new THREE.Mesh(postGeo, postMat);
        p.position.set(x, 0.62, z);
        this.scene.add(p);
      }
    }
    for (let z = 1; z <= FIELD_D - 1; z += 4.5) {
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

    // Farm Pond
    const bank = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.6, 0.08, 24), new THREE.MeshLambertMaterial({ color: "#bfa06a" }));
    bank.position.set(3.9 + FPS_OFF_X, 0.02, 20.9 + FPS_OFF_Z);
    this.scene.add(bank);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.05, 0.1, 24), new THREE.MeshLambertMaterial({ color: "#3b88b5" }));
    water.position.set(3.9 + FPS_OFF_X, 0.05, 20.9 + FPS_OFF_Z);
    this.scene.add(water);

    // Solid Hay Bales & Wooden Barrels (matching exact FPS_PROPS collision coordinates)
    const hayMat = new THREE.MeshStandardMaterial({ color: "#d8b04c", roughness: 0.88 });
    const hayBandMat = new THREE.MeshStandardMaterial({ color: "#8c6424", roughness: 0.9 });
    const barrelWood = new THREE.MeshStandardMaterial({ color: "#7c4e28", roughness: 0.78 });
    const barrelBand = new THREE.MeshStandardMaterial({ color: "#2c3038", roughness: 0.4, metalness: 0.7 });

    for (const pr of FPS_PROPS) {
      if (pr.kind === "hay") {
        const g = new THREE.Group();
        const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.32, 14), hayMat);
        bale.rotation.z = Math.PI / 2;
        bale.position.y = 0.65;
        g.add(bale);
        for (const ox of [-0.36, 0.36]) {
          const band = new THREE.Mesh(new THREE.TorusGeometry(0.655, 0.03, 6, 16), hayBandMat);
          band.rotation.y = Math.PI / 2;
          band.position.set(ox, 0.65, 0);
          g.add(band);
        }
        g.position.set(pr.x, 0, pr.z);
        this.scene.add(g);
      } else {
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.44, pr.h, 14), barrelWood);
        body.position.y = pr.h * 0.5;
        g.add(body);
        for (const by of [0.24, pr.h - 0.24]) {
          const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.465, 0.03, 6, 16), barrelBand);
          hoop.rotation.x = Math.PI / 2;
          hoop.position.y = by;
          g.add(hoop);
        }
        g.position.set(pr.x, 0, pr.z);
        this.scene.add(g);
      }
    }

    // Plant defense perimeter ring
    const plantAura = new THREE.Mesh(
      new THREE.RingGeometry(2.4, 2.75, 32),
      new THREE.MeshBasicMaterial({ color: "#7ce068", side: THREE.DoubleSide, transparent: true, opacity: 0.45 }),
    );
    plantAura.rotation.x = -Math.PI / 2;
    plantAura.position.set(PLANT_3D.x, 0.05, PLANT_3D.z);
    this.scene.add(plantAura);
  }

  /**
   * Walk-in "Cowboy John Shop" inside the farm barn:
   * - Open south entrance (no door!) so the player walks straight inside
   * - Clear "COWBOY JOHN SHOP" sign mounted above the entrance
   * - Cozy plank floor, counter, shelves, warm hanging lantern
   * - 3D Cowboy John sitting behind the counter, smoking with lit ember & rising smoke wisps
   */
  private buildWalkInShopBarn(): void {
    const barn = new THREE.Group();
    const w = FPS_BARN.d, d = FPS_BARN.w, t = FPS_BARN.wallT, h = 5.0;
    const eHalf = FPS_BARN.entranceW * 0.5;
    const sideW = (w - FPS_BARN.entranceW) * 0.5;

    const redWall = new THREE.MeshStandardMaterial({ color: "#9c2b20", roughness: 0.8 });
    const trimWood = new THREE.MeshStandardMaterial({ color: "#efe2c8", roughness: 0.72 });
    const floorWood = new THREE.MeshStandardMaterial({ color: "#6e4b2a", roughness: 0.85 });
    const counterWood = new THREE.MeshStandardMaterial({ color: "#7c4f28", roughness: 0.72 });
    const counterTop = new THREE.MeshStandardMaterial({ color: "#a4723e", roughness: 0.62 });
    const roofMat = new THREE.MeshStandardMaterial({ color: "#524133", roughness: 0.85 });

    // Wooden floor inside barn
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.08, d - 0.1), floorWood);
    floor.position.y = 0.04;
    barn.add(floor);

    // Back (north), left (west), right (east) solid walls
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), redWall);
    backWall.position.set(0, h / 2, -d / 2 + t / 2);
    barn.add(backWall);

    const westWall = new THREE.Mesh(new THREE.BoxGeometry(t, h, d), redWall);
    westWall.position.set(-w / 2 + t / 2, h / 2, 0);
    barn.add(westWall);

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(t, h, d), redWall);
    eastWall.position.set(w / 2 - t / 2, h / 2, 0);
    barn.add(eastWall);

    // South front wall with WIDE OPEN ENTRANCE (no door!)
    const frontL = new THREE.Mesh(new THREE.BoxGeometry(sideW, h, t), redWall);
    frontL.position.set(-eHalf - sideW / 2, h / 2, d / 2 - t / 2);
    barn.add(frontL);

    const frontR = new THREE.Mesh(new THREE.BoxGeometry(sideW, h, t), redWall);
    frontR.position.set(eHalf + sideW / 2, h / 2, d / 2 - t / 2);
    barn.add(frontR);

    // Header lintel above open doorway (clearance 3.35m tall!)
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(FPS_BARN.entranceW + 0.3, h - 3.35, t), redWall);
    lintel.position.set(0, 3.35 + (h - 3.35) / 2, d / 2 - t / 2);
    barn.add(lintel);

    // White trim framing the open entrance
    for (const sx of [-eHalf, eHalf]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.4, t + 0.12), trimWood);
      post.position.set(sx, 1.7, d / 2 - t / 2);
      barn.add(post);
    }

    // Pitched barn roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(8.4, 3.2, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.08, 1, 0.85);
    roof.position.y = h + 1.5;
    barn.add(roof);

    // Prominent "COWBOY JOHN SHOP" sign above the open entrance
    const signTex = makeShopSignTexture();
    const signMesh = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 1.32, 0.14),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 }),
    );
    signMesh.position.set(0, 4.15, d / 2 + 0.12);
    barn.add(signMesh);
    this.hasShopSign = true;

    // Warm interior lantern & soft point light
    const lanternGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      new THREE.MeshStandardMaterial({ color: "#ffe090", emissive: "#ffaa30", emissiveIntensity: 2.2 }),
    );
    lanternGlow.position.set(0, 3.85, -0.2);
    barn.add(lanternGlow);
    const shopLight = new THREE.PointLight("#ffd690", 2.4, 15);
    shopLight.position.set(0, 3.5, 0.2);
    barn.add(shopLight);

    // Shop Counter (in barn local coords where +Z is the open entrance; barn is rotated -PI/2 to face WEST toward plant!)
    const localCounterZ = -(FPS_BARN.counterX - FPS_BARN.cx);
    const counterBase = new THREE.Mesh(new THREE.BoxGeometry(FPS_BARN.counterD, FPS_BARN.counterH - 0.1, FPS_BARN.counterW - 0.12), counterWood);
    counterBase.position.set(0, (FPS_BARN.counterH - 0.1) / 2, localCounterZ);
    barn.add(counterBase);
    const counterSlab = new THREE.Mesh(new THREE.BoxGeometry(FPS_BARN.counterD + 0.2, 0.12, FPS_BARN.counterW + 0.12), counterTop);
    counterSlab.position.set(0, FPS_BARN.counterH, localCounterZ);
    barn.add(counterSlab);

    // Back wall rustic shelves + supplies jars/crates
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.12, 0.55), counterTop);
    shelf.position.set(0, 2.2, -d / 2 + 0.65);
    barn.add(shelf);
    const jarColors = ["#d64028", "#4ca838", "#e8b434", "#5c78c8", "#c87838"];
    for (let i = 0; i < 5; i++) {
      const jar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.20, 0.42, 10),
        new THREE.MeshStandardMaterial({ color: jarColors[i], roughness: 0.35 }),
      );
      jar.position.set(-2.4 + i * 1.2, 2.48, -d / 2 + 0.65);
      barn.add(jar);
    }

    // 3D Cowboy John sitting on a wooden stool behind the counter, smoking!
    const john = new THREE.Group();
    john.position.set(0, 0, localCounterZ - 1.05);
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.72, 10), counterWood);
    stool.position.y = 0.36;
    john.add(stool);

    const denimMat = new THREE.MeshStandardMaterial({ color: "#2d4c78", roughness: 0.8 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: "#b54828", roughness: 0.78 });
    const vestMat = new THREE.MeshStandardMaterial({ color: "#4e321a", roughness: 0.75 });
    const skinMat = new THREE.MeshStandardMaterial({ color: "#d6a47c", roughness: 0.65 });
    const hatMat = new THREE.MeshStandardMaterial({ color: "#784e24", roughness: 0.72 });
    const beardMat = new THREE.MeshStandardMaterial({ color: "#483424", roughness: 0.85 });

    // Seated thighs/legs
    for (const sx of [-0.18, 0.18]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.10, 0.56, 8), denimMat);
      leg.rotation.x = Math.PI * 0.42;
      leg.position.set(sx, 0.72, 0.22);
      john.add(leg);
    }
    // Torso + leather vest
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.72, 10), shirtMat);
    torso.position.y = 1.12;
    john.add(torso);
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.34), vestMat);
    vest.position.set(0, 1.12, 0.04);
    john.add(vest);
    // Head + eyes + mustache + classic cowboy hat
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), skinMat);
    head.position.set(0, 1.66, 0.02);
    john.add(head);
    const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.08), beardMat);
    mustache.position.set(0, 1.59, 0.22);
    john.add(mustache);
    for (const ex of [-0.075, 0.075]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), new THREE.MeshBasicMaterial({ color: "#1c120c" }));
      eye.position.set(ex, 1.70, 0.21);
      john.add(eye);
    }
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.52, 0.05, 16), hatMat);
    hatBrim.position.set(0, 1.85, 0.02);
    john.add(hatBrim);
    const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.24, 14), hatMat);
    hatCrown.position.set(0, 1.98, 0.02);
    john.add(hatCrown);
    // Arms (left resting on counter, right holding lit cigar/cigarette)
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.08, 0.52, 8), shirtMat);
    armL.position.set(-0.34, 1.18, 0.26);
    armL.rotation.x = Math.PI * 0.36;
    john.add(armL);
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.08, 0.52, 8), shirtMat);
    armR.position.set(0.32, 1.32, 0.26);
    armR.rotation.set(Math.PI * 0.32, 0, -0.25);
    john.add(armR);

    // Lit cigar/cigarette in John's mouth/hand with glowing ember tip
    const cigar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: "#6e4624", roughness: 0.8 }),
    );
    cigar.rotation.x = Math.PI * 0.52;
    cigar.rotation.z = -0.22;
    cigar.position.set(0.10, 1.56, 0.30);
    john.add(cigar);

    this.johnEmberMat = new THREE.MeshStandardMaterial({
      color: "#ff5a18",
      emissive: "#ff3c08",
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), this.johnEmberMat);
    ember.position.set(0.13, 1.555, 0.41);
    john.add(ember);

    // Animated rising 3D smoke wisps
    const smokeGeo = new THREE.SphereGeometry(0.08, 8, 6);
    for (let i = 0; i < 5; i++) {
      const sMat = new THREE.MeshStandardMaterial({
        color: "#dcd8d2",
        transparent: true,
        opacity: 0.42,
        roughness: 1.0,
      });
      const wisp = new THREE.Mesh(smokeGeo, sMat);
      wisp.position.set(0.14, 1.65 + i * 0.24, 0.42);
      john.add(wisp);
      this.johnSmokeWisps.push(wisp);
    }

    barn.add(john);
    this.hasCowboyJohn = true;

    barn.position.set(FPS_BARN.cx, 0, FPS_BARN.cz);
    barn.rotation.y = -Math.PI / 2; // Open entrance & sign face WEST toward hemp plant
    this.scene.add(barn);
  }

  /** Visible 3D earthen bug spawn burrows with dark tunnel openings, rim rocks, roots, and emerge glow pulse. */
  private buildBugBurrows(): void {
    const dirtMat = new THREE.MeshStandardMaterial({ color: "#5e4228", roughness: 0.94 });
    const darkDirt = new THREE.MeshStandardMaterial({ color: "#3b2818", roughness: 0.95 });
    const rockMat = new THREE.MeshStandardMaterial({ color: "#52524e", roughness: 0.88 });
    const rootMat = new THREE.MeshStandardMaterial({ color: "#3a2414", roughness: 0.85 });

    for (const b of FPS_BURROWS) {
      const g = new THREE.Group();
      // Main layered dirt mound
      const mound = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), dirtMat);
      mound.scale.set(1.25, 0.72, 1.15);
      g.add(mound);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.42, 8, 14), darkDirt);
      collar.position.set(0, 0.85, 1.1);
      collar.rotation.x = 0.28;
      g.add(collar);

      // Dark sunken tunnel opening facing toward the farm
      const glowMat = new THREE.MeshStandardMaterial({
        color: "#0b0706",
        emissive: "#a82810",
        emissiveIntensity: 0.18,
        roughness: 0.95,
      });
      const tunnel = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 10), glowMat);
      tunnel.scale.set(1.0, 0.85, 0.55);
      tunnel.position.set(0, 0.82, 1.18);
      g.add(tunnel);

      // Jagged rim rocks & roots around the burrow
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 + (i % 2) * 0.18, 0), rockMat);
        rk.position.set(Math.cos(a) * 2.15, 0.28, Math.sin(a) * 1.95);
        rk.rotation.set(i, i * 1.3, 0);
        g.add(rk);
      }
      for (const side of [-1, 1]) {
        const root = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.15, 1.8, 6), rootMat);
        root.position.set(side * 1.5, 0.9, 0.9);
        root.rotation.set(0.4, 0, side * 0.65);
        g.add(root);
      }

      // Subtle dust/glow pulse ring on ground when bugs emerge
      const dustRing = new THREE.Mesh(
        new THREE.RingGeometry(1.6, 2.7, 20),
        new THREE.MeshBasicMaterial({ color: "#d86428", side: THREE.DoubleSide, transparent: true, opacity: 0.0 }),
      );
      dustRing.rotation.x = -Math.PI / 2;
      dustRing.position.set(0, 0.07, 1.4);
      g.add(dustRing);

      g.position.set(b.x, 0, b.z);
      g.rotation.y = b.angle;
      this.scene.add(g);
      // Tall glowing warning beacon: outer fiery pillar + bright core, visible across the whole ranch
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(1.5, 2.3, 46, 14, 1, true),
        new THREE.MeshBasicMaterial({ color: "#ff6a1e", transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
      );
      beam.position.set(0, 23, 0.4);
      g.add(beam);
      const beamCore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.75, 52, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: "#ffd36a", transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
      );
      beamCore.position.set(0, 26, 0.4);
      g.add(beamCore);
      const warnRing = new THREE.Mesh(
        new THREE.RingGeometry(2.9, 3.9, 28),
        new THREE.MeshBasicMaterial({ color: "#ff8a2a", side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      warnRing.rotation.x = -Math.PI / 2;
      warnRing.position.set(0, 0.09, 0.4);
      g.add(warnRing);
      // Rising dirt/ember/smoke plume puffs
      const plume: THREE.Mesh[] = [];
      for (let k = 0; k < 7; k++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(0.55 + (k % 3) * 0.18, 8, 6),
          new THREE.MeshBasicMaterial({ color: k % 2 ? "#ff7a2a" : "#6a4a36", transparent: true, opacity: 0, depthWrite: false }),
        );
        puff.position.set(0, 1 + k, 0.4);
        g.add(puff);
        plume.push(puff);
      }

      this.burrowVisuals.push({ group: g, glowMat, dustRing, beam, beamCore, warnRing, plume });
    }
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
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2 + tier * 0.45;
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.24 * scale, r, 4), leafMat);
        leaf.rotation.z = Math.PI / 2 - 0.22;
        leaf.rotation.y = ang;
        leaf.position.set(Math.cos(ang) * r * 0.45, y, Math.sin(ang) * r * 0.45);
        g.add(leaf);
      }
      const bud = new THREE.Mesh(new THREE.DodecahedronGeometry((0.36 - tier * 0.05) * scale, 0), budMat);
      bud.position.y = y + 0.18 * scale;
      g.add(bud);
    }
    return g;
  }

  /** Build 5 distinct 3D weapon viewmodels for Cowboy John's arsenal. */
  private buildGunViewmodels(): { group: THREE.Group; muzzle: THREE.Mesh; scope: THREE.Mesh } {
    const root = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: "#6e421f", roughness: 0.72 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: "#2b3038", roughness: 0.32, metalness: 0.78 });
    const steel = new THREE.MeshStandardMaterial({ color: "#525b68", roughness: 0.28, metalness: 0.82 });
    const brass = new THREE.MeshStandardMaterial({ color: "#c89b3c", roughness: 0.3, metalness: 0.78 });

    const make = (id: FpsWeaponId, build: (g: THREE.Group) => void): void => {
      const g = new THREE.Group();
      build(g);
      g.visible = id === "pistol";
      root.add(g);
      this.weaponMeshes.set(id, g);
    };

    // 1. Farm Pistol — true compact handgun silhouette (short slide, angled grip, trigger guard, iron sights)
    make("pistol", (g) => {
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.145, 0.082), wood);
      grip.position.set(0, -0.085, 0.065);
      grip.rotation.x = 0.26;
      g.add(grip);
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.036, 0.21), darkMetal);
      lower.position.set(0, -0.005, -0.015);
      g.add(lower);
      const slide = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.052, 0.23), steel);
      slide.position.set(0, 0.032, -0.025);
      g.add(slide);
      const muzzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.035, 10), darkMetal);
      muzzleTip.rotation.x = Math.PI / 2;
      muzzleTip.position.set(0, 0.032, -0.15);
      g.add(muzzleTip);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.042, 0.062), darkMetal);
      guard.position.set(0, -0.042, -0.01);
      g.add(guard);
      const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, 0.016), brass);
      frontSight.position.set(0, 0.064, -0.125);
      g.add(frontSight);
    });

    // 2. Buckshot Shotgun (twin side-by-side barrels)
    make("shotgun", (g) => {
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.34), wood);
      stock.position.set(0, -0.04, 0.18);
      g.add(stock);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, 0.24), steel);
      body.position.set(0, 0, -0.04);
      g.add(body);
      for (const bx of [-0.026, 0.026]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.56, 10), darkMetal);
        b.rotation.x = Math.PI / 2;
        b.position.set(bx, 0.025, -0.38);
        g.add(b);
      }
      const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.22, 10), wood);
      pump.rotation.x = Math.PI / 2;
      pump.position.set(0, -0.02, -0.34);
      g.add(pump);
    });

    // 3. Lever-Action Carbine
    make("carbine", (g) => {
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.10, 0.38), wood);
      stock.position.set(0, -0.04, 0.18);
      g.add(stock);
      const rec = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.095, 0.26), brass);
      rec.position.set(0, 0, -0.04);
      g.add(rec);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.68, 10), darkMetal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.026, -0.44);
      g.add(barrel);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8), steel);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, -0.012, -0.36);
      g.add(tube);
    });

    // 4. Rapid Pest-SMG
    make("smg", (g) => {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.38), darkMetal);
      body.position.set(0, 0, -0.08);
      g.add(body);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.20, 0.07), steel);
      mag.position.set(0, -0.14, -0.12);
      mag.rotation.x = -0.18;
      g.add(mag);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.32, 10), steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.01, -0.38);
      g.add(barrel);
    });

    // 5. Heavy Slug Rifle
    make("slug", (g) => {
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.36), wood);
      stock.position.set(0, -0.04, 0.18);
      g.add(stock);
      const rec = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.115, 0.32), darkMetal);
      rec.position.set(0, 0.01, -0.06);
      g.add(rec);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.74, 12), steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.032, -0.50);
      g.add(barrel);
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.11), brass);
      brake.position.set(0, 0.032, -0.84);
      g.add(brake);
    });

    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 10), new THREE.MeshStandardMaterial({ color: "#4e3ca8", roughness: 0.3, metalness: 0.6 }));
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.095, -0.08);
    scope.visible = false;
    root.add(scope);

    const muzzle = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.09, 0),
      new THREE.MeshBasicMaterial({ color: "#ffe875" }),
    );
    muzzle.position.set(0, 0.028, -0.78);
    muzzle.visible = false;
    root.add(muzzle);

    return { group: root, muzzle, scope };
  }

  private buildCropMesh(kind: string): THREE.Group {
    const g = new THREE.Group();
    const col = kind === "sativaCrop" ? "#f0c830" : kind === "indicaCrop" ? "#9d7ce0" : kind === "ruderalCrop" ? "#c8683a" : "#4eb850";
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), new THREE.MeshLambertMaterial({ color: col }));
    bush.position.y = 0.45;
    g.add(bush);
    return g;
  }

  private buildPowerupMesh(kind: string): THREE.Group {
    const def = FPS_POWERUP_DEFS[kind as keyof typeof FPS_POWERUP_DEFS] ?? FPS_POWERUP_DEFS.rapid;
    const g = new THREE.Group();
    const col = new THREE.Color(def.color);
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.4, roughness: 0.2, metalness: 0.3 }),
    );
    core.position.y = 0.85;
    g.add(core);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.78, 18),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    g.add(ring);
    return g;
  }

  render(inp: FpsRenderInput): void {
    if (!this.renderer) return;
    const p = inp.fps.player;

    // Camera transform + jump height + walk bob
    const bobY = p.grounded ? Math.sin(p.bob) * 0.045 * Math.min(1, Math.hypot(p.vx, p.vz) / 6) : 0;
    this.camera.position.set(p.x, EYE_HEIGHT + p.y + bobY, p.z);
    this.camera.rotation.y = p.yaw;
    this.camera.rotation.x = p.pitch;
    this.camera.fov = p.aiming ? 54 : 70;
    this.camera.updateProjectionMatrix();

    // Active weapon viewmodel switching
    if (this.activeWeaponId !== inp.fps.gun.weapon) {
      for (const [wid, mesh] of this.weaponMeshes) mesh.visible = wid === inp.fps.gun.weapon;
      this.activeWeaponId = inp.fps.gun.weapon;
    }

    // Gun viewmodel animation (recoil + reload dip + gun-smack melee bash swing!)
    const meleeSwing = p.meleeT > 0 ? Math.sin((p.meleeT / 0.28) * Math.PI) : 0;
    const reloadDip = p.reloadingT > 0 && p.reloadingMax > 0
      ? Math.sin((1 - p.reloadingT / p.reloadingMax) * Math.PI)
      : 0;
    this.gunGroup.position.set(
      (p.aiming ? 0.14 : 0.32) + Math.cos(p.bob * 0.5) * 0.008 - meleeSwing * 0.42,
      (p.aiming ? -0.22 : -0.28) + Math.abs(Math.sin(p.bob * 0.5)) * 0.008 + meleeSwing * 0.08 - reloadDip * 0.18,
      -0.55 + p.recoil * 0.09 - meleeSwing * 0.22,
    );
    this.gunGroup.rotation.set(
      p.recoil * 0.16 - meleeSwing * 0.35 - reloadDip * 0.55,
      meleeSwing * 1.15,
      meleeSwing * 0.65 + reloadDip * 0.35,
    );
    this.muzzleMesh.visible = p.muzzleT > 0;
    this.muzzleMesh.rotation.z = inp.time * 40;
    this.scopeMesh.visible = inp.fps.gun.scope >= 1;

    // Animate Cowboy John's smoking ember & rising smoke wisps
    if (this.johnEmberMat) {
      this.johnEmberMat.emissiveIntensity = 1.6 + Math.sin(inp.time * 2.4) * 0.9;
    }
    for (let i = 0; i < this.johnSmokeWisps.length; i++) {
      const wisp = this.johnSmokeWisps[i];
      const phase = ((inp.time * 0.45 + i * 0.2) % 1);
      wisp.position.set(
        0.14 + Math.sin(inp.time * 1.5 + i) * 0.12 * phase,
        1.62 + phase * 1.35,
        0.42 + phase * 0.18,
      );
      const sc = 0.5 + phase * 1.8;
      wisp.scale.set(sc, sc, sc);
      (wisp.material as THREE.MeshStandardMaterial).opacity = (1 - phase) * 0.42;
    }

    // Animate Bug Spawn Burrows emerge glow/dust pulse
    for (let i = 0; i < this.burrowVisuals.length; i++) {
      const bv = this.burrowVisuals[i];
      const pulse = inp.fps.burrowPulse[i] ?? 0;
      const beacon = inp.fps.burrowBeacon[i] ?? 0;
      const throb = 0.78 + 0.22 * Math.sin(inp.time * 5.2 + i * 1.3);
      const bm = bv.beam.material as THREE.MeshBasicMaterial;
      bm.opacity = beacon * 0.42 * throb;
      bm.color.set(pulse > 0.2 ? "#ff3a14" : "#ff6a1e");
      (bv.beamCore.material as THREE.MeshBasicMaterial).opacity = beacon * 0.75 * throb;
      bv.beam.scale.set(1 + pulse * 0.35, 1, 1 + pulse * 0.35);
      const wm = bv.warnRing.material as THREE.MeshBasicMaterial;
      const ringPhase = (inp.time * 0.9 + i * 0.2) % 1;
      wm.opacity = beacon * (1 - ringPhase) * 0.85;
      const wr = 1 + ringPhase * 0.9;
      bv.warnRing.scale.set(wr, wr, 1);
      for (let k = 0; k < bv.plume.length; k++) {
        const puff = bv.plume[k];
        const ph = (inp.time * 0.42 + k / bv.plume.length + i * 0.13) % 1;
        puff.position.set(Math.sin(ph * 9 + k) * (0.4 + ph * 1.2), 1.2 + ph * 13, 0.4 + Math.cos(ph * 7 + k) * (0.3 + ph));
        const ps = 0.7 + ph * 2.2;
        puff.scale.set(ps, ps, ps);
        (puff.material as THREE.MeshBasicMaterial).opacity = beacon * (1 - ph) * 0.7;
      }
      bv.glowMat.emissiveIntensity = 0.18 + Math.max(pulse, beacon * 0.8) * 2.2 + Math.sin(inp.time * 3 + i) * 0.08;
      const rMat = bv.dustRing.material as THREE.MeshBasicMaterial;
      rMat.opacity = pulse * 0.65;
      const rs = 1 + (1 - pulse) * 0.55;
      bv.dustRing.scale.set(rs, rs, 1);
    }

    // Plant sway & mutation visibility
    this.plantGroup.rotation.z = Math.sin(inp.time * 1.4) * 0.03;
    this.mutGroup.visible = !!inp.mut;
    if (inp.mut) this.mutGroup.rotation.z = Math.sin(inp.time * 1.7 + 1) * 0.04;

    // Sync Enemies (3D animated models + ranged attack charge-up telegraph)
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
      if (meta?.charging) {
        // Face player directly while charging ranged attack
        const targetHeading = Math.atan2(p.x - ex, p.z - ez);
        const diff = ((targetHeading - vis.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        vis.heading += diff * 0.25;
      } else {
        const dx = ex - vis.prevX;
        const dz = ez - vis.prevZ;
        if (dx * dx + dz * dz > 1e-6) {
          const targetHeading = Math.atan2(dx, dz);
          const diff = ((targetHeading - vis.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          vis.heading += diff * 0.32;
          vis.prevX = ex;
          vis.prevZ = ez;
        }
      }

      vis.group.position.set(ex, 0, ez);
      vis.group.rotation.y = vis.heading;
      vis.rig.root.position.y = vis.rig.flying ? ey : 0;

      animatePestModel(vis.rig, inp.time, e.id, {
        hurt: e.hitT > 0,
        camoHidden: e.camo && inp.fps.gun.scope < 1,
        moving: e.stun <= 0 && !meta?.charging,
        slowFactor: 1 - Math.min(0.65, e.slow || 0),
        chargeT: meta?.chargeT ?? 0,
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

    // Sync Detailed 3D Towers
    const towerIds = new Set<number>();
    for (const tw of inp.towers) {
      towerIds.add(tw.id);
      let mesh = this.towerVisuals.get(tw.id);
      if (!mesh) {
        mesh = buildDetailedTowerMesh(tw.kind, inp.towerColors[tw.kind] ?? "#c47a2c");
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

    // Sync Destructible Walls
    const wallIds = new Set<number>();
    for (const w of inp.fps.walls) {
      if (w.hp <= 0) continue;
      wallIds.add(w.id);
      let wv = this.wallVisuals.get(w.id);
      if (wv && wv.tier !== w.tier) {
        this.scene.remove(wv.group);
        for (const m of wv.mats) m.dispose();
        wv = undefined;
      }
      if (!wv) {
        wv = buildWallVisual(w.width, w.tier);
        this.scene.add(wv.group);
        this.wallVisuals.set(w.id, wv);
      }
      wv.group.position.set(w.x, 0, w.z);
      wv.group.rotation.y = w.yaw;
      updateWallVisualDamage(wv, w.hp / Math.max(1, w.maxHp), w.hitT);
    }
    for (const [id, wv] of this.wallVisuals) {
      if (!wallIds.has(id)) {
        this.scene.remove(wv.group);
        for (const m of wv.mats) m.dispose();
        this.wallVisuals.delete(id);
      }
    }

    // Sync Power-Ups
    const puIds = new Set<number>();
    for (const pu of inp.fps.powerups) {
      puIds.add(pu.id);
      let pm = this.powerupVisuals.get(pu.id);
      if (!pm) {
        pm = this.buildPowerupMesh(pu.kind);
        this.scene.add(pm);
        this.powerupVisuals.set(pu.id, pm);
      }
      pm.position.set(pu.x, Math.sin(inp.time * 4 + pu.id) * 0.18, pu.z);
      pm.rotation.y = inp.time * 2.4 + pu.id;
    }
    for (const [id, pm] of this.powerupVisuals) {
      if (!puIds.has(id)) {
        this.scene.remove(pm);
        this.powerupVisuals.delete(id);
      }
    }

    // Sync 3D Throwables (Neem Frag Grenade + glowing spinning Sweet Bud Lure)
    const thIds = new Set<number>();
    for (const th of inp.fps.throwables) {
      thIds.add(th.id);
      let tv = this.throwableVisuals.get(th.id);
      if (!tv) {
        const g = new THREE.Group();
        if (th.kind === "lure") {
          const core = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.32, 0),
            new THREE.MeshStandardMaterial({ color: "#78f042", emissive: "#50d828", emissiveIntensity: 1.4, roughness: 0.35 }),
          );
          g.add(core);
          const band = new THREE.Mesh(
            new THREE.TorusGeometry(0.42, 0.055, 8, 16),
            new THREE.MeshStandardMaterial({ color: "#ffd84a", emissive: "#ffb020", emissiveIntensity: 1.1 }),
          );
          band.rotation.x = Math.PI / 2;
          g.add(band);
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.7, 1.05, 24),
            new THREE.MeshBasicMaterial({ color: "#88ff44", side: THREE.DoubleSide, transparent: true, opacity: 0.7 }),
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = -0.16;
          g.add(ring);
          tv = { group: g, ring, core };
        } else {
          const body = new THREE.Mesh(
            new THREE.SphereGeometry(0.22, 10, 8),
            new THREE.MeshStandardMaterial({ color: "#4e7c28", emissive: "#ff6a18", emissiveIntensity: 0.85, roughness: 0.4 }),
          );
          g.add(body);
          tv = { group: g, core: body };
        }
        this.scene.add(g);
        this.throwableVisuals.set(th.id, tv);
      }
      tv.group.position.set(th.x, th.y, th.z);
      if (th.kind === "lure") {
        const pulse = 1 + Math.sin(inp.time * 12) * 0.16;
        if (tv.core) {
          tv.core.rotation.y = inp.time * 5.5;
          tv.core.scale.set(pulse, pulse, pulse);
        }
        if (tv.ring) {
          const ph = (inp.time * 1.4) % 1;
          const sc = 1 + ph * 3.8;
          tv.ring.scale.set(sc, sc, 1);
          (tv.ring.material as THREE.MeshBasicMaterial).opacity = th.landed ? (1 - ph) * 0.75 : 0;
        }
      } else {
        tv.group.rotation.x = inp.time * 9;
        tv.group.rotation.z = inp.time * 7;
      }
    }
    for (const [id, tv] of this.throwableVisuals) {
      if (!thIds.has(id)) {
        this.scene.remove(tv.group);
        this.throwableVisuals.delete(id);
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

    // Sync Crops
    const cropIds = new Set<number>();
    for (const cr of inp.crops) {
      cropIds.add(cr.id);
      let cm = this.cropVisuals.get(cr.id);
      if (!cm) {
        cm = this.buildCropMesh(cr.kind);
        this.scene.add(cm);
        this.cropVisuals.set(cr.id, cm);
      }
      cm.position.set(simToFpsX(cr.x), 0, simToFpsZ(cr.y));
    }
    for (const [id, cm] of this.cropVisuals) {
      if (!cropIds.has(id)) {
        this.scene.remove(cm);
        this.cropVisuals.delete(id);
      }
    }

    // Build preview (tower or wall)
    if (inp.fps.build.active && inp.fps.build.towerKind) {
      this.previewGroup.visible = true;
      this.previewGroup.position.set(simToFpsX(inp.fps.build.previewX), 0, simToFpsZ(inp.fps.build.previewY));
      const isWall = inp.fps.build.towerKind === "wall";
      this.previewRing.visible = !isWall;
      this.previewPillar.visible = !isWall;
      this.previewWallBox.visible = isWall;
      this.previewGroup.rotation.y = isWall ? inp.fps.build.previewYaw : 0;
      const col = inp.fps.build.valid ? "#52e068" : "#f04838";
      (this.previewRing.material as THREE.MeshBasicMaterial).color.set(col);
      (this.previewPillar.material as THREE.MeshLambertMaterial).color.set(col);
      (this.previewWallBox.material as THREE.MeshLambertMaterial).color.set(col);
    } else {
      this.previewGroup.visible = false;
    }

    // Sync Tracers
    while (this.tracerGroup.children.length > 0) {
      const ch = this.tracerGroup.children[0] as THREE.Line;
      ch.geometry.dispose();
      (ch.material as THREE.Material).dispose();
      this.tracerGroup.remove(ch);
    }
    for (const tr of inp.fps.tracers) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(tr.x0, tr.y0, tr.z0),
        new THREE.Vector3(tr.x1, tr.y1, tr.z1),
      ]);
      const op = Math.max(0, 1 - tr.t / tr.max);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: tr.color, transparent: true, opacity: op }));
      this.tracerGroup.add(line);
    }

    // Sync Tower Shots
    while (this.shotGroup.children.length > 0) {
      const ch = this.shotGroup.children[0] as THREE.Mesh;
      ch.geometry.dispose();
      (ch.material as THREE.Material).dispose();
      this.shotGroup.remove(ch);
    }
    for (const sh of inp.shots.slice(0, 36)) {
      const sm = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.12, (sh.r || 3) / WORLD_SCALE), 6, 6),
        new THREE.MeshBasicMaterial({ color: sh.color || "#ffe060" }),
      );
      sm.position.set(simToFpsX(sh.x), 1.0, simToFpsZ(sh.y));
      this.shotGroup.add(sm);
    }

    // Sync Large-Bug Ranged Projectiles
    while (this.projGroup.children.length > 0) {
      const ch = this.projGroup.children[0] as THREE.Mesh;
      ch.geometry.dispose();
      (ch.material as THREE.Material).dispose();
      this.projGroup.remove(ch);
    }
    for (const pr of inp.fps.projectiles) {
      const pm = new THREE.Mesh(
        new THREE.SphereGeometry(pr.radius, 10, 8),
        new THREE.MeshStandardMaterial({ color: pr.color, emissive: pr.color, emissiveIntensity: 2.0, roughness: 0.15 }),
      );
      pm.position.set(pr.x, pr.y, pr.z);
      this.projGroup.add(pm);
    }

    // Sync Hit Particles (red blood/hit bursts + wall wood splinters) & Damage Numbers
    while (this.fxGroup.children.length > 0) {
      const ch = this.fxGroup.children[0] as THREE.Mesh;
      ch.geometry.dispose();
      (ch.material as THREE.Material).dispose();
      this.fxGroup.remove(ch);
    }
    for (const q of inp.fps.particles) {
      const k = q.t / q.max;
      const op = Math.max(0, 1 - k * k);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(q.size * (1 - k * 0.35), 6, 6),
        new THREE.MeshBasicMaterial({ color: q.color || (k < 0.3 ? "#ff2a1c" : "#b8100c"), transparent: true, opacity: op }),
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

    this.worldLifeVis.update(inp.fps.worldLife, inp.time, this.scene, this.sunLight, this.hemiLight);
    this.renderer.render(this.scene, this.camera);
  }

  getEnemyVisualDebug() {
    const out: {
      id: number; kind: string; scale: number; meshCount: number; hasSprite: boolean;
      heading: number; legRot: number; wingRot: number; segY: number; chargeOrbVisible: boolean;
    }[] = [];
    for (const [id, vis] of this.enemyVisuals) {
      let hasSprite = false;
      vis.group.traverse((obj) => { if ((obj as THREE.Sprite).isSprite) hasSprite = true; });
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
        chargeOrbVisible: !!vis.rig.chargeOrb?.visible,
      });
    }
    return out;
  }

  getWorldVisualDebug() {
    const towerMeshes: Record<number, number> = {};
    for (const [id, grp] of this.towerVisuals) {
      let c = 0;
      grp.traverse((o) => { if ((o as THREE.Mesh).isMesh) c++; });
      towerMeshes[id] = c;
    }
    return {
      hasShopSign: this.hasShopSign,
      hasCowboyJohn: this.hasCowboyJohn,
      smokeWisps: this.johnSmokeWisps.length,
      burrows: this.burrowVisuals.length,
      walls: this.wallVisuals.size,
      wallTiers: Array.from(this.wallVisuals.values()).map((wv) => wv.tier),
      powerups: this.powerupVisuals.size,
      throwables: this.throwableVisuals.size,
      activeWeapon: this.activeWeaponId,
      towerMeshes,
    };
  }

  dispose(): void {
    for (const vis of this.enemyVisuals.values()) {
      disposePestModel(vis.rig);
      vis.shadow.geometry.dispose();
      (vis.shadow.material as THREE.Material).dispose();
    }
    this.enemyVisuals.clear();
    for (const wv of this.wallVisuals.values()) {
      for (const m of wv.mats) m.dispose();
    }
    this.wallVisuals.clear();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
