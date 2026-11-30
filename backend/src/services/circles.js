// Бизнес-логика кругов, участников и взносов
import crypto from 'node:crypto';
import { and, asc, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../db.js';
import { circles, events, members, payments, rounds, users } from '../schema.js';
import { dueDateFor, fail, genInviteCode, money, today } from '../utils.js';

const payer = alias(users, 'payer');
const recipient = alias(users, 'recipient');

// ---------- общие помощники ----------
async function loadCircle(id, q = db) {
  const [c] = await q.select().from(circles).where(eq(circles.id, id));
  return c || fail(404, 'Круг не найден');
}
async function membership(circleId, userId, q = db) {
  const [m] = await q.select().from(members).where(and(eq(members.circleId, circleId), eq(members.userId, userId)));
  return m || null;
}
async function requireMember(c, userId) {
  return (await membership(c.id, userId)) || fail(403, 'Вы не участник этого круга');
}
const requireOwner = (c, userId) => c.ownerId === userId || fail(403, 'Это может сделать только создатель круга');
const requireForming = (c) => c.status === 'forming' || fail(409, 'Круг уже запущен — состав и очередь менять нельзя');

const nameOf = async (id, q = db) => (await q.select({ name: users.name }).from(users).where(eq(users.id, id)))[0]?.name || '—';
const logEvent = (q, circleId, userId, type, text) => q.insert(events).values({ circleId, userId, type, text });

// JOIN members + users
export function listMembers(circleId, q = db) {
  return q.select({ id: users.id, name: users.name, phone: users.phone, position: members.position, joinedAt: members.joinedAt })
    .from(members).innerJoin(users, eq(users.id, members.userId))
    .where(eq(members.circleId, circleId)).orderBy(asc(members.position));
}
async function lastRound(circleId, q = db) {
  const [r] = await q.select().from(rounds).where(eq(rounds.circleId, circleId)).orderBy(desc(rounds.number)).limit(1);
  return r || null;
}
// Перестановка позиций в два шага, чтобы не нарушить UNIQUE (circle_id, position)
async function applyOrder(q, circleId, userIds) {
  await q.update(members).set({ position: sql`${members.position} + 100` }).where(eq(members.circleId, circleId));
  for (const [i, uid] of userIds.entries()) {
    await q.update(members).set({ position: i + 1 }).where(and(eq(members.circleId, circleId), eq(members.userId, uid)));
  }
}

// ---------- взносы: список с JOIN payments → rounds → circles → users ----------
function selectPayments() {
  return db.select({
    id: payments.id,
    status: payments.status,
    amount: circles.amount,
    round: rounds.number,
    due_date: rounds.dueDate,
    circle_id: circles.id,
    circle_name: circles.name,
    payer_id: payer.id,
    payer_name: payer.name,
    recipient_id: recipient.id,
    recipient_name: recipient.name,
    paid_at: payments.paidAt,
    confirmed_at: payments.confirmedAt,
  })
    .from(payments)
    .innerJoin(rounds, eq(rounds.id, payments.roundId))
    .innerJoin(circles, eq(circles.id, rounds.circleId))
    .innerJoin(payer, eq(payer.id, payments.payerId))
    .innerJoin(recipient, eq(recipient.id, rounds.recipientId));
}
const withOverdue = (rows) => {
  const t = today();
  return rows.map((p) => ({ ...p, overdue: p.status === 'pending' && p.due_date < t }));
};

export async function listPayments(userId, { status, role, circle_id } = {}) {
  if (circle_id) await requireMember(await loadCircle(circle_id), userId);
  const mine = role === 'payer' ? eq(payments.payerId, userId)
    : role === 'recipient' ? eq(rounds.recipientId, userId)
      : circle_id ? undefined : or(eq(payments.payerId, userId), eq(rounds.recipientId, userId));
  const rows = await selectPayments()
    .where(and(mine, status ? eq(payments.status, status) : undefined, circle_id ? eq(circles.id, circle_id) : undefined))
    .orderBy(asc(rounds.dueDate), asc(circles.id), asc(payments.id));
  return withOverdue(rows);
}

export async function getPayment(userId, id) {
  const [p] = await selectPayments().where(eq(payments.id, id));
  if (!p) fail(404, 'Взнос не найден');
  await requireMember(await loadCircle(p.circle_id), userId);
  return withOverdue([p])[0];
}

// ---------- круги ----------
export async function listCircles(userId, { status, q, min_amount, max_amount } = {}) {
  const owner = alias(users, 'owner');
  const rows = await db.select({
    id: circles.id,
    name: circles.name,
    amount: circles.amount,
    status: circles.status,
    pay_day: circles.payDay,
    max_members: circles.maxMembers,
    start_date: circles.startDate,
    invite_code: circles.inviteCode,
    owner_id: circles.ownerId,
    owner_name: owner.name,
    my_position: members.position,
    members_count: sql`(SELECT COUNT(*)::int FROM members m2 WHERE m2.circle_id = ${circles.id})`,
    current_round: sql`(SELECT COALESCE(MAX(r.number), 0)::int FROM rounds r WHERE r.circle_id = ${circles.id})`,
    my_payment_status: sql`(SELECT p.status FROM payments p JOIN rounds r ON r.id = p.round_id
                            WHERE r.circle_id = ${circles.id} AND r.closed_at IS NULL AND p.payer_id = ${userId})`,
  })
    .from(members)
    .innerJoin(circles, eq(circles.id, members.circleId))
    .innerJoin(owner, eq(owner.id, circles.ownerId))
    .where(and(
      eq(members.userId, userId),
      status ? eq(circles.status, status) : undefined,
      q ? ilike(circles.name, `%${q}%`) : undefined,
      min_amount !== undefined ? gte(circles.amount, min_amount) : undefined,
      max_amount !== undefined ? lte(circles.amount, max_amount) : undefined,
    ))
    .orderBy(sql`CASE ${circles.status} WHEN 'active' THEN 0 WHEN 'forming' THEN 1 ELSE 2 END`, desc(circles.id));

  return rows.map((c) => {
    const n = c.status === 'forming' ? c.max_members : c.members_count;
    return {
      ...c,
      pot: c.amount * n,
      total_rounds: n,
      my_payout_date: dueDateFor({ startDate: c.start_date, payDay: c.pay_day }, c.my_position),
    };
  });
}

export async function getCircle(userId, id) {
  const c = await loadCircle(id);
  const me = await requireMember(c, userId);
  const ms = await listMembers(id);
  const round = c.status === 'forming' ? null : await lastRound(id);
  const pays = round
    ? withOverdue(await selectPayments().where(eq(payments.roundId, round.id)).orderBy(asc(payments.id)))
    : [];
  const n = ms.length;
  const rec = round && ms.find((m) => m.id === round.recipientId);

  return {
    id: c.id,
    name: c.name,
    amount: c.amount,
    pay_day: c.payDay,
    status: c.status,
    invite_code: c.inviteCode,
    owner_id: c.ownerId,
    is_owner: c.ownerId === userId,
    max_members: c.maxMembers,
    members_count: n,
    pot: c.amount * (c.status === 'forming' ? c.maxMembers : n),
    start_date: c.startDate,
    current_round: round?.number ?? 0,
    total_rounds: c.status === 'forming' ? c.maxMembers : n,
    due_date: round?.dueDate ?? null,
    my_position: me.position,
    my_payout_date: dueDateFor(c, me.position),
    current_recipient: rec ? { id: rec.id, name: rec.name } : null,
    round_progress: { confirmed: pays.filter((p) => p.status === 'confirmed').length, total: pays.length },
    members: ms.map((m) => ({
      ...m,
      is_owner: m.id === c.ownerId,
      payout_date: dueDateFor(c, m.position),
      received: c.status === 'completed' || (c.status === 'active' && m.position < round.number),
    })),
    payments: pays,
  };
}

export async function previewByCode(code) {
  const [c] = await db.select({
    id: circles.id, name: circles.name, amount: circles.amount, pay_day: circles.payDay,
    status: circles.status, max_members: circles.maxMembers, owner_name: users.name,
    members_count: sql`(SELECT COUNT(*)::int FROM members m WHERE m.circle_id = ${circles.id})`,
  }).from(circles).innerJoin(users, eq(users.id, circles.ownerId))
    .where(eq(circles.inviteCode, String(code).trim().toUpperCase()));
  if (!c) fail(404, 'Круг с таким кодом не найден');
  return { ...c, pot: c.amount * c.max_members };
}

export async function createCircle(userId, data) {
  const id = await db.transaction(async (tx) => {
    let code;
    do code = genInviteCode();
    while ((await tx.select({ id: circles.id }).from(circles).where(eq(circles.inviteCode, code))).length);

    const [c] = await tx.insert(circles).values({
      name: data.name, amount: data.amount, maxMembers: data.max_members, payDay: data.pay_day,
      ownerId: userId, inviteCode: code,
    }).returning({ id: circles.id });
    await tx.insert(members).values({ circleId: c.id, userId, position: 1 });
    await logEvent(tx, c.id, userId, 'created', `${await nameOf(userId, tx)} создал(а) круг «${data.name}»`);
    return c.id;
  });
  return getCircle(userId, id);
}

export async function updateCircle(userId, id, data) {
  const c = await loadCircle(id);
  requireOwner(c, userId); requireForming(c);
  if (data.max_members !== undefined) {
    const n = (await listMembers(id)).length;
    if (data.max_members < n) fail(409, `В круге уже ${n} участников — меньше поставить нельзя`);
  }
  await db.update(circles).set({
    name: data.name, amount: data.amount, maxMembers: data.max_members, payDay: data.pay_day,
  }).where(eq(circles.id, id));
  return getCircle(userId, id);
}

export async function deleteCircle(userId, id) {
  const c = await loadCircle(id);
  requireOwner(c, userId);
  if (c.status === 'active') fail(409, 'Нельзя удалить круг, пока идут выплаты');
  await db.delete(circles).where(eq(circles.id, id));
}

export async function joinCircle(userId, code) {
  const [c] = await db.select().from(circles).where(eq(circles.inviteCode, code));
  if (!c) fail(404, 'Круг с таким кодом не найден');
  if (await membership(c.id, userId)) fail(409, 'Вы уже в этом круге');
  requireForming(c);
  await db.transaction(async (tx) => {
    const [{ n, maxPos }] = await tx.select({
      n: sql`COUNT(*)::int`, maxPos: sql`COALESCE(MAX(${members.position}), 0)::int`,
    }).from(members).where(eq(members.circleId, c.id));
    if (n >= c.maxMembers) fail(409, 'Круг уже заполнен');
    await tx.insert(members).values({ circleId: c.id, userId, position: maxPos + 1 });
    await logEvent(tx, c.id, userId, 'joined', `${await nameOf(userId, tx)} вступил(а) в круг`);
  });
  return getCircle(userId, c.id);
}

export async function setOrder(userId, id, userIds) {
  const c = await loadCircle(id);
  requireOwner(c, userId); requireForming(c);
  const current = (await listMembers(id)).map((m) => m.id).sort((a, b) => a - b);
  const sorted = [...userIds].sort((a, b) => a - b);
  if (sorted.length !== current.length || sorted.some((v, i) => v !== current[i])) {
    fail(400, 'Передайте всех участников круга в новом порядке');
  }
  await db.transaction(async (tx) => {
    await applyOrder(tx, id, userIds);
    await logEvent(tx, id, userId, 'order', `${await nameOf(userId, tx)} изменил(а) очередь выплат`);
  });
  return getCircle(userId, id);
}

export async function shuffleOrder(userId, id) {
  const c = await loadCircle(id);
  requireOwner(c, userId); requireForming(c);
  const ids = (await listMembers(id)).map((m) => m.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  await db.transaction(async (tx) => {
    await applyOrder(tx, id, ids);
    await logEvent(tx, id, userId, 'order', 'Очередь выплат определена жеребьёвкой');
  });
  return getCircle(userId, id);
}

export async function removeMember(userId, id, targetId) {
  const c = await loadCircle(id);
  await requireMember(c, userId);
  if (targetId !== userId) requireOwner(c, userId);
  requireForming(c);
  if (targetId === c.ownerId) fail(409, 'Создатель не может выйти — удалите круг');
  await db.transaction(async (tx) => {
    const del = await tx.delete(members)
      .where(and(eq(members.circleId, id), eq(members.userId, targetId))).returning();
    if (!del.length) fail(404, 'Участник не найден');
    const rest = await tx.select({ id: members.userId }).from(members)
      .where(eq(members.circleId, id)).orderBy(asc(members.position));
    await applyOrder(tx, id, rest.map((r) => r.id));
    await logEvent(tx, id, userId, 'left', targetId === userId
      ? `${await nameOf(targetId, tx)} вышел(а) из круга`
      : `${await nameOf(userId, tx)} удалил(а) ${await nameOf(targetId, tx)} из круга`);
  });
}

async function createRound(tx, c, number) {
  const ms = await listMembers(c.id, tx);
  const rec = ms.find((m) => m.position === number);
  const due = dueDateFor(c, number);
  const [r] = await tx.insert(rounds).values({ circleId: c.id, number, recipientId: rec.id, dueDate: due }).returning();
  await tx.insert(payments).values(ms.filter((m) => m.id !== rec.id).map((m) => ({ roundId: r.id, payerId: m.id })));
  await logEvent(tx, c.id, null, 'round', `Раунд ${number}: получает ${rec.name}, срок взноса ${due}`);
}

// startDate передаётся только из сида; через API всегда сегодняшняя дата
export async function startCircle(userId, id, startDate = today()) {
  const c = await loadCircle(id);
  requireOwner(c, userId); requireForming(c);
  const n = (await listMembers(id)).length;
  if (n < 2) fail(409, 'Нужно минимум 2 участника');
  await db.transaction(async (tx) => {
    const [updated] = await tx.update(circles)
      .set({ status: 'active', startDate, maxMembers: n }).where(eq(circles.id, id)).returning();
    await logEvent(tx, id, userId, 'started', `${await nameOf(userId, tx)} запустил(а) круг: ${n} участников, ${n} месяцев`);
    await createRound(tx, updated, 1);
  });
  return getCircle(userId, id);
}

// paid — плательщик отметил перевод; confirmed — получатель подтвердил (можно сразу, если отдали наличными)
export async function updatePaymentStatus(userId, paymentId, status) {
  const [row] = await db.select({ p: payments, r: rounds })
    .from(payments).innerJoin(rounds, eq(rounds.id, payments.roundId)).where(eq(payments.id, paymentId));
  if (!row) fail(404, 'Взнос не найден');
  const { p, r } = row;

  if (status === 'paid') {
    if (p.payerId !== userId) fail(403, 'Отметить перевод может только плательщик');
    if (p.status !== 'pending') fail(409, 'Перевод уже отмечен');
  } else {
    if (r.recipientId !== userId) fail(403, 'Подтвердить может только получатель');
    if (p.status === 'confirmed') fail(409, 'Взнос уже подтверждён');
  }

  await db.transaction(async (tx) => {
    const c = await loadCircle(r.circleId, tx);
    if (status === 'paid') {
      await tx.update(payments).set({ status, paidAt: new Date() }).where(eq(payments.id, p.id));
      await logEvent(tx, c.id, userId, 'paid',
        `${await nameOf(userId, tx)} перевёл(а) ${money(c.amount)} → ${await nameOf(r.recipientId, tx)}`);
    } else {
      await tx.update(payments).set({ status, confirmedAt: new Date(), paidAt: p.paidAt ?? new Date() })
        .where(eq(payments.id, p.id));
      await logEvent(tx, c.id, userId, 'confirmed',
        `${await nameOf(userId, tx)} подтвердил(а) взнос от ${await nameOf(p.payerId, tx)}`);
      await closeRoundIfDone(tx, c, r);
    }
  });
  return getPayment(userId, paymentId);
}

async function closeRoundIfDone(tx, c, r) {
  const [{ left }] = await tx.select({ left: sql`COUNT(*)::int` }).from(payments)
    .where(and(eq(payments.roundId, r.id), ne(payments.status, 'confirmed')));
  if (left > 0) return;
  const n = (await listMembers(c.id, tx)).length;
  await tx.update(rounds).set({ closedAt: new Date() }).where(eq(rounds.id, r.id));
  await logEvent(tx, c.id, r.recipientId, 'payout',
    `${await nameOf(r.recipientId, tx)} получил(а) ${money(c.amount * n)} — раунд ${r.number} закрыт`);
  if (r.number >= n) {
    await tx.update(circles).set({ status: 'completed' }).where(eq(circles.id, c.id));
    await logEvent(tx, c.id, null, 'completed', 'Круг завершён: все участники получили выплату');
  } else {
    await createRound(tx, c, r.number + 1);
  }
}

export async function circleEvents(userId, id, limit = 50) {
  await requireMember(await loadCircle(id), userId);
  return db.select({
    id: events.id, type: events.type, text: events.text, user_id: events.userId, created_at: events.createdAt,
  }).from(events).where(eq(events.circleId, id)).orderBy(desc(events.id)).limit(Math.min(Number(limit) || 50, 200));
}

// ---------- главный экран ----------
export async function summary(userId) {
  const [myCircles, toPay, incoming] = await Promise.all([
    listCircles(userId),
    listPayments(userId, { role: 'payer', status: 'pending' }),
    selectPayments().where(and(eq(rounds.recipientId, userId), inArray(payments.status, ['pending', 'paid'])))
      .orderBy(sql`CASE ${payments.status} WHEN 'paid' THEN 0 ELSE 1 END`, asc(payments.id)),
  ]);
  const [totals] = await db.select({
    contributed: sql`COALESCE(SUM(${circles.amount}) FILTER (WHERE ${payments.payerId} = ${userId}), 0)::int`,
    received: sql`COALESCE(SUM(${circles.amount}) FILTER (WHERE ${rounds.recipientId} = ${userId}), 0)::int`,
  }).from(payments)
    .innerJoin(rounds, eq(rounds.id, payments.roundId))
    .innerJoin(circles, eq(circles.id, rounds.circleId))
    .where(eq(payments.status, 'confirmed'));

  const nextPayout = myCircles
    .filter((c) => c.status === 'active' && c.my_position >= c.current_round)
    .map((c) => ({ circle_id: c.id, circle_name: c.name, amount: c.pot, date: c.my_payout_date, round: c.my_position }))
    .sort((a, b) => a.date.localeCompare(b.date))[0] || null;

  return {
    totals: { ...totals, active_circles: myCircles.filter((c) => c.status === 'active').length },
    next_payment: toPay[0] || null,
    to_pay: toPay,
    to_confirm: withOverdue(incoming),
    next_payout: nextPayout,
    circles: myCircles,
  };
}
