// Kullanıcıya özel yerel depo. Parola yalnızca aynı tarayıcıyı paylaşanların tuvallerini ayırır.
import { validateSpec, IntentError, COLS } from './schema.js';

const USERS = 'niyet:users';
const boxKey = (u) => `niyet:boxes:${u}`;
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

async function derive(pass, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 210000, salt: new TextEncoder().encode(salt) }, k, 256));
}
const readUsers = () => { try { return JSON.parse(localStorage.getItem(USERS)) ?? {}; } catch { return {}; } };

export async function signIn(name, pass) {
  const user = name.trim().toLocaleLowerCase('tr');
  if (!/^[\p{L}\d_.-]{2,24}$/u.test(user)) throw new IntentError('Kullanıcı adı 2-24 karakter olmalı; harf, rakam, nokta ve tire kullanabilirsin.');
  if (pass.length < 4) throw new IntentError('Parola en az 4 karakter olmalı.');
  const users = readUsers();
  const known = Object.hasOwn(users, user) ? users[user] : null;
  const salt = known?.salt ?? crypto.randomUUID();
  const hash = await derive(pass, salt);
  if (known && known.hash !== hash) throw new IntentError('Bu kullanıcı adı bu tarayıcıda kayıtlı ve parola eşleşmiyor.');
  if (!known) { users[user] = { salt, hash }; localStorage.setItem(USERS, JSON.stringify(users)); }
  sessionStorage.setItem('niyet:session', user);
  return { user, created: !known };
}
export const currentUser = () => sessionStorage.getItem('niyet:session');
export const signOut = () => sessionStorage.removeItem('niyet:session');

const okBox = (b) => {
  const spec = validateSpec(b.spec);
  if (![b.x, b.y, b.w, b.h].every(Number.isInteger) || b.x < 0 || b.y < 0 || b.w < 2 || b.h < 1 || b.x + b.w > COLS) throw new Error('konum');
  return { id: String(b.id), spec, x: b.x, y: b.y, w: b.w, h: b.h, createdAt: Number(b.createdAt) || Date.now(), state: b.state && typeof b.state === 'object' ? b.state : {} };
};

/** Bozuk kutular atlanır; ham veri yedeklenir ki kayıp olmasın. */
export function loadBoxes(user) {
  const raw = localStorage.getItem(boxKey(user));
  if (!raw) return { boxes: [], dropped: 0 };
  let list;
  try { list = JSON.parse(raw); if (!Array.isArray(list)) throw 0; } catch { list = null; }
  const boxes = [];
  let dropped = list ? 0 : 1;
  for (const b of list ?? []) { try { boxes.push(okBox(b)); } catch { dropped++; } }
  if (dropped) localStorage.setItem(`${boxKey(user)}:yedek`, raw);
  return { boxes, dropped };
}
export function saveBoxes(user, boxes) {
  try { localStorage.setItem(boxKey(user), JSON.stringify(boxes)); return true; } catch { return false; }
}

export const getSettings = (user) => { try { return JSON.parse(localStorage.getItem(`niyet:llm:${user}`)) ?? {}; } catch { return {}; } };
export const setSettings = (user, s) => localStorage.setItem(`niyet:llm:${user}`, JSON.stringify(s));
