import { test } from "node:test";
import assert from "node:assert/strict";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import { countSyllables, syllabify, spellingAudit, essayStats, normalizeApostrophes } from "../src/lang.js";
import { parseLessons, parseMaterials } from "../src/content_data.js";
import { lessonPages } from "../src/handlers/lessons.js";
import { buildEssayReport } from "../src/handlers/cert.js";
import { analyzeWord } from "../src/handlers/tools.js";
import { mainMenu, MENU_BUTTONS } from "../src/keyboards.js";

test("bo'g'in: oʻ bitta unli, sh/ch bitta undosh, tutuq bo'g'inni yopadi", () => {
  const cases = { ona: "o-na", maktab: "mak-tab", kitob: "ki-tob", "qo'shni": "qoʻsh-ni", "ma'no": "maʼ-no", "san'at": "sanʼ-at", "o'quvchi": "oʻ-quv-chi", yangi: "yan-gi", sinf: "sinf", chiroyli: "chi-roy-li", "O'zbekiston": "Oʻz-be-kis-ton" };
  for (const [w, exp] of Object.entries(cases)) assert.equal(syllabify(w).join("-"), exp, w);
  assert.equal(countSyllables("o'qituvchi"), 4);
  assert.equal(countSyllables("shahar"), 2);
  assert.equal(countSyllables("ўқувчи"), 3);
  assert.equal(countSyllables("sh"), 0);
});

test("apostrof: oʻ/gʻ va tutuq to'g'ri ajratiladi", () => {
  assert.equal(normalizeApostrophes("o'zbek, g'oya, ma'no, ta’lim, ko‘p"), "oʻzbek, gʻoya, maʼno, taʼlim, koʻp");
});

test("imlo: h/x tuzatiladi, to'g'ri so'zlarga tegilmaydi, yolg'on xabar yo'q", () => {
  const r = spellingAudit("Xozir xamma xalq xayr aytdi. Shuning uchun xar kim hech narsa bilmaydi.");
  assert.equal(r.fixed, "Hozir hamma xalq xayr aytdi. Shuning uchun har kim hech narsa bilmaydi.");
  assert.equal(r.notes.filter(n => /→/.test(n)).length, 3);
  const clean = spellingAudit("Bu matn to'g'ri yozilgan. Hech qanday xato yo'q.");
  assert.equal(clean.notes.length, 1); // faqat apostrof haqida
  const ok = spellingAudit("Hamma hozir keldi.");
  assert.deepEqual(ok.notes, []);
  const cyr = spellingAudit("Бугун ҳаво яхши.");
  assert.equal(cyr.fixed, "Бугун ҳаво яхши.");
});

test("esse hisoboti: qisqa va uzun matn", () => {
  const short = buildEssayReport("Salom. Bu juda qisqa matn.");
  assert.match(short.html, /Hajm kam/);
  const long = ("Ona tili millatning ruhi hisoblanadi. " + "Har bir inson uni asrab-avaylashi kerak. ").repeat(30);
  const rep = buildEssayReport(long);
  assert.ok(rep.st.words > 150);
  assert.match(rep.html, /takrorlangan/);
});

test("esse statistikasi", () => {
  const st = essayStats("Birinchi gap. ikkinchi gap!\n\nUchinchi abzats");
  assert.equal(st.paragraphs, 2);
  assert.equal(st.sentences, 3);
  assert.equal(st.noCapital, 1);
  assert.equal(st.endsOk, false);
});

test("analyzeWord", () => {
  const a = analyzeWord("o'quvchi");
  assert.equal(a.syllables.length, 3);
  assert.deepEqual(a.vowels, ["oʻ", "u", "i"]);
});

test("darslar bazasi: tuzilma tekshiriladi, noto'g'ri yozuvlar tashlab yuboriladi", () => {
  const L = parseLessons({
    bolimlar: [
      { nom: "Morfologiya", emoji: "📘", darslar: [{ nom: "Ot", matn: "Matn" }, { nom: "Bo'sh" }, { nom: "Fayl", fayl: "ABC" }, { nom: "Ot", matn: "Yana" }] },
      { nom: "" },
      { nom: "Sintaksis", darslar: [] },
    ],
  });
  assert.equal(L.length, 2);
  assert.equal(L[0].darslar.length, 3);
  assert.equal(new Set(L[0].darslar.map(d => d.key)).size, 3);
  assert.equal(L[1].emoji, "📘");
  assert.deepEqual(parseLessons({}), []);
  assert.deepEqual(parseLessons({ bolimlar: [] }), []);
});

test("materiallar bazasi: bo'limlar bo'yicha guruhlanadi", () => {
  const G = parseMaterials({ materiallar: [
    { nom: "A", bolim: "Esse", matn: "x" }, { nom: "B", bolim: "Esse", havola: "https://example.com" },
    { nom: "C", matn: "y" }, { nom: "D", havola: "javascript:alert(1)" }, { nom: "E" },
  ] });
  assert.equal(G.length, 2);
  assert.equal(G[0].items.length, 2);
  assert.equal(G[1].nom, "Umumiy");
  assert.equal(G[1].items.length, 1); // xavfli havola tashlandi
});

test("lessonPages: uzun matn sahifalarga bo'linadi, har bir sahifa Telegram chegarasiga sig'adi", () => {
  const text = Array.from({ length: 200 }, (_, i) => `${i + 1}-abzats & <teg> matni bu yerda yoziladi.`).join("\n\n");
  const pages = lessonPages(text);
  assert.ok(pages.length > 1);
  for (const p of pages) assert.ok(p.length < 3600);
  assert.equal(lessonPages("Qisqa").length, 1);
});

test("bosh menyu: yangi tuzilma, mavjud funksiyalar (Ilmiy tadqiqot ham) saqlangan", () => {
  const kb = mainMenu(false).keyboard.flat().map(b => b.text);
  assert.deepEqual(kb, ["🎯 Testlar", "🏆 Musobaqa", "🎓 Milliy sertifikat", "📚 Online dars", "📅 Kun savoli", "🔁 Xatolar ustida", "📚 Ilmiy tadqiqot", "🔤 Alifbo o'girish", "🛠 Til vositalari", "🥇 Reyting", "👤 Profil va sinf", "📣 Kanal va guruhim"]);
  assert.ok(mainMenu(true).keyboard.flat().some(b => b.text === "🛡 Admin panel"));
  for (const t of kb) assert.ok(MENU_BUTTONS.has(t));
});

test("📚 Online dars bo'sh bazada chiroyli xabar beradi; sertifikat menyusida esse va materiallar bor", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(81, "/start"));
  await handleUpdate(ctx, priv(81, "📚 Online dars"));
  assert.match(sent.at(-1).text, /tez orada/);
  await handleUpdate(ctx, priv(81, "🎓 Milliy sertifikat"));
  const data = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);
  assert.ok(data.includes("essay:menu"));
  assert.ok(data.includes("cert:res"));
  await handleUpdate(ctx, cb(81, "cert:res"));
  assert.match(sent.at(-1).text, /Milliy sertifikat materiallari/);
  await handleUpdate(ctx, cb(81, "essay:menu"));
  assert.match(sent.at(-1).text, /Esse tekshirish/);
  await handleUpdate(ctx, cb(81, "essay:rubric"));
  assert.match(sent.at(-1).text, /24 ball/);
  await handleUpdate(ctx, cb(81, "essay:samples:0"));
  assert.match(sent.at(-1).text, /Namuna/);
});

test("esse yuborish oqimi: XP kuniga 3 marta beriladi", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(82, "/start"));
  const essay = "Ona tili — millatning ko'zgusi. Xar bir inson uni sevishi kerak. ".repeat(6);
  let xpMsgs = 0;
  for (let i = 0; i < 4; i++) {
    await handleUpdate(ctx, cb(82, "essay:send"));
    await handleUpdate(ctx, priv(82, essay));
    if (/\+15 XP/.test(sent.at(-1).text)) xpMsgs++;
  }
  assert.equal(xpMsgs, 3);
  assert.match(sent.at(-1).text, /limiti/);
});

test("til vositalari: bo'g'in va she'r tahlili", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(83, "/start"));
  await handleUpdate(ctx, cb(83, "tool:morph"));
  await handleUpdate(ctx, priv(83, "maktab o'quvchi"));
  assert.match(sent.at(-1).text, /mak-tab/);
  await handleUpdate(ctx, cb(83, "tool:poem"));
  await handleUpdate(ctx, priv(83, "Ona yurt\nOna tilim"));
  assert.match(sent.at(-1).text, /misra/);
  await handleUpdate(ctx, cb(83, "tool:refs"));
  assert.match(sent.at(-1).text, /GOST/);
});

test("admin: hujjat yuborsa file_id qaytariladi", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(1, "/start"));
  await handleUpdate(ctx, priv(1, "", { document: { file_id: "BQACAgIAAxkBAAI" } }));
  assert.match(sent.at(-1).text, /BQACAgIAAxkBAAI/);
});

// ===== v15.1: mashq rejimi, tiklangan funksiyalar, diagnostika =====
import { mock } from "node:test";
import { ContestRunner } from "../src/contest_runner.js";
import { buildDiagnostics } from "../src/diagnostics.js";
import { runScheduled } from "../src/cron.js";

function fakeState() {
  const m = new Map(); let alarm = null;
  return { storage: { get: async k => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async k => { m.delete(k); }, setAlarm: async t => { alarm = t; }, deleteAlarm: async () => { alarm = null; } }, alarm: () => alarm };
}
function withRunner(ctx) {
  const runners = new Map();
  ctx.env = { CONTEST_RUNNER: { idFromName: n => n, get: id => {
    if (!runners.has(id)) { const r = new ContestRunner(fakeState(), { DB: {}, TELEGRAM_TOKEN: "x", BOT_USERNAME: "testbot" }); r.tg = ctx.tg; r.db = ctx.db; runners.set(id, r); }
    const r = runners.get(id);
    return { fetch: (url, init) => r.fetch(new Request(url, init)) };
  } } };
}

test("mashq rejimi: 10 / 30 / 30 / 40 savol, 30 soniya, reytingga yozilmaydi, qayta ishlash mumkin", async () => {
  const { ctx, sent } = makeCtx();
  withRunner(ctx);
  await handleUpdate(ctx, priv(91, "/start"));
  await handleUpdate(ctx, priv(91, "🎯 Testlar"));
  const data = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);
  assert.ok(data.includes("pr:menu"), "Testlar menyusida mashq tugmasi yo'q");
  for (const [go, total] of [["pr:go:mix", 10], ["pr:go:bmb", 30], ["pr:go:attest", 40]]) {
    sent.length = 0;
    await handleUpdate(ctx, cb(91, go));
    const q1 = sent.find(m => new RegExp(`Savol 1/${total}\\b`).test(m.text));
    assert.ok(q1, `${go}: ${total} savollik test boshlanmadi`);
    assert.match(q1.text, /30 s/);
    const stop = q1.markup.inline_keyboard[1][0].callback_data;
    await handleUpdate(ctx, cb(91, stop));
    assert.ok(sent.some(m => /Mashq yakunlandi/.test(m.text)));
  }
  // mavzulashtirilgan: mavzu tanlanadi
  await handleUpdate(ctx, cb(91, "pr:topics"));
  const topicBtn = sent.at(-1).markup.inline_keyboard[0][0];
  assert.match(topicBtn.callback_data, /^pr:t:0$/);
  sent.length = 0;
  await handleUpdate(ctx, cb(91, "pr:t:0"));
  const q = sent.find(m => /Savol 1\/30\b/.test(m.text));
  assert.ok(q);
  await handleUpdate(ctx, cb(91, q.markup.inline_keyboard[1][0].callback_data));
  // reytingga yozilmagan, kunlik urinish ham sarflanmagan
  assert.equal(await ctx.db.getContestResult("2026-12-02", "bmb", 91), null);
  assert.equal(await ctx.db.contestCount("2026-12-02", "attest"), 0);
});

test("mashq: javoblar ketma-ket, 30 ta savoldan keyin natija", async () => {
  const { ctx, sent } = makeCtx();
  withRunner(ctx);
  await handleUpdate(ctx, priv(92, "/start"));
  await handleUpdate(ctx, cb(92, "pr:go:mix"));
  for (let i = 1; i <= 10; i++) {
    const q = sent.filter(m => new RegExp(`Savol ${i}/10\\b`).test(m.text) && m.markup).at(-1);
    assert.ok(q, `savol ${i} yo'q`);
    await handleUpdate(ctx, cb(92, q.markup.inline_keyboard[0][0].callback_data));
  }
  assert.ok(sent.some(m => /Mashq yakunlandi/.test(m.text)));
  assert.ok(sent.at(-1).markup.inline_keyboard.flat().some(b => b.callback_data === "pr:menu"));
});

test("ilgari mavjud funksiyalar saqlangan: Ilmiy tadqiqot, haftalik/oylik/ballar reytingi, eski tezkor testlar", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(93, "/start"));
  await handleUpdate(ctx, priv(93, "📚 Ilmiy tadqiqot"));
  assert.match(sent.at(-1).text, /Ilmiy tadqiqot/);
  await handleUpdate(ctx, cb(93, "res:outline"));
  await handleUpdate(ctx, priv(93, "Frazeologizmlar semantikasi"));
  assert.match(sent.at(-1).text, /Akademik andoza/);
  assert.match(sent.at(-1).text, /Frazeologizmlar/);
  await handleUpdate(ctx, priv(93, "🎯 Testlar"));
  const d = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);
  for (const k of ["q_quick", "q_bmb30", "q_attest", "q_sections", "q_exam", "q_duel", "q_group_help"]) assert.ok(d.includes(k), k);
  await handleUpdate(ctx, priv(93, "🥇 Reyting"));
  const r = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data.replace(/:\d{4}-\d\d-\d\d$/, ""));
  for (const k of ["rating:m", "rating:pm", "rating:all", "rating:week", "rating:month", "rating:points", "rating:c:bmb", "rating:c:topic", "rating:c:attest"]) assert.ok(r.includes(k), k);
});

test("yakshanba 18:45 — haftalik g'oliblar avvalgidek e'lon qilinadi", async () => {
  const posts = [];
  const { ctx } = makeCtx({ tg: { async sendHtml(c, t) { posts.push(t); return { message_id: 1 }; }, async sendPoll() { return { message_id: 1 }; } } });
  await ctx.db.ensureUser(95, "w", "Haftalik");
  await ctx.db.recordResult(95, "Haftalik", "quick", "x", 9, 10, 100);
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 6, 13, 45, 0) }); // yakshanba 18:45 Toshkent
  try { await runScheduled(ctx, "* * * * *"); } finally { mock.timers.reset(); }
  assert.ok(posts.some(t => /Hafta g'oliblari/.test(t)));
});

test("schema.sql ishga tushirilmagan bo'lsa ham bot o'zi jadvallarni yaratadi", async () => {
  const { ctx } = makeCtx();
  for (const t of ["monthly_points", "monthly_invites", "contests", "contest_results", "lesson_views"]) await ctx.db.run(`DROP TABLE ${t}`);
  await assert.rejects(() => ctx.db.addMonthly(1, 5));
  await ctx.db.ensureSchema(true);
  await ctx.db.addMonthly(1, 5, "2026-12");
  assert.equal((await ctx.db.monthlyRank(1, "2026-12")).points, 5);
  await ctx.db.ensureSchema(true); // takroriy chaqiruv xavfsiz
});

test("diagnostika: cron, baza, kanal huquqlari va xatolar ko'rsatiladi", async () => {
  const { ctx } = makeCtx({ tg: { async call(m) { return m === "getMe" ? { id: 5 } : { status: "administrator", can_post_messages: true, can_pin_messages: true, can_change_info: false }; } } });
  let t = await buildDiagnostics(ctx);
  assert.match(t, /hali bir marta ham ishlamagan/);
  await ctx.db.kvSet("cron:last", Date.now());
  await ctx.db.kvSet("err:last", JSON.stringify({ t: "x", tag: "daily poll", msg: "CHAT_ADMIN_REQUIRED" }));
  t = await buildDiagnostics(ctx);
  assert.match(t, /ishlayapti/);
  assert.match(t, /yangi jadvallar mavjud/);
  assert.match(t, /Xabar yuborish huquqi: bor/);
  assert.match(t, /CHAT_ADMIN_REQUIRED/);
});

test("admin: diagnostika va qo'lda kanal sinovlari ishlaydi", async () => {
  const polls = []; const posts = [];
  const { ctx, sent } = makeCtx({ tg: {
    async call(m) { return m === "getMe" ? { id: 5 } : { status: "administrator", can_post_messages: true }; },
    async sendPoll(c, q, o, e) { polls.push({ q, e }); return { message_id: 1 }; },
    async sendHtml(c, t, m) { posts.push({ c, t, m }); return { message_id: 1 }; },
  } });
  await handleUpdate(ctx, priv(1, "/start"));
  await handleUpdate(ctx, cb(1, "adm:diag"));
  assert.ok(posts.some(p => /Kanal diagnostikasi/.test(p.t)));
  await handleUpdate(ctx, cb(1, "adm:t_daily"));
  assert.equal(polls.length, 1);
  await handleUpdate(ctx, cb(1, "adm:t_poll"));
  assert.equal(polls.length, 2);
  assert.match(polls[1].q, /^\[1\/10\]/);
  await handleUpdate(ctx, cb(1, "adm:t_program"));
  assert.ok(posts.some(p => /Kechki musobaqalar/.test(p.t)));
  await handleUpdate(ctx, cb(1, "adm:t_slot:bmb"));
  assert.ok(posts.some(p => /BMB testi boshlandi/.test(p.t)));
  // oddiy foydalanuvchi bu tugmalarni ishlata olmaydi
  const before = polls.length;
  await handleUpdate(ctx, cb(2, "adm:t_daily"));
  assert.equal(polls.length, before);
});
