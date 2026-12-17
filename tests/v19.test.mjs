// v19: Online dars materiallari (Attestatsiya, BMBA, Milliy sertifikat) va /start dagi baza ko'rinishi.
import test from "node:test";
import assert from "node:assert/strict";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import { _resetMaterials, parseMaterial, matSection } from "../src/materials.js";

const ADMIN = 1;
const kbData = (m) => (m?.inline_keyboard || []).flat().map(b => b.callback_data).filter(Boolean);

test("bo'lim nomlari: sinonimlar tanilib, noto'g'risi rad etiladi", () => {
  assert.equal(matSection("Attestatsiya"), "attest");
  assert.equal(matSection("BMB"), "bmba");
  assert.equal(matSection("sertifikat"), "milliy");
  assert.equal(matSection("boshqa"), null);
  assert.match(parseMaterial({ text: "/material bmba" }).error, /nomini/);
  assert.match(parseMaterial({ text: "/material bmba Mavzu" }).error, /bo'sh/);
  const r = parseMaterial({ text: "/material milliy Video dars\nhttps://youtu.be/x" });
  assert.equal(r.m.havola, "https://youtu.be/x");
  assert.equal(r.m.matn, "");
});

test("admin matn, fayl va reply orqali material qo'shadi; ular o'z bo'limida ko'rinadi", async () => {
  _resetMaterials();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(ADMIN, "/material bmba Fe'l nisbatlari\nNisbat — harakatning bajaruvchiga munosabati.\nBirinchi tur: aniq nisbat."));
  assert.match(sent.at(-1).text, /BMBA imtihoni bo'limiga qo'shildi/);

  await handleUpdate(ctx, priv(ADMIN, "", { caption: "/material attest Attestatsiya 2024", document: { file_id: "DOC1", file_unique_id: "u1" } }));
  assert.match(sent.at(-1).text, /Attestatsiya bo'limiga qo'shildi/);

  await handleUpdate(ctx, priv(ADMIN, "/material milliy Esse qoidalari", { reply_to_message: { message_id: 9, photo: [{ file_id: "S" }, { file_id: "BIG" }], caption: "Esse 24 ball" } }));
  assert.match(sent.at(-1).text, /Milliy sertifikat bo'limiga qo'shildi/);

  // oddiy foydalanuvchi qo'sha olmaydi
  await handleUpdate(ctx, priv(55, "/start"));
  const before = sent.length;
  await handleUpdate(ctx, priv(55, "/material bmba X\nmatn"));
  assert.ok(!sent.slice(before).some(s => /qo'shildi/.test(s.text || "")));

  // menyu: uch bo'lim, sonlari bilan
  await handleUpdate(ctx, priv(55, "📚 Online dars"));
  const menu = sent.at(-1);
  assert.match(menu.text, /3 ta material/);
  const btns = menu.markup.inline_keyboard.flat().map(b => b.text);
  assert.ok(btns.some(t => /Attestatsiya \(1\)/.test(t)));
  assert.ok(btns.some(t => /BMBA imtihoni \(1\)/.test(t)));
  assert.ok(btns.some(t => /Milliy sertifikat \(1\)/.test(t)));
  assert.ok(!kbData(menu.markup).includes("ds:mh"), "oddiy foydalanuvchiga qo'shish tugmasi ko'rinmaydi");

  await handleUpdate(ctx, cb(55, "ds:m:bmba:0"));
  assert.ok(kbData(sent.at(-1).markup).includes("ds:s:bmba:ona:0"));
  await handleUpdate(ctx, cb(55, "ds:s:bmba:ona:0"));
  const list = sent.at(-1);
  assert.match(list.text, /BMBA imtihoni/);
  const open = kbData(list.markup).find(d => d.startsWith("ds:mi:"));
  assert.ok(kbData(list.markup).includes("ds:mt:bmba"));

  await handleUpdate(ctx, cb(55, open));
  assert.match(sent.at(-1).text, /Nisbat — harakatning/);
  assert.match(sent.at(-1).text, /\+3 XP/);
});

test("fayl turiga mos usulda yuboriladi (rasm — sendPhoto)", async () => {
  _resetMaterials();
  const calls = [];
  const { ctx, sent } = makeCtx({ tg: { async call(m, p) { calls.push([m, p]); return {}; } } });
  await handleUpdate(ctx, priv(ADMIN, "", { caption: "/material milliy Jadval", photo: [{ file_id: "P1" }] }));
  const id = kbData(sent.at(-1).markup).find(d => d.startsWith("ds:mi:")).split(":")[2];
  await handleUpdate(ctx, cb(ADMIN, `ds:mi:${id}:0`));
  assert.ok(kbData(sent.at(-1).markup).includes(`ds:mf:${id}`));
  await handleUpdate(ctx, cb(ADMIN, `ds:mf:${id}`));
  assert.deepEqual(calls.at(-1)[0], "sendPhoto");
  assert.equal(calls.at(-1)[1].photo, "P1");
});

test("/materiallar va /materialdel", async () => {
  _resetMaterials();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(ADMIN, "/material attest Mavzu A\nmatn"));
  await handleUpdate(ctx, priv(ADMIN, "/materiallar"));
  assert.match(sent.at(-1).text, /Mavzu A/);
  const id = sent.at(-1).text.match(/<code>(\d+)<\/code> · Mavzu A/)[1];
  await handleUpdate(ctx, priv(ADMIN, `/materialdel ${id}`));
  assert.match(sent.at(-1).text, /o'chirildi/);
  await handleUpdate(ctx, priv(ADMIN, "/materiallar attest"));
  assert.match(sent.at(-1).text, /Attestatsiya<\/b> — 0 ta/);
});

test("/start: har bir bazadagi testlar soni va Online dars mavzulari ko'rsatiladi", async () => {
  _resetMaterials();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(ADMIN, "/material attest Toifa talablari\nmatn"));
  await handleUpdate(ctx, priv(77, "/start"));
  const w = sent.find(s => s.chat === 77 && /Xush kelibsiz/.test(s.text || ""));
  assert.ok(w);
  assert.match(w.text, /Asosiy \(BMBA, 10 talik, kun savoli\): <b>[\d\s]+<\/b> ta test/);
  assert.match(w.text, /Milliy sertifikat: <b>/);
  assert.match(w.text, /Attestatsiya: <b>/);
  assert.match(w.text, /Toifa talablari/);
  assert.match(w.text, /BMBA imtihoni — 0 ta \(tez orada\)/);
  assert.doesNotMatch(w.text, /Admin: D1/);
  assert.ok(w.text.length < 4096);

  await handleUpdate(ctx, priv(ADMIN, "/start"));
  const a = sent.filter(s => s.chat === ADMIN && /Xush kelibsiz/.test(s.text || "")).at(-1);
  assert.match(a.text, /Admin: D1 da/);
});

test("bo'lim testi tugmasi mavjud test menyusini ochadi", async () => {
  _resetMaterials();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(60, "/start"));
  await handleUpdate(ctx, cb(60, "ds:mt:attest"));
  assert.match(sent.at(-1).text, /Attestatsiya/);
  await handleUpdate(ctx, cb(60, "ds:mt:milliy"));
  assert.match(sent.at(-1).text, /Milliy sertifikat testi/);
});
