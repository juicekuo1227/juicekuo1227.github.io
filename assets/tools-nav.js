// 「實用小工具」下拉：桌機支援滑鼠移入、鍵盤聚焦與點擊；手機漢堡選單內只用點擊展開。
(() => {
  const root = document.querySelector('.nav-tools');
  if (!root) return;
  const toggle = root.querySelector('.nav-tools-toggle');
  const mobile = window.matchMedia('(max-width:860px)');
  let hover = false, focus = false, pinned = false, dismissed = false;

  const render = () => {
    const open = !dismissed && (pinned || (!mobile.matches && (hover || focus)));
    root.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  const reset = () => { hover = focus = pinned = dismissed = false; render(); };

  root.classList.add('js');
  root.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'mouse') return;
    hover = true; dismissed = false; render();
  });
  root.addEventListener('pointerleave', e => {
    if (e.pointerType !== 'mouse') return;
    hover = false; render();
  });
  root.addEventListener('focusin', e => {
    // 只有鍵盤聚焦才自動展開；觸控或滑鼠點擊交給 click 處理。
    focus = e.target.matches(':focus-visible'); render();
  });
  root.addEventListener('focusout', e => {
    if (root.contains(e.relatedTarget)) return;
    focus = false; dismissed = false;
    if (e.relatedTarget) pinned = false;
    render();
  });
  toggle.addEventListener('click', () => {
    pinned = !pinned; dismissed = !pinned; render();
  });
  document.addEventListener('pointerdown', e => {
    if (!root.contains(e.target)) reset();
  });
  const onEscape = e => {
    if (e.key !== 'Escape' || !root.classList.contains('open')) return;
    e.stopPropagation();
    if (root.contains(document.activeElement)) toggle.focus();
    pinned = false; dismissed = true; render();
  };
  root.addEventListener('keydown', onEscape);
  document.addEventListener('keydown', onEscape);
  // 收合漢堡選單、跨斷點或從上一頁返回時，不保留展開狀態。
  document.querySelector('.menu-btn')?.addEventListener('click', reset);
  root.querySelectorAll('a').forEach(a => a.addEventListener('click', reset));
  mobile.addEventListener('change', reset);
  window.addEventListener('pageshow', reset);
})();
