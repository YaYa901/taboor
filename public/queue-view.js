// رسم الطابور والتذكرة: نفس الكود بيشتغل على السيرفر (الصفحة من غير JS)
// وفي المتصفح (التحديث من الـ API كل ١٠ ثواني).

export const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const label = (ticket) => `A-${String(ticket.number).padStart(3, '0')}`;

const STATUS = {
  waiting: { text: 'مستني', className: 'is-waiting' },
  called: { text: 'اتنادى', className: 'is-called' },
  serving: { text: 'بيتخدم دلوقتي', className: 'is-serving' },
  done: { text: 'خلص', className: 'is-done' },
  no_show: { text: 'مجاش', className: 'is-noshow' },
};

export function waitText(minutes) {
  if (!minutes) return 'لسه مفيش تقدير';
  if (minutes === 1) return 'حوالي دقيقة';
  if (minutes === 2) return 'حوالي دقيقتين';
  if (minutes <= 10) return `حوالي ${minutes} دقايق`;
  return `حوالي ${minutes} دقيقة`;
}

export function renderStats(state) {
  const stats = state.stats ?? {};
  return `<div class="stat">
      <p class="stat-label">مستنيين دلوقتي</p>
      <p class="stat-value">${stats.waitingCount ?? state.waiting?.length ?? 0}</p>
    </div>
    <div class="stat">
      <p class="stat-label">خلصوا النهاردة</p>
      <p class="stat-value">${stats.servedToday ?? 0}</p>
    </div>
    <div class="stat">
      <p class="stat-label">متوسط الخدمة</p>
      <p class="stat-value">${stats.avgSeconds ? `${Math.round(stats.avgSeconds / 60) || 1} د` : '—'}</p>
      <p class="stat-note">${stats.avgSeconds ? 'محسوب من تذاكر النهاردة' : 'بيتحسب بعد أول تذكرة'}</p>
    </div>
    <div class="stat">
      <p class="stat-label">الانتظار المتوقع</p>
      <p class="stat-value">${stats.estimatedWaitMinutes ? `${stats.estimatedWaitMinutes} د` : '—'}</p>
      <p class="stat-note">لآخر واحد في الطابور</p>
    </div>`;
}

export function renderCurrent(state, { staff = false } = {}) {
  const serving = state.serving;
  const called = state.called;
  const active = serving ?? called;
  if (!active) {
    return `<div class="now-empty">
      <p class="now-label">الرقم اللي بيتنادى</p>
      <p class="now-number">—</p>
      <p class="muted small">${staff ? 'اضغط «نادي اللي بعده» لما حد ييجي.' : 'مفيش حد بيتخدم دلوقتي.'}</p>
      ${
        staff && (state.waiting?.length ?? 0) > 0
          ? '<button class="button" data-action="call">نادي اللي بعده</button>'
          : ''
      }
    </div>`;
  }
  const actions = staff
    ? `<div class="now-actions">
        ${called && !serving ? `<button class="button" data-action="start" data-ticket="${esc(called.id)}">بدأت خدمته</button>` : ''}
        ${serving ? `<button class="button" data-action="done" data-ticket="${esc(serving.id)}">خلص</button>` : ''}
        <button class="button button-quiet" data-action="no_show" data-ticket="${esc(active.id)}">مجاش</button>
      </div>`
    : '';
  return `<div class="now">
    <p class="now-label">${serving ? 'بيتخدم دلوقتي' : 'اتنادى دلوقتي'}</p>
    <p class="now-number">${esc(label(active))}</p>
    <p class="now-name">${esc(active.name)}</p>
    <span class="chip ${serving ? 'is-serving' : 'is-called'}">${serving ? 'قيد الخدمة' : 'في انتظار الدخول'}</span>
    ${actions}
  </div>`;
}

export function renderWaiting(state, { staff = false } = {}) {
  const waiting = state.waiting ?? [];
  if (!waiting.length) {
    return `<p class="empty">مفيش حد مستني دلوقتي.</p>`;
  }
  return `<ol class="waiting">${waiting
    .map(
      (ticket, index) => `<li class="wait-row${index === 0 ? ' is-next' : ''}">
        <span class="wait-number">${esc(label(ticket))}</span>
        <span class="wait-name">${esc(ticket.name)}</span>
        <span class="chip is-waiting">مستني</span>
        ${staff ? `<button class="link-button danger small" data-action="no_show" data-ticket="${esc(ticket.id)}">مجاش</button>` : ''}
      </li>`
    )
    .join('')}</ol>`;
}

export function renderBoard(state) {
  return `<div class="board">
    <div class="board-now">
      <p class="board-label">بيتخدم دلوقتي</p>
      <p class="board-number">${state.serving ? esc(label(state.serving)) : state.called ? esc(label(state.called)) : '—'}</p>
    </div>
    <div class="board-side">
      <p class="board-label">مستنيين</p>
      <p class="board-count">${state.stats?.waitingCount ?? state.waiting?.length ?? 0}</p>
      <p class="small muted">${state.stats?.estimatedWaitMinutes ? `الانتظار المتوقع ${state.stats.estimatedWaitMinutes} دقيقة` : 'مفيش تقدير لسه'}</p>
    </div>
  </div>`;
}

export function renderTicket(ticketState) {
  const ticket = ticketState.ticket;
  const status = STATUS[ticket.status] ?? STATUS.waiting;
  const isToday = ticketState.isToday !== false;
  const position = ticket.position;
  return `<div class="ticket-card is-${ticket.status}">
    <p class="ticket-shop">${esc(ticketState.shop.name)}</p>
    <p class="ticket-label">رقمك</p>
    <p class="ticket-number">${esc(ticket.label)}</p>
    <span class="chip ${status.className}">${status.text}</span>
    ${
      isToday
        ? ticket.status === 'waiting'
          ? `<p class="ticket-line">قدامك <strong>${Math.max(0, position - 1)}</strong> ${position - 1 === 1 ? 'شخص' : 'أشخاص'}، والانتظار المتوقع ${waitEstimate(ticketState, position)}.</p>`
          : ticket.status === 'called'
            ? '<p class="ticket-line">دورك جه. اتوجّه للكاشير.</p>'
            : ticket.status === 'serving'
              ? '<p class="ticket-line">إنت عند الكاشير دلوقتي.</p>'
              : ticket.status === 'done'
                ? '<p class="ticket-line">خلصت. شكرًا لانتظارك.</p>'
                : '<p class="ticket-line">الرقم عدّى. لو لسه محتاج الخدمة اطلب رقم جديد.</p>'
        : '<p class="ticket-line">التذكرة دي من يوم تاني، والأرقام بتبدأ من جديد كل يوم.</p>'
    }
    <p class="ticket-now small muted">الرقم اللي بيتنادى دلوقتي: ${ticketState.nowServing ? esc(ticketState.nowServing) : '—'}</p>
  </div>`;
}

function waitEstimate(ticketState, position) {
  const avg = ticketState.stats?.avgSeconds;
  if (!avg) return 'لسه بيتحسب';
  const minutes = Math.max(1, Math.round(((position - 1) * avg) / 60));
  return waitText(minutes);
}
