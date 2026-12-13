import * as THREE from 'three';
import { createISS } from './iss.js';
import { createEarth, sunDirection } from './earth.js';
import { starfield } from './stage.js';
import { telemetry } from '../telemetry/stream.js';

const JOINTS = ['psarj', 'ssarj', 'ptrrj', 'strrj', 'beta1a', 'beta1b', 'beta2a', 'beta2b', 'beta3a', 'beta3b', 'beta4a', 'beta4b'];

/** Shortest-path angle easing so joints glide instead of snapping each second. */
function easeAngle(current, target, k) {
  const d = ((((target - current) % 360) + 540) % 360) - 180;
  return current + d * k;
}

/** The ISS floating above Earth, joints driven by live telemetry. */
export function createISSScene({ earthBelow = true } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040a);
  scene.add(starfield(3000));

  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 8000);
  camera.position.set(95, 48, 110);

  const sun = new THREE.DirectionalLight(0xfff4e0, 3.2);
  sun.position.set(120, 140, 60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 500 });
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x6fa8ff, 0x0b1830, 0.55)); // earthshine from below

  const iss = createISS();
  scene.add(iss.root);

  let earth = null;
  if (earthBelow) {
    earth = createEarth(1800);
    earth.group.position.set(0, -1800 - 420, 0); // ~420 km below, scaled scene
    earth.group.rotation.z = 0.2;
    earth.uniforms.sunDir.value.copy(sun.position).normalize();
    scene.add(earth.group);
  }

  const shown = Object.fromEntries(JOINTS.map((j) => [j, 0]));

  function onFrame(dt) {
    const k = 1 - Math.exp(-dt * 2.5);
    for (const j of JOINTS) {
      const target = telemetry.get(j);
      if (Number.isFinite(target)) shown[j] = easeAngle(shown[j], target, k);
    }
    iss.setJoints(shown);
    if (earth) earth.group.rotation.x += dt * 0.004; // ground slides by underneath
  }

  return { scene, camera, onFrame, iss, sun, earth, shown, target: new THREE.Vector3(0, -2, 6) };
}

export { sunDirection };
