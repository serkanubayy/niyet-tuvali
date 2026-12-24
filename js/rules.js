// Yerel kural motoru: API anahtarı yokken niyeti deterministik olarak kutu tanımına çevirir.
// Saf fonksiyonlar; "şimdi" dışarıdan verilir ki testler tekrarlanabilsin.
import { IntentError, validateSpec } from './schema.js';

const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const ZONES = {
  'new york': 'America/New_York', londra: 'Europe/London', tokyo: 'Asia/Tokyo', berlin: 'Europe/Berlin',
  paris: 'Europe/Paris', dublin: 'Europe/Dublin', dubai: 'Asia/Dubai', 'los angeles': 'America/Los_Angeles',
};
const COLOR_WORDS = { sarı: 'yellow', mavi: 'blue', pembe: 'pink', yeşil: 'green', beyaz: 'paper' };

const low = (s) => s.toLocaleLowerCase('tr');
const cap = (s) => s.split(/\s+/).filter(Boolean).map((w) => w[0].toLocaleUpperCase('tr') + w.slice(1)).join(' ');
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const clarify = (m) => { throw new IntentError(m, 'clarify'); };

/** Metindeki tarihi YYYY-MM-DDTHH:mm olarak döndürür, yoksa ''. */
export function parseDate(text, now) {
  const t = low(text);
  const clock = t.match(/(?:^|\s)([01]?\d|2[0-3])[:.]([0-5]\d)(?![.\d])/);
  const [hh, mm] = clock ? [+clock[1], +clock[2]] : [9, 0];
  const make = (y, m, d) => {
    const r = new Date(y, m, d, hh, mm);
    if (r.getMonth() !== m || r.getDate() !== d) clarify('Bu tarih takvimde yok, kontrol eder misin?');
    return r;
  };
  let m;
  if ((m = t.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/))) return fmt(make(+m[3], +m[2] - 1, +m[1]));
  if ((m = t.match(new RegExp(`(\\d{1,2})\\s+(${MONTHS.join('|')})[a-zçğıöşü']*(?:\\s+(\\d{4}))?`)))) {
    const month = MONTHS.indexOf(m[2]);
    let d = make(m[3] ? +m[3] : now.getFullYear(), month, +m[1]);
    if (!m[3] && d < now) d = make(now.getFullYear() + 1, month, +m[1]);
    return fmt(d);
  }
  if (/yılbaşı|yeni yıl/.test(t)) return `${now.getFullYear() + 1}-01-01T00:00`;
  if ((m = t.match(/(\d{1,3})\s+gün\s+sonra/))) return fmt(make2(now, +m[1], hh, mm));
  if (/yarın/.test(t)) return fmt(make2(now, 1, hh, mm));
  return '';
}
const make2 = (now, days, hh, mm) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hh, mm);

const splitItems = (s) => s.split(/,|;|\n|\s+ve\s+/).map((x) => x.trim().replace(/[.!]$/, '')).filter(Boolean);
const afterColon = (s) => { const i = s.search(/:(?!\d|\/\/)/); return i < 0 ? '' : s.slice(i + 1).trim(); };
const beforeColon = (s) => { const i = s.search(/:(?!\d|\/\/)/); return i < 0 ? s : s.slice(0, i); };
const parsePoints = (s) => [...s.matchAll(/([\p{L}][\p{L}\d]*)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/gu)]
  .map((m) => ({ label: cap(m[1]), value: Number(m[2].replace(',', '.')) }));
const cityOf = (t) => {
  const c = (t.match(/^(.*?)\s*hava/)?.[1] ?? '').replace(/(^|\s)(bugün|yarın|bana|için|şu an|güncel)(?=\s|$)/g, ' ').replace(/['’].*$/, '').trim();
  // Kesme işareti yoksa yalnızca -da/-de atılır; kısa adlar (Niğde) korunur.
  return cap(c.replace(/^(.{4,})(da|de)$/, '$1'));
};
const colorOf = (t) => Object.entries(COLOR_WORDS).find(([w]) => t.includes(w))?.[1];

function countdownTitle(t) {
  const m = t.match(/(final|vize|sınav|teslim|ödev|mezuniyet|tatil|doğum günü|yılbaşı|bayram|proje|sunum)/g);
  return m ? cap([...new Set(m)].slice(0, 2).join(' ')) : 'Geri sayım';
}

export function specFromRules(input, now = new Date()) {
  const text = input.trim();
  const t = low(text);
  if (!t) clarify('Ne görmek istediğini yaz.');
  const color = colorOf(t);
  const done = (spec) => validateSpec(color ? { ...spec, color } : spec);

  const url = text.match(/https?:\/\/\S+/);
  if (url) {
    let host; try { host = new URL(url[0]).hostname.replace(/^www\./, ''); } catch { clarify('Bu adres okunamadı.'); }
    return done({ type: 'link', title: host, url: url[0] });
  }
  if (/hava/.test(t)) {
    const city = cityOf(t);
    if (!city) clarify('Hangi şehrin havasını göstereyim? Örneğin: "Samsun hava durumu".');
    return done({ type: 'weather', title: `${city} hava`, city });
  }
  if (/grafi|çizelge/.test(t)) {
    const points = parsePoints(afterColon(text));
    if (!points.length) clarify('Grafik için sayılara ihtiyacım var. Örneğin: "Çalışma grafiği: Pzt 3, Sal 5, Çar 2".');
    const name = beforeColon(text).replace(/çizgi/i, '').trim();
    return done({ type: 'chart', title: name.slice(0, 60) || 'Grafik', points, chartKind: /çizgi/.test(t) ? 'line' : 'bar' });
  }
  if (/pomodoro|zamanlayıcı|kronometre/.test(t)) {
    const m = t.match(/(\d{1,3})\s*(?:dk|dakika)/);
    return done({ type: 'timer', title: /pomodoro/.test(t) ? 'Pomodoro' : 'Zamanlayıcı', minutes: m ? +m[1] : 25 });
  }
  if (/geri say|kaç gün|ne kadar kaldı|kalan (gün|süre)/.test(t)) {
    return done({ type: 'countdown', title: countdownTitle(t), target: parseDate(t, now), showProgress: /ilerleme|çubu/.test(t) });
  }
  if (/sayac|sayaç/.test(t)) {
    const m = t.match(/(\d{1,4})/);
    const name = t.replace(/sayac\S*|sayaç\S*|hedef\S*|\d+|günlük|koy|ekle|bir/g, ' ').replace(/[^\p{L}\s]/gu, ' ').trim();
    return done({ type: 'counter', title: name ? cap(name) : 'Sayaç', goal: m ? +m[1] : 8 });
  }
  if (/yapılacak|yapacak|todo|görev|liste/.test(t)) {
    const title = /alışveriş/.test(t) ? 'Alışveriş' : /görev/.test(t) ? 'Görevler' : 'Yapılacaklar';
    return done({ type: 'todo', title, items: splitItems(afterColon(text)) });
  }
  if (/(^|\s)saat/.test(t)) {
    const z = Object.keys(ZONES).find((k) => t.includes(k));
    return done({ type: 'clock', title: z ? cap(z) : 'İstanbul', timezone: z ? ZONES[z] : 'Europe/Istanbul' });
  }
  if (/(^|\s)not(\s|:|$|um|u\s)|hatırlat|not al/.test(t)) {
    const body = afterColon(text) || text.replace(/^(bana\s+)?(şunu\s+)?(not al|not|hatırlat)\s*/i, '');
    if (!body.trim()) clarify('Nota ne yazayım? Örneğin: "Not: kütüphane kitabını iade et".');
    return done({ type: 'note', title: 'Not', text: body });
  }
  return validateSpec({ type: 'unknown' });
}

/** Var olan kutuyu yeni bir istekle değiştirir. Anlaşılmayan istekte kutuya dokunulmaz. */
export function editFromRules(spec, input, now = new Date()) {
  const text = input.trim();
  const t = low(text);
  const n = structuredClone(spec);
  let hit = false;
  const set = (o) => { Object.assign(n, o); hit = true; };

  const title = text.match(/(?:başlığı|adını|adı|başlık)\s*[:"“]?\s*(.+?)["”]?\s*(?:yap|olsun|koy)?$/i);
  if (title) { set({ title: title[1] }); return validateSpec(n); }

  const color = colorOf(t);
  if (color) set({ color });
  if (/büyüt|büyük/.test(t)) set({ w: Math.min(12, n.w + 1), h: Math.min(8, n.h + 1) });
  if (/küçült|küçük/.test(t)) set({ w: Math.max(2, n.w - 1), h: Math.max(1, n.h - 1) });

  if (n.type === 'countdown') {
    if (/ilerleme|çubu/.test(t)) set({ showProgress: !/kaldır|sil|gizle/.test(t) });
    const d = parseDate(t, now);
    if (d) set({ target: d });
  }
  if (n.type === 'todo') {
    const remove = /(^|\s)(sil|çıkar|kaldır)/.test(t);
    const body = afterColon(text) || text.replace(/(^|\s)(listeye|listeden|ekle|sil|çıkar|kaldır|maddesini|maddeyi)(?=\s|$)/gi, ' ').trim();
    if (remove) {
      const gone = splitItems(body).map(low);
      const items = n.items.filter((i) => !gone.includes(low(i)));
      if (items.length !== n.items.length) set({ items });
    } else if (/ekle/.test(t)) set({ items: [...n.items, ...splitItems(body)] });
  }
  if (n.type === 'note' && !hit) {
    const body = afterColon(text) || text.replace(/\s*(diye\s+)?ekle$/i, '');
    if (/ekle/.test(t)) set({ text: `${n.text}\n${body}` });
    else if (afterColon(text)) set({ text: body });
  }
  if (n.type === 'weather' && !hit) {
    const city = cityOf(`${t.replace(/\s*(yap|olsun|göster).*$/, '').replace(/\s*hava.*$/, '')} hava`);
    if (city) set({ city, title: `${city} hava` });
  }
  if (n.type === 'clock') {
    const z = Object.keys(ZONES).find((k) => t.includes(k));
    if (z) set({ title: cap(z), timezone: ZONES[z] });
  }
  if (n.type === 'chart') {
    if (/çizgi/.test(t)) set({ chartKind: 'line' });
    if (/sütun|çubuk/.test(t)) set({ chartKind: 'bar' });
    const pts = parsePoints(afterColon(text) || (/ekle/.test(t) ? text.replace(/ekle/i, '') : ''));
    if (pts.length) set({ points: /ekle/.test(t) ? [...n.points, ...pts] : pts });
  }
  if (n.type === 'timer' || n.type === 'counter') {
    const m = t.match(/(\d{1,4})/);
    if (m) set(n.type === 'timer' ? { minutes: +m[1] } : { goal: +m[1] });
  }
  if (!hit) throw new IntentError('Bu değişikliği anlayamadım, kutuya dokunmadım. Örnekler: "sarı yap", "büyüt", "başlığı Final yap".', 'unknown');
  return validateSpec(n);
}
