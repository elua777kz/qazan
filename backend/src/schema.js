// Drizzle-схема. Совпадает с sql/schema.sql
import { sql } from 'drizzle-orm';
import {
  pgTable, serial, integer, smallint, varchar, text, date, timestamp,
  primaryKey, unique, index, check,
} from 'drizzle-orm/pg-core';

const createdAt = (name) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 60 }).notNull(),
  phone: varchar('phone', { length: 16 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt('created_at'),
});

export const circles = pgTable('circles', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 60 }).notNull(),
  amount: integer('amount').notNull(),
  maxMembers: smallint('max_members').notNull(),
  payDay: smallint('pay_day').notNull().default(10),
  ownerId: integer('owner_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  inviteCode: varchar('invite_code', { length: 8 }).notNull().unique(),
  status: varchar('status', { length: 10 }).notNull().default('forming'),
  startDate: date('start_date'),
  createdAt: createdAt('created_at'),
}, (t) => [
  check('circles_amount_check', sql`${t.amount} BETWEEN 1000 AND 10000000`),
  check('circles_max_members_check', sql`${t.maxMembers} BETWEEN 2 AND 24`),
  check('circles_pay_day_check', sql`${t.payDay} BETWEEN 1 AND 28`),
  check('circles_status_check', sql`${t.status} IN ('forming', 'active', 'completed')`),
  index('idx_circles_owner').on(t.ownerId),
]);

// M:N users <-> circles
export const members = pgTable('members', {
  circleId: integer('circle_id').notNull().references(() => circles.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  position: smallint('position').notNull(),
  joinedAt: createdAt('joined_at'),
}, (t) => [
  primaryKey({ columns: [t.circleId, t.userId] }),
  unique('members_circle_id_position_key').on(t.circleId, t.position),
  check('members_position_check', sql`${t.position} > 0`),
  index('idx_members_user').on(t.userId),
]);

export const rounds = pgTable('rounds', {
  id: serial('id').primaryKey(),
  circleId: integer('circle_id').notNull().references(() => circles.id, { onDelete: 'cascade' }),
  number: smallint('number').notNull(),
  recipientId: integer('recipient_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  dueDate: date('due_date').notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
}, (t) => [
  unique('rounds_circle_id_number_key').on(t.circleId, t.number),
  check('rounds_number_check', sql`${t.number} > 0`),
  index('idx_rounds_recipient').on(t.recipientId),
]);

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  roundId: integer('round_id').notNull().references(() => rounds.id, { onDelete: 'cascade' }),
  payerId: integer('payer_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  status: varchar('status', { length: 10 }).notNull().default('pending'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
}, (t) => [
  unique('payments_round_id_payer_id_key').on(t.roundId, t.payerId),
  check('payments_status_check', sql`${t.status} IN ('pending', 'paid', 'confirmed')`),
  index('idx_payments_payer').on(t.payerId, t.status),
]);

export const events = pgTable('events', {
  id: serial('id').primaryKey(),
  circleId: integer('circle_id').notNull().references(() => circles.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  type: varchar('type', { length: 20 }).notNull(),
  text: text('text').notNull(),
  createdAt: createdAt('created_at'),
}, (t) => [
  index('idx_events_circle').on(t.circleId, t.id.desc()),
]);
