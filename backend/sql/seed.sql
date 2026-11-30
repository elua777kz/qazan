-- Qazan — тестовые данные. Пароль у всех пользователей: qazan123
-- Даты считаются от текущей даты, чтобы демо всегда выглядело «живым».

TRUNCATE events, payments, rounds, members, circles, users RESTART IDENTITY CASCADE;

-- Срок первого взноса: ближайший pay_day начиная с даты старта (как в src/utils.js)
CREATE OR REPLACE FUNCTION pg_temp.first_due(s DATE, pd INT) RETURNS DATE AS $$
  SELECT (date_trunc('month', s)
          + (CASE WHEN EXTRACT(DAY FROM s) <= pd THEN 0 ELSE 1 END) * INTERVAL '1 month'
          + (pd - 1) * INTERVAL '1 day')::date
$$ LANGUAGE sql;

-- 6 пользователей
INSERT INTO users (id, name, phone, password_hash) VALUES
  (1, 'Еламан',  '+77010000001', '$2b$10$.0jFnTudXCQ13kpQXicrk.SrrlMdeey7nbW7pL7p2ATm/jInXltF.'),
  (2, 'Айгерим', '+77010000002', '$2b$10$.0jFnTudXCQ13kpQXicrk.SrrlMdeey7nbW7pL7p2ATm/jInXltF.'),
  (3, 'Данияр',  '+77010000003', '$2b$10$.0jFnTudXCQ13kpQXicrk.SrrlMdeey7nbW7pL7p2ATm/jInXltF.'),
  (4, 'Асель',   '+77010000004', '$2b$10$.0jFnTudXCQ13kpQXicrk.SrrlMdeey7nbW7pL7p2ATm/jInXltF.'),
  (5, 'Нурлан',  '+77010000005', '$2b$10$.0jFnTudXCQ13kpQXicrk.SrrlMdeey7nbW7pL7p2ATm/jInXltF.'),
  (6, 'Мадина',  '+77010000006', '$2b$10$.0jFnTudXCQ13kpQXicrk.SrrlMdeey7nbW7pL7p2ATm/jInXltF.');

-- 5 кругов: 2 активных, 2 в наборе, 1 завершённый
INSERT INTO circles (id, name, amount, max_members, pay_day, owner_id, invite_code, status, start_date) VALUES
  (1, 'Коллеги из отеля', 50000, 5, 10, 2, 'HOTEL5', 'active',    (CURRENT_DATE - INTERVAL '1 month')::date),
  (2, 'Семья',            30000, 6,  5, 1, 'FAMILY', 'forming',   NULL),
  (3, 'Друзья с универа', 20000, 3, 15, 3, 'UNI2026', 'completed', (CURRENT_DATE - INTERVAL '4 months')::date),
  (4, 'Соседи по дому',   25000, 4, 20, 4, 'HOME44', 'active',    (CURRENT_DATE - INTERVAL '2 months')::date),
  (5, 'Спортзал',         15000, 4,  1, 5, 'GYM777', 'forming',   NULL);

-- Участники (M:N), position = месяц выплаты
INSERT INTO members (circle_id, user_id, position) VALUES
  (1, 2, 1), (1, 1, 2), (1, 3, 3), (1, 4, 4), (1, 5, 5),
  (2, 1, 1), (2, 6, 2), (2, 4, 3),
  (3, 3, 1), (3, 1, 2), (3, 5, 3),
  (4, 4, 1), (4, 5, 2), (4, 6, 3), (4, 2, 4),
  (5, 5, 1), (5, 3, 2);

-- Раунды
INSERT INTO rounds (id, circle_id, number, recipient_id, due_date, closed_at)
SELECT v.id, v.circle_id, v.number, v.recipient_id,
       (pg_temp.first_due(c.start_date, c.pay_day) + (v.number - 1) * INTERVAL '1 month')::date,
       CASE WHEN v.closed THEN now() - (10 - v.id) * INTERVAL '1 day' END
FROM (VALUES
  (1, 1, 1, 2, TRUE),  (2, 1, 2, 1, FALSE),                       -- Коллеги: идёт 2-й раунд, получает Еламан
  (3, 3, 1, 3, TRUE),  (4, 3, 2, 1, TRUE),  (5, 3, 3, 5, TRUE),   -- Друзья: всё выплачено
  (6, 4, 1, 4, TRUE),  (7, 4, 2, 5, TRUE),  (8, 4, 3, 6, FALSE)   -- Соседи: идёт 3-й раунд, получает Мадина
) AS v(id, circle_id, number, recipient_id, closed)
JOIN circles c ON c.id = v.circle_id;

-- Взносы
INSERT INTO payments (round_id, payer_id, status, paid_at, confirmed_at) VALUES
  -- Коллеги, раунд 1 (получила Айгерим)
  (1, 1, 'confirmed', now() - INTERVAL '25 days', now() - INTERVAL '24 days'),
  (1, 3, 'confirmed', now() - INTERVAL '25 days', now() - INTERVAL '24 days'),
  (1, 4, 'confirmed', now() - INTERVAL '24 days', now() - INTERVAL '23 days'),
  (1, 5, 'confirmed', now() - INTERVAL '23 days', now() - INTERVAL '22 days'),
  -- Коллеги, раунд 2 (получает Еламан)
  (2, 2, 'confirmed', now() - INTERVAL '2 days',  now() - INTERVAL '1 day'),
  (2, 3, 'paid',      now() - INTERVAL '3 hours', NULL),
  (2, 4, 'pending',   NULL, NULL),
  (2, 5, 'pending',   NULL, NULL),
  -- Друзья с универа, раунды 1–3
  (3, 1, 'confirmed', now() - INTERVAL '100 days', now() - INTERVAL '99 days'),
  (3, 5, 'confirmed', now() - INTERVAL '100 days', now() - INTERVAL '99 days'),
  (4, 3, 'confirmed', now() - INTERVAL '70 days',  now() - INTERVAL '69 days'),
  (4, 5, 'confirmed', now() - INTERVAL '70 days',  now() - INTERVAL '69 days'),
  (5, 3, 'confirmed', now() - INTERVAL '40 days',  now() - INTERVAL '39 days'),
  (5, 1, 'confirmed', now() - INTERVAL '40 days',  now() - INTERVAL '39 days'),
  -- Соседи, раунды 1–2 закрыты
  (6, 5, 'confirmed', now() - INTERVAL '55 days', now() - INTERVAL '54 days'),
  (6, 6, 'confirmed', now() - INTERVAL '55 days', now() - INTERVAL '54 days'),
  (6, 2, 'confirmed', now() - INTERVAL '55 days', now() - INTERVAL '54 days'),
  (7, 4, 'confirmed', now() - INTERVAL '25 days', now() - INTERVAL '24 days'),
  (7, 6, 'confirmed', now() - INTERVAL '25 days', now() - INTERVAL '24 days'),
  (7, 2, 'confirmed', now() - INTERVAL '25 days', now() - INTERVAL '24 days'),
  -- Соседи, раунд 3 (получает Мадина)
  (8, 4, 'confirmed', now() - INTERVAL '1 day', now() - INTERVAL '12 hours'),
  (8, 5, 'paid',      now() - INTERVAL '5 hours', NULL),
  (8, 2, 'pending',   NULL, NULL);

-- Лента событий
INSERT INTO events (circle_id, user_id, type, text, created_at) VALUES
  (1, 2,    'created',   'Айгерим создал(а) круг «Коллеги из отеля»',       now() - INTERVAL '40 days'),
  (1, 1,    'joined',    'Еламан вступил(а) в круг',                        now() - INTERVAL '39 days'),
  (1, 2,    'started',   'Айгерим запустил(а) круг: 5 участников, 5 месяцев', now() - INTERVAL '30 days'),
  (1, 2,    'payout',    'Айгерим получил(а) 250 000 ₸ — раунд 1 закрыт',   now() - INTERVAL '22 days'),
  (1, NULL, 'round',     'Раунд 2: получает Еламан',                        now() - INTERVAL '22 days'),
  (1, 3,    'paid',      'Данияр перевёл(а) 50 000 ₸ → Еламан',             now() - INTERVAL '3 hours'),
  (2, 1,    'created',   'Еламан создал(а) круг «Семья»',                   now() - INTERVAL '5 days'),
  (2, 6,    'joined',    'Мадина вступил(а) в круг',                        now() - INTERVAL '4 days'),
  (3, NULL, 'completed', 'Круг завершён: все участники получили выплату',   now() - INTERVAL '39 days'),
  (4, 5,    'paid',      'Нурлан перевёл(а) 25 000 ₸ → Мадина',             now() - INTERVAL '5 hours'),
  (5, 5,    'created',   'Нурлан создал(а) круг «Спортзал»',                now() - INTERVAL '2 days');

-- Счётчики SERIAL после вставки с явными id
SELECT setval('users_id_seq',   (SELECT MAX(id) FROM users));
SELECT setval('circles_id_seq', (SELECT MAX(id) FROM circles));
SELECT setval('rounds_id_seq',  (SELECT MAX(id) FROM rounds));
