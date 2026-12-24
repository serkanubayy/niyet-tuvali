// Hazır bileşenler. Kullanıcı/LLM verisi DOM'a yalnızca textContent ile girer.
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.filter((x) => x !== null && x !== undefined));
  return n;
}
const svg = (tag, attrs) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
const num = (n) => n.toLocaleString('tr-TR');

const WMO = [[0, 'Açık'], [2, 'Parçalı bulutlu'], [3, 'Kapalı'], [48, 'Sisli'], [57, 'Çisenti'], [67, 'Yağmurlu'], [77, 'Kar yağışlı'], [82, 'Sağanak'], [86, 'Kar sağanağı'], [99, 'Gök gürültülü']];
const weatherCache = new Map();
async function weather(city) {
  const hit = weatherCache.get(city);
  if (hit && Date.now() - hit.at < 600000) return hit.data;
  const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('servis'); return r.json(); };
  const g = await get(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`);
  const p = g.results?.[0];
  if (!p) return { missing: true };
  const f = await get(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`);
  const data = { temp: Math.round(f.current.temperature_2m), wind: Math.round(f.current.wind_speed_10m), text: WMO.find(([c]) => f.current.weather_code <= c)?.[1] ?? '' };
  weatherCache.set(city, { at: Date.now(), data });
  return data;
}

const R = {
  note: ({ spec }) => el('p', { class: 'note-text' }, spec.text),

  todo: ({ spec, state, save, addItem }) => {
    const done = new Set(state.done ?? []);
    const list = el('ul', { class: 'todo' }, ...spec.items.map((item) => {
      const box = el('input', { type: 'checkbox', checked: done.has(item), onchange: () => { box.checked ? done.add(item) : done.delete(item); save({ done: [...done] }); } });
      return el('li', {}, el('label', {}, box, el('span', {}, item)));
    }));
    const input = el('input', { class: 'line', placeholder: 'Madde ekle', 'aria-label': 'Madde ekle', maxLength: 120 });
    const form = addItem ? el('form', { onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) addItem(input.value.trim()); } }, input) : null;
    return el('div', {}, spec.items.length ? list : el('p', { class: 'quiet' }, 'Liste boş.'), form);
  },

  countdown: ({ spec, createdAt, setTarget, onTick }) => {
    if (!spec.target) {
      const i = el('input', { type: 'datetime-local', class: 'line', 'aria-label': 'Hedef tarih', onchange: () => i.value && setTarget?.(i.value.slice(0, 16)) });
      return el('label', { class: 'quiet' }, 'Hangi tarihe sayayım?', i);
    }
    const big = el('div', { class: 'big' });
    const small = el('div', { class: 'quiet' });
    const bar = spec.showProgress ? el('progress', { max: 1, 'aria-label': 'Geçen süre' }) : null;
    const end = new Date(spec.target).getTime();
    onTick(() => {
      const left = end - Date.now();
      if (left <= 0) { big.textContent = 'Vakit geldi'; } else {
        const m = Math.floor(left / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
        big.textContent = d ? `${d} gün ${h} sa` : h ? `${h} sa ${m % 60} dk` : `${m % 60} dk ${Math.floor((left % 60000) / 1000)} sn`;
      }
      if (bar) bar.value = Math.min(1, Math.max(0, (Date.now() - createdAt) / Math.max(1, end - createdAt)));
    });
    small.textContent = new Date(end).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    return el('div', {}, big, small, bar);
  },

  clock: ({ spec, onTick }) => {
    const big = el('div', { class: 'big' }), small = el('div', { class: 'quiet' });
    onTick(() => {
      const d = new Date();
      big.textContent = d.toLocaleTimeString('tr-TR', { timeZone: spec.timezone, hour: '2-digit', minute: '2-digit' });
      small.textContent = d.toLocaleDateString('tr-TR', { timeZone: spec.timezone, weekday: 'long', day: 'numeric', month: 'long' });
    });
    return el('div', {}, big, small);
  },

  weather: ({ spec }) => {
    const root = el('div', { 'aria-live': 'polite' }, el('p', { class: 'quiet' }, 'Hava durumu alınıyor…'));
    weather(spec.city).then((w) => root.replaceChildren(...(w.missing
      ? [el('p', { class: 'quiet' }, `"${spec.city}" bulunamadı. Şehri düzenleyebilirsin.`)]
      : [el('div', { class: 'big' }, `${w.temp}°`), el('div', { class: 'quiet' }, `${w.text}, rüzgâr ${w.wind} km/sa`)])))
      .catch(() => root.replaceChildren(el('p', { class: 'quiet' }, 'Hava servisine ulaşılamadı. Sayfayı yenileyince tekrar denenir.')));
    return root;
  },

  chart: ({ spec }) => {
    const W = 320, H = 150, B = 20, T = 16, max = Math.max(...spec.points.map((p) => p.value), 1), step = W / spec.points.length;
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': spec.points.map((p) => `${p.label}: ${num(p.value)}`).join(', ') });
    const y = (v) => T + (H - B - T) * (1 - v / max);
    s.append(svg('line', { x1: 0, x2: W, y1: H - B, y2: H - B, class: 'axis' }));
    if (spec.chartKind === 'line') s.append(svg('polyline', { class: 'series-line', points: spec.points.map((p, i) => `${step * (i + 0.5)},${y(p.value)}`).join(' ') }));
    spec.points.forEach((p, i) => {
      const cx = step * (i + 0.5), bw = Math.min(step * 0.6, 40);
      s.append(spec.chartKind === 'line' ? svg('circle', { cx, cy: y(p.value), r: 4, class: 'series' }) : svg('rect', { x: cx - bw / 2, y: y(p.value), width: bw, height: H - B - y(p.value), rx: 2, class: 'series' }));
      for (const [txt, ty] of [[num(p.value), y(p.value) - 6], [p.label, H - 5]]) {
        const t = svg('text', { x: cx, y: ty, 'text-anchor': 'middle' }); t.textContent = txt; s.append(t);
      }
    });
    return s;
  },

  link: ({ spec }) => el('a', { href: spec.url, target: '_blank', rel: 'noopener noreferrer' }, spec.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')),

  timer: ({ spec, state, save, onTick }) => {
    const total = spec.minutes * 60000;
    let end = state.end ?? null, left = Math.min(state.left ?? total, total);
    const big = el('div', { class: 'big', role: 'timer' });
    const draw = () => {
      const ms = end ? Math.max(0, end - Date.now()) : left;
      if (end && !ms) { end = null; left = 0; save({ end, left }); }
      const s = Math.ceil(ms / 1000);
      big.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      go.textContent = end ? 'Durdur' : 'Başlat';
    };
    const go = el('button', { type: 'button', onclick: () => { if (end) { left = Math.max(0, end - Date.now()); end = null; } else end = Date.now() + (left || total); save({ end, left }); draw(); } });
    const reset = el('button', { type: 'button', onclick: () => { end = null; left = total; save({ end, left }); draw(); } }, 'Sıfırla');
    onTick(draw);
    return el('div', {}, big, el('div', { class: 'row' }, go, reset));
  },

  counter: ({ spec, state, save }) => {
    let v = Number.isInteger(state.value) ? state.value : 0;
    const big = el('div', { class: 'big' }), bar = el('progress', { max: spec.goal, 'aria-label': 'Hedefe ilerleme' });
    const draw = () => { big.textContent = `${num(v)} / ${num(spec.goal)}`; bar.value = Math.min(v, spec.goal); };
    const step = (d) => () => { v = Math.max(0, v + d); save({ value: v }); draw(); };
    draw();
    return el('div', {}, big, bar, el('div', { class: 'row' },
      el('button', { type: 'button', 'aria-label': 'Bir azalt', onclick: step(-1) }, '−1'), el('button', { type: 'button', 'aria-label': 'Bir artır', onclick: step(1) }, '+1')));
  },
};

export const renderWidget = (box, hooks) => R[box.spec.type]({ ...box, ...hooks });
