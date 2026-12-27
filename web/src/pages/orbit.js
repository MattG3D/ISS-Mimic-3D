import * as THREE from 'three';
import { createEarth, sunDirection, latLonToVector } from '../scene/earth.js';
import { starfield } from '../scene/stage.js';
import { loadTLE, issPosition, groundTrack } from '../telemetry/orbit.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { h, fmt } from '../ui/widgets.js';

const R = 10; // Earth radius in scene units
const KM = R / 6371;

export function mount({ stage, page }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040a);
  scene.add(starfield(800));
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);
  camera.position.set(0, 12, 30);

  const earth = createEarth(R);
  scene.add(earth.group);

  // ISS marker: glowing core + halo sprite
  const marker = new THREE.Group();
  marker.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffd27a })));
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.32, 48), new THREE.MeshBasicMaterial({ color: 0xffb547, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
  marker.add(halo);
  scene.add(marker);
  const tagEl = h(`<div class="tag3d"><div class="tag3d-card"><div class="tag3d-title">ISS</div><div class="tag3d-row"><span>Alt</span><b class="t-alt">—</b><i>km</i></div></div><div class="tag3d-stem"></div><div class="tag3d-dot"></div></div>`);
  const tag = new CSS2DObject(tagEl);
  tag.center.set(0, 1);
  marker.add(tag);

  // Ground-track line, past dim, future bright
  const trackGeom = new THREE.BufferGeometry();
  const track = new THREE.Line(trackGeom, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }));
  scene.add(track);

  // Line from ISS to sub-point
  const drop = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffb547, transparent: true, opacity: 0.5 }));
  scene.add(drop);

  const toVec = (p, alt = p.alt) => latLonToVector(p.lat, p.lon, R + alt * KM);

  function rebuildTrack() {
    const pts = groundTrack(45, 95, 30);
    const pos = [];
    const col = [];
    const past = new THREE.Color(0x5a7aa0);
    const future = new THREE.Color(0x39d0ff);
    for (const p of pts) {
      const v = toVec(p);
      pos.push(v.x, v.y, v.z);
      const c = p.offset < 0 ? past : future;
      col.push(c.r, c.g, c.b);
    }
    trackGeom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    trackGeom.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }

  let current = issPosition();
  const sync = () => {
    current = issPosition();
    earth.uniforms.sunDir.value.copy(sunDirection());
  };
  sync();
  rebuildTrack();
  loadTLE().then(() => { sync(); rebuildTrack(); });

  let first = true;
  stage.mount({
    scene,
    camera,
    bloom: 0.35,
    onFrame: (dt, t) => {
      current = issPosition();
      const v = toVec(current);
      marker.position.copy(v);
      marker.lookAt(0, 0, 0);
      halo.scale.setScalar(1 + 0.25 * Math.sin(t * 3));
      drop.geometry.setFromPoints([v, toVec(current, 0)]);
      if (first) {
        // Start with the camera looking down on the ISS.
        camera.position.copy(v.clone().normalize().multiplyScalar(30));
        first = false;
      }
    },
  });
  stage.controls.autoRotate = false;
  stage.flight = null;
  stage.controls.minDistance = 12;
  stage.controls.maxDistance = 80;

  const hud = h(`
    <section class="headline">
      <div class="kicker">Orbit · <span id="or-src">—</span></div>
      <h1>Ground track</h1>
      <div class="headline-stats">
        <div class="stat"><span class="l">Latitude</span><span class="v"><b id="or-lat">—</b><small>°</small></span></div>
        <div class="stat"><span class="l">Longitude</span><span class="v"><b id="or-lon">—</b><small>°</small></span></div>
        <div class="stat"><span class="l">Altitude</span><span class="v"><b id="or-alt">—</b><small>km</small></span></div>
        <div class="stat"><span class="l">Speed</span><span class="v"><b id="or-spd">—</b><small>km/h</small></span></div>
      </div>
      <div class="legend"><span style="color:#39d0ff">━━</span> next 95 min &nbsp; <span style="color:#5a7aa0">━━</span> last 45 min</div>
    </section>`);
  page.append(hud);

  const deg = (r) => (r * 180) / Math.PI;
  const tick = () => {
    const $ = (id) => hud.querySelector(id);
    $('#or-lat').textContent = fmt(deg(current.lat), 2);
    $('#or-lon').textContent = fmt(deg(current.lon), 2);
    $('#or-alt').textContent = fmt(current.alt, 0);
    $('#or-spd').textContent = Math.round(current.speed * 3600).toLocaleString();
    $('#or-src').textContent = current.source === 'tle' ? 'CelesTrak TLE' : 'estimated';
    tagEl.querySelector('.t-alt').textContent = fmt(current.alt, 0);
  };
  tick();
  const t1 = setInterval(tick, 1000);
  const t2 = setInterval(() => { sync(); rebuildTrack(); }, 60000);
  return () => { clearInterval(t1); clearInterval(t2); marker.remove(tag); };
}
