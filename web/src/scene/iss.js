import * as THREE from 'three';

/**
 * Procedural ISS with the same moving joints the physical Mimic drives:
 * two SARJs, eight beta gimbals (BGAs) and two TRRJ radiator joints.
 *
 * Frame: +X starboard along the truss, +Y zenith, +Z aft. Units are roughly metres.
 * This is a stand-in until the repo's STL parts are converted to glTF.
 */

const WING_LENGTH = 33;
const WING_WIDTH = 11.5;
const WING_OFFSET = 2.4; // gap between truss and wing root

// Which wing sits on which truss segment and which side of the truss it deploys.
// Matches the channel naming in Pi/database_initialize.py.
const WINGS = [
  { id: '1a', segment: 'S4', side: -1 },
  { id: '3a', segment: 'S4', side: 1 },
  { id: '1b', segment: 'S6', side: 1 },
  { id: '3b', segment: 'S6', side: -1 },
  { id: '2a', segment: 'P4', side: 1 },
  { id: '4a', segment: 'P4', side: -1 },
  { id: '2b', segment: 'P6', side: -1 },
  { id: '4b', segment: 'P6', side: 1 },
];

const SEGMENT_X = { S4: 31, S6: 47, P4: -31, P6: -47 };

function solarCellTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#0b1a3a';
  g.fillRect(0, 0, c.width, c.height);
  const cols = 8;
  const rows = 64;
  const cw = c.width / cols;
  const ch = c.height / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const shade = 30 + Math.random() * 14;
      g.fillStyle = `hsl(222, 70%, ${shade * 0.6}%)`;
      g.fillRect(i * cw + 1.5, j * ch + 1.5, cw - 3, ch - 3);
    }
  }
  // Gold bus bars every few rows, like the real blankets.
  g.fillStyle = 'rgba(214, 170, 90, 0.85)';
  for (let j = 0; j < rows; j += 8) g.fillRect(0, j * ch, c.width, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function radiatorTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#e9ecef';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(150,160,170,0.18)';
  for (let y = 0; y < c.height; y += 32) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(c.width, y);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createISS() {
  const root = new THREE.Group();
  root.name = 'ISS';

  const mats = {
    truss: new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.75, roughness: 0.35 }),
    trussDark: new THREE.MeshStandardMaterial({ color: 0x4a525c, metalness: 0.6, roughness: 0.5 }),
    module: new THREE.MeshStandardMaterial({ color: 0xf1f1ec, metalness: 0.1, roughness: 0.55 }),
    moduleRS: new THREE.MeshStandardMaterial({ color: 0xd9d6c8, metalness: 0.15, roughness: 0.6 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 0.9, roughness: 0.3 }),
    cells: new THREE.MeshStandardMaterial({
      map: solarCellTexture(),
      color: 0xa9c0ff,
      metalness: 0.35,
      roughness: 0.38,
      side: THREE.DoubleSide,
      emissive: 0x1c3f9a,
      emissiveIntensity: 0.4,
    }),
    radiator: new THREE.MeshStandardMaterial({ map: radiatorTexture(), metalness: 0.05, roughness: 0.8, side: THREE.DoubleSide }),
    joint: new THREE.MeshStandardMaterial({ color: 0x39d0ff, emissive: 0x1a9fe0, emissiveIntensity: 1.2, metalness: 0.3, roughness: 0.4 }),
  };

  // --- Truss -----------------------------------------------------------------
  const trussBeam = (x0, x1, size = 2.6, mat = mats.truss) => {
    const len = Math.abs(x1 - x0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, size, size), mat);
    m.position.x = (x0 + x1) / 2;
    return m;
  };
  const lattice = (x0, x1) => {
    // A lightweight open-lattice look using edges over a slim core beam.
    const g = new THREE.Group();
    const core = trussBeam(x0, x1, 2.8, mats.trussDark);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(Math.abs(x1 - x0), 3.2, 3.2, Math.ceil(Math.abs(x1 - x0) / 3), 1, 1)),
      new THREE.LineBasicMaterial({ color: 0xb8c2cc, transparent: true, opacity: 0.6 })
    );
    edges.position.x = (x0 + x1) / 2;
    g.add(core, edges);
    return g;
  };

  // Inboard truss (S0..S3 / P1..P3) is fixed to the station.
  root.add(lattice(-22, 22));

  // SARJ outboard assemblies rotate about the truss (X) axis.
  const sarj = {};
  const betas = {};
  for (const side of ['S', 'P']) {
    const sign = side === 'S' ? 1 : -1;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.35, 16, 48), mats.joint);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = sign * 23;
    root.add(ring);

    const pivot = new THREE.Group();
    pivot.name = `${side}SARJ`;
    pivot.position.x = sign * 23;
    pivot.add(lattice(0, sign * 28).translateX(0));
    root.add(pivot);
    sarj[side] = pivot;
  }

  // Eight solar array wings, each on its own beta gimbal.
  for (const w of WINGS) {
    const side = w.segment[0];
    const pivot = sarj[side];
    const localX = SEGMENT_X[w.segment] - (side === 'S' ? 23 : -23);

    const bga = new THREE.Group();
    bga.name = `BGA_${w.id}`;
    bga.position.set(localX, w.side * (1.8 + WING_OFFSET), 0);

    // Mast + gimbal housing
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 20), mats.gold);
    housing.position.y = -w.side * 0.6;
    bga.add(housing);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, WING_LENGTH, 8), mats.truss);
    mast.position.y = w.side * (WING_LENGTH / 2);
    bga.add(mast);

    // Two blankets either side of the mast.
    for (const half of [-1, 1]) {
      const blanket = new THREE.Mesh(new THREE.PlaneGeometry(WING_WIDTH / 2 - 0.3, WING_LENGTH), mats.cells);
      blanket.position.set(half * (WING_WIDTH / 4 + 0.15), w.side * (WING_LENGTH / 2), 0);
      bga.add(blanket);
    }
    // Tip box
    const tip = new THREE.Mesh(new THREE.BoxGeometry(WING_WIDTH, 0.5, 0.6), mats.trussDark);
    tip.position.y = w.side * WING_LENGTH;
    bga.add(tip);

    pivot.add(bga);
    betas[w.id] = bga;
  }

  // Thermal radiators on S1/P1, rotated by the TRRJs.
  const trrj = {};
  for (const side of ['S', 'P']) {
    const sign = side === 'S' ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.name = `${side}TRRJ`;
    pivot.position.set(sign * 12, 0, 1.8);
    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 7.2), mats.radiator);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(sign * (i - 1) * 3.4, 0, 1 + i * 7.4 + 3.6);
      pivot.add(panel);
    }
    root.add(pivot);
    trrj[side] = pivot;
  }

  // --- Pressurized modules ---------------------------------------------------
  const cyl = (r, len, mat = mats.module) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 32, 1), mat);
    m.rotation.x = Math.PI / 2; // align with Z
    return m;
  };
  const place = (mesh, x, y, z) => {
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };
  const Y = -4.6; // modules hang below the truss
  place(cyl(2.2, 8.5), 0, Y, -1); // Destiny lab
  place(cyl(2.3, 5.5), 0, Y, 6); // Node 1 Unity
  place(cyl(2.3, 6.5), 0, Y, -9); // Node 2 Harmony
  const columbus = place(cyl(2.2, 6.5), 6.5, Y, -9); // Columbus (starboard)
  columbus.rotation.set(0, 0, Math.PI / 2);
  const kibo = place(cyl(2.2, 11), -8.5, Y, -9); // Kibo (port)
  kibo.rotation.set(0, 0, Math.PI / 2);
  place(cyl(1.2, 3), 0, Y, -13.5); // PMA-2 forward
  const tranq = place(cyl(2.2, 6.5), -5.5, Y, 6); // Node 3 Tranquility
  tranq.rotation.set(0, 0, Math.PI / 2);
  const cupola = place(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 1.4, 7), mats.module), -5.5, Y - 2.4, 6);
  cupola.rotation.x = Math.PI;
  const quest = place(cyl(2, 5), 5.5, Y, 6); // Quest airlock
  quest.rotation.set(0, 0, Math.PI / 2);

  // Russian segment, aft
  place(cyl(1.9, 12, mats.moduleRS), 0, Y, 15.5); // Zarya
  place(cyl(2.1, 13, mats.moduleRS), 0, Y, 28); // Zvezda
  place(cyl(1.4, 4, mats.moduleRS), 0, Y, 36.5);
  const nauka = place(cyl(2.1, 10, mats.moduleRS), 0, Y - 6.5, 24);
  nauka.rotation.set(0, 0, 0);
  nauka.rotation.x = 0;
  nauka.geometry.rotateX(Math.PI / 2);
  nauka.rotation.x = Math.PI / 2;

  // Zvezda's own small arrays
  for (const s of [-1, 1]) {
    const arr = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.2), mats.cells);
    arr.position.set(s * 9.5, Y, 31);
    arr.rotation.x = -Math.PI / 2;
    root.add(arr);
  }

  // Lights on the joints so they read at a glance
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  /** Apply joint angles in degrees. Missing values are left unchanged. */
  function setJoints(j) {
    const rad = THREE.MathUtils.degToRad;
    if (Number.isFinite(j.psarj)) sarj.P.rotation.x = rad(j.psarj);
    if (Number.isFinite(j.ssarj)) sarj.S.rotation.x = rad(j.ssarj);
    if (Number.isFinite(j.ptrrj)) trrj.P.rotation.x = rad(j.ptrrj);
    if (Number.isFinite(j.strrj)) trrj.S.rotation.x = rad(j.strrj);
    for (const w of WINGS) {
      const v = j[`beta${w.id}`];
      if (Number.isFinite(v)) betas[w.id].rotation.y = rad(v);
    }
  }

  return { root, setJoints, wings: betas, sarj, trrj, materials: mats };
}
