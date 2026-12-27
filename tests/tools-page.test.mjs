import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const page = read('tools/index.html');
const metronome = read('tools/metronome/index.html');
const piano = read('tools/virtual-piano/index.html');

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
  assert.deepEqual(schema.hasPart.map(part => part.url), [
    'https://tingyumusic.com/tools/metronome/',
    'https://tingyumusic.com/tools/virtual-piano/'
  ]);
});

test('tools overview links to the metronome and is listed in the sitemap', () => {
  assert.match(page, /<h1 id="title">實用小工具<\/h1>/);
  assert.match(page, /<li class="tool-card">[\s\S]*?href="\/tools\/metronome\/"/);
  assert.match(read('sitemap.xml'), /<loc>https:\/\/tingyumusic.com\/tools\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});

test('the overview shows both tool cards with the agreed piano copy', () => {
  const cards = [...page.matchAll(/<li class="tool-card">[\s\S]*?<\/a>\s*<\/li>/g)].map(match => match[0]);
  assert.equal(cards.length, 2);
  assert.match(cards[1], /<h2>虛擬鋼琴<\/h2>/);
  assert.match(cards[1], /<p>點一下琴鍵，聽聽這個音。從中央 Do 開始，認識黑鍵和白鍵。<\/p>/);
  assert.match(cards[1], /href="\/tools\/virtual-piano\/">開始彈琴/);
});

test('all four pages list the tools in the same order', () => {
  const pages = { 'index.html': '', 'tools/index.html': '/', 'tools/metronome/index.html': '/', 'tools/virtual-piano/index.html': '/' };
  for (const [path, root] of Object.entries(pages)) {
    const menu = read(path).match(/<div class="nav-tools-card">([\s\S]*?)<\/div>/)[1];
    const links = [...menu.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(links, ['tools/metronome/', 'tools/virtual-piano/', 'tools/'].map(href => root + href), path);
  }
});

test('the tool pages share the dropdown, mark the current page and link back', () => {
  for (const html of [page, metronome, piano]) {
    assert.match(html, /class="nav-tools is-current"/);
    assert.match(html, /href="\/assets\/tools-nav\.css"/);
    assert.match(html, /src="\/assets\/tools-nav\.js"/);
    assert.doesNotMatch(html, /metro-link/);
  }
  assert.match(metronome, /aria-label="麵包屑">.*href="\/">首頁.*href="\/tools\/">實用小工具.*aria-current="page">線上節拍器/);
  assert.match(metronome, /href="\/tools\/metronome\/" aria-current="page"/);
  assert.match(piano, /href="\/tools\/virtual-piano\/" aria-current="page"/);
  assert.match(piano, /aria-label="麵包屑">.*href="\/">首頁.*href="\/tools\/">實用小工具.*aria-current="page">虛擬鋼琴/);
  assert.doesNotMatch(piano, /metronome\.js/);
});

test('every tool page loads GA config, then analytics, and the homepage keeps the site verification meta', () => {
  // GSC 驗證 meta 只放首頁，工具頁原本就沒有。
  assert.match(read('index.html'), /<meta name="google-site-verification" content="[^"]+"/);
  for (const html of [page, metronome, piano]) {
    const config = html.indexOf('<script src="/assets/ga-config.js" defer></script>');
    const analytics = html.indexOf('<script src="/assets/analytics.js" defer></script>');
    assert.ok(config > 0 && analytics > config);
  }
  assert.match(page, /data-tool="metronome" href="\/tools\/metronome\/"/);
  assert.match(page, /data-tool="virtual_piano" href="\/tools\/virtual-piano\/"/);
});
