// 🔤 Alifbo o'girish va 🛠 Til vositalari (hammasi qoidalar/baza asosida — tashqi xizmatsiz).
import { convert, detectMode, MODES } from "../translit.js";
import { searchTopicQuestions } from "../bank.js";
import { esc, card } from "../textfmt.js";
import { translitMenu, toolsMenu, btn } from "../keyboards.js";
import { spellingAudit, syllabify, splitWords, countSyllables, wordUnits } from "../lang.js";

// ===== Alifbo o'girish =====
export async function openTranslitMenu(ctx, chatId, uid, editMid = null) {
  const mode = (await ctx.db.kvGet(`tr_mode:${uid}`, "lat2new")) || "lat2new";
  const txt = card(
    "🔤 Alifbo o'girish (Transliteratsiya)",
    `Faol yo'nalish: ${MODES[mode]?.[0] || ""}`,
    "Yo'nalishni tanlang va istalgan uzunlikdagi matnni yuboring — soniyada o'girib beraman!\n\n" +
    "<i>Qo'llab-quvvatlanadi: Lotin ↔ Yangi alifbo (Ö Ğ Ş Ç), Kirill ↔ Lotin.</i>"
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, translitMenu(mode));
  else await ctx.tg.sendHtml(chatId, txt, translitMenu(mode));
}

export async function handleTranslitCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  if (data === "tr_auto") {
    await ctx.db.setState(uid, "await_translit", { mode: "auto" });
    await ctx.tg.sendHtml(chatId, "✨ <b>Matn yuboring</b> — alifboni avtomatik aniqlab o'giraman:");
    return true;
  }
  if (data.startsWith("tr_mode:")) {
    const mode = data.split(":")[1];
    if (!MODES[mode]) return true;
    await ctx.db.kvSet(`tr_mode:${uid}`, mode);
    await ctx.db.setState(uid, "await_translit", { mode });
    await openTranslitMenu(ctx, chatId, uid, mid);
    await ctx.tg.sendHtml(chatId, `✏️ <b>${esc(MODES[mode][0])}</b> — matnni yuboring:`);
    return true;
  }
  return false;
}

export async function runTranslit(ctx, chatId, uid, text, forceMode = null) {
  const saved = (await ctx.db.kvGet(`tr_mode:${uid}`, "lat2new")) || "lat2new";
  const mode = (!forceMode || forceMode === "auto") ? detectMode(text) : forceMode;
  const res = convert(mode, text);
  const label = MODES[mode]?.[0] || mode;
  await ctx.tg.sendLong(chatId, `<b>🔤 ${esc(label)}:</b>\n\n<code>${esc(res)}</code>`, translitMenu(saved), true);
}

// ===== Til vositalari =====
const TOOL_LABELS = {
  spell: ["✅ Imlo tekshiruvi", "Matnni yuboring — h/x, oʻ/gʻ va tinish belgilarini tekshiraman:"],
  define: ["📚 Bazadan qoida va izoh izlash", "Kalit so'z yuboring (masalan: <i>fe'l, omonim, undalma, imlo</i>):"],
  morph: ["🧩 Bo'g'in tahlili", "So'z yuboring — bo'g'inlarga ajratib, unlilarini ko'rsataman:"],
  poem: ["📜 She'r bo'g'in tahlili", "She'r yoki bayt yuboring — har bir misradagi bo'g'in sonini hisoblayman:"],
};

export async function openToolsMenu(ctx, chatId, editMid = null) {
  const txt = card(
    "🛠 Til vositalari",
    "Imlo · bo'g'in · qoida qidiruvi · ilmiy ish namunalari",
    "Kerakli vositani tanlang:"
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, toolsMenu());
  else await ctx.tg.sendHtml(chatId, txt, toolsMenu());
}

const REFS_BODY =
  "<b>1. Kitob / Monografiya (GOST 7.1):</b>\n" +
  "<code>Muallif F.I. Kitob nomi: monografiya. – Toshkent: Fan, 2024. – 180 b.</code>\n\n" +
  "<b>2. Ilmiy jurnal maqolasi:</b>\n" +
  "<code>Muallif F.I. Maqola sarlavhasi // O'zbek tili va adabiyoti. – Toshkent, 2025. – № 3. – B. 45–51.</code>\n\n" +
  "<b>3. Dissertatsiya avtoreferati:</b>\n" +
  "<code>Muallif F.I. Mavzu nomi: filol. fan. fals. dokt. (PhD) ... diss. avtoref. – Andijon, 2025. – 48 b.</code>\n\n" +
  "<b>4. Elektron manba:</b>\n" +
  "<code>Sarlavha [Elektron resurs]. – Kirish rejimi: https://example.uz (murojaat sanasi: 01.01.2026).</code>";

export async function handleToolCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const kind = data.split(":")[1];
  if (kind === "refs") {
    await ctx.tg.sendHtml(chatId, card("📖 OAK va GOST 7.1 namunalari", "Adabiyotlar ro'yxati standarti", REFS_BODY), toolsMenu());
    return true;
  }
  const cfg = TOOL_LABELS[kind];
  if (!cfg) return false;
  await ctx.db.setState(uid, "await_tool", { kind });
  await ctx.tg.sendHtml(chatId, `<b>${cfg[0]}</b>\n\n${cfg[1]}`);
  return true;
}

export function analyzeWord(word) {
  const units = wordUnits(word);
  const vowels = units.filter(u => u.v).map(u => u.t);
  const letters = units.filter(u => !u.ap).length;
  return {
    syllables: syllabify(word),
    letters,
    vowels,
    consonants: units.filter(u => !u.v && !u.ap).length,
  };
}

export async function runTool(ctx, chatId, uid, kind, text) {
  if (kind === "spell") {
    const { fixed, notes } = spellingAudit(text);
    const noteStr = notes.length ? `\n\n<b>Tuzatishlar:</b>\n${notes.join("\n")}` : "\n\n<i>Matnda aniq imloviy xato topilmadi.</i>";
    await ctx.tg.sendHtml(chatId, card("✅ Imlo tekshiruvi natijasi", "h/x · oʻ/gʻ · tinish belgilari", `<code>${esc(fixed)}</code>${noteStr}`), toolsMenu());
    return;
  }

  if (kind === "morph") {
    const words = splitWords(text).slice(0, 12);
    if (!words.length) {
      await ctx.tg.sendHtml(chatId, "⚠️ So'z topilmadi. Harflardan iborat so'z yuboring.", toolsMenu());
      return;
    }
    const lines = words.map(w => {
      const a = analyzeWord(w);
      return `• <b>${esc(a.syllables.join("-"))}</b> — ${a.syllables.length} bo'g'in · ${a.letters} harf · unlilar: ${esc(a.vowels.join(", ") || "-")}`;
    });
    await ctx.tg.sendHtml(
      chatId,
      card("🧩 Bo'g'in tahlili", `${words.length} ta so'z`, `${lines.join("\n")}\n\n<i>Ajratish umumiy qoidaga asoslangan; o'zlashma so'zlarda lug'at bilan solishtiring.</i>`),
      toolsMenu()
    );
    return;
  }

  if (kind === "poem") {
    const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean).slice(0, 40);
    const counts = lines.map(l => splitWords(l).reduce((n, w) => n + countSyllables(w), 0));
    const analyzed = lines.map((l, i) => `${i + 1}-misra (<b>${counts[i]}</b> bo'g'in): <i>${esc(l)}</i>`).join("\n");
    const same = counts.length > 1 && counts.every(c => c === counts[0]);
    const verdict = same ? `\n\n✅ Barcha misralar bir xil: <b>${counts[0]} bo'g'in</b>.` : counts.length > 1 ? "\n\n<i>Misralardagi bo'g'in soni bir xil emas.</i>" : "";
    await ctx.tg.sendHtml(chatId, card("📜 Misralar bo'g'in tahlili", `${lines.length} misra`, analyzed + verdict), toolsMenu());
    return;
  }

  // define: bazadan qoida izlash
  const { questions, exactCount } = searchTopicQuestions(text, 3);
  if (exactCount > 0) {
    const items = questions
      .map((q, i) => `<b>${i + 1}. ${esc(q.question)}</b>\n✔️ Javob: <b>${esc(q.options[q.correct_option_id])}</b>` +
        (q.explanation ? `\n💡 <i>${esc(q.explanation)}</i>` : ""))
      .join("\n\n");
    await ctx.tg.sendHtml(chatId, card(`📚 «${esc(text.slice(0, 40))}» bo'yicha bazadan topildi`, `${exactCount} ta mos savol-qoida`, items), toolsMenu());
  } else {
    await ctx.tg.sendHtml(
      chatId,
      `ℹ️ <b>«${esc(text.slice(0, 50))}»</b> bo'yicha bazada aniq qoida topilmadi.\nBoshqa kalit so'z yozib ko'ring (masalan: <i>imlo, fe'l, sintaksis</i>).`,
      toolsMenu()
    );
  }
}
