import jwt from 'jsonwebtoken';
import { HttpError } from '../utils.js';

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

export const signToken = (user) => jwt.sign({ sub: String(user.id), name: user.name }, SECRET, { expiresIn: EXPIRES_IN });

// Проверка JWT из заголовка Authorization: Bearer <token>. Без токена — 401
export function requireAuth(req, res, next) {
  const m = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '');
  if (!m) throw new HttpError(401, 'Требуется вход');
  try {
    req.userId = Number(jwt.verify(m[1], SECRET).sub);
  } catch {
    throw new HttpError(401, 'Сессия истекла — войдите заново');
  }
  next();
}
