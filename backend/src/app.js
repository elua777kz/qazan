import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { authRouter, meRouter } from './routes/auth.js';
import { circlesRouter } from './routes/circles.js';
import { paymentsRouter } from './routes/payments.js';
import { errorHandler, notFound } from './middleware/errors.js';

export const app = express();

// CORS: адрес фронтенда из .env (по умолчанию — разрешено всем, удобно для локального демо)
const origins = process.env.CORS_ORIGIN?.split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: origins?.length ? origins : true }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'qazan-api' }));
app.use('/api/auth', authRouter);
app.use('/api/me', meRouter);
app.use('/api/circles', circlesRouter);
app.use('/api/payments', paymentsRouter);

app.use('/api', notFound);

// Фронтенд раздаётся тем же сервером: http://localhost:3000
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend')));

app.use(errorHandler);
