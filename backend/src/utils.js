import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

// ---------- даты (YYYY-MM-DD) ----------
export const today = () => new Date().toISOString().slice(0, 10);
const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

export function addMonths(date, k) {
  const [y, m, d] = date.split('-').map(Number);
  return iso(y, m - 1 + k, d);
}
// Первый срок взноса — ближайший pay_day начиная с даты старта
export function firstDueDate(startDate, payDay) {
  const [y, m, d] = startDate.split('-').map(Number);
  return iso(y, m - 1 + (d <= payDay ? 0 : 1), payDay);
}
// Дата выплаты участнику с позицией N = срок взноса N-го раунда
export const dueDateFor = (circle, number) =>
  circle.startDate ? addMonths(firstDueDate(circle.startDate, circle.payDay), number - 1) : null;

// ---------- прочее ----------
export function normalizePhone(raw) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
  if (d.length === 10) d = '7' + d;
  return /^7\d{10}$/.test(d) ? '+' + d : null;
}

export function genInviteCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без 0/O/1/I
  return Array.from(crypto.randomBytes(6), (b) => abc[b % abc.length]).join('');
}

export function parseId(value, what = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) fail(400, `Некорректный ${what}`);
  return n;
}

export const money = (n) => `${Number(n).toLocaleString('ru-RU')} ₸`;
