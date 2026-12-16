// PartnerRunner — Durable Object (har bir kanal/guruh uchun bittadan).
// Hamkor kanal/guruhga tayyorlangan testni quiz-pollar ketma-ketligi bilan yuboradi (alarm bilan, aniq vaqtda)
// va oxirida natijani bot hamda kanal havolalari bilan e'lon qiladi.
//   kanal  — anonim quiz-poll (Telegram kanalda boshqasiga ruxsat bermaydi), to'g'ri javob har savolda ko'rinadi;
//   guruh  — anonim bo'lmagan quiz-poll: javoblar hisoblanadi, oxirida TOP-10 jadval chiqadi.
import { TelegramClient } from "./telegram.js";
import { Database } from "./db.js";
import { getConfig, tashkentDate } from "./config.js";
import { esc, card } from "./textfmt.js";
import { pollPayload } from "./channel.js";
import { linksFooter, linksKb, botUrl } from "./partner_links.js";

const GAP_SEC = 2;          // poll yopilgach, keyingisi chiqquncha pauza
const START_DELAY_SEC = 4;  // kirish xabaridan birinchi savolgacha
const MAX_FAILS = 3;
const MEDALS = ["🥇", "🥈", "🥉"];

/** Telegram xatosini egasiga tushunarli qilib beradi. */
export function friendlyError(e) {
  const m = String(e?.message || e || "").toLowerCase();
  if (/not enough rights|need administrator|can't post|have no rights|chat_write_forbidden|not allowed/.test(m)) {
    return "Botda xabar/so'rov yuborish huquqi yo'q. Botni administrator qiling (xabar yuborish huquqi bilan).";
  }
  if (/kicked|forbidden|blocked|not a member|chat not found|deactivated/.test(m) || e?.code === 403) {
    return "Bot bu kanal/guruhdan chiqarilgan yoki unga kira olmaydi. Botni qayta qo'shib, administrator qiling.";
  }
  return `Telegram xatosi: ${String(e?.message || e).slice(0, 160)}`;
}

function isFatal(e) {
  const m = String(e?.message || e || "").toLowerCase();
  return e?.code === 403 || /kicked|chat not found|not enough rights|need administrator|have no rights|chat_write_forbidden|not a member/.test(m);
}

export class PartnerRunner {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.cfg = getConfig(env);
    this.tg = new TelegramClient(this.cfg.TELEGRAM_TOKEN);
    this.db = new Database(env.DB);
  }

  async getSession() { return (await this.state.storage.get("session")) || null; }
  async saveSession(s) { await this.state.storage.put("session", s); }
  async clearSession() {
    await this.state.storage.delete("session");
    await this.state.storage.deleteAlarm();
  }
  async setAlarmAfter(sec) { await this.state.storage.setAlarm(Date.now() + Math.max(1, sec) * 1000); }

  /** Test uchun taxminiy umumiy davomiylik (sekund). */
  static duration(s) { return s.qs.length * (s.per + GAP_SEC) + START_DELAY_SEC; }

  async fetch(request) {
    const url = new URL(request.url);
    const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};

    if (url.pathname === "/status") {
      const s = await this.getSession();
      if (!s) return Response.json({ active: false });
      if (Date.now() / 1000 - s.started > PartnerRunner.duration(s) + 600) {
        await this.clearSession(); // alarm yo'qolgan bo'lsa ham chat qotib qolmasin
        return Response.json({ active: false });
      }
      return Response.json({ active: true, idx: s.idx + 1, total: s.qs.length, label: s.label, job_id: s.id });
    }

    if (url.pathname === "/start") {
      const s = body.session;
      if (!s || !Array.isArray(s.qs) || !s.qs.length) return Response.json({ ok: false, msg: "Savollar topilmadi." });
      const cur = await this.getSession();
      if (cur && Date.now() / 1000 - cur.started <= PartnerRunner.duration(cur) + 600) {
        return Response.json({ ok: false, busy: true, msg: "Bu kanal/guruhda hozir boshqa test davom etmoqda." });
      }
      s.idx = -1;
      s.fails = 0;
      s.phase = "running";
      s.started = Math.floor(Date.now() / 1000);
      try {
        await this.tg.sendHtml(s.chat_id, this.introText(s));
      } catch (e) {
        return Response.json({ ok: false, msg: friendlyError(e), fatal: isFatal(e) });
      }
      await this.saveSession(s);
      await this.setAlarmAfter(START_DELAY_SEC);
      return Response.json({ ok: true, seconds: PartnerRunner.duration(s) });
    }

    if (url.pathname === "/stop") {
      const s = await this.getSession();
      if (!s) return Response.json({ ok: false, msg: "Faol test yo'q." });
      await this.finish(s, true);
      return Response.json({ ok: true });
    }

    return new Response("Not found", { status: 404 });
  }

  introText(s) {
    const mins = Math.max(1, Math.round(PartnerRunner.duration(s) / 60));
    const how = s.kind === "channel"
      ? "Savollar birin-ketin keladi. Variantni belgilang — to'g'ri javob darhol ko'rinadi."
      : "Savollar birin-ketin keladi. Har kim javob beradi, oxirida natijalar jadvali chiqadi. Tezroq va to'g'ri javob — yuqori o'rin!";
    return card(
      `📝 ${esc(s.label)} boshlanmoqda`,
      `${s.qs.length} savol · har biriga ${s.per} soniya · taxminan ${mins} daqiqa`,
      how
    );
  }

  async alarm() {
    const s = await this.getSession();
    if (!s || s.phase !== "running") return;
    if (s.idx >= 0 && s.idx + 1 >= s.qs.length) {
      await this.finish(s, false);
      return;
    }
    await this.sendNext(s);
  }

  async sendNext(s) {
    const i = s.idx + 1;
    const q = s.qs[i];
    const p = pollPayload(q, { prefix: `[${i + 1}/${s.qs.length}] `, openPeriod: s.per, shuffle: true });
    const extra = { ...p.extra, is_anonymous: s.kind === "channel" };
    let msg;
    try {
      msg = await this.tg.sendPoll(s.chat_id, p.question, p.options, extra);
    } catch (e) {
      s.fails = (s.fails || 0) + 1;
      if (isFatal(e) || s.fails >= MAX_FAILS) {
        await this.abort(s, friendlyError(e), isFatal(e) && e?.code === 403);
        return;
      }
      await this.saveSession(s);
      await this.setAlarmAfter(8);
      return;
    }
    s.idx = i;
    s.fails = 0;
    if (s.kind !== "channel" && msg?.poll?.id) {
      try { await this.db.partnerPollAdd(msg.poll.id, s.chat_id, s.id, p.extra.correct_option_id, tashkentDate(), Date.now()); } catch {}
    }
    await this.saveSession(s);
    await this.setAlarmAfter(s.per + GAP_SEC);
  }

  /** Xato tufayli to'xtatish: egasiga xabar beradi. */
  async abort(s, reason, gone) {
    await this.clearSession();
    try { await this.db.partnerTestStatus(s.id, "error"); } catch {}
    if (gone) { try { await this.db.partnerDeactivate(s.chat_id); } catch {} }
    if (s.owner) {
      try {
        await this.tg.sendHtml(
          s.owner,
          `❌ <b>«${esc(s.title || s.label)}» testi to'xtatildi</b> (${s.idx + 1}/${s.qs.length}-savoldan keyin).\n${esc(reason)}`
        );
      } catch {}
    }
  }

  async finish(s, stopped) {
    await this.clearSession();
    try { await this.db.partnerTestStatus(s.id, stopped ? "stopped" : "done"); } catch {}
    const cfg = this.cfg;
    const sent = Math.max(0, s.idx + 1);
    const note = stopped ? `\n<i>Test muddatidan oldin to'xtatildi (${sent}/${s.qs.length} savol berildi).</i>` : "";
    const botTestRow = s.tid ? [[{ text: "📝 Shu testni botda ishlash", url: botUrl(cfg, `chtest_${s.tid}`) }]] : [];
    let text;
    if (s.kind === "channel") {
      text = card(
        "🏁 Test yakunlandi!",
        `${esc(s.label)} · ${sent} savol`,
        "Barcha savollarda to'g'ri javob ko'rsatilgan edi — o'zingizni tekshirib ko'ring.\n" +
        "📲 Natijangizni hisoblab, jadvalda o'rin olish uchun testni botda ishlang 👇" + note,
        linksFooter(cfg)
      );
    } else {
      const rows = await this.db.partnerJobBoard(s.id, 10).catch(() => []);
      const players = await this.db.partnerJobPlayers(s.id).catch(() => 0);
      const lines = rows.map((r, i) => {
        const m = i < 3 ? MEDALS[i] : `${i + 1}.`;
        return `${m} <b>${esc(r.name || "Ishtirokchi")}</b> — ${Number(r.correct)}/${sent} · ${(Number(r.ms) / 1000).toFixed(0)}s`;
      });
      text = card(
        "🏁 Test yakunlandi!",
        `${esc(s.label)} · ${sent} savol · ishtirokchilar: ${players}`,
        (lines.length ? lines.join("\n") : "<i>Hech kim javob bermadi.</i>") + note +
        "\n\n<i>Natijalar to'g'ri javoblar soni, teng bo'lsa — tezlik bo'yicha.</i>",
        linksFooter(cfg)
      );
    }
    try {
      await this.tg.sendHtml(s.chat_id, text, linksKb(cfg, botTestRow));
    } catch (e) {
      if (s.owner) {
        try { await this.tg.sendHtml(s.owner, `⚠️ Test tugadi, lekin natijani chatga yuborib bo'lmadi: ${esc(friendlyError(e))}`); } catch {}
      }
      return;
    }
    if (s.owner) {
      try {
        await this.tg.sendHtml(s.owner, `✅ <b>«${esc(s.title || s.label)}»</b> testi ${stopped ? "to'xtatildi" : "yakunlandi"}. Natija chatga yuborildi.`);
      } catch {}
    }
  }
}
