// Claims live in localStorage; audio and photos live in IndexedDB.

const KEY = 'zkg.claims.v1';

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function loadClaims() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export function saveClaims(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function getClaim(id) {
  return loadClaims().find((c) => c.id === id) || null;
}

export function putClaim(claim) {
  const list = loadClaims();
  const i = list.findIndex((c) => c.id === claim.id);
  claim.updatedAt = new Date().toISOString();
  if (i >= 0) list[i] = claim; else list.unshift(claim);
  saveClaims(list);
  return claim;
}

// ---------- IndexedDB blobs ----------
let dbPromise = null;
function db() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('no indexedDB'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('zkg', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('blobs');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

export async function putBlob(id, blob) {
  try {
    const d = await db();
    await new Promise((resolve, reject) => {
      const tx = d.transaction('blobs', 'readwrite');
      tx.objectStore('blobs').put(blob, id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch (e) {
    console.warn('Could not save blob', e);
    return false;
  }
}

export async function getBlob(id) {
  if (!id) return null;
  try {
    const d = await db();
    return await new Promise((resolve, reject) => {
      const tx = d.transaction('blobs', 'readonly');
      const r = tx.objectStore('blobs').get(id);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => reject(r.error);
    });
  } catch (e) {
    return null;
  }
}

// Save an audio recording locally and, if the server accepts it, get a shareable URL for the QR code.
export async function saveAudio(blob) {
  if (!blob) return { id: null, url: null };
  const id = uid('aud');
  await putBlob(id, blob);
  let url = null;
  try {
    const r = await fetch('/api/audio', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: blob });
    if (r.ok) url = (await r.json()).url;
  } catch (e) { /* offline: keep it local */ }
  return { id, url };
}

export async function playBlob(id, fallbackUrl) {
  const blob = await getBlob(id);
  const src = blob ? URL.createObjectURL(blob) : fallbackUrl ? `${fallbackUrl}?raw=1` : null;
  if (!src) return false;
  const a = new Audio(src);
  await a.play().catch(() => {});
  return true;
}

async function deleteBlob(id) {
  try {
    const d = await db();
    await new Promise((resolve) => {
      const tx = d.transaction('blobs', 'readwrite');
      tx.objectStore('blobs').delete(id);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  } catch (e) { /* nothing stored */ }
}

// Remove a claim with its recordings (in the browser and on the server) and photos.
export async function deleteClaim(id) {
  const claim = getClaim(id);
  if (!claim || claim.demo) return false;
  const audio = [];
  (claim.elders || []).forEach((e) => {
    (e.consent && e.consent.audio ? e.consent.audio : []).forEach((a) => audio.push(a));
    (e.statement && e.statement.approvalAudio ? e.statement.approvalAudio : []).forEach((a) => audio.push(a));
    (e.segments || []).forEach((s) => [...(s.audio || []), ...(s.origAudio || [])].forEach((a) => audio.push(a)));
  });
  ((claim.walk && claim.walk.landmarks) || []).forEach((l) => (l.audio || []).forEach((a) => audio.push(a)));
  (claim.evidence || []).forEach((ev) => (ev.audio || []).forEach((a) => audio.push(a)));
  await Promise.all(audio.filter(Boolean).map(async (a) => {
    if (a.id) await deleteBlob(a.id);
    if (a.url) { try { await fetch(`/api/audio/${a.url.split('/').pop()}`, { method: 'DELETE' }); } catch (e) { /* offline */ } }
  }));
  await Promise.all((claim.evidence || []).filter((ev) => ev.photo).map((ev) => deleteBlob(ev.photo)));
  saveClaims(loadClaims().filter((c) => c.id !== id));
  return true;
}
