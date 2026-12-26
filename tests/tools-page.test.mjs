import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const page = read('tools/index.html');
const metronome = read('tools/metronome/index.html');

test('tools overview has complete SEO metadata', () => {
  assert.match(page, /<title>實用小工具｜聽聽音樂 TingTing Music<\/title>/);
  assert.match(page, /<meta name="description" content="[^"]+">/);
  assert.match(page, /<link rel="canonical" href="https:\/\/tingyumusic.com\/tools\/">/);
  for (const property of ['type', 'title', 'description', 'url', 'image']) {
    assert.match(page, new RegExp(`<meta property="og:${property}" content="[^"]+">`));
  }
  assert.doesNotMatch(page, /noindex/);
  const schema = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
  assert.equal(schema['@type'], 'CollectionPage');
  assert.equal(schema.hasPart[0].url, 'https://tingyumusic.com/tools/metronome/');
});

test('tools overview links to the metronome and is listed in the sitemap', () => {
  assert.match(page, /<h1 id="title">實用小工具<\/h1>/);
  assert.match(page, /<li class="tool-card">[\s\S]*?href="\/tools\/metronome\/"/);
  assert.match(read('sitemap.xml'), /<loc>https:\/\/tingyumusic.com\/tools\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});

test('both tool pages share the dropdown and the metronome links back', () => {
  for (const html of [page, metronome]) {
    assert.match(html, /class="nav-tools is-current"/);
    assert.match(html, /href="\/assets\/tools-nav\.css"/);
    assert.match(html, /src="\/assets\/tools-nav\.js"/);
    assert.doesNotMatch(html, /metro-link/);
  }
  assert.match(metronome, /aria-label="麵包屑">.*href="\/">首頁.*href="\/tools\/">實用小工具.*aria-current="page">線上節拍器/);
});
