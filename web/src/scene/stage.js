import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * One renderer shared by every page. Pages mount a scene + camera into it,
 * so switching pages never tears down the WebGL context (important on a Pi).
 */
export class Stage {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.onFrame = null;
    this.clock = new THREE.Clock();

    this._resize = () => this.resize();
    new ResizeObserver(this._resize).observe(container);
    this.renderer.setAnimationLoop(() => this._tick());
  }

  mount({ scene, camera, onFrame, controls = true, bloom = 0.6, target = new THREE.Vector3() }) {
    this.controls?.dispose();
    this.scene = scene;
    this.camera = camera;
    this.onFrame = onFrame;
    this.controls = null;
    if (controls) {
      this.controls = new OrbitControls(camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.06;
      this.controls.target.copy(target);
      this.controls.autoRotate = true;
      this.controls.autoRotateSpeed = 0.25;
    }
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    if (bloom > 0) this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), bloom, 0.5, 0.82));
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  unmount() {
    this.controls?.dispose();
    this.scene = null;
    this.onFrame = null;
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  _tick() {
    if (!this.scene) return;
    const dt = this.clock.getDelta();
    this.onFrame?.(dt, this.clock.elapsedTime);
    this.controls?.update();
    this.composer.render(dt);
  }
}

export function starfield(radius = 2000) {
  const loader = new THREE.TextureLoader();
  const tex = loader.load('textures/night-sky.png');
  tex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 24),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, color: 0x8899aa, depthWrite: false })
  );
  return sky;
}
