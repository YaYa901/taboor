import { createClient } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes, randomInt } from 'node:crypto';
import { migrate } from './migrations.js';

const now = () => new Date().toISOString();

export const newPublicId = () => randomBytes(8).toString('hex');

// حروف واضحة من غير 0/O و1/I عشان كود المحل يتقرا من الشاشة
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function shopCode(length = 6) {
  let out = '';
  for (let i = 0; i < length; i += 1) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

export const ticketToken = () => randomBytes(16).toString('hex');

// يوم العمل بتوقيت القاهرة، عشان الأرقام تبدأ من 1 كل يوم
export function dayIn(timeZone = 'Africa/Cairo', date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return parts;
}

export async function openDb({ url, authToken, log } = {}) {
  const target = url ?? process.env.DATABASE_URL ?? 'file:data/taboor.db';
  if (target.startsWith('file:')) {
    const path = target.slice('file:'.length);
    if (path && !path.startsWith(':memory:')) mkdirSync(dirname(path), { recursive: true });
  }
  const client = createClient({ url: target, authToken: authToken ?? process.env.TURSO_AUTH_TOKEN });
  await migrate(client, { log });
  return client;
}

// المستخدمين والجلسات ---------------------------------------------------

export async function createUser(client, { name, email, passwordHash }) {
  await client.execute({
    sql: 'INSERT INTO users (public_id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    args: [newPublicId(), name, email, passwordHash, now()],
  });
  return findUserByEmail(client, email);
}

export async function findUserByEmail(client, email) {
  const result = await client.execute({ sql: 'SELECT * FROM users WHERE email = ?', args: [email] });
  return result.rows[0] ?? null;
}

export async function findUserById(client, id) {
  const result = await client.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] });
  return result.rows[0] ?? null;
}

export async function createSession(client, userId, token, ttlDays = 30) {
  const expires = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
  await client.execute({
    sql: 'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    args: [token, userId, now(), expires],
  });
}

export const findSessionUser = (client, token) =>
  client
    .execute({
      sql: `SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
            WHERE sessions.token = ? AND sessions.expires_at > ?`,
      args: [token, now()],
    })
    .then((result) => result.rows[0] ?? null);

export const deleteSession = (client, token) =>
  client.execute({ sql: 'DELETE FROM sessions WHERE token = ?', args: [token] });

export async function deleteUser(client, id) {
  await client.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [id] });
}

// المحلات ---------------------------------------------------------------

export async function createShop(client, { ownerId, name, service }) {
  let code = shopCode();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const clash = await client.execute({ sql: 'SELECT 1 FROM shops WHERE code = ?', args: [code] });
    if (clash.rows.length === 0) break;
    code = shopCode();
  }
  const tx = await client.transaction('write');
  try {
    const inserted = await tx.execute({
      sql: 'INSERT INTO shops (code, name, service, owner_id, created_at) VALUES (?, ?, ?, ?, ?)',
      args: [code, name, service, ownerId, now()],
    });
    const shopId = Number(inserted.lastInsertRowid);
    await tx.execute({
      sql: "INSERT INTO shop_members (shop_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)",
      args: [shopId, ownerId, now()],
    });
    await tx.commit();
    return findShopById(client, shopId);
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

export async function findShopById(client, id) {
  const result = await client.execute({ sql: 'SELECT * FROM shops WHERE id = ?', args: [id] });
  return result.rows[0] ?? null;
}

export async function findShopByCode(client, code) {
  const result = await client.execute({
    sql: 'SELECT * FROM shops WHERE code = ?',
    args: [String(code ?? '').toUpperCase()],
  });
  return result.rows[0] ?? null;
}

export async function listMyShops(client, userId) {
  const result = await client.execute({
    sql: `SELECT s.*, m.role AS my_role,
                 (SELECT COUNT(*) FROM tickets t WHERE t.shop_id = s.id AND t.day = ? AND t.status = 'waiting') AS waiting
          FROM shops s JOIN shop_members m ON m.shop_id = s.id AND m.user_id = ?
          ORDER BY s.created_at DESC`,
    args: [dayIn(), userId],
  });
  return result.rows;
}

export async function membershipOf(client, shopId, userId) {
  const result = await client.execute({
    sql: 'SELECT * FROM shop_members WHERE shop_id = ? AND user_id = ?',
    args: [shopId, userId],
  });
  return result.rows[0] ?? null;
}

export async function setShopStatus(client, { shopId, status }) {
  await client.execute({ sql: 'UPDATE shops SET status = ? WHERE id = ?', args: [status, shopId] });
}

// التذاكر ---------------------------------------------------------------

export async function joinQueue(client, { shop, name }) {
  const day = dayIn();
  const tx = await client.transaction('write');
  try {
    const last = await tx.execute({
      sql: 'SELECT COALESCE(MAX(number), 0) AS last FROM tickets WHERE shop_id = ? AND day = ?',
      args: [shop.id, day],
    });
    const number = Number(last.rows[0].last) + 1;
    const token = ticketToken();
    const inserted = await tx.execute({
      sql: `INSERT INTO tickets (shop_id, day, number, public_token, name, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [shop.id, day, number, token, name, now()],
    });
    await tx.commit();
    return { id: Number(inserted.lastInsertRowid), number, token, day };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

export async function queueState(client, shopId, day = dayIn()) {
  const result = await client.execute({
    sql: `SELECT * FROM tickets WHERE shop_id = ? AND day = ? ORDER BY number`,
    args: [shopId, day],
  });
  const tickets = result.rows;
  const waiting = tickets.filter((t) => t.status === 'waiting');
  const called = tickets.find((t) => t.status === 'called') ?? null;
  const serving = tickets.find((t) => t.status === 'serving') ?? null;
  const done = tickets.filter((t) => t.status === 'done');
  const noShow = tickets.filter((t) => t.status === 'no_show');
  const durations = done
    .filter((t) => t.started_at && t.ended_at)
    .map((t) => (new Date(t.ended_at) - new Date(t.started_at)) / 1000)
    .filter((seconds) => seconds > 10 && seconds < 60 * 60 * 3);
  const avgSeconds = durations.length
    ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
    : null;
  return {
    day,
    waiting,
    called,
    serving,
    done,
    noShow,
    stats: {
      servedToday: done.length,
      noShowToday: noShow.length,
      waitingCount: waiting.length,
      avgSeconds,
      estimatedWaitMinutes: avgSeconds
        ? Math.max(1, Math.round((waiting.length * avgSeconds) / 60))
        : null,
    },
  };
}

export async function findTicketByToken(client, token) {
  const result = await client.execute({
    sql: 'SELECT * FROM tickets WHERE public_token = ?',
    args: [token],
  });
  return result.rows[0] ?? null;
}

export async function findTicket(client, shopId, id) {
  const result = await client.execute({
    sql: 'SELECT * FROM tickets WHERE id = ? AND shop_id = ?',
    args: [id, shopId],
  });
  return result.rows[0] ?? null;
}

export async function ticketPosition(client, ticket) {
  if (ticket.status !== 'waiting') return 0;
  const result = await client.execute({
    sql: `SELECT COUNT(*) AS ahead FROM tickets
          WHERE shop_id = ? AND day = ? AND status = 'waiting' AND number < ?`,
    args: [ticket.shop_id, ticket.day, ticket.number],
  });
  return Number(result.rows[0].ahead) + 1;
}

export async function callNext(client, shopId, day = dayIn()) {
  const result = await client.execute({
    sql: `SELECT * FROM tickets WHERE shop_id = ? AND day = ? AND status = 'waiting'
          ORDER BY number LIMIT 1`,
    args: [shopId, day],
  });
  const next = result.rows[0];
  if (!next) return { error: 'empty' };
  await client.execute({
    sql: "UPDATE tickets SET status = 'called', called_at = ? WHERE id = ?",
    args: [now(), next.id],
  });
  return { ticket: await findTicket(client, shopId, next.id) };
}

export async function moveTicket(client, { shopId, ticketId, action, day = dayIn() }) {
  const ticket = await findTicket(client, shopId, ticketId);
  if (!ticket) return { error: 'not_found' };
  if (ticket.day !== day) return { error: 'old_day' };
  if (action === 'start') {
    if (ticket.status !== 'called') return { error: 'not_called' };
    await client.execute({
      sql: "UPDATE tickets SET status = 'serving', started_at = ? WHERE id = ?",
      args: [now(), ticketId],
    });
  } else if (action === 'done') {
    if (ticket.status !== 'serving') return { error: 'not_serving' };
    await client.execute({
      sql: "UPDATE tickets SET status = 'done', ended_at = ? WHERE id = ?",
      args: [now(), ticketId],
    });
  } else if (action === 'no_show') {
    if (!['called', 'waiting'].includes(ticket.status)) return { error: 'not_waiting' };
    await client.execute({
      sql: "UPDATE tickets SET status = 'no_show', ended_at = ? WHERE id = ?",
      args: [now(), ticketId],
    });
  } else {
    return { error: 'unknown_action' };
  }
  return { ticket: await findTicket(client, shopId, ticketId) };
}

export const ticketLabel = (ticket) => `A-${String(ticket.number).padStart(3, '0')}`;
