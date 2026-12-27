import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';
import { createISS } from './iss.js';
import { createEarth } from './earth.js';
import { starfield } from './stage.js';
import { telemetry } from '../telemetry/stream.js';

// Telemetry name -> joint key in iss.setJoints()
const JOINT_SOURCES = {
  psarj: 'psarj',
  ssarj: 'ssarj',
  ptrrj: 'ptrrj',
  strrj: 'strrj',
  beta1a: 'beta1a',
  beta1b: 'beta1b',
  beta2a: 'beta2a',
  beta2b: 'beta2b',
  beta3a: 'beta3a',
  beta3b: 'beta3b',
  beta4a: 'beta4a',
  beta4b: 'beta4b',
  sgant_elevation: 'sgant_elevation',
  sgant_xel: 'sgant_xel',
  mt: 'MSS MT Position Float',
  ...Object.fromEntries(['SR', 'SY', 'SP', 'EP', 'WP', 'WY', 'WR'].map((j) => [`arm_${j}`, `SSRMS ${j} Measured Joint Position`])),
};

/** Shortest-path easing for angles so joints glide instead of snapping each second. */
const easeAngle = (cur, target, k) => cur + (((((target - cur) % 360) + 540) % 360) - 180) * k;

function flareTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * The persistent ISS world used by every station view: station, Earth, sun,
 * and a label for every anchor. Views pick a camera shot and which labels show.
 */
export function createWorld() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010207);
  scene.add(starfield(3000));

  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 9000);
  camera.position.set(260, 120, 260);

  const sunDir = new THREE.Vector3(0.55, 0.62, 0.32).normalize();
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.6);
  sun.position.copy(sunDir).multiplyScalar(200);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 500 });
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x5f8fd8, 0x0a1426, 0.6)); // earthshine from below
  scene.add(new THREE.AmbientLight(0x223355, 0.25));

  // A visible sun far away with a lens flare.
  const flareLight = new THREE.PointLight(0xffffff, 0, 0);
  flareLight.position.copy(sunDir).multiplyScalar(2500);
  const flare = new Lensflare();
  flare.addElement(new LensflareElement(flareTexture('rgba(255,250,235,1)', 'rgba(255,200,120,0)'), 420, 0, new THREE.Color(0xffffff)));
  flare.addElement(new LensflareElement(flareTexture('rgba(120,180,255,0.35)', 'rgba(120,180,255,0)'), 90, 0.5));
  flare.addElement(new LensflareElement(flareTexture('rgba(255,190,120,0.25)', 'rgba(255,190,120,0)'), 160, 0.75));
  flare.addElement(new LensflareElement(flareTexture('rgba(140,255,220,0.2)', 'rgba(140,255,220,0)'), 60, 0.95));
  flareLight.add(flare);
  scene.add(flareLight);

  const iss = createISS();
  scene.add(iss.root);
  iss.loadDetailed().catch((err) => console.warn('Detailed model unavailable, using simple one', err));

  const earth = createEarth(2200);
  earth.group.position.set(0, -2200 - 420, 0);
  earth.group.rotation.set(0.3, 0, 0.25);
  earth.uniforms.sunDir.value.copy(sunDir);
  scene.add(earth.group);

  // --- Labels ------------------------------------------------------------------
  const labelObjs = [];
  function setLabels(defs) {
    for (const o of labelObjs) o.parent?.remove(o);
    labelObjs.length = 0;
    defs.forEach((def, i) => {
      const anchor = iss.anchors[def.anchor];
      if (!anchor) return console.warn('Missing anchor', def.anchor);
      const el = document.createElement('div');
      el.className = 'tag3d';
      el.style.setProperty('--delay', `${i * 70}ms`);
      el.innerHTML = `
        <div class="tag3d-card">
          <div class="tag3d-title">${def.title}</div>
          ${def.rows.map(([k, , u]) => `<div class="tag3d-row"><span>${k}</span><b>—</b><i>${u}</i></div>`).join('')}
        </div>
        <div class="tag3d-stem"></div>
        <div class="tag3d-dot"></div>`;
      const obj = new CSS2DObject(el);
      obj.center.set(0, 1); // the dot (bottom-left) sits on the anchor
      obj.userData.def = def;
      obj.userData.cells = [...el.querySelectorAll('.tag3d-row b')];
      anchor.add(obj);
      labelObjs.push(obj);
    });
    refreshLabels();
  }

  function refreshLabels() {
    for (const o of labelObjs) {
      o.userData.def.rows.forEach(([, get], i) => {
        o.userData.cells[i].textContent = get();
      });
    }
  }

  /**
   * Keep pinned labels from covering each other: lift a card (and lengthen its
   * stem) until its box is clear of the cards already placed. Cards nearer the
   * bottom of the screen are placed first so stems stay short where possible.
   */
  function declutter() {
    const items = labelObjs
      .filter((o) => o.element.style.display !== 'none')
      .map((o) => {
        const card = o.element.querySelector('.tag3d-card');
        const lift = o.userData.lift ?? 0;
        const r = card.getBoundingClientRect();
        return { o, card, box: { left: r.left, right: r.right, top: r.top + lift, bottom: r.bottom + lift } };
      })
      .sort((a, b) => b.box.bottom - a.box.bottom);
    const placed = [];
    const pad = 6;
    for (const it of items) {
      let lift = 0;
      const hits = (l) => placed.some((p) => it.box.left < p.right + pad && it.box.right > p.left - pad && it.box.top - l < p.bottom + pad && it.box.bottom - l > p.top - pad);
      while (hits(lift) && lift < 320) lift += 8;
      it.o.userData.lift = lift;
      it.o.element.style.setProperty('--lift', `${lift}px`);
      placed.push({ left: it.box.left, right: it.box.right, top: it.box.top - lift, bottom: it.box.bottom - lift });
    }
  }
  let sinceDeclutter = 0;

  // --- Animation ---------------------------------------------------------------
  const shown = {};
  function onFrame(dt) {
    sinceDeclutter += dt;
    if (sinceDeclutter > 0.2 && labelObjs.length) {
      sinceDeclutter = 0;
      declutter();
    }
    const k = 1 - Math.exp(-dt * 2.5);
    for (const [key, src] of Object.entries(JOINT_SOURCES)) {
      const target = telemetry.get(src);
      if (!Number.isFinite(target)) continue;
      shown[key] = key === 'mt' ? target : easeAngle(shown[key] ?? target, target, k);
    }
    iss.setJoints(shown);
    earth.group.rotation.x += dt * 0.0035; // the ground slides by underneath
  }

  return { scene, camera, onFrame, iss, setLabels, refreshLabels };
}
