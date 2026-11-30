// Интеграционные тесты API. ВНИМАНИЕ: пересоздают базу из sql/schema.sql + sql/seed.sql
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { app } from '../src/app.js';
import { pool } from '../src/db.js';

let base, server;
before(async () => {
  await pool.query(fs.readFileSync('sql/schema.sql', 'utf8'));
  await pool.query(fs.readFileSync('sql/seed.sql', 'utf8'));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://localhost:${server.address().port}/api`;
});
after(async () => { server.close(); await pool.end(); });

const call = async (method, url, body, token) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: typeof body === 'string' ? body : body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
};
const login = async (phone) => (await call('POST', '/auth/login', { phone, password: 'qazan123' })).data.token;

test('авторизация: register 201, 409, 400, login 401, /me', async () => {
  const r = await call('POST', '/auth/register', { name: 'Тест', phone: '+7 (777) 111-22-33', password: 'secret1' });
  assert.equal(r.status, 201);
  assert.equal(r.data.user.phone, '+77771112233');
  assert.ok(r.data.token.split('.').length === 3, 'JWT');
  assert.equal((await call('POST', '/auth/register', { name: 'Тест', phone: '87771112233', password: 'secret1' })).status, 409);
  const bad = await call('POST', '/auth/register', { name: 'A', phone: '123', password: '1' });
  assert.equal(bad.status, 400);
  assert.ok(bad.data.details.length >= 3);
  assert.equal((await call('POST', '/auth/login', { phone: '87771112233', password: 'wrong!' })).status, 401);
  assert.equal((await call('GET', '/me')).status, 401);
  assert.equal((await call('GET', '/me', null, 'garbage')).status, 401);
  const me = await call('GET', '/me', null, r.data.token);
  assert.equal(me.data.name, 'Тест');
  assert.equal((await call('POST', '/auth/login', '{bad json')).status, 400);
});

test('сид: главный экран Еламана', async () => {
  const t = await login('87010000001');
  const s = (await call('GET', '/me/summary', null, t)).data;
  assert.equal(s.circles.length, 3);
  assert.equal(s.to_confirm[0].payer_name, 'Данияр');
  assert.equal(s.to_confirm[0].status, 'paid');
  assert.equal(s.next_payout.circle_name, 'Коллеги из отеля');
  assert.equal(s.next_payout.amount, 250000);
});

test('фильтры и JOIN-списки', async () => {
  const t = await login('87010000001');
  const active = (await call('GET', '/circles?status=active', null, t)).data;
  assert.deepEqual(active.map((c) => c.name), ['Коллеги из отеля']);
  assert.equal(active[0].owner_name, 'Айгерим');
  assert.equal((await call('GET', '/circles?q=сем', null, t)).data[0].name, 'Семья');
  assert.equal((await call('GET', '/circles?min_amount=40000', null, t)).data.length, 1);
  assert.equal((await call('GET', '/circles?status=wrong', null, t)).status, 400);
  const incoming = (await call('GET', '/payments?role=recipient&status=pending', null, t)).data;
  assert.deepEqual(incoming.map((p) => p.payer_name).sort(), ['Асель', 'Нурлан']);
  assert.equal((await call('GET', '/payments?circle_id=4', null, t)).status, 403);
});

test('полный цикл круга', async () => {
  const [a, b, c] = await Promise.all(['87010000001', '87010000002', '87010000003'].map(login));
  const tokens = { 1: a, 2: b, 3: c };

  const created = await call('POST', '/circles', { name: 'Тестовый', amount: 10000, max_members: 3 }, a);
  assert.equal(created.status, 201);
  const id = created.data.id;
  assert.equal(created.data.pay_day, 10);
  assert.equal((await call('POST', '/circles', { name: 'X', amount: 5 }, a)).status, 400);

  assert.equal((await call('GET', `/circles/${id}`, null, b)).status, 403);
  assert.equal((await call('GET', `/circles/preview/${created.data.invite_code}`, null, b)).data.owner_name, 'Еламан');
  assert.equal((await call('POST', '/circles/join', { invite_code: created.data.invite_code.toLowerCase() }, b)).status, 201);
  assert.equal((await call('POST', '/circles/join', { invite_code: created.data.invite_code }, b)).status, 409);
  assert.equal((await call('POST', '/circles/join', { invite_code: 'NOPE00' }, c)).status, 404);
  await call('POST', '/circles/join', { invite_code: created.data.invite_code }, c);

  assert.equal((await call('PATCH', `/circles/${id}`, { amount: 15000 }, b)).status, 403);
  assert.equal((await call('PATCH', `/circles/${id}`, { max_members: 2 }, a)).status, 409);
  assert.equal((await call('PATCH', `/circles/${id}`, { amount: 15000 }, a)).data.amount, 15000);

  const ordered = await call('PUT', `/circles/${id}/order`, { user_ids: [3, 1, 2] }, a);
  assert.deepEqual(ordered.data.members.map((m) => m.name), ['Данияр', 'Еламан', 'Айгерим']);
  assert.equal((await call('PUT', `/circles/${id}/order`, { user_ids: [1, 2] }, a)).status, 400);

  const started = await call('POST', `/circles/${id}/start`, null, a);
  assert.equal(started.data.status, 'active');
  assert.equal(started.data.current_recipient.name, 'Данияр');
  assert.equal((await call('POST', `/circles/${id}/start`, null, a)).status, 409);
  assert.equal((await call('DELETE', `/circles/${id}`, null, a)).status, 409);

  for (let round = 1; round <= 3; round++) {
    const d = (await call('GET', `/circles/${id}`, null, a)).data;
    assert.equal(d.current_round, round);
    for (const p of d.payments) {
      assert.equal((await call('PATCH', `/payments/${p.id}`, { status: 'confirmed' }, tokens[p.payer_id])).status, 403);
      assert.equal((await call('PATCH', `/payments/${p.id}`, { status: 'paid' }, tokens[p.payer_id])).data.status, 'paid');
      assert.equal((await call('PATCH', `/payments/${p.id}`, { status: 'paid' }, tokens[p.payer_id])).status, 409);
      assert.equal((await call('PATCH', `/payments/${p.id}`, { status: 'confirmed' }, tokens[p.recipient_id])).data.status, 'confirmed');
    }
  }
  const done = (await call('GET', `/circles/${id}`, null, b)).data;
  assert.equal(done.status, 'completed');
  assert.ok(done.members.every((m) => m.received));
  assert.equal((await call('GET', `/circles/${id}/events`, null, c)).data[0].type, 'completed');
  assert.equal((await call('DELETE', `/circles/${id}`, null, a)).status, 200);
  assert.equal((await call('GET', `/circles/${id}`, null, a)).status, 404);
});

test('выход из круга, 404 и некорректные id', async () => {
  const t = await login('87010000006');
  assert.equal((await call('DELETE', '/circles/2/members/6', null, t)).status, 200);
  assert.equal((await call('GET', '/circles/2', null, t)).status, 403);
  assert.equal((await call('GET', '/circles/abc', null, t)).status, 400);
  assert.equal((await call('GET', '/payments/99999', null, t)).status, 404);
  assert.equal((await call('GET', '/nope', null, t)).status, 404);
});
