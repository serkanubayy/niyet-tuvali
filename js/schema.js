// Kutu tanımının tek doğruluk kaynağı. LLM de kural motoru da bu şemaya uymak zorunda.
export const TYPES = ['note', 'todo', 'countdown', 'clock', 'weather', 'chart', 'link', 'timer', 'counter'];
export const COLORS = ['paper', 'yellow', 'blue', 'pink', 'green'];
export const COLS = 12;

export const DEFAULT_SIZE = {
  note: [3, 2], todo: [3, 3], countdown: [4, 2], clock: [3, 2], weather: [3, 2],
  chart: [4, 3], link: [3, 1], timer: [3, 2], counter: [3, 2],
};

/** Gemini'ye gönderilen JSON Schema. Tür başına zorunluluklar validateSpec içinde denetlenir. */
export const SPEC_SCHEMA = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: [...TYPES, 'unknown'], description: 'Katalogdaki kutu türü. İstek hiçbirine uymuyorsa unknown.' },
    title: { type: 'string', description: 'Kısa Türkçe başlık, en çok 60 karakter' },
    color: { type: 'string', enum: COLORS },
    w: { type: 'integer', description: 'Genişlik, 2-12 sütun' },
    h: { type: 'integer', description: 'Yükseklik, 1-8 satır' },
    text: { type: 'string', description: 'note: notun metni' },
    items: { type: 'array', items: { type: 'string' }, description: 'todo: maddeler' },
    target: { type: 'string', description: 'countdown: YYYY-MM-DDTHH:mm. Tarih söylenmediyse boş string' },
    showProgress: { type: 'boolean', description: 'countdown: ilerleme çubuğu' },
    city: { type: 'string', description: 'weather: şehir adı' },
    timezone: { type: 'string', description: 'clock: IANA saat dilimi, örn. Europe/Istanbul' },
    chartKind: { type: 'string', enum: ['bar', 'line'] },
    points: {
      type: 'array', description: 'chart: veri noktaları',
      items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' } }, required: ['label', 'value'] },
    },
    url: { type: 'string', description: 'link: http(s) adresi' },
    minutes: { type: 'integer', description: 'timer: dakika, 1-180' },
    goal: { type: 'integer', description: 'counter: hedef, 1-1000' },
  },
  required: ['type', 'title'],
};

/** Kullanıcıya gösterilebilecek hata. */
export class IntentError extends Error {
  constructor(message, kind = 'invalid') { super(message); this.name = 'IntentError'; this.kind = kind; }
}

const bad = (why) => { throw new IntentError(`Gelen kutu tanımı geçersiz (${why}). Kutu eklenmedi, isteğini başka türlü yazmayı dene.`); };
const str = (v, max, name) => {
  if (typeof v !== 'string') bad(`${name} metin değil`);
  const s = v.trim();
  if (!s || s.length > max) bad(`${name} boş ya da çok uzun`);
  return s;
};
const int = (v, lo, hi, name) => {
  if (!Number.isInteger(v) || v < lo || v > hi) bad(`${name} ${lo}-${hi} arasında olmalı`);
  return v;
};

export const isTarget = (s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) && !Number.isNaN(new Date(s).getTime());

/** Güvenilmeyen girdiyi doğrular; yalnızca bilinen alanları taşıyan yeni bir nesne döndürür. */
export function validateSpec(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('nesne değil');
  if (raw.type === 'unknown') throw new IntentError('Bu isteği elimdeki kutulardan birine çeviremedim. Not, yapılacaklar, geri sayım, saat, hava, grafik, bağlantı, zamanlayıcı ya da sayaç isteyebilirsin.', 'unknown');
  if (!TYPES.includes(raw.type)) bad('bilinmeyen tür');
  const [dw, dh] = DEFAULT_SIZE[raw.type];
  const s = {
    type: raw.type,
    title: str(raw.title, 60, 'başlık'),
    color: raw.color === undefined ? 'paper' : raw.color,
    w: raw.w === undefined ? dw : int(raw.w, 2, COLS, 'genişlik'),
    h: raw.h === undefined ? dh : int(raw.h, 1, 8, 'yükseklik'),
  };
  if (!COLORS.includes(s.color)) bad('bilinmeyen renk');
  switch (s.type) {
    case 'note': s.text = str(raw.text, 1000, 'not'); break;
    case 'todo':
      if (!Array.isArray(raw.items) || raw.items.length > 30) bad('madde listesi hatalı');
      s.items = [...new Set(raw.items.map((i) => str(i, 120, 'madde')))];
      break;
    case 'countdown':
      s.target = raw.target ?? '';
      if (s.target !== '' && (typeof s.target !== 'string' || !isTarget(s.target))) bad('tarih hatalı');
      s.showProgress = raw.showProgress === true;
      break;
    case 'clock':
      s.timezone = raw.timezone ?? 'Europe/Istanbul';
      try { new Intl.DateTimeFormat('tr', { timeZone: str(s.timezone, 60, 'saat dilimi') }); } catch { bad('saat dilimi tanınmadı'); }
      break;
    case 'weather': s.city = str(raw.city, 60, 'şehir'); break;
    case 'chart':
      if (!Array.isArray(raw.points) || raw.points.length < 1 || raw.points.length > 24) bad('grafik verisi hatalı');
      s.chartKind = raw.chartKind === 'line' ? 'line' : 'bar';
      s.points = raw.points.map((p) => {
        if (!p || !Number.isFinite(p.value) || p.value < 0) bad('grafik değeri hatalı');
        return { label: str(p.label, 20, 'etiket'), value: p.value };
      });
      break;
    case 'link': {
      let u;
      try { u = new URL(str(raw.url, 500, 'adres')); } catch { bad('adres hatalı'); }
      if (!['http:', 'https:'].includes(u.protocol)) bad('yalnızca http/https adresi olabilir');
      s.url = u.href;
      break;
    }
    case 'timer': s.minutes = int(raw.minutes ?? 25, 1, 180, 'dakika'); break;
    case 'counter': s.goal = int(raw.goal ?? 8, 1, 1000, 'hedef'); break;
  }
  return s;
}
