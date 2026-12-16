// 📣 Hamkor kanal va guruhlar: egasi botni o'z kanal/guruhiga administrator qiladi, so'ng
//  • kunlik savol (har kuni ertalab) va guruh reytingi,
//  • BMB / Attestatsiya / Milliy sertifikat bazalaridan istalgan sondagi test (bo'lim bo'yicha ham)
// botda (📣 Kanal va guruhim) yoki guruhda (/test) tayyorlanib, chatga yuboriladi. Natija bot va kanal havolalari bilan yakunlanadi.
import { esc, card } from "../textfmt.js";
import { btn } from "../keyboards.js";
import { tashkentDate, tashkentMonth, monthLabel } from "../config.js";
import { dailyQuestion } from "../bank.js";
import { pollPayload, logErr } from "../channel.js";
import { botUrl, linksFooter, linksKb } from "../partner_links.js";
import {
  PARTNER_BASES, BASE_KEYS, COUNT_CHOICES, PER_CHOICES, DEFAULT_PER, MAX_QUESTIONS, MAX_TESTS_PER_DAY,
  baseSize, pollSections, pickPartnerQuestions,
} from "../partner_bank.js";
import { friendlyError } from "../partner_runner.js";

const MEDALS = ["🥇", "🥈", "🥉"];
const SECTIONS_PER_PAGE = 8;
const ANON_ADMIN_ID = 1087968824; // Telegram'ning «anonim administrator» soxta foydalanuvchisi

export const kindOf = (type) => (type === "channel" ? "channel" : "group");
const icon = (p) => (p.kind === "channel" ? "📢" : "👥");
const kindWord = (p) => (p.kind === "channel" ? "Kanal" : "Guruh");

function runnerStub(ctx, chatId) {
  const ns = ctx.env.PARTNER_RUNNER;
  return ns.get(ns.idFromName(String(chatId)));
}

async function runnerCall(ctx, chatId, path, body = null) {
  const stub = runnerStub(ctx, chatId);
  const res = await stub.fetch(`https://runner${path}`, body ? { method: "POST", body: JSON.stringify(body) } : {});
  return res.json().catch(() => ({}));
}

// ---------- tekshiruvlar ----------
async function botId(ctx) {
  if (globalThis.__aitBotId) return globalThis.__aitBotId;
  const me = await ctx.tg.getMe();
  globalThis.__aitBotId = me.id;
  return me.id;
}

/** Bot chatda kerakli huquqlarga egami? */
export async function checkBot(ctx, chatId, kind) {
  let m;
  try { m = await ctx.tg.getChatMember(chatId, await botId(ctx)); }
  catch { return { ok: false, reason: "Bot bu chatda topilmadi. Avval botni kanal/guruhga qo'shing." }; }
  if (kind === "channel") {
    if (!["administrator", "creator"].includes(m.status)) return { ok: false, reason: "Bot kanalda administrator emas. Botni administrator qiling." };
    if (m.can_post_messages === false) return { ok: false, reason: "Botga «Xabar yuborish» huquqi berilmagan." };
    return { ok: true };
  }
  if (["left", "kicked"].includes(m.status)) return { ok: false, reason: "Bot guruhdan chiqarilgan. Qayta qo'shing." };
  if (m.status === "restricted" && m.can_send_polls === false) return { ok: false, reason: "Botga so'rovnoma (poll) yuborish taqiqlangan." };
  return { ok: true };
}

/** Foydalanuvchi shu chatning haqiqiy administratorimi (har safar jonli tekshiriladi)? */
export async function checkUserAdmin(ctx, chatId, uid, kind) {
  if (ctx.isAdmin(uid)) return true;
  try {
    const m = await ctx.tg.getChatMember(chatId, uid);
    if (m.status === "creator") return true;
    if (m.status === "administrator") return kind === "channel" ? m.can_post_messages !== false : true;
  } catch {}
  return false;
}

async function authPartner(ctx, uid, cid) {
  const p = await ctx.db.partnerGet(cid);
  if (!p || !p.active) return null;
  if (String(p.owner_id) !== String(uid) && !ctx.isAdmin(uid)) return null;
  return p;
}

/** Botning o'z asosiy kanali (@onatilidanyordam) hamkor sifatida ulanmaydi — unda o'z jadvali ishlaydi. */
export function isMainChannel(ctx, chat) {
  const main = String(ctx.cfg.CHANNEL_USERNAME || "").replace(/^@/, "").toLowerCase();
  return !!main && String(chat?.username || "").toLowerCase() === main;
}

// ---------- ulash ----------
const HELP_TEXT = card(
  "➕ Kanal yoki guruhni ulash",
  "Bir necha soniyalik ish",
  "<b>📢 Kanal:</b>\n" +
  "1. Kanalingiz → <i>Administratorlar</i> → botni qo'shing.\n" +
  "2. <b>«Xabar yuborish»</b> huquqini yoqing.\n" +
  "3. Bot kanalni o'zi ulaydi va sizga xabar beradi.\n\n" +
  "<b>👥 Guruh:</b>\n" +
  "1. Botni guruhga qo'shing (administrator qilish tavsiya etiladi).\n" +
  "2. Guruhda <code>/ulash</code> yuboring (faqat administrator).\n\n" +
  "<b>Avtomatik ulanmasa:</b> «🔗 Qo'lda ulash» tugmasini bosib, kanal <code>@username</code> yoki kanaldan biror xabarni shu yerga yuboring (forward)."
);

function panelBackKb() {
  return { inline_keyboard: [[btn("🔙 Kanal va guruhlarim", "pt:menu")]] };
}

export async function openPartnerMenu(ctx, chatId, uid, editMid = null) {
  const list = await ctx.db.partnersOf(uid);
  const rows = list.map(p => [btn(`${icon(p)} ${p.title || p.chat_id}`.slice(0, 58), `pt:c:${p.chat_id}`)]);
  rows.push([btn("➕ Ulash (qo'llanma)", "pt:help"), btn("🔗 Qo'lda ulash", "pt:conn")]);
  const body = list.length
    ? "Kerakli kanal yoki guruhni tanlang:"
    : "Hali kanal yoki guruh ulanmagan.\n\nBotni o'z <b>kanal/guruhingizga administrator</b> qiling — bot uni o'zi ulaydi. Keyin shu yerdan:\n" +
      "• 📝 <b>BMB, Attestatsiya, Milliy sertifikat</b> bazalaridan istalgancha test tayyorlab yuborasiz;\n" +
      "• 📅 har kuni <b>Kun savoli</b> avtomatik chiqadi;\n" +
      "• 🏆 guruhda <b>oylik reyting</b> yuritiladi.";
  const txt = card("📣 Kanal va guruhim", "Testlar sizning kanalingizda", body);
  if (editMid) await ctx.tg.editHtml(chatId, editMid, txt, { inline_keyboard: rows });
  else await ctx.tg.sendHtml(chatId, txt, { inline_keyboard: rows });
}

/** Kiritilgan matn/forwarddan chat identifikatorini topadi. */
export function parseChatRef(msg, text) {
  const fwd = msg?.forward_from_chat || msg?.forward_origin?.chat || msg?.forward_origin?.sender_chat;
  if (fwd?.id) return fwd.id;
  const t = String(text || "").trim();
  let m = t.match(/^-?\d{6,}$/);
  if (m) return Number(t);
  m = t.match(/(?:https?:\/\/)?t\.me\/([A-Za-z][A-Za-z0-9_]{3,})/i);
  if (m) return `@${m[1]}`;
  m = t.match(/^@?([A-Za-z][A-Za-z0-9_]{3,})$/);
  if (m) return `@${m[1]}`;
  return null;
}

/** Kanal/guruhni qo'lda ulaydi. { ok, text } qaytaradi. */
export async function connectChat(ctx, uid, ref) {
  let chat;
  try { chat = await ctx.tg.getChat(ref); }
  catch { return { ok: false, text: "❌ Bunday kanal/guruh topilmadi. Botni avval u yerga qo'shing, so'ng <code>@username</code> yoki kanaldan xabar yuboring." }; }
  if (!chat || chat.type === "private") return { ok: false, text: "❌ Bu kanal yoki guruh emas." };
  if (isMainChannel(ctx, chat)) return { ok: false, text: "ℹ️ Bu botning asosiy kanali — unda kunlik jadval o'zi ishlaydi." };
  const kind = kindOf(chat.type);
  const bot = await checkBot(ctx, chat.id, kind);
  if (!bot.ok) return { ok: false, text: `❌ ${esc(bot.reason)}` };
  if (!await checkUserAdmin(ctx, chat.id, uid, kind)) return { ok: false, text: "❌ Siz bu chatning administratori emassiz." };
  await ctx.db.partnerUpsert({ chat_id: String(chat.id), kind, title: chat.title || chat.username || "", username: chat.username || "", owner_id: uid }, true);
  return { ok: true, chatId: String(chat.id), text: `✅ <b>${esc(chat.title || chat.username)}</b> ulandi!` };
}

// ---------- panel ----------
async function panelText(ctx, p) {
  const today = tashkentDate();
  const used = p.tests_day === today ? Number(p.tests_today || 0) : 0;
  const recent = await ctx.db.partnerRecentTests(p.chat_id, 3).catch(() => []);
  const last = recent.length
    ? "\n\n<b>Oxirgi testlar:</b>\n" + recent.map(t => `• ${esc(t.title)} — ${t.total} savol${t.status === "running" ? " ⏳" : ""}`).join("\n")
    : "";
  const sizes = BASE_KEYS.map(k => `${PARTNER_BASES[k].emoji} ${PARTNER_BASES[k].label}: <b>${baseSize(k)}</b>`).join("\n");
  return card(
    `${icon(p)} ${esc(p.title || p.chat_id)}`,
    `${kindWord(p)}${p.username ? ` · @${esc(p.username)}` : ""}`,
    `📅 Kunlik savol: <b>${p.daily ? "yoqilgan ✅" : "o'chirilgan ⛔"}</b> <i>(har kuni ertalab)</i>\n` +
    `📝 Bugun yuborilgan testlar: <b>${used}/${MAX_TESTS_PER_DAY}</b>\n\n` +
    `<b>Bazalardagi savollar:</b>\n${sizes}${last}`
  );
}

function panelKb(p) {
  const cid = p.chat_id;
  const rows = [
    [btn("📝 Test tayyorlash va yuborish", `pt:t:${cid}`)],
    [btn(p.daily ? "📅 Kunlik savol: ✅ yoqilgan" : "📅 Kunlik savol: ⛔ o'chirilgan", `pt:d:${cid}`)],
  ];
  if (p.kind !== "channel") rows.push([btn("🏆 Guruh reytingi", `pt:r:${cid}`)]);
  rows.push([btn("⏹ Davom etayotgan testni to'xtatish", `pt:stop:${cid}`)]);
  rows.push([btn("🔌 Uzish", `pt:x:${cid}`), btn("🔙 Orqaga", "pt:menu")]);
  return { inline_keyboard: rows };
}

async function showPanel(ctx, chatId, mid, p) {
  await ctx.tg.editHtml(chatId, mid, await panelText(ctx, p), panelKb(p));
}

// ---------- test tayyorlash qadamlari (matn + tugmalar) ----------
function baseStep(p) {
  const cid = p.chat_id;
  const rows = BASE_KEYS.map(k => [btn(`${PARTNER_BASES[k].emoji} ${PARTNER_BASES[k].label} (${baseSize(k)} ta)`, `pt:b:${cid}:${k}`)]);
  rows.push([btn("🔙 Orqaga", `pt:c:${cid}`)]);
  return {
    text: card(`📝 Test tayyorlash · ${esc(p.title || "")}`, "1/4 · Qaysi bazadan?", "Savollar tanlangan bazadan olinadi va <b>quiz-poll</b> ko'rinishida chatga yuboriladi. Har chat uchun savollar takrorlanmaydi."),
    kb: { inline_keyboard: rows },
  };
}

function countStep(p, base) {
  const cid = p.chat_id;
  const PB = PARTNER_BASES[base];
  const size = baseSize(base);
  const choices = COUNT_CHOICES.filter(n => n <= Math.max(5, size));
  const rows = [];
  for (let i = 0; i < choices.length; i += 4) rows.push(choices.slice(i, i + 4).map(n => btn(`${n} ta`, `pt:n:${cid}:${base}:${n}`)));
  rows.push([btn("✏️ Boshqa son", `pt:nn:${cid}:${base}`)]);
  rows.push([btn("🔙 Bazalar", `pt:t:${cid}`)]);
  return {
    text: card(`${PB.emoji} ${PB.label}`, "2/4 · Nechta savol?", `Bazada <b>${size}</b> ta savol bor. Bir testda 1 dan <b>${MAX_QUESTIONS}</b> tagacha savol yuborish mumkin.`),
    kb: { inline_keyboard: rows },
  };
}

function modeStep(p, base, n) {
  const cid = p.chat_id;
  const PB = PARTNER_BASES[base];
  const hint = base === "bmb" ? "\n<i>Aralash tanlansa, BMB tuzilmasi saqlanadi: 2/3 til, 1/3 adabiyot.</i>" : "";
  return {
    text: card(`${PB.emoji} ${PB.label} · ${n} savol`, "3/4 · Qaysi bo'limdan?", `Hamma bo'limlardan aralash yoki bitta mavzu bo'yicha tanlang.${hint}`),
    kb: {
      inline_keyboard: [
        [btn("🎲 Aralash (hamma bo'limdan)", `pt:p:${cid}:${base}:${n}:a`)],
        [btn("📚 Bo'lim tanlash", `pt:sp:${cid}:${base}:${n}:0`)],
        [btn("🔙 Orqaga", `pt:b:${cid}:${base}`)],
      ],
    },
  };
}

function sectionStep(p, base, n, page) {
  const cid = p.chat_id;
  const PB = PARTNER_BASES[base];
  const secs = pollSections(base);
  const pages = Math.max(1, Math.ceil(secs.length / SECTIONS_PER_PAGE));
  const pg = Math.max(0, Math.min(pages - 1, page));
  const slice = secs.slice(pg * SECTIONS_PER_PAGE, (pg + 1) * SECTIONS_PER_PAGE);
  const rows = slice.map((s, i) => [btn(`${s.name} (${s.n})`.slice(0, 58), `pt:p:${cid}:${base}:${n}:${pg * SECTIONS_PER_PAGE + i}`)]);
  const nav = [];
  if (pg > 0) nav.push(btn("⬅️", `pt:sp:${cid}:${base}:${n}:${pg - 1}`));
  nav.push(btn(`${pg + 1}/${pages}`, "pt:noop"));
  if (pg + 1 < pages) nav.push(btn("➡️", `pt:sp:${cid}:${base}:${n}:${pg + 1}`));
  rows.push(nav);
  rows.push([btn("🔙 Orqaga", `pt:n:${cid}:${base}:${n}`)]);
  return {
    text: card(`${PB.emoji} ${PB.label} · ${n} savol`, "3/4 · Bo'limni tanlang", `Bo'limlar: <b>${secs.length}</b> ta (qavs ichida — savollar soni).`),
    kb: { inline_keyboard: rows },
  };
}

function perStep(p, base, n, sec) {
  const cid = p.chat_id;
  const PB = PARTNER_BASES[base];
  const rows = [PER_CHOICES.map(s => btn(`${s === DEFAULT_PER ? "✅ " : ""}${s} s`, `pt:o:${cid}:${base}:${n}:${sec}:${s}`))];
  rows.push([btn("🔙 Orqaga", `pt:n:${cid}:${base}:${n}`)]);
  return {
    text: card(`${PB.emoji} ${PB.label} · ${n} savol`, "4/4 · Har savolga vaqt", "Har bir savol shuncha soniya ochiq turadi, so'ng keyingisi chiqadi."),
    kb: { inline_keyboard: rows },
  };
}

function sectionName(base, sec) {
  if (sec === "a" || sec === undefined || sec === null) return null;
  const s = pollSections(base)[Number(sec)];
  return s ? s.name : undefined; // undefined = noto'g'ri indeks
}

function confirmStep(p, base, n, sec, per) {
  const cid = p.chat_id;
  const PB = PARTNER_BASES[base];
  const name = sectionName(base, sec);
  const pool = name ? (pollSections(base).find(s => s.name === name)?.n || 0) : baseSize(base);
  const real = Math.min(n, pool);
  const mins = Math.max(1, Math.round((real * (per + 2) + 4) / 60));
  return {
    text: card(
      "📋 Tasdiqlang",
      `${icon(p)} ${esc(p.title || "")}`,
      `Baza: <b>${PB.emoji} ${PB.label}</b>\n` +
      `Bo'lim: <b>${name ? esc(name) : "aralash"}</b>\n` +
      `Savollar: <b>${real}</b>${real < n ? ` <i>(so'ralgan ${n} ta, mavjud ${pool} ta)</i>` : ""}\n` +
      `Har savolga: <b>${per} soniya</b> · taxminan <b>${mins} daqiqa</b>\n\n` +
      "<i>«Yuborish» bosilgach, test chatga darhol boshlanadi va oxirida natija bot hamda kanal havolalari bilan e'lon qilinadi.</i>"
    ),
    kb: { inline_keyboard: [[btn("🚀 Yuborish", `pt:ok:${cid}:${base}:${n}:${sec}:${per}`)], [btn("🔄 Qayta sozlash", `pt:t:${cid}`), btn("🔙 Orqaga", `pt:c:${cid}`)]] },
  };
}

// ---------- ishga tushirish ----------
/**
 * Tayyorlangan testni kanal/guruhga yuboradi.
 * @returns {{ok:boolean, text:string}} text — egasiga ko'rsatiladigan xabar (HTML)
 */
export async function launchPartnerTest(ctx, partner, uid, { base, count, sec = "a", per = DEFAULT_PER }) {
  const PB = PARTNER_BASES[base];
  if (!PB) return { ok: false, text: "❌ Noto'g'ri baza." };
  const cid = partner.chat_id;
  per = PER_CHOICES.includes(Number(per)) ? Number(per) : DEFAULT_PER;
  count = Math.max(1, Math.min(MAX_QUESTIONS, Math.floor(Number(count) || 10)));

  if (!await checkUserAdmin(ctx, cid, uid, partner.kind)) return { ok: false, text: "❌ Siz bu chatning administratori emassiz." };
  const bot = await checkBot(ctx, cid, partner.kind);
  if (!bot.ok) return { ok: false, text: `❌ ${esc(bot.reason)}` };

  const name = sectionName(base, sec);
  if (name === undefined) return { ok: false, text: "❌ Bo'lim topilmadi. Qaytadan tanlang." };

  const st = await runnerCall(ctx, cid, "/status");
  if (st.active) return { ok: false, text: `⏳ Bu chatda hozir test davom etmoqda (${st.idx}/${st.total}). Tugashini kuting yoki to'xtating.` };

  const qs = await pickPartnerQuestions(ctx.db, cid, base, count, name);
  if (!qs.length) return { ok: false, text: "❌ Tanlangan baza/bo'limda yuborishga yaroqli savol topilmadi." };

  const today = tashkentDate();
  if (!await ctx.db.partnerClaimTest(cid, today, MAX_TESTS_PER_DAY)) {
    return { ok: false, text: `❌ Bugungi limit tugadi: bir chatga kuniga ${MAX_TESTS_PER_DAY} tagacha test yuboriladi. Ertaga davom eting.` };
  }

  const label = (PB.label + (name ? ` · ${name}` : "")).slice(0, 80);
  const jobId = await ctx.db.partnerTestAdd(cid, uid, base, label, qs.length, per);
  let tid = 0;
  try { tid = await ctx.db.addChannelTest(`${label} (${partner.title || "chat"})`, qs, per); } catch {}

  const res = await runnerCall(ctx, cid, "/start", {
    session: { id: jobId, chat_id: cid, kind: partner.kind, label, title: label, qs, per, owner: uid, tid },
  });
  if (!res.ok) {
    try { await ctx.db.partnerTestStatus(jobId, "error"); } catch {}
    try { await ctx.db.partnerRefundTest(cid, today); } catch {}
    if (res.fatal) { try { await ctx.db.partnerDeactivate(cid); } catch {} }
    return { ok: false, text: `❌ ${esc(res.msg || "Testni boshlab bo'lmadi.")}` };
  }
  const mins = Math.max(1, Math.round((res.seconds || 0) / 60));
  return {
    ok: true,
    count: qs.length,
    text: `✅ <b>Test yuborilmoqda!</b>\n${PB.emoji} ${esc(label)}\n📝 ${qs.length} savol · ⏱ ${per} soniya · taxminan ${mins} daqiqa\n\nTugagach natija chatga bot va kanal havolalari bilan chiqadi.`,
  };
}

// ---------- reyting ----------
export async function ratingText(ctx, p, month = tashkentMonth()) {
  const rows = await ctx.db.partnerMonthBoard(p.chat_id, month, 10);
  const lines = rows.map((r, i) => `${i < 3 ? MEDALS[i] : `${i + 1}.`} <b>${esc(r.name || "Ishtirokchi")}</b> — ${Number(r.correct)} to'g'ri (${Number(r.answered)} javobdan)`);
  return card(
    `🏆 ${monthLabel(month)} reytingi`,
    esc(p.title || ""),
    (lines.length ? lines.join("\n") : "<i>Hali natijalar yo'q. Kunlik savol va testlarda qatnashing!</i>") +
    "\n\n<i>Reyting har oy 0 dan boshlanadi.</i>",
    linksFooter(ctx.cfg)
  );
}

// ---------- callbacklar (faqat shaxsiy chat) ----------
export async function handlePartnerCallback(ctx, cq, data) {
  const uid = cq.from.id;
  const chatId = cq.message.chat.id;
  const mid = cq.message.message_id;
  const parts = data.split(":");
  const sub = parts[1];
  const cid = parts[2];

  if (sub === "noop") return true;
  if (sub === "menu") { await ctx.db.clearState(uid); await openPartnerMenu(ctx, chatId, uid, mid); return true; }
  if (sub === "help") {
    await ctx.tg.editHtml(chatId, mid, HELP_TEXT, { inline_keyboard: [[btn("🔗 Qo'lda ulash", "pt:conn")], [btn("🔙 Orqaga", "pt:menu")]] });
    return true;
  }
  if (sub === "conn") {
    await ctx.db.setState(uid, "await_pt_connect", {});
    await ctx.tg.editHtml(
      chatId, mid,
      card("🔗 Qo'lda ulash", "Kanal yoki guruhni yuboring",
        "Quyidagilardan birini yuboring:\n• kanal/guruh <code>@username</code>\n• yoki shu kanaldan biror xabarni <b>forward</b> qiling (yopiq kanal uchun)\n\n<i>Bot u yerda administrator, siz ham administrator bo'lishingiz kerak.</i>"),
      { inline_keyboard: [[btn("❌ Bekor qilish", "pt:menu")]] }
    );
    return true;
  }

  const p = await authPartner(ctx, uid, cid);
  if (!p) {
    await ctx.tg.answerCallback(cq.id, "Bu kanal/guruh topilmadi yoki sizniki emas.", true);
    return true;
  }

  if (sub === "c") { await showPanel(ctx, chatId, mid, p); return true; }

  if (sub === "d") {
    await ctx.db.partnerSetDaily(cid, !p.daily);
    await showPanel(ctx, chatId, mid, await ctx.db.partnerGet(cid));
    return true;
  }

  if (sub === "r") {
    if (p.kind === "channel") return true;
    await ctx.tg.editHtml(chatId, mid, await ratingText(ctx, p), {
      inline_keyboard: [[btn("📣 Guruhga yuborish", `pt:rp:${cid}`)], [btn("🔙 Orqaga", `pt:c:${cid}`)]],
    });
    return true;
  }
  if (sub === "rp") {
    if (p.kind === "channel") return true;
    try {
      await ctx.tg.sendHtml(cid, await ratingText(ctx, p), linksKb(ctx.cfg));
      await ctx.tg.answerCallback(cq.id, "Reyting guruhga yuborildi ✅", true);
    } catch (e) {
      await ctx.tg.answerCallback(cq.id, friendlyError(e).slice(0, 190), true);
    }
    return true;
  }

  if (sub === "stop") {
    const st = await runnerCall(ctx, cid, "/status");
    if (!st.active) { await ctx.tg.answerCallback(cq.id, "Hozir davom etayotgan test yo'q.", true); return true; }
    await runnerCall(ctx, cid, "/stop", {});
    await ctx.tg.answerCallback(cq.id, "Test to'xtatildi ✅", true);
    return true;
  }

  if (sub === "x") {
    await ctx.tg.editHtml(chatId, mid,
      card("🔌 Uzish", esc(p.title || ""), "Kanal/guruh botdan uziladi: kunlik savol va testlar to'xtaydi. Qayta ulash mumkin. Davom etasizmi?"),
      { inline_keyboard: [[btn("🔌 Ha, uzish", `pt:xy:${cid}`), btn("↩️ Yo'q", `pt:c:${cid}`)]] });
    return true;
  }
  if (sub === "xy") {
    await ctx.db.partnerDeactivate(cid);
    await ctx.tg.editHtml(chatId, mid, "🔌 Uzildi. Qayta ulash uchun: «📣 Kanal va guruhim» → «Ulash».", panelBackKb());
    return true;
  }

  // ---- test tayyorlash ----
  if (sub === "t") { const v = baseStep(p); await ctx.tg.editHtml(chatId, mid, v.text, v.kb); return true; }

  const base = parts[3];
  if (!PARTNER_BASES[base]) return true;

  if (sub === "b") { const v = countStep(p, base); await ctx.tg.editHtml(chatId, mid, v.text, v.kb); return true; }
  if (sub === "nn") {
    await ctx.db.setState(uid, "await_pt_count", { cid, base });
    await ctx.tg.editHtml(chatId, mid,
      card("✏️ Savollar soni", `${PARTNER_BASES[base].emoji} ${PARTNER_BASES[base].label}`, `1 dan ${MAX_QUESTIONS} gacha son yuboring. Masalan: <code>25</code>`),
      { inline_keyboard: [[btn("🔙 Orqaga", `pt:b:${cid}:${base}`)]] });
    return true;
  }

  const n = Math.max(1, Math.min(MAX_QUESTIONS, Number(parts[4]) || 10));
  if (sub === "n") { const v = modeStep(p, base, n); await ctx.tg.editHtml(chatId, mid, v.text, v.kb); return true; }
  if (sub === "sp") { const v = sectionStep(p, base, n, Number(parts[5]) || 0); await ctx.tg.editHtml(chatId, mid, v.text, v.kb); return true; }

  const sec = parts[5] === undefined ? "a" : parts[5];
  if (sub === "p") {
    if (sectionName(base, sec) === undefined) { await ctx.tg.answerCallback(cq.id, "Bo'lim topilmadi.", true); return true; }
    const v = perStep(p, base, n, sec); await ctx.tg.editHtml(chatId, mid, v.text, v.kb); return true;
  }

  const per = PER_CHOICES.includes(Number(parts[6])) ? Number(parts[6]) : DEFAULT_PER;
  if (sub === "o") { const v = confirmStep(p, base, n, sec, per); await ctx.tg.editHtml(chatId, mid, v.text, v.kb); return true; }
  if (sub === "ok") {
    await ctx.tg.editHtml(chatId, mid, "⏳ Test tayyorlanmoqda...");
    const r = await launchPartnerTest(ctx, p, uid, { base, count: n, sec, per });
    await ctx.tg.editHtml(chatId, mid, r.text, { inline_keyboard: [[btn("📝 Yana test", `pt:t:${cid}`)], [btn("🔙 Panel", `pt:c:${cid}`)]] });
    return true;
  }
  return true;
}

// ---------- shaxsiy chatdagi matnli holatlar ----------
export async function handlePartnerState(ctx, chatId, uid, st, text, msg) {
  if (st.action === "await_pt_connect") {
    const ref = parseChatRef(msg, text);
    if (!ref) {
      await ctx.tg.sendHtml(chatId, "⚠️ Kanal/guruh <code>@username</code> sini yoki kanaldan forward qilingan xabarni yuboring.", { inline_keyboard: [[btn("❌ Bekor qilish", "pt:menu")]] });
      return true;
    }
    const r = await connectChat(ctx, uid, ref);
    if (!r.ok) { await ctx.tg.sendHtml(chatId, r.text, { inline_keyboard: [[btn("🔙 Orqaga", "pt:menu")]] }); return true; }
    await ctx.db.clearState(uid);
    await ctx.tg.sendHtml(chatId, r.text, { inline_keyboard: [[btn("📝 Test tayyorlash", `pt:t:${r.chatId}`)], [btn("⚙️ Panel", `pt:c:${r.chatId}`)]] });
    return true;
  }
  if (st.action === "await_pt_count") {
    const n = Number(String(text || "").trim());
    if (!Number.isInteger(n) || n < 1 || n > MAX_QUESTIONS) {
      await ctx.tg.sendHtml(chatId, `⚠️ 1 dan ${MAX_QUESTIONS} gacha butun son yuboring.`);
      return true;
    }
    const p = await authPartner(ctx, uid, st.data.cid);
    await ctx.db.clearState(uid);
    if (!p || !PARTNER_BASES[st.data.base]) { await ctx.tg.sendHtml(chatId, "❌ Kanal/guruh topilmadi."); return true; }
    const v = modeStep(p, st.data.base, n);
    await ctx.tg.sendHtml(chatId, v.text, v.kb);
    return true;
  }
  return false;
}

// ---------- guruh buyruqlari ----------
const BASE_ALIASES = {
  bmb: "bmb", bmba: "bmb", bmb30: "bmb",
  attest: "attest", attestatsiya: "attest", attestat: "attest",
  milliy: "milliy", sertifikat: "milliy", ms: "milliy",
};

const GROUP_HELP = card(
  "📝 Guruhga test yuborish",
  "Faqat guruh administratorlari",
  "<code>/test bmb 20</code> — BMB bazasidan 20 ta savol\n" +
  "<code>/test attest 30 45</code> — Attestatsiya, 30 savol, har biriga 45 soniya\n" +
  "<code>/test milliy 10</code> — Milliy sertifikat, 10 savol\n\n" +
  `Savollar soni: 1–${MAX_QUESTIONS}, vaqt: ${PER_CHOICES.join(" / ")} soniya (standart ${DEFAULT_PER}).\n` +
  "Bo'lim tanlash va boshqa sozlamalar: botda <b>📣 Kanal va guruhim</b>.\n\n" +
  "<code>/kunlik</code> — kunlik savolni yoqish/o'chirish\n<code>/reyting</code> — guruhning oylik reytingi"
);

/** Guruhdagi buyruq shu modulga tegishlimi va bajarildimi. */
export async function handlePartnerGroupCommand(ctx, msg) {
  const txt = msg.text || "";
  const m = txt.match(/^\/(ulash|reyting|top|kunlik|test|testlar)(?:@(\w+))?(?:\s+(.*))?$/i);
  if (!m) return false;
  if (m[2] && m[2].toLowerCase() !== String(ctx.cfg.BOT_USERNAME).toLowerCase()) return false;
  const cmd = m[1].toLowerCase();
  const args = (m[3] || "").trim().split(/\s+/).filter(Boolean);
  const chat = msg.chat;
  const kind = "group";
  const uid = msg.from?.id;
  const reply = (html, kb = null) => ctx.tg.sendHtml(chat.id, html, kb);
  const partner = await ctx.db.partnerGet(chat.id);

  if (cmd === "reyting" || cmd === "top") {
    if (!partner || !partner.active) {
      await reply("ℹ️ Reyting yuritish uchun guruh administratori avval <code>/ulash</code> yuborsin.");
      return true;
    }
    await reply(await ratingText(ctx, partner), linksKb(ctx.cfg));
    return true;
  }

  // Quyidagilar faqat administrator uchun
  if (!uid || msg.from.is_bot || uid === ANON_ADMIN_ID || msg.sender_chat) {
    await reply("ℹ️ Anonim administrator rejimida buyruqni aniqlab bo'lmaydi. Rejimni o'chiring yoki botda <b>📣 Kanal va guruhim</b> orqali boshqaring.");
    return true;
  }
  if (!await checkUserAdmin(ctx, chat.id, uid, kind)) {
    await reply("🔒 Bu buyruq faqat guruh administratorlari uchun.");
    return true;
  }

  if (cmd === "ulash") {
    const bot = await checkBot(ctx, chat.id, kind);
    if (!bot.ok) { await reply(`❌ ${esc(bot.reason)}`); return true; }
    const r = await ctx.db.partnerUpsert({ chat_id: String(chat.id), kind, title: chat.title || "", username: chat.username || "", owner_id: uid }, true);
    await reply(
      card("✅ Guruh ulandi", esc(chat.title || ""),
        `Egasi: <b>${esc(ctx.displayName(msg.from))}</b>\n\n` +
        "• Kunlik savol har kuni ertalab shu yerga keladi\n" +
        "• Test yuborish: <code>/test bmb 20</code>\n" +
        "• Reyting: <code>/reyting</code>\n" +
        "• Bo'lim bo'yicha test: botda <b>📣 Kanal va guruhim</b>" +
        (r.created ? "" : "\n\n<i>(Guruh qayta ulandi.)</i>")),
      { inline_keyboard: [[{ text: "📣 Botda boshqarish", url: botUrl(ctx.cfg, "partner") }]] }
    );
    return true;
  }

  // /kunlik, /test uchun guruh ulangan bo'lishi kerak: administrator yuborgan bo'lsa, o'zi ulanadi
  let p = partner;
  if (!p || !p.active) {
    const bot = await checkBot(ctx, chat.id, kind);
    if (!bot.ok) { await reply(`❌ ${esc(bot.reason)}`); return true; }
    await ctx.db.partnerUpsert({ chat_id: String(chat.id), kind, title: chat.title || "", username: chat.username || "", owner_id: uid }, true);
    p = await ctx.db.partnerGet(chat.id);
  }

  if (cmd === "kunlik") {
    const on = !p.daily;
    await ctx.db.partnerSetDaily(chat.id, on);
    await reply(on ? "📅 Kunlik savol <b>yoqildi</b> — har kuni ertalab keladi." : "📅 Kunlik savol <b>o'chirildi</b>.");
    return true;
  }

  // /test <baza> [son] [soniya]
  if (!args.length) { await reply(GROUP_HELP); return true; }
  const base = BASE_ALIASES[String(args[0]).toLowerCase()];
  if (!base) { await reply(GROUP_HELP); return true; }
  const count = args[1] === undefined ? 10 : Number(args[1]);
  if (!Number.isInteger(count) || count < 1 || count > MAX_QUESTIONS) {
    await reply(`⚠️ Savollar soni 1 dan ${MAX_QUESTIONS} gacha bo'lsin. Namuna: <code>/test ${args[0]} 20</code>`);
    return true;
  }
  const per = args[2] === undefined ? DEFAULT_PER : Number(args[2]);
  if (!PER_CHOICES.includes(per)) {
    await reply(`⚠️ Vaqt faqat shulardan biri bo'lsin: ${PER_CHOICES.join(", ")} (soniya).`);
    return true;
  }
  const r = await launchPartnerTest(ctx, p, uid, { base, count, sec: "a", per });
  if (!r.ok) await reply(r.text);
  return true;
}

// ---------- bot kanal/guruhga qo'shildi yoki chiqarildi ----------
export async function onPartnerMemberUpdate(ctx, ev) {
  const chat = ev.chat;
  const cid = String(chat.id);
  const status = ev.new_chat_member?.status;
  const kind = kindOf(chat.type);
  if (isMainChannel(ctx, chat)) return; // asosiy kanal jadvaliga tegmaymiz

  if (status === "left" || status === "kicked") {
    const cur = await ctx.db.partnerGet(cid);
    if (cur && cur.active) {
      await ctx.db.partnerDeactivate(cid);
      try { await ctx.tg.sendHtml(cur.owner_id, `🔌 Bot <b>${esc(cur.title || cid)}</b> dan chiqarildi, shuning uchun uzildi. Qayta qo'shsangiz, avtomatik ulanadi.`); } catch {}
    }
    return;
  }
  if (!["administrator", "member"].includes(status)) return;
  if (kind === "channel" && status !== "administrator") return;

  const adder = ev.from?.id;
  if (!adder || ev.from.is_bot || !await checkUserAdmin(ctx, cid, adder, kind)) return; // egasi guruhda /ulash yuboradi
  const r = await ctx.db.partnerUpsert({ chat_id: cid, kind, title: chat.title || "", username: chat.username || "", owner_id: adder }, false);
  if (!r.created && !r.reactivated) return;
  const p = await ctx.db.partnerGet(cid);
  const hint = kind === "channel" || status === "administrator" ? "" : "\n\n<i>Maslahat: botni administrator qilsangiz, hamma xabar va buyruqlar ishonchli ishlaydi.</i>";
  try {
    await ctx.tg.sendHtml(
      adder,
      card(`${icon(p)} ${esc(p.title)} ulandi!`, "Endi testlar sizning chatingizda",
        "📅 Kunlik savol har kuni ertalab avtomatik chiqadi.\n📝 BMB, Attestatsiya va Milliy sertifikat bazalaridan istalgancha test yuborishingiz mumkin." + hint),
      { inline_keyboard: [[btn("📝 Test tayyorlash", `pt:t:${cid}`)], [btn("⚙️ Panel", `pt:c:${cid}`)]] }
    );
  } catch {}
}

// ---------- guruh poll javoblari ----------
export async function handlePartnerPollAnswer(ctx, pa) {
  const pp = await ctx.db.partnerPoll(pa.poll_id);
  if (!pp) return false;
  if (!pa.user || !pa.option_ids?.length) return true; // javob qaytarib olingan yoki anonim
  const ok = Number(pa.option_ids[0]) === Number(pp.correct);
  await ctx.db.partnerAnswer(pa.poll_id, pa.user.id, ctx.displayName(pa.user), ok, Date.now() - Number(pp.sent_ms || Date.now()));
  return true;
}

// ---------- cron: kunlik savol ----------
export async function postPartnerDaily(ctx, today, limit = 6) {
  const q = dailyQuestion(today);
  if (!q) return 0;
  const due = await ctx.db.partnerDailyDue(today, limit);
  let sent = 0;
  for (const p of due) {
    if (!await ctx.db.partnerClaimDaily(p.chat_id, today)) continue;
    const pp = pollPayload(q, { prefix: "📅 Kun savoli: " });
    const extra = { ...pp.extra, is_anonymous: p.kind === "channel" };
    const markup = { inline_keyboard: [[{ text: "🎯 Botda ko'proq test ishlang", url: botUrl(ctx.cfg, "daily") }]] };
    try {
      let msg;
      try { msg = await ctx.tg.sendPoll(p.chat_id, pp.question, pp.options, { ...extra, reply_markup: markup }); }
      catch (e) {
        if (/not enough rights|forbidden|kicked|chat not found/i.test(String(e?.message)) || e?.code === 403) throw e;
        msg = await ctx.tg.sendPoll(p.chat_id, pp.question, pp.options, extra);
      }
      if (p.kind !== "channel" && msg?.poll?.id) {
        await ctx.db.partnerPollAdd(msg.poll.id, p.chat_id, 0, pp.extra.correct_option_id, today, Date.now());
      }
      sent++;
    } catch (e) {
      const m = String(e?.message || "").toLowerCase();
      const fatal = e?.code === 403 || /kicked|chat not found|not enough rights|need administrator|have no rights|chat_write_forbidden|not a member/.test(m);
      if (fatal) {
        await ctx.db.partnerDeactivate(p.chat_id).catch(() => {});
        try { await ctx.tg.sendHtml(p.owner_id, `⚠️ <b>${esc(p.title || p.chat_id)}</b> ga kunlik savol yuborib bo'lmadi: ${esc(friendlyError(e))}\nChat vaqtincha uzildi — muammoni tuzatib, qayta ulang.`); } catch {}
      } else {
        const fails = await ctx.db.kvIncr(`ptdaily:fail:${p.chat_id}:${today}`, 1).catch(() => 99);
        if (Number(fails) < 3) await ctx.db.partnerUnclaimDaily(p.chat_id, today).catch(() => {});
        await logErr(ctx, "partner daily", e);
      }
    }
  }
  return sent;
}
