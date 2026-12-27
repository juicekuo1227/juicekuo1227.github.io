import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { beatOffset, judgeClaps, tempoResult, nextTempo, longTonePosition, opensDrawer, drawerTrigger } = require('../assets/blog-metronome-widgets.js');
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('beat offset is signed and measured from the nearest beat', () => {
  assert.ok(Math.abs(beatOffset(12.95, 10, 1) + .05) < 1e-9);
  assert.ok(Math.abs(beatOffset(13.08, 10, 1) - .08) < 1e-9);
});

test('clap feedback waits for four claps and names the tendency', () => {
  assert.equal(judgeClaps([0, 0, 0]), null);
  assert.equal(judgeClaps([.02, -.02, .03, 0]).type, 'steady');
  assert.equal(judgeClaps([-.1, -.12, -.09, -.11]).type, 'early');
  assert.equal(judgeClaps([.14, .15, .13, .16]).type, 'late');
  assert.equal(judgeClaps([-.2, .2, -.2, .2]).type, 'uneven');
  assert.equal(judgeClaps([.4, .4, .4, .4, 0, 0, 0, 0, 0, 0, 0, 0]).type, 'steady');
});

test('eight beat test converts four taps to BPM and an offset', () => {
  const at = gap => [0, 1, 2, 3].map(i => i * gap);
  assert.deepEqual([tempoResult(at(1000), 60).actual, tempoResult(at(1000), 60).type], [60, 'steady']);
  assert.equal(tempoResult(at(60000 / 62), 60).type, 'steady');
  const fast = tempoResult(at(60000 / 66), 60);
  assert.deepEqual([fast.actual, fast.diff, fast.type], [66, 6, 'fast']);
  assert.match(fast.text, /\+6 BPM/);
  const slow = tempoResult(at(60000 / 67), 72);
  assert.deepEqual([slow.diff, slow.type], [-5, 'slow']);
  assert.match(slow.text, /^比原速慢了 5 BPM/);
  assert.doesNotMatch(slow.text, /-/);
});

test('eight beat test rejects long pauses, double taps and missing taps', () => {
  assert.equal(tempoResult([0, 1000, 4000, 5000], 60).valid, false);
  assert.equal(tempoResult([0, 100, 1100, 2100], 60).valid, false);
  assert.equal(tempoResult([0, 1000, 2000], 60).valid, false);
});

test('three stable runs suggest four more BPM', () => {
  assert.equal(nextTempo(60), 64);
});

test('long tone phases follow the selected number of beats', () => {
  assert.deepEqual(longTonePosition(0, 4), { round: 0, phase: 0, beat: 0 });
  assert.deepEqual(longTonePosition(7, 4), { round: 0, phase: 1, beat: 3 });
  assert.deepEqual(longTonePosition(8, 4), { round: 0, phase: 2, beat: 0 });
  assert.deepEqual(longTonePosition(12, 4), { round: 1, phase: 0, beat: 0 });
  assert.deepEqual(longTonePosition(5, 2), { round: 0, phase: 2, beat: 1 });
});

test('each article mounts its widgets and loads the shared files', () => {
  const pages = { 'how-to-use-metronome': ['clap'], 'metronome-speeding-up': ['test', 'streak'], 'flute-long-tones-metronome': ['longtone'] };
  for (const [slug, kinds] of Object.entries(pages)) {
    const html = read(`blog/${slug}.html`);
    assert.deepEqual([...html.matchAll(/data-metro-widget="(\w+)"/g)].map(m => m[1]), kinds);
    assert.ok(html.includes('href="../assets/blog-metronome-widgets.css"'));
    assert.ok(html.includes('src="../assets/blog-metronome-widgets.js"'));
  }
});

test('widget tone names match the full metronome', () => {
  const widgets = read('assets/blog-metronome-widgets.js');
  for (const [, value, name] of read('tools/metronome/index.html').matchAll(/<option value="(\w+)">([^<]+)<\/option>/g)) {
    assert.ok(widgets.includes(`['${value}', '${name}']`), name);
  }
});

test('drawer intercepts only plain left clicks on the metronome link', () => {
  const href = '../tools/metronome/';
  assert.equal(opensDrawer({ button: 0 }, href), true);
  for (const e of [{ button: 1 }, { button: 0, ctrlKey: true }, { button: 0, metaKey: true }, { button: 0, shiftKey: true }]) {
    assert.equal(opensDrawer(e, href), false);
  }
  assert.equal(opensDrawer({ button: 0 }, '../tools/'), false);
});

test('drawer lazily loads the embed page and tells it to stop', () => {
  const widgets = read('assets/blog-metronome-widgets.js');
  assert.ok(widgets.includes('frame.src = `${LINK}?embed=1`'));
  assert.ok(widgets.includes("type: 'tingyu-metronome-stop'"));
  assert.ok(widgets.includes('target="_blank" rel="noopener"'));
});

test('drawer trigger names the kind of link that opened it', () => {
  const link = (widget, btn) => ({ closest: () => widget ? {} : null, classList: { contains: () => btn } });
  assert.equal(drawerTrigger(link(true, false)), 'widget_link');
  assert.equal(drawerTrigger(link(false, true)), 'cta_button');
  assert.equal(drawerTrigger(link(false, false)), 'inline_link');
});

test('widget events are limited to the agreed names and fixed category values', () => {
  const widgets = read('assets/blog-metronome-widgets.js');
  const names = [...widgets.matchAll(/trackOnce\('([^']+)'/g)].map(match => match[1]);
  assert.deepEqual(names.sort(), ['blog_widget_complete', 'blog_widget_start', 'metronome_drawer_fullpage_click', 'metronome_drawer_open']);
  const types = call => [...widgets.matchAll(new RegExp(call + "\\('([^']+)'\\)", 'g'))].map(match => match[1]);
  assert.deepEqual([...new Set(types('widgetStart'))].sort(), ['beginner_clap', 'flute_long_tone', 'stability_checklist', 'tempo_drift_test']);
  assert.deepEqual(types('widgetComplete').sort(), ['stability_checklist', 'tempo_drift_test']);
  assert.match(widgets, /tracked\.has\(key\) \|\| typeof window\.gtag !== 'function'/);
});
