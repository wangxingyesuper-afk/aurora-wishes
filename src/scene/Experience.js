import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { THEMES, THEME_BY_ID } from '../config.js';
import { clamp, smoothstep } from '../core/rng.js';
import { TreeParticles, TREE_CONSTANTS } from './TreeParticles.js';
import { SkyDome, StarField } from './Sky.js';
import { Snowfall } from './Snowfall.js';
import { PhotoGallery } from './Gallery.js';
import { Fireworks } from './Fireworks.js';

function starBodyColor(theme) {
  return new THREE.Color(theme.star).lerp(new THREE.Color(theme.gold), 0.55).multiplyScalar(1.26);
}

function starGlowColor(theme) {
  return new THREE.Color(theme.star).lerp(new THREE.Color(theme.gold), 0.42).multiplyScalar(0.93);
}

function createStarShape() {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? 0.5 : 0.21;
    const angle = -Math.PI / 2 + (i / (points * 2)) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function createStarGlowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';
  const c = size / 2;
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.09, 'rgba(255,246,214,0.94)');
  glow.addColorStop(0.24, 'rgba(255,225,159,0.38)');
  glow.addColorStop(0.55, 'rgba(255,211,128,0.1)');
  glow.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  const ray = (horizontal) => {
    ctx.save();
    ctx.translate(c, c);
    if (!horizontal) ctx.rotate(Math.PI / 2);
    const gradient = ctx.createLinearGradient(-c, 0, c, 0);
    gradient.addColorStop(0, 'rgba(255,240,200,0)');
    gradient.addColorStop(0.32, 'rgba(255,239,194,0.14)');
    gradient.addColorStop(0.47, 'rgba(255,252,240,0.8)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.53, 'rgba(255,252,240,0.8)');
    gradient.addColorStop(0.68, 'rgba(255,239,194,0.14)');
    gradient.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(-c, 0);
    ctx.quadraticCurveTo(0, -6, c, 0);
    ctx.quadraticCurveTo(0, 6, -c, 0);
    ctx.fill();
    ctx.restore();
  };
  ray(true);
  ray(false);
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(Math.PI / 4);
  ctx.globalAlpha = 0.46;
  ctx.scale(0.64, 0.64);
  ray(true);
  ray(false);
  ctx.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Experience {
  constructor({
    canvas, themeId = 'aurora', reducedMotion = false, autoRotate = true,
    onPhotoPick = null, onSound = null, onFireworksComplete = null,
  }) {
    this.canvas = canvas;
    this.reducedMotion = reducedMotion;
    this.autoRotate = autoRotate;
    this.onPhotoPick = onPhotoPick;
    this.onSparkle = null;
    this.theme = THEME_BY_ID[themeId] || THEMES[0];
    this.themeId = this.theme.id;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.setClearColor('#02050b', 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 180);
    this._isWide = window.innerWidth >= 960;
    this._basePixelRatio = Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1.5 : 1.75);
    this.renderer.setPixelRatio(this._basePixelRatio);

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(this._basePixelRatio);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), this.theme.bloom, 0.58, 0.46);
    this.composer.addPass(this.bloomPass);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.sky = new SkyDome(this.theme);
    this.scene.add(this.sky.mesh);
    this.starField = new StarField();
    this.scene.add(this.starField.points);

    this.tree = new TreeParticles();
    this.tree.setTheme(this.theme.id, { immediate: true });
    this.tree.setPixelRatio(this._basePixelRatio);
    this.scene.add(this.tree.points);

    this.snow = new Snowfall(this.theme);
    this.snow.setPixelRatio(this._basePixelRatio);
    this.scene.add(this.snow.group);

    this._initStar();
    this._initMeteors();
    this.gallery = new PhotoGallery(this.theme.id);
    this.scene.add(this.gallery.group);
    this.fireworks = new Fireworks(this.scene, { onSound, onComplete: onFireworksComplete });
    this.fireworks.setPixelRatio(this._basePixelRatio);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.75;
    this.controls.minPolarAngle = Math.PI * 0.22;
    this.controls.maxPolarAngle = Math.PI * 0.72;
    this.controls.autoRotate = this.autoRotate;
    this.controls.autoRotateSpeed = 0.34;

    this.morph = 0;
    this.morphTarget = 0;
    this.grow = this.reducedMotion ? 1 : 0;
    this.elapsed = 0;
    this._lastFrameTime = performance.now();
    this.paused = false;
    this.destroyed = false;
    this.viewWidth = 15;
    this._frameHandle = 0;
    this._pointerDown = null;
    this._multiTouch = false;
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._lensShiftValue = null;

    this._bindEvents();
    this._applyCameraLayout();
    this.resize();
    this._tick = this._tick.bind(this);
    this._frameHandle = requestAnimationFrame(this._tick);
  }

  _initStar() {
    const group = new THREE.Group();
    group.position.set(0, TREE_CONSTANTS.TOP_Y + 0.27, 0);
    const geometry = new THREE.ExtrudeGeometry(createStarShape(), {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 2,
    });
    geometry.center();
    this.starMaterial = new THREE.MeshBasicMaterial({
      color: starBodyColor(this.theme),
      toneMapped: false,
      transparent: true,
      opacity: 1,
    });
    this.starMesh = new THREE.Mesh(geometry, this.starMaterial);
    this.starMesh.scale.setScalar(0.86);
    group.add(this.starMesh);

    this.starGlowTexture = createStarGlowTexture();
    this.starGlowMaterial = new THREE.SpriteMaterial({
      map: this.starGlowTexture,
      color: starGlowColor(this.theme),
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      opacity: 0.42,
    });
    this.starHalo = new THREE.Sprite(this.starGlowMaterial);
    this.starHalo.scale.setScalar(2.75);
    this.starHalo.position.z = -0.15;
    this.starHalo.renderOrder = 5;
    group.add(this.starHalo);
    group.visible = false;
    this.starGroup = group;
    this.scene.add(group);
  }

  _initMeteors() {
    this.meteors = [];
    this.nextMeteor = 3.4 + Math.random() * 4.2;
    const rng = Math.random;
    this._meteorRng = rng;
  }

  _spawnMeteor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const material = new THREE.LineBasicMaterial({
      color: new THREE.Color(this.theme.star),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false;
    line.renderOrder = 3;
    this.scene.add(line);
    const fromLeft = Math.random() > 0.5;
    const start = new THREE.Vector3(
      fromLeft ? -8.5 + Math.random() * 3 : 8.5 - Math.random() * 3,
      4.6 + Math.random() * 2.2,
      -2.2 + Math.random() * 3.2,
    );
    const direction = new THREE.Vector3(fromLeft ? 1 : -1, -0.48 - Math.random() * 0.15, 0.12).normalize();
    this.meteors.push({ line, geometry, material, start, direction, age: 0, life: 0.85 + Math.random() * 0.25, speed: 11 });
  }

  _updateMeteors(dt) {
    if (this.reducedMotion || this.grow < 0.82) return;
    this.nextMeteor -= dt;
    if (this.nextMeteor <= 0) {
      this._spawnMeteor();
      this.nextMeteor = 6.5 + Math.random() * 6.5;
    }
    for (let i = this.meteors.length - 1; i >= 0; i -= 1) {
      const meteor = this.meteors[i];
      meteor.age += dt;
      const progress = meteor.age / meteor.life;
      if (progress >= 1) {
        this.scene.remove(meteor.line);
        meteor.geometry.dispose();
        meteor.material.dispose();
        this.meteors.splice(i, 1);
        continue;
      }
      const head = meteor.start.clone().addScaledVector(meteor.direction, meteor.speed * progress);
      const tail = head.clone().addScaledVector(meteor.direction, -1.35 - progress * 0.45);
      const array = meteor.geometry.getAttribute('position').array;
      array[0] = head.x; array[1] = head.y; array[2] = head.z;
      array[3] = tail.x; array[4] = tail.y; array[5] = tail.z;
      meteor.geometry.getAttribute('position').needsUpdate = true;
      meteor.material.opacity = Math.sin(progress * Math.PI) * 0.9;
    }
  }

  _bindEvents() {
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize, { passive: true });
    if ('ResizeObserver' in globalThis) {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.canvas);
    }

    this._onPointerDown = (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      if (this._pointerDown) this._multiTouch = true;
      this._pointerDown = { id: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now() };
    };
    this._onPointerUp = (event) => {
      const down = this._pointerDown;
      this._pointerDown = null;
      const multi = this._multiTouch;
      this._multiTouch = false;
      if (!down || down.id !== event.pointerId || multi) return;
      const distance = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      const elapsed = performance.now() - down.t;
      if (distance < 7 && elapsed < 650) this.handleCanvasTap(event.clientX, event.clientY);
    };
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointerup', this._onPointerUp);
    this.canvas.addEventListener('pointercancel', () => {
      this._pointerDown = null;
      this._multiTouch = false;
    });
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    this.canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  }

  _applyCameraLayout() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this._isWide = width >= 960;
    const portraitCompact = width < 960 && height >= width * 0.9;
    const targetY = portraitCompact ? (width < 700 ? 3.1 : 2.8) : this._isWide ? 0.72 : 0.95;
    const distance = portraitCompact ? (width < 700 ? 21.4 : 21.0) : this._isWide ? 17.4 : 17.2;
    const target = new THREE.Vector3(0, targetY, 0);
    this.camera.position.set(0.42, targetY + 0.95, distance);
    this.camera.lookAt(target);
    this.controls.target.copy(target);
    this.controls.minDistance = width < 700 ? 10.5 : 8.5;
    this.controls.maxDistance = Math.max(23, distance + 5);
    this.controls.update();
  }

  resetCamera() {
    this._applyCameraLayout();
  }

  _nebulaShift() {
    const width = window.innerWidth;
    if (width >= 1200) return 134;
    if (width >= 960) return 160;
    return 0;
  }

  /** Lens-shift the framing (without moving the orbit target) to keep copy clear. */
  _applyLensShift(extra = 0) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (this._lensShiftValue === extra) return;
    this._lensShiftValue = extra;
    if (width >= 960) {
      const base = width >= 1200 ? 94 : width >= 1100 ? 82 : 64;
      this.camera.setViewOffset(width, height, -(base + extra), 0, width, height);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const wasWide = this._isWide;
    const nowWide = width >= 960;
    const ratio = Math.min(window.devicePixelRatio || 1, width < 700 ? 1.5 : 1.75);
    const ratioChanged = Math.abs(ratio - this._basePixelRatio) > 0.01;
    this._basePixelRatio = ratio;
    if (ratioChanged) {
      this.renderer.setPixelRatio(ratio);
      this.composer.setPixelRatio(ratio);
      this.tree.setPixelRatio(ratio);
      this.starField.setPixelRatio(ratio);
      this.snow.setPixelRatio(ratio);
      this.fireworks.setPixelRatio(ratio);
    }
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.camera.aspect = width / Math.max(1, height);
    this._lensShiftValue = null;
    this._applyLensShift(nowWide ? this.morph * this._nebulaShift() : 0);
    if (wasWide !== nowWide) this._applyCameraLayout();
  }

  setAutoRotate(enabled) {
    this.autoRotate = Boolean(enabled);
    this.controls.autoRotate = this.autoRotate;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
  }

  setMode(mode) {
    this.morphTarget = mode === 'nebula' ? 1 : 0;
  }

  snapMode(mode) {
    this.morphTarget = mode === 'nebula' ? 1 : 0;
    this.morph = this.morphTarget;
    this.tree.setMorph(this.morph);
    this.tree.setGrow(this.grow);
  }

  setTheme(themeId) {
    const theme = THEME_BY_ID[themeId] || THEMES[0];
    if (!theme || theme.id === this.themeId) return;
    this.theme = theme;
    this.themeId = theme.id;
    this.tree.setTheme(theme.id);
    this.sky.setTheme(theme);
    this.snow.setTheme(theme);
    this.bloomPass.strength = theme.bloom;
    this.starMaterial.color.copy(starBodyColor(theme));
    this.starGlowMaterial.color.copy(starGlowColor(theme));
    this.gallery.setTheme(theme.id);
    for (const meteor of this.meteors) meteor.material.color.set(theme.star);
  }

  async setGallery(entries) {
    await this.gallery.setEntries(entries);
  }

  snapshot() {
    this.composer.render();
    return this.renderer.domElement.toDataURL('image/jpeg', 0.92);
  }

  handleCanvasTap(clientX, clientY) {
    if (this.morph > 0.58) {
      const rect = this.canvas.getBoundingClientRect();
      const photo = this.gallery.pick(clientX, clientY, rect, this.camera);
      if (photo) {
        this.onPhotoPick?.(photo);
        return;
      }
    }
    this.spawnSparkle(clientX, clientY);
  }

  spawnSparkle(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this._ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const point = new THREE.Vector3();
    this._raycaster.ray.at(8.6, point);
    this.fireworks.group.updateMatrixWorld();
    const localPoint = this.fireworks.group.worldToLocal(point.clone());
    this.fireworks.spawnPeony({
      x: localPoint.x,
      y: localPoint.y,
      z: localPoint.z,
      colors: [this.theme.ribbonA, this.theme.gold, this.theme.white],
      count: 30,
      speed: 1.0,
      life: 1.05,
      gravity: 0.52,
      drag: 1.35,
      size: 0.82,
      sound: 'spark',
    });
    this.onSparkle?.();
  }

  async startFireworks(data) {
    this.camera.updateMatrixWorld();
    this.fireworks.setStage(this.camera, this.controls.target);
    return this.fireworks.startShow({ ...data, theme: this.theme, viewWidth: this.viewWidth });
  }

  _tick() {
    if (this.destroyed) return;
    this._frameHandle = requestAnimationFrame(this._tick);
    const now = performance.now();
    const dt = Math.min((now - this._lastFrameTime) / 1000, 0.05);
    this._lastFrameTime = now;
    if (this.paused) return;
    if (dt <= 0) return;
    this.elapsed += dt;

    if (!this.reducedMotion) {
      this.grow = Math.min(1, this.grow + dt / 2.9);
    }
    const morphSpeed = this.reducedMotion ? 8.5 : 3.45;
    this.morph += (this.morphTarget - this.morph) * (1 - Math.exp(-dt * morphSpeed));
    if (Math.abs(this.morphTarget - this.morph) < 0.0005) this.morph = this.morphTarget;

    this.tree.setGrow(this.grow);
    this.tree.setMorph(this.morph);
    const mobileStage = window.innerWidth < 960 && window.innerHeight > window.innerWidth;
    const dimTarget = this.fireworks.busy || this.fireworks.shapes.length ? (mobileStage ? 0.2 : 0.28) : 1;
    const dimUniform = this.tree.material.uniforms.uDim;
    dimUniform.value += (dimTarget - dimUniform.value) * (1 - Math.exp(-dt * 4.6));
    this._starDim = (this._starDim ?? 1) + (dimTarget - (this._starDim ?? 1)) * (1 - Math.exp(-dt * 4.6));
    this.tree.update(dt, this.elapsed);
    this.sky.update(dt, this.elapsed);
    this.starField.update(this.elapsed);
    this.snow.update(dt, this.elapsed);

    const starReveal = smoothstep(0.69, 0.99, this.grow);
    this.starGroup.visible = starReveal > 0.01;
    if (this.starGroup.visible) {
      const pulse = 1 + Math.sin(this.elapsed * 2.05) * 0.055;
      this.starGroup.scale.setScalar(starReveal * pulse);
      // Billboard the extruded star so it stays a star from every orbit angle.
      this.starMesh.quaternion.copy(this.camera.quaternion);
      this.starMesh.rotateZ(Math.sin(this.elapsed * 0.31) * 0.055 + Math.sin(this.elapsed * 0.17) * 0.025);
      this.starHalo.material.rotation = this.elapsed * 0.025;
      const haloScale = 2.75 + Math.sin(this.elapsed * 1.4) * 0.14;
      this.starHalo.scale.setScalar(haloScale);
      this.starMaterial.opacity = this._starDim;
      this.starGlowMaterial.opacity = 0.42 * this._starDim;
    }

    this.controls.autoRotate = this.autoRotate && this.morphTarget < 0.5 && !this.fireworks.busy;
    this.controls.update(dt);
    if (this.fireworks.busy || this.fireworks.shapes.length || this.fireworks.bursts.length) {
      this.camera.updateMatrixWorld();
      this.fireworks.setStage(this.camera, this.controls.target);
    }
    if (this._isWide) this._applyLensShift(this.morph * this._nebulaShift());
    const distance = this.camera.position.distanceTo(this.controls.target);
    this.viewWidth = 2 * Math.tan((this.camera.fov * Math.PI) / 360) * distance * this.camera.aspect;
    this.gallery.update(dt, this.elapsed, this.morph, this.camera, this.viewWidth);
    this.fireworks.update(dt, this.elapsed, this.viewWidth);
    this._updateMeteors(dt);
    this.composer.render(dt);
  }

  dispose() {
    this.destroyed = true;
    cancelAnimationFrame(this._frameHandle);
    window.removeEventListener('resize', this._onResize);
    this._resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointerup', this._onPointerUp);
    this.controls.dispose();
    this.tree.dispose();
    this.sky.dispose();
    this.starField.dispose();
    this.snow.dispose();
    this.gallery.dispose();
    this.fireworks.dispose();
    this.starMesh.geometry.dispose();
    this.starMaterial.dispose();
    this.starGlowMaterial.dispose();
    this.starGlowTexture.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
