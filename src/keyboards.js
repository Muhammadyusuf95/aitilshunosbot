import { MODES } from "./translit.js";
import { MILLIY_COUNTS } from "./milliy_bank.js";
import { ATTEST_COUNTS, attestCount } from "./attest_bank.js";

export const BTN_QUIZ = "🎯 Testlar";
export const BTN_CONTEST = "🏆 Musobaqa";
export const BTN_CERT = "🎓 Milliy sertifikat";
export const BTN_LESSONS = "📚 Online dars";
export const BTN_DAILY = "📅 Kun savoli";
export const BTN_MISTAKES = "🔁 Xatolar ustida";
export const BTN_RESEARCH = "📚 Ilmiy tadqiqot";
export const BTN_TRANSLIT = "🔤 Alifbo o'girish";
export const BTN_TOOLS = "🛠 Til vositalari";
export const BTN_RATING = "🥇 Reyting";
export const BTN_PROFILE = "👤 Profil va sinf";
export const BTN_ADMIN = "🛡 Admin panel";
export const BTN_PARTNER = "📣 Kanal va guruhim";

export const MENU_BUTTONS = new Set([
  BTN_QUIZ, BTN_CONTEST, BTN_CERT, BTN_LESSONS, BTN_DAILY, BTN_MISTAKES,
  BTN_RESEARCH, BTN_TRANSLIT, BTN_TOOLS, BTN_RATING, BTN_PROFILE, BTN_ADMIN, BTN_PARTNER,
]);

export const btn = (text, callback_data) => ({ text, callback_data });
export const urlBtn = (text, url) => ({ text, url });

export function mainMenu(isAdmin = false) {
  const rows = [
    [{ text: BTN_QUIZ }, { text: BTN_CONTEST }],
    [{ text: BTN_CERT }, { text: BTN_LESSONS }],
    [{ text: BTN_DAILY }, { text: BTN_MISTAKES }],
    [{ text: BTN_RESEARCH }, { text: BTN_TRANSLIT }],
    [{ text: BTN_TOOLS }, { text: BTN_RATING }],
    [{ text: BTN_PROFILE }, { text: BTN_PARTNER }],
  ];
  if (isAdmin) rows.push([{ text: BTN_ADMIN }]);
  return {
    keyboard: rows,
    resize_keyboard: true,
    input_field_placeholder: "Bo'limni tanlang yoki so'z yuboring...",
  };
}

export function subscribeKb(channelUrl) {
  return {
    inline_keyboard: [
      [urlBtn("📢 Kanalga a'zo bo'lish", channelUrl)],
      [btn("✅ Tekshirish", "check_sub")],
    ],
  };
}

export function quizMenu() {
  return {
    inline_keyboard: [
      [btn("🎲 10 talik tezkor test", "q_quick")],
      [btn("🏛 BMB 30 talik test", "q_bmb30"), btn("👩‍🏫 Attestatsiya (40)", "q_attest")],
      [btn("📚 Bo'lim bo'yicha", "q_sections"), btn("⏱ Imtihon (25 savol)", "q_exam")],
      [btn("⏱ 30 soniyali mashq (10 · 30 · 30 · 40)", "pr:menu")],
      [btn("⚔️ Do'st bilan bellashuv", "q_duel"), btn("👥 Guruhda quiz", "q_group_help")],
    ],
  };
}

export function sectionsKb(sections, counts) {
  const rows = [];
  for (let i = 0; i < sections.length; i += 2) {
    const row = sections.slice(i, i + 2).map((s, idx) =>
      btn(`${s} (${counts[s] || 0})`, `q_sec:${i + idx}`)
    );
    rows.push(row);
  }
  rows.push([btn("🔙 Orqaga", "q_back")]);
  return { inline_keyboard: rows };
}

export function countKb(prefix) {
  return {
    inline_keyboard: [
      [5, 10, 15, 20, 30].map(n => btn(`${n} ta`, `${prefix}:${n}`)),
      [btn("🔙 Orqaga", "q_back")],
    ],
  };
}

export function quizControl(mode, idx, total) {
  const row = [btn("💡 Tushuntirish", `q_hint:${mode}:${idx}`)];
  if (idx + 1 < total) row.push(btn("⏭ O'tkazib yuborish", `q_skip:${mode}:${idx}`));
  row.push(btn("⏹ Yakunlash", `q_stop:${mode}`));
  return { inline_keyboard: [row] };
}

export function quizResultKb(retryCb, hasMistakes = false, shareUrl = "") {
  const rows = [[btn("🔄 Qayta ishlash", retryCb)]];
  if (hasMistakes) rows[0].push(btn("🔁 Xatolarni ishlash", "mistakes_start"));
  rows.push([btn("🎯 Test menyusi", "q_back"), btn("🏆 Reyting", "rating:all")]);
  if (shareUrl) rows.push([{ text: "📤 Natijani ulashish", url: shareUrl }]);
  return { inline_keyboard: rows };
}

export function certMenu() {
  return {
    inline_keyboard: [
      [btn("🏛 BMB 30 talik blok (63 ballik)", "cert:bmb30")],
      attestCount() > 0
        ? [btn("👩‍🏫 Attestatsiya (40 savol)", "cert:attest"), btn("🎚 Soni / bo'lim", "cert:an")]
        : [btn("👩‍🏫 Attestatsiya testi (40 savol)", "cert:attest")],
      [btn("🎓 Milliy sertifikat testi", "cert:mn")],
      [btn("📐 Til me'yorlari (15)", "cert:norms"), btn("📖 Adabiyot (15)", "cert:lit")],
      [btn("✍️ Esse tekshirish", "essay:menu"), btn("📂 Materiallar", "cert:res")],
    ],
  };
}

/** Milliy sertifikat testi: savollar sonini tanlash (+ bo'lim bo'yicha). */
export function milliyCountKb(withSections) {
  const rows = [MILLIY_COUNTS.map(n => btn(`${n} ta`, `cert:mc:${n}`))];
  if (withSections) rows.push([btn("📚 Bo'lim bo'yicha", "cert:mb")]);
  rows.push([btn("🔙 Sertifikat", "cert:back")]);
  return { inline_keyboard: rows };
}

export function milliySectionsKb(sections, counts) {
  const rows = [];
  for (let i = 0; i < sections.length; i += 2) {
    rows.push(sections.slice(i, i + 2).map((s, k) => btn(`${s} (${counts[s] || 0})`.slice(0, 58), `cert:ms:${i + k}`)));
  }
  rows.push([btn("🔙 Orqaga", "cert:mn")]);
  return { inline_keyboard: rows };
}

export function milliySectionCountKb(idx) {
  return {
    inline_keyboard: [
      MILLIY_COUNTS.map(n => btn(`${n} ta`, `cert:msc:${idx}:${n}`)),
      [btn("🔙 Bo'limlar", "cert:mb")],
    ],
  };
}

/** Attestatsiya testi: savollar sonini tanlash (+ bo'lim bo'yicha). */
export function attestCountKb(withSections) {
  const rows = [ATTEST_COUNTS.map(n => btn(`${n} ta`, `cert:ac:${n}`))];
  if (withSections) rows.push([btn("📚 Bo'lim bo'yicha", "cert:ab")]);
  rows.push([btn("🔙 Sertifikat", "cert:back")]);
  return { inline_keyboard: rows };
}

export function attestSectionsKb(sections, counts) {
  const rows = [];
  for (let i = 0; i < sections.length; i += 2) {
    rows.push(sections.slice(i, i + 2).map((s, k) => btn(`${s} (${counts[s] || 0})`.slice(0, 58), `cert:as:${i + k}`)));
  }
  rows.push([btn("🔙 Orqaga", "cert:an")]);
  return { inline_keyboard: rows };
}

export function attestSectionCountKb(idx) {
  return {
    inline_keyboard: [
      ATTEST_COUNTS.map(n => btn(`${n} ta`, `cert:asc:${idx}:${n}`)),
      [btn("🔙 Bo'limlar", "cert:ab")],
    ],
  };
}

export function essayMenu() {
  return {
    inline_keyboard: [
      [btn("✍️ Esse tekshirish (matn)", "essay:send")],
      [btn("🎲 Mavzu tanlash", "essay:topic"), btn("📖 Namuna esselar", "essay:samples")],
      [btn("📋 24 ballik mezonlar", "essay:rubric"), btn("🔙 Sertifikat", "cert:back")],
    ],
  };
}

export function essaySamplesKb(samples) {
  const rows = samples.map((s, i) => [btn(`${i + 1}. ${s.title.slice(0, 38)}`, `essay:sample:${i}`)]);
  rows.push([btn("🔙 Orqaga", "essay:back")]);
  return { inline_keyboard: rows };
}

export function researchMenu() {
  return {
    inline_keyboard: [
      [btn("🔬 Tadqiqot metodlari", "res:analyze"), btn("📝 Annotatsiya (UZ/RU/EN)", "res:abstract")],
      [btn("📖 OAK / GOST namunalari", "res:refs"), btn("🗂 Dissertatsiya rejasi", "res:outline")],
      [btn("🔑 UDK va kalit so'zlar", "res:keywords")],
    ],
  };
}

export function translitMenu(active = "lat2new") {
  const rows = [];
  for (const [key, [label]] of Object.entries(MODES)) {
    const mark = key === active ? "✅ " : "";
    rows.push([btn(`${mark}${label}`, `tr_mode:${key}`)]);
  }
  rows.push([btn("✨ Avtomatik aniqlash", "tr_auto")]);
  return { inline_keyboard: rows };
}

export function toolsMenu() {
  return {
    inline_keyboard: [
      [btn("✅ Imlo tekshiruvi", "tool:spell"), btn("📚 Bazadan qoida izlash", "tool:define")],
      [btn("🧩 Bo'g'in tahlili", "tool:morph"), btn("📜 She'r bo'g'in tahlili", "tool:poem")],
      [btn("📖 OAK / GOST namunalari", "tool:refs")],
    ],
  };
}

export const AUDIENCES = {
  abit: { label: "🎓 Abituriyent / sertifikat topshiruvchi", tip: "Tavsiya: avval <b>Musobaqa</b> va <b>Milliy sertifikat</b> bo'limlarini sinab ko'ring, xatolar bankini muntazam ishlang." },
  pupil: { label: "📘 O'quvchi", tip: "Tavsiya: har kuni <b>Kun savoli</b> va kechki <b>Musobaqa</b>larda qatnashing — seriya bonusi oshadi." },
  teacher: { label: "👩‍🏫 O'qituvchi", tip: "Tavsiya: <b>Profil va sinf</b> bo'limida sinf oching va o'quvchilaringizga havola yuboring." },
  student: { label: "🔬 Talaba / tadqiqotchi", tip: "Tavsiya: <b>Online dars</b> va <b>Til vositalari</b> bo'limlari sizga qulay." },
  lover: { label: "❤️ O'zbek tili ixlosmandi", tip: "Tavsiya: <b>Alifbo o'girish</b>, <b>Kun savoli</b> va musobaqalarni sinab ko'ring." },
};

export function audienceKb() {
  return { inline_keyboard: Object.entries(AUDIENCES).map(([k, v]) => [btn(v.label, `aud:${k}`)]) };
}

/** Ulashish tugmalari: Telegram'ning o'z ulashish oynasi orqali (qo'shimcha ruxsat shart emas). */
export function shareKb(botUsername, uid = 0) {
  const link = `https://t.me/${botUsername}${uid ? `?start=ref_${uid}` : ""}`;
  const text = "🎓 O'zbek tili va adabiyoti testlari, esse va sertifikat tayyorgarligi — bepul bot!";
  return {
    inline_keyboard: [[{ text: "📤 Do'stlarga ulashish", url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}` }]],
  };
}

export function deleteConfirmKb(withConfirm) {
  if (!withConfirm) {
    return { inline_keyboard: [[btn("🗑 Ma'lumotlarimni o'chirish", "del:ask")]] };
  }
  return { inline_keyboard: [[btn("🗑 Ha, o'chirish", "del:yes"), btn("↩️ Yo'q", "del:no")]] };
}

export function profileKb(reminders, quizAlerts = true, anon = false) {
  const rTxt = reminders ? "🔔 Eslatma: Yoqilgan" : "🔕 Eslatma: O'chirilgan";
  const qTxt = quizAlerts ? "📢 Viktorina: Yoqilgan" : "🔕 Viktorina: O'chirilgan";
  return {
    inline_keyboard: [
      [btn("🏅 Yutuqlar (Badges)", "prof:badges"), btn("📅 Imtihon sanasi", "prof:exam")],
      [btn("🤝 Do'st taklif qilish", "prof:invite"), btn("🏫 Sinf / guruh", "prof:class")],
      [btn(rTxt, "prof:rem_toggle"), btn(qTxt, "prof:qalert_toggle")],
      [btn(anon ? "🕶 Reyting: ismim yashirin" : "👁 Reyting: ismim ko'rinadi", "prof:anon_toggle")],
      [btn("📜 Sertifikat (SVG)", "prof:cert")],
    ],
  };
}

export function classMenu(isTeacher = false) {
  const rows = [
    [btn("➕ Yangi sinf ochish (O'qituvchi)", "cls:create")],
    [btn("🔑 Kod bilan qo'shilish (O'quvchi)", "cls:join")],
  ];
  if (isTeacher) rows.push([btn("📋 Mening sinflarim", "cls:my")]);
  rows.push([btn("🎓 A'zo sinflarim", "cls:joined")]);
  return { inline_keyboard: rows };
}

export function adminMenu() {
  return {
    inline_keyboard: [
      [btn("📊 Statistika", "adm:stats"), btn("👥 Foydalanuvchilar", "adm:users:0")],
      [btn("🔍 Foydalanuvchi qidirish", "adm:user_find"), btn("📥 CSV eksport", "adm:export")],
      [btn("💬 Kanal va guruhlarga xabar", "adm:bc:p:0")],
      [btn("🔤 Alifbo (yangi/eski)", "adm:alifbo")],
      [btn("📢 Hammaga xabar", "adm:broadcast"), btn("📣 Kanalga post", "adm:ch_post")],
      [btn("📝 Kanalga test", "adm:ch_test"), btn("🗓 Kanalga oylik reyting", "adm:ch_board")],
      [btn("📌 Kanal qo'llanmasi (pin)", "adm:ch_guide"), btn("🏁 Bugungi natijalar", "adm:ch_day")],
      [btn("🩺 Kanal diagnostikasi", "adm:diag"), btn("💚 Tizim holati", "adm:health")],
    ],
  };
}

export function adminUsersNav(page, totalPages) {
  const nav = [];
  if (page > 0) nav.push(btn("⬅️ Oldingi", `adm:users:${page - 1}`));
  if (page + 1 < totalPages) nav.push(btn("Keyingi ➡️", `adm:users:${page + 1}`));
  const rows = [];
  if (nav.length) rows.push(nav);
  rows.push([btn("🔍 Qidirish", "adm:user_find"), btn("🔙 Admin panel", "adm:menu")]);
  return { inline_keyboard: rows };
}

export function confirmKb(yesCb, noCb = "cancel") {
  return {
    inline_keyboard: [[btn("✅ Tasdiqlash", yesCb), btn("❌ Bekor qilish", noCb)]],
  };
}

export function groupLobbyKb(lobbyId, minPlayers = 2, count = 0) {
  return {
    inline_keyboard: [
      [btn(`➕ Qo'shilish (${count}/${minPlayers}+)`, `gq_join:${lobbyId}`)],
      [btn("🚀 Boshlash", `gq_start:${lobbyId}`), btn("❌ Bekor qilish", `gq_cancel:${lobbyId}`)],
    ],
  };
}

export function groupQuizControl(lobbyId) {
  return {
    inline_keyboard: [
      [btn("⏸ Pauza", `gq_pause:${lobbyId}`), btn("⏹ Tugatish", `gq_stop:${lobbyId}`)],
    ],
  };
}

export function groupPausedKb(lobbyId) {
  return {
    inline_keyboard: [
      [btn("▶️ Davom ettirish", `gq_resume:${lobbyId}`), btn("⏹ Tugatish", `gq_stop:${lobbyId}`)],
    ],
  };
}
