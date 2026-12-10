// Kunlik musobaqalar: jadval, savollarni tanlash (hamma uchun bir xil) va ball hisoblash.
import {
  allQuestions, questionsOfSection, pollEligible, SECTIONS, seededRng, seededShuffle, shuffleOptions,
} from "./bank.js";
import { attestContestPool } from "./attest_bank.js";

/** Kanalda quiz-poll ko'rinishida beriladigan aralash test (19:00). */
export const MIX = { kind: "mix", slot: "19:00", count: 10, per: 30, label: "Aralash test", emoji: "🎲" };

/** Botda ishlanadigan musobaqalar. Savol vaqti — har biriga 30 soniya. */
export const CONTESTS = {
  bmb: { kind: "bmb", slot: "19:30", count: 30, per: 30, label: "BMB testi", emoji: "🏛", slug: "bmb" },
  topic: { kind: "topic", slot: "20:00", count: 30, per: 30, label: "Mavzulashtirilgan test", emoji: "📚", slug: "topic" },
  attest: { kind: "attest", slot: "21:00", count: 40, per: 30, label: "Attestatsiya testi", emoji: "👩‍🏫", slug: "attest" },
};
export const CONTEST_KINDS = Object.keys(CONTESTS);

/** Attestatsiya musobaqasi/mashqi manbai: alohida Attestatsiya bazasi (kamida 40 ta pollga yaroqli savol bo'lsa), aks holda asosiy baza. */
function attestSource(ALL) {
  const own = attestContestPool();
  return own.length >= CONTESTS.attest.count ? own : ALL;
}

/** Shu vaqtdan keyin yangi urinish boshlab bo'lmaydi (eng uzun test 20 daqiqa — 23:05 gacha tugaydi). */
export const START_DEADLINE = "22:45";
/** Kunlik natijalar kanalga shu vaqtda e'lon qilinadi. */
export const RESULTS_AT = "23:10";

export const DAY_BONUS = [30, 20, 10]; // kunlik TOP-3 uchun qo'shimcha XP

export function contestDef(kind) {
  return CONTESTS[kind] || null;
}

/** Musobaqa va aralash (mix) turlari uchun umumiy ta'rif. */
export function kindDef(kind) {
  return kind === "mix" ? MIX : CONTESTS[kind] || null;
}

// ===== Mashq rejimi: o'sha test shakllari, istalgan vaqtda, bazadan tasodifiy tanlab beriladi (reytingga yozilmaydi) =====

/** Mavzulashtirilgan mashq uchun tanlash mumkin bo'lgan bo'limlar (kamida 30 savolli). */
export function practiceTopics() {
  return SECTIONS.filter(s => questionsOfSection(s).length >= 30);
}

export function selectPractice(kind, topic = null) {
  const rng = seededRng(`practice:${Date.now()}:${Math.random()}`);
  const ALL = allQuestions();
  if (kind === "mix") {
    const picked = seededShuffle(ALL, rng).slice(0, MIX.count);
    return { title: `${MIX.label} (${picked.length} ta)`, questions: picked.map(q => frozen(q, rng)) };
  }
  if (kind === "bmb") {
    const lit = ALL.filter(q => q.bolim.toLowerCase().includes("adabiyot"));
    const lang = ALL.filter(q => !q.bolim.toLowerCase().includes("adabiyot"));
    const picked = lit.length >= 10 && lang.length >= 20
      ? [...seededShuffle(lang, rng).slice(0, 20), ...seededShuffle(lit, rng).slice(0, 10)]
      : seededShuffle(ALL, rng).slice(0, 30);
    return { title: `${CONTESTS.bmb.label} (${picked.length} ta)`, questions: picked.map(q => frozen(q, rng)) };
  }
  if (kind === "topic") {
    const pool = topic ? questionsOfSection(topic) : [];
    if (pool.length < 10) return { title: "", questions: [] };
    const picked = seededShuffle(pool, rng).slice(0, CONTESTS.topic.count);
    return { title: `${topic} (${picked.length} ta)`, questions: picked.map(q => frozen(q, rng)) };
  }
  if (kind === "attest") {
    const picked = seededShuffle(attestSource(ALL), rng).slice(0, CONTESTS.attest.count);
    return { title: `${CONTESTS.attest.label} (${picked.length} ta)`, questions: picked.map(q => frozen(q, rng)) };
  }
  return { title: "", questions: [] };
}

/** 'soon' (hali boshlanmagan) | 'open' | 'closed' */
export function contestPhase(kind, hhmm) {
  const def = CONTESTS[kind];
  if (!def) return "closed";
  if (hhmm < def.slot) return "soon";
  if (hhmm >= START_DEADLINE) return "closed";
  return "open";
}

function dayNumber(day) {
  const [y, m, d] = day.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

const norm = (s) => String(s || "").trim().toLowerCase();

function pack(q) {
  return {
    question: q.question,
    options: q.options.slice(),
    correct_option_id: q.correct_option_id,
    explanation: q.explanation || "",
    bolim: q.bolim || "",
  };
}

/** Variantlar tartibi bir marta qotiriladi — hamma ishtirokchi bir xil ko'rinishni oladi. */
function frozen(q, rng) {
  const { options, correct } = shuffleOptions(q, rng);
  return pack({ ...q, options, correct_option_id: correct });
}

function fresh(pool, need, used) {
  const rest = pool.filter(q => !used.has(norm(q.question)));
  return rest.length >= need ? rest : pool;
}

/** Mavzulashtirilgan test uchun kun mavzusi (kamida 30 savolli bo'limlar ichidan aylanma tartibda). */
export function topicOfDay(day) {
  const eligible = SECTIONS.filter(s => questionsOfSection(s).length >= 30);
  if (!eligible.length) return null;
  return eligible[dayNumber(day) % eligible.length];
}

/** Berilgan kun va tur uchun savollar to'plamini tuzadi (hali bazaga yozmaydi). */
export function selectQuestions(day, kind, usedQuestions = []) {
  const used = new Set(usedQuestions.map(norm));
  const rng = seededRng(`${day}:${kind}`);
  const ALL = allQuestions();

  if (kind === "mix") {
    const pool = fresh(pollEligible(), MIX.count, used);
    const picked = seededShuffle(pool, rng).slice(0, MIX.count);
    return { title: `${MIX.label} (${MIX.count} ta)`, questions: picked.map(q => frozen(q, rng)) };
  }

  if (kind === "bmb") {
    const lit = ALL.filter(q => q.bolim.toLowerCase().includes("adabiyot"));
    const lang = ALL.filter(q => !q.bolim.toLowerCase().includes("adabiyot"));
    let picked;
    if (lit.length >= 10 && lang.length >= 20) {
      picked = [
        ...seededShuffle(fresh(lang, 20, used), rng).slice(0, 20),
        ...seededShuffle(fresh(lit, 10, used), rng).slice(0, 10),
      ];
    } else {
      picked = seededShuffle(fresh(ALL, 30, used), rng).slice(0, 30);
    }
    return { title: `${CONTESTS.bmb.label} (${picked.length} ta)`, questions: picked.map(q => frozen(q, rng)) };
  }

  if (kind === "topic") {
    const sec = topicOfDay(day);
    let pool;
    let title;
    if (sec) {
      pool = fresh(questionsOfSection(sec), CONTESTS.topic.count, used);
      title = sec;
    } else {
      pool = fresh(ALL, CONTESTS.topic.count, used);
      title = "Aralash mavzular";
    }
    const picked = seededShuffle(pool, rng).slice(0, CONTESTS.topic.count);
    return { title: `${title} (${picked.length} ta)`, questions: picked.map(q => frozen(q, rng)) };
  }

  if (kind === "attest") {
    const picked = seededShuffle(fresh(attestSource(ALL), CONTESTS.attest.count, used), rng).slice(0, CONTESTS.attest.count);
    return { title: `${CONTESTS.attest.label} (${picked.length} ta)`, questions: picked.map(q => frozen(q, rng)) };
  }

  return { title: kind, questions: [] };
}

/** Kunlik to'plamni oladi yoki birinchi so'rovda yaratib bazaga yozadi. */
export async function getOrCreateContest(db, day, kind) {
  let c = await db.getContest(day, kind);
  if (c && c.questions.length) return c;
  const used = await db.contestKeysUsed(day);
  const { title, questions } = selectQuestions(day, kind, used);
  if (!questions.length) return null;
  await db.saveContest(day, kind, title, questions);
  return db.getContest(day, kind);
}

// ===== Ball hisoblash =====

const BMB_TENTHS = [11, 21, 31]; // 1.1 / 2.1 / 3.1 (o'ndan bir ball butun sonlarda — yaxlitlash xatosiz)

export function contestMax(kind, total) {
  if (kind === "bmb") {
    let t = 0;
    for (let i = 0; i < total; i++) t += BMB_TENTHS[Math.min(2, Math.floor(i / 10))];
    return t / 10;
  }
  if (kind === "attest") return 100;
  return total;
}

/** log — har bir savol uchun true/false (to'g'ri/noto'g'ri) massivi. */
export function contestScore(kind, log, total) {
  const n = total || log.length;
  if (kind === "bmb") {
    let t = 0;
    for (let i = 0; i < n; i++) if (log[i]) t += BMB_TENTHS[Math.min(2, Math.floor(i / 10))];
    return t / 10;
  }
  const correct = log.slice(0, n).filter(Boolean).length;
  if (kind === "attest") return Math.round((correct * 1000) / Math.max(1, n)) / 10;
  return correct;
}

export function scoreText(kind, score, total) {
  if (kind === "bmb") return `${Number(score).toFixed(1)} / ${contestMax("bmb", total).toFixed(1)} ball`;
  if (kind === "attest") return `${Number(score).toFixed(1)} / 100 ball`;
  return `${Number(score)} / ${total}`;
}

export function attestCategory(pct) {
  if (pct >= 86) return "🥇 Oliy toifa darajasi (86+ ball)";
  if (pct >= 70) return "🥈 Birinchi toifa darajasi (70–85 ball)";
  if (pct >= 60) return "🥉 Ikkinchi toifa darajasi (60–69 ball)";
  if (pct >= 55) return "📘 Mutaxassis darajasi (55–59 ball)";
  return "⚠️ Toifa uchun yetarli emas (<55 ball)";
}

/** Musobaqada olinadigan XP: har bir to'g'ri javob uchun 5 ball (TOP-3 bonusi kun yopilganda beriladi). */
export function contestXp(correct, total) {
  return correct * 5 + (correct === total && total >= 5 ? 25 : 0);
}
