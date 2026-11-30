# Qazan — цифровая «чёрная касса»

**Идея.** В Казахстане «чёрная касса» — привычный способ копить: группа знакомых каждый месяц скидывается одинаковой суммой, и один участник забирает весь банк. Обычно это ведётся в тетрадке или в WhatsApp, и легко запутаться, кто заплатил, а кто нет. Qazan делает это прозрачно: закрытые круги по приглашению, очередь выплат, учёт взносов и напоминание, кто должен.
В MVP деньги через приложение не идут — участники переводят сами (Kaspi и т.п.), а Qazan фиксирует: плательщик жмёт «Перевёл», получатель — «Получил».

## Стек

| Часть | Технологии |
|---|---|
| Backend | Node.js 20+, Express 5, PostgreSQL 16, Drizzle ORM, bcryptjs, JWT, Zod |
| Frontend | HTML, CSS, JavaScript (ES-модули, fetch), без сборки |
| База | PostgreSQL: встроенный (PGlite) или внешний через Docker Compose |

```
qazan/
├── backend/
│   ├── src/
│   │   ├── schema.js        # Drizzle-схема таблиц
│   │   ├── db.js            # подключение к PostgreSQL
│   │   ├── app.js           # Express, CORS, маршруты
│   │   ├── validation.js    # проверка входных данных (Zod)
│   │   ├── middleware/      # auth (JWT), обработка ошибок
│   │   ├── routes/          # auth, circles, payments
│   │   └── services/        # бизнес-логика
│   ├── sql/schema.sql       # схема БД (SQL)
│   ├── sql/seed.sql         # тестовые данные
│   ├── test/api.test.js     # автотесты API
│   └── .env.example
├── frontend/                # index.html, css/, js/
├── docs/er-diagram.md       # ER-диаграмма, 3НФ, ON DELETE
├── docs/er-diagram.png
└── docker-compose.yml
```

## Установка и запуск

Нужен только **Node.js 20+**. База PostgreSQL встроенная (PGlite): ставить ничего не нужно, данные хранятся в `backend/pgdata`. Таблицы и тестовые данные создаются сами при первом запуске.

```bash
cd backend
npm install
npm run dev
```
Откройте **http://localhost:3000**: бэкенд сам раздаёт фронтенд. API доступен по адресу `http://localhost:3000/api`.

**Демо-вход:** телефон `87010000001`, пароль `qazan123` (Еламан). Другие пользователи: `87010000002` … `87010000006`, пароль тот же.

| Команда (в `backend`) | Что делает |
|---|---|
| `npm run dev` | запуск с автоперезапуском |
| `npm run db:reset` | пересоздать таблицы и тестовые данные |
| `npm test` | автотесты API (пересоздают базу) |

**Внешний PostgreSQL (по желанию).** `docker compose up -d` (или свой PostgreSQL), затем `copy .env.example .env` и раскомментируйте `DATABASE_URL`. Код и SQL-файлы одинаковые для обоих вариантов.

## База данных

6 таблиц в 3НФ: `users`, `circles`, `members` (M:N пользователи ↔ круги), `rounds`, `payments`, `events`.
Связи 1:N: users → circles, circles → rounds, rounds → payments, circles → events.

![ER-диаграмма](docs/er-diagram.png)

Подробно про ключи, нормализацию и `ON DELETE` — в [docs/er-diagram.md](docs/er-diagram.md).

## API

Базовый адрес: `http://localhost:3000/api`. Ответы в JSON, ошибки — `{ "error": "текст", "details": [...] }`.
🔒 — нужен заголовок `Authorization: Bearer <token>`, без него ответ **401**.

### Авторизация
| Метод | Путь | Описание | Коды |
|---|---|---|---|
| POST | `/auth/register` | `{name, phone, password}` → `{token, user}` | 201, 400, 409 |
| POST | `/auth/login` | `{phone, password}` → `{token, user}` | 200, 400, 401 |
| GET 🔒 | `/me` | текущий пользователь | 200, 401 |
| PATCH 🔒 | `/me` | изменить имя `{name}` | 200, 400 |
| GET 🔒 | `/me/summary` | главный экран: к оплате, к подтверждению, ближайшая выплата, итоги | 200 |

### Круги (CRUD)
| Метод | Путь | Описание | Коды |
|---|---|---|---|
| GET 🔒 | `/circles?status=&q=&min_amount=&max_amount=` | мои круги (JOIN с создателем), фильтры и поиск | 200, 400 |
| POST 🔒 | `/circles` | создать `{name, amount, max_members, pay_day}` | 201, 400 |
| GET 🔒 | `/circles/:id` | круг: участники, очередь, взносы месяца | 200, 403, 404 |
| PATCH 🔒 | `/circles/:id` | изменить (создатель, до старта) | 200, 400, 403, 409 |
| DELETE 🔒 | `/circles/:id` | удалить (создатель, не во время выплат) | 200, 403, 404, 409 |
| GET 🔒 | `/circles/preview/:code` | круг по коду приглашения | 200, 404 |
| POST 🔒 | `/circles/join` | вступить `{invite_code}` | 201, 404, 409 |
| POST 🔒 | `/circles/:id/start` | запустить круг | 200, 403, 409 |

### Участники
| Метод | Путь | Описание | Коды |
|---|---|---|---|
| GET 🔒 | `/circles/:id/members` | участники (JOIN members + users) | 200, 403 |
| PUT 🔒 | `/circles/:id/order` | очередь выплат `{user_ids: [...]}` | 200, 400, 409 |
| POST 🔒 | `/circles/:id/shuffle` | жеребьёвка очереди | 200, 409 |
| DELETE 🔒 | `/circles/:id/members/:userId` | выйти / удалить участника | 200, 403, 404, 409 |
| GET 🔒 | `/circles/:id/events` | лента событий | 200 |

### Взносы
| Метод | Путь | Описание | Коды |
|---|---|---|---|
| GET 🔒 | `/payments?status=pending&role=payer&circle_id=1` | взносы (JOIN payments, rounds, circles, users), фильтры | 200, 400, 403 |
| GET 🔒 | `/payments/:id` | один взнос | 200, 404 |
| PATCH 🔒 | `/payments/:id` | `{status: "paid"}` — плательщик, `{status: "confirmed"}` — получатель | 200, 400, 403, 409 |

Когда все взносы месяца подтверждены, раунд закрывается сам и начинается следующий. После последнего круг получает статус `completed`.

## Безопасность
- Пароли хранятся только как bcrypt-хеш.
- JWT подписывается секретом из `.env`, срок действия задаётся в `JWT_EXPIRES_IN`.
- Все входные данные проверяются (Zod), ошибки БД превращаются в понятные 400/409, сервер не падает.
- `.env`, `node_modules`, `pgdata` в `.gitignore`.
