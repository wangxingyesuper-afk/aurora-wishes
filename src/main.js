import '@fontsource-variable/cormorant-garamond/index.css';
import '@fontsource-variable/cormorant-garamond/wght-italic.css';
import '@fontsource-variable/manrope/index.css';
import './style.css';
import QRCode from 'qrcode';
import { DEFAULT_WISH, MAX_PHOTOS, THEMES, THEME_BY_ID } from './config.js';
import { decodeWish, makeShareUrl, normalizeState, normalizeWish } from './core/share.js';
import { addPhotos, clearPhotos, loadPrefs, loadPhotos, removePhoto, savePrefs } from './core/storage.js';
import { createWishCards, fileToPhoto } from './core/photos.js';
import { buildPoster, posterFileName } from './core/poster.js';
import { Experience } from './scene/Experience.js';
import { Soundscape } from './audio/Soundscape.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sleepFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

const dom = {
  app: $('#app'),
  canvas: $('#scene'),
  soundBtn: $('#soundBtn'),
  editBtn: $('#editBtn'),
  galleryBtn: $('#galleryBtn'),
  shareBtn: $('#shareBtn'),
  helpBtn: $('#helpBtn'),
  photoBadge: $('#photoBadge'),
  wishEyebrow: $('#wishEyebrow'),
  wishHeadline: $('#wishHeadline'),
  wishMessage: $('#wishMessage'),
  wishSignature: $('#wishSignature'),
  treeBtn: $('#treeBtn'),
  nebulaBtn: $('#nebulaBtn'),
  fireworksBtn: $('#fireworksBtn'),
  fireworksLabel: $('#fireworksLabel'),
  rotateBtn: $('#rotateBtn'),
  resetViewBtn: $('#resetViewBtn'),
  gestureHint: $('#gestureHint'),
  nowPlaying: $('#nowPlaying'),
  trackBtn: $('#trackBtn'),
  trackLabel: $('#trackLabel'),
  toast: $('#toast'),
  countdown: $('#countdown'),
  countdownNumber: $('#countdownNumber'),
  loader: $('#loader'),
  fallback: $('#fallback'),
  editDialog: $('#editDialog'),
  editForm: $('#editForm'),
  editEyebrow: $('#editEyebrow'),
  editHeadline: $('#editHeadline'),
  editFireworks: $('#editFireworks'),
  editMessage: $('#editMessage'),
  editSignature: $('#editSignature'),
  editError: $('#editError'),
  restoreWishBtn: $('#restoreWishBtn'),
  galleryDialog: $('#galleryDialog'),
  galleryCount: $('#galleryCount'),
  galleryEmpty: $('#galleryEmpty'),
  galleryGrid: $('#galleryGrid'),
  galleryError: $('#galleryError'),
  photoInput: $('#photoInput'),
  dropZone: $('#dropZone'),
  uploadLabel: $('#uploadLabel'),
  clearPhotosBtn: $('#clearPhotosBtn'),
  viewNebulaBtn: $('#viewNebulaBtn'),
  shareDialog: $('#shareDialog'),
  shareLink: $('#shareLink'),
  copyLinkBtn: $('#copyLinkBtn'),
  qrImage: $('#qrImage'),
  qrLoading: $('#qrLoading'),
  posterLoading: $('#posterLoading'),
  posterPreview: $('#posterPreview'),
  downloadPosterBtn: $('#downloadPosterBtn'),
  nativeShareBtn: $('#nativeShareBtn'),
  helpDialog: $('#helpDialog'),
  lightbox: $('#lightbox'),
  lightboxImage: $('#lightboxImage'),
  lightboxCaption: $('#lightboxCaption'),
  lightboxClose: $('#lightboxClose'),
};

const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
let state = normalizeState(loadPrefs());
// Sound is intentionally session-only: browsers only allow audio after a gesture.
state.sound = false;
let photos = [];
let placeholderCards = [];
let experience = null;
let toastTimer = 0;
let countdownAbort = false;
let countdownActive = false;
let fireworksBusy = false;
let posterUrl = '';
let posterBlob = null;
let posterRequest = 0;
let galleryBusy = false;
let audio;

function hexToRgb(hex) {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((char) => char + char).join('') : value;
  const number = Number.parseInt(full, 16);
  return `${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}`;
}

function persist() {
  savePrefs(state);
}

function showToast(message, duration = 2600) {
  window.clearTimeout(toastTimer);
  dom.toast.textContent = message;
  dom.toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => dom.toast.classList.remove('is-visible'), duration);
}

function updateThemeCss(theme) {
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--accent', theme.uiAccent);
  rootStyle.setProperty('--accent-rgb', theme.uiRgb);
  rootStyle.setProperty('--gold', theme.gold);
  rootStyle.setProperty('--gold-rgb', hexToRgb(theme.gold));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.skyTop);
  $$('.theme-dot').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.theme === theme.id));
  });
}

function renderWish() {
  const wish = state.wish;
  dom.wishEyebrow.textContent = wish.eyebrow;
  dom.wishHeadline.textContent = wish.headline;
  dom.wishHeadline.classList.toggle('is-long', Array.from(wish.headline).length > 15);
  dom.wishMessage.textContent = wish.message;
  dom.wishSignature.textContent = wish.signature;
  dom.wishSignature.hidden = !wish.signature;
  dom.wishEyebrow.hidden = !wish.eyebrow;
}

function updateModeUi(mode) {
  const isNebula = mode === 'nebula';
  dom.treeBtn.classList.toggle('is-active', !isNebula);
  dom.nebulaBtn.classList.toggle('is-active', isNebula);
  dom.treeBtn.setAttribute('aria-pressed', String(!isNebula));
  dom.nebulaBtn.setAttribute('aria-pressed', String(isNebula));
  dom.gestureHint.textContent = isNebula
    ? '点击圆框查看回忆 · 拖拽旋转 · 滚轮缩放'
    : '拖拽旋转 · 滚轮缩放 · 轻点撒下星光';
}

function setMode(mode, { announce = true } = {}) {
  const next = mode === 'nebula' ? 'nebula' : 'tree';
  experience?.setMode(next);
  updateModeUi(next);
  if (announce && next === 'nebula' && photos.length === 0) {
    showToast('点击「照片星云」上传照片，让回忆住进这片星云');
  }
  if (announce && next === 'tree') showToast('星河已聚拢成树 ✦');
}

function setTheme(themeId, { announce = false } = {}) {
  const theme = THEME_BY_ID[themeId];
  if (!theme) return;
  state.theme = theme.id;
  updateThemeCss(theme);
  experience?.setTheme(theme.id);
  persist();
  if (announce) showToast(`已换作「${theme.name}」`);
}

function updateRotateUi() {
  dom.rotateBtn.setAttribute('aria-pressed', String(state.autoRotate));
  dom.rotateBtn.setAttribute('aria-label', state.autoRotate ? '暂停自动旋转' : '继续自动旋转');
  dom.rotateBtn.title = state.autoRotate ? '暂停自动旋转 (Space)' : '继续自动旋转 (Space)';
}

function toggleAutoRotate(announce = true) {
  state.autoRotate = !state.autoRotate;
  experience?.setAutoRotate(state.autoRotate);
  updateRotateUi();
  persist();
  if (announce) showToast(state.autoRotate ? '已恢复自动旋转' : '已暂停自动旋转，慢慢看这片星河');
}

function updateSoundUi() {
  dom.soundBtn.setAttribute('aria-pressed', String(state.sound));
  dom.soundBtn.setAttribute('aria-label', state.sound ? '关闭音乐与音效' : '开启音乐与音效');
  dom.soundBtn.title = state.sound ? '关闭音乐与音效 (M) · N 切换曲目' : '开启音乐与音效 (M) · N 切换曲目';
  dom.nowPlaying.hidden = !state.sound;
  dom.trackLabel.textContent = `${audio.track.name} · ${audio.track.subtitle}`;
}

async function toggleSound() {
  if (audio.musicOn) {
    audio.stop();
    state.sound = false;
    updateSoundUi();
    persist();
    return;
  }
  const started = await audio.start();
  if (!started) {
    showToast('这台设备的浏览器暂时无法播放音频');
    return;
  }
  state.sound = true;
  updateSoundUi();
  persist();
  showToast(`♪ ${audio.track.name} · ${audio.track.subtitle} · 已为你点亮音乐`, 3000);
}

function cycleTrack() {
  const track = audio.nextTrack();
  updateSoundUi();
  if (audio.isOn) showToast(`♪ ${track.name} · ${track.subtitle}`);
  else showToast(`已选择 ${track.name} · 按 M 开启音乐`);
}

function updateFireworksUi() {
  dom.fireworksBtn.disabled = fireworksBusy;
  dom.fireworksBtn.classList.toggle('is-busy', fireworksBusy);
  dom.fireworksBtn.setAttribute('aria-busy', String(fireworksBusy));
  const long = dom.fireworksLabel.querySelector('.fw-long');
  const short = dom.fireworksLabel.querySelector('.fw-short');
  if (long) long.textContent = fireworksBusy ? '烟花绽放中' : '点亮烟花';
  if (short) short.textContent = fireworksBusy ? '绽放中' : '烟花';
}

function updatePhotoCount() {
  dom.photoBadge.textContent = String(photos.length);
  dom.photoBadge.setAttribute('aria-label', `已上传 ${photos.length} 张照片`);
  dom.photoBadge.title = photos.length ? `已上传 ${photos.length} 张照片（最多 ${MAX_PHOTOS} 张）` : '还没有上传照片';
}

function renderGalleryUi() {
  const count = photos.length;
  dom.galleryCount.textContent = String(count);
  dom.galleryEmpty.hidden = count > 0;
  dom.galleryGrid.hidden = count === 0;
  dom.clearPhotosBtn.disabled = count === 0 || galleryBusy;
  dom.viewNebulaBtn.textContent = count ? '去星云里看看 ✦' : '先看看祝愿星币 ✦';
  dom.galleryGrid.replaceChildren();
  photos.forEach((photo, index) => {
    const figure = document.createElement('figure');
    figure.className = 'photo-tile';
    const image = document.createElement('img');
    image.src = photo.dataUrl;
    image.alt = `我的星云照片 ${index + 1}`;
    image.loading = 'lazy';
    image.draggable = false;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'photo-remove';
    remove.dataset.id = photo.id;
    remove.setAttribute('aria-label', `移除第 ${index + 1} 张照片`);
    remove.title = '移除这张照片';
    remove.textContent = '×';
    figure.append(image, remove);
    dom.galleryGrid.append(figure);
  });
}

function showGalleryError(message) {
  dom.galleryError.textContent = message || '';
  dom.galleryError.hidden = !message;
}

async function refreshGallery() {
  const entries = photos.length ? photos : placeholderCards;
  await experience?.setGallery(entries);
  updatePhotoCount();
  renderGalleryUi();
}

function openEditDialog() {
  if (dom.editDialog.open) return;
  dom.editEyebrow.value = state.wish.eyebrow;
  dom.editHeadline.value = state.wish.headline;
  dom.editFireworks.value = state.wish.fireworksText;
  dom.editMessage.value = state.wish.message;
  dom.editSignature.value = state.wish.signature;
  dom.editError.hidden = true;
  dom.editError.textContent = '';
  [dom.editHeadline, dom.editMessage].forEach((input) => input.removeAttribute('aria-invalid'));
  dom.editDialog.showModal();
  window.setTimeout(() => dom.editHeadline.focus({ preventScroll: true }), 40);
}

function handleEditSubmit(event) {
  event.preventDefault();
  const raw = {
    eyebrow: dom.editEyebrow.value,
    headline: dom.editHeadline.value,
    fireworksText: dom.editFireworks.value,
    message: dom.editMessage.value,
    signature: dom.editSignature.value,
  };
  const errors = [];
  if (!raw.headline.trim()) {
    errors.push('给这片星河写一个主标题吧。');
    dom.editHeadline.setAttribute('aria-invalid', 'true');
  }
  if (!raw.message.trim()) {
    errors.push('祝福正文不能留空。');
    dom.editMessage.setAttribute('aria-invalid', 'true');
  }
  if (errors.length) {
    dom.editError.textContent = errors.join(' ');
    dom.editError.hidden = false;
    (raw.headline.trim() ? dom.editMessage : dom.editHeadline).focus();
    return;
  }
  state.wish = normalizeWish(raw);
  renderWish();
  persist();
  dom.editDialog.close();
  showToast('你的心愿已写进星河 ✦');
  if (dom.shareDialog.open) prepareShare();
}

function openGalleryDialog() {
  if (dom.galleryDialog.open) return;
  showGalleryError('');
  renderGalleryUi();
  dom.galleryDialog.showModal();
}

async function processPhotoFiles(fileList) {
  if (galleryBusy) return;
  const selected = Array.from(fileList || []);
  if (!selected.length) return;
  const images = selected.filter((file) => file.type.startsWith('image/'));
  if (!images.length) {
    showGalleryError('请选择 JPG、PNG、WebP 等图片文件。');
    return;
  }
  const remaining = MAX_PHOTOS - photos.length;
  if (remaining <= 0) {
    showGalleryError(`星云最多收藏 ${MAX_PHOTOS} 张照片，请先移除一张再添加。`);
    return;
  }
  const chosen = images.slice(0, remaining);
  if (images.length > chosen.length) {
    showGalleryError(`最多 ${MAX_PHOTOS} 张，这次先放入前 ${chosen.length} 张。`);
  } else {
    showGalleryError('');
  }
  galleryBusy = true;
  dom.dropZone.classList.add('is-busy');
  dom.uploadLabel.textContent = '正在把回忆放进星云…';
  renderGalleryUi();
  const fresh = [];
  const rejected = [];
  for (const file of chosen) {
    try {
      const photo = await fileToPhoto(file);
      fresh.push(photo);
    } catch (error) {
      rejected.push(`${file.name || '某张图片'}（${error.message || '无法读取'}）`);
    }
  }
  if (fresh.length) {
    try {
      await addPhotos(fresh);
    } catch {
      rejected.push('照片已放入本次星云，但浏览器未能保存到本地');
    }
    photos = photos.concat(fresh);
    await refreshGallery();
    if (fresh.length > 0) setMode('nebula', { announce: false });
    showToast(`已把 ${fresh.length} 张回忆放进星云 ✦`);
  }
  if (rejected.length) showGalleryError(`有 ${rejected.length} 张没能放入：${rejected.slice(0, 2).join('；')}`);
  galleryBusy = false;
  dom.dropZone.classList.remove('is-busy');
  dom.uploadLabel.textContent = photos.length ? '继续添加照片' : '选择照片';
  dom.photoInput.value = '';
  renderGalleryUi();
}

async function handleRemovePhoto(id) {
  if (galleryBusy) return;
  const target = photos.find((photo) => photo.id === id);
  if (!target) return;
  galleryBusy = true;
  renderGalleryUi();
  try {
    await removePhoto(id);
    photos = photos.filter((photo) => photo.id !== id);
    await refreshGallery();
    showToast('已从这片星云里轻轻取下那张照片');
  } catch {
    showGalleryError('删除失败，请稍后再试。');
  } finally {
    galleryBusy = false;
    renderGalleryUi();
  }
}

async function handleClearPhotos() {
  if (galleryBusy || !photos.length) return;
  if (!window.confirm('确定要清空全部照片吗？它们只会从这台设备的星云相册中移除。')) return;
  galleryBusy = true;
  renderGalleryUi();
  try {
    await clearPhotos();
    photos = [];
    await refreshGallery();
    showToast('照片已清空，三枚祝愿星币重新回到星云');
  } catch {
    showGalleryError('清空失败，请稍后再试。');
  } finally {
    galleryBusy = false;
    dom.uploadLabel.textContent = '选择照片';
    renderGalleryUi();
  }
}

function openHelpDialog() {
  if (!dom.helpDialog.open) dom.helpDialog.showModal();
}

function openLightbox(entry) {
  if (!entry || dom.lightbox.open) return;
  dom.lightboxImage.src = entry.dataUrl;
  dom.lightboxImage.alt = entry.example ? `一枚写着「${entry.caption}」的祝愿星币` : '我在星云相册里珍藏的照片';
  dom.lightboxCaption.textContent = entry.example
    ? `「${entry.caption}」 · 愿你所念皆平安，所愿皆成真`
    : '把这一刻留在星云里 · 点击空白处返回';
  dom.lightbox.showModal();
}

async function copyShareLink() {
  const value = dom.shareLink.value;
  if (!value) return;
  let ok = false;
  try {
    await navigator.clipboard.writeText(value);
    ok = true;
  } catch {
    try {
      dom.shareLink.focus();
      dom.shareLink.select();
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
  }
  if (!ok) {
    dom.shareLink.focus();
    dom.shareLink.select();
    showToast('请按 Ctrl/⌘ + C 复制已选中的链接');
    return;
  }
  dom.copyLinkBtn.textContent = '已复制 ✓';
  showToast('专属星愿链接已复制，去送给那个你想念的人吧');
  window.setTimeout(() => {
    dom.copyLinkBtn.textContent = '复制';
  }, 1800);
}

function openShareDialog() {
  if (dom.shareDialog.open) return;
  dom.nativeShareBtn.hidden = typeof navigator.share !== 'function';
  dom.shareDialog.showModal();
  prepareShare();
}

async function prepareShare() {
  const request = ++posterRequest;
  posterBlob = null;
  dom.downloadPosterBtn.disabled = true;
  dom.posterPreview.hidden = true;
  dom.posterLoading.hidden = false;
  dom.qrImage.hidden = true;
  dom.qrLoading.hidden = false;
  dom.copyLinkBtn.textContent = '复制';
  const baseHref = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  const url = makeShareUrl(baseHref, { wish: state.wish, theme: state.theme });
  dom.shareLink.value = url;
  try {
    const qrDataUrl = await QRCode.toDataURL(url, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 432,
      color: { dark: '#061b21', light: '#fbf5e9' },
    });
    if (request !== posterRequest || !dom.shareDialog.open) return;
    dom.qrImage.src = qrDataUrl;
    dom.qrImage.hidden = false;
    dom.qrLoading.hidden = true;
    await document.fonts?.ready;
    const shot = experience.snapshot();
    // Center the poster crop on the lens-shifted scene so tree-mode posters
    // frame the star and photo-nebula posters keep every memory planet in view.
    const snapW = window.innerWidth;
    const snapH = window.innerHeight;
    const coverScale = Math.max(1080 / snapW, 1350 / snapH);
    const scaledWidth = snapW * coverScale;
    const sceneCenter = snapW / 2 + (experience._lensShiftValue || 0);
    const focalX = scaledWidth > 1081
      ? Math.min(1, Math.max(0, (sceneCenter * coverScale - 540) / (scaledWidth - 1080)))
      : 0.5;
    const blob = await buildPoster({
      snapshot: shot,
      wish: state.wish,
      theme: THEME_BY_ID[state.theme],
      shareUrl: url,
      qrDataUrl,
      focalX,
    });
    if (request !== posterRequest || !dom.shareDialog.open) return;
    posterBlob = blob;
    if (posterUrl) URL.revokeObjectURL(posterUrl);
    posterUrl = URL.createObjectURL(blob);
    dom.posterPreview.src = posterUrl;
    dom.posterPreview.hidden = false;
    dom.posterLoading.hidden = true;
    dom.downloadPosterBtn.disabled = false;
  } catch (error) {
    if (request !== posterRequest) return;
    console.error(error);
    dom.posterLoading.hidden = true;
    showToast('海报暂时没有冲印成功，链接和二维码仍可使用');
  }
}

function downloadPoster() {
  if (!posterBlob || !posterUrl) return;
  const link = document.createElement('a');
  link.href = posterUrl;
  link.download = posterFileName(state.wish);
  document.body.append(link);
  link.click();
  link.remove();
  showToast('星愿海报已保存，愿你把它送到想念的人手里');
}

async function nativeShare() {
  if (typeof navigator.share !== 'function') return;
  const url = dom.shareLink.value;
  try {
    if (posterBlob && typeof navigator.canShare === 'function') {
      const file = new File([posterBlob], posterFileName(state.wish), { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'Aurora Wishes · 极光星愿',
          text: `${state.wish.headline}｜${state.wish.message.replace(/\n/g, ' ')}`,
          files: [file],
        });
        return;
      }
    }
    await navigator.share({ title: 'Aurora Wishes · 极光星愿', text: state.wish.headline, url });
  } catch (error) {
    if (error?.name !== 'AbortError') showToast('系统分享暂时不可用，可以复制链接或保存海报');
  }
}

async function runCountdown() {
  countdownActive = true;
  countdownAbort = false;
  dom.countdown.hidden = false;
  dom.countdown.classList.remove('is-leaving');
  const numbers = ['3', '2', '1'];
  const step = reducedMotion ? 320 : 660;
  for (const number of numbers) {
    if (countdownAbort) break;
    dom.countdownNumber.textContent = number;
    dom.countdownNumber.classList.remove('pulse');
    void dom.countdownNumber.offsetWidth;
    dom.countdownNumber.classList.add('pulse');
    await wait(step);
  }
  const aborted = countdownAbort;
  dom.countdown.classList.add('is-leaving');
  await wait(reducedMotion ? 60 : 300);
  dom.countdown.hidden = true;
  dom.countdown.classList.remove('is-leaving');
  countdownActive = false;
  return !aborted;
}

async function startFireworksShow() {
  if (fireworksBusy || !experience) return;
  fireworksBusy = true;
  updateFireworksUi();
  let prepared = false;
  try {
    const proceed = await runCountdown();
    if (!proceed) {
      fireworksBusy = false;
      updateFireworksUi();
      return;
    }
    prepared = await experience.startFireworks({
      word: state.wish.fireworksText || DEFAULT_WISH.fireworksText,
      photos: photos.map((photo) => ({ dataUrl: photo.dataUrl, name: photo.name })),
    });
    if (!prepared) {
      fireworksBusy = false;
      updateFireworksUi();
      return;
    }
    showToast('闭上眼许个愿，星河正在回应你 ✦', 2500);
  } catch (error) {
    console.error(error);
    fireworksBusy = false;
    updateFireworksUi();
    showToast('烟花暂时没有点亮，请再试一次');
  }
}

function handleFireworksComplete() {
  fireworksBusy = false;
  updateFireworksUi();
  showToast('愿你所有心愿，都有回响 ✦', 3300);
}

function closeDialog(dialog) {
  if (dialog?.open) dialog.close();
}

function bindEvents() {
  dom.soundBtn.addEventListener('click', () => toggleSound());
  dom.editBtn.addEventListener('click', openEditDialog);
  dom.galleryBtn.addEventListener('click', openGalleryDialog);
  dom.shareBtn.addEventListener('click', openShareDialog);
  dom.helpBtn.addEventListener('click', openHelpDialog);
  dom.treeBtn.addEventListener('click', () => setMode('tree'));
  dom.nebulaBtn.addEventListener('click', () => setMode('nebula'));
  dom.rotateBtn.addEventListener('click', () => toggleAutoRotate());
  dom.resetViewBtn.addEventListener('click', () => {
    experience.resetCamera();
    showToast('视角已回到最初的星河');
  });
  dom.fireworksBtn.addEventListener('click', startFireworksShow);
  dom.trackBtn.addEventListener('click', cycleTrack);
  $$('.theme-dot').forEach((button) => {
    button.addEventListener('click', () => setTheme(button.dataset.theme, { announce: true }));
  });

  dom.editForm.addEventListener('submit', handleEditSubmit);
  dom.editEyebrow.addEventListener('input', () => dom.editEyebrow.removeAttribute('aria-invalid'));
  dom.editHeadline.addEventListener('input', () => dom.editHeadline.removeAttribute('aria-invalid'));
  dom.editMessage.addEventListener('input', () => dom.editMessage.removeAttribute('aria-invalid'));
  dom.restoreWishBtn.addEventListener('click', () => {
    dom.editEyebrow.value = DEFAULT_WISH.eyebrow;
    dom.editHeadline.value = DEFAULT_WISH.headline;
    dom.editFireworks.value = DEFAULT_WISH.fireworksText;
    dom.editMessage.value = DEFAULT_WISH.message;
    dom.editSignature.value = DEFAULT_WISH.signature;
    dom.editError.hidden = true;
    [dom.editHeadline, dom.editMessage].forEach((input) => input.removeAttribute('aria-invalid'));
  });

  dom.photoInput.addEventListener('change', () => processPhotoFiles(dom.photoInput.files));
  dom.galleryGrid.addEventListener('click', (event) => {
    const button = event.target.closest('.photo-remove');
    if (button) handleRemovePhoto(button.dataset.id);
  });
  dom.clearPhotosBtn.addEventListener('click', handleClearPhotos);
  dom.viewNebulaBtn.addEventListener('click', () => {
    dom.galleryDialog.close();
    setMode('nebula');
    if (photos.length) showToast('你的照片正在星云里等你 ✦');
  });
  dom.dropZone.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target === dom.dropZone) {
      event.preventDefault();
      dom.photoInput.click();
    }
  });
  ['dragenter', 'dragover'].forEach((name) => {
    dom.dropZone.addEventListener(name, (event) => {
      event.preventDefault();
      dom.dropZone.classList.add('is-dragging');
    });
  });
  ['dragleave', 'dragend'].forEach((name) => {
    dom.dropZone.addEventListener(name, (event) => {
      if (event.target === dom.dropZone) dom.dropZone.classList.remove('is-dragging');
    });
  });
  dom.dropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    dom.dropZone.classList.remove('is-dragging');
    processPhotoFiles(event.dataTransfer?.files);
  });

  dom.copyLinkBtn.addEventListener('click', copyShareLink);
  dom.downloadPosterBtn.addEventListener('click', downloadPoster);
  dom.nativeShareBtn.addEventListener('click', nativeShare);
  dom.shareDialog.addEventListener('close', () => {
    posterRequest += 1;
    dom.qrLoading.hidden = false;
    dom.posterPreview.hidden = true;
    dom.posterLoading.hidden = false;
  });

  dom.lightboxClose.addEventListener('click', () => closeDialog(dom.lightbox));
  dom.lightbox.addEventListener('click', (event) => {
    if (event.target === dom.lightbox) closeDialog(dom.lightbox);
  });
  $$('dialog.modal').forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });
  });
  $$('[data-close]').forEach((button) => {
    button.addEventListener('click', () => closeDialog(button.closest('dialog')));
  });

  window.addEventListener('keydown', (event) => {
    if (countdownActive) {
      if (event.key === 'Escape') countdownAbort = true;
      return;
    }
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (event.key === ' ') {
      if (target instanceof Element && target.closest('button, a')) return;
      event.preventDefault();
      toggleAutoRotate();
      return;
    }
    if (event.key === 'Enter') return;
    const key = event.key.toLowerCase();
    if (key === 't') setMode('tree');
    else if (key === 'x') setMode('nebula');
    else if (key === 'f') startFireworksShow();
    else if (key === 'e') openEditDialog();
    else if (key === 'p') openGalleryDialog();
    else if (key === 's') openShareDialog();
    else if (key === 'm') toggleSound();
    else if (key === 'n') cycleTrack();
    else if (key === 'r') {
      experience.resetCamera();
      showToast('视角已回到最初的星河');
    } else if (key === '?') openHelpDialog();
  });

  window.addEventListener('pagehide', () => {
    if (posterUrl) URL.revokeObjectURL(posterUrl);
  });
}

function showFallback(error) {
  console.error('Aurora Wishes 3D scene failed to start:', error);
  dom.app.hidden = true;
  dom.fallback.hidden = false;
}

async function loadStoredPhotos() {
  try {
    const saved = await loadPhotos();
    return Array.isArray(saved) ? saved.filter((photo) => photo && typeof photo.dataUrl === 'string').slice(0, MAX_PHOTOS) : [];
  } catch (error) {
    console.warn('Photos could not be loaded from IndexedDB:', error);
    return [];
  }
}

async function init() {
  const incoming = decodeWish(window.location.hash);
  if (incoming) {
    state = normalizeState({ ...state, theme: incoming.theme, wish: incoming.wish, sound: false });
    persist();
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
  state.sound = false;
  const initialTheme = THEME_BY_ID[state.theme] || THEMES[0];
  updateThemeCss(initialTheme);
  renderWish();
  updateModeUi('tree');
  updateRotateUi();
  updateFireworksUi();
  audio = new Soundscape();
  updateSoundUi();

  [photos, placeholderCards] = await Promise.all([loadStoredPhotos(), Promise.resolve(createWishCards())]);
  renderGalleryUi();
  updatePhotoCount();

  try {
    experience = new Experience({
      canvas: dom.canvas,
      themeId: state.theme,
      reducedMotion,
      autoRotate: state.autoRotate,
      onPhotoPick: openLightbox,
      onSound: (kind, detail) => audio.handleSoundEvent(kind, detail),
      onFireworksComplete: handleFireworksComplete,
    });
  } catch (error) {
    showFallback(error);
    return;
  }
  await experience.setGallery(photos.length ? photos : placeholderCards);
  bindEvents();
  await sleepFrame();
  await sleepFrame();
  window.setTimeout(() => {
    dom.app.classList.remove('is-loading');
  }, reducedMotion ? 100 : 480);
  if (incoming) {
    window.setTimeout(() => showToast('已为你点亮一份从星河寄来的祝福 ✦', 4200), 1600);
  }
  // A single gentle reminder for first-time visitors; kept out of screenshots.
  window.setTimeout(() => {
    if (!state.sound && !document.querySelector('dialog[open]') && !fireworksBusy && !sessionStorage.getItem('aurora-sound-hint')) {
      sessionStorage.setItem('aurora-sound-hint', '1');
      showToast('轻触右上角 ♪，唤醒音乐与烟花音效', 3400);
    }
  }, 5800);

  // Small debugging surface used by the automated browser checks and README examples.
  window.__auroraWishes = {
    experience,
    audio,
    setMode,
    setTheme,
    openShareDialog,
    startFireworksShow,
    getState: () => ({ ...state, photoCount: photos.length, photos: undefined }),
  };
}

init().catch((error) => showFallback(error));
