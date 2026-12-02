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

test("bosh menyu: yangi tuzilma, esse va tadqiqot alohida tugma emas", () => {
  const kb = mainMenu(false).keyboard.flat().map(b => b.text);
  assert.deepEqual(kb, ["🎯 Testlar", "🏆 Musobaqa", "🎓 Milliy sertifikat", "📚 Online dars", "📅 Kun savoli", "🔁 Xatolar ustida", "🔤 Alifbo o'girish", "🛠 Til vositalari", "🥇 Reyting", "👤 Profil va sinf"]);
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
  assert.match(sent.at(-1).text, /Materiallar tez orada/);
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
