// v19: Online dars materiallari (Attestatsiya, BMBA, Milliy sertifikat) va /start dagi baza ko'rinishi.
import test from "node:test";
import assert from "node:assert/strict";
import { makeCtx, priv, cb } from "./helpers.mjs";
import { handleUpdate } from "../src/router.js";
import { _resetMaterials, parseMaterial, matSection } from "../src/materials.js";

const ADMIN = 1;
const kbData = (m) => (m?.inline_keyboard || []).flat().map(b => b.callback_data).filter(Boolean);

test("eski materiallar ichki bo'limlarga taqsimlanadi, admin ko'chira oladi", async () => {
  _resetMaterials();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, priv(ADMIN, "/material milliy/imlo Mavzu A\nmatn"));
  await handleUpdate(ctx, priv(ADMIN, "/material milliy Tinish belgilari\nmatn"));
  await ctx.db.run("INSERT INTO lesson_materials (bolim, nom, matn) VALUES ('milliy', 'Gʻazal tahlili', 'm')");
  await handleUpdate(ctx, cb(ADMIN, "ds:m:milliy:0"));
  const t = sent.at(-1).markup.inline_keyboard.flat().map(b => b.text);
  for (const re of [/Imlo qoidalari \(1\)/, /Punktuatsiya \(1\)/, /tarixi \(1\)/, /Grammatika \(0\)/]) assert.ok(t.some(x => re.test(x)), String(re));
  await handleUpdate(ctx, priv(ADMIN, "/materialkochir 1 grammatika"));
  assert.equal((await ctx.db.one("SELECT ichki FROM lesson_materials WHERE id = 1")).ichki, "grammatika");
  await handleUpdate(ctx, cb(55, "ds:ms:1:esse"));
  assert.equal((await ctx.db.one("SELECT ichki FROM lesson_materials WHERE id = 1")).ichki, "grammatika");
});

test("kanal va guruhlarga tanlab xabar yuborish", async () => {
  const calls = [];
  const { ctx, sent } = makeCtx({ tg: { async call(m, p) { calls.push([m, p]); return {}; }, async getChat() { throw new Error("chat not found"); } } });
  await ctx.db.ensureSchema(true);
  const member = (id, type, status) => ({ my_chat_member: { chat: { id, type, title: "C" + id }, from: { id: 5 }, new_chat_member: { status } } });
  await handleUpdate(ctx, member(-1001, "channel", "administrator"));
  await handleUpdate(ctx, member(-1002, "supergroup", "member"));
  await handleUpdate(ctx, member(-1003, "supergroup", "left"));
  await handleUpdate(ctx, cb(ADMIN, "adm:bc:p:0"));
  const d = kbData(sent.at(-1).markup);
  assert.ok(d.includes("adm:bc:t:-1001:0") && d.includes("adm:bc:t:-1002:0") && !d.includes("adm:bc:t:-1003:0"));
  await handleUpdate(ctx, cb(ADMIN, "adm:bc:t:-1002:0"));
  await handleUpdate(ctx, cb(ADMIN, "adm:bc:sel"));
  await handleUpdate(ctx, priv(ADMIN, "", { document: { file_id: "D" } }));
  await handleUpdate(ctx, cb(ADMIN, "adm:bc:go"));
  const out = calls.filter(([m, p]) => m === "copyMessage" && p.chat_id !== ADMIN);
  assert.deepEqual(out.map(([, p]) => p.chat_id), ["-1002"]);
  calls.length = 0;
  await handleUpdate(ctx, cb(55, "adm:bc:every"));
  assert.equal(calls.filter(([m]) => m === "copyMessage").length, 0);
});

test("tugmalar bilan material qo'shish: matn va PDF", async () => {
  _resetMaterials();
  const { ctx, sent } = makeCtx();
  await handleUpdate(ctx, cb(ADMIN, "ds:add"));
  assert.ok(kbData(sent.at(-1).markup).includes("ds:add:milliy"));
  await handleUpdate(ctx, cb(ADMIN, "ds:add:milliy:imlo"));
  await handleUpdate(ctx, priv(ADMIN, "X va H imlosi"));
  await handleUpdate(ctx, priv(ADMIN, "Dars matni"));
  await handleUpdate(ctx, cb(ADMIN, "ds:add:attest:ona"));
  await handleUpdate(ctx, priv(ADMIN, "", { document: { file_id: "PDF1", file_name: "Fel_takrorlash.pdf" } }));
  const rows = await ctx.db.all("SELECT bolim, ichki, nom, matn, fayl FROM lesson_materials ORDER BY id");
  assert.deepEqual(rows.map(r => [r.bolim, r.ichki, r.nom, r.matn, r.fayl]), [
    ["milliy", "imlo", "X va H imlosi", "Dars matni", ""],
    ["attest", "ona", "Fel takrorlash", "", "PDF1"],
  ]);
  await handleUpdate(ctx, cb(ADMIN, "ds:add:attest:ona"));
  await handleUpdate(ctx, cb(ADMIN, "ds:menu"));
  await handleUpdate(ctx, priv(ADMIN, "tasodifiy xabar"));
  await handleUpdate(ctx, cb(55, "ds:add:attest:ona"));
  await handleUpdate(ctx, priv(55, "begona"));
  assert.equal((await ctx.db.all("SELECT id FROM lesson_materials")).length, 2);
});
