'use strict';

// Zameen ki Gawahi - small server.
// Serves the voice-first web app and, only when keys are set, proxies
// Sarvam speech APIs and an OpenAI-compatible LLM so keys never reach the browser.
// The app starts and works without any keys (browser speech + built-in rules).

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const QRCode = require('qrcode');

const PORT = Number(process.env.PORT) || 3000;
// Placeholder values copied from .env.example count as "not set".
function secret(name) {
  const v = String(process.env[name] || '').trim();
  return /^(your[-_]|<|changeme|xxx|placeholder)/i.test(v) ? '' : v;
}
const SARVAM_API_KEY = secret('SARVAM_API_KEY');
const SARVAM_STT_MODEL = (process.env.SARVAM_STT_MODEL || 'saaras:v3').trim();
const SARVAM_TTS_MODEL = (process.env.SARVAM_TTS_MODEL || 'bulbul:v3').trim();
const SARVAM_TTS_SPEAKER = (process.env.SARVAM_TTS_SPEAKER || 'priya').trim();
const SARVAM_TRANSLATE_MODEL = (process.env.SARVAM_TRANSLATE_MODEL || 'mayura:v1').trim();
const LLM_BASE_URL = secret('LLM_BASE_URL').replace(/\/+$/, '');
const LLM_API_KEY = secret('LLM_API_KEY');
const LLM_MODEL = secret('LLM_MODEL');
const RATE_LIMIT_PER_HOUR = Number(process.env.RATE_LIMIT_PER_HOUR) || 150;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const AUDIO_DIR = path.join(DATA_DIR, 'audio');

const llmReady = Boolean(LLM_BASE_URL && LLM_API_KEY && LLM_MODEL);

try {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
} catch (err) {
  console.warn('Could not create audio folder, recordings will stay in the browser only:', err.message);
}

const app = express();
app.disable('x-powered-by');

// ---------- tiny per-IP rate limit for paid APIs ----------
const hits = new Map();
function limiter(req, res, next) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local').toString().split(',')[0].trim();
  const now = Date.now();
  const windowStart = now - 60 * 60 * 1000;
  const list = (hits.get(ip) || []).filter((t) => t > windowStart);
  if (list.length >= RATE_LIMIT_PER_HOUR) {
    return res.status(429).json({ error: 'rate_limited', message: 'Too many requests from this device. Please try again later.' });
  }
  list.push(now);
  hits.set(ip, list);
  next();
}
setInterval(() => {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [ip, list] of hits) {
    const kept = list.filter((t) => t > cutoff);
    if (kept.length) hits.set(ip, kept); else hits.delete(ip);
  }
}, 10 * 60 * 1000).unref();

// ---------- health and config ----------
app.get('/healthz', (req, res) => res.type('text').send('ok'));

app.get('/api/config', (req, res) => {
  res.json({
    sarvam: Boolean(SARVAM_API_KEY),
    llm: llmReady,
    translate: Boolean(SARVAM_API_KEY || llmReady),
    sttModel: SARVAM_API_KEY ? SARVAM_STT_MODEL : null,
    ttsModel: SARVAM_API_KEY ? SARVAM_TTS_MODEL : null,
    version: '1.0.0'
  });
});

// ---------- speech to text (Sarvam Saaras) ----------
app.post('/api/stt', limiter, express.raw({ type: () => true, limit: '12mb' }), async (req, res) => {
  if (!SARVAM_API_KEY) {
    return res.status(501).json({ error: 'key_not_set', message: 'SARVAM_API_KEY is not set. Using browser speech instead.' });
  }
  const audio = req.body;
  if (!audio || !audio.length) return res.status(400).json({ error: 'no_audio' });
  const lang = /^[a-z]{2}-IN$|^unknown$/.test(String(req.query.lang || '')) ? String(req.query.lang) : 'unknown';

  const models = [...new Set([SARVAM_STT_MODEL, 'saaras:v3', 'saaras:v4', 'saarika:v2.5'])];
  let lastError = null;
  for (const model of models) {
    try {
      const form = new FormData();
      form.append('file', new Blob([audio], { type: 'audio/wav' }), 'speech.wav');
      form.append('model', model);
      if (model.startsWith('saaras')) form.append('mode', 'transcribe');
      form.append('language_code', lang);
      const r = await fetch('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        headers: { 'api-subscription-key': SARVAM_API_KEY },
        body: form
      });
      const text = await r.text();
      if (r.ok) {
        const j = JSON.parse(text);
        return res.json({ transcript: j.transcript || '', language: j.language_code || null, model });
      }
      lastError = { status: r.status, body: text.slice(0, 300), model };
      if ([401, 403, 429].includes(r.status)) break;
    } catch (err) {
      lastError = { status: 0, body: String(err.message || err), model };
    }
  }
  console.warn('STT failed:', lastError);
  res.status(502).json({ error: 'stt_failed', detail: lastError });
});

// ---------- text to speech (Sarvam Bulbul) ----------
app.post('/api/tts', limiter, express.json({ limit: '1mb' }), async (req, res) => {
  if (!SARVAM_API_KEY) {
    return res.status(501).json({ error: 'key_not_set', message: 'SARVAM_API_KEY is not set. Using browser voice instead.' });
  }
  const text = String((req.body && req.body.text) || '').slice(0, 2400);
  const lang = /^[a-z]{2}-IN$/.test(String(req.body && req.body.lang)) ? req.body.lang : 'hi-IN';
  if (!text.trim()) return res.status(400).json({ error: 'no_text' });

  const base = { text, model: SARVAM_TTS_MODEL, speaker: SARVAM_TTS_SPEAKER, pace: 0.85 };
  const bodies = [{ ...base, target_language_code: lang }, { ...base, language_code: lang }];
  let lastError = null;
  for (const body of bodies) {
    try {
      const r = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: { 'api-subscription-key': SARVAM_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const raw = await r.text();
      if (r.ok) {
        const j = JSON.parse(raw);
        const audio = Array.isArray(j.audios) ? j.audios[0] : null;
        if (audio) return res.json({ audio, mime: 'audio/wav' });
        lastError = { status: r.status, body: 'no audio in response' };
      } else {
        lastError = { status: r.status, body: raw.slice(0, 300) };
        if ([401, 403, 429].includes(r.status)) break;
      }
    } catch (err) {
      lastError = { status: 0, body: String(err.message || err) };
    }
  }
  console.warn('TTS failed:', lastError);
  res.status(502).json({ error: 'tts_failed', detail: lastError });
});

// ---------- formal statement writer (any OpenAI-compatible LLM) ----------
const STRUCTURE_PROMPT = `You turn an elder's spoken testimony into a formal written statement for a land claim under India's Forest Rights Act (Rule 13: "statement of elders, reduced in writing").
Rules:
- Never invent facts. Use only what is in the answers. If something is missing, leave it null or empty.
- Keep the elder's own words in quotation marks where you quote them.
- Write the statement in the language code given as "lang" (gu = Gujarati script, hi = Hindi in Devanagari), first person, simple and formal.
- Every statement sentence must list the segIds of the answers it comes from. The last sentence may say the statement was read back to the elder, with segIds [].
- Dates that are tied to events ("after the big drought") stay as spoken; set isApprox true and approxYear only if a year is clearly implied.
- The "en" text of every sentence must be entirely in English: translate the quoted words into English and write names and places in Latin script (e.g. Kamliben Gamit, Pipaldahad).
Return ONLY a JSON object with this shape:
{"name":string|null,"age":number|null,"relation":string|null,"relationEn":string|null,"female":boolean|null,
"years":[{"spoken":string,"approxYear":number|null,"isApprox":boolean}],
"landmarks":[{"native":string,"en":string}],"uses":[{"native":string,"en":string}],"witnesses":[string],
"statement":[{"native":string,"en":string,"segIds":[string]}]}`;

app.post('/api/structure', limiter, express.json({ limit: '1mb' }), async (req, res) => {
  if (!llmReady) {
    return res.status(501).json({ error: 'key_not_set', message: 'LLM_BASE_URL, LLM_API_KEY or LLM_MODEL is not set. Using built-in rules.' });
  }
  const body = req.body || {};
  const payload = {
    lang: body.lang === 'hi' ? 'hi' : 'gu',
    claimant: String(body.claimant || '').slice(0, 120),
    village: String(body.village || '').slice(0, 120),
    vocabulary: Array.isArray(body.vocab) ? body.vocab.slice(0, 50).map(String) : [],
    answers: Array.isArray(body.answers)
      ? body.answers.slice(0, 20).map((a) => ({ segId: String(a.segId), question: String(a.question || '').slice(0, 300), text: String(a.text || '').slice(0, 3000) }))
      : []
  };
  try {
    const r = await fetch(`${LLM_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${LLM_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: LLM_MODEL,
        temperature: 0.2,
        messages: [
          { role: 'system', content: STRUCTURE_PROMPT },
          { role: 'user', content: JSON.stringify(payload) }
        ]
      })
    });
    const raw = await r.text();
    if (!r.ok) {
      console.warn('LLM failed:', r.status, raw.slice(0, 300));
      return res.status(502).json({ error: 'llm_failed', status: r.status });
    }
    const j = JSON.parse(raw);
    const content = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return res.status(502).json({ error: 'llm_bad_output' });
    return res.json(JSON.parse(match[0]));
  } catch (err) {
    console.warn('LLM error:', err.message);
    return res.status(502).json({ error: 'llm_failed' });
  }
});

// ---------- translation of the elder's words into English (Sarvam Mayura, else the LLM) ----------
async function sarvamTranslate(text, source) {
  const chunks = [];
  let cur = '';
  for (const part of text.split(/(?<=[.!?।])\s+/)) {
    if ((cur + ' ' + part).trim().length > 900 && cur) { chunks.push(cur.trim()); cur = part; } else cur = `${cur} ${part}`;
  }
  if (cur.trim()) chunks.push(cur.trim());
  const out = [];
  for (const chunk of chunks) {
    const r = await fetch('https://api.sarvam.ai/translate', {
      method: 'POST',
      headers: { 'api-subscription-key': SARVAM_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: chunk.slice(0, 1000), source_language_code: source, target_language_code: 'en-IN', model: SARVAM_TRANSLATE_MODEL })
    });
    const raw = await r.text();
    if (!r.ok) throw new Error(`sarvam ${r.status}: ${raw.slice(0, 200)}`);
    const j = JSON.parse(raw);
    out.push(j.translated_text || j.output || j.translation || '');
  }
  return out.join(' ').trim();
}

async function llmTranslate(text) {
  const r = await fetch(`${LLM_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${LLM_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: LLM_MODEL,
      temperature: 0,
      messages: [
        { role: 'system', content: 'Translate the user text (Gujarati, Hindi or a mix, spoken by a village elder) into plain English. Keep the meaning exactly; do not add or explain anything. Write names in Latin script. Reply with the translation only.' },
        { role: 'user', content: text }
      ]
    })
  });
  if (!r.ok) throw new Error(`llm ${r.status}`);
  const j = await r.json();
  return String((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '').trim();
}

app.post('/api/translate', limiter, express.json({ limit: '256kb' }), async (req, res) => {
  const text = String((req.body && req.body.text) || '').slice(0, 4000).trim();
  const source = /^[a-z]{2}-IN$/.test(String(req.body && req.body.source)) ? req.body.source : 'auto';
  if (!text) return res.status(400).json({ error: 'no_text' });
  if (!SARVAM_API_KEY && !llmReady) {
    return res.status(501).json({ error: 'key_not_set', message: 'Set SARVAM_API_KEY or an LLM to translate quotes into English.' });
  }
  if (SARVAM_API_KEY) {
    try { const t = await sarvamTranslate(text, source); if (t) return res.json({ text: t, by: 'sarvam' }); } catch (err) { console.warn('Translate (Sarvam) failed:', err.message); }
  }
  if (llmReady) {
    try { const t = await llmTranslate(text); if (t) return res.json({ text: t, by: 'llm' }); } catch (err) { console.warn('Translate (LLM) failed:', err.message); }
  }
  res.status(502).json({ error: 'translate_failed' });
});

// ---------- audio evidence store (so QR codes on the printed file can play the recording) ----------
app.post('/api/audio', express.raw({ type: () => true, limit: '12mb' }), (req, res) => {
  const audio = req.body;
  if (!audio || !audio.length) return res.status(400).json({ error: 'no_audio' });
  const id = crypto.randomBytes(8).toString('hex');
  fs.writeFile(path.join(AUDIO_DIR, `${id}.wav`), audio, (err) => {
    if (err) return res.status(500).json({ error: 'save_failed' });
    res.json({ id, url: `/a/${id}` });
  });
});

app.delete('/api/audio/:id', (req, res) => {
  const id = String(req.params.id);
  if (!/^[a-f0-9]{16}$/.test(id)) return res.status(400).json({ error: 'bad_id' });
  fs.unlink(path.join(AUDIO_DIR, `${id}.wav`), () => res.json({ deleted: true }));
});

app.get('/a/:id', (req, res) => {
  const id = String(req.params.id);
  if (!/^[a-f0-9]{16}$/.test(id)) return res.status(404).send(audioMissingPage());
  const file = path.join(AUDIO_DIR, `${id}.wav`);
  if (!fs.existsSync(file)) return res.status(404).send(audioMissingPage());
  if (req.query.raw === '1') return res.type('audio/wav').sendFile(file);
  res.send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gawahi recording</title><body style="font-family:system-ui;padding:24px;max-width:560px;margin:auto;background:#f6f1e7">
<h2 style="color:#2f4f2f">Original recording / મૂળ રેકોર્ડિંગ / मूल रिकॉर्डिंग</h2>
<p>This is the elder's own voice that the written statement was made from.</p>
<audio controls autoplay src="/a/${id}?raw=1" style="width:100%"></audio></body>`);
});

function audioMissingPage() {
  return `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:24px">
<h3>Recording not on this server</h3><p>Demo claims have no recordings. Real recordings are kept by the Gram Sabha's copy of the app.</p></body>`;
}

// ---------- QR codes for the printed claim file ----------
app.get('/api/qr', async (req, res) => {
  const data = String(req.query.data || '').slice(0, 500);
  if (!data) return res.status(400).send('missing data');
  try {
    const svg = await QRCode.toString(data, { type: 'svg', margin: 1, width: 120, errorCorrectionLevel: 'M' });
    res.type('image/svg+xml').send(svg);
  } catch (err) {
    res.status(500).send('qr failed');
  }
});

// ---------- static app ----------
const leafletDist = path.join(path.dirname(require.resolve('leaflet/package.json')), 'dist');
app.use('/vendor/leaflet', express.static(leafletDist, { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not_found' });
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Zameen ki Gawahi is running on http://localhost:${PORT}`);
  console.log(`Sarvam speech: ${SARVAM_API_KEY ? 'key set' : 'key not set (browser speech will be used)'}`);
  console.log(`AI statement writer: ${llmReady ? 'configured' : 'not set (built-in rules will be used)'}`);
});
