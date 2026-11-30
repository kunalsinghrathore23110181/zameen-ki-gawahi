// Boundary walk: GPS points + spoken landmarks -> field polygon, area, map and printable SVG.

export const SQM_PER_ACRE = 4046.8564;
export const DEMO_CENTER = { lat: 20.7565, lng: 73.6905 }; // Dang district, Gujarat (demo location)

function projector(lat0, lng0) {
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111320;
  const ky = 110540;
  return (p) => ({ x: (p.lng - lng0) * kx, y: (p.lat - lat0) * ky });
}

export function distM(a, b) {
  const p = projector(a.lat, a.lng)(b);
  return Math.hypot(p.x, p.y);
}

export function pathLengthM(points) {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += distM(points[i - 1], points[i]);
  return d;
}

export function areaSqm(points) {
  if (!points || points.length < 3) return 0;
  const pr = projector(points[0].lat, points[0].lng);
  const xy = points.map(pr);
  let a = 0;
  for (let i = 0; i < xy.length; i++) {
    const j = (i + 1) % xy.length;
    a += xy[i].x * xy[j].y - xy[j].x * xy[i].y;
  }
  return Math.abs(a) / 2;
}

export function toAcres(sqm) {
  return Math.round((sqm / SQM_PER_ACRE) * 100) / 100;
}

export function centroid(points) {
  if (!points || !points.length) return null;
  const lat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lng = points.reduce((s, p) => s + p.lng, 0) / points.length;
  return { lat, lng };
}

// A deterministic demo field of about 2.3 acres with four spoken landmarks along its edge.
export function demoTrack() {
  const base = [[0, 0], [98, 6], [106, 82], [44, 97], [-8, 64]];
  const raw = base.map(([x, y]) => ({ x, y }));
  let a = 0;
  for (let i = 0; i < raw.length; i++) { const j = (i + 1) % raw.length; a += raw[i].x * raw[j].y - raw[j].x * raw[i].y; }
  const scale = Math.sqrt((2.3 * SQM_PER_ACRE) / (Math.abs(a) / 2));
  const verts = raw.map((p) => ({ x: p.x * scale, y: p.y * scale }));
  const pts = [];
  for (let i = 0; i < verts.length; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % verts.length];
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    const steps = Math.max(1, Math.round(len / 4));
    for (let k = 0; k < steps; k++) {
      const f = k / steps;
      const jitter = Math.sin((i * 31 + k) * 12.9898) * 0.6;
      pts.push({ x: p.x + (q.x - p.x) * f + jitter, y: p.y + (q.y - p.y) * f - jitter });
    }
  }
  pts.push({ x: verts[0].x + 1.2, y: verts[0].y + 0.8 });
  const kx = Math.cos((DEMO_CENTER.lat * Math.PI) / 180) * 111320;
  const ky = 110540;
  const points = pts.map((p, i) => ({
    lat: DEMO_CENTER.lat + p.y / ky,
    lng: DEMO_CENTER.lng + p.x / kx,
    acc: 4 + Math.abs(Math.sin(i)) * 3,
    t: i * 1500
  }));
  const at = (f) => Math.min(points.length - 1, Math.round(points.length * f));
  const landmarks = [
    { i: at(0.03), gu: 'મહુડાનું મોટું ઝાડ', hi: 'महुआ का बड़ा पेड़', en: 'big mahua tree' },
    { i: at(0.28), gu: 'નાળું', hi: 'नाला', en: 'stream' },
    { i: at(0.55), gu: 'રામજીભાઈની પાળ', hi: 'रामजी भाई की मेड़', en: "Ramjibhai's field bund" },
    { i: at(0.8), gu: 'જૂનો કૂવો', hi: 'पुराना कुआँ', en: 'old well' }
  ];
  return { points, landmarks };
}

// ---------- live map (Leaflet, served locally) ----------
export function makeMap(el) {
  if (!window.L || !el) return null;
  const map = window.L.map(el, { zoomControl: true, attributionControl: true });
  window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);
  map.setView([DEMO_CENTER.lat, DEMO_CENTER.lng], 17);
  const layer = window.L.layerGroup().addTo(map);
  return { map, layer };
}

export function drawWalk(m, walk, lang) {
  if (!m || !walk) return;
  const L = window.L;
  m.layer.clearLayers();
  const latlngs = (walk.points || []).map((p) => [p.lat, p.lng]);
  if (latlngs.length) {
    if (walk.closed && latlngs.length >= 3) {
      L.polygon(latlngs, { color: '#2f4f2f', weight: 3, fillColor: '#7da05a', fillOpacity: 0.35 }).addTo(m.layer);
    } else {
      L.polyline(latlngs, { color: '#8a5a2b', weight: 4 }).addTo(m.layer);
      L.circleMarker(latlngs[latlngs.length - 1], { radius: 7, color: '#fff', weight: 2, fillColor: '#b23a2a', fillOpacity: 1 }).addTo(m.layer);
    }
  }
  (walk.landmarks || []).forEach((lm) => {
    L.circleMarker([lm.lat, lm.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#8a5a2b', fillOpacity: 1 })
      .bindTooltip(lm[lang] || lm.text || lm.en || '', { permanent: true, direction: 'top', className: 'lm-tip' })
      .addTo(m.layer);
  });
  if (latlngs.length > 1) m.map.fitBounds(L.latLngBounds(latlngs).pad(0.25), { animate: false });
  else if (latlngs.length === 1) m.map.setView(latlngs[0], 18);
}

// ---------- printable SVG of the field ----------
export function fieldSvg(walk, lang, { width = 560, height = 360 } = {}) {
  const pts = (walk && walk.points) || [];
  if (pts.length < 2) return '<p class="muted">No boundary walk yet.</p>';
  const pr = projector(pts[0].lat, pts[0].lng);
  const xy = pts.map(pr);
  const lms = (walk.landmarks || []).map((l) => ({ ...pr(l), label: l[lang] || l.text || l.en || '' }));
  const all = xy.concat(lms);
  const minX = Math.min(...all.map((p) => p.x));
  const maxX = Math.max(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const maxY = Math.max(...all.map((p) => p.y));
  const pad = 50;
  const s = Math.min((width - pad * 2) / Math.max(1, maxX - minX), (height - pad * 2) / Math.max(1, maxY - minY));
  const tx = (p) => pad + (p.x - minX) * s;
  const ty = (p) => height - pad - (p.y - minY) * s;
  const d = xy.map((p, i) => `${i ? 'L' : 'M'}${tx(p).toFixed(1)},${ty(p).toFixed(1)}`).join(' ') + (walk.closed ? ' Z' : '');
  const scaleM = [10, 20, 50, 100, 200].find((m) => m * s > 60) || 200;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<svg class="field-svg" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Field boundary map">
  <rect x="0" y="0" width="${width}" height="${height}" fill="#fbf8f1" stroke="#cbbf9f"/>
  <path d="${d}" fill="${walk.closed ? '#cfe0b8' : 'none'}" stroke="#2f4f2f" stroke-width="2.5" stroke-linejoin="round"/>
  ${lms.map((p) => `<circle cx="${tx(p).toFixed(1)}" cy="${ty(p).toFixed(1)}" r="5" fill="#8a5a2b" stroke="#fff" stroke-width="1.5"/>
  <text x="${(tx(p) + 8).toFixed(1)}" y="${(ty(p) - 8).toFixed(1)}" font-size="13" fill="#3b2a17" font-family="Noto Sans Gujarati, Nirmala UI, Noto Sans Devanagari, sans-serif">${esc(p.label)}</text>`).join('\n  ')}
  <g transform="translate(${width - 34},40)"><path d="M0,-18 L7,6 L0,1 L-7,6 Z" fill="#2f4f2f"/><text x="0" y="20" font-size="12" text-anchor="middle" fill="#2f4f2f">N</text></g>
  <g transform="translate(20,${height - 18})"><line x1="0" y1="0" x2="${(scaleM * s).toFixed(1)}" y2="0" stroke="#3b2a17" stroke-width="3"/><text x="0" y="-6" font-size="11" fill="#3b2a17">${scaleM} m</text></g>
</svg>`;
}
