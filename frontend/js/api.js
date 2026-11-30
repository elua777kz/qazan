// Клиент API Qazan: fetch + JWT в заголовке Authorization
import { API_URL } from './config.js';

const TOKEN_KEY = 'qazan_token';
const USER_KEY = 'qazan_user';

export const auth = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  get user() { try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; } },
  save({ token, user }) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    return user;
  },
  setUser(user) { localStorage.setItem(USER_KEY, JSON.stringify(user)); },
  clear() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); },
};

export class ApiError extends Error {
  constructor(status, message, details = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Понятные тексты, если сервер не прислал свой
const FALLBACK = {
  400: 'Проверьте введённые данные',
  401: 'Нужно войти в аккаунт',
  403: 'Недостаточно прав',
  404: 'Не найдено',
  409: 'Конфликт данных',
  500: 'Ошибка сервера, попробуйте позже',
};

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth.token && { Authorization: `Bearer ${auth.token}` }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Нет связи с сервером. Запущен ли бэкенд?');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth.token) {
      auth.clear();
      window.dispatchEvent(new CustomEvent('qazan:logout', { detail: data.error }));
    }
    throw new ApiError(res.status, data.error || FALLBACK[res.status] || 'Ошибка', data.details);
  }
  return data;
}

const qs = (params) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')).toString();
  return s ? `?${s}` : '';
};

export const api = {
  register: (data) => request('POST', '/auth/register', data).then(auth.save),
  login: (data) => request('POST', '/auth/login', data).then(auth.save),
  me: () => request('GET', '/me'),
  updateMe: (data) => request('PATCH', '/me', data),
  summary: () => request('GET', '/me/summary'),

  circles: (filters = {}) => request('GET', `/circles${qs(filters)}`),
  circle: (id) => request('GET', `/circles/${id}`),
  createCircle: (data) => request('POST', '/circles', data),
  updateCircle: (id, data) => request('PATCH', `/circles/${id}`, data),
  deleteCircle: (id) => request('DELETE', `/circles/${id}`),
  preview: (code) => request('GET', `/circles/preview/${encodeURIComponent(code)}`),
  join: (code) => request('POST', '/circles/join', { invite_code: code }),
  setOrder: (id, userIds) => request('PUT', `/circles/${id}/order`, { user_ids: userIds }),
  shuffle: (id) => request('POST', `/circles/${id}/shuffle`),
  removeMember: (id, userId) => request('DELETE', `/circles/${id}/members/${userId}`),
  start: (id) => request('POST', `/circles/${id}/start`),
  events: (id) => request('GET', `/circles/${id}/events?limit=20`),

  payments: (filters = {}) => request('GET', `/payments${qs(filters)}`),
  setPaymentStatus: (id, status) => request('PATCH', `/payments/${id}`, { status }),
};
