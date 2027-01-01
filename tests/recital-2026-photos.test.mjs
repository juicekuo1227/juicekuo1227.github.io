import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const homepage = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const dir = new URL('../assets/recital-2026/', import.meta.url);
const ids = Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(2, '0'));
const files = ids.flatMap(id => ['800', '1600'].flatMap(w => [`${id}-${w}.jpg`, `${id}-${w}.webp`]));
const collage = homepage.match(/<div class="recital-collage">([\s\S]*?)<\/div>/)?.[1] || '';
const album = homepage.match(/<div class="gallery gallery-2026">([\s\S]*?)<\/div>/)?.[1] || '';
const numbers = html => [...html.matchAll(/data-full="assets\/recital-2026\/(\d\d)-1600\.webp"/g)].map(m => m[1]);

test('ten photos ship as 800 and 1600 WebP and JPG, with neutral names only', () => {
  assert.deepEqual(readdirSync(dir).sort(), [...files].sort());
});

test('photos carry no EXIF, XMP, ICC or IPTC metadata', () => {
  for (const name of files) {
    const data = readFileSync(new URL(name, dir));
    if (name.endsWith('.jpg')) {
      // Walk the header segments: only JFIF (APP0) is allowed, no other APPn or comment.
      let at = 2;
      while (data[at] === 0xff && data[at + 1] !== 0xda) {
        const marker = data[at + 1];
        assert.ok(!((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe), `${name} has segment ${marker.toString(16)}`);
        at += 2 + data.readUInt16BE(at + 2);
      }
    } else {
      // A plain lossy WebP is a single VP8 chunk; metadata would need a VP8X container.
      assert.equal(data.toString('ascii', 12, 16), 'VP8 ', name);
      assert.equal(data.readUInt32LE(16) + (data.readUInt32LE(16) & 1) + 20, data.length, name);
    }
  }
});

test('collage shows five picks and the collapsed album holds all ten in order', () => {
  assert.deepEqual(numbers(collage), ['01', '05', '08', '07', '09']);
  assert.deepEqual(numbers(album), ids);
  assert.match(homepage, /<details class="res-recital res-recital-2026" id="gallery-2026"[^>]*>\s*<summary>展開 2026 發表會完整相簿（10 張）/);
  assert.doesNotMatch(homepage, /id="gallery-2026"[^>]*\sopen\b/);
});

test('2026 images are lazy, sized, and described without student names', () => {
  const images = [...`${collage}${album}`.matchAll(/<img [^>]+>/g)].map(m => m[0]);
  assert.equal(images.length, 15);
  const allowed = new Set(['演出者大合照', '穿白洋裝的鋼琴獨奏', '長笛與鋼琴合奏的舞台全景', '長笛與法國號合奏',
    '暖色木牆前的鋼琴獨奏', '穿深色西裝的長笛獨奏', '穿藍色禮服的長笛獨奏', '長笛與鋼琴伴奏',
    '節目單封面上的貓咪插畫', '會後比愛心的合影']);
  for (const tag of images) {
    assert.match(tag, /width="800" height="533" loading="lazy" decoding="async"/);
    assert.ok(allowed.has(tag.match(/alt="2026 發表會：([^"]+)"/)?.[1]), tag);
  }
});

test('lightbox albums are grouped by year with one canonical list each', () => {
  const albums = [...homepage.matchAll(/data-lightbox-group="([^"]+)" data-lightbox-album/g)].map(m => m[1]);
  assert.deepEqual(albums.sort(), ['recital-2025', 'recital-2026']);
  assert.match(homepage, /class="recital-photos" data-lightbox-group="recital-2026"/);
  assert.match(homepage, /id="recital" data-lightbox-group="recital-2025"/);
  assert.doesNotMatch(homepage, /querySelectorAll\('\.gallery \.cell'\)/);
});
