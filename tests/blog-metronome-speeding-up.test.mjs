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

// Raster illustrations are delivered separately, so image files are not checked here.
test('metronome speeding-up article has no broken page or stylesheet links', () => {
  for (const [, href] of html.matchAll(/<(?:a|link)\b[^>]*?\bhref="(\.[^"#]*)/g)) {
    const target = new URL(href.endsWith('/') ? `${href}index.html` : href, page);
    assert.ok(existsSync(target), href);
  }
});
