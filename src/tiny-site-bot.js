import styles from './styles.js';
import { createIndex, cannedReply, respond } from './engine.js';

export const defaults = {
  name: 'Pebble',
  launcher: '?',            // text or emoji on the button
  position: 'right',        // 'right' | 'left'
  colorScheme: 'auto',      // 'auto' | 'light' | 'dark'
  chatStyle: 'bubbles',     // 'bubbles' | 'minimal'
  buttonShape: 'pebble',    // 'pebble' | 'circle' | 'rounded' | 'square' | 'pill'
  about: '',                // answer for "what is this site?" (default: home meta description)
  branding: true,           // small "Star tiny-site-bot" link under the chat
  theme: {},                // accent, accentText, bg, text, soft, line, radius, font
  css: '',                  // extra CSS inside the widget
  terms: {
    version: '1',
    text: 'This assistant runs in your browser and your messages are not sent to a server. It may download a small model (about 25 MB). It can be wrong, so check the linked page.',
    button: 'Agree and start',
    url: '',
  },
  messages: {
    welcome: 'Hi! I’m {name}. Ask me anything about this site.',
    greeting: 'Hi there! What can I help you with?',
    howAreYou: 'Doing fine, thanks. What can I help you find?',
    thanks: 'You’re welcome!',
    bye: 'Bye! Come back any time.',
    help: 'Here’s how to reach a person.',
    human: 'I’m an automated helper, not a person. I answer from what’s on this site.',
    identity: 'I’m {name}, the automated helper for this site.',
    capabilities: 'I can explain what’s on this site, list what’s here and point you to the right page. Try “What is this site?”',
    openers: ['Sure.', 'Good question.', 'Here’s what I found.', ''],
    found: 'This should help:',
    unknown: 'I couldn’t find that on this site. Could you say it another way?',
    loading: 'Getting ready…',
    slow: 'Still looking…',
    failed: 'I couldn’t load the site search. Please use the menu or ask for help.',
  },
  placeholder: 'Ask about this site',
  responses: [],            // [{ match: ['price'], text: '…', link: { label, url } }]
  helpLink: null,           // { label: 'Contact us', url: '/contact.html' }
  model: {
    enabled: true,
    name: 'Xenova/all-MiniLM-L6-v2',
    dtype: 'q8',
    library: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2',
    minSimilarity: 0.35,
    maxChunks: 600,
  },
  llm: { enabled: false, name: 'HuggingFaceTB/SmolLM2-360M-Instruct', dtype: 'q4' },
  timeouts: { index: 8000, reply: 4000, llmReply: 30000, model: 30000 },
  serviceWorker: true,
  maxPages: 30,             // only for live crawling, when rag.json is missing
};

const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  if (props.part === undefined && props.className) node.setAttribute('part', props.className);
  node.append(...kids);
  return node;
};

function lowPowerDevice() {
  const c = navigator.connection;
  return Boolean(c?.saveData || /(^|-)(2g|3g)$/.test(c?.effectiveType || '') || navigator.deviceMemory <= 2);
}

export function createBot(options = {}) {
  const config = { ...defaults, ...options };
  for (const key of ['terms', 'messages', 'model', 'llm', 'timeouts']) config[key] = { ...defaults[key], ...options[key] };
  const assets = new URL(config.assetBase || './', config.assetBase ? document.baseURI : import.meta.url);
  config.siteRoot = new URL(config.siteRoot || '../', assets).href;
  config.indexUrl = new URL(config.indexUrl || 'rag.json', assets).href;
  const msg = config.messages;

  let worker, fallbackIndex, ready, seq = 0;
  const pending = new Map();

  const host = el('div');
  host.dataset.position = config.position;
  host.dataset.scheme = config.colorScheme;
  host.dataset.style = config.chatStyle;
  const shapes = { pebble: '58% 42% 54% 46% / 52% 56% 44% 48%', circle: '50%', rounded: '16px', square: '0', pill: '999px' };
  host.style.setProperty('--launcher-radius', shapes[config.buttonShape] ?? shapes.pebble);
  for (const [k, v] of Object.entries(config.theme)) {
    host.style.setProperty('--' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), v);
  }
  const root = host.attachShadow({ mode: 'open' });

  const status = el('span', { className: 'status' });
  const closeBtn = el('button', { className: 'close', type: 'button', textContent: '×', ariaLabel: 'Close chat' });
  const agree = el('button', { className: 'primary', type: 'button', textContent: config.terms.button });
  const terms = el('div', { className: 'terms' }, el('p', { textContent: config.terms.text }));
  if (config.terms.url) terms.append(el('p', {}, el('a', { href: config.terms.url, textContent: 'Read the full terms' })));
  terms.append(agree);
  const brand = el('a', { className: 'brand', href: 'https://github.com/builds-stream/tiny-site-bot', target: '_blank', rel: 'noopener', textContent: '★ Star tiny-site-bot on GitHub', hidden: !config.branding });
  const log = el('div', { className: 'log', role: 'log', hidden: true });
  const input = el('input', { placeholder: config.placeholder, ariaLabel: config.placeholder, maxLength: 200, autocomplete: 'off', enterKeyHint: 'send' });
  const form = el('form', { hidden: true }, input, el('button', { className: 'primary', textContent: 'Send' }));
  const panel = el('section', { className: 'panel', role: 'dialog', ariaLabel: config.name, hidden: true },
    el('header', {}, el('div', {}, el('strong', { textContent: config.name }), status), closeBtn), terms, log, form, brand);
  const label = el('span', { className: 'tsb-label', textContent: config.launcher });
  const launcher = el('button', { className: 'launcher', type: 'button', ariaLabel: `Open ${config.name}`, ariaExpanded: 'false' }, label);
  root.append(el('style', { textContent: styles + config.css }), panel, launcher);
  (config.target || document.body).append(host);

  // Smoothly collapse pill launcher label on scroll.
  let cleanupScroll = () => {};
  if (config.buttonShape === 'pill') {
    let fullWidth = 96;
    let current = Math.min(1, Math.max(0, window.scrollY / 220));
    let target = current;
    let rafId = 0;
    const apply = value => {
      launcher.style.setProperty('--p', value.toFixed(4));
      label.style.maxWidth = value <= 0.001 ? 'none' : `${(fullWidth * (1 - value)).toFixed(2)}px`;
    };
    const measure = () => {
      label.style.maxWidth = 'none';
      fullWidth = Math.ceil(label.scrollWidth) + 2;
      apply(current);
    };
    const tick = () => {
      current += (target - current) * 0.14;
      if (Math.abs(target - current) < 0.002) {
        current = target;
        apply(current);
        rafId = 0;
        return;
      }
      apply(current);
      rafId = requestAnimationFrame(tick);
    };
    const onScroll = () => {
      target = Math.min(1, Math.max(0, window.scrollY / 220));
      if (!rafId) rafId = requestAnimationFrame(tick);
    };
    measure();
    document.fonts?.ready?.then(measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    cleanupScroll = () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }

  function safeUrl(url) {
    try {
      const u = new URL(url, config.siteRoot);
      return ['http:', 'https:', 'mailto:', 'tel:'].includes(u.protocol) ? u.href : null;
    } catch { return null; }
  }

  function add(who, text, links = [], { code, suggestions = [] } = {}) {
    log.querySelector('.chips')?.remove();
    const bubble = el('div', { className: `msg ${who}` }, el('div', { textContent: text }));
    bubble.setAttribute('part', `message ${who}`);
    if (code) bubble.append(el('pre', {}, el('code', { textContent: code })));
    for (const link of links) {
      const href = safeUrl(link.url);
      if (href) bubble.append(el('a', { className: 'sign', href, textContent: link.label }));
    }
    log.append(bubble);
    if (suggestions.length) {
      log.append(el('div', { className: 'chips' }, ...suggestions.map(s =>
        el('button', { type: 'button', textContent: s, onclick: () => { input.value = s; form.requestSubmit(); } }))));
    }
    log.scrollTop = log.scrollHeight;
    return bubble;
  }

  // Keyword search on the page itself: the safety net if the worker is slow or broken.
  let context = {};
  async function fallbackReply(message) {
    if (!fallbackIndex) {
      const res = await fetch(config.indexUrl, { signal: AbortSignal.timeout(config.timeouts.index) });
      if (!res.ok) throw new Error('No index');
      fallbackIndex = createIndex((await res.json()).docs);
    }
    return respond(fallbackIndex, message, config, context);
  }

  function stopWorker() {
    worker?.terminate();
    worker = null;
    for (const done of pending.values()) done(null);
  }

  function startWorker() {
    ready = new Promise(resolve => {
      const giveUp = () => { clearTimeout(timer); stopWorker(); status.textContent = 'Basic search'; resolve(); };
      const timer = setTimeout(giveUp, config.timeouts.index);
      let modelTimer;
      try {
        worker = new Worker(new URL('worker.js', assets), { type: 'module' });
      } catch { return giveUp(); }
      worker.onerror = giveUp;
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') {
          clearTimeout(timer);
          fallbackIndex = createIndex(data.docs);
          status.textContent = 'Ready';
          if (useModel) {
            status.textContent = 'Ready. Improving search…';
            modelTimer = setTimeout(() => { status.textContent = 'Ready (basic search)'; }, config.timeouts.model);
          }
          resolve();
        } else if (data.type === 'progress') {
          status.textContent = `Ready. Improving search ${data.value}%`;
        } else if (data.type === 'model-ready' || data.type === 'model-error') {
          clearTimeout(modelTimer);
          status.textContent = data.type === 'model-ready' ? 'Ready' : 'Ready (basic search)';
        } else if (data.id) {
          pending.get(data.id)?.(data.reply || null);
        } else if (data.type === 'error') giveUp();
      };
      const useModel = config.model.enabled && !lowPowerDevice();
      const { target, ...plain } = config;
      worker.postMessage({ type: 'init', config: plain, useModel });
    });
  }

  async function registerServiceWorker() {
    if (!config.serviceWorker || !navigator.serviceWorker) return;
    const script = new URL('tsb-sw.js', config.siteRoot).href;
    const scope = new URL('./', script).href;
    const existing = await navigator.serviceWorker.getRegistration(scope);
    const current = existing?.active || existing?.waiting || existing?.installing;
    // Never replace a service worker your site already has.
    if (existing?.scope === scope && current && current.scriptURL !== script) return;
    await navigator.serviceWorker.register(script, { scope });
  }

  let started = false;
  function start() {
    terms.hidden = true;
    log.hidden = form.hidden = false;
    if (started) return;
    started = true;
    status.textContent = msg.loading;
    add('bot', msg.welcome.replace('{name}', config.name), [], { suggestions: ['What is this site?', 'What can you do?'] });
    registerServiceWorker().catch(() => {});
    startWorker();
  }

  function askWorker(message) {
    return new Promise(resolve => {
      if (!worker) return resolve(null);
      const id = ++seq;
      const limit = config.llm.enabled ? config.timeouts.llmReply : config.timeouts.reply;
      const done = reply => { clearTimeout(timer); pending.delete(id); resolve(reply); };
      const timer = setTimeout(() => done(null), limit);
      pending.set(id, done);
      worker.postMessage({ type: 'ask', id, message, context });
    });
  }

  let busy = false;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const message = input.value.trim();
    if (!message || busy) return;
    busy = true;
    input.value = '';
    add('user', message);
    const typing = add('bot', '…');
    typing.classList.add('typing');
    const slow = setTimeout(() => { typing.firstChild.textContent = msg.slow; }, 1200);
    let reply;
    try {
      reply = cannedReply(message, config);
      if (!reply) {
        await ready;
        reply = await askWorker(message) || await fallbackReply(message);
      }
    } catch {
      reply = { text: msg.failed, links: config.helpLink ? [config.helpLink] : [] };
    }
    clearTimeout(slow);
    // A short, length-based pause reads more naturally than an instant wall of text.
    await new Promise(r => setTimeout(r, Math.min(900, 250 + reply.text.length * 3)));
    typing.remove();
    if (reply.topic !== undefined) context = { topic: reply.topic };
    add('bot', reply.text, reply.links, reply);
    busy = false;
  });

  const accepted = () => store.get('tsb-terms') === config.terms.version;

  function open() {
    panel.hidden = false;
    launcher.ariaExpanded = 'true';
    if (accepted() || started) { start(); input.focus(); } else agree.focus();
  }
  function close() {
    panel.hidden = true;
    launcher.ariaExpanded = 'false';
    launcher.focus();
  }

  launcher.addEventListener('click', () => (panel.hidden ? open() : close()));
  closeBtn.addEventListener('click', close);
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  agree.addEventListener('click', () => { store.set('tsb-terms', config.terms.version); start(); input.focus(); });

  return { open, close, destroy() { cleanupScroll(); stopWorker(); host.remove(); } };
}
