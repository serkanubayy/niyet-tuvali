import { COLS, IntentError, validateSpec } from './schema.js';
import { specFromRules, editFromRules } from './rules.js';
import { specFromLLM, DEFAULT_MODEL } from './llm.js';
import { isFree, nearestFree, firstFree } from './grid.js';
import * as store from './store.js';
import { el, renderWidget } from './widgets.js';

const $ = (id) => document.getElementById(id);
const ROW = 84;
let user = null, boxes = [], pending = null, editing = null, busy = false;
const ticks = new Map(); // kutu id -> saniyelik güncelleyiciler

setInterval(() => ticks.forEach((l) => l.forEach((f) => f())), 1000);

/* ---------- mesajlar ---------- */
let sayTimer;
function say(message, { error = false, action } = {}) {
  clearTimeout(sayTimer);
  $('message').className = error ? 'error' : '';
  $('message').replaceChildren(el('span', {}, message), action ? el('button', { type: 'button', onclick: () => { hush(); action.run(); } }, action.label) : '');
  $('message').hidden = false;
  if (!action) sayTimer = setTimeout(hush, error ? 9000 : 4000);
}
const hush = () => { $('message').hidden = true; };
const persist = () => { if (!store.saveBoxes(user, boxes)) say('Değişiklik kaydedilemedi: tarayıcı deposu dolu ya da kapalı.', { error: true }); };

/* ---------- niyet -> tanım ---------- */
async function decide(text, current, forceRules = false) {
  const { key, model } = store.getSettings(user);
  if (key && !forceRules) return specFromLLM(text, { key, model: model || DEFAULT_MODEL, current });
  return current ? editFromRules(current, text) : specFromRules(text);
}

async function submit(text, forceRules = false) {
  if (busy || !text.trim()) return;
  busy = true; $('send').disabled = true; $('composer').setAttribute('aria-busy', 'true'); hush();
  const target = editing;
  try {
    const box = target && boxes.find((b) => b.id === target);
    const spec = await decide(text, box?.spec, forceRules);
    if (box) applyEdit(box, spec); else showPreview(spec);
    $('intent').value = '';
  } catch (e) {
    if (!(e instanceof IntentError)) console.error(e);
    say(e instanceof IntentError ? e.message : 'Beklenmeyen bir hata oldu, tuvalin olduğu gibi duruyor.', {
      error: true, action: e.kind === 'api' ? { label: 'Yerel motorla dene', run: () => submit(text, true) } : undefined,
    });
  } finally { busy = false; $('send').disabled = false; $('composer').removeAttribute('aria-busy'); }
}

/* ---------- önizleme ve onay ---------- */
function showPreview(spec) {
  const spot = firstFree(spec, boxes);
  pending = { id: crypto.randomUUID(), spec, ...spot, w: spec.w, h: spec.h, createdAt: Date.now(), state: {} };
  render();
  const node = document.querySelector('.box.preview');
  node.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  node.querySelector('.keep').focus({ preventScroll: true });
}
function answer(keep) {
  if (keep) { boxes.push(pending); pending = null; persist(); say('Kutu sabitlendi.'); } else { pending = null; say('Kutu atıldı.'); }
  render(); $('intent').focus();
}

/* ---------- düzenleme ---------- */
function startEdit(id) {
  editing = id;
  const b = boxes.find((x) => x.id === id);
  $('editing').hidden = !b;
  if (b) $('editing-name').textContent = `"${b.spec.title}" kutusunu değiştiriyorsun`;
  $('intent').placeholder = b ? 'Örneğin: sarı yap, büyüt, başlığı Final yap' : 'Ne görmek istersin?';
  document.querySelectorAll('.box').forEach((n) => n.classList.toggle('editing', n.dataset.id === id));
  $('intent').focus();
}
function applyEdit(box, spec) {
  const before = structuredClone(box);
  const sizeChanged = spec.w !== box.spec.w || spec.h !== box.spec.h;
  box.spec = spec;
  if (sizeChanged) {
    const w = Math.min(COLS, Math.max(2, box.w + spec.w - before.spec.w)), h = Math.min(8, Math.max(1, box.h + spec.h - before.spec.h));
    Object.assign(box, { w, h }, nearestFree({ x: Math.min(box.x, COLS - w), y: box.y, w, h }, boxes, box.id));
  }
  persist(); startEdit(null); render();
  say('Kutu güncellendi.', { action: { label: 'Geri al', run: () => { const i = boxes.findIndex((b) => b.id === before.id); if (i >= 0) { boxes[i] = before; persist(); render(); } } } });
}
function remove(id) {
  const i = boxes.findIndex((b) => b.id === id);
  const [gone] = boxes.splice(i, 1);
  if (editing === id) startEdit(null);
  persist(); render();
  say(`"${gone.spec.title}" silindi.`, { action: { label: 'Geri al', run: () => { Object.assign(gone, nearestFree(gone, boxes)); boxes.push(gone); persist(); render(); } } });
}

/* ---------- taşıma ve boyutlandırma ---------- */
const place = (node, b) => { node.style.setProperty('--x', b.x); node.style.setProperty('--y', b.y); node.style.setProperty('--w', b.w); node.style.setProperty('--h', b.h); };
const colWidth = () => $('canvas').clientWidth / COLS;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function drag(e, box, node, mode) {
  if (e.button !== 0) return;
  e.preventDefault();
  const handle = e.currentTarget, start = { px: e.clientX, py: e.clientY + scrollY, ...box };
  let next = { x: box.x, y: box.y, w: box.w, h: box.h };
  handle.setPointerCapture(e.pointerId);
  node.classList.add('dragging');
  const move = (ev) => {
    const dx = Math.round((ev.clientX - start.px) / colWidth()), dy = Math.round((ev.clientY + scrollY - start.py) / ROW);
    next = mode === 'move'
      ? { ...next, x: clamp(start.x + dx, 0, COLS - box.w), y: Math.max(0, start.y + dy) }
      : { ...next, w: clamp(start.w + dx, 2, COLS - box.x), h: clamp(start.h + dy, 1, 8) };
    place(node, next);
    node.classList.toggle('blocked', !isFree(next, boxes, box.id));
  };
  const stop = (ev) => {
    handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', stop); handle.removeEventListener('pointercancel', stop);
    node.classList.remove('dragging', 'blocked');
    if (ev.type === 'pointerup') commit(box, next);
    place(node, box); fitCanvas();
  };
  handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', stop); handle.addEventListener('pointercancel', stop);
}
function commit(box, next) {
  Object.assign(box, next, nearestFree(next, boxes, box.id));
  persist();
}
function nudge(e, box, node) {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d) return;
  e.preventDefault();
  const next = e.shiftKey
    ? { x: box.x, y: box.y, w: clamp(box.w + d[0], 2, COLS - box.x), h: clamp(box.h + d[1], 1, 8) }
    : { x: clamp(box.x + d[0], 0, COLS - box.w), y: Math.max(0, box.y + d[1]), w: box.w, h: box.h };
  if (isFree(next, boxes, box.id)) { commit(box, next); place(node, box); fitCanvas(); } else say('Orada başka bir kutu var.');
}
const fitCanvas = () => $('canvas').style.setProperty('--rows', Math.max(0, ...[...boxes, pending].filter(Boolean).map((b) => b.y + b.h)) + 2);

/* ---------- çizim ---------- */
function draw(box, preview = false) {
  const body = el('div', { class: 'body' });
  const fns = [];
  ticks.set(box.id, fns);
  const respec = (patch) => { try { box.spec = validateSpec({ ...box.spec, ...patch }); if (!preview) persist(); render(); } catch (e) { say(e.message, { error: true }); } };
  body.append(renderWidget(box, {
    onTick: (f) => { fns.push(f); },
    save: (s) => { box.state = { ...box.state, ...s }; if (!preview) persist(); },
    setTarget: (target) => respec({ target }),
    addItem: (item) => respec({ items: [...box.spec.items, item] }),
  }));
  fns.forEach((f) => f());
  const t = box.spec.title;
  const node = el('article', { class: `box ${box.spec.color}${preview ? ' preview' : ''}${box.id === editing ? ' editing' : ''}`, 'aria-label': t });
  node.dataset.id = box.id; node.dataset.type = box.spec.type;
  place(node, box);
  if (preview) {
    node.append(el('h2', {}, t), body, el('div', { class: 'ask', role: 'group', 'aria-label': 'Saklayayım mı?' }, el('strong', {}, 'Saklayayım mı?'),
      el('button', { type: 'button', class: 'keep', onclick: () => answer(true) }, 'Evet'), el('button', { type: 'button', class: 'toss', onclick: () => answer(false) }, 'Hayır')));
    return node;
  }
  node.append(
    el('header', {},
      el('button', { type: 'button', class: 'grip', 'aria-label': `${t}: taşı. Ok tuşları taşır, Shift ile ok tuşları boyutlandırır.`, onpointerdown: (e) => drag(e, box, node, 'move'), onkeydown: (e) => nudge(e, box, node) }, el('h2', {}, t)),
      el('button', { type: 'button', class: 'tool edit', 'aria-label': `${t}: değiştir`, onclick: () => startEdit(box.id) }, 'Değiştir'),
      el('button', { type: 'button', class: 'tool delete', 'aria-label': `${t}: sil`, onclick: () => remove(box.id) }, 'Sil')),
    body,
    el('div', { class: 'resize', 'aria-hidden': 'true', onpointerdown: (e) => drag(e, box, node, 'resize') }));
  return node;
}
function render() {
  ticks.clear();
  const sorted = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x);
  $('canvas').replaceChildren(...sorted.map((b) => draw(b)), ...(pending ? [draw(pending, true)] : []));
  $('empty').hidden = boxes.length > 0 || !!pending;
  $('intent').disabled = !!pending; $('send').disabled = !!pending || busy;
  fitCanvas();
}

/* ---------- oturum ---------- */
function open(name) {
  user = name;
  const r = store.loadBoxes(user);
  boxes = r.boxes; pending = null; editing = null;
  document.body.dataset.view = 'canvas';
  $('login').hidden = true; $('app').hidden = false; $('who').textContent = user;
  showEngine(); render(); startEdit(null);
  if (r.dropped) say(`${r.dropped} kayıt okunamadı ve atlandı. Ham verinin yedeği bu tarayıcıda duruyor.`, { error: true });
}
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault(); $('login-error').textContent = '';
  try { open((await store.signIn($('name').value, $('pass').value)).user); $('pass').value = ''; } catch (err) { $('login-error').textContent = err instanceof IntentError ? err.message : 'Giriş yapılamadı. Tarayıcı deposu kapalı olabilir.'; }
});
$('logout').addEventListener('click', () => { store.signOut(); location.reload(); });
$('composer').addEventListener('submit', (e) => { e.preventDefault(); submit($('intent').value); });
$('cancel-edit').addEventListener('click', () => startEdit(null));

/* ---------- motor ayarı ---------- */
const showEngine = () => { $('engine').textContent = store.getSettings(user).key ? 'Motor: Gemini' : 'Motor: yerel kurallar'; };
$('engine').addEventListener('click', () => { const s = store.getSettings(user); $('key').value = s.key ?? ''; $('model').value = s.model ?? DEFAULT_MODEL; $('settings').showModal(); });
$('settings-form').addEventListener('submit', () => { store.setSettings(user, { key: $('key').value.trim(), model: $('model').value.trim() || DEFAULT_MODEL }); showEngine(); });
$('close-settings').addEventListener('click', () => $('settings').close());

/* ---------- ses ---------- */
const Speech = window.SpeechRecognition ?? window.webkitSpeechRecognition;
if (Speech) {
  $('mic').hidden = false;
  $('mic').addEventListener('click', () => {
    const rec = new Speech(); rec.lang = 'tr-TR';
    $('mic').setAttribute('aria-pressed', 'true');
    rec.onresult = (e) => { $('intent').value = e.results[0][0].transcript; submit($('intent').value); };
    rec.onerror = () => say('Ses alınamadı. Mikrofon iznini kontrol et ya da isteğini yaz.', { error: true });
    rec.onend = () => $('mic').setAttribute('aria-pressed', 'false');
    rec.start();
  });
}

$('login-go').disabled = false; // modül yüklenmeden basılırsa tarayıcı formu kendisi gönderirdi
const session = store.currentUser();
if (session) open(session); else $('name').focus();
