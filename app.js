'use strict';
/* FarmEd — stage one
   Everything is saved on the phone first, then sent to the Google Sheet
   when there's reception. */

const VERSION = '1.0';
const TABLES = ['mobs', 'moves', 'counts', 'treatments', 'paddocks', 'blocks', 'jobs', 'photos', 'classes', 'settings', 'machines', 'services', 'markings'];
const farmName = () => (D.settings && D.settings.farm && D.settings.farm.name) || '';

// DSE figures from the NSW Government stocking rates page; blank = not published there, set your own.
const DEFAULT_CLASSES = [
  { id: 'cls-ewes', species: 'sheep', name: 'Ewes', dse: 1.0 },
  { id: 'cls-hoggets', species: 'sheep', name: 'Hoggets', dse: null },
  { id: 'cls-lambs', species: 'sheep', name: 'Lambs', dse: null },
  { id: 'cls-wethers', species: 'sheep', name: 'Wethers', dse: 1.0 },
  { id: 'cls-rams', species: 'sheep', name: 'Rams', dse: 2.0 },
  { id: 'cls-cows', species: 'cattle', name: 'Cows', dse: 10 },
  { id: 'cls-bull', species: 'cattle', name: 'Bull', dse: null },
  { id: 'cls-calves', species: 'cattle', name: 'Calves', dse: null },
  { id: 'cls-weaners', species: 'cattle', name: 'Weaners', dse: 6 },
];
const TREAT_TYPES = ['Drench', 'Vaccination', 'Lice / fly', 'Other'];
const PHOTO_KINDS = ['Fence', 'Weeds', 'Water', 'Stock', 'Tree', 'Other'];
const JOB_KINDS = ['General', 'Stock', 'Fence', 'Machinery', 'Water', 'Weeds'];
const STOCK_TASKS = ['Drench', 'Vaccinate', 'Fly treat', 'Mark', 'Crutch', 'Shear', 'Wean', 'Preg scan', 'Other'];
// stock jobs that, when ticked, open the Treat form
const TASK_TREAT = { 'Drench': 'Drench', 'Vaccinate': 'Vaccination', 'Fly treat': 'Lice / fly' };
const COUNT_REASONS = [
  ['born', 'Born / marked', 1], ['bought', 'Bought', 1],
  ['died', 'Died', -1], ['sold', 'Sold', -1], ['fix', 'Recount (set the total)', 0],
];

/* ---------------- icons ---------------- */
const ICONS = {
  move: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  treat: '<path d="M17 3l4 4M15 5l4 4M18 6l-9 9-4 1 1-4 9-9M6 18l-3 3M10 10l4 4"/>',
  camera: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="3.8"/>',
  home: '<path d="M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5"/>',
  map: '<path d="M9 3L3 6v15l6-3 6 3 6-3V3l-6 3zM9 3v15M15 6v15"/>',
  mob: '<circle cx="8" cy="8.5" r="3"/><circle cx="16.5" cy="8.5" r="3"/><path d="M2.5 20c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5M13 15c1-.4 2.2-.6 3.5-.6 3 0 5 2.2 5 5.6"/>',
  paddock: '<path d="M3 5h18v14H3zM3 12h18M11 5v14"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  locate: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  draw: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8 6.2 21l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
};
const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;

/* ---------------- small helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : (Date.now().toString(36) + Math.random().toString(36).slice(2))).slice(0, 16);
const pad2 = n => String(n).padStart(2, '0');
const localISO = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => localISO(new Date());
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + Number(n || 0)); return x.toISOString().slice(0, 10); };
function fmtDate(d) {
  if (!d) return '';
  const x = new Date(String(d).slice(0, 10) + 'T00:00:00');
  const o = { day: 'numeric', month: 'short' };
  if (String(d).slice(0, 4) !== today().slice(0, 4)) o.year = 'numeric';
  return x.toLocaleDateString('en-AU', o);
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fmtHa = h => (h >= 100 ? h.toFixed(0) : h >= 10 ? h.toFixed(1) : h.toFixed(2)) + ' ha';
const val = id => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true });
const byDateAt = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.at || '').localeCompare(String(b.at || '')));

/* ---------------- on-phone storage (IndexedDB) ---------------- */
const KV = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('farmed', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', mode);
      const req = fn(t.objectStore('kv'));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    get: k => tx('readonly', s => s.get(k)),
    set: (k, v) => tx('readwrite', s => s.put(v, k)),
    del: k => tx('readwrite', s => s.delete(k)),
  };
})();

/* ---------------- data ---------------- */
let D = {};
TABLES.forEach(t => D[t] = {});
let OUT = [];        // changes waiting to go to Google
let CFG = {};        // api, key, name, role
let META = { lastSrv: 0, lastSync: null, pendingPhotos: [] };
let saveTimer;

async function loadAll() {
  const d = await KV.get('data');
  if (d) D = d;
  TABLES.forEach(t => D[t] = D[t] || {});
  OUT = (await KV.get('outbox')) || [];
  CFG = (await KV.get('cfg')) || {};
  META = Object.assign(META, (await KV.get('meta')) || {});
  // anything still waiting to send is the newest version
  OUT.forEach(c => { if (D[c.t]) D[c.t][c.r.id] = c.r; });
}
const saveData = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => KV.set('data', D), 250); };
const saveCfg = () => KV.set('cfg', CFG);
const saveMeta = () => KV.set('meta', META);

function put(t, rec) {
  rec = Object.assign({}, rec);
  if (!rec.id) rec.id = uid();
  rec.updated = new Date().toISOString();
  rec.by = CFG.name || '';
  if (!rec.at) rec.at = rec.updated;
  D[t][rec.id] = rec;
  OUT.push({ t, r: rec });
  KV.set('outbox', OUT);
  saveData();
  queueSync();
  return rec;
}
// the sheet hands everything back as text, so turn number fields back into numbers
const NUMS = ['count', 'change', 'whp', 'esi', 'areaHa', 'areaCalc', 'dse', 'lat', 'lng', 'acc', '_srv'];
function norm(r) {
  NUMS.forEach(k => { if (r[k] !== undefined && r[k] !== '' && r[k] !== null && typeof r[k] !== 'number') { const n = Number(r[k]); r[k] = isNaN(n) ? r[k] : n; } });
  ['id', 'mobId', 'to', 'paddockId', 'classId', 'photoId', 'jobId', 'name', 'title', 'note', 'notes', 'product'].forEach(k => { if (typeof r[k] === 'number') r[k] = String(r[k]); });
  return r;
}
const live = t => Object.values(D[t]).filter(r => !r.deleted);
const isOwner = () => !CFG.api || CFG.role === 'owner';

function classes() {
  const m = {};
  DEFAULT_CLASSES.forEach(c => m[c.id] = Object.assign({}, c));
  Object.values(D.classes).forEach(c => { m[c.id] = Object.assign(m[c.id] || {}, c); });
  return Object.values(m).filter(c => !c.deleted);
}
const cls = id => classes().find(c => c.id === id) || { name: 'Unknown', dse: null };

/* mobs */
const mobMoves = id => live('moves').filter(m => m.mobId === id).sort(byDateAt);
const mobLoc = id => { const mv = mobMoves(id); return mv[mv.length - 1] || null; };
const mobHead = id => live('counts').filter(c => c.mobId === id).reduce((s, c) => s + Number(c.change || 0), 0);
const activeMobs = () => live('mobs').filter(m => !m.archived);
const locIds = mv => (mv && mv.toType !== 'none' ? (mv.paddockIds || []) : []);
const locKey = mv => (!mv || mv.toType === 'none' || !mv.to) ? '' : (mv.toType === 'block' ? 'b:' : 'p:') + mv.to;
function locName(mv) {
  if (!mv || mv.toType === 'none' || !mv.to) return 'Not in a paddock';
  const p = mv.toType === 'block' ? D.blocks[mv.to] : D.paddocks[mv.to];
  return p ? p.name : '(removed)';
}
function moveRec(mobId, key, date, note) {
  if (!key) return { mobId, date, toType: 'none', to: '', paddockIds: [], note };
  const [k, id] = key.split(':');
  const ids = k === 'b' ? ((D.blocks[id] || {}).members || []).slice() : [id];
  return { mobId, date, to: id, toType: k === 'b' ? 'block' : 'paddock', paddockIds: ids, note };
}
function treatEnds(x) {
  return {
    whpEnd: Number(x.whp) > 0 ? addDays(x.date, x.whp) : null,
    esiEnd: Number(x.esi) > 0 ? addDays(x.date, x.esi) : null,
  };
}
function activeWithholding() {
  const t = today();
  return live('treatments').filter(x => {
    const m = D.mobs[x.mobId];
    if (!m || m.deleted) return false;
    const e = treatEnds(x);
    return (e.whpEnd && e.whpEnd > t) || (e.esiEnd && e.esiEnd > t);
  }).map(x => Object.assign({}, x, treatEnds(x)))
    .sort((a, b) => String(a.whpEnd || a.esiEnd).localeCompare(String(b.whpEnd || b.esiEnd)));
}
const mobWHP = id => activeWithholding().filter(x => x.mobId === id).sort((a, b) => String(b.whpEnd || '').localeCompare(String(a.whpEnd || '')))[0] || null;
function mobSummary(m) {
  const l = mobLoc(m.id);
  const days = l && l.toType !== 'none' ? daysBetween(l.date, today()) : null;
  return { head: mobHead(m.id), loc: l, locName: locName(l), days, whp: mobWHP(m.id), cls: cls(m.classId) };
}

/* paddocks */
const padArea = p => Number(p && (p.areaHa || p.areaCalc) || 0);
const livePads = () => live('paddocks').sort(byName);
function mobsIn(pid) {
  return activeMobs().filter(m => locIds(mobLoc(m.id)).includes(pid) && mobHead(m.id) > 0);
}
function grazing(pid) {
  const out = [];
  live('mobs').forEach(m => {
    const mv = mobMoves(m.id);
    mv.forEach((x, i) => {
      if (!locIds(x).includes(pid)) return;
      const next = mv[i + 1];
      const iv = { mob: m, from: x.date, to: next ? next.date : null };
      const prev = out[out.length - 1];
      if (prev && prev.mob.id === m.id && prev.to === iv.from) prev.to = iv.to;   // block changes, same paddock
      else out.push(iv);
    });
  });
  return out.sort((a, b) => b.from.localeCompare(a.from));
}
function padStatus(pid) {
  const iv = grazing(pid);
  const now = iv.filter(i => !i.to && !i.mob.archived && mobHead(i.mob.id) > 0);
  if (now.length) {
    const since = now.map(i => i.from).sort()[0];
    return { grazing: true, since, days: daysBetween(since, today()), mobs: now.map(i => i.mob) };
  }
  const ends = iv.map(i => i.to).filter(Boolean).sort();
  if (ends.length) { const last = ends[ends.length - 1]; return { grazing: false, lastOut: last, rest: daysBetween(last, today()) }; }
  return { grazing: false, never: true };
}
function padDSE(pid) {
  let total = 0, unknown = false, any = false;
  activeMobs().forEach(m => {
    const ids = locIds(mobLoc(m.id));
    if (!ids.includes(pid)) return;
    const head = mobHead(m.id);
    if (head <= 0) return;
    any = true;
    const c = cls(m.classId);
    const area = ids.reduce((s, i) => s + (D.paddocks[i] && !D.paddocks[i].deleted ? padArea(D.paddocks[i]) : 0), 0);
    if (c.dse === null || c.dse === undefined || c.dse === '' || !area) { unknown = true; return; }
    total += head * Number(c.dse) / area;
  });
  return { any, total, unknown };
}
const blockArea = b => (b.members || []).reduce((s, i) => s + padArea(D.paddocks[i]), 0);

/* geometry */
function areaHa(pts) {
  if (!pts || pts.length < 3) return 0;
  const R = 6378137, rad = Math.PI / 180;
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [la1, lo1] = pts[i], [la2, lo2] = pts[(i + 1) % pts.length];
    s += (lo2 - lo1) * rad * (2 + Math.sin(la1 * rad) + Math.sin(la2 * rad));
  }
  return Math.abs(s * R * R / 2) / 10000;
}
function inPoly(lat, lng, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [yi, xi] = pts[i], [yj, xj] = pts[j];
    if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function paddockAt(lat, lng) {
  const hits = livePads().filter(p => p.geom && p.geom.length > 2 && inPoly(lat, lng, p.geom));
  hits.sort((a, b) => padArea(a) - padArea(b));
  return hits[0] || null;
}

/* ---------------- talking to Google ---------------- */
async function api(body, timeout = 60000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(CFG.api, {
      method: 'POST', redirect: 'follow', signal: ctl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({}, body, { key: CFG.key })),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'Server error');
    return j;
  } finally { clearTimeout(timer); }
}

let syncing = false, syncTimer, syncErr = null;
function queueSync(ms = 1500) { clearTimeout(syncTimer); syncTimer = setTimeout(sync, ms); }
async function sync() {
  if (!CFG.api || syncing) { pill(); return; }
  if (!navigator.onLine) { pill(); return; }
  syncing = true; pill();
  try {
    // photos first, so the records can carry their Drive ids
    for (const id of META.pendingPhotos.slice()) {
      const p = D.photos[id];
      const full = await KV.get('img:full:' + id), thumb = await KV.get('img:thumb:' + id);
      if (p && full && thumb) {
        const r = await api({
          action: 'putPhoto', id, full: full.split(',')[1], thumb: thumb.split(',')[1],
          name: `${p.date} ${p.kind || 'photo'} ${id.slice(0, 5)}`, note: p.note || '',
        }, 120000);
        put('photos', Object.assign({}, D.photos[id], { fullId: r.fullId, thumbId: r.thumbId }));
      }
      META.pendingPhotos = META.pendingPhotos.filter(x => x !== id);
      saveMeta();
    }
    const sending = OUT.slice();
    const res = await api({ action: 'sync', since: META.lastSrv, changes: sending });
    OUT = OUT.slice(sending.length);
    KV.set('outbox', OUT);
    const pending = new Set(OUT.map(c => c.t + ':' + c.r.id));
    Object.entries(res.rows || {}).forEach(([t, list]) => {
      if (!D[t]) return;
      list.forEach(r => { if (!pending.has(t + ':' + r.id)) D[t][r.id] = norm(r); });
    });
    (res.rejected || []).forEach(x => {
      if (D[x.t] && D[x.t][x.id]) D[x.t][x.id].deleted = false;
      toast(x.why);
    });
    if (res.role && res.role !== CFG.role) { CFG.role = res.role; saveCfg(); }
    META.lastSrv = res.srv; META.lastSync = new Date().toISOString();
    saveMeta(); saveData();
    syncErr = null;
    if (!$('#sheet').hidden) { /* don't redraw under an open form */ } else render();
    if (MapV.map) MapV.refresh();
  } catch (e) {
    syncErr = String(e.message || e);
  } finally {
    syncing = false; pill();
  }
}
function pill() {
  const el = $('#syncpill');
  let cls = '', txt;
  const waiting = OUT.length + META.pendingPhotos.length;
  if (!CFG.api) { cls = 'off'; txt = 'On this phone only'; }
  else if (syncing) txt = 'Syncing…';
  else if (!navigator.onLine) { cls = 'off'; txt = waiting ? `No signal · ${waiting} to send` : 'No signal'; }
  else if (syncErr) { cls = 'err'; txt = waiting ? `Not sent · ${waiting} waiting` : 'Sync problem'; }
  else txt = waiting ? `${waiting} to send` : 'All saved';
  el.className = 'pill ' + cls;
  el.innerHTML = `<span class="dot"></span>${esc(txt)}`;
}

/* ---------------- photos on the phone ---------------- */
async function resizeImage(file, max, q) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  } finally { URL.revokeObjectURL(url); }
}
const photoFetches = {};
async function photoURL(p, size) {
  const k = 'img:' + size + ':' + p.id;
  const have = await KV.get(k);
  if (have) return have;
  const fid = size === 'full' ? p.fullId : p.thumbId;
  if (!fid || !CFG.api || !navigator.onLine) return size === 'full' ? KV.get('img:thumb:' + p.id) : null;
  if (!photoFetches[k]) {
    photoFetches[k] = api({ action: 'getPhoto', fileId: fid }).then(r => {
      const v = 'data:' + r.mime + ';base64,' + r.b64;
      KV.set(k, v); return v;
    }).catch(() => null).finally(() => setTimeout(() => delete photoFetches[k], 1000));
  }
  return photoFetches[k];
}
function hydrate(root = document) {
  root.querySelectorAll('img[data-photo]').forEach(async img => {
    if (img.dataset.done) return;
    img.dataset.done = '1';
    const p = D.photos[img.dataset.photo];
    if (!p) return;
    const u = await photoURL(p, img.dataset.size || 'thumb');
    if (u) img.src = u; else img.alt = 'Photo not downloaded yet';
  });
}
const photoImg = (id, size = 'thumb', cls = 'thumb') => `<img class="${cls}" data-photo="${esc(id)}" data-size="${size}" alt="">`;

/* ---------------- UI plumbing ---------------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 2800);
}
let sheetOpen = false;
function openSheet(title, body) {
  const s = $('#sheet');
  s.innerHTML = `<div class="grab"></div><div class="shead"><h3>${esc(title)}</h3><button class="x" onclick="A.closeSheet()" aria-label="Close">×</button></div>${body}`;
  s.hidden = false; $('#sheetbg').hidden = false;
  s.scrollTop = 0;
  if (!sheetOpen) { history.pushState({ sheet: 1 }, ''); sheetOpen = true; }
  hydrate(s);
}
function closeSheet(fromPop) {
  if (!sheetOpen) return;
  sheetOpen = false;
  $('#sheet').hidden = true; $('#sheetbg').hidden = true; $('#sheet').innerHTML = '';
  if (!fromPop && history.state && history.state.sheet) history.back();
  render();
}
window.addEventListener('popstate', () => { if (sheetOpen) closeSheet(true); });
// go to a page, closing any open form without messing up the back button
function go(hash) {
  if (sheetOpen) {
    sheetOpen = false;
    $('#sheet').hidden = true; $('#sheetbg').hidden = true; $('#sheet').innerHTML = '';
    history.replaceState(null, '', hash);
    render(); window.scrollTo(0, 0);
  } else location.hash = hash;
}

function field(label, inner, hint) {
  return `<label class="fld"><span>${esc(label)}</span>${inner}</label>${hint ? `<p class="hint">${esc(hint)}</p>` : ''}`;
}
const dateInput = (id, v) => `<input type="date" id="${id}" value="${esc(v || today())}">`;

function mobOptions(sel, species) {
  const ms = activeMobs().filter(m => !species || m.species === species).sort(byName);
  const grp = sp => {
    const list = ms.filter(m => m.species === sp);
    if (!list.length) return '';
    return `<optgroup label="${sp === 'sheep' ? 'Sheep' : 'Cattle'}">` + list.map(m =>
      `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)} (${mobHead(m.id)})</option>`).join('') + '</optgroup>';
  };
  return grp('sheep') + grp('cattle');
}
function locOptions(sel, withNone = true) {
  const pads = livePads(), blocks = live('blocks').sort(byName);
  let h = withNone ? `<option value="">— Not in a paddock —</option>` : '';
  if (blocks.length) h += '<optgroup label="Blocks (paddocks run together)">' + blocks.map(b =>
    `<option value="b:${b.id}" ${sel === 'b:' + b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('') + '</optgroup>';
  if (pads.length) h += '<optgroup label="Paddocks">' + pads.map(p =>
    `<option value="p:${p.id}" ${sel === 'p:' + p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('') + '</optgroup>';
  return h;
}
function padOptions(sel) {
  return `<option value="">— None —</option>` + livePads().map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
}
function classOptions(species, sel) {
  return classes().filter(c => c.species === species).sort(byName)
    .map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('')
    + `<option value="__new">+ Add a new class…</option>`;
}
function chips(name, list, sel) {
  return `<div class="chips" data-chips="${name}">` + list.map(k =>
    `<button type="button" class="chip ${k === sel ? 'on' : ''}" data-v="${esc(k)}" onclick="A.chip(this)">${esc(k)}</button>`).join('') + '</div>';
}
const chipVal = name => { const c = document.querySelector(`[data-chips="${name}"] .chip.on`); return c ? c.dataset.v : ''; };

/* ---------------- routing ---------------- */
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, q] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  return { page: parts[0] || 'home', id: parts[1], q: new URLSearchParams(q || '') };
}
function render() {
  $('.brand').textContent = farmName() || 'FarmEd';
  document.title = farmName() || 'FarmEd';
  if (!CFG.name) return renderWelcome();
  const r = route();
  const isMap = r.page === 'map';
  $('#mapwrap').hidden = !isMap;
  $('#view').hidden = isMap;
  document.querySelectorAll('#tabs a').forEach(a => {
    const tab = a.dataset.tab;
    const on = tab === r.page || (tab === 'mobs' && r.page === 'mob') || (tab === 'paddocks' && (r.page === 'paddock' || r.page === 'block')) || (tab === 'machinery' && r.page === 'machine');
    a.classList.toggle('on', on);
  });
  if (isMap) { MapV.show(r.q); return; }
  const pages = { home: pgHome, mobs: pgMobs, mob: pgMob, paddocks: pgPaddocks, paddock: pgPaddock, withholding: pgWithholding, more: pgMore, machinery: pgMachinery, machine: pgMachine, bin: pgBin, oldmobs: pgOldMobs };
  const fn = pages[r.page] || pgHome;
  const v = $('#view');
  v.innerHTML = fn(r);
  hydrate(v);
}
window.addEventListener('hashchange', () => { if (sheetOpen) { sheetOpen = false; $('#sheet').hidden = true; $('#sheetbg').hidden = true; } render(); window.scrollTo(0, 0); });

/* ---------------- pages ---------------- */
function pgHome() {
  const whp = activeWithholding();
  const whpMobs = new Set(whp.map(x => x.mobId)).size;
  const jobs = live('jobs');
  const open = sortJobs(jobs.filter(j => !j.done));
  const done = jobs.filter(j => j.done).sort((a, b) => String(b.doneDate || '').localeCompare(String(a.doneDate || ''))).slice(0, 8);
  const head = sp => activeMobs().filter(m => m.species === sp).reduce((s, m) => s + Math.max(0, mobHead(m.id)), 0);
  return `
    <div class="bigbtns">
      <button class="bigbtn" onclick="A.moveForm()">${ic('move')}Move mob</button>
      <button class="bigbtn" onclick="A.treatForm()">${ic('treat')}Treat mob</button>
      <button class="bigbtn" onclick="A.photo()">${ic('camera')}Photo</button>
    </div>
    ${whpMobs ? `<button class="alert" onclick="location.hash='#/withholding'">${ic('warn')}<span>${plural(whpMobs, 'mob')} under withholding<br><span class="small" style="font-weight:600">Tap to see them all</span></span></button>` : ''}
    ${eotmCard()}
    <div class="stats">
      <div class="stat"><span class="muted small">Sheep</span><b>${head('sheep')}</b></div>
      <div class="stat"><span class="muted small">Cattle</span><b>${head('cattle')}</b></div>
    </div>
    <h2>Jobs to do <button class="btn small" onclick="A.jobForm()">${ic('plus')}Add job</button></h2>
    ${open.length ? open.map(jobCard).join('') : `<div class="empty">No jobs. Nice.</div>`}
    ${done.length ? `<h2 class="muted">Recently done</h2>${done.map(jobCard).join('')}` : ''}
  `;
}
const jobMobs = j => (j.mobIds || []).map(id => D.mobs[id]).filter(m => m && !m.deleted);
const jobLeft = j => jobMobs(j).filter(m => !(j.mobsDone || {})[m.id]);
function sortJobs(list) {
  // jobs with a do-by date first (soonest at the top), then newest
  return list.sort((a, b) => {
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return String(b.at).localeCompare(String(a.at));
  });
}
function dueBadge(j) {
  if (!j.dueDate || j.done) return '';
  const t = today();
  if (j.dueDate < t) return `<span class="badge warn">Overdue · was due ${fmtDate(j.dueDate)}</span>`;
  if (j.dueDate === t) return `<span class="badge amber">Due today</span>`;
  return `<span class="badge grey">Do by ${fmtDate(j.dueDate)}</span>`;
}
function stockLine(j) {
  const ms = jobMobs(j);
  if (!ms.length) return '';
  const done = j.mobsDone || {};
  return ms.map(m => `${done[m.id] ? '✓ ' : ''}${esc(m.name)} <span class="muted">(${esc(locName(mobLoc(m.id)))})</span>`).join('<br>')
    + (ms.length > 1 && !j.done ? `<br><b>${ms.filter(m => done[m.id]).length} of ${ms.length} mobs done</b>` : '');
}
/* employee of the month (it's always Grace) */
const EOTM_LINES = [
  'For keeping the whole operation running while the boss is out at Cobar pretending to work.',
  'For doing everything Ed would have done, except properly, and on time.',
  'Outstanding contribution to stock welfare, fence morale and finding where Ed left the keys.',
  'Nominated by management. Management was also told to say that.',
  'For never once complaining about the smell of the shearing shed. Out loud.',
  'For running a tighter ship than the CSA mine, with fewer meetings.',
  'For answering "where are the ewes?" for the fourth time this week without rolling her eyes. Much.',
  'In recognition of being the only one on the farm who reads the drench label.',
  'For holding it all together. Again. The board (Ed) is deeply grateful.',
  'For outstanding performance in the role of Person Who Actually Knows What Is Going On.',
  'For mustering, moving, marking and still finding time to be the brains of the outfit.',
  'Unanimous decision. There was one vote, and it was the right one.',
];
const eotm = () => D.settings.eotm || {};
const eotmPhotos = () => (eotm().photoIds || []).filter(id => D.photos[id] && !D.photos[id].deleted).reverse();
function graceDid() {
  const month = today().slice(0, 7);
  const mine = r => /^grace/i.test(String(r.by || '')) && String(r.at || '').slice(0, 7) === month && !r.deleted;
  const n = t => Object.values(D[t]).filter(mine).length;
  const jobsDone = Object.values(D.jobs).filter(j => /^grace/i.test(String(j.doneBy || '')) && String(j.doneDate || '').slice(0, 7) === month && !j.deleted).length;
  return [
    [jobsDone, 'job', 'ticked off'], [n('moves'), 'mob move', ''], [n('treatments'), 'treatment', 'recorded'],
    [n('photos'), 'photo', 'taken'], [n('markings'), 'marking', 'logged'], [n('counts'), 'head count change', ''],
  ].filter(x => x[0] > 0).map(x => `${plural(x[0], x[1])}${x[2] ? ' ' + x[2] : ''}`);
}
function eotmCard() {
  if (eotm().hidden) return '';
  const monthName = new Date().toLocaleDateString('en-AU', { month: 'long' });
  const ph = eotmPhotos()[0];
  return `<button class="eotm" onclick="A.eotmView()">${ic('trophy')}<span style="flex:1"><span class="small">Employee of the Month · ${esc(monthName)}</span><br><b>Grace</b></span>${ph ? photoImg(ph, 'thumb', 'eotm-face') : ''}</button>`;
}

function jobCard(j) {
  const p = D.paddocks[j.paddockId];
  const mc = D.machines[j.machineId];
  return `<div class="card job ${j.done ? 'done' : ''}">
    <button class="tick ${j.done ? 'done' : ''}" onclick="A.toggleJob('${j.id}')" aria-label="Done">${j.done ? ic('check') : ''}</button>
    <div class="grow tap" onclick="A.jobView('${j.id}')">
      <div class="title">${esc(j.title)}</div>
      ${j.kind === 'Stock' && jobMobs(j).length ? `<div class="sub">${stockLine(j)}</div>${j.done ? `<div class="sub">Done ${fmtDate(j.doneDate)}</div>` : ''}` : `<div class="sub">${[mc && !mc.deleted ? mc.name : (j.kind && j.kind !== 'General' ? j.kind : ''), p ? p.name : '', j.done ? 'Done ' + fmtDate(j.doneDate) : ''].filter(Boolean).map(esc).join(' · ')}</div>`}
      ${dueBadge(j) ? `<div class="badges">${dueBadge(j)}</div>` : ''}
      ${j.notes && !j.done ? `<div class="sub small" style="font-style:italic">${esc(j.notes.length > 80 ? j.notes.slice(0, 80) + '…' : j.notes)}</div>` : ''}
    </div>
    ${j.photoId && D.photos[j.photoId] ? `<span onclick="A.photoView('${j.photoId}')">${photoImg(j.photoId)}</span>` : ''}
  </div>`;
}

function machOptions(sel) {
  return `<option value="">— None —</option>` + live('machines').sort(byName).map(m => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
}

/* machinery */
function pgMachinery() {
  const list = live('machines').sort(byName);
  return `<h1>Machinery</h1>
    ${list.map(m => {
      const open = live('jobs').filter(j => j.machineId === m.id && !j.done);
      const last = live('services').filter(s => s.machineId === m.id).sort((a, b) => b.date.localeCompare(a.date))[0];
      return `<div class="card tap" onclick="location.hash='#/machine/${m.id}'">
        <div class="row"><div class="title">${esc(m.name)}</div>${open.length ? `<span class="badge amber">${plural(open.length, 'job')}</span>` : ''}</div>
        <div class="sub">${last ? 'Last service ' + fmtDate(last.date) : 'No services logged'}</div>
        ${open.length ? `<div class="sub">${open.slice(0, 3).map(j => '• ' + esc(j.title)).join('<br>')}</div>` : ''}
      </div>`;
    }).join('') || '<div class="empty">No machines yet.<br>Add the sprayer, tractor, quad and the rest.</div>'}
    <button class="btn block" onclick="A.machForm()">${ic('plus')}Add a machine</button>`;
}
function pgMachine(r) {
  const m = D.machines[r.id];
  if (!m || m.deleted) return `<a class="back" href="#/machinery">${ic('back')}Machinery</a><div class="empty">That machine has been deleted.</div>`;
  const jobs = live('jobs').filter(j => j.machineId === m.id);
  const open = jobs.filter(j => !j.done).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const hist = [];
  live('services').filter(s => s.machineId === m.id).forEach(s => hist.push({ date: s.date, at: s.at, html: `<b>${esc(s.what)}</b>${s.notes ? '<br><span class="muted small">' + esc(s.notes) + '</span>' : ''}`, click: `A.serviceForm('${m.id}','${s.id}')` }));
  jobs.filter(j => j.done).forEach(j => hist.push({ date: j.doneDate || String(j.at).slice(0, 10), at: j.at, html: `${ic('check')} ${esc(j.title)}${j.doneBy ? ' <span class="muted small">· ' + esc(j.doneBy) + '</span>' : ''}`, click: `A.jobView('${j.id}')` }));
  hist.sort((a, b) => -byDateAt(a, b));
  return `<a class="back" href="#/machinery">${ic('back')}Machinery</a>
    <h1>${esc(m.name)}</h1>
    ${m.notes ? `<div class="card" style="white-space:pre-wrap">${esc(m.notes)}</div>` : ''}
    <h2>Needs doing <button class="btn small" onclick="A.jobForm(null,{machineId:'${m.id}',kind:'Machinery'})">${ic('plus')}Add</button></h2>
    ${open.map(jobCard).join('') || '<div class="empty">Nothing to do on this one.</div>'}
    <h2>History <button class="btn small ghost" onclick="A.serviceForm('${m.id}')">${ic('plus')}Log service</button></h2>
    <div class="card"><ul class="tl">${hist.map(h => `<li onclick="${h.click}" style="cursor:pointer"><div class="when">${fmtDate(h.date)}</div><div>${h.html}</div></li>`).join('') || '<li>Nothing logged yet</li>'}</ul></div>
    <div class="btnrow" style="margin-top:18px">
      <button class="btn ghost" onclick="A.machForm('${m.id}')">Edit</button>
      ${isOwner() ? `<button class="btn danger" onclick="A.del('machines','${m.id}','#/machinery')">Delete</button>` : ''}
    </div>`;
}

let mobFilter = 'all';
function pgMobs() {
  const list = activeMobs().filter(m => mobFilter === 'all' || m.species === mobFilter).sort(byName);
  const archived = live('mobs').filter(m => m.archived).length;
  return `<h1>Mobs</h1>
    <div class="seg">${['all', 'sheep', 'cattle'].map(f => `<button class="${mobFilter === f ? 'on' : ''}" onclick="A.mobFilter('${f}')">${f === 'all' ? 'All' : f === 'sheep' ? 'Sheep' : 'Cattle'}</button>`).join('')}</div>
    ${list.length ? list.map(mobCard).join('') : `<div class="empty">No mobs yet.<br>Add your first one below.</div>`}
    <button class="btn block" onclick="A.mobForm()">${ic('plus')}Add a mob</button>
    ${archived ? `<p style="text-align:center"><a class="linkbtn" href="#/oldmobs">Old mobs (${archived})</a></p>` : ''}`;
}
function mobCard(m) {
  const s = mobSummary(m);
  return `<div class="card tap" onclick="location.hash='#/mob/${m.id}'">
    <div class="row"><div class="title">${esc(m.name)}</div><div class="head">${s.head}</div></div>
    <div class="sub">${esc(s.cls.name)} · ${esc(s.locName)}${s.days !== null ? ` · day ${s.days + 1}` : ''}</div>
    ${s.whp ? `<div class="badges"><span class="badge warn">${ic('warn')}${s.whp.whpEnd && s.whp.whpEnd > today() ? 'WHP until ' + fmtDate(s.whp.whpEnd) : 'ESI until ' + fmtDate(s.whp.esiEnd)}</span></div>` : ''}
  </div>`;
}
function pgOldMobs() {
  const list = live('mobs').filter(m => m.archived).sort(byName);
  return `<a class="back" href="#/mobs">${ic('back')}Mobs</a><h1>Old mobs</h1>
    <p class="muted">Mobs that were merged, sold out or finished. Their history is kept.</p>
    ${list.map(m => `<div class="card tap" onclick="location.hash='#/mob/${m.id}'"><div class="title">${esc(m.name)}</div><div class="sub">${esc(cls(m.classId).name)} · ${esc(m.archiveNote || 'Finished')} ${fmtDate(m.archivedDate)}</div></div>`).join('') || '<div class="empty">None</div>'}`;
}

function pgMob(r) {
  const m = D.mobs[r.id];
  if (!m || m.deleted) return `<a class="back" href="#/mobs">${ic('back')}Mobs</a><div class="empty">That mob has been deleted.</div>`;
  const s = mobSummary(m);
  const ev = [];
  mobMoves(m.id).forEach(x => ev.push({ date: x.date, at: x.at, txt: x.toType === 'none' ? (x.note || 'Taken out of paddock') : `Moved to <b>${esc(locName(x))}</b>${x.note ? ' · ' + esc(x.note) : ''}` }));
  live('counts').filter(c => c.mobId === m.id).forEach(c => {
    const n = Number(c.change);
    const why = ({ split: 'Split', merge: 'Joined mobs', start: 'Starting count' })[c.reason] || (COUNT_REASONS.find(x => x[0] === c.reason) || [, c.reason])[1];
    ev.push({ date: c.date, at: c.at, txt: `<b>${n > 0 ? '+' : ''}${n}</b> head · ${esc(c.reason === 'start' ? 'Starting count' : why || '')}${c.note ? ' · ' + esc(c.note) : ''}` });
  });
  live('treatments').filter(x => x.mobId === m.id).forEach(x => {
    const e = treatEnds(x);
    ev.push({ date: x.date, at: x.at, txt: `<b>${esc(x.kind)}</b>: ${esc(x.product)}${x.dose ? ' · ' + esc(x.dose) : ''}${e.whpEnd ? ` · WHP clear ${fmtDate(e.whpEnd)}` : ''}${e.esiEnd ? ` · ESI clear ${fmtDate(e.esiEnd)}` : ''}${x.note ? ' · ' + esc(x.note) : ''}` });
  });
  live('markings').filter(x => x.mobId === m.id).forEach(x => ev.push({ date: x.date, at: x.at, txt: `<b>Marked</b>: ${x.count}${x.note ? ' · ' + esc(x.note) : ''}` }));
  live('jobs').filter(j => j.kind === 'Stock' && (j.mobsDone || {})[m.id] && !TASK_TREAT[j.task] && j.task !== 'Mark')
    .forEach(j => ev.push({ date: j.mobsDone[m.id], at: j.updated, txt: `<b>${esc(j.task || 'Job')}</b> done${j.title && j.title.indexOf(j.task) !== 0 ? ' · ' + esc(j.title) : ''}` }));
  const mobJobs = sortJobs(live('jobs').filter(j => !j.done && (j.mobIds || []).includes(m.id) && !(j.mobsDone || {})[m.id]));
  ev.sort((a, b) => -byDateAt(a, b));
  return `<a class="back" href="#/mobs">${ic('back')}Mobs</a>
    <div class="row"><h1>${esc(m.name)}</h1><div class="head" style="font-size:32px">${s.head}</div></div>
    <div class="sub" style="margin-top:-8px">${m.species === 'sheep' ? 'Sheep' : 'Cattle'} · ${esc(s.cls.name)}${m.archived ? ' · <b>Old mob</b>' : ''}</div>
    ${s.whp ? `<button class="alert" onclick="location.hash='#/withholding'">${ic('warn')}<span>Withholding: ${esc(s.whp.product)}<br><span class="small" style="font-weight:600">${s.whp.whpEnd && s.whp.whpEnd > today() ? 'Meat WHP clear ' + fmtDate(s.whp.whpEnd) : ''}${s.whp.esiEnd && s.whp.esiEnd > today() ? ' · ESI clear ' + fmtDate(s.whp.esiEnd) : ''}</span></span></button>` : ''}
    <div class="card">
      <dl class="kv"><dt>Where</dt><dd>${esc(s.locName)}</dd>
      ${s.days !== null ? `<dt>Since</dt><dd>${fmtDate(s.loc.date)} (day ${s.days + 1})</dd>` : ''}
      ${m.notes ? `<dt>Notes</dt><dd>${esc(m.notes)}</dd>` : ''}</dl>
    </div>
    ${m.archived ? `<div class="btnrow"><button class="btn ghost" onclick="A.unarchive('${m.id}')">Bring back this mob</button></div>` : `
    <div class="btnrow">
      <button class="btn" onclick="A.moveForm('${m.id}')">${ic('move')}Move</button>
      <button class="btn" onclick="A.treatForm('${m.id}')">${ic('treat')}Treat</button>
    </div>
    <div class="btnrow" style="margin-top:10px">
      <button class="btn ghost" onclick="A.countForm('${m.id}')">Change count</button>
      <button class="btn ghost" onclick="A.splitForm('${m.id}')">Split</button>
      <button class="btn ghost" onclick="A.mergeForm('${m.id}')">Join to another</button>
      <button class="btn ghost" onclick="A.mobForm('${m.id}')">Edit</button>
    </div>`}
    ${m.archived ? '' : `<h2>Jobs for this mob <button class="btn small" onclick="A.jobForm(null,{kind:'Stock',mobIds:['${m.id}']})">${ic('plus')}Add</button></h2>
    ${mobJobs.map(jobCard).join('') || '<div class="empty">Nothing waiting.</div>'}`}
    <h2>History</h2>
    <div class="card"><ul class="tl">${ev.map(e => `<li><div class="when">${fmtDate(e.date)}</div><div>${e.txt}</div></li>`).join('') || '<li>No history yet</li>'}</ul></div>
    <div class="btnrow" style="margin-top:18px">
      ${!m.archived ? `<button class="btn ghost" onclick="A.archiveForm('${m.id}')">Finish this mob</button>` : ''}
      ${isOwner() ? `<button class="btn danger" onclick="A.del('mobs','${m.id}','#/mobs')">Delete</button>` : ''}
    </div>`;
}

let padTab = 'paddocks';
function pgPaddocks() {
  const pads = livePads(), blocks = live('blocks').sort(byName);
  const total = pads.reduce((s, p) => s + padArea(p), 0);
  return `<h1>Paddocks</h1>
    <div class="seg"><button class="${padTab === 'paddocks' ? 'on' : ''}" onclick="A.padTab('paddocks')">Paddocks (${pads.length})</button><button class="${padTab === 'blocks' ? 'on' : ''}" onclick="A.padTab('blocks')">Blocks (${blocks.length})</button></div>
    ${padTab === 'paddocks' ? `
      ${pads.length ? `<p class="muted small">${fmtHa(total)} mapped in total</p>` + pads.map(padCard).join('') : `<div class="empty">No paddocks yet.<br>Draw them on the map, or bring them in from a KML file.</div>`}
      <div class="btnrow"><button class="btn" onclick="location.hash='#/map';setTimeout(()=>MapV.startDraw(),300)">${ic('draw')}Draw a paddock</button><button class="btn ghost" onclick="A.importFile()">${ic('upload')}Import KML</button></div>
    ` : `
      <p class="muted">A block is a group of paddocks you run as one, like when the gates are open between them.</p>
      ${blocks.map(blockCard).join('') || '<div class="empty">No blocks yet.</div>'}
      <button class="btn block" onclick="A.blockForm()">${ic('plus')}New block</button>
    `}`;
}
function statusLine(pid) {
  const st = padStatus(pid);
  if (st.grazing) return `<span class="badge">Grazing · day ${st.days + 1}</span>`;
  if (st.never) return `<span class="badge grey">No grazing recorded</span>`;
  return `<span class="badge amber">Resting ${plural(st.rest, 'day')}</span>`;
}
function dseLine(pid) {
  const d = padDSE(pid);
  if (!d.any) return '';
  if (d.unknown && !d.total) return `<span class="badge grey">DSE/ha: set class ratings</span>`;
  return `<span class="badge grey">${d.total.toFixed(1)} DSE/ha${d.unknown ? '+' : ''}</span>`;
}
function padCard(p) {
  const mobs = mobsIn(p.id);
  return `<div class="card tap" onclick="location.hash='#/paddock/${p.id}'">
    <div class="row"><div class="title">${esc(p.name)}</div><div class="muted">${padArea(p) ? fmtHa(padArea(p)) : 'no area'}</div></div>
    ${mobs.length ? `<div class="sub">${mobs.map(m => esc(m.name) + ' (' + mobHead(m.id) + ')').join(', ')}</div>` : ''}
    <div class="badges">${statusLine(p.id)}${dseLine(p.id)}</div>
  </div>`;
}
function blockCard(b) {
  const names = (b.members || []).map(i => D.paddocks[i]).filter(p => p && !p.deleted).map(p => p.name);
  const mobs = activeMobs().filter(m => { const l = mobLoc(m.id); return l && l.toType === 'block' && l.to === b.id; });
  return `<div class="card tap" onclick="A.blockForm('${b.id}')">
    <div class="row"><div class="title">${esc(b.name)}</div><div class="muted">${fmtHa(blockArea(b))}</div></div>
    <div class="sub">${esc(names.join(' + ') || 'No paddocks')}</div>
    ${mobs.length ? `<div class="badges">${mobs.map(m => `<span class="badge">${esc(m.name)} (${mobHead(m.id)})</span>`).join('')}</div>` : ''}
  </div>`;
}

function pgPaddock(r) {
  const p = D.paddocks[r.id];
  if (!p || p.deleted) return `<a class="back" href="#/paddocks">${ic('back')}Paddocks</a><div class="empty">That paddock has been deleted.</div>`;
  const st = padStatus(p.id), mobs = mobsIn(p.id), d = padDSE(p.id);
  const iv = grazing(p.id);
  const photos = live('photos').filter(x => x.paddockId === p.id).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const jobs = live('jobs').filter(j => j.paddockId === p.id && !j.done);
  const inBlocks = live('blocks').filter(b => (b.members || []).includes(p.id));
  return `<a class="back" href="#/paddocks">${ic('back')}Paddocks</a>
    <h1>${esc(p.name)}</h1>
    <div class="card"><dl class="kv">
      <dt>Size</dt><dd>${padArea(p) ? fmtHa(padArea(p)) : 'Not mapped'}${p.areaHa ? ' (entered)' : ''}</dd>
      <dt>Status</dt><dd>${st.grazing ? `Grazing since ${fmtDate(st.since)} (day ${st.days + 1})` : st.never ? 'No grazing recorded' : `Resting ${plural(st.rest, 'day')} (out ${fmtDate(st.lastOut)})`}</dd>
      ${mobs.length ? `<dt>Stock</dt><dd>${mobs.map(m => `<a href="#/mob/${m.id}">${esc(m.name)}</a> (${mobHead(m.id)})`).join('<br>')}</dd>` : ''}
      ${d.any ? `<dt>Stocking</dt><dd>${d.total ? d.total.toFixed(1) + ' DSE/ha' : ''}${d.unknown ? ' <span class="muted small">(some classes have no DSE rating, set them in More)</span>' : ''}</dd>` : ''}
      ${p.growing ? `<dt>Growing</dt><dd>${esc(p.growing)}</dd>` : ''}
      ${inBlocks.length ? `<dt>Blocks</dt><dd>${inBlocks.map(b => esc(b.name)).join(', ')}</dd>` : ''}
      ${p.notes ? `<dt>Notes</dt><dd style="white-space:pre-wrap">${esc(p.notes)}</dd>` : ''}
    </dl></div>
    <div class="btnrow">
      <button class="btn" onclick="location.hash='#/map?p=${p.id}'">${ic('map')}Show on map</button>
      <button class="btn ghost" onclick="A.padForm('${p.id}')">Edit details</button>
    </div>
    ${jobs.length ? `<h2>Jobs here</h2>${jobs.map(jobCard).join('')}` : ''}
    <h2>Grazing history</h2>
    <div class="card"><ul class="tl">${iv.map(i => `<li><div class="when">${fmtDate(i.from)}</div><div><a href="#/mob/${i.mob.id}"><b>${esc(i.mob.name)}</b></a> · ${i.to ? `out ${fmtDate(i.to)} (${plural(daysBetween(i.from, i.to), 'day')})` : 'still in'}</div></li>`).join('') || '<li>Nothing recorded yet</li>'}</ul></div>
    ${photos.length ? `<h2>Photos</h2><div class="grid3">${photos.map(x => `<span onclick="A.photoView('${x.id}')">${photoImg(x.id, 'thumb', '')}</span>`).join('')}</div>` : ''}
    <div class="btnrow" style="margin-top:18px">
      <button class="btn ghost" onclick="location.hash='#/map?p=${p.id}';setTimeout(()=>MapV.startDraw('${p.id}'),300)">${ic('draw')}Redraw boundary</button>
      ${isOwner() ? `<button class="btn danger" onclick="A.del('paddocks','${p.id}','#/paddocks')">Delete</button>` : ''}
    </div>`;
}

function pgWithholding() {
  const list = activeWithholding();
  return `<a class="back" href="#/">${ic('back')}Home</a><h1>Withholding</h1>
    <p class="muted">Every mob still inside a withholding period. WHP is the meat withholding period, ESI is the export slaughter interval.</p>
    ${list.map(x => {
      const m = D.mobs[x.mobId];
      const left = x.whpEnd && x.whpEnd > today() ? daysBetween(today(), x.whpEnd) : null;
      return `<div class="card tap" onclick="location.hash='#/mob/${m.id}'">
        <div class="row"><div class="title">${esc(m.name)}</div>${left !== null ? `<span class="badge warn">${plural(left, 'day')} left</span>` : ''}</div>
        <div class="sub">${esc(x.kind)}: ${esc(x.product)} · treated ${fmtDate(x.date)}</div>
        <div class="badges">
          ${x.whpEnd ? `<span class="badge ${x.whpEnd > today() ? 'warn' : 'grey'}">WHP clear ${fmtDate(x.whpEnd)}</span>` : ''}
          ${x.esiEnd ? `<span class="badge ${x.esiEnd > today() ? 'amber' : 'grey'}">ESI clear ${fmtDate(x.esiEnd)}</span>` : ''}
        </div></div>`;
    }).join('') || '<div class="empty">Nothing under withholding.</div>'}`;
}

function pgMore() {
  const last = META.lastSync ? new Date(META.lastSync).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'never';
  const cl = classes();
  return `<h1>More</h1>
    <div class="card"><dl class="kv">
      <dt>Farm</dt><dd>${esc(farmName() || 'Not named yet')} <button class="linkbtn" onclick="A.farmForm()">${farmName() ? 'change' : 'name it'}</button></dd>
      <dt>You</dt><dd>${esc(CFG.name)} <button class="linkbtn" onclick="A.nameForm()">change</button></dd>
      <dt>Access</dt><dd>${!CFG.api ? 'Not connected yet' : CFG.role === 'owner' ? 'Full (can delete)' : 'Helper (can add and edit)'}</dd>
      <dt>Last saved to Google</dt><dd>${esc(last)}</dd>
      ${syncErr ? `<dt>Problem</dt><dd style="color:var(--red)">${esc(syncErr)}</dd>` : ''}
    </dl></div>
    <div class="btnrow">
      <button class="btn" onclick="A.syncNow()">Sync now</button>
      <button class="btn ghost" onclick="A.connectForm()">${CFG.api ? 'Connection' : 'Connect to Google'}</button>
    </div>
    ${CFG.api && CFG.role === 'owner' ? `<h2>Share with family</h2><p class="muted">Send a link to Grace or Dad. They open it on their phone and they're in. No Google sign-in needed.</p><button class="btn block ghost" onclick="A.shareForm()">Get sharing links</button>` : ''}
    <h2>Stock classes and DSE <button class="btn small" onclick="A.classForm()">${ic('plus')}Add</button></h2>
    <p class="muted small">DSE ratings work out stocking rate. Starting figures come from the NSW Government stocking rates page. Blank ones weren't listed there, so put in your own.</p>
    <div class="card"><ul class="tl">${['sheep', 'cattle'].map(sp => cl.filter(c => c.species === sp).sort(byName).map(c =>
      `<li onclick="A.classForm('${c.id}')" style="cursor:pointer"><div class="when">${sp === 'sheep' ? 'Sheep' : 'Cattle'}</div><div class="row" style="flex:1"><b>${esc(c.name)}</b><span class="${c.dse == null || c.dse === '' ? 'muted' : ''}">${c.dse == null || c.dse === '' ? 'set DSE' : c.dse + ' DSE'}</span></div></li>`).join('')).join('')}</ul></div>
    <h2>Other</h2>
    <div class="btnrow">
      <button class="btn ghost" onclick="location.hash='#/withholding'">Withholding</button>
      <button class="btn ghost" onclick="location.hash='#/bin'">Recycle bin</button>
      <button class="btn ghost" onclick="A.backup()">Download a backup</button>
      ${isOwner() ? `<button class="btn ghost" onclick="A.eotmForm()">Employee of the Month</button>` : ''}
    </div>
    <p class="muted small" style="margin-top:24px;text-align:center">FarmEd ${VERSION} · Map imagery © Esri</p>`;
}

function pgBin() {
  const names = { mobs: 'Mob', paddocks: 'Paddock', blocks: 'Block', jobs: 'Job', photos: 'Photo', treatments: 'Treatment', classes: 'Class', machines: 'Machine', services: 'Service', markings: 'Marking' };
  const items = [];
  Object.keys(names).forEach(t => Object.values(D[t]).filter(r => r.deleted).forEach(r => items.push({ t, r })));
  items.sort((a, b) => String(b.r.updated).localeCompare(String(a.r.updated)));
  return `<a class="back" href="#/more">${ic('back')}More</a><h1>Recycle bin</h1>
    <p class="muted">Nothing is ever wiped. Deleted things wait here and can be put back.</p>
    ${items.map(({ t, r }) => `<div class="card"><div class="row"><div><div class="title">${esc(r.name || r.title || r.what || r.product || r.note || r.kind || 'Item')}</div><div class="sub">${names[t]} · deleted ${fmtDate(String(r.updated).slice(0, 10))}${r.by ? ' by ' + esc(r.by) : ''}</div></div>
      ${isOwner() ? `<button class="btn small ghost" onclick="A.restore('${t}','${r.id}')">Put back</button>` : ''}</div></div>`).join('') || '<div class="empty">Empty</div>'}`;
}

// read a sharing link (pasted or opened) and link this phone to the farm
function applyJoin(text) {
  const m = String(text || '').match(/#join=([^\s#]+)/);
  if (!m) return false;
  try {
    const j = JSON.parse(atob(decodeURIComponent(m[1])));
    if (!j.a || !j.k) return false;
    CFG.api = j.a; CFG.key = j.k; CFG.role = j.r; saveCfg();
    META.lastSrv = 0; saveMeta();
    return true;
  } catch (e) { return false; }
}
function renderWelcome() {
  $('#mapwrap').hidden = true; $('#view').hidden = false;
  $('#view').innerHTML = `<div class="welcome">
    <img src="logo.png" class="welcome-logo" alt="Boronia Livestock">
    <div class="logo">G'day</div>
    <p>This is FarmEd. Pop your first name in so everyone can see who did what.</p>
    ${field('Your name', `<input id="w-name" autocomplete="given-name" placeholder="e.g. Ed">`)}
    ${CFG.api ? `<p class="muted">✓ This phone is linked to the farm.</p>` : field('Got a link from Ed? Paste it here', `<input id="w-link" placeholder="https://…#join=…" autocomplete="off">`, 'Long-press the link in your text, tap Copy, then paste it here. Leave blank if you are setting up the farm yourself.')}
    <button class="btn block" onclick="A.saveName()">Start</button>
  </div>`;
}

/* ---------------- actions ---------------- */
const A = {
  closeSheet: () => closeSheet(),
  go: h => go(h),
  chip(el) { el.parentElement.querySelectorAll('.chip').forEach(c => c.classList.remove('on')); el.classList.add('on'); if (el.parentElement.dataset.chips === 'pkind') { const j = $('#ph-job'); if (j) j.checked = el.dataset.v === 'Fence'; }
    if (el.parentElement.dataset.chips === 'jkind') { const s = $('#jb-stock'), o = $('#jb-other'); if (s) s.hidden = el.dataset.v !== 'Stock'; if (o) o.hidden = el.dataset.v === 'Stock'; const t = $('#jb-tlabel'); if (t) t.textContent = el.dataset.v === 'Stock' ? 'Extra detail (optional)' : 'What needs doing'; const ti = $('#jb-title'); if (ti) ti.placeholder = el.dataset.v === 'Stock' ? 'e.g. Use the new drench' : 'e.g. Fix gate at the hut'; } },
  mobFilter(f) { mobFilter = f; render(); },
  padTab(t) { padTab = t; render(); },
  syncNow() { if (!CFG.api) { toast('Not connected to Google yet'); return; } syncErr = null; sync(); },

  saveName() {
    const n = val('w-name') || val('n-name');
    if (!n) return toast('Put your name in');
    if (val('w-link') && !applyJoin(val('w-link'))) return toast("That link doesn't look right. Copy the whole thing.");
    CFG.name = n; saveCfg();
    if (sheetOpen) closeSheet(); else render();
    pill();
    if (CFG.api) sync();
  },
  eotmView() {
    const e = eotm();
    const d = new Date();
    const line = e.blurb || EOTM_LINES[(d.getFullYear() * 12 + d.getMonth()) % EOTM_LINES.length];
    const did = graceDid();
    openSheet('Employee of the Month', `
      <div class="eotm-big">${eotmPhotos().length ? `<span onclick="A.photoView('${eotmPhotos()[0]}')">${photoImg(eotmPhotos()[0], 'full', 'eotm-photo')}</span>` : ic('trophy')}
        <div class="small">${esc(d.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' }))}</div>
        <div class="eotm-name">Grace</div>
        <p class="eotm-cite">${esc(line)}</p>
      </div>
      ${eotmPhotos().length > 1 ? `<h2>Hall of fame</h2><div class="grid3">${eotmPhotos().slice(1).map(id => `<span onclick="A.photoView('${id}')">${photoImg(id, 'thumb', '')}</span>`).join('')}</div>` : ''}
      <h2>This month on the books</h2>
      <div class="card">${did.length ? `<ul class="tl">${did.map(x => `<li>${ic('check')} ${esc(x)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0">Quiet month on the records, but we all know who really runs the place.</p>'}</div>
      <p class="muted small" style="text-align:center">Other nominees: nil. Selection panel: Ed. Appeals: not accepted.</p>
      <div class="btnrow">
        <button class="btn" onclick="document.getElementById('eoin').click()">${ic('camera')}Add photos of Grace</button>
        ${isOwner() ? `<button class="btn ghost" onclick="A.eotmForm()">Write the citation</button>` : ''}
      </div>`);
  },
  async eotmAddPhotos(files) {
    if (!files || !files.length) return;
    toast('Adding photos…');
    const ids = [];
    for (const file of files) {
      try {
        const id = uid();
        await KV.set('img:full:' + id, await resizeImage(file, 1600, 0.8));
        await KV.set('img:thumb:' + id, await resizeImage(file, 420, 0.6));
        put('photos', { id, date: today(), kind: 'Grace', note: 'Employee of the Month' });
        META.pendingPhotos.push(id);
        ids.push(id);
      } catch (e) { /* skip a photo that won't read */ }
    }
    saveMeta();
    if (!ids.length) return toast("Couldn't read those photos");
    put('settings', Object.assign({}, eotm(), { id: 'eotm', photoIds: (eotm().photoIds || []).concat(ids) }));
    toast(ids.length === 1 ? 'Photo added' : plural(ids.length, 'photo') + ' added');
    queueSync(300);
    A.eotmView();
  },
  eotmForm() {
    const e = eotm();
    openSheet('Citation', `
      ${field("What did Grace do? (leave blank for a random one each month)", `<textarea id="eo-blurb" placeholder="e.g. For drenching 400 ewes in the rain while Ed was 'busy' at work">${esc(e.blurb || '')}</textarea>`)}
      <label class="check"><input type="checkbox" id="eo-hide" ${e.hidden ? 'checked' : ''}> Hide the card from the home screen</label>
      <button class="btn block" onclick="A.saveEotm()">Save</button>`);
  },
  saveEotm() {
    put('settings', Object.assign({}, eotm(), { id: 'eotm', blurb: val('eo-blurb'), hidden: $('#eo-hide').checked }));
    toast('Saved');
    closeSheet();
  },
  farmForm() {
    openSheet('Farm name', field('Name of the farm', `<input id="fm-name" value="${esc(farmName())}" placeholder="e.g. the property name">`, 'Shows at the top of the app on everyone\'s phone.') + `<button class="btn block" onclick="A.saveFarm()">Save</button>`);
  },
  saveFarm() {
    const n = val('fm-name');
    if (!n) return toast('Put a name in');
    put('settings', Object.assign({}, D.settings.farm || {}, { id: 'farm', name: n }));
    toast('Farm name saved');
    closeSheet();
  },
  nameForm() {
    openSheet('Your name', field('Name', `<input id="n-name" value="${esc(CFG.name)}">`) + `<button class="btn block" onclick="A.saveName()">Save</button>`);
  },

  /* move */
  moveForm(mobId) {
    if (!activeMobs().length) return toast('Add a mob first (Mobs tab)');
    const sel = mobId || '';
    const cur = sel ? locKey(mobLoc(sel)) : '';
    openSheet('Move mob', `
      ${field('Which mob', `<select id="mv-mob" onchange="A.moveMobChanged()"><option value="">Choose…</option>${mobOptions(sel)}</select>`)}
      <p class="hint" id="mv-now">${sel ? 'Now in: ' + esc(locName(mobLoc(sel))) : ''}</p>
      ${field('Move to', `<select id="mv-to">${locOptions('', true)}</select>`)}
      ${field('Date', dateInput('mv-date'))}
      <label class="check"><input type="checkbox" id="mv-part" onchange="$('#mv-partbox').hidden=!this.checked"> Only move some of them</label>
      <div id="mv-partbox" hidden>
        ${field('How many to move', `<input id="mv-n" type="number" inputmode="numeric" min="1">`)}
        ${field('Name for the ones moving', `<input id="mv-name" placeholder="e.g. Ewes – twins">`)}
      </div>
      ${field('Note (optional)', `<input id="mv-note">`)}
      <button class="btn block" onclick="A.saveMove()">Move</button>`);
    if (cur) { const o = $('#mv-to option[value="' + cur + '"]'); if (o) o.textContent += ' (where they are now)'; }
  },
  moveMobChanged() { const id = val('mv-mob'); $('#mv-now').textContent = id ? 'Now in: ' + locName(mobLoc(id)) : ''; },
  saveMove() {
    const mobId = val('mv-mob'), to = val('mv-to'), date = val('mv-date') || today(), note = val('mv-note');
    if (!mobId) return toast('Choose a mob');
    if (to === locKey(mobLoc(mobId)) && !$('#mv-part').checked) return toast("They're already there");
    if ($('#mv-part').checked) {
      const n = parseInt(val('mv-n'), 10), head = mobHead(mobId);
      if (!n || n < 1) return toast('How many are moving?');
      if (n >= head) return toast(`That's the whole mob (${head}). Untick "only move some"`);
      const src = D.mobs[mobId];
      doSplit(mobId, n, val('mv-name') || src.name + ' (split)', src.classId, to, date);
      toast(`Moved ${n} to ${locName(moveRec('', to))}`);
    } else {
      put('moves', moveRec(mobId, to, date, note));
      toast(`${D.mobs[mobId].name} moved`);
    }
    closeSheet();
  },

  /* treat */
  treatForm(mobId, ctx) {
    if (!activeMobs().length) return toast('Add a mob first (Mobs tab)');
    treatCtx = ctx || null;
    const pre = Array.isArray(mobId) ? mobId : [mobId];
    const products = [...new Set(live('treatments').map(x => x.product).filter(Boolean))];
    const ms = activeMobs().sort(byName);
    openSheet('Treat mob', `
      <label class="fld"><span>Which mobs</span></label>
      <div class="card" style="padding:4px 14px">${ms.map(m => `<label class="check"><input type="checkbox" name="tr-mob" value="${m.id}" ${pre.includes(m.id) ? 'checked' : ''}> ${esc(m.name)} <span class="muted small">(${mobHead(m.id)} ${esc(cls(m.classId).name)})</span></label>`).join('')}</div>
      ${field('What', chips('tkind', TREAT_TYPES, (ctx && ctx.kind) || 'Drench'))}
      ${field('Product', `<input id="tr-prod" list="tr-prods" placeholder="e.g. product name" oninput="A.productFill()"><datalist id="tr-prods">${products.map(p => `<option value="${esc(p)}">`).join('')}</datalist>`)}
      ${field('Dose (optional)', `<input id="tr-dose" placeholder="e.g. 10 mL/head">`)}
      ${field('Meat withholding period (days)', `<input id="tr-whp" type="number" inputmode="numeric" min="0" placeholder="from the label">`)}
      ${field('Export slaughter interval, ESI (days, optional)', `<input id="tr-esi" type="number" inputmode="numeric" min="0">`)}
      ${field('Date', dateInput('tr-date'))}
      ${field('Note (optional)', `<input id="tr-note">`)}
      <button class="btn block" onclick="A.saveTreat()">Save treatment</button>`);
  },
  productFill() {
    const p = val('tr-prod').toLowerCase();
    const last = live('treatments').filter(x => String(x.product).toLowerCase() === p).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
    if (!last) return;
    if (!val('tr-whp') && last.whp !== undefined) $('#tr-whp').value = last.whp;
    if (!val('tr-esi') && last.esi !== undefined) $('#tr-esi').value = last.esi;
    if (!val('tr-dose') && last.dose) $('#tr-dose').value = last.dose;
    const ch = document.querySelector(`[data-chips="tkind"] .chip[data-v="${CSS.escape(last.kind || '')}"]`);
    if (ch) A.chip(ch);
  },
  saveTreat() {
    const mobs = [...document.querySelectorAll('input[name=tr-mob]:checked')].map(i => i.value);
    const product = val('tr-prod');
    if (!mobs.length) return toast('Tick at least one mob');
    if (!product) return toast('What product?');
    const base = { kind: chipVal('tkind') || 'Other', product, dose: val('tr-dose'), whp: Number(val('tr-whp') || 0), esi: Number(val('tr-esi') || 0), date: val('tr-date') || today(), note: val('tr-note') };
    if (treatCtx) base.jobId = treatCtx.jobId;
    mobs.forEach(mobId => put('treatments', Object.assign({ mobId }, base)));
    if (treatCtx && D.jobs[treatCtx.jobId]) {
      const jm = D.jobs[treatCtx.jobId].mobIds || [];
      finishStock(treatCtx.jobId, mobs.filter(m => jm.includes(m)), base.date);
    }
    treatCtx = null;
    toast(`Saved for ${plural(mobs.length, 'mob')}`);
    closeSheet();
  },

  /* mobs */
  mobForm(id) {
    const m = id ? D.mobs[id] : null;
    const sp = m ? m.species : 'sheep';
    openSheet(m ? 'Edit mob' : 'Add a mob', `
      ${field('Mob name', `<input id="mb-name" value="${esc(m ? m.name : '')}" placeholder="e.g. Ewes – Merino 2022 drop">`)}
      ${m ? '' : field('Sheep or cattle', chips('species', ['Sheep', 'Cattle'], sp === 'sheep' ? 'Sheep' : 'Cattle').replace(/onclick="A.chip\(this\)"/g, 'onclick="A.chip(this);A.speciesChanged()"'))}
      ${field('Class', `<select id="mb-class" data-mob="${m ? m.id : ''}" onchange="A.classPicked(this)">${classOptions(sp, m ? m.classId : '')}</select>`)}
      ${m ? '' : field('How many head', `<input id="mb-head" type="number" inputmode="numeric" min="0">`)}
      ${m ? '' : field('Where are they now', `<select id="mb-loc">${locOptions('', true)}</select>`)}
      ${m ? '' : field('Since (date)', dateInput('mb-date'))}
      ${field('Description / notes', `<textarea id="mb-notes" placeholder="Breed, age, tag colour, anything that helps">${esc(m ? m.notes || '' : '')}</textarea>`)}
      <button class="btn block" onclick="A.saveMob(${m ? `'${m.id}'` : ''})">${m ? 'Save' : 'Add mob'}</button>`);
  },
  speciesChanged() {
    const sp = chipVal('species') === 'Cattle' ? 'cattle' : 'sheep';
    $('#mb-class').innerHTML = classOptions(sp, '');
  },
  classPicked(sel) {
    if (sel.value !== '__new') return;
    const sp = D.mobs[sel.dataset.mob] ? D.mobs[sel.dataset.mob].species : (chipVal('species') === 'Cattle' ? 'cattle' : 'sheep');
    const name = prompt('Name of the new class (e.g. Heifers)');
    if (!name) { sel.selectedIndex = 0; return; }
    const c = put('classes', { name: name.trim(), species: sp, dse: null });
    sel.innerHTML = classOptions(sp, c.id);
  },
  saveMob(id) {
    const name = val('mb-name'), classId = val('mb-class');
    if (!name) return toast('Give the mob a name');
    if (!classId || classId === '__new') return toast('Pick a class');
    if (id) {
      put('mobs', Object.assign({}, D.mobs[id], { name, classId, notes: val('mb-notes') }));
      toast('Saved');
    } else {
      const head = parseInt(val('mb-head'), 10);
      if (isNaN(head) || head < 0) return toast('How many head?');
      const date = val('mb-date') || today();
      const m = put('mobs', { name, classId, species: chipVal('species') === 'Cattle' ? 'cattle' : 'sheep', notes: val('mb-notes') });
      put('counts', { mobId: m.id, date, change: head, reason: 'start' });
      put('moves', moveRec(m.id, val('mb-loc'), date, ''));
      toast(name + ' added');
    }
    closeSheet();
  },
  countForm(id) {
    const m = D.mobs[id];
    openSheet('Change count', `
      <p class="muted">${esc(m.name)} has <b>${mobHead(id)}</b> head now.</p>
      ${field('What happened', `<select id="ct-why">${COUNT_REASONS.map(r => `<option value="${r[0]}">${r[1]}</option>`).join('')}</select>`)}
      ${field('How many (or the new total for a recount)', `<input id="ct-n" type="number" inputmode="numeric" min="0">`)}
      ${field('Date', dateInput('ct-date'))}
      ${field('Note (optional)', `<input id="ct-note">`)}
      <button class="btn block" onclick="A.saveCount('${id}')">Save</button>`);
  },
  saveCount(id) {
    const why = val('ct-why'), n = parseInt(val('ct-n'), 10);
    if (isNaN(n) || n < 0) return toast('Enter a number');
    const r = COUNT_REASONS.find(x => x[0] === why);
    const change = r[2] === 0 ? n - mobHead(id) : r[2] * n;
    if (change === 0) return toast('No change to save');
    if (mobHead(id) + change < 0) return toast("That's more than are in the mob");
    put('counts', { mobId: id, date: val('ct-date') || today(), change, reason: why, note: val('ct-note') });
    toast('Count updated');
    closeSheet();
  },
  splitForm(id) {
    const m = D.mobs[id];
    openSheet('Split mob', `
      <p class="muted">Take some out of <b>${esc(m.name)}</b> (${mobHead(id)} head) and make them their own mob.</p>
      ${field('How many', `<input id="sp-n" type="number" inputmode="numeric" min="1">`)}
      ${field('New mob name', `<input id="sp-name" placeholder="e.g. Ewes – twins">`)}
      ${field('Class', `<select id="sp-class" data-mob="${id}" onchange="A.classPicked(this)">${classOptions(m.species, m.classId)}</select>`)}
      ${field('Where do they go', `<select id="sp-to">${locOptions(locKey(mobLoc(id)), true)}</select>`)}
      ${field('Date', dateInput('sp-date'))}
      <button class="btn block" onclick="A.saveSplit('${id}')">Split</button>`);
  },
  saveSplit(id) {
    const n = parseInt(val('sp-n'), 10), head = mobHead(id);
    if (!n || n < 1) return toast('How many?');
    if (n >= head) return toast(`There are only ${head} in the mob`);
    const name = val('sp-name');
    if (!name) return toast('Name the new mob');
    const nm = doSplit(id, n, name, val('sp-class'), val('sp-to'), val('sp-date') || today());
    go('#/mob/' + nm.id);
  },
  mergeForm(id) {
    const m = D.mobs[id];
    const others = activeMobs().filter(x => x.id !== id && x.species === m.species);
    if (!others.length) return toast('No other ' + m.species + ' mobs to join with');
    openSheet('Join to another mob', `
      <p class="muted">All ${mobHead(id)} head of <b>${esc(m.name)}</b> go into the mob you pick. ${esc(m.name)} moves to Old mobs with its history kept.</p>
      ${field('Join into', `<select id="mg-to">${others.sort(byName).map(o => `<option value="${o.id}">${esc(o.name)} (${mobHead(o.id)}) · ${esc(locName(mobLoc(o.id)))}</option>`).join('')}</select>`)}
      ${field('Date', dateInput('mg-date'))}
      <button class="btn block" onclick="A.saveMerge('${id}')">Join mobs</button>`);
  },
  saveMerge(id) {
    const to = val('mg-to'), date = val('mg-date') || today();
    const a = D.mobs[id], b = D.mobs[to], n = mobHead(id);
    if (n > 0) {
      put('counts', { mobId: id, date, change: -n, reason: 'merge', note: 'Into ' + b.name });
      put('counts', { mobId: to, date, change: n, reason: 'merge', note: 'From ' + a.name });
    }
    put('moves', moveRec(id, '', date, 'Joined into ' + b.name));
    put('mobs', Object.assign({}, a, { archived: true, archivedDate: date, archiveNote: 'Joined into ' + b.name }));
    toast('Mobs joined');
    go('#/mob/' + to);
  },
  archiveForm(id) {
    const m = D.mobs[id];
    openSheet('Finish this mob', `
      <p class="muted">Use this when a mob is sold out or finished. It moves to Old mobs and keeps all its history. (Use Change count first to record any sales or deaths.)</p>
      ${field('Reason', `<input id="ar-note" placeholder="e.g. All sold" value="${mobHead(id) === 0 ? 'All gone' : ''}">`)}
      ${field('Date', dateInput('ar-date'))}
      <button class="btn block" onclick="A.saveArchive('${id}')">Finish mob</button>`);
  },
  saveArchive(id) {
    const date = val('ar-date') || today(), note = val('ar-note') || 'Finished';
    put('moves', moveRec(id, '', date, note));
    put('mobs', Object.assign({}, D.mobs[id], { archived: true, archivedDate: date, archiveNote: note }));
    go('#/mobs');
  },
  unarchive(id) {
    put('mobs', Object.assign({}, D.mobs[id], { archived: false }));
    toast('Mob is back. Move it into a paddock.');
    render();
  },

  /* jobs */
  jobForm(id, preset = {}) {
    const j = id ? D.jobs[id] : Object.assign({ kind: 'General' }, preset);
    const stock = j.kind === 'Stock';
    const ms = activeMobs().sort(byName);
    openSheet(id ? 'Edit job' : 'New job', `
      ${field('Type', chips('jkind', JOB_KINDS, j.kind || 'General'))}
      <div id="jb-stock" ${stock ? '' : 'hidden'}>
        ${field('What needs doing', chips('stask', STOCK_TASKS, j.task || ''))}
        <label class="fld"><span>Which mobs</span></label>
        <div class="card" style="padding:4px 14px">${ms.map(m => `<label class="check"><input type="checkbox" name="jb-mob" value="${m.id}" ${(j.mobIds || []).includes(m.id) ? 'checked' : ''}> ${esc(m.name)} <span class="muted small">${esc(locName(mobLoc(m.id)))}</span></label>`).join('') || '<p class="muted">No mobs yet.</p>'}</div>
      </div>
      <label class="fld"><span id="jb-tlabel">${stock ? 'Extra detail (optional)' : 'What needs doing'}</span><input id="jb-title" value="${esc(j.title || '')}" placeholder="${stock ? 'e.g. Use the new drench' : 'e.g. Fix gate at the hut'}"></label>
      <div id="jb-other" ${stock ? 'hidden' : ''}>
        ${field('Machine (optional)', `<select id="jb-mach" onchange="if(this.value){const c=document.querySelector('[data-chips=jkind] .chip[data-v=Machinery]');if(c)A.chip(c);}">${machOptions(j.machineId)}</select>`)}
        ${field('Paddock (optional)', `<select id="jb-pad">${padOptions(j.paddockId)}</select>`)}
      </div>
      ${field('Do by (optional)', `<input type="date" id="jb-due" value="${esc(j.dueDate || '')}">`)}
      ${field('Notes (optional)', `<textarea id="jb-notes" placeholder="e.g. Hoses bought, in the shed">${esc(j.notes || '')}</textarea>`)}
      <button class="btn block" onclick="A.saveJob(${id ? `'${id}'` : ''})">${id ? 'Save' : 'Add job'}</button>`);
  },
  saveJob(id) {
    let title = val('jb-title');
    const chosen = chipVal('jkind') || 'General';
    let extra;
    if (chosen === 'Stock') {
      const task = chipVal('stask');
      const mobIds = [...document.querySelectorAll('input[name=jb-mob]:checked')].map(i => i.value);
      if (!task) return toast('What needs doing? (Drench, Mark…)');
      if (!mobIds.length) return toast('Tick at least one mob');
      const names = mobIds.map(i => D.mobs[i].name);
      const auto = `${task === 'Mark' ? 'Mark' : task} – ${names.length === 1 ? names[0] : names.length + ' mobs'}`;
      title = title ? `${task}: ${title}` : auto;
      extra = { kind: 'Stock', task, mobIds, machineId: '', paddockId: '' };
    } else {
      if (!title) return toast('What needs doing?');
      extra = { kind: val('jb-mach') ? 'Machinery' : chosen, machineId: val('jb-mach'), paddockId: val('jb-pad'), task: '', mobIds: [] };
    }
    const rec = Object.assign({}, id ? D.jobs[id] : { done: false, mobsDone: {} }, extra, { title, dueDate: val('jb-due'), notes: val('jb-notes') });
    put('jobs', rec);
    toast(id ? 'Saved' : 'Job added');
    closeSheet();
  },
  toggleJob(id) {
    const j = D.jobs[id];
    if (!j.done && j.kind === 'Stock' && jobMobs(j).length) {
      const left = jobLeft(j);
      if (left.length > 1) {
        return openSheet('Which mob is done?', `
          <p class="muted">${esc(j.task || 'Job')}: tick off one mob, or all of them.</p>
          ${left.map(m => `<button class="btn block ghost" style="margin-bottom:8px" onclick="A.stockDone('${id}','${m.id}')">${esc(m.name)} <span class="small">(${esc(locName(mobLoc(m.id)))})</span></button>`).join('')}
          <button class="btn block" onclick="A.stockDone('${id}','ALL')">All of them</button>`);
      }
      return A.stockDone(id, 'ALL');
    }
    put('jobs', Object.assign({}, j, { done: !j.done, doneDate: !j.done ? today() : '', doneBy: !j.done ? CFG.name : '', mobsDone: j.done ? {} : j.mobsDone || {} }));
    if (!j.done) toast('Done ✓');
    if (sheetOpen) closeSheet(); else render();
  },
  stockDone(jobId, which) {
    const j = D.jobs[jobId];
    const mobIds = which === 'ALL' ? jobLeft(j).map(m => m.id) : [which];
    if (TASK_TREAT[j.task]) return A.treatForm(mobIds, { jobId, kind: TASK_TREAT[j.task] });
    if (j.task === 'Mark') return A.markForm(jobId, mobIds);
    finishStock(jobId, mobIds, today());
    toast('Done ✓');
    if (sheetOpen) closeSheet(); else render();
  },
  markForm(jobId, mobIds) {
    openSheet('Marking', `
      ${mobIds.map(id => field(`${D.mobs[id].name}: how many marked?`, `<input id="mk-${id}" type="number" inputmode="numeric" min="0">`)).join('')}
      ${field('Date', dateInput('mk-date'))}
      <label class="check"><input type="checkbox" id="mk-add"> Add them to the mob's head count</label>
      <p class="hint">Tick this if the lambs or calves are counted as part of this mob.</p>
      <button class="btn block" onclick="A.saveMark('${jobId}','${mobIds.join(',')}')">Save</button>`);
  },
  saveMark(jobId, ids) {
    const mobIds = ids.split(','), date = val('mk-date') || today(), add = $('#mk-add').checked;
    for (const id of mobIds) if (val('mk-' + id) === '') return toast('Put a number in for each mob (0 is fine)');
    mobIds.forEach(id => {
      const n = parseInt(val('mk-' + id), 10) || 0;
      put('markings', { mobId: id, date, count: n, jobId });
      if (add && n > 0) put('counts', { mobId: id, date, change: n, reason: 'born', note: 'Marked' });
    });
    finishStock(jobId, mobIds, date);
    toast('Marking saved');
    closeSheet();
  },
  jobView(id) {
    const j = D.jobs[id], p = D.paddocks[j.paddockId], mc = D.machines[j.machineId];
    openSheet(j.title, `
      ${j.photoId && D.photos[j.photoId] ? `<div onclick="A.photoView('${j.photoId}')">${photoImg(j.photoId, 'thumb', 'photo-big')}</div><br>` : ''}
      <div class="card"><dl class="kv">
        <dt>Type</dt><dd>${esc(j.kind || 'General')}${j.task ? ' · ' + esc(j.task) : ''}</dd>
        ${jobMobs(j).length ? `<dt>Mobs</dt><dd>${stockLine(j)}</dd>` : ''}
        ${j.dueDate ? `<dt>Do by</dt><dd>${fmtDate(j.dueDate)}</dd>` : ''}
        ${mc && !mc.deleted ? `<dt>Machine</dt><dd><a href="#/machine/${mc.id}" onclick="A.go('#/machine/${mc.id}');return false">${esc(mc.name)}</a></dd>` : ''}
        ${p ? `<dt>Paddock</dt><dd>${esc(p.name)}</dd>` : ''}
        <dt>Added</dt><dd>${fmtDate(String(j.at).slice(0, 10))}${j.by ? ' by ' + esc(j.by) : ''}</dd>
        ${j.done ? `<dt>Done</dt><dd>${fmtDate(j.doneDate)}${j.doneBy ? ' by ' + esc(j.doneBy) : ''}</dd>` : ''}
        ${j.notes ? `<dt>Notes</dt><dd style="white-space:pre-wrap">${esc(j.notes)}</dd>` : ''}
      </dl></div>
      <div class="btnrow">
        <button class="btn" onclick="A.toggleJob('${id}')">${j.done ? 'Not done yet' : ic('check') + 'Mark done'}</button>
        <button class="btn ghost" onclick="A.jobForm('${id}')">Edit</button>
        ${j.photoId && D.photos[j.photoId] && D.photos[j.photoId].lat ? `<button class="btn ghost" onclick="A.go('#/map?photo=${j.photoId}')">${ic('pin')}Map</button>` : ''}
        ${isOwner() ? `<button class="btn danger" onclick="A.del('jobs','${id}')">Delete</button>` : ''}
      </div>`);
  },

  /* machinery */
  machForm(id) {
    const m = id ? D.machines[id] : {};
    openSheet(id ? 'Edit machine' : 'Add a machine', `
      ${field('Name', `<input id="mc-name" value="${esc(m.name || '')}" placeholder="e.g. Boom sprayer">`)}
      ${field('Notes (optional)', `<textarea id="mc-notes" placeholder="Make and model, oil type, filter numbers, anything handy">${esc(m.notes || '')}</textarea>`)}
      <button class="btn block" onclick="A.saveMach(${id ? `'${id}'` : ''})">${id ? 'Save' : 'Add machine'}</button>`);
  },
  saveMach(id) {
    const name = val('mc-name');
    if (!name) return toast('Name the machine');
    const m = put('machines', Object.assign({}, id ? D.machines[id] : {}, { name, notes: val('mc-notes') }));
    if (id) { toast('Saved'); closeSheet(); } else go('#/machine/' + m.id);
  },
  serviceForm(machineId, id) {
    const s = id ? D.services[id] : {};
    openSheet(id ? 'Service' : 'Log a service', `
      ${field('What was done', `<input id="sv-what" value="${esc(s.what || '')}" placeholder="e.g. Oil and filters changed">`)}
      ${field('Date', dateInput('sv-date', s.date))}
      ${field('Notes (optional)', `<textarea id="sv-notes" placeholder="Hours, parts used, cost">${esc(s.notes || '')}</textarea>`)}
      <button class="btn block" onclick="A.saveService('${machineId}'${id ? `,'${id}'` : ''})">Save</button>
      ${id && isOwner() ? `<button class="btn block danger" style="margin-top:10px" onclick="A.del('services','${id}')">Delete</button>` : ''}`);
  },
  saveService(machineId, id) {
    const what = val('sv-what');
    if (!what) return toast('What was done?');
    put('services', Object.assign({}, id ? D.services[id] : {}, { machineId, what, date: val('sv-date') || today(), notes: val('sv-notes') }));
    toast('Saved');
    closeSheet();
  },

  /* photos */
  photo() {
    // start the GPS straight away so it's ready when the photo comes back
    pendingFix = null;
    gpsPromise = new Promise(res => {
      if (!navigator.geolocation) return res(null);
      navigator.geolocation.getCurrentPosition(p => res(p), () => res(null), { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
    });
    const inp = $('#camin');
    inp.value = '';
    inp.click();
  },
  async photoTaken(file) {
    if (!file) return;
    toast('Getting photo…');
    let full, thumb;
    try {
      full = await resizeImage(file, 1600, 0.8);
      thumb = await resizeImage(file, 420, 0.6);
    } catch (e) { return toast("Couldn't read that photo"); }
    pendingPhoto = { full, thumb, id: uid() };
    openSheet('New photo', `
      <img class="photo-big" src="${thumb}" alt="">
      <p id="ph-gps" class="muted">${ic('pin')} Finding your location…</p>
      ${field('What is it', chips('pkind', PHOTO_KINDS, 'Fence'))}
      ${field('Note', `<textarea id="ph-note" placeholder="e.g. Top wire down near the trough"></textarea>`)}
      ${field('Paddock', `<select id="ph-pad">${padOptions('')}</select>`)}
      <label class="check"><input type="checkbox" id="ph-job" checked> Add to the jobs list</label>
      <button class="btn block" onclick="A.savePhoto()">Save photo</button>`);
    $('#toast').hidden = true;
    const pos = await (gpsPromise || Promise.resolve(null));
    if (!pendingPhoto) return;
    const g = $('#ph-gps');
    if (pos) {
      pendingFix = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy) };
      const pad = paddockAt(pendingFix.lat, pendingFix.lng);
      if (g) g.innerHTML = `${ic('pin')} Location saved (±${pendingFix.acc} m)${pad ? ' · in <b>' + esc(pad.name) + '</b>' : ''}`;
      if (pad && $('#ph-pad')) $('#ph-pad').value = pad.id;
    } else if (g) g.innerHTML = `${ic('pin')} No GPS fix. Pick the paddock below.`;
  },
  async savePhoto() {
    if (!pendingPhoto) return;
    const { id, full, thumb } = pendingPhoto;
    await KV.set('img:full:' + id, full);
    await KV.set('img:thumb:' + id, thumb);
    const kind = chipVal('pkind') || 'Other', note = val('ph-note'), paddockId = val('ph-pad');
    const rec = Object.assign({ id, date: today(), kind, note, paddockId }, pendingFix || {});
    if ($('#ph-job').checked) {
      const pad = D.paddocks[paddockId];
      const job = put('jobs', { title: note || `${kind === 'Fence' ? 'Fix fence' : kind}${pad ? ' – ' + pad.name : ''}`, kind: JOB_KINDS.includes(kind) ? kind : 'General', paddockId, photoId: id, done: false });
      rec.jobId = job.id;
    }
    put('photos', rec);
    META.pendingPhotos.push(id); saveMeta();
    pendingPhoto = null;
    toast('Photo saved');
    closeSheet();
    queueSync(300);
  },
  photoView(id) {
    const p = D.photos[id];
    if (!p) return;
    const pad = D.paddocks[p.paddockId], job = D.jobs[p.jobId];
    openSheet(p.kind || 'Photo', `
      ${photoImg(id, 'full', 'photo-big')}
      <div class="card" style="margin-top:12px"><dl class="kv">
        <dt>Taken</dt><dd>${fmtDate(p.date)}${p.by ? ' by ' + esc(p.by) : ''}</dd>
        ${pad ? `<dt>Paddock</dt><dd>${esc(pad.name)}</dd>` : ''}
        ${p.note ? `<dt>Note</dt><dd>${esc(p.note)}</dd>` : ''}
        ${job && !job.deleted ? `<dt>Job</dt><dd>${job.done ? 'Done ✓' : 'Still to do'}</dd>` : ''}
      </dl></div>
      <div class="btnrow">
        ${p.lat ? `<button class="btn ghost" onclick="A.go('#/map?photo=${id}')">${ic('pin')}Show on map</button>` : ''}
        ${job && !job.deleted ? `<button class="btn ghost" onclick="A.jobView('${job.id}')">Open job</button>` : ''}
        ${isOwner() ? `<button class="btn danger" onclick="A.del('photos','${id}')">Delete</button>` : ''}
      </div>`);
  },

  /* paddocks & blocks */
  padForm(id) {
    const p = D.paddocks[id];
    openSheet('Paddock details', `
      ${field('Name', `<input id="pd-name" value="${esc(p.name)}">`)}
      ${field("What's growing", `<input id="pd-grow" value="${esc(p.growing || '')}" placeholder="e.g. Phalaris and clover / Cowpeas and millet">`)}
      ${field('Size in hectares (leave blank to use the map)', `<input id="pd-ha" type="number" inputmode="decimal" step="0.01" value="${esc(p.areaHa || '')}" placeholder="${p.areaCalc ? p.areaCalc.toFixed(2) + ' from map' : ''}">`)}
      ${field('Notes', `<textarea id="pd-notes" placeholder="Weeds, soil, water, anything">${esc(p.notes || '')}</textarea>`)}
      <button class="btn block" onclick="A.savePad('${id}')">Save</button>`);
  },
  savePad(id) {
    const name = val('pd-name');
    if (!name) return toast('Give it a name');
    put('paddocks', Object.assign({}, D.paddocks[id], { name, growing: val('pd-grow'), areaHa: val('pd-ha') ? Number(val('pd-ha')) : '', notes: val('pd-notes') }));
    closeSheet();
    if (MapV.map) MapV.refresh();
  },
  newPadForm(pts) {
    const ha = areaHa(pts);
    openSheet('Name this paddock', `
      <p class="muted">${fmtHa(ha)}</p>
      ${field('Paddock name', `<input id="np-name" placeholder="e.g. Hut Paddock">`)}
      <button class="btn block" onclick="A.saveNewPad()">Save paddock</button>`);
    newPadPts = pts;
    setTimeout(() => { const i = $('#np-name'); if (i) i.focus(); }, 200);
  },
  saveNewPad() {
    const name = val('np-name');
    if (!name) return toast('Give it a name');
    put('paddocks', { name, geom: newPadPts, areaCalc: +areaHa(newPadPts).toFixed(3) });
    newPadPts = null;
    toast(name + ' saved');
    closeSheet();
    MapV.refresh();
  },
  blockForm(id) {
    const b = id ? D.blocks[id] : { members: [] };
    const pads = livePads();
    if (pads.length < 2) return toast('Map at least two paddocks first');
    const mobsHere = id ? activeMobs().filter(m => { const l = mobLoc(m.id); return l && l.toType === 'block' && l.to === id; }) : [];
    openSheet(id ? 'Edit block' : 'New block', `
      ${field('Block name', `<input id="bk-name" value="${esc(b.name || '')}" placeholder="e.g. Dairy, Hut & Flat North">`)}
      <label class="fld"><span>Paddocks in this block</span></label>
      <div class="card" style="padding:4px 14px">${pads.map(p => `<label class="check"><input type="checkbox" name="bk-p" value="${p.id}" ${(b.members || []).includes(p.id) ? 'checked' : ''}> ${esc(p.name)} <span class="muted small">${padArea(p) ? fmtHa(padArea(p)) : ''}</span></label>`).join('')}</div>
      ${mobsHere.length ? field('Date of this change (gate opened or shut)', dateInput('bk-date'), `Stock in this block now: ${mobsHere.map(m => m.name).join(', ')}. Their grazing history will change from this date.`) : ''}
      <button class="btn block" onclick="A.saveBlock(${id ? `'${id}'` : ''})">Save block</button>
      ${id && isOwner() ? `<button class="btn block danger" style="margin-top:10px" onclick="A.del('blocks','${id}')">Delete block</button>` : ''}`);
  },
  saveBlock(id) {
    const name = val('bk-name');
    const members = [...document.querySelectorAll('input[name=bk-p]:checked')].map(i => i.value);
    if (!name) return toast('Name the block');
    if (members.length < 2) return toast('Tick at least two paddocks');
    const old = id ? (D.blocks[id].members || []).slice().sort().join() : '';
    const b = put('blocks', Object.assign({}, id ? D.blocks[id] : {}, { name, members }));
    if (id && old !== members.slice().sort().join()) {
      const date = val('bk-date') || today();
      activeMobs().forEach(m => {
        const l = mobLoc(m.id);
        if (l && l.toType === 'block' && l.to === id) put('moves', moveRec(m.id, 'b:' + b.id, date, 'Block changed'));
      });
    }
    toast('Block saved');
    closeSheet();
  },

  importFile() {
    const inp = $('#filein');
    inp.value = '';
    inp.click();
  },
  async fileChosen(file) {
    if (!file) return;
    let shapes = [];
    try {
      const name = file.name.toLowerCase();
      if (name.endsWith('.kmz')) shapes = parseKML(await unzipKml(await file.arrayBuffer()));
      else {
        const text = await file.text();
        shapes = text.trim().startsWith('{') ? parseGeoJSON(JSON.parse(text)) : parseKML(text);
      }
    } catch (e) { return toast("Couldn't read that file"); }
    if (!shapes.length) return toast('No paddock shapes found in that file');
    importShapes = shapes;
    const have = new Set(livePads().map(p => p.name.toLowerCase()));
    openSheet('Import paddocks', `
      <p class="muted">Found ${plural(shapes.length, 'shape')}. Untick any you don't want.</p>
      <div class="card" style="padding:4px 14px">${shapes.map((s, i) => `<label class="check"><input type="checkbox" name="im-s" value="${i}" ${have.has(s.name.toLowerCase()) ? '' : 'checked'}> ${esc(s.name)} <span class="muted small">${fmtHa(areaHa(s.pts))}${have.has(s.name.toLowerCase()) ? ' · already have one with this name' : ''}</span></label>`).join('')}</div>
      <button class="btn block" onclick="A.saveImport()">Import</button>`);
  },
  saveImport() {
    const idx = [...document.querySelectorAll('input[name=im-s]:checked')].map(i => Number(i.value));
    idx.forEach(i => { const s = importShapes[i]; put('paddocks', { name: s.name, geom: s.pts, areaCalc: +areaHa(s.pts).toFixed(3) }); });
    toast(`Imported ${plural(idx.length, 'paddock')}`);
    importShapes = null;
    go('#/map');
    setTimeout(() => MapV.fitAll(), 300);
  },

  /* classes */
  classForm(id) {
    const c = id ? cls(id) : { species: 'sheep' };
    openSheet(id ? c.name : 'New stock class', `
      ${id ? '' : field('Name', `<input id="cl-name" placeholder="e.g. Heifers">`)}
      ${id ? '' : field('Sheep or cattle', chips('clsp', ['Sheep', 'Cattle'], 'Sheep'))}
      ${field('DSE rating per head', `<input id="cl-dse" type="number" inputmode="decimal" step="0.1" min="0" value="${c.dse == null ? '' : esc(c.dse)}">`, 'Dry sheep equivalent. A 50 kg wether is 1.0.')}
      <button class="btn block" onclick="A.saveClass(${id ? `'${id}'` : ''})">Save</button>
      ${id && isOwner() && !activeMobs().some(m => m.classId === id) ? `<button class="btn block danger" style="margin-top:10px" onclick="A.del('classes','${id}')">Delete class</button>` : ''}`);
  },
  saveClass(id) {
    const dse = val('cl-dse') === '' ? null : Number(val('cl-dse'));
    if (id) put('classes', Object.assign({}, cls(id), { dse }));
    else {
      const name = val('cl-name');
      if (!name) return toast('Name it');
      put('classes', { name, species: chipVal('clsp') === 'Cattle' ? 'cattle' : 'sheep', dse });
    }
    closeSheet();
  },

  /* deleting */
  del(t, id, goTo) {
    if (!isOwner()) return toast('Only Ed can delete');
    const r = D[t][id];
    if (!confirm('Delete this? It goes to the recycle bin and can be put back.')) return;
    put(t, Object.assign({}, r, { deleted: true }));
    if (t === 'photos' && r.jobId && D.jobs[r.jobId]) { /* keep job */ }
    toast('Moved to recycle bin');
    if (goTo) go(goTo); else if (sheetOpen) closeSheet(); else render();
    if (MapV.map) MapV.refresh();
  },
  restore(t, id) {
    put(t, Object.assign({}, D[t][id], { deleted: false }));
    toast('Put back');
    render();
  },

  /* connection & sharing */
  connectForm() {
    openSheet('Connect to Google', `
      ${field('Got a sharing link? Paste it here', `<input id="cn-link" placeholder="https://…#join=…" autocomplete="off">`)}
      <p class="muted">Or paste the two things from the setup guide:</p>
      ${field('Web app link', `<input id="cn-api" value="${esc(CFG.api || '')}" placeholder="https://script.google.com/macros/s/…/exec">`)}
      ${field('Key', `<input id="cn-key" value="${esc(CFG.key || '')}" autocomplete="off">`)}
      <button class="btn block" onclick="A.saveConnect()">Test and save</button>`);
  },
  async saveConnect() {
    if (val('cn-link')) {
      if (!applyJoin(val('cn-link'))) return toast("That link doesn't look right. Copy the whole thing.");
      toast('Linked to the farm'); closeSheet(); sync(); return;
    }
    const api = val('cn-api'), key = val('cn-key');
    if (!/^https:\/\//.test(api) || !key) return toast('Paste both the link and the key');
    const old = { api: CFG.api, key: CFG.key };
    CFG.api = api; CFG.key = key;
    toast('Checking…');
    try {
      const r = await apiCheck();
      CFG.role = r.role; saveCfg();
      toast(r.role === 'owner' ? 'Connected with full access' : 'Connected');
      closeSheet(); sync();
    } catch (e) {
      CFG.api = old.api; CFG.key = old.key;
      toast("That didn't work: " + (e.message || e));
    }
  },
  async shareForm() {
    toast('Getting links…');
    try {
      const r = await api({ action: 'keys' });
      const mk = (k, role) => location.origin + location.pathname + '#join=' + encodeURIComponent(btoa(JSON.stringify({ a: CFG.api, k, r: role })));
      shareLinks = { owner: mk(r.owner, 'owner'), helper: mk(r.helper, 'helper') };
      $('#toast').hidden = true;
      openSheet('Share with family', `
        <div class="card"><b>Helper link</b><p class="muted small">Can add and edit everything, can't delete. Good for Dad.</p>
          <button class="btn block" onclick="A.share('helper')">Send helper link</button></div>
        <div class="card"><b>Full access link</b><p class="muted small">Same as you, including deleting. Only send to someone you trust with that, like Grace.</p>
          <button class="btn block ghost" onclick="A.share('owner')">Send full access link</button></div>
        <p class="muted small">Anyone with a link can get into the farm records, so only send them by text or email to family.</p>
        <p class="muted small"><b>iPhone:</b> once FarmEd is on the home screen, open it and paste the link in when it asks. iPhones keep home screen apps separate from Safari.</p>`);
    } catch (e) { toast("Couldn't get links: " + e.message); }
  },
  async share(which) {
    const url = shareLinks[which];
    const text = 'FarmEd: open this link on your phone to join the farm app.';
    if (navigator.share) { try { await navigator.share({ title: 'FarmEd', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it into a text.'); }
    catch (e) { prompt('Copy this link', url); }
  },
  backup() {
    const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), data: D }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `FarmEd backup ${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
};
let treatCtx = null;
function finishStock(jobId, mobIds, date) {
  const j = D.jobs[jobId];
  if (!j || !mobIds.length) return;
  const mobsDone = Object.assign({}, j.mobsDone || {});
  mobIds.forEach(id => { mobsDone[id] = date; });
  const all = jobMobs(j).every(m => mobsDone[m.id]);
  put('jobs', Object.assign({}, j, { mobsDone, done: all, doneDate: all ? date : '', doneBy: all ? CFG.name : '' }));
}
let gpsPromise = null, pendingFix = null, pendingPhoto = null, newPadPts = null, importShapes = null, shareLinks = {};
async function apiCheck() { return api({ action: 'ping' }, 20000); }

function doSplit(mobId, n, name, classId, to, date) {
  const src = D.mobs[mobId];
  const nm = put('mobs', { name, species: src.species, classId: classId && classId !== '__new' ? classId : src.classId, notes: 'Split from ' + src.name });
  put('counts', { mobId, date, change: -n, reason: 'split', note: 'To ' + name });
  put('counts', { mobId: nm.id, date, change: n, reason: 'split', note: 'From ' + src.name });
  put('moves', moveRec(nm.id, to, date, 'Split from ' + src.name));
  return nm;
}

/* ---------------- file import ---------------- */
function cleanRing(pts) {
  if (pts.length > 1) { const a = pts[0], b = pts[pts.length - 1]; if (a[0] === b[0] && a[1] === b[1]) pts.pop(); }
  return pts.map(p => [+p[0].toFixed(7), +p[1].toFixed(7)]);
}
function parseKML(text) {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  const out = [];
  doc.querySelectorAll('Placemark').forEach(pm => {
    const nm = [...pm.children].find(c => c.localName === 'name');
    const name = (nm ? nm.textContent : '').trim();
    const polys = pm.querySelectorAll('Polygon');
    polys.forEach((pg, i) => {
      const c = pg.querySelector('outerBoundaryIs coordinates') || pg.querySelector('coordinates');
      if (!c) return;
      const pts = c.textContent.trim().split(/\s+/).map(s => s.split(',').map(Number))
        .filter(a => a.length >= 2 && !isNaN(a[0]) && !isNaN(a[1])).map(a => [a[1], a[0]]);
      if (pts.length >= 3) out.push({ name: (name || 'Paddock ' + (out.length + 1)) + (polys.length > 1 ? ' ' + (i + 1) : ''), pts: cleanRing(pts) });
    });
  });
  return out;
}
function parseGeoJSON(g) {
  const feats = g.type === 'FeatureCollection' ? g.features : g.type === 'Feature' ? [g] : [{ geometry: g, properties: {} }];
  const out = [];
  feats.forEach((f, n) => {
    const geo = f.geometry || {}, pr = f.properties || {};
    const name = pr.name || pr.Name || pr.NAME || pr.title || pr.label || 'Paddock ' + (n + 1);
    const rings = geo.type === 'Polygon' ? [geo.coordinates[0]] : geo.type === 'MultiPolygon' ? geo.coordinates.map(p => p[0]) : [];
    rings.forEach((r, i) => out.push({ name: name + (rings.length > 1 ? ' ' + (i + 1) : ''), pts: cleanRing(r.map(c => [c[1], c[0]])) }));
  });
  return out.filter(s => s.pts.length >= 3);
}
async function unzipKml(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let e = buf.byteLength - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  const count = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (!/\.kml$/i.test(name)) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const data = u8.subarray(start, start + csize);
    if (method === 0) return new TextDecoder().decode(data);
    const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(ds).text();
  }
  throw new Error('no kml inside');
}

/* ---------------- map ---------------- */
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_LABELS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const MapV = {
  map: null, L: {}, mode: null, draft: null, fitted: false,
  init() {
    if (this.map) return true;
    if (!window.L) { $('#map').innerHTML = '<div class="empty" style="color:#fff;padding-top:40%">The map needs internet the first time it opens. Try again with signal.</div>'; return false; }
    const map = this.map = L.map('map', { zoomControl: false, maxZoom: 20 });
    L.tileLayer(ESRI, { maxZoom: 20, maxNativeZoom: 18, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' }).addTo(map);
    L.tileLayer(ESRI_LABELS, { maxZoom: 20, maxNativeZoom: 18, opacity: 0.8 }).addTo(map);
    ['pads', 'photos', 'draft', 'me'].forEach(k => this.L[k] = L.layerGroup().addTo(map));
    map.on('click', e => this.onClick(e));
    map.setView([-31.27, 149.28], 11);
    return true;
  },
  show(q) {
    if (!this.init()) return;
    setTimeout(() => this.map.invalidateSize(), 50);
    this.refresh();
    if (location.hash === this.lastHash) return;
    this.lastHash = location.hash;
    const p = q.get('p'), ph = q.get('photo');
    if (p && D.paddocks[p] && D.paddocks[p].geom) { this.map.fitBounds(D.paddocks[p].geom, { padding: [30, 30] }); this.fitted = true; }
    else if (ph && D.photos[ph] && D.photos[ph].lat) { this.map.setView([D.photos[ph].lat, D.photos[ph].lng], 17); this.fitted = true; }
    else if (!this.fitted) { this.fitted = true; if (!this.fitAll()) this.locate(true); }
  },
  fitAll() {
    const all = livePads().filter(p => p.geom && p.geom.length > 2).flatMap(p => p.geom);
    if (!all.length || !this.map) return false;
    this.map.fitBounds(all, { padding: [24, 24] });
    return true;
  },
  refresh() {
    if (!this.map) return;
    this.L.pads.clearLayers(); this.L.photos.clearLayers();
    livePads().forEach(p => {
      if (!p.geom || p.geom.length < 3 || (this.mode === 'draw' && this.draft && this.draft.pid === p.id)) return;
      const st = padStatus(p.id);
      const poly = L.polygon(p.geom, { color: '#ffd84d', weight: 2, fillColor: st.grazing ? '#5fd17a' : '#ffd84d', fillOpacity: st.grazing ? 0.32 : 0.08 });
      poly.bindTooltip(esc(p.name), { permanent: true, direction: 'center', className: 'pad-label' });
      poly.on('click', e => { if (this.mode) return; L.DomEvent.stopPropagation(e); this.padSheet(p.id); });
      poly.addTo(this.L.pads);
    });
    live('photos').filter(p => p.lat).forEach(p => {
      const job = D.jobs[p.jobId];
      const cls = job && !job.deleted ? (job.done ? 'done' : 'job') : '';
      const m = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: `<div class="pin ${cls}"></div>`, iconSize: [30, 30], iconAnchor: [15, 30] }) });
      m.on('click', e => { if (this.mode) return; L.DomEvent.stopPropagation(e); A.photoView(p.id); });
      m.addTo(this.L.photos);
    });
  },
  padSheet(pid) {
    const p = D.paddocks[pid], mobs = mobsIn(pid);
    openSheet(p.name, `
      <div class="card"><dl class="kv"><dt>Size</dt><dd>${fmtHa(padArea(p))}</dd>
      <dt>Stock</dt><dd>${mobs.length ? mobs.map(m => esc(m.name) + ' (' + mobHead(m.id) + ')').join('<br>') : 'None'}</dd></dl>
      <div class="badges">${statusLine(pid)}${dseLine(pid)}</div></div>
      <div class="btnrow"><button class="btn" onclick="A.go('#/paddock/${pid}')">Open paddock</button>
      <button class="btn ghost" onclick="A.closeSheet();MapV.startDraw('${pid}')">${ic('draw')}Redraw</button></div>`);
  },
  locate(quiet) {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(pos => {
      const ll = [pos.coords.latitude, pos.coords.longitude];
      this.L.me.clearLayers();
      L.circle(ll, { radius: pos.coords.accuracy, color: '#2a84ff', weight: 1, fillOpacity: 0.1 }).addTo(this.L.me);
      L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false }).addTo(this.L.me);
      this.map.setView(ll, Math.max(this.map.getZoom(), 16));
    }, () => { if (!quiet) toast("Couldn't get your location"); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  },
  startDraw(pid) {
    if (location.hash.indexOf('#/map') !== 0) location.hash = '#/map';
    if (!this.init()) return;
    this.mode = 'draw';
    this.draft = { pid: pid || null, pts: pid && D.paddocks[pid] && D.paddocks[pid].geom ? D.paddocks[pid].geom.map(p => p.slice()) : [] };
    $('#drawbar').hidden = false; $('#maptools').hidden = true;
    if (this.draft.pts.length) this.map.fitBounds(this.draft.pts, { padding: [40, 40] });
    this.refresh(); this.redraw();
  },
  onClick(e) {
    if (this.mode !== 'draw') return;
    this.draft.pts.push([+e.latlng.lat.toFixed(7), +e.latlng.lng.toFixed(7)]);
    this.redraw();
  },
  redraw() {
    const g = this.L.draft; g.clearLayers();
    const pts = this.draft.pts;
    let shape = null;
    if (pts.length >= 3) shape = L.polygon(pts, { color: '#ffb300', weight: 3, fillOpacity: 0.2 }).addTo(g);
    else if (pts.length === 2) shape = L.polyline(pts, { color: '#ffb300', weight: 3 }).addTo(g);
    pts.forEach((p, i) => {
      const m = L.marker(p, { draggable: true, icon: L.divIcon({ className: '', html: '<div class="vx"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }) }).addTo(g);
      m.on('drag', ev => { const ll = ev.target.getLatLng(); pts[i] = [+ll.lat.toFixed(7), +ll.lng.toFixed(7)]; if (shape) shape.setLatLngs(pts); this.msg(); });
      m.on('click', ev => L.DomEvent.stopPropagation(ev));
    });
    this.msg();
  },
  msg() {
    const n = this.draft.pts.length;
    $('#drawmsg').textContent = n < 3 ? `Tap each corner of the paddock (${n} so far). Drag dots to adjust.` : `${fmtHa(areaHa(this.draft.pts))} · ${n} corners. Drag dots to adjust.`;
  },
  undo() { if (this.draft && this.draft.pts.length) { this.draft.pts.pop(); this.redraw(); } },
  gpsPoint() {
    toast('Getting your spot…');
    navigator.geolocation.getCurrentPosition(pos => {
      this.draft.pts.push([+pos.coords.latitude.toFixed(7), +pos.coords.longitude.toFixed(7)]);
      this.redraw(); toast(`Corner added (±${Math.round(pos.coords.accuracy)} m)`);
    }, () => toast("Couldn't get your location"), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  },
  stop() { this.mode = null; this.L.draft.clearLayers(); $('#drawbar').hidden = true; $('#maptools').hidden = false; this.refresh(); },
  cancel() { this.draft = null; this.stop(); },
  finish() {
    const d = this.draft;
    if (!d || d.pts.length < 3) return toast('Need at least 3 corners');
    const pts = d.pts.slice();
    this.draft = null; this.stop();
    if (d.pid) { put('paddocks', Object.assign({}, D.paddocks[d.pid], { geom: pts, areaCalc: +areaHa(pts).toFixed(3) })); toast('Boundary saved'); this.refresh(); }
    else A.newPadForm(pts);
  },
};

/* ---------------- start up ---------------- */
async function start() {
  // tab icons
  const tabIcons = { home: ['home', 'Home'], map: ['map', 'Map'], mobs: ['mob', 'Mobs'], paddocks: ['paddock', 'Paddocks'], machinery: ['tool', 'Machinery'], more: ['more', 'More'] };
  document.querySelectorAll('#tabs a').forEach(a => { const [i, t] = tabIcons[a.dataset.tab]; a.innerHTML = ic(i) + t; });
  const tools = document.querySelectorAll('#maptools .mapbtn');
  tools[0].innerHTML = ic('locate'); tools[1].innerHTML = ic('draw'); tools[2].innerHTML = ic('upload');

  await loadAll();

  // opened from a sharing link?
  if (/^#join=/.test(location.hash)) {
    applyJoin(location.hash);
    history.replaceState(null, '', location.pathname + '#/');
  }

  $('#camin').addEventListener('change', e => A.photoTaken(e.target.files[0]));
  $('#filein').addEventListener('change', e => A.fileChosen(e.target.files[0]));
  $('#eoin').addEventListener('change', e => { A.eotmAddPhotos([...e.target.files]); e.target.value = ''; });
  window.addEventListener('online', () => { pill(); queueSync(500); });
  window.addEventListener('offline', pill);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) queueSync(500); });
  setInterval(() => { if (OUT.length || META.pendingPhotos.length) sync(); }, 60000);
  setInterval(() => { if (!document.hidden) sync(); }, 5 * 60000);

  pill();
  render();
  if (CFG.api) sync();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      // check for a new version every time the app is opened
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    // when a new version takes over, reload once so it shows straight away
    let reloaded = false;
    const hadOne = !!navigator.serviceWorker.controller;   // not on the very first open
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadOne || reloaded || sheetOpen) return;
      reloaded = true; location.reload();
    });
  }
}
window.A = A; window.MapV = MapV;
start();
