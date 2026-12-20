import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

const snowVertex = /* glsl */ `
  attribute float aSeed;
  attribute float aSize;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float speed = 0.18 + aSeed * 0.42;
    p.y = mod(p.y - uTime * speed + 4.0, 14.0) - 4.0;
    p.x += sin(uTime * 0.25 + aSeed * 31.0) * 0.42;
    p.z += cos(uTime * 0.19 + aSeed * 22.0) * 0.2;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aSize * uPixelRatio * (24.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
    vAlpha = 0.34 + 0.42 * (0.5 + 0.5 * sin(uTime * 0.75 + aSeed * 45.0));
  }
`;

const snowFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = pow(smoothstep(0.5, 0.02, d), 2.0);
    gl_FragColor = vec4(uColor, a * vAlpha);
  }
`;

function createFlakeTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size / 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.shadowColor = '#c4f5ff';
  ctx.shadowBlur = 6;
  for (let arm = 0; arm < 6; arm += 1) {
    ctx.save();
    ctx.rotate((arm * Math.PI) / 3);
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -45);
    ctx.stroke();
    for (const [distance, length] of [[18, 12], [30, 10], [39, 7]]) {
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(0, -distance);
      ctx.lineTo(length, -distance - length);
      ctx.moveTo(0, -distance);
      ctx.lineTo(-length, -distance - length);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Snowfall {
  constructor(theme, { flakeCount = 24 } = {}) {
    const rng = mulberry32(0x51ee7);
    this.flakeCount = flakeCount;
    this.flakes = [];
    this.color = new THREE.Color(theme.snow);

    const count = 1300;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (rng() - 0.5) * 20;
      positions[i * 3 + 1] = rng() * 14 - 4;
      positions[i * 3 + 2] = rng() * 13 - 7;
      seeds[i] = rng();
      sizes[i] = 0.9 + Math.pow(rng(), 2.5) * 2.0;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader: snowVertex,
      fragmentShader: snowFragment,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(globalThis.devicePixelRatio || 1, 2) },
        uColor: { value: this.color },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.geometry = geometry;

    this.group = new THREE.Group();
    this.group.add(this.points);
    const flakeTexture = createFlakeTexture();
    this.flakeTexture = flakeTexture;
    for (let i = 0; i < flakeCount; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: flakeTexture,
        color: this.color.clone(),
        transparent: true,
        opacity: 0.18 + rng() * 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      const size = 0.28 + rng() * 0.44;
      sprite.scale.setScalar(size);
      const flake = {
        sprite,
        material,
        size,
        baseX: (rng() - 0.5) * 17,
        y: rng() * 14 - 4,
        z: rng() * 10 - 6,
        speed: 0.16 + rng() * 0.3,
        sway: 0.3 + rng() * 0.7,
        phase: rng() * Math.PI * 2,
        spin: (rng() - 0.5) * 0.5,
        baseOpacity: 0.18 + rng() * 0.24,
      };
      this.flakes.push(flake);
      this.group.add(sprite);
    }
  }

  setPixelRatio(ratio) {
    this.material.uniforms.uPixelRatio.value = ratio;
  }

  setTheme(theme) {
    this.targetColor = new THREE.Color(theme.snow);
  }

  update(dt, elapsed) {
    this.material.uniforms.uTime.value = elapsed;
    if (this.targetColor) this.color.lerp(this.targetColor, 1 - Math.exp(-dt * 2));
    for (const flake of this.flakes) {
      flake.y -= dt * flake.speed;
      if (flake.y < -4.2) flake.y = 10;
      const x = flake.baseX + Math.sin(elapsed * 0.22 * flake.sway + flake.phase) * 0.42;
      flake.sprite.position.set(x, flake.y, flake.z);
      flake.sprite.material.rotation += dt * flake.spin;
      const wave = 0.72 + 0.28 * Math.sin(elapsed * 0.5 + flake.phase);
      flake.material.opacity = flake.baseOpacity * wave;
      flake.material.color.copy(this.color);
    }
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.flakeTexture.dispose();
    for (const flake of this.flakes) flake.material.dispose();
  }
}
