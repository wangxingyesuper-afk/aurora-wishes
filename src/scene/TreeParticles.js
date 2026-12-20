import * as THREE from 'three';
import { PARTICLE_COUNT, THEMES, THEME_BY_ID } from '../config.js';
import { clamp, gaussian, mulberry32, smoothstep } from '../core/rng.js';

const TAU = Math.PI * 2;
const BASE_Y = -3.3;
const TOP_Y = 5.25;
const HEIGHT = TOP_Y - BASE_Y;
const MAX_RADIUS = 2.58;
const TIERS = 7;

const vertexShader = /* glsl */ `
  attribute vec3 aCloud;
  attribute vec3 aColor;
  attribute vec3 aCloudColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;
  attribute float aTwinkle;
  attribute float aSwirl;
  attribute float aDrift;
  attribute float aGrow;

  uniform float uTime;
  uniform float uMorph;
  uniform float uGrow;
  uniform float uPixelRatio;
  uniform float uPointScale;
  uniform float uDim;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpark;

  mat2 rotate2d(float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return mat2(c, -s, s, c);
  }

  void main() {
    float m = smoothstep(0.0, 1.0, uMorph);
    float intro = uGrow >= 0.999 ? 1.0 : smoothstep(aGrow, aGrow + 0.17, uGrow);
    vec3 p = mix(position, aCloud, m);

    // A soft whirlpool of particles during the tree <-> nebula transformation.
    p.xz = rotate2d(aSwirl * sin(m * 3.14159265) * 0.9) * p.xz;

    // Gentle orbital drift keeps the tree alive and lets the nebula breathe.
    float drift = uTime * aDrift * mix(0.42, 1.55, m);
    p.xz = rotate2d(drift) * p.xz;
    p.x += sin(uTime * 0.31 + aPhase) * 0.055 * m;
    p.y += sin(uTime * 0.38 + aPhase * 1.7) * 0.085 * m;

    // The opening title rises like a spiral of stardust from the ground.
    float settling = 1.0 - intro;
    p.xz = rotate2d(settling * (1.15 + aSwirl * 0.8)) * p.xz;
    p.y -= settling * 1.4;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    float twinkle = 0.68 + 0.32 * sin(uTime * aTwinkle + aPhase);
    float perspective = uPointScale / max(1.0, -mvPosition.z);
    float pointSize = aSize * uPixelRatio * perspective * mix(0.92, 0.78, m);
    pointSize *= mix(0.5, 1.0, intro) * (0.88 + 0.12 * twinkle);
    gl_PointSize = clamp(pointSize, 0.0, 96.0 * uPixelRatio);
    gl_Position = projectionMatrix * mvPosition;

    vColor = mix(aColor, aCloudColor, m);
    vAlpha = aAlpha * intro * mix(0.9, 1.0, twinkle) * uDim;
    vSpark = smoothstep(1.9, 3.3, aSize);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpark;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float halo = pow(smoothstep(0.5, 0.03, d), 2.25);
    float hot = pow(halo, 4.0);
    float rays = (exp(-abs(p.x) * 54.0) + exp(-abs(p.y) * 54.0)) * exp(-d * 8.5);
    float mask = max(halo, rays * vSpark * 0.85);
    vec3 color = vColor * (0.82 + 1.35 * hot + rays * vSpark * 0.75);
    gl_FragColor = vec4(color, mask * vAlpha);
  }
`;

function tierRadius(t) {
  const tier = t * TIERS;
  const local = tier - Math.floor(tier);
  const cone = MAX_RADIUS * Math.pow(Math.max(0, 1 - t), 1.08);
  return cone * (1.02 - 0.3 * local) + 0.035;
}

function parseTheme(theme) {
  const keys = [
    'leafA', 'leafB', 'leafC', 'ribbonA', 'ribbonB', 'ribbonC', 'ribbonAlt',
    'gold', 'amber', 'rose', 'white', 'cloudCore', 'cloudMid', 'cloudEdge', 'star', 'snow',
  ];
  return Object.fromEntries(keys.map((key) => [key, new THREE.Color(theme[key])]));
}

function mixInto(out, offset, a, b, t, brightness = 1) {
  out[offset] = (a.r + (b.r - a.r) * t) * brightness;
  out[offset + 1] = (a.g + (b.g - a.g) * t) * brightness;
  out[offset + 2] = (a.b + (b.b - a.b) * t) * brightness;
}

function pickCloudPosition(rng) {
  const radius = 0.9 + Math.pow(rng(), 0.8) * 5.9;
  const arm = Math.floor(rng() * 3);
  const theta = arm * (TAU / 3) + radius * 0.94 + gaussian(rng) * 0.28 + rng() * 0.34;
  const vertical = gaussian(rng) * (0.85 - 0.35 * (radius / 6.8));
  return {
    x: Math.cos(theta) * radius * 1.04,
    y: 0.75 + Math.sin(theta * 1.7) * 0.18 + vertical,
    z: Math.sin(theta) * radius * 0.7,
    radius,
    norm: clamp((radius - 0.9) / 5.9, 0, 1),
  };
}

function buildGeometry(count = PARTICLE_COUNT) {
  const rng = mulberry32(0xa0a0c0de);
  const treePos = new Float32Array(count * 3);
  const cloudPos = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  const phases = new Float32Array(count);
  const twinkles = new Float32Array(count);
  const swirls = new Float32Array(count);
  const drifts = new Float32Array(count);
  const grows = new Float32Array(count);
  const meta = new Array(count);
  const palette = THEMES.map(parseTheme);
  const themeColors = palette.map(() => ({
    tree: new Float32Array(count * 3),
    cloud: new Float32Array(count * 3),
  }));

  const setTree = (i, x, y, z) => {
    treePos[i * 3] = x;
    treePos[i * 3 + 1] = y;
    treePos[i * 3 + 2] = z;
  };
  const finish = (i, data) => {
    const c = pickCloudPosition(rng);
    cloudPos[i * 3] = c.x;
    cloudPos[i * 3 + 1] = c.y;
    cloudPos[i * 3 + 2] = c.z;
    sizes[i] = data.size;
    alphas[i] = data.alpha ?? 1;
    phases[i] = rng() * TAU;
    twinkles[i] = data.twinkle ?? 0.7 + rng() * 1.7;
    swirls[i] = (rng() - 0.5) * 2.6;
    drifts[i] = data.drift ?? 0.01 + rng() * 0.03;
    grows[i] = clamp(data.grow ?? (treePos[i * 3 + 1] - BASE_Y) / HEIGHT, 0, 0.96);
    meta[i] = { ...data, cloud: c };
  };

  // 1) Fine branch needles hug the seven-tiered silhouette, leaving the
  //    interior airy so the ribbons and tier skirts can read clearly.
  for (let i = 0; i < 20900; i += 1) {
    const t = 1 - Math.sqrt(1 - rng());
    const theta = rng() * TAU + t * 1.1;
    const radius = tierRadius(t) * (0.72 + rng() * 0.29) + gaussian(rng) * 0.035;
    setTree(i, Math.cos(theta) * radius, BASE_Y + t * HEIGHT + gaussian(rng) * 0.04, Math.sin(theta) * radius);
    finish(i, {
      kind: 'foliage',
      t,
      arm: 0,
      seed: rng(),
      seed2: rng(),
      size: 0.62 + rng() * 0.88,
      alpha: 0.34 + rng() * 0.3,
      drift: -0.02 + rng() * 0.034,
    });
  }

  // 2) Three long helical streamers: mint, champagne gold and opal-blue.
  for (let i = 20900; i < 38900; i += 1) {
    const arm = Math.floor(rng() * 3);
    const t = 0.012 + rng() * 0.966;
    const theta = arm * (TAU / 3) + t * TAU * 4.65 + gaussian(rng) * 0.028;
    const radius = tierRadius(t) * 1.055 + gaussian(rng) * (0.062 + 0.018 * t);
    setTree(i, Math.cos(theta) * radius, BASE_Y + t * HEIGHT + gaussian(rng) * 0.064, Math.sin(theta) * radius);
    finish(i, {
      kind: 'ribbon',
      t,
      arm,
      seed: rng(),
      seed2: rng(),
      size: 0.8 + rng() * 0.72 + (rng() > 0.965 ? 1.15 : 0),
      alpha: 0.68 + rng() * 0.24,
      drift: 0.016 + rng() * 0.05,
    });
  }

  // 3) Fairy lights are threaded directly along the streamers, so they trace
  //    the same spiral instead of scattering randomly across the crown.
  for (let i = 38900; i < 40300; i += 1) {
    const arm = Math.floor(rng() * 3);
    const t = 0.018 + rng() * 0.95;
    const theta = arm * (TAU / 3) + t * TAU * 4.65 + gaussian(rng) * 0.032;
    const radius = tierRadius(t) * 1.075 + gaussian(rng) * 0.036;
    setTree(i, Math.cos(theta) * radius, BASE_Y + t * HEIGHT + gaussian(rng) * 0.04, Math.sin(theta) * radius);
    finish(i, {
      kind: 'light',
      t,
      arm,
      seed: rng(),
      seed2: rng(),
      size: 2.35 + Math.pow(rng(), 1.7) * 2.9,
      alpha: 0.84 + rng() * 0.14,
      twinkle: 0.45 + rng() * 1.45,
      drift: 0.02 + rng() * 0.04,
    });
  }

  // 4) Bright fringes along the bottom lip of every tier give the tree its
  //    unmistakable ruffled silhouette.
  for (let i = 40300; i < 47300; i += 1) {
    const tierIndex = Math.min(TIERS - 1, Math.floor(Math.pow(rng(), 1.32) * TIERS));
    const local = Math.pow(rng(), 1.75) * 0.23;
    const t = (tierIndex + local) / TIERS;
    const theta = rng() * TAU + tierIndex * 0.62;
    const radius = tierRadius(t) * (1.025 + gaussian(rng) * 0.027);
    setTree(i, Math.cos(theta) * radius, BASE_Y + t * HEIGHT + 0.016 + gaussian(rng) * 0.03, Math.sin(theta) * radius);
    finish(i, {
      kind: 'fringe',
      t,
      arm: tierIndex % 3,
      seed: rng(),
      seed2: rng(),
      size: 0.62 + rng() * 0.76,
      alpha: 0.43 + rng() * 0.27,
      twinkle: 0.55 + rng() * 1.55,
      drift: 0.007 + rng() * 0.028,
    });
  }

  // 5) A three-armed galaxy pool resting beneath the tree.
  for (let i = 47300; i < 55300; i += 1) {
    const radius = 1.55 + Math.pow(rng(), 0.72) * 4.0;
    const arm = Math.floor(rng() * 3);
    const theta = arm * (TAU / 3) + radius * 1.86 + gaussian(rng) * 0.25;
    const x = Math.cos(theta) * radius * 1.17 + gaussian(rng) * 0.075;
    const z = Math.sin(theta) * radius * 0.76 + gaussian(rng) * 0.06;
    setTree(i, x, BASE_Y - 0.08 + gaussian(rng) * 0.055, z);
    finish(i, {
      kind: 'base',
      t: 0,
      arm,
      seed: rng(),
      seed2: rng(),
      radius,
      size: 0.64 + rng() * 1.1,
      alpha: 0.26 + rng() * 0.28,
      twinkle: 0.5 + rng() * 1.8,
      drift: 0.008 + rng() * 0.02,
      grow: 0.02 + rng() * 0.05,
    });
  }

  // 6) A sparse halo of loose fairy dust follows the streamers outward.
  for (let i = 55300; i < 58800; i += 1) {
    const t = rng() * 0.975;
    const arm = Math.floor(rng() * 3);
    const theta = arm * (TAU / 3) + t * TAU * 4.65 + gaussian(rng) * 0.32;
    const radius = tierRadius(t) * (1.06 + Math.abs(gaussian(rng)) * 0.25) + 0.06;
    setTree(i, Math.cos(theta) * radius, BASE_Y + t * HEIGHT + gaussian(rng) * 0.15, Math.sin(theta) * radius);
    finish(i, {
      kind: 'dust',
      t,
      arm,
      seed: rng(),
      seed2: rng(),
      size: 0.48 + rng() * 0.76,
      alpha: 0.2 + rng() * 0.26,
      twinkle: 0.8 + rng() * 2.1,
      drift: 0.035 + rng() * 0.14,
    });
  }

  // 7) Three translucent aurora veils rising around the crown.
  for (let i = 58800; i < count; i += 1) {
    const arm = Math.floor(rng() * 3);
    const t = rng();
    const theta = arm * (TAU / 3) + t * TAU * 3.05 + gaussian(rng) * 0.1;
    const radius = tierRadius(t) * (1.17 + rng() * 0.2) + 0.16 + gaussian(rng) * 0.05;
    setTree(i, Math.cos(theta) * radius, BASE_Y + t * HEIGHT + gaussian(rng) * 0.095, Math.sin(theta) * radius);
    finish(i, {
      kind: 'aura',
      t,
      arm,
      seed: rng(),
      seed2: rng(),
      size: 0.48 + rng() * 0.62,
      alpha: 0.15 + rng() * 0.19,
      twinkle: 0.5 + rng() * 1.3,
      drift: 0.032 + rng() * 0.06,
    });
  }

  for (let themeIndex = 0; themeIndex < palette.length; themeIndex += 1) {
    const colors = palette[themeIndex];
    const target = themeColors[themeIndex];
    for (let i = 0; i < count; i += 1) {
      const item = meta[i];
      const o = i * 3;
      const { kind, t, seed, seed2, arm, cloud } = item;
      let brightness = 1;
      let accent = 'gold';

      if (kind === 'foliage') {
        const topLight = smoothstep(0.06, 0.95, t);
        if (seed2 > 0.92) {
          mixInto(target.tree, o, colors.leafB, colors.leafC, 0.34 + seed * 0.52, 0.72 + topLight * 0.27);
        } else {
          mixInto(target.tree, o, colors.leafA, colors.leafB, 0.22 + seed * 0.7, 0.56 + topLight * 0.3);
        }
      } else if (kind === 'ribbon') {
        if (arm === 0) {
          mixInto(target.tree, o, colors.ribbonA, colors.ribbonB, Math.pow(seed, 2.2) * 0.65, 0.94 + seed2 * 0.35);
        } else if (arm === 1) {
          mixInto(target.tree, o, colors.gold, colors.ribbonC, seed * 0.62, 0.92 + seed2 * 0.34);
          accent = 'gold';
        } else {
          mixInto(target.tree, o, colors.ribbonAlt, colors.ribbonB, seed * seed * 0.54, 0.8 + seed2 * 0.3);
          accent = 'alt';
        }
      } else if (kind === 'light') {
        if (arm === 0) mixInto(target.tree, o, colors.gold, colors.amber, seed, 1.22 + seed2 * 0.42);
        else if (arm === 1) mixInto(target.tree, o, colors.rose, colors.white, seed * 0.36, 1.02 + seed2 * 0.36);
        else mixInto(target.tree, o, colors.ribbonA, colors.white, seed * 0.56, 1.05 + seed2 * 0.38);
      } else if (kind === 'fringe') {
        if (seed2 > 0.78) {
          mixInto(target.tree, o, colors.leafB, colors.leafC, seed, 0.84 + seed2 * 0.24);
        } else if (seed2 > 0.4) {
          mixInto(target.tree, o, colors.leafC, colors.ribbonA, seed, 0.76 + seed2 * 0.22);
        } else {
          mixInto(target.tree, o, colors.leafA, colors.leafB, 0.3 + seed * 0.55, 0.66 + seed2 * 0.22);
        }
      } else if (kind === 'base') {
        const u = clamp((item.radius - 1.55) / 4.05, 0, 1);
        if (seed2 > 0.64) mixInto(target.tree, o, colors.ribbonA, colors.ribbonB, seed * 0.55, 0.56 + (1 - u) * 0.24);
        else if (seed2 > 0.3) mixInto(target.tree, o, colors.ribbonAlt, colors.ribbonA, seed, 0.55 + (1 - u) * 0.22);
        else mixInto(target.tree, o, colors.gold, colors.amber, seed, 0.75 + (1 - u) * 0.22);
      } else if (kind === 'dust') {
        if (seed2 > 0.68) mixInto(target.tree, o, colors.ribbonC, colors.gold, seed, 0.86);
        else if (seed2 > 0.26) mixInto(target.tree, o, colors.ribbonA, colors.white, seed * 0.7, 0.8);
        else mixInto(target.tree, o, colors.ribbonAlt, colors.ribbonA, seed, 0.72);
      } else {
        if (arm === 0) mixInto(target.tree, o, colors.ribbonA, colors.white, seed * 0.42, 0.58 + seed2 * 0.22);
        else if (arm === 1) mixInto(target.tree, o, colors.ribbonAlt, colors.ribbonB, seed * 0.5, 0.56 + seed2 * 0.21);
        else mixInto(target.tree, o, colors.gold, colors.ribbonC, seed, 0.54 + seed2 * 0.2);
      }

      // The dispersed colour sweeps from a warm core through the palette's
      // signature hue into a contrasting, cooler rim.
      const cn = cloud.norm;
      let cA;
      let cB;
      let cT;
      if (cn < 0.48) {
        cA = colors.cloudCore;
        cB = colors.cloudMid;
        cT = smoothstep(0, 0.48, cn);
      } else {
        cA = colors.cloudMid;
        cB = colors.cloudEdge;
        cT = smoothstep(0.48, 1, cn);
      }
      let cloudBright = 0.7 + seed2 * 0.42;
      if (seed > 0.91) {
        cB = accent === 'gold' ? colors.rose : colors.white;
        cT = 0.3 + seed2 * 0.4;
        cloudBright += 0.18;
      }
      mixInto(target.cloud, o, cA, cB, cT, cloudBright);

      // Keep the brightness variable live so future palettes remain one place.
      void brightness;
    }
  }

  return {
    positions: treePos,
    clouds: cloudPos,
    sizes,
    alphas,
    phases,
    twinkles,
    swirls,
    drifts,
    grows,
    themeColors,
    count,
  };
}

export class TreeParticles {
  constructor() {
    const built = buildGeometry();
    this.themeColors = built.themeColors;
    this.count = built.count;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
    geometry.setAttribute('aCloud', new THREE.BufferAttribute(built.clouds, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(built.themeColors[0].tree.slice(), 3));
    geometry.setAttribute('aCloudColor', new THREE.BufferAttribute(built.themeColors[0].cloud.slice(), 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(built.sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(built.alphas, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(built.phases, 1));
    geometry.setAttribute('aTwinkle', new THREE.BufferAttribute(built.twinkles, 1));
    geometry.setAttribute('aSwirl', new THREE.BufferAttribute(built.swirls, 1));
    geometry.setAttribute('aDrift', new THREE.BufferAttribute(built.drifts, 1));
    geometry.setAttribute('aGrow', new THREE.BufferAttribute(built.grows, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 14);

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 0 },
        uGrow: { value: 0 },
        uPixelRatio: { value: Math.min(globalThis.devicePixelRatio || 1, 2) },
        uPointScale: { value: 27 },
        uDim: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    this.geometry = geometry;
    this.currentTheme = THEMES[0].id;
    this._colorFromTree = null;
    this._colorFromCloud = null;
    this._colorToTree = null;
    this._colorToCloud = null;
    this._colorProgress = 1;
    this._colorDuration = 1.1;
  }

  setPixelRatio(ratio) {
    this.material.uniforms.uPixelRatio.value = ratio;
  }

  setMorph(value) {
    this.material.uniforms.uMorph.value = value;
  }

  setGrow(value) {
    this.material.uniforms.uGrow.value = value;
  }

  setTheme(themeId, { immediate = false } = {}) {
    const theme = THEME_BY_ID[themeId] || THEMES[0];
    const index = THEMES.findIndex((entry) => entry.id === theme.id);
    const target = this.themeColors[index];
    const colorAttr = this.geometry.getAttribute('aColor');
    const cloudAttr = this.geometry.getAttribute('aCloudColor');
    if (immediate) {
      colorAttr.array.set(target.tree);
      cloudAttr.array.set(target.cloud);
      colorAttr.needsUpdate = true;
      cloudAttr.needsUpdate = true;
      this._colorProgress = 1;
      this.currentTheme = theme.id;
      return;
    }
    this._colorFromTree = colorAttr.array.slice();
    this._colorFromCloud = cloudAttr.array.slice();
    this._colorToTree = target.tree;
    this._colorToCloud = target.cloud;
    this._colorProgress = 0;
    this.currentTheme = theme.id;
  }

  update(dt, elapsed) {
    this.material.uniforms.uTime.value = elapsed;
    if (this._colorProgress < 1) {
      this._colorProgress = Math.min(1, this._colorProgress + dt / this._colorDuration);
      const t = this._colorProgress;
      const eased = t * t * (3 - 2 * t);
      const colorAttr = this.geometry.getAttribute('aColor');
      const cloudAttr = this.geometry.getAttribute('aCloudColor');
      const tree = colorAttr.array;
      const cloud = cloudAttr.array;
      const fromTree = this._colorFromTree;
      const fromCloud = this._colorFromCloud;
      const toTree = this._colorToTree;
      const toCloud = this._colorToCloud;
      for (let i = 0; i < tree.length; i += 1) {
        tree[i] = fromTree[i] + (toTree[i] - fromTree[i]) * eased;
        cloud[i] = fromCloud[i] + (toCloud[i] - fromCloud[i]) * eased;
      }
      colorAttr.needsUpdate = true;
      cloudAttr.needsUpdate = true;
      if (this._colorProgress >= 1) {
        this._colorFromTree = null;
        this._colorFromCloud = null;
        this._colorToTree = null;
        this._colorToCloud = null;
      }
    }
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export const TREE_CONSTANTS = { BASE_Y, TOP_Y, HEIGHT, MAX_RADIUS, TIERS };
