// Валидация входных данных (zod). Ошибка -> 400 с понятным текстом
import { z } from 'zod';
import { normalizePhone } from './utils.js';

const name = (label) => z.string({ error: `${label}: обязательное поле` })
  .trim().min(2, `${label}: от 2 до 60 символов`).max(60, `${label}: от 2 до 60 символов`);

const int = (label, min, max) => z.coerce.number({ error: `${label}: нужно число` })
  .int(`${label}: нужно целое число`)
  .min(min, `${label}: от ${min.toLocaleString('ru-RU')} до ${max.toLocaleString('ru-RU')}`)
  .max(max, `${label}: от ${min.toLocaleString('ru-RU')} до ${max.toLocaleString('ru-RU')}`);

const phone = z.string({ error: 'Телефон: обязательное поле' })
  .refine((v) => normalizePhone(v) !== null, 'Неверный номер телефона, пример: 8 701 123 45 67')
  .transform(normalizePhone);

const password = z.string({ error: 'Пароль: обязательное поле' })
  .min(6, 'Пароль: минимум 6 символов').max(72, 'Пароль: максимум 72 символа');

export const registerSchema = z.object({ name: name('Имя'), phone, password });
export const loginSchema = z.object({
  phone: z.string({ error: 'Введите телефон' }),
  password: z.string({ error: 'Введите пароль' }),
});
export const updateMeSchema = z.object({ name: name('Имя') });

const circleFields = {
  name: name('Название'),
  amount: int('Взнос', 1000, 10_000_000),
  max_members: int('Участников', 2, 24),
  pay_day: int('День взноса', 1, 28),
};
export const createCircleSchema = z.object({ ...circleFields, pay_day: circleFields.pay_day.default(10) });
export const updateCircleSchema = z.object(circleFields).partial()
  .refine((o) => Object.keys(o).length > 0, 'Нет полей для изменения');

export const joinSchema = z.object({
  invite_code: z.string({ error: 'Введите код приглашения' }).trim().toUpperCase().min(4, 'Неверный код'),
});
export const orderSchema = z.object({
  user_ids: z.array(z.coerce.number().int().positive(), { error: 'user_ids: нужен массив id участников' }),
});
export const paymentUpdateSchema = z.object({
  status: z.enum(['paid', 'confirmed'], { error: 'status: paid или confirmed' }),
});

// Query-параметры фильтров
const optInt = z.coerce.number().int().nonnegative().optional();
export const circlesQuery = z.object({
  status: z.enum(['forming', 'active', 'completed'], { error: 'status: forming, active или completed' }).optional(),
  q: z.string().trim().max(60).optional(),
  min_amount: optInt,
  max_amount: optInt,
});
export const paymentsQuery = z.object({
  status: z.enum(['pending', 'paid', 'confirmed'], { error: 'status: pending, paid или confirmed' }).optional(),
  role: z.enum(['payer', 'recipient'], { error: 'role: payer или recipient' }).optional(),
  circle_id: z.coerce.number().int().positive().optional(),
});
