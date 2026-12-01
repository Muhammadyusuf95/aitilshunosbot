// Inline rejim: istalgan chatda @bot so'z yozib, bazadan savol-javob topish va ulashish.
// (BotFather'da /setinline orqali yoqiladi.)
import { searchTopicQuestions } from "./bank.js";
import { esc } from "./textfmt.js";

export async function handleInlineQuery(ctx, iq) {
  const q = String(iq.query || "").trim().slice(0, 60);
  const botLink = `https://t.me/${ctx.cfg.BOT_USERNAME}`;
  const results = [];

  if (q.length >= 3) {
    const { questions } = searchTopicQuestions(q, 8);
    questions.forEach((it, i) => {
      const ans = it.options[it.correct_option_id];
      const body =
        `📚 <b>${esc(it.question)}</b>\n✔️ Javob: <b>${esc(ans)}</b>` +
        (it.explanation ? `\n💡 <i>${esc(it.explanation)}</i>` : "") +
        `\n\n🎓 @${esc(ctx.cfg.BOT_USERNAME)}`;
      results.push({
        type: "article",
        id: `q${i}_${String(iq.id).slice(-8)}`.slice(0, 64),
        title: it.question.slice(0, 80),
        description: `Javob: ${ans}`.slice(0, 100),
        input_message_content: { message_text: body.slice(0, 4000), parse_mode: "HTML" },
        reply_markup: { inline_keyboard: [[{ text: "🎯 Testni boshlash", url: botLink }]] },
      });
    });
  }

  if (!results.length) {
    results.push({
      type: "article",
      id: `hint_${String(iq.id).slice(-8)}`,
      title: q.length >= 3 ? "Hech narsa topilmadi" : "So'z yozing (kamida 3 harf)",
      description: "Masalan: imlo, fe'l, navoiy, aruz",
      input_message_content: { message_text: `🎓 O'zbek tili va adabiyoti testlari — ${botLink}` },
      reply_markup: { inline_keyboard: [[{ text: "🚀 Botni ochish", url: botLink }]] },
    });
  }
  await ctx.tg.answerInlineQuery(iq.id, results.slice(0, 20));
}
