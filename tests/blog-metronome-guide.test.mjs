import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const file = new URL('../blog/how-to-use-metronome.html', import.meta.url);
const html = readFileSync(file, 'utf8');

test('metronome guide has no broken local links or assets', () => {
  const refs = [...html.matchAll(/\b(?:href|src|srcset)="([^"]+)"/g)]
    .flatMap(m => m[1].split(',').map(part => part.trim().split(' ')[0]))
    .filter(ref => !/^(https?:|#)/.test(ref));
  assert.ok(refs.includes('../tools/metronome/'));
  for (const ref of refs.filter(ref => !ref.endsWith('.jpg'))) {
    let target = new URL(ref.split('#')[0], file);
    if (target.pathname.endsWith('/')) target = new URL('index.html', target);
    assert.ok(existsSync(target), `missing ${ref}`);
  }
});

test('metronome guide structured data matches the visible page', () => {
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1])['@graph'];
  assert.deepEqual(graph.map(node => node['@type']), ['Article', 'BreadcrumbList', 'FAQPage']);
  for (const q of graph[2].mainEntity) {
    assert.ok(html.includes(`<h3 class="faq-q">${q.name}</h3>`));
    assert.ok(html.includes(`<p class="faq-a">${q.acceptedAnswer.text}</p>`));
  }
});

const illustrations = ['cover', 'inline-1', 'inline-2']
  .map(name => `../assets/blog/how-to-use-metronome/${name}.jpg`);
const pending = illustrations.some(ref => !existsSync(new URL(ref, file)));

test('metronome guide illustrations are in place', { todo: pending && 'waiting for artwork' }, () => {
  for (const ref of illustrations) {
    assert.ok(html.includes(`src="${ref}"`));
    assert.ok(existsSync(new URL(ref, file)), `missing ${ref}`);
  }
});
