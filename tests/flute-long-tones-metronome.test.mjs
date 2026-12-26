import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const url = new URL('../blog/flute-long-tones-metronome.html', import.meta.url);
const page = readFileSync(url, 'utf8');

test('long-tone article has valid metadata', () => {
  assert.match(page, /<h1>長笛如何使用節拍器練習長音？<\/h1>/);
  assert.match(page, /<link rel="canonical" href="https:\/\/tingyumusic.com\/blog\/flute-long-tones-metronome.html">/);
  const schema = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
  assert.deepEqual(schema['@graph'].map(node => node['@type']), ['Article', 'FAQPage']);
});

test('long-tone article only names sounds the metronome offers', () => {
  const tool = readFileSync(new URL('../tools/metronome/index.html', import.meta.url), 'utf8');
  for (const [, name] of tool.matchAll(/<option value="\w+">([^<]+)<\/option>/g)) {
    assert.ok(page.includes(`「${name}」`), name);
  }
  assert.match(page, /href="..\/tools\/metronome\/">開啟線上節拍器/);
});

const refs = [...page.matchAll(/(?:href|src|srcset)="([^"]+)"/g)]
  .flatMap(match => match[1].split(',').map(part => part.trim().split(' ')[0]))
  .filter(ref => !/^(https?:|#)/.test(ref));
const isArtwork = ref => ref.includes('/assets/blog/flute-long-tones-metronome/');
const exists = ref => existsSync(new URL(ref.split('#')[0], url));

test('long-tone article has no broken local links', () => {
  for (const ref of refs.filter(ref => !isArtwork(ref))) assert.ok(exists(ref), ref);
});

const pending = ['cover', 'inline-1', 'inline-2']
  .filter(name => !exists(`../assets/blog/flute-long-tones-metronome/${name}.jpg`));

test('long-tone article artwork and its variants exist', {
  skip: pending.length ? `waiting for ${pending.join(', ')} JPG` : false
}, () => {
  for (const ref of refs.filter(isArtwork)) assert.ok(exists(ref), ref);
});
