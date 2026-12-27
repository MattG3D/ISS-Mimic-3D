import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Vignette + fine grain + slight cool grade, applied after tone mapping. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vignette: { value: 0.9 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, vignette;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float v = smoothstep(0.85, 0.2, length(d) * vignette);
      c.rgb *= mix(0.55, 1.0, v);
      c.rgb = mix(c.rgb, c.rgb * vec3(0.95, 1.0, 1.07), 0.6);
      c.rgb += (hash(vUv * 1000.0 + time) - 0.5) * 0.025;
      gl_FragColor = c;
    }`,
};

/**
 * One renderer shared by every page, so switching pages never tears down the
 * WebGL context. Pages mount a scene + camera; the stage also renders CSS labels
 * pinned to 3D anchors and can fly the camera between shots.
 */
export class Stage {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'label-layer';
    container.appendChild(this.labels.domElement);

    this.controls = null;
    this.clock = new THREE.Clock();
    this.flight = null;

    new ResizeObserver(() => this.resize()).observe(container);
    this.renderer.setAnimationLoop(() => this._tick());
  }

  mount({ scene, camera, onFrame, bloom = 0.45, target = new THREE.Vector3(), autoRotate = false }) {
    if (this.scene === scene && this.camera === camera) {
      this.onFrame = onFrame;
      return;
    }
    this.controls?.dispose();
    this.scene = scene;
    this.camera = camera;
    this.onFrame = onFrame;
    this.flight = null;
    // Controls listen on the label layer, which sits on top of the canvas.
    this.controls = new OrbitControls(camera, this.labels.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.copy(target);
    this.controls.autoRotate = autoRotate;
    this.controls.autoRotateSpeed = 0.2;
    this.controls.addEventListener('start', () => (this.flight = null));

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    if (bloom > 0) this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), bloom, 0.6, 0.85));
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.resize();
  }

  /** Fly the camera to a new position/target over `duration` seconds. */
  flyTo(position, target, duration = 2.4) {
    this.flight = {
      t: 0,
      duration,
      fromPos: this.camera.position.clone(),
      toPos: position.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: target.clone(),
    };
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.labels.setSize(w, h);
    this.composer?.setSize(w, h);
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  _tick() {
    if (!this.scene) return;
    const dt = Math.min(this.clock.getDelta(), 0.1);
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.duration);
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2; // easeInOutCubic
      // Arc the path outward a little so flights feel like a camera move, not a zoom.
      const mid = f.fromPos.clone().lerp(f.toPos, e);
      mid.multiplyScalar(1 + Math.sin(Math.PI * e) * 0.18);
      this.camera.position.copy(mid);
      this.controls.target.lerpVectors(f.fromTarget, f.toTarget, e);
      if (f.t >= 1) this.flight = null;
    }
    this.onFrame?.(dt, this.clock.elapsedTime);
    this.controls?.update();
    this.grade.uniforms.time.value = this.clock.elapsedTime;
    this.composer.render(dt);
    this.labels.render(this.scene, this.camera);
  }
}

export function starfield(radius = 2000) {
  const tex = new THREE.TextureLoader().load('textures/night-sky.png');
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 24),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, color: 0x8899aa, depthWrite: false })
  );
}
