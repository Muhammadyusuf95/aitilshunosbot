// v23: UO'K (UDK) aniqlash — qo'llanma jadvallari asosida.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import { composeUdk, aspectSet, searchRows, romanToInt, centuryCode, yearCode } from "../src/handlers/udk.js";

const UDK = JSON.parse(readFileSync(new URL("../src/data/udk.json", import.meta.url), "utf8"));
const find = (tbl, code) => UDK[tbl].findIndex((r) => r[0] === code);
const cbs = (m) => (m?.inline_keyboard || []).flat().map((b) => b.callback_data).filter(Boolean);
const texts = (m) => (m?.inline_keyboard || []).flat().map((b) => b.text);
const U = 77;

test("ma'lumot: qo'llanmadagi kalit yozuvlar bor va to'g'ri bog'langan", () => {
  const at = (tbl, code) => UDK[tbl][find(tbl, code)];
  assert.match(at("m", "811.512.133")[1], /O'zbek tili/);
  assert.match(at("m", "81’34")[1], /Fonetika/);
  assert.match(at("m", "81’373.7")[1], /Frazeologiya/);
  assert.match(at("m", "821.512.133")[1], /O'zbek adabiyoti/);
  assert.match(at("l", "=512.133")[1], /O'zbek/);
  assert.match(at("f", "(043)")[1], /Dissertatsiyalar/);
  assert.match(at("e", "(575.1)")[1], /O'zbekiston/);
  assert.equal(at("m", "81’34")[2] >= 0, true);
  assert.ok(UDK.m.length > 4100 && UDK.l.length > 250 && UDK.e.length > 500);
  // qo'llanma betlari: 811.512.133 — 260-bet, 81’34 — 253-bet
  assert.equal(at("m", "811.512.133")[4], 260);
  assert.equal(at("m", "81’34")[4], 253);
});

test("aspekt faqat o'z bo'limiga qo'llanadi", () => {
  const uz = find("m", "811.512.133");
  const lit = find("m", "821.512.133");
  const fon = find("m", "81’34");
  const poe = find("m", "82-1");
  assert.ok(aspectSet(uz).has(fon));
  assert.ok(!aspectSet(uz).has(poe));
  assert.ok(aspectSet(lit).has(poe));
  assert.ok(!aspectSet(lit).has(fon));
  assert.equal(aspectSet(fon).size, 0); // maxsus aniqlovchining o'ziga aspekt qo'shilmaydi
});

test("indeks tuzish: til + aspekt + hujjat tili + shakl + joy + vaqt", () => {
  const S = {
    m: find("m", "811.512.133"), a: find("m", "81’373.7"), r: -1, e: find("e", "(575.1)"), p: -1,
    t: centuryCode(20), tc: { k: "c", v: 20 }, l: find("l", "=512.133"), s: -1, f: find("f", "(043)"), k: -1,
  };
  const res = composeUdk(S);
  assert.equal(res.index, '811.512.133’373.7(575.1)"19"=512.133(043)');
  assert.equal(res.parts.filter((p) => p.kind !== "rel").length, 6);
  // adabiyot: 821.512.133 + 82-1 (she'riyat)
  const lit = composeUdk({ m: find("m", "821.512.133"), a: find("m", "82-1"), r: -1, e: -1, p: -1, t: "", l: -1, s: -1, f: -1, k: -1 });
  assert.equal(lit.index, "821.512.133-1");
  // asosiy indeksning o'zi owner bo'lsa: 81 + ’34
  assert.equal(composeUdk({ m: find("m", "81"), a: find("m", "81’34"), r: -1, e: -1, p: -1, t: "", l: -1, s: -1, f: -1, k: -1 }).index, "81’34");
  // mos kelmaydigan aspekt tashlab yuboriladi
  assert.equal(composeUdk({ m: find("m", "821.512.133"), a: find("m", "81’34"), r: -1, e: -1, p: -1, t: "", l: -1, s: -1, f: -1, k: -1 }).index, "821.512.133");
  // nisbat belgisi va til davri
  const rel = composeUdk({ m: find("m", "81"), a: -1, r: find("m", "159.9"), e: -1, p: -1, t: "", l: find("l", "=512.133"), s: UDK.ls.findIndex((r) => r[0] === "=...’06"), f: -1, k: -1 });
  assert.equal(rel.index, "81:159.9=512.133’06");
});

test("vaqt qoidasi: asr = 2 raqam (asr-1), yil = 4 raqam; rim raqamlari", () => {
  assert.equal(centuryCode(20), '"19"');
  assert.equal(centuryCode(21), '"20"');
  assert.equal(centuryCode(17), '"16"'); // qo'llanma namunasi: "16" — XVII asr
  assert.equal(centuryCode(5), '"04"');
  assert.equal(centuryCode(10), '"09"');
  assert.equal(centuryCode(1), '"00"');
  assert.equal(yearCode(1985), '"1985"');
  assert.equal(yearCode(1), '"0001"');
  assert.equal(romanToInt("XX"), 20);
  assert.equal(romanToInt("XIV"), 14);
  assert.equal(romanToInt("IX"), 9);
});

test("qidiruv: lotin, kirill, qo'shimcha shakllar va kod bo'yicha", () => {
  const top = (tbl, q, allow = null) => searchRows(tbl, q, { allow }).rows.map((i) => UDK[tbl][i][0]);
  assert.ok(top("m", "frazeologiya").includes("81’373.7"));
  assert.ok(top("m", "Фразеология").includes("81’373.7"));
  assert.ok(top("m", "ozbek tili").includes("811.512.133"));
  assert.ok(top("m", "o‘zbek tili").includes("811.512.133"));
  assert.ok(top("m", "frazeologik").includes("81’373.7")); // o'zak bo'yicha
  assert.ok(top("m", "811.512.133")[0] === "811.512.133");
  assert.ok(top("l", "rus")[0] === "=161.1" || top("l", "rus").includes("=161.1"));
  assert.deepEqual(searchRows("m", "qqqqzzzz").rows, []);
  const allow = aspectSet(find("m", "811.512.133"));
  assert.ok(top("m", "fonetika", allow).includes("81’34"));
});

test("hamma tugma callback_data 64 baytdan oshmaydi va matn 4096 dan oshmaydi", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, cb(U, "res:udk"));
  const seen = new Set();
  const drive = async (d) => { await handleUpdate(ctx, cb(U, d)); const m = sent.at(-1); assert.ok(m.text.length < 4096, d); for (const c of cbs(m.markup)) { assert.ok(Buffer.byteLength(c) <= 64, c); seen.add(c); } };
  const i = find("m", "811.512.133");
  for (const d of ["uk:s:m", "uk:b:m:r:0", `uk:b:m:${find("m", "81")}:0`, `uk:ok:m:${i}`, "uk:b:a:r:0", `uk:b:a:${find("m", "81’373")}:0`, `uk:ok:a:${find("m", "81’373.7")}`, "uk:x", "uk:ex", "uk:b:p:r:0", "uk:b:k:r:0", "uk:b:r:r:0", "uk:b:t:r:0", "uk:b:e:r:0", "uk:b:l:r:0", "uk:b:f:r:0"]) await drive(d);
  assert.ok(seen.size > 30);
});

test("to'liq oqim: res:udk → mavzu → aspekt → til → shakl → joy → vaqt → natija", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, cb(U, "res:udk"));
  let m = sent.at(-1);
  assert.match(m.text, /1\/6/);
  assert.ok(cbs(m.markup).includes(`uk:ok:m:${find("m", "811.512.133")}`)); // "O'zbek tili" tez tanlash
  await handleUpdate(ctx, cb(U, `uk:ok:m:${find("m", "811.512.133")}`));
  m = sent.at(-1);
  assert.match(m.text, /2\/6/); // aspekt qadami
  // matn bilan qidirish: aspekt qadamida
  await handleUpdate(ctx, cb(U, "uk:q:a"));
  await handleUpdate(ctx, priv(U, "frazeologiya"));
  m = sent.at(-1);
  assert.match(m.text, /natijalar/);
  const aspBtn = cbs(m.markup).find((c) => c === `uk:b:a:${find("m", "81’373.7")}:0`);
  assert.ok(aspBtn, "frazeologiya natijalarda bo'lishi kerak");
  await handleUpdate(ctx, cb(U, aspBtn));
  assert.match(sent.at(-1).text, /811\.512\.133’373\.7/);
  await handleUpdate(ctx, cb(U, `uk:ok:a:${find("m", "81’373.7")}`));
  assert.match(sent.at(-1).text, /3\/6/);
  await handleUpdate(ctx, cb(U, `uk:ok:l:${find("l", "=512.133")}`));
  await handleUpdate(ctx, cb(U, `uk:ok:f:${find("f", "(043)")}`));
  await handleUpdate(ctx, cb(U, `uk:ok:e:${find("e", "(575.1)")}`));
  assert.match(sent.at(-1).text, /6\/6/);
  await handleUpdate(ctx, cb(U, "uk:tm:c"));
  await handleUpdate(ctx, priv(U, "XX"));
  m = sent.at(-1);
  assert.match(m.text, /UO'K indeksi/);
  assert.ok(m.text.includes('811.512.133’373.7(575.1)"19"=512.133(043)'));
  assert.match(m.text, /Frazeologiya/);
  assert.match(m.text, /253-bet|260-bet/);
});

test("kod yozilsa izohi chiqadi; noto'g'ri asr/yil rad etiladi; sessiya yo'q bo'lsa ham ishlaydi", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, cb(U, "res:udk"));
  await handleUpdate(ctx, priv(U, "811.512.133"));
  assert.match(sent.at(-1).text, /811\.512\.133/);
  assert.match(sent.at(-1).text, /O'zbek tili/);
  await handleUpdate(ctx, cb(U, "uk:tm:c"));
  await handleUpdate(ctx, priv(U, "99"));
  assert.match(sent.at(-1).text, /1 dan 21 gacha/);
  await handleUpdate(ctx, cb(U, "uk:tm:y"));
  await handleUpdate(ctx, priv(U, "abc"));
  assert.match(sent.at(-1).text, /raqam bilan/);
  // sessiya tugagan (yangi foydalanuvchi) — qadam tugmasi xatosiz ishlaydi
  await handleUpdate(ctx, cb(9999, "uk:s:f"));
  assert.match(sent.at(-1).text, /1\/6/);
  await handleUpdate(ctx, cb(9999, "uk:x"));
  assert.match(sent.at(-1).text, /1\/6/);
});

test("Ilmiy tadqiqot menyusida yangi tugma bor, eski funksiyalar saqlangan", async () => {
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(U, "📚 Ilmiy tadqiqot"));
  const t = texts(sent.at(-1).markup).join("|");
  for (const x of ["Tadqiqot metodlari", "Annotatsiya", "OAK / GOST", "Dissertatsiya rejasi", "UO'K (UDK) aniqlash"]) assert.ok(t.includes(x), x);
  // eski res:keywords tugmasi (eski xabarlarda) ham yangi funksiyaga olib boradi
  await handleUpdate(ctx, cb(U, "res:keywords"));
  assert.match(sent.at(-1).text, /1\/6/);
  // boshqa res: tugmalari avvalgidek ishlaydi
  await handleUpdate(ctx, cb(U, "res:refs"));
  assert.match(sent.at(-1).text, /GOST 7\.1/);
});

test("qo'llanmada yo'q atama (etnolingvistika): maslahat, to'g'ri birikma va ogohlantirish", async () => {
  assert.equal(searchRows("m", "etnolingvistika").rows.length, 0); // alohida yozuv yo'q
  let k = 0;
  for (const q of ["etnolingvistika", "Entnolingistika", "etno lingvistika", "Этнолингвистика"]) {
    const V = 500 + k++; // har safar yangi foydalanuvchi (router tezlik cheklovi testlar orasida umumiy)
    const { ctx, sent } = makeCtx();
    await handleUpdate(ctx, cb(V, "res:udk"));
    await handleUpdate(ctx, priv(V, q));
    const m = sent.at(-1);
    assert.match(m.text, /alohida indeks sifatida yo'q/, q);
    assert.match(m.text, /81:39/, q);
    assert.ok(cbs(m.markup).includes("uk:hint:etno:0"), q);
  }
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, cb(600, "res:udk"));
  await handleUpdate(ctx, priv(600, "etnolingvistika"));
  await handleUpdate(ctx, cb(600, "uk:hint:etno:0"));
  let m = sent.at(-1);
  assert.ok(m.text.includes("81:39"));
  assert.match(m.text, /alohida indeks sifatida yo'q/); // natijada ogohlantirish
  assert.match(m.text, /Etnografiya/);
  // til tanlangan bo'lsa — asosiy indeks o'sha til
  const c2 = makeCtx();
  await handleUpdate(c2.ctx, cb(601, "res:udk"));
  await handleUpdate(c2.ctx, cb(601, `uk:ok:m:${find("m", "811.512.133")}`));
  await handleUpdate(c2.ctx, priv(601, "etnolingvistika"));
  assert.equal(c2.sent.at(-1).text.includes("alohida indeks sifatida yo'q"), false); // aspekt qadamida qidiruv boshqa jadval
  await handleUpdate(c2.ctx, cb(601, "uk:s:m"));
  await handleUpdate(c2.ctx, priv(601, "etnolingvistika"));
  await handleUpdate(c2.ctx, cb(601, "uk:hint:etno:0"));
  assert.ok(c2.sent.at(-1).text.includes("811.512.133:39"));
  assert.deepEqual(composeUdk({ m: find("m", "81"), a: -1, r: find("m", "39"), e: -1, p: -1, t: "", l: -1, s: -1, f: -1, k: -1 }).index, "81:39");
});

test("zamonaviy yo'nalishlar: bor bo'lganlari to'g'ridan-to'g'ri, yo'qlari uchun halol birikma", async () => {
  // qo'llanmada alohida yozuvi bor
  const top = (q) => searchRows("m", q).rows.map((i) => UDK.m[i][0]);
  assert.equal(top("psixolingvistika")[0], "81’23");
  assert.equal(top("sotsiolingvistika")[0], "81’27");
  assert.equal(top("Психолингвистика")[0], "81’23");
  // yo'qlari: kalit, so'rov variantlari, birinchi va muqobil birikmalar
  const cases = [
    ["kult", ["Lingvokulturologiya", "lingvokulturologiya", "Lingvomadaniyatshunoslik", "Лингвокультурология"], ["81:008", "81:130.2", "81:39"]],
    ["neyro", ["Neyrolingvistika", "neyro lingvistika", "Нейролингвистика"], ["81:612.8", "81:616.8"]],
    ["sud", ["Sud lingvistikasi", "forensik lingvistika", "yuridik lingvistika", "Lingvoekspertiza"], ["81:34", "81:343.9", "81:340.6"]],
    ["media", ["Medialingvistika", "media lingvistika", "Медиалингвистика"], ["81:070", "81:659.3"]],
  ];
  let uid = 700;
  for (const [key, qs, combos] of cases) {
    for (const q of qs) {
      const { ctx, sent } = makeCtx();
      const V = uid++;
      await handleUpdate(ctx, cb(V, "res:udk"));
      await handleUpdate(ctx, priv(V, q));
      const m = sent.at(-1);
      assert.match(m.text, /alohida indeks sifatida yo'q/, q);
      assert.ok(m.text.includes(combos[0]), `${q}: ${combos[0]}`);
      assert.ok(cbs(m.markup).includes(`uk:hint:${key}:0`), q);
    }
    for (let n = 0; n < combos.length; n++) {
      const { ctx, sent } = makeCtx();
      const V = uid++;
      await handleUpdate(ctx, cb(V, "res:udk"));
      await handleUpdate(ctx, priv(V, qs[0]));
      await handleUpdate(ctx, cb(V, `uk:hint:${key}:${n}`));
      const r = sent.at(-1);
      assert.ok(r.text.includes(`<code>${combos[n]}</code>`), combos[n]);
      assert.match(r.text, /alohida indeks sifatida yo'q/);
    }
  }
  // neyrolingvistika: yaqin mavjud bo'lim (psixolingvistika) tugmasi ham bor
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, cb(790, "res:udk"));
  await handleUpdate(ctx, priv(790, "neyrolingvistika"));
  assert.ok(cbs(sent.at(-1).markup).includes(`uk:ok:m:${find("m", "81’23")}`));
  // til tanlangan bo'lsa birikma shu til bilan
  const c2 = makeCtx();
  await handleUpdate(c2.ctx, cb(791, "res:udk"));
  await handleUpdate(c2.ctx, cb(791, `uk:ok:m:${find("m", "811.512.133")}`));
  await handleUpdate(c2.ctx, cb(791, "uk:s:m"));
  await handleUpdate(c2.ctx, priv(791, "medialingvistika"));
  await handleUpdate(c2.ctx, cb(791, "uk:hint:media:0"));
  assert.ok(c2.sent.at(-1).text.includes("811.512.133:070"));
});
