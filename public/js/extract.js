// Turns spoken answers into structured facts and a formal elder's statement.
// Works with no keys (rules below) in Gujarati, Hindi and English. If the server has an AI model
// configured, it is tried first and every sentence it returns must point back to the answers it came from.

const WORD = '[\\p{L}\\p{M}]+';
const INDIC = /[ऀ-ॿ઀-૿]/;

export function normDigits(s) {
  return String(s || '')
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[૦-૯]/g, (d) => String(d.charCodeAt(0) - 0x0ae6));
}
export function clean(s) {
  return normDigits(s).normalize('NFC').replace(/\s+/g, ' ').trim();
}
export function hasIndic(s) { return INDIC.test(String(s || '')); }

// ---------- romanising Gujarati and Devanagari (names, places) ----------
const VOWELS = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऍ': 'e', 'ऑ': 'o' };
const SIGNS = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॅ': 'e', 'ॉ': 'o' };
const CONS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h'
};
const NUKTA = { 'ड': 'r', 'ढ': 'rh', 'ज': 'z', 'फ': 'f', 'क': 'q', 'ग': 'g', 'ख': 'kh' };

function toDevanagari(ch) {
  const c = ch.charCodeAt(0);
  return c >= 0x0a80 && c <= 0x0aff ? String.fromCharCode(c - 0x180) : ch;
}

function romanizeWord(word) {
  const chars = [...word.normalize('NFC')].map(toDevanagari);
  const syl = []; // { c: consonant cluster, v: vowel, inherent: bool }
  let cluster = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (CONS[ch]) {
      let r = CONS[ch];
      if (chars[i + 1] === '़') { r = NUKTA[ch] || r; i++; }
      cluster += r;
      const nx = chars[i + 1];
      if (nx === '्') { i++; continue; }
      if (SIGNS[nx]) { syl.push({ c: cluster, v: SIGNS[nx], inherent: false }); i++; }
      else syl.push({ c: cluster, v: 'a', inherent: true });
      cluster = '';
    } else if (VOWELS[ch]) {
      syl.push({ c: cluster, v: VOWELS[ch], inherent: false });
      cluster = '';
    } else if (ch === 'ं' || ch === 'ँ') {
      if (syl.length) syl[syl.length - 1].v += 'n';
    } else if (ch === 'ः') {
      if (syl.length) syl[syl.length - 1].v += 'h';
    } else if (ch === '।') {
      syl.push({ c: cluster, v: '.', inherent: false });
      cluster = '';
    } else if (!/[ऀ-ॿ]/.test(ch)) {
      syl.push({ c: cluster, v: ch, inherent: false });
      cluster = '';
    }
  }
  if (cluster) syl.push({ c: cluster, v: '', inherent: false });
  const n = syl.length;
  // drop the final inherent vowel; drop a middle one before a syllable with its own vowel sign
  if (n > 1 && syl[n - 1].inherent) syl[n - 1].v = '';
  let prevDropped = false;
  for (let i = 1; i < n - 1; i++) {
    const s = syl[i];
    const next = syl[i + 1];
    const lastC = ['ch', 'k', 'g', 'j', 't', 'd', 'p', 'b'].find((x) => s.c.endsWith(x));
    const wouldAspirate = next.c.startsWith('h') && Boolean(lastC);
    if (s.inherent && !next.inherent && next.c && !prevDropped && !wouldAspirate && s.v === 'a') {
      s.v = '';
      prevDropped = true;
    } else prevDropped = false;
  }
  const out = syl.map((s) => s.c + s.v).join('');
  return out.charAt(0).toUpperCase() + out.slice(1);
}

export function romanize(text) {
  const s = clean(text);
  if (!hasIndic(s)) return s;
  return s.split(/(\s+|[,.;:!?“”"'()-])/).map((w) => (hasIndic(w) ? romanizeWord(w) : w)).join('');
}

// ---------- vocabulary ----------
const STOP = new Set(['है', 'हैं', 'हूँ', 'हूं', 'था', 'थी', 'छे', 'છે', 'છું', 'હતો', 'હતી', 'मेरा', 'मेरी', 'मेरो', 'મારું', 'મારુ', 'મારો', 'નામ', 'नाम', 'उम्र', 'उमर', 'ઉંમર', 'ઉમર', 'साल', 'वर्ष', 'वरस', 'વર્ષ', 'વરસ', 'और', 'અને', 'का', 'की', 'के', 'નું', 'ની', 'નો', 'मैं', 'હું', 'जी', 'तो', 'તો', 'આ', 'यह', 'ये', 'नया', 'नवा', 'નવો', 'दावा', 'દાવો', 'दावेदार', 'દાવેદાર', 'गाँव', 'गांव', 'गाव', 'ગામ',
  'village', 'name', 'my', 'is', 'claim', 'new', 'naya', 'dava', 'navo', 'davo', 'gaon', 'gam', 'i', 'am', 'the', 'and', 'from', 'of', 'a', 'it', 'its', "it's", 'years', 'year', 'old', 'age', 'aged', 'called', 'me', 'this', 'claimant']);

function firstWords(s, n) {
  const w = clean(s).split(' ');
  return w.slice(0, n).join(' ') + (w.length > n ? '…' : '');
}

function stripStop(phrase) {
  const out = [];
  for (const w of clean(phrase).split(/[\s,।.]+/)) {
    if (!w) continue;
    if (STOP.has(w.toLowerCase()) || /\d/.test(w)) { if (out.length) break; else continue; }
    out.push(w);
    if (out.length >= 3) break;
  }
  return out.join(' ') || null;
}

const cap = (s) => (s ? s.replace(/(^|\s)([a-z])/g, (m, a, b) => a + b.toUpperCase()) : s);

// "Naya dava, Raman Gamit, gaon Pipaldahad" / "New claim, Raman Gamit, village Pipaldahad" -> { name, village }
export function parseNewClaim(text) {
  const s = clean(text).replace(/नया दावा|नवा दावा|નવો દાવો|naya dava|navo davo|new claim/giu, ' ');
  const vm = s.match(new RegExp(`(?:^|[\\s,।])(?:गाँव|गांव|गाव|गाम|ગામ|gaon|gam|village)(?:\\s*का नाम|\\s*નું નામ)?\\s*[:,-]?\\s+(${WORD}(?:\\s+${WORD})?)`, 'iu'));
  let village = vm ? stripStop(vm[1]) : null;
  const before = vm ? s.slice(0, vm.index) : s;
  let name = stripStop(before.replace(/नाम|નામ/gu, ' '));
  if (!name && !vm) {
    const parts = s.split(/[,।]/).map((p) => stripStop(p)).filter(Boolean);
    name = parts[0] || null;
    village = village || parts[1] || null;
  }
  return { name: cap(name), village: cap(village) };
}

export function extractNameAge(text) {
  const s = clean(text);
  const nums = [...s.matchAll(/\d{2,3}/g)].map((m) => Number(m[0])).filter((n) => n >= 18 && n <= 120);
  const age = nums.length ? nums[0] : null;
  let name = null;
  const nm = s.match(new RegExp(`(?:नाम|નામ|naam|name is|name)\\s*(?:है|छे|છે|is)?\\s*(${WORD}(?:\\s+${WORD}){0,2})`, 'iu'))
    || s.match(new RegExp(`(?:^|\\s)(?:i am|i'm|this is)\\s+(${WORD}(?:\\s+${WORD}){0,2})`, 'iu'));
  if (nm) name = stripStop(nm[1]);
  if (!name) name = stripStop(s);
  return { name: cap(name), age };
}

const REL = [
  { re: /पत्नी|घरवाली|ઘરવાળી|પત્ની|\bwife\b/iu, gu: 'પત્ની', hi: 'पत्नी', en: 'wife', f: true },
  { re: /दादी|आजी|દાદી|આજી|\bgrand ?mother\b|\bgranny\b/iu, gu: 'દાદી', hi: 'दादी', en: 'grandmother', f: true },
  { re: /सास|સાસુ|\bmother[- ]in[- ]law\b/iu, gu: 'સાસુ', hi: 'सास', en: 'mother-in-law', f: true },
  { re: /(^|\s)(माँ|मां|माता|अम्मा|આઈ|મા|બા|માતા)(?=$|\s|,|।|\.)|\bmother\b|\bmom\b/iu, gu: 'માતા', hi: 'माँ', en: 'mother', f: true },
  { re: /दादा|आजा|દાદા|\bgrand ?father\b/iu, gu: 'દાદા', hi: 'दादा', en: 'grandfather', f: false },
  { re: /पिता|बापू|बाप|બાપુ|પિતા|બાપ|\bfather\b/iu, gu: 'પિતા', hi: 'पिता', en: 'father', f: false },
  { re: /चाची|काकी|કાકી|\baunt\b/iu, gu: 'કાકી', hi: 'चाची', en: 'aunt', f: true },
  { re: /चाचा|काका|કાકા|\buncle\b/iu, gu: 'કાકા', hi: 'चाचा', en: 'uncle', f: false },
  { re: /(^|\s)(बहन|बहिन|બહેન)(?=$|\s|,|।|\.)|\bsister\b/iu, gu: 'બહેન', hi: 'बहन', en: 'sister', f: true },
  { re: /(^|\s)(भाई|ભાઈ)(?=$|\s|,|।|\.)|\bbrother\b/iu, gu: 'ભાઈ', hi: 'भाई', en: 'brother', f: false },
  { re: /पड़ोसी|पडोसी|પાડોશી|પડોશી|\bneighbou?r\b/iu, gu: 'પાડોશી', hi: 'पड़ोसी', en: 'neighbour', f: null },
  { re: /बेटा|बेटे|દીકરો|છોકરો|\bson\b/iu, son: true, gu: 'દીકરો', hi: 'बेटा', en: 'son', f: null },
  { re: /बेटी|દીકરી|\bdaughter\b/iu, daughter: true, gu: 'દીકરી', hi: 'बेटी', en: 'daughter', f: null }
];

export function extractRelation(text) {
  const s = clean(text);
  for (const r of REL) if (r.re.test(s)) return { gu: r.gu, hi: r.hi, en: r.en, f: r.f, son: Boolean(r.son), daughter: Boolean(r.daughter) };
  return null;
}

const EVENTS = [
  { re: /अकाल|दुकाल|सूखा|દુકાળ|દુષ્કાળ|\bdrought\b|\bfamine\b/iu, gu: 'મોટા દુકાળના સમયથી (જેમ કહ્યું)', hi: 'बड़े अकाल के समय से (जैसा कहा)', en: 'from the time of the big drought (as stated)' },
  { re: /आज़ादी|आजादी|આઝાદી|\bindependence\b/iu, year: 1947, gu: 'આઝાદીના સમયથી (આશરે 1947)', hi: 'आज़ादी के समय से (लगभग 1947)', en: 'from around Independence (c. 1947)' },
  { re: /(सड़क|सडक|रास्ता|રસ્તો|સડક|રોડ)[^।.,]{0,25}(नहीं|नही|નહોતો|નહોતી|ન હતો|નહીં)|no road|before the road|road was not/iu, gu: 'રસ્તો બન્યો તે પહેલાંથી', hi: 'सड़क बनने से पहले से', en: 'since before the road was built (as stated)' },
  { re: /(बिजली|વીજળી|લાઇટ)[^।.,]{0,25}(नहीं|नही|નહોતી|નહીં)|no electricity|before electricity/iu, gu: 'વીજળી આવી તે પહેલાંથી', hi: 'बिजली आने से पहले से', en: 'since before electricity came (as stated)' }
];

export function extractYears(text) {
  const s = clean(text);
  const out = [];
  const now = new Date().getFullYear();
  for (const m of s.matchAll(/\b(1[89]\d\d|20[0-2]\d)\b/g)) {
    const y = Number(m[1]);
    out.push({ spoken: m[0], approxYear: y, isApprox: false, gu: `${y} (જેમ કહ્યું)`, hi: `${y} (जैसा कहा)`, en: `${y} (as stated)` });
  }
  const yearsAgo = [
    ...[...s.matchAll(/(\d{1,3})\s*(साल|वर्ष|बरस|વર્ષ|વરસ)\s*(से|पहले|पहिले|થી|પહેલા|પહેલાં)/gu)].map((m) => ({ n: Number(m[1]), spoken: m[0] })),
    ...[...s.matchAll(/(?:for|since|past)\s+(?:about\s+)?(\d{1,3})\s*years|(\d{1,3})\s*years\s*(?:ago|back)/giu)].map((m) => ({ n: Number(m[1] || m[2]), spoken: m[0] }))
  ];
  for (const { n, spoken } of yearsAgo) {
    if (n > 0 && n < 150) {
      const y = now - n;
      out.push({ spoken, approxYear: y, isApprox: true, gu: `આશરે ${n} વર્ષથી (આશરે ${y})`, hi: `लगभग ${n} साल से (लगभग ${y})`, en: `for about ${n} years (c. ${y})` });
    }
  }
  for (const e of EVENTS) {
    const m = s.match(e.re);
    if (m) out.push({ spoken: m[0], approxYear: e.year || null, isApprox: true, gu: e.gu, hi: e.hi, en: e.en });
  }
  return out;
}

export const LANDMARKS = [
  { re: /महुआ|महुए|મહુડ|\bmahua\b|\bmahuda\b/iu, gu: 'મહુડાનું ઝાડ', hi: 'महुआ का पेड़', en: 'mahua tree', kind: 'tree' },
  { re: /आम का|आम के|आंबा|આંબો|આંબા|\bmango\b/iu, gu: 'આંબો', hi: 'आम का पेड़', en: 'mango tree', kind: 'tree' },
  { re: /सागौन|सागवान|સાગ|\bteak\b/iu, gu: 'સાગનું ઝાડ', hi: 'सागौन का पेड़', en: 'teak tree', kind: 'tree' },
  { re: /पीपल|પીપળ|\bpeepal\b|\bpipal\b/iu, gu: 'પીપળો', hi: 'पीपल', en: 'peepal tree', kind: 'tree' },
  { re: /बरगद|વડલો|વડનું|\bbanyan\b/iu, gu: 'વડલો', hi: 'बरगद', en: 'banyan tree', kind: 'tree' },
  { re: /इमली|આંબલી|\btamarind\b/iu, gu: 'આંબલી', hi: 'इमली', en: 'tamarind tree', kind: 'tree' },
  { re: /नाला|नाले|नाली|નાળ|વોંકળ|ખાડી|\bstream\b|\bnala\b|\bnallah\b|\bbrook\b|\bcanal\b/iu, gu: 'નાળું', hi: 'नाला', en: 'stream', kind: 'water' },
  { re: /नदी|નદી|\briver\b/iu, gu: 'નદી', hi: 'नदी', en: 'river', kind: 'water' },
  { re: /तालाब|તળાવ|\bpond\b|\blake\b/iu, gu: 'તળાવ', hi: 'तालाब', en: 'pond', kind: 'water' },
  { re: /कुआँ|कुआं|कुंआ|कुएँ|कुएं|કૂવ|કુવ|\bwell\b/iu, gu: 'કૂવો', hi: 'कुआँ', en: 'well', kind: 'well' },
  { re: /मेड़|मेढ़|मेंड|पाळ|પાળ|બંધ|\bbund\b|\bridge\b|\bembankment\b/iu, gu: 'પાળ', hi: 'मेड़', en: 'field bund', kind: 'bund' },
  { re: /समाधि|कब्र|खांभी|સમાધિ|ખાંભ|\bgrave\b|\bmemorial\b|\btomb\b|\bkhambhi\b/iu, gu: 'ખાંભી / સમાધિ', hi: 'समाधि / खांभी', en: 'memorial stone or grave', kind: 'grave' },
  { re: /मंदिर|देवस्थान|મંદિર|દેવસ્થાન|\btemple\b|\bshrine\b/iu, gu: 'દેવસ્થાન', hi: 'देवस्थान', en: 'shrine', kind: 'shrine' },
  { re: /पत्थर|चट्टान|પથ્થર|ખડક|\brock\b|\bboulder\b|\bbig stone\b/iu, gu: 'મોટો પથ્થર', hi: 'बड़ा पत्थर', en: 'large rock', kind: 'rock' },
  { re: /पहाड़ी|टेकरी|ટેકરી|ડુંગર|\bhill\b|\bhillock\b/iu, gu: 'ટેકરી', hi: 'पहाड़ी', en: 'hillock', kind: 'hill' },
  { re: /सड़क|सडक|रास्ता|पगडंडी|રસ્તો|રોડ|કેડી|\broad\b|\bpath\b|\btrack\b/iu, gu: 'રસ્તો', hi: 'रास्ता', en: 'path or road', kind: 'path' },
  { re: /झोपड़ी|ઝૂંપડી|(^|\s)(घर|ઘર)(?=$|\s|,|।|\.)|\bhouse\b|\bhut\b/iu, gu: 'ઘર', hi: 'घर', en: 'house', kind: 'house' }
];

const USES = [
  { re: /नागली|नाचनी|रागी|નાગલી|\bnagli\b|\bragi\b|\bmillet\b/iu, gu: 'નાગલી', hi: 'नागली (रागी)', en: 'finger millet (nagli)' },
  { re: /मक्का|मकई|મકાઈ|\bmaize\b|\bcorn\b/iu, gu: 'મકાઈ', hi: 'मक्का', en: 'maize' },
  { re: /धान|चावल|ડાંગર|ભાત|\bpaddy\b|\brice\b/iu, gu: 'ડાંગર', hi: 'धान', en: 'paddy' },
  { re: /उड़द|उडद|અડદ|\burad\b|\bblack gram\b/iu, gu: 'અડદ', hi: 'उड़द', en: 'black gram (urad)' },
  { re: /ज्वार|જુવાર|\bjowar\b|\bsorghum\b/iu, gu: 'જુવાર', hi: 'ज्वार', en: 'sorghum' },
  { re: /बाजरा|બાજરી|\bbajra\b/iu, gu: 'બાજરી', hi: 'बाजरा', en: 'pearl millet' },
  { re: /मूंगफली|મગફળી|\bgroundnut\b|\bpeanut/iu, gu: 'મગફળી', hi: 'मूंगफली', en: 'groundnut' },
  { re: /वरई|વરી|વરઈ|\bvari\b/iu, gu: 'વરી', hi: 'वरई', en: 'little millet (vari)' },
  { re: /चना|ચણા|\bchickpea\b/iu, gu: 'ચણા', hi: 'चना', en: 'chickpea' },
  { re: /सब्ज़ी|सब्जी|શાકભાજી|\bvegetable/iu, gu: 'શાકભાજી', hi: 'सब्ज़ी', en: 'vegetables' },
  { re: /चराई|चराते|ઢોર|ચરાઈ|ચરાવ|\bgrazing\b|\bcattle\b|\bgoats\b/iu, gu: 'ઢોર ચરાવવા', hi: 'पशु चराई', en: 'grazing cattle' }
];

function matchLexicon(text, lex) {
  const s = clean(text);
  const out = [];
  for (const item of lex) if (item.re.test(s)) out.push({ gu: item.gu, hi: item.hi, en: item.en, kind: item.kind });
  return out;
}
export const extractLandmarks = (t) => matchLexicon(t, LANDMARKS);
export const extractUses = (t) => matchLexicon(t, USES);

export function landmarkKind(text) {
  const m = extractLandmarks(text);
  return m.length ? m[0] : null;
}

export function extractWitnesses(text, exclude = []) {
  const s = clean(text);
  const out = [];
  const re = /([\p{L}\p{M}]+)\s?(भाई|बाई|काका|जी|ભાઈ|બેન|બાઈ|કાકા|bhai|ben|bai|kaka|ji)(?=[\s,।.]|$)/giu;
  for (const m of s.matchAll(re)) {
    if (/^(and|or|the)$/i.test(m[1])) continue;
    const joined = /[઀-૿]/.test(m[0]) ? `${m[1]}${m[2]}` : `${cap(m[1])} ${m[2].toLowerCase() === m[2] && !hasIndic(m[2]) ? m[2] : m[2]}`;
    if (!exclude.some((x) => x && joined.includes(x)) && !out.includes(joined)) out.push(joined);
  }
  return out;
}

// "Ramu nahi, Ramji" / "not mango, tamarind" -> replace that word in the earlier answer
export function applyCorrection(reply, previous) {
  const s = clean(reply);
  let wrong;
  let right;
  const en = s.match(/\bnot\s+(?:the\s+)?([\p{L}\p{M}\d]+)[,\s]+(?:but\s+|it'?s\s+|it is\s+)?([\p{L}\p{M}\d]+)/iu);
  const ind = s.match(/([\p{L}\p{M}\d]+)\s*(?:नहीं|नही|નહીં|નહિ|nahi|nahin)[,\s]+([\p{L}\p{M}\d]+)/iu);
  if (en) [, wrong, right] = en;
  else if (ind) [, wrong, right] = ind;
  else return null;
  const prev = String(previous);
  const idx = prev.toLowerCase().indexOf(wrong.toLowerCase());
  if (idx < 0) return null;
  return prev.slice(0, idx) + right + prev.slice(idx + wrong.length);
}

export function computeFields(segments) {
  const by = (q) => segments.filter((s) => s.q === q && s.text).map((s) => s.text).join(' ');
  const na = extractNameAge(by('q1'));
  const relation = extractRelation(by('q2'));
  const femaleByName = /बेन|बाई|देवी|બેન|બાઈ|દેવી|ben\b|bai\b|devi\b/iu.test(na.name || '');
  const female = relation && relation.f !== null && relation.f !== undefined ? relation.f : femaleByName;
  const all = segments.map((s) => s.text || '').join(' ');
  return {
    name: na.name,
    age: na.age,
    relation,
    female: Boolean(female),
    years: extractYears(by('q3')),
    landmarks: extractLandmarks(by('q4')),
    uses: extractUses(all),
    witnesses: extractWitnesses(by('q5'), [na.name])
  };
}

const YEARS_WORD = { gu: 'વર્ષ', hi: 'वर्ष', en: 'years' };

// One spoken line to repeat back after each answer.
export function summarize(q, text, lang) {
  const quote = firstWords(text, 10);
  const join = (arr) => arr.map((x) => x[lang] || x.en).join(', ');
  if (q === 'q1') {
    const { name, age } = extractNameAge(text);
    if (!name && !age) return quote;
    return [name, age ? `${age} ${YEARS_WORD[lang] || 'years'}` : null].filter(Boolean).join(', ');
  }
  if (q === 'q2') { const r = extractRelation(text); return r ? r[lang] || r.en : quote; }
  if (q === 'q3') { const y = extractYears(text); return y.length ? `${join(y)}. ${quote}` : quote; }
  if (q === 'q4') {
    const l = extractLandmarks(text);
    const u = extractUses(text);
    const parts = [l.length ? join(l) : null, u.length ? join(u) : null].filter(Boolean);
    return parts.length ? parts.join('; ') : quote;
  }
  if (q === 'q5') { const w = extractWitnesses(text); return w.length ? w.join(', ') : quote; }
  return quote;
}

// ---------- formal statement (rules) ----------
const LANG_NAME = { gu: 'Gujarati', hi: 'Hindi', en: 'English' };

function sentenceSet(claim, elder, L) {
  const f = computeFields(elder.segments);
  const seg = (q) => elder.segments.find((s) => s.q === q && s.text);
  const isEn = L === 'en';
  const village = isEn ? (claim.claimant.villageEn || romanize(claim.claimant.village) || '—') : (claim.claimant.village || '—');
  const claimant = isEn ? (claim.claimant.nameEn || romanize(claim.claimant.name) || '—') : (claim.claimant.name || '—');
  const name = isEn ? (romanize(f.name) || '—') : (f.name || '—');
  const fem = f.female;
  const list = (arr) => arr.map((x) => x[L] || x.en).join(', ');
  const spokenIn = LANG_NAME[elder.lang] || LANG_NAME[claim.lang] || 'their own language';
  // The elder's words in English: as spoken if already English, else the stored translation, else nothing.
  const quoteEn = (s) => (!s ? null : !hasIndic(s.text) ? clean(s.text) : s.en ? clean(s.en) : null);
  const quote = (s) => (isEn ? quoteEn(s) : clean(s.text));
  const translatedNote = (s) => (isEn && s && hasIndic(s.text) && s.en ? ` (translated from ${spokenIn})` : '');
  const out = [];

  const s1 = seg('q1');
  if (s1) {
    out.push({
      segIds: [s1.id],
      text: {
        gu: `હું, ${name}${f.age ? `, ઉંમર આશરે ${f.age} વર્ષ` : ''}, ગામ ${village}${fem ? 'ની' : 'નો'} રહેવાસી, આ નિવેદન આપું છું.`,
        hi: `मैं, ${name}${f.age ? `, उम्र लगभग ${f.age} वर्ष` : ''}, ग्राम ${village} ${fem ? 'की' : 'का'} निवासी, यह बयान ${fem ? 'देती' : 'देता'} हूँ।`,
        en: `I, ${name}${f.age ? `, aged about ${f.age}` : ''}, resident of village ${village}, make this statement.`
      }[L]
    });
  }
  const s2 = seg('q2');
  if (s2) {
    const r = f.relation;
    let text;
    if (r && (r.son || r.daughter)) {
      text = {
        gu: `દાવેદાર ${claimant} ${r.son ? 'મારો દીકરો' : 'મારી દીકરી'} છે.`,
        hi: `दावेदार ${claimant} ${r.son ? 'मेरा बेटा है' : 'मेरी बेटी है'}।`,
        en: `The claimant ${claimant} is my ${r.son ? 'son' : 'daughter'}.`
      }[L];
    } else if (r) {
      text = {
        gu: `હું દાવેદાર ${claimant}${r.f ? 'ની' : 'નો'} ${r.gu} છું.`,
        hi: `मैं दावेदार ${claimant} ${r.f ? 'की' : 'का'} ${r.hi} हूँ।`,
        en: `I am the ${r.en} of the claimant ${claimant}.`
      }[L];
    } else {
      const q = quote(s2);
      text = {
        gu: `દાવેદાર સાથેના સંબંધ વિશે મેં કહ્યું: “${q}”`,
        hi: `दावेदार से रिश्ते के बारे में मैंने कहा: “${q}”`,
        en: q ? `About my relation to the claimant ${claimant}, I said${translatedNote(s2)}: “${q}”` : `I stated my relation to the claimant ${claimant} in my own words (recorded in ${spokenIn}).`
      }[L];
    }
    out.push({ segIds: [s2.id], text });
  }
  const s3 = seg('q3');
  if (s3) {
    const yrs = f.years.length ? list(f.years) : '';
    const q = quote(s3);
    out.push({
      segIds: [s3.id],
      text: {
        gu: `આ જમીન વિશે મારા પોતાના શબ્દોમાં: “${q}”${yrs ? ` સમય: ${yrs}.` : ''}`,
        hi: `इस ज़मीन के बारे में मेरे अपने शब्दों में: “${q}”${yrs ? ` समय: ${yrs}।` : ''}`,
        en: q
          ? `About this land, in my own words${translatedNote(s3)}: “${q}”${yrs ? ` Time: ${yrs}.` : ''}`
          : `I described in my own words, in ${spokenIn}, how my family came to farm this land.${yrs ? ` Time: ${yrs}.` : ''}`
      }[L]
    });
  }
  const s4 = seg('q4');
  if (s4) {
    const lm = f.landmarks.length ? list(f.landmarks) : '';
    const q = quote(s4);
    out.push({
      segIds: [s4.id],
      text: {
        gu: `${lm ? `ખેતરની ઓળખ: ${lm}. ` : ''}મારા શબ્દોમાં: “${q}”`,
        hi: `${lm ? `खेत की पहचान: ${lm}। ` : ''}मेरे शब्दों में: “${q}”`,
        en: `${lm ? `The field is marked by: ${lm}.` : `I described the field's landmarks in ${spokenIn}.`}${q ? ` In my words${translatedNote(s4)}: “${q}”` : ''}`
      }[L]
    });
  }
  if (f.uses.length) {
    const useSegs = elder.segments.filter((s) => s.text && extractUses(s.text).length).map((s) => s.id);
    out.push({
      segIds: useSegs,
      text: {
        gu: `આ જમીનનો ઉપયોગ: ${list(f.uses)}.`,
        hi: `इस ज़मीन का उपयोग: ${list(f.uses)}।`,
        en: `The land is used for: ${list(f.uses)}.`
      }[L]
    });
  }
  const s5 = seg('q5');
  if (s5) {
    const AND = { gu: ' અને ', hi: ' और ', en: ' and ' }[L];
    const ws = f.witnesses.map((w) => (isEn ? romanize(w) : w));
    const names = ws.length ? (ws.length > 1 ? `${ws.slice(0, -1).join(', ')}${AND}${ws[ws.length - 1]}` : ws[0]) : null;
    const q = quote(s5);
    out.push({
      segIds: [s5.id],
      text: {
        gu: `ગામમાં આ વાત ${names || `“${q}”`} પણ જાણે છે.`,
        hi: `गाँव में यह बात ${names || `“${q}”`} भी जानते हैं।`,
        en: names ? `In the village, ${names} also know this.`
          : q ? `In the village, others also know this. I said${translatedNote(s5)}: “${q}”`
            : `I named others in the village who also know this (recorded in ${spokenIn}).`
      }[L]
    });
  }
  if (elder.segments.some((s) => s.interpreted)) {
    out.push({
      segIds: elder.segments.filter((s) => s.interpreted).map((s) => s.id),
      text: {
        gu: 'મારા મૂળ શબ્દો મારી પોતાની ભાષામાં રેકોર્ડ થયા છે; સ્વયંસેવકે તેનું ભાષાંતર કરીને કહ્યું છે.',
        hi: 'मेरे मूल शब्द मेरी अपनी भाषा में रिकॉर्ड हैं; स्वयंसेवक ने उनका अनुवाद करके बोला है।',
        en: 'My original words are recorded in my own language; a volunteer interpreted them aloud.'
      }[L]
    });
  }
  out.push({
    segIds: [],
    text: {
      gu: 'આ નિવેદન મારા બોલેલા શબ્દો પરથી લખાયું છે અને મને મારી ભાષામાં વાંચી સંભળાવવામાં આવ્યું છે.',
      hi: 'यह बयान मेरे बोले हुए शब्दों से लिखा गया है और मुझे मेरी भाषा में पढ़कर सुनाया गया है।',
      en: 'This statement was written from my spoken words and read back to me in my language.'
    }[L]
  });
  return { fields: f, sentences: out };
}

export function buildStatementRules(claim, elder) {
  const gu = sentenceSet(claim, elder, 'gu');
  const hi = sentenceSet(claim, elder, 'hi');
  const en = sentenceSet(claim, elder, 'en');
  return {
    source: 'rules',
    fields: gu.fields,
    byLang: { gu: gu.sentences, hi: hi.sentences, en: en.sentences },
    approved: false,
    builtAt: new Date().toISOString()
  };
}

// ---------- English translations of the elder's own words (needs a Sarvam or AI key) ----------
export async function translateSegments(elder) {
  const todo = elder.segments.filter((s) => s.text && hasIndic(s.text) && !s.en);
  await Promise.all(todo.map(async (s) => {
    try {
      const r = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: s.text, source: s.language && /^[a-z]{2}-IN$/.test(s.language) ? s.language : 'auto' })
      });
      if (r.ok) {
        const j = await r.json();
        if (j.text) s.en = clean(j.text);
      }
    } catch (e) { /* keep going without a translation */ }
  }));
  return elder;
}

// ---------- formal statement (LLM, optional) ----------
export async function buildStatement(claim, elder, useLLM) {
  const rules = buildStatementRules(claim, elder);
  if (!useLLM) return rules;
  try {
    const { QUESTIONS } = await import('./i18n.js');
    const answers = elder.segments.filter((s) => s.text).map((s) => ({
      segId: s.id,
      question: (QUESTIONS.find((q) => q.id === s.q) || {}).en || s.q,
      text: s.text
    }));
    const r = await fetch('/api/structure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: claim.lang, claimant: claim.claimant.name, village: claim.claimant.village, vocab: elder.vocab || [], answers })
    });
    if (!r.ok) return rules;
    const j = await r.json();
    const known = new Set(elder.segments.map((s) => s.id));
    const items = Array.isArray(j.statement) ? j.statement : [];
    const valid = items.filter((it, i) => it && it.native && Array.isArray(it.segIds)
      && it.segIds.every((id) => known.has(id)) && (it.segIds.length > 0 || i === items.length - 1));
    if (valid.length < 2) return rules;
    return {
      ...rules,
      source: 'llm',
      byLang: {
        ...rules.byLang,
        [claim.lang]: valid.map((it) => ({ segIds: it.segIds, text: String(it.native) })),
        en: valid.map((it) => ({ segIds: it.segIds, text: String(it.en || it.native) }))
      }
    };
  } catch (e) {
    return rules;
  }
}

// ---------- accent and spelling variants ----------
// Names already confirmed for this claim win over near-miss spellings from speech recognition.
function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export function normalizeWithVocab(text, vocab = []) {
  const words = vocab.filter((v) => v && v.length >= 4);
  if (!words.length) return clean(text);
  return clean(text).split(' ').map((w) => {
    const bare = w.replace(/[,.।!?]+$/u, '');
    const tail = w.slice(bare.length);
    if (bare.length < 4) return w;
    let best = null;
    let bestD = 3;
    for (const v of words) {
      const d = levenshtein(bare.toLowerCase(), v.toLowerCase());
      const limit = v.length >= 7 ? 2 : 1;
      if (d > 0 && d <= limit && d < bestD) { best = v; bestD = d; }
    }
    return best ? best + tail : w;
  }).join(' ');
}

export function vocabFrom(fields, claim) {
  const out = new Set();
  [claim.claimant.name, claim.claimant.village, fields.name, ...(fields.witnesses || [])]
    .filter(Boolean)
    .forEach((s) => String(s).split(' ').forEach((w) => { if (w.length >= 3) out.add(w); }));
  return [...out];
}
