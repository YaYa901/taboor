import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';

let ctx;
let counter = 0;
const unique = () => {
  counter += 1;
  return `${Date.now()}-${counter}`;
};

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'taboor-'));
  const app = await createApp({ dbUrl: `file:${join(dir, 'test.db')}`, limits: { signup: 500, login: 500, join: 500, api: 5000 } });
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  ctx = { base: `http://127.0.0.1:${server.address().port}`, server };
});

after(async () => {
  await new Promise((resolve) => ctx.server.close(resolve));
});

function makeClient() {
  const jar = new Map();
  const client = {
    get csrf() {
      return jar.get('csrf') ?? '';
    },
    async request(path, { method = 'GET', body, form, headers = {} } = {}) {
      const requestHeaders = { ...headers };
      if (jar.size) requestHeaders.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
      let payload;
      if (form) {
        requestHeaders['content-type'] = 'application/x-www-form-urlencoded';
        payload = new URLSearchParams(form).toString();
      } else if (body !== undefined) {
        requestHeaders['content-type'] = 'application/json';
        payload = JSON.stringify(body);
      }
      const response = await fetch(`${ctx.base}${path}`, { method, headers: requestHeaders, body: payload, redirect: 'manual' });
      for (const cookie of response.headers.getSetCookie?.() ?? []) {
        const [pair] = cookie.split(';');
        const index = pair.indexOf('=');
        jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
      }
      return response;
    },
    async api(path, { method = 'GET', body } = {}) {
      const response = await client.request(path, { method, body, headers: { 'x-csrf-token': client.csrf, accept: 'application/json' } });
      return { response, data: await response.json().catch(() => ({})) };
    },
    async signup(email, name = 'صاحب المحل') {
      await client.request('/');
      await client.request('/signup', { method: 'POST', form: { _csrf: client.csrf, name, email, password: 'password123' } });
      return client;
    },
  };
  return client;
}

async function shopOwner() {
  const owner = makeClient();
  await owner.signup(`owner-${unique()}@example.com`);
  const created = await owner.api('/api/shops', { method: 'POST', body: { name: 'صيدلية النور', service: 'صرف روشتة' } });
  assert.equal(created.response.status, 201);
  return { owner, code: created.data.code };
}

const guest = makeClient();

test('صاحب المحل بيفتح طابور ويطلع كود', async () => {
  const { owner, code } = await shopOwner();
  assert.match(code, /^[2-9A-HJ-NP-Z]{6}$/);
  const list = await owner.api('/api/shops');
  assert.equal(list.data.shops.length, 1);
  assert.equal(list.data.shops[0].waiting, 0);
});

test('العميل بياخد رقم من غير حساب، والأرقام بتزيد بالترتيب', async () => {
  const { code } = await shopOwner();
  await guest.request('/');
  const first = await guest.api(`/api/q/${code}/tickets`, { method: 'POST', body: { name: 'محمود' } });
  assert.equal(first.response.status, 201);
  assert.equal(first.data.label, 'A-001');
  const second = await guest.api(`/api/q/${code}/tickets`, { method: 'POST', body: { name: 'سارة' } });
  assert.equal(second.data.label, 'A-002');

  const state = await guest.api(`/api/q/${code}`);
  assert.equal(state.data.stats.waitingCount, 2);
  assert.equal(state.data.waiting[0].name, 'محمود');
});

test('التذكرة بتتعرض بتوكنها بس، والموقع محسوب', async () => {
  const { code } = await shopOwner();
  await guest.request('/');
  const mine = await guest.api(`/api/q/${code}/tickets`, { method: 'POST', body: { name: 'أحمد' } });
  await guest.api(`/api/q/${code}/tickets`, { method: 'POST', body: { name: 'هند' } });
  const view = await guest.api(`/api/q/${code}/t/${mine.data.token}`);
  assert.equal(view.data.ticket.label, 'A-001');
  assert.equal(view.data.ticket.position, 1);
  const wrong = await guest.api(`/api/q/${code}/t/00000000000000000000000000000000`);
  assert.equal(wrong.response.status, 404);
});

test('الكاشير بينادي اللي بعده ويبدأ ويخلص', async () => {
  const { owner, code } = await shopOwner();
  await guest.request('/');
  await guest.api(`/api/q/${code}/tickets`, { method: 'POST', body: { name: 'محمود' } });
  await guest.api(`/api/q/${code}/tickets`, { method: 'POST', body: { name: 'سارة' } });

  const called = await owner.api(`/api/shops/${code}/call`, { method: 'POST' });
  assert.equal(called.data.called.label, 'A-001');
  const ticketId = called.data.called.id;

  const started = await owner.api(`/api/shops/${code}/tickets/${ticketId}/start`, { method: 'POST' });
  assert.equal(started.data.serving.label, 'A-001');

  const done = await owner.api(`/api/shops/${code}/tickets/${ticketId}/done`, { method: 'POST' });
  assert.equal(done.data.stats.servedToday, 1);
  assert.equal(done.data.stats.waitingCount, 1);
});

test('الطابور الفاضي بيرجع رسالة واضحة', async () => {
  const { owner, code } = await shopOwner();
  const empty = await owner.api(`/api/shops/${code}/call`, { method: 'POST' });
  assert.equal(empty.response.status, 409);
  assert.match(empty.data.message, /مفيش حد/);
});

test('اللي مش من المحل مش بيشوف الطابور ولا بينادي', async () => {
  const { code } = await shopOwner();
  const stranger = makeClient();
  await stranger.signup(`stranger-${unique()}@example.com`);
  const read = await stranger.api(`/api/shops/${code}`);
  assert.equal(read.response.status, 404);
  const call = await stranger.api(`/api/shops/${code}/call`, { method: 'POST' });
  assert.equal(call.response.status, 404);
  const page = await stranger.request(`/s/${code}`);
  assert.equal(page.status, 404);
});

test('المحل المقفول مش بيقبل أرقام جديدة', async () => {
  const { owner, code } = await shopOwner();
  await owner.api(`/api/shops/${code}/status`, { method: 'POST', body: { status: 'closed' } });
  await guest.request('/');
  const attempt = await guest.api(`/api/q/${code}/tickets`, { method: 'POST', body: { name: 'حد' } });
  assert.equal(attempt.response.status, 409);
  assert.match(attempt.data.message, /مقفول/);
});

test('التحقق من المدخلات: اسم قصير أو اسم محل غلط', async () => {
  const owner = makeClient();
  await owner.signup(`invalid-${unique()}@example.com`);
  const badShop = await owner.api('/api/shops', { method: 'POST', body: { name: 'ص' } });
  assert.equal(badShop.response.status, 400);
  const { code } = await shopOwner();
  await guest.request('/');
  const badName = await guest.api(`/api/q/${code}/tickets`, { method: 'POST', body: { name: 'ا' } });
  assert.equal(badName.response.status, 400);
});

test('CSRF مطلوب على الطلبات اللي بتغيّر حاجة', async () => {
  const { code } = await shopOwner();
  await guest.request('/');
  const response = await guest.request(`/api/q/${code}/tickets`, {
    method: 'POST',
    body: { name: 'محمود' },
    headers: { 'content-type': 'application/json' },
  });
  assert.equal(response.status, 403);
});

test('صفحات العملاء والشاشة بتفتح من غير حساب', async () => {
  const { code } = await shopOwner();
  await guest.request('/');
  await guest.api(`/api/q/${code}/tickets`, { method: 'POST', body: { name: 'محمود' } });
  const join = await guest.request(`/q/${code}`);
  assert.equal(join.status, 200);
  assert.match(await join.text(), /خد رقمك/);
  const board = await guest.request(`/q/${code}/board`);
  assert.equal(board.status, 200);
  assert.match(await board.text(), /بيتخدم دلوقتي/);
});
