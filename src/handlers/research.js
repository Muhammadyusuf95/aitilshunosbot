// 📚 Ilmiy tadqiqot yordamchisi (OAK / GOST): tayyor akademik andozalar — avvalgi funksiya o'zgarishsiz saqlandi.
import { esc, card } from "../textfmt.js";
import { researchMenu } from "../keyboards.js";
import { startUdk } from "./udk.js";

export async function openResearchMenu(ctx, chatId, editMid = null) {
  const txt = card(
    "📚 Ilmiy tadqiqot yordamchisi (OAK / GOST)",
    "Akademik shablonlar va standartlar",
    "Maqola va dissertatsiya rasmiylashtirish uchun tayyor andozalarni tanlang:"
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, researchMenu());
  else await ctx.tg.sendHtml(chatId, txt, researchMenu());
}

export async function handleResearchCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const kind = data.split(":")[1];

  // UO'K (UDK) aniqlash: qo'llanma jadvallari asosida, qadamma-qadam (eski "res:keywords" tugmasi ham shu yerga keladi)
  if (kind === "udk" || kind === "keywords") {
    await startUdk(ctx, chatId, uid, cq.message.message_id);
    return true;
  }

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
      `UO'K indeksi endi qo'llanma jadvallari asosida, qadamma-qadam aniqlanadi: «📚 Ilmiy tadqiqot» → «🔢 UO'K (UDK) aniqlash».`;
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

