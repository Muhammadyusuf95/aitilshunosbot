import { linksFooter } from "../partner_links.js";
import {
  smartSampleQuestions, sampleBmb30, sampleAttestatsiya,
  SECTIONS, sectionCounts, totalCount, questionKey, dailyQuestion, shuffleOptions,
} from "../bank.js";
import { answerParts, formatAnswer, needsSelfCheck, checkAnswer } from "../open_answer.js";
import { certMenuText } from "./cert.js";
import {
  ATTEST_FULL, ATTEST_COUNTS, attestCount, attestSections, attestSectionCounts, attestTimeLimit, sampleAttest, searchAttest,
} from "../attest_bank.js";
import { MATERIALS } from "../content_data.js";
import {
  MILLIY_COUNTS, MILLIY_SECTIONS, milliyCount, milliySectionCounts, milliyTimeLimit, sampleMilliy, searchMilliy,
} from "../milliy_bank.js";
import { esc, card, bar } from "../textfmt.js";
import { badgeTitle } from "../levels.js";
import { quizMenu, sectionsKb, countKb, quizControl, quizResultKb, certMenu, milliyCountKb, milliySectionsKb, milliySectionCountKb, attestCountKb, attestSectionsKb, attestSectionCountKb, btn } from "../keyboards.js";

const LETTER = ["A", "B", "C", "D", "E", "F"];

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function openQuizMenu(ctx, chatId, editMid = null) {
  const txt = card(
    "🎯 Testlar (mashq rejimi)",
    `Tayyor savollar fondi: ${totalCount()} ta`,
    "Rejimni tanlang:\n" +
    "• <b>10 talik tezkor test</b> — aralash savollar\n" +
    "• <b>BMB 30 talik test</b> — DTM standarti (63.0 ballik tizim)\n" +
    "• <b>Attestatsiya testi</b> — 40 savol (toifa ballari tahlili)\n" +
    "• <b>Bo'lim bo'yicha</b> — 5 tadan 30 tagacha tanlash\n" +
    "• <b>Imtihon rejimi</b> — 25 savol · 20 daqiqa\n" +
    "• <b>Do'st bilan bellashuv</b> va <b>Guruhda quiz</b>\n\n" +
    "<i>Reytingga yoziladigan kunlik testlar — «🏆 Musobaqa» bo'limida.</i>"
  );
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, quizMenu());
  else await ctx.tg.sendHtml(chatId, txt, quizMenu());
}

export async function startQuiz(ctx, chatId, user, questions, mode, title, retryCb = "q_quick", timeLimitSec = 0, meta = {}) {
  if (!questions || !questions.length) {
    await ctx.tg.sendHtml(chatId, "⚠️ Bazada savollar topilmadi. Boshqa bo'limni tanlab ko'ring.");
    return;
  }
  const session = {
    mode,
    title,
    retry_cb: retryCb,
    questions,
    idx: 0,
    correct: 0,
    results_log: [],
    started: Date.now() / 1000,
    time_limit: timeLimitSec,
    cur_correct: 0,
    cur_opts: [],
    meta,
  };
  await ctx.db.setState(user.id, "quiz", session);
  await sendQuestion(ctx, chatId, user.id, session);
}

export async function sendQuestion(ctx, chatId, uid, s) {
  if (s.time_limit && (Date.now() / 1000 - s.started) > s.time_limit) {
    await ctx.tg.sendHtml(chatId, "⌛ <b>Ajratilgan vaqt tugadi!</b>");
    await finishQuiz(ctx, chatId, uid, s);
    return;
  }
  if (s.idx >= s.questions.length) {
    await finishQuiz(ctx, chatId, uid, s);
    return;
  }

  const q = s.questions[s.idx];
  const isText = q.type === "text";
  const sh = isText ? { options: [], correct: -1 } : shuffleOptions(q);
  s.self_check = false;
  s.cur_opts = sh.options;
  s.cur_correct = sh.correct;

  let timerNote = "";
  if (s.time_limit) {
    const left = Math.max(0, Math.round(s.time_limit - (Date.now() / 1000 - s.started)));
    timerNote = ` · ⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  }

  const secTag = q.bolim ? ` · ${esc(q.bolim)}` : "";
  const optsText = s.cur_opts.map((o, i) => `<b>${LETTER[i]})</b> ${esc(o)}`).join("\n");
  const text =
    `<b>Savol ${s.idx + 1}/${s.questions.length}</b>  ${bar(s.idx, s.questions.length, 8)}${timerNote}\n` +
    `<i>${esc(s.title)}${secTag}</i>\n\n` +
    `${esc(q.question)}\n\n` +
    (isText
      ? "✍️ <b>Javobingizni xabar qilib yozing.</b>" +
        (answerParts(q.answer).length > 1 ? "\n<i>Namuna: a) birinchi javob; b) ikkinchi javob</i>" : "")
      : optsText);

  const ansRow = s.cur_opts.map((_, i) => btn(LETTER[i], `q_ans:${s.mode}:${s.idx}:${i}`));
  const ctrl = quizControl(s.mode, s.idx, s.questions.length);
  // Ochiq savolda variant tugmalari va javobni ochib beradigan «Tushuntirish» yo'q
  const markup = isText
    ? { inline_keyboard: ctrl.inline_keyboard.map(r => r.filter(b => !b.callback_data.startsWith("q_hint:"))) }
    : { inline_keyboard: [ansRow, ...ctrl.inline_keyboard] };

  // Bir matnga bog'langan savollar ketma-ket kelsa, matn qayta yuborilmaydi
  const passageSent = !!q.parcha && s.idx > 0 && s.questions[s.idx - 1].parcha === q.parcha;
  await ctx.db.setState(uid, "quiz", s);
  if (q.parcha && !passageSent) {
    // Uzun matn/she'r: avval alohida xabar (bo'lib yuboriladi), keyin savol va variantlar
    await ctx.tg.sendLong(chatId, `📖 <b>Matn</b>\n\n${esc(q.parcha)}`, null, true);
  }
  await ctx.tg.sendHtml(chatId, q.parcha ? text.replace("\n\n", "\n📖 <i>Matn yuqoridagi xabarda</i>\n\n") : text, markup);
}

export async function handleAnswer(ctx, chatId, messageId, user, mode, idx, chosen) {
  const st = await ctx.db.getState(user.id, 3600);
  if (!st || st.action !== "quiz") return false;
  const s = st.data;
  if (s.mode !== mode || s.idx !== idx || s.questions[idx].type === "text") return false;

  const q = s.questions[idx];
  const qk = questionKey(q);
  const ok = chosen === s.cur_correct;
  const chosenTxt = s.cur_opts[chosen] || "?";
  const rightTxt = s.cur_opts[s.cur_correct] || "?";

  if (!Array.isArray(s.results_log)) s.results_log = [];
  s.results_log.push(ok);

  let verdict;
  if (ok) {
    s.correct += 1;
    verdict = `✅ <b>To'g'ri!</b> (${LETTER[chosen]}) ${esc(chosenTxt)}`;
    if (s.mode === "mistakes" && await ctx.db.removeMistake(user.id, qk)) {
      const fixed = await ctx.db.kvIncr(`fixed:${user.id}`, 1);
      if (fixed >= 10 && await ctx.db.awardBadge(user.id, "mistake_fixer")) {
        await ctx.tg.sendHtml(chatId, "🏅 Yangi yutuq: <b>🛠 Xato tuzatuvchi</b>!");
      }
    }
  } else {
    verdict = `❌ <b>Xato.</b> Siz: (${LETTER[chosen]}) ${esc(chosenTxt)}\n✔️ To'g'ri javob: <b>(${LETTER[s.cur_correct]}) ${esc(rightTxt)}</b>`;
    await ctx.db.addMistake(user.id, qk, q);
  }

  const expl = q.explanation ? `\n\n💡 <i>${esc(q.explanation)}</i>` : "";
  await ctx.tg.editHtml(
    chatId,
    messageId,
    `<b>Savol ${idx + 1}/${s.questions.length}</b> · <i>${esc(s.title)}</i>\n\n${esc(q.question)}\n\n${verdict}${expl}`
  );

  s.idx += 1;
  await sendQuestion(ctx, chatId, user.id, s);
  return true;
}

/** Natijani hisoblaydi, xatolar daftarini yangilaydi. */
async function recordText(ctx, uid, s, q, ok) {
  if (!Array.isArray(s.results_log)) s.results_log = [];
  s.results_log.push(ok);
  if (ok) {
    s.correct += 1;
    if (s.mode === "mistakes") await ctx.db.removeMistake(uid, questionKey(q));
  } else {
    await ctx.db.addMistake(uid, questionKey(q), q);
  }
}

/** Ochiq/yozma savolga yozib yuborilgan javob. Savol kutilmayotgan bo'lsa false qaytaradi. */
export async function handleTextAnswer(ctx, chatId, uid, text) {
  const st = await ctx.db.getState(uid, 3600);
  if (!st || st.action !== "quiz" || !text || text.startsWith("/")) return false;
  const s = st.data;
  const q = s.questions[s.idx];
  if (!q || q.type !== "text" || s.self_check) return false;

  const parts = answerParts(q.answer);
  const expl = q.explanation ? `\n\n💡 <i>${esc(q.explanation)}</i>` : "";
  const mine = `Sizning javobingiz: ${esc(text.slice(0, 500))}`;

  if (needsSelfCheck(parts)) {
    s.self_check = true;
    await ctx.db.setState(uid, "quiz", s);
    await ctx.tg.sendHtml(
      chatId,
      `${mine}\n\n📋 <b>Namunaviy javob:</b> ${esc(formatAnswer(parts))}${expl}\n\nJavobingizni solishtiring:`,
      { inline_keyboard: [
        [btn("✅ To'g'ri yozdim", `q_self:${s.mode}:${s.idx}:1`), btn("❌ Xato", `q_self:${s.mode}:${s.idx}:0`)],
        [btn("⏹ Yakunlash", `q_stop:${s.mode}`)],
      ] }
    );
    return true;
  }

  const ok = checkAnswer(parts, text);
  await recordText(ctx, uid, s, q, ok);
  const verdict = ok
    ? "✅ <b>To'g'ri!</b>"
    : `❌ <b>Xato.</b>\n✔️ To'g'ri javob: <b>${esc(formatAnswer(parts))}</b>`;
  await ctx.tg.sendHtml(chatId, `${mine}\n\n${verdict}${expl}`);
  s.idx += 1;
  await sendQuestion(ctx, chatId, uid, s);
  return true;
}

export async function handleSelfCheck(ctx, chatId, uid, mode, idx, ok) {
  const st = await ctx.db.getState(uid, 3600);
  if (!st || st.action !== "quiz" || st.data.mode !== mode || st.data.idx !== idx || !st.data.self_check) return false;
  const s = st.data;
  await recordText(ctx, uid, s, s.questions[idx], ok);
  s.idx += 1;
  await sendQuestion(ctx, chatId, uid, s);
  return true;
}

export async function handleQuizSkip(ctx, chatId, messageId, uid, mode, idx) {
  const st = await ctx.db.getState(uid, 3600);
  if (!st || st.action !== "quiz" || st.data.mode !== mode || st.data.idx !== idx) return false;
  const s = st.data;
  const q = s.questions[idx];
  const right = q.type === "text"
    ? esc(formatAnswer(answerParts(q.answer)))
    : `(${LETTER[s.cur_correct]}) ${esc(s.cur_opts[s.cur_correct] || "?")}`;

  if (!Array.isArray(s.results_log)) s.results_log = [];
  s.results_log.push(false);

  await ctx.db.addMistake(uid, questionKey(q), q);
  await ctx.tg.editHtml(
    chatId,
    messageId,
    `⏭ <b>O'tkazib yuborildi</b> (${idx + 1}/${s.questions.length})\n` +
    `✔️ To'g'ri javob: <b>${right}</b>`
  );
  s.idx += 1;
  await sendQuestion(ctx, chatId, uid, s);
  return true;
}

export async function handleQuizHint(ctx, cbId, uid, mode, idx) {
  const st = await ctx.db.getState(uid, 3600);
  if (!st || st.action !== "quiz" || st.data.mode !== mode || st.data.idx !== idx) {
    await ctx.tg.answerCallback(cbId, "Bu savol uchun izoh mavjud emas.");
    return;
  }
  const q = st.data.questions[idx];
  const hint = q.explanation || `Bo'lim: ${q.bolim || "Ona tili"}. Variantlarni imlo va ma'no jihatdan solishtiring.`;
  await ctx.tg.answerCallback(cbId, hint.slice(0, 195), true);
}

export async function handleQuizStop(ctx, chatId, uid, mode) {
  const st = await ctx.db.getState(uid, 3600);
  if (!st || st.action !== "quiz" || st.data.mode !== mode) return;
  const s = st.data;
  s.questions = s.questions.slice(0, Math.max(1, s.idx));
  await finishQuiz(ctx, chatId, uid, s);
}

function formatModeReport(s, cor, total, pct) {
  if (s.mode === "bmb30") {
    const log = Array.isArray(s.results_log) ? s.results_log : [];
    let bmbScore = 0;
    let c1 = 0, c2 = 0, c3 = 0;
    for (let i = 0; i < total; i++) {
      if (!log[i]) continue;
      if (i < 10) { bmbScore += 1.1; c1++; }
      else if (i < 20) { bmbScore += 2.1; c2++; }
      else { bmbScore += 3.1; c3++; }
    }
    const maxScore = Math.min(10, total) * 1.1 +
      Math.max(0, Math.min(10, total - 10)) * 2.1 +
      Math.max(0, Math.min(10, total - 20)) * 3.1;
    return (
      `\n🏛 <b>BMB bali: ${bmbScore.toFixed(1)} / ${maxScore.toFixed(1)} ball</b>\n` +
      `   • 1–10-savollar (1.1): ${c1}/10\n` +
      `   • 11–20-savollar (2.1): ${c2}/10\n` +
      `   • 21–30-savollar (3.1): ${c3}/10`
    );
  }

  if (s.mode === "attest") {
    let category;
    if (pct >= 86) category = "🥇 Oliy toifa darajasi (86+ ball)";
    else if (pct >= 70) category = "🥈 Birinchi toifa darajasi (70–85 ball)";
    else if (pct >= 60) category = "🥉 Ikkinchi toifa darajasi (60–69 ball)";
    else if (pct >= 55) category = "📘 Mutaxassis darajasi (55–59 ball)";
    else category = "⚠️ Toifa uchun yetarli emas (<55 ball)";
    return `\n👩‍🏫 <b>Attestatsiya ko'rsatkichi: ${pct} / 100 ball</b>\n   • Natija: ${category}`;
  }

  if (s.mode === "cert_full") {
    let level;
    if (pct >= 86) level = "A+ (Oliy daraja)";
    else if (pct >= 75) level = "A daraja";
    else if (pct >= 65) level = "B+ daraja";
    else if (pct >= 55) level = "B daraja";
    else if (pct >= 46) level = "C+ daraja";
    else level = "Sertifikat chegarasidan past";
    return `\n🎓 <b>Taxminiy daraja:</b> ${level}`;
  }

  return "";
}

export async function finishQuiz(ctx, chatId, uid, s) {
  await ctx.db.clearState(uid);
  const total = s.questions.length;
  const cor = s.correct;
  const dur = Math.round((Date.now() / 1000 - s.started) * 10) / 10;
  const pct = total ? Math.round((100 * cor) / total) : 0;
  const user = await ctx.db.getUser(uid);
  const name = user?.first_name || `User ${uid}`;

  await ctx.db.recordResult(uid, name, s.mode, s.title, cor, total, dur);
  let xp = cor * 5 + (pct === 100 && total >= 5 ? 25 : 0);
  if (s.mode === "bmb30" && pct >= 80) xp += 30;
  if (s.mode === "attest" && pct >= 86) xp += 30;
  if (s.mode === "daily" && cor === 1) {
    await ctx.db.markDailyDone(uid);
    xp += 15;
    const dcnt = await ctx.db.kvIncr(`daily_cnt:${uid}`, 1);
    if (dcnt >= 7) await ctx.db.awardBadge(uid, "daily_7");
  }
  const totalPts = await ctx.db.addPoints(uid, xp);

  const earned = [];
  const stats = await ctx.db.userStats(uid);
  if (stats.tests >= 1 && await ctx.db.awardBadge(uid, "first_test")) earned.push(badgeTitle("first_test"));
  if (pct === 100 && total >= 5 && await ctx.db.awardBadge(uid, "perfect")) earned.push(badgeTitle("perfect"));
  if (stats.total >= 100 && await ctx.db.awardBadge(uid, "marathon")) earned.push(badgeTitle("marathon"));

  let extraNote = formatModeReport(s, cor, total, pct);
  const meta = s.meta || {};
  if (s.mode === "class" && meta.test_id) {
    await ctx.db.saveClassResult(meta.test_id, uid, name, cor, total, dur);
    extraNote += "\n🏫 Natijangiz sinf jurnaliga yozildi.";
  } else if (s.mode === "channel" && meta.tid) {
    await ctx.db.saveChannelResult(meta.tid, uid, name, cor, total, dur);
    const rk = await ctx.db.channelRank(meta.tid, uid);
    const cnt = await ctx.db.channelCount(meta.tid);
    if (rk) extraNote += `\n📣 Kanal testi jadvalida o'rningiz: <b>${rk.rank}/${cnt}</b>`;
    extraNote += `\n\n${linksFooter(ctx.cfg)}`;
  } else if (s.mode === "duel" && meta.duel_id) {
    extraNote += await resolveDuel(ctx, meta.duel_id, uid, name, cor, total, dur);
  }

  let grade;
  if (pct >= 90) grade = "🌟 A'lo natija!";
  else if (pct >= 75) grade = "👏 Yaxshi natija!";
  else if (pct >= 50) grade = "👍 Qoniqarli, yana mashq qiling.";
  else grade = "📖 Mavzuni qayta ko'rib chiqing.";

  const badgesLine = earned.length ? `\n🏅 Yangi yutuq: <b>${earned.join(", ")}</b>` : "";
  const body =
    `${grade}\n\n` +
    `✅ To'g'ri: <b>${cor}/${total}</b> (${pct}%)\n` +
    `⏱ Vaqt: <b>${dur} soniya</b>\n` +
    `✨ Qo'shilgan XP: <b>+${xp}</b> (Jami: <b>${totalPts}</b>)` +
    `${badgesLine}${extraNote}`;
  const mistakesLeft = (await ctx.db.countMistakes(uid)) > 0;
  await ctx.tg.sendHtml(
    chatId,
    card("🏁 Test yakunlandi", esc(s.title), body),
    quizResultKb(
      s.retry_cb,
      mistakesLeft,
      s.mode === "daily" ? "" :
        `https://t.me/share/url?url=${encodeURIComponent(`https://t.me/${ctx.cfg.BOT_USERNAME}?start=ref_${uid}`)}` +
        `&text=${encodeURIComponent(`🎯 «${s.title}» testida ${cor}/${total} (${pct}%) natija ko'rsatdim! Siz ham sinab ko'ring 👇`)}`
    )
  );
}

async function resolveDuel(ctx, duelId, uid, name, cor, total, dur) {
  const pend = await ctx.db.getPending(`duel:${duelId}`);
  if (!pend) return "";
  const d = pend.payload;
  d.results[String(uid)] = { name, correct: cor, total, duration: dur };
  await ctx.db.savePending(`duel:${duelId}`, "duel", d);
  const ids = Object.keys(d.results);
  if (ids.length < 2) {
    return "\n⚔️ Raqibingiz testni yakunlashi kutilmoqda — natija ikkalangizga yuboriladi.";
  }
  const [u1, u2] = ids;
  const r1 = d.results[u1], r2 = d.results[u2];
  let winUid = null;
  if (r1.correct > r2.correct || (r1.correct === r2.correct && r1.duration < r2.duration)) winUid = u1;
  else if (r2.correct > r1.correct || (r2.correct === r1.correct && r2.duration < r1.duration)) winUid = u2;

  if (winUid) {
    await ctx.db.addPoints(winUid, 30);
    await ctx.db.awardBadge(winUid, "duelist");
  }
  const summary = card(
    "⚔️ Bellashuv yakunlandi!",
    esc(d.title),
    `1. <b>${esc(r1.name)}</b> — ${r1.correct}/${r1.total} (${r1.duration}s)\n` +
    `2. <b>${esc(r2.name)}</b> — ${r2.correct}/${r2.total} (${r2.duration}s)\n\n` +
    (winUid ? `🏆 G'olib: <b>${esc(d.results[winUid].name)}</b> (+30 XP)!` : "🤝 Durang!")
  );
  for (const target of [u1, u2]) {
    if (String(target) !== String(uid)) {
      try { await ctx.tg.sendHtml(target, summary); } catch {}
    }
  }
  await ctx.db.delPending(`duel:${duelId}`);
  return "\n\n" + summary;
}

export async function handleQuizCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;

  if (data === "q_back") {
    await openQuizMenu(ctx, chatId, mid);
    return true;
  }
  if (data === "q_quick") {
    const qs = await smartSampleQuestions(ctx.db, uid, null, 10);
    await startQuiz(ctx, chatId, cq.from, qs, "quick", "10 talik tezkor test", "q_quick");
    return true;
  }
  if (data === "q_bmb30") {
    const qs = await sampleBmb30(ctx.db, uid);
    await startQuiz(ctx, chatId, cq.from, qs, "bmb30", "BMB 30 talik blok test", "q_bmb30", 40 * 60);
    return true;
  }
  if (data === "q_attest") {
    await startAttest(ctx, chatId, cq.from, ATTEST_FULL, null, "q_attest");
    return true;
  }
  if (data === "q_exam") {
    const qs = await smartSampleQuestions(ctx.db, uid, null, 25);
    await startQuiz(ctx, chatId, cq.from, qs, "exam", "Imtihon rejimi (25 savol)", "q_exam", 20 * 60);
    return true;
  }
  if (data === "q_sections") {
    await ctx.tg.editHtml(chatId, mid, "📚 <b>Bo'limni tanlang:</b>", sectionsKb(SECTIONS, sectionCounts()));
    return true;
  }
  if (data.startsWith("q_sec:")) {
    const idx = Number(data.split(":")[1]);
    const sec = SECTIONS[idx];
    await ctx.tg.editHtml(chatId, mid, `📚 Bo'lim: <b>${esc(sec)}</b>\nSavollar sonini tanlang:`, countKb(`q_seccnt:${idx}`));
    return true;
  }
  if (data.startsWith("q_seccnt:")) {
    const [, idxS, cntS] = data.split(":");
    const sec = SECTIONS[Number(idxS)];
    const cnt = Number(cntS);
    const qs = await smartSampleQuestions(ctx.db, uid, sec, cnt);
    await startQuiz(ctx, chatId, cq.from, qs, "section", sec, `q_seccnt:${idxS}:${cnt}`);
    return true;
  }
  if (data === "q_duel") {
    const duelId = Math.random().toString(36).slice(2, 10);
    const qs = await smartSampleQuestions(ctx.db, uid, null, 10);
    await ctx.db.savePending(`duel:${duelId}`, "duel", {
      title: "Do'stlar bellashuvi (10 savol)",
      questions: qs,
      creator: uid,
      results: {},
    });
    const link = `https://t.me/${ctx.cfg.BOT_USERNAME}?start=duel_${duelId}`;
    await ctx.tg.sendHtml(
      chatId,
      card(
        "⚔️ Do'st bilan bellashuv",
        "10 savol · eng ko'p to'g'ri va tez javob bergan yutadi",
        `Quyidagi havolani do'stingizga yuboring:\n<code>${link}</code>\n\n` +
        "O'zingiz ham hozir boshlashingiz mumkin — raqibingiz tugatgach natija solishtiriladi!",
        "<i>G'olibga +30 XP!</i>"
      ),
      { inline_keyboard: [[btn("▶️ O'zim boshlash", `duel_go:${duelId}`)]] }
    );
    return true;
  }
  if (data.startsWith("duel_go:")) {
    const duelId = data.split(":")[1];
    const pend = await ctx.db.getPending(`duel:${duelId}`);
    if (!pend) {
      await ctx.tg.sendHtml(chatId, "⌛ Bellashuv muddati tugagan.");
      return true;
    }
    await startQuiz(ctx, chatId, cq.from, pend.payload.questions, "duel", pend.payload.title, "q_duel", 0, { duel_id: duelId });
    return true;
  }
  if (data === "q_group_help") {
    await ctx.tg.sendHtml(
      chatId,
      card(
        "👥 Guruhda viktorina",
        "Jonli ko'p o'yinchili musobaqa",
        "1. Botni Telegram guruhingizga qo'shing\n" +
        "2. Guruhda <code>/quiz</code> (aralash 10 savol) yoki <code>/quiz 20</code> yuboring\n" +
        "3. Bo'lim bo'yicha o'ynash uchun: <code>/quiz Adabiyot</code> yoki <code>/quiz Imlo 15</code>\n" +
        "4. Kamida 2 ishtirokchi qo'shilgach <b>Boshlash</b> ni bosing!\n\n" +
        "<i>Tez javob va ketma-ket seriya uchun qo'shimcha ball beriladi.</i>"
      )
    );
    return true;
  }
  if (data.startsWith("q_ans:")) {
    const [, mode, idxS, optS] = data.split(":");
    await handleAnswer(ctx, chatId, mid, cq.from, mode, Number(idxS), Number(optS));
    return true;
  }
  if (data.startsWith("q_self:")) {
    const [, mode, idxS, okS] = data.split(":");
    await handleSelfCheck(ctx, chatId, uid, mode, Number(idxS), okS === "1");
    return true;
  }
  if (data.startsWith("q_skip:")) {
    const [, mode, idxS] = data.split(":");
    await handleQuizSkip(ctx, chatId, mid, uid, mode, Number(idxS));
    return true;
  }
  if (data.startsWith("q_hint:")) {
    const [, mode, idxS] = data.split(":");
    await handleQuizHint(ctx, cq.id, uid, mode, Number(idxS));
    return true;
  }
  if (data.startsWith("q_stop:")) {
    const mode = data.split(":")[1];
    await handleQuizStop(ctx, chatId, uid, mode);
    return true;
  }
  if (data === "mistakes_start") {
    const ms = await ctx.db.getMistakes(uid, 15);
    if (!ms.length) {
      await ctx.tg.sendHtml(chatId, "🎉 Sizda tuzatilmagan xatolar yo'q!");
      return true;
    }
    await startQuiz(ctx, chatId, cq.from, ms, "mistakes", `Xatolar ustida ishlash (${ms.length} ta)`, "mistakes_start");
    return true;
  }
  if (data === "daily_start") {
    const q = dailyQuestion();
    await startQuiz(ctx, chatId, cq.from, q ? [q] : [], "daily", "Kun savoli", "daily_start");
    return true;
  }
  return false;
}

export async function openCertMenu(ctx, chatId, editMid = null) {
  const txt = certMenuText(totalCount(), milliyCount(), attestCount());
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, certMenu());
  else await ctx.tg.sendHtml(chatId, txt, certMenu());
}

/** Milliy sertifikat testini boshlaydi: savollar Milliy bazadan; baza hali bo'sh bo'lsa — asosiy bazadan (tugma o'lik bo'lib qolmasin). */
async function startMilliy(ctx, chatId, user, count, sectionIdx = null, retryOverride = "") {
  const own = milliyCount() > 0;
  const qs = own
    ? await sampleMilliy(ctx.db, user.id, count, sectionIdx)
    : await smartSampleQuestions(ctx.db, user.id, null, count);
  const sec = own && sectionIdx !== null ? MILLIY_SECTIONS[sectionIdx] : null;
  const title = sec ? `Milliy sertifikat · ${sec} (${qs.length})` : `Milliy sertifikat · ${qs.length} savol`;
  const retry = retryOverride || (sec ? `cert:msc:${sectionIdx}:${count}` : `cert:mc:${count}`);
  await startQuiz(ctx, chatId, user, qs, sec ? "cert_topic" : "cert_full", title, retry, milliyTimeLimit(qs.length));
}

/**
 * Attestatsiya testini boshlaydi: savollar alohida Attestatsiya bazasidan (src/data/attestatsiya.json);
 * baza bo'sh bo'lsa — eski usul (asosiy baza), tugma o'lik bo'lib qolmasin.
 * To'liq test (40 savol, bo'limsiz) — «attest» rejimi (ball / toifa tahlili bilan); qolganlari — «attest_topic».
 */
async function startAttest(ctx, chatId, user, count, sectionIdx = null, retryOverride = "") {
  const own = attestCount() > 0;
  const full = sectionIdx === null && count === ATTEST_FULL;
  const qs = own
    ? await sampleAttest(ctx.db, user.id, count, sectionIdx)
    : await sampleAttestatsiya(ctx.db, user.id, count);
  const sec = own && sectionIdx !== null ? attestSections()[sectionIdx] : null;
  const title = sec ? `Attestatsiya · ${sec} (${qs.length})` : `Attestatsiya testi (${qs.length} savol)`;
  const retry = retryOverride || (sec ? `cert:asc:${sectionIdx}:${count}` : full ? "cert:attest" : `cert:ac:${count}`);
  await startQuiz(ctx, chatId, user, qs, full ? "attest" : "attest_topic", title, retry, attestTimeLimit(qs.length));
}

export async function handleCertCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const kind = data.split(":")[1];

  if (kind === "back") {
    await openCertMenu(ctx, chatId, cq.message.message_id);
    return true;
  }
  if (kind === "bmb30") {
    const qs = await sampleBmb30(ctx.db, uid);
    await startQuiz(ctx, chatId, cq.from, qs, "bmb30", "BMB 30 talik blok test", "cert:bmb30", 40 * 60);
    return true;
  }
  if (kind === "attest") {
    await startAttest(ctx, chatId, cq.from, ATTEST_FULL, null, "cert:attest");
    return true;
  }
  // 👩‍🏫 Attestatsiya: savol soni / bo'lim tanlash — savollar alohida bazadan (src/data/attestatsiya.json)
  if (kind === "an") {
    if (!attestCount()) return handleCertCallback(ctx, cq, "cert:attest");
    const txt = card(
      "👩‍🏫 Attestatsiya testi",
      `Savollar bazasi: ${attestCount()} ta`,
      "Nechta savol ishlamoqchisiz? Savollar bazadan tasodifiy olinadi, ilgari ko'rmaganlaringiz birinchi navbatda keladi.\n<i>To'liq attestatsiya — 40 savol (toifa darajasi tahlili bilan). Vaqt: har savolga 75 soniya.</i>"
    );
    await ctx.tg.editHtml(chatId, cq.message.message_id, txt, attestCountKb(attestSections().length > 1));
    return true;
  }
  if (kind === "ac") {
    const n = Number(data.split(":")[2]);
    if (!ATTEST_COUNTS.includes(n)) return true;
    await startAttest(ctx, chatId, cq.from, n, null, n === ATTEST_FULL ? "cert:attest" : "");
    return true;
  }
  if (kind === "ab") {
    if (attestSections().length < 2) return handleCertCallback(ctx, cq, "cert:an");
    await ctx.tg.editHtml(chatId, cq.message.message_id, "📚 <b>Bo'limni tanlang:</b>", attestSectionsKb(attestSections(), attestSectionCounts()));
    return true;
  }
  if (kind === "as") {
    const i = Number(data.split(":")[2]);
    const sec = attestSections()[i];
    if (!sec) return true;
    await ctx.tg.editHtml(chatId, cq.message.message_id, `📚 Bo'lim: <b>${esc(sec)}</b>\nSavollar sonini tanlang:`, attestSectionCountKb(i));
    return true;
  }
  if (kind === "asc") {
    const [, , i, c] = data.split(":");
    const n = Number(c);
    if (!attestSections()[Number(i)] || !ATTEST_COUNTS.includes(n)) return true;
    await startAttest(ctx, chatId, cq.from, n, Number(i));
    return true;
  }
  // 🎓 Milliy sertifikat testi — savollar alohida bazadan (src/data/milliy_test.json). Eski «cert:full» tugmasi ham shu yerga ulanadi.
  if (kind === "full") {
    await startMilliy(ctx, chatId, cq.from, 25, null, "cert:full");
    return true;
  }
  if (kind === "mn") {
    const n = milliyCount() || totalCount();
    const txt = card(
      "🎓 Milliy sertifikat testi",
      `Savollar bazasi: ${n} ta`,
      "Nechta savol ishlamoqchisiz? Savollar bazadan tasodifiy olinadi, ilgari ko'rmaganlaringiz birinchi navbatda keladi.\n<i>Vaqt: har savolga 72 soniya.</i>"
    );
    await ctx.tg.editHtml(chatId, cq.message.message_id, txt, milliyCountKb(MILLIY_SECTIONS.length > 1));
    return true;
  }
  if (kind === "mc") {
    const n = Number(data.split(":")[2]);
    if (!MILLIY_COUNTS.includes(n)) return true;
    await startMilliy(ctx, chatId, cq.from, n);
    return true;
  }
  if (kind === "mb") {
    if (MILLIY_SECTIONS.length < 2) return handleCertCallback(ctx, cq, "cert:mn");
    await ctx.tg.editHtml(chatId, cq.message.message_id, "📚 <b>Bo'limni tanlang:</b>", milliySectionsKb(MILLIY_SECTIONS, milliySectionCounts()));
    return true;
  }
  if (kind === "ms") {
    const i = Number(data.split(":")[2]);
    const sec = MILLIY_SECTIONS[i];
    if (!sec) return true;
    await ctx.tg.editHtml(chatId, cq.message.message_id, `📚 Bo'lim: <b>${esc(sec)}</b>\nSavollar sonini tanlang:`, milliySectionCountKb(i));
    return true;
  }
  if (kind === "msc") {
    const [, , i, c] = data.split(":");
    const n = Number(c);
    if (!MILLIY_SECTIONS[Number(i)] || !MILLIY_COUNTS.includes(n)) return true;
    await startMilliy(ctx, chatId, cq.from, n, Number(i));
    return true;
  }
  if (kind === "rt") {
    // Material (dars) oxiridagi «Shu mavzuda test» — savollar Milliy sertifikat bazasidan
    const [, , gi, mi] = data.split(":");
    const it = MATERIALS[Number(gi)]?.items[Number(mi)];
    if (!it || !it.test_bolim) return true;
    const isAtt = it.test_baza === "attestatsiya";
    const { questions, label, exactCount } = isAtt ? searchAttest(it.test_bolim, 10) : searchMilliy(it.test_bolim, 10);
    if (!exactCount) {
      await ctx.tg.sendHtml(chatId, `⚠️ Bu mavzu bo'yicha ${isAtt ? "Attestatsiya" : "Milliy sertifikat"} bazasida savollar hali yo'q.`);
      return true;
    }
    await startQuiz(ctx, chatId, cq.from, questions, isAtt ? "attest_topic" : "cert_topic", `Material testi · ${label}`, `cert:rt:${gi}:${mi}`);
    return true;
  }
  if (kind === "norms") {
    const norms = SECTIONS.filter(s => !s.toLowerCase().includes("adabiyot"));
    const sec = norms.length ? norms[Math.floor(Math.random() * norms.length)] : null;
    const qs = await smartSampleQuestions(ctx.db, uid, sec, 15);
    await startQuiz(ctx, chatId, cq.from, qs, "cert_norms", "Til me'yorlari (15 savol)", "cert:norms");
    return true;
  }
  if (kind === "lit") {
    const litSec = SECTIONS.find(s => s.toLowerCase().includes("adabiyot")) || null;
    const qs = await smartSampleQuestions(ctx.db, uid, litSec, 15);
    await startQuiz(ctx, chatId, cq.from, qs, "cert_lit", "Adabiyot (15 savol)", "cert:lit");
    return true;
  }
  return false;
}
