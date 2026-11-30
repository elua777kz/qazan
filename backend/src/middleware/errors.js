import { ZodError } from 'zod';
import { HttpError } from '../utils.js';

export function notFound(req, res) {
  res.status(404).json({ error: `Маршрут не найден: ${req.method} ${req.originalUrl}` });
}

// Единый обработчик ошибок: сервер не падает, клиент получает { error }
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: err.issues[0]?.message || 'Некорректные данные',
      details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }

  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON' });

  // Ошибки PostgreSQL
  const pgCode = err.code || err.cause?.code;
  if (pgCode === '23505') return res.status(409).json({ error: 'Такая запись уже существует' });
  if (pgCode === '23503') return res.status(409).json({ error: 'Запись связана с другими данными' });
  if (pgCode === '23514' || pgCode === '22P02') return res.status(400).json({ error: 'Некорректные данные' });

  console.error(err);
  res.status(500).json({ error: 'Ошибка сервера, попробуйте позже' });
}
