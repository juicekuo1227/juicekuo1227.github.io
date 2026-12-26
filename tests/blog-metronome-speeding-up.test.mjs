import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';

const page = new URL('../blog/metronome-speeding-up.html', import.meta.url);
const html = readFileSync(page, 'utf8');

test('metronome speeding-up article has valid SEO data and links to the metronome', () => {
  assert.match(html, /<link rel="canonical" href="https:\/\/tingyumusic\.com\/blog\/metronome-speeding-up\.html">/);
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
  assert.deepEqual(schema['@graph'].map(node => node['@type']), ['Article', 'FAQPage']);
  assert.match(html, /class="btn" href="\.\.\/tools\/metronome\/">開啟線上節拍器/);
});

test('metronome speeding-up article has no broken page or stylesheet links', () => {
  for (const [, href] of html.matchAll(/<(?:a|link)\b[^>]*?\bhref="(\.[^"#]*)/g)) {
    const target = new URL(href.endsWith('/') ? `${href}index.html` : href, page);
    assert.ok(existsSync(target), href);
  }
});

// 預覽分支註記：封面與內文插圖為暫代圖(metronome-speeding-up/inline-2.jpg 除外)，待 Nano Banana 恢復後替換。
test('metronome speeding-up article images exist', () => {
  const images = [...html.matchAll(/<img\b[^>]*?\bsrc="([^"]+)"/g)].map(match => match[1]);
  assert.equal(images.length, 3);
  for (const src of images) assert.ok(existsSync(new URL(src, page)), src);
});
