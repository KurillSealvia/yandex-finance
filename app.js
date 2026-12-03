/* Финансы подработки — PWA. Данные хранятся локально в браузере. */
(() => {
  'use strict';

  const STORAGE_KEY = 'yandex-finance-v2';
  const THEME_KEY = 'yandex-finance-theme';
  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const SERVICES = ['Яндекс Еда', 'Яндекс Доставка', 'Оба', 'Другое'];
  const SHIFT_COLORS = [
    { name: 'Жёлтый', value: '#FFCC00' },
    { name: 'Белый', value: '#F2F5FA' },
    { name: 'Чёрный', value: '#23262E' },
    { name: 'Красный', value: '#E5484D' },
    { name: 'Синий', value: '#3B82F6' },
    { name: 'Зелёный', value: '#22A06B' },
    { name: 'Серый', value: '#9AA5B8' }
  ];
  const METHODS = ['Карта', 'Счёт', 'Наличные', 'Другое'];
  const TYPES = ['Выплата', 'Возврат', 'Удержание'];
  const STATUSES = ['Получено', 'Ожидается'];

  const NF0 = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });
  const NF2 = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const NF1 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
  const NF2N = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clean = (v) => String(v ?? '').trim();
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const pad2 = (n) => String(n).padStart(2, '0');

  function num(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (v == null || v === '') return 0;
    const s = String(v).replace(/\s|\u00a0/g, '').replace(',', '.').replace(/[^\d.\-]/g, '');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  function fmtMoney(n, dec = 0) {
    return (dec === 2 ? NF2 : NF0).format(Number(n) || 0);
  }
  function fmtNum(n, dec = 1) {
    if (dec === 2) return NF2N.format(Number(n) || 0);
    if (dec === 0) return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(Number(n) || 0);
    return NF1.format(Number(n) || 0);
  }
  function fmtHours(n) {
    return NF2N.format(Number(n) || 0);
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  function parseISO(iso) {
    if (!iso) return new Date(NaN);
    const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }
  function fmtDate(iso) {
    if (!iso) return '—';
    const d = parseISO(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function fmtDateShort(iso) {
    if (!iso) return '—';
    const d = parseISO(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
  }
  function weekday(iso) {
    const d = parseISO(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ru-RU', { weekday: 'short' });
  }
  function monthKey(iso) { return iso ? String(iso).slice(0, 7) : ''; }
  function monthLabel(key) {
    const [y, m] = String(key).split('-').map(Number);
    return `${MONTHS[(m || 1) - 1]} ${y}`;
  }
  function currentYear() { return new Date().getFullYear(); }

  function timeToSeconds(t) {
    const m = String(t || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (!m) return 0;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0);
  }
  function hoursBetween(start, end) {
    if (!start || !end) return 0;
    let a = timeToSeconds(start);
    let b = timeToSeconds(end);
    if (b < a) b += 86400;
    return round2((b - a) / 3600);
  }
  /* Время для показа: без секунд. */
  function hm(t) {
    return String(t || '').slice(0, 5);
  }

  function calcShift(s, settings = state.settings) {
    const hours = hoursBetween(s.start, s.end);
    const accrued = round2(num(s.remuneration) + num(s.bonuses) + num(s.tips) + num(s.corrections));
    const tax = s.taxOverride != null ? round2(Math.abs(num(s.taxOverride))) : round2(accrued * num(settings.taxRate));
    const fuel = round2(num(s.km) * num(settings.fuelConsumption) / 100 * num(settings.fuelPrice));
    const other = round2(num(s.otherExpenses));
    const net = round2(accrued - tax - fuel - other);
    return {
      hours, accrued, tax, fuel, other, net,
      perHour: hours > 0 ? net / hours : 0,
      perKm: num(s.km) > 0 ? net / num(s.km) : 0,
      perOrder: num(s.orders) > 0 ? net / num(s.orders) : 0
    };
  }

  function shiftTotals(shifts) {
    const t = { count: shifts.length, hours: 0, orders: 0, km: 0, accrued: 0, bonuses: 0, tips: 0, corrections: 0, tax: 0, fuel: 0, other: 0, net: 0 };
    for (const s of shifts) {
      const c = calcShift(s);
      t.hours += c.hours;
      t.orders += num(s.orders);
      t.km += num(s.km);
      t.accrued += c.accrued;
      t.bonuses += num(s.bonuses);
      t.tips += num(s.tips);
      t.corrections += num(s.corrections);
      t.tax += c.tax;
      t.fuel += c.fuel;
      t.other += c.other;
      t.net += c.net;
    }
    t.hours = round2(t.hours);
    t.km = round2(t.km);
    t.accrued = round2(t.accrued);
    t.bonuses = round2(t.bonuses);
    t.tips = round2(t.tips);
    t.corrections = round2(t.corrections);
    t.tax = round2(t.tax);
    t.fuel = round2(t.fuel);
    t.other = round2(t.other);
    t.net = round2(t.net);
    t.expenses = round2(t.fuel + t.other);
    t.perHour = t.hours > 0 ? t.net / t.hours : 0;
    t.perKm = t.km > 0 ? t.net / t.km : 0;
    t.perOrder = t.orders > 0 ? t.net / t.orders : 0;
    t.avgShift = t.count > 0 ? t.net / t.count : 0;
    return t;
  }

  function defaultState() {
    return {
      version: 2,
      settings: {
        taxRate: 0.06,
        fuelConsumption: 8,
        fuelPrice: 67.7,
        goalHour: 700,
        goalMonth: 40000,
        goalKm: 1000,
        shiftButtonIcon: 'arrow',
        shiftButtonColor: '#FFCC00',
        year: currentYear()
      },
      shifts: [],
      orders: [],
      payouts: [],
      timer: null
    };
  }

  function normalizeTimer(raw) {
    if (!raw || !raw.startedAt) return null;
    const ms = Date.parse(raw.startedAt);
    if (!Number.isFinite(ms)) return null;
    return { startedAt: new Date(ms).toISOString(), service: raw.service || 'Яндекс Еда' };
  }

  function normalizeState(raw) {
    const d = defaultState();
    if (!raw || typeof raw !== 'object') return d;
    return {
      version: 2,
      settings: { ...d.settings, ...(raw.settings || {}) },
      shifts: Array.isArray(raw.shifts) ? raw.shifts : [],
      orders: Array.isArray(raw.orders) ? raw.orders : [],
      payouts: Array.isArray(raw.payouts) ? raw.payouts : [],
      timer: normalizeTimer(raw.timer)
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? normalizeState(JSON.parse(raw)) : defaultState();
    } catch (e) {
      console.warn('load state failed', e);
      return defaultState();
    }
  }

  let state = loadState();
  let charts = {};
  let currentView = 'dashboard';
  let installPrompt = null;
  let tickHandle = null;
  const shiftFilter = { year: 'all', month: 'all', service: 'all', query: '' };
  const orderFilter = { year: 'all', month: 'all', service: 'all', query: '' };
  shiftFilter.year = String(state.settings.year || currentYear());
  orderFilter.year = shiftFilter.year;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      toast('Не удалось сохранить: хранилище браузера заполнено', 'error');
      console.error(e);
    }
  }

  function toast(message, type = 'ok') {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.className = 'toast show ' + type;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.className = 'toast ' + type; }, 2600);
  }

  function destroyCharts() {
    Object.values(charts).forEach((c) => { try { c.destroy(); } catch (e) {} });
    charts = {};
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  /* ---------------- тема ---------------- */

  function themePref() {
    try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) { return 'auto'; }
  }
  function isDarkTheme() {
    const p = themePref();
    return p === 'dark' || (p === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme() {
    const dark = isDarkTheme();
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#0b1220' : '#0f1b33';
  }
  function setThemePref(p) {
    try { localStorage.setItem(THEME_KEY, p); } catch (e) {}
    applyTheme();
    render();
  }

  /* ---------------- таймер смены ---------------- */

  const BASE_TITLE = 'Финансы подработки — смены и выплаты';

  function fmtDuration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }
  function dateToISO(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  function dateToHM(d) {
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }
  function timerElapsed() {
    return state.timer ? Date.now() - Date.parse(state.timer.startedAt) : 0;
  }

  function tickTimer() {
    if (!state.timer) return;
    const text = fmtDuration(timerElapsed());
    const clock = document.getElementById('timer-clock');
    if (clock) clock.textContent = text;
    const top = document.getElementById('top-timer');
    if (top) top.textContent = text;
    document.title = `${text} · Смена идёт`;
  }
  function startTick() {
    stopTick();
    if (!state.timer) {
      document.title = BASE_TITLE;
      return;
    }
    tickTimer();
    tickHandle = setInterval(tickTimer, 1000);
  }
  function stopTick() {
    if (tickHandle) clearInterval(tickHandle);
    tickHandle = null;
  }

  function shiftIconMode() {
    return state.settings.shiftButtonIcon === 'car' ? 'car' : 'arrow';
  }
  function shiftIconColor() {
    const c = String(state.settings.shiftButtonColor || '#FFCC00');
    return /^#[0-9a-f]{6}$/i.test(c) ? c : '#FFCC00';
  }
  function shiftButtonIconHTML() {
    if (shiftIconMode() === 'car') {
      return `<svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M10 3h12c1.5 0 2.7 1 3 2.4l1.3 7.2v11.6c0 1.1-.9 2-2 2h-2c-1.1 0-2-.9-2-2v-1h-6.6v1c0 1.1-.9 2-2 2H8.7c-1.1 0-2-.9-2-2V12.6l1.3-7.2C8.3 4 9.5 3 11 3Z" fill="${shiftIconColor()}" stroke="rgba(15,27,51,.55)" stroke-width="1.1" stroke-linejoin="round"/>
        <rect x="5.3" y="11.4" width="2.1" height="5.2" rx="1" fill="#23262E"/>
        <rect x="24.6" y="11.4" width="2.1" height="5.2" rx="1" fill="#23262E"/>
        <rect x="5.3" y="20.4" width="2.1" height="5.2" rx="1" fill="#23262E"/>
        <rect x="24.6" y="20.4" width="2.1" height="5.2" rx="1" fill="#23262E"/>
        <path d="M9.6 8.2h12.8l1.1 5.6H8.5l1.1-5.6Z" fill="rgba(15,27,51,.48)"/>
        <path d="M9.2 20.2h13.6l.9 5H8.3l.9-5Z" fill="rgba(15,27,51,.26)"/>
        <rect x="11" y="4.3" width="3" height="1.5" rx=".7" fill="#fff6c9"/>
        <rect x="18" y="4.3" width="3" height="1.5" rx=".7" fill="#fff6c9"/>
        <rect x="11.4" y="26.3" width="3" height="1.4" rx=".7" fill="#b3262b"/>
        <rect x="17.6" y="26.3" width="3" height="1.4" rx=".7" fill="#b3262b"/>
      </svg>`;
    }
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M12 6l6 6-6 6"/></svg>`;
  }

  function shiftDockHTML() {
    const t = state.timer;
    if (!t) {
      return `<div class="dock-info">
          <div class="dock-title">Начать смену</div>
          <div class="dock-sub">Таймер идёт, даже если закрыть приложение</div>
        </div>
        <button class="dock-btn ${shiftIconMode()}" type="button" data-timer-start aria-label="Начать смену">
          ${shiftButtonIconHTML()}
        </button>`;
    }
    const started = new Date(t.startedAt);
    return `<div class="dock-info">
        <div class="dock-title"><span class="timer-dot"></span>Смена идёт</div>
        <div class="dock-sub">${esc(t.service)} · начало в ${dateToHM(started)}</div>
        <div class="dock-clock" id="timer-clock">${fmtDuration(timerElapsed())}</div>
      </div>
      <button class="dock-cancel" type="button" data-timer-cancel title="Отменить таймер" aria-label="Отменить таймер">✕</button>
      <button class="dock-btn stop" type="button" data-timer-stop aria-label="Завершить смену">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor"/></svg>
      </button>`;
  }

  function shiftDockPreviewHTML() {
    return `<div class="shift-dock static">
      <div class="dock-info">
        <div class="dock-title">Начать смену</div>
        <div class="dock-sub">${shiftIconMode() === 'car' ? 'машинка в выбранном цвете' : 'классическая стрелка'}</div>
      </div>
      <span class="dock-btn ${shiftIconMode()}" aria-hidden="true">${shiftButtonIconHTML()}</span>
    </div>`;
  }

  function renderShiftDock() {
    const el = document.getElementById('shift-dock');
    if (!el) return;
    if (currentView !== 'dashboard') {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    el.innerHTML = shiftDockHTML();
    $$('[data-timer-start]', el).forEach((b) => b.addEventListener('click', openTimerStart));
    $$('[data-timer-stop]', el).forEach((b) => b.addEventListener('click', stopTimer));
    $$('[data-timer-cancel]', el).forEach((b) => b.addEventListener('click', cancelTimer));
  }

  function openTimerStart() {
    const last = state.shifts.slice().sort(sortShiftsDesc)[0];
    const services = Array.from(new Set([...SERVICES, ...state.shifts.map((s) => s.service).filter(Boolean)]));
    const now = new Date();
    const root = openModal(`
      <form id="timer-form" class="form">
        <div class="modal-header"><h2>Начать смену</h2><button class="modal-close" type="button" data-close>×</button></div>
        <div class="modal-body">
          <p class="muted" style="margin:0 0 12px;line-height:1.5">Таймер запомнит время и будет идти, даже если закрыть приложение.</p>
          <div class="form-grid">
            <label class="field"><span>Сервис</span><select class="select" name="service">${services.map((s) => `<option ${s === (last?.service || 'Яндекс Еда') ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            <label class="field"><span>Время начала</span><input class="input" name="start" type="time" value="${dateToHM(now)}"></label>
          </div>
        </div>
        <div class="modal-footer"><div class="spacer"></div><button class="btn btn-ghost" type="button" data-close>Отмена</button><button class="btn btn-gold" type="submit">▶ Старт</button></div>
      </form>`, {});
    root.querySelector('#timer-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const service = fd.get('service') || 'Яндекс Еда';
      const hm = String(fd.get('start') || '').match(/^(\d{1,2}):(\d{2})/);
      const now2 = new Date();
      const started = new Date(now2.getFullYear(), now2.getMonth(), now2.getDate(), hm ? Number(hm[1]) : now2.getHours(), hm ? Number(hm[2]) : now2.getMinutes(), 0, 0);
      if (started.getTime() > now2.getTime() + 60000) started.setDate(started.getDate() - 1);
      state.timer = { startedAt: started.toISOString(), service };
      saveState();
      closeModal();
      render();
      toast('Таймер запущен');
    });
  }

  function stopTimer() {
    if (!state.timer) return;
    const started = new Date(state.timer.startedAt);
    const ended = new Date();
    const service = state.timer.service;
    state.timer = null;
    saveState();
    render();
    openShiftModal(null, {
      date: dateToISO(started),
      service,
      start: dateToHM(started),
      end: dateToHM(ended)
    });
    toast('Таймер остановлен — проверьте данные');
  }

  async function cancelTimer() {
    const ok = await confirmDialog({
      title: 'Отменить таймер?',
      message: 'Время смены не сохранится. Смену можно добавить вручную.',
      confirmText: 'Отменить таймер',
      danger: true
    });
    if (!ok) return;
    state.timer = null;
    saveState();
    render();
    toast('Таймер отменён');
  }

  /* ---------------- router ---------------- */

  function render() {
    const hash = (location.hash || '#dashboard').replace('#', '');
    const view = ['dashboard', 'analytics', 'shifts', 'orders', 'payouts', 'settings'].includes(hash) ? hash : 'dashboard';
    currentView = view;
    const navView = view === 'analytics' ? 'dashboard' : view;
    $$('.navbtn').forEach((b) => b.classList.toggle('active', b.dataset.view === navView));
    destroyCharts();
    stopTick();
    const root = document.getElementById('view');
    if (view === 'dashboard') {
      root.innerHTML = dashboardHTML();
      afterDashboard();
    } else if (view === 'analytics') {
      root.innerHTML = analyticsHTML();
      afterAnalytics();
    } else if (view === 'shifts') {
      root.innerHTML = shiftsHTML();
      afterShifts();
    } else if (view === 'orders') {
      root.innerHTML = ordersHTML();
      afterOrders();
    } else if (view === 'payouts') {
      root.innerHTML = payoutsHTML();
      afterPayouts();
    } else {
      root.innerHTML = settingsHTML();
      afterSettings();
    }
    renderShiftDock();
    renderTimerFloat();
    startTick();
    root.scrollTop = 0;
  }

  function renderTimerFloat() {
    const el = document.getElementById('timer-float');
    if (!el) return;
    if (state.timer && currentView !== 'dashboard') {
      el.classList.add('show');
      el.innerHTML = `<button class="timer-pill" type="button" data-timer-go title="Смена идёт — открыть таймер">
        <span class="timer-dot"></span><span id="top-timer">${fmtDuration(timerElapsed())}</span>
      </button>`;
      el.querySelector('[data-timer-go]')?.addEventListener('click', () => { location.hash = '#dashboard'; });
    } else {
      el.classList.remove('show');
      el.innerHTML = '';
    }
  }

  /* ---------------- dashboard ---------------- */

  function yearsList() {
    const set = new Set(state.shifts.map((s) => String(s.date).slice(0, 4)).filter(Boolean));
    set.add(String(currentYear()));
    set.add(String(state.settings.year || currentYear()));
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }

  function monthlySeries(shifts, year) {
    return MONTHS.map((name, i) => {
      const key = `${year}-${pad2(i + 1)}`;
      const arr = shifts.filter((s) => String(s.date).startsWith(key));
      const t = shiftTotals(arr);
      return { name, key, count: t.count, net: t.net, hours: t.hours, perHour: t.perHour, km: t.km, orders: t.orders };
    });
  }

  function dashboardHTML() {
    const year = String(state.settings.year || currentYear());
    const all = state.shifts.filter((s) => String(s.date).startsWith(year));
    const t = shiftTotals(all);
    const years = yearsList();
    const series = monthlySeries(all, year);
    const hasData = all.length > 0;

    const kpis = `
      <div class="kpi-grid compact">
        <div class="kpi compact"><div class="kpi-label">Начислено</div><div class="kpi-value">${fmtMoney(t.accrued)}</div><div class="kpi-sub">до налога</div></div>
        <div class="kpi compact"><div class="kpi-label">Расходы</div><div class="kpi-value red">${fmtMoney(t.expenses)}</div><div class="kpi-sub">топливо ${fmtMoney(t.fuel)}</div></div>
        <div class="kpi compact"><div class="kpi-label">Налог</div><div class="kpi-value">${fmtMoney(t.tax)}</div><div class="kpi-sub">${fmtNum(state.settings.taxRate * 100, 0)}%</div></div>
        <div class="kpi compact"><div class="kpi-label">₽ / час</div><div class="kpi-value gold">${fmtMoney(t.perHour)}</div><div class="kpi-sub">цель ${fmtMoney(state.settings.goalHour)}</div></div>
        <div class="kpi compact"><div class="kpi-label">Заказов</div><div class="kpi-value">${fmtNum(t.orders, 0)}</div><div class="kpi-sub">${t.orders ? fmtMoney(t.perOrder) + ' / заказ' : 'пока нет'}</div></div>
        <div class="kpi compact"><div class="kpi-label">Пробег</div><div class="kpi-value">${fmtNum(t.km, 1)} <span class="tiny muted">км</span></div><div class="kpi-sub">${t.km ? fmtMoney(t.perKm) + ' / км' : 'пока нет'}</div></div>
      </div>`;

    const goalMonthNet = (() => {
      const now = new Date();
      if (year === String(now.getFullYear())) {
        const key = `${year}-${pad2(now.getMonth() + 1)}`;
        return shiftTotals(state.shifts.filter((s) => String(s.date).startsWith(key))).net;
      }
      const last = series.filter((m) => m.count > 0).slice(-1)[0];
      return last ? last.net : 0;
    })();
    const goalMonthKm = (() => {
      const now = new Date();
      if (year === String(now.getFullYear())) {
        const key = `${year}-${pad2(now.getMonth() + 1)}`;
        return shiftTotals(state.shifts.filter((s) => String(s.date).startsWith(key))).km;
      }
      const last = series.filter((m) => m.count > 0).slice(-1)[0];
      return last ? last.km : 0;
    })();
    const pct = (v, goal) => Math.max(0, Math.min(100, goal > 0 ? (v / goal) * 100 : 0));

    const goals = `
      <div class="card goals-compact">
        <div class="goal-row"><span class="goal-name">Доход в час</span><span class="goal-val">${fmtMoney(t.perHour)} / ${fmtMoney(state.settings.goalHour)}</span><span class="goal-track"><span class="goal-fill ${t.perHour >= state.settings.goalHour ? 'green' : ''}" style="width:${pct(t.perHour, state.settings.goalHour)}%"></span></span></div>
        <div class="goal-row"><span class="goal-name">Доход за месяц</span><span class="goal-val">${fmtMoney(goalMonthNet)} / ${fmtMoney(state.settings.goalMonth)}</span><span class="goal-track"><span class="goal-fill gold" style="width:${pct(goalMonthNet, state.settings.goalMonth)}%"></span></span></div>
        <div class="goal-row"><span class="goal-name">Пробег за месяц</span><span class="goal-val">${fmtNum(goalMonthKm, 1)} / ${fmtNum(state.settings.goalKm, 0)} км</span><span class="goal-track"><span class="goal-fill" style="width:${pct(goalMonthKm, state.settings.goalKm)}%"></span></span></div>
      </div>`;

    const analyticsLink = `
      <button class="card analytics-link" type="button" data-go="analytics">
        <span class="analytics-ico" aria-hidden="true">📈</span>
        <span class="analytics-text"><b>Аналитика</b><small>графики, сервисы, последние смены</small></span>
        <span class="analytics-arrow" aria-hidden="true">›</span>
      </button>`;

    const empty = !hasData ? `
      <section class="card empty" style="margin-top:14px">
        <div class="emoji">📊</div>
        <h3>Пока нет данных за ${year}</h3>
        <p>Добавьте первую смену или импортируйте файл Excel — всё пересчитается автоматически.</p>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
          <button class="btn btn-primary" data-add-shift>Добавить смену</button>
          <button class="btn btn-ghost" data-import>Импортировать Excel</button>
        </div>
      </section>` : '';

    return `
      <section class="hero card compact">
        <div class="hero-top">
          <div>
            <div class="hero-label">На руки за ${year}</div>
            <div class="hero-value">${fmtMoney(t.net)}</div>
            <div class="hero-sub">${t.count} смен · ${fmtHours(t.hours)} ч · ${fmtNum(t.km, 1)} км</div>
          </div>
          <select id="year-select" class="select dark" style="width:auto;min-width:96px" aria-label="Год">
            ${years.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('')}
          </select>
        </div>
        <div class="hero-actions">
          <button class="btn btn-gold" data-add-shift>＋ Смена</button>
          <button class="btn btn-ghost hero-ghost" data-go="analytics">Аналитика</button>
          <button class="btn btn-ghost hero-ghost" data-import>Excel</button>
        </div>
      </section>
      ${hasData ? kpis + goals + analyticsLink : empty}
    `;
  }

  function recentShiftHTML(s) {
    const c = calcShift(s);
    return `<article class="shift-card card" data-edit="${esc(s.id)}" style="cursor:pointer">
      <div class="shift-top">
        <div class="shift-date"><b>${fmtDate(s.date)}</b><span>${weekday(s.date)}</span></div>
        <div class="shift-service"><span class="badge ${serviceClass(s.service)}">${esc(s.service)}</span></div>
        <div class="shift-net"><b>${fmtMoney(c.net)}</b><small>на руки</small></div>
      </div>
      <div class="shift-meta">${esc(hm(s.start))}–${esc(hm(s.end))} · ${fmtHours(c.hours)} ч · ${fmtNum(s.km, 1)} км · ${fmtMoney(c.perHour)}/час</div>
    </article>`;
  }

  function afterDashboard() {
    const yearSel = document.getElementById('year-select');
    if (yearSel) {
      yearSel.addEventListener('change', () => {
        state.settings.year = Number(yearSel.value);
        saveState();
        render();
      });
    }
    $$('[data-add-shift]').forEach((b) => b.addEventListener('click', () => openShiftModal()));
    $$('[data-import]').forEach((b) => b.addEventListener('click', () => pickFile('.xlsx,.xls', importExcel)));
    $$('[data-go]').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.go; }));
    $$('[data-edit]').forEach((el) => el.addEventListener('click', () => openShiftModal(el.dataset.edit)));
    $$('[data-timer-start]').forEach((b) => b.addEventListener('click', openTimerStart));
    $$('[data-timer-stop]').forEach((b) => b.addEventListener('click', stopTimer));
    $$('[data-timer-cancel]').forEach((b) => b.addEventListener('click', cancelTimer));
  }

  function analyticsHTML() {
    const year = String(state.settings.year || currentYear());
    const all = state.shifts.filter((s) => String(s.date).startsWith(year));
    const t = shiftTotals(all);
    const years = yearsList();
    const hasData = all.length > 0;

    const serviceMap = new Map();
    for (const s of all) {
      if (!serviceMap.has(s.service)) serviceMap.set(s.service, []);
      serviceMap.get(s.service).push(s);
    }
    const serviceRows = Array.from(serviceMap.entries())
      .map(([name, arr]) => ({ name, ...shiftTotals(arr) }))
      .sort((a, b) => b.net - a.net);

    const servicesHTML = serviceRows.length ? `
      <section class="section">
        <div class="section-head"><div class="section-title">По сервисам</div><div class="section-sub">${year}</div></div>
        <div class="card table-card">
          <table class="table">
            <thead><tr><th>Сервис</th><th class="num">Смен</th><th class="num">₽/час</th><th class="num">На руки</th></tr></thead>
            <tbody>${serviceRows.map((r) => `<tr><td><span class="badge ${serviceClass(r.name)}">${esc(r.name)}</span></td><td class="num">${r.count}</td><td class="num">${fmtMoney(r.perHour)}</td><td class="num strong">${fmtMoney(r.net)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      </section>` : '';

    const recent = all.slice().sort(sortShiftsDesc).slice(0, 10);
    const recentHTML = recent.length ? `
      <section class="section">
        <div class="section-head"><div class="section-title">Последние смены</div><button class="btn btn-ghost btn-sm" data-go="shifts">Все смены</button></div>
        ${recent.map((s) => recentShiftHTML(s)).join('')}
      </section>` : '';

    return `
      <div class="analytics-top">
        <button class="btn btn-ghost btn-sm backbtn" type="button" data-go="dashboard">‹ Дашборд</button>
        <select id="year-select" class="select" style="width:auto;min-width:96px" aria-label="Год">
          ${years.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('')}
        </select>
      </div>
      <div class="section-head" style="margin-top:2px">
        <div><div class="section-title">Аналитика</div><div class="section-sub">${t.count} смен · ${fmtHours(t.hours)} ч · ${fmtMoney(t.net)} на руки</div></div>
      </div>
      ${hasData ? `
        <section class="section">
          <div class="card chart-card">
            <div class="chart-head"><div class="chart-title">На руки по месяцам</div><div class="chart-note">₽</div></div>
            <div class="chart-wrap"><canvas id="chart-net"></canvas></div>
          </div>
          <div class="card chart-card" style="margin-top:10px">
            <div class="chart-head"><div class="chart-title">Доход в час</div><div class="chart-note">₽ / час</div></div>
            <div class="chart-wrap"><canvas id="chart-hour"></canvas></div>
          </div>
        </section>
        ${servicesHTML}
        ${recentHTML}` : `
        <section class="card empty" style="margin-top:14px">
          <div class="emoji">📈</div>
          <h3>Нет данных за ${year}</h3>
          <p>Добавьте смену или импортируйте Excel — графики появятся автоматически.</p>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
            <button class="btn btn-primary" data-add-shift>Добавить смену</button>
            <button class="btn btn-ghost" data-import>Импортировать Excel</button>
          </div>
        </section>`}
    `;
  }

  function afterAnalytics() {
    const yearSel = document.getElementById('year-select');
    if (yearSel) {
      yearSel.addEventListener('change', () => {
        state.settings.year = Number(yearSel.value);
        saveState();
        render();
      });
    }
    $$('[data-go]').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.go; }));
    $$('[data-add-shift]').forEach((b) => b.addEventListener('click', () => openShiftModal()));
    $$('[data-import]').forEach((b) => b.addEventListener('click', () => pickFile('.xlsx,.xls', importExcel)));
    $$('[data-edit]').forEach((el) => el.addEventListener('click', () => openShiftModal(el.dataset.edit)));
    initCharts(String(state.settings.year || currentYear()));
  }

  function initCharts(year) {
    const all = state.shifts.filter((s) => String(s.date).startsWith(year));
    if (!all.length || !window.Chart) return;
    const series = monthlySeries(all, year);

    Chart.defaults.font.family = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
    Chart.defaults.color = cssVar('--muted') || '#6b7a99';

    const netCtx = document.getElementById('chart-net');
    if (netCtx) {
      charts.net = new Chart(netCtx, {
        type: 'bar',
        data: {
          labels: series.map((m) => MONTHS_SHORT[m.name ? MONTHS.indexOf(m.name) : 0]),
          datasets: [{
            data: series.map((m) => (m.count ? m.net : null)),
            backgroundColor: series.map((m) => (m.count ? '#2f5597' : 'rgba(47,85,151,.15)')),
            borderRadius: 7,
            maxBarThickness: 34
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => (ctx.raw == null ? 'нет смен' : fmtMoney(ctx.raw, 2)) } }
          },
          scales: {
            x: { grid: { display: false }, ticks: { font: { size: 10 } } },
            y: { beginAtZero: true, grid: { color: cssVar('--chart-grid') || '#eef2f8' }, ticks: { font: { size: 10 }, callback: (v) => (v >= 1000 ? Math.round(v / 1000) + ' тыс.' : v) } }
          }
        }
      });
    }

    const hourCtx = document.getElementById('chart-hour');
    if (hourCtx) {
      charts.hour = new Chart(hourCtx, {
        type: 'bar',
        data: {
          labels: series.map((m) => MONTHS_SHORT[m.name ? MONTHS.indexOf(m.name) : 0]),
          datasets: [{
            data: series.map((m) => (m.count ? round2(m.perHour) : null)),
            backgroundColor: series.map((m) => (m.count ? '#ffc000' : 'rgba(255,192,0,.18)')),
            borderRadius: 7,
            maxBarThickness: 34
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => (ctx.raw == null ? 'нет смен' : fmtMoney(ctx.raw, 0) + ' / час') } }
          },
          scales: {
            x: { grid: { display: false }, ticks: { font: { size: 10 } } },
            y: { beginAtZero: true, grid: { color: cssVar('--chart-grid') || '#eef2f8' }, ticks: { font: { size: 10 }, callback: (v) => (v >= 1000 ? Math.round(v / 1000) + ' тыс.' : v) } }
          }
        }
      });
    }
  }

  /* ---------------- shifts ---------------- */

  function sortShiftsDesc(a, b) {
    if (a.date !== b.date) return String(b.date).localeCompare(String(a.date));
    return String(b.start || '').localeCompare(String(a.start || ''));
  }

  function serviceClass(name) {
    const n = String(name || '').toLowerCase();
    if (n.includes('ед')) return 'gold';
    if (n.includes('достав')) return 'navy';
    return 'grey';
  }

  function ordersForShift(s) {
    const byId = state.orders.filter((o) => o.shiftId && o.shiftId === s.id);
    if (byId.length) return byId;
    return state.orders.filter((o) => {
      if (o.shiftId) return false;
      if (o.shiftNumber != null && s.importNumber != null) return String(o.shiftNumber) === String(s.importNumber);
      return o.date === s.date && o.service === s.service;
    });
  }

  function orderTotal(o) {
    const base = num(o.amount);
    return round2(base + base * num(o.surchargePct) / 100 + num(o.tips));
  }

  function orderInfo(s) {
    const orders = ordersForShift(s);
    if (!orders.length) return null;
    const sum = round2(orders.reduce((a, o) => a + (o.total != null ? num(o.total) : orderTotal(o)), 0));
    const diff = round2(num(s.remuneration) - sum);
    return { sum, diff, count: orders.length };
  }

  function shiftCardHTML(s) {
    const c = calcShift(s);
    const oi = orderInfo(s);
    return `<article class="shift-card card" data-id="${esc(s.id)}" data-edit="${esc(s.id)}" style="cursor:pointer">
      <div class="shift-top">
        <div class="shift-date"><b>${fmtDate(s.date)}</b><span>${weekday(s.date)}</span></div>
        <div class="shift-service"><span class="badge ${serviceClass(s.service)}">${esc(s.service)}</span></div>
        <div class="shift-net"><b>${fmtMoney(c.net)}</b><small>на руки</small></div>
      </div>
      <div class="shift-meta">${esc(hm(s.start))}–${esc(hm(s.end))} · ${fmtHours(c.hours)} ч · ${fmtNum(s.orders, 0)} заказов · ${fmtNum(s.km, 1)} км</div>
      <div class="shift-details">
        <span>Начислено <b>${fmtMoney(c.accrued, 2)}</b></span>
        <span>Налог <b>${fmtMoney(c.tax, 2)}</b></span>
        <span>Топливо <b>${fmtMoney(c.fuel, 2)}</b></span>
        ${c.other ? `<span>Прочее <b>${fmtMoney(c.other, 2)}</b></span>` : ''}
      </div>
      ${oi ? `<div class="order-note">Заказы: <b>${fmtMoney(oi.sum, 2)}</b> · расхождение <b class="${Math.abs(oi.diff) > 0.5 ? 'warn' : ''}">${fmtMoney(oi.diff, 2)}</b></div>` : ''}
      <div class="shift-foot">
        <span class="rate"><b>${fmtMoney(c.perHour)}</b>/час · <b>${fmtMoney(c.perKm)}</b>/км</span>
        <div class="shift-actions">
          <button class="icon-btn small" type="button" data-edit-btn="${esc(s.id)}" title="Изменить">✎</button>
          <button class="icon-btn small danger" type="button" data-del-btn="${esc(s.id)}" title="Удалить">🗑</button>
        </div>
      </div>
    </article>`;
  }

  function shiftYears() {
    const set = new Set(state.shifts.map((s) => String(s.date).slice(0, 4)).filter(Boolean));
    set.add(String(state.settings.year || currentYear()));
    set.add(String(currentYear()));
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }

  function shiftsHTML() {
    const years = shiftYears();
    const scope = state.shifts.filter((s) => shiftFilter.year === 'all' || String(s.date).startsWith(shiftFilter.year));
    const months = Array.from(new Set(scope.map((s) => monthKey(s.date)).filter(Boolean))).sort().reverse();
    const services = Array.from(new Set(state.shifts.map((s) => s.service).filter(Boolean))).sort();
    return `
      <div class="section-head" style="margin-top:0"><div><div class="section-title">Смены</div><div class="section-sub">одна строка = одна смена или слот</div></div><button class="btn btn-primary btn-sm" id="add-shift">＋ Смена</button></div>
      <div class="filter-bar">
        <select id="filter-year" class="select" aria-label="Год">
          <option value="all">Все годы</option>
          ${years.map((y) => `<option value="${y}" ${shiftFilter.year === y ? 'selected' : ''}>${y}</option>`).join('')}
        </select>
        <select id="filter-month" class="select" aria-label="Месяц">
          <option value="all">Все месяцы</option>
          ${months.map((m) => `<option value="${m}" ${shiftFilter.month === m ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}
        </select>
        <select id="filter-service" class="select wide" aria-label="Сервис">
          <option value="all">Все сервисы</option>
          ${services.map((s) => `<option value="${esc(s)}" ${shiftFilter.service === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
        </select>
        <input id="filter-q" class="input search" type="search" placeholder="Поиск по заметке, ID слота…" value="${esc(shiftFilter.query)}">
      </div>
      <div id="shifts-summary"></div>
      <div id="shifts-list"></div>
      <button class="fab" id="fab-shift" type="button">＋ Смена</button>
      <div class="fab-spacer"></div>`;
  }

  function filteredShifts() {
    const q = shiftFilter.query.trim().toLowerCase();
    return state.shifts.filter((s) => {
      if (shiftFilter.year !== 'all' && !String(s.date).startsWith(shiftFilter.year)) return false;
      if (shiftFilter.month !== 'all' && !String(s.date).startsWith(shiftFilter.month)) return false;
      if (shiftFilter.service !== 'all' && s.service !== shiftFilter.service) return false;
      if (q) {
        const hay = [s.note, s.slotId, s.service, s.date].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort(sortShiftsDesc);
  }

  function renderShiftsList() {
    const list = document.getElementById('shifts-list');
    const summary = document.getElementById('shifts-summary');
    if (!list || !summary) return;
    const arr = filteredShifts();
    const t = shiftTotals(arr);
    summary.innerHTML = `<div class="summary-strip card">
      <div class="summary-item"><b>${t.count}</b><span>смен</span></div>
      <div class="summary-item"><b>${fmtHours(t.hours)}</b><span>часов</span></div>
      <div class="summary-item"><b>${fmtMoney(t.net)}</b><span>на руки</span></div>
      <div class="summary-item"><b>${fmtNum(t.km, 1)}</b><span>км</span></div>
    </div>`;
    if (!arr.length) {
      list.innerHTML = `<div class="card empty"><div class="emoji">📅</div><h3>Нет смен по фильтру</h3><p>Измените фильтр или добавьте новую смену.</p><button class="btn btn-primary" data-add>Добавить смену</button></div>`;
      list.querySelector('[data-add]')?.addEventListener('click', () => openShiftModal());
      return;
    }
    list.innerHTML = arr.map(shiftCardHTML).join('');
  }

  function afterShifts() {
    document.getElementById('add-shift')?.addEventListener('click', () => openShiftModal());
    document.getElementById('fab-shift')?.addEventListener('click', () => openShiftModal());
    const year = document.getElementById('filter-year');
    const month = document.getElementById('filter-month');
    const service = document.getElementById('filter-service');
    const q = document.getElementById('filter-q');
    year?.addEventListener('change', () => {
      shiftFilter.year = year.value;
      shiftFilter.month = 'all';
      render();
    });
    month?.addEventListener('change', () => { shiftFilter.month = month.value; renderShiftsList(); });
    service?.addEventListener('change', () => { shiftFilter.service = service.value; renderShiftsList(); });
    q?.addEventListener('input', () => { shiftFilter.query = q.value; renderShiftsList(); });
    renderShiftsList();

    document.getElementById('shifts-list')?.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-btn]');
      if (del) {
        e.stopPropagation();
        deleteShift(del.dataset.delBtn);
        return;
      }
      const edit = e.target.closest('[data-edit-btn]');
      if (edit) {
        e.stopPropagation();
        openShiftModal(edit.dataset.editBtn);
        return;
      }
      const card = e.target.closest('[data-edit]');
      if (card) openShiftModal(card.dataset.edit);
    });
  }

  async function deleteShift(id) {
    const s = state.shifts.find((x) => x.id === id);
    if (!s) return;
    const ok = await confirmDialog({
      title: 'Удалить смену?',
      message: `Смена ${fmtDate(s.date)} (${esc(s.service)}) будет удалена. Это действие нельзя отменить.`,
      confirmText: 'Удалить',
      danger: true
    });
    if (!ok) return;
    state.shifts = state.shifts.filter((x) => x.id !== id);
    state.orders = state.orders.map((o) => (o.shiftId === id ? { ...o, shiftId: null, shiftNumber: null } : o));
    saveState();
    closeModal();
    render();
    toast('Смена удалена');
  }

  /* ---------------- orders ---------------- */

  function orderYears() {
    const set = new Set(state.orders.map((o) => String(o.date).slice(0, 4)).filter(Boolean));
    state.shifts.forEach((s) => set.add(String(s.date).slice(0, 4)));
    set.add(String(currentYear()));
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }

  function orderShiftLabel(o) {
    if (o.shiftId) {
      const s = state.shifts.find((x) => x.id === o.shiftId);
      if (s) return `смена ${fmtDateShort(s.date)}`;
    }
    if (o.shiftNumber != null) return `смена №${o.shiftNumber}`;
    return '';
  }

  function ordersHTML() {
    const years = orderYears();
    const scope = state.orders.filter((o) => orderFilter.year === 'all' || String(o.date).startsWith(orderFilter.year));
    const months = Array.from(new Set(scope.map((o) => monthKey(o.date)).filter(Boolean))).sort().reverse();
    const services = Array.from(new Set(state.orders.map((o) => o.service).filter(Boolean))).sort();
    return `
      <div class="section-head" style="margin-top:0"><div><div class="section-title">Заказы</div><div class="section-sub">детализация для сверки с выплатами</div></div><button class="btn btn-primary btn-sm" id="add-order">＋ Заказ</button></div>
      <div class="filter-bar">
        <select id="order-year" class="select" aria-label="Год">
          <option value="all">Все годы</option>
          ${years.map((y) => `<option value="${y}" ${orderFilter.year === y ? 'selected' : ''}>${y}</option>`).join('')}
        </select>
        <select id="order-month" class="select" aria-label="Месяц">
          <option value="all">Все месяцы</option>
          ${months.map((m) => `<option value="${m}" ${orderFilter.month === m ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}
        </select>
        <select id="order-service" class="select wide" aria-label="Сервис">
          <option value="all">Все сервисы</option>
          ${services.map((s) => `<option value="${esc(s)}" ${orderFilter.service === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
        </select>
        <input id="order-q" class="input search" type="search" placeholder="Поиск по заведению, заметке…" value="${esc(orderFilter.query)}">
      </div>
      <div id="orders-summary"></div>
      <div class="card" id="orders-list" style="padding:4px 14px;margin-top:12px"></div>
      <button class="fab" id="fab-order" type="button">＋ Заказ</button>
      <div class="fab-spacer"></div>`;
  }

  function filteredOrders() {
    const q = orderFilter.query.trim().toLowerCase();
    return state.orders.filter((o) => {
      if (orderFilter.year !== 'all' && !String(o.date).startsWith(orderFilter.year)) return false;
      if (orderFilter.month !== 'all' && !String(o.date).startsWith(orderFilter.month)) return false;
      if (orderFilter.service !== 'all' && o.service !== orderFilter.service) return false;
      if (q) {
        const hay = [o.place, o.note, o.service, o.date].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      const d = String(b.date).localeCompare(String(a.date));
      return d !== 0 ? d : String(b.time || '').localeCompare(String(a.time || ''));
    });
  }

  function orderRowHTML(o) {
    const total = o.total != null ? num(o.total) : orderTotal(o);
    const sub = o.service || 'Заказ';
    const shift = orderShiftLabel(o);
    return `<div class="order-row" data-edit-order="${esc(o.id)}">
      <div>
        <div class="order-title">${fmtDateShort(o.date)}${o.time ? ' · ' + esc(hm(o.time)) : ''}${o.place ? ' · ' + esc(o.place) : ''}</div>
        <div class="order-sub">${esc(sub || 'Заказ')}${shift ? ' · ' + esc(shift) : ''}${o.km ? ' · ' + fmtNum(o.km, 1) + ' км' : ''}</div>
      </div>
      <div class="order-amt">${fmtMoney(total, 2)}<small>${o.tips ? 'чаевые ' + fmtMoney(o.tips) : fmtMoney(o.amount, 2)}</small></div>
    </div>`;
  }

  function renderOrdersList() {
    const list = document.getElementById('orders-list');
    const summary = document.getElementById('orders-summary');
    if (!list || !summary) return;
    const arr = filteredOrders();
    const sum = round2(arr.reduce((a, o) => a + (o.total != null ? num(o.total) : orderTotal(o)), 0));
    const tips = round2(arr.reduce((a, o) => a + num(o.tips), 0));
    const km = round2(arr.reduce((a, o) => a + num(o.km), 0));
    const avg = arr.length ? sum / arr.length : 0;
    summary.innerHTML = `<div class="summary-strip card">
      <div class="summary-item"><b>${arr.length}</b><span>заказов</span></div>
      <div class="summary-item"><b>${fmtMoney(sum)}</b><span>сумма</span></div>
      <div class="summary-item"><b>${fmtMoney(avg)}</b><span>средний</span></div>
      <div class="summary-item"><b>${fmtNum(km, 1)}</b><span>км</span></div>
    </div>`;
    if (!arr.length) {
      list.innerHTML = `<div class="empty"><div class="emoji">🧾</div><h3>Пока нет заказов</h3><p>Добавляйте заказы, чтобы видеть расхождение между суммой заказов и вознаграждением из смены.</p><button class="btn btn-primary" data-add-order>Добавить заказ</button></div>`;
      list.querySelector('[data-add-order]')?.addEventListener('click', () => openOrderModal());
      return;
    }
    list.innerHTML = arr.map(orderRowHTML).join('');
  }

  function afterOrders() {
    document.getElementById('add-order')?.addEventListener('click', () => openOrderModal());
    document.getElementById('fab-order')?.addEventListener('click', () => openOrderModal());
    const year = document.getElementById('order-year');
    const month = document.getElementById('order-month');
    const service = document.getElementById('order-service');
    const q = document.getElementById('order-q');
    year?.addEventListener('change', () => { orderFilter.year = year.value; orderFilter.month = 'all'; render(); });
    month?.addEventListener('change', () => { orderFilter.month = month.value; renderOrdersList(); });
    service?.addEventListener('change', () => { orderFilter.service = service.value; renderOrdersList(); });
    q?.addEventListener('input', () => { orderFilter.query = q.value; renderOrdersList(); });
    renderOrdersList();
    document.getElementById('orders-list')?.addEventListener('click', (e) => {
      const row = e.target.closest('[data-edit-order]');
      if (row) openOrderModal(row.dataset.editOrder);
    });
  }

  function openOrderModal(id) {
    const order = id ? state.orders.find((o) => o.id === id) : null;
    const shifts = state.shifts.slice().sort(sortShiftsDesc);
    const linkedShift = order
      ? (order.shiftId
        ? shifts.find((s) => s.id === order.shiftId)
        : (order.shiftNumber != null ? shifts.find((s) => String(s.importNumber) === String(order.shiftNumber)) : null))
      : shifts[0];
    const last = shifts[0];
    const d = order || {
      date: last?.date || todayISO(),
      shiftId: last?.id || '',
      time: '',
      service: last?.service || 'Яндекс Еда',
      place: '',
      amount: 0,
      surchargePct: 0,
      tips: 0,
      km: 0,
      note: ''
    };
    const services = Array.from(new Set([...SERVICES, ...state.shifts.map((s) => s.service).filter(Boolean)]));
    const root = openModal(`
      <form id="order-form" class="form">
        <div class="modal-header"><h2>${order ? 'Заказ' : 'Новый заказ'}</h2><button class="modal-close" type="button" data-close>×</button></div>
        <div class="modal-body">
          <div class="form-grid">
            <label class="field"><span>Дата</span><input class="input" name="date" type="date" required value="${esc(d.date)}"></label>
            <label class="field"><span>Смена</span><select class="select" name="shiftId"><option value="">Без смены</option>${shifts.map((s) => `<option value="${esc(s.id)}" ${linkedShift && linkedShift.id === s.id ? 'selected' : ''}>${fmtDate(s.date)} · ${esc(s.service)}${s.importNumber != null ? ' · №' + s.importNumber : ''}</option>`).join('')}</select></label>
            <label class="field"><span>Время</span><input class="input" name="time" type="time" value="${esc(hm(d.time))}"></label>
            <label class="field"><span>Сервис</span><select class="select" name="service">${services.map((s) => `<option ${s === d.service ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            <label class="field full"><span>Заведение / адрес</span><input class="input" name="place" type="text" value="${esc(d.place || '')}" placeholder="например, Пятёрочка, ул. Ленина 5"></label>
            <label class="field"><span>Сумма заказа, ₽</span><input class="input" name="amount" type="number" inputmode="decimal" step="0.01" min="0" required value="${num(d.amount)}"></label>
            <label class="field"><span>Доплата, %</span><input class="input" name="surchargePct" type="number" inputmode="decimal" step="0.1" min="0" value="${num(d.surchargePct)}"></label>
            <label class="field"><span>Чаевые, ₽</span><input class="input" name="tips" type="number" inputmode="decimal" step="0.01" min="0" value="${num(d.tips)}"></label>
            <label class="field"><span>Км</span><input class="input" name="km" type="number" inputmode="decimal" step="0.1" min="0" value="${num(d.km)}"></label>
            <label class="field full"><span>Заметка</span><input class="input" name="note" type="text" value="${esc(d.note || '')}" placeholder="необязательно"></label>
          </div>
          <div class="form-summary" id="order-summary"></div>
        </div>
        <div class="modal-footer">
          ${order ? '<button class="btn btn-danger-ghost" type="button" id="delete-order">Удалить</button>' : ''}
          <div class="spacer"></div>
          <button class="btn btn-ghost" type="button" data-close>Отмена</button>
          <button class="btn btn-primary" type="submit">Сохранить</button>
        </div>
      </form>`, { wide: true });

    const form = root.querySelector('#order-form');
    const summary = root.querySelector('#order-summary');
    const read = () => ({
      date: form.elements.namedItem('date').value,
      shiftId: form.elements.namedItem('shiftId').value,
      time: form.elements.namedItem('time').value,
      service: form.elements.namedItem('service').value,
      place: clean(form.elements.namedItem('place').value),
      amount: round2(Math.max(0, num(form.elements.namedItem('amount').value))),
      surchargePct: Math.max(0, num(form.elements.namedItem('surchargePct').value)),
      tips: round2(Math.max(0, num(form.elements.namedItem('tips').value))),
      km: Math.max(0, num(form.elements.namedItem('km').value)),
      note: clean(form.elements.namedItem('note').value)
    });
    const update = () => {
      const raw = read();
      const total = orderTotal(raw);
      summary.innerHTML = `
        <div class="fs-item main"><span>Итого по заказу</span><b>${fmtMoney(total, 2)}</b></div>
        <div class="fs-item"><span>Сумма</span><b>${fmtMoney(raw.amount, 2)}</b></div>
        <div class="fs-item"><span>Доплата</span><b>${fmtMoney(raw.amount * raw.surchargePct / 100, 2)}</b></div>`;
    };
    form.addEventListener('input', update);
    const shiftSelect = form.elements.namedItem('shiftId');
    shiftSelect?.addEventListener('change', () => {
      const s = state.shifts.find((x) => x.id === shiftSelect.value);
      if (!s) return;
      form.elements.namedItem('date').value = s.date;
      if (!form.elements.namedItem('service').value || !order) {
        form.elements.namedItem('service').value = s.service;
      }
      update();
    });
    update();

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = read();
      if (!raw.date || raw.amount <= 0) {
        toast('Укажите дату и сумму заказа', 'error');
        return;
      }
      const shift = state.shifts.find((s) => s.id === raw.shiftId);
      const o = {
        id: order?.id || uid(),
        date: raw.date,
        shiftId: shift?.id || null,
        shiftNumber: shift && shift.importNumber != null ? shift.importNumber : null,
        time: raw.time,
        service: raw.service || shift?.service || '',
        place: raw.place,
        amount: raw.amount,
        surchargePct: raw.surchargePct,
        tips: raw.tips,
        km: raw.km,
        total: orderTotal(raw),
        note: raw.note,
        updatedAt: Date.now()
      };
      if (order) state.orders = state.orders.map((x) => (x.id === order.id ? o : x));
      else state.orders.push(o);
      saveState();
      closeModal();
      render();
      toast(order ? 'Заказ обновлён' : 'Заказ добавлен');
    });

    root.querySelector('#delete-order')?.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Удалить заказ?', message: 'Запись будет удалена.', confirmText: 'Удалить', danger: true });
      if (!ok) return;
      state.orders = state.orders.filter((x) => x.id !== order.id);
      saveState();
      closeModal();
      render();
      toast('Заказ удалён');
    });
  }

  /* ---------------- payouts ---------------- */

  function payoutTotals() {
    const accrued = shiftTotals(state.shifts).accrued;
    const received = round2(state.payouts.filter((p) => p.status === 'Получено').reduce((a, p) => a + num(p.amount), 0));
    const pending = round2(state.payouts.filter((p) => p.status === 'Ожидается').reduce((a, p) => a + num(p.amount), 0));
    const remaining = round2(accrued - received);
    const mismatch = round2(accrued - received - pending);
    return { accrued, received, pending, remaining, mismatch };
  }

  function payoutsHTML() {
    const t = payoutTotals();
    const list = state.payouts.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const recon = `
      <div class="card recon">
        <div class="section-head" style="margin:0 0 10px"><div class="section-title">Сверка</div><div class="section-sub">все смены и выплаты</div></div>
        <div class="recon-grid">
          <div class="recon-item"><span>Начислено</span><b>${fmtMoney(t.accrued)}</b></div>
          <div class="recon-item good"><span>Получено</span><b>${fmtMoney(t.received)}</b></div>
          <div class="recon-item"><span>Ожидается</span><b>${fmtMoney(t.pending)}</b></div>
          <div class="recon-item warn"><span>Осталось получить</span><b>${fmtMoney(t.remaining)}</b></div>
        </div>
        <div class="recon-note">${Math.abs(t.mismatch) < 1 ? 'Всё сходится: выплаты покрывают начисление.' : `Необъяснённое расхождение: <b>${fmtMoney(t.mismatch)}</b>. Проверьте, все ли выплаты внесены.`}</div>
      </div>`;

    const rows = list.length ? list.map((p) => `<div class="payout-row" data-edit-payout="${esc(p.id)}" style="cursor:pointer">
        <div class="payout-main">
          <div class="payout-title">${fmtDate(p.date)} · ${esc(p.service)}</div>
          <div class="payout-sub">${esc(p.method || 'Карта')} · ${esc(p.type || 'Выплата')}${p.period ? ' · ' + esc(p.period) : ''}</div>
        </div>
        <div class="payout-amount">${fmtMoney(p.amount, 2)}<small><span class="badge ${p.status === 'Получено' ? 'green' : 'gold'}">${esc(p.status)}</span></small></div>
      </div>`).join('') : `<div class="empty"><div class="emoji">💳</div><h3>Пока нет выплат</h3><p>Добавьте, когда деньги реально пришли. Возвраты и удержания — со знаком минус.</p><button class="btn btn-primary" data-add-payout>Добавить выплату</button></div>`;

    return `
      <div class="section-head" style="margin-top:0"><div><div class="section-title">Выплаты</div><div class="section-sub">когда деньги реально пришли</div></div><button class="btn btn-primary btn-sm" id="add-payout">＋ Выплата</button></div>
      ${recon}
      <div class="card" style="margin-top:12px;padding:4px 14px">${rows}</div>
      <button class="fab" id="fab-payout" type="button">＋ Выплата</button>
      <div class="fab-spacer"></div>`;
  }

  function afterPayouts() {
    document.getElementById('add-payout')?.addEventListener('click', () => openPayoutModal());
    document.getElementById('fab-payout')?.addEventListener('click', () => openPayoutModal());
    $$('[data-add-payout]').forEach((b) => b.addEventListener('click', () => openPayoutModal()));
    $$('[data-edit-payout]').forEach((el) => el.addEventListener('click', () => openPayoutModal(el.dataset.editPayout)));
  }

  /* ---------------- settings ---------------- */

  function settingsHTML() {
    const s = state.settings;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    return `
      <div class="section-head" style="margin-top:0"><div><div class="section-title">Настройки</div><div class="section-sub">меняете здесь — пересчитывается всё</div></div></div>

      <div class="card settings-group">
        <h3>Оформление</h3>
        <p class="desc">Тема приложения. «Системная» подстраивается под настройки телефона.</p>
        <div class="segmented" id="theme-seg" role="group" aria-label="Тема">
          <button type="button" data-theme-pref="light" aria-pressed="${themePref() === 'light'}" class="${themePref() === 'light' ? 'active' : ''}">Светлая</button>
          <button type="button" data-theme-pref="dark" aria-pressed="${themePref() === 'dark'}" class="${themePref() === 'dark' ? 'active' : ''}">Тёмная</button>
          <button type="button" data-theme-pref="auto" aria-pressed="${themePref() === 'auto'}" class="${themePref() === 'auto' ? 'active' : ''}">Системная</button>
        </div>
      </div>

      <div class="card settings-group">
        <h3>Кнопка начала смены</h3>
        <p class="desc">Большая кнопка внизу дашборда. Оставьте стрелку или выберите машинку и её цвет — как в Яндекс Картах.</p>
        <div class="segmented two" id="shift-icon-seg" role="group" aria-label="Иконка кнопки">
          <button type="button" data-shift-icon="arrow" aria-pressed="${shiftIconMode() === 'arrow'}" class="${shiftIconMode() === 'arrow' ? 'active' : ''}">➜ Стрелка</button>
          <button type="button" data-shift-icon="car" aria-pressed="${shiftIconMode() === 'car'}" class="${shiftIconMode() === 'car' ? 'active' : ''}">🚗 Машинка</button>
        </div>
        <div id="shift-color-wrap" ${shiftIconMode() === 'car' ? '' : 'hidden'}>
          <div class="car-colors-label">Цвет машинки</div>
          <div class="car-colors" id="car-colors">
            ${SHIFT_COLORS.map((c) => {
              const on = shiftIconColor().toUpperCase() === c.value.toUpperCase();
              return `<button type="button" class="car-swatch${on ? ' selected' : ''}" style="--sw:${c.value}" data-shift-color="${c.value}" title="${c.name}" aria-label="${c.name}" aria-pressed="${on}"></button>`;
            }).join('')}
            <label class="car-swatch custom" title="Свой цвет">
              <input type="color" id="shift-color-input" value="${shiftIconColor()}" aria-label="Свой цвет">
            </label>
          </div>
        </div>
        <div id="dock-preview">${shiftDockPreviewHTML()}</div>
      </div>

      <form id="settings-form">
        <div class="card settings-group">
          <h3>Налог и топливо</h3>
          <p class="desc">Новые смены считаются по этим значениям. Импортированные смены сохраняют налог из Excel.</p>
          <div class="form-grid">
            <label class="field"><span>Ставка налога, %</span><input class="input" name="taxRate" type="number" inputmode="decimal" step="0.1" min="0" max="100" value="${round2(s.taxRate * 100)}"></label>
            <label class="field"><span>Расход, л / 100 км</span><input class="input" name="fuelConsumption" type="number" inputmode="decimal" step="0.1" min="0" value="${round2(s.fuelConsumption)}"></label>
            <label class="field"><span>Цена топлива, ₽ / л</span><input class="input" name="fuelPrice" type="number" inputmode="decimal" step="0.01" min="0" value="${round2(s.fuelPrice)}"></label>
          </div>
        </div>

        <div class="card settings-group">
          <h3>Цели</h3>
          <p class="desc">Планка для прогресса на дашборде.</p>
          <div class="form-grid">
            <label class="field"><span>Доход в час, ₽</span><input class="input" name="goalHour" type="number" inputmode="decimal" step="1" min="0" value="${s.goalHour}"></label>
            <label class="field"><span>Доход в месяц, ₽</span><input class="input" name="goalMonth" type="number" inputmode="decimal" step="1" min="0" value="${s.goalMonth}"></label>
            <label class="field"><span>Пробег в месяц, км</span><input class="input" name="goalKm" type="number" inputmode="decimal" step="1" min="0" value="${s.goalKm}"></label>
          </div>
          <button class="btn btn-primary btn-block mt12" type="submit">Сохранить настройки</button>
        </div>
      </form>

      <div class="card settings-group">
        <h3>Данные</h3>
        <p class="desc">Данные хранятся только в этом браузере. Установите приложение на домашний экран — так браузер реже очищает хранилище. Раз в неделю скачивайте резервную копию.</p>
        <div class="settings-actions">
          <button class="btn btn-ghost" type="button" id="import-xlsx">📥 Импортировать Excel</button>
          <button class="btn btn-ghost" type="button" id="import-json">📥 Импортировать JSON</button>
          <button class="btn btn-ghost" type="button" id="export-xlsx">📊 Скачать Excel</button>
          <button class="btn btn-ghost" type="button" id="export-json">💾 Скачать резервную копию</button>
          <button class="btn btn-ghost" type="button" id="template-xlsx">📄 Скачать шаблон Excel</button>
          <button class="btn btn-danger-ghost" type="button" id="clear-data">Очистить все данные</button>
        </div>
        <div class="divider"></div>
        <p class="settings-note">Импорт Excel понимает листы «Смены», «Заказы», «Выплаты» и «Настройки» из файла, который мы делали. При импорте можно заменить данные или добавить к текущим.</p>
      </div>

      <div class="card settings-group">
        <h3>Приложение</h3>
        <p class="desc">Можно установить на домашний экран и открывать как обычное приложение.</p>
        <div class="settings-actions">
          <button class="btn btn-gold" type="button" id="install-app">📲 Установить на телефон</button>
          <button class="btn btn-ghost" type="button" id="about-app">ℹ️ О приложении</button>
        </div>
        ${isIOS && !standalone ? `<p class="settings-note mt12">На iPhone: откройте сайт в Safari → «Поделиться» → «На экран Домой».</p>` : ''}
        <p class="settings-note mt12">Версия 1.3 · офлайн-режим · без сервера</p>
      </div>`;
  }

  function syncShiftIconUI() {
    const mode = shiftIconMode();
    $$('[data-shift-icon]').forEach((b) => {
      const on = b.dataset.shiftIcon === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const wrap = document.getElementById('shift-color-wrap');
    if (wrap) wrap.hidden = mode !== 'car';
    const color = shiftIconColor().toUpperCase();
    $$('[data-shift-color]').forEach((b) => {
      const on = String(b.dataset.shiftColor).toUpperCase() === color;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const input = document.getElementById('shift-color-input');
    if (input) input.value = shiftIconColor();
    const preview = document.getElementById('dock-preview');
    if (preview) preview.innerHTML = shiftDockPreviewHTML();
  }

  function afterSettings() {
    const form = document.getElementById('settings-form');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      state.settings.taxRate = Math.max(0, Math.min(1, num(fd.get('taxRate')) / 100));
      state.settings.fuelConsumption = Math.max(0, num(fd.get('fuelConsumption')));
      state.settings.fuelPrice = Math.max(0, num(fd.get('fuelPrice')));
      state.settings.goalHour = Math.max(0, num(fd.get('goalHour')));
      state.settings.goalMonth = Math.max(0, num(fd.get('goalMonth')));
      state.settings.goalKm = Math.max(0, num(fd.get('goalKm')));
      saveState();
      toast('Настройки сохранены');
      render();
    });
    document.getElementById('import-xlsx')?.addEventListener('click', () => pickFile('.xlsx,.xls', importExcel));
    document.getElementById('import-json')?.addEventListener('click', () => pickFile('.json,application/json', importJSON));
    document.getElementById('export-xlsx')?.addEventListener('click', () => exportExcel(false));
    document.getElementById('export-json')?.addEventListener('click', exportJSON);
    document.getElementById('template-xlsx')?.addEventListener('click', () => exportExcel(true));
    document.getElementById('clear-data')?.addEventListener('click', clearAllData);
    document.getElementById('install-app')?.addEventListener('click', installApp);
    document.getElementById('about-app')?.addEventListener('click', showAbout);
    $$('[data-theme-pref]').forEach((b) => b.addEventListener('click', () => setThemePref(b.dataset.themePref)));

    document.getElementById('shift-icon-seg')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-shift-icon]');
      if (!btn) return;
      state.settings.shiftButtonIcon = btn.dataset.shiftIcon === 'car' ? 'car' : 'arrow';
      saveState();
      syncShiftIconUI();
    });
    document.getElementById('car-colors')?.addEventListener('click', (e) => {
      const sw = e.target.closest('[data-shift-color]');
      if (!sw) return;
      state.settings.shiftButtonColor = sw.dataset.shiftColor;
      saveState();
      syncShiftIconUI();
    });
    document.getElementById('shift-color-input')?.addEventListener('input', (e) => {
      const v = e.target.value;
      if (!/^#[0-9a-f]{6}$/i.test(v)) return;
      state.settings.shiftButtonColor = v.toUpperCase();
      saveState();
      syncShiftIconUI();
    });
  }

  /* ---------------- modals ---------------- */

  function openModal(html, opts = {}) {
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
    root.classList.add('open');
    document.body.classList.add('modal-open');
    const backdrop = root.querySelector('.modal-backdrop');
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
    $$('[data-close]', root).forEach((b) => b.addEventListener('click', closeModal));
    return root;
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.innerHTML = '';
    root.classList.remove('open');
    document.body.classList.remove('modal-open');
  }

  function confirmDialog({ title, message, confirmText = 'OK', danger = false }) {
    return new Promise((resolve) => {
      const root = document.getElementById('modal-root');
      root.innerHTML = `<div class="modal-backdrop"><div class="modal" style="max-width:430px" role="dialog" aria-modal="true">
        <div class="modal-header"><h2>${esc(title)}</h2><button class="modal-close" type="button" data-no>×</button></div>
        <div class="modal-body"><p class="muted" style="margin:0;line-height:1.5">${message}</p></div>
        <div class="modal-footer"><div class="spacer"></div><button class="btn btn-ghost" type="button" data-no>Отмена</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-yes>${esc(confirmText)}</button></div>
      </div></div>`;
      root.classList.add('open');
      document.body.classList.add('modal-open');
      const done = (v) => {
        root.innerHTML = '';
        root.classList.remove('open');
        document.body.classList.remove('modal-open');
        resolve(v);
      };
      $$('[data-yes]', root).forEach((b) => b.addEventListener('click', () => done(true)));
      $$('[data-no]', root).forEach((b) => b.addEventListener('click', () => done(false)));
      root.querySelector('.modal-backdrop')?.addEventListener('click', (e) => { if (e.target.classList.contains('modal-backdrop')) done(false); });
    });
  }

  function pickFile(accept, handler) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (file) handler(file);
      input.remove();
    });
    input.click();
  }

  /* ---------------- shift form ---------------- */

  function openShiftModal(id, prefill) {
    const shift = id ? state.shifts.find((s) => s.id === id) : null;
    const last = state.shifts.slice().sort(sortShiftsDesc)[0];
    const defaults = shift || {
      date: todayISO(),
      service: last?.service || 'Яндекс Еда',
      start: last?.start || '12:00',
      end: last?.end || '16:00',
      orders: 0,
      km: 0,
      remuneration: 0,
      bonuses: 0,
      tips: 0,
      corrections: 0,
      otherExpenses: 0,
      slotId: '',
      note: '',
      ...(prefill || {})
    };
    let manualTax = shift ? shift.taxOverride != null : false;
    const rate = num(state.settings.taxRate);
    const initialAccrued = round2(num(defaults.remuneration) + num(defaults.bonuses) + num(defaults.tips) + num(defaults.corrections));
    const initialTax = manualTax ? Math.abs(num(shift.taxOverride)) : round2(initialAccrued * rate);

    const serviceOpts = Array.from(new Set([...SERVICES, ...state.shifts.map((s) => s.service).filter(Boolean)]));
    const root = openModal(`
      <form id="shift-form" class="form">
        <div class="modal-header"><h2>${shift ? 'Смена' : 'Новая смена'}</h2><button class="modal-close" type="button" data-close>×</button></div>
        <div class="modal-body">
          <div class="form-grid">
            <label class="field"><span>Дата</span><input class="input" name="date" type="date" required value="${esc(defaults.date)}"></label>
            <label class="field"><span>Сервис</span><select class="select" name="service">${serviceOpts.map((s) => `<option ${s === defaults.service ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            <label class="field"><span>Начало</span><input class="input" name="start" type="time" required value="${esc(hm(defaults.start))}"></label>
            <label class="field"><span>Конец</span><input class="input" name="end" type="time" required value="${esc(hm(defaults.end))}"></label>
            <label class="field"><span>Заказов</span><input class="input" name="orders" type="number" inputmode="numeric" min="0" step="1" value="${num(defaults.orders)}"></label>
            <label class="field"><span>Км</span><input class="input" name="km" type="number" inputmode="decimal" min="0" step="0.1" value="${num(defaults.km)}"></label>
            <label class="field"><span>Вознаграждение, ₽</span><input class="input" name="remuneration" type="number" inputmode="decimal" step="0.01" value="${num(defaults.remuneration)}"></label>
            <label class="field"><span>Бонусы, ₽</span><input class="input" name="bonuses" type="number" inputmode="decimal" step="0.01" value="${num(defaults.bonuses)}"></label>
            <label class="field"><span>Чаевые, ₽</span><input class="input" name="tips" type="number" inputmode="decimal" step="0.01" value="${num(defaults.tips)}"></label>
            <label class="field"><span>Корректировки, ₽</span><input class="input" name="corrections" type="number" inputmode="decimal" step="0.01" value="${num(defaults.corrections)}"></label>
            <label class="field"><span>Прочие расходы, ₽</span><input class="input" name="otherExpenses" type="number" inputmode="decimal" step="0.01" value="${num(defaults.otherExpenses)}"><span class="field-hint-warn" id="other-warn" hidden></span></label>
            <label class="field"><span>Налог, ₽ <button class="linkbtn" type="button" id="tax-auto">авто</button></span><input class="input" name="tax" type="number" inputmode="decimal" step="0.01" value="${round2(initialTax)}"></label>
            <label class="field"><span>ID слота</span><input class="input" name="slotId" type="text" value="${esc(defaults.slotId || '')}" placeholder="необязательно"></label>
            <label class="field"><span>Заметка</span><input class="input" name="note" type="text" value="${esc(defaults.note || '')}" placeholder="необязательно"></label>
          </div>
          <div class="form-summary" id="shift-summary"></div>
        </div>
        <div class="modal-footer">
          ${shift ? '<button class="btn btn-danger-ghost" type="button" id="delete-shift">Удалить</button>' : ''}
          <div class="spacer"></div>
          <button class="btn btn-ghost" type="button" data-close>Отмена</button>
          <button class="btn btn-primary" type="submit">Сохранить</button>
        </div>
      </form>`, { wide: true });

    const form = root.querySelector('#shift-form');
    const summary = root.querySelector('#shift-summary');
    const taxInput = form.elements.namedItem('tax');

    const read = () => ({
      date: form.elements.namedItem('date').value,
      service: form.elements.namedItem('service').value,
      start: form.elements.namedItem('start').value,
      end: form.elements.namedItem('end').value,
      orders: Math.max(0, Math.round(num(form.elements.namedItem('orders').value))),
      km: Math.max(0, num(form.elements.namedItem('km').value)),
      remuneration: round2(num(form.elements.namedItem('remuneration').value)),
      bonuses: round2(num(form.elements.namedItem('bonuses').value)),
      tips: round2(num(form.elements.namedItem('tips').value)),
      corrections: round2(num(form.elements.namedItem('corrections').value)),
      otherExpenses: round2(num(form.elements.namedItem('otherExpenses').value)),
      slotId: clean(form.elements.namedItem('slotId').value),
      note: clean(form.elements.namedItem('note').value)
    });

    const update = () => {
      const raw = read();
      if (!manualTax) {
        const accrued = round2(raw.remuneration + raw.bonuses + raw.tips + raw.corrections);
        taxInput.value = round2(accrued * rate);
      }
      const taxVal = Math.abs(num(taxInput.value));
      const t = calcShift({ ...raw, taxOverride: taxVal }, state.settings);
      summary.innerHTML = `
        <div class="fs-item main"><span>На руки</span><b>${fmtMoney(t.net, 2)}</b></div>
        <div class="fs-item"><span>Начислено</span><b>${fmtMoney(t.accrued, 2)}</b></div>
        <div class="fs-item"><span>Налог</span><b>${fmtMoney(t.tax, 2)}</b></div>
        <div class="fs-item"><span>Топливо</span><b>${fmtMoney(t.fuel, 2)}</b></div>
        <div class="fs-item"><span>Часы</span><b>${fmtHours(t.hours)} ч</b></div>
        <div class="fs-item"><span>₽ / час</span><b>${fmtMoney(t.perHour)}</b></div>`;
      const warnEl = root.querySelector('#other-warn');
      if (warnEl) {
        const show = raw.otherExpenses > 0 && raw.km > 0;
        warnEl.hidden = !show;
        if (show) {
          warnEl.textContent = `Топливо уже посчитано отдельно: ${fmtMoney(t.fuel, 2)}. Если ${fmtMoney(raw.otherExpenses, 2)} — это тоже бензин, расходы задвоятся.`;
        }
      }
    };

    form.addEventListener('input', (e) => {
      if (e.target === taxInput) manualTax = true;
      update();
    });
    root.querySelector('#tax-auto')?.addEventListener('click', () => {
      manualTax = false;
      update();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = read();
      if (!raw.date || !raw.service || !raw.start || !raw.end) {
        toast('Заполните дату, сервис и время', 'error');
        return;
      }
      if (raw.start === raw.end) toast('Начало и конец совпадают — часы будут 0', 'error');
      const s = {
        ...raw,
        id: shift?.id || uid(),
        taxOverride: manualTax ? Math.abs(num(taxInput.value)) : null,
        importNumber: shift?.importNumber != null ? shift.importNumber : null,
        createdAt: shift?.createdAt || Date.now(),
        updatedAt: Date.now()
      };
      if (shift) {
        state.shifts = state.shifts.map((x) => (x.id === shift.id ? s : x));
      } else {
        state.shifts.push(s);
      }
      saveState();
      closeModal();
      render();
      toast(shift ? 'Смена обновлена' : 'Смена добавлена');
    });

    root.querySelector('#delete-shift')?.addEventListener('click', () => deleteShift(shift.id));
    update();
  }

  /* ---------------- payout form ---------------- */

  function openPayoutModal(id) {
    const payout = id ? state.payouts.find((p) => p.id === id) : null;
    const last = state.payouts.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    const d = payout || {
      date: todayISO(),
      service: last?.service || 'Яндекс Еда',
      amount: 0,
      method: 'Карта',
      type: 'Выплата',
      status: 'Получено',
      period: ''
    };
    const root = openModal(`
      <form id="payout-form" class="form">
        <div class="modal-header"><h2>${payout ? 'Выплата' : 'Новая выплата'}</h2><button class="modal-close" type="button" data-close>×</button></div>
        <div class="modal-body">
          <div class="form-grid">
            <label class="field"><span>Дата</span><input class="input" name="date" type="date" required value="${esc(d.date)}"></label>
            <label class="field"><span>Сервис</span><select class="select" name="service">${SERVICES.map((s) => `<option ${s === d.service ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            <label class="field"><span>Сумма, ₽</span><input class="input" name="amount" type="number" inputmode="decimal" step="0.01" required value="${num(d.amount)}"></label>
            <label class="field"><span>Способ</span><select class="select" name="method">${METHODS.map((s) => `<option ${s === d.method ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            <label class="field"><span>Тип</span><select class="select" name="type">${TYPES.map((s) => `<option ${s === d.type ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            <label class="field"><span>Статус</span><select class="select" name="status">${STATUSES.map((s) => `<option ${s === d.status ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            <label class="field full"><span>За период / комментарий</span><input class="input" name="period" type="text" value="${esc(d.period || '')}" placeholder="например, за 24–30 ноября"></label>
          </div>
        </div>
        <div class="modal-footer">
          ${payout ? '<button class="btn btn-danger-ghost" type="button" id="delete-payout">Удалить</button>' : ''}
          <div class="spacer"></div>
          <button class="btn btn-ghost" type="button" data-close>Отмена</button>
          <button class="btn btn-primary" type="submit">Сохранить</button>
        </div>
      </form>`, {});
    const form = root.querySelector('#payout-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const amount = round2(num(fd.get('amount')));
      if (!fd.get('date') || !fd.get('service') || !amount) {
        toast('Заполните дату, сервис и сумму', 'error');
        return;
      }
      const p = {
        id: payout?.id || uid(),
        date: fd.get('date'),
        service: fd.get('service'),
        amount,
        method: fd.get('method'),
        type: fd.get('type'),
        status: fd.get('status'),
        period: clean(fd.get('period')),
        updatedAt: Date.now()
      };
      if (payout) state.payouts = state.payouts.map((x) => (x.id === payout.id ? p : x));
      else state.payouts.push(p);
      saveState();
      closeModal();
      render();
      toast(payout ? 'Выплата обновлена' : 'Выплата добавлена');
    });
    root.querySelector('#delete-payout')?.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Удалить выплату?', message: 'Запись будет удалена.', confirmText: 'Удалить', danger: true });
      if (!ok) return;
      state.payouts = state.payouts.filter((x) => x.id !== payout.id);
      saveState();
      closeModal();
      render();
      toast('Выплата удалена');
    });
  }

  /* ---------------- import ---------------- */

  function sheetRows(ws) {
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
  }

  function normHeader(v) {
    return String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function findHeader(rows, required) {
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const h = (rows[i] || []).map(normHeader);
      if (required.every((k) => h.some((x) => x.includes(k)))) return i;
    }
    return -1;
  }

  function findCol(headers, exacts, includes) {
    for (const e of exacts || []) {
      const i = headers.indexOf(e);
      if (i >= 0) return i;
    }
    for (const inc of includes || []) {
      const i = headers.findIndex((h) => h.includes(inc));
      if (i >= 0) return i;
    }
    return -1;
  }

  function parseDateCell(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !Number.isNaN(v.getTime())) {
      return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
    }
    if (typeof v === 'number' && Number.isFinite(v)) {
      try {
        const d = XLSX.SSF.parse_date_code(v);
        if (d && d.y) return `${d.y}-${pad2(d.m)}-${pad2(d.d)}`;
      } catch (e) {}
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})/);
    if (m) {
      let y = Number(m[3]);
      if (y < 100) y += 2000;
      return `${y}-${pad2(Number(m[2]))}-${pad2(Number(m[1]))}`;
    }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return null;
  }

  function parseTimeCell(v) {
    if (v == null || v === '') return '';
    const build = (totalSec) => {
      let sec = Math.round(totalSec) % 86400;
      if (sec < 0) sec += 86400;
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      return s ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(h)}:${pad2(m)}`;
    };
    if (typeof v === 'number' && Number.isFinite(v)) {
      return build((v % 1) * 86400);
    }
    if (v instanceof Date && !Number.isNaN(v.getTime())) {
      return build(v.getHours() * 3600 + v.getMinutes() * 60 + v.getSeconds());
    }
    const m = String(v).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) {
      return `${pad2(Number(m[1]))}:${m[2]}${m[3] && m[3] !== '00' ? ':' + m[3] : ''}`;
    }
    return '';
  }

  function isTotalRow(row) {
    return row.some((v) => typeof v === 'string' && /итого/i.test(v));
  }

  function parseSettingsSheet(ws) {
    const rows = sheetRows(ws);
    const out = {};
    const get = (needle) => {
      for (const row of rows) {
        const a = normHeader(row[0]);
        if (a.includes(needle)) return row[1];
      }
      return null;
    };
    let tax = get('ставка налога');
    if (tax != null) {
      let v = parseNum(tax);
      if (v > 1) v /= 100;
      out.taxRate = v;
    }
    const cons = get('расход топлива');
    if (cons != null) out.fuelConsumption = round2(parseNum(cons));
    const price = get('цена топлива');
    if (price != null) out.fuelPrice = round2(parseNum(price));
    const gh = get('доход в час');
    if (gh != null) out.goalHour = parseNum(gh);
    const gm = get('доход в месяц');
    if (gm != null) out.goalMonth = parseNum(gm);
    const gk = get('пробег в месяц');
    if (gk != null) out.goalKm = parseNum(gk);
    return out;
  }

  function parseYearSheet(ws) {
    const rows = sheetRows(ws);
    for (const row of rows) {
      if (row.some((v) => typeof v === 'string' && v.includes('Год отчёта'))) {
        const y = parseNum(row[1]);
        if (y >= 2000 && y <= 2100) return y;
      }
    }
    const b4 = ws['B4'] ? parseNum(ws['B4'].v) : 0;
    return b4 >= 2000 && b4 <= 2100 ? b4 : null;
  }

  function parseShiftsSheet(ws) {
    const rows = sheetRows(ws);
    const hi = findHeader(rows, ['дата', 'сервис', 'начало']);
    if (hi < 0) return [];
    const headers = rows[hi].map(normHeader);
    const C = {
      number: findCol(headers, ['№'], []),
      date: findCol(headers, ['дата'], []),
      service: findCol(headers, ['сервис'], []),
      start: findCol(headers, ['начало'], []),
      end: findCol(headers, ['конец'], []),
      orders: findCol(headers, ['заказов'], []),
      km: findCol(headers, ['км'], []),
      remuneration: findCol(headers, [], ['вознагра']),
      bonuses: findCol(headers, [], ['бонус']),
      tips: findCol(headers, [], ['чаев']),
      corrections: findCol(headers, [], ['коррект']),
      tax: findCol(headers, [], ['налог']),
      other: findCol(headers, [], ['прочие']),
      slot: findCol(headers, [], ['слота']),
      note: findCol(headers, [], ['замет'])
    };
    const out = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const row = rows[i] || [];
      if (isTotalRow(row)) continue;
      const date = parseDateCell(row[C.date]);
      const service = clean(row[C.service]);
      if (!date || !service) continue;
      const start = parseTimeCell(row[C.start]);
      const end = parseTimeCell(row[C.end]);
      if (!start || !end) continue;
      const taxRaw = row[C.tax];
      const taxOverride = taxRaw == null || taxRaw === '' ? null : Math.abs(parseNum(taxRaw));
      out.push({
        id: uid(),
        date,
        service,
        start,
        end,
        orders: Math.max(0, Math.round(parseNum(row[C.orders]))),
        km: Math.max(0, parseNum(row[C.km])),
        remuneration: round2(parseNum(row[C.remuneration])),
        bonuses: round2(parseNum(row[C.bonuses])),
        tips: round2(parseNum(row[C.tips])),
        corrections: round2(parseNum(row[C.corrections])),
        otherExpenses: round2(parseNum(row[C.other])),
        taxOverride,
        slotId: clean(row[C.slot]),
        note: clean(row[C.note]),
        importNumber: C.number >= 0 ? (parseNum(row[C.number]) || null) : null
      });
    }
    return out;
  }

  function parsePayoutsSheet(ws) {
    const rows = sheetRows(ws);
    const hi = findHeader(rows, ['дата', 'сервис', 'сумма']);
    if (hi < 0) return [];
    const headers = rows[hi].map(normHeader);
    const C = {
      date: findCol(headers, ['дата'], []),
      service: findCol(headers, ['сервис'], []),
      amount: findCol(headers, [], ['сумма']),
      method: findCol(headers, [], ['способ']),
      type: findCol(headers, [], ['тип']),
      period: findCol(headers, [], ['период', 'коммент']),
      status: findCol(headers, [], ['статус'])
    };
    const out = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const row = rows[i] || [];
      if (isTotalRow(row)) continue;
      const date = parseDateCell(row[C.date]);
      const service = clean(row[C.service]);
      const amount = round2(parseNum(row[C.amount]));
      if (!date || !service || !amount) continue;
      let status = clean(row[C.status]) || 'Получено';
      if (!STATUSES.includes(status)) status = 'Получено';
      out.push({
        id: uid(),
        date,
        service,
        amount,
        method: clean(row[C.method]) || 'Карта',
        type: clean(row[C.type]) || 'Выплата',
        period: clean(row[C.period]),
        status
      });
    }
    return out;
  }

  function parseOrdersSheet(ws) {
    const rows = sheetRows(ws);
    const hi = findHeader(rows, ['дата', 'смена']);
    if (hi < 0) return [];
    const headers = rows[hi].map(normHeader);
    const C = {
      date: findCol(headers, ['дата'], []),
      shiftNumber: findCol(headers, [], ['смена']),
      time: findCol(headers, [], ['время']),
      service: findCol(headers, ['сервис'], []),
      place: findCol(headers, [], ['заведение']),
      amount: findCol(headers, [], ['сумма заказа', 'сумма']),
      surcharge: findCol(headers, [], ['доплата']),
      tips: findCol(headers, [], ['чаев']),
      km: findCol(headers, ['км'], []),
      total: findCol(headers, [], ['итого']),
      note: findCol(headers, [], ['замет'])
    };
    const out = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const row = rows[i] || [];
      if (isTotalRow(row)) continue;
      const date = parseDateCell(row[C.date]);
      const amount = round2(parseNum(row[C.amount]));
      if (!date || !amount) continue;
      out.push({
        id: uid(),
        date,
        shiftNumber: parseNum(row[C.shiftNumber]) || null,
        time: parseTimeCell(row[C.time]),
        service: clean(row[C.service]),
        place: clean(row[C.place]),
        amount,
        surchargePct: parseNum(row[C.surcharge]),
        tips: round2(parseNum(row[C.tips])),
        km: parseNum(row[C.km]),
        total: round2(parseNum(row[C.total]) || amount),
        note: clean(row[C.note])
      });
    }
    return out;
  }

  function parseWorkbook(wb) {
    const out = { shifts: [], orders: [], payouts: [], settings: {}, year: null };
    if (wb.Sheets['Настройки']) out.settings = parseSettingsSheet(wb.Sheets['Настройки']);
    if (wb.Sheets['Дашборд']) out.year = parseYearSheet(wb.Sheets['Дашборд']);
    if (wb.Sheets['Смены']) out.shifts = parseShiftsSheet(wb.Sheets['Смены']);
    if (wb.Sheets['Заказы']) out.orders = parseOrdersSheet(wb.Sheets['Заказы']);
    if (wb.Sheets['Выплаты']) out.payouts = parsePayoutsSheet(wb.Sheets['Выплаты']);
    return out;
  }

  async function importExcel(file) {
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      const parsed = parseWorkbook(wb);
      if (!parsed.shifts.length && !parsed.payouts.length) {
        toast('В файле не найдены смены или выплаты', 'error');
        return;
      }
      const mode = await askImportMode(parsed);
      if (!mode) return;
      if (mode === 'replace') {
        state.shifts = parsed.shifts;
        state.payouts = parsed.payouts;
        state.orders = parsed.orders;
        if (parsed.settings && Object.keys(parsed.settings).length) Object.assign(state.settings, parsed.settings);
        if (parsed.year) state.settings.year = parsed.year;
        else if (parsed.shifts.length) state.settings.year = Number(parsed.shifts[0].date.slice(0, 4));
      } else {
        mergeImported(parsed);
        if (parsed.year && !state.shifts.length) state.settings.year = parsed.year;
      }
      shiftFilter.year = String(state.settings.year || currentYear());
      orderFilter.year = shiftFilter.year;
      shiftFilter.month = 'all';
      orderFilter.month = 'all';
      saveState();
      closeModal();
      render();
      toast(`Импортировано: ${parsed.shifts.length} смен, ${parsed.payouts.length} выплат`);
    } catch (e) {
      console.error(e);
      toast('Не удалось прочитать файл. Нужен .xlsx из этой таблицы.', 'error');
    }
  }

  function mergeImported(parsed) {
    const skey = (s) => [s.date, s.service, s.start, s.end, round2(s.remuneration)].join('|');
    const existing = new Set(state.shifts.map(skey));
    for (const s of parsed.shifts) {
      const k = skey(s);
      if (!existing.has(k)) { state.shifts.push(s); existing.add(k); }
    }
    const pkey = (p) => [p.date, p.service, round2(p.amount), p.type].join('|');
    const pexisting = new Set(state.payouts.map(pkey));
    for (const p of parsed.payouts) {
      const k = pkey(p);
      if (!pexisting.has(k)) { state.payouts.push(p); pexisting.add(k); }
    }
    const okey = (o) => [o.date, o.shiftNumber, o.place, round2(o.amount)].join('|');
    const oexisting = new Set(state.orders.map(okey));
    for (const o of parsed.orders) {
      const k = okey(o);
      if (!oexisting.has(k)) { state.orders.push(o); oexisting.add(k); }
    }
  }

  function askImportMode(parsed) {
    return new Promise((resolve) => {
      const root = document.getElementById('modal-root');
      root.innerHTML = `<div class="modal-backdrop"><div class="modal" style="max-width:480px" role="dialog" aria-modal="true">
        <div class="modal-header"><h2>Импорт из Excel</h2><button class="modal-close" type="button" data-no>×</button></div>
        <div class="modal-body">
          <p style="margin:0 0 8px"><b>Найдено:</b> ${parsed.shifts.length} смен, ${parsed.payouts.length} выплат, ${parsed.orders.length} заказов.</p>
          <p class="muted" style="margin:0;line-height:1.5">«Заменить» — удалит текущие данные и поставит данные из файла. «Добавить» — оставит текущие и добавит новые, без точных дублей.</p>
        </div>
        <div class="modal-footer"><div class="spacer"></div><button class="btn btn-ghost" type="button" data-no>Отмена</button><button class="btn btn-ghost" type="button" data-merge>Добавить</button><button class="btn btn-primary" type="button" data-replace>Заменить</button></div>
      </div></div>`;
      root.classList.add('open');
      document.body.classList.add('modal-open');
      const done = (v) => {
        root.innerHTML = '';
        root.classList.remove('open');
        document.body.classList.remove('modal-open');
        resolve(v);
      };
      $$('[data-replace]', root).forEach((b) => b.addEventListener('click', () => done('replace')));
      $$('[data-merge]', root).forEach((b) => b.addEventListener('click', () => done('merge')));
      $$('[data-no]', root).forEach((b) => b.addEventListener('click', () => done(null)));
      root.querySelector('.modal-backdrop')?.addEventListener('click', (e) => { if (e.target.classList.contains('modal-backdrop')) done(null); });
    });
  }

  function parseNum(v) {
    return num(v);
  }

  /* ---------------- export ---------------- */

  function exportJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, `Финансы_подработки_${state.settings.year || currentYear()}_backup.json`);
    toast('Резервная копия скачана');
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function exportExcel(template = false) {
    const wb = XLSX.utils.book_new();
    const shifts = template ? [] : state.shifts.slice().sort(sortShiftsDesc);
    const payouts = template ? [] : state.payouts.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const orders = template ? [] : state.orders.slice();

    const shiftHeaders = ['№', 'Дата', 'День', 'Сервис', 'Начало', 'Конец', 'Часов', 'Заказов', 'Км', 'Вознаграждение, ₽', 'Бонусы, ₽', 'Чаевые, ₽', 'Корректировки, ₽', 'Итого начислено, ₽', 'Налог, ₽', 'Топливо, ₽', 'Прочие расходы, ₽', 'На руки, ₽', '₽/час', '₽/км', '₽/заказ', 'ID слота', 'Заметки'];
    const shiftRows = [shiftHeaders, ...shifts.map((s, i) => {
      const c = calcShift(s);
      return [i + 1, fmtDate(s.date), weekday(s.date), s.service, s.start, s.end, c.hours, num(s.orders), num(s.km), c.accrued, num(s.bonuses), num(s.tips), num(s.corrections), c.accrued, c.tax, c.fuel, c.other, c.net, round2(c.perHour), round2(c.perKm), round2(c.perOrder), s.slotId || '', s.note || ''];
    })];
    const wsShifts = XLSX.utils.aoa_to_sheet(shiftRows);
    wsShifts['!cols'] = [5, 12, 7, 17, 8, 8, 8, 9, 8, 14, 11, 10, 13, 15, 11, 11, 13, 12, 10, 10, 10, 14, 26].map((w) => ({ wch: w }));
    if (!template) wsShifts['!autofilter'] = { ref: `A1:W${Math.max(1, shiftRows.length)}` };
    XLSX.utils.book_append_sheet(wb, wsShifts, 'Смены');

    const payoutHeaders = ['Дата', 'Сервис', 'Сумма, ₽', 'Способ', 'Тип', 'За период / комментарий', 'Статус'];
    const payoutRows = [payoutHeaders, ...payouts.map((p) => [fmtDate(p.date), p.service, num(p.amount), p.method || 'Карта', p.type || 'Выплата', p.period || '', p.status || 'Получено'])];
    const wsPayouts = XLSX.utils.aoa_to_sheet(payoutRows);
    wsPayouts['!cols'] = [12, 17, 13, 10, 12, 30, 12].map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, wsPayouts, 'Выплаты');

    const orderHeaders = ['Дата', 'Смена №', 'Время', 'Сервис', 'Заведение', 'Сумма заказа, ₽', 'Доплата, %', 'Чаевые, ₽', 'Км', 'Итого, ₽', 'Заметка'];
    const orderRows = [orderHeaders, ...orders.map((o) => [fmtDate(o.date), o.shiftNumber || '', o.time || '', o.service || '', o.place || '', num(o.amount), num(o.surchargePct), num(o.tips), num(o.km), num(o.total != null ? o.total : o.amount), o.note || ''])];
    const wsOrders = XLSX.utils.aoa_to_sheet(orderRows);
    wsOrders['!cols'] = [12, 9, 8, 17, 22, 15, 10, 10, 7, 11, 26].map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, wsOrders, 'Заказы');

    const s = state.settings;
    const settingsRows = [
      ['Параметр', 'Значение'],
      ['Ставка налога, %', round2(s.taxRate * 100)],
      ['Расход топлива, л / 100 км', s.fuelConsumption],
      ['Цена топлива, ₽ / л', s.fuelPrice],
      ['Цель: доход в час, ₽', s.goalHour],
      ['Цель: доход в месяц, ₽', s.goalMonth],
      ['Цель: пробег в месяц, км', s.goalKm],
      ['Год', s.year]
    ];
    const wsSettings = XLSX.utils.aoa_to_sheet(settingsRows);
    wsSettings['!cols'] = [{ wch: 32 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wsSettings, 'Настройки');

    const year = s.year || currentYear();
    const yearShifts = state.shifts.filter((x) => String(x.date).startsWith(String(year)));
    const t = shiftTotals(template ? [] : yearShifts);
    const dashRows = [
      ['Показатель', 'Значение'],
      ['Год', year],
      ['Смен', t.count],
      ['Часов', t.hours],
      ['Заказов', t.orders],
      ['Пробег, км', t.km],
      ['Начислено, ₽', t.accrued],
      ['Налог, ₽', t.tax],
      ['Топливо, ₽', t.fuel],
      ['Прочие расходы, ₽', t.other],
      ['На руки, ₽', t.net],
      ['₽ / час', round2(t.perHour)],
      ['₽ / км', round2(t.perKm)],
      ['₽ / заказ', round2(t.perOrder)]
    ];
    const wsDash = XLSX.utils.aoa_to_sheet(dashRows);
    wsDash['!cols'] = [{ wch: 26 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wsDash, 'Дашборд');

    if (template) {
      const help = [
        ['Как пользоваться шаблоном'],
        ['1. Заполняйте лист «Смены»: дата, сервис, начало, конец, заказы, км, вознаграждение, бонусы.'],
        ['2. Остальные колонки считаются автоматически.'],
        ['3. Лист «Выплаты» — когда деньги реально пришли.'],
        ['4. Лист «Настройки» — налог, топливо, цели.'],
        ['5. Этот файл можно импортировать обратно в приложение.']
      ];
      const wsHelp = XLSX.utils.aoa_to_sheet(help);
      wsHelp['!cols'] = [{ wch: 100 }];
      XLSX.utils.book_append_sheet(wb, wsHelp, 'Инструкция');
    }

    const filename = template ? 'Шаблон_финансы_подработки.xlsx' : `Финансы_подработки_${year}.xlsx`;
    XLSX.writeFile(wb, filename);
    toast(template ? 'Шаблон скачан' : 'Excel скачан');
  }

  async function importJSON(file) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || !Array.isArray(data.shifts)) throw new Error('bad json');
      const ok = await confirmDialog({
        title: 'Импорт резервной копии',
        message: `В файле ${data.shifts.length} смен и ${(data.payouts || []).length} выплат. Текущие данные будут заменены.`,
        confirmText: 'Заменить',
        danger: true
      });
      if (!ok) return;
      state = normalizeState(data);
      shiftFilter.year = String(state.settings.year || currentYear());
      orderFilter.year = shiftFilter.year;
      shiftFilter.month = 'all';
      orderFilter.month = 'all';
      saveState();
      render();
      toast('Резервная копия восстановлена');
    } catch (e) {
      console.error(e);
      toast('Не удалось прочитать JSON', 'error');
    }
  }

  async function clearAllData() {
    const ok = await confirmDialog({
      title: 'Очистить все данные?',
      message: 'Будут удалены все смены, выплаты, заказы и настройки. Сначала скачайте резервную копию, если она нужна.',
      confirmText: 'Очистить',
      danger: true
    });
    if (!ok) return;
    state = defaultState();
    shiftFilter.year = String(state.settings.year);
    orderFilter.year = shiftFilter.year;
    shiftFilter.month = 'all';
    orderFilter.month = 'all';
    saveState();
    render();
    toast('Данные очищены');
  }

  /* ---------------- about / install ---------------- */

  function showAbout() {
    openModal(`<div class="modal-header"><h2>О приложении</h2><button class="modal-close" type="button" data-close>×</button></div>
      <div class="modal-body">
        <p style="margin-top:0"><b>Финансы подработки</b> — учёт смен, километража и выплат для Яндекс Еды и Яндекс Доставки.</p>
        <p class="muted">Данные хранятся только в этом браузере (localStorage). Никакой сервер их не получает. Чтобы перенести данные на другое устройство, скачайте резервную копию JSON или Excel и импортируйте её там.</p>
        <p class="muted">Приложение работает офлайн после первого открытия. На iPhone добавьте его на экран «Домой» через Safari → «Поделиться».</p>
        <p class="tiny muted">Версия 1.3</p>
      </div>
      <div class="modal-footer"><div class="spacer"></div><button class="btn btn-primary" type="button" data-close>Понятно</button></div>`, {});
  }

  function showInstallHelp() {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    openModal(`<div class="modal-header"><h2>Установка на телефон</h2><button class="modal-close" type="button" data-close>×</button></div>
      <div class="modal-body">
        <p style="margin-top:0"><b>Android (Chrome):</b> откройте меню ⋮ → «Установить приложение» или «Добавить на главный экран».</p>
        <p><b>iPhone (Safari):</b> кнопка «Поделиться» → «На экран Домой».</p>
        ${isIOS ? '' : '<p class="muted">Если пункта нет — обновите страницу или откройте её в Chrome/Safari, а не во встроенном браузере мессенджера.</p>'}
        <p class="muted">После установки приложение открывается с домашнего экрана как обычное, работает офлайн, данные остаются в телефоне.</p>
      </div>
      <div class="modal-footer"><div class="spacer"></div><button class="btn btn-primary" type="button" data-close>Понятно</button></div>`, {});
  }

  async function installApp() {
    if (!installPrompt) {
      showInstallHelp();
      return;
    }
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch (e) {}
    installPrompt = null;
    render();
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    if (currentView === 'settings') render();
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    toast('Приложение установлено');
  });

  /* ---------------- boot ---------------- */

  /* Отладочный доступ: удобно проверять импорт и цифры из консоли. */
  window.finApp = {
    get state() { return state; },
    set state(v) { state = normalizeState(v); },
    get installPrompt() { return installPrompt; },
    parseWorkbook,
    importExcel,
    exportExcel,
    calcShift,
    shiftTotals,
    saveState,
    showInstallHelp,
    openOrderModal,
    orderTotal,
    startTimerAt: (iso, service) => {
      state.timer = { startedAt: new Date(iso).toISOString(), service: service || 'Яндекс Еда' };
      saveState();
      render();
    },
    render
  };

  window.addEventListener('hashchange', render);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  $$('.navbtn').forEach((b) => {
    b.addEventListener('click', () => { location.hash = b.dataset.view; });
  });

  applyTheme();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themePref() === 'auto') {
      applyTheme();
      render();
    }
  });

  if (!location.hash) history.replaceState(null, '', '#dashboard');
  render();

  // Просим браузер не вычищать данные при нехватке места.
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW failed', e));
    });
  }
})();
