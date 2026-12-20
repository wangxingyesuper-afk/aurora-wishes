import { DEFAULT_WISH, THEME_IDS, WISH_LIMITS } from '../config.js';
import { clamp } from './rng.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function cleanText(value, limit, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const normalized = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\u0000/g, '').trim();
  return Array.from(normalized).slice(0, limit).join('').trim() || fallback;
}

/** Normalise user input and fill missing fields from the default blessing. */
export function normalizeWish(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const message = cleanText(source.message, WISH_LIMITS.message, DEFAULT_WISH.message)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
  const signature = source.signature === undefined
    ? DEFAULT_WISH.signature
    : cleanText(source.signature, WISH_LIMITS.signature, '');
  return {
    eyebrow: cleanText(source.eyebrow, WISH_LIMITS.eyebrow, DEFAULT_WISH.eyebrow),
    headline: cleanText(source.headline, WISH_LIMITS.headline, DEFAULT_WISH.headline),
    message,
    signature,
    fireworksText: cleanText(source.fireworksText, WISH_LIMITS.fireworksText, DEFAULT_WISH.fireworksText),
  };
}

export function normalizeTheme(value) {
  return THEME_IDS.includes(value) ? value : THEME_IDS[0];
}

/** Encode a wish + theme into a short, URL-safe fragment. */
export function encodeWish({ wish, theme }) {
  const normalized = normalizeWish(wish);
  const payload = {
    v: 1,
    t: normalizeTheme(theme),
    e: normalized.eyebrow,
    h: normalized.headline,
    m: normalized.message,
    s: normalized.signature,
    f: normalized.fireworksText,
  };
  return toBase64Url(encoder.encode(JSON.stringify(payload)));
}

/** Decode a fragment, returning null for anything malformed or from a future version. */
export function decodeWish(fragment) {
  if (typeof fragment !== 'string' || !fragment) return null;
  try {
    const raw = fragment.startsWith('#') ? fragment.slice(1) : fragment;
    const match = /(?:^|&)wish=([A-Za-z0-9_-]+)/.exec(raw);
    if (!match) return null;
    const payload = JSON.parse(decoder.decode(fromBase64Url(match[1])));
    if (!payload || payload.v !== 1) return null;
    return {
      theme: normalizeTheme(payload.t),
      wish: normalizeWish({
        eyebrow: payload.e,
        headline: payload.h,
        message: payload.m,
        signature: payload.s,
        fireworksText: payload.f,
      }),
    };
  } catch {
    return null;
  }
}

export function makeShareUrl(href, state) {
  const url = new URL(href);
  url.hash = `wish=${encodeWish(state)}`;
  return url.toString();
}

/** Convert stored settings into a safe shape, keeping old preferences readable. */
export function normalizeState(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  return {
    theme: normalizeTheme(source.theme),
    wish: normalizeWish(source.wish),
    autoRotate: source.autoRotate !== false,
    sound: Boolean(source.sound),
  };
}

export function shortenHeadline(value, max = 22) {
  return clamp(Array.from(value || '').length, 0, max) >= max ? `${Array.from(value).slice(0, max - 1).join('')}…` : value;
}
