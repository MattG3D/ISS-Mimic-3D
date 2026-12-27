import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * Procedural ISS with the moving joints the physical Mimic drives (2 SARJs,
 * 8 beta gimbals, 2 TRRJs) plus Canadarm2 on the Mobile Transporter.
 *
 * Frame: +X starboard along the truss, +Y zenith, +Z aft. Units are roughly metres.
 * `anchors` exposes named points that the UI pins labels to.
 */

const WING_LENGTH = 33;
const WING_WIDTH = 11.5;
const TRUSS = 3.2; // truss cross-section

// Which wing sits on which truss segment and which side it deploys (channel names
// from Pi/database_initialize.py).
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
const SEGMENT_X = { S4: 33, S6: 49, P4: -33, P6: -49 };
const SARJ_X = 24;

// --- Procedural textures ------------------------------------------------------

function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  return tex;
}

const solarCells = () =>
  canvasTexture(256, 1024, (g, w, h) => {
    g.fillStyle = '#1a2440';
    g.fillRect(0, 0, w, h);
    const cols = 8;
    const rows = 80;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const l = 16 + Math.random() * 6;
        g.fillStyle = `hsl(${218 + Math.random() * 8}, 55%, ${l}%)`;
        g.fillRect((i * w) / cols + 1.5, (j * h) / rows + 1.5, w / cols - 3, h / rows - 3);
      }
    }
    // Copper-coloured bus strips between panel groups, like the real blankets.
    g.fillStyle = 'rgba(205, 150, 80, 0.9)';
    for (let j = 0; j < rows; j += 10) g.fillRect(0, (j * h) / rows, w, 3);
  });

const mli = () =>
  // Crinkled multi-layer insulation / beta cloth look for module skins.
  canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#e8e6df';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const s = 4 + Math.random() * 18;
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '150,150,145'},${0.05 + Math.random() * 0.08})`;
      g.fillRect(Math.random() * w, Math.random() * h, s, s * 0.6);
    }
    g.strokeStyle = 'rgba(120,120,115,0.35)';
    g.lineWidth = 2;
    for (let x = 0; x < w; x += 64) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    for (let y = 0; y < h; y += 128) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
  }, [2, 1]);

const radiatorPanel = () =>
  canvasTexture(128, 512, (g, w, h) => {
    g.fillStyle = '#f2f3f4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(140,150,160,0.25)';
    for (let x = 6; x < w; x += 12) g.fillRect(x, 0, 2, h);
    g.fillStyle = 'rgba(90,100,110,0.5)';
    for (let y = 0; y < h; y += 128) g.fillRect(0, y, w, 3);
  });

// --- Geometry helpers -----------------------------------------------------------

/** Open lattice truss segment: four longerons with diagonal bracing, merged into one mesh. */
function latticeGeometry(length, size = TRUSS, bay = 3.2) {
  const parts = [];
  const r = 0.09;
  const half = size / 2;
  const corners = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ];
  const strut = (a, b) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const g = new THREE.CylinderGeometry(r, r, dir.length(), 5, 1);
    g.translate(0, dir.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    g.translate(a.x, a.y, a.z);
    parts.push(g);
  };
  const x0 = -length / 2;
  const bays = Math.max(1, Math.round(length / bay));
  const step = length / bays;
  for (const [y, z] of corners) strut(new THREE.Vector3(x0, y, z), new THREE.Vector3(-x0, y, z));
  for (let i = 0; i <= bays; i++) {
    const x = x0 + i * step;
    for (let c = 0; c < 4; c++) {
      const [y1, z1] = corners[c];
      const [y2, z2] = corners[(c + 1) % 4];
      strut(new THREE.Vector3(x, y1, z1), new THREE.Vector3(x, y2, z2));
      if (i < bays) {
        const flip = (i + c) % 2 ? 1 : 0;
        strut(new THREE.Vector3(x + step * flip, y1, z1), new THREE.Vector3(x + step * (1 - flip), y2, z2));
      }
    }
  }
  return mergeGeometries(parts);
}

export function createISS() {
  const root = new THREE.Group();
  root.name = 'ISS';
  const anchors = {};
  const anchor = (name, parent, x, y, z) => {
    const a = new THREE.Object3D();
    a.name = name;
    a.position.set(x, y, z);
    parent.add(a);
    anchors[name] = a;
    return a;
  };

  const mats = {
    truss: new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.8, roughness: 0.32 }),
    trussCore: new THREE.MeshStandardMaterial({ color: 0x3b424b, metalness: 0.5, roughness: 0.6 }),
    box: new THREE.MeshStandardMaterial({ color: 0xd8d6cf, metalness: 0.25, roughness: 0.55 }),
    module: new THREE.MeshStandardMaterial({ map: mli(), color: 0xf4f2ec, metalness: 0.05, roughness: 0.7 }),
    moduleRS: new THREE.MeshStandardMaterial({ map: mli(), color: 0xdcd8c6, metalness: 0.1, roughness: 0.7 }),
    rsGreen: new THREE.MeshStandardMaterial({ color: 0x55604f, metalness: 0.2, roughness: 0.6 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd4a24a, metalness: 0.95, roughness: 0.25 }),
    cells: new THREE.MeshStandardMaterial({
      map: solarCells(),
      color: 0xc0cfff,
      metalness: 0.5,
      roughness: 0.32,
      side: THREE.DoubleSide,
      emissive: 0x1a3a90,
      emissiveIntensity: 0.18,
    }),
    radiator: new THREE.MeshStandardMaterial({ map: radiatorPanel(), metalness: 0.05, roughness: 0.75, side: THREE.DoubleSide }),
    joint: new THREE.MeshStandardMaterial({ color: 0x8fdcff, emissive: 0x2aa8ff, emissiveIntensity: 1.6, metalness: 0.3, roughness: 0.4 }),
    dish: new THREE.MeshStandardMaterial({ color: 0xf0f0f0, metalness: 0.3, roughness: 0.4, side: THREE.DoubleSide }),
    arm: new THREE.MeshStandardMaterial({ color: 0xf6f6f2, metalness: 0.2, roughness: 0.45 }),
    armJoint: new THREE.MeshStandardMaterial({ color: 0x8c949e, metalness: 0.8, roughness: 0.3 }),
  };

  const lattice = (x0, x1) => {
    const g = new THREE.Group();
    const len = Math.abs(x1 - x0);
    const frame = new THREE.Mesh(latticeGeometry(len), mats.truss);
    const core = new THREE.Mesh(new THREE.BoxGeometry(len, TRUSS * 0.55, TRUSS * 0.55), mats.trussCore);
    g.add(frame, core);
    // Avionics boxes bolted on the faces add visual scale.
    for (let x = 1.5; x < len - 1.5; x += 4.5 + Math.random() * 3) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.6 + Math.random(), 0.9, 1.1), mats.box);
      b.position.set(x - len / 2, (Math.random() < 0.5 ? 1 : -1) * (TRUSS / 2 + 0.4), (Math.random() - 0.5) * 1.5);
      g.add(b);
    }
    g.position.x = (x0 + x1) / 2;
    return g;
  };

  // --- Truss -----------------------------------------------------------------
  root.add(lattice(-SARJ_X + 1, SARJ_X - 1));

  const sarj = {};
  const betas = {};
  for (const side of ['S', 'P']) {
    const sign = side === 'S' ? 1 : -1;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.32, 16, 64), mats.joint);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = sign * SARJ_X;
    root.add(ring);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.8, 32), mats.box);
    drum.rotation.z = Math.PI / 2;
    drum.position.x = sign * SARJ_X;
    root.add(drum);
    anchor(`sarj_${side}`, root, sign * SARJ_X, TRUSS * 0.9, 0);

    const pivot = new THREE.Group();
    pivot.name = `${side}SARJ`;
    pivot.position.x = sign * SARJ_X;
    const outboard = lattice(sign * 1, sign * 30);
    pivot.add(outboard);
    root.add(pivot);
    sarj[side] = pivot;
  }

  // Eight array wings, each on its own beta gimbal.
  for (const w of WINGS) {
    const side = w.segment[0];
    const pivot = sarj[side];
    const localX = SEGMENT_X[w.segment] - (side === 'S' ? SARJ_X : -SARJ_X);

    const bga = new THREE.Group();
    bga.name = `BGA_${w.id}`;
    bga.position.set(localX, w.side * (TRUSS / 2 + 1.6), 0);

    const housing = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.4, 24), mats.gold);
    housing.position.y = -w.side * 0.5;
    bga.add(housing);
    // Simple wing, swapped for the printed wing once the detailed model loads.
    const simple = new THREE.Group();
    simple.name = 'simpleWing';
    bga.add(simple);
    const box = new THREE.Mesh(new THREE.BoxGeometry(WING_WIDTH, 0.7, 0.9), mats.box); // blanket box
    box.position.y = w.side * 0.4;
    simple.add(box);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, WING_LENGTH, 6), mats.truss);
    mast.position.y = w.side * (WING_LENGTH / 2);
    simple.add(mast);
    for (const half of [-1, 1]) {
      const blanket = new THREE.Mesh(new THREE.PlaneGeometry(WING_WIDTH / 2 - 0.35, WING_LENGTH - 1), mats.cells);
      blanket.position.set(half * (WING_WIDTH / 4 + 0.18), w.side * (WING_LENGTH / 2 + 0.5), 0);
      simple.add(blanket);
    }
    const tip = new THREE.Mesh(new THREE.BoxGeometry(WING_WIDTH, 0.5, 0.7), mats.box);
    tip.position.y = w.side * WING_LENGTH;
    simple.add(tip);
    bga.userData.side = w.side;
    anchor(`wing_${w.id}`, bga, 0, w.side * WING_LENGTH, 0);

    // Photovoltaic radiator (PVR) beside each pair, fixed to the outboard truss.
    pivot.add(bga);
    betas[w.id] = bga;
  }
  for (const side of ['S', 'P']) {
    for (const seg of side === 'S' ? ['S4', 'S6'] : ['P4', 'P6']) {
      const localX = SEGMENT_X[seg] - (side === 'S' ? SARJ_X : -SARJ_X);
      const pvr = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 13), mats.radiator);
      pvr.rotation.x = Math.PI / 2;
      pvr.position.set(localX + (side === 'S' ? -4 : 4), 0, 8.5);
      sarj[side].add(pvr);
    }
  }

  // Main thermal radiators on S1/P1, turned by the TRRJs.
  const trrj = {};
  for (const side of ['S', 'P']) {
    const sign = side === 'S' ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.name = `${side}TRRJ`;
    pivot.position.set(sign * 13, 0, TRUSS / 2);
    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 7.4), mats.radiator);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(0, 0, 1.2 + i * 7.6 + 3.7);
      pivot.add(panel);
      const rib = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.15, 0.25), mats.truss);
      rib.position.set(0, 0, 1.2 + i * 7.6);
      pivot.add(rib);
    }
    anchor(`radiator_${side}`, pivot, 0, 0, 14);
    root.add(pivot);
    trrj[side] = pivot;
  }

  // SASA S-band antennas on S1/P1 and the Ku-band dish (SGANT) on Z1.
  for (const side of ['S', 'P']) {
    const sign = side === 'S' ? 1 : -1;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 6), mats.truss);
    mast.position.set(sign * 9, TRUSS / 2 + 1.1, -1);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.dish);
    head.position.set(sign * 9, TRUSS / 2 + 2.2, -1);
    root.add(mast, head);
    anchor(`sasa_${side}`, root, sign * 9, TRUSS / 2 + 2.6, -1);
  }

  // --- Pressurized modules ---------------------------------------------------
  const Y = -5.2; // modules hang below the truss
  const cyl = (r, len, mat = mats.module, seg = 32) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg, 1), mat);
    m.rotation.x = Math.PI / 2; // along Z
    return m;
  };
  const along = (axis, mesh) => {
    if (axis === 'x') mesh.rotation.set(0, 0, Math.PI / 2);
    if (axis === 'y') mesh.rotation.set(0, 0, 0);
    return mesh;
  };
  // Simple modules, hidden once the detailed print-part model loads.
  const modules = new THREE.Group();
  modules.name = 'simpleModules';
  root.add(modules);
  const place = (mesh, x, y, z) => {
    mesh.position.set(x, y, z);
    modules.add(mesh);
    return mesh;
  };
  const ringBands = (mesh, r, len, count, axis = 'z') => {
    for (let i = 0; i < count; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(r + 0.02, 0.06, 6, 32), mats.box);
      const t = -len / 2 + (len * (i + 0.5)) / count;
      if (axis === 'z') band.position.set(mesh.position.x, mesh.position.y, mesh.position.z + t);
      if (axis === 'x') {
        band.rotation.y = Math.PI / 2;
        band.position.set(mesh.position.x + t, mesh.position.y, mesh.position.z);
      }
      modules.add(band);
    }
  };

  const lab = place(cyl(2.2, 8.5), 0, Y, -1); // Destiny
  ringBands(lab, 2.2, 8.5, 4);
  anchor('lab', root, 0, Y - 2.6, -1);
  place(cyl(2.35, 5.5), 0, Y, 6.2); // Node 1 Unity
  const node2 = place(cyl(2.35, 6.8), 0, Y, -8.9); // Node 2 Harmony
  ringBands(node2, 2.35, 6.8, 2);
  const columbus = place(along('x', cyl(2.25, 6.9)), 6.9, Y, -9.3);
  ringBands(columbus, 2.25, 6.9, 3, 'x');
  anchor('columbus', root, 7.5, Y - 2.6, -9.3);
  const kibo = place(along('x', cyl(2.2, 11.2)), -9.3, Y, -9.3);
  ringBands(kibo, 2.2, 11.2, 4, 'x');
  const elm = place(along('y', new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 4.2, 32), mats.module)), -9.5, Y + 4.1, -9.3);
  elm.position.y = Y + 4.2;
  const jemef = place(new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.8, 5), mats.box), -17.5, Y, -9.3);
  jemef.position.x = -17.5;
  anchor('kibo', root, -12, Y - 2.6, -9.3);
  place(cyl(1.25, 2.6, mats.box), 0, Y, -13.6); // PMA-2
  place(cyl(1.25, 2.6, mats.box), 0, Y + 3.5, -8.9).rotation.set(0, 0, 0); // PMA-3 zenith
  const node3 = place(along('x', cyl(2.25, 6.7)), -5.9, Y, 6.2); // Tranquility
  ringBands(node3, 2.25, 6.7, 2, 'x');
  anchor('node3', root, -6.5, Y - 2.6, 6.2);
  const cupola = place(new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.45, 1.5, 7), mats.box), -5.9, Y - 2.95, 6.2);
  cupola.rotation.x = Math.PI;
  const cupolaWindow = place(new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), new THREE.MeshStandardMaterial({ color: 0x223344, metalness: 1, roughness: 0.05 })), -5.9, Y - 3.71, 6.2);
  cupolaWindow.rotation.x = Math.PI / 2;
  const quest = place(along('x', cyl(2.0, 5.2)), 5.6, Y, 6.2); // Quest airlock
  const crewlock = place(along('x', cyl(1.6, 2.6)), 9.4, Y, 6.2);
  ringBands(crewlock, 1.6, 2.6, 1, 'x');
  anchor('airlock', root, 7, Y - 2, 7.4);
  place(along('y', cyl(2.1, 4.2)), 0, Y - 4.1, 6.2).rotation.set(0, 0, 0); // PMM / Leonardo nadir... simplified
  // Z1 truss + CMGs + SGANT dish on top of Node 1
  const z1 = place(new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 4.4), mats.box), 0, TRUSS / 2 + 1.6, 2.5);
  z1.position.y = 0;
  const sgantMast = place(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 4, 8), mats.truss), 0, TRUSS / 2 + 2, 3.5);
  sgantMast.position.y = TRUSS / 2 + 2;
  const dishPivot = new THREE.Group();
  dishPivot.position.set(0, TRUSS / 2 + 4.2, 3.5);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(1.9, 32, 12, 0, Math.PI * 2, 0, 0.55), mats.dish);
  dish.rotation.x = Math.PI; // concave side up
  dish.position.y = 1.7;
  dishPivot.add(dish);
  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), mats.truss);
  feed.position.y = 0.8;
  dishPivot.add(feed);
  root.add(dishPivot);
  anchor('sgant', dishPivot, 0, 2.6, 0);
  anchor('cmg', root, 0, 0, 5);

  // Russian segment, aft
  const zarya = place(cyl(2.05, 12.6, mats.moduleRS), 0, Y, 15.7);
  ringBands(zarya, 2.05, 12.6, 3);
  const zvezda = place(cyl(2.15, 13, mats.moduleRS), 0, Y, 28.6);
  ringBands(zvezda, 2.15, 13, 4);
  place(cyl(1.35, 3.2, mats.moduleRS), 0, Y, 35.8);
  anchor('zvezda', root, 0, Y - 2.8, 28.6);
  const nauka = place(along('y', cyl(2.15, 11, mats.moduleRS)), 0, Y - 7.7, 25);
  ringBands(nauka, 2.15, 11, 0);
  place(along('y', cyl(1.1, 4.2, mats.moduleRS)), 0, Y + 3.4, 25.5); // Poisk
  place(along('y', cyl(1.2, 5.8, mats.moduleRS)), 0, Y - 4.8, 15.7); // Rassvet
  for (const s of [-1, 1]) {
    // Zvezda and Zarya arrays
    for (const [z, span] of [[30.5, 14], [14.5, 11]]) {
      const arr = new THREE.Mesh(new THREE.PlaneGeometry(span, 3.2), mats.cells);
      arr.position.set(s * (span / 2 + 2.4), Y, z);
      arr.rotation.x = -Math.PI / 2;
      root.add(arr);
    }
  }

  // --- Canadarm2 on the Mobile Transporter ----------------------------------
  const mt = new THREE.Group();
  mt.name = 'MT';
  mt.position.set(0, 0, -TRUSS / 2 - 1.1);
  const cart = new THREE.Mesh(new THREE.BoxGeometry(5, 3.6, 1.8), mats.box);
  mt.add(cart);
  anchor('mt', mt, -2.5, -1.8, -0.5);
  root.add(mt);

  const armJoints = {};
  const boom = (len) => {
    const g = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, len, 14), mats.arm);
    tube.position.y = len / 2;
    g.add(tube);
    return g;
  };
  const jointBlock = () => new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.8, 14), mats.armJoint);
  // Chain: shoulder roll -> yaw -> pitch -> boom -> elbow pitch -> boom -> wrist pitch -> yaw -> roll
  const chain = (name, axis, parent, offsetY = 0.7) => {
    const j = new THREE.Group();
    j.name = name;
    j.userData.axis = axis;
    j.position.y = offsetY;
    j.add(jointBlock());
    parent.add(j);
    armJoints[name] = j;
    return j;
  };
  const armBase = new THREE.Group();
  armBase.position.set(0, 0, -1.2);
  armBase.rotation.x = -Math.PI / 2; // arm grows forward (-Z) away from the truss
  mt.add(armBase);
  const sr = chain('SR', 'y', armBase, 0.3);
  const sy = chain('SY', 'z', sr);
  const sp = chain('SP', 'x', sy);
  const b1 = boom(7.6);
  sp.add(b1);
  const ep = chain('EP', 'x', b1, 7.6);
  const b2 = boom(7.6);
  ep.add(b2);
  const wp = chain('WP', 'x', b2, 7.6);
  const wy = chain('WY', 'z', wp);
  const wr = chain('WR', 'y', wy);
  const lee = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.1, 16), mats.armJoint);
  lee.position.y = 0.8;
  wr.add(lee);
  anchor('ssrms', ep, 0, 0.6, 0);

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
    if (Number.isFinite(j.sgant_xel)) dishPivot.rotation.z = rad(j.sgant_xel);
    if (Number.isFinite(j.sgant_elevation)) dishPivot.rotation.x = rad(j.sgant_elevation - 90) * 0.5;
    if (Number.isFinite(j.mt)) mt.position.x = THREE.MathUtils.clamp(-j.mt / 100, -20, 20);
    for (const [name, joint] of Object.entries(armJoints)) {
      const v = j[`arm_${name}`];
      if (Number.isFinite(v)) joint.rotation[joint.userData.axis] = rad(v);
    }
  }

  /**
   * Swap in the station assembled from the repo's print parts (web/tools/build_model.py).
   * Joints and anchors stay the same; only the module and wing meshes change.
   */
  async function loadDetailed(url = 'models/iss.glb') {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    gltf.scene.updateMatrixWorld(true);
    // gltfpack may wrap a mesh in a named node, so take the first mesh under the name.
    const byName = (n) => {
      let found = null;
      gltf.scene.getObjectByName(n)?.traverse((o) => { if (!found && o.isMesh) found = o; });
      return found;
    };
    const usMat = new THREE.MeshStandardMaterial({ color: 0xeeeee8, metalness: 0.12, roughness: 0.62 });
    const rsMat = new THREE.MeshStandardMaterial({ color: 0xdcd8c8, metalness: 0.15, roughness: 0.6 });
    const detail = new THREE.Group();
    detail.name = 'detailedModules';
    for (const [name, mat] of [['modules_us', usMat], ['modules_rs', rsMat]]) {
      const mesh = byName(name);
      if (!mesh) continue;
      if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
      mesh.material = mat;
      mesh.castShadow = mesh.receiveShadow = true;
    }
    // Keep the glTF hierarchy intact (gltfpack stores dequantisation in node transforms).
    detail.add(gltf.scene);
    root.add(detail);
    modules.visible = false;

    const blanket = byName('solar_wing');
    const frame = byName('solar_wing_frame');
    if (blanket && frame) {
      for (const m of [blanket, frame]) if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals();
      blanket.material = mats.cells;
      frame.material = mats.truss;
      for (const bga of Object.values(betas)) {
        const side = bga.userData.side;
        const wing = new THREE.Group();
        for (const part of [blanket, frame]) {
          const copy = part.clone();
          copy.matrixAutoUpdate = false;
          copy.matrix.copy(part.matrixWorld); // bake any parent transform from the glTF
          wing.add(copy);
        }
        // Print frame: root at x=0 running +x, width on y. Turn it out along the BGA's y.
        wing.rotation.z = side * Math.PI / 2;
        wing.position.y = side * 0.3;
        wing.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
        bga.add(wing);
        bga.getObjectByName('simpleWing').visible = false;
      }
      blanket.visible = frame.visible = false; // templates only
    }
  }

  return { root, setJoints, anchors, materials: mats, loadDetailed };
}
