// v17: Attestatsiya testi uchun alohida baza (src/data/attestatsiya.json)
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import {
  attestCount, attestSections, attestSectionCounts, sampleAttest, searchAttest, setAttestData, attestContestPool, attestTimeLimit,
} from "../src/attest_bank.js";
import { totalCount } from "../src/bank.js";
import { selectQuestions } from "../src/contest.js";
import { parseMaterials } from "../src/content_data.js";
import ATT from "../src/data/attestatsiya.json";

const mk = (i, bolim = "Imlo") => ({
  id: `t${i}`, type: "quiz", bolim, question: `Test savol raqami ${i}: to'g'ri javobni toping?`,
  options: [`a${i}`, `b${i}`, `c${i}`, `d${i}`], correct_option_id: i % 4, explanation: `Izoh ${i}`,
});

beforeEach(() => setAttestData(ATT));
afterEach(() => setAttestData(ATT));

test("yuborilgan baza yuklangan: bo'limlar bor, asosiy baza o'zgarmagan", () => {
  assert.ok(attestCount() >= 200);
  assert.ok(attestSections().length >= 2);
  assert.ok(totalCount() > 1000);
  const counts = attestSectionCounts();
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), attestCount());
  // «#2» «#10» dan oldin
  const secs = attestSections().filter(s => /blok test #/.test(s));
  const nums = secs.map(s => Number(s.match(/#(\d+)/)[1]));
  assert.deepEqual(nums, [...nums].sort((a, b) => a - b));
});

test("sampleAttest: takrorsiz, bo'lim bo'yicha, noto'g'ri bo'lim — bo'sh", async () => {
  setAttestData({ tests: [...Array(12).keys()].map(i => mk(i, i < 8 ? "Imlo" : "Lug'at")) });
  const { ctx } = makeCtx();
  const qs = await sampleAttest(ctx.db, 5, 10);
  assert.equal(qs.length, 10);
  assert.equal(new Set(qs.map(q => q.question)).size, 10);
  const secIdx = attestSections().indexOf("Lug'at");
  const sec = await sampleAttest(ctx.db, 5, 10, secIdx);
  assert.equal(sec.length, 4);
  assert.ok(sec.every(q => q.bolim === "Lug'at"));
  assert.deepEqual(await sampleAttest(ctx.db, 5, 10, 99), []);
  // ko'rmaganlar birinchi navbatda
  const first = await sampleAttest(ctx.db, 7, 6);
  const second = await sampleAttest(ctx.db, 7, 6);
  assert.equal(new Set([...first, ...second].map(q => q.question)).size, 12);
});

test("searchAttest: bo'lim nomi va kalit so'z; topilmasa bo'sh", () => {
  setAttestData({ tests: [...Array(5).keys()].map(i => mk(i, "Imlo")).concat([mk(9, "Lug'at")]) });
  assert.equal(searchAttest("imlo").exactCount, 5);
  assert.equal(searchAttest("raqami 9").exactCount, 1);
  assert.equal(searchAttest("yo'q mavzu").exactCount, 0);
});

test("cert:attest to'liq 40 savolli test — attestatsiya bazasidan, 'attest' rejimi", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(61, "/start"));
  sent.length = 0;
  await handleUpdate(ctx, cb(61, "cert:attest"));
  const q1 = sent.find(m => /Savol 1\/40\b/.test(m.text));
  assert.ok(q1, "40 savollik test boshlanmadi");
  const st = await ctx.db.getState(61, 3600);
  assert.equal(st.data.mode, "attest");
  assert.equal(st.data.title, "Attestatsiya testi (40 savol)");
  assert.ok(st.data.questions.every(q => /^Attestatsiya blok test|^Adabiyot$/.test(q.bolim)), "savollar attestatsiya bazasidan emas");
});

test("q_attest (Testlar menyusi) ham attestatsiya bazasidan ishlaydi", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(62, "/start"));
  sent.length = 0;
  await handleUpdate(ctx, cb(62, "q_attest"));
  assert.ok(sent.some(m => /Savol 1\/40\b/.test(m.text)));
});

test("Sertifikat menyusida 'Soni / bo'lim' tugmasi bor; menyu, son va bo'lim bo'yicha test ishlaydi", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(63, "/start"));
  sent.length = 0;
  await handleUpdate(ctx, cb(63, "cert:back"));
  const cbs = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);
  assert.ok(cbs.includes("cert:attest") && cbs.includes("cert:an") && cbs.includes("cert:mn") && cbs.includes("cert:bmb30"));
  assert.match(sent.at(-1).text, /Attestatsiya bazasi: \d+ ta/);

  await handleUpdate(ctx, cb(63, "cert:an"));
  const menu = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);
  assert.deepEqual(menu.filter(d => d.startsWith("cert:ac:")), ["cert:ac:10", "cert:ac:20", "cert:ac:30", "cert:ac:40"]);
  assert.ok(menu.includes("cert:ab"));

  sent.length = 0;
  await handleUpdate(ctx, cb(63, "cert:ac:10"));
  assert.ok(sent.some(m => /Savol 1\/10\b/.test(m.text)));
  assert.equal((await ctx.db.getState(63, 3600)).data.mode, "attest_topic");

  await handleUpdate(ctx, cb(64, "cert:ab"));
  const secBtns = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data).filter(d => d.startsWith("cert:as:"));
  assert.ok(secBtns.length >= 2);
  sent.length = 0;
  await handleUpdate(ctx, cb(64, secBtns[0]));
  const idx = secBtns[0].split(":")[2];
  sent.length = 0;
  await handleUpdate(ctx, cb(64, `cert:asc:${idx}:10`));
  const st = await ctx.db.getState(64, 3600);
  assert.ok(st.data.questions.length >= 1);
  assert.ok(st.data.questions.every(q => q.bolim === attestSections()[Number(idx)]));
  assert.match(st.data.title, /^Attestatsiya · /);
});

test("noto'g'ri attestatsiya tugmalari xatosiz o'tadi", async () => {
  const { ctx } = makeCtx();
  await handleUpdate(ctx, priv(65, "/start"));
  for (const d of ["cert:ac:7", "cert:as:999", "cert:asc:999:10", "cert:asc:0:7"]) await handleUpdate(ctx, cb(65, d));
  assert.equal(await ctx.db.getState(65, 3600), null);
});

test("attestatsiya bazasi bo'sh bo'lsa — eski usul (asosiy baza), tugmalar o'lik bo'lmaydi", async () => {
  setAttestData({ tests: [] });
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(66, "/start"));
  sent.length = 0;
  await handleUpdate(ctx, cb(66, "cert:back"));
  const cbs = sent.at(-1).markup.inline_keyboard.flat().map(b => b.callback_data);
  assert.ok(cbs.includes("cert:attest") && !cbs.includes("cert:an"));
  sent.length = 0;
  await handleUpdate(ctx, cb(66, "cert:attest"));
  assert.ok(sent.some(m => /Savol 1\/40\b/.test(m.text)));
  assert.equal((await ctx.db.getState(66, 3600)).data.mode, "attest");
  // «cert:an» bo'sh bazada ham to'liq testga o'tadi
  await ctx.db.clearState(66);
  sent.length = 0;
  await handleUpdate(ctx, cb(66, "cert:an"));
  assert.ok(sent.some(m => /Savol 1\/40\b/.test(m.text)));
});

test("21:00 attestatsiya musobaqasi: alohida baza yetarli bo'lsa undan, aks holda asosiy bazadan", () => {
  const own = new Set(attestContestPool().map(q => q.question));
  const c = selectQuestions("2026-12-11", "attest", []);
  assert.equal(c.questions.length, 40);
  assert.ok(c.questions.every(q => own.has(q.question)), "musobaqa savollari attestatsiya bazasidan emas");
  setAttestData({ tests: [...Array(10).keys()].map(i => mk(i)) });  // 40 tadan kam — fallback
  const f = selectQuestions("2026-12-11", "attest", []);
  assert.equal(f.questions.length, 40);
  assert.ok(f.questions.some(q => !/^Test savol raqami/.test(q.question)));
});

test("material 'test_baza: attestatsiya' — shu bazadan mavzuli test; bo'sh bo'lsa ogohlantirish", async () => {
  const groups = parseMaterials({ materiallar: [{ nom: "Imlo qoidalari", bolim: "A", matn: "matn", test_bolim: "blok test #1", test_baza: "Attestatsiya" }] });
  assert.equal(groups[0].items[0].test_baza, "attestatsiya");
  assert.equal(parseMaterials({ materiallar: [{ nom: "x", matn: "m" }] })[0].items[0].test_baza, "");
  assert.ok(searchAttest("blok test #1").exactCount > 0);
});

test("vaqt: har savolga 75 soniya (40 savol = 50 daqiqa)", () => {
  assert.equal(attestTimeLimit(40), 50 * 60);
});
