// Ommaviy xabarlar navbati.
// Cloudflare bepul tarifida bitta ishga tushishda 50 tagacha tashqi so'rov mumkin, shuning uchun
// xabarlar har daqiqada BATCH tadan bo'laklab yuboriladi (cron har daqiqa ishlaydi).
import { esc } from "./textfmt.js";
import { btn } from "./keyboards.js";
import { CONTESTS } from "./contest.js";

export const BATCH = 30;

/**
 * Xato «foydalanuvchi botni bloklagan / akkaunt o'chgan» ma'nosini beradimi?
 * Faqat 403 va «chat not found» hisoblanadi: boshqa 400 xatolar (masalan, matn formati) foydalanuvchini bloklangan qilib qo'ymasin.
 */
export function isUserGone(e) {
  const msg = String(e?.message || "").toLowerCase();
  return e?.code === 403 || (e?.code === 400 && /chat not found|user_is_deactivated|peer_id_invalid/.test(msg));
}

export async function enqueueBroadcast(ctx, html, notifyChat = null, markup = null) {
  return ctx.db.createJob("broadcast", { text: html, markup }, notifyChat);
}

export async function enqueueReminder(ctx, dates) {
  return ctx.db.createJob("reminder", { dates }, null);
}

export async function enqueueQuizAlert(ctx, kind, hhmm = "") {
  return ctx.db.createJob("quiz_alert", { kind, hhmm }, null);
}

function messageFor(kind, payload, user) {
  if (kind === "broadcast") return { text: payload.text, markup: payload.markup || null };
  if (kind === "reminder") {
    const st = Number(user.streak || 0);
    const name = esc(user.first_name || "Do'st");
    const text = st >= 2
      ? `🔥 Salom, <b>${name}</b>! <b>${st} kunlik</b> seriyangiz uzilib qolmasligi uchun bugun kamida 1 ta savolga javob bering!`
      : `👋 Salom, <b>${name}</b>! Bugungi <b>Kun savoli</b> sizni kutmoqda (+20 XP).`;
    return { text, markup: { inline_keyboard: [[btn("📅 Kun savoli", "daily_start")], [btn("🔕 Eslatmalarni o'chirish", "prof:mute_rem")]] } };
  }
  if (kind === "quiz_alert" && !payload.kind) {
    return {
      text: `⏰ <b>Kechki mashq vaqti (${esc(payload.hhmm || "")})!</b>\nBilimingizni mustahkamlash uchun 10 savollik tezkor testni boshlang:`,
      markup: { inline_keyboard: [[btn("🎲 Tezkor test (10 savol)", "q_quick")], [btn("🔕 Viktorina xabarlarini o'chirish", "prof:mute_qa")]] },
    };
  }
  if (kind === "quiz_alert") {
    const def = CONTESTS[payload.kind];
    if (!def) return null;
    return {
      text: `⏰ <b>${def.emoji} ${esc(def.label)} boshlandi!</b>\n${def.count} savol · har biriga ${def.per} soniya. Natijangiz reytingga yoziladi:`,
      markup: { inline_keyboard: [[btn(`▶️ ${def.label}ni boshlash`, `ct:go:${def.kind}`)], [btn("🔕 Viktorina xabarlarini o'chirish", "prof:mute_qa")]] },
    };
  }
  return null;
}

const CHAT_BATCH = 15;

/** Kanal/guruhlarga xabar: admin xabarining nusxasi (copyMessage). cursor — targets ichidagi o'rin. */
export async function runChatsJob(ctx, job) {
  let p = {};
  try { p = JSON.parse(job.payload || "{}"); } catch {}
  const targets = p.targets || [];
  const from = Number(job.cursor) || 0;
  const batch = targets.slice(from, from + CHAT_BATCH);
  const to = from + batch.length;
  if (batch.length && !await ctx.db.claimJobBatch(job.id, from, to)) return;
  let sent = 0;
  const errors = [];
  for (const cid of batch) {
    try {
      await ctx.tg.call("copyMessage", { chat_id: cid, from_chat_id: p.from, message_id: p.mid });
      sent++;
    } catch (e) {
      errors.push(`<code>${esc(cid)}</code>: ${esc(String(e?.message || e).slice(0, 100))}`);
    }
  }
  const done = to >= targets.length;
  const total = Number(job.sent) + sent;
  const failed = Number(job.failed) + errors.length;
  await ctx.db.updateJob(job.id, to, total, failed, done ? "done" : "pending");
  if (!job.notify_chat) return;
  const report = (done ? `✅ Kanal/guruhlarga yuborish yakunlandi.\nYetkazildi: <b>${total}</b> · Xato: <b>${failed}</b>` : "") +
    (errors.length ? `\n\n<b>Yuborilmadi:</b>\n${errors.join("\n")}` : "");
  if (report) await ctx.tg.sendHtml(job.notify_chat, report.trim()).catch(() => {});
}

/** Har daqiqada chaqiriladi: navbatdagi ishning keyingi bo'lagini yuboradi. */
export async function processJobs(ctx) {
  const job = await ctx.db.nextJob();
  if (!job) return;
  if (job.kind === "chats") return runChatsJob(ctx, job);
  let payload = {};
  try { payload = JSON.parse(job.payload || "{}"); } catch {}

  const users = await ctx.db.userIdsAfter(job.cursor, BATCH, job.kind === "broadcast" ? "all" : job.kind, payload.dates || []);

  if (!users.length) {
    await ctx.db.updateJob(job.id, job.cursor, job.sent, job.failed, "done");
    if (job.notify_chat) {
      try {
        await ctx.tg.sendHtml(
          job.notify_chat,
          `✅ Xabar yuborish yakunlandi.\nYetkazildi: <b>${job.sent}</b> · Xato/blok: <b>${job.failed}</b>`
        );
      } catch {}
    }
    return;
  }

  const last = users[users.length - 1].user_id;
  if (!await ctx.db.claimJobBatch(job.id, job.cursor, last)) return; // boshqa ishchi oldi

  let sent = 0;
  const blocked = [];
  for (const u of users) {
    const m = messageFor(job.kind, payload, u);
    if (!m) break;
    try {
      await ctx.tg.sendHtml(u.user_id, m.text, m.markup);
      sent++;
    } catch (e) {
      if (isUserGone(e)) blocked.push(u.user_id);
    }
  }
  if (blocked.length) await ctx.db.blockMany(blocked, "user");
  await ctx.db.updateJob(job.id, last, job.sent + sent, job.failed + (users.length - sent), "pending");
}
