import * as THREE from "three";

/**
 * Visual scale (in meters, roughly body length/span) for each first-person 3D pest model.
 * Small bugs (mite, aphid, inchworm, gnat) stay genuinely small; the Armored Beetle is
 * larger than its previous 1.86m billboard; bosses remain towering.
 */
export const FPS_PEST_VISUAL_SCALE: Record<string, number> = {
  mite: 0.62,
  aphid: 0.58,
  inchworm: 0.60,
  gnat: 0.66,
  locust: 1.35,
  mildew: 1.60,
  caterpillar: 1.75,
  beetle: 2.25,
  queen: 2.85,
  joe: 3.40,
  king: 3.70,
};

export function getPestVisualScale(kind: string): number {
  return FPS_PEST_VISUAL_SCALE[kind] ?? 1.25;
}

export interface PestLegRig {
  pivot: THREE.Group;
  side: number; // -1 right, +1 left
  phase: number;
  baseRotY: number;
  baseRotZ: number;
  swingAmp: number;
  liftAmp: number;
}

export interface PestWingRig {
  pivot: THREE.Group;
  side: number; // -1 right, +1 left
  baseRotZ: number;
  baseRotX: number;
  flapAmp: number;
  flapSpeed: number;
  phase: number;
}

export interface PestSegmentRig {
  node: THREE.Group;
  index: number;
  baseY: number;
  baseZ: number;
  prolegs?: THREE.Group[];
}

export interface PestMaterialEntry {
  mat: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
  baseOpacity: number;
  alwaysTransparent: boolean;
  isEye: boolean;
}

export interface PestModelRig {
  kind: string;
  scale: number;
  flying: boolean;
  root: THREE.Group;
  body: THREE.Group;
  head?: THREE.Group;
  legs: PestLegRig[];
  wings: PestWingRig[];
  segments: PestSegmentRig[];
  spores: { node: THREE.Mesh; basePos: THREE.Vector3; phase: number; amp: number }[];
  mandibles: { node: THREE.Group; side: number; baseRotY: number }[];
  arms: { pivot: THREE.Group; side: number; baseRotX: number }[];
  materials: PestMaterialEntry[];
  meshCount: number;
  bodyBaseY: number;
  legSpeed: number;
  bobAmp: number;
  bobSpeed: number;
  chargeOrb?: THREE.Mesh;
  animPhase: number;
}

// Shared reusable unit geometries to keep draw memory & spawn cost tiny.
interface SharedGeos {
  sphere: THREE.SphereGeometry;
  sphereLow: THREE.SphereGeometry;
  cyl: THREE.CylinderGeometry;
  cone: THREE.ConeGeometry;
  box: THREE.BoxGeometry;
  dome: THREE.SphereGeometry;
  ring: THREE.TorusGeometry;
}

let sharedGeos: SharedGeos | null = null;
function geos(): SharedGeos {
  if (!sharedGeos) {
    sharedGeos = {
      sphere: new THREE.SphereGeometry(0.5, 14, 10),
      sphereLow: new THREE.SphereGeometry(0.5, 10, 8),
      cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
      cone: new THREE.ConeGeometry(0.5, 1, 8),
      box: new THREE.BoxGeometry(1, 1, 1),
      dome: new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      ring: new THREE.TorusGeometry(0.5, 0.12, 6, 12),
    };
  }
  return sharedGeos;
}

class RigBuilder {
  rig: PestModelRig;
  private g: SharedGeos;

  constructor(kind: string, flying: boolean, bodyBaseY: number, legSpeed: number, bobAmp: number, bobSpeed: number) {
    this.g = geos();
    const root = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = bodyBaseY;
    root.add(body);
    this.rig = {
      kind,
      scale: getPestVisualScale(kind),
      flying,
      root,
      body,
      legs: [],
      wings: [],
      segments: [],
      spores: [],
      mandibles: [],
      arms: [],
      materials: [],
      meshCount: 0,
      bodyBaseY,
      legSpeed,
      bobAmp,
      bobSpeed,
      animPhase: 0,
    };
  }

  mat(opts: {
    color: string;
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    opacity?: number;
    transparent?: boolean;
    side?: THREE.Side;
    isEye?: boolean;
  }): THREE.MeshStandardMaterial {
    const transparent = !!opts.transparent || (opts.opacity !== undefined && opts.opacity < 1);
    const m = new THREE.MeshStandardMaterial({
      color: opts.color,
      roughness: opts.roughness ?? 0.62,
      metalness: opts.metalness ?? 0.12,
      emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      transparent,
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
    });
    this.rig.materials.push({
      mat: m,
      baseEmissive: m.emissive.clone(),
      baseEmissiveIntensity: m.emissiveIntensity,
      baseOpacity: m.opacity,
      alwaysTransparent: transparent,
      isEye: !!opts.isEye,
    });
    return m;
  }

  eyeMat(): THREE.MeshStandardMaterial {
    return this.mat({
      color: "#ff2214",
      emissive: "#ff1c10",
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.1,
      isEye: true,
    });
  }

  addMesh(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number],
    rot?: [number, number, number],
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    this.rig.meshCount += 1;
    return m;
  }

  /** Jointed 2-segment insect/spider leg attached at (x, y, z) on parent. */
  addJointedLeg(
    parent: THREE.Object3D,
    mat: THREE.Material,
    opts: {
      side: number; // +1 left (+X), -1 right (-X)
      attach: [number, number, number];
      upperLen: number;
      lowerLen: number;
      thick: number;
      yaw: number;
      phase: number;
      lift?: number;
      swingAmp?: number;
      liftAmp?: number;
      kneeUp?: number;
    },
  ): void {
    const pivot = new THREE.Group();
    pivot.position.set(opts.attach[0], opts.attach[1], opts.attach[2]);
    pivot.rotation.y = opts.yaw;
    parent.add(pivot);

    const s = opts.side;
    const kneeUp = opts.kneeUp ?? 0.38;
    // Upper femur angled outward and slightly up
    const femur = new THREE.Mesh(this.g.cyl, mat);
    femur.scale.set(opts.thick, opts.upperLen, opts.thick);
    femur.position.set(s * opts.upperLen * 0.45, opts.upperLen * kneeUp * 0.42, 0);
    femur.rotation.z = s * (-Math.PI * 0.5 + kneeUp);
    pivot.add(femur);
    this.rig.meshCount += 1;

    // Knee joint bulb
    const kx = s * opts.upperLen * 0.88;
    const ky = opts.upperLen * kneeUp * 0.82;
    this.addMesh(pivot, this.g.sphereLow, mat, [kx, ky, 0], [opts.thick * 1.25, opts.thick * 1.25, opts.thick * 1.25]);

    // Lower tibia angled outward and down toward ground
    const tibia = new THREE.Mesh(this.g.cone, mat);
    tibia.scale.set(opts.thick * 0.9, opts.lowerLen, opts.thick * 0.9);
    tibia.position.set(kx + s * opts.lowerLen * 0.26, ky - opts.lowerLen * 0.45, 0);
    tibia.rotation.z = Math.PI + s * 0.46;
    pivot.add(tibia);
    this.rig.meshCount += 1;

    this.rig.legs.push({
      pivot,
      side: s,
      phase: opts.phase,
      baseRotY: opts.yaw,
      baseRotZ: 0,
      swingAmp: opts.swingAmp ?? 0.28,
      liftAmp: opts.liftAmp ?? 0.16,
    });
  }

  /** Curved antenna attached to head. */
  addAntenna(parent: THREE.Object3D, mat: THREE.Material, side: number, attach: [number, number, number], len: number, thick: number): void {
    const g = new THREE.Group();
    g.position.set(attach[0], attach[1], attach[2]);
    g.rotation.set(-0.35, side * 0.35, side * -0.25);
    parent.add(g);
    this.addMesh(g, this.g.cyl, mat, [0, len * 0.28, len * 0.28], [thick, len * 0.58, thick], [Math.PI * 0.28, 0, 0]);
    this.addMesh(g, this.g.cone, mat, [side * len * 0.08, len * 0.55, len * 0.65], [thick * 0.75, len * 0.52, thick * 0.75], [Math.PI * 0.42, 0, side * -0.18]);
  }

  /** Curved mandible/fang attached to front of head. */
  addMandible(parent: THREE.Object3D, mat: THREE.Material, side: number, attach: [number, number, number], len: number, thick: number): void {
    const g = new THREE.Group();
    g.position.set(attach[0], attach[1], attach[2]);
    const baseRotY = side * -0.22;
    g.rotation.y = baseRotY;
    parent.add(g);
    this.addMesh(g, this.g.cone, mat, [side * -len * 0.16, 0, len * 0.38], [thick * 1.15, len * 0.78, thick * 0.95], [Math.PI * 0.5, 0, side * 0.46]);
    this.rig.mandibles.push({ node: g, side, baseRotY });
  }

  /** Translucent dark-veined wing with pivot at thorax. */
  addWing(
    parent: THREE.Object3D,
    mat: THREE.Material,
    veinMat: THREE.Material,
    opts: {
      side: number;
      attach: [number, number, number];
      len: number;
      width: number;
      baseRotZ: number;
      baseRotX?: number;
      flapAmp: number;
      flapSpeed: number;
      phase?: number;
    },
  ): void {
    const pivot = new THREE.Group();
    pivot.position.set(opts.attach[0], opts.attach[1], opts.attach[2]);
    pivot.rotation.set(opts.baseRotX ?? 0.1, 0, opts.baseRotZ);
    parent.add(pivot);

    const s = opts.side;
    // Main wing blade (flattened ellipsoid)
    this.addMesh(pivot, this.g.sphereLow, mat, [s * opts.len * 0.5, 0, -opts.width * 0.08], [opts.len, 0.025, opts.width]);
    // Leading-edge dark chitin vein
    this.addMesh(pivot, this.g.cyl, veinMat, [s * opts.len * 0.48, 0.008, opts.width * 0.24], [0.028, opts.len * 0.94, 0.028], [0, 0, Math.PI * 0.5]);

    this.rig.wings.push({
      pivot,
      side: s,
      baseRotZ: opts.baseRotZ,
      baseRotX: opts.baseRotX ?? 0.1,
      flapAmp: opts.flapAmp,
      flapSpeed: opts.flapSpeed,
      phase: opts.phase ?? 0,
    });
  }

  /** Jagged dark-gold crown for Queen / King. */
  addCrown(parent: THREE.Object3D, pos: [number, number, number], radius: number, height: number): void {
    const crownMat = this.mat({ color: "#b88a1e", roughness: 0.35, metalness: 0.65, emissive: "#3a2404", emissiveIntensity: 0.3 });
    const grp = new THREE.Group();
    grp.position.set(pos[0], pos[1], pos[2]);
    parent.add(grp);
    this.addMesh(grp, this.g.ring, crownMat, [0, 0, 0], [radius * 2, radius * 2, radius * 1.4], [Math.PI * 0.5, 0, 0]);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      this.addMesh(
        grp,
        this.g.cone,
        crownMat,
        [Math.cos(a) * radius * 0.85, height * 0.55, Math.sin(a) * radius * 0.85],
        [radius * 0.34, height, radius * 0.34],
      );
    }
  }

  finish(): PestModelRig {
    const s = this.rig.scale;
    this.rig.root.scale.set(s, s, s);
    return this.rig;
  }
}

function buildMite(): PestModelRig {
  const b = new RigBuilder("mite", false, 0.34, 15, 0.035, 14);
  const g = geos();
  const bodyMat = b.mat({ color: "#681614", roughness: 0.45, metalness: 0.18 });
  const darkMat = b.mat({ color: "#2c090a", roughness: 0.52, metalness: 0.22 });
  const legMat = b.mat({ color: "#220a0a", roughness: 0.55, metalness: 0.18 });
  const eyeMat = b.eyeMat();

  // Plump dark-crimson spider abdomen with dorsal spikes
  b.addMesh(b.rig.body, g.sphere, bodyMat, [0, 0.04, -0.14], [0.66, 0.50, 0.78]);
  for (let i = 0; i < 3; i++) {
    b.addMesh(b.rig.body, g.cone, darkMat, [0, 0.28 - i * 0.03, -0.02 - i * 0.16], [0.11, 0.18, 0.11], [-0.45, 0, 0]);
  }
  // Cephalothorax + head
  const head = new THREE.Group();
  head.position.set(0, -0.02, 0.32);
  b.rig.body.add(head);
  b.rig.head = head;
  b.addMesh(head, g.sphere, darkMat, [0, 0, 0], [0.40, 0.32, 0.38]);
  // 4 glowing red spider eyes
  b.addMesh(head, g.sphereLow, eyeMat, [-0.08, 0.05, 0.17], [0.075, 0.075, 0.075]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.08, 0.05, 0.17], [0.075, 0.075, 0.075]);
  b.addMesh(head, g.sphereLow, eyeMat, [-0.15, 0.03, 0.13], [0.048, 0.048, 0.048]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.15, 0.03, 0.13], [0.048, 0.048, 0.048]);
  b.addMandible(head, legMat, -1, [-0.09, -0.06, 0.15], 0.22, 0.055);
  b.addMandible(head, legMat, 1, [0.09, -0.06, 0.15], 0.22, 0.055);

  // 8 spider legs
  const zOffs = [0.22, 0.06, -0.10, -0.26];
  const yaws = [0.42, 0.14, -0.16, -0.45];
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      b.addJointedLeg(b.rig.body, legMat, {
        side,
        attach: [side * 0.24, -0.06, zOffs[i]],
        upperLen: 0.34,
        lowerLen: 0.42,
        thick: 0.048,
        yaw: side * yaws[i],
        phase: i * 1.45 + (side > 0 ? Math.PI : 0),
        swingAmp: 0.32,
        liftAmp: 0.18,
      });
    }
  }
  return b.finish();
}

function buildAphid(): PestModelRig {
  const b = new RigBuilder("aphid", false, 0.30, 19, 0.03, 18);
  const g = geos();
  const bodyMat = b.mat({ color: "#3d6b1e", roughness: 0.42, metalness: 0.12 });
  const darkMat = b.mat({ color: "#1d3810", roughness: 0.55, metalness: 0.15 });
  const eyeMat = b.eyeMat();

  // Pear-shaped segmented abdomen + twin rear cornicles
  b.addMesh(b.rig.body, g.sphere, bodyMat, [0, 0.05, -0.20], [0.56, 0.44, 0.62]);
  b.addMesh(b.rig.body, g.sphere, bodyMat, [0, 0.02, 0.08], [0.44, 0.36, 0.44]);
  // Rear cornicle spikes
  b.addMesh(b.rig.body, g.cone, darkMat, [-0.15, 0.20, -0.46], [0.06, 0.26, 0.06], [-0.85, 0, 0.35]);
  b.addMesh(b.rig.body, g.cone, darkMat, [0.15, 0.20, -0.46], [0.06, 0.26, 0.06], [-0.85, 0, -0.35]);

  const head = new THREE.Group();
  head.position.set(0, -0.02, 0.36);
  b.rig.body.add(head);
  b.rig.head = head;
  b.addMesh(head, g.sphere, darkMat, [0, 0, 0], [0.32, 0.28, 0.34]);
  b.addMesh(head, g.sphereLow, eyeMat, [-0.09, 0.04, 0.13], [0.068, 0.068, 0.068]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.09, 0.04, 0.13], [0.068, 0.068, 0.068]);
  b.addAntenna(head, darkMat, -1, [-0.07, 0.08, 0.11], 0.42, 0.03);
  b.addAntenna(head, darkMat, 1, [0.07, 0.08, 0.11], 0.42, 0.03);

  // 6 quick slender legs
  const zOffs = [0.18, -0.02, -0.22];
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      b.addJointedLeg(b.rig.body, darkMat, {
        side,
        attach: [side * 0.19, -0.05, zOffs[i]],
        upperLen: 0.28,
        lowerLen: 0.36,
        thick: 0.038,
        yaw: side * (0.28 - i * 0.28),
        phase: i * 1.9 + (side > 0 ? Math.PI : 0),
        swingAmp: 0.36,
        liftAmp: 0.18,
      });
    }
  }
  return b.finish();
}

function buildBeetle(): PestModelRig {
  // Armored Beetle: imposing dark obsidian-indigo glossy shell, horn, mandibles, cyan armor vents
  const b = new RigBuilder("beetle", false, 0.27, 9.5, 0.024, 9.5);
  const g = geos();
  const shellMat = b.mat({ color: "#1c2038", roughness: 0.24, metalness: 0.52 });
  const armorMat = b.mat({ color: "#111322", roughness: 0.36, metalness: 0.45 });
  const ridgeMat = b.mat({ color: "#2d3559", roughness: 0.3, metalness: 0.58 });
  const cyanNodeMat = b.mat({
    color: "#52d4f0",
    emissive: "#1c8eb8",
    emissiveIntensity: 0.75,
    roughness: 0.2,
    metalness: 0.3,
  });
  const legMat = b.mat({ color: "#12131e", roughness: 0.48, metalness: 0.35 });
  const eyeMat = b.eyeMat();

  // Underbelly chassis
  b.addMesh(b.rig.body, g.sphere, armorMat, [0, -0.02, -0.06], [0.70, 0.34, 0.92]);
  // Glossy domed armored elytra (split shell with center seam)
  b.addMesh(b.rig.body, g.dome, shellMat, [-0.03, 0.02, -0.10], [0.74, 0.72, 0.96], [0, 0, 0.05]);
  b.addMesh(b.rig.body, g.dome, shellMat, [0.03, 0.02, -0.10], [0.74, 0.72, 0.96], [0, 0, -0.05]);
  // Raised center seam ridge + side armor ribs
  b.addMesh(b.rig.body, g.box, armorMat, [0, 0.28, -0.12], [0.04, 0.14, 0.78]);
  for (let i = 0; i < 3; i++) {
    b.addMesh(b.rig.body, g.cone, ridgeMat, [0, 0.38 - i * 0.04, 0.05 - i * 0.20], [0.12, 0.16, 0.14], [-0.45, 0, 0]);
  }
  // Glowing cyan armor spots on the flanks (homage to 2D beetle spots, monsterized)
  b.addMesh(b.rig.body, g.sphereLow, cyanNodeMat, [-0.28, 0.22, -0.22], [0.14, 0.10, 0.18], [0, 0, 0.4]);
  b.addMesh(b.rig.body, g.sphereLow, cyanNodeMat, [0.28, 0.22, -0.22], [0.14, 0.10, 0.18], [0, 0, -0.4]);

  // Heavy pronotum shield + horned head
  const head = new THREE.Group();
  head.position.set(0, 0.02, 0.40);
  b.rig.body.add(head);
  b.rig.head = head;
  b.addMesh(head, g.sphere, ridgeMat, [0, 0.06, -0.06], [0.54, 0.42, 0.38]);
  b.addMesh(head, g.sphere, armorMat, [0, -0.02, 0.12], [0.38, 0.30, 0.36]);
  // Curved rhino horn
  b.addMesh(head, g.cone, ridgeMat, [0, 0.16, 0.24], [0.11, 0.34, 0.11], [0.65, 0, 0]);
  // Glowing red eyes
  b.addMesh(head, g.sphereLow, eyeMat, [-0.13, 0.04, 0.22], [0.085, 0.075, 0.085]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.13, 0.04, 0.22], [0.085, 0.075, 0.085]);
  // Twin heavy jagged mandibles
  b.addMandible(head, ridgeMat, -1, [-0.12, -0.07, 0.22], 0.28, 0.08);
  b.addMandible(head, ridgeMat, 1, [0.12, -0.07, 0.22], 0.28, 0.08);

  // 6 heavy armored jointed legs
  const zOffs = [0.22, -0.04, -0.30];
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      b.addJointedLeg(b.rig.body, legMat, {
        side,
        attach: [side * 0.32, -0.04, zOffs[i]],
        upperLen: 0.28,
        lowerLen: 0.34,
        thick: 0.088,
        yaw: side * (0.34 - i * 0.34),
        phase: i * 1.9 + (side > 0 ? Math.PI : 0),
        swingAmp: 0.24,
        liftAmp: 0.14,
        kneeUp: 0.32,
      });
    }
  }
  return b.finish();
}

function buildCaterpillar(): PestModelRig {
  const b = new RigBuilder("caterpillar", false, 0.24, 10, 0.015, 10);
  const g = geos();
  const segMat = b.mat({ color: "#8c4a0a", roughness: 0.55, metalness: 0.1 });
  const bandMat = b.mat({ color: "#341806", roughness: 0.65, metalness: 0.15 });
  const headMat = b.mat({ color: "#5c2a08", roughness: 0.48, metalness: 0.16 });
  const spikeMat = b.mat({ color: "#221006", roughness: 0.5, metalness: 0.2 });
  const eyeMat = b.eyeMat();

  // 5 articulated segments (index 0 = head at front, 4 = tail at back)
  const count = 5;
  for (let i = 0; i < count; i++) {
    const seg = new THREE.Group();
    const baseZ = 0.46 - i * 0.23;
    const baseY = 0;
    seg.position.set(0, baseY, baseZ);
    b.rig.body.add(seg);

    const r = i === 0 ? 0.31 : i === count - 1 ? 0.25 : 0.30;
    b.addMesh(seg, g.sphere, i === 0 ? headMat : segMat, [0, 0, 0], [r * 1.05, r * 0.98, r * 1.05]);
    if (i > 0) {
      // Dark segment band + dorsal monster bristles
      b.addMesh(seg, g.ring, bandMat, [0, 0, 0.07], [r * 0.95, r * 0.95, 0.5]);
      b.addMesh(seg, g.cone, spikeMat, [-0.07, r * 0.52, 0], [0.06, 0.16, 0.06], [0, 0, 0.3]);
      b.addMesh(seg, g.cone, spikeMat, [0.07, r * 0.52, 0], [0.06, 0.16, 0.06], [0, 0, -0.3]);
    } else {
      b.rig.head = seg;
      b.addMesh(seg, g.sphereLow, eyeMat, [-0.09, 0.05, 0.14], [0.07, 0.07, 0.07]);
      b.addMesh(seg, g.sphereLow, eyeMat, [0.09, 0.05, 0.14], [0.07, 0.07, 0.07]);
      b.addAntenna(seg, spikeMat, -1, [-0.07, 0.11, 0.10], 0.24, 0.032);
      b.addAntenna(seg, spikeMat, 1, [0.07, 0.11, 0.10], 0.24, 0.032);
      b.addMandible(seg, spikeMat, -1, [-0.07, -0.07, 0.14], 0.16, 0.048);
      b.addMandible(seg, spikeMat, 1, [0.07, -0.07, 0.14], 0.16, 0.048);
    }

    // Prolegs underneath
    const prolegs: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const pl = new THREE.Group();
      pl.position.set(side * 0.11, -0.10, 0);
      seg.add(pl);
      b.addMesh(pl, g.cyl, bandMat, [0, -0.07, 0], [0.055, 0.14, 0.055]);
      prolegs.push(pl);
    }

    b.rig.segments.push({ node: seg, index: i, baseY, baseZ, prolegs });
  }
  return b.finish();
}

function buildInchworm(): PestModelRig {
  const b = new RigBuilder("inchworm", false, 0.20, 12, 0.01, 12);
  const g = geos();
  const segMat = b.mat({ color: "#3f7a1c", roughness: 0.5, metalness: 0.08 });
  const darkMat = b.mat({ color: "#1c3c0c", roughness: 0.58, metalness: 0.12 });
  const eyeMat = b.eyeMat();

  const count = 4;
  for (let i = 0; i < count; i++) {
    const seg = new THREE.Group();
    const baseZ = 0.36 - i * 0.24;
    seg.position.set(0, 0, baseZ);
    b.rig.body.add(seg);
    const r = i === 0 ? 0.24 : 0.22;
    b.addMesh(seg, g.sphere, i === 0 ? darkMat : segMat, [0, 0, 0], [r, r, r * 1.3]);
    if (i === 0) {
      b.rig.head = seg;
      b.addMesh(seg, g.sphereLow, eyeMat, [-0.07, 0.04, 0.12], [0.06, 0.06, 0.06]);
      b.addMesh(seg, g.sphereLow, eyeMat, [0.07, 0.04, 0.12], [0.06, 0.06, 0.06]);
      b.addAntenna(seg, darkMat, -1, [-0.05, 0.08, 0.09], 0.20, 0.028);
      b.addAntenna(seg, darkMat, 1, [0.05, 0.08, 0.09], 0.20, 0.028);
    } else {
      b.addMesh(seg, g.ring, darkMat, [0, 0, 0.06], [r * 0.85, r * 0.85, 0.4]);
    }
    b.rig.segments.push({ node: seg, index: i, baseY: 0, baseZ });
  }
  return b.finish();
}

function buildGnat(): PestModelRig {
  const b = new RigBuilder("gnat", true, 0, 22, 0.06, 16);
  const g = geos();
  const bodyMat = b.mat({ color: "#3d2850", roughness: 0.46, metalness: 0.18 });
  const darkMat = b.mat({ color: "#1c1228", roughness: 0.55, metalness: 0.2 });
  const wingMat = b.mat({
    color: "#8e82a8",
    roughness: 0.25,
    metalness: 0.1,
    opacity: 0.52,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const eyeMat = b.eyeMat();

  // Hunched thorax + tapered abdomen
  b.addMesh(b.rig.body, g.sphere, bodyMat, [0, 0.04, 0.02], [0.34, 0.32, 0.44]);
  b.addMesh(b.rig.body, g.cone, darkMat, [0, -0.02, -0.34], [0.24, 0.54, 0.24], [-Math.PI * 0.55, 0, 0]);

  const head = new THREE.Group();
  head.position.set(0, -0.02, 0.28);
  b.rig.body.add(head);
  b.rig.head = head;
  b.addMesh(head, g.sphere, darkMat, [0, 0, 0], [0.26, 0.24, 0.26]);
  b.addMesh(head, g.sphereLow, eyeMat, [-0.07, 0.03, 0.11], [0.065, 0.065, 0.065]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.07, 0.03, 0.11], [0.065, 0.065, 0.065]);
  b.addAntenna(head, darkMat, -1, [-0.05, 0.08, 0.08], 0.36, 0.024);
  b.addAntenna(head, darkMat, 1, [0.05, 0.08, 0.08], 0.36, 0.024);

  // Rapidly flapping dark-veined wings
  for (const side of [-1, 1]) {
    b.addWing(b.rig.body, wingMat, darkMat, {
      side,
      attach: [side * 0.14, 0.15, 0.02],
      len: 0.72,
      width: 0.28,
      baseRotZ: side * 0.25,
      flapAmp: 0.72,
      flapSpeed: 34,
    });
  }

  // 6 dangling legs
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      b.addJointedLeg(b.rig.body, darkMat, {
        side,
        attach: [side * 0.12, -0.10, 0.10 - i * 0.12],
        upperLen: 0.20,
        lowerLen: 0.32,
        thick: 0.026,
        yaw: side * (0.2 - i * 0.25),
        phase: i * 1.6 + (side > 0 ? Math.PI : 0),
        swingAmp: 0.16,
        liftAmp: 0.12,
        kneeUp: -0.15,
      });
    }
  }
  return b.finish();
}

function buildMildew(): PestModelRig {
  const b = new RigBuilder("mildew", false, 0.42, 6, 0.06, 4.5);
  const g = geos();
  const coreMat = b.mat({ color: "#9c947e", roughness: 0.88, metalness: 0.02 });
  const puffMat = b.mat({ color: "#b8b098", roughness: 0.92, metalness: 0.02 });
  const tendrilMat = b.mat({ color: "#585242", roughness: 0.85, metalness: 0.05 });
  const eyeMat = b.eyeMat();

  // Central fungal spore mass
  b.addMesh(b.rig.body, g.sphere, coreMat, [0, 0.02, 0], [0.72, 0.58, 0.68]);

  // Orbiting / pulsing 3D spore lobes
  const offsets: [number, number, number, number][] = [
    [-0.32, 0.14, 0.12, 0.38],
    [0.32, 0.12, 0.10, 0.36],
    [-0.22, 0.22, -0.24, 0.34],
    [0.24, 0.20, -0.22, 0.35],
    [0, 0.30, -0.05, 0.40],
    [0, -0.12, -0.32, 0.34],
  ];
  offsets.forEach(([x, y, z, r], idx) => {
    const m = b.addMesh(b.rig.body, g.sphereLow, puffMat, [x, y, z], [r, r * 0.88, r]);
    b.rig.spores.push({ node: m, basePos: new THREE.Vector3(x, y, z), phase: idx * 1.15, amp: 0.055 });
  });

  // Creepy dark root tendrils underneath
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.addMesh(
      b.rig.body,
      g.cone,
      tendrilMat,
      [Math.cos(a) * 0.24, -0.24, Math.sin(a) * 0.24],
      [0.09, 0.32, 0.09],
      [Math.PI + Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25],
    );
  }

  // Eerie glowing red eyes peering out of the fungal cloud
  b.addMesh(b.rig.body, g.sphereLow, eyeMat, [-0.14, 0.05, 0.32], [0.10, 0.09, 0.08]);
  b.addMesh(b.rig.body, g.sphereLow, eyeMat, [0.14, 0.05, 0.32], [0.10, 0.09, 0.08]);
  return b.finish();
}

function buildQueen(): PestModelRig {
  const b = new RigBuilder("queen", false, 0.38, 9, 0.032, 8);
  const g = geos();
  const abMat = b.mat({ color: "#5e0e2c", roughness: 0.36, metalness: 0.22 });
  const darkMat = b.mat({ color: "#280614", roughness: 0.45, metalness: 0.28 });
  const legMat = b.mat({ color: "#1c0610", roughness: 0.5, metalness: 0.24 });
  const eyeMat = b.eyeMat();

  // Huge bloated burgundy spider abdomen + dorsal spines
  b.addMesh(b.rig.body, g.sphere, abMat, [0, 0.12, -0.24], [0.76, 0.62, 0.88]);
  for (let i = 0; i < 4; i++) {
    b.addMesh(b.rig.body, g.cone, darkMat, [0, 0.42 - i * 0.04, -0.04 - i * 0.16], [0.12, 0.22, 0.12], [-0.4, 0, 0]);
  }
  // Armored thorax + fanged head + jagged dark-gold crown
  const head = new THREE.Group();
  head.position.set(0, 0.04, 0.34);
  b.rig.body.add(head);
  b.rig.head = head;
  b.addMesh(head, g.sphere, darkMat, [0, 0, 0], [0.46, 0.40, 0.44]);
  b.addCrown(head, [0, 0.22, -0.02], 0.18, 0.22);
  // 4 glowing red eyes
  b.addMesh(head, g.sphereLow, eyeMat, [-0.10, 0.04, 0.20], [0.085, 0.08, 0.08]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.10, 0.04, 0.20], [0.085, 0.08, 0.08]);
  b.addMesh(head, g.sphereLow, eyeMat, [-0.18, 0.02, 0.14], [0.055, 0.055, 0.055]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.18, 0.02, 0.14], [0.055, 0.055, 0.055]);
  b.addMandible(head, legMat, -1, [-0.12, -0.08, 0.19], 0.28, 0.075);
  b.addMandible(head, legMat, 1, [0.12, -0.08, 0.19], 0.28, 0.075);

  // 8 long spider legs
  const zOffs = [0.24, 0.06, -0.14, -0.34];
  const yaws = [0.44, 0.15, -0.15, -0.44];
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      b.addJointedLeg(b.rig.body, legMat, {
        side,
        attach: [side * 0.28, -0.05, zOffs[i]],
        upperLen: 0.42,
        lowerLen: 0.50,
        thick: 0.058,
        yaw: side * yaws[i],
        phase: i * 1.45 + (side > 0 ? Math.PI : 0),
        swingAmp: 0.26,
        liftAmp: 0.16,
      });
    }
  }
  return b.finish();
}

function buildLocust(): PestModelRig {
  const b = new RigBuilder("locust", true, 0, 14, 0.07, 10);
  const g = geos();
  const bodyMat = b.mat({ color: "#3d5e18", roughness: 0.45, metalness: 0.16 });
  const armorMat = b.mat({ color: "#22360c", roughness: 0.4, metalness: 0.24 });
  const wingMat = b.mat({
    color: "#769838",
    roughness: 0.35,
    metalness: 0.12,
    opacity: 0.72,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const eyeMat = b.eyeMat();

  // Elongated armored thorax + segmented abdomen
  b.addMesh(b.rig.body, g.sphere, armorMat, [0, 0.04, 0.10], [0.36, 0.34, 0.48]);
  b.addMesh(b.rig.body, g.cone, bodyMat, [0, -0.02, -0.34], [0.30, 0.72, 0.28], [-Math.PI * 0.52, 0, 0]);

  const head = new THREE.Group();
  head.position.set(0, 0.02, 0.40);
  b.rig.body.add(head);
  b.rig.head = head;
  b.addMesh(head, g.sphere, armorMat, [0, 0, 0], [0.30, 0.34, 0.30]);
  b.addMesh(head, g.sphereLow, eyeMat, [-0.10, 0.05, 0.12], [0.075, 0.09, 0.07]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.10, 0.05, 0.12], [0.075, 0.09, 0.07]);
  b.addAntenna(head, armorMat, -1, [-0.07, 0.14, 0.08], 0.46, 0.028);
  b.addAntenna(head, armorMat, 1, [0.07, 0.14, 0.08], 0.46, 0.028);
  b.addMandible(head, armorMat, -1, [-0.07, -0.09, 0.11], 0.18, 0.048);
  b.addMandible(head, armorMat, 1, [0.07, -0.09, 0.11], 0.18, 0.048);

  // Large flapping leathery wings
  for (const side of [-1, 1]) {
    b.addWing(b.rig.body, wingMat, armorMat, {
      side,
      attach: [side * 0.15, 0.16, 0.08],
      len: 0.92,
      width: 0.34,
      baseRotZ: side * 0.20,
      flapAmp: 0.65,
      flapSpeed: 22,
    });
  }

  // 4 forelegs + 2 larger hind jumping legs
  for (let i = 0; i < 3; i++) {
    const isHind = i === 2;
    for (const side of [-1, 1]) {
      b.addJointedLeg(b.rig.body, armorMat, {
        side,
        attach: [side * 0.15, -0.10, 0.20 - i * 0.20],
        upperLen: isHind ? 0.42 : 0.24,
        lowerLen: isHind ? 0.48 : 0.28,
        thick: isHind ? 0.06 : 0.036,
        yaw: side * (0.25 - i * 0.35),
        phase: i * 1.8 + (side > 0 ? Math.PI : 0),
        swingAmp: 0.18,
        liftAmp: 0.15,
        kneeUp: isHind ? 0.58 : -0.1,
      });
    }
  }
  return b.finish();
}

function buildKing(): PestModelRig {
  const b = new RigBuilder("king", true, 0, 10, 0.09, 7.5);
  const g = geos();
  const bodyMat = b.mat({ color: "#2b4d12", roughness: 0.38, metalness: 0.28 });
  const armorMat = b.mat({ color: "#152608", roughness: 0.32, metalness: 0.38 });
  const wingMat = b.mat({
    color: "#6b8c26",
    roughness: 0.32,
    metalness: 0.18,
    opacity: 0.78,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const eyeMat = b.eyeMat();

  // Massive armored thorax & ribbed abdomen
  b.addMesh(b.rig.body, g.sphere, armorMat, [0, 0.08, 0.08], [0.58, 0.52, 0.64]);
  b.addMesh(b.rig.body, g.sphere, bodyMat, [0, -0.02, -0.34], [0.48, 0.42, 0.72]);
  for (let i = 0; i < 4; i++) {
    b.addMesh(b.rig.body, g.cone, armorMat, [0, 0.34 - i * 0.05, 0.14 - i * 0.18], [0.13, 0.24, 0.13], [-0.4, 0, 0]);
  }

  // Horned royal head + jagged golden crown
  const head = new THREE.Group();
  head.position.set(0, 0.06, 0.48);
  b.rig.body.add(head);
  b.rig.head = head;
  b.addMesh(head, g.sphere, armorMat, [0, 0, 0], [0.42, 0.42, 0.40]);
  b.addCrown(head, [0, 0.24, -0.02], 0.18, 0.24);
  b.addMesh(head, g.sphereLow, eyeMat, [-0.12, 0.04, 0.17], [0.10, 0.10, 0.09]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.12, 0.04, 0.17], [0.10, 0.10, 0.09]);
  b.addMandible(head, armorMat, -1, [-0.12, -0.10, 0.16], 0.30, 0.08);
  b.addMandible(head, armorMat, 1, [0.12, -0.10, 0.16], 0.30, 0.08);
  b.addAntenna(head, armorMat, -1, [-0.10, 0.16, 0.10], 0.50, 0.036);
  b.addAntenna(head, armorMat, 1, [0.10, 0.16, 0.10], 0.50, 0.036);

  // 4 huge layered wings
  for (const side of [-1, 1]) {
    b.addWing(b.rig.body, wingMat, armorMat, {
      side,
      attach: [side * 0.22, 0.22, 0.10],
      len: 1.05,
      width: 0.40,
      baseRotZ: side * 0.22,
      flapAmp: 0.58,
      flapSpeed: 16,
      phase: 0,
    });
    b.addWing(b.rig.body, wingMat, armorMat, {
      side,
      attach: [side * 0.20, 0.16, -0.10],
      len: 0.85,
      width: 0.32,
      baseRotZ: side * 0.12,
      flapAmp: 0.52,
      flapSpeed: 16,
      phase: 0.55,
    });
  }

  // 6 heavy spiked legs
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      b.addJointedLeg(b.rig.body, armorMat, {
        side,
        attach: [side * 0.24, -0.14, 0.22 - i * 0.22],
        upperLen: 0.36,
        lowerLen: 0.44,
        thick: 0.068,
        yaw: side * (0.30 - i * 0.32),
        phase: i * 1.7 + (side > 0 ? Math.PI : 0),
        swingAmp: 0.18,
        liftAmp: 0.16,
        kneeUp: i === 2 ? 0.45 : -0.12,
      });
    }
  }
  return b.finish();
}

function buildJoe(): PestModelRig {
  // Joe Boss: imposing menacing 3D figure with dark overalls, wide weathered straw hat, red eyes, metal blade/tool
  const b = new RigBuilder("joe", false, 0.48, 7.5, 0.035, 7.5);
  const g = geos();
  const coatMat = b.mat({ color: "#2c241d", roughness: 0.72, metalness: 0.1 });
  const skinMat = b.mat({ color: "#8c5c3e", roughness: 0.65, metalness: 0.05 });
  const hatMat = b.mat({ color: "#8c6d28", roughness: 0.78, metalness: 0.05 });
  const bandMat = b.mat({ color: "#3d1610", roughness: 0.6, metalness: 0.1 });
  const metalMat = b.mat({ color: "#8e9aa6", roughness: 0.28, metalness: 0.78 });
  const bootMat = b.mat({ color: "#1a130e", roughness: 0.65, metalness: 0.15 });
  const eyeMat = b.eyeMat();

  // Broad torso
  b.addMesh(b.rig.body, g.cyl, coatMat, [0, 0.06, 0], [0.46, 0.50, 0.32]);
  b.addMesh(b.rig.body, g.sphere, coatMat, [0, 0.26, 0], [0.54, 0.22, 0.34]);

  // Head + weathered straw hat + glowing red eyes under brim
  const head = new THREE.Group();
  head.position.set(0, 0.44, 0.02);
  b.rig.body.add(head);
  b.rig.head = head;
  b.addMesh(head, g.sphere, skinMat, [0, 0, 0], [0.28, 0.30, 0.28]);
  // Straw hat brim + crown + band
  b.addMesh(head, g.cyl, hatMat, [0, 0.13, 0], [0.68, 0.045, 0.64]);
  b.addMesh(head, g.cyl, hatMat, [0, 0.23, 0], [0.34, 0.18, 0.34]);
  b.addMesh(head, g.cyl, bandMat, [0, 0.165, 0], [0.355, 0.045, 0.355]);
  // Glowing red eyes peering from under the hat brim
  b.addMesh(head, g.sphereLow, eyeMat, [-0.07, 0.03, 0.13], [0.055, 0.045, 0.05]);
  b.addMesh(head, g.sphereLow, eyeMat, [0.07, 0.03, 0.13], [0.055, 0.045, 0.05]);

  // Arms (right arm holds metallic blade/tool)
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.29, 0.24, 0);
    b.rig.body.add(arm);
    b.addMesh(arm, g.cyl, coatMat, [0, -0.18, 0.03], [0.14, 0.38, 0.14], [0.18, 0, 0]);
    b.addMesh(arm, g.sphereLow, skinMat, [0, -0.38, 0.07], [0.12, 0.12, 0.12]);
    if (side < 0) {
      // Heavy metal weapon/tool in right hand
      b.addMesh(arm, g.box, metalMat, [0, -0.38, 0.28], [0.06, 0.16, 0.38]);
    }
    b.rig.arms.push({ pivot: arm, side, baseRotX: side < 0 ? -0.35 : 0 });
  }

  // Striding legs/boots
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.13, -0.16, 0);
    b.rig.body.add(pivot);
    b.addMesh(pivot, g.cyl, coatMat, [0, -0.14, 0], [0.15, 0.28, 0.15]);
    b.addMesh(pivot, g.box, bootMat, [0, -0.29, 0.04], [0.16, 0.10, 0.24]);
    b.rig.legs.push({
      pivot,
      side,
      phase: side > 0 ? 0 : Math.PI,
      baseRotY: 0,
      baseRotZ: 0,
      swingAmp: 0.48,
      liftAmp: 0,
    });
  }
  return b.finish();
}

export function buildPestModel(kind: string, flying: boolean): PestModelRig {
  let rig: PestModelRig;
  switch (kind) {
    case "mite": rig = buildMite(); break;
    case "aphid": rig = buildAphid(); break;
    case "beetle": rig = buildBeetle(); break;
    case "caterpillar": rig = buildCaterpillar(); break;
    case "inchworm": rig = buildInchworm(); break;
    case "gnat": rig = buildGnat(); break;
    case "mildew": rig = buildMildew(); break;
    case "queen": rig = buildQueen(); break;
    case "locust": rig = buildLocust(); break;
    case "king": rig = buildKing(); break;
    case "joe": rig = buildJoe(); break;
    default: rig = buildMite(); break;
  }
  if (kind === "beetle" || kind === "queen" || kind === "king" || kind === "joe") {
    const col = kind === "beetle" ? "#4ae8ff" : kind === "queen" ? "#ff4080" : "#b8ff38";
    const orbMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: new THREE.Color(col),
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.92,
    });
    const orb = new THREE.Mesh(geos().sphereLow, orbMat);
    orb.position.set(0, kind === "joe" ? 0.35 : 0.08, kind === "joe" ? 0.42 : 0.68);
    orb.scale.set(0.01, 0.01, 0.01);
    orb.visible = false;
    rig.body.add(orb);
    rig.chargeOrb = orb;
    rig.materials.push({
      mat: orbMat,
      baseEmissive: orbMat.emissive.clone(),
      baseEmissiveIntensity: 2.2,
      baseOpacity: 0.92,
      alwaysTransparent: true,
      isEye: true,
    });
  }
  return rig;
}

/**
 * Animate a 3D pest rig for the current frame.
 * Handles walking legs, flapping wings, segmented caterpillar/inchworm motion,
 * spore pulsing, mandible twitching, hurt flash, and camo opacity.
 */
export function animatePestModel(
  rig: PestModelRig,
  time: number,
  seed: number,
  opts: { hurt: boolean; camoHidden: boolean; moving: boolean; slowFactor: number; chargeT?: number },
): void {
  const speedMul = (opts.moving ? 1.0 : 0.25) * Math.max(0.35, opts.slowFactor);
  const t = time * speedMul + seed * 1.37;
  rig.animPhase = t;

  const chargeT = opts.chargeT ?? 0;
  // Body bob & subtle side-to-side roll while walking/hovering, plus physical rearing during ranged charge-up
  if (!rig.flying) {
    rig.body.position.y = rig.bodyBaseY + Math.abs(Math.sin(t * rig.bobSpeed)) * rig.bobAmp + chargeT * 0.16;
    rig.body.rotation.z = Math.sin(t * rig.bobSpeed * 0.5) * 0.045;
    rig.body.rotation.x = -chargeT * 0.42;
  } else {
    rig.body.position.y = Math.sin(t * rig.bobSpeed) * rig.bobAmp + chargeT * 0.18;
    rig.body.rotation.x = 0.08 + Math.sin(t * rig.bobSpeed * 0.6) * 0.06 - chargeT * 0.36;
  }
  const swell = chargeT > 0 ? 1 + chargeT * 0.14 + Math.sin(time * 28) * 0.035 : 1;
  rig.body.scale.set(swell, swell, swell);
  if (rig.chargeOrb) {
    if (chargeT > 0.01) {
      rig.chargeOrb.visible = true;
      const os = 0.14 + chargeT * 0.44 + Math.sin(time * 32) * 0.05;
      rig.chargeOrb.scale.set(os, os, os);
    } else {
      rig.chargeOrb.visible = false;
    }
  }

  // Walking / striding legs
  if (rig.kind === "joe") {
    for (const leg of rig.legs) {
      leg.pivot.rotation.x = Math.sin(t * rig.legSpeed + leg.phase) * leg.swingAmp;
    }
    for (const arm of rig.arms) {
      arm.pivot.rotation.x = arm.baseRotX + Math.sin(t * rig.legSpeed + (arm.side > 0 ? Math.PI : 0)) * 0.38;
    }
  } else {
    for (const leg of rig.legs) {
      const cyc = t * rig.legSpeed + leg.phase;
      leg.pivot.rotation.y = leg.baseRotY + Math.sin(cyc) * leg.swingAmp;
      leg.pivot.rotation.z = leg.baseRotZ + Math.max(0, Math.cos(cyc)) * leg.liftAmp * leg.side;
    }
  }

  // Flapping wings
  for (const w of rig.wings) {
    const fl = Math.sin(time * w.flapSpeed + seed * 2.1 + w.phase) * w.flapAmp;
    w.pivot.rotation.z = w.baseRotZ + w.side * fl;
    w.pivot.rotation.x = w.baseRotX + Math.cos(time * w.flapSpeed + seed * 2.1 + w.phase) * 0.14;
  }

  // Segmented motion for caterpillar & inchworm
  if (rig.segments.length > 0) {
    if (rig.kind === "inchworm") {
      // Classic looping arch: middle segments rise sharply while ends draw together
      const loop = (Math.sin(t * 7.5) + 1) * 0.5; // 0..1
      for (const seg of rig.segments) {
        const midWeight = seg.index === 1 || seg.index === 2 ? 1.0 : 0.0;
        seg.node.position.y = seg.baseY + midWeight * loop * 0.24;
        const compress = (seg.index - 1.5) * -loop * 0.075;
        seg.node.position.z = seg.baseZ + compress;
      }
    } else {
      // Caterpillar wave undulation front-to-back + proleg pedaling
      for (const seg of rig.segments) {
        const w = t * 8.5 - seg.index * 0.95;
        seg.node.position.y = seg.baseY + Math.max(0, Math.sin(w)) * 0.11;
        seg.node.position.x = Math.sin(w * 0.5) * 0.045;
        if (seg.prolegs) {
          for (let p = 0; p < seg.prolegs.length; p++) {
            seg.prolegs[p].rotation.x = Math.sin(w + p * Math.PI) * 0.45;
          }
        }
      }
    }
  }

  // Pulsing spore lobes (Powdery Mildew)
  for (const sp of rig.spores) {
    const p = time * 3.8 + sp.phase + seed;
    sp.node.position.set(
      sp.basePos.x + Math.cos(p) * sp.amp,
      sp.basePos.y + Math.sin(p * 1.3) * sp.amp,
      sp.basePos.z + Math.sin(p * 0.9) * sp.amp,
    );
  }

  // Subtle mandible twitch
  for (const m of rig.mandibles) {
    m.node.rotation.y = m.baseRotY + m.side * Math.sin(time * 9 + seed) * 0.14;
  }

  // Hurt flash + camo opacity
  const targetOpacity = opts.camoHidden ? 0.34 : 1.0;
  for (const entry of rig.materials) {
    if (!entry.isEye) {
      if (opts.hurt) {
        entry.mat.emissive.set("#d82818");
        entry.mat.emissiveIntensity = 0.72;
      } else {
        entry.mat.emissive.copy(entry.baseEmissive);
        entry.mat.emissiveIntensity = entry.baseEmissiveIntensity;
      }
    }
    const desiredOp = entry.alwaysTransparent ? entry.baseOpacity * targetOpacity : targetOpacity;
    const needTransparent = entry.alwaysTransparent || desiredOp < 0.99;
    if (entry.mat.transparent !== needTransparent) {
      entry.mat.transparent = needTransparent;
      entry.mat.needsUpdate = true;
    }
    entry.mat.opacity = desiredOp;
  }
}

export function disposePestModel(rig: PestModelRig): void {
  for (const entry of rig.materials) {
    entry.mat.dispose();
  }
}
