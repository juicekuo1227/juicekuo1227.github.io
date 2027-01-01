import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const homepage = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const dir = new URL('../assets/recital-2026/', import.meta.url);
const ids = Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, '0'));
const files = ids.flatMap(id => ['800', '1600'].flatMap(w => [`${id}-${w}.jpg`, `${id}-${w}.webp`]));
const collage = homepage.match(/<div class="recital-collage">([\s\S]*?)<\/div>/)?.[1] || '';
const album = homepage.match(/<div class="gallery gallery-2026">([\s\S]*?)<\/div>/)?.[1] || '';
const numbers = html => [...html.matchAll(/data-full="assets\/recital-2026\/(\d\d)-1600\.webp"/g)].map(m => m[1]);

test('all 24 photos ship as 800 and 1600 WebP and JPG, with neutral names only', () => {
  assert.equal(files.length, 96);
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

test('five collage picks and the other 19 in the album never overlap and cover all 24', () => {
  assert.deepEqual(numbers(collage), ['01', '05', '08', '07', '09']);
  assert.deepEqual(numbers(album),
    ['11', '02', '12', '13', '14', '03', '15', '16', '17', '04', '18', '19', '20', '06', '21', '22', '23', '24', '10']);
  // The lightbox list is every 2026 link in document order, so this is also its content.
  const all = numbers(homepage);
  assert.equal(all.length, 24);
  assert.deepEqual([...all].sort(), ids);
  assert.deepEqual(all, [...numbers(collage), ...numbers(album)]);
  assert.match(homepage, /<details class="res-recital res-recital-2026" id="gallery-2026"[^>]*>\s*<summary><span class="more-open">看更多照片<\/span><span class="more-close">收合照片<\/span><\/summary>/);
  assert.doesNotMatch(homepage, /id="gallery-2026"[^>]*\sopen\b/);
});

test('every 2026 image is lazy, sized, and captioned only with the event name', () => {
  const images = [...`${collage}${album}`.matchAll(/<img [^>]+>/g)].map(m => m[0]);
  assert.equal(images.length, 24);
  for (const tag of images) {
    assert.match(tag, /width="800" height="533" loading="lazy" decoding="async"/);
    assert.equal(tag.match(/alt="([^"]*)"/)?.[1], '2026音樂發表會', tag);
  }
  const labels = [...`${collage}${album}`.matchAll(/aria-label="([^"]*)"/g)].map(m => m[1]);
  assert.deepEqual(labels, ids.map((_, i) => `放大 2026音樂發表會 第 ${i + 1} 張`));
});

test('the 2025 album keeps its ten photos', () => {
  const old = homepage.match(/<div class="gallery" id="gallery">([\s\S]*?)<\/div>/)?.[1] || '';
  assert.equal([...old.matchAll(/data-full="assets\/gallery-/g)].length, 10);
});

test('lightbox albums are grouped by year with one canonical list each', () => {
  const albums = [...homepage.matchAll(/data-lightbox-group="([^"]+)" data-lightbox-album/g)].map(m => m[1]);
  assert.deepEqual(albums.sort(), ['recital-2025', 'recital-2026']);
  assert.match(homepage, /class="recital-photos" data-lightbox-group="recital-2026"/);
  assert.match(homepage, /id="recital" data-lightbox-group="recital-2025"/);
  assert.doesNotMatch(homepage, /querySelectorAll\('\.gallery \.cell'\)/);
});
