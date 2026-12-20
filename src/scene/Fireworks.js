import * as THREE from 'three';
import { gaussian, mulberry32, clamp } from '../core/rng.js';

const TAU = Math.PI * 2;

const peonyVertex = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uAge;
  uniform float uPixelRatio;
  uniform float uPointScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.66 + 0.34 * sin(uTime * 11.0 + aPhase);
    gl_PointSize = aSize * uPixelRatio * (uPointScale / max(1.0, -mv.z)) * (1.0 - 0.28 * uAge);
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
    vAlpha = uOpacity * twinkle;
  }
`;

const peonyFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float halo = pow(smoothstep(0.5, 0.02, d), 2.2);
    float hot = pow(halo, 4.0);
    float rays = (exp(-abs(p.x) * 55.0) + exp(-abs(p.y) * 55.0)) * exp(-d * 8.5);
    float mask = max(halo, rays * 0.5);
    gl_FragColor = vec4(vColor * (0.86 + 1.35 * hot), mask * vAlpha);
  }
`;

const shapeVertex = /* glsl */ `
  attribute vec3 aOrigin;
  attribute vec3 aTarget;
  attribute vec3 aColor;
  attribute float aSeed;
  attribute float aSize;
  uniform float uProgress;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uPointScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float delay = aSeed * 0.14;
    float t = clamp((uProgress - delay) / max(0.01, 1.0 - delay), 0.0, 1.0);
    float settle = 1.0 - pow(1.0 - t, 3.0);
    // A quick breath outward, then collapse cleanly onto each pixel so the
    // phrase/photo is crisp for most of its lifetime before fading.
    float bloom = sin(min(t * 1.3, 1.0) * 3.14159265) * pow(1.0 - t, 2.0);
    vec3 direction = normalize(aTarget + vec3(0.0001, 0.0001, 0.0001));
    vec3 p = aOrigin + aTarget * settle + direction * bloom * (0.36 + aSeed * 0.58);
    p.y += sin(aSeed * 34.0 + uTime * 0.75) * 0.018;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float twinkle = 0.72 + 0.28 * sin(uTime * 5.2 + aSeed * 40.0);
    gl_PointSize = aSize * uPixelRatio * (uPointScale / max(1.0, -mv.z)) * mix(1.12, 0.88, t) * twinkle;
    gl_Position = projectionMatrix * mv;
    float fadeIn = smoothstep(0.0, 0.055, t);
    float fadeOut = 1.0 - smoothstep(0.86, 1.0, t);
    vColor = aColor;
    vAlpha = fadeIn * fadeOut * twinkle;
  }
`;

const shapeFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float halo = pow(smoothstep(0.5, 0.025, d), 2.0);
    float hot = pow(halo, 4.0);
    float rays = (exp(-abs(p.x) * 58.0) + exp(-abs(p.y) * 58.0)) * exp(-d * 9.0);
    float mask = max(halo, rays * 0.42);
    gl_FragColor = vec4(vColor * (0.86 + 1.25 * hot), mask * vAlpha);
  }
`;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法读取演出照片'));
    image.src = src;
  });
}

function addColor(out, offset, color, brightness) {
  out[offset] = color.r * brightness;
  out[offset + 1] = color.g * brightness;
  out[offset + 2] = color.b * brightness;
}

function evenlyPick(array, count) {
  if (array.length <= count) return array.slice();
  const picked = [];
  for (let i = 0; i < count; i += 1) {
    picked.push(array[Math.floor((i / count) * array.length)]);
  }
  return picked;
}

/** A deterministic random subset avoids scan-line moiré in glyph fireworks. */
function randomPick(array, count, seed = 0x51a7c0de) {
  if (array.length <= count) return array.slice();
  const rng = mulberry32(seed);
  const indices = Array.from({ length: array.length }, (_, index) => index);
  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(rng() * (indices.length - i));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices.slice(0, count).map((index) => array[index]);
}

/**
 * Draw a short wish into an offscreen canvas and sample its opaque pixels.
 * Coordinates are normalised by the bounding-box width, with y increasing up.
 */
function sampleText(text) {
  const canvas = document.createElement('canvas');
  const measure = canvas.getContext('2d');
  const fontSize = 148;
  const font = `900 ${fontSize}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Cormorant Garamond Variable", sans-serif`;
  measure.font = font;
  const width = Math.ceil(measure.measureText(text).width + 48);
  const height = Math.ceil(fontSize * 1.5);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, width, height);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, width / 2, height / 2 + 3);
  const image = ctx.getImageData(0, 0, width, height).data;
  const candidates = [];
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  const step = 2;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (image[(y * width + x) * 4 + 3] > 110) {
        candidates.push([x, y]);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (candidates.length < 20) return null;
  const picked = randomPick(candidates, 2100);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const boxWidth = Math.max(1, maxX - minX);
  const points = picked.map(([x, y], index) => ({
    x: (x - centerX) / boxWidth,
    y: -(y - centerY) / boxWidth,
    seed: ((index * 0.61803398875) % 1),
    size: 1.1 + ((index * 37) % 13) / 22,
  }));
  return { points, heightRatio: (maxY - minY) / boxWidth };
}

/** Turn a photo into a compact cloud of coloured particles (the pixels are never uploaded). */
async function samplePhoto(entry) {
  const image = await loadImage(entry.dataUrl);
  const aspect = image.naturalWidth / image.naturalHeight;
  // Use one particle per grid cell on a ~4096-cell grid sized to the photo's
  // aspect. This gives an even LED-like matrix without row-scan aliasing.
  const targetPoints = 4096;
  const longSide = Math.max(24, Math.round(Math.sqrt(targetPoints * Math.max(aspect, 1 / aspect))));
  const finalW = aspect >= 1 ? longSide : Math.max(24, Math.round(longSide * aspect));
  const finalH = aspect >= 1 ? Math.max(24, Math.round(longSide / aspect)) : longSide;
  const canvas = document.createElement('canvas');
  canvas.width = finalW;
  canvas.height = finalH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, finalW, finalH);
  ctx.drawImage(image, 0, 0, finalW, finalH);
  const pixels = ctx.getImageData(0, 0, finalW, finalH).data;
  const candidates = [];
  for (let y = 0; y < finalH; y += 1) {
    for (let x = 0; x < finalW; x += 1) {
      const i = (y * finalW + x) * 4;
      const r = pixels[i] / 255;
      const g = pixels[i + 1] / 255;
      const b = pixels[i + 2] / 255;
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (luminance < 0.004) continue;
      candidates.push([x, y, pixels[i], pixels[i + 1], pixels[i + 2]]);
    }
  }
  if (candidates.length < 40) return null;
  const picked = candidates.length > 4300 ? randomPick(candidates, 4300, 0x909c0de) : candidates;
  const size = 1.5 + Math.min(finalW, finalH) * 0.0035;
  const points = picked.map(([x, y, r, g, b], index) => ({
    x: (x + 0.5) / finalW - 0.5,
    y: (finalH / 2 - (y + 0.5)) / finalW,
    r: Math.pow(r / 255, 2.0) * 2.45 + 0.06,
    g: Math.pow(g / 255, 2.0) * 2.45 + 0.06,
    b: Math.pow(b / 255, 2.0) * 2.45 + 0.06,
    seed: (index * 0.61803398875) % 1,
    size,
  }));
  return { points, heightRatio: finalH / finalW };
}

export class Fireworks {
  constructor(scene, { onSound = null, onComplete = null } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'fireworks';
    scene.add(this.group);
    this.onSound = onSound;
    this.onComplete = onComplete;
    this.time = 0;
    this.elapsed = 0;
    this.pixelRatio = Math.min(globalThis.devicePixelRatio || 1, 2);
    this.viewWidth = 15;
    this.bursts = [];
    this.shapes = [];
    this.show = null;
    this.busy = false;
    this.stageCamera = null;
    this.stageTarget = null;
    this._rng = mulberry32(0xf1e4a);
  }

  /**
   * Place the effects in a view-aligned stage centred on the orbit target.
   * This keeps lettering and photo fireworks upright from every camera angle.
   */
  setStage(camera, target) {
    this.stageCamera = camera;
    this.stageTarget = target;
    this.group.position.copy(target);
    this.group.quaternion.copy(camera.quaternion);
    if (this.stageDrop) {
      this.group.position.add(new THREE.Vector3(0, -this.stageDrop, 0).applyQuaternion(camera.quaternion));
    }
  }

  setPixelRatio(ratio) {
    this.pixelRatio = ratio;
    for (const burst of this.bursts) burst.material.uniforms.uPixelRatio.value = ratio;
    for (const shape of this.shapes) shape.material.uniforms.uPixelRatio.value = ratio;
  }

  spawnPeony({
    x = 0, y = 3.1, z = 0.5, colors = ['#ffffff'], count = 280, speed = 2.8,
    life = 2.25, gravity = 0.56, drag = 0.9, size = 1.15, flatten = 0, sound = 'boom',
  } = {}) {
    const rng = this._rng;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const colorAttr = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const linear = colors.map((value) => new THREE.Color(value));
    const origins = { x, y, z };
    for (let i = 0; i < count; i += 1) {
      const dx = gaussian(rng);
      const dy = gaussian(rng);
      const dz = gaussian(rng);
      const length = Math.hypot(dx, dy, dz) || 1;
      const shell = i % 5 === 0 ? 0.3 + rng() * 0.32 : 0.68 + rng() * 0.34;
      const magnitude = speed * shell;
      const directionY = dy / length;
      const directionNormalizer = flatten ? Math.hypot(dx / length, directionY * flatten, dz / length) || 1 : 1;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      velocities[i * 3] = (dx / length) * magnitude / directionNormalizer;
      velocities[i * 3 + 1] = directionY * magnitude / directionNormalizer + 0.16;
      velocities[i * 3 + 2] = (dz / length) * magnitude / directionNormalizer;
      const color = linear[Math.floor(rng() * linear.length)];
      addColor(colorAttr, i * 3, color, 1.55 + rng() * 0.65);
      sizes[i] = size * (0.72 + Math.pow(rng(), 2) * 1.35);
      phases[i] = rng() * TAU;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colorAttr, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), 8);
    const material = new THREE.ShaderMaterial({
      vertexShader: peonyVertex,
      fragmentShader: peonyFragment,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uAge: { value: 0 },
        uPixelRatio: { value: this.pixelRatio },
        uPointScale: { value: 27 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 7;
    this.group.add(points);
    this.bursts.push({ points, geometry, material, velocities, positions, origins, age: 0, life, gravity, drag });
    if (sound) this.onSound?.(sound, { pan: clamp(x / Math.max(4, this.viewWidth * 0.28), -1, 1) });
  }

  _spawnShape(sample, { originY = 3.05, maxWidth = 5.8, maxHeight = 2.0, z = 1.3, duration = 3.3, pointSize = 1.25 } = {}) {
    if (!sample || !sample.points?.length) return;
    const widthLimit = Math.min(maxWidth, this.viewWidth * 0.68);
    let width = widthLimit;
    let height = width * sample.heightRatio;
    if (height > maxHeight) {
      height = maxHeight;
      width = height / Math.max(0.001, sample.heightRatio);
    }
    const count = sample.points.length;
    const origins = new Float32Array(count * 3);
    const targets = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    const origin = new THREE.Vector3(0, originY, z);
    for (let i = 0; i < count; i += 1) {
      const point = sample.points[i];
      origins[i * 3] = origin.x;
      origins[i * 3 + 1] = origin.y;
      origins[i * 3 + 2] = origin.z;
      targets[i * 3] = point.x * width;
      targets[i * 3 + 1] = point.y * width;
      targets[i * 3 + 2] = (point.seed - 0.5) * 0.38;
      if (point.r !== undefined) {
        colors[i * 3] = point.r;
        colors[i * 3 + 1] = point.g;
        colors[i * 3 + 2] = point.b;
      } else {
        colors[i * 3] = sample.colors[i * 3];
        colors[i * 3 + 1] = sample.colors[i * 3 + 1];
        colors[i * 3 + 2] = sample.colors[i * 3 + 2];
      }
      seeds[i] = point.seed ?? (i * 0.61803398875) % 1;
      sizes[i] = (point.size ?? pointSize) * pointSize;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3));
    geometry.setAttribute('aTarget', new THREE.BufferAttribute(targets, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.boundingSphere = new THREE.Sphere(origin, 8);
    const material = new THREE.ShaderMaterial({
      vertexShader: shapeVertex,
      fragmentShader: shapeFragment,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: this.elapsed },
        uPixelRatio: { value: this.pixelRatio },
        uPointScale: { value: 27 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 8;
    this.group.add(points);
    this.shapes.push({ points, geometry, material, age: 0, duration });
  }

  _spawnWishText(text, theme) {
    const sampled = sampleText(text);
    if (!sampled) return;
    const palette = [theme.ribbonA, theme.gold, theme.ribbonAlt, theme.rose].map((value) => new THREE.Color(value));
    const colors = new Float32Array(sampled.points.length * 3);
    for (let i = 0; i < sampled.points.length; i += 1) {
      const point = sampled.points[i];
      const t = clamp(point.x + 0.5, 0, 1) * (palette.length - 1);
      const index = Math.min(palette.length - 2, Math.floor(t));
      const local = t - index;
      colors[i * 3] = (palette[index].r + (palette[index + 1].r - palette[index].r) * local) * 1.7;
      colors[i * 3 + 1] = (palette[index].g + (palette[index + 1].g - palette[index].g) * local) * 1.7;
      colors[i * 3 + 2] = (palette[index].b + (palette[index + 1].b - palette[index].b) * local) * 1.7;
    }
    this._spawnShape({ ...sampled, colors }, { originY: 3.3, maxWidth: 6.65, maxHeight: 2.15, duration: 3.25, pointSize: 1.42 });
    this.onSound?.('shimmer', { pan: 0 });
  }

  _spawnPhotoShape(sample) {
    if (!sample) return;
    this._spawnShape(sample, { originY: 3.45, maxWidth: 6.15, maxHeight: 4.65, duration: 3.15, pointSize: 1.62, z: 1.6 });
    this.onSound?.('shimmer', { pan: 0 });
  }

  async startShow({ word = '圣诞快乐', photos = [], theme, viewWidth = 15 }) {
    if (this.busy) return false;
    this.busy = true;
    try {
      const portraitCompact = window.innerWidth < 960 && window.innerHeight > window.innerWidth;
      this.stageDrop = portraitCompact ? 4.75 : 0;
      if (this.stageCamera && this.stageTarget) this.setStage(this.stageCamera, this.stageTarget);
      const selected = evenlyPick(photos, 4);
      const samples = (await Promise.all(selected.map((photo) => samplePhoto(photo).catch(() => null)))).filter(Boolean);
      const events = [];
      const start = this.time;
      const add = (delay, action) => events.push({ at: start + delay, action });
      const side = Math.min(4.6, Math.max(1.55, this.viewWidth * 0.28));
      const gold = [theme.gold, theme.amber, theme.white];
      const cool = [theme.ribbonA, theme.white, theme.ribbonAlt];
      const blush = [theme.rose, theme.white, theme.ribbonC];

      add(0.05, () => this._spawnWishText(word, theme));
      add(0.65, () => this.spawnPeony({ x: -side, y: 3.55, z: -0.4, colors: cool, count: 230, speed: 2.35, size: 1.0, life: 2.1 }));
      add(1.25, () => this.spawnPeony({ x: side, y: 2.65, z: 0.2, colors: blush, count: 240, speed: 2.3, size: 1.0, life: 2.1 }));

      let end;
      if (samples.length) {
        let lastStart = 3.2;
        samples.forEach((sample, index) => {
          const at = 3.25 + index * 2.7;
          lastStart = at;
          add(at, () => this._spawnPhotoShape(sample));
          add(at + 1.35, () => this.spawnPeony({
            x: index % 2 === 0 ? -side : side,
            y: 3.3 - (index % 2) * 0.6,
            z: -0.4,
            colors: index % 2 === 0 ? gold : cool,
            count: 190,
            speed: 2.05,
            size: 0.95,
            life: 1.9,
          }));
          add(at + 2.05, () => this.spawnPeony({
            x: index % 2 === 0 ? side : -side,
            y: 2.45 + (index % 2) * 0.7,
            z: 0.2,
            colors: index % 2 === 0 ? blush : gold,
            count: 180,
            speed: 2.1,
            size: 0.9,
            life: 1.9,
          }));
        });
        end = lastStart + 3.55;
      } else {
        add(2.55, () => this.spawnPeony({ x: 0, y: 3.65, z: -0.6, colors: gold, count: 360, speed: 3.0, size: 1.15, life: 2.4 }));
        add(3.25, () => this.spawnPeony({ x: -side, y: 2.9, z: 0.4, colors: cool, count: 250, speed: 2.5, size: 1.05, life: 2.2 }));
        add(3.9, () => this.spawnPeony({ x: side, y: 3.4, z: -0.5, colors: blush, count: 260, speed: 2.6, size: 1.05, life: 2.2 }));
        add(4.65, () => this.spawnPeony({ x: -side * 0.62, y: 4.25, z: 0, colors: [theme.ribbonAlt, theme.white, theme.ribbonA], count: 220, speed: 2.25, size: 1.0, life: 2.1 }));
        add(5.3, () => this.spawnPeony({ x: side * 0.62, y: 4.05, z: -0.3, colors: gold, count: 240, speed: 2.4, size: 1.05, life: 2.2 }));
        add(5.95, () => this.spawnPeony({ x: 0, y: 2.55, z: 0.5, colors: [theme.rose, theme.ribbonC, theme.white], count: 300, speed: 2.75, size: 1.1, life: 2.3 }));
        end = 8.55;
      }
      events.sort((a, b) => a.at - b.at);
      this.show = { start, cursor: 0, events, end: start + end };
      this.viewWidth = viewWidth;
      return true;
    } catch (error) {
      this.busy = false;
      throw error;
    }
  }

  cancel() {
    this.show = null;
    this.busy = false;
    for (const shape of this.shapes) {
      this.group.remove(shape.points);
      shape.geometry.dispose();
      shape.material.dispose();
    }
    this.shapes = [];
    for (const burst of this.bursts) {
      this.group.remove(burst.points);
      burst.geometry.dispose();
      burst.material.dispose();
    }
    this.bursts = [];
  }

  update(dt, elapsed, viewWidth) {
    this.time += dt;
    this.elapsed = elapsed;
    this.viewWidth = viewWidth || this.viewWidth;

    if (this.show) {
      while (this.show.cursor < this.show.events.length && this.show.events[this.show.cursor].at <= this.time) {
        const event = this.show.events[this.show.cursor];
        this.show.cursor += 1;
        event.action();
      }
      if (this.time >= this.show.end) {
        this.show = null;
        this.busy = false;
        this.onComplete?.();
      }
    }

    for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
      const burst = this.bursts[i];
      burst.age += dt;
      const progress = Math.min(1, burst.age / burst.life);
      const damping = Math.exp(-burst.drag * dt);
      const { positions, velocities, material } = burst;
      const count = positions.length / 3;
      for (let p = 0; p < count; p += 1) {
        const o = p * 3;
        velocities[o + 1] -= burst.gravity * dt;
        velocities[o] *= damping;
        velocities[o + 1] *= damping;
        velocities[o + 2] *= damping;
        positions[o] += velocities[o] * dt;
        positions[o + 1] += velocities[o + 1] * dt;
        positions[o + 2] += velocities[o + 2] * dt;
      }
      burst.geometry.getAttribute('position').needsUpdate = true;
      material.uniforms.uTime.value = elapsed;
      material.uniforms.uAge.value = progress;
      material.uniforms.uOpacity.value = (progress < 0.07 ? progress / 0.07 : Math.pow(1 - progress, 1.45)) * (0.9 + 0.1 * Math.sin(elapsed * 17));
      if (burst.age >= burst.life) {
        this.group.remove(burst.points);
        burst.geometry.dispose();
        burst.material.dispose();
        this.bursts.splice(i, 1);
      }
    }

    for (let i = this.shapes.length - 1; i >= 0; i -= 1) {
      const shape = this.shapes[i];
      shape.age += dt;
      const progress = shape.age / shape.duration;
      shape.material.uniforms.uProgress.value = Math.min(1, progress);
      shape.material.uniforms.uTime.value = elapsed;
      if (progress >= 1) {
        this.group.remove(shape.points);
        shape.geometry.dispose();
        shape.material.dispose();
        this.shapes.splice(i, 1);
      }
    }
  }

  dispose() {
    this.cancel();
  }
}
