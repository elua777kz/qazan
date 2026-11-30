// Адрес бэкенда. Если фронтенд открыт с самого бэкенда (порт 3000) — тот же адрес
export const API_URL = location.port === '3000' ? '/api' : 'http://localhost:3000/api';
