# ER-диаграмма Qazan

```mermaid
erDiagram
    USERS ||--o{ CIRCLES : "создаёт (owner_id)"
    USERS ||--o{ MEMBERS : "участвует"
    CIRCLES ||--o{ MEMBERS : "состоит из"
    CIRCLES ||--o{ ROUNDS : "делится на месяцы"
    USERS ||--o{ ROUNDS : "получает выплату (recipient_id)"
    ROUNDS ||--o{ PAYMENTS : "собирает взносы"
    USERS ||--o{ PAYMENTS : "платит (payer_id)"
    CIRCLES ||--o{ EVENTS : "лента"
    USERS |o--o{ EVENTS : "автор"

    USERS {
        int id PK
        varchar name
        varchar phone UK
        text password_hash
        timestamptz created_at
    }
    CIRCLES {
        int id PK
        varchar name
        int amount
        smallint max_members
        smallint pay_day
        int owner_id FK "RESTRICT"
        varchar invite_code UK
        varchar status
        date start_date
        timestamptz created_at
    }
    MEMBERS {
        int circle_id PK,FK "CASCADE"
        int user_id PK,FK "CASCADE"
        smallint position "UNIQUE(circle_id, position)"
        timestamptz joined_at
    }
    ROUNDS {
        int id PK
        int circle_id FK "CASCADE"
        smallint number "UNIQUE(circle_id, number)"
        int recipient_id FK "RESTRICT"
        date due_date
        timestamptz closed_at
    }
    PAYMENTS {
        int id PK
        int round_id FK "CASCADE"
        int payer_id FK "RESTRICT"
        varchar status
        timestamptz paid_at
        timestamptz confirmed_at
    }
    EVENTS {
        int id PK
        int circle_id FK "CASCADE"
        int user_id FK "SET NULL"
        varchar type
        text text
        timestamptz created_at
    }
```

## Связи

| Связь | Тип | Как реализована |
|---|---|---|
| users → circles | 1:N | `circles.owner_id` |
| users ↔ circles | M:N | таблица `members` (+ позиция в очереди) |
| circles → rounds | 1:N | `rounds.circle_id` |
| rounds → payments | 1:N | `payments.round_id` |
| users → payments / rounds | 1:N | `payer_id`, `recipient_id` |

## Почему 3НФ

- Все атрибуты атомарны, у каждой таблицы есть первичный ключ (1НФ).
- В `members` ключ составной `(circle_id, user_id)`, и `position` зависит от всего ключа (2НФ).
- Нет транзитивных зависимостей (3НФ): сумма взноса хранится только в `circles.amount`, а не в каждом платеже; срок и получатель — в `rounds`, а не в `payments`; имя пользователя — только в `users`.

## ON DELETE

| FK | Правило | Почему |
|---|---|---|
| members, rounds, events → circles | CASCADE | удалили круг — его данные не нужны |
| members → users | CASCADE | участие без пользователя бессмысленно |
| circles.owner_id, rounds.recipient_id, payments.payer_id → users | RESTRICT | нельзя потерять историю денег |
| payments → rounds | CASCADE | взносы принадлежат раунду |
| events.user_id → users | SET NULL | событие остаётся в ленте без автора |
