import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from '../db.js';
import { users } from '../schema.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { fail, normalizePhone } from '../utils.js';
import { loginSchema, registerSchema, updateMeSchema } from '../validation.js';
import { summary } from '../services/circles.js';

const publicUser = (u) => ({ id: u.id, name: u.name, phone: u.phone, created_at: u.createdAt });

export const authRouter = Router();

// POST /api/auth/register -> 201 { token, user }
authRouter.post('/register', async (req, res) => {
  const { name, phone, password } = registerSchema.parse(req.body ?? {});
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone));
  if (exists) fail(409, 'Этот номер уже зарегистрирован');
  const passwordHash = await bcrypt.hash(password, 10);
  const [user] = await db.insert(users).values({ name, phone, passwordHash }).returning();
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

// POST /api/auth/login -> 200 { token, user }
authRouter.post('/login', async (req, res) => {
  const { phone, password } = loginSchema.parse(req.body ?? {});
  const normalized = normalizePhone(phone);
  const [user] = normalized ? await db.select().from(users).where(eq(users.phone, normalized)) : [];
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) fail(401, 'Неверный телефон или пароль');
  res.json({ token: signToken(user), user: publicUser(user) });
});

export const meRouter = Router();
meRouter.use(requireAuth);

// GET /api/me — текущий пользователь
meRouter.get('/', async (req, res) => {
  const [user] = await db.select().from(users).where(eq(users.id, req.userId));
  if (!user) fail(401, 'Пользователь не найден — войдите заново');
  res.json(publicUser(user));
});

meRouter.patch('/', async (req, res) => {
  const { name } = updateMeSchema.parse(req.body ?? {});
  const [user] = await db.update(users).set({ name }).where(eq(users.id, req.userId)).returning();
  if (!user) fail(404, 'Пользователь не найден');
  res.json(publicUser(user));
});

// GET /api/me/summary — данные главного экрана
meRouter.get('/summary', async (req, res) => {
  res.json(await summary(req.userId));
});
