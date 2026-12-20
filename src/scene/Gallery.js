import * as THREE from 'three';
import { THEME_BY_ID, THEMES } from '../config.js';

const CARD_SIZE = 512;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法读取照片'));
    image.src = src;
  });
}

function coverDraw(ctx, image, x, y, width, height) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sx = (image.naturalWidth - sourceWidth) / 2;
  const sy = (image.naturalHeight - sourceHeight) / 2;
  ctx.drawImage(image, sx, sy, sourceWidth, sourceHeight, x, y, width, height);
}

/** Compose a photo into a luminous round medallion with a theme-coloured rim. */
export async function makeMedallionCanvas(dataUrl, theme) {
  const image = await loadImage(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_SIZE;
  canvas.height = CARD_SIZE;
  const ctx = canvas.getContext('2d');
  const c = CARD_SIZE / 2;
  const outer = 242;
  const inner = 220;

  const aura = ctx.createRadialGradient(c, c, inner * 0.82, c, c, outer + 10);
  aura.addColorStop(0, `${theme.ribbonA}88`);
  aura.addColorStop(0.55, `${theme.ribbonA}38`);
  aura.addColorStop(1, `${theme.ribbonA}00`);
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, CARD_SIZE, CARD_SIZE);

  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, inner, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#07131b';
  ctx.fillRect(0, 0, CARD_SIZE, CARD_SIZE);
  coverDraw(ctx, image, c - inner, c - inner, inner * 2, inner * 2);
  const glaze = ctx.createRadialGradient(c, c, inner * 0.45, c, c, inner);
  glaze.addColorStop(0.5, 'rgba(0,0,0,0)');
  glaze.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = glaze;
  ctx.fillRect(0, 0, CARD_SIZE, CARD_SIZE);
  ctx.restore();

  ctx.save();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath();
  ctx.arc(c, c, inner - 2, 0, Math.PI * 2);
  ctx.stroke();
  const ring = ctx.createLinearGradient(60, 32, 450, 490);
  ring.addColorStop(0, theme.white);
  ring.addColorStop(0.26, theme.ribbonA);
  ring.addColorStop(0.52, theme.gold);
  ring.addColorStop(0.79, theme.ribbonB);
  ring.addColorStop(1, theme.ribbonA);
  ctx.strokeStyle = ring;
  ctx.lineWidth = 8;
  ctx.shadowColor = theme.ribbonA;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(c, c, outer - 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = `${theme.gold}cc`;
  ctx.beginPath();
  ctx.arc(c, c, outer + 1, 0, Math.PI * 2);
  ctx.stroke();

  // Four tiny compass glints on the rim.
  ctx.fillStyle = theme.white;
  for (let i = 0; i < 4; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 2;
    const x = c + Math.cos(angle) * (outer - 8);
    const y = c + Math.sin(angle) * (outer - 8);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + Math.PI / 2);
    ctx.globalAlpha = i === 0 ? 0.95 : 0.55;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(2, -2, 10, 0);
    ctx.quadraticCurveTo(2, 2, 0, 10);
    ctx.quadraticCurveTo(-2, 2, -10, 0);
    ctx.quadraticCurveTo(-2, -2, 0, -10);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  return canvas;
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

const PHASE_CACHE = new Map();

/** Find a starting angle that spreads projected card centres as evenly as possible. */
function balancedPhase(count) {
  if (PHASE_CACHE.has(count)) return PHASE_CACHE.get(count);
  let best = 0;
  let bestGap = -1;
  for (let degree = 0; degree < 360; degree += 1) {
    const phase = (degree * Math.PI) / 180;
    const xs = Array.from({ length: count }, (_, index) => Math.cos(phase + (index / count) * Math.PI * 2)).sort((a, b) => a - b);
    let gap = Infinity;
    for (let i = 1; i < xs.length; i += 1) gap = Math.min(gap, xs[i] - xs[i - 1]);
    if (gap > bestGap) {
      bestGap = gap;
      best = phase;
    }
  }
  PHASE_CACHE.set(count, best);
  return best;
}

export class PhotoGallery {
  constructor(themeId) {
    this.theme = THEME_BY_ID[themeId] || THEMES[0];
    this.group = new THREE.Group();
    this.group.renderOrder = 10;
    this.group.visible = false;
    this.cards = [];
    this.generation = 0;
    this.visibleAmount = 0;
    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._cardSize = 2;
  }

  get textures() {
    return this.cards.map((card) => card.texture);
  }

  _clear() {
    for (const card of this.cards) {
      this.group.remove(card.sprite);
      card.material.dispose();
      card.texture.dispose();
    }
    this.cards = [];
  }

  async setEntries(entries) {
    const generation = ++this.generation;
    this._clear();
    const built = await Promise.all(entries.map(async (entry, index) => {
      try {
        const canvas = await makeMedallionCanvas(entry.dataUrl, this.theme);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        const material = new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          opacity: 0,
        });
        const sprite = new THREE.Sprite(material);
        sprite.userData.entry = entry;
        sprite.userData.index = index;
        sprite.renderOrder = 20 + index;
        return { entry, sprite, material, texture, index };
      } catch {
        return null;
      }
    }));
    if (generation !== this.generation) {
      for (const item of built) {
        if (item) {
          item.material.dispose();
          item.texture.dispose();
        }
      }
      return;
    }
    this.cards = built.filter(Boolean);
    for (const card of this.cards) this.group.add(card.sprite);
  }

  async setTheme(themeId) {
    const next = THEME_BY_ID[themeId] || THEMES[0];
    if (next.id === this.theme.id) return;
    this.theme = next;
    for (const card of this.cards) {
      try {
        const canvas = await makeMedallionCanvas(card.entry.dataUrl, this.theme);
        card.texture.image = canvas;
        card.texture.needsUpdate = true;
      } catch {
        // A failed rim refresh is harmless; the photo remains visible.
      }
    }
  }

  update(dt, elapsed, morph, camera, viewWidth) {
    const visibility = THREE.MathUtils.smoothstep(morph, 0.45, 0.94);
    this.visibleAmount = visibility;
    this.group.visible = visibility > 0.004 && this.cards.length > 0;
    if (!this.group.visible) return;

    const count = this.cards.length;
    const radius = Math.min(camera.aspect > 1.45 ? 4.7 : 3.85, Math.max(1.95, viewWidth * 0.31));
    const sizeCap = count === 1 ? 2.75 : 2.22;
    const size = Math.min(sizeCap, Math.max(1.08, radius * (count > 7 ? 0.5 : count === 1 ? 1.05 : 0.63)));
    this._cardSize = size;
    const intro = easeOutBack(THREE.MathUtils.clamp((visibility - 0.08) / 0.92, 0, 1));
    const phase = balancedPhase(count);
    for (let i = 0; i < count; i += 1) {
      const card = this.cards[i];
      const drift = Math.sin(elapsed * 0.22 + i * 0.7) * 0.014;
      const angle = count === 1 ? Math.PI * 0.5 + drift : phase + (i / count) * Math.PI * 2 + drift;
      const layer = count === 1 ? 0.86 : i % 2 === 0 ? 1 : 0.9;
      const r = radius * layer;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r * 0.5;
      // Spread the cards over a golden-ratio sequence of heights. Together
      // with the balanced phase this keeps the gallery readable without spin.
      const level = ((i * 0.61803398875 + 0.19) % 1) - 0.5;
      const y = count === 1
        ? 0.84 + Math.sin(elapsed * 0.45) * 0.045
        : 0.8 + level * (count <= 6 ? 1.25 : 1.55) + Math.sin(elapsed * 0.5 + i * 0.6) * 0.035;
      card.sprite.position.set(x, y, z);
      const scale = size * (0.5 + 0.5 * intro);
      card.sprite.scale.set(scale, scale, 1);
      card.material.opacity = visibility;
      card.material.rotation = Math.sin(elapsed * 0.26 + i * 1.3) * 0.018;
    }
  }

  pick(clientX, clientY, rect, camera) {
    if (!this.group.visible || this.visibleAmount < 0.55 || !this.cards.length) return null;
    this._pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._pointer, camera);
    const hits = this._raycaster.intersectObjects(this.cards.map((card) => card.sprite), false);
    return hits.length ? hits[0].object.userData.entry : null;
  }

  dispose() {
    this.generation += 1;
    this._clear();
  }
}
