import test from "node:test";
import assert from "node:assert/strict";
import { toNew, toOld, convertPayload, normalizeUpdate } from "../src/alifbo.js";
import { MENU_BUTTONS, BTN_LESSONS } from "../src/keyboards.js";

test("yangi alifbo: harflar o'giriladi, texnik qismlar saqlanadi", () => {
  assert.equal(toNew("Oʻzbek, g‘alaba, to'g'ri, Shahar, CHOY"), "Özbek, ğalaba, töğri, Şahar, ÇOY");
  assert.equal(toNew("Is'hoq, ma’no, ‘olmo’"), "Is'hoq, ma’no, ‘olmo’");
  const s = '<a href="https://t.me/shox">Shox</a> @aitilshunosbot /shart <code>/material milliy/imlo</code>';
  assert.equal(toNew(s), '<a href="https://t.me/shox">Şox</a> @aitilshunosbot /shart <code>/material milliy/imlo</code>');
  assert.equal(toOld("Özbek şoir ÇOY"), "O'zbek shoir CHOY");
});

test("faqat ko'rinadigan maydonlar o'zgaradi; menyu tugmasi tanib olinadi", () => {
  const p = { chat_id: "@shox", text: "Sharh", options: [{ text: "Choy" }], reply_markup: { inline_keyboard: [[{ text: "Bosh", callback_data: "sh:1" }]] } };
  const n = convertPayload(p);
  assert.deepEqual([n.chat_id, n.text, n.options[0].text], ["@shox", "Şarh", "Çoy"]);
  assert.deepEqual(n.reply_markup.inline_keyboard[0][0], { text: "Boş", callback_data: "sh:1" });
  assert.equal(p.text, "Sharh");
  for (const label of MENU_BUTTONS) {
    const u = { message: { text: toNew(label) } };
    normalizeUpdate(u, MENU_BUTTONS);
    assert.equal(u.message.text, label);
  }
  assert.ok(MENU_BUTTONS.has(BTN_LESSONS));
});
