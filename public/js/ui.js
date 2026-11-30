// Small DOM helpers: captions for everything the app says or hears, toasts, level meter.

import { onLevel } from './audio.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

let captionTimer = null;
export function caption(text, who = 'app') {
  const el = document.getElementById('caption');
  if (!el) return;
  clearTimeout(captionTimer);
  if (!text) { el.hidden = true; return; }
  el.hidden = false;
  el.className = `caption ${who}`;
  el.innerHTML = `<span class="who">${who === 'app' ? '🔊' : '🎙'}</span><span class="txt"></span>`;
  el.querySelector('.txt').textContent = text;
  captionTimer = setTimeout(() => { el.hidden = true; }, 10000);
}

export function toast(msg, kind = 'info', ms = 4500) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

// Attach a live microphone level bar to an element; returns a detach function.
export function attachMeter(el) {
  if (!el) return () => {};
  const bar = el.querySelector('span') || el.appendChild(document.createElement('span'));
  return onLevel((rms, peak) => {
    const pct = Math.min(100, Math.round(Math.sqrt(rms) * 260));
    bar.style.width = `${pct}%`;
    el.classList.toggle('hot', peak > 0.98);
  });
}

export function fmtDate(iso) {
  try {
    return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return iso;
  }
}
