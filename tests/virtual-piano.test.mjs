import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  HIGHEST, LOWEST, MIDDLE_C, WIDE_MIN_WIDTH, buildKeys, canShift, clampStart, createNoteTracker,
  createSynth, describeNote, faceLines, frequency, ignoresShortcut, readoutText, shortcutLetter, shortcutNote
} from '../assets/virtual-piano.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const html = read('tools/virtual-piano/index.html');

test('equal-tempered frequencies come from MIDI numbers', () => {
  assert.equal(frequency(69), 440);
  assert.equal(frequency(81), 880);
  assert.ok(Math.abs(frequency(60) - 261.6256) < 0.001);
  assert.ok(Math.abs(frequency(72) - 523.2511) < 0.001);
});

test('note names cover letters, both black-key spellings and fixed solfege', () => {
  assert.equal(readoutText(60), 'C4／Do');
  assert.equal(readoutText(61), 'C♯4 / D♭4');
  assert.equal(readoutText(62), 'D4／Re');
  assert.equal(readoutText(71), 'B4／Si');
  assert.deepEqual([60, 62, 64, 65, 67, 69, 71].map(n => describeNote(n).solfege),
    ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si']);
});

test('key faces: middle C stays marked in every mode', () => {
  for (const mode of ['letter', 'solfege', 'hidden']) {
    assert.equal(faceLines(MIDDLE_C, mode).join(' ').startsWith('中央 Do'), true, mode);
  }
  assert.deepEqual(faceLines(62, 'letter'), ['D4']);
  assert.deepEqual(faceLines(61, 'letter'), ['C♯', 'D♭']);
  assert.deepEqual(faceLines(62, 'solfege'), ['Re']);
  assert.deepEqual(faceLines(61, 'solfege'), []);
  assert.deepEqual(faceLines(62, 'hidden'), []);
});

test('wide shows C4–C6 as 25 keys, narrow shows C4–C5 as 13 keys', () => {
  const wide = buildKeys(60, true), narrow = buildKeys(60, false);
  assert.deepEqual([wide.length, wide.filter(k => !k.black).length, wide.filter(k => k.black).length], [25, 15, 10]);
  assert.deepEqual([narrow.length, narrow.filter(k => !k.black).length, narrow.filter(k => k.black).length], [13, 8, 5]);
  assert.equal(wide.at(-1).midi, 84);
  assert.equal(narrow.at(-1).midi, 72);
  assert.ok(WIDE_MIN_WIDTH / 15 >= 40);
});

test('black keys straddle white-key boundaries, never E–F or B–C', () => {
  const keys = buildKeys(60, true);
  for (const [i, key] of keys.entries()) {
    if (!key.black) continue;
    const before = keys[i - 1], after = keys[i + 1];
    assert.ok(!before.black && !after.black);
    assert.ok(Math.abs(key.left + key.width / 2 - after.left) < 1e-9);
  }
  for (const midi of [64, 71, 76, 83]) {
    const i = keys.findIndex(k => k.midi === midi);
    assert.equal(keys[i + 1].black, false, `no black key after ${midi}`);
  }
  const last = keys.filter(k => !k.black).at(-1);
  assert.ok(Math.abs(last.left + last.width - 100) < 1e-9);
});

test('octave shifting stops at C3 and C7 and clamps after a layout change', () => {
  assert.equal(canShift(LOWEST, -1, true), false);
  assert.equal(canShift(72, 1, true), false);
  assert.equal(canShift(72, 1, false), true);
  assert.equal(canShift(84, 1, false), false);
  assert.equal(clampStart(84, true), 72);
  assert.equal(clampStart(36, false), LOWEST);
  assert.equal(buildKeys(clampStart(999, false), false).at(-1).midi, HIGHEST);
});

test('computer shortcuts follow the lowest visible C', () => {
  const codes = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK'];
  assert.deepEqual(codes.map(c => shortcutNote(c, 60)), [60, 62, 64, 65, 67, 69, 71, 72]);
  assert.deepEqual(['KeyW', 'KeyE', 'KeyT', 'KeyY', 'KeyU'].map(c => shortcutNote(c, 48)), [49, 51, 54, 56, 58]);
  assert.equal(shortcutNote('KeyR', 60), null);
  assert.equal(shortcutNote('Space', 60), null);
  assert.equal(shortcutNote('toString', 60), null);
  assert.equal(shortcutLetter(72, 60), 'K');
  assert.equal(shortcutLetter(73, 60), '');
});

test('shortcuts are ignored for repeats, IME, modifiers and text editing only', () => {
  const body = { tagName: 'BODY' };
  assert.equal(ignoresShortcut({ target: body }), false);
  for (const flag of ['repeat', 'isComposing', 'ctrlKey', 'metaKey', 'altKey']) {
    assert.equal(ignoresShortcut({ target: body, [flag]: true }), true, flag);
  }
  assert.equal(ignoresShortcut({ target: { tagName: 'INPUT', type: 'text' } }), true);
  assert.equal(ignoresShortcut({ target: { tagName: 'TEXTAREA' } }), true);
  assert.equal(ignoresShortcut({ target: { tagName: 'DIV', isContentEditable: true } }), true);
  assert.equal(ignoresShortcut({ target: { tagName: 'INPUT', type: 'range' } }), false);
});

function tracker() {
  const log = [];
  return { log, notes: createNoteTracker({ onStart: n => log.push(['on', n]), onStop: n => log.push(['off', n]) }) };
}

test('two sources on one note stop only after the last one lifts', () => {
  const { log, notes } = tracker();
  notes.press('key:KeyA', 60);
  notes.press('pointer:1', 60);
  notes.release('key:KeyA');
  assert.deepEqual(log, [['on', 60]]);
  notes.release('pointer:1');
  assert.deepEqual(log, [['on', 60], ['off', 60]]);
});

test('a chord lists low to high, updates on release and keeps the last note', () => {
  const { notes } = tracker();
  notes.press('a', 67); notes.press('b', 60); notes.press('c', 64);
  assert.deepEqual(notes.shown(), [60, 64, 67]);
  notes.release('b');
  assert.deepEqual(notes.shown(), [64, 67]);
  assert.equal(notes.isHeld(67), true);
  notes.release('a'); notes.release('c');
  assert.deepEqual(notes.active(), []);
  assert.deepEqual(notes.shown(), [64]);
});

test('releaseAll clears everything once and late key-ups do nothing', () => {
  const { log, notes } = tracker();
  notes.press('a', 60); notes.press('b', 64);
  notes.releaseAll();
  assert.equal(notes.release('a'), false);
  assert.deepEqual(log.filter(([type]) => type === 'off'), [['off', 60], ['off', 64]]);
  assert.deepEqual(notes.shown(), [60, 64]);
  notes.press('a', 62);
  assert.deepEqual(notes.active(), [62]);
});

test('rapid repeats retrigger, and a source cannot hold two notes', () => {
  const { log, notes } = tracker();
  for (let i = 0; i < 3; i++) { notes.press('a', 60); notes.release('a'); }
  assert.equal(log.filter(([type]) => type === 'on').length, 3);
  notes.press('a', 60);
  assert.equal(notes.press('a', 62), false);
  assert.deepEqual(notes.active(), [60]);
  notes.releaseWhere(source => source === 'a');
  assert.deepEqual(notes.active(), []);
});

// 只記錄「有沒有建立、停掉振盪器」的假 Web Audio。
function fakeAudio({ state = 'running' } = {}) {
  const made = [];
  let resolve;
  class Param { value = 0; setValueAtTime() {} linearRampToValueAtTime() {} setTargetAtTime() {} }
  const node = () => ({ connect() {}, disconnect() {}, gain: new Param(), frequency: new Param(), Q: new Param(),
    threshold: new Param(), knee: new Param(), ratio: new Param(), attack: new Param(), release: new Param() });
  class Context {
    state = state; currentTime = 0; destination = {};
    createGain = node; createBiquadFilter = node; createDynamicsCompressor = node;
    createOscillator() {
      const osc = { ...node(), stopped: false, start() {}, stop() { this.stopped = true; } };
      made.push(osc);
      return osc;
    }
    resume() {
      return new Promise(done => { const previous = resolve; resolve = () => { previous?.(); this.state = 'running'; done(); }; });
    }
  }
  return { Context, made, resume: async () => { resolve(); await new Promise(setImmediate); } };
}

test('a note released while audio is still resuming is never played late', async () => {
  const audio = fakeAudio({ state: 'suspended' });
  let sounded = 0, missed = 0;
  const synth = createSynth(audio.Context, { onSound: () => sounded++, onMissed: () => missed++ });
  synth.start(60, 'pointer:1');
  synth.stop(60);
  await audio.resume();
  assert.equal(audio.made.length, 0);
  assert.equal(sounded, 0);
  assert.equal(missed, 1);
});

test('leaving the page drops pending notes; a held note plays once audio resumes', async () => {
  const hidden = fakeAudio({ state: 'suspended' });
  const gone = createSynth(hidden.Context);
  gone.start(60, 'key:KeyA');
  gone.silence();
  await hidden.resume();
  assert.equal(hidden.made.length, 0);

  const audio = fakeAudio({ state: 'suspended' });
  let sounded = 0;
  const synth = createSynth(audio.Context, { onSound: () => sounded++ });
  synth.start(60, 'key:KeyA');
  await audio.resume();
  assert.equal(sounded, 1);
  assert.ok(audio.made.length > 0);
});

test('releasing a re-struck note never stops the new voice early', () => {
  const audio = fakeAudio();
  const synth = createSynth(audio.Context);
  synth.start(60, 'a'); synth.stop(60);
  const first = audio.made.length;
  synth.start(60, 'a');
  assert.ok(audio.made.slice(0, first).every(osc => osc.stopped));
  assert.ok(audio.made.slice(first).every(osc => !osc.stopped));
  synth.silence();
  assert.ok(audio.made.every(osc => osc.stopped));
});

test('missing Web Audio reports an error and does not throw', async () => {
  let errors = 0;
  const synth = createSynth(undefined, { onError: () => errors++ });
  synth.start(60, 'a');
  synth.stop(60);
  await new Promise(setImmediate);
  assert.equal(errors, 1);
  await assert.rejects(synth.unlock());
});

test('page metadata, structured data and static content are complete', () => {
  assert.match(html, /<title>免費虛擬鋼琴｜線上彈琴、認識鋼琴鍵盤音名｜聽聽音樂<\/title>/);
  assert.match(html, /<meta name="description" content="用手機或電腦鍵盤直接彈鋼琴，從中央 Do 認識音名、黑白鍵與八度。免費使用，免下載、免註冊。">/);
  assert.match(html, /<h1 id="title">虛擬鋼琴<\/h1>/);
  const url = 'https://tingyumusic.com/tools/virtual-piano/';
  assert.ok(html.includes(`<link rel="canonical" href="${url}">`));
  assert.ok(html.includes(`<meta property="og:url" content="${url}">`));
  for (const property of ['type', 'locale', 'title', 'description', 'image']) {
    assert.match(html, new RegExp(`<meta property="og:${property}" content="[^"]+">`));
  }
  assert.doesNotMatch(html, /noindex|metronome\.js/);
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
  const [app, crumbs] = schema['@graph'];
  assert.equal(app['@type'], 'WebApplication');
  assert.deepEqual(app.offers, { '@type': 'Offer', price: 0, priceCurrency: 'TWD' });
  assert.equal(crumbs['@type'], 'BreadcrumbList');
  assert.equal(crumbs.itemListElement.at(-1).item, url);
  assert.match(html, /<noscript>/);
  assert.match(html, /<details><summary>/);
  assert.match(html, /src="\/assets\/ga-config\.js"/);
});

test('the page is ordered: title, readout, keys, octave, volume, practice, reading', () => {
  const marks = ['id="title"', 'id="readout"', 'id="keyboard"', 'id="octave-down"', 'id="volume"', 'id="practice-title"', 'id="more-title"'];
  const positions = marks.map(mark => html.indexOf(mark));
  assert.ok(positions.every(p => p > 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
});

test('the piano is linked from the sitemap and the sheet-music article', () => {
  assert.match(read('sitemap.xml'), /<loc>https:\/\/tingyumusic.com\/tools\/virtual-piano\/<\/loc><lastmod>2026-12-26<\/lastmod>/);
  assert.match(read('blog/reading-sheet-music-start.html'), /href="\.\.\/tools\/virtual-piano\/">虛擬鋼琴<\/a>/);
});

test('analytics only reports the input type and the course click, on the live site', () => {
  const script = read('assets/virtual-piano.js');
  const calls = [...script.matchAll(/(?<!function )\btrack\('([^']+)'(, \{[^}]*\})?/g)];
  assert.deepEqual(calls.map(call => call[1]), ['virtual_piano_start', 'virtual_piano_course_click']);
  assert.match(calls[0][2], /^, \{ input_type: [^,]+ \}$/);
  assert.equal(calls[1][2], undefined);
  assert.match(script, /hostname === 'tingyumusic\.com'/);
});
