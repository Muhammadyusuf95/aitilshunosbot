// v16: botni bloklagan/qaytgan foydalanuvchilar hisobi, ommaviy son, xabarlarni o'chirish
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import { publicStats, refreshProfileCounter } from "../src/stats.js";
import { isUserGone } from "../src/jobs.js";

const chatMember = (id, oldS, newS) => ({
  update_id: Math.floor(Math.random() * 1e9),
  my_chat_member: { chat: { id, type: "private" }, from: { id, first_name: "Ali" }, old_chat_member: { status: oldS }, new_chat_member: { status: newS } },
});

async function seed(ctx, ids) {
  await ctx.db.ensureSchema(true);
  for (const id of ids) await ctx.db.ensureUser(id, "u" + id, "User" + id);
}

test("ensureSchema mavjud users jadvaliga yangi ustunlarni qo'shadi (eski bazada ham)", async () => {
  const { ctx, d1 } = makeCtx();
  d1.raw.exec("DROP TABLE users; CREATE TABLE users (user_id INTEGER PRIMARY KEY, username TEXT DEFAULT '', first_name TEXT DEFAULT '', points INTEGER DEFAULT 0, streak INTEGER DEFAULT 0, best_streak INTEGER DEFAULT 0, last_active TEXT DEFAULT '', status TEXT DEFAULT 'active', referred_by INTEGER, invites INTEGER DEFAULT 0, daily_done TEXT, reminders INTEGER DEFAULT 1, exam_date TEXT, exam_name TEXT, quiz_alerts INTEGER DEFAULT 0, joined_at TEXT DEFAULT CURRENT_TIMESTAMP); INSERT INTO users (user_id, first_name, points) VALUES (7, 'Eski', 55);");
  delete globalThis.__aitUserColsV16;
  await ctx.db.ensureSchema(true);
  const u = await ctx.db.getUser(7);
  assert.equal(u.points, 55);               // mavjud ma'lumot saqlangan
  assert.equal(u.block_count, 0);           // yangi ustun bor
  await ctx.db.ensureSchema(true);          // qayta chaqirish xatosiz
});

test("botni bloklash -> 'blocked', blokdan chiqarish -> 'active' va qaytish xabari", async () => {
  const { ctx, sent } = makeCtx();
  await seed(ctx, [10, 11]);
  await handleUpdate(ctx, chatMember(10, "member", "kicked"));
  let u = await ctx.db.getUser(10);
  assert.equal(u.status, "blocked");
  assert.equal(u.block_by, "user");
  assert.equal(u.block_count, 1);
  assert.ok(u.blocked_at);
  const bc = await ctx.db.userCounts();
  assert.equal(bc.left, 1); assert.equal(bc.total, 2); assert.equal(bc.active, 1);

  await handleUpdate(ctx, chatMember(10, "kicked", "member"));
  u = await ctx.db.getUser(10);
  assert.equal(u.status, "active");
  assert.ok(u.returned_at);
  assert.ok(sent.some(m => m.chat === 10 && /Qaytganingiz bilan/.test(m.text)));
  const c2 = await ctx.db.userCounts();
  assert.equal(c2.returned, 1); assert.equal(c2.left, 0);
});

test("yangi foydalanuvchiga 'member' hodisasida qaytish xabari yuborilmaydi", async () => {
  const { ctx, sent } = makeCtx();
  await seed(ctx, []);
  await handleUpdate(ctx, chatMember(500, "left", "member"));
  assert.equal(sent.length, 0);
});

test("admin bloklagan foydalanuvchi my_chat_member orqali blokdan chiqmaydi", async () => {
  const { ctx } = makeCtx();
  await seed(ctx, [20]);
  await ctx.db.setAdminBlock(20, true);
  await handleUpdate(ctx, chatMember(20, "kicked", "member"));
  assert.equal((await ctx.db.getUser(20)).status, "blocked");
  const c = await ctx.db.userCounts();
  assert.equal(c.adminBlocked, 1); assert.equal(c.left, 0);
});

test("bloklagan foydalanuvchi o'zi yozsa 'qaytdi' deb hisoblanadi", async () => {
  const { ctx } = makeCtx();
  await seed(ctx, [30]);
  await handleUpdate(ctx, chatMember(30, "member", "kicked"));
  await handleUpdate(ctx, priv(30, "/stats"));
  const u = await ctx.db.getUser(30);
  assert.equal(u.status, "active");
  assert.ok(u.returned_at);
});

test("ommaviy son: jami foydalanuvchilar (bloklaganlar ham), bloklar soni ochilmaydi", async () => {
  const { ctx, sent } = makeCtx();
  await seed(ctx, [1, 2, 3, 4]);
  await ctx.db.blockMany([3, 4], "user");
  const st = await publicStats(ctx, true);
  assert.equal(st.users, 4);
  assert.ok(!("blocked" in st) && !("left" in st));
  await handleUpdate(ctx, priv(2, "/stats"));
  const txt = sent.map(s => s.text).join("\n");
  assert.match(txt, /Foydalanuvchilar: <b>4<\/b>/);
  assert.doesNotMatch(txt, /blok|to'xtatgan/i);
});

test("PUBLIC_USERS_MODE=active bo'lsa faqat faollar sanaladi", async () => {
  const { ctx } = makeCtx();
  await seed(ctx, [1, 2, 3]);
  await ctx.db.blockMany([3], "user");
  assert.equal((await ctx.db.publicCounts("active")).users, 2);
  assert.equal((await ctx.db.publicCounts("total")).users, 3);
});

test("/stop eslatma va viktorina xabarlarini o'chiradi, /sozlamalar profilni ochadi", async () => {
  const { ctx, sent } = makeCtx();
  await seed(ctx, [40]);
  await ctx.db.setReminders(40, true); await ctx.db.setQuizAlerts(40, true);
  await handleUpdate(ctx, priv(40, "/stop"));
  const u = await ctx.db.getUser(40);
  assert.equal(u.reminders, 0); assert.equal(u.quiz_alerts, 0);
  assert.ok(sent.some(m => /o'chirildi/.test(m.text)));
  await handleUpdate(ctx, priv(40, "/sozlamalar"));
  assert.ok(sent.some(m => m.markup?.inline_keyboard?.flat().some(b => b.callback_data === "prof:rem_toggle")));
});

test("xabar ostidagi 'o'chirish' tugmasi obunani o'chiradi", async () => {
  const { ctx } = makeCtx();
  await seed(ctx, [41]);
  await ctx.db.setReminders(41, true); await ctx.db.setQuizAlerts(41, true);
  await handleUpdate(ctx, cb(41, "prof:mute_rem"));
  let u = await ctx.db.getUser(41);
  assert.equal(u.reminders, 0); assert.equal(u.quiz_alerts, 1);
  await handleUpdate(ctx, cb(41, "prof:mute_qa"));
  u = await ctx.db.getUser(41);
  assert.equal(u.quiz_alerts, 0);
});

test("ommaviy xabarda faqat 403 / 'chat not found' foydalanuvchini bloklangan qiladi", () => {
  assert.equal(isUserGone({ code: 403, message: "Forbidden: bot was blocked by the user" }), true);
  assert.equal(isUserGone({ code: 400, message: "Bad Request: chat not found" }), true);
  assert.equal(isUserGone({ code: 400, message: "Bad Request: can't parse entities" }), false);
  assert.equal(isUserGone({ code: 500, message: "oops" }), false);
});

test("profil hisoblagichi: matn o'zgargandagina Telegram'ga yuboriladi, 30 daqiqadan tez emas", async () => {
  let shortCalls = 0, longCalls = 0, lastLong = "";
  const { ctx } = makeCtx({ tg: {
    async setMyShortDescription() { shortCalls++; },
    async setMyDescription(t) { longCalls++; lastLong = t; },
  } });
  await seed(ctx, [1, 2, 3]);
  assert.equal(await refreshProfileCounter(ctx, "Asosiy matn"), true);
  assert.equal(shortCalls, 1); assert.equal(longCalls, 1);
  assert.match(lastLong, /^👥 3 a'zo/);
  assert.equal(await refreshProfileCounter(ctx, "Asosiy matn"), false); // 30 daqiqa o'tmagan
  await ctx.db.kvSet("profile:counter_at", 0);
  await refreshProfileCounter(ctx, "Asosiy matn");                      // matn o'zgarmagan
  assert.equal(shortCalls, 1); assert.equal(longCalls, 1);
  await ctx.db.ensureUser(9, "n", "New");
  await ctx.db.kvSet("profile:counter_at", 0);
  await refreshProfileCounter(ctx, "Asosiy matn");
  assert.equal(shortCalls, 2);
});
