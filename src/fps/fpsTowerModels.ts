import * as THREE from "three";

function mat(color: string, opts?: { roughness?: number; metalness?: number; emissive?: string; emissiveIntensity?: number; transparent?: boolean; opacity?: number; side?: THREE.Side }): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.62,
    metalness: opts?.metalness ?? 0.12,
    emissive: opts?.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
    transparent: opts?.transparent ?? false,
    opacity: opts?.opacity ?? 1,
    side: opts?.side ?? THREE.FrontSide,
  });
}

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, pos: [number, number, number], rot?: [number, number, number], scale?: [number, number, number]): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(pos[0], pos[1], pos[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  parent.add(mesh);
  return mesh;
}

/** Detailed, crafted 3D tower model for each of the 12 tower types in first-person mode. */
export function buildDetailedTowerMesh(kind: string, fallbackHex: string): THREE.Group {
  const g = new THREE.Group();
  const wood = mat("#744e2b", { roughness: 0.78 });
  const darkWood = mat("#4a3019", { roughness: 0.82 });
  const metal = mat("#5e6670", { roughness: 0.32, metalness: 0.68 });
  const brass = mat("#c89b3c", { roughness: 0.3, metalness: 0.72 });

  if (kind === "ladybug") {
    // Woven golden straw dome nest + entrance hole + 3 glossy red/black 3D ladybugs perched on top
    const straw = mat("#cfa454", { roughness: 0.85 });
    const strawDark = mat("#9b732e", { roughness: 0.88 });
    const red = mat("#d6281c", { roughness: 0.25, metalness: 0.15 });
    const black = mat("#181414", { roughness: 0.4 });
    add(g, new THREE.CylinderGeometry(0.76, 0.86, 0.22, 16), darkWood, [0, 0.11, 0]);
    add(g, new THREE.SphereGeometry(0.72, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), straw, [0, 0.18, 0]);
    add(g, new THREE.TorusGeometry(0.66, 0.07, 6, 16), strawDark, [0, 0.28, 0], [Math.PI / 2, 0, 0]);
    add(g, new THREE.TorusGeometry(0.52, 0.06, 6, 16), strawDark, [0, 0.54, 0], [Math.PI / 2, 0, 0]);
    add(g, new THREE.SphereGeometry(0.24, 10, 8), black, [0, 0.42, 0.58], undefined, [1, 0.75, 0.5]);
    // 3 little 3D ladybugs on the nest
    const spots: [number, number, number, number][] = [[0.25, 0.84, 0.18, 0.4], [-0.28, 0.78, 0.22, -0.5], [0.02, 0.90, -0.18, 2.2]];
    for (const [lx, ly, lz, ry] of spots) {
      const bug = new THREE.Group();
      bug.position.set(lx, ly, lz);
      bug.rotation.y = ry;
      add(bug, new THREE.SphereGeometry(0.14, 10, 8), red, [0, 0, 0], undefined, [1, 0.68, 1.15]);
      add(bug, new THREE.SphereGeometry(0.07, 8, 6), black, [0, -0.01, 0.13]);
      add(bug, new THREE.SphereGeometry(0.04, 6, 6), black, [-0.05, 0.07, -0.02]);
      add(bug, new THREE.SphereGeometry(0.04, 6, 6), black, [0.05, 0.07, -0.02]);
      g.add(bug);
    }
    return g;
  }

  if (kind === "neem") {
    // Pressurized copper/green oil tank on wooden tripod with brass hose & rotating mist nozzle
    const tankGreen = mat("#4b7d26", { roughness: 0.35, metalness: 0.35 });
    const copper = mat("#b86832", { roughness: 0.32, metalness: 0.65 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      add(g, new THREE.CylinderGeometry(0.06, 0.08, 1.0, 8), wood, [Math.cos(a) * 0.42, 0.46, Math.sin(a) * 0.42], [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3]);
    }
    add(g, new THREE.CylinderGeometry(0.42, 0.44, 0.92, 14), tankGreen, [0, 0.92, 0]);
    add(g, new THREE.SphereGeometry(0.42, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), copper, [0, 1.38, 0]);
    add(g, new THREE.CylinderGeometry(0.07, 0.09, 0.45, 8), brass, [0, 1.85, 0]);
    add(g, new THREE.ConeGeometry(0.22, 0.36, 10), brass, [0, 2.02, 0.24], [Math.PI * 0.45, 0, 0]);
    return g;
  }

  if (kind === "sticky") {
    // Wooden stake with bright glossy golden-amber sticky resin board & dark trapped flecks
    const amber = mat("#e8a828", { roughness: 0.16, metalness: 0.1, emissive: "#5c3404", emissiveIntensity: 0.25 });
    const speck = mat("#24180c", { roughness: 0.6 });
    add(g, new THREE.CylinderGeometry(0.88, 0.94, 0.09, 16), amber, [0, 0.045, 0]);
    add(g, new THREE.CylinderGeometry(0.06, 0.07, 0.85, 8), wood, [0, 0.42, 0]);
    add(g, new THREE.BoxGeometry(0.76, 0.62, 0.08), amber, [0, 0.72, 0]);
    for (const [sx, sy] of [[-0.18, 0.82], [0.16, 0.65], [-0.05, 0.58], [0.22, 0.84]]) {
      add(g, new THREE.SphereGeometry(0.045, 6, 6), speck, [sx, sy, 0.05]);
      add(g, new THREE.SphereGeometry(0.045, 6, 6), speck, [sx, sy, -0.05]);
    }
    return g;
  }

  if (kind === "scarecrow") {
    // Scarecrow Gunslinger: wooden cross-post, plaid vest, bandana, wide cowboy hat & twin revolvers
    const vest = mat("#7c4620", { roughness: 0.78 });
    const burlap = mat("#c8a870", { roughness: 0.85 });
    const hatMat = mat("#5a3518", { roughness: 0.75 });
    const bandana = mat("#b8241c", { roughness: 0.7 });
    add(g, new THREE.CylinderGeometry(0.55, 0.68, 0.24, 12), darkWood, [0, 0.12, 0]);
    add(g, new THREE.CylinderGeometry(0.08, 0.10, 2.0, 8), wood, [0, 1.0, 0]);
    add(g, new THREE.BoxGeometry(1.5, 0.11, 0.11), wood, [0, 1.48, 0]);
    add(g, new THREE.CylinderGeometry(0.32, 0.38, 0.88, 10), vest, [0, 1.24, 0]);
    add(g, new THREE.ConeGeometry(0.32, 0.24, 8), bandana, [0, 1.66, 0.06], [Math.PI, 0, 0]);
    add(g, new THREE.SphereGeometry(0.24, 12, 10), burlap, [0, 1.88, 0]);
    add(g, new THREE.CylinderGeometry(0.56, 0.58, 0.06, 14), hatMat, [0, 2.06, 0]);
    add(g, new THREE.CylinderGeometry(0.24, 0.30, 0.26, 12), hatMat, [0, 2.20, 0]);
    // Dual brass revolvers at ends of arms
    for (const side of [-1, 1]) {
      add(g, new THREE.BoxGeometry(0.10, 0.14, 0.44), metal, [side * 0.72, 1.48, 0.18]);
      add(g, new THREE.CylinderGeometry(0.055, 0.055, 0.12, 8), brass, [side * 0.72, 1.48, 0.08], [Math.PI / 2, 0, 0]);
    }
    return g;
  }

  if (kind === "mantis") {
    // Praying Mantis Post: wooden perch + sculpted emerald 3D mantis with scythe forelimbs
    const mantisGreen = mat("#4fa028", { roughness: 0.38, metalness: 0.15 });
    const mantisDark = mat("#2b5e14", { roughness: 0.45 });
    const eye = mat("#ffe040", { emissive: "#b89010", emissiveIntensity: 0.5, roughness: 0.2 });
    add(g, new THREE.CylinderGeometry(0.26, 0.34, 1.15, 10), wood, [0, 0.58, 0]);
    // Mantis abdomen + upright thorax + triangular head
    add(g, new THREE.SphereGeometry(0.26, 10, 8), mantisGreen, [0, 1.28, -0.24], [0.35, 0, 0], [0.9, 0.85, 1.6]);
    add(g, new THREE.CylinderGeometry(0.10, 0.14, 0.62, 8), mantisGreen, [0, 1.62, 0.08], [0.32, 0, 0]);
    add(g, new THREE.ConeGeometry(0.22, 0.24, 3), mantisDark, [0, 1.98, 0.22], [Math.PI, 0, 0]);
    add(g, new THREE.SphereGeometry(0.06, 8, 6), eye, [-0.11, 2.02, 0.30]);
    add(g, new THREE.SphereGeometry(0.06, 8, 6), eye, [0.11, 2.02, 0.30]);
    // Folded raptorial scythe arms
    for (const side of [-1, 1]) {
      add(g, new THREE.CylinderGeometry(0.055, 0.065, 0.46, 8), mantisGreen, [side * 0.20, 1.68, 0.30], [0.85, 0, side * -0.25]);
      add(g, new THREE.ConeGeometry(0.06, 0.42, 6), mantisDark, [side * 0.22, 1.48, 0.46], [2.4, 0, 0]);
    }
    return g;
  }

  if (kind === "predatory") {
    // Predatory Mite Release: terracotta planter pot, moss mound, bamboo trellis, bright amber mites
    const pot = mat("#b45834", { roughness: 0.72 });
    const moss = mat("#3b6e24", { roughness: 0.9 });
    const bamboo = mat("#9e8c4c", { roughness: 0.7 });
    const miteCol = mat("#e88a24", { roughness: 0.3, emissive: "#783804", emissiveIntensity: 0.3 });
    add(g, new THREE.CylinderGeometry(0.62, 0.46, 0.78, 14), pot, [0, 0.39, 0]);
    add(g, new THREE.TorusGeometry(0.62, 0.065, 8, 16), pot, [0, 0.76, 0], [Math.PI / 2, 0, 0]);
    add(g, new THREE.SphereGeometry(0.56, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), moss, [0, 0.74, 0]);
    for (const side of [-1, 1]) {
      add(g, new THREE.CylinderGeometry(0.04, 0.05, 1.45, 6), bamboo, [side * 0.24, 1.32, 0], [0, 0, side * 0.14]);
    }
    add(g, new THREE.CylinderGeometry(0.035, 0.035, 0.65, 6), bamboo, [0, 1.65, 0], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      add(g, new THREE.SphereGeometry(0.09, 8, 6), miteCol, [Math.cos(a) * 0.42, 0.94, Math.sin(a) * 0.42]);
    }
    return g;
  }

  if (kind === "uv") {
    // Tall dark metal tripod stand + hooded reflector + glowing violet UV bulb + aura ring
    const uvGlow = mat("#9e7cff", { emissive: "#7b4dff", emissiveIntensity: 2.0, roughness: 0.15 });
    const hood = mat("#262238", { roughness: 0.38, metalness: 0.65 });
    add(g, new THREE.CylinderGeometry(0.52, 0.65, 0.18, 12), hood, [0, 0.09, 0]);
    add(g, new THREE.CylinderGeometry(0.08, 0.11, 2.25, 10), metal, [0, 1.2, 0]);
    add(g, new THREE.ConeGeometry(0.52, 0.42, 14), hood, [0, 2.42, 0]);
    add(g, new THREE.SphereGeometry(0.28, 12, 10), uvGlow, [0, 2.18, 0]);
    add(g, new THREE.TorusGeometry(0.46, 0.04, 8, 18), uvGlow, [0, 2.18, 0], [Math.PI / 2, 0, 0]);
    return g;
  }

  if (kind === "duster") {
    // Crop Duster: mini wooden airfield pylon + detailed biplane with wings, tail & brass propeller
    const blue = mat("#3c6ea8", { roughness: 0.36, metalness: 0.4 });
    const cream = mat("#e8dcc0", { roughness: 0.55 });
    add(g, new THREE.CylinderGeometry(0.48, 0.62, 0.22, 12), darkWood, [0, 0.11, 0]);
    add(g, new THREE.CylinderGeometry(0.09, 0.12, 1.8, 8), wood, [0, 1.0, 0]);
    const plane = new THREE.Group();
    plane.position.set(0, 2.05, 0);
    add(plane, new THREE.CylinderGeometry(0.18, 0.12, 1.35, 10), blue, [0, 0, 0], [Math.PI / 2, 0, 0]);
    add(plane, new THREE.BoxGeometry(1.75, 0.06, 0.34), cream, [0, 0.22, 0.12]);
    add(plane, new THREE.BoxGeometry(1.65, 0.06, 0.32), cream, [0, -0.10, 0.12]);
    add(plane, new THREE.BoxGeometry(0.58, 0.05, 0.22), blue, [0, 0.08, -0.58]);
    add(plane, new THREE.BoxGeometry(0.06, 0.32, 0.26), blue, [0, 0.22, -0.58]);
    add(plane, new THREE.BoxGeometry(0.56, 0.06, 0.05), brass, [0, 0, 0.70]);
    g.add(plane);
    return g;
  }

  if (kind === "martin") {
    // Purple Martin House: tall white post + multi-story peaked birdhouse with nesting holes
    const white = mat("#eee8dc", { roughness: 0.58 });
    const roofCol = mat("#4e3e8a", { roughness: 0.5 });
    const hole = mat("#161020", { roughness: 0.9 });
    add(g, new THREE.CylinderGeometry(0.36, 0.48, 0.20, 10), darkWood, [0, 0.10, 0]);
    add(g, new THREE.CylinderGeometry(0.08, 0.10, 2.2, 10), white, [0, 1.2, 0]);
    add(g, new THREE.BoxGeometry(0.86, 0.72, 0.86), white, [0, 2.52, 0]);
    add(g, new THREE.ConeGeometry(0.76, 0.52, 4), roofCol, [0, 3.14, 0], [0, Math.PI / 4, 0]);
    for (const [hx, hz, ry] of [[0, 0.44, 0], [0, -0.44, 0], [0.44, 0, Math.PI / 2], [-0.44, 0, Math.PI / 2]] as [number, number, number][]) {
      add(g, new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8), hole, [hx, 2.55, hz], [Math.PI / 2, 0, ry]);
    }
    return g;
  }

  if (kind === "hummingbird") {
    // Wrought-iron shepherd's hook + ruby-red glass nectar bottle + yellow flower ports + hovering emerald hummingbird
    const iron = mat("#26282e", { roughness: 0.42, metalness: 0.75 });
    const ruby = mat("#d6284a", { roughness: 0.16, metalness: 0.15, emissive: "#580c1c", emissiveIntensity: 0.35 });
    const flower = mat("#f5d038", { roughness: 0.4 });
    const bird = mat("#26b868", { roughness: 0.25, metalness: 0.45 });
    add(g, new THREE.CylinderGeometry(0.06, 0.08, 2.35, 8), iron, [-0.28, 1.18, 0]);
    add(g, new THREE.BoxGeometry(0.68, 0.07, 0.07), iron, [0.02, 2.35, 0]);
    add(g, new THREE.CylinderGeometry(0.24, 0.26, 0.56, 12), ruby, [0.28, 1.92, 0]);
    add(g, new THREE.CylinderGeometry(0.34, 0.30, 0.12, 12), flower, [0.28, 1.62, 0]);
    // Hovering emerald hummingbird
    add(g, new THREE.SphereGeometry(0.14, 10, 8), bird, [-0.22, 1.72, 0.36], undefined, [1, 0.8, 1.4]);
    add(g, new THREE.ConeGeometry(0.03, 0.24, 6), iron, [-0.04, 1.72, 0.22], [0, 0, -Math.PI / 2]);
    return g;
  }

  if (kind === "garlic") {
    // Garlic Smudge Pot: cast-iron cauldron on stones, glowing embers, ivory garlic bulbs & smoke wisps
    const iron = mat("#26262a", { roughness: 0.5, metalness: 0.65 });
    const ember = mat("#ff6820", { emissive: "#ff4808", emissiveIntensity: 1.6, roughness: 0.3 });
    const garlic = mat("#ece4d2", { roughness: 0.62 });
    const smoke = mat("#cfd8ce", { transparent: true, opacity: 0.45, roughness: 0.95 });
    add(g, new THREE.CylinderGeometry(0.72, 0.82, 0.22, 12), mat("#5a5852", { roughness: 0.9 }), [0, 0.11, 0]);
    add(g, new THREE.SphereGeometry(0.56, 14, 10), iron, [0, 0.68, 0], undefined, [1, 0.85, 1]);
    add(g, new THREE.CylinderGeometry(0.46, 0.46, 0.12, 14), ember, [0, 1.06, 0]);
    for (const [gx, gz] of [[-0.20, 0.14], [0.18, 0.12], [0, -0.18]]) {
      add(g, new THREE.SphereGeometry(0.16, 10, 8), garlic, [gx, 1.18, gz]);
    }
    add(g, new THREE.SphereGeometry(0.28, 8, 8), smoke, [0.05, 1.68, 0]);
    add(g, new THREE.SphereGeometry(0.36, 8, 8), smoke, [-0.08, 2.12, 0.05]);
    return g;
  }

  if (kind === "burdock") {
    // Burdock Burr Sling: wooden Y-catapult frame with copper-spiked burdock burr ammunition
    const burr = mat("#9c5a28", { roughness: 0.62, metalness: 0.2 });
    const spike = mat("#4a2610", { roughness: 0.5 });
    add(g, new THREE.CylinderGeometry(0.54, 0.66, 0.24, 12), darkWood, [0, 0.12, 0]);
    add(g, new THREE.CylinderGeometry(0.14, 0.18, 0.85, 10), wood, [0, 0.62, 0]);
    add(g, new THREE.CylinderGeometry(0.09, 0.12, 0.95, 8), wood, [-0.36, 1.36, 0], [0, 0, 0.44]);
    add(g, new THREE.CylinderGeometry(0.09, 0.12, 0.95, 8), wood, [0.36, 1.36, 0], [0, 0, -0.44]);
    add(g, new THREE.DodecahedronGeometry(0.30, 0), burr, [0, 1.56, 0.06]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(g, new THREE.ConeGeometry(0.055, 0.20, 6), spike, [Math.cos(a) * 0.28, 1.56 + Math.sin(a) * 0.22, 0.06], [0, 0, a - Math.PI / 2]);
    }
    return g;
  }

  // Fallback crafted wooden tower
  const fb = mat(fallbackHex || "#c47a2c", { roughness: 0.55 });
  add(g, new THREE.CylinderGeometry(0.62, 0.74, 0.32, 12), darkWood, [0, 0.16, 0]);
  add(g, new THREE.CylinderGeometry(0.42, 0.52, 1.15, 10), fb, [0, 0.88, 0]);
  add(g, new THREE.ConeGeometry(0.56, 0.48, 10), wood, [0, 1.68, 0]);
  return g;
}

export interface WallVisual {
  group: THREE.Group;
  planks: THREE.Mesh[];
  mats: THREE.MeshStandardMaterial[];
  tier: 1 | 2 | 3;
}

/** Buildable 3D destructible wall (Timber / Reinforced Hay & Plank / Iron-Clad Barricade). */
export function buildWallVisual(width: number, tier: 1 | 2 | 3): WallVisual {
  const group = new THREE.Group();
  const planks: THREE.Mesh[] = [];
  const mats: THREE.MeshStandardMaterial[] = [];

  const postMat = mat(tier === 3 ? "#343a44" : "#5a3b1e", { roughness: tier === 3 ? 0.35 : 0.82, metalness: tier === 3 ? 0.7 : 0.08 });
  const plankCol = tier === 3 ? "#4c5664" : tier === 2 ? "#9a6c36" : "#b48244";
  const plankMat = mat(plankCol, { roughness: tier === 3 ? 0.38 : 0.76, metalness: tier === 3 ? 0.65 : 0.08 });
  mats.push(postMat, plankMat);

  // Vertical posts
  for (const px of [-width * 0.45, 0, width * 0.45]) {
    const post = add(group, new THREE.BoxGeometry(0.26, 1.52, 0.28), postMat, [px, 0.76, 0]);
    planks.push(post);
  }
  // Horizontal planks / steel plates
  for (const py of [0.32, 0.76, 1.20]) {
    const pl = add(group, new THREE.BoxGeometry(width, 0.32, 0.18), plankMat, [0, py, 0]);
    planks.push(pl);
  }
  // Tier 2+: braced hay core + diagonal timber struts
  if (tier >= 2) {
    const hayMat = mat(tier === 3 ? "#2b3038" : "#d4aa48", { roughness: tier === 3 ? 0.4 : 0.9, metalness: tier === 3 ? 0.75 : 0 });
    mats.push(hayMat);
    const core = add(group, new THREE.BoxGeometry(width * 0.86, 0.96, 0.42), hayMat, [0, 0.56, 0]);
    planks.push(core);
  }
  // Tier 3: spiked iron rail on top
  if (tier >= 3) {
    const spikeMat = mat("#8a96a6", { roughness: 0.28, metalness: 0.85 });
    mats.push(spikeMat);
    for (let i = -3; i <= 3; i++) {
      add(group, new THREE.ConeGeometry(0.08, 0.34, 6), spikeMat, [i * (width / 7.5), 1.62, 0]);
    }
  }

  return { group, planks, mats, tier };
}

/** Update visual wear/damage state on a 3D wall as its HP drops. */
export function updateWallVisualDamage(vis: WallVisual, hpPct: number, hitT: number): void {
  const pct = Math.max(0, Math.min(1, hpPct));
  const wear = 1 - pct;
  // Slightly tilt & sag upper planks as the wall takes damage
  vis.group.rotation.z = wear * 0.08 * (vis.tier % 2 === 0 ? 1 : -1);
  if (vis.planks.length >= 6) {
    vis.planks[5].rotation.z = wear * 0.14;
    vis.planks[5].position.y = 1.20 - wear * 0.18;
    vis.planks[5].visible = pct > 0.25;
  }
  for (const m of vis.mats) {
    if (hitT > 0) {
      m.emissive.set("#c83818");
      m.emissiveIntensity = 0.6;
    } else if (pct < 0.45) {
      m.emissive.set("#3a1208");
      m.emissiveIntensity = 0.35;
    } else {
      m.emissive.set(0x000000);
      m.emissiveIntensity = 0;
    }
  }
}
