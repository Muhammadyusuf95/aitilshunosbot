// Kanal dasturi: kun savoli (quiz-poll), kechki aralash test, botga havolali kreativ postlar,
// kunlik natijalar va oy yakunidagi reyting e'loni. Barcha postlar bir xil ixcham uslubda.
import { tashkentDate, tashkentMonth, fmtDay, monthLabel } from "./config.js";
import { esc, card } from "./textfmt.js";
import { shuffleOptions, dailyQuestion } from "./bank.js";
import {
  MIX, CONTESTS, CONTEST_KINDS, START_DEADLINE, DAY_BONUS, getOrCreateContest, scoreText, topicOfDay,
} from "./contest.js";

const MEDALS = ["🥇", "🥈", "🥉"];

/** Xatoni bazaga yozib qo'yadi: admin «Diagnostika» da oxirgi xatoni ko'radi (log'larga kirmasdan). */
export async function logErr(ctx, tag, e) {
  const msg = String(e?.message || e).slice(0, 300);
  console.error(`${tag}:`, msg);
  try {
    await ctx.db.kvSet("err:last", JSON.stringify({ t: new Date().toISOString(), tag, msg }));
  } catch {}
}

export function botLink(cfg, start = "") {
  return `https://t.me/${cfg.BOT_USERNAME}${start ? `?start=${start}` : ""}`;
}

export function shareUrl(cfg, start, text) {
  return `https://t.me/share/url?url=${encodeURIComponent(botLink(cfg, start))}&text=${encodeURIComponent(text)}`;
}

/** Bir martalik bajarish: bir xil (kalit, qiymat) juftligi ikkinchi marta true qaytarmaydi. */
export async function once(ctx, key, value) {
  if ((await ctx.db.kvGet(key)) === String(value)) return false;
  await ctx.db.kvSet(key, value);
  return true;
}

/** Quiz-poll uchun parametrlar (kanalda poll anonim bo'lishi shart). */
export function pollPayload(q, { prefix = "", openPeriod = 0, shuffle = true } = {}) {
  const { options, correct } = shuffle ? shuffleOptions(q) : { options: q.options, correct: q.correct_option_id };
  let expl = String(q.explanation || "").replace(/\s*\n+\s*/g, " ").trim();
  if (expl.length > 200) expl = expl.slice(0, 197).trimEnd() + "…";
  const extra = { type: "quiz", correct_option_id: correct, is_anonymous: true };
  if (openPeriod) extra.open_period = openPeriod;
  if (expl) extra.explanation = expl;
  return { question: `${prefix}${q.question}`, options, extra };
}

function ch(ctx) {
  return ctx.cfg.CHANNEL_USERNAME;
}

// ----- 07:30 · Kun savoli -----
export async function postDailyPoll(ctx, today) {
  const q = dailyQuestion(today);
  if (!q || !ch(ctx)) return false;
  const p = pollPayload(q, { prefix: "📅 Kun savoli: " });
  const markup = { inline_keyboard: [[{ text: "🎯 Botda javob berib +20 XP oling", url: botLink(ctx.cfg, "daily") }]] };
  try {
    await ctx.tg.sendPoll(ch(ctx), p.question, p.options, { ...p.extra, reply_markup: markup });
  } catch (e) {
    try {
      await ctx.tg.sendPoll(ch(ctx), p.question, p.options, p.extra);
      await ctx.tg.sendHtml(ch(ctx), "👆 Javobni shu yerda belgilang, XP va reyting uchun botga o'ting:", markup);
    } catch (e2) {
      await logErr(ctx, "daily poll", e2);
      return false;
    }
  }
  return true;
}

// ----- 19:00-19:09 · Kechki aralash test (har daqiqada bitta quiz-poll) -----
const MIX_END = "19:30";

/** Alohida cron triggeri (har daqiqa, 19:xx) chaqiradi. Bir ishga tushishda bittadan ko'p so'rov yubormaydi. */
export async function pollTick(ctx, day, hhmm, { force = false } = {}) {
  if (!ch(ctx)) return "skip";
  if (!force && (hhmm < MIX.slot || hhmm >= MIX_END)) return "skip";
  const key = `chpoll:${day}`;
  let st = { next: 0, last: "", announced: false };
  try { st = { ...st, ...JSON.parse((await ctx.db.kvGet(key, "{}")) || "{}") }; } catch {}
  if (!force && st.last === hhmm) return "same-minute";

  const contest = await getOrCreateContest(ctx.db, day, "mix");
  if (!contest) return "no-questions";
  const total = contest.questions.length;

  if (st.next < total) {
    if (st.next === 0) {
      await ctx.tg.sendHtml(
        ch(ctx),
        card(
          `${MIX.emoji} Kechki aralash test boshlandi`,
          `${total} savol · har biriga ${MIX.per} soniya`,
          "Savollar birin-ketin keladi. Variantni belgilang — to'g'ri javob darhol ko'rinadi.\n\n" +
          "<i>Test tugagach, botda reytingli musobaqalar havolasi yuboriladi 👇</i>"
        )
      ).catch(() => {});
    }
    const q = contest.questions[st.next];
    const p = pollPayload(q, { prefix: `[${st.next + 1}/${total}] `, openPeriod: MIX.per, shuffle: false });
    await ctx.tg.sendPoll(ch(ctx), p.question, p.options, p.extra);
    st.next += 1;
    st.last = force ? "force" : hhmm;
    await ctx.db.kvSet(key, JSON.stringify(st));
    return "poll";
  }

  if (!st.announced) {
    st.announced = true;
    st.last = force ? "force" : hhmm;
    await ctx.db.kvSet(key, JSON.stringify(st));
    await postEveningProgram(ctx, day);
    return "program";
  }
  return "done";
}

// ----- Kreativ havolali postlar -----
const SCHEDULE_LINES = () =>
  CONTEST_KINDS.map(k => `${CONTESTS[k].emoji} <b>${CONTESTS[k].slot}</b> — ${esc(CONTESTS[k].label)} · ${CONTESTS[k].count} savol`).join("\n");

function contestButtons(cfg) {
  return CONTEST_KINDS.map(k => [{ text: `${CONTESTS[k].emoji} ${CONTESTS[k].label} · ${CONTESTS[k].slot}`, url: botLink(cfg, `ct_${CONTESTS[k].slug}`) }]);
}

export async function postEveningProgram(ctx, day) {
  const text = card(
    "🌙 Kechki musobaqalar — botda!",
    `${fmtDay(day)} · bilimingizni sinang, reytingga chiqing`,
    `${SCHEDULE_LINES()}\n\n` +
    `⏱ Har bir savolga <b>${MIX.per} soniya</b>\n` +
    "🏆 Har test bo'yicha alohida reyting + oylik umumiy reyting\n" +
    `🎁 Kunlik TOP-3 ga bonus XP (+${DAY_BONUS.join(" / +")})\n\n` +
    "<i>Kerakli testni tanlang 👇 Vaqti kelganda tugma faollashadi.</i>"
  );
  const kb = [
    ...contestButtons(ctx.cfg),
    [{ text: "📤 Do'stlarga ulashish", url: shareUrl(ctx.cfg, "", "🎓 O'zbek tili va adabiyoti: har kuni kechqurun BMB, mavzu va attestatsiya musobaqalari!") }],
  ];
  await ctx.tg.sendHtml(ch(ctx), text, { inline_keyboard: kb });
}

/** 19:30 / 20:00 / 21:00 — test boshlanganini e'lon qiladi. */
export async function postSlotAnnouncement(ctx, kind, day) {
  const def = CONTESTS[kind];
  if (!def || !ch(ctx)) return false;
  const topic = kind === "topic" ? topicOfDay(day) : null;
  const text = card(
    `${def.emoji} ${esc(def.label)} boshlandi!`,
    `${def.count} savol · har biriga ${def.per} soniya`,
    (topic ? `📌 Bugungi mavzu: <b>${esc(topic)}</b>\n` : "") +
    `🕒 Yangi urinish <b>${START_DEADLINE}</b> gacha boshlanadi\n` +
    "🏆 Natija test reytingiga va oylik umumiy reytingga yoziladi\n\n" +
    "<i>Pastdagi tugma orqali botda ishlang 👇</i>"
  );
  await ctx.tg.sendHtml(ch(ctx), text, {
    inline_keyboard: [
      [{ text: "🚀 Testni boshlash", url: botLink(ctx.cfg, `ct_${def.slug}`) }],
      [{ text: "📤 Do'stlarga ulashish", url: shareUrl(ctx.cfg, `ct_${def.slug}`, `${def.emoji} ${def.label} — natijangizni sinab ko'ring!`) }],
    ],
  });
  return true;
}

// ----- 23:10 · Kunlik natijalar -----
export async function postDailyResults(ctx, day) {
  const sections = [];
  let any = false;
  for (const kind of CONTEST_KINDS) {
    const def = CONTESTS[kind];
    const rows = await ctx.db.contestBoard(day, kind, 5);
    const cnt = await ctx.db.contestCount(day, kind);
    if (!rows.length) continue;
    any = true;
    // TOP-3 ga bonus (kun uchun bir marta)
    for (let i = 0; i < Math.min(3, rows.length); i++) {
      try {
        await ctx.db.addPoints(rows[i].user_id, DAY_BONUS[i]);
        if (i === 0) await ctx.db.awardBadge(rows[i].user_id, "contest_winner");
      } catch {}
    }
    const lines = rows.map((r, i) => `${i < 3 ? MEDALS[i] : `${i + 1}.`} <b>${esc(r.name)}</b> — ${scoreText(kind, r.score, r.total)} (${r.duration}s)`);
    sections.push(`${def.emoji} <b>${esc(def.label)}</b> · ishtirokchilar: ${cnt}\n${lines.join("\n")}`);
  }
  if (!any || !ch(ctx)) return false;
  await ctx.tg.sendHtml(
    ch(ctx),
    card(
      `🏁 Kun natijalari · ${fmtDay(day)}`,
      "Kunlik musobaqalar TOP-5",
      `${sections.join("\n\n")}\n\n🎁 TOP-3 ga bonus XP berildi.\n<i>Ertaga yana kechqurun 19:00 dan kutamiz!</i>`
    ),
    {
      inline_keyboard: [
        [{ text: "🏆 To'liq reyting — botda", url: botLink(ctx.cfg) }],
        [{ text: "📤 Do'stlarga ulashish", url: shareUrl(ctx.cfg, "", "🏆 Kunlik musobaqalar va oylik reyting — o'zbek tili botida!") }],
      ],
    }
  );
  return true;
}

// ----- Oy yakuni: umumiy reyting e'loni -----
export async function postMonthlyRanking(ctx, month, { final = true } = {}) {
  if (!ch(ctx)) return false;
  const rows = await ctx.db.monthlyBoard(month, 10);
  if (!rows.length) return false;
  const lines = rows.map((r, i) => `${i < 3 ? MEDALS[i] : `${i + 1}.`} <b>${esc(r.name)}</b> — <b>${r.points} XP</b>`);
  const inv = await ctx.db.inviteBoard(month, 3);
  const invBlock = inv.length
    ? `\n\n🤝 <b>Oy elchilari</b> (eng ko'p do'st taklif qilganlar)\n${inv.map((r, i) => `${MEDALS[i]} ${esc(r.name)} — ${r.n} ta`).join("\n")}`
    : "";
  if (final) {
    for (let i = 0; i < Math.min(3, rows.length); i++) {
      try { await ctx.db.awardBadge(rows[i].user_id, "month_winner"); } catch {}
    }
  }
  await ctx.tg.sendHtml(
    ch(ctx),
    card(
      final ? `👑 ${monthLabel(month)} oyi g'oliblari` : `🗓 ${monthLabel(month)} · joriy reyting`,
      final ? "Oylik umumiy reyting yakunlandi" : "Oy davomida to'plangan XP bo'yicha",
      lines.join("\n") + invBlock +
      (final ? "\n\n🔄 Yangi oyda reyting <b>0 dan</b> boshlanadi — har kim g'olib bo'lishi mumkin!" : "\n\n<i>Reyting har oy 0 dan boshlanadi.</i>")
    ),
    {
      inline_keyboard: [
        [{ text: "🚀 Botda ishtirok etish", url: botLink(ctx.cfg) }],
        [{ text: "📤 Do'stlarga ulashish", url: shareUrl(ctx.cfg, "", "🎓 O'zbek tili va adabiyoti: oylik reyting va kunlik musobaqalar!") }],
      ],
    }
  );
  return true;
}

/** Oy oxiri e'loni: oyning oxirgi kuni 23:30 yoki (o'tkazib yuborilsa) keyingi oy 1-kunida. */
export async function maybeAnnounceMonth(ctx, day, hhmm) {
  const thisMonth = tashkentMonth();
  const tomorrowMonth = tashkentDate(1).slice(0, 7);
  let target = null;
  if (tomorrowMonth !== thisMonth && hhmm >= "23:30") target = thisMonth;
  else if (day.endsWith("-01") && hhmm >= "00:10") target = tashkentMonth(-1);
  if (!target) return false;
  if (!await once(ctx, "monthly:announced", target)) return false;
  return postMonthlyRanking(ctx, target, { final: true });
}

// ----- Kanal tartibi: pinli qo'llanma -----
export function channelGuideText(cfg) {
  return card(
    "📌 Kanal qo'llanmasi",
    "Kunlik jadval va bo'limlar",
    `🗓 <b>Kunlik jadval</b> (Toshkent vaqti)\n` +
    `☀️ <b>07:30</b> — Kun savoli (viktorina)\n` +
    `${MIX.emoji} <b>${MIX.slot}</b> — Aralash test · ${MIX.count} savol · har biriga ${MIX.per} soniya\n` +
    `${SCHEDULE_LINES()}\n` +
    `🏁 <b>${"23:10"}</b> — Kun natijalari\n\n` +
    "🏆 Test reytingi va oylik umumiy reyting — botda\n" +
    "👑 Oy oxirida g'oliblar e'lon qilinadi, reyting yangi oyda 0 dan boshlanadi\n\n" +
    `<b>Botda:</b> 🎯 Testlar · 🏆 Musobaqa · 🎓 Milliy sertifikat · 📚 Online dars · 🔤 Alifbo o'girish\n` +
    `@${esc(cfg.BOT_USERNAME)}`
  );
}

export function channelGuideKb(cfg) {
  return {
    inline_keyboard: [
      [{ text: "🚀 Botni ochish", url: botLink(cfg) }, { text: "🏆 Musobaqalar", url: botLink(cfg, "ct_bmb") }],
      [{ text: "🎓 Milliy sertifikat", url: botLink(cfg, "cert") }, { text: "📚 Online dars", url: botLink(cfg, "lessons") }],
    ],
  };
}

export function channelDescription() {
  return "O'zbek tili va adabiyoti: har kuni 07:30 — kun savoli, 19:00 — aralash test, 19:30 BMB, 20:00 mavzu, 21:00 attestatsiya. Oylik reyting va g'oliblar.";
}
