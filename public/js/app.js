// Entry point: status chips, language toggle, hash router.

import { t, getLang, setLang, LANGS } from './i18n.js';
import { loadConfig, engine } from './speech.js';
import { caption } from './ui.js';
import { ensureDemo } from './seed.js';
import * as V from './views.js';

function chips() {
  const c = engine.config || {};
  const items = [];
  if (engine.stt === 'sarvam') items.push(['ok', 'Voice in: Sarvam Saaras']);
  else if (engine.stt === 'browser') items.push(['ok', 'Voice in: browser speech (free, no key)']);
  else items.push(['bad', 'Voice in: open in Chrome or Edge']);
  items.push(c.sarvam ? ['ok', 'Sarvam key set'] : ['muted', 'Sarvam: key not set']);
  items.push(c.llm ? ['ok', 'AI writer on'] : ['muted', 'AI writer: key not set, built-in rules in use']);
  items.push(c.translate ? ['ok', 'English translation of quotes on'] : ['muted', 'Quote translation: key not set']);
  if (!window.isSecureContext) items.push(['bad', 'Mic needs localhost or https']);
  return items.map(([k, txt]) => `<span class="chip ${k}">${txt}</span>`).join('');
}

function renderChrome() {
  document.getElementById('status').innerHTML = chips();
  const lt = document.getElementById('langToggle');
  lt.innerHTML = Object.entries(LANGS)
    .map(([k, v]) => `<button type="button" data-l="${k}" class="${k === getLang() ? 'on' : ''}">${v.name}</button>`)
    .join('');
  lt.onclick = (e) => {
    const b = e.target.closest('button[data-l]');
    if (!b) return;
    setLang(b.dataset.l);
    document.documentElement.lang = b.dataset.l;
    renderChrome();
    route();
  };
  document.querySelector('.brand .bn').textContent = t('appName');
}

function route() {
  V.cleanup();
  window.scrollTo(0, 0);
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] !== 'claim' || !parts[1]) return V.renderHome();
  const id = decodeURIComponent(parts[1]);
  const sub = parts[2];
  const idx = Number(parts[3] || 0) || 0;
  switch (sub) {
    case 'testimony': return V.renderTestimony(id, idx);
    case 'statement': return V.renderStatement(id, idx);
    case 'walk': return V.renderWalk(id);
    case 'evidence': return V.renderEvidence(id);
    case 'file': return V.renderFile(id);
    default: return V.renderClaim(id);
  }
}

async function init() {
  document.documentElement.lang = getLang();
  await loadConfig();
  engine.onSpeak = (text) => caption(text, 'app');
  ensureDemo(true); // the demo claim always opens in its original state
  renderChrome();
  window.addEventListener('hashchange', route);
  route();
}

init().catch((err) => {
  console.error(err);
  document.getElementById('app').innerHTML = `<p style="padding:20px">Something went wrong while starting: ${String(err.message || err)}</p>`;
});
