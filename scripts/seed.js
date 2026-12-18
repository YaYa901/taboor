// بيانات تجريبية للتشغيل المحلي بس. بيرفض يشتغل في الإنتاج.
import { openDb, createUser, createShop, joinQueue, callNext, moveTicket, queueState } from '../src/db.js';
import { hashPassword } from '../src/auth.js';

if (process.env.NODE_ENV === 'production') {
  console.error('السكربت ده للتشغيل المحلي بس ومش بيشتغل في الإنتاج.');
  process.exit(1);
}

const db = await openDb({ url: process.env.DATABASE_URL ?? 'file:data/taboor.db' });
const password = hashPassword('password123');
const email = 'pharmacy@example.com';
const existing = await db.execute({ sql: 'SELECT * FROM users WHERE email = ?', args: [email] });
const user = existing.rows[0] ?? (await createUser(db, { name: 'صيدلية النور', email, passwordHash: password }));

const shop = await createShop(db, { ownerId: user.id, name: 'صيدلية النور', service: 'صرف روشتة واستشارة' });
const names = ['محمود', 'سارة', 'أحمد', 'هند'];
const tokens = [];
for (const name of names) {
  const ticket = await joinQueue(db, { shop, name });
  tokens.push(ticket.token);
}
await callNext(db, shop.id);
const state = await queueState(db, shop.id);
if (state.called) await moveTicket(db, { shopId: shop.id, ticketId: state.called.id, action: 'start' });

console.log('اتعملت البيانات التجريبية.');
console.log(`دخول: ${email} / password123`);
console.log(`كود المحل: ${shop.code}`);
console.log(`لينك العميل: /q/${shop.code}`);
console.log(`تذكرة تجريبية: /q/${shop.code}/t/${tokens[1]}`);
