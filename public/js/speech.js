// Speech in and out.
// Listening: Sarvam Saaras through our server when a key is set, otherwise the browser's own
// speech recognition (Chrome / Edge, no key needed). Speaking: Sarvam Bulbul, else the browser voice.

import { openMic, record, micSupported } from './audio.js';
import { speechCode, getLang } from './i18n.js';

export const engine = {
  config: { sarvam: false, llm: false },
  stt: 'none',
  browserSTT: false,
  ttsFailed: false,
  onSpeak: null
};

export async function loadConfig() {
  try {
    const r = await fetch('/api/config');
    if (r.ok) engine.config = await r.json();
  } catch (e) { /* offline: stay keyless */ }
  engine.browserSTT = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  engine.stt = engine.config.sarvam ? 'sarvam' : engine.browserSTT ? 'browser' : 'none';
  if ('speechSynthesis' in window) {
    speechSynthesis.getVoices();
    speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();
  }
  return engine;
}

export function canListen() {
  return engine.stt !== 'none' && (micSupported() || engine.stt === 'browser');
}

const isAndroid = /Android/i.test(navigator.userAgent);

// Returns { promise, stop }. promise resolves to { text, language, wav, durationMs, hadSpeech, clipped, reason }.
export function listen(opts = {}) {
  const lang = opts.lang || getLang();
  const maxMs = opts.maxMs || (engine.stt === 'sarvam' ? 25000 : 60000);
  const silenceMs = opts.silenceMs || 2200;
  const noSpeechMs = opts.noSpeechMs || 9000;
  const wantText = opts.transcribe !== false;
  const state = { stop: null, stopped: false };

  const promise = (async () => {
    const useSR = wantText && engine.stt === 'browser';
    // On Android, the browser recogniser and our own recorder fight over the mic, so use one.
    const useRecorder = !(useSR && isAndroid);
    let micOk = false;
    if (useRecorder) {
      try { micOk = await openMic(); } catch (e) { micOk = false; }
    }
    if (!micOk && !useSR) throw new Error('mic_unavailable');

    let finals = [];
    let interim = '';
    let lastResultAt = 0;
    let srActive = false;
    let srEnded = Promise.resolve();
    let stopSR = () => {};

    if (useSR) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const recog = new SR();
      recog.lang = speechCode(lang);
      recog.continuous = true;
      recog.interimResults = true;
      recog.maxAlternatives = 1;
      let endResolve;
      srEnded = new Promise((r) => { endResolve = r; });
      srActive = true;
      recog.onresult = (ev) => {
        interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          if (res.isFinal) finals.push(res[0].transcript.trim());
          else interim += res[0].transcript;
        }
        lastResultAt = performance.now();
        if (opts.onInterim) opts.onInterim([...finals, interim].join(' ').replace(/\s+/g, ' ').trim());
      };
      recog.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          if (opts.onWarn) opts.onWarn('mic_blocked');
        }
      };
      recog.onend = () => {
        if (srActive && !state.stopped) {
          try { recog.start(); return; } catch (e) { /* fall through */ }
        }
        endResolve();
      };
      try { recog.start(); } catch (e) { endResolve(); }
      stopSR = () => {
        srActive = false;
        try { recog.stop(); } catch (e) { endResolve(); }
        setTimeout(endResolve, 1800);
      };
    }

    let result;
    if (useRecorder && micOk) {
      const r = record({ maxMs, silenceMs, noSpeechMs });
      state.stop = () => { state.stopped = true; r.stop('manual'); };
      let watch = null;
      if (useSR) {
        // If the recogniser has heard words but the level-based detector missed them, finish on recogniser silence.
        watch = setInterval(() => {
          if (finals.length && lastResultAt && performance.now() - lastResultAt > silenceMs + 700) r.stop('sr-silence');
        }, 300);
      }
      result = await r.promise;
      if (watch) clearInterval(watch);
    } else {
      result = await new Promise((resolve) => {
        const t0 = performance.now();
        const timer = setInterval(() => {
          const now = performance.now();
          const heard = finals.length || interim;
          if ((heard && now - lastResultAt > silenceMs) || (!heard && now - t0 > noSpeechMs) || now - t0 > maxMs) {
            clearInterval(timer);
            resolve({ wav: null, durationMs: now - t0, hadSpeech: Boolean(heard), reason: 'sr', clipped: false });
          }
        }, 250);
        state.stop = () => {
          state.stopped = true;
          clearInterval(timer);
          resolve({ wav: null, durationMs: performance.now() - t0, hadSpeech: Boolean(finals.length || interim), reason: 'manual', clipped: false });
        };
      });
    }
    state.stopped = true;

    let text = '';
    let language = useSR ? speechCode(lang) : null;
    if (useSR) {
      stopSR();
      await srEnded;
      text = [...finals, interim].join(' ').replace(/\s+/g, ' ').trim();
    } else if (wantText && engine.stt === 'sarvam' && result.wav && result.hadSpeech) {
      try {
        const r = await fetch('/api/stt?lang=unknown', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: result.wav });
        if (r.ok) {
          const j = await r.json();
          text = (j.transcript || '').trim();
          language = j.language || null;
        } else {
          if (engine.browserSTT) engine.stt = 'browser';
          if (opts.onWarn) opts.onWarn('stt_failed');
        }
      } catch (e) {
        if (engine.browserSTT) engine.stt = 'browser';
        if (opts.onWarn) opts.onWarn('stt_failed');
      }
    }
    return { text, language, wav: result.wav, durationMs: result.durationMs || 0, hadSpeech: result.hadSpeech, clipped: result.clipped, reason: result.reason };
  })();

  return { promise, stop: () => { if (state.stop) state.stop(); else state.stopped = true; } };
}

// ---------- speaking ----------
let currentAudio = null;

export function stopSpeaking() {
  if (currentAudio) { try { currentAudio.pause(); } catch (e) { /* ignore */ } currentAudio = null; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

export async function speak(text, lang = getLang(), opts = {}) {
  if (!text) return;
  if (engine.onSpeak) engine.onSpeak(text);
  if (engine.config.sarvam && !engine.ttsFailed) {
    try {
      const r = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: speechCode(lang) })
      });
      if (r.ok) {
        const j = await r.json();
        await playBase64(j.audio, j.mime || 'audio/wav');
        return;
      }
      if (r.status !== 429) engine.ttsFailed = true;
    } catch (e) { /* fall back to the browser voice */ }
  }
  await browserSpeak(text, lang, opts);
}

function playBase64(b64, mime) {
  return new Promise((resolve) => {
    const a = new Audio(`data:${mime};base64,${b64}`);
    currentAudio = a;
    a.onended = () => resolve();
    a.onerror = () => resolve();
    a.play().catch(() => resolve());
  });
}

function pickVoice(voices, code) {
  const want = code.toLowerCase();
  const norm = (v) => (v.lang || '').toLowerCase().replace('_', '-');
  const exact = voices.filter((v) => norm(v) === want);
  const match = exact.length ? exact : voices.filter((v) => norm(v).startsWith(want.slice(0, 2)));
  return match.find((v) => /google/i.test(v.name)) || match[0] || null;
}

function browserSpeak(text, lang, opts) {
  return new Promise((resolve) => {
    const readingTime = Math.min(9000, 1200 + text.length * 55);
    if (!('speechSynthesis' in window)) return setTimeout(resolve, readingTime);
    const voices = speechSynthesis.getVoices();
    let say = text;
    let code = speechCode(lang);
    let voice = pickVoice(voices, code);
    if (!voice && opts.fallbackText && opts.fallbackLang) {
      const v2 = pickVoice(voices, speechCode(opts.fallbackLang));
      if (v2) { voice = v2; say = opts.fallbackText; code = speechCode(opts.fallbackLang); }
    }
    if (!voice) return setTimeout(resolve, readingTime); // no voice for this language: caption only
    const u = new SpeechSynthesisUtterance(say);
    u.lang = code;
    u.voice = voice;
    u.rate = 0.9;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    setTimeout(finish, 3000 + say.length * 130);
  });
}

// ---------- yes / no in Gujarati, Hindi, Hinglish and English ----------
const YES = ['हाँ', 'हां', 'हा', 'जी', 'सही', 'ठीक', 'बराबर', 'બરાબર', 'હા', 'હાં', 'હો', 'સાચું', 'સાચુ', 'ઠીક', 'haan', 'han', 'ha', 'haa', 'yes', 'ok', 'okay', 'theek', 'thik', 'sahi', 'barabar', 'correct', 'right', 'yeah', 'yep', 'sure', 'yup'];
const NO = ['नहीं', 'नही', 'ना', 'गलत', 'ग़लत', 'ના', 'નહીં', 'નહિ', 'નથી', 'ખોટું', 'ખોટુ', 'nahi', 'nahin', 'nahi.', 'no', 'galat', 'wrong', 'na', 'nope'];

export function yesNo(text) {
  const tokens = String(text || '').normalize('NFC').toLowerCase().split(/[\s,.!?।]+/).filter(Boolean);
  if (tokens.some((tk) => NO.includes(tk))) return 'no';
  if (tokens.some((tk) => YES.includes(tk))) return 'yes';
  return null;
}
