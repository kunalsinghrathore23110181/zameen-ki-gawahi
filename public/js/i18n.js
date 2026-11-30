// UI and spoken lines in Gujarati and Hindi, with English shown small underneath.

export const LANGS = {
  gu: { name: 'ગુજરાતી', speech: 'gu-IN' },
  hi: { name: 'हिंदी', speech: 'hi-IN' },
  en: { name: 'English', speech: 'en-IN' }
};

let current = localStorage.getItem('zkg.lang') || 'gu';
export function getLang() { return current; }
export function setLang(l) { current = LANGS[l] ? l : 'gu'; localStorage.setItem('zkg.lang', current); }
export function speechCode(l = current) { return LANGS[l].speech; }

const S = {
  appName: { gu: 'ઝમીન કી ગવાહી', hi: 'ज़मीन की गवाही', en: 'Zameen ki Gawahi' },
  tagline: { gu: 'વડીલોની વાણી, જમીનનો પુરાવો', hi: 'बुज़ुर्गों की ज़ुबानी, ज़मीन का सबूत', en: "The elders' word becomes the land's proof" },
  newClaim: { gu: 'નવો દાવો બોલો', hi: 'नया दावा बोलिए', en: 'Speak a new claim' },
  claims: { gu: 'દાવા', hi: 'दावे', en: 'Claims' },
  demo: { gu: 'ડેમો', hi: 'डेमो', en: 'Demo' },
  openDemo: { gu: 'ડેમો દાવો જુઓ', hi: 'डेमो दावा देखिए', en: 'Open the demo claim' },
  sayNameVillage: { gu: 'દાવો કરનારનું નામ અને ગામ બોલો.', hi: 'दावा करने वाले का नाम और गाँव बोलिए।', en: "Say the claimant's name and village." },
  village: { gu: 'ગામ', hi: 'गाँव', en: 'Village' },
  isRight: { gu: 'બરાબર છે?', hi: 'सही है?', en: 'Is that right?' },
  understood: { gu: 'સમજાયું', hi: 'समझा', en: 'Understood' },
  yes: { gu: 'હા', hi: 'हाँ', en: 'Yes' },
  no: { gu: 'ના', hi: 'नहीं', en: 'No' },
  listening: { gu: 'સાંભળી રહ્યા છીએ…', hi: 'सुन रहे हैं…', en: 'Listening…' },
  thinking: { gu: 'લખી રહ્યા છીએ…', hi: 'लिख रहे हैं…', en: 'Writing it down…' },
  speaking: { gu: 'બોલી રહ્યા છીએ…', hi: 'बोल रहे हैं…', en: 'Speaking…' },
  doneSpeaking: { gu: 'બોલી લીધું', hi: 'बोल दिया', en: 'Done speaking' },
  repeatQ: { gu: 'પ્રશ્ન ફરી સાંભળો', hi: 'सवाल फिर सुनिए', en: 'Hear the question again' },
  skip: { gu: 'આગળ', hi: 'आगे', en: 'Skip' },
  retry: { gu: 'માફ કરજો, બરાબર સંભળાયું નહીં. ફરી એક વાર બોલશો?', hi: 'माफ़ कीजिए, साफ़ नहीं सुना। एक बार फिर बोलिए?', en: "Sorry, I didn't hear that clearly. Please say it once more." },
  noisy: { gu: 'અહીં અવાજ વધારે છે. થોડું નજીક આવીને બોલો.', hi: 'यहाँ शोर ज़्यादा है। थोड़ा पास आकर बोलिए।', en: "It's noisy here. Please come a little closer and speak." },
  tooLoud: { gu: 'થોડું ધીમે બોલો.', hi: 'थोड़ा धीरे बोलिए।', en: 'Please speak a little softer.' },
  consent: { gu: 'તમારી વાત ફક્ત તમારા દાવા માટે રેકોર્ડ થશે. શું તમે સહમત છો?', hi: 'आपकी बात सिर्फ़ आपके दावे के लिए रिकॉर्ड होगी। क्या आप राज़ी हैं?', en: 'Your words will be recorded only for your claim. Do you agree?' },
  noConsent: { gu: 'બરાબર. સહમતિ વગર કંઈ રેકોર્ડ નહીં થાય.', hi: 'ठीक है। सहमति के बिना कुछ भी रिकॉर्ड नहीं होगा।', en: 'Okay. Nothing is recorded without consent.' },
  interpNow: { gu: 'હવે સ્વયંસેવક ગુજરાતીમાં ફરીથી કહે.', hi: 'अब स्वयंसेवक हिंदी में दोहराएँ।', en: 'Now the volunteer repeats it in the chosen language.' },
  elderSpeaks: { gu: 'વડીલ પોતાની ભાષામાં બોલે.', hi: 'बुज़ुर्ग अपनी भाषा में बोलें।', en: 'The elder speaks in their own language.' },
  statementReady: { gu: 'નિવેદન તૈયાર છે. હું વાંચીને સંભળાવું છું.', hi: 'बयान तैयार है। मैं पढ़कर सुनाती हूँ।', en: 'The statement is ready. I will read it out.' },
  approveAsk: { gu: 'આ નિવેદન બરાબર હોય તો હા કહો.', hi: 'अगर यह बयान सही है तो हाँ बोलिए।', en: 'If this statement is right, say yes.' },
  approved: { gu: 'નિવેદન મંજૂર થયું.', hi: 'बयान मंज़ूर हुआ।', en: 'Statement approved.' },
  walkStart: { gu: 'ખેતરની પાળ પર ચાલો. દરેક નિશાનીનું નામ બોલો.', hi: 'खेत की मेड़ पर चलिए। हर निशानी का नाम बोलिए।', en: 'Walk along the edge of the field. Say the name of every landmark.' },
  walkDone: { gu: 'નકશો પૂરો થયો. ખેતર આશરે {acres} એકરનું છે.', hi: 'नक्शा पूरा हुआ। खेत लगभग {acres} एकड़ का है।', en: 'The map is complete. The field is about {acres} acres.' },
  evidenceAsk: { gu: 'આ નિશાની શું છે? તેનું નામ બોલો.', hi: 'यह निशानी क्या है? इसका नाम बोलिए।', en: 'What is this landmark? Say its name.' },
  fileReady: { gu: '{n} પ્રકારના પુરાવા તૈયાર છે. દાવાની ફાઇલ તૈયાર છે.', hi: '{n} तरह के सबूत तैयार हैं। दावे की फ़ाइल तैयार है।', en: '{n} types of evidence are ready. The claim file is ready.' },
  needTwo: { gu: 'ઓછામાં ઓછા બે પ્રકારના પુરાવા જોઈએ.', hi: 'कम से कम दो तरह के सबूत चाहिए।', en: 'At least two types of evidence are needed.' },
  step1: { gu: 'વડીલનું નિવેદન', hi: 'बुज़ुर्ग का बयान', en: "Elder's statement" },
  step2: { gu: 'ખેતરનો નકશો', hi: 'खेत का नक्शा', en: 'Field map' },
  step3: { gu: 'જૂની નિશાનીઓ', hi: 'पुरानी निशानियाँ', en: 'Physical evidence' },
  step4: { gu: 'દાવાની ફાઇલ', hi: 'दावे की फ़ाइल', en: 'Claim file' },
  start: { gu: 'શરૂ કરો', hi: 'शुरू करें', en: 'Start' },
  open: { gu: 'ખોલો', hi: 'खोलें', en: 'Open' },
  done: { gu: 'થઈ ગયું', hi: 'हो गया', en: 'Done' },
  pending: { gu: 'બાકી', hi: 'बाकी', en: 'Pending' },
  elderLang: { gu: 'વડીલની ભાષા', hi: 'बुज़ुर्ग की भाषा', en: "Elder's language" },
  otherLang: { gu: 'બીજી (ભીલી, ડાંગી…)', hi: 'अन्य (भीली, डांगी…)', en: 'Other (Bhili, Dangi…)' },
  deleteClaim: { gu: 'આ દાવો કાઢી નાખો', hi: 'यह दावा हटाएँ', en: 'Delete this claim' },
  confirmDelete: { gu: 'ફરી દબાવો: દાવો અને રેકોર્ડિંગ કાયમ માટે જશે', hi: 'फिर दबाएँ: दावा और रिकॉर्डिंग हमेशा के लिए हट जाएँगे', en: 'Tap again to delete the claim and its recordings for good' },
  claimDeleted: { gu: 'દાવો કાઢી નાખ્યો', hi: 'दावा हटा दिया गया', en: 'Claim deleted' },
  translating: { gu: 'અંગ્રેજી અનુવાદ થઈ રહ્યો છે…', hi: 'अंग्रेज़ी अनुवाद हो रहा है…', en: 'Translating into English…' },
  readApprove: { gu: 'વાંચીને સંભળાવો અને મંજૂરી લો', hi: 'पढ़कर सुनाइए और मंज़ूरी लीजिए', en: 'Read it aloud and take approval' },
  rebuild: { gu: 'ફરી લખો', hi: 'फिर से लिखिए', en: 'Rewrite' },
  startWalk: { gu: 'ચાલવાનું શરૂ કરો (GPS)', hi: 'चलना शुरू करें (GPS)', en: 'Start the walk (GPS)' },
  simulateWalk: { gu: 'ડેમો ચાલ', hi: 'डेमो चाल', en: 'Simulate walk' },
  stopWalk: { gu: 'ચાલ પૂરી કરો', hi: 'चाल पूरी करें', en: 'Finish the walk' },
  addEvidence: { gu: 'ફોટો લો અને નામ બોલો', hi: 'फ़ोटो लीजिए और नाम बोलिए', en: 'Take a photo and say its name' },
  printFile: { gu: 'છાપો / PDF સાચવો', hi: 'छापें / PDF सहेजें', en: 'Print / save as PDF' },
  back: { gu: 'પાછા', hi: 'वापस', en: 'Back' },
  play: { gu: 'સાંભળો', hi: 'सुनिए', en: 'Play' },
  heard: { gu: 'સાંભળ્યું', hi: 'सुना', en: 'Heard' },
  acres: { gu: 'એકર', hi: 'एकड़', en: 'acres' },
  years: { gu: 'વર્ષ', hi: 'वर्ष', en: 'years' },
  questionOf: { gu: 'પ્રશ્ન {i} / {n}', hi: 'सवाल {i} / {n}', en: 'Question {i} of {n}' }
};

export const QUESTIONS = [
  { id: 'q1', gu: 'તમારું નામ અને ઉંમર શું છે?', hi: 'आपका नाम और उम्र क्या है?', en: 'What is your name and age?' },
  { id: 'q2', gu: 'દાવો કરનાર સાથે તમારો શું સંબંધ છે?', hi: 'दावा करने वाले से आपका क्या रिश्ता है?', en: 'How are you related to the claimant?' },
  { id: 'q3', gu: 'આ જમીન પર પરિવાર ક્યારથી ખેતી કરે છે? તમારી રીતે કહો.', hi: 'यह परिवार इस ज़मीन पर कब से खेती कर रहा है? अपने तरीके से बताइए।', en: 'Since when has the family farmed this land? Tell it your way.' },
  { id: 'q4', gu: 'ખેતરની ઓળખ શું છે? કયા ઝાડ, નાળું, કૂવો કે પાળ છે, અને શું વાવો છો?', hi: 'खेत की पहचान क्या है? कौन से पेड़, नाला, कुआँ या मेड़ है, और क्या बोते हैं?', en: 'What marks the field (trees, stream, well, bunds) and what do you grow?' },
  { id: 'q5', gu: 'ગામમાં બીજું કોણ આ વાત જાણે છે?', hi: 'गाँव में और कौन यह बात जानता है?', en: 'Who else in the village knows this?' }
];

function fill(s, vars) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : m));
}

export function t(key, vars, lang = current) {
  const e = S[key];
  if (!e) return key;
  return fill(e[lang] || e.en, vars);
}
export function tEn(key, vars) { return t(key, vars, 'en'); }

// Native text with a small English line under it (English only when the interface is in English).
export function bi(key, vars) {
  if (current === 'en') return `<span class="native">${tEn(key, vars)}</span>`;
  return `<span class="native">${t(key, vars)}</span><span class="en">${tEn(key, vars)}</span>`;
}

export function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
