/* 節拍器文章的互動小工具。純原生 JS，前半段是可單獨測試的計算，後半段才碰 DOM 與聲音。 */
(function () {
'use strict';

/* ---------- 純計算 ---------- */

/* 點擊時間與最近拍點的差距（秒）。負值代表搶在拍點前。 */
function beatOffset(tap, firstBeat, interval) {
  const x = tap - firstBeat;
  return x - Math.round(x / interval) * interval;
}

/* offsets：每一下相對拍點的秒數。未滿 4 下回傳 null，只看最近 8 下。 */
function judgeClaps(offsets) {
  if (offsets.length < 4) return null;
  const recent = offsets.slice(-8);
  const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
  const spread = Math.sqrt(recent.reduce((a, b) => a + (b - mean) ** 2, 0) / recent.length);
  if (spread > 0.11) return { type: 'uneven', text: '有時早、有時晚。先不拍，聽兩拍再加入就好。' };
  if (mean < -0.06) return { type: 'early', text: '稍微快了一點點，試著等拍點落下再拍。' };
  // 喇叭與觸控本身有延遲，偏晚的容許範圍放寬一些。
  if (mean > 0.09) return { type: 'late', text: '稍微慢了一點點，先聽兩拍再跟著拍。' };
  return { type: 'steady', text: '很穩！節奏抓得剛剛好。' };
}

/* times：4 次點擊的毫秒時間。停頓太久或連點回傳 valid:false。 */
function tempoResult(times, target) {
  const beat = 60000 / target;
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  if (times.length < 4 || gaps.some(g => g > beat * 1.8 || g < beat * 0.45)) return { valid: false };
  const actual = Math.round(60000 * gaps.length / (times[times.length - 1] - times[0]));
  const diff = actual - target;
  let type = 'steady', text = '誤差在 ±2 BPM 內，節奏超穩！';
  if (diff > 2) {
    type = 'fast';
    text = `比原速快了 +${diff} BPM` + (diff >= 5 ? '，屬於容易搶拍型。' : '，有一點點往前衝。');
  } else if (diff < -2) {
    type = 'slow';
    text = `比原速慢了 ${-diff} BPM` + (diff <= -5 ? '，安靜的拍子裡容易拖。' : '，稍微鬆了一點。');
  }
  return { valid: true, actual, diff, type, text };
}

const nextTempo = bpm => bpm + 4;

/* 第 index 拍（從 0 起）落在哪一輪、哪一階段、階段內第幾拍。 */
function longTonePosition(index, beats) {
  return {
    round: Math.floor(index / (beats * 3)),
    phase: Math.floor(index / beats) % 3, // 0 聽拍、1 吹奏、2 休息
    beat: index % beats
  };
}

/* 只攔一般左鍵點擊；按著修飾鍵或中鍵，照瀏覽器預設另開分頁。 */
function opensDrawer(e, href) {
  return href === '../tools/metronome/' && e.button === 0 && !e.defaultPrevented
    && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}

/* 抽屜是從哪種連結打開的。 */
function drawerTrigger(link) {
  if (link.closest('[data-metro-widget]')) return 'widget_link';
  return link.classList.contains('btn') ? 'cta_button' : 'inline_link';
}

const logic = { beatOffset, judgeClaps, tempoResult, nextTempo, longTonePosition, opensDrawer, drawerTrigger };
if (typeof module === 'object' && module.exports) module.exports = logic;
if (typeof document === 'undefined') return;

/* ---------- 追蹤 ---------- */

const tracked = new Set();

/* 每次載頁、同一種互動只送一次。參數只放固定的分類字串，不放速度、點擊時間或按鍵。 */
function trackOnce(name, params = {}) {
  const key = name + (params.widget_type || '');
  if (tracked.has(key) || typeof window.gtag !== 'function') return;
  tracked.add(key);
  window.gtag('event', name, params);
}
const widgetStart = type => trackOnce('blog_widget_start', { widget_type: type });
const widgetComplete = type => trackOnce('blog_widget_complete', { widget_type: type });

/* ---------- 聲音 ---------- */

const TONES = [['classic', '電子嗶聲'], ['wood', '木魚・清脆'], ['drum', '低鼓・厚實'], ['clap', '拍手・短促'], ['bell', '鈴聲・明亮']];
const LINK = '../tools/metronome/';

/* 合成方式與 assets/metronome.js 相同，聽起來才會和完整版一致。 */
function makeClick(kind, level, rate) {
  const data = new Float32Array(Math.ceil(rate * .18));
  const pitch = [1, 1.13, 1.29][level];
  const peak = [.5, .63, .81][level];
  const tau = 2 * Math.PI;
  let seed = 85731, high = 0, low = 0, max = 0;
  for (let j = 0; j < data.length; j++) {
    const t = j / rate, phase = t * tau * pitch;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    high += .55 * (noise - high);
    low += .13 * (noise - low);
    const strike = (high - low) * Math.exp(-t * 380);
    let x;
    switch (kind) {
      case 'wood':
        x = (Math.sin(468 * phase) + .46 * Math.sin(1088 * phase)) * Math.exp(-t * 59)
          + .34 * Math.sin(1930 * phase) * Math.exp(-t * 153) + .73 * strike;
        break;
      case 'drum':
        x = (Math.sin(165 * phase + 10 * (1 - Math.exp(-t * 110))) + .3 * Math.sin(334 * phase)) * Math.exp(-t * 29)
          + .46 * Math.sin(744 * phase) * Math.exp(-t * 99) + .85 * strike;
        break;
      case 'clap':
        x = (high - low) * (.9 * Math.exp(-t * 45)
          + (t > .008 ? .7 * Math.exp(-(t - .008) * 72) : 0) + (t > .017 ? .82 * Math.exp(-(t - .017) * 55) : 0))
          + .13 * Math.sin(590 * phase) * Math.exp(-t * 52);
        break;
      case 'bell':
        x = (Math.sin(1850 * phase) + .38 * Math.sin(2810 * phase) + .17 * Math.sin(4020 * phase)) * Math.exp(-t * 32);
        break;
      default:
        x = Math.sin(tau * t * [850, 1190, 1520][level]) * Math.exp(-Math.max(0, t - .001) * 212);
    }
    data[j] = x * Math.min(1, t / .0008, (data.length - 1 - j) / (.005 * rate));
    max = Math.max(max, Math.abs(data[j]));
  }
  const gain = (kind === 'classic' ? [.34, .49, .65][level] : peak) / max;
  for (let j = 0; j < data.length; j++) data[j] *= gain;
  return data;
}

let ctx = null;
let current = null; // 同一頁一次只有一個元件在跑
const samples = new Map();

function stopCurrent() {
  if (!current) return;
  const run = current;
  current = null;
  clearInterval(run.timer);
  cancelAnimationFrame(run.frame);
  if (run.master) run.master.disconnect();
  run.onStop();
}

function click(run, time, accent, tone) {
  const level = accent ? 2 : 0, key = tone + level;
  if (!samples.has(key)) {
    const data = makeClick(tone, level, ctx.sampleRate);
    const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buffer.getChannelData(0).set(data);
    samples.set(key, buffer);
  }
  const src = ctx.createBufferSource();
  src.buffer = samples.get(key);
  src.connect(run.master);
  src.start(time);
}

/*
 * 用音訊時鐘提前排程。必須由使用者的點擊直接呼叫。
 * sound(i) 回傳 {accent, tone} 或 null（靜音拍）；onBeat(i) 在該拍發生時更新畫面。
 */
function play({ bpm, total = Infinity, sound, onBeat, onStop, onError }) {
  stopCurrent();
  stopDrawer();
  const run = current = { interval: 60 / bpm, onStop, start: 0 };
  let resumed;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    resumed = Promise.resolve(ctx.resume());
  } catch (err) {
    resumed = Promise.reject(err);
  }
  resumed.then(() => {
    if (current !== run) return;
    run.master = ctx.createGain();
    run.master.gain.value = .75;
    run.master.connect(ctx.destination);
    run.start = ctx.currentTime + .08;
    let index = 0, next = run.start;
    const queue = [];
    const schedule = () => {
      while (index < total && next < ctx.currentTime + .1) {
        const s = sound(index);
        if (s) click(run, next, s.accent, s.tone || 'classic');
        queue.push({ index, time: next });
        index++;
        next += run.interval;
      }
    };
    const draw = () => {
      while (current === run && queue.length && queue[0].time <= ctx.currentTime) onBeat(queue.shift().index, run);
      if (current === run) run.frame = requestAnimationFrame(draw);
    };
    schedule();
    run.timer = setInterval(schedule, 25);
    draw();
  }).catch(() => {
    if (current !== run) return;
    stopCurrent();
    onError();
  });
  return run;
}

document.addEventListener('visibilitychange', () => { if (document.hidden) stopCurrent(); });
window.addEventListener('pagehide', stopCurrent);

/* ---------- 共用畫面 ---------- */

const ERROR = '這個瀏覽器無法播放聲音，請改用 Safari 或 Chrome 直接開啟。';
const $ = (root, sel) => root.querySelector(sel);

const seg = (label, name, options, value, suffix = '') =>
  `<div class="mw-row"><span class="mw-label">${label}</span><div class="mw-seg" role="group" aria-label="${label}" data-seg="${name}">` +
  options.map(o => `<button type="button" data-v="${o}" aria-pressed="${o === value}">${o}${suffix}</button>`).join('') +
  '</div></div>';

function onSeg(root, name, fn) {
  const group = $(root, `[data-seg="${name}"]`);
  group.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.getAttribute('aria-pressed') === 'true') return;
    for (const other of group.children) other.setAttribute('aria-pressed', other === b);
    fn(b.dataset.v);
  });
}

const dots = (n, from = 1) => Array.from({ length: n }, (_, i) => `<i>${i + from}</i>`).join('');
const light = (nodes, at) => nodes.forEach((d, i) => d.classList.toggle('on', i === at));

/* 觸控用 pointerdown（零延遲）；鍵盤 Enter 走 click；空白鍵在收拍期間全頁都有效。 */
function tapPad(button, isLive, onTap, isWaiting = () => false) {
  let spaceUntil = 0;
  button.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary) return;
    e.preventDefault();
    if (isLive()) onTap(e.timeStamp);
  });
  button.addEventListener('click', e => { if (e.detail === 0 && isLive()) onTap(e.timeStamp); });
  const isSpace = e => e.code === 'Space' && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  document.addEventListener('keydown', e => {
    if (!isSpace(e)) return;
    const live = isLive();
    if (live || isWaiting()) spaceUntil = e.timeStamp + 900;
    // 剛拍完的手還在按，別讓它捲動頁面或誤按其他按鈕。
    if (!live && !isWaiting() && e.timeStamp > spaceUntil) return;
    e.preventDefault();
    if (live && !e.repeat) onTap(e.timeStamp);
  });
  document.addEventListener('keyup', e => { if (isSpace(e) && e.timeStamp <= spaceUntil) e.preventDefault(); });
}

/* ---------- 1. 聽拍 → 拍手 ---------- */

function clapWidget(root) {
  let bpm = 60, meter = 4, run = null, offsets = [];
  root.innerHTML = `
    <p class="mw-title">迷你練習：聽拍 → 拍手</p>
    ${seg('速度', 'bpm', [50, 60, 72], bpm)}
    ${seg('拍號', 'meter', ['4/4', '3/4'], '4/4')}
    <div class="mw-dots" aria-hidden="true"></div>
    <button type="button" class="mw-primary" data-play>開始聽拍</button>
    <button type="button" class="mw-pad" data-tap disabled>跟著拍點拍手<small>點一下，或按空白鍵</small></button>
    <p class="mw-feedback" role="status"></p>
    <div class="mw-foot"><button type="button" class="mw-text" data-reset>重設</button><a href="${LINK}">到完整版線上節拍器自由調速 →</a></div>
    <p class="mw-hint">沒有聲音的話，看看手機是不是開了靜音。</p>`;
  const playBtn = $(root, '[data-play]'), pad = $(root, '[data-tap]'), out = $(root, '.mw-feedback');
  const drawDots = () => { $(root, '.mw-dots').innerHTML = dots(meter); $(root, '.mw-dots i').classList.add('accent'); };
  const reset = () => { offsets = []; out.textContent = run ? '聽兩拍，準備好就跟著拍。' : '按「開始聽拍」，先聽再拍。'; };

  function start() {
    widgetStart('beginner_clap');
    run = play({
      bpm,
      sound: i => ({ accent: i % meter === 0 }),
      onBeat: i => light(root.querySelectorAll('.mw-dots i'), i % meter),
      onStop: () => {
        run = null;
        playBtn.textContent = '開始聽拍';
        pad.disabled = true;
        light(root.querySelectorAll('.mw-dots i'), -1);
      },
      onError: () => { out.textContent = ERROR; }
    });
    playBtn.textContent = '停止';
    pad.disabled = false;
    reset();
  }
  const restart = () => { drawDots(); offsets = []; if (run) start(); else reset(); };

  playBtn.addEventListener('click', () => run ? stopCurrent() : start());
  onSeg(root, 'bpm', v => { bpm = +v; restart(); });
  onSeg(root, 'meter', v => { meter = parseInt(v, 10); restart(); });
  $(root, '[data-reset]').addEventListener('click', reset);
  tapPad(pad, () => !!run && !!run.start, stamp => {
    // 換算成「耳朵聽到的」音訊時間。
    const heard = ctx.currentTime - (performance.now() - stamp) / 1000 - (ctx.outputLatency || 0);
    if (heard < run.start - run.interval / 2) return;
    offsets.push(beatOffset(heard, run.start, run.interval));
    pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit');
    const result = judgeClaps(offsets);
    out.textContent = result ? result.text : `拍到 ${offsets.length} 下了，再 ${4 - offsets.length} 下就有回饋。`;
  });
  drawDots();
  reset();
}

/* ---------- 2. 8 拍穩速小測驗 ---------- */

function testWidget(root) {
  let bpm = 60, stage = 'idle', taps = [], timeout;
  root.innerHTML = `
    <p class="mw-title">測測你會不會越拍越快</p>
    <p class="mw-sub">前 4 拍有聲音。後 4 拍安靜下來，換你用同樣的速度接著拍。</p>
    ${seg('速度', 'bpm', [60, 72], bpm, ' BPM')}
    <div class="mw-dots mw-eight" aria-hidden="true">${dots(8)}</div>
    <p class="mw-feedback" role="status"></p>
    <button type="button" class="mw-primary" data-play>開始 8 拍測試</button>
    <button type="button" class="mw-pad" data-tap disabled>換你接力拍 4 下！<small>點一下，或按空白鍵</small></button>
    <div class="mw-result" hidden>
      <div class="mw-compare"><span>目標速度<b data-target></b></span><span>你的速度<b data-actual></b></span></div>
      <p data-verdict></p>
      <button type="button" class="mw-primary" data-again>再測一次</button>
      <a href="${LINK}">打開線上節拍器練一小段 →</a>
    </div>`;
  const playBtn = $(root, '[data-play]'), pad = $(root, '[data-tap]'), out = $(root, '.mw-feedback'), card = $(root, '.mw-result');
  const nodes = root.querySelectorAll('.mw-dots i');
  nodes.forEach((d, i) => d.classList.toggle('silent', i > 3));
  nodes[0].classList.add('accent');

  function reset(message) {
    clearTimeout(timeout);
    stage = 'idle';
    taps = [];
    pad.disabled = true;
    pad.hidden = false;
    card.hidden = true;
    playBtn.hidden = false;
    playBtn.textContent = '開始 8 拍測試';
    nodes.forEach(d => d.classList.remove('on'));
    out.textContent = message || '按下開始，先聽就好。';
  }
  const retry = () => { stopCurrent(); reset('中間停得有點久，或是連點了。再按一次開始，重測看看。'); };
  const waitForTap = beats => { clearTimeout(timeout); timeout = setTimeout(retry, beats * 60000 / bpm); };

  function finish() {
    clearTimeout(timeout);
    const result = tempoResult(taps, bpm);
    if (!result.valid) return retry();
    stage = 'done';
    widgetComplete('tempo_drift_test');
    stopCurrent();
    pad.disabled = true;
    pad.hidden = true;
    playBtn.hidden = true;
    out.textContent = '';
    $(root, '[data-target]').textContent = `${bpm} BPM`;
    $(root, '[data-actual]').textContent = `約 ${result.actual} BPM`;
    $(root, '[data-verdict]').textContent = result.text;
    card.dataset.type = result.type;
    card.hidden = false;
  }

  function start() {
    widgetStart('tempo_drift_test');
    stopCurrent();
    reset();
    stage = 'listen';
    play({
      bpm, total: 5,
      sound: i => i < 4 ? { accent: i === 0 } : null,
      onBeat: i => {
        if (i > 3) return;
        light(nodes, i);
        out.textContent = `先聽 4 拍，記住速度（${[1, 2, 3, 4].slice(0, i + 1).join(' → ')}）`;
        if (i === 3) {
          // 第 4 拍一響就開放，稍早一點點拍第 5 下也算數。
          timeout = setTimeout(() => {
            if (stage !== 'listen') return;
            stage = 'tap';
            pad.disabled = false;
            out.textContent = '換你了！接著拍第 5 到第 8 拍。';
            waitForTap(4);
          }, 60000 / bpm * .35);
        }
      },
      // 被其他元件中斷、切到背景時回到起點。
      onStop: () => { if (stage !== 'done') reset(); },
      onError: () => reset(ERROR)
    });
    playBtn.textContent = '停止';
  }

  playBtn.addEventListener('click', () => {
    if (stage === 'idle') return start();
    stopCurrent();
    reset();
  });
  $(root, '[data-again]').addEventListener('click', start);
  onSeg(root, 'bpm', v => { bpm = +v; stopCurrent(); reset(); });
  tapPad(pad, () => stage === 'tap', stamp => {
    taps.push(stamp);
    nodes.forEach((d, i) => d.classList.toggle('on', i >= 4 && i < 4 + taps.length));
    if (taps.length === 4) finish(); else waitForTap(3);
  }, () => stage === 'listen'); // 聽拍時提早按空白鍵，不要誤觸「停止」。
  reset();
}

/* ---------- 2b. 連續 3 次穩定 ---------- */

function streakWidget(root) {
  let bpm = 60;
  root.innerHTML = `
    <p class="mw-title">連續 3 次穩定打卡</p>
    <div class="mw-stepper"><span class="mw-label">目前穩定速度</span>
      <button type="button" data-step="-4" aria-label="減少 4 BPM">−4</button>
      <output></output>
      <button type="button" data-step="4" aria-label="增加 4 BPM">＋4</button>
    </div>
    <div class="mw-checks">${[1, 2, 3].map(i => `<button type="button" aria-pressed="false">第 ${i} 次</button>`).join('')}</div>
    <p class="mw-feedback" role="status"></p>
    <div class="mw-foot"><button type="button" class="mw-text" data-reset>重設</button></div>`;
  const checks = root.querySelectorAll('.mw-checks button');
  function update() {
    const done = [...checks].filter(c => c.getAttribute('aria-pressed') === 'true').length;
    $(root, 'output').textContent = `${bpm} BPM`;
    $(root, '.mw-feedback').textContent = done === 3 ? `可以試著調高到 ${nextTempo(bpm)} BPM（+4）！` : `穩穩跟上一次，就勾一個。還差 ${3 - done} 次。`;
    root.classList.toggle('complete', done === 3);
  }
  const clear = () => checks.forEach(c => c.setAttribute('aria-pressed', 'false'));
  checks.forEach(c => c.addEventListener('click', () => {
    widgetStart('stability_checklist');
    c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') !== 'true');
    update();
    if (root.classList.contains('complete')) widgetComplete('stability_checklist');
  }));
  root.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => {
    widgetStart('stability_checklist');
    bpm = Math.min(200, Math.max(40, bpm + Number(b.dataset.step)));
    clear();
    update();
  }));
  $(root, '[data-reset]').addEventListener('click', () => { clear(); update(); });
  update();
}

/* ---------- 3. 長音呼吸導引 ---------- */

function longToneWidget(root) {
  let bpm = 60, beats = 4, tone = 'classic', run = null;
  const names = ['聽拍', '吹奏', '休息'];
  root.innerHTML = `
    <p class="mw-title">長音呼吸節拍導引器</p>
    ${seg('速度', 'bpm', [50, 60, 72], bpm)}
    ${seg('吹幾拍', 'beats', [2, 3, 4, 6], beats)}
    <div class="mw-row"><span class="mw-label">音色</span><select aria-label="節拍音色">${TONES.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></div>
    <div class="mw-phases" aria-hidden="true">
      <div class="mw-phase listen"><b>聽拍</b><div class="mw-dots"></div><span></span></div>
      <div class="mw-phase blow"><b>吹奏</b><div class="mw-dots"></div><span>下一個第 1 拍響起時，收音</span></div>
      <div class="mw-phase rest"><b>休息</b><div class="mw-dots"></div><span>笛子放下，自然呼吸</span></div>
    </div>
    <p class="mw-feedback" role="status"></p>
    <button type="button" class="mw-primary" data-play>開始一輪長音</button>
    <p class="mw-hint" data-length></p>
    <div class="mw-foot"><a href="${LINK}">去完整版線上節拍器進階練習 →</a></div>`;
  const playBtn = $(root, '[data-play]'), out = $(root, '.mw-feedback'), rows = root.querySelectorAll('.mw-phase');
  const clear = () => root.querySelectorAll('.mw-phase i').forEach(d => d.classList.remove('on'));
  function draw() {
    rows.forEach(r => { $(r, '.mw-dots').innerHTML = dots(beats); r.classList.remove('active'); });
    $(rows[0], 'span').textContent = `第 ${beats} 拍，吸氣`;
    $(root, '[data-length]').textContent = `一個循環三小段，${bpm} BPM 大約 ${Math.round(beats * 3 * 60 / bpm)} 秒。會自動重複，想停就按停止。`;
  }
  const idle = () => { out.textContent = '選好速度和拍數，按下開始。'; };

  function start() {
    widgetStart('flute_long_tone');
    run = play({
      bpm,
      // 音色在排程當下才讀取，播放中切換立刻生效。
      sound: i => ({ accent: i % beats === 0, tone }),
      onBeat: i => {
        const p = longTonePosition(i, beats);
        clear();
        rows.forEach((r, n) => r.classList.toggle('active', n === p.phase));
        rows[p.phase].querySelectorAll('i')[p.beat].classList.add('on');
        const hint = p.phase === 0 ? (p.beat === beats - 1 ? '自然吸氣' : '先聽，肩膀放鬆')
          : p.phase === 1 ? '穩穩吹' : (p.beat === 0 ? '收音，笛子放下' : '自然呼吸');
        out.textContent = `${names[p.phase]}：${hint}　・　已完成 ${p.round} 輪`;
      },
      onStop: () => {
        run = null;
        playBtn.textContent = '開始一輪長音';
        clear();
        rows.forEach(r => r.classList.remove('active'));
        idle();
      },
      onError: () => { out.textContent = ERROR; }
    });
    playBtn.textContent = '停止';
    out.textContent = '準備…';
  }
  const restart = () => { const playing = !!run; stopCurrent(); draw(); if (playing) start(); };

  playBtn.addEventListener('click', () => run ? stopCurrent() : start());
  onSeg(root, 'bpm', v => { bpm = +v; restart(); });
  onSeg(root, 'beats', v => { beats = +v; restart(); });
  $(root, 'select').addEventListener('change', e => { tone = e.target.value; });
  draw();
  idle();
}

/* ---------- 浮動節拍器抽屜 ---------- */

let drawer = null, opener = null;

function stopDrawer() {
  const frame = drawer && drawer.querySelector('iframe');
  if (frame) frame.contentWindow.postMessage({ type: 'tingyu-metronome-stop' }, location.origin);
}

function buildDrawer() {
  const el = document.createElement('div');
  el.className = 'mm';
  el.hidden = true;
  el.innerHTML = `
    <section class="mm-panel" role="dialog" aria-label="線上節拍器">
      <header class="mm-bar"><strong>線上節拍器</strong>
        <a href="${LINK}" target="_blank" rel="noopener">另開完整版 ↗</a>
        <button type="button" data-mm="collapse">收合</button>
        <button type="button" data-mm="close" aria-label="關閉節拍器">× 關閉</button>
      </header>
      <div class="mm-body"></div>
    </section>
    <button type="button" class="mm-pill" data-mm="expand">🎵 線上節拍器（展開）</button>`;
  el.addEventListener('click', e => {
    // 抽屜裡的「另開完整版」不能再被攔下來。
    e.stopPropagation();
    if (e.target.closest('a')) trackOnce('metronome_drawer_fullpage_click');
    const b = e.target.closest('[data-mm]');
    if (!b) return;
    if (b.dataset.mm === 'close') closeDrawer(); else setCollapsed(b.dataset.mm === 'collapse');
  });
  document.body.appendChild(el);
  return el;
}

function setCollapsed(collapsed) {
  drawer.classList.toggle('collapsed', collapsed);
  document.body.classList.toggle('mm-open', !collapsed);
  $(drawer, collapsed ? '.mm-pill' : '[data-mm="collapse"]').focus({ preventScroll: true });
}

function openDrawer(link) {
  stopCurrent();
  opener = link;
  drawer = drawer || buildDrawer();
  drawer.hidden = false;
  // 第一次打開（或關閉後再開）才載入節拍器。
  if (!drawer.querySelector('iframe')) {
    const frame = document.createElement('iframe');
    frame.src = `${LINK}?embed=1`;
    frame.title = '聽聽音樂線上節拍器';
    $(drawer, '.mm-body').appendChild(frame);
  }
  setCollapsed(false);
}

function closeDrawer() {
  stopDrawer();
  drawer.querySelector('iframe')?.remove();
  drawer.hidden = true;
  document.body.classList.remove('mm-open');
  if (opener) opener.focus({ preventScroll: true });
}

function onEscape() {
  if (!drawer || drawer.hidden) return;
  if (drawer.classList.contains('collapsed')) closeDrawer(); else setCollapsed(true);
}

document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a');
  if (!a || !opensDrawer(e, a.getAttribute('href'))) return;
  e.preventDefault();
  trackOnce('metronome_drawer_open', { trigger_location: drawerTrigger(a) });
  openDrawer(a);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') onEscape(); });
window.addEventListener('message', e => {
  const frame = drawer && drawer.querySelector('iframe');
  if (!frame || e.origin !== location.origin || e.source !== frame.contentWindow) return;
  if (e.data?.type === 'tingyu-metronome-start') stopCurrent();
  if (e.data?.type === 'tingyu-metronome-escape') onEscape();
});

const widgets = { clap: clapWidget, test: testWidget, streak: streakWidget, longtone: longToneWidget };
document.querySelectorAll('[data-metro-widget]').forEach(el => widgets[el.dataset.metroWidget](el));
})();
