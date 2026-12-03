import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import * as bank from "../src/bank.js";
import {
  selectQuestions, contestScore, contestMax, topicOfDay, contestPhase, getOrCreateContest, CONTESTS, MIX,
} from "../src/contest.js";
import { ContestRunner } from "../src/contest_runner.js";
import { pollTick, postSlotAnnouncement, postDailyResults, postMonthlyRanking, maybeAnnounceMonth, pollPayload, postDailyPoll } from "../src/channel.js";
import { runScheduled, inWindow } from "../src/cron.js";
import { tashkentMonth } from "../src/config.js";
import { getConfig } from "../src/config.js";

// ---------- yordamchilar ----------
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

function makeRunner(ctx) {
  const env = { DB: {}, TELEGRAM_TOKEN: "x", BOT_USERNAME: "testbot" };
  const r = new ContestRunner(fakeState(), env);
  r.tg = ctx.tg;
  r.db = ctx.db;
  return r;
}

const post = (r, path, body) => r.fetch(new Request(`https://runner${path}`, { method: "POST", body: JSON.stringify(body) })).then(x => x.json());

const Q = (i, correct = 0) => ({ question: `Savol ${i}?`, options: ["A javob", "B javob", "C javob", "D javob"], correct_option_id: correct, explanation: `Izoh ${i}`, bolim: "Test" });

async function addUser(ctx, id, name = "Ali") {
  await ctx.db.ensureUser(id, "u" + id, name);
}

// ---------- baza ----------
test("bazada takroriy savollar yo'q va hamma savol to'g'ri indeksga ega", () => {
  const all = bank.allQuestions();
  assert.equal(new Set(all.map(q => q.question.trim().toLowerCase())).size, all.length);
  for (const q of all) {
    assert.ok(q.options.length >= 2 && q.options.length <= 4);
    assert.ok(q.correct_option_id >= 0 && q.correct_option_id < q.options.length);
    assert.ok(!q.options.includes("—"));
  }
});

test("shuffleOptions: to'g'ri javob izi yo'qolmaydi, 'Barchasi' variantlari joyida qoladi", () => {
  for (const q of bank.allQuestions().slice(0, 300)) {
    const right = q.options[q.correct_option_id];
    const sh = bank.shuffleOptions(q);
    assert.equal(sh.options[sh.correct], right);
    if (!bank.safeToShuffle(q)) assert.deepEqual(sh.options, q.options);
  }
});

test("isPollSafe: uzun savol/variantlar rad etiladi", () => {
  assert.equal(bank.isPollSafe({ question: "x".repeat(293), options: ["a", "b"] }), false);
  assert.equal(bank.isPollSafe({ question: "x", options: ["a", "y".repeat(101)] }), false);
  assert.equal(bank.isPollSafe({ question: "x", options: ["a", "A"] }), false);
  assert.equal(bank.isPollSafe({ question: "x", options: ["a", "b"] }), true);
});

test("kun savoli poll chegarasiga sig'adi", () => {
  for (const d of ["2026-12-02", "2026-12-03", "2027-01-01", "2026-02-28"]) assert.ok(bank.isPollSafe(bank.dailyQuestion(d)));
});

// ---------- musobaqa tanlovi va ball ----------
test("selectQuestions: sonlar, deterministiklik, bir kunda takrorsiz", () => {
  const day = "2026-12-02";
  const mix = selectQuestions(day, "mix");
  const bmb = selectQuestions(day, "bmb", mix.questions.map(q => q.question));
  const topic = selectQuestions(day, "topic", [...mix.questions, ...bmb.questions].map(q => q.question));
  const att = selectQuestions(day, "attest", [...mix.questions, ...bmb.questions, ...topic.questions].map(q => q.question));
  assert.equal(mix.questions.length, 10);
  assert.equal(bmb.questions.length, 30);
  assert.equal(topic.questions.length, 30);
  assert.equal(att.questions.length, 40);
  assert.deepEqual(selectQuestions(day, "bmb", mix.questions.map(q => q.question)).questions, bmb.questions);
  const all = [...mix.questions, ...bmb.questions, ...topic.questions, ...att.questions].map(q => q.question);
  assert.equal(new Set(all).size, all.length);
  // mavzu testida hamma savol bitta bo'limdan
  assert.equal(new Set(topic.questions.map(q => q.bolim)).size, 1);
  assert.equal(topic.questions[0].bolim, topicOfDay(day));
  for (const q of mix.questions) assert.ok(bank.isPollSafe(q));
  for (const q of [...bmb.questions, ...topic.questions, ...att.questions]) assert.ok(q.options[q.correct_option_id]);
});

test("mavzu har kuni aylanma tartibda almashadi", () => {
  const seen = new Set();
  for (let d = 1; d <= 13; d++) seen.add(topicOfDay(`2026-12-${String(d).padStart(2, "0")}`));
  assert.ok(seen.size >= 10);
});

test("ball: BMB 63.0, attestatsiya 100, mavzu — to'g'ri javoblar soni", () => {
  assert.equal(contestMax("bmb", 30), 63);
  assert.equal(contestScore("bmb", Array(30).fill(true), 30), 63);
  assert.equal(contestScore("bmb", [...Array(10).fill(true), ...Array(20).fill(false)], 30), 11);
  assert.equal(contestScore("attest", Array(40).fill(true), 40), 100);
  assert.equal(contestScore("attest", [...Array(30).fill(true), ...Array(10).fill(false)], 40), 75);
  assert.equal(contestScore("topic", [true, false, true], 3), 2);
});

test("contestPhase: 19:30 dan oldin 'soon', 22:45 dan keyin 'closed'", () => {
  assert.equal(contestPhase("bmb", "19:29"), "soon");
  assert.equal(contestPhase("bmb", "19:30"), "open");
  assert.equal(contestPhase("attest", "20:59"), "soon");
  assert.equal(contestPhase("attest", "21:00"), "open");
  assert.equal(contestPhase("topic", "22:44"), "open");
  assert.equal(contestPhase("topic", "22:45"), "closed");
});

test("getOrCreateContest: bir kunda hamma uchun bir xil to'plam saqlanadi", async () => {
  const { ctx } = makeCtx();
  const a = await getOrCreateContest(ctx.db, "2026-12-02", "bmb");
  const b = await getOrCreateContest(ctx.db, "2026-12-02", "bmb");
  assert.deepEqual(a.questions, b.questions);
  assert.equal(a.questions.length, 30);
});

// ---------- oylik reyting ----------
test("oylik reyting: ball oyma-oy alohida, o'rin to'g'ri hisoblanadi", async () => {
  const { ctx } = makeCtx();
  for (const id of [11, 12, 13]) await addUser(ctx, id, "U" + id);
  await ctx.db.addMonthly(11, 50, "2026-11");
  await ctx.db.addMonthly(12, 80, "2026-12");
  await ctx.db.addMonthly(13, 20, "2026-12");
  await ctx.db.addMonthly(11, 10, "2026-12");
  const board = await ctx.db.monthlyBoard("2026-12", 10);
  assert.deepEqual(board.map(r => r.user_id), [12, 13, 11]);
  const r11 = await ctx.db.monthlyRank(11, "2026-12");
  assert.equal(r11.rank, 3);
  assert.equal(r11.total, 3);
  // o'tgan oyda 11 ning balli alohida
  assert.equal((await ctx.db.monthlyRank(11, "2026-11")).points, 50);
  // yangi oyda hamma 0 dan
  assert.equal((await ctx.db.monthlyBoard("2027-01", 10)).length, 0);
});

test("addPoints oylik balga ham yoziladi", async () => {
  const { ctx } = makeCtx();
  await addUser(ctx, 21);
  await ctx.db.addPoints(21, 40);
  const m = await ctx.db.monthlyRank(21, tashkentMonth());
  assert.ok(m.points >= 40);
});

// ---------- Durable Object: 30 soniyalik musobaqa ----------
test("runner: javoblar, vaqt tugashi (alarm), yakun va reyting", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 2, 14, 30, 0) });
  try {
    const { ctx, sent } = makeCtx();
    await addUser(ctx, 31, "Vali");
    const r = makeRunner(ctx);
    const qs = [Q(1, 0), Q(2, 1), Q(3, 2)];
    const out = await post(r, "/start", { uid: 31, chat: 31, name: "Vali", day: "2026-12-02", kind: "topic", title: "Ot (3 ta)", questions: qs });
    assert.ok(out.ok);
    // ikkinchi start rad etiladi
    assert.equal((await post(r, "/start", { uid: 31, chat: 31, name: "Vali", day: "2026-12-02", kind: "topic", questions: qs })).active, true);

    let s = await r.getSession();
    assert.equal(s.idx, 0);
    // to'g'ri javob
    assert.ok((await post(r, "/answer", { run: s.run, idx: 0, opt: 0 })).ok);
    s = await r.getSession();
    assert.equal(s.idx, 1);
    // eski tugma ishlamaydi
    assert.equal((await post(r, "/answer", { run: s.run, idx: 0, opt: 0 })).ok, false);
    // 30 soniya o'tadi -> alarm keyingisiga o'tkazadi
    mock.timers.tick(31000);
    await r.alarm();
    s = await r.getSession();
    assert.equal(s.idx, 2);
    assert.equal(s.log[1], false);
    // kechikkan javob ham vaqt tugagan hisoblanadi
    mock.timers.tick(31000);
    const late = await post(r, "/answer", { run: s.run, idx: 2, opt: 2 });
    assert.equal(late.ok, false);
    assert.match(late.msg, /Vaqt/);
    assert.equal(await r.getSession(), null);

    const res = await ctx.db.getContestResult("2026-12-02", "topic", 31);
    assert.equal(res.correct, 1);
    assert.equal(res.total, 3);
    assert.equal(res.score, 1);
    assert.ok(sent.some(m => /Musobaqa yakunlandi/.test(m.text)));
    assert.ok((await ctx.db.contestRank("2026-12-02", "topic", 31)).rank === 1);
    assert.ok((await ctx.db.countMistakes(31)) >= 2);
  } finally {
    mock.timers.reset();
  }
});

test("runner: ketma-ket 2 ta javobsiz savoldan keyin test to'xtatiladi", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 2, 14, 30, 0) });
  try {
    const { ctx, sent } = makeCtx();
    await addUser(ctx, 32);
    const r = makeRunner(ctx);
    await post(r, "/start", { uid: 32, chat: 32, name: "Ali", day: "2026-12-02", kind: "bmb", title: "BMB", questions: [1, 2, 3, 4, 5].map(i => Q(i)) });
    mock.timers.tick(31000); await r.alarm();
    mock.timers.tick(31000); await r.alarm();
    assert.equal(await r.getSession(), null);
    const res = await ctx.db.getContestResult("2026-12-02", "bmb", 32);
    assert.equal(res.correct, 0);
    assert.equal(res.total, 5);
    assert.ok(sent.some(m => /to'xtatildi/.test(m.text)));
  } finally { mock.timers.reset(); }
});

test("runner: erta alarm savolni o'tkazib yubormaydi; yakunlash tugmasi ishlaydi", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 2, 14, 30, 0) });
  try {
    const { ctx } = makeCtx();
    await addUser(ctx, 33);
    const r = makeRunner(ctx);
    await post(r, "/start", { uid: 33, chat: 33, name: "Ali", day: "2026-12-02", kind: "attest", title: "A", questions: [1, 2, 3].map(i => Q(i)) });
    mock.timers.tick(5000);
    await r.alarm();
    assert.equal((await r.getSession()).idx, 0);
    const s = await r.getSession();
    assert.ok((await post(r, "/stop", { run: s.run })).ok);
    assert.equal(await r.getSession(), null);
    const res = await ctx.db.getContestResult("2026-12-02", "attest", 33);
    assert.equal(res.correct, 0);
  } finally { mock.timers.reset(); }
});

// ---------- bot ichida: router orqali ----------
function withRunner(ctx) {
  const runners = new Map();
  ctx.env = {
    CONTEST_RUNNER: {
      idFromName: (n) => n,
      get: (id) => {
        if (!runners.has(id)) runners.set(id, makeRunner(ctx));
        const r = runners.get(id);
        return { fetch: (url, init) => r.fetch(new Request(url, init)) };
      },
    },
  };
  return runners;
}

test("🏆 Musobaqa menyusi va 19:30 dan oldin boshlash rad etiladi", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 2, 13, 0, 0) }); // 18:00 Toshkent
  try {
    const { ctx, sent } = makeCtx();
    withRunner(ctx);
    await handleUpdate(ctx, priv(41, "/start"));
    sent.length = 0;
    await handleUpdate(ctx, priv(41, "🏆 Musobaqa"));
    assert.match(sent.at(-1).text, /Kunlik musobaqalar/);
    assert.match(sent.at(-1).text, /19:30/);
    await handleUpdate(ctx, priv(41, "/start ct_bmb"));
    assert.match(sent.at(-1).text, /19:30/);
  } finally { mock.timers.reset(); }
});

test("19:30 dan keyin musobaqa boshlanadi, tugma orqali javob beriladi, ikkinchi urinish yo'q", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 2, 14, 35, 0) }); // 19:35 Toshkent
  try {
    const { ctx, sent } = makeCtx();
    const runners = withRunner(ctx);
    await handleUpdate(ctx, priv(42, "/start"));
    sent.length = 0;
    await handleUpdate(ctx, priv(42, "/start ct_bmb"));
    const q1 = sent.find(m => /Savol 1\/30/.test(m.text));
    assert.ok(q1, "birinchi savol yuborilmadi");
    const data = q1.markup.inline_keyboard[0][0].callback_data;
    assert.ok(data.length <= 64);
    await handleUpdate(ctx, cb(42, data));
    assert.ok(sent.some(m => /Savol 2\/30/.test(m.text)));
    // yakunlash
    const stop = sent.filter(m => m.markup).at(-1).markup.inline_keyboard[1][0].callback_data;
    await handleUpdate(ctx, cb(42, stop));
    assert.ok(sent.some(m => /Musobaqa yakunlandi/.test(m.text)));
    const day = "2026-12-02";
    assert.ok(await ctx.db.getContestResult(day, "bmb", 42));
    sent.length = 0;
    await handleUpdate(ctx, priv(42, "/start ct_bmb"));
    assert.match(sent.at(-1).text, /allaqachon/);
    // reyting tugmalari
    await handleUpdate(ctx, cb(42, `rating:c:bmb:${day}`));
    assert.match(sent.at(-1).text, /BMB testi reytingi/);
    await handleUpdate(ctx, cb(42, "rating:m"));
    assert.match(sent.at(-1).text, /Umumiy reyting/);
    await handleUpdate(ctx, cb(42, "rating:pm"));
    assert.match(sent.at(-1).text, /Umumiy reyting/);
    await handleUpdate(ctx, cb(42, "rating:points"));
    assert.match(sent.at(-1).text, /XP ballar/);
    await handleUpdate(ctx, cb(42, "rating:week"));
    assert.match(sent.at(-1).text, /Haftalik/);
    await handleUpdate(ctx, cb(42, "rating:all"));
    assert.match(sent.at(-1).text, /Reyting · Umumiy/);
  } finally { mock.timers.reset(); }
});

test("22:45 dan keyin yangi urinish yopiq", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 2, 17, 50, 0) }); // 22:50
  try {
    const { ctx, sent } = makeCtx();
    withRunner(ctx);
    await handleUpdate(ctx, priv(43, "/start"));
    await handleUpdate(ctx, priv(43, "/start ct_topic"));
    assert.match(sent.at(-1).text, /yopilgan/);
  } finally { mock.timers.reset(); }
});

// ---------- kanal dasturi ----------
function channelCtx() {
  const polls = [];
  const posts = [];
  const made = makeCtx({
    tg: {
      async sendPoll(chat, q, options, extra) { polls.push({ chat, q, options, extra }); return { message_id: polls.length, poll: { id: "p" + polls.length } }; },
      async sendHtml(chat, text, markup) { posts.push({ chat, text, markup }); return { message_id: posts.length }; },
    },
  });
  return { ...made, polls, posts };
}

test("kechki aralash test: har daqiqada bittadan, 30 soniyalik quiz-poll, keyin kreativ havola", async () => {
  const { ctx, polls, posts } = channelCtx();
  const day = "2026-12-02";
  const mins = [];
  for (let m = 0; m < 12; m++) mins.push(`19:${String(m).padStart(2, "0")}`);
  const results = [];
  for (const hhmm of mins) {
    results.push(await pollTick(ctx, day, hhmm));
    results.push(await pollTick(ctx, day, hhmm)); // bir daqiqada ikki marta — ikkinchisi hech narsa yubormaydi
  }
  assert.equal(polls.length, 10);
  for (const [i, p] of polls.entries()) {
    assert.equal(p.chat, "@ch");
    assert.equal(p.extra.type, "quiz");
    assert.equal(p.extra.open_period, 30);
    assert.equal(p.extra.is_anonymous, true);
    assert.ok(p.q.startsWith(`[${i + 1}/10] `));
    assert.ok(p.q.length <= 300);
    assert.ok(p.options.length >= 2 && p.options.every(o => o.length <= 100));
    assert.ok(p.extra.correct_option_id >= 0 && p.extra.correct_option_id < p.options.length);
    assert.ok(!p.extra.explanation || p.extra.explanation.length <= 200);
  }
  const program = posts.find(p => /Kechki musobaqalar/.test(p.text));
  assert.ok(program, "kreativ havola posti yo'q");
  const urls = program.markup.inline_keyboard.flat().map(b => b.url).filter(Boolean);
  assert.ok(urls.some(u => u.includes("start=ct_bmb")));
  assert.ok(urls.some(u => u.includes("start=ct_topic")));
  assert.ok(urls.some(u => u.includes("start=ct_attest")));
  assert.equal(results.filter(r => r === "program").length, 1);
  // 19:30 dan keyin hech narsa yuborilmaydi
  assert.equal(await pollTick(ctx, day, "19:31"), "skip");
  assert.equal(polls.length, 10);
});

test("tick o'tkazib yuborilsa ham savollar tartibi saqlanadi", async () => {
  const { ctx, polls } = channelCtx();
  await pollTick(ctx, "2026-12-02", "19:00");
  await pollTick(ctx, "2026-12-02", "19:03"); // 19:01, 19:02 o'tkazib yuborilgan
  assert.deepEqual(polls.map(p => p.q.slice(0, 6)), ["[1/10]", "[2/10]"]);
});

test("pollPayload: izoh 200 belgidan oshmaydi", () => {
  const q = { question: "S?", options: ["a", "b", "c"], correct_option_id: 1, explanation: "x".repeat(500) };
  const p = pollPayload(q);
  assert.ok(p.extra.explanation.length <= 200);
  assert.equal(p.options[p.extra.correct_option_id], "b");
});

test("07:30 kun savoli quiz-poll sifatida yuboriladi", async () => {
  const { ctx, polls } = channelCtx();
  assert.ok(await postDailyPoll(ctx, "2026-12-02"));
  assert.equal(polls.length, 1);
  assert.equal(polls[0].extra.type, "quiz");
  assert.ok(polls[0].q.startsWith("📅 Kun savoli"));
});

test("slot e'loni: 'Testni boshlash' havolasi bor", async () => {
  const { ctx, posts } = channelCtx();
  await postSlotAnnouncement(ctx, "attest", "2026-12-02");
  assert.match(posts[0].text, /Attestatsiya testi/);
  assert.ok(posts[0].markup.inline_keyboard[0][0].url.endsWith("?start=ct_attest"));
});

test("kunlik natijalar: TOP-3 ga bonus va kanal posti", async () => {
  const { ctx, posts } = channelCtx();
  const day = "2026-12-02";
  for (const [id, correct, dur] of [[51, 20, 300], [52, 20, 250], [53, 10, 100], [54, 5, 90]]) {
    await addUser(ctx, id, "U" + id);
    await ctx.db.saveContestResult(day, "topic", id, "U" + id, correct, 30, correct, dur);
  }
  const before = await ctx.db.monthlyRank(52, tashkentMonth());
  assert.ok(await postDailyResults(ctx, day));
  assert.match(posts.at(-1).text, /Kun natijalari/);
  const after = await ctx.db.monthlyRank(52, tashkentMonth());
  assert.equal(after.points - before.points, 30); // 52 tezroq — 1-o'rin
  assert.equal((await ctx.db.monthlyRank(51, tashkentMonth())).points, 20);
  const board = await ctx.db.contestBoard(day, "topic", 10);
  assert.deepEqual(board.map(r => r.user_id), [52, 51, 53, 54]);
});

test("oy yakuni: reyting kanalda e'lon qilinadi (bir marta)", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 31, 18, 30, 0) }); // 31-dekabr 23:30 Toshkent
  try {
    const { ctx, posts } = channelCtx();
    for (const [id, p] of [[61, 90], [62, 70], [63, 10]]) {
      await addUser(ctx, id, "R" + id);
      await ctx.db.addMonthly(id, p, "2026-12");
    }
    assert.equal(await maybeAnnounceMonth(ctx, "2026-12-31", "23:29"), false);
    assert.equal(await maybeAnnounceMonth(ctx, "2026-12-31", "23:30"), true);
    assert.equal(await maybeAnnounceMonth(ctx, "2026-12-31", "23:31"), false);
    const p = posts.at(-1);
    assert.match(p.text, /Dekabr 2026/);
    assert.ok(p.text.indexOf("R61") < p.text.indexOf("R62"));
    assert.match(p.text, /0 dan/);
  } finally { mock.timers.reset(); }
});

test("oy yakuni e'loni o'tkazib yuborilsa, keyingi oy 1-kunida yetkaziladi", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1, 5, 0, 0) }); // 1-yanvar 10:00 Toshkent
  try {
    const { ctx, posts } = channelCtx();
    await addUser(ctx, 71, "Z");
    await ctx.db.addMonthly(71, 40, "2026-12");
    assert.equal(await maybeAnnounceMonth(ctx, "2027-01-01", "10:00"), true);
    assert.match(posts.at(-1).text, /Dekabr 2026/);
  } finally { mock.timers.reset(); }
});

// ---------- cron ----------
test("cron: 07:30 / 19:00 pollar / 19:30 / 20:00 / 21:00 vaqtlarida to'g'ri postlar (bitta trigger)", async () => {
  const { ctx, posts, polls } = channelCtx();
  const run = async (h, m) => {
    mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 2, h - 5, m, 0) });
    try { await runScheduled(ctx, "* * * * *"); } finally { mock.timers.reset(); }
  };
  await run(7, 30);
  assert.equal(polls.length, 1);
  await run(7, 31);
  assert.equal(polls.length, 1, "kun savoli ikki marta yuborilmasligi kerak");
  // kechki aralash test — oddiy daqiqalik cron orqali
  await run(19, 0);
  assert.equal(polls.length, 2);
  assert.ok(posts.some(p => /Kechki aralash test boshlandi/.test(p.text)));
  for (let m = 1; m < 10; m++) await run(19, m);
  assert.equal(polls.length, 11);
  await run(19, 10);
  assert.ok(posts.some(p => /Kechki musobaqalar/.test(p.text)));
  await run(19, 30);
  assert.ok(posts.some(p => /BMB testi boshlandi/.test(p.text)));
  await run(20, 0);
  assert.ok(posts.some(p => /Mavzulashtirilgan test boshlandi/.test(p.text)));
  await run(21, 0);
  assert.ok(posts.some(p => /Attestatsiya testi boshlandi/.test(p.text)));
  const n = posts.length;
  await run(21, 1);
  assert.equal(posts.length, n, "e'lon takrorlanmaydi");
  // yurak urishi yozildi
  assert.ok(Number(await ctx.db.kvGet("cron:last", 0)) > 0);
});

test("cron: xato bo'lsa keyingi daqiqada qayta uriniladi va xato yozib qo'yiladi", async () => {
  let fail = true;
  const polls = [];
  const { ctx } = makeCtx({
    tg: {
      async sendPoll(chat, q, o, e) { if (fail) throw new Error("Bad Request: CHAT_ADMIN_REQUIRED"); polls.push(q); return { message_id: 1 }; },
      async sendHtml() { return { message_id: 1 }; },
    },
  });
  const run = async (h, m) => {
    mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 2, h - 5, m, 0) });
    try { await runScheduled(ctx, "* * * * *"); } finally { mock.timers.reset(); }
  };
  await run(7, 30);
  const err = JSON.parse(await ctx.db.kvGet("err:last"));
  assert.match(err.msg, /CHAT_ADMIN_REQUIRED/);
  fail = false;
  await run(7, 31);
  assert.equal(polls.length, 1);
});

test("inWindow", async () => {
  assert.ok(inWindow("19:35", "19:30", 10));
  assert.ok(!inWindow("19:40", "19:30", 10));
  assert.ok(!inWindow("19:29", "19:30", 10));
});

test("wrangler.toml: bitta cron va DO migratsiyasi e'lon qilingan", async () => {
  const { readFileSync } = await import("node:fs");
  const t = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(t, /crons = \["\* \* \* \* \*"\]/);
  assert.match(t, /class_name = "ContestRunner"/);
  assert.match(t, /new_sqlite_classes = \["ContestRunner"\]/);
});

test("getConfig: AI sozlamalari yo'q", () => {
  const cfg = getConfig({});
  assert.equal("AI_DAILY_LIMIT" in cfg, false);
  assert.equal("AI_COOLDOWN_SEC" in cfg, false);
});
