import * as THREE from "three";
import {
  FPS_DAY_DURATION,
  FPS_DWARF,
  FPS_LAB,
  FPS_MINE,
  FPS_RESTORATION_DEFS,
} from "./fpsWorldLife";
import type { FpsWorldLifeState } from "./fpsWorldLife";

function makeSignTexture(title: string, subtitle: string, bg: string, fg: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
    ctx.fillStyle = fg;
    ctx.font = "bold 52px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, c.width / 2, 62);
    ctx.fillStyle = accent;
    ctx.font = "bold 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(subtitle, c.width / 2, 118);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class FpsWorldLifeVisuals {
  private root = new THREE.Group();
  private fenceMeshes = new Map<number, { broken: THREE.Group; fixed: THREE.Group; glow: THREE.Mesh }>();
  private herbMeshes = new Map<number, { group: THREE.Group; glow: THREE.Mesh }>();
  private choreGroup!: THREE.Group;
  private choreRing!: THREE.Mesh;

  private windmillBroken!: THREE.Group;
  private windmillFixed!: THREE.Group;
  private windmillBlades!: THREE.Group;
  private bridgeBroken!: THREE.Group;
  private bridgeFixed!: THREE.Group;
  private greenhouseBroken!: THREE.Group;
  private greenhouseFixed!: THREE.Group;

  private labRuins!: THREE.Group;
  private labBuilt!: THREE.Group;
  private labTier2!: THREE.Group;
  private labTier3!: THREE.Group;
  private labBatchCrates!: THREE.Group;
  private labFlaskLight!: THREE.PointLight;

  private dwarfGroup!: THREE.Group;
  private oreMeshes = new Map<number, { alive: THREE.Group; rubble: THREE.Mesh }>();
  private caveMonsterMeshes = new Map<number, { group: THREE.Group; legs: THREE.Mesh[]; bodyMat: THREE.MeshStandardMaterial }>();

  private skyBg = new THREE.Color();
  private fogCol = new THREE.Color();
  private sunCol = new THREE.Color();

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.buildSideJobProps();
    this.buildFarmRestorations();
    this.buildTheLab();
    this.buildMineAndDwarf();
  }

  private buildSideJobProps(): void {
    // 4 Fence sections (broken tilted rails vs mended straight rails)
    const fenceCoords: Array<{ id: number; x: number; z: number; rotY: number }> = [
      { id: 1, x: 50, z: 2.6, rotY: 0 },
      { id: 2, x: 28, z: 2.6, rotY: 0 },
      { id: 3, x: 127.6, z: 36, rotY: Math.PI / 2 },
      { id: 4, x: 127.6, z: 70, rotY: Math.PI / 2 },
    ];
    const woodMat = new THREE.MeshStandardMaterial({ color: "#8c5c30", roughness: 0.88 });
    const darkWood = new THREE.MeshStandardMaterial({ color: "#5e3b1e", roughness: 0.92 });
    const glowMat = new THREE.MeshBasicMaterial({ color: "#ffd868", transparent: true, opacity: 0.45, side: THREE.DoubleSide });

    for (const f of fenceCoords) {
      const wrap = new THREE.Group();
      wrap.position.set(f.x, 0, f.z);
      wrap.rotation.y = f.rotY;

      const broken = new THREE.Group();
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.5, 0.24), darkWood);
      postL.position.set(-1.6, 0.72, 0);
      postL.rotation.z = 0.26;
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.5, 0.24), darkWood);
      postR.position.set(1.6, 0.68, 0);
      postR.rotation.z = -0.22;
      const rail1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.12), woodMat);
      rail1.position.set(-0.2, 0.45, 0.18);
      rail1.rotation.z = -0.35;
      broken.add(postL, postR, rail1);

      const fixed = new THREE.Group();
      const fL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.6, 0.24), woodMat);
      fL.position.set(-1.6, 0.8, 0);
      const fR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.6, 0.24), woodMat);
      fR.position.set(1.6, 0.8, 0);
      const fr1 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 0.12), woodMat);
      fr1.position.set(0, 1.25, 0);
      const fr2 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 0.12), woodMat);
      fr2.position.set(0, 0.65, 0);
      fixed.add(fL, fR, fr1, fr2);
      fixed.visible = false;

      const glow = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.35, 24), glowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.06;

      wrap.add(broken, fixed, glow);
      this.root.add(wrap);
      this.fenceMeshes.set(f.id, { broken, fixed, glow });
    }

    // 5 Wild Herb / Hemp Trim patches
    const herbCoords: Array<{ id: number; x: number; z: number }> = [
      { id: 1, x: 68, z: 62 },
      { id: 2, x: 54, z: 22 },
      { id: 3, x: 96, z: 30 },
      { id: 4, x: 90, z: 86 },
      { id: 5, x: 44, z: 74 },
    ];
    const leafMat = new THREE.MeshStandardMaterial({ color: "#3ee870", emissive: "#156e32", emissiveIntensity: 0.45, roughness: 0.6 });
    const budMat = new THREE.MeshStandardMaterial({ color: "#a8ff78", emissive: "#58d442", emissiveIntensity: 0.65, roughness: 0.45 });
    const hGlowMat = new THREE.MeshBasicMaterial({ color: "#5cff96", transparent: true, opacity: 0.42, side: THREE.DoubleSide });

    for (const h of herbCoords) {
      const wrap = new THREE.Group();
      wrap.position.set(h.x, 0, h.z);
      const bush = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.05, 5), leafMat);
        leaf.position.set(Math.cos(ang) * 0.42, 0.52, Math.sin(ang) * 0.42);
        leaf.rotation.z = Math.cos(ang) * 0.35;
        leaf.rotation.x = Math.sin(ang) * 0.35;
        bush.add(leaf);
      }
      const topBud = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), budMat);
      topBud.position.y = 1.1;
      bush.add(topBud);

      const glow = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.15, 22), hGlowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.05;

      wrap.add(bush, glow);
      this.root.add(wrap);
      this.herbMeshes.set(h.id, { group: bush, glow });
    }

    // Cowboy John's Feed-Sack Chore Station near the barn
    const choreGroup = new THREE.Group();
    choreGroup.position.set(27.5, 0, 58.0);
    this.choreGroup = choreGroup;
    const sackMat = new THREE.MeshStandardMaterial({ color: "#d4b483", roughness: 0.9 });
    for (let i = 0; i < 3; i++) {
      const sack = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), sackMat);
      sack.scale.set(1.1, 0.72, 0.85);
      sack.position.set((i - 1) * 0.52, 0.32 + (i === 1 ? 0.42 : 0), (i % 2) * 0.25);
      choreGroup.add(sack);
    }
    const bucket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.22, 0.48, 12),
      new THREE.MeshStandardMaterial({ color: "#68829a", metalness: 0.55, roughness: 0.4 }),
    );
    bucket.position.set(0.85, 0.24, 0.35);
    choreGroup.add(bucket);

    this.choreRing = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.45, 24),
      new THREE.MeshBasicMaterial({ color: "#ffc952", transparent: true, opacity: 0.52, side: THREE.DoubleSide }),
    );
    this.choreRing.rotation.x = -Math.PI / 2;
    this.choreRing.position.y = 0.06;
    choreGroup.add(this.choreRing);
    this.root.add(choreGroup);
  }

  private buildFarmRestorations(): void {
    const ruinWood = new THREE.MeshStandardMaterial({ color: "#694a30", roughness: 0.95 });
    const cleanWood = new THREE.MeshStandardMaterial({ color: "#b67b42", roughness: 0.78 });
    const redWood = new THREE.MeshStandardMaterial({ color: "#a83828", roughness: 0.76 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: "#7c7e85", roughness: 0.9 });
    const metalMat = new THREE.MeshStandardMaterial({ color: "#8ba0b4", metalness: 0.55, roughness: 0.38 });

    // 1. Old Windmill & Water Pump at (76, 26)
    const wmDef = FPS_RESTORATION_DEFS[0];
    const wmWrap = new THREE.Group();
    wmWrap.position.set(wmDef.x, 0, wmDef.z);

    this.windmillBroken = new THREE.Group();
    const brokenBase = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.8, 3.2, 6), ruinWood);
    brokenBase.position.y = 1.6;
    brokenBase.rotation.z = 0.14;
    const fallenBlade = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.65), ruinWood);
    fallenBlade.position.set(1.6, 0.2, 1.4);
    fallenBlade.rotation.y = 0.5;
    this.windmillBroken.add(brokenBase, fallenBlade);

    this.windmillFixed = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.85, 7.6, 8), cleanWood);
    tower.position.y = 3.8;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.6, 8), redWood);
    cap.position.y = 8.4;
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.8, 12), metalMat);
    tank.position.set(2.2, 1.1, 0.4);
    this.windmillBlades = new THREE.Group();
    this.windmillBlades.position.set(0, 7.0, 1.25);
    const sailMat = new THREE.MeshStandardMaterial({ color: "#f6ecd2", roughness: 0.72 });
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.2, 0.08), cleanWood);
      arm.position.y = 1.6;
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.4, 0.05), sailMat);
      sail.position.set(0.38, 1.9, 0.04);
      const hub = new THREE.Group();
      hub.rotation.z = (i * Math.PI) / 2;
      hub.add(arm, sail);
      this.windmillBlades.add(hub);
    }
    this.windmillFixed.add(tower, cap, tank, this.windmillBlades);
    this.windmillFixed.visible = false;
    wmWrap.add(this.windmillBroken, this.windmillFixed);
    this.root.add(wmWrap);

    // 2. Irrigation Bridge Shortcut at (62, 34)
    const brDef = FPS_RESTORATION_DEFS[1];
    const brWrap = new THREE.Group();
    brWrap.position.set(brDef.x, 0, brDef.z);
    const ditch = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 9.5),
      new THREE.MeshStandardMaterial({ color: "#2d6a88", roughness: 0.35, metalness: 0.25 }),
    );
    ditch.rotation.x = -Math.PI / 2;
    ditch.position.y = 0.03;
    brWrap.add(ditch);

    this.bridgeBroken = new THREE.Group();
    for (let i = -2; i <= 2; i++) {
      if (i === 0) continue;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 0.55), ruinWood);
      plank.position.set(0, 0.18, i * 1.15);
      plank.rotation.z = i * 0.06;
      this.bridgeBroken.add(plank);
    }

    this.bridgeFixed = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.24, 6.2), cleanWood);
    deck.position.y = 0.22;
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.0, 6.2), cleanWood);
    railL.position.set(-2.1, 0.72, 0);
    const railR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.0, 6.2), cleanWood);
    railR.position.set(2.1, 0.72, 0);
    this.bridgeFixed.add(deck, railL, railR);
    this.bridgeFixed.visible = false;
    brWrap.add(this.bridgeBroken, this.bridgeFixed);
    this.root.add(brWrap);

    // 3. Drying Shed & Greenhouse at (82, 76)
    const ghDef = FPS_RESTORATION_DEFS[2];
    const ghWrap = new THREE.Group();
    ghWrap.position.set(ghDef.x, 0, ghDef.z);

    this.greenhouseBroken = new THREE.Group();
    const ghBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.8, 4.2), stoneMat);
    ghBase.position.y = 0.4;
    const post1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 0.22), ruinWood);
    post1.position.set(-2.3, 1.5, -1.8);
    post1.rotation.z = 0.12;
    const post2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.1, 0.22), ruinWood);
    post2.position.set(2.3, 1.3, 1.8);
    post2.rotation.z = -0.18;
    this.greenhouseBroken.add(ghBase, post1, post2);

    this.greenhouseFixed = new THREE.Group();
    const ghFBase = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.9, 4.6), stoneMat);
    ghFBase.position.y = 0.45;
    const glassMat = new THREE.MeshStandardMaterial({
      color: "#88ffd4",
      emissive: "#1f8c56",
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.55,
      roughness: 0.18,
    });
    const glassBox = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.5, 4.4), glassMat);
    glassBox.position.y = 2.1;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.0, 1.4, 4), glassMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 4.05;
    this.greenhouseFixed.add(ghFBase, glassBox, roof);
    this.greenhouseFixed.visible = false;
    ghWrap.add(this.greenhouseBroken, this.greenhouseFixed);
    this.root.add(ghWrap);
  }

  private buildTheLab(): void {
    const lab = new THREE.Group();
    lab.position.set(FPS_LAB.cx, 0, FPS_LAB.cz);
    const w = FPS_LAB.w;
    const d = FPS_LAB.d;
    const h = 4.1;
    const wt = FPS_LAB.wallT;

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.16, d),
      new THREE.MeshStandardMaterial({ color: "#3d454c", roughness: 0.85 }),
    );
    floor.position.y = 0.08;
    lab.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: "#2d4b52", roughness: 0.8 });
    const trimMat = new THREE.MeshStandardMaterial({ color: "#1c2d33", roughness: 0.72 });
    const eastW = new THREE.Mesh(new THREE.BoxGeometry(wt, h, d), wallMat);
    eastW.position.set(w / 2 - wt / 2, h / 2, 0);
    const northW = new THREE.Mesh(new THREE.BoxGeometry(w, h, wt), wallMat);
    northW.position.set(0, h / 2, -d / 2 + wt / 2);
    const southW = new THREE.Mesh(new THREE.BoxGeometry(w, h, wt), wallMat);
    southW.position.set(0, h / 2, d / 2 - wt / 2);

    const sideW = (d - FPS_LAB.entranceW) / 2;
    const westN = new THREE.Mesh(new THREE.BoxGeometry(wt, h, sideW), wallMat);
    westN.position.set(-w / 2 + wt / 2, h / 2, -(FPS_LAB.entranceW / 2 + sideW / 2));
    const westS = new THREE.Mesh(new THREE.BoxGeometry(wt, h, sideW), wallMat);
    westS.position.set(-w / 2 + wt / 2, h / 2, FPS_LAB.entranceW / 2 + sideW / 2);
    const header = new THREE.Mesh(new THREE.BoxGeometry(wt + 0.15, 1.0, FPS_LAB.entranceW + 0.4), trimMat);
    header.position.set(-w / 2 + wt / 2, h - 0.5, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.35, d + 0.8), trimMat);
    roof.position.y = h + 0.18;
    lab.add(eastW, northW, southW, westN, westS, header, roof);

    // Bold "THE LAB" sign above the west-facing entrance
    const signTex = makeSignTexture("THE LAB", "HASH · ALCHEMY · PASSIVE INCOME", "#10282a", "#98ffcf", "#3ae89a");
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 1.5),
      new THREE.MeshBasicMaterial({ map: signTex }),
    );
    sign.position.set(-w / 2 - 0.12, h + 0.85, 0);
    sign.rotation.y = -Math.PI / 2;
    lab.add(sign);

    // Run-down ruins interior (Lv 0)
    this.labRuins = new THREE.Group();
    const brokenBench = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.9, 3.6),
      new THREE.MeshStandardMaterial({ color: "#5e4a38", roughness: 0.95 }),
    );
    brokenBench.position.set(1.8, 0.48, 0);
    brokenBench.rotation.z = 0.08;
    const warnOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshBasicMaterial({ color: "#ff9b38" }),
    );
    warnOrb.position.set(0, 1.35, 0);
    this.labRuins.add(brokenBench, warnOrb);
    lab.add(this.labRuins);

    // Built Alchemy & Hash Extraction Bench (Lv 1+)
    this.labBuilt = new THREE.Group();
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 1.0, 5.4),
      new THREE.MeshStandardMaterial({ color: "#4e5e68", metalness: 0.35, roughness: 0.55 }),
    );
    bench.position.set(2.0, 0.55, 0);
    const flaskMat = new THREE.MeshStandardMaterial({
      color: "#44ffaa",
      emissive: "#16c878",
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.88,
      roughness: 0.15,
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: "#d6a648", metalness: 0.72, roughness: 0.3 });
    for (let i = -1; i <= 1; i++) {
      const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.15, 12), flaskMat);
      flask.position.set(1.9, 1.6, i * 1.45);
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 16), brassMat);
      coil.position.set(1.9, 2.35, i * 1.45);
      this.labBuilt.add(flask, coil);
    }
    this.labFlaskLight = new THREE.PointLight("#48ffa8", 1.8, 12);
    this.labFlaskLight.position.set(0.4, 2.6, 0);
    this.labBuilt.add(bench, this.labFlaskLight);

    // Tier 2 & Tier 3 upgrade vats
    this.labTier2 = new THREE.Group();
    const vat2 = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 2.2, 14), brassMat);
    vat2.position.set(1.8, 1.15, -3.1);
    const glow2 = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), flaskMat);
    glow2.position.set(1.8, 2.45, -3.1);
    this.labTier2.add(vat2, glow2);
    this.labBuilt.add(this.labTier2);

    this.labTier3 = new THREE.Group();
    const vat3 = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 2.5, 14), brassMat);
    vat3.position.set(1.8, 1.3, 3.1);
    const goldMat = new THREE.MeshStandardMaterial({ color: "#ffe066", emissive: "#e8a818", emissiveIntensity: 0.75 });
    const glow3 = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), goldMat);
    glow3.position.set(1.8, 2.85, 3.1);
    this.labTier3.add(vat3, glow3);
    this.labBuilt.add(this.labTier3);

    // Finished Hash / Alchemy Batch crates waiting to be sold
    this.labBatchCrates = new THREE.Group();
    const crateMat = new THREE.MeshStandardMaterial({ color: "#d4a448", emissive: "#784d0e", emissiveIntensity: 0.35 });
    for (let i = 0; i < 4; i++) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.65), crateMat);
      crate.position.set(-0.6 + (i % 2) * 0.85, 0.35 + Math.floor(i / 2) * 0.58, -2.5);
      this.labBatchCrates.add(crate);
    }
    this.labBuilt.add(this.labBatchCrates);
    this.labBuilt.visible = false;
    lab.add(this.labBuilt);

    this.root.add(lab);
  }

  private buildMineAndDwarf(): void {
    const mine = new THREE.Group();
    const cx = FPS_MINE.entranceX;
    const minX = FPS_MINE.minX;
    const maxX = FPS_MINE.maxX;
    const minZ = FPS_MINE.minZ;
    const w = maxX - minX;
    const d = FPS_MINE.entranceZ - minZ;
    const h = 6.2;

    const rockMat = new THREE.MeshStandardMaterial({ color: "#36333e", roughness: 0.96 });
    const floorMat = new THREE.MeshStandardMaterial({ color: "#282530", roughness: 0.95 });
    const timberMat = new THREE.MeshStandardMaterial({ color: "#6e4626", roughness: 0.88 });
    const lanternMat = new THREE.MeshBasicMaterial({ color: "#ffbe55" });

    // Stone cavern floor, ceiling & rock walls
    const mFloor = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 0.2, d + 3), floorMat);
    mFloor.position.set(cx, 0.04, (FPS_MINE.entranceZ + minZ) / 2);
    const mCeil = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 0.8, d + 2), rockMat);
    mCeil.position.set(cx, h + 0.3, (FPS_MINE.entranceZ + minZ) / 2 - 0.5);
    const wallL = new THREE.Mesh(new THREE.BoxGeometry(1.4, h, d + 2), rockMat);
    wallL.position.set(minX - 0.5, h / 2, (FPS_MINE.entranceZ + minZ) / 2);
    const wallR = new THREE.Mesh(new THREE.BoxGeometry(1.4, h, d + 2), rockMat);
    wallR.position.set(maxX + 0.5, h / 2, (FPS_MINE.entranceZ + minZ) / 2);
    const wallBack = new THREE.Mesh(new THREE.BoxGeometry(w + 2, h, 1.4), rockMat);
    wallBack.position.set(cx, h / 2, minZ - 0.5);
    mine.add(mFloor, mCeil, wallL, wallR, wallBack);

    // Timber entrance arch + interior support beams + warm lanterns
    for (let z = FPS_MINE.entranceZ; z >= minZ + 3; z -= 6.5) {
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 0.55), timberMat);
      postL.position.set(minX + 0.6, h / 2, z);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 0.55), timberMat);
      postR.position.set(maxX - 0.6, h / 2, z);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, 0.6), timberMat);
      beam.position.set(cx, h - 0.3, z);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), lanternMat);
      lantern.position.set(minX + 1.15, h - 1.2, z);
      mine.add(postL, postR, beam, lantern);
    }
    const mineLight1 = new THREE.PointLight("#ffad48", 2.8, 22);
    mineLight1.position.set(cx, 4.6, -2);
    const mineLight2 = new THREE.PointLight("#c478ff", 2.6, 24);
    mineLight2.position.set(cx, 4.6, -15);
    mine.add(mineLight1, mineLight2);

    // Bold Mine Entrance Sign
    const mSignTex = makeSignTexture("OLD RANCH MINE", "MINERALS · PRECIOUS ORES · BEWARE CAVE MONSTERS", "#2b1c12", "#ffd98a", "#e88b38");
    const mSign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.9), new THREE.MeshBasicMaterial({ map: mSignTex }));
    mSign.position.set(cx, h + 1.1, FPS_MINE.entranceZ + 0.55);
    mine.add(mSign);

    // 3D Dwarf NPC ("Borin") standing right outside the mine entrance
    const dwarf = new THREE.Group();
    dwarf.position.set(FPS_DWARF.x, 0, FPS_DWARF.z);
    dwarf.rotation.y = 0.35;
    const bootsMat = new THREE.MeshStandardMaterial({ color: "#3d281a", roughness: 0.9 });
    const vestMat = new THREE.MeshStandardMaterial({ color: "#7d3e24", roughness: 0.8 });
    const skinMat = new THREE.MeshStandardMaterial({ color: "#f0bfa0", roughness: 0.68 });
    const beardMat = new THREE.MeshStandardMaterial({ color: "#c95f24", roughness: 0.82 });
    const helmMat = new THREE.MeshStandardMaterial({ color: "#7a8c9e", metalness: 0.65, roughness: 0.32 });

    const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.42), bootsMat);
    bootL.position.set(-0.22, 0.14, 0);
    const bootR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.42), bootsMat);
    bootR.position.set(0.22, 0.14, 0);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.78, 12), vestMat);
    torso.position.y = 0.65;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), skinMat);
    head.position.y = 1.24;
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), skinMat);
    nose.position.set(0, 1.22, 0.34);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.72, 8), beardMat);
    beard.rotation.x = Math.PI;
    beard.position.set(0, 0.84, 0.24);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.39, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), helmMat);
    helm.position.y = 1.3;
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 10), new THREE.MeshBasicMaterial({ color: "#fff278" }));
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 1.48, 0.37);
    const lampGlow = new THREE.PointLight("#ffeb70", 1.5, 7);
    lampGlow.position.set(0, 1.5, 0.65);

    // Dwarf's trusty pickaxe
    const pick = new THREE.Group();
    pick.position.set(0.55, 0.85, 0.25);
    pick.rotation.z = -0.35;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 8), timberMat);
    const pickHead = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.12), helmMat);
    pickHead.position.y = 0.55;
    pick.add(handle, pickHead);

    // Overhead Dwarf sign
    const dSignTex = makeSignTexture("BORIN THE DWARF", "SELL PRECIOUS ORES · $55 EACH", "#26180f", "#ffe87a", "#f2a638");
    const dSign = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.82), new THREE.MeshBasicMaterial({ map: dSignTex, side: THREE.DoubleSide }));
    dSign.position.set(0, 2.38, 0);

    dwarf.add(bootL, bootR, torso, head, nose, beard, helm, lamp, lampGlow, pick, dSign);
    this.dwarfGroup = dwarf;
    mine.add(dwarf);

    this.root.add(mine);
  }

  private ensureOreMesh(id: number, x: number, z: number, kind: "mineral" | "precious", color: string): { alive: THREE.Group; rubble: THREE.Mesh } {
    const existing = this.oreMeshes.get(id);
    if (existing) return existing;

    const wrap = new THREE.Group();
    wrap.position.set(x, 0, z);
    const rockMat = new THREE.MeshStandardMaterial({ color: "#4b4a56", roughness: 0.92 });
    const crystalMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: kind === "precious" ? 0.78 : 0.35,
      metalness: kind === "precious" ? 0.35 : 0.55,
      roughness: 0.25,
    });

    const alive = new THREE.Group();
    const rockBase = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), rockMat);
    rockBase.scale.set(1.1, 0.72, 1.0);
    rockBase.position.y = 0.52;
    alive.add(rockBase);
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const spire = new THREE.Mesh(new THREE.OctahedronGeometry(kind === "precious" ? 0.44 : 0.36, 0), crystalMat);
      spire.scale.set(0.65, 1.65, 0.65);
      spire.position.set(Math.cos(ang) * 0.45, 0.95 + (i % 2) * 0.25, Math.sin(ang) * 0.45);
      spire.rotation.z = Math.cos(ang) * 0.32;
      spire.rotation.x = Math.sin(ang) * 0.32;
      alive.add(spire);
    }

    const rubble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), rockMat);
    rubble.scale.set(1.3, 0.32, 1.1);
    rubble.position.y = 0.16;
    rubble.visible = false;

    wrap.add(alive, rubble);
    this.root.add(wrap);
    const entry = { alive, rubble };
    this.oreMeshes.set(id, entry);
    return entry;
  }

  private ensureCaveMonsterMesh(id: number, kind: "cave_crawler" | "crystal_brute"): { group: THREE.Group; legs: THREE.Mesh[]; bodyMat: THREE.MeshStandardMaterial } {
    const existing = this.caveMonsterMeshes.get(id);
    if (existing) return existing;

    const group = new THREE.Group();
    const isBrute = kind === "crystal_brute";
    const scale = isBrute ? 1.45 : 1.0;
    const bodyMat = new THREE.MeshStandardMaterial({
      color: isBrute ? "#48265c" : "#3a2d44",
      emissive: isBrute ? "#3c125e" : "#1e1028",
      emissiveIntensity: 0.45,
      roughness: 0.65,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: isBrute ? "#ff3878" : "#ff6838" });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: isBrute ? "#c468ff" : "#78d8ff",
      emissive: isBrute ? "#9038e8" : "#3488c8",
      emissiveIntensity: 0.7,
    });

    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75 * scale, 0), bodyMat);
    body.scale.set(1.15, 0.85, 1.25);
    body.position.y = 0.78 * scale;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 8, 6), eyeMat);
    eyeL.position.set(-0.24 * scale, 0.92 * scale, 0.68 * scale);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 8, 6), eyeMat);
    eyeR.position.set(0.24 * scale, 0.92 * scale, 0.68 * scale);
    group.add(body, eyeL, eyeR);

    for (let i = 0; i < 3; i++) {
      const spine = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, 0.65 * scale, 5), crystalMat);
      spine.position.set((i - 1) * 0.28 * scale, 1.38 * scale, -0.15 * scale);
      spine.rotation.x = -0.25;
      group.add(spine);
    }

    const legs: THREE.Mesh[] = [];
    const legGeo = new THREE.BoxGeometry(0.14 * scale, 0.62 * scale, 0.14 * scale);
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const leg = new THREE.Mesh(legGeo, bodyMat);
      leg.position.set(side * 0.68 * scale, 0.34 * scale, (idx - 1) * 0.48 * scale);
      leg.rotation.z = side * 0.42;
      group.add(leg);
      legs.push(leg);
    }

    this.root.add(group);
    const entry = { group, legs, bodyMat };
    this.caveMonsterMeshes.set(id, entry);
    return entry;
  }

  update(
    wl: FpsWorldLifeState,
    time: number,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
  ): void {
    // 1. Dynamic Day-Cycle Sky, Fog & Sunlight (+ dark lantern-lit cavern atmosphere when inside the Mine!)
    const frac = Math.max(0, Math.min(1, wl.dayTime / FPS_DAY_DURATION));
    if (wl.inMine) {
      this.skyBg.set("#12101a");
      this.fogCol.set("#181524");
      sunLight.intensity = 0.28;
      hemiLight.intensity = 0.42;
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = 14;
        scene.fog.far = 56;
      }
    } else {
      if (frac < 0.28) {
        // Morning sunrise peach-gold -> bright morning blue
        const k = frac / 0.28;
        this.skyBg.set("#e8b688").lerp(new THREE.Color("#8ec5eb"), k);
        this.fogCol.set("#e0c29e").lerp(new THREE.Color("#b8d9c8"), k);
        this.sunCol.set("#ffd498").lerp(new THREE.Color("#fff3d4"), k);
        sunLight.intensity = 1.05 + 0.25 * k;
      } else if (frac < 0.62) {
        // Midday bright ranch sky
        this.skyBg.set("#8ec5eb");
        this.fogCol.set("#b8d9c8");
        this.sunCol.set("#fff6dc");
        sunLight.intensity = 1.3;
      } else if (frac < 0.84) {
        // Golden afternoon
        const k = (frac - 0.62) / 0.22;
        this.skyBg.set("#8ec5eb").lerp(new THREE.Color("#e89a5c"), k);
        this.fogCol.set("#b8d9c8").lerp(new THREE.Color("#d9a273"), k);
        this.sunCol.set("#fff6dc").lerp(new THREE.Color("#ffb668"), k);
        sunLight.intensity = 1.3 - 0.25 * k;
      } else {
        // Dusk twilight
        const k = (frac - 0.84) / 0.16;
        this.skyBg.set("#e89a5c").lerp(new THREE.Color("#3b3564"), k);
        this.fogCol.set("#d9a273").lerp(new THREE.Color("#48406e"), k);
        this.sunCol.set("#ffb668").lerp(new THREE.Color("#ff8855"), k);
        sunLight.intensity = 1.05 - 0.48 * k;
      }
      sunLight.color.copy(this.sunCol);
      hemiLight.intensity = frac > 0.84 ? 0.62 : 0.95;
      const sunAngle = frac * Math.PI;
      sunLight.position.set(Math.cos(sunAngle) * 46, 12 + Math.sin(sunAngle) * 38, 18);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = 82;
        scene.fog.far = 220;
      }
    }
    scene.background = this.skyBg;
    if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(this.fogCol);

    // 2. Side jobs
    for (const f of wl.fences) {
      const m = this.fenceMeshes.get(f.id);
      if (!m) continue;
      m.broken.visible = !f.repaired;
      m.fixed.visible = f.repaired;
      m.glow.visible = !f.repaired;
      if (!f.repaired) m.glow.scale.setScalar(0.95 + Math.sin(time * 4) * 0.08);
    }
    for (const h of wl.herbsPatches) {
      const m = this.herbMeshes.get(h.id);
      if (!m) continue;
      const ready = h.regrowT <= 0;
      m.group.scale.setScalar(ready ? 1.0 : 0.28);
      m.glow.visible = ready;
      if (ready) m.group.rotation.y = Math.sin(time * 1.6 + h.x) * 0.08;
    }
    this.choreGroup.position.set(wl.chorePos.x, 0, wl.chorePos.z);
    this.choreRing.visible = wl.choreCd <= 0;
    if (this.choreRing.visible) this.choreRing.scale.setScalar(0.95 + Math.sin(time * 3.8) * 0.1);

    // 3. Farm Restorations
    this.windmillBroken.visible = !wl.restored.windmill;
    this.windmillFixed.visible = wl.restored.windmill;
    if (wl.restored.windmill) this.windmillBlades.rotation.z = -time * 1.35;

    this.bridgeBroken.visible = !wl.restored.bridge;
    this.bridgeFixed.visible = wl.restored.bridge;

    this.greenhouseBroken.visible = !wl.restored.greenhouse;
    this.greenhouseFixed.visible = wl.restored.greenhouse;

    // 4. The Lab
    const built = wl.lab.tier > 0;
    this.labRuins.visible = !built;
    this.labBuilt.visible = built;
    if (built) {
      this.labTier2.visible = wl.lab.tier >= 2;
      this.labTier3.visible = wl.lab.tier >= 3;
      this.labBatchCrates.visible = wl.lab.finishedBatches > 0;
      this.labFlaskLight.intensity = wl.lab.mineralSupply > 0 && wl.lab.herbSupply > 0
        ? 2.2 + Math.sin(time * 5) * 0.5
        : 0.9;
    }

    // 5. Dwarf subtle idle bob
    this.dwarfGroup.position.y = Math.sin(time * 2.4) * 0.04;

    // 6. Ore Veins
    for (const o of wl.ores) {
      const m = this.ensureOreMesh(o.id, o.x, o.z, o.kind, o.color);
      const alive = o.hp > 0;
      m.alive.visible = alive;
      m.rubble.visible = !alive;
      if (alive) {
        const s = 0.72 + (o.hp / o.maxHp) * 0.28;
        m.alive.scale.setScalar(s);
      }
    }

    // 7. Cave Monsters
    for (const cm of wl.caveMonsters) {
      const m = this.ensureCaveMonsterMesh(cm.id, cm.kind);
      const alive = cm.hp > 0;
      m.group.visible = alive;
      if (!alive) continue;
      m.group.position.set(cm.x, 0, cm.z);
      m.group.rotation.y = cm.ang;
      m.bodyMat.emissive.set(cm.hitT > 0 ? "#ff3838" : cm.kind === "crystal_brute" ? "#3c125e" : "#1e1028");
      for (let i = 0; i < m.legs.length; i++) {
        m.legs[i].rotation.x = Math.sin(time * 9 + i * 1.4) * 0.35;
      }
    }
  }
}
