import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as store from './src/db.js';
import {
  hashPassword,
  verifyPassword,
  newToken,
  parseCookies,
  sessionCookie,
  clearCookie,
  validateSignup,
} from './src/auth.js';
import {
  landingPage,
  authPage,
  dashboardPage,
  consolePage,
  joinPage,
  ticketPage,
  boardPage,
  privacyPage,
  notFoundPage,
} from './src/views.js';

const here = dirname(fileURLToPath(import.meta.url));

function limiter({ limit = 60, windowMs = 60_000 } = {}) {
  const buckets = new Map();
  return (req, res, next) => {
    const key = req.ip || 'unknown';
    const stamp = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || stamp - bucket.start > windowMs) {
      buckets.set(key, { start: stamp, count: 1 });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      if (req.originalUrl.startsWith('/api/')) {
        res.status(429).json({ ok: false, error: 'rate_limited', message: 'حاول تاني بعد شوية.' });
      } else {
        res.status(429).type('text').send('حاول تاني بعد شوية.');
      }
      return;
    }
    next();
  };
}

export function validateShopInput({ name, service }) {
  const errors = [];
  const cleanName = String(name ?? '').trim();
  const cleanService = String(service ?? '').trim();
  if (cleanName.length < 2) errors.push('اسم المحل لازم يكون حرفين على الأقل.');
  if (cleanName.length > 60) errors.push('اسم المحل طويل أوي.');
  if (cleanService.length > 80) errors.push('وصف الخدمة طويل أوي.');
  return { errors, value: { name: cleanName, service: cleanService } };
}

export function validateTicketName(name) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2) return { error: 'اكتب اسمك عشان الكاشير ينادي عليك.' };
  if (clean.length > 40) return { error: 'الاسم طويل أوي.' };
  return { value: clean };
}

export async function createApp(options = {}) {
  const db = await store.openDb({ url: options.dbUrl, authToken: options.dbToken, log: options.log });
  const limits = { signup: 15, login: 20, join: 40, api: 300, ...(options.limits ?? {}) };
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(express.json({ limit: '32kb' }));
  app.use(express.static(join(here, 'public'), { maxAge: '1h' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
    );
    next();
  });

  app.use(async (req, res, next) => {
    try {
      const cookies = parseCookies(req.headers.cookie || '');
      req.sessionToken = cookies.sid;
      req.user = cookies.sid ? await store.findSessionUser(db, cookies.sid) : null;
      const existing = /^[a-f0-9]{64}$/.test(cookies.csrf || '') ? cookies.csrf : '';
      req.csrfToken = existing || newToken();
      if (!existing) {
        res.append('Set-Cookie', `csrf=${req.csrfToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);
      }
      next();
    } catch (error) {
      next(error);
    }
  });

  const sameToken = (a, b) => {
    const left = Buffer.from(String(a ?? ''));
    const right = Buffer.from(String(b ?? ''));
    return left.length === right.length && timingSafeEqual(left, right);
  };

  app.use((req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    const sent = req.get('x-csrf-token') ?? req.body?._csrf;
    if (sameToken(sent, req.csrfToken)) return next();
    if (req.originalUrl.startsWith('/api/')) {
      res.status(403).json({ ok: false, error: 'csrf', message: 'الطلب مرفوض. حدّث الصفحة وجرب تاني.' });
      return;
    }
    res.status(403).type('html').send(
      notFoundPage({ user: req.user })
        .replace('الصفحة مش موجودة', 'الطلب مرفوض')
        .replace('الرابط ده مش بيوصل لحاجة. <a href="/">ارجع للصفحة الرئيسية</a>.', 'الفورم ده قديم. <a href="/">ارجع للصفحة الرئيسية</a>.')
    );
  });

  const requireUser = (req, res, next) => {
    if (!req.user) {
      if (req.originalUrl.startsWith('/api/')) {
        res.status(401).json({ ok: false, error: 'unauthenticated', message: 'لازم تدخل الأول.' });
        return;
      }
      res.redirect(303, '/login');
      return;
    }
    next();
  };

  const withUser = (req) => ({ ...req.user, csrf: req.csrfToken });

  const signIn = async (res, userId) => {
    const token = newToken();
    await store.createSession(db, userId, token);
    res.setHeader('Set-Cookie', sessionCookie(token, { secure: process.env.NODE_ENV === 'production' }));
  };

  const memberShop = async (req, res) => {
    const shop = await store.findShopByCode(db, req.params.code);
    if (!shop) {
      res.status(404).json({ ok: false, error: 'not_found', message: 'المحل مش موجود.' });
      return null;
    }
    const membership = req.user ? await store.membershipOf(db, shop.id, req.user.id) : null;
    if (!membership) {
      res.status(404).json({ ok: false, error: 'not_found', message: 'المحل مش موجود.' });
      return null;
    }
    return { shop, membership };
  };

  const publicShop = async (req, res) => {
    const shop = await store.findShopByCode(db, req.params.code);
    if (!shop) {
      res.status(404).json({ ok: false, error: 'not_found', message: 'المحل مش موجود.' });
      return null;
    }
    return shop;
  };

  const ticketPayload = async (ticket) => {
    const position = await store.ticketPosition(db, ticket);
    return {
      id: Number(ticket.id),
      label: store.ticketLabel(ticket),
      number: Number(ticket.number),
      name: ticket.name,
      status: ticket.status,
      position,
      joinedAt: ticket.created_at,
      calledAt: ticket.called_at,
      startedAt: ticket.started_at,
      endedAt: ticket.ended_at,
    };
  };

  const statePayload = async (shop) => {
    const state = await store.queueState(db, shop.id);
    return {
      shop: { code: shop.code, name: shop.name, service: shop.service, status: shop.status },
      day: state.day,
      nowServing: state.serving ? store.ticketLabel(state.serving) : state.called ? store.ticketLabel(state.called) : null,
      called: state.called ? await ticketPayload(state.called) : null,
      serving: state.serving ? await ticketPayload(state.serving) : null,
      waiting: await Promise.all(state.waiting.map((ticket) => ticketPayload(ticket))),
      stats: state.stats,
    };
  };

  // الصفحات العامة ------------------------------------------------------

  app.get('/', (req, res) => {
    res.type('html').send(landingPage({ user: req.user ? withUser(req) : null }));
  });

  app.get('/privacy', (req, res) => {
    res.type('html').send(privacyPage({ user: req.user ? withUser(req) : null }));
  });

  app.get('/healthz', (req, res) => res.json({ ok: true }));

  app.get('/signup', (req, res) => {
    if (req.user) return res.redirect(303, '/app');
    res.type('html').send(authPage({ mode: 'signup', csrf: req.csrfToken }));
  });

  app.post('/signup', limiter({ limit: limits.signup }), async (req, res, next) => {
    try {
      const { name, email, password } = req.body ?? {};
      const errors = validateSignup({ name, email, password });
      const cleanEmail = String(email ?? '').trim().toLowerCase();
      if (!errors.length && (await store.findUserByEmail(db, cleanEmail))) {
        errors.push('البريد ده مسجل عندنا بالفعل. جرّب تدخل.');
      }
      if (errors.length) {
        res.status(400).type('html').send(
          authPage({ mode: 'signup', csrf: req.csrfToken, errors, values: { name, email } })
        );
        return;
      }
      const user = await store.createUser(db, {
        name: String(name).trim(),
        email: cleanEmail,
        passwordHash: hashPassword(password),
      });
      await signIn(res, user.id);
      res.redirect(303, '/app');
    } catch (error) {
      next(error);
    }
  });

  app.get('/login', (req, res) => {
    if (req.user) return res.redirect(303, '/app');
    res.type('html').send(authPage({ mode: 'login', csrf: req.csrfToken }));
  });

  app.post('/login', limiter({ limit: limits.login }), async (req, res, next) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const user = await store.findUserByEmail(db, email);
      if (!user || !verifyPassword(String(req.body?.password ?? ''), user.password_hash)) {
        res.status(401).type('html').send(
          authPage({ mode: 'login', csrf: req.csrfToken, errors: ['البريد أو كلمة المرور مش صح.'], values: { email } })
        );
        return;
      }
      await signIn(res, user.id);
      res.redirect(303, '/app');
    } catch (error) {
      next(error);
    }
  });

  app.post('/logout', async (req, res, next) => {
    try {
      if (req.sessionToken) await store.deleteSession(db, req.sessionToken);
      res.setHeader('Set-Cookie', clearCookie());
      res.redirect(303, '/');
    } catch (error) {
      next(error);
    }
  });

  app.get('/app', requireUser, async (req, res, next) => {
    try {
      const shops = await store.listMyShops(db, req.user.id);
      res.type('html').send(dashboardPage({ user: withUser(req), shops, csrf: req.csrfToken }));
    } catch (error) {
      next(error);
    }
  });

  app.get('/s/:code', requireUser, async (req, res, next) => {
    try {
      const shop = await store.findShopByCode(db, req.params.code);
      const membership = shop ? await store.membershipOf(db, shop.id, req.user.id) : null;
      if (!shop || !membership) {
        res.status(404).type('html').send(notFoundPage({ user: withUser(req) }));
        return;
      }
      const state = await store.queueState(db, shop.id);
      res.type('html').send(
        consolePage({ user: withUser(req), shop, membership, state, csrf: req.csrfToken })
      );
    } catch (error) {
      next(error);
    }
  });

  app.get('/q/:code', async (req, res, next) => {
    try {
      const shop = await store.findShopByCode(db, req.params.code);
      if (!shop) {
        res.status(404).type('html').send(notFoundPage({ user: req.user ? withUser(req) : null }));
        return;
      }
      const state = await store.queueState(db, shop.id);
      res.type('html').send(joinPage({ shop, state, user: req.user ? withUser(req) : null, csrf: req.csrfToken }));
    } catch (error) {
      next(error);
    }
  });

  app.get('/q/:code/t/:token', async (req, res, next) => {
    try {
      const shop = await store.findShopByCode(db, req.params.code);
      const ticket = shop ? await store.findTicketByToken(db, req.params.token) : null;
      if (!shop || !ticket || Number(ticket.shop_id) !== Number(shop.id)) {
        res.status(404).type('html').send(notFoundPage({ user: req.user ? withUser(req) : null }));
        return;
      }
      const state = await store.queueState(db, shop.id);
      const position = await store.ticketPosition(db, ticket);
      res.type('html').send(ticketPage({ shop, ticket, position, state, csrf: req.csrfToken }));
    } catch (error) {
      next(error);
    }
  });

  app.get('/q/:code/board', async (req, res, next) => {
    try {
      const shop = await store.findShopByCode(db, req.params.code);
      if (!shop) {
        res.status(404).type('html').send(notFoundPage({ user: req.user ? withUser(req) : null }));
        return;
      }
      const state = await store.queueState(db, shop.id);
      res.type('html').send(boardPage({ shop, state }));
    } catch (error) {
      next(error);
    }
  });

  // الـ API -------------------------------------------------------------

  const api = express.Router();
  api.use(limiter({ limit: limits.api }));

  api.get('/shops', requireUser, async (req, res, next) => {
    try {
      const shops = await store.listMyShops(db, req.user.id);
      res.json({
        ok: true,
        shops: shops.map((shop) => ({
          code: shop.code,
          name: shop.name,
          service: shop.service,
          status: shop.status,
          waiting: Number(shop.waiting),
          role: shop.my_role,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  api.post('/shops', requireUser, async (req, res, next) => {
    try {
      const { errors, value } = validateShopInput(req.body ?? {});
      if (errors.length) {
        res.status(400).json({ ok: false, error: 'invalid', message: errors[0], errors });
        return;
      }
      const shop = await store.createShop(db, { ownerId: req.user.id, ...value });
      res.status(201).json({ ok: true, code: shop.code });
    } catch (error) {
      next(error);
    }
  });

  api.get('/shops/:code', requireUser, async (req, res, next) => {
    try {
      const found = await memberShop(req, res);
      if (!found) return;
      res.json({ ok: true, ...(await statePayload(found.shop)), role: found.membership.role });
    } catch (error) {
      next(error);
    }
  });

  api.post('/shops/:code/status', requireUser, async (req, res, next) => {
    try {
      const found = await memberShop(req, res);
      if (!found) return;
      if (found.membership.role !== 'owner') {
        res.status(403).json({ ok: false, error: 'forbidden', message: 'فتح وقفل الطابور من حق صاحب المحل.' });
        return;
      }
      const status = req.body?.status === 'closed' ? 'closed' : 'open';
      await store.setShopStatus(db, { shopId: found.shop.id, status });
      res.json({ ok: true, status });
    } catch (error) {
      next(error);
    }
  });

  api.post('/shops/:code/call', requireUser, async (req, res, next) => {
    try {
      const found = await memberShop(req, res);
      if (!found) return;
      const result = await store.callNext(db, found.shop.id);
      if (result.error === 'empty') {
        res.status(409).json({ ok: false, error: 'empty', message: 'مفيش حد مستني في الطابور.' });
        return;
      }
      res.json({ ok: true, ...(await statePayload(found.shop)) });
    } catch (error) {
      next(error);
    }
  });

  api.post('/shops/:code/tickets/:id/:action', requireUser, async (req, res, next) => {
    try {
      const found = await memberShop(req, res);
      if (!found) return;
      const ticketId = Number(req.params.id);
      const action = req.params.action;
      if (!Number.isInteger(ticketId) || !['start', 'done', 'no_show'].includes(action)) {
        res.status(400).json({ ok: false, error: 'invalid', message: 'طلب مش معروف.' });
        return;
      }
      const result = await store.moveTicket(db, { shopId: found.shop.id, ticketId, action });
      const messages = {
        not_found: 'التذكرة مش موجودة.',
        old_day: 'التذكرة دي من يوم تاني.',
        not_called: 'التذكرة لسه ماتندتش.',
        not_serving: 'التذكرة مش قيد الخدمة.',
        not_waiting: 'التذكرة خلصت خلاص.',
      };
      if (result.error) {
        res.status(result.error === 'not_found' ? 404 : 409).json({
          ok: false,
          error: result.error,
          message: messages[result.error] ?? 'مش عارف أنفّذ الطلب.',
        });
        return;
      }
      res.json({ ok: true, ...(await statePayload(found.shop)) });
    } catch (error) {
      next(error);
    }
  });

  api.get('/q/:code', async (req, res, next) => {
    try {
      const shop = await publicShop(req, res);
      if (!shop) return;
      res.json({ ok: true, ...(await statePayload(shop)) });
    } catch (error) {
      next(error);
    }
  });

  api.post('/q/:code/tickets', limiter({ limit: limits.join }), async (req, res, next) => {
    try {
      const shop = await publicShop(req, res);
      if (!shop) return;
      if (shop.status !== 'open') {
        res.status(409).json({ ok: false, error: 'closed', message: 'الطابور مقفول دلوقتي. جرّب بعدين.' });
        return;
      }
      const { error, value } = validateTicketName(req.body?.name);
      if (error) {
        res.status(400).json({ ok: false, error: 'invalid', message: error });
        return;
      }
      const ticket = await store.joinQueue(db, { shop, name: value });
      res.status(201).json({ ok: true, token: ticket.token, label: `A-${String(ticket.number).padStart(3, '0')}` });
    } catch (error) {
      next(error);
    }
  });

  api.get('/q/:code/t/:token', async (req, res, next) => {
    try {
      const shop = await publicShop(req, res);
      if (!shop) return;
      const ticket = await store.findTicketByToken(db, req.params.token);
      if (!ticket || Number(ticket.shop_id) !== Number(shop.id)) {
        res.status(404).json({ ok: false, error: 'not_found', message: 'التذكرة مش موجودة.' });
        return;
      }
      const state = await store.queueState(db, shop.id);
      const payload = await ticketPayload(ticket);
      res.json({
        ok: true,
        ticket: payload,
        shop: { code: shop.code, name: shop.name, service: shop.service, status: shop.status },
        nowServing: state.serving ? store.ticketLabel(state.serving) : state.called ? store.ticketLabel(state.called) : null,
        stats: state.stats,
        day: state.day,
        isToday: ticket.day === state.day,
      });
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', api);

  app.use((req, res) => {
    if (req.originalUrl.startsWith('/api/')) {
      res.status(404).json({ ok: false, error: 'not_found', message: 'المسار مش موجود.' });
      return;
    }
    res.status(404).type('html').send(notFoundPage({ user: req.user ? withUser(req) : null }));
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (req.originalUrl.startsWith('/api/')) {
      res.status(500).json({ ok: false, error: 'server', message: 'حصل خطأ عندنا. جرّب تاني.' });
      return;
    }
    res.status(500).type('text').send('حصل خطأ عندنا. جرّب تاني.');
  });

  app.locals.db = db;
  return app;
}

if (process.env.NODE_ENV !== 'test' && process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const app = await createApp({});
  app.listen(port, () => {
    console.log(`طابور شغال على http://localhost:${port}`);
  });
}
