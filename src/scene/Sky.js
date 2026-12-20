import * as THREE from 'three';
import { mulberry32, gaussian } from '../core/rng.js';

const skyVertex = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFragment = /* glsl */ `
  precision highp float;
  varying vec3 vDirection;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  uniform vec3 uAccent;
  uniform float uTime;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.55;
    for (int i = 0; i < 4; i++) {
      value += noise(p) * amplitude;
      p = p * 2.02 + vec2(13.1, 7.7);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 d = normalize(vDirection);
    float y = d.y;
    vec3 col = mix(uHorizon, uTop, smoothstep(-0.1, 0.78, y));

    // A low horizon haze and a soft pool of light behind the tree.
    col += uGlow * exp(-pow((y + 0.02) * 4.5, 2.0)) * 0.32;
    float facing = max(0.0, -d.z + 0.12);
    col += uGlow * pow(facing, 5.5) * exp(-pow(y * 2.0, 2.0)) * 0.24;

    // Long, slow curtains of light. Two frequencies keep them organic.
    vec2 q = vec2(d.x * 2.6 + uTime * 0.018, d.y * 2.4 + uTime * 0.012);
    float cloud = fbm(q) + 0.5 * fbm(q * 2.3 + 4.7);
    float fold = sin(d.x * 7.8 + cloud * 2.8 + uTime * 0.055);
    float ribbon = pow(max(0.0, fold * 0.5 + 0.5), 6.0);
    float hem = smoothstep(0.05, 0.34, y) * smoothstep(0.83, 0.4, y);
    float striations = 0.55 + 0.45 * sin(d.x * 41.0 + cloud * 10.0 + uTime * 0.09);
    col += uAccent * ribbon * hem * (0.16 + 0.2 * striations);

    // Dark, quiet floor so the particle tree owns the foreground.
    col *= mix(0.55, 1.0, smoothstep(-0.55, 0.22, y));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const starVertex = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aTwinkle;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.64 + 0.36 * sin(uTime * aTwinkle + aPhase);
    gl_PointSize = aSize * uPixelRatio * (44.0 / max(1.0, -mv.z)) * (0.75 + 0.25 * twinkle);
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
    vAlpha = twinkle;
  }
`;

const starFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = pow(smoothstep(0.5, 0.0, d), 2.6);
    gl_FragColor = vec4(vColor * (0.8 + a), a * vAlpha);
  }
`;

export class SkyDome {
  constructor(theme) {
    this.target = {
      top: new THREE.Color(theme.skyTop).multiplyScalar(0.46),
      horizon: new THREE.Color(theme.skyHorizon).multiplyScalar(0.46),
      glow: new THREE.Color(theme.skyGlow).multiplyScalar(0.34),
      accent: new THREE.Color(theme.skyAccent).multiplyScalar(0.4),
    };
    this.current = {
      top: this.target.top.clone(),
      horizon: this.target.horizon.clone(),
      glow: this.target.glow.clone(),
      accent: this.target.accent.clone(),
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      uniforms: {
        uTop: { value: this.current.top },
        uHorizon: { value: this.current.horizon },
        uGlow: { value: this.current.glow },
        uAccent: { value: this.current.accent },
        uTime: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(70, 40, 28), this.material);
    this.mesh.renderOrder = -100;
    this.mesh.frustumCulled = false;
  }

  setTheme(theme) {
    this.target.top.set(theme.skyTop).multiplyScalar(0.46);
    this.target.horizon.set(theme.skyHorizon).multiplyScalar(0.46);
    this.target.glow.set(theme.skyGlow).multiplyScalar(0.34);
    this.target.accent.set(theme.skyAccent).multiplyScalar(0.4);
  }

  update(dt, elapsed) {
    const k = 1 - Math.exp(-dt * 2.3);
    for (const key of ['top', 'horizon', 'glow', 'accent']) {
      this.current[key].lerp(this.target[key], k);
    }
    this.material.uniforms.uTime.value = elapsed;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

export class StarField {
  constructor(count = 1800) {
    const rng = mulberry32(0x57a45);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const twinkles = new Float32Array(count);
    const tints = [
      new THREE.Color('#e7f2ff'),
      new THREE.Color('#ffefd5'),
      new THREE.Color('#a9d9ff'),
      new THREE.Color('#ffd6e8'),
    ];
    for (let i = 0; i < count; i += 1) {
      const azimuth = rng() * Math.PI * 2;
      const y = gaussian(rng) * 0.27 + 0.2;
      const horizontal = Math.sqrt(Math.max(0.01, 1 - Math.min(0.98, y * y)));
      const radius = 28 + rng() * 26;
      positions[i * 3] = Math.cos(azimuth) * horizontal * radius;
      positions[i * 3 + 1] = Math.max(-10, Math.min(32, y * radius));
      positions[i * 3 + 2] = Math.sin(azimuth) * horizontal * radius;
      const tint = tints[Math.floor(rng() * tints.length)];
      const brightness = 0.32 + Math.pow(rng(), 2.2) * 0.95;
      colors[i * 3] = tint.r * brightness;
      colors[i * 3 + 1] = tint.g * brightness;
      colors[i * 3 + 2] = tint.b * brightness;
      sizes[i] = 0.55 + Math.pow(rng(), 3) * 1.35;
      phases[i] = rng() * Math.PI * 2;
      twinkles[i] = 0.4 + rng() * 1.6;
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    this.geometry.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader: starVertex,
      fragmentShader: starFragment,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(globalThis.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = -20;
  }

  setPixelRatio(ratio) {
    this.material.uniforms.uPixelRatio.value = ratio;
  }

  update(elapsed) {
    this.material.uniforms.uTime.value = elapsed;
    this.points.rotation.y = elapsed * 0.0025;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
