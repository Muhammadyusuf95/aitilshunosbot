import { test } from "node:test";
import assert from "node:assert/strict";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import { PartnerRunner } from "../src/partner_runner.js";
import { runScheduled } from "../src/cron.js";

function fakeState() {
  const m = new Map();
  let alarm = null;
  return {
    storage: {
      get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined),
      put: async (k, v) => { m.set(k, structuredClone(v)); },
      delete: async (k) => { m.delete(k); },
      setAlarm: async (t) => { alarm = t; },
      deleteAlarm: async () => { alarm = null; },
    },
    alarm: () => alarm,
  };
}

/** Kanal/guruh va Durable Object imitatsiyasi bilan kontekst. */
function setup({ members = {}, chats = {} } = {}) {
  const polls = [];
  const calls = [];
  let pid = 0;
  const { ctx, sent, d1 } = makeCtx({
    tg: {
      async getMe() { return { id: 999 }; },
      async getChat(ref) { if (!chats[ref]) throw new Error("chat not found"); return chats[ref]; },
      async getChatMember(chat, uid) { return members[`${chat}:${uid}`] || members[`*:${uid}`] || { status: "member" }; },
      async sendPoll(chat, question, options, extra) { polls.push({ chat, question, options, extra }); pid++; return { message_id: pid, poll: { id: `poll${pid}` } }; },
    },
  });
  const runners = new Map();
  ctx.env = {
    PARTNER_RUNNER: {
      idFromName: (n) => n,
      get: (id) => {
        if (!runners.has(id)) {
          const r = new PartnerRunner(fakeState(), { DB: {}, TELEGRAM_TOKEN: "x", BOT_USERNAME: "testbot", CHANNEL_USERNAME: "@ch", CHANNEL_URL: "https://t.me/ch" });
          r.tg = ctx.tg; r.db = ctx.db; r.cfg = ctx.cfg;
          runners.set(id, r);
        }
        const r = runners.get(id);
        return { fetch: (url, init) => r.fetch(new Request(url, init)) };
      },
    },
  };
  return { ctx, sent, polls, runners, calls };
}

const BOT_ADMIN_CH = { "-1001:999": { status: "administrator", can_post_messages: true }, "-1001:7": { status: "creator" } };
const memberUpdate = (chat, from, status) => ({
  update_id: 1,
  my_chat_member: { chat, from, new_chat_member: { status, user: { id: 999 } } },
});
const CHANNEL = { id: -1001, type: "channel", title: "Mening kanalim", username: "mychan" };
const GROUP = { id: -2002, type: "supergroup", title: "Ona tili guruhi" };

async function runAll(runner) {
  // Alarm qo'ng'iroqlarini ketma-ket chaqiradi (vaqt kutmasdan)
  for (let i = 0; i < 500; i++) {
    const s = await runner.getSession();
    if (!s) return;
    await runner.alarm();
  }
  throw new Error("runner tugamadi");
}

test("bot kanalga admin qilinsa — avtomatik ulanadi va egasiga xabar boradi", async () => {
  const { ctx, sent } = setup({ members: BOT_ADMIN_CH });
  await handleUpdate(ctx, memberUpdate(CHANNEL, { id: 7, first_name: "Egasi" }, "administrator"));
  const p = await ctx.db.partnerGet("-1001");
  assert.equal(p.owner_id, 7);
  assert.equal(p.kind, "channel");
  assert.equal(p.active, 1);
  assert.ok(sent.some(m => m.chat === 7 && /ulandi/.test(m.text)));
});

test("bot chiqarilsa — uziladi", async () => {
  const { ctx } = setup({ members: BOT_ADMIN_CH });
  await handleUpdate(ctx, memberUpdate(CHANNEL, { id: 7, first_name: "E" }, "administrator"));
  await handleUpdate(ctx, memberUpdate(CHANNEL, { id: 7, first_name: "E" }, "kicked"));
  assert.equal((await ctx.db.partnerGet("-1001")).active, 0);
});

test("kanal egasi: panel → baza → son → aralash → vaqt → yuborish; natijada bot va kanal havolalari", async () => {
  const { ctx, sent, polls, runners } = setup({ members: BOT_ADMIN_CH });
  await handleUpdate(ctx, memberUpdate(CHANNEL, { id: 7, first_name: "E" }, "administrator"));

  await handleUpdate(ctx, priv(7, "/kanal"));
  const menu = sent.at(-1);
  assert.match(menu.text, /Kanal va guruhim/);
  assert.ok(JSON.stringify(menu.markup).includes("pt:c:-1001"));

  for (const d of ["pt:c:-1001", "pt:t:-1001", "pt:b:-1001:attest", "pt:n:-1001:attest:5", "pt:p:-1001:attest:5:a", "pt:o:-1001:attest:5:a:15"]) {
    await handleUpdate(ctx, cb(7, d));
  }
  assert.match(sent.at(-1).text, /Tasdiqlang/);
  await handleUpdate(ctx, cb(7, "pt:ok:-1001:attest:5:a:15"));
  assert.ok(sent.some(m => /Test yuborilmoqda/.test(m.text)));
  assert.ok(sent.some(m => m.chat === "-1001" && /boshlanmoqda/.test(m.text)));

  await runAll(runners.get("-1001"));
  assert.equal(polls.length, 5);
  assert.ok(polls.every(p => p.chat === "-1001" && p.extra.is_anonymous === true && p.extra.type === "quiz" && p.extra.open_period === 15));
  const fin = sent.filter(m => m.chat === "-1001").at(-1);
  assert.match(fin.text, /Test yakunlandi/);
  assert.ok(fin.text.includes("https://t.me/testbot") && fin.text.includes("https://t.me/ch"));
  const urls = JSON.stringify(fin.markup);
  assert.ok(urls.includes("https://t.me/testbot") && urls.includes("https://t.me/ch") && urls.includes("chtest_"));
});

test("boshqa odam kanal panelini ocha olmaydi; admin bo'lmagan odam test yubora olmaydi", async () => {
  const { ctx } = setup({ members: BOT_ADMIN_CH });
  await handleUpdate(ctx, memberUpdate(CHANNEL, { id: 7, first_name: "E" }, "administrator"));
  const answers = [];
  ctx.tg.answerCallback = async (id, text) => { answers.push(text); };
  await handleUpdate(ctx, cb(8, "pt:t:-1001"));
  assert.ok(answers.at(-1)?.includes("sizniki emas"));
  // egasi adminlikdan chiqqan bo'lsa
  ctx.tg.getChatMember = async (c, u) => (String(u) === "999" ? { status: "administrator", can_post_messages: true } : { status: "member" });
  const p = await ctx.db.partnerGet("-1001");
  const { launchPartnerTest } = await import("../src/handlers/partner.js");
  const r = await launchPartnerTest(ctx, p, 7, { base: "attest", count: 5, sec: "a", per: 15 });
  assert.equal(r.ok, false);
  assert.match(r.text, /administratori emassiz/);
});

test("kunlik limit va bir vaqtda bitta test", async () => {
  const { ctx, runners } = setup({ members: BOT_ADMIN_CH });
  await handleUpdate(ctx, memberUpdate(CHANNEL, { id: 7, first_name: "E" }, "administrator"));
  const p = await ctx.db.partnerGet("-1001");
  const { launchPartnerTest } = await import("../src/handlers/partner.js");
  const a = await launchPartnerTest(ctx, p, 7, { base: "bmb", count: 30, sec: "a", per: 30 });
  assert.equal(a.ok, true);
  assert.equal(a.count, 30);
  const b = await launchPartnerTest(ctx, p, 7, { base: "bmb", count: 5, sec: "a", per: 30 });
  assert.equal(b.ok, false);
  assert.match(b.text, /davom etmoqda/);
  // to'xtatish
  const res = await runners.get("-1001").fetch(new Request("https://r/stop", { method: "POST", body: "{}" }));
  assert.equal((await res.json()).ok, true);
  await ctx.db.run("UPDATE partner_chats SET tests_today = 10, tests_day = ? WHERE chat_id = '-1001'", [new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)]);
  const c = await launchPartnerTest(ctx, p, 7, { base: "bmb", count: 5, sec: "a", per: 30 });
  assert.equal(c.ok, false);
  assert.match(c.text, /limit/);
});

test("bo'lim bo'yicha va 100 tadan ko'p so'rov cheklanadi", async () => {
  const { ctx } = setup({ members: BOT_ADMIN_CH });
  const { pickPartnerQuestions, pollSections, MAX_QUESTIONS } = await import("../src/partner_bank.js");
  const secs = pollSections("milliy");
  assert.ok(secs.length > 3);
  const qs = await pickPartnerQuestions(ctx.db, "-1001", "milliy", 9999, secs[0].name);
  assert.ok(qs.length <= MAX_QUESTIONS && qs.length === Math.min(MAX_QUESTIONS, secs[0].n));
  assert.ok(qs.every(q => q.bolim === secs[0].name));
});

test("guruh: /ulash, /test faqat admin uchun; javoblar hisoblanadi; natijada havolalar", async () => {
  const { ctx, sent, polls, runners } = setup({
    members: { "-2002:999": { status: "administrator" }, "-2002:7": { status: "creator" }, "-2002:8": { status: "member" } },
  });
  const g = (id, text) => ({ update_id: 2, message: { message_id: 1, from: { id, first_name: id === 7 ? "Ega" : "Ali" }, chat: GROUP, text } });

  await handleUpdate(ctx, g(8, "/test bmb 3"));
  assert.ok(sent.at(-1).text.includes("faqat guruh administratorlari"));
  assert.equal(polls.length, 0);

  await handleUpdate(ctx, g(7, "/ulash"));
  assert.equal((await ctx.db.partnerGet("-2002")).owner_id, 7);

  await handleUpdate(ctx, g(7, "/test bmb 3 15"));
  const runner = runners.get("-2002");
  await runner.alarm(); // 1-savol
  assert.equal(polls.length, 1);
  assert.equal(polls[0].extra.is_anonymous, false);
  const poll = await ctx.db.partnerPoll("poll1");
  assert.ok(poll);
  await handleUpdate(ctx, { update_id: 3, poll_answer: { poll_id: "poll1", user: { id: 8, first_name: "Ali" }, option_ids: [poll.correct] } });
  await handleUpdate(ctx, { update_id: 4, poll_answer: { poll_id: "poll1", user: { id: 9, first_name: "Vali" }, option_ids: [(poll.correct + 1) % 4] } });
  await runAll(runner);
  assert.equal(polls.length, 3);
  const fin = sent.filter(m => String(m.chat) === "-2002").at(-1);
  assert.match(fin.text, /Test yakunlandi/);
  assert.match(fin.text, /Ali/);
  assert.ok(fin.text.includes("https://t.me/testbot") && fin.text.includes("https://t.me/ch"));
  assert.ok(JSON.stringify(fin.markup).includes("https://t.me/ch"));

  // reyting
  await handleUpdate(ctx, g(8, "/reyting"));
  assert.match(sent.at(-1).text, /reytingi/);
  assert.match(sent.at(-1).text, /Ali/);
});

test("kunlik savol: hamkor kanal va guruhga bir marta, cron qayta yubormaydi", async () => {
  const { ctx, polls } = setup({ members: BOT_ADMIN_CH });
  await handleUpdate(ctx, memberUpdate(CHANNEL, { id: 7, first_name: "E" }, "administrator"));
  await ctx.db.partnerUpsert({ chat_id: "-2002", kind: "group", title: "G", owner_id: 7 });
  const { postPartnerDaily } = await import("../src/handlers/partner.js");
  const n1 = await postPartnerDaily(ctx, "2026-12-15", 6);
  const n2 = await postPartnerDaily(ctx, "2026-12-15", 6);
  assert.equal(n1, 2);
  assert.equal(n2, 0);
  assert.equal(polls.length, 2);
  assert.equal(polls.find(p => p.chat === "-1001").extra.is_anonymous, true);
  assert.equal(polls.find(p => p.chat === "-2002").extra.is_anonymous, false);
  // o'chirilgan bo'lsa yuborilmaydi
  await ctx.db.partnerSetDaily("-2002", false);
  assert.equal(await postPartnerDaily(ctx, "2026-12-16", 6), 1);
});

test("qo'lda ulash: @username bilan; bot admin emas bo'lsa rad etiladi", async () => {
  const { ctx, sent } = setup({
    members: { "-1001:999": { status: "administrator", can_post_messages: true }, "-1001:7": { status: "creator" }, "-1003:999": { status: "member" }, "-1003:7": { status: "creator" } },
    chats: { "@mychan": CHANNEL, "@yopiq": { id: -1003, type: "channel", title: "Y", username: "yopiq" } },
  });
  await handleUpdate(ctx, priv(7, "/kanal @mychan"));
  assert.match(sent.at(-1).text, /ulandi/);
  assert.equal((await ctx.db.partnerGet("-1001")).owner_id, 7);
  await handleUpdate(ctx, priv(7, "/kanal @yopiq"));
  assert.match(sent.at(-1).text, /administrator emas/);
});

test("cron kunlik savolni hamkorlarga 08:00 dan keyin yuboradi (xato bermaydi)", async () => {
  const { ctx } = setup({ members: BOT_ADMIN_CH });
  await runScheduled(ctx, "* * * * *");
});

test("asosiy kanal (@onatilidanyordam) hamkor sifatida ulanmaydi", async () => {
  const { ctx } = setup({ members: { "-1009:999": { status: "administrator", can_post_messages: true }, "-1009:7": { status: "creator" } } });
  await handleUpdate(ctx, memberUpdate({ id: -1009, type: "channel", title: "Asosiy", username: String(ctx.cfg.CHANNEL_USERNAME).replace("@", "") }, { id: 7, first_name: "A" }, "administrator"));
  assert.equal(await ctx.db.partnerGet("-1009"), null);
});
