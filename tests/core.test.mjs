import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WISH, THEMES, THEME_IDS, WISH_LIMITS } from '../src/config.js';
import {
  decodeWish, encodeWish, makeShareUrl, normalizeState, normalizeWish, normalizeTheme,
} from '../src/core/share.js';
import { mulberry32, gaussian, clamp, smoothstep } from '../src/core/rng.js';
import { TRACKS } from '../src/audio/Soundscape.js';
import { posterFileName } from '../src/core/poster.js';

const hexToRgb = (hex) => {
  const value = Number.parseInt(hex.slice(1), 16);
  return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`;
};

test('every theme has valid unique ids, six-digit colours and matching UI rgb', () => {
  assert.equal(new Set(THEME_IDS).size, THEME_IDS.length);
  assert.equal(THEMES.length, 4);
  for (const theme of THEMES) {
    assert.ok(THEME_IDS.includes(theme.id));
    for (const [key, value] of Object.entries(theme)) {
      if (['id', 'name', 'short', 'bloom'].includes(key) || key.startsWith('ui')) continue;
      assert.match(value, /^#[0-9a-f]{6}$/i, `${theme.id}.${key} should be a hex colour`);
    }
    assert.equal(hexToRgb(theme.uiAccent), theme.uiRgb, `${theme.id} UI rgb must match accent`);
    assert.ok(theme.bloom > 0 && theme.bloom < 2);
  }
});

test('normalizeWish trims, clamps by code point and protects defaults', () => {
  const wish = normalizeWish({
    eyebrow: '  a  ',
    headline: '  Merry Christmas  ',
    message: '第一行\r\n第二行\n\n\n\n第三行',
    signature: '  小星  ',
    fireworksText: '圣诞快乐🎄🎄🎄🎄🎄',
  });
  assert.equal(wish.eyebrow, 'a');
  assert.equal(wish.headline, 'Merry Christmas');
  assert.equal(wish.message, '第一行\n第二行\n\n第三行');
  assert.equal(wish.signature, '小星');
  assert.equal(Array.from(wish.fireworksText).length, WISH_LIMITS.fireworksText);
  const fallback = normalizeWish({ headline: '   ', message: '', fireworksText: '' });
  assert.equal(fallback.headline, DEFAULT_WISH.headline);
  assert.equal(fallback.message, DEFAULT_WISH.message);
  assert.equal(fallback.fireworksText, DEFAULT_WISH.fireworksText);
  assert.equal(fallback.signature, DEFAULT_WISH.signature);
  assert.equal(normalizeWish({ signature: '' }).signature, '', 'an explicitly empty signature stays optional');
  assert.equal(normalizeTheme('not-a-theme'), THEME_IDS[0]);
});

test('wish fragment round-trips Chinese, emoji and punctuation unchanged', () => {
  const source = {
    theme: 'amethyst',
    wish: {
      eyebrow: '给每一个追光的人',
      headline: '冬夜有星，所愿皆成',
      message: '愿你所念皆平安，所愿皆成真。\nMerry Christmas & Happy New Year! 🎄',
      signature: '—— 小星',
      fireworksText: '平安喜乐✨',
    },
  };
  const normalized = normalizeWish(source.wish);
  const encoded = encodeWish(source);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeWish(`#wish=${encoded}`), { theme: 'amethyst', wish: normalized });
  assert.deepEqual(decodeWish(`foo=1&wish=${encoded}&bar=2`), { theme: 'amethyst', wish: normalized });
  assert.equal(decodeWish('#nothing-here'), null);
  assert.equal(decodeWish('#wish=not_valid_base64'), null);
  assert.equal(decodeWish(''), null);
  const url = makeShareUrl('https://example.github.io/aurora-wishes/', source);
  assert.equal(url, `https://example.github.io/aurora-wishes/#wish=${encoded}`);
});

test('normalizeState restores prefs safely', () => {
  const state = normalizeState({ theme: 'rose', wish: { headline: 'Yule' }, autoRotate: false, sound: true });
  assert.equal(state.theme, 'rose');
  assert.equal(state.wish.headline, 'Yule');
  assert.equal(state.autoRotate, false);
  assert.equal(state.sound, true);
  assert.equal(normalizeState(null).theme, 'aurora');
  assert.equal(normalizeState({ theme: 'nope' }).theme, 'aurora');
});

test('soundtrack arrangements loop cleanly across their chord charts', () => {
  for (const track of TRACKS) {
    const melodyBeats = track.melody.reduce((total, note) => total + note.beats, 0);
    assert.equal(melodyBeats, track.barBeats * track.chords.length, `${track.id} melody/chart length`);
    assert.ok(track.melody.some((note) => Number.isFinite(note.midi)));
    assert.ok(track.bpm >= 60 && track.bpm <= 140);
    let cursor = 0;
    for (const note of track.melody) {
      assert.ok(note.beat >= cursor);
      assert.ok(note.beats > 0);
      cursor = note.beat + note.beats;
    }
    assert.equal(cursor, melodyBeats);
  }
  assert.deepEqual(TRACKS.map((track) => track.id), ['jingle', 'silent', 'aurora']);
});

test('deterministic RNG helpers stay in range and are reproducible', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 50; i += 1) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1);
  }
  let total = 0;
  const normal = mulberry32(7);
  for (let i = 0; i < 5000; i += 1) total += gaussian(normal);
  assert.ok(Math.abs(total / 5000) < 0.08);
  assert.equal(clamp(5, 0, 2), 2);
  assert.equal(clamp(-1, 0, 2), 0);
  assert.equal(smoothstep(0, 1, 0), 0);
  assert.equal(smoothstep(0, 1, 1), 1);
  assert.ok(Math.abs(smoothstep(0, 1, 0.5) - 0.5) < 1e-9);
});

test('poster filenames are safe and readable', () => {
  assert.equal(posterFileName({ headline: 'Merry Christmas' }), 'Merry-Christmas-poster.png');
  assert.equal(posterFileName({ headline: '冬夜: 星河/如愿?' }), '冬夜-星河如愿-poster.png');
  assert.equal(posterFileName({}), 'aurora-wishes-poster.png');
});
