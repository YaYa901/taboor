import { esc, renderBoard, renderCurrent, renderStats, renderTicket, renderWaiting } from '../public/queue-view.js';

const csrfField = (csrf) => `<input type="hidden" name="_csrf" value="${esc(csrf)}">`;

function layout({ title, description, body, user = null, active = '', scripts = true, shop = '', ticket = '', page = '' }) {
  const link = (href, label, key) =>
    `<a class="nav-link${active === key ? ' is-active' : ''}" href="${href}">${label}</a>`;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#2a2320">
<meta name="csrf" content="${esc(user?.csrf ?? '')}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%232a2320'/%3E%3Cpath d='M11 9h10v4H11zm0 6h10v4H11zm0 6h6v4h-6z' fill='%23e9a13b'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/styles.css">
</head>
<body data-shop="${esc(shop)}" data-ticket="${esc(ticket)}" data-page="${esc(page)}">
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/">
      <span class="brand-mark">طابور</span>
      <span class="brand-note">رقم بدل الزحمة</span>
    </a>
    <nav class="nav">
      ${
        user
          ? `${link('/app', 'محلاتي', 'app')}${link('/privacy', 'الخصوصية', 'privacy')}
             <form class="inline" method="post" action="/logout">${csrfField(user.csrf)}<button class="link-button" type="submit">خروج</button></form>`
          : `${link('/login', 'دخول', 'login')}${link('/signup', 'حساب جديد', 'signup')}`
      }
    </nav>
  </div>
</header>
<main class="wrap">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-inner">
    <p class="small muted">طابور بيسجّل الأدوار ويحسب الانتظار من وقت الخدمة الحقيقي. مش بياخد فلوس ومش بيدفع، وبياناتك هي اسمك بس.</p>
    <div class="footer-links small"><a href="/privacy">الخصوصية</a></div>
  </div>
</footer>
${scripts ? '<script type="module" src="/app.js"></script>' : ''}
</body>
</html>`;
}

export function landingPage({ user = null } = {}) {
  const demo = {
    serving: { number: 12, name: 'محمود', status: 'serving' },
    waiting: [
      { number: 13, name: 'سارة' },
      { number: 14, name: 'أحمد' },
      { number: 15, name: 'هند' },
    ],
    stats: { waitingCount: 3, servedToday: 12, avgSeconds: 300, estimatedWaitMinutes: 15 },
  };
  const body = `
  <section class="hero">
    <div class="hero-copy">
      <p class="eyebrow">للمحلات اللي فيها دور واقف</p>
      <h1>العميل بياخد رقمه من موبايله، وبيقعد مستريح بدل ما يقف في الشمس</h1>
      <p class="lead">الصيدلية، ورشة الصيانة، مكتب الخدمات، الفرن: كلهم بيقفوا في طابور واحد طويل ومحدش عارف هو بعده إمتى. طابور بيدي كل واحد رقم على موبايله، وبيقول له قدامه كام واحد والانتظار المتوقع، والكاشير بينادي اللي بعده بضغطة.</p>
      <div class="hero-actions">
        <a class="button" href="/signup">افتح طابور لمحلك</a>
        <a class="button button-quiet" href="/login">عندي محل مسجل</a>
      </div>
      <p class="small muted">مفيش تطبيق يتنزّل ومفيش حساب للعميل: بيدخل لينك، بيكتب اسمه، وبياخد رقم.</p>
    </div>
    <div class="board mock-board">
      ${renderBoard(demo)}
      <div class="mock-waiting">${renderWaiting(demo)}</div>
    </div>
  </section>

  <section class="features">
    <article class="feature">
      <h2>رقم بدل واقفة</h2>
      <p>العميل بياخد رقم من لينك المحل، وبيشوف رقمه وموقعه والانتظار المتوقع من موبايله، والصفحة بتتحدّث لوحدها.</p>
    </article>
    <article class="feature">
      <h2>الانتظار من وقتك إنت</h2>
      <p>التقدير مش رقم ثابت: بيتحسب من متوسط الوقت اللي خدمتك خدته فعلاً النهاردة، فكل ما تشتغل أسرع الرقم يتحسن.</p>
    </article>
    <article class="feature">
      <h2>شاشة للطابور</h2>
      <p>صفحة عرض للتابلت أو الشاشة في المحل بتوري الرقم اللي بيتنادى وعدد المستنيين، من غير أي بيانات شخصية زيادة.</p>
    </article>
  </section>

  <section class="honest">
    <h2>إيه اللي التطبيق مش بيعمله</h2>
    <p>مش نظام حجز مواعيد: مفيش اختيار وقت، فيه دور حي. ومش بياخد فلوس ولا بيدفع، ومش بيطلب رقم تليفون من العميل، والاسم بس هو اللي بيتخزن.</p>
  </section>`;
  return layout({
    title: 'طابور — رقم بدل الزحمة',
    description: 'طابور افتراضي لمحل خدمة صغير: العميل بياخد رقم من موبايله، الكاشير بينادي اللي بعده، والانتظار محسوب من وقت الخدمة الحقيقي.',
    body,
    user,
  });
}

export function authPage({ mode = 'login', csrf = '', errors = [], values = {} }) {
  const isSignup = mode === 'signup';
  const body = `
  <section class="auth">
    <div class="auth-card">
      <h1>${isSignup ? 'حساب جديد' : 'دخول'}</h1>
      <p class="muted">${isSignup ? 'الحساب بيخص صاحب المحل أو الكاشير، مش العميل.' : 'ادخل عشان تفتح الطابور وتنادي الأرقام.'}</p>
      ${errors.length ? `<ul class="errors">${errors.map((error) => `<li>${esc(error)}</li>`).join('')}</ul>` : ''}
      <form method="post" action="${isSignup ? '/signup' : '/login'}" class="stack">
        ${csrfField(csrf)}
        ${isSignup ? `<label class="field"><span>اسمك</span><input name="name" value="${esc(values.name ?? '')}" required maxlength="60" autocomplete="name"></label>` : ''}
        <label class="field"><span>البريد الإلكتروني</span><input type="email" name="email" value="${esc(values.email ?? '')}" required autocomplete="email"></label>
        <label class="field"><span>كلمة المرور</span><input type="password" name="password" required minlength="8" autocomplete="${isSignup ? 'new-password' : 'current-password'}"></label>
        <button class="button" type="submit">${isSignup ? 'إنشاء الحساب' : 'دخول'}</button>
      </form>
      <p class="small muted">${isSignup ? 'عندك حساب؟ <a href="/login">ادخل</a>' : 'مش عندك حساب؟ <a href="/signup">اعمل واحد</a>'}</p>
    </div>
  </section>`;
  return layout({
    title: isSignup ? 'حساب جديد — طابور' : 'دخول — طابور',
    description: 'دخول صاحب المحل أو الكاشير.',
    body,
  });
}

export function dashboardPage({ user, shops, csrf }) {
  const body = `
  <section class="dash">
    <header class="dash-head">
      <div>
        <p class="eyebrow">أهلًا ${esc(user.name)}</p>
        <h1>محلاتي</h1>
      </div>
      <p class="muted small">${shops.length ? `${shops.length} محل` : 'لسه مفيش محلات'}</p>
    </header>
    <div class="dash-grid">
      <div class="panel">
        <h2>الطوابير بتاعتك</h2>
        ${
          shops.length
            ? `<div class="shop-list">${shops
                .map(
                  (shop) => `<a class="shop-card" href="/s/${esc(shop.code)}">
                    <div class="shop-card-head">
                      <h3>${esc(shop.name)}</h3>
                      <span class="chip ${shop.status === 'open' ? 'is-serving' : 'is-noshow'}">${shop.status === 'open' ? 'مفتوح' : 'مقفول'}</span>
                    </div>
                    <p class="small muted">${esc(shop.service || 'خدمة عامة')} · كود ${esc(shop.code)}</p>
                    <p class="small">${shop.waiting} مستني دلوقتي</p>
                  </a>`
                )
                .join('')}</div>`
            : '<p class="empty">افتح أول طابور لمحلك من الفورم اللي جانب.</p>'
        }
      </div>
      <div class="side">
        <section class="panel">
          <h2>محل جديد</h2>
          <form class="stack" data-api="/api/shops" data-method="POST" data-redirect="shop">
            <label class="field"><span>اسم المحل</span><input name="name" required maxlength="60" placeholder="صيدلية النور"></label>
            <label class="field"><span>نوع الخدمة</span><input name="service" maxlength="80" placeholder="صرف روشتة"></label>
            <button class="button" type="submit">افتح الطابور</button>
            <p class="small muted">بيتولّد كود للمحل، وده اللينك اللي هتبعته للعملاء.</p>
          </form>
        </section>
      </div>
    </div>
  </section>`;
  return layout({
    title: 'محلاتي — طابور',
    description: 'طوابير محلاتك.',
    body,
    user,
    active: 'app',
  });
}

export function consolePage({ user, shop, membership, state, csrf }) {
  const shareUrl = `/q/${shop.code}`;
  const body = `
  <section class="console">
    <header class="console-head">
      <div>
        <h1>${esc(shop.name)}</h1>
        <p class="muted">${esc(shop.service || 'خدمة عامة')} · كود ${esc(shop.code)} · ${membership.role === 'owner' ? 'صاحب المحل' : 'كاشير'}</p>
      </div>
      <span class="chip ${shop.status === 'open' ? 'is-serving' : 'is-noshow'}">${shop.status === 'open' ? 'الطابور مفتوح' : 'الطابور مقفول'}</span>
    </header>

    <div class="console-grid">
      <div class="main-col">
        <section class="panel">
          <h2>الدور الحالي</h2>
          <div id="current">${renderCurrent(state, { staff: true })}</div>
        </section>
        <section class="panel">
          <div class="panel-head">
            <h2>المستنيين</h2>
            <p class="small muted">الأرقام بترتيب الدخول.</p>
          </div>
          <div id="waiting">${renderWaiting(state, { staff: true })}</div>
        </section>
        <section class="panel">
          <h2>النهاردة</h2>
          <div class="stat-row" id="stats">${renderStats(state)}</div>
        </section>
      </div>
      <div class="side">
        <section class="panel">
          <h2>لينك العملاء</h2>
          <div class="invite-row">
            <input id="share-link" class="code-input" value="${esc(shareUrl)}" readonly>
            <button class="button button-small" type="button" data-copy="share-link">انسخ</button>
          </div>
          <p class="small muted">ابعت اللينك ده أو حطه QR على الباب. العميل بيدخل ويكتب اسمه وياخد رقم.</p>
          <p class="small"><a href="${esc(shareUrl)}/board" target="_blank" rel="noopener">شاشة الطابور</a> للتابلت في المحل.</p>
        </section>
        ${
          membership.role === 'owner'
            ? `<section class="panel">
                <h2>حالة الطابور</h2>
                <form class="stack" data-api="/api/shops/${esc(shop.code)}/status" data-method="POST" data-reload="1">
                  <input type="hidden" name="status" value="${shop.status === 'open' ? 'closed' : 'open'}">
                  <button class="button button-quiet" type="submit">${shop.status === 'open' ? 'اقفل الطابور' : 'افتح الطابور'}</button>
                </form>
                <p class="small muted">لو مقفول، العميل مش هيقدر ياخد رقم جديد.</p>
              </section>`
            : ''
        }
      </div>
    </div>
  </section>`;
  return layout({
    title: `${shop.name} — طابور`,
    description: `طابور ${shop.name}.`,
    body,
    user,
    active: 'app',
    shop: shop.code,
    page: 'console',
  });
}

export function joinPage({ shop, state, user = null, csrf = '' }) {
  const body = `
  <section class="join">
    <div class="join-card">
      <p class="eyebrow">${esc(shop.service || 'خدمة عامة')}</p>
      <h1>${esc(shop.name)}</h1>
      <div class="board" id="board">${renderBoard(state)}</div>
      ${
        shop.status === 'open'
          ? `<form class="stack" data-api="/api/q/${esc(shop.code)}/tickets" data-method="POST" data-redirect="ticket">
              <label class="field"><span>اسمك</span><input name="name" required maxlength="40" placeholder="الاسم اللي الكاشير ينادي بيه" autocomplete="given-name"></label>
              <button class="button" type="submit">خد رقمك</button>
              <p class="small muted">مش محتاج حساب ولا رقم تليفون. سيب الصفحة مفتوحة عشان تشوف دورك.</p>
            </form>`
          : `<p class="notice is-error">الطابور مقفول دلوقتي. جرّب تاني بعد شوية.</p>`
      }
    </div>
  </section>`;
  return layout({
    title: `${shop.name} — خد رقمك`,
    description: `طابور ${shop.name}: خد رقمك واعرف قدامك كام واحد.`,
    body,
    user,
    shop: shop.code,
    page: 'join',
  });
}

export function ticketPage({ shop, ticket, position, state, csrf = '' }) {
  const ticketState = {
    ticket: {
      label: `A-${String(ticket.number).padStart(3, '0')}`,
      number: Number(ticket.number),
      name: ticket.name,
      status: ticket.status,
      position,
    },
    shop: { name: shop.name, code: shop.code },
    nowServing: state.serving ? `A-${String(state.serving.number).padStart(3, '0')}` : state.called ? `A-${String(state.called.number).padStart(3, '0')}` : null,
    stats: state.stats,
    isToday: ticket.day === state.day,
  };
  const body = `
  <section class="ticket-page">
    <div id="ticket-card">${renderTicket(ticketState)}</div>
    <p class="small muted center">الصفحة بتتحدّث لوحدها كل ١٠ ثواني. اقفلها براحتك، رقمك محفوظ في اللينك.</p>
  </section>`;
  return layout({
    title: `رقمك في ${shop.name}`,
    description: `تذكرتك في طابور ${shop.name}.`,
    body,
    shop: shop.code,
    ticket: ticket.public_token,
    page: 'ticket',
  });
}

export function boardPage({ shop, state }) {
  const body = `
  <section class="board-page">
    <h1 class="board-title">${esc(shop.name)}</h1>
    <div id="board">${renderBoard(state)}</div>
    <div class="board-next" id="waiting">${renderWaiting(state)}</div>
  </section>`;
  return layout({
    title: `${shop.name} — شاشة الطابور`,
    description: `شاشة طابور ${shop.name}.`,
    body,
    scripts: true,
    shop: shop.code,
    page: 'board',
  });
}

export function privacyPage({ user = null } = {}) {
  const body = `
  <section class="prose">
    <h1>الخصوصية</h1>
    <h2>اللي بيتخزن</h2>
    <ul>
      <li>من صاحب المحل: الاسم، البريد الإلكتروني، وهاش كلمة المرور (scrypt).</li>
      <li>من العميل: الاسم اللي كتبه، ووقت ما خد الرقم، وحالة التذكرة (مستني/اتنادى/خلص). مفيش رقم تليفون ولا موقع.</li>
      <li>بيانات المحل: الاسم، نوع الخدمة، والكود.</li>
    </ul>
    <h2>مين بيشوف إيه</h2>
    <p>صاحب المحل والكاشير بيشوفوا الطابور كله. العميل بيشوف رقمه وموقعه من لينك فيه توكن خاص بتذكرته، ومحدش يقدر يفتح تذكرة حد تاني بالكود لوحده. شاشة العرض بتوري الأرقام وعدد المستنيين بس من غير أسماء.</p>
    <h2>قد إيه بتفضل</h2>
    <p>أرقام اليوم بتتصفّر كل يوم، والبيانات القديمة بتفضل في قاعدة المحل عشان الإحصاءات. حذف الحساب بيشيل المحل وطوابيره.</p>
  </section>`;
  return layout({
    title: 'الخصوصية — طابور',
    description: 'اللي بيتخزن في طابور.',
    body,
    user,
    active: 'privacy',
  });
}

export function notFoundPage({ user = null } = {}) {
  const body = `
  <section class="prose">
    <h1>الصفحة مش موجودة</h1>
    <p>الرابط ده مش بيوصل لحاجة. <a href="/">ارجع للصفحة الرئيسية</a>.</p>
  </section>`;
  return layout({
    title: 'الصفحة مش موجودة — طابور',
    description: 'الرابط مش موجود.',
    body,
    user,
    scripts: false,
  });
}
