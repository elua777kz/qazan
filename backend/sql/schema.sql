-- Qazan — схема базы данных (PostgreSQL), 3НФ
-- Запуск: npm run db:reset   (или: psql -d qazan -f sql/schema.sql)

DROP TABLE IF EXISTS events, payments, rounds, members, circles, users CASCADE;

-- Пользователи
CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(60)  NOT NULL,
  phone         VARCHAR(16)  NOT NULL UNIQUE,          -- +7XXXXXXXXXX
  password_hash TEXT         NOT NULL,                 -- bcrypt
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Круг («чёрная касса»). users 1:N circles (создатель)
CREATE TABLE circles (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(60) NOT NULL,
  amount      INTEGER     NOT NULL CHECK (amount BETWEEN 1000 AND 10000000),  -- взнос в месяц, ₸
  max_members SMALLINT    NOT NULL CHECK (max_members BETWEEN 2 AND 24),
  pay_day     SMALLINT    NOT NULL DEFAULT 10 CHECK (pay_day BETWEEN 1 AND 28),
  owner_id    INTEGER     NOT NULL REFERENCES users(id) ON DELETE RESTRICT,   -- нельзя удалить создателя, пока есть его круги
  invite_code VARCHAR(8)  NOT NULL UNIQUE,
  status      VARCHAR(10) NOT NULL DEFAULT 'forming' CHECK (status IN ('forming', 'active', 'completed')),
  start_date  DATE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Участники: связь M:N users <-> circles. position = месяц, в который участник получает выплату
CREATE TABLE members (
  circle_id INTEGER  NOT NULL REFERENCES circles(id) ON DELETE CASCADE,  -- удалили круг -> участие исчезает
  user_id   INTEGER  NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
  position  SMALLINT NOT NULL CHECK (position > 0),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (circle_id, user_id),
  UNIQUE (circle_id, position)
);

-- Раунды (месяцы) круга. circles 1:N rounds
CREATE TABLE rounds (
  id           SERIAL PRIMARY KEY,
  circle_id    INTEGER  NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  number       SMALLINT NOT NULL CHECK (number > 0),
  recipient_id INTEGER  NOT NULL REFERENCES users(id) ON DELETE RESTRICT,   -- история выплат не теряется
  due_date     DATE     NOT NULL,
  closed_at    TIMESTAMPTZ,                                                 -- NULL = раунд идёт
  UNIQUE (circle_id, number)
);

-- Взносы. rounds 1:N payments. Сумма берётся из circles.amount (не дублируем)
CREATE TABLE payments (
  id           SERIAL PRIMARY KEY,
  round_id     INTEGER     NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  payer_id     INTEGER     NOT NULL REFERENCES users(id)  ON DELETE RESTRICT,
  status       VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'confirmed')),
  paid_at      TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  UNIQUE (round_id, payer_id)
);

-- Лента событий круга. circles 1:N events
CREATE TABLE events (
  id         SERIAL PRIMARY KEY,
  circle_id  INTEGER     NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  user_id    INTEGER     REFERENCES users(id) ON DELETE SET NULL,          -- событие остаётся, даже если автор удалён
  type       VARCHAR(20) NOT NULL,
  text       TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_circles_owner   ON circles(owner_id);
CREATE INDEX idx_members_user    ON members(user_id);
CREATE INDEX idx_rounds_recipient ON rounds(recipient_id);
CREATE INDEX idx_payments_payer  ON payments(payer_id, status);
CREATE INDEX idx_events_circle   ON events(circle_id, id DESC);
