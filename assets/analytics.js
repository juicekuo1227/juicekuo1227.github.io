(function(){
'use strict';

// 嵌在文章抽屜裡的節拍器：捲動、點擊都算在外層文章頁，這裡不重複追蹤。
var loc = window.location || {};
if (String(loc.pathname).indexOf('/tools/metronome/') === 0 && /[?&]embed=1(&|$)/.test(loc.search)) return;

function send(name, params){
  if (typeof window.gtag === 'function') window.gtag('event', name, params);
}

function pageContext(){
  var path = '/';
  if (window.location && typeof window.location.pathname === 'string' && window.location.pathname) {
    path = window.location.pathname;
  } else if (!document.documentElement.hasAttribute('data-home-analytics')) {
    path = '/blog/';
  }
  var isBlog = path.indexOf('/blog') !== -1;
  var isTools = path.indexOf('/tools/') === 0;
  var slug = '';
  if (isBlog) {
    var parts = path.split('/').filter(Boolean);
    var last = parts.length ? parts[parts.length - 1] : 'index';
    slug = (last === 'blog' ? 'index' : last).replace(/\.html$/, '') || 'index';
  }
  return { page_type: isBlog ? 'blog' : isTools ? 'tools' : 'home', page_path: path, from_slug: slug };
}

var home = document.documentElement.hasAttribute('data-home-analytics');
var leadSource = '';

document.addEventListener('click', function(e){
  var a = e.target.closest && e.target.closest('a');
  if (!a) return;

  var source = a.getAttribute('data-lead-source');
  if (source) leadSource = source;

  var situation = a.getAttribute('data-situation');
  if (situation) {
    var target = a.getAttribute('data-situation-target') || '';
    send('select_situation', { situation: situation, target: target });
    if (target === 'contact') leadSource = source || 'mid1';
  }

  var href = a.getAttribute('href') || '';
  var inFooter = !!a.closest('footer');
  var ctx = pageContext();
  var tools = ctx.page_type === 'tools';
  var footerLocation = tools ? 'tools_footer' : 'footer';

  var tool = a.getAttribute('data-tool');
  if (tool) send('tool_card_click', { tool_name: tool, page_type: ctx.page_type, page_path: ctx.page_path });

  // 工具頁的「與我聯絡」只是走到首頁聯絡區，另記一個事件，不混進 contact_click。
  if (tools && href === '/#contact') {
    send('contact_nav_click', { link_location: 'tools_nav', page_type: ctx.page_type, page_path: ctx.page_path });
  }

  if (href.indexOf('line.me') > -1) {
    var params = {
      method: 'line',
      link_location: inFooter ? footerLocation : (leadSource || (ctx.page_type === 'blog' ? 'blog' : tools ? 'tools' : 'contact')),
      page_type: ctx.page_type,
      page_path: ctx.page_path
    };
    if (ctx.from_slug) params.from_slug = ctx.from_slug;
    send('generate_lead', params);
  } else if (href.indexOf('instagram.com') > -1) {
    send('contact_click', {
      method: 'instagram',
      link_location: inFooter ? footerLocation : (tools ? 'tools' : 'contact'),
      page_type: ctx.page_type,
      page_path: ctx.page_path
    });
  }
});

if (home) {
  document.querySelectorAll('.faq-item').forEach(function(item){
    item.addEventListener('toggle', function(){
      if (!item.open) return;
      leadSource = 'faq';
      var question = item.querySelector('.qt');
      send('faq_open', { question: question ? question.textContent : '' });
    });
  });
}

if (pageContext().page_type === 'tools') {
  document.querySelectorAll('main details').forEach(function(item){
    // 預設展開的那一題，載入時瀏覽器也會發 toggle，不能算使用者展開。
    var wasOpen = item.open;
    item.addEventListener('toggle', function(){
      var opened = item.open && !wasOpen;
      wasOpen = item.open;
      if (!opened) return;
      var question = item.querySelector('summary');
      send('faq_open', { question: question ? question.textContent : '' });
    });
  });
}

(function(){
  var thresholds = [25, 50, 75, 100];
  var sent = new Set();
  var ticking = false;

  function measure(){
    ticking = false;
    var height = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    if (!height) return;
    var percent = (window.scrollY + window.innerHeight) / height * 100;
    thresholds.forEach(function(threshold){
      if (percent >= threshold && !sent.has(threshold)) {
        sent.add(threshold);
        send('scroll_depth', { percent_scrolled: threshold });
      }
    });
  }

  function requestMeasure(){
    if (ticking) return;
    ticking = true;
    (window.requestAnimationFrame || function(callback){ setTimeout(callback, 0); })(measure);
  }

  window.addEventListener('scroll', requestMeasure, { passive: true });
  window.addEventListener('resize', requestMeasure);
  requestMeasure();
})();
})();
