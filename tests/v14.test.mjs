import test from "node:test";
import assert from "node:assert/strict";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import { safeEqual, claimUpdate, floodLimited, resetFlood, sanitizeCallback } from "../src/guard.js";
import { fmtNum, fmtShort, shortDescription, publicStats } from "../src/stats.js";
import { processJobs, enqueueBroadcast, BATCH } from "../src/jobs.js";
import { landingHtml } from "../src/landing.js";

test("safeEqual", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual(undefined, "x"), false);
});

test("raqam formatlari", () => {
  assert.equal(fmtNum(12345), "12\u00A0345");
  assert.equal(fmtShort(1250), "1,3 ming");
  assert.equal(fmtShort(15000), "15 ming");
  assert.ok(shortDescription({ users: 15000 }).length <= 120);
});

test("update takrorlanishi to'siladi", async () => {
  const { ctx } = makeCtx();
  assert.equal(await claimUpdate(ctx.db, 777), true);
  assert.equal(await claimUpdate(ctx.db, 777), false);
});

test("flood limiter", () => {
  resetFlood();
  let limited = false;
  for (let i = 0; i < 12; i++) limited = floodLimited(42, 1000 + i);
  assert.equal(limited, true);
  assert.equal(sanitizeCallback("q_sec:3"), "q_sec:3");
  assert.equal(sanitizeCallback("x y"), "");
});

test("kvIncr atomik hisoblaydi", async () => {
  const { ctx } = makeCtx();
  await ctx.db.kvIncr("n", 1); await ctx.db.kvIncr("n", 1);
  assert.equal(await ctx.db.kvIncr("n", 3), 5);
});

test("/start: a'zolar soni ko'rinadi va auditoriya so'raladi", async () => {
  resetFlood();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(100, "/start"));
  const all = sent.map(s => s.text).join("\n");
  assert.match(all, /kishi allaqachon/);
  assert.match(all, /Siz kimsiz/);
});

test("/stats ochiq, kanal a'zolari bilan", async () => {
  resetFlood();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(101, "/start"));
  sent.length = 0;
  await handleUpdate(ctx, priv(101, "/stats"));
  assert.match(sent[0].text, /1\s?234/);
  assert.match(sent[0].text, /Foydalanuvchilar/);
});

test("/test viktorina boshlaydi", async () => {
  resetFlood();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(102, "/start"));
  sent.length = 0;
  await handleUpdate(ctx, priv(102, "/test"));
  assert.ok(sent.length >= 1);
});

test("reytingda ismni yashirish", async () => {
  resetFlood();
  const { ctx } = makeCtx();
  await handleUpdate(ctx, priv(103, "/start"));
  await ctx.db.recordResult(103, "Ali Valiyev", "quick", "t", 5, 10, 30);
  await ctx.db.setAnon(103, true);
  const rows = await ctx.db.leaderboard("all", 5);
  assert.equal(rows[0].name, "Yashirin ishtirokchi");
  const pb = await ctx.db.pointsBoard(5);
  assert.equal(pb[0].first_name, "Yashirin ishtirokchi");
});

test("/ochirish ma'lumotlarni o'chiradi, blok saqlanadi", async () => {
  resetFlood();
  const { ctx } = makeCtx();
  await handleUpdate(ctx, priv(104, "/start"));
  await ctx.db.recordResult(104, "X", "quick", "t", 1, 2, 3);
  await ctx.db.kvSet("block:104", 9999999999);
  await ctx.db.kvSet("last_ai:104", 1);
  await handleUpdate(ctx, cb(104, "del:yes"));
  assert.equal(await ctx.db.getUser(104), null);
  assert.equal((await ctx.db.leaderboard("all", 5)).length, 0);
  assert.equal(await ctx.db.kvGet("last_ai:104"), null);
  assert.equal(await ctx.db.kvGet("block:104"), "9999999999");
});

test("my_chat_member: bloklash faol foydalanuvchilar sonini kamaytiradi (ommaviy son esa jami bo'lib qoladi)", async () => {
  resetFlood();
  const { ctx } = makeCtx();
  await handleUpdate(ctx, priv(105, "/start"));
  await handleUpdate(ctx, priv(106, "/start"));
  assert.equal((await ctx.db.publicCounts("active")).users, 2);
  await handleUpdate(ctx, { update_id: 1, my_chat_member: { chat: { type: "private" }, from: { id: 105 }, new_chat_member: { status: "kicked" } } });
  assert.equal((await ctx.db.publicCounts("active")).users, 1);
  assert.equal((await ctx.db.publicCounts()).users, 2); // standart rejim: jami foydalanuvchilar
  await handleUpdate(ctx, { update_id: 2, my_chat_member: { chat: { type: "private" }, from: { id: 105 }, new_chat_member: { status: "member" } } });
  assert.equal((await ctx.db.publicCounts("active")).users, 2);
});

test("ommaviy xabar bo'laklab yuboriladi", async () => {
  const { ctx, sent } = makeCtx();
  for (let i = 1; i <= BATCH + 5; i++) await ctx.db.ensureUser(1000 + i, "u", "U");
  await enqueueBroadcast(ctx, "salom", 1);
  sent.length = 0;
  await processJobs(ctx);
  assert.equal(sent.length, BATCH);
  sent.length = 0;
  await processJobs(ctx);
  assert.equal(sent.length, 5);
  sent.length = 0;
  await processJobs(ctx); // yakunlash hisoboti
  assert.match(sent[0].text, /yakunlandi/);
  assert.equal(await ctx.db.nextJob(), null);
});

test("inline qidiruv natija qaytaradi", async () => {
  resetFlood();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, { update_id: 3, inline_query: { id: "iq1", from: { id: 1 }, query: "imlo" } });
  assert.ok(sent.find(s => s.inline).results.length >= 1);
});

test("bosh sahifada a'zolar soni bor", async () => {
  const { ctx } = makeCtx();
  const st = await publicStats(ctx, true);
  assert.equal(st.channel, 1234);
  assert.match(landingHtml(ctx.cfg, st), /foydalanuvchi/);
});
