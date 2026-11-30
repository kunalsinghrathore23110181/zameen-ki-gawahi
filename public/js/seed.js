// A complete demo claim, so the app shows the whole product the moment it opens.
// The family and village are fictional.

import { getClaim, putClaim } from './store.js';
import { buildStatementRules } from './extract.js';
import { demoTrack, areaSqm, toAcres } from './walk.js';

export const DEMO_ID = 'demo-kamli';
const DEMO_VERSION = 2;

export function makeDemoClaim() {
  const now = new Date().toISOString();
  const segments = [
    { id: 'seg_demo1', q: 'q1', text: 'મારું નામ કમળીબેન ગામીત છે. મારી ઉંમર 81 વર્ષ છે.', en: 'My name is Kamliben Gamit. I am 81 years old.' },
    { id: 'seg_demo2', q: 'q2', text: 'રમણ મારો દીકરો છે. હું એની બા છું.', en: 'Raman is my son. I am his mother.' },
    { id: 'seg_demo3', q: 'q3', text: 'મારા ઘરવાળાએ આ ખેતર સાફ કર્યું હતું, મોટા દુકાળ પછી, જ્યારે અહીં રસ્તો પણ નહોતો. ત્યારથી અમે અહીં નાગલી અને અડદ વાવીએ છીએ.', en: 'My husband cleared this field after the big drought, when there was not even a road here. Since then we have grown nagli (finger millet) and urad here.' },
    { id: 'seg_demo4', q: 'q4', text: 'ખેતરના ખૂણે મોટો મહુડો છે, પૂર્વમાં નાળું છે, ઉત્તરમાં રામજીભાઈની પાળ છે, અને જૂનો કૂવો મારા સસરાએ ખોદ્યો હતો.', en: 'There is a big mahua tree at the corner of the field, a stream to the east and Ramjibhai\'s bund to the north, and my father-in-law dug the old well.' },
    { id: 'seg_demo5', q: 'q5', text: 'રામજીભાઈ અને સોમાભાઈ બધું જાણે છે.', en: 'Ramjibhai and Somabhai know all of this.' }
  ].map((s) => ({ ...s, language: 'gu-IN', audio: [], origAudio: [], interpreted: false, confirmed: true, at: now }));

  const claim = {
    id: DEMO_ID,
    demo: true,
    seedVersion: DEMO_VERSION,
    createdAt: now,
    lang: 'gu',
    claimant: { name: 'રમણ ગામીત', village: 'પીપળદહાડ', district: 'ડાંગ', state: 'ગુજરાત', nameEn: 'Raman Gamit', villageEn: 'Pipaldahad (demo)', districtEn: 'Dang' },
    elders: [{ id: 'el_demo', lang: 'gu', consent: { given: true, at: now, audio: [] }, segments, vocab: ['કમળીબેન', 'રમણ', 'રામજીભાઈ', 'સોમાભાઈ', 'પીપળદહાડ'] }],
    walk: null,
    evidence: []
  };
  const st = buildStatementRules(claim, claim.elders[0]);
  st.approved = true;
  st.approvedAt = now;
  claim.elders[0].statement = st;

  const track = demoTrack();
  claim.walk = {
    simulated: true,
    closed: true,
    points: track.points,
    landmarks: track.landmarks.map((l) => ({ ...l, lat: track.points[l.i].lat, lng: track.points[l.i].lng, t: track.points[l.i].t, audio: [] })),
    areaSqm: areaSqm(track.points),
    acres: toAcres(areaSqm(track.points)),
    at: now
  };
  const well = claim.walk.landmarks[3];
  const corner = claim.walk.landmarks[0];
  claim.evidence = [
    { id: 'ev_demo1', kind: 'well', gu: 'જૂનો કૂવો (સસરાએ ખોદેલો)', hi: 'पुराना कुआँ (ससुर ने खोदा)', en: 'old well, dug by her father-in-law', text: 'જૂનો કૂવો', photo: null, lat: well.lat, lng: well.lng, audio: [], at: now },
    { id: 'ev_demo2', kind: 'grave', gu: 'સસરાની ખાંભી', hi: 'ससुर की खांभी', en: "father-in-law's memorial stone (khambhi)", text: 'સસરાની ખાંભી', photo: null, lat: corner.lat, lng: corner.lng, audio: [], at: now }
  ];
  return claim;
}

export function ensureDemo(force = false) {
  const existing = getClaim(DEMO_ID);
  if (force || !existing || existing.seedVersion !== DEMO_VERSION) putClaim(makeDemoClaim());
}
