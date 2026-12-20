/** Render a shareable 1080 × 1350 keepsake from the live WebGL snapshot. */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('海报素材加载失败'));
    image.src = src;
  });
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function drawSpacedText(ctx, text, x, y, spacing, align = 'left') {
  const characters = Array.from(text);
  const width = characters.reduce((sum, character) => sum + ctx.measureText(character).width, 0)
    + Math.max(0, characters.length - 1) * spacing;
  const previousAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  let cursor = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
  const start = cursor;
  for (const character of characters) {
    ctx.fillText(character, cursor, y);
    cursor += ctx.measureText(character).width + spacing;
  }
  ctx.textAlign = previousAlign;
  return start + width;
}

function drawCover(ctx, image, x, y, width, height, focalX = 0.5, focalY = 0.5) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  ctx.drawImage(image, x + (width - drawWidth) * focalX, y + (height - drawHeight) * focalY, drawWidth, drawHeight);
}

function fitFont(ctx, text, family, weight, style, desired, maxWidth, min = 44) {
  let size = desired;
  while (size > min) {
    ctx.font = `${style} ${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  for (const paragraph of String(text).split('\n')) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const character of Array.from(paragraph)) {
      const candidate = current + character;
      if (current && ctx.measureText(candidate).width > maxWidth) {
        lines.push(current.trimEnd());
        current = character === ' ' ? '' : character;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current.trimEnd());
  }
  return lines;
}

function drawFourPointStar(ctx, x, y, outer, inner, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 4;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export async function buildPoster({ snapshot, wish, theme, shareUrl, qrDataUrl, focalX = 0.58 }) {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const snapshotImage = await loadImage(snapshot);
  const qrImage = await loadImage(qrDataUrl);

  // 1) Live scene as the full-bleed backdrop.
  ctx.fillStyle = '#031019';
  ctx.fillRect(0, 0, width, height);
  drawCover(ctx, snapshotImage, 0, 0, width, height, focalX, 0.48);

  // A faint dark veil at the top keeps the little wordmark legible.
  const topVeil = ctx.createLinearGradient(0, 0, 0, 210);
  topVeil.addColorStop(0, 'rgba(1,6,11,0.68)');
  topVeil.addColorStop(1, 'rgba(1,6,11,0)');
  ctx.fillStyle = topVeil;
  ctx.fillRect(0, 0, width, 220);

  // 2) Cinematic fade into the ink-coloured wish panel.
  const fade = ctx.createLinearGradient(0, 575, 0, 1000);
  fade.addColorStop(0, 'rgba(3,14,21,0)');
  fade.addColorStop(0.42, 'rgba(3,14,21,0.68)');
  fade.addColorStop(0.74, 'rgba(3,14,21,0.96)');
  fade.addColorStop(1, 'rgba(3,14,21,1)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 565, width, height - 565);
  const panel = ctx.createLinearGradient(0, 960, width, height);
  panel.addColorStop(0, '#04131c');
  panel.addColorStop(0.56, '#06151d');
  panel.addColorStop(1, '#071019');
  ctx.fillStyle = panel;
  ctx.fillRect(0, 975, width, height - 975);

  // Faint constellation dots in the ink panel.
  ctx.save();
  ctx.fillStyle = theme.uiAccent;
  const dots = [[770, 1062, 2.3], [816, 1274, 1.6], [1012, 1044, 1.8], [1008, 1320, 1.3], [648, 1303, 1.6], [925, 1018, 1.3]];
  for (const [x, y, radius] of dots) {
    ctx.globalAlpha = 0.26 + ((x + y) % 5) * 0.065;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3) Masthead.
  drawFourPointStar(ctx, 80, 69, 16, 4.2, theme.uiAccent);
  ctx.fillStyle = '#fff7e7';
  ctx.textBaseline = 'middle';
  ctx.font = '600 23px "Manrope Variable", "Microsoft YaHei", sans-serif';
  const end = drawSpacedText(ctx, 'AURORA WISHES', 113, 70, 4.2);
  ctx.fillStyle = theme.uiAccent;
  ctx.font = '500 40px "Cormorant Garamond Variable", Georgia, serif';
  ctx.fillText('✦', end + 9, 69);
  ctx.fillStyle = 'rgba(247, 244, 232, 0.47)';
  ctx.font = '500 16px "Manrope Variable", sans-serif';
  drawSpacedText(ctx, 'A WISH IN STARLIGHT', width - 86, 71, 3.1, 'right');
  ctx.fillStyle = 'rgba(247, 244, 232, 0.46)';
  ctx.font = '500 15px "Manrope Variable", sans-serif';
  drawSpacedText(ctx, '极 光 星 愿', 116, 103, 4.8);

  // 4) Eyebrow + display headline, both fitted inside the left column.
  const left = 72;
  const columnWidth = 726;
  const accentLine = ctx.createLinearGradient(left, 0, left + 156, 0);
  accentLine.addColorStop(0, theme.uiAccent);
  accentLine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = accentLine;
  ctx.fillRect(left, 844, 156, 2);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.uiAccent;
  ctx.font = '600 21px "Manrope Variable", "Microsoft YaHei", sans-serif';
  let eyebrow = String(wish.eyebrow || '').toUpperCase();
  while (ctx.measureText(eyebrow).width > columnWidth && eyebrow.length > 6) eyebrow = eyebrow.slice(0, -2);
  drawSpacedText(ctx, eyebrow, left + 1, 891, 3.4);

  const headline = String(wish.headline || '');
  const headlineSize = fitFont(
    ctx, headline, '"Cormorant Garamond Variable", "Songti SC", Georgia, serif', '500', 'italic', 114, columnWidth, 56,
  );
  ctx.font = `italic 500 ${headlineSize}px "Cormorant Garamond Variable", "Songti SC", Georgia, serif`;
  ctx.fillStyle = '#fff7e8';
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 24;
  ctx.fillText(headline, left - 3, 1004);
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  // 5) Message: shrink gently when the visitor has written a longer wish.
  let messageSize = 32;
  let messageLeading = 53;
  let lines = [];
  for (; messageSize >= 23; messageSize -= 1) {
    messageLeading = Math.round(messageSize * 1.68);
    ctx.font = `400 ${messageSize}px "Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif`;
    lines = wrapLines(ctx, wish.message || '', columnWidth - 6);
    if (lines.length * messageLeading <= 245) break;
  }
  ctx.fillStyle = 'rgba(247, 244, 233, 0.9)';
  ctx.font = `400 ${messageSize}px "Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif`;
  let baseline = 1073;
  for (const line of lines.slice(0, 6)) {
    if (line) ctx.fillText(line, left, baseline);
    baseline += messageLeading;
  }
  const signature = String(wish.signature || '').trim();
  if (signature) {
    const signatureBaseline = Math.min(1302, baseline + 5);
    ctx.fillStyle = theme.gold;
    ctx.font = '400 30px "STKaiti", "KaiTi", "Songti SC", serif';
    ctx.fillText(signature, left, signatureBaseline);
  }

  // 6) QR code plaque + tiny footer.
  const qrX = 826;
  const qrY = 1112;
  const qrBox = 186;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.36)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  roundedRect(ctx, qrX, qrY, qrBox, qrBox, 18);
  ctx.fillStyle = '#fbf5e9';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundedRect(ctx, qrX, qrY, qrBox, qrBox, 18);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImage, qrX + 13, qrY + 13, qrBox - 26, qrBox - 26);
  ctx.restore();
  ctx.fillStyle = 'rgba(246,243,232,0.62)';
  ctx.font = '400 18px "Songti SC", "Microsoft YaHei", serif';
  drawSpacedText(ctx, '扫码点亮同一片星河', qrX + qrBox / 2, qrY - 17, 1.6, 'center');

  ctx.fillStyle = 'rgba(242, 244, 236, 0.32)';
  ctx.font = '500 13px "Manrope Variable", sans-serif';
  drawSpacedText(ctx, 'AURORA WISHES  ·  MADE WITH STARLIGHT', left, 1319, 2.2);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('海报生成失败'))), 'image/png');
  });
}

export function posterFileName(wish) {
  const label = String(wish?.headline || 'aurora-wishes')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 32);
  return `${label || 'aurora-wishes'}-poster.png`;
}
