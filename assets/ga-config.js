window.dataLayer = window.dataLayer || [];
function gtag(){window.dataLayer.push(arguments);}
(function(){
  var KEY = 'tt_internal';
  var internal = false;
  try {
    var params = new URLSearchParams(window.location.search);
    if (params.get('internal') === '1') localStorage.setItem(KEY, '1');
    else if (params.get('internal') === '0') localStorage.removeItem(KEY);
    internal = localStorage.getItem(KEY) === '1';
  } catch (e) {}
  if (window.location.hostname !== 'tingyumusic.com') return;
  var script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=G-JE1G1W4X4V';
  document.head.appendChild(script);
  gtag('js', new Date());
  var config = {};
  if (internal) config.traffic_type = 'internal';
  // 文章裡的浮動抽屜用 iframe 載入節拍器，那不算一次瀏覽；工具本身的事件照送。
  if (/^\/tools\/metronome\/(index\.html)?$/.test(window.location.pathname)
      && new URLSearchParams(window.location.search).get('embed') === '1') config.send_page_view = false;
  gtag('config', 'G-JE1G1W4X4V', config);
})();
