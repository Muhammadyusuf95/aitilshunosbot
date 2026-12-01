import ESSAYS from "../data/essays.json";
import { convert, detectMode, MODES } from "../translit.js";
import { searchTopicQuestions } from "../bank.js";
import { esc, card } from "../textfmt.js";
import {
  essayMenu, essaySamplesKb, researchMenu, translitMenu, toolsMenu,
} from "../keyboards.js";

const ESSAY_RUBRIC_TEXT =
  "<b>📋 Milliy sertifikat esse baholash mezonlari (jami 24 ball):</b>\n\n" +
  "1. <b>Mavzuga muvofiqlik va mazmun (0–6 ball)</b> — tezisning aniqligi, dalillar asosliligi\n" +
  "2. <b>Tuzilish va mantiqiy izchillik (0–6 ball)</b> — kirish, asosiy qism (2–3 abzats), xulosa\n" +
  "3. <b>Leksik boylik va uslubiy aniqlik (0–6 ball)</b> — adabiy til me'yori, takrorlardan xolilik\n" +
  "4. <b>Imlo, punktuatsiya va grammatika (0–6 ball)</b> — rasmiy imlo qoidalariga rioya";

const ESSAY_TOPICS = [
  ["Axborot asrida kitobxonlik madaniyatining o'rni", "Tezis: raqamli texnologiyalar mutolaani siqib chiqaradimi yoki yangi imkoniyat ochadimi?"],
  ["Ona tili — millat ma'naviyati va o'zligining tayanchi", "Tezis: globalizatsiya sharoitida sof adabiy til me'yorlarini saqlash mas'uliyati."],
  ["Sun'iy intellekt inson ijodkorligining o'rnini bosa oladimi?", "Tezis: texnologiya vosita sifatida foydali, ammo badiiy tafakkur insonga xos."],
  ["Yoshlar tarbiyasida oila va maktab hamkorligi", "Tezis: ta'lim va tarbiya uyg'unligi barkamol shaxs shakllanishining asosiy omili."],
  ["Ekologik muammolar: tabiatga munosabat — kelajakka munosabat", "Tezis: suv va tabiiy resurslarni asrash har bir fuqaroning burchi."],
  ["Badiiy adabiyotning inson ruhiy kamolotidagi ahamiyati", "Tezis: mumtoz va zamonaviy asarlar orqali axloqiy qadriyatlarni anglash."],
  ["Muvaffaqiyat siri: iste'dodmi yoki tinimsiz mehnat?", "Tezis: tug'ma qobiliyat mehnat va intizom bilan birlashgandagina samara beradi."],
  ["Ijtimoiy tarmoqlar: muloqot ko'prigimi yoki vaqt kushandasi?", "Tezis: virtual muloqotning foydali jihatlari va me'yordan oshish xavfi."],
  ["Zamonaviy kasblar va xorijiy tillarni o'rganish zarurati", "Tezis: ko'p tillilik raqobatbardosh mutaxassis bo'lish garovi, biroq ona tili poydevordir."],
  ["Tarixiy xotirasiz kelajak yo'q", "Tezis: ajdodlar merosini o'rganish bugungi taraqqiyot uchun saboq va ilhom manbai."],
];

const COMMON_SPELLING_FIXES = [
  [/\bxam\b/gi, "ham"],
  [/\bxamma\b/gi, "hamma"],
  [/\bxamda\b/gi, "hamda"],
  [/\bxozir\b/gi, "hozir"],
  [/\bxech\b/gi, "hech"],
  [/\bxar\b/gi, "har"],
  [/\bxarakat\b/gi, "harakat"],
  [/\bxisob\b/gi, "hisob"],
  [/\bxayot\b/gi, "hayot"],
  [/\bxurmat\b/gi, "hurmat"],
  [/\bxukumat\b/gi, "hukumat"],
  [/\bxech\s+kim\b/gi, "hech kim"],
  [/\bxech\s+narsa\b/gi, "hech narsa"],
  [/\bshu\s+bilan\s+birga\b/gi, "shu bilan birga"],
  [/\bshuning\s+uchun\b/gi, "shuning uchun"],
  [/\bko'p\s+gina\b/gi, "ko'pgina"],
  [/\bbir\s+necha\b/gi, "bir necha"],
];

function normalizeApostrophes(str) {
  return str
    .replace(/([OoGg])[`'’‘′]/g, "$1ʻ")
    .replace(/([a-zA-Z])['’‘`]([a-zA-Z])/g, "$1ʼ$2");
}

function runSpellingAudit(text) {
  let fixed = text;
  const notes = [];

  for (const [rx, rep] of COMMON_SPELLING_FIXES) {
    if (rx.test(fixed)) {
      notes.push(`• <code>${rx.source.replace(/\\b|\\s\+/g, " ").trim()}</code> → <b>${rep}</b> (h/x imlosi)`);
      fixed = fixed.replace(rx, (m) => (m[0] === m[0].toUpperCase() ? rep[0].toUpperCase() + rep.slice(1) : rep));
    }
  }

  if (/[OoGg]['`’]/.test(fixed)) {
    notes.push("• <b>Oʻ / Gʻ belgisi:</b> oddiy apostrof (') o‘rniga o‘zbek lotin alifbosidagi <b>ʻ</b> belgisi qo‘llandi.");
  }
  fixed = normalizeApostrophes(fixed);

  if (/\s+([,.;:!?])/.test(fixed)) {
    notes.push("• <b>Tinish belgilari:</b> vergul/nuqtadan oldingi ortiqcha bo‘shliq olib tashlandi.");
    fixed = fixed.replace(/\s+([,.;:!?])/g, "$1");
  }
  fixed = fixed.replace(/([,.;:!?])([A-Za-zА-Яа-яЎўҚқҒғҲҳ])/g, "$1 $2");

  return { fixed, notes };
}

export async function openEssayMenu(ctx, chatId, editMid = null) {
  const txt = card(
    "✍️ Esse tayyorgarligi va tahlil (Avtonom)",
    "BMB 24 ballik mezon · namuna esselar · imlo auditi",
    "• <b>Esse tekshirish</b> — matningiz hajmi, abzats tuzilishi va imlosini tekshiradi\n" +
    "• <b>Mavzu tanlash</b> — imtihon darajasidagi tayyor mavzular\n" +
    "• <b>Namuna esselar</b> — yuqori balli tayyor namunalar\n" +
    "• <b>24 ballik mezonlar</b> — baholash tartibi"
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, essayMenu());
  else await ctx.tg.sendHtml(chatId, txt, essayMenu());
}

export async function handleEssayCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const parts = data.split(":");
  const sub = parts[1];

  if (sub === "back") {
    await openEssayMenu(ctx, chatId, mid);
    return true;
  }
  if (sub === "rubric") {
    await ctx.tg.editHtml(chatId, mid, ESSAY_RUBRIC_TEXT, essayMenu());
    return true;
  }
  if (sub === "send") {
    await ctx.db.setState(uid, "await_essay", {});
    await ctx.tg.sendHtml(
      chatId,
      "✍️ <b>Esse matnini yuboring</b> — so‘z soni, kirish-asosiy-xulosa abzatslari va imlo qoidalari bo‘yicha tekshirib beraman."
    );
    return true;
  }
  if (sub === "topic") {
    const shuffled = ESSAY_TOPICS.slice().sort(() => Math.random() - 0.5).slice(0, 5);
    const body = shuffled
      .map((t, i) => `<b>${i + 1}. ${esc(t[0])}</b>\n<i>${esc(t[1])}</i>`)
      .join("\n\n");
    await ctx.tg.sendHtml(
      chatId,
      card("🎲 Milliy sertifikat esse mavzulari", "5 ta dolzarb mavzu va tezis yo'nalishi", body),
      essayMenu()
    );
    return true;
  }
  if (sub === "samples") {
    await ctx.tg.editHtml(chatId, mid, "📖 <b>Namuna esselardan birini tanlang:</b>", essaySamplesKb(ESSAYS));
    return true;
  }
  if (sub === "sample") {
    const item = ESSAYS[Number(parts[2])];
    if (!item) return true;
    const body = `<b>${esc(item.title)}</b>\n<i>Mezon balli: ${esc(item.score || "23/24")}</i>\n\n${esc(item.text)}`;
    await ctx.tg.sendLong(chatId, body, essaySamplesKb(ESSAYS), true);
    return true;
  }
  return false;
}

export async function runEssayReview(ctx, chatId, uid, text, photoFileId = null) {
  if (photoFileId && !text) {
    await ctx.tg.sendHtml(
      chatId,
      "⚠️ Avtonom rejimda rasm o‘qish o‘chirilgan. Iltimos, esse matnini ko‘chirib matn ko‘rinishida yuboring."
    );
    return;
  }

  const words = text.trim().split(/\s+/).filter(Boolean);
  const sentences = text.split(/[.!?]+/).map(s => s.trim()).filter(Boolean);
  const paragraphs = text.split(/\n+/).map(p => p.trim()).filter(Boolean);
  const { notes } = runSpellingAudit(text);

  const uniqueWords = new Set(words.map(w => w.toLowerCase().replace(/[^a-zа-яўқғҳʻʼ']/gi, "")).filter(Boolean));
  const lexicalRatio = words.length ? Math.round((uniqueWords.size / words.length) * 100) : 0;

  let lengthNote;
  if (words.length < 150) lengthNote = `⚠️ Hajm yetarli emas (${words.length} so'z — imtihonda kamida 200–250 so'z tavsiya etiladi).`;
  else if (words.length <= 350) lengthNote = `✅ Hajm me'yorida (${words.length} so'z).`;
  else lengthNote = `ℹ️ Hajm katta (${words.length} so'z — vaqtni tejash uchun 250–300 so'z atrofida saqlang).`;

  const structNote = paragraphs.length >= 3
    ? `✅ Abzats tuzilishi yaxshi (${paragraphs.length} ta abzats: kirish, asosiy qism, xulosa ajratilgan).`
    : `⚠️ Abzatslar kam (${paragraphs.length} ta). Kirish, 2 ta asosiy fikr va xulosani alohida abzatslarga bo'ling.`;

  const spellBlock = notes.length
    ? `\n\n<b>🔎 Topilgan imlo/punktuatsiya eslatmalari:</b>\n${notes.join("\n")}`
    : "\n\n✅ <b>Imlo tekshiruvi:</b> asosiy h/x va apostrof qoidalarida xato topilmadi.";

  const cnt = await ctx.db.kvIncr(`essay_cnt:${uid}`, 1);
  await ctx.db.addPoints(uid, 15);
  if (cnt >= 3 && await ctx.db.awardBadge(uid, "essay_pro")) {
    await ctx.tg.sendHtml(chatId, "🏅 Yangi yutuq: <b>✍️ Esse ustasi</b>!");
  }

  const report = card(
    "✍️ Esse texnik va imloviy tahlili",
    `${words.length} so'z · ${sentences.length} gap · ${paragraphs.length} abzats`,
    `${lengthNote}\n${structNote}\n` +
    `📊 Leksik xilma-xillik: <b>${lexicalRatio}%</b> (${uniqueWords.size} ta noyob so'z)` +
    `${spellBlock}\n\n` +
    `<i>✨ +15 XP qo'shildi! To'liq 24 ballik mezonni ko'rish uchun "24 ballik mezonlar" tugmasini bosing.</i>`
  );
  await ctx.tg.sendHtml(chatId, report, essayMenu());
}

export async function openResearchMenu(ctx, chatId, editMid = null) {
  const txt = card(
    "📚 Ilmiy tadqiqot yordamchisi (OAK / GOST)",
    "Avtonom akademik shablonlar va standartlar",
    "Maqola va dissertatsiya rasmiylashtirish uchun tayyor andozalarni tanlang:"
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, researchMenu());
  else await ctx.tg.sendHtml(chatId, txt, researchMenu());
}

export async function handleResearchCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const kind = data.split(":")[1];

  if (kind === "refs") {
    const body =
      "<b>1. Kitob / Monografiya (GOST 7.1):</b>\n" +
      "<code>Muallif F.I. Kitob nomi: monografiya. – Toshkent: Fan, 2024. – 180 b.</code>\n\n" +
      "<b>2. Ilmiy jurnal maqolasi:</b>\n" +
      "<code>Muallif F.I. Maqola sarlavhasi // O'zbek tili va adabiyoti. – Toshkent, 2025. – № 3. – B. 45–51.</code>\n\n" +
      "<b>3. Dissertatsiya avtoreferati:</b>\n" +
      "<code>Muallif F.I. Mavzu nomi: filol. fan. fals. dokt. (PhD) ... diss. avtoref. – Andijon, 2025. – 48 b.</code>\n\n" +
      "<b>4. Elektron manba:</b>\n" +
      "<code>Sarlavha [Elektron resurs]. – Kirish rejimi: https://uzlibrary.uz (murojaat sanasi: 29.11.2026).</code>";
    await ctx.tg.sendHtml(chatId, card("📖 OAK va GOST 7.1 namunalari", "Adabiyotlar ro'yxati standarti", body), researchMenu());
    return true;
  }

  await ctx.db.setState(uid, "await_research", { kind });
  await ctx.tg.sendHtml(chatId, "📝 <b>Tadqiqot yoki maqola mavzusini yozing</b> — tayyor akademik shablon tuzib beraman:");
  return true;
}

export async function runResearch(ctx, chatId, uid, kind, text) {
  const topic = esc(text.slice(0, 200));
  let body;
  if (kind === "abstract") {
    body =
      `<b>🇺🇿 Annotatsiya (O'zbekcha):</b>\n` +
      `Ushbu maqolada «${topic}» masalasi zamonaviy tilshunoslik tamoyillari asosida tadqiq etilgan. Tadqiqot davomida tavsifiy, qiyosiy va komponent tahlil metodlaridan foydalanilib, mavzuning nazariy hamda amaliy jihatlari yoritib berilgan.\n` +
      `<b>Kalit so'zlar:</b> o'zbek tilshunosligi, semantika, diskurs, leksik birlik, uslub.\n\n` +
      `<b>🇷🇺 Аннотация (Русский):</b>\n` +
      `В данной статье исследуется проблема «${topic}» на основе принципов современной лингвистики. В ходе исследования использованы описательный и сравнительный методы.\n` +
      `<b>Ключевые слова:</b> узбекское языкознание, семантика, дискурс, лексика.\n\n` +
      `<b>🇬🇧 Abstract (English):</b>\n` +
      `This article examines "${topic}" based on modern linguistic principles using descriptive and comparative methods.\n` +
      `<b>Keywords:</b> Uzbek linguistics, semantics, discourse, lexical unit.`;
  } else if (kind === "outline") {
    body =
      `<b>Mavzu:</b> «${topic}»\n\n` +
      `<b>KIRISH</b> (dolzarbligi, maqsad va vazifalar, obyekt va predmet)\n` +
      `<b>I BOB. «${topic}» MASALASINING NAZARIY ASOSLARI</b>\n` +
      `  1.1. Mavzuning jahon va o'zbek tilshunosligida o'rganilish tarixi\n` +
      `  1.2. Asosiy tushunchalar va ilmiy tasnif\n` +
      `<b>II BOB. LINGVISTIK VA SEMANTIK-USLUBIY TAHLIL</b>\n` +
      `  2.1. Leksik-semantik xususiyatlar\n` +
      `  2.2. Badiiy va publitsistik matnlarda qo'llanishi\n` +
      `<b>XULOSA VA TAVSIYALAR</b>\n` +
      `<b>FOYDALANILGAN ADABIYOTLAR RO'YXATI</b>`;
  } else if (kind === "keywords") {
    body =
      `<b>Mavzu:</b> «${topic}»\n\n` +
      `• <b>Tavsiya etiladigan UDK indekslari:</b>\n` +
      `  – <code>811.512.133</code> — O'zbek tili (umumiy tilshunoslik)\n` +
      `  – <code>81'37</code> — Semantika va ma'no tahlili\n` +
      `  – <code>81'42</code> — Matn lingvistikasi va diskurs\n` +
      `  – <code>821.512.133.09</code> — O'zbek adabiyotshunosligi`;
  } else {
    body =
      `<b>Mavzu:</b> «${topic}»\n\n` +
      `<b>Tavsiya etiladigan ilmiy metodlar:</b>\n` +
      `1. <b>Tavsifiy metod</b> — lisoniy birliklarni yig'ish va tizimlashtirish;\n` +
      `2. <b>Komponent tahlil</b> — ma'no qirralarini semalarga ajratish;\n` +
      `3. <b>Kontekstual tahlil</b> — matn ichidagi vazifasini aniqlash;\n` +
      `4. <b>Lingvokulturologik yondashuv</b> — milliy-madaniy xususiyatlarni ochish.`;
  }

  await ctx.tg.sendHtml(chatId, card("📚 Akademik andoza tayyor", topic, body), researchMenu());
}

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
  await ctx.tg.sendLong(
    chatId,
    `<b>🔤 ${esc(label)}:</b>\n\n<code>${esc(res)}</code>`,
    translitMenu(saved),
    true
  );
}

const TOOL_LABELS = {
  spell: ["✅ Imlo tekshiruvi", "Matnni yuboring — h/x, oʻ/gʻ va tinish belgilarini avtomatik tekshiraman:"],
  define: ["📚 Bazadan qoida va izoh izlash", "Kalit so'z yuboring (masalan: <i>fe'l, omonim, undalma, aruz</i>):"],
  morph: ["🧩 Fonetik va bo'g'in tahlili", "So'z yuboring — unli, undosh va bo'g'inlarga ajratib beraman:"],
  syntax: ["🔗 Gap va tinish belgilari tahlili", "Gap yuboring — gapning maqsadga ko'ra turi va tuzilishini aniqlayman:"],
  poem: ["📜 She'r / bayt vazn va qofiya tahlili", "She'r yoki bayt yuboring — misralardagi bo'g'in soni va qofiyani hisoblayman:"],
  idiom: ["💬 Maqol va ibora qidiruvi", "So'z yuboring — bazadagi maqol va iboralarga oid savol-izohlarni topaman:"],
};

export async function openToolsMenu(ctx, chatId, editMid = null) {
  const txt = card(
    "🛠 Til va tahlil vositalari (Avtonom)",
    "Imlo tuzatish · Fonetika · Bo'g'in · Qoida qidiruvi",
    "Kerakli vositani tanlang:"
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, toolsMenu());
  else await ctx.tg.sendHtml(chatId, txt, toolsMenu());
}

export async function handleToolCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const kind = data.split(":")[1];
  const cfg = TOOL_LABELS[kind];
  if (!cfg) return false;
  await ctx.db.setState(uid, "await_tool", { kind });
  await ctx.tg.sendHtml(chatId, `<b>${cfg[0]}</b>\n\n${cfg[1]}`);
  return true;
}

export async function runTool(ctx, chatId, uid, kind, text) {
  if (kind === "spell") {
    const { fixed, notes } = runSpellingAudit(text);
    const noteStr = notes.length ? `\n\n<b>Tuzatishlar:</b>\n${notes.join("\n")}` : "\n\n<i>Matnda qo'pol imloviy xato topilmadi.</i>";
    await ctx.tg.sendHtml(
      chatId,
      card("✅ Imlo tekshiruvi natijasi", "Avtonom imlo algoritmi", `<code>${esc(fixed)}</code>${noteStr}`),
      toolsMenu()
    );
    return;
  }

  if (kind === "morph") {
    const clean = text.trim().split(/\s+/)[0] || "";
    const vowels = clean.match(/[aeiouoʻ]/gi) || [];
    const letters = clean.replace(/[^a-zA-Zʻʼ']/g, "");
    const body =
      `• So'z: <b>${esc(clean)}</b>\n` +
      `• Harflar soni: <b>${letters.length} ta</b>\n` +
      `• Unlilar soni (bo'g'inlar): <b>${vowels.length} ta</b> (${vowels.join(", ") || "-"})\n` +
      `• Undoshlar soni: <b>${Math.max(0, letters.length - vowels.length)} ta</b>`;
    await ctx.tg.sendHtml(chatId, card("🧩 Fonetik tahlil", esc(clean), body), toolsMenu());
    return;
  }

  if (kind === "poem") {
    const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
    const analyzed = lines.map((l, i) => {
      const syl = (l.match(/[aeiouoʻаеёиоуўэюя]/gi) || []).length;
      return `${i + 1}-misra (${syl} bo'g'in): <i>${esc(l)}</i>`;
    }).join("\n");
    await ctx.tg.sendHtml(
      chatId,
      card("📜 Misralar bo'g'in tahlili", `${lines.length} misra`, analyzed),
      toolsMenu()
    );
    return;
  }

  const { questions, exactCount } = searchTopicQuestions(text, 3);
  if (exactCount > 0) {
    const items = questions
      .map((q, i) => `<b>${i + 1}. ${esc(q.question)}</b>\n✔️ Javob: <b>${esc(q.options[q.correct_option_id])}</b>` +
        (q.explanation ? `\n💡 <i>${esc(q.explanation)}</i>` : ""))
      .join("\n\n");
    await ctx.tg.sendHtml(
      chatId,
      card(`📚 «${esc(text.slice(0, 40))}» bo'yicha bazadan topildi`, `${exactCount} ta mos savol-qoida`, items),
      toolsMenu()
    );
  } else {
    await ctx.tg.sendHtml(
      chatId,
      `ℹ️ <b>«${esc(text.slice(0, 50))}»</b> bo'yicha bazada aniq qoida topilmadi.\n` +
      "Boshqa kalit so'z yozib ko'ring (masalan: <i>imlo, fe'l, sintaksis, navoiy, aruz</i>).",
      toolsMenu()
    );
  }
}
