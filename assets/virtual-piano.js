// 虛擬鋼琴。分三層：
//   1. 純邏輯（音名／音域／快捷鍵／按鍵狀態機）—— 不碰 DOM，Node 測試直接 import
//   2. 聲音（Web Audio 合成）
//   3. 畫面（DOM 事件與渲染），只在瀏覽器啟動
// 全部以 MIDI 半音編號為唯一資料來源：C4 = 60、A4 = 69、C5 = 72。

/* ───── 1. 純邏輯 ───── */

export const MIDDLE_C = 60;
export const LOWEST = 48;   // C3
export const HIGHEST = 96;  // C7
export const WIDE_MIN_WIDTH = 640; // 容器寬度達此值才放 25 鍵，白鍵約 42px 以上

const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const SOLFEGE = { 0: 'Do', 2: 'Re', 4: 'Mi', 5: 'Fa', 7: 'Sol', 9: 'La', 11: 'Si' };

export const frequency = midi => 440 * 2 ** ((midi - 69) / 12);

export function describeNote(midi) {
  const step = midi % 12;
  const octave = Math.floor(midi / 12) - 1;
  const black = SHARPS[step].length > 1;
  return {
    midi,
    black,
    octave,
    letter: SHARPS[step],
    flatLetter: FLATS[step],
    name: black ? `${SHARPS[step]}${octave} / ${FLATS[step]}${octave}` : `${SHARPS[step]}${octave}`,
    solfege: SOLFEGE[step] || ''
  };
}

// 音名顯示區：白鍵「C4／Do」，黑鍵「C♯4 / D♭4」。
export function readoutText(midi) {
  const note = describeNote(midi);
  return note.black ? note.name : `${note.name}／${note.solfege}`;
}

export function ariaLabel(midi) {
  const note = describeNote(midi);
  if (note.black) return `黑鍵 ${note.name}`;
  return `${midi === MIDDLE_C ? '中央 Do，' : ''}白鍵 ${note.name}，${note.solfege}`;
}

// 鍵面文字，一個陣列元素一行。mode: 'letter' | 'solfege' | 'hidden'
export function faceLines(midi, mode) {
  const note = describeNote(midi);
  if (midi === MIDDLE_C) return mode === 'letter' ? ['中央', 'Do', 'C4'] : ['中央', 'Do'];
  if (mode === 'hidden') return [];
  if (mode === 'solfege') return note.black ? [] : [note.solfege];
  return note.black ? [note.letter, note.flatLetter] : [note.name];
}

export const spanFor = wide => (wide ? 24 : 12);

export function clampStart(start, wide) {
  return Math.min(HIGHEST - spanFor(wide), Math.max(LOWEST, start));
}

export function canShift(start, direction, wide) {
  return clampStart(start + 12 * direction, wide) !== start;
}

// 回傳目前音域的琴鍵（由低到高），left / width 是相對琴鍵區寬度的百分比。
export function buildKeys(start, wide) {
  const notes = Array.from({ length: spanFor(wide) + 1 }, (_, i) => start + i);
  const whiteWidth = 100 / notes.filter(midi => !describeNote(midi).black).length;
  const blackWidth = whiteWidth * 0.66;
  let whites = 0;
  return notes.map(midi => {
    if (describeNote(midi).black) {
      return { midi, black: true, left: whites * whiteWidth - blackWidth / 2, width: blackWidth };
    }
    return { midi, black: false, left: whites++ * whiteWidth, width: whiteWidth };
  });
}

// 以實體按鍵位置（KeyboardEvent.code）對應，相對目前最低的 C。
export const SHORTCUTS = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6,
  KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12
};

export function shortcutNote(code, start) {
  return Object.hasOwn(SHORTCUTS, code) ? start + SHORTCUTS[code] : null;
}

export function shortcutLetter(midi, start) {
  const code = Object.keys(SHORTCUTS).find(key => SHORTCUTS[key] === midi - start);
  return code ? code.slice(3) : '';
}

const NON_TEXT_INPUTS = ['range', 'button', 'checkbox', 'radio', 'submit', 'reset'];

export function ignoresShortcut(event) {
  if (event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return true;
  const target = event.target || {};
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  return target.tagName === 'INPUT' && !NON_TEXT_INPUTS.includes(target.type);
}

// 多來源狀態機：「輸入來源 → 音符」與「音符 → 仍按住它的來源」。
// 最後一個來源放開，那個音才停。shown() 是音名區要顯示的音：
// 有音按著時就是那些音；全部放開後保留最後一次的內容。
export function createNoteTracker({ onStart = () => {}, onStop = () => {} } = {}) {
  const sourceNote = new Map();
  const noteSources = new Map();
  let shown = [];
  const active = () => [...noteSources.keys()].sort((a, b) => a - b);
  const remember = () => { if (noteSources.size) shown = active(); };

  function release(source) {
    if (!sourceNote.has(source)) return false;
    const midi = sourceNote.get(source);
    sourceNote.delete(source);
    const holders = noteSources.get(midi);
    holders.delete(source);
    if (!holders.size) {
      noteSources.delete(midi);
      onStop(midi);
    }
    remember();
    return true;
  }

  return {
    press(source, midi) {
      if (sourceNote.has(source)) return false;
      sourceNote.set(source, midi);
      const holders = noteSources.get(midi);
      if (holders) {
        holders.add(source);
      } else {
        noteSources.set(midi, new Set([source]));
        onStart(midi, source);
      }
      remember();
      return true;
    },
    release,
    releaseAll() {
      const held = active();
      sourceNote.clear();
      noteSources.clear();
      held.forEach(midi => onStop(midi));
    },
    releaseWhere(match) {
      [...sourceNote.keys()].filter(match).forEach(release);
    },
    isHeld: midi => noteSources.has(midi),
    active,
    shown: () => [...shown]
  };
}

/* ───── 2. 聲音 ───── */

// 基頻＋三個泛音（越高衰減越快）＋會慢慢收暗的低通濾波，最後過壓縮器避免多音破音。
export function createSynth(AudioContextClass, { onSound = () => {}, onMissed = () => {}, onError = () => {} } = {}) {
  let ctx = null;
  let master = null;
  let level = 0.6;
  const voices = new Map();   // 正在發聲的音
  const pending = new Map();  // 等 AudioContext 恢復中的音

  function ensureContext() {
    if (ctx && ctx.state !== 'closed') return;
    ctx = new AudioContextClass();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;
    master = ctx.createGain();
    master.gain.value = level;
    master.connect(compressor);
    compressor.connect(ctx.destination);
  }

  function makeVoice(midi) {
    const now = ctx.currentTime;
    const f = frequency(midi);
    const decay = 1.6 * 2 ** (-(midi - MIDDLE_C) / 24);

    const gate = ctx.createGain();   // 只管放開時的短尾音
    gate.connect(master);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.4;
    filter.frequency.setValueAtTime(Math.min(f * 9, 9000), now);
    filter.frequency.setTargetAtTime(Math.min(f * 2.5, 5000), now, 0.35);
    filter.connect(gate);

    const nodes = [gate, filter];
    const oscillators = [[1, 0.2, 1], [2, 0.085, 0.6], [3, 0.038, 0.4], [4, 0.018, 0.25]].map(([n, peak, speed]) => {
      const osc = ctx.createOscillator();
      const envelope = ctx.createGain();
      osc.type = 'sine';
      // 琴弦的泛音會比整數倍略高一點
      osc.frequency.value = f * n * Math.sqrt(1 + 0.0004 * n * n);
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(peak, now + 0.006);
      envelope.gain.setTargetAtTime(0, now + 0.006, decay * speed);
      osc.connect(envelope);
      envelope.connect(filter);
      osc.start(now);
      nodes.push(osc, envelope);
      return osc;
    });

    let ended = false;
    const dispose = () => {
      if (ended) return;
      ended = true;
      nodes.forEach(node => node.disconnect());
    };
    oscillators[0].onended = dispose;

    return {
      release() {
        const t = ctx.currentTime;
        gate.gain.setValueAtTime(1, t);
        gate.gain.setTargetAtTime(0, t, 0.07);
        oscillators.forEach(osc => osc.stop(t + 0.5));
      },
      kill() {
        oscillators.forEach(osc => osc.stop());
        dispose();
      }
    };
  }

  function sound(midi, source) {
    voices.set(midi, makeVoice(midi));
    onSound(source, level);
  }

  // 一定要在使用者操作的事件裡呼叫。觸控裝置要到手指放開才允許啟動聲音。
  function unlock() {
    if (!AudioContextClass) return Promise.reject(new Error('Web Audio unsupported'));
    try {
      ensureContext();
      return ctx.state === 'running' ? Promise.resolve() : ctx.resume();
    } catch (error) {
      return Promise.reject(error);
    }
  }

  return {
    unlock,
    start(midi, source) {
      const ready = unlock();
      if (ctx && ctx.state === 'running') {
        try { sound(midi, source); } catch (error) { onError(error); }
        return;
      }
      const token = { released: false };
      pending.set(midi, token);
      ready.then(() => {
        // 恢復期間已經放手或離頁，就不補播。
        if (pending.get(midi) !== token) {
          if (token.released && !voices.size) onMissed();
          return;
        }
        pending.delete(midi);
        sound(midi, source);
      }).catch(error => {
        if (pending.get(midi) === token) pending.delete(midi);
        onError(error);
      });
    },
    stop(midi) {
      const token = pending.get(midi);
      if (token) {
        token.released = true;
        pending.delete(midi);
      }
      const voice = voices.get(midi);
      if (!voice) return;
      voices.delete(midi);
      voice.release();
    },
    // 切分頁、離頁：不留尾音，也不留任何等待中的音。
    silence() {
      pending.clear();
      voices.forEach(voice => voice.kill());
      voices.clear();
    },
    setVolume(value) {
      level = value;
      if (master) master.gain.setTargetAtTime(value, ctx.currentTime, 0.01);
    }
  };
}

/* ───── 3. 畫面 ───── */

function initPiano() {
  const $ = id => document.getElementById(id);
  const keyboard = $('keyboard');
  if (!keyboard) return;

  let preferredStart = MIDDLE_C;
  let start = MIDDLE_C;
  let wide = keyboard.clientWidth >= WIDE_MIN_WIDTH;
  let mode = 'letter';
  let shortcutsOn = true;
  let lastVolume = 60;
  let startTracked = false;
  let lastPointerAt = -Infinity;

  function track(name, params = {}) {
    if (window.location.hostname === 'tingyumusic.com' && typeof window.gtag === 'function') {
      window.gtag('event', name, params);
    }
  }

  function notice(text, retry = false) {
    $('notice').textContent = text;
    $('retry').hidden = !retry;
  }

  const synth = createSynth(window.AudioContext || window.webkitAudioContext, {
    onSound(source, level) {
      notice('');
      if (startTracked || level === 0) return;
      startTracked = true;
      // 只回報輸入方式，不記錄彈了哪個音。
      track('virtual_piano_start', { input_type: source.startsWith('pointer:') ? 'pointer' : 'keyboard' });
    },
    onMissed() { notice('聲音準備好了，再按一次琴鍵就能聽到。'); },
    onError() { notice('目前無法播放聲音，仍然可以看著琴鍵找音。', true); }
  });

  const tracker = createNoteTracker({
    onStart: (midi, source) => synth.start(midi, source),
    onStop: midi => synth.stop(midi)
  });

  function paint() {
    for (const key of keyboard.children) {
      key.classList.toggle('is-down', tracker.isHeld(Number(key.dataset.midi)));
    }
    const notes = tracker.shown();
    if (!notes.length) return;
    const readout = $('readout');
    const text = notes.map(readoutText).join('|');
    if (readout.dataset.notes !== text) {
      readout.dataset.notes = text;
      readout.replaceChildren(...notes.map(midi => {
        const item = document.createElement('span');
        item.textContent = readoutText(midi);
        return item;
      }));
    }
  }

  const press = (source, midi) => { tracker.press(source, midi); paint(); };
  const release = source => { if (tracker.release(source)) paint(); };
  const releaseAll = () => { tracker.releaseAll(); paint(); };

  function labelKeys() {
    for (const key of keyboard.children) {
      const midi = Number(key.dataset.midi);
      const parts = faceLines(midi, mode).map(line => {
        const span = document.createElement('span');
        span.textContent = line;
        return span;
      });
      const letter = shortcutsOn && mode !== 'hidden' ? shortcutLetter(midi, start) : '';
      if (letter) {
        const kbd = document.createElement('kbd');
        kbd.textContent = letter;
        kbd.setAttribute('aria-hidden', 'true');
        parts.unshift(kbd);
      }
      key.replaceChildren(...parts);
    }
  }

  function render() {
    releaseAll();
    start = clampStart(preferredStart, wide);
    const focused = keyboard.contains(document.activeElement) ? document.activeElement.dataset.midi : null;
    keyboard.replaceChildren(...buildKeys(start, wide).map(({ midi, black, left, width }) => {
      const key = document.createElement('button');
      key.type = 'button';
      key.className = `key ${black ? 'black' : 'white'}${midi === MIDDLE_C ? ' middle-c' : ''}`;
      key.dataset.midi = midi;
      key.style.left = left + '%';
      key.style.width = width + '%';
      key.setAttribute('aria-label', ariaLabel(midi));
      return key;
    }));
    labelKeys();
    if (focused) keyboard.querySelector(`[data-midi="${focused}"]`)?.focus({ preventScroll: true });
    $('range').textContent = `${describeNote(start).name}–${describeNote(start + spanFor(wide)).name}`;
    $('octave-down').disabled = !canShift(start, -1, wide);
    $('octave-up').disabled = !canShift(start, 1, wide);
  }

  function setRange(next) {
    preferredStart = clampStart(next, wide);
    render();
  }

  /* 指標（滑鼠與多指觸控） */
  keyboard.addEventListener('pointerdown', event => {
    const key = event.target.closest('.key');
    if (!key || event.button !== 0) return;
    event.preventDefault();
    lastPointerAt = event.timeStamp;
    try { key.setPointerCapture(event.pointerId); } catch {}
    press(`pointer:${event.pointerId}`, Number(key.dataset.midi));
  });
  const endPointer = event => {
    lastPointerAt = event.timeStamp;
    release(`pointer:${event.pointerId}`);
  };
  window.addEventListener('pointerup', event => {
    // 觸控要到放開手指才算使用者操作，這裡順便把聲音打開。
    if (keyboard.contains(event.target)) synth.unlock().catch(() => {});
    endPointer(event);
  });
  window.addEventListener('pointercancel', endPointer);
  keyboard.addEventListener('lostpointercapture', endPointer);
  keyboard.addEventListener('contextmenu', event => event.preventDefault());

  /* 輔助科技直接觸發 click（沒有按住的概念），給一個短音。 */
  keyboard.addEventListener('click', event => {
    const key = event.target.closest('.key');
    if (!key || event.detail !== 0 || event.timeStamp - lastPointerAt < 700) return;
    const source = `tap:${key.dataset.midi}`;
    press(source, Number(key.dataset.midi));
    setTimeout(() => release(source), 500);
  });

  /* 實體鍵盤 */
  document.addEventListener('keydown', event => {
    const key = event.target.closest?.('.key');
    if (key && (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space')) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault(); // 擋掉按鈕自己的 click，避免一次操作發兩次聲
      if (!event.repeat && !event.isComposing) press(`key:${event.code}`, Number(key.dataset.midi));
      return;
    }
    if (!shortcutsOn || ignoresShortcut(event)) return;
    const midi = shortcutNote(event.code, start);
    if (midi === null) return;
    event.preventDefault();
    press(`key:${event.code}`, midi);
  });
  document.addEventListener('keyup', event => {
    if (event.code === 'Space' && event.target.closest?.('.key')) event.preventDefault();
    release(`key:${event.code}`);
    // macOS 按著 Command 時不會送出字母的 keyup，放開 Command 時一併收音。
    if (event.key === 'Meta') {
      tracker.releaseWhere(source => source.startsWith('key:'));
      paint();
    }
  });

  /* 離開畫面就全部收掉 */
  const leave = () => { releaseAll(); synth.silence(); };
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });

  /* 音域與標示 */
  const unlockQuietly = () => synth.unlock().catch(() => {});
  $('octave-down').addEventListener('click', () => { unlockQuietly(); setRange(start - 12); });
  $('octave-up').addEventListener('click', () => { unlockQuietly(); setRange(start + 12); });
  $('octave-reset').addEventListener('click', () => { unlockQuietly(); setRange(MIDDLE_C); });
  for (const button of $('labels').children) {
    button.addEventListener('click', () => {
      unlockQuietly();
      mode = button.dataset.mode;
      for (const other of $('labels').children) other.setAttribute('aria-pressed', String(other === button));
      labelKeys();
    });
  }
  $('shortcuts').addEventListener('click', () => {
    shortcutsOn = !shortcutsOn;
    $('shortcuts').setAttribute('aria-checked', String(shortcutsOn));
    tracker.releaseWhere(source => source.startsWith('key:'));
    paint();
    labelKeys();
  });

  /* 音量 */
  function setVolume(value) {
    const slider = $('volume');
    slider.value = value;
    slider.style.setProperty('--fill', value + '%');
    if (value > 0) lastVolume = value;
    $('mute').setAttribute('aria-pressed', String(value === 0));
    $('mute-text').textContent = value === 0 ? '取消靜音' : '靜音';
    synth.setVolume(value / 100);
  }
  $('volume').addEventListener('input', event => setVolume(Number(event.target.value)));
  $('mute').addEventListener('click', () => {
    unlockQuietly();
    setVolume(Number($('volume').value) ? 0 : lastVolume);
  });
  $('retry').addEventListener('click', () => {
    synth.unlock().then(() => notice('聲音可以用了，按琴鍵試試。'))
      .catch(() => notice('還是無法播放，請換用 Safari 或 Chrome 開啟本頁。', true));
  });

  $('course-link').addEventListener('click', () => track('virtual_piano_course_click'));

  setVolume(60);
  render();
  if (!(window.AudioContext || window.webkitAudioContext)) {
    notice('這個瀏覽器不支援網頁聲音，仍然可以看著琴鍵找音。', true);
  }

  new ResizeObserver(() => {
    const next = keyboard.clientWidth >= WIDE_MIN_WIDTH;
    if (next === wide || !keyboard.clientWidth) return;
    wide = next;
    render();
  }).observe(keyboard);
}

if (typeof document !== 'undefined') initPiano();
