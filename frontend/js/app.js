// Qazan — фронтенд. Все данные приходят из API, без заглушек.
import { api, auth, ApiError } from './api.js';

const $app = document.getElementById('app');
const $tabbar = document.getElementById('tabbar');
const $toast = document.getElementById('toast');

// ---------- утилиты ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `${Number(n || 0).toLocaleString('ru-RU')} ₸`;
const day = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : '—');
const ago = (ts) => new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const initial = (name) => esc((name || '?')[0].toUpperCase());

const STATUS = { forming: 'Набор', active: 'Активен', completed: 'Завершён' };
const PAY_STATUS = { pending: 'Ожидается', paid: 'Отмечен перевод', confirmed: 'Получено' };

let toastTimer;
function toast(msg, type = 'ok') {
  $toast.textContent = msg;
  $toast.className = `toast show ${type === 'error' ? 'error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $toast.className = 'toast'; }, 3200);
}
function showError(e) {
  toast(e instanceof ApiError ? e.message : 'Что-то пошло не так', 'error');
  if (!(e instanceof ApiError)) console.error(e);
}
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

// Ошибки формы: общий текст + подсветка полей из details
function formErrors(form, e) {
  const box = form.querySelector('.form-error');
  form.querySelectorAll('.invalid').forEach((el) => el.classList.remove('invalid'));
  form.querySelectorAll('.field small').forEach((el) => el.remove());
  if (!e) { box?.classList.remove('show'); return; }
  box.textContent = e.message;
  box.classList.add('show');
  for (const d of e.details || []) {
    const input = form.elements[d.field];
    if (input && !input.classList.contains('invalid')) {
      input.classList.add('invalid');
      input.insertAdjacentHTML('afterend', `<small>${esc(d.message)}</small>`);
    }
  }
}
async function submitWith(form, fn) {
  const btn = form.querySelector('button[type=submit]');
  btn.disabled = true;
  formErrors(form, null);
  try { await fn(Object.fromEntries(new FormData(form))); } catch (e) {
    if (e instanceof ApiError && e.status !== 0) formErrors(form, e); else showError(e);
  } finally { btn.disabled = false; }
}

// ---------- роутер ----------
const routes = [
  [/^#\/login$/, viewAuth.bind(null, 'login'), { public: true }],
  [/^#\/register$/, viewAuth.bind(null, 'register'), { public: true }],
  [/^#\/$/, viewHome, { tab: 'home' }],
  [/^#\/circles\/new$/, viewCreate, { tab: 'new' }],
  [/^#\/join(?:\/(\w+))?$/, viewJoin, { tab: 'join' }],
  [/^#\/circles\/(\d+)$/, viewCircle, { tab: 'home' }],
  [/^#\/profile$/, viewProfile, { tab: 'profile' }],
];

async function render() {
  const hash = location.hash || '#/';
  const match = routes.find(([re]) => re.test(hash));
  if (!match) return go('#/');
  const [re, view, opts = {}] = match;
  if (!opts.public && !auth.token) return go('#/login');
  if (opts.public && auth.token) return go('#/');

  $tabbar.hidden = !!opts.public;
  $tabbar.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.tab === opts.tab));
  $app.scrollTop = 0;
  try {
    await view(...hash.match(re).slice(1));
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return;
    $app.innerHTML = `<a href="#/" class="back">← На главную</a><div class="empty">${esc(e.message || 'Ошибка загрузки')}</div>`;
    if (!(e instanceof ApiError)) console.error(e);
  }
}
window.addEventListener('hashchange', render);
window.addEventListener('qazan:logout', (e) => { toast(e.detail || 'Сессия истекла — войдите заново', 'error'); go('#/login'); });

// ---------- вход / регистрация ----------
function viewAuth(mode) {
  const reg = mode === 'register';
  $app.innerHTML = `
    <div style="padding-top:40px">
      <div class="logo">QAZAN</div>
      <h1 style="margin:10px 0 6px">${reg ? 'Создать аккаунт' : 'С возвращением'}</h1>
      <p class="muted" style="margin-bottom:26px">Чёрная касса с друзьями — прозрачно и без тетрадки.</p>
      <div class="tabs">
        <a href="#/login" class="${reg ? '' : 'active'}">Вход</a>
        <a href="#/register" class="${reg ? 'active' : ''}">Регистрация</a>
      </div>
      <form id="auth-form" novalidate>
        <div class="form-error"></div>
        ${reg ? '<label class="field"><span>Имя</span><input class="input" name="name" autocomplete="given-name" placeholder="Еламан"></label>' : ''}
        <label class="field"><span>Телефон</span><input class="input" name="phone" type="tel" autocomplete="tel" placeholder="8 701 000 00 01"></label>
        <label class="field"><span>Пароль</span><input class="input" name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" placeholder="${reg ? 'Минимум 6 символов' : '••••••'}"></label>
        <button class="btn block" type="submit">${reg ? 'Зарегистрироваться' : 'Войти'}</button>
      </form>
      ${reg ? '' : '<p class="dim" style="margin-top:16px;text-align:center">Демо: 87010000001 / qazan123</p>'}
    </div>`;
  const form = $app.querySelector('#auth-form');
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWith(form, async (data) => {
      const user = reg ? await api.register(data) : await api.login(data);
      toast(`Сәлем, ${user.name}!`);
      go('#/');
    });
  });
}

// ---------- главная ----------
const filterState = { status: '', q: '' };

async function viewHome() {
  $app.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
  const s = await api.summary();
  const user = auth.user;
  const np = s.next_payout;

  $app.innerHTML = `
    <div class="top">
      <div><div class="dim">Сәлем,</div><h1>${esc(user?.name)}</h1></div>
      <a href="#/profile" class="avatar">${initial(user?.name)}</a>
    </div>

    <div class="card hero">
      ${np ? `
        <div class="dim">Ваша выплата · ${esc(np.circle_name)}</div>
        <div class="big" style="margin:6px 0">${money(np.amount)}</div>
        <div class="muted">${day(np.date)} · месяц ${np.round}</div>`
      : `<div class="dim">Выплат пока не запланировано</div>
         <div class="muted" style="margin-top:6px">Создайте круг или вступите по коду друга</div>`}
    </div>
    <div class="grid2">
      <div class="stat"><span class="dim">Внесено</span><b>${money(s.totals.contributed)}</b></div>
      <div class="stat"><span class="dim">Получено</span><b>${money(s.totals.received)}</b></div>
    </div>

    ${s.to_pay.length ? `<h2>К оплате</h2>${s.to_pay.map(payCard).join('')}` : ''}
    ${s.to_confirm.length ? `<h2>Подтвердите получение</h2>${s.to_confirm.map(confirmCard).join('')}` : ''}

    <h2>Мои круги</h2>
    <div class="chips" id="chips">
      ${[['', 'Все'], ['active', 'Активные'], ['forming', 'Набор'], ['completed', 'Завершённые']]
        .map(([v, l]) => `<button class="chip ${filterState.status === v ? 'active' : ''}" data-status="${v}">${l}</button>`).join('')}
    </div>
    <input class="input" id="search" placeholder="Поиск по названию" value="${esc(filterState.q)}" style="margin-bottom:10px">
    <div id="circle-list">${circleList(s.circles)}</div>
    <div class="btn-row"><a class="btn" href="#/circles/new">＋ Создать круг</a><a class="btn ghost" href="#/join">Вступить по коду</a></div>`;

  bindPaymentButtons($app, viewHome);

  // Фильтры -> GET /api/circles?status=&q=
  const reload = async () => {
    try {
      $app.querySelector('#circle-list').innerHTML = circleList(await api.circles(filterState));
    } catch (e) { showError(e); }
  };
  $app.querySelector('#chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    filterState.status = chip.dataset.status;
    $app.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
    reload();
  });
  let t;
  $app.querySelector('#search').addEventListener('input', (e) => {
    filterState.q = e.target.value;
    clearTimeout(t);
    t = setTimeout(reload, 300);
  });
}

function circleList(list) {
  if (!list.length) return '<div class="empty">Кругов не найдено</div>';
  return list.map((c) => `
    <a class="card" href="#/circles/${c.id}" style="display:block">
      <div class="row">
        <b class="ellipsis">${esc(c.name)}</b>
        <span class="badge ${c.status === 'active' ? 'solid' : ''}">${STATUS[c.status]}</span>
      </div>
      <div class="row dim" style="margin-top:6px">
        <span>${money(c.amount)}/мес · ${c.members_count}/${c.status === 'forming' ? c.max_members : c.members_count} уч.</span>
        <span>${c.status === 'forming' ? 'ждёт старта' : `месяц ${c.current_round}/${c.total_rounds}`}</span>
      </div>
      ${c.status === 'active' ? `<div class="progress"><i style="width:${(c.current_round / c.total_rounds) * 100}%"></i></div>
        <div class="dim">Ваша очередь: ${c.my_position}-й · ${day(c.my_payout_date)}${c.my_payment_status === 'pending' ? ' · <b style="color:var(--text)">нужно оплатить</b>' : ''}</div>` : ''}
    </a>`).join('');
}

function payCard(p) {
  return `
    <div class="card list-item">
      <div class="avatar">${initial(p.recipient_name)}</div>
      <div class="grow">
        <div class="ellipsis"><b>${money(p.amount)}</b> → ${esc(p.recipient_name)}</div>
        <div class="dim ellipsis">${esc(p.circle_name)} · до ${day(p.due_date)}</div>
        ${p.overdue ? '<span class="badge warn" style="margin-top:4px">Просрочено</span>' : ''}
      </div>
      <button class="btn small" data-pay="${p.id}" data-status="paid">Перевёл</button>
    </div>`;
}

function confirmCard(p) {
  return `
    <div class="card list-item">
      <div class="avatar">${initial(p.payer_name)}</div>
      <div class="grow">
        <div class="ellipsis"><b>${money(p.amount)}</b> от ${esc(p.payer_name)}</div>
        <div class="dim ellipsis">${esc(p.circle_name)} · ${p.status === 'paid' ? 'отметил(а) перевод' : 'ещё не переводил(а)'}</div>
      </div>
      <button class="btn small ${p.status === 'paid' ? '' : 'ghost'}" data-pay="${p.id}" data-status="confirmed">Получил</button>
    </div>`;
}

function bindPaymentButtons(root, refresh) {
  root.querySelectorAll('[data-pay]').forEach((btn) => btn.addEventListener('click', async (e) => {
    e.preventDefault();
    btn.disabled = true;
    try {
      await api.setPaymentStatus(btn.dataset.pay, btn.dataset.status);
      toast(btn.dataset.status === 'paid' ? 'Перевод отмечен — ждём подтверждения' : 'Получение подтверждено');
      await refresh();
    } catch (err) { showError(err); btn.disabled = false; }
  }));
}

// ---------- круг ----------
async function viewCircle(id) {
  const [c, events] = await Promise.all([api.circle(id), api.events(id)]);
  const me = auth.user?.id;
  const refresh = () => viewCircle(id);
  const pct = c.total_rounds ? (c.status === 'completed' ? 100 : ((c.current_round - 1) / c.total_rounds) * 100) : 0;

  $app.innerHTML = `
    <a href="#/" class="back">← Мои круги</a>
    <div class="top" style="margin-bottom:12px">
      <h1 class="ellipsis">${esc(c.name)}</h1>
      <span class="badge ${c.status === 'active' ? 'solid' : ''}">${STATUS[c.status]}</span>
    </div>

    <div class="card hero">
      <div class="dim">Банк месяца · ${money(c.amount)} × ${c.status === 'forming' ? c.max_members : c.members_count}</div>
      <div class="big" style="margin:6px 0">${money(c.pot)}</div>
      ${c.status === 'active' ? `
        <div class="muted">Месяц ${c.current_round} из ${c.total_rounds} · получает <b>${esc(c.current_recipient?.name)}</b></div>
        <div class="progress"><i style="width:${pct}%"></i></div>
        <div class="dim">Взносов подтверждено: ${c.round_progress.confirmed}/${c.round_progress.total} · срок ${day(c.due_date)}</div>`
      : c.status === 'completed' ? '<div class="muted">Все участники получили выплату</div>'
      : `<div class="muted">Участников ${c.members_count} из ${c.max_members} · взнос до ${c.pay_day} числа</div>`}
    </div>

    ${c.status === 'forming' ? `
      <h2>Код приглашения</h2>
      <div class="card">
        <div class="code-box">${esc(c.invite_code)}</div>
        <button class="btn ghost block" style="margin-top:10px" id="copy">Скопировать приглашение</button>
      </div>` : ''}

    ${c.payments.length ? `<h2>Взносы месяца ${c.current_round}</h2>
      ${c.payments.map((p) => `
        <div class="card list-item">
          <div class="avatar ${p.status === 'confirmed' ? 'done' : ''}">${p.status === 'confirmed' ? '✓' : initial(p.payer_name)}</div>
          <div class="grow">
            <div class="ellipsis">${esc(p.payer_name)}${p.payer_id === me ? ' (вы)' : ''}</div>
            <div class="dim">${PAY_STATUS[p.status]}${p.overdue ? ' · просрочено' : ''}</div>
          </div>
          ${p.payer_id === me && p.status === 'pending' ? `<button class="btn small" data-pay="${p.id}" data-status="paid">Перевёл</button>` : ''}
          ${p.recipient_id === me && p.status !== 'confirmed' ? `<button class="btn small ${p.status === 'paid' ? '' : 'ghost'}" data-pay="${p.id}" data-status="confirmed">Получил</button>` : ''}
        </div>`).join('')}` : ''}

    <h2>Очередь выплат</h2>
    <div class="card">
      ${c.members.map((m, i) => `
        <div class="list-item" style="${i ? 'margin-top:12px' : ''}">
          <div class="avatar ${m.received ? 'done' : ''}">${m.received ? '✓' : m.position}</div>
          <div class="grow">
            <div class="ellipsis">${esc(m.name)}${m.id === me ? ' (вы)' : ''}${m.is_owner ? ' <span class="badge">создатель</span>' : ''}</div>
            <div class="dim">${m.payout_date ? day(m.payout_date) : `${m.position}-й месяц`}${m.received ? ' · получил(а)' : ''}</div>
          </div>
          ${c.status === 'forming' && c.is_owner ? `
            <button class="icon-btn" data-move="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Выше">↑</button>
            <button class="icon-btn" data-move="${i}" data-dir="1" ${i === c.members.length - 1 ? 'disabled' : ''} aria-label="Ниже">↓</button>
            ${m.is_owner ? '' : `<button class="icon-btn" data-kick="${m.id}" aria-label="Удалить">✕</button>`}` : ''}
        </div>`).join('')}
    </div>

    ${c.status === 'forming' ? (c.is_owner ? `
      <div class="btn-row">
        <button class="btn ghost" id="shuffle">Жеребьёвка</button>
        <button class="btn" id="start" ${c.members_count < 2 ? 'disabled' : ''}>Запустить</button>
      </div>
      <button class="btn danger block" id="delete" style="margin-top:8px">Удалить круг</button>`
      : '<button class="btn danger block" id="leave" style="margin-top:12px">Выйти из круга</button>') : ''}
    ${c.status === 'completed' && c.is_owner ? '<button class="btn danger block" id="delete" style="margin-top:12px">Удалить круг</button>' : ''}

    <h2>События</h2>
    <ul class="card feed">${events.map((e) => `<li>${esc(e.text)}<div class="dim">${ago(e.created_at)}</div></li>`).join('') || '<li class="dim">Пока пусто</li>'}</ul>`;

  bindPaymentButtons($app, refresh);
  const on = (sel, fn) => $app.querySelector(sel)?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try { await fn(btn); } catch (err) { showError(err); btn.disabled = false; }
  });

  on('#copy', async () => {
    const text = `Вступай в мой круг «${c.name}» в Qazan: ${money(c.amount)} в месяц. Код: ${c.invite_code}`;
    await navigator.clipboard?.writeText(text).catch(() => {});
    toast('Приглашение скопировано');
    $app.querySelector('#copy').disabled = false;
  });
  on('#shuffle', async () => { await api.shuffle(id); toast('Очередь перемешана'); refresh(); });
  on('#start', async () => {
    if (!confirm(`Запустить круг? Участников: ${c.members_count}. После старта состав менять нельзя.`)) { $app.querySelector('#start').disabled = false; return; }
    await api.start(id); toast('Круг запущен!'); refresh();
  });
  on('#delete', async () => {
    if (!confirm('Удалить круг навсегда?')) { $app.querySelector('#delete').disabled = false; return; }
    await api.deleteCircle(id); toast('Круг удалён'); go('#/');
  });
  on('#leave', async () => {
    if (!confirm('Выйти из круга?')) { $app.querySelector('#leave').disabled = false; return; }
    await api.removeMember(id, me); toast('Вы вышли из круга'); go('#/');
  });
  $app.querySelectorAll('[data-move]').forEach((b) => on(`[data-move="${b.dataset.move}"][data-dir="${b.dataset.dir}"]`, async () => {
    const ids = c.members.map((m) => m.id);
    const i = Number(b.dataset.move);
    const j = i + Number(b.dataset.dir);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await api.setOrder(id, ids);
    refresh();
  }));
  $app.querySelectorAll('[data-kick]').forEach((b) => on(`[data-kick="${b.dataset.kick}"]`, async () => {
    await api.removeMember(id, b.dataset.kick); toast('Участник удалён'); refresh();
  }));
}

// ---------- создание ----------
function viewCreate() {
  $app.innerHTML = `
    <a href="#/" class="back">← Назад</a>
    <h1 style="margin-bottom:6px">Новый круг</h1>
    <p class="muted" style="margin-bottom:22px">Каждый месяц все вносят одинаковую сумму, один участник забирает весь банк.</p>
    <form id="create-form" novalidate>
      <div class="form-error"></div>
      <label class="field"><span>Название</span><input class="input" name="name" placeholder="Коллеги, семья, друзья…"></label>
      <label class="field"><span>Взнос в месяц, ₸</span><input class="input" name="amount" type="number" inputmode="numeric" min="1000" step="1000" placeholder="50000"></label>
      <label class="field"><span>Участников</span><input class="input" name="max_members" type="number" inputmode="numeric" min="2" max="24" value="5"></label>
      <label class="field"><span>День взноса (1–28)</span><input class="input" name="pay_day" type="number" inputmode="numeric" min="1" max="28" value="10"></label>
      <div class="card" style="margin-bottom:16px"><span class="dim">Каждый получит</span><div class="big" id="pot-preview" style="font-size:26px">0 ₸</div></div>
      <button class="btn block" type="submit">Создать круг</button>
    </form>`;
  const form = $app.querySelector('#create-form');
  const pot = () => {
    $app.querySelector('#pot-preview').textContent = money((+form.amount.value || 0) * (+form.max_members.value || 0));
  };
  form.addEventListener('input', pot);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWith(form, async (data) => {
      const c = await api.createCircle(data);
      toast('Круг создан — отправьте код друзьям');
      go(`#/circles/${c.id}`);
    });
  });
}

// ---------- вступление ----------
function viewJoin(prefill = '') {
  $app.innerHTML = `
    <a href="#/" class="back">← Назад</a>
    <h1 style="margin-bottom:6px">Вступить в круг</h1>
    <p class="muted" style="margin-bottom:22px">Введите код, который прислал создатель круга.</p>
    <form id="join-form" novalidate>
      <div class="form-error"></div>
      <label class="field"><span>Код приглашения</span>
        <input class="input" name="invite_code" value="${esc(prefill)}" placeholder="HOTEL5" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:.2em">
      </label>
      <button class="btn block ghost" type="submit">Найти круг</button>
    </form>
    <div id="preview"></div>`;
  const form = $app.querySelector('#join-form');
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWith(form, async ({ invite_code }) => {
      const code = invite_code.trim().toUpperCase();
      if (!code) throw new ApiError(400, 'Введите код приглашения');
      const p = await api.preview(code);
      const box = $app.querySelector('#preview');
      box.innerHTML = `
        <div class="card" style="margin-top:16px">
          <div class="row"><b>${esc(p.name)}</b><span class="badge">${STATUS[p.status]}</span></div>
          <div class="dim" style="margin-top:4px">Создатель: ${esc(p.owner_name)}</div>
          <div class="grid2">
            <div class="stat"><span class="dim">Взнос</span><b>${money(p.amount)}</b></div>
            <div class="stat"><span class="dim">Банк</span><b>${money(p.pot)}</b></div>
          </div>
          <div class="dim" style="margin-top:10px">Участников ${p.members_count} из ${p.max_members} · взнос до ${p.pay_day} числа</div>
          <button class="btn block" id="do-join" style="margin-top:12px" ${p.status !== 'forming' ? 'disabled' : ''}>
            ${p.status === 'forming' ? 'Вступить' : 'Набор закрыт'}
          </button>
        </div>`;
      box.querySelector('#do-join').addEventListener('click', async (e) => {
        e.target.disabled = true;
        try {
          const c = await api.join(code);
          toast(`Вы в круге «${c.name}»`);
          go(`#/circles/${c.id}`);
        } catch (err) { showError(err); e.target.disabled = false; }
      });
    });
  });
  if (prefill) form.requestSubmit();
}

// ---------- профиль ----------
async function viewProfile() {
  const me = await api.me();
  auth.setUser(me);
  $app.innerHTML = `
    <h1 style="margin-bottom:20px">Профиль</h1>
    <div class="card list-item" style="margin-bottom:20px">
      <div class="avatar" style="width:52px;height:52px;font-size:20px">${initial(me.name)}</div>
      <div class="grow"><b>${esc(me.name)}</b><div class="dim">${esc(me.phone)}</div></div>
    </div>
    <form id="profile-form" novalidate>
      <div class="form-error"></div>
      <label class="field"><span>Имя</span><input class="input" name="name" value="${esc(me.name)}"></label>
      <button class="btn ghost block" type="submit">Сохранить</button>
    </form>
    <button class="btn danger block" id="logout" style="margin-top:28px">Выйти из аккаунта</button>
    <p class="dim" style="text-align:center;margin-top:24px">Qazan · учёт чёрной кассы. Деньги переводите сами — приложение фиксирует взносы.</p>`;
  const form = $app.querySelector('#profile-form');
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWith(form, async (data) => {
      auth.setUser(await api.updateMe(data));
      toast('Сохранено');
      viewProfile();
    });
  });
  $app.querySelector('#logout').addEventListener('click', () => { auth.clear(); go('#/login'); });
}

render();
