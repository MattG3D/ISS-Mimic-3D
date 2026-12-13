import * as THREE from 'three';

/**
 * Day/night Earth with city lights on the dark side and a thin atmosphere rim.
 * `sunDir` is a world-space unit vector toward the sun.
 */
export function createEarth(radius = 1) {
  const loader = new THREE.TextureLoader();
  const load = (p) => {
    const t = loader.load(p);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const day = load('textures/earth-blue-marble.jpg');
  const night = load('textures/earth-night.jpg');
  const bump = loader.load('textures/earth-topology.png');
  const water = loader.load('textures/earth-water.png');

  const uniforms = {
    dayMap: { value: day },
    nightMap: { value: night },
    bumpMap: { value: bump },
    waterMap: { value: water },
    sunDir: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D dayMap, nightMap, waterMap;
      uniform vec3 sunDir;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec3 n = normalize(vNormalW);
        float d = dot(n, normalize(sunDir));
        float dayMix = smoothstep(-0.15, 0.25, d);
        vec3 dayCol = texture2D(dayMap, vUv).rgb;
        vec3 nightCol = texture2D(nightMap, vUv).rgb * vec3(1.0, 0.85, 0.6) * 1.6;
        // Ocean glint
        vec3 viewDir = normalize(cameraPosition - vPosW);
        vec3 h = normalize(normalize(sunDir) + viewDir);
        float spec = pow(max(dot(n, h), 0.0), 120.0) * texture2D(waterMap, vUv).r * 0.25;
        vec3 col = mix(nightCol, dayCol * (0.25 + 0.95 * max(d, 0.0)) + spec, dayMix);
        // Rim light from atmosphere
        float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
        col += vec3(0.25, 0.55, 1.0) * rim * (0.25 + 0.75 * dayMix);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });

  const earth = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), material);

  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.025, 96, 48),
    new THREE.ShaderMaterial({
      uniforms: { sunDir: uniforms.sunDir },
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vNormalW;
        varying vec3 vPosW;
        void main() {
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vPosW = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 sunDir;
        varying vec3 vNormalW;
        varying vec3 vPosW;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vPosW);
          float rim = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 2.5);
          float lit = smoothstep(-0.3, 0.4, dot(normalize(vNormalW), normalize(sunDir)));
          gl_FragColor = vec4(vec3(0.3, 0.6, 1.0) * rim * (0.2 + lit), rim);
        }`,
    })
  );

  const group = new THREE.Group();
  group.add(earth, atmosphere);
  return { group, earth, uniforms };
}

/** Approximate sun direction in ECEF-ish frame (good enough for a terminator). */
export function sunDirection(date = new Date()) {
  const dayOfYear = (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5;
  const decl = THREE.MathUtils.degToRad(-23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10)));
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const lon = THREE.MathUtils.degToRad((12 - hours) * 15); // subsolar longitude
  return latLonToVector(decl, lon, 1);
}

/** Lat/lon in radians to a point on a sphere in three.js space (Y up, prime meridian at +X). */
export function latLonToVector(lat, lon, r = 1) {
  return new THREE.Vector3(r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), -r * Math.cos(lat) * Math.sin(lon));
}
