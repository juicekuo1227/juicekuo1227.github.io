import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const scriptPath = new URL('../assets/analytics.js', import.meta.url);

function loadAnalytics({ home = true, path, search = '', details = [] } = {}) {
  let source;
  try {
    source = readFileSync(scriptPath, 'utf8');
  } catch {
    assert.fail('assets/analytics.js must exist');
  }

  const events = [];
  const documentListeners = {};
  const windowListeners = {};
  const faqListeners = {};
  const faq = {
    open: false,
    addEventListener(type, handler) { faqListeners[type] = handler; },
    querySelector(selector) {
      return selector === '.qt' ? { textContent: '教室在哪裡？' } : null;
    }
  };
  const document = {
    documentElement: {
      scrollHeight: 400,
      hasAttribute(name) { return home && name === 'data-home-analytics'; }
    },
    body: { scrollHeight: 400 },
    addEventListener(type, handler) { documentListeners[type] = handler; },
    querySelectorAll(selector) {
      if (selector === 'main details') return details;
      return selector === '.faq-item' && home ? [faq] : [];
    }
  };
  const window = {
    document,
    innerHeight: 100,
    scrollY: 0,
    location: { pathname: path ?? (home ? '/' : '/blog/what-age-start-flute.html'), search, hostname: 'localhost' },
    gtag(command, name, params) { events.push({ command, name, params }); },
    addEventListener(type, handler) { windowListeners[type] = handler; },
    requestAnimationFrame(handler) { handler(); }
  };

  vm.runInNewContext(source, { window, document, Math, Set, setTimeout });

  function click(attrs, { footer = false } = {}) {
    const anchor = {
      getAttribute(name) { return attrs[name] ?? null; },
      closest(selector) { return selector === 'footer' && footer ? {} : null; }
    };
    documentListeners.click({ target: { closest: selector => selector === 'a' ? anchor : null } });
  }

  return { events, faq, faqListeners, documentListeners, window, windowListeners, click };
}

function named(events, name) {
  return events
    .filter(event => event.name === name)
    .map(event => JSON.parse(JSON.stringify(event)));
}

test('only situation links emit select_situation', () => {
  const page = loadAnalytics();

  page.click({ 'data-cta': 'map', href: 'https://maps.example' });
  page.click({
    'data-situation': 'adult',
    'data-situation-target': 'read',
    href: 'blog/article.html'
  });

  assert.deepEqual(named(page.events, 'select_situation'), [{
    command: 'event',
    name: 'select_situation',
    params: { situation: 'adult', target: 'read' }
  }]);
});

test('generate_lead uses the CTA that led to the real Line click', () => {
  const page = loadAnalytics();

  page.click({ 'data-lead-source': 'hero', href: '#contact' });
  page.click({ href: 'https://line.me/example' });
  page.click({ href: 'https://line.me/example' }, { footer: true });

  assert.deepEqual(named(page.events, 'generate_lead'), [
    { command: 'event', name: 'generate_lead', params: { method: 'line', link_location: 'hero', page_type: 'home', page_path: '/' } },
    { command: 'event', name: 'generate_lead', params: { method: 'line', link_location: 'footer', page_type: 'home', page_path: '/' } }
  ]);
  assert.equal(named(page.events, 'blog_to_contact').length, 0);
  assert.equal(named(page.events, 'line_click').length, 0);
});

test('opening an FAQ attributes a later contact Line click to faq', () => {
  const page = loadAnalytics();

  page.faq.open = true;
  page.faqListeners.toggle();
  page.click({ href: 'https://line.me/example' });

  assert.deepEqual(named(page.events, 'faq_open'), [{
    command: 'event',
    name: 'faq_open',
    params: { question: '教室在哪裡？' }
  }]);
  assert.equal(named(page.events, 'generate_lead')[0].params.link_location, 'faq');
});

test('one blog Line click emits a single generate_lead', () => {
  const page = loadAnalytics({ home: false });

  page.click({
    href: 'https://line.me/R/ti/p/%40897rgmut',
    'data-lead-source': 'blog-end'
  });

  assert.deepEqual(named(page.events, 'generate_lead'), [{
    command: 'event',
    name: 'generate_lead',
    params: {
      method: 'line',
      link_location: 'blog-end',
      page_type: 'blog',
      page_path: '/blog/what-age-start-flute.html',
      from_slug: 'what-age-start-flute'
    }
  }]);
  assert.equal(named(page.events, 'blog_to_contact').length, 0);
});

test('Instagram clicks stay on contact_click', () => {
  const page = loadAnalytics();

  page.click({ href: 'https://www.instagram.com/ting.ting.music/' });

  assert.deepEqual(named(page.events, 'contact_click'), [{
    command: 'event',
    name: 'contact_click',
    params: { method: 'instagram', link_location: 'contact', page_type: 'home', page_path: '/' }
  }]);
  assert.equal(named(page.events, 'generate_lead').length, 0);
});

test('scroll_depth emits each 25 percent threshold once', () => {
  const page = loadAnalytics({ home: false });

  page.window.scrollY = 100;
  page.windowListeners.scroll();
  page.window.scrollY = 300;
  page.windowListeners.scroll();
  page.windowListeners.scroll();

  assert.deepEqual(named(page.events, 'scroll_depth').map(event => event.params.percent_scrolled), [
    25, 50, 75, 100
  ]);
});

const TOOL_PATHS = ['/tools/', '/tools/metronome/', '/tools/virtual-piano/'];

test('tool pages report Line, Instagram and contact nav with their own link_location', () => {
  for (const path of TOOL_PATHS) {
    const page = loadAnalytics({ home: false, path });
    page.click({ href: '/#contact' });
    page.click({ href: 'https://line.me/R/ti/p/%40897rgmut' }, { footer: true });
    page.click({ href: 'https://www.instagram.com/ting.ting.music/' }, { footer: true });

    const common = { page_type: 'tools', page_path: path };
    assert.deepEqual(named(page.events, 'contact_nav_click')[0].params, { link_location: 'tools_nav', ...common }, path);
    assert.deepEqual(named(page.events, 'generate_lead')[0].params, { method: 'line', link_location: 'tools_footer', ...common }, path);
    assert.deepEqual(named(page.events, 'contact_click')[0].params, { method: 'instagram', link_location: 'tools_footer', ...common }, path);
  }
});

test('tool cards report tool_card_click with the tool name', () => {
  const page = loadAnalytics({ home: false, path: '/tools/' });
  page.click({ 'data-tool': 'virtual_piano', href: '/tools/virtual-piano/' });

  assert.deepEqual(named(page.events, 'tool_card_click').map(event => event.params), [
    { tool_name: 'virtual_piano', page_type: 'tools', page_path: '/tools/' }
  ]);
});

test('a FAQ that starts open is not counted until the reader reopens it', () => {
  let toggle;
  const item = {
    open: true,
    addEventListener(type, handler) { toggle = handler; },
    querySelector: () => ({ textContent: '從多快開始？' })
  };
  const page = loadAnalytics({ home: false, path: '/tools/metronome/', details: [item] });

  toggle();
  assert.equal(named(page.events, 'faq_open').length, 0);
  item.open = false; toggle();
  item.open = true; toggle();
  assert.deepEqual(named(page.events, 'faq_open').map(event => event.params), [{ question: '從多快開始？' }]);
});

test('the embedded metronome attaches no analytics listeners', () => {
  const page = loadAnalytics({ home: false, path: '/tools/metronome/', search: '?embed=1' });

  assert.deepEqual(Object.keys(page.documentListeners), []);
  assert.deepEqual(Object.keys(page.windowListeners), []);
  assert.equal(page.events.length, 0);
});
