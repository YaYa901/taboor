// الواجهة بتكلّم الـ API: شاشة الكاشير بتتحدّث كل ١٠ ثواني، وصفحة التذكرة
// بتتحدّث كل ١٠ ثواني، وشاشة الطابور كمان. كل الأزرار بتنفّذ طلبات حقيقية.
import { renderBoard, renderCurrent, renderStats, renderTicket, renderWaiting } from '/queue-view.js';

const csrf = document.querySelector('meta[name="csrf"]')?.content ?? '';
const shopCode = document.body.dataset.shop ?? '';
const ticketToken = document.body.dataset.ticket ?? '';
const page = document.body.dataset.page ?? '';

async function call(path, { method = 'GET', body } = {}) {
  try {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'X-CSRF-Token': csrf,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({ ok: false, message: 'حصل خطأ في الاتصال.' }));
    return { ok: response.ok && data.ok !== false, data };
  } catch {
    return { ok: false, data: { ok: false, message: 'مفيش اتصال بالسيرفر.' } };
  }
}

function toast(message, isError = false) {
  let box = document.getElementById('toast');
  if (!box) {
    box = document.createElement('p');
    box.id = 'toast';
    box.className = 'toast';
    document.body.appendChild(box);
  }
  box.textContent = message;
  box.classList.toggle('is-error', isError);
  box.classList.add('is-visible');
  clearTimeout(box._timer);
  box._timer = setTimeout(() => box.classList.remove('is-visible'), 4000);
}

// الفورمز اللي بتبعت للـ API (فتح محل، خد رقم)
document.querySelectorAll('form[data-api]').forEach((form) => {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    const payload = Object.fromEntries(new FormData(form).entries());
    const { ok, data } = await call(form.dataset.api, { method: form.dataset.method ?? 'POST', body: payload });
    if (!ok) {
      toast(data.message ?? 'مش عارف أنفّذ الطلب.', true);
      if (button) button.disabled = false;
      return;
    }
    if (form.dataset.reload) {
      window.location.reload();
      return;
    }
    if (form.dataset.redirect === 'shop') window.location.assign(`/s/${data.code}`);
    else if (form.dataset.redirect === 'ticket') window.location.assign(`/q/${shopCode}/t/${data.token}`);
    else window.location.reload();
  });
});

function paintConsole(state) {
  const current = document.getElementById('current');
  const waiting = document.getElementById('waiting');
  const stats = document.getElementById('stats');
  if (current) current.innerHTML = renderCurrent(state, { staff: true });
  if (waiting) waiting.innerHTML = renderWaiting(state, { staff: true });
  if (stats) stats.innerHTML = renderStats(state);
}

async function refreshConsole() {
  const { ok, data } = await call(`/api/shops/${shopCode}`);
  if (ok) paintConsole(data);
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || page !== 'console') return;
  const action = button.dataset.action;
  const ticketId = button.dataset.ticket;
  button.disabled = true;
  const path =
    action === 'call'
      ? `/api/shops/${shopCode}/call`
      : `/api/shops/${shopCode}/tickets/${ticketId}/${action}`;
  const { ok, data } = await call(path, { method: 'POST' });
  if (!ok) {
    toast(data.message ?? 'مش عارف أنفّذ الطلب.', true);
    button.disabled = false;
    return;
  }
  paintConsole(data);
});

async function refreshTicket() {
  const { ok, data } = await call(`/api/q/${shopCode}/t/${ticketToken}`);
  if (!ok) return;
  const card = document.getElementById('ticket-card');
  if (card) card.innerHTML = renderTicket(data);
}

async function refreshBoard() {
  const { ok, data } = await call(`/api/q/${shopCode}`);
  if (!ok) return;
  const board = document.getElementById('board');
  const waiting = document.getElementById('waiting');
  if (board) board.innerHTML = renderBoard(data);
  if (waiting) waiting.innerHTML = renderWaiting(data);
}

if (page === 'console' && shopCode) {
  setInterval(() => {
    if (!document.hidden) refreshConsole();
  }, 10000);
}

if (page === 'ticket' && shopCode && ticketToken) {
  setInterval(() => {
    if (!document.hidden) refreshTicket();
  }, 10000);
}

if (page === 'board' && shopCode) {
  setInterval(() => {
    if (!document.hidden) refreshBoard();
  }, 10000);
}

document.querySelectorAll('[data-copy]').forEach((button) => {
  button.addEventListener('click', async () => {
    const input = document.getElementById(button.dataset.copy);
    if (!input) return;
    const original = button.textContent;
    try {
      await navigator.clipboard.writeText(new URL(input.value, window.location.origin).href);
      button.textContent = 'اتنسخ';
    } catch {
      input.select();
      button.textContent = 'اختار وانسخ';
    }
    setTimeout(() => {
      button.textContent = original;
    }, 1800);
  });
});
