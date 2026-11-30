// Screens and the voice flows behind them.

import { t, tEn, bi, getLang, QUESTIONS, escapeHtml, LANGS } from './i18n.js';
import { engine, listen, speak, stopSpeaking, yesNo, canListen } from './speech.js';
import { openMic, measureNoise, micSupported } from './audio.js';
import { loadClaims, getClaim, putClaim, deleteClaim, uid, saveAudio, putBlob, getBlob, playBlob } from './store.js';
import { parseNewClaim, summarize, applyCorrection, buildStatement, buildStatementRules, computeFields, normalizeWithVocab, vocabFrom, landmarkKind, clean, translateSegments, hasIndic, romanize } from './extract.js';
import { makeMap, drawWalk, demoTrack, distM, pathLengthM, areaSqm, toAcres, centroid, fieldSvg } from './walk.js';
import { $, $$, caption, toast, attachMeter, fmtDate } from './ui.js';
import { DEMO_ID, ensureDemo } from './seed.js';

const root = () => document.getElementById('app');
const L = () => getLang();
let session = 0;
let cleanups = [];
let currentListen = null;

export function cleanup() {
  session++;
  cleanups.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
  cleanups = [];
  if (currentListen) { currentListen.stop(); currentListen = null; }
  stopSpeaking();
  caption(null);
}

function hiOpts(key, vars) { return { fallbackText: t(key, vars, 'hi'), fallbackLang: 'hi' }; }
async function say(key, vars) { await speak(t(key, vars), L(), hiOpts(key, vars)); }

function notFound() {
  root().innerHTML = `<section class="screen"><p>Claim not found.</p><a class="btn" href="#/">${bi('back')}</a></section>`;
}

function micBlock(id = 'mic') {
  return `<div class="mic-zone" id="${id}">
    <button class="bigmic" type="button" aria-label="Microphone"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2z"/></svg></button>
    <div class="meter"><span></span></div>
    <div class="status"></div>
    <div class="live"></div>
    <div class="yn" hidden><button type="button" class="btn yes" data-v="yes">${bi('yes')}</button><button type="button" class="btn no" data-v="no">${bi('no')}</button></div>
  </div>`;
}

function micUI(zone) {
  const btn = $('.bigmic', zone);
  const status = $('.status', zone);
  const live = $('.live', zone);
  cleanups.push(attachMeter($('.meter', zone)));
  return {
    zone,
    btn,
    set(key) {
      btn.classList.toggle('on', key === 'listening');
      zone.classList.toggle('busy', Boolean(key));
      status.innerHTML = key ? bi(key) : '';
    },
    live(text) { live.textContent = text || ''; }
  };
}

function warnFor(code) {
  if (code === 'mic_blocked') toast('Microphone blocked. Allow mic access in the browser address bar.', 'warn');
  if (code === 'stt_failed') toast('Sarvam speech failed; switched to browser speech.', 'warn');
}

async function listenUI(ui, opts = {}) {
  ui.set('listening');
  ui.live('');
  const ctrl = listen({ ...opts, onInterim: (txt) => ui.live(txt), onWarn: warnFor });
  currentListen = ctrl;
  try {
    const r = await ctrl.promise;
    if (r.text) caption(r.text, 'user');
    return r;
  } catch (e) {
    toast(micHelp(), 'warn', 7000);
    return { text: '', wav: null, error: e.message || 'mic_unavailable', durationMs: 0 };
  } finally {
    ui.set(null);
    if (currentListen === ctrl) currentListen = null;
  }
}

function micHelp() {
  if (!window.isSecureContext) return 'The microphone only works on http://localhost or an https:// link.';
  if (engine.stt === 'none') return 'Voice input needs Chrome or Edge (or set SARVAM_API_KEY on the server).';
  return 'Could not open the microphone. Please allow mic access and try again.';
}

// Speak a yes/no question, listen for the answer (twice), and accept a tap on the Yes/No buttons at any time.
async function askYesNo(ui, prompt, promptHi) {
  const my = session;
  await speak(prompt, L(), { fallbackText: promptHi, fallbackLang: 'hi' });
  if (my !== session) return { answer: null, text: '' };
  const yn = $('.yn', ui.zone);
  yn.hidden = false;
  return new Promise((resolve) => {
    let done = false;
    let ctrl = null;
    const finish = (v) => {
      if (done) return;
      done = true;
      yn.hidden = true;
      yn.onclick = null;
      if (ctrl) ctrl.stop();
      resolve(v);
    };
    yn.onclick = (e) => {
      const b = e.target.closest('button[data-v]');
      if (b) finish({ answer: b.dataset.v, text: '', wav: null });
    };
    cleanups.push(() => finish({ answer: null, text: '' }));
    (async () => {
      for (let k = 0; k < 2 && !done && my === session; k++) {
        ui.set('listening');
        ctrl = listen({ lang: L(), maxMs: 8000, silenceMs: 1200, noSpeechMs: 6500, onInterim: (txt) => ui.live(txt), onWarn: warnFor });
        currentListen = ctrl;
        let r;
        try { r = await ctrl.promise; } catch (e) { r = { text: '' }; }
        ui.set(null);
        if (done) return;
        if (r.text) caption(r.text, 'user');
        const a = yesNo(r.text);
        if (a) return finish({ answer: a, text: r.text, wav: r.wav });
      }
      finish({ answer: null, text: '' });
    })();
  });
}

// ===================== HOME =====================
export function renderHome() {
  ensureDemo();
  const claims = loadClaims();
  root().innerHTML = `<section class="screen home">
    <div class="hero">
      <h1>${bi('appName')}</h1>
      <p class="tag">${bi('tagline')}</p>
      <p class="lede">An elder speaks. The app writes the formal statement the Forest Rights Act accepts as evidence, maps the field from a spoken walk, and prints a complete claim file. No typing, in Gujarati or Hindi.</p>
    </div>
    <div class="card voicecard">
      <h2>${bi('newClaim')}</h2>
      <p class="hint">${bi('sayNameVillage')}</p>
      <p class="example">e.g. “નવો દાવો, રમણ ગામીત, ગામ પીપળદહાડ” · “नया दावा, रमण गामित, गाँव पीपलदहाड़” · “New claim, Raman Gamit, village Pipaldahad”</p>
      ${micBlock('newmic')}
    </div>
    <div class="row center"><a class="btn ghost" href="#/claim/${DEMO_ID}">${bi('openDemo')}</a></div>
    <h2 class="section">${bi('claims')}</h2>
    <div class="claims">${claims.map(claimCard).join('')}</div>
  </section>`;
  const ui = micUI($('#newmic'));
  ui.btn.onclick = () => startNewClaim(ui);
}

function claimCard(c) {
  const e = c.elders && c.elders[0];
  const st = e && e.statement && e.statement.approved;
  const steps = [st, c.walk && c.walk.closed, (c.evidence || []).length > 0];
  return `<a class="claimcard" href="#/claim/${c.id}">
    <div class="cc-title">${escapeHtml(c.claimant.name || '—')} ${c.demo ? `<span class="badge">${t('demo')} · Demo</span>` : ''}</div>
    <div class="cc-sub">${t('village')}: ${escapeHtml(c.claimant.village || '—')}${c.claimant.villageEn ? ` · ${escapeHtml(c.claimant.villageEn)}` : ''}</div>
    <div class="cc-steps">${steps.map((s) => `<span class="dot ${s ? 'ok' : ''}"></span>`).join('')}${c.walk && c.walk.acres ? `<span class="acres">${c.walk.acres} ${t('acres')}</span>` : ''}</div>
  </a>`;
}

async function startNewClaim(ui) {
  if (!canListen()) { toast(micHelp(), 'warn', 7000); return; }
  const my = session;
  for (let attempt = 0; attempt < 3 && my === session; attempt++) {
    await say(attempt ? 'retry' : 'sayNameVillage');
    const r = await listenUI(ui, { maxMs: 15000, silenceMs: 1800 });
    if (my !== session || r.error) return;
    const p = parseNewClaim(r.text);
    if (!p.name) continue;
    const line = `${p.name}${p.village ? `, ${t('village')} ${p.village}` : ''}. ${t('isRight')}`;
    const lineHi = `${p.name}${p.village ? `, ${t('village', null, 'hi')} ${p.village}` : ''}. ${t('isRight', null, 'hi')}`;
    const yn = await askYesNo(ui, line, lineHi);
    if (my !== session) return;
    if (yn.answer === 'yes') {
      const claim = {
        id: uid('claim'),
        demo: false,
        createdAt: new Date().toISOString(),
        lang: L(),
        claimant: { name: p.name, village: p.village || '', district: '', state: '' },
        elders: [],
        walk: null,
        evidence: []
      };
      putClaim(claim);
      location.hash = `#/claim/${claim.id}`;
      return;
    }
  }
}

// ===================== CLAIM HUB =====================
export function renderClaim(id) {
  const c = getClaim(id);
  if (!c) return notFound();
  const e = c.elders[0];
  const stOk = Boolean(e && e.statement && e.statement.approved);
  const walkOk = Boolean(c.walk && c.walk.closed);
  const evN = (c.evidence || []).length;
  const types = (stOk ? 1 : 0) + (evN ? 1 : 0);
  const step = (n, key, ok, href, extra) => `<a class="step ${ok ? 'ok' : ''}" href="${href}">
      <span class="num">${n}</span>
      <span class="label">${bi(key)}</span>
      <span class="state">${ok ? `✓ ${t('done')}` : t('pending')}${extra ? ` · ${extra}` : ''}</span>
    </a>`;
  const stHref = e && e.statement ? `#/claim/${id}/statement/0` : `#/claim/${id}/testimony/0`;
  root().innerHTML = `<section class="screen claim">
    <a class="back" href="#/">← ${t('back')}</a>
    <h1>${escapeHtml(c.claimant.name)} ${c.demo ? `<span class="badge">Demo</span>` : ''}</h1>
    <p class="sub">${t('village')}: ${escapeHtml(c.claimant.village || '—')}${c.claimant.villageEn ? ` (${escapeHtml(c.claimant.villageEn)})` : ''}${c.claimant.districtEn ? ` · ${escapeHtml(c.claimant.districtEn)}` : ''}</p>
    <div class="steps">
      ${step(1, 'step1', stOk, stHref, e && e.segments ? `${e.segments.filter((s) => s.text).length}/5` : '')}
      ${step(2, 'step2', walkOk, `#/claim/${id}/walk`, walkOk ? `${c.walk.acres} ${t('acres')}` : '')}
      ${step(3, 'step3', evN > 0, `#/claim/${id}/evidence`, evN ? String(evN) : '')}
      ${step(4, 'step4', types >= 2, `#/claim/${id}/file`, `${types}/2 Rule 13`)}
    </div>
    ${e ? '' : `<p class="hint center">${bi('elderSpeaks')}</p>`}
    ${c.demo ? '' : `<div class="row center"><button type="button" class="btn danger" id="delClaim">${bi('deleteClaim')}</button></div>`}
  </section>`;
  const del = document.getElementById('delClaim');
  if (del) {
    let armed = false;
    let timer = null;
    del.onclick = async () => {
      if (!armed) {
        armed = true;
        del.innerHTML = bi('confirmDelete');
        timer = setTimeout(() => { armed = false; del.innerHTML = bi('deleteClaim'); }, 5000);
        return;
      }
      clearTimeout(timer);
      await deleteClaim(id);
      toast(t('claimDeleted'));
      location.hash = '#/';
    };
  }
}

// ===================== TESTIMONY =====================
export function renderTestimony(id, eIdx = 0) {
  const claim = getClaim(id);
  if (!claim) return notFound();
  let elder = claim.elders[eIdx];
  if (!elder) {
    elder = { id: uid('el'), lang: L(), consent: null, segments: [], vocab: vocabFrom({ witnesses: [] }, claim) };
    claim.elders[eIdx] = elder;
    putClaim(claim);
  }
  const save = () => putClaim(claim);

  root().innerHTML = `<section class="screen testimony">
    <a class="back" href="#/claim/${id}">← ${t('back')}</a>
    <h1>${bi('step1')}</h1>
    <div class="langpick" role="group" aria-label="${tEn('elderLang')}">
      <span class="lp-label">${bi('elderLang')}</span>
      <button type="button" data-l="gu">ગુજરાતી</button>
      <button type="button" data-l="hi">हिंदी</button>
      <button type="button" data-l="en">English</button>
      <button type="button" data-l="other">${t('otherLang')}<small>interpreter</small></button>
    </div>
    <div class="qcard"><div class="qnum"></div><div class="qtext"></div><div class="qen"></div></div>
    ${micBlock('tmic')}
    <div class="row center">
      <button type="button" class="btn primary" id="startT">${bi('start')}</button>
      <button type="button" class="btn" id="doneT" hidden>${bi('doneSpeaking')}</button>
      <button type="button" class="btn ghost" id="repeatT" hidden>${bi('repeatQ')}</button>
    </div>
    <ol class="answers" id="answers"></ol>
  </section>`;

  const ui = micUI($('#tmic'));
  const paintLang = () => $$('.langpick button').forEach((b) => b.classList.toggle('on', b.dataset.l === elder.lang));
  $$('.langpick button').forEach((b) => { b.onclick = () => { elder.lang = b.dataset.l; save(); paintLang(); }; });
  paintLang();

  const showQ = (i) => {
    const q = QUESTIONS[i];
    $('.qnum').textContent = `${t('questionOf', { i: i + 1, n: QUESTIONS.length })} · ${tEn('questionOf', { i: i + 1, n: QUESTIONS.length })}`;
    $('.qtext').textContent = q[L()];
    $('.qen').textContent = q.en;
  };
  const firstOpen = () => { const i = QUESTIONS.findIndex((q) => !elder.segments.some((s) => s.q === q.id && s.text)); return i < 0 ? 0 : i; };
  showQ(firstOpen());

  const renderAnswers = () => {
    $('#answers').innerHTML = QUESTIONS.map((q) => {
      const s = elder.segments.find((x) => x.q === q.id && x.text);
      if (!s) return `<li class="pending"><b>${escapeHtml(q[L()])}</b><span>${t('pending')}</span></li>`;
      return `<li><b>${escapeHtml(q[L()])}</b><span class="said">“${escapeHtml(s.text)}”</span>
        <span class="meta">${s.confirmed ? '✓' : '?'} ${s.interpreted ? 'interpreted · ' : ''}${s.language || ''}
        ${(s.audio && s.audio.length) || (s.origAudio && s.origAudio.length) ? `<button type="button" class="link play" data-seg="${s.id}">▶ ${t('play')}</button>` : ''}</span></li>`;
    }).join('');
    $$('#answers .play').forEach((b) => { b.onclick = () => playSegment(elder.segments.find((s) => s.id === b.dataset.seg)); });
  };
  renderAnswers();

  $('#doneT').onclick = () => { if (currentListen) currentListen.stop(); };
  let repeatFlag = false;
  $('#repeatT').onclick = () => { repeatFlag = true; if (currentListen) currentListen.stop(); };

  const elderSpeech = () => (elder.lang === 'other' ? L() : elder.lang);

  async function askQuestion(i, my) {
    const q = QUESTIONS[i];
    showQ(i);
    let attempts = 0;
    while (my === session && attempts < 5) {
      await speak(q[L()], L(), { fallbackText: q.hi, fallbackLang: 'hi' });
      if (my !== session) return false;
      const interp = elder.lang === 'other' || attempts >= 2;
      let text = '';
      let language = null;
      const audio = [];
      const origAudio = [];
      let r;
      if (interp) {
        if (elder.lang !== 'other' && attempts === 2) toast('Switching to interpreter mode for this answer.', 'info');
        await say('elderSpeaks');
        const orig = await listenUI(ui, { transcribe: false, maxMs: 60000, silenceMs: 2500 });
        if (orig.error) return false;
        if (orig.wav) origAudio.push(await saveAudio(orig.wav));
        await say('interpNow');
        r = await listenUI(ui, { lang: L() });
      } else {
        r = await listenUI(ui, { lang: elderSpeech() });
      }
      if (my !== session || r.error) return false;
      if (repeatFlag) { repeatFlag = false; continue; }
      text = r.text || '';
      language = r.language;
      if (r.wav) audio.push(await saveAudio(r.wav));
      let last = r;
      let extra = 0;
      while (last.reason === 'max' && engine.stt === 'sarvam' && extra < 4 && my === session) {
        const more = await listenUI(ui, { lang: interp ? L() : elderSpeech() });
        if (more.text) text += ` ${more.text}`;
        if (more.wav) audio.push(await saveAudio(more.wav));
        last = more;
        extra++;
      }
      if (r.clipped) await say('tooLoud');
      const words = clean(text).split(' ').filter(Boolean).length;
      if (!words || (words < 2 && r.durationMs > 5000 && q.id !== 'q2')) {
        attempts++;
        await say('retry');
        continue;
      }
      elder.vocab = Array.from(new Set([...(elder.vocab || []), ...vocabFrom(computeFields(elder.segments), claim)]));
      let seg = {
        id: uid('seg'), q: q.id, text: normalizeWithVocab(text, elder.vocab), rawText: text, language, audio, origAudio,
        interpreted: interp, confirmed: false, at: new Date().toISOString()
      };
      for (let k = 0; k < 3 && my === session; k++) {
        const sumL = summarize(q.id, seg.text, L());
        const sumHi = summarize(q.id, seg.text, 'hi');
        const yn = await askYesNo(ui, `${t('understood')}: ${sumL}. ${t('isRight')}`, `${t('understood', null, 'hi')}: ${sumHi}. ${t('isRight', null, 'hi')}`);
        if (my !== session) return false;
        if (yn.answer === 'yes') { seg.confirmed = true; break; }
        if (yn.answer === 'no') {
          const fixed = yn.text ? applyCorrection(yn.text, seg.text) : null;
          if (fixed) { seg.text = fixed; seg.corrected = true; continue; }
          seg = null;
          break;
        }
        if (k >= 1) { seg.unconfirmed = true; break; }
      }
      if (!seg) { attempts++; continue; }
      elder.segments = elder.segments.filter((s) => s.q !== q.id).concat(seg);
      save();
      renderAnswers();
      return true;
    }
    return my === session;
  }

  async function run() {
    const my = session;
    if (!canListen()) { toast(micHelp(), 'warn', 7000); return; }
    $('#startT').hidden = true;
    $('#doneT').hidden = false;
    $('#repeatT').hidden = false;
    try {
      if (micSupported()) {
        await openMic();
        const nf = await measureNoise(600);
        if (nf > 0.035) await say('noisy');
      }
    } catch (e) { /* the browser recogniser may still work */ }
    if (!elder.consent || !elder.consent.given) {
      const yn = await askYesNo(ui, t('consent'), t('consent', null, 'hi'));
      if (my !== session) return;
      if (yn.answer !== 'yes') { await say('noConsent'); $('#startT').hidden = false; return; }
      const a = yn.wav ? await saveAudio(yn.wav) : null;
      elder.consent = { given: true, at: new Date().toISOString(), audio: a ? [a] : [] };
      save();
    }
    for (let i = 0; i < QUESTIONS.length; i++) {
      if (elder.segments.some((s) => s.q === QUESTIONS[i].id && s.text)) continue;
      const ok = await askQuestion(i, my);
      if (!ok || my !== session) { $('#startT').hidden = false; return; }
    }
    if (engine.config.translate && elder.segments.some((s) => s.text && hasIndic(s.text) && !s.en)) {
      ui.set('translating');
      await translateSegments(elder);
    }
    ui.set('thinking');
    elder.statement = await buildStatement(claim, elder, engine.config.llm);
    save();
    ui.set(null);
    if (my === session) location.hash = `#/claim/${id}/statement/${eIdx}`;
  }
  $('#startT').onclick = run;
  ui.btn.onclick = () => { if (currentListen) currentListen.stop(); else run(); };
}

async function playSegment(s) {
  if (!s) return;
  const parts = [...(s.origAudio || []), ...(s.audio || [])];
  if (!parts.length) { toast('Demo claim: no recording stored.', 'info'); return; }
  for (const p of parts) {
    const blob = await getBlob(p.id);
    const src = blob ? URL.createObjectURL(blob) : p.url ? `${p.url}?raw=1` : null;
    if (!src) continue;
    await new Promise((resolve) => { const a = new Audio(src); a.onended = resolve; a.onerror = resolve; a.play().catch(resolve); });
  }
}

// ===================== STATEMENT =====================
export function renderStatement(id, eIdx = 0) {
  const claim = getClaim(id);
  if (!claim) return notFound();
  const elder = claim.elders[eIdx];
  if (!elder) { location.hash = `#/claim/${id}/testimony/${eIdx}`; return; }
  if (!elder.statement) { elder.statement = buildStatementRules(claim, elder); putClaim(claim); }
  const st = elder.statement;
  const native = st.byLang[claim.lang] || st.byLang.gu;
  const en = claim.lang === 'en' ? [] : (st.byLang.en || []);
  const untranslated = claim.lang !== 'en' && elder.segments.some((s) => s.text && hasIndic(s.text) && !s.en);
  root().innerHTML = `<section class="screen statement">
    <a class="back" href="#/claim/${id}">← ${t('back')}</a>
    <h1>${bi('step1')}</h1>
    <p class="sub">${st.source === 'llm' ? 'Written by the AI model from the answers' : 'Written by built-in rules (no AI key needed)'} · ${LANGS[claim.lang].name}
      ${st.approved ? `<span class="badge ok">✓ ${t('approved')}</span>` : ''}</p>
    <ol class="sentences">${native.map((s, i) => `<li data-i="${i}">
        <p class="nat">${escapeHtml(s.text)}</p>
        ${en[i] && en[i].text ? `<p class="en">${escapeHtml(en[i].text)}</p>` : ''}
        ${s.segIds && s.segIds.length ? `<button type="button" class="link play" data-i="${i}">▶ ${t('heard')} · source audio</button>` : ''}
      </li>`).join('')}</ol>
    ${untranslated ? `<p class="hint small">The English lines are written from the facts the app understood. ${engine.config.translate ? 'Press “Rewrite” to add English translations of the quoted words.' : 'Set SARVAM_API_KEY (or an AI key) to add word-for-word English translations of the quotes.'}</p>` : ''}
    ${micBlock('smic')}
    <div class="row center">
      <button type="button" class="btn primary" id="readA">${bi('readApprove')}</button>
      <button type="button" class="btn ghost" id="rebuild">${bi('rebuild')}</button>
      <a class="btn" href="#/claim/${id}/walk">${bi('step2')} →</a>
    </div>
  </section>`;
  const ui = micUI($('#smic'));
  $$('.sentences .play').forEach((b) => {
    b.onclick = async () => {
      const s = native[Number(b.dataset.i)];
      for (const sid of s.segIds) await playSegment(elder.segments.find((x) => x.id === sid));
    };
  });
  $('#rebuild').onclick = async () => {
    if (engine.config.translate) { ui.set('translating'); await translateSegments(elder); ui.set(null); }
    elder.statement = await buildStatement(claim, elder, engine.config.llm);
    putClaim(claim);
    renderStatement(id, eIdx);
  };
  const go = async () => {
    const my = session;
    const hi = st.byLang.hi || [];
    await say('statementReady');
    for (let i = 0; i < native.length && my === session; i++) {
      const li = $(`.sentences li[data-i="${i}"]`);
      li && li.classList.add('reading');
      await speak(native[i].text, claim.lang, hi[i] ? { fallbackText: hi[i].text, fallbackLang: 'hi' } : {});
      li && li.classList.remove('reading');
    }
    if (my !== session) return;
    const yn = await askYesNo(ui, t('approveAsk'), t('approveAsk', null, 'hi'));
    if (my !== session) return;
    if (yn.answer === 'yes') {
      const a = yn.wav ? await saveAudio(yn.wav) : null;
      st.approved = true;
      st.approvedAt = new Date().toISOString();
      st.approvalAudio = a ? [a] : [];
      putClaim(claim);
      await say('approved');
      renderStatement(id, eIdx);
    }
  };
  $('#readA').onclick = go;
  ui.btn.onclick = go;
}

// ===================== BOUNDARY WALK =====================
export function renderWalk(id) {
  const claim = getClaim(id);
  if (!claim) return notFound();
  root().innerHTML = `<section class="screen walk">
    <a class="back" href="#/claim/${id}">← ${t('back')}</a>
    <h1>${bi('step2')}</h1>
    <p class="hint">${bi('walkStart')}</p>
    <div id="map" class="map"></div>
    <div class="walkstats" id="wstats"></div>
    ${micBlock('wmic')}
    <div class="row center">
      <button type="button" class="btn primary" id="gpsW">${bi('startWalk')}</button>
      <button type="button" class="btn" id="simW">${bi('simulateWalk')}</button>
      <button type="button" class="btn danger" id="stopW" hidden>${bi('stopWalk')}</button>
    </div>
    <ul class="landmarks" id="lms"></ul>
    <div class="row center"><a class="btn" href="#/claim/${id}/evidence">${bi('step3')} →</a></div>
  </section>`;
  const ui = micUI($('#wmic'));
  const m = makeMap($('#map'));
  if (!m) $('#map').innerHTML = fieldSvg(claim.walk, claim.lang);
  cleanups.push(() => { if (m) m.map.remove(); });

  let walk = claim.walk;
  let walking = false;
  let watchId = null;
  let simTimer = null;

  const paint = () => {
    if (m) drawWalk(m, walk, claim.lang);
    else $('#map').innerHTML = fieldSvg(walk, claim.lang);
    const pts = (walk && walk.points) || [];
    $('#wstats').innerHTML = walk
      ? `<span>${pts.length} GPS points</span><span>${Math.round(pathLengthM(pts))} m walked</span>${walk.closed ? `<span class="ok">${walk.acres} ${t('acres')} · ${tEn('acres')}</span>` : ''}${walk.simulated ? '<span>simulated</span>' : ''}${walk.lastAcc ? `<span>GPS ±${Math.round(walk.lastAcc)} m</span>` : ''}`
      : '';
    $('#lms').innerHTML = ((walk && walk.landmarks) || []).map((l) => `<li>📍 ${escapeHtml(l[claim.lang] || l.text || '')}${l.en ? ` <small>${escapeHtml(l.en)}</small>` : ''}</li>`).join('');
  };
  paint();
  if (m) setTimeout(() => m.map.invalidateSize(), 50);

  const setWalking = (on) => {
    walking = on;
    $('#gpsW').hidden = on;
    $('#simW').hidden = on;
    $('#stopW').hidden = !on;
  };

  const addLandmark = (lm) => {
    walk.landmarks.push(lm);
    claim.walk = walk;
    putClaim(claim);
    paint();
  };

  async function landmarkLoop(my) {
    if (!canListen()) return;
    while (walking && my === session) {
      ui.set('listening');
      const ctrl = listen({ lang: L(), maxMs: 15000, silenceMs: 1300, noSpeechMs: 20000, onInterim: (txt) => ui.live(txt), onWarn: warnFor });
      currentListen = ctrl;
      let r;
      try { r = await ctrl.promise; } catch (e) { ui.set(null); return; }
      ui.set(null);
      if (!walking || my !== session) return;
      const text = clean(r.text);
      if (text.length > 1) {
        caption(text, 'user');
        const last = walk.points[walk.points.length - 1];
        if (last) {
          const kind = landmarkKind(text);
          const audio = r.wav ? [await saveAudio(r.wav)] : [];
          addLandmark({ text, [claim.lang]: text, en: kind ? kind.en : '', kind: kind ? kind.kind : null, lat: last.lat, lng: last.lng, t: Date.now(), audio });
        }
      }
    }
  }

  async function finish(my) {
    if (!walking) return;
    setWalking(false);
    if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
    if (simTimer) { clearInterval(simTimer); simTimer = null; }
    if (currentListen) currentListen.stop();
    if (walk.points.length >= 3) {
      walk.closed = true;
      walk.areaSqm = areaSqm(walk.points);
      walk.acres = toAcres(walk.areaSqm);
    }
    walk.at = new Date().toISOString();
    claim.walk = walk;
    putClaim(claim);
    paint();
    if (my === session && walk.closed) await say('walkDone', { acres: walk.acres });
  }
  cleanups.push(() => {
    walking = false;
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    if (simTimer) clearInterval(simTimer);
  });

  $('#stopW').onclick = () => finish(session);

  $('#gpsW').onclick = async () => {
    if (!('geolocation' in navigator) || !window.isSecureContext) { toast('GPS needs an https:// link or localhost. Try "Simulate walk".', 'warn', 6000); return; }
    const my = session;
    walk = { simulated: false, closed: false, points: [], landmarks: [], at: new Date().toISOString() };
    setWalking(true);
    paint();
    await say('walkStart');
    watchId = navigator.geolocation.watchPosition((pos) => {
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, t: Date.now() };
      walk.lastAcc = p.acc;
      if (p.acc > 25) { paint(); return; }
      const prev = walk.points[walk.points.length - 1];
      if (prev && distM(prev, p) < 2) return;
      walk.points.push(p);
      paint();
      const len = pathLengthM(walk.points);
      if (walk.points.length > 8 && len > 100 && distM(walk.points[0], p) < 15) finish(my);
    }, (err) => toast(`GPS: ${err.message}`, 'warn'), { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    landmarkLoop(my);
  };

  $('#simW').onclick = async () => {
    const my = session;
    const track = demoTrack();
    walk = { simulated: true, closed: false, points: [], landmarks: [], at: new Date().toISOString() };
    setWalking(true);
    paint();
    await say('walkStart');
    if (my !== session) return;
    let i = 0;
    simTimer = setInterval(() => {
      if (!walking) return;
      if (i >= track.points.length) { finish(my); return; }
      walk.points.push(track.points[i]);
      const lm = track.landmarks.find((l) => l.i === i);
      if (lm) {
        addLandmark({ gu: lm.gu, hi: lm.hi, en: lm.en, text: lm[claim.lang], lat: track.points[i].lat, lng: track.points[i].lng, t: Date.now(), audio: [], scripted: true });
        caption(lm[claim.lang], 'user');
      } else if (i % 3 === 0) paint();
      i++;
    }, 140);
    landmarkLoop(my);
  };
}

// ===================== PHYSICAL EVIDENCE =====================
export function renderEvidence(id) {
  const claim = getClaim(id);
  if (!claim) return notFound();
  claim.evidence = claim.evidence || [];
  root().innerHTML = `<section class="screen evidence">
    <a class="back" href="#/claim/${id}">← ${t('back')}</a>
    <h1>${bi('step3')}</h1>
    <p class="hint">Rule 13 accepts physical attributes of occupation: wells, bunds, old trees, memorial stones, huts.</p>
    <input type="file" accept="image/*" capture="environment" id="photo" hidden>
    ${micBlock('emic')}
    <div class="row center">
      <button type="button" class="btn primary" id="addEv">📷 ${bi('addEvidence')}</button>
      <button type="button" class="btn ghost" id="voiceEv">🎙 Speak only</button>
    </div>
    <div class="evgrid" id="evgrid"></div>
    <div class="row center"><a class="btn" href="#/claim/${id}/file">${bi('step4')} →</a></div>
  </section>`;
  const ui = micUI($('#emic'));
  const paint = async () => {
    const items = await Promise.all(claim.evidence.map(async (ev) => {
      const blob = ev.photo ? await getBlob(ev.photo) : null;
      const img = blob ? `<img alt="" src="${URL.createObjectURL(blob)}">` : '<div class="noimg">no photo</div>';
      return `<figure>${img}<figcaption><b>${escapeHtml(ev[claim.lang] || ev.text || '')}</b>${ev.en ? `<small>${escapeHtml(ev.en)}</small>` : ''}
        ${ev.lat ? `<small>${ev.lat.toFixed(5)}, ${ev.lng.toFixed(5)}</small>` : ''}</figcaption></figure>`;
    }));
    $('#evgrid').innerHTML = items.join('') || '<p class="muted center">No evidence yet.</p>';
  };
  paint();

  async function capture(photoBlob) {
    const my = session;
    let photoId = null;
    if (photoBlob) { photoId = uid('img'); await putBlob(photoId, photoBlob); }
    await say('evidenceAsk');
    const r = await listenUI(ui, { lang: L(), maxMs: 12000, silenceMs: 1500 });
    if (my !== session) return;
    const text = clean(r.text);
    if (!text && !photoBlob) return;
    const kind = landmarkKind(text);
    const pos = await currentPosition();
    const c = pos || centroid((claim.walk && claim.walk.points) || []);
    claim.evidence.push({
      id: uid('ev'), kind: kind ? kind.kind : 'other', text, [claim.lang]: text || '—', en: kind ? kind.en : '',
      photo: photoId, lat: c ? c.lat : null, lng: c ? c.lng : null, audio: r.wav ? [await saveAudio(r.wav)] : [], at: new Date().toISOString()
    });
    putClaim(claim);
    paint();
  }
  $('#addEv').onclick = () => $('#photo').click();
  $('#photo').onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    await capture(await shrinkImage(f));
  };
  $('#voiceEv').onclick = () => { if (!canListen()) { toast(micHelp(), 'warn', 7000); return; } capture(null); };
  ui.btn.onclick = () => $('#voiceEv').click();
}

function currentPosition() {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator) || !window.isSecureContext) return resolve(null);
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), () => resolve(null), { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 });
  });
}

function shrinkImage(file, max = 1024) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => resolve(b || file), 'image/jpeg', 0.8);
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

// ===================== CLAIM FILE (print) =====================
export async function renderFile(id) {
  const claim = getClaim(id);
  if (!claim) return notFound();
  const lang = claim.lang;
  const elders = (claim.elders || []).filter((e) => e.statement);
  const approved = elders.filter((e) => e.statement.approved);
  const ev = claim.evidence || [];
  const types = (approved.length ? 1 : 0) + (ev.length ? 1 : 0);
  const origin = location.origin;
  const qr = (url) => `<img class="qr" alt="QR code" src="/api/qr?data=${encodeURIComponent(url)}">`;

  const elderHtml = elders.map((e, n) => {
    const nat = e.statement.byLang[lang] || [];
    const en = e.statement.byLang.en || [];
    const firstAudio = e.segments.map((s) => (s.origAudio && s.origAudio[0]) || (s.audio && s.audio[0])).find((a) => a && a.url);
    const qrUrl = firstAudio ? `${origin}${firstAudio.url}` : `${origin}/#/claim/${claim.id}/statement/${n}`;
    return `<div class="elder">
      <div class="elder-head"><div><h3>${n + 1}. ${escapeHtml(e.statement.fields.name || '—')}${e.statement.fields.name && hasIndic(e.statement.fields.name) ? ` (${escapeHtml(romanize(e.statement.fields.name))})` : ''}${e.statement.fields.age ? `, ${e.statement.fields.age}` : ''}</h3>
        <p class="small">${e.statement.approved ? `Read back and approved by voice on ${fmtDate(e.statement.approvedAt)}` : 'Not yet approved'} · consent ${e.consent && e.consent.given ? 'given by voice' : 'missing'} · written by ${e.statement.source === 'llm' ? 'AI model' : 'built-in rules'}</p></div>
        <figure class="qrbox">${qr(qrUrl)}<figcaption>${firstAudio ? 'Scan to hear the original voice' : 'Demo: no recording'}</figcaption></figure></div>
      ${lang === 'en' ? `<div lang="en">${nat.map((s) => `<p>${escapeHtml(s.text)}</p>`).join('')}</div>` : `<div class="cols"><div lang="${lang}">${nat.map((s) => `<p>${escapeHtml(s.text)}</p>`).join('')}</div>
      <div class="en" lang="en">${en.map((s) => `<p>${escapeHtml(s.text)}</p>`).join('')}</div></div>`}
      <p class="small">Recordings: ${e.segments.filter((s) => s.text).map((s) => `${s.q.toUpperCase()} ${fmtDate(s.at)}${s.interpreted ? ' (interpreted)' : ''}`).join(' · ')}</p>
    </div>`;
  }).join('') || '<p class="muted">No elder statement yet.</p>';

  const evPhotos = await Promise.all(ev.map(async (x) => {
    const blob = x.photo ? await getBlob(x.photo) : null;
    return `<figure>${blob ? `<img alt="" src="${URL.createObjectURL(blob)}">` : '<div class="noimg">photo not attached (demo)</div>'}
      <figcaption><b>${escapeHtml(x[lang] || x.text || '')}</b> ${x.en ? `· ${escapeHtml(x.en)}` : ''}${x.lat ? `<br><small>${x.lat.toFixed(5)}, ${x.lng.toFixed(5)}</small>` : ''}</figcaption></figure>`;
  }));

  const w = claim.walk;
  root().innerHTML = `<section class="screen file">
    <div class="toolbar no-print"><a class="back" href="#/claim/${id}">← ${t('back')}</a>
      <button type="button" class="btn primary" id="printF">🖨 ${bi('printFile')}</button></div>
    <article class="paper">
      <header class="ph"><h1 lang="${lang}">${{ gu: 'વન અધિકાર દાવો — પુરાવાની ફાઇલ', hi: 'वन अधिकार दावा — सबूत की फ़ाइल', en: 'Forest rights claim — evidence file' }[lang] || 'Forest rights claim — evidence file'}</h1>
        <p>Forest Rights Act, 2006 · Claim evidence file prepared from spoken testimony · Prototype, not an official form</p></header>
      <h2>A. Claimant</h2>
      <table class="kv">
        <tr><th>Claimant</th><td>${escapeHtml(claim.claimant.name)}${claim.claimant.nameEn ? ` (${escapeHtml(claim.claimant.nameEn)})` : ''}</td></tr>
        <tr><th>Village</th><td>${escapeHtml(claim.claimant.village || '—')}${claim.claimant.villageEn ? ` (${escapeHtml(claim.claimant.villageEn)})` : ''}</td></tr>
        <tr><th>District / State</th><td>${escapeHtml(claim.claimant.districtEn || claim.claimant.district || '—')} / ${escapeHtml(claim.claimant.state || 'Gujarat')}</td></tr>
        <tr><th>Nature of claim</th><td>Individual forest right: land held for self-cultivation (Section 3(1)(a))</td></tr>
        <tr><th>Extent (from boundary walk)</th><td>${w && w.closed ? `${w.acres} acres (${Math.round(w.areaSqm)} m²), ${w.points.length} GPS points${w.simulated ? ', simulated walk' : ''}` : 'Not mapped yet'}</td></tr>
      </table>
      <h2>B. Evidence checklist (Rule 13, at least two types)</h2>
      <ul class="check">
        <li class="${approved.length ? 'ok' : ''}">${approved.length ? '☑' : '☐'} Statement of elders, reduced in writing: ${approved.length} approved</li>
        <li class="${ev.length ? 'ok' : ''}">${ev.length ? '☑' : '☐'} Physical attributes of occupation (well, bund, trees, memorial stone): ${ev.length}</li>
        <li class="${w && w.closed ? 'ok' : ''}">${w && w.closed ? '☑' : '☐'} Boundary sketch from a GPS walk with spoken landmarks (supports field verification)</li>
      </ul>
      <p class="verdict ${types >= 2 ? 'ok' : 'warn'}">${types >= 2 ? `Ready: ${types} types of Rule 13 evidence` : 'Not ready: at least two types of evidence are needed'}</p>
      <h2>C. Statements of elders</h2>${elderHtml}
      <h2>D. Field boundary</h2>
      <div class="mapbox">${fieldSvg(w, lang)}</div>
      ${w && w.landmarks && w.landmarks.length ? `<table class="kv small"><tr><th>Spoken landmark</th><td>Location</td></tr>${w.landmarks.map((l) => `<tr><th>${escapeHtml(l[lang] || l.text || '')}${l.en ? ` (${escapeHtml(l.en)})` : ''}</th><td>${l.lat.toFixed(5)}, ${l.lng.toFixed(5)}</td></tr>`).join('')}</table>` : ''}
      <h2>E. Physical evidence</h2>
      <div class="evgrid print">${evPhotos.join('') || '<p class="muted">None yet.</p>'}</div>
      <div class="sign">
        <div><span></span>Claimant (signature or thumb impression)</div>
        <div><span></span>Elder (thumb impression)</div>
        <div><span></span>Forest Rights Committee member</div>
      </div>
      <footer class="pf">Prepared with Zameen ki Gawahi on ${fmtDate(new Date().toISOString())}. Every written sentence links to the original recording; nothing was typed on the elder's behalf.</footer>
    </article>
  </section>`;
  $('#printF').onclick = () => window.print();
  if (canListen() || 'speechSynthesis' in window) {
    const my = session;
    setTimeout(() => { if (my !== session) return; if (types >= 2) say('fileReady', { n: types }); else say('needTwo'); }, 300);
  }
}
