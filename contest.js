// Botdagi kunlik musobaqalar: bosh sahifa, boshlash, reyting ko'rinishlari.
import { tashkentDate, tashkentMonth, nowHHMM, fmtDay, monthLabel } from "../config.js";
import { esc, card } from "../textfmt.js";
import { btn } from "../keyboards.js";
import {
  CONTESTS, CONTEST_KINDS, contestPhase, START_DEADLINE, getOrCreateContest, scoreText, topicOfDay,
} from "../contest.js";

const MEDALS = ["🥇", "🥈", "🥉"];

export function runnerStub(env, uid) {
  return env.CONTEST_RUNNER.get(env.CONTEST_RUNNER.idFromName(String(uid)));
}

/** Natijadan keyin: shu testdagi o'rin va oylik umumiy reytingdagi o'rin (alohida-alohida). */
export async function rankSummary(db, day, kind, uid) {
  const def = CONTESTS[kind];
  const lines = [];
  const r = await db.contestRank(day, kind, uid);
  if (r) {
    const cnt = await db.contestCount(day, kind);
    lines.push(`📍 ${esc(def.label)}dagi o'rningiz: <b>${r.rank}/${cnt}</b>`);
  }
  const m = await db.monthlyRank(uid, tashkentMonth());
  if (m.rank) lines.push(`🗓 Oylik umumiy reyting: <b>${m.rank}/${m.total}</b> · ${m.points} XP`);
  return lines.join("\n");
}

function statusLine(def, phase, done, rank, cnt) {
  if (done) return `✅ Natijangiz: <b>${scoreText(def.kind, done.score, done.total)}</b> · o'rin <b>${rank?.rank ?? "-"}/${cnt}</b>`;
  if (phase === "soon") return `⏳ ${def.slot} da boshlanadi`;
  if (phase === "open") return "🟢 Hozir ochiq";
  return "🔒 Bugun yopilgan";
}

export async function openContestHub(ctx, chatId, uid, editMid = null) {
  const day = tashkentDate();
  const hhmm = nowHHMM();
  const rows = [];
  const kb = [];
  for (const kind of CONTEST_KINDS) {
    const def = CONTESTS[kind];
    const phase = contestPhase(kind, hhmm);
    const done = await ctx.db.getContestResult(day, kind, uid);
    const rank = done ? await ctx.db.contestRank(day, kind, uid) : null;
    const cnt = done ? await ctx.db.contestCount(day, kind) : 0;
    const extra = kind === "topic" && topicOfDay(day) ? `\n   📌 Bugungi mavzu: <b>${esc(topicOfDay(day))}</b>` : "";
    rows.push(
      `${def.emoji} <b>${esc(def.label)}</b> — ${def.slot}\n` +
      `   ${def.count} savol · ⏱ ${def.per} soniya${extra}\n   ${statusLine(def, phase, done, rank, cnt)}`
    );
    if (!done && phase === "open") kb.push([btn(`▶️ ${def.label}ni boshlash`, `ct:go:${kind}`)]);
  }
  const u = await ctx.db.getUser(uid);
  const alertsOn = Boolean(u?.quiz_alerts);
  kb.push([btn("🏆 Reytinglar", "rating:m"), btn(alertsOn ? "🔔 Eslatma: yoqilgan" : "🔕 Eslatma: o'chiq", "ct:alert")]);

  const txt = card(
    `🏆 Kunlik musobaqalar · ${fmtDay(day)}`,
    "Har bir savolga 30 soniya · har kuni bitta reytingli urinish",
    rows.join("\n\n") +
    `\n\n<i>Yangi urinish ${START_DEADLINE} gacha boshlanadi. Natijalar ham test bo'yicha, ham oylik umumiy reytingda hisoblanadi.</i>`
  );
  const markup = { inline_keyboard: kb };
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, markup);
  else await ctx.tg.sendHtml(chatId, txt, markup);
}

export async function startContest(ctx, chatId, user, kind) {
  const def = CONTESTS[kind];
  if (!def) return;
  const uid = user.id;
  const day = tashkentDate();
  const phase = contestPhase(kind, nowHHMM());
  const hubKb = { inline_keyboard: [[btn("🏆 Musobaqalar", "ct:hub")]] };

  const done = await ctx.db.getContestResult(day, kind, uid);
  if (done) {
    await ctx.tg.sendHtml(
      chatId,
      card(
        `${def.emoji} ${esc(def.label)}`,
        "Bugungi urinishingiz allaqachon yozilgan",
        `🎯 Ball: <b>${scoreText(kind, done.score, done.total)}</b>\n${await rankSummary(ctx.db, day, kind, uid)}\n\n` +
        "<i>Mashq uchun «🎯 Testlar» bo'limidagi oddiy testlardan foydalaning — ular reytingga ta'sir qilmaydi.</i>"
      ),
      { inline_keyboard: [[btn(`🏆 ${def.label} reytingi`, `rating:c:${kind}:${day}`)], [btn("🗓 Oylik umumiy reyting", "rating:m")]] }
    );
    return;
  }
  if (phase === "soon") {
    await ctx.tg.sendHtml(chatId, `⏳ <b>${esc(def.label)}</b> bugun <b>${def.slot}</b> da boshlanadi. Shu vaqtda qayta kiring!`, hubKb);
    return;
  }
  if (phase === "closed") {
    await ctx.tg.sendHtml(
      chatId,
      `🔒 <b>${esc(def.label)}</b> bugun yopilgan (yangi urinish ${START_DEADLINE} gacha). Ertaga ${def.slot} da kutamiz!`,
      { inline_keyboard: [[btn(`🏆 ${def.label} reytingi`, `rating:c:${kind}:${day}`)], [btn("🏆 Musobaqalar", "ct:hub")]] }
    );
    return;
  }

  const contest = await getOrCreateContest(ctx.db, day, kind);
  if (!contest) {
    await ctx.tg.sendHtml(chatId, "⚠️ Bazada savollar topilmadi. Keyinroq urinib ko'ring.");
    return;
  }
  const res = await runnerStub(ctx.env, uid).fetch("https://runner/start", {
    method: "POST",
    body: JSON.stringify({
      uid, chat: chatId, name: ctx.displayName(user), day, kind, title: contest.title, questions: contest.questions,
    }),
  });
  const out = await res.json().catch(() => ({ ok: false }));
  if (!out.ok && out.msg) {
    await ctx.tg.sendHtml(chatId, `⚠️ ${esc(out.msg)}`);
  }
}

// ===== Reyting ko'rinishlari =====

function rowLine(r, i, uid, text) {
  const m = i < 3 ? MEDALS[i] : `${i + 1}.`;
  const me = Number(r.user_id) === Number(uid) ? " ◀️" : "";
  return `${m} <b>${esc(r.name || "Foydalanuvchi")}</b> — ${text}${me}`;
}

export function ratingTabsKb(active = "m") {
  const mark = (key, title) => btn(active === key ? `• ${title} •` : title, key.startsWith("c:") ? `rating:${key}:${tashkentDate()}` : `rating:${key}`);
  return {
    inline_keyboard: [
      [mark("c:bmb", "🏛 BMB"), mark("c:topic", "📚 Mavzu"), mark("c:attest", "👩‍🏫 Attest.")],
      [mark("m", "🗓 Oylik"), mark("pm", "⏮ O'tgan oy"), mark("all", "🌟 Jami XP")],
    ],
  };
}

export async function contestBoardView(ctx, uid, kind, day) {
  const def = CONTESTS[kind];
  if (!def) return { text: "Noma'lum test.", active: "m" };
  const rows = await ctx.db.contestBoard(day, kind, 10);
  const cnt = await ctx.db.contestCount(day, kind);
  const me = await ctx.db.contestRank(day, kind, uid);
  const lines = rows.map((r, i) => rowLine(r, i, uid, `${scoreText(kind, r.score, r.total)} · ${r.correct}/${r.total} · ${r.duration}s`));
  const myLine = me
    ? `\n\n📍 Sizning o'rningiz: <b>${me.rank}/${cnt}</b> · ${scoreText(kind, me.score, me.total)}`
    : `\n\n<i>Siz bu testni hali ishlamagansiz.</i>`;
  return {
    text: card(`${def.emoji} ${esc(def.label)} reytingi`, `${fmtDay(day)} · ishtirokchilar: ${cnt}`, (lines.join("\n") || "<i>Hali natijalar yo'q</i>") + myLine),
    active: `c:${kind}`,
  };
}

export async function monthlyView(ctx, uid, month, active) {
  const rows = await ctx.db.monthlyBoard(month, 15);
  const me = await ctx.db.monthlyRank(uid, month);
  const lines = rows.map((r, i) => rowLine(r, i, uid, `<b>${r.points} XP</b>`));
  const myLine = me.rank
    ? `\n\n📍 Sizning o'rningiz: <b>${me.rank}/${me.total}</b> · ${me.points} XP`
    : "\n\n<i>Bu oy hali ball to'plamagansiz.</i>";
  const sub = active === "m" ? "Har oy 0 dan boshlanadi · oy oxirida kanalda e'lon qilinadi" : "Yakunlangan oy";
  return {
    text: card(`🗓 Umumiy reyting · ${monthLabel(month)}`, sub, (lines.join("\n") || "<i>Hali natijalar yo'q</i>") + myLine),
    active,
  };
}

export async function handleContestCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const p = data.split(":");

  if (p[1] === "hub") { await openContestHub(ctx, chatId, uid, mid); return true; }
  if (p[1] === "go") { await startContest(ctx, chatId, cq.from, p[2]); return true; }
  if (p[1] === "alert") {
    const u = await ctx.db.getUser(uid);
    await ctx.db.setQuizAlerts(uid, !u?.quiz_alerts);
    await openContestHub(ctx, chatId, uid, mid);
    return true;
  }
  if (p[1] === "a") {
    const res = await runnerStub(ctx.env, uid).fetch("https://runner/answer", {
      method: "POST",
      body: JSON.stringify({ run: p[2], idx: Number(p[3]), opt: Number(p[4]) }),
    });
    const out = await res.json().catch(() => ({ ok: false }));
    if (!out.ok && out.msg) await ctx.tg.answerCallback(cq.id, out.msg, true);
    return true;
  }
  if (p[1] === "x") {
    await runnerStub(ctx.env, uid).fetch("https://runner/stop", { method: "POST", body: JSON.stringify({ run: p[2] }) });
    return true;
  }
  return false;
}
