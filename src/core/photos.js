/** Convert a user-selected image into a compact, local-only JPEG data URL. */
export async function fileToPhoto(file, { maxDimension = 1280, quality = 0.86 } = {}) {
  if (!(file instanceof Blob)) throw new Error('没有读到照片');
  if (file.type && !file.type.startsWith('image/')) throw new Error('请选择图片文件');
  if (file.size > 30 * 1024 * 1024) throw new Error('单张照片请控制在 30MB 内');

  let source;
  let width;
  let height;
  let release = () => {};
  try {
    source = await createImageBitmap(file);
    width = source.width;
    height = source.height;
    release = () => source.close?.();
  } catch {
    const objectUrl = URL.createObjectURL(file);
    try {
      source = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('浏览器无法解码这张图片'));
        image.src = objectUrl;
      });
      width = source.naturalWidth;
      height = source.naturalHeight;
      release = () => URL.revokeObjectURL(objectUrl);
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      throw error;
    }
  }

  if (!width || !height) {
    release();
    throw new Error('图片尺寸无效');
  }

  try {
    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#061017';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (!dataUrl.startsWith('data:image/')) throw new Error('照片压缩失败');
    return {
      id: globalThis.crypto?.randomUUID?.() || `photo-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      dataUrl,
      name: String(file.name || '未命名照片').slice(0, 80),
      createdAt: Date.now(),
    };
  } finally {
    release();
  }
}

/**
 * Three little procedural wish cards. They give the empty nebula something to
 * orbit before the visitor adds personal photos (nothing is downloaded).
 */
export function createWishCards() {
  const cards = [
    { id: 'wish-peace', caption: '平安', title: '平安', sub: 'PEACE', colors: ['#0b4046', '#0c7e7d', '#7ff4dd'], glow: '#ffd27a' },
    { id: 'wish-joy', caption: '喜乐', title: '喜乐', sub: 'JOY', colors: ['#3c142b', '#9e355d', '#ffc4d5'], glow: '#ffe3b3' },
    { id: 'wish-dream', caption: '如愿', title: '如愿', sub: 'WISH', colors: ['#151241', '#493b9c', '#b9b0ff'], glow: '#ffe3b3' },
  ];
  return cards.map((card, index) => {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, card.colors[0]);
    gradient.addColorStop(0.58, card.colors[1]);
    gradient.addColorStop(1, card.colors[0]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    const glow = ctx.createRadialGradient(size * 0.5, size * 0.42, 10, size * 0.5, size * 0.46, size * 0.48);
    glow.addColorStop(0, `${card.glow}55`);
    glow.addColorStop(0.5, `${card.colors[2]}22`);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.strokeStyle = `${card.glow}4d`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.35, size * 0.17, -0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.4, size * 0.14, 0.6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = card.glow;
    for (let i = 0; i < 9; i += 1) {
      const angle = (i / 9) * Math.PI * 2 + index;
      const r = 125 + (i % 3) * 27;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r * 0.72;
      ctx.beginPath();
      ctx.arc(x, y, i % 3 === 0 ? 3.2 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff9ed';
    ctx.shadowColor = card.glow;
    ctx.shadowBlur = 28;
    ctx.font = '600 164px "STKaiti", "KaiTi", "Songti SC", serif';
    ctx.fillText(card.title, size / 2, size * 0.57);
    ctx.shadowBlur = 0;
    ctx.fillStyle = `${card.glow}ee`;
    ctx.font = '600 22px "Manrope Variable", sans-serif';
    ctx.letterSpacing = '10px';
    ctx.fillText(card.sub, size / 2 + 5, size * 0.72);

    return {
      id: card.id,
      caption: card.caption,
      dataUrl: canvas.toDataURL('image/jpeg', 0.9),
      example: true,
      createdAt: index,
    };
  });
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
}
