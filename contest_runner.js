// Har bir foydalanuvchi uchun alohida Durable Object: musobaqa savollarini ketma-ket beradi,
// har bir savolga 30 soniya (alarm bilan aniq), vaqt tugasa o'zi keyingisiga o'tadi.
import { TelegramClient } from "./telegram.js";
import { Database } from "./db.js";
import { getConfig } from "./config.js";
import { esc, card, bar } from "./textfmt.js";
import { questionKey } from "./bank.js";
import { btn } from "./keyboards.js";
import { rankSummary } from "./handlers/contest.js";
import {
  kindDef, contestScore, scoreText, attestCategory, contestXp,
} from "./contest.js";

const LETTER = ["A", "B", "C", "D", "E", "F"];
const GRACE_MS = 700;          // tarmoq kechikishi uchun kichik zaxira
const MAX_SILENT = 2;          // ketma-ket 2 savolga javob berilmasa test to'xtatiladi

export class ContestRunner {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.cfg = getConfig(env);
    this.tg = new TelegramClient(this.cfg.TELEGRAM_TOKEN);
    this.db = new Database(env.DB);
  }

  async getSession() { return (await this.state.storage.get("s")) || null; }
  async saveSession(s) { await this.state.storage.put("s", s); }
  async clearSession() {
    await this.state.storage.delete("s");
    await this.state.storage.deleteAlarm();
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};

    if (path === "/status") {
      const s = await this.getSession();
      return Response.json(s ? { active: true, kind: s.kind, day: s.day, idx: s.idx, total: s.questions.length } : { active: false });
    }

    if (path === "/start") {
      const old = await this.getSession();
      if (old && (old.finishing || Date.now() > old.deadline + 120000)) {
        await this.clearSession();   // qotib qolgan eski sessiya
      } else if (old) {
        return Response.json({ ok: false, active: true, kind: old.kind, msg: "Sizda davom etayotgan test bor." });
      }
      const def = kindDef(body.kind);
      const qs = Array.isArray(body.questions) ? body.questions : [];
      if (!def || !qs.length) return Response.json({ ok: false, msg: "Savollar topilmadi." });
      const s = {
        run: Math.random().toString(36).slice(2, 8),
        uid: Number(body.uid),
        chat: Number(body.chat),
        name: String(body.name || "").slice(0, 60),
        day: String(body.day),
        kind: def.kind,
        title: String(body.title || def.label),
        practice: Boolean(body.practice),
        per: def.per,
        questions: qs,
        idx: 0,
        log: [],
        started: Date.now() / 1000,
        q_started: 0,
        deadline: 0,
        msg: null,
        silent: 0,
        stopped_note: "",
        finishing: false,
      };
      await this.saveSession(s);
      await this.tg.sendHtml(
        s.chat,
        card(
          `${def.emoji} ${esc(def.label)} ${s.practice ? "(mashq) " : ""}boshlandi`,
          esc(s.title),
          `📝 Savollar: <b>${qs.length} ta</b>\n⏱ Har bir savolga: <b>${def.per} soniya</b>\n` +
          "⚠️ Vaqt tugasa, savol avtomatik o'tkazib yuboriladi.\n\n<i>Omad! Birinchi savol yuborilmoqda…</i>"
        )
      ).catch(() => {});
      await this.sendQuestion(s);
      return Response.json({ ok: true });
    }

    if (path === "/answer") {
      const s = await this.getSession();
      if (!s || s.run !== body.run || s.idx !== Number(body.idx)) return Response.json({ ok: false, msg: "Bu savol allaqachon yopilgan." });
      if (Date.now() > s.deadline + GRACE_MS) {
        // Alarm hali ishlamagan bo'lsa ham vaqt tugagan hisoblanadi
        await this.onTimeout(s);
        return Response.json({ ok: false, msg: "⌛ Vaqt tugadi!" });
      }
      await this.onAnswer(s, Number(body.opt));
      return Response.json({ ok: true });
    }

    if (path === "/stop") {
      const s = await this.getSession();
      if (!s || (body.run && s.run !== body.run)) return Response.json({ ok: false });
      s.stopped_note = "⏹ Test o'zingiz tomondan yakunlandi. Javob berilmagan savollar noto'g'ri hisoblandi.";
      if (s.idx < s.questions.length) await this.editQuestion(s, "⏹ <i>Test yakunlandi</i>");
      s.idx = s.questions.length;
      await this.finish(s);
      return Response.json({ ok: true });
    }

    return new Response("Not found", { status: 404 });
  }

  // ----- savol yuborish -----
  async sendQuestion(s) {
    const q = s.questions[s.idx];
    const total = s.questions.length;
    s.q_started = Date.now();
    s.deadline = s.q_started + s.per * 1000;
    const opts = q.options.map((o, i) => `<b>${LETTER[i]})</b> ${esc(o)}`).join("\n");
    const def = kindDef(s.kind);
    const text =
      `<b>Savol ${s.idx + 1}/${total}</b>  ${bar(s.idx, total, 8)}  ⏱ ${s.per} s\n` +
      `<i>${esc(def.label)}${q.bolim ? ` · ${esc(q.bolim)}` : ""}</i>\n\n${esc(q.question)}\n\n${opts}`;
    const row = q.options.map((_, i) => btn(LETTER[i], `ct:a:${s.run}:${s.idx}:${i}`));
    const markup = { inline_keyboard: [row, [btn("⏹ Yakunlash", `ct:x:${s.run}`)]] };
    try {
      const m = await this.tg.sendHtml(s.chat, text, markup);
      s.msg = m?.message_id || null;
    } catch (e) {
      if (e.code === 403) {           // foydalanuvchi botni to'xtatgan
        await this.clearSession();
        return;
      }
      console.error("contest sendQuestion:", e.message);
      s.msg = null;
    }
    await this.saveSession(s);
    await this.state.storage.setAlarm(s.deadline + 400);
  }

  async editQuestion(s, verdict) {
    if (!s.msg) return;
    const q = s.questions[s.idx];
    const expl = q.explanation ? `\n\n💡 <i>${esc(q.explanation)}</i>` : "";
    try {
      await this.tg.editHtml(
        s.chat, s.msg,
        `<b>Savol ${s.idx + 1}/${s.questions.length}</b> · <i>${esc(kindDef(s.kind).label)}</i>\n\n${esc(q.question)}\n\n${verdict}${expl}`
      );
    } catch {}
  }

  // ----- javob / vaqt tugashi -----
  async onAnswer(s, opt) {
    const q = s.questions[s.idx];
    const ok = opt === q.correct_option_id;
    const right = `<b>(${LETTER[q.correct_option_id]}) ${esc(q.options[q.correct_option_id])}</b>`;
    s.log[s.idx] = ok;
    s.silent = 0;
    const verdict = ok
      ? `✅ <b>To'g'ri!</b> (${LETTER[opt]}) ${esc(q.options[opt] || "")}`
      : `❌ <b>Xato.</b> Siz: (${LETTER[opt]}) ${esc(q.options[opt] || "?")}\n✔️ To'g'ri javob: ${right}`;
    await this.editQuestion(s, verdict);
    await this.advance(s);
  }

  async onTimeout(s) {
    const q = s.questions[s.idx];
    s.log[s.idx] = false;
    s.silent += 1;
    await this.editQuestion(
      s,
      `⌛ <b>Vaqt tugadi.</b>\n✔️ To'g'ri javob: <b>(${LETTER[q.correct_option_id]}) ${esc(q.options[q.correct_option_id])}</b>`
    );
    if (s.silent >= MAX_SILENT && s.idx + 1 < s.questions.length) {
      s.stopped_note = `⏸ Ketma-ket ${MAX_SILENT} ta savolga javob berilmadi — test to'xtatildi. Qolgan savollar noto'g'ri hisoblandi.`;
      s.idx = s.questions.length;
      await this.finish(s);
      return;
    }
    await this.advance(s);
  }

  async advance(s) {
    s.idx += 1;
    if (s.idx >= s.questions.length) {
      await this.finish(s);
      return;
    }
    await this.sendQuestion(s);
  }

  async alarm() {
    try {
      const s = await this.getSession();
      if (!s || s.finishing) return;
      if (Date.now() + 50 < s.deadline) {   // erta uyg'onish — qayta rejalashtiramiz
        await this.state.storage.setAlarm(s.deadline + 400);
        return;
      }
      await this.onTimeout(s);
    } catch (e) {
      console.error("contest alarm:", e.message);   // xato alarmni qayta-qayta ishga tushirmasin
    }
  }

  // ----- yakun -----
  async finish(s) {
    if (s.finishing) return;
    s.finishing = true;
    await this.saveSession(s);

    const total = s.questions.length;
    const log = Array.from({ length: total }, (_, i) => Boolean(s.log[i]));
    const correct = log.filter(Boolean).length;
    const duration = Math.round((Date.now() / 1000 - s.started) * 10) / 10;
    const score = contestScore(s.kind, log, total);
    const def = kindDef(s.kind);
    const uid = s.uid;
    let lines = "";
    let isFirst = false;

    try {
      isFirst = s.practice ? true : await this.db.saveContestResult(s.day, s.kind, uid, s.name, correct, total, score, duration);
      if (isFirst) {
        await this.db.recordResult(uid, s.name, `${s.practice ? "practice" : "contest"}_${s.kind}`, s.title, correct, total, duration);
        // Mashq rejimida XP kamroq (reytingli musobaqadan yarmi)
        const xp = s.practice ? Math.floor(contestXp(correct, total) / 2) : contestXp(correct, total);
        const totalPts = await this.db.addPoints(uid, xp);
        lines += `✨ Qo'shilgan XP: <b>+${xp}</b> (Jami: <b>${totalPts}</b>)\n`;
        for (let i = 0; i < total; i++) {
          if (!log[i] && i < s.log.length) {
            try { await this.db.addMistake(uid, questionKey(s.questions[i]), s.questions[i]); } catch {}
          }
        }
        const st = await this.db.userStats(uid);
        if (st.tests >= 1) await this.db.awardBadge(uid, "first_test");
        if (correct === total && total >= 5) await this.db.awardBadge(uid, "perfect");
        if (st.total >= 100) await this.db.awardBadge(uid, "marathon");
      }
    } catch (e) {
      console.error("contest finish db:", e.message);
    }

    await this.clearSession();

    let extra = "";
    if (s.kind === "bmb") {
      const blocks = [0, 1, 2].map(b => log.slice(b * 10, b * 10 + 10).filter(Boolean).length);
      extra = `\n   • 1–10-savollar (1.1): ${blocks[0]}/10\n   • 11–20-savollar (2.1): ${blocks[1]}/10\n   • 21–30-savollar (3.1): ${blocks[2]}/10`;
    } else if (s.kind === "attest") {
      extra = `\n   • Natija: ${attestCategory(score)}`;
    }

    let rankLines = "";
    try {
      rankLines = s.practice ? "<i>⏱ Mashq rejimi: natija reytingga yozilmadi.</i>" : await rankSummary(this.db, s.day, s.kind, uid);
    } catch (e) {
      console.error("contest rank:", e.message);
    }

    const body =
      (s.stopped_note ? `${s.stopped_note}\n\n` : "") +
      `🎯 Ball: <b>${scoreText(s.kind, score, total)}</b>${extra}\n` +
      `✅ To'g'ri: <b>${correct}/${total}</b> (${Math.round((100 * correct) / Math.max(1, total))}%)\n` +
      `⏱ Vaqt: <b>${duration} soniya</b>\n` +
      lines +
      (rankLines ? `\n${rankLines}` : "") +
      (isFirst ? "" : "\n<i>Bu test bugun allaqachon reytingga yozilgan — ushbu urinish hisobga olinmadi.</i>");
    const shareText = `${def.emoji} «${def.label}»da ${correct}/${total} natija ko'rsatdim! Siz ham sinab ko'ring 👇`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(`https://t.me/${this.cfg.BOT_USERNAME}?start=ct_${def.slug || ""}`)}&text=${encodeURIComponent(shareText)}`;
    const resKb = s.practice
      ? [[btn("🔁 Yana mashq", "pr:menu")], [btn("🏆 Kunlik musobaqalar", "ct:hub")]]
      : [
        [btn(`🏆 ${def.label} reytingi`, `rating:c:${s.kind}:${s.day}`)],
        [btn("🗓 Oylik umumiy reyting", "rating:m")],
      ];
    if (!s.practice && def.slug) resKb.push([{ text: "📤 Natijani ulashish", url: shareUrl }]);

    try {
      await this.tg.sendHtml(
        s.chat,
        card(s.practice ? "🏁 Mashq yakunlandi" : "🏁 Musobaqa yakunlandi", esc(s.title), body),
        { inline_keyboard: resKb }
      );
    } catch (e) {
      console.error("contest result send:", e.message);
    }
  }
}
