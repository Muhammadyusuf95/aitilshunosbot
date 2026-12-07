// v15.2: Milliy sertifikat testlari uchun alohida baza (src/data/milliy_test.json)
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import { buildPool, validateQuestion, isPollSafe } from "../src/bank.js";
import { sendQuestion } from "../src/handlers/quiz.js";
import { milliyCount, milliyTimeLimit, MILLIY_COUNTS, MILLIY_SECTIONS } from "../src/milliy_bank.js";
import { certMenu, milliyCountKb } from "../src/keyboards.js";
import { parseMaterials } from "../src/content_data.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

test("buildPool: takrorlarni olib tashlaydi, bo'limlarga ajratadi, noto'g'ri savollarni o'tkazib yuboradi", () => {
  const mk = (n, bolim, q = `Savol ${n}?`) => ({ id: `x${n}`, bolim, question: q, options: ["a", "b", "c", "d"], correct_option_id: 1, explanation: "izoh" });
  const p = buildPool({ tests: [mk(1, "Imlo"), mk(2, "Imlo"), mk(3, "Adabiyot"), mk(1, "Imlo", "Savol 1?"), { question: "Variantsiz" }] });
  assert.equal(p.all.length, 3);
  assert.deepEqual(p.sections, ["Adabiyot", "Imlo"]);
  assert.equal(p.bySec["Imlo"].length, 2);
});

test("menyu: «Milliy sertifikat testi» tugmasi bor, son tanlash va bo'lim tugmalari to'g'ri", () => {
  const data = certMenu().inline_keyboard.flat().map(b => b.callback_data);
  assert.ok(data.includes("cert:mn"));
  const counts = milliyCountKb(true).inline_keyboard.flat().map(b => b.callback_data);
  for (const n of MILLIY_COUNTS) assert.ok(counts.includes(`cert:mc:${n}`));
  assert.ok(counts.includes("cert:mb"));
  assert.ok(!milliyCountKb(false).inline_keyboard.flat().some(b => b.callback_data === "cert:mb"));
  assert.equal(milliyTimeLimit(25), 1800);
});

test("milliy test tugmalari ishlaydi (baza bo'sh bo'lsa — asosiy bazadan, to'ldirilgan bo'lsa — milliy bazadan)", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(901, "/start"));
  await handleUpdate(ctx, cb(901, "cert:mn"));
  assert.match(sent.at(-1).text, /Milliy sertifikat testi/);
  const hasSections = sent.at(-1).markup.inline_keyboard.flat().some(b => b.callback_data === "cert:mb");
  assert.equal(hasSections, milliyCount() > 0 && MILLIY_SECTIONS.length > 1);
  await handleUpdate(ctx, cb(901, "cert:mc:10"));
  assert.match(sent.at(-1).text, /Savol 1\/10/);
  const n = sent.length;
  await handleUpdate(ctx, cb(901, "cert:mc:7"));
  assert.equal(sent.length, n, "ro'yxatda yo'q son qabul qilinmaydi");
  await handleUpdate(ctx, cb(901, "cert:full")); // eski tugma ham ishlaydi
  assert.match(sent.at(-1).text, /Savol 1\/25/);
});

test("material test_bolim maydoni parse qilinadi", () => {
  const g = parseMaterials({ materiallar: [{ nom: "Esse rejasi", bolim: "Esse", matn: "matn", test_bolim: "Imlo" }, { nom: "Boshqa", matn: "x" }] });
  assert.equal(g[0].items[0].test_bolim, "Imlo");
  assert.equal(g[1].items[0].test_bolim, "");
});

// --- To'ldirilgan milliy baza bilan: alohida jarayonda (JSON modul bir marta yuklanadi, shuning uchun nusxada) ---
test("to'ldirilgan milliy baza: savollar faqat undan olinadi, takrorlanmaydi, bo'lim va material testi ishlaydi", () => {
  const dir = mkdtempSync(join(tmpdir(), "milliy-"));
  try {
    cpSync(join(ROOT, "src"), join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "tests"));
    cpSync(join(ROOT, "tests/helpers.mjs"), join(dir, "tests/helpers.mjs"));
    cpSync(join(ROOT, "tests/json-loader.mjs"), join(dir, "tests/json-loader.mjs"));
    cpSync(join(ROOT, "schema.sql"), join(dir, "schema.sql"));
    writeFileSync(join(dir, "package.json"), '{"type":"module"}');

    const tests = [];
    for (let i = 0; i < 40; i++) {
      tests.push({ id: `ms${i}`, type: "quiz", bolim: i < 25 ? "MS Grammatika" : "MS Imlo", question: `MILLIY-SAVOL-${i}?`, options: ["a", "b", "c", "d"], correct_option_id: i % 4, explanation: "izoh" });
    }
    writeFileSync(join(dir, "src/data/milliy_test.json"), JSON.stringify({ tests }));
    writeFileSync(join(dir, "src/data/sertifikat.json"), JSON.stringify({ materiallar: [{ nom: "Imlo qoidasi", bolim: "Qoidalar", matn: "Matn", test_bolim: "MS Imlo" }, { nom: "Bo'sh mavzu", bolim: "Qoidalar", matn: "Matn", test_bolim: "Yo'q bunaqa" }] }));

    writeFileSync(join(dir, "tests/run.mjs"), `
import { makeCtx, cb, priv } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import { milliyCount, MILLIY_SECTIONS, sampleMilliy } from "../src/milliy_bank.js";
const out = {};
const longs = [];
const { ctx, sent } = makeCtx({ tg: { async sendLong(chat, text, markup) { longs.push({ text, markup }); } } });
await handleUpdate(ctx, priv(902, "/start"));
out.count = milliyCount();
out.sections = MILLIY_SECTIONS;

await handleUpdate(ctx, cb(902, "cert:mn"));
out.mnKb = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);

await handleUpdate(ctx, cb(902, "cert:mc:20"));
out.q1 = sent.at(-1).text;
const st = await ctx.db.getState(902, 3600);
out.stateMode = st.data.mode; out.stateLen = st.data.questions.length; out.limit = st.data.time_limit;
out.allMilliy = st.data.questions.every(q => q.question.startsWith("MILLIY-SAVOL-"));
const first = st.data.questions.map(q => q.question);

// ikkinchi urinish: avval ko'rilmagan 20 ta savol chiqishi kerak (baza 40 ta)
await ctx.db.clearState(902);
await handleUpdate(ctx, cb(902, "cert:mc:20"));
const st2 = await ctx.db.getState(902, 3600);
const second = st2.data.questions.map(q => q.question);
out.overlap = second.filter(q => first.includes(q)).length;
out.unique = new Set(first).size === first.length;

// 50 so'ralsa va baza 40 ta bo'lsa — 40 ta
await ctx.db.clearState(902);
await handleUpdate(ctx, cb(902, "cert:mc:50"));
out.len50 = (await ctx.db.getState(902, 3600)).data.questions.length;

// bo'lim bo'yicha
await ctx.db.clearState(902);
await handleUpdate(ctx, cb(902, "cert:mb"));
out.secKb = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);
await handleUpdate(ctx, cb(902, "cert:ms:1"));
out.secCountKb = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);
await handleUpdate(ctx, cb(902, "cert:msc:1:10"));
const st3 = (await ctx.db.getState(902, 3600)).data;
out.secMode = st3.mode; out.secLen = st3.questions.length; out.secRetry = st3.retry_cb;
out.secAll = st3.questions.every(q => q.bolim === MILLIY_SECTIONS[1]);

// material testi
await ctx.db.clearState(902);
await handleUpdate(ctx, cb(902, "cert:ri:0:0"));
out.matKb = longs.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);
await handleUpdate(ctx, cb(902, "cert:rt:0:0"));
const st4 = (await ctx.db.getState(902, 3600)).data;
out.matLen = st4.questions.length; out.matSec = [...new Set(st4.questions.map(q => q.bolim))];
await ctx.db.clearState(902);
const before = sent.length;
await handleUpdate(ctx, cb(902, "cert:rt:0:1"));
out.noTopicMsg = sent.length === before + 1 && /hali yo'q/.test(sent.at(-1).text);

out.emptyUser = (await sampleMilliy(ctx.db, 903, 5, 99)).length;
console.log("RESULT:" + JSON.stringify(out));
`);
    const r = spawnSync(process.execPath, ["--import", "./tests/json-loader.mjs", "tests/run.mjs"], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const o = JSON.parse(r.stdout.split("RESULT:")[1]);

    assert.equal(o.count, 40);
    assert.deepEqual(o.sections, ["MS Grammatika", "MS Imlo"]);
    assert.ok(o.mnKb.includes("cert:mb"));
    assert.match(o.q1, /Savol 1\/20/);
    assert.equal(o.stateMode, "cert_full");
    assert.equal(o.stateLen, 20);
    assert.equal(o.limit, 20 * 72);
    assert.ok(o.allMilliy, "savollar faqat milliy bazadan bo'lishi kerak");
    assert.ok(o.unique);
    assert.equal(o.overlap, 0, "ikkinchi urinishda ko'rilmagan savollar birinchi navbatda");
    assert.equal(o.len50, 40);
    assert.ok(o.secKb.includes("cert:ms:0") && o.secKb.includes("cert:ms:1"));
    assert.ok(o.secCountKb.includes("cert:msc:1:10"));
    assert.equal(o.secMode, "cert_topic");
    assert.equal(o.secLen, 10);
    assert.equal(o.secRetry, "cert:msc:1:10");
    assert.ok(o.secAll);
    assert.ok(o.matKb.includes("cert:rt:0:0"));
    assert.equal(o.matLen, 10);
    assert.deepEqual(o.matSec, ["MS Imlo"]);
    assert.ok(o.noTopicMsg);
    assert.equal(o.emptyUser, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("uzun matnli savol: matn alohida xabar bo'lib yuboriladi, savol xabari qisqa qoladi, pollga chiqmaydi", async () => {
  const parcha = "Birinchi jumla. ".repeat(500); // ~8000 belgi
  const q = validateQuestion({ question: "Matn mazmuniga mos javobni aniqlang.", parcha, options: ["bir", "ikki", "uch", "to‘rt"], correct_option_id: 1, bolim: "O‘qish savodxonligi" });
  assert.equal(q.parcha, parcha.trim());
  assert.equal(isPollSafe(q), false);
  const longs = [];
  const { ctx, sent } = makeCtx({ tg: { async sendLong(chat, text, markup, html) { longs.push({ text, markup, html }); } } });
  const s = { mode: "cert_full", title: "Sinov", retry_cb: "cert:mn", questions: [q], idx: 0, correct: 0, results_log: [], started: Date.now() / 1000, time_limit: 0, cur_correct: 0, cur_opts: [], meta: {} };
  await sendQuestion(ctx, 777, 777, s);
  assert.equal(longs.length, 1);
  assert.match(longs[0].text, /^📖 <b>Matn<\/b>/);
  assert.equal(longs[0].html, true);
  assert.match(sent.at(-1).text, /Savol 1\/1/);
  assert.match(sent.at(-1).text, /Matn yuqoridagi xabarda/);
  assert.ok(!sent.at(-1).text.includes("Birinchi jumla"));
  assert.ok(sent.at(-1).text.length < 1000);
});

test("bir xil sarlavhali, lekin variantlari boshqa savollar milliy bazada takror hisoblanmaydi", () => {
  const mk = (opts) => ({ question: "Imloviy jihatdan to‘g‘ri yozilgan so‘zlar qatorini aniqlang.", options: opts, correct_option_id: 0, bolim: "Imlo" });
  const a = buildPool({ tests: [mk(["a1", "b1", "c1", "d1"]), mk(["a2", "b2", "c2", "d2"])] }, true);
  assert.equal(a.all.length, 2);
  const b = buildPool({ tests: [mk(["a1", "b1", "c1", "d1"]), mk(["a2", "b2", "c2", "d2"])] });
  assert.equal(b.all.length, 1, "asosiy baza eski qoidada qoladi");
});
