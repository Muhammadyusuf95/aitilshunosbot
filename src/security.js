// Mavzu va axloq filtri (v13) — Python versiyasi (app/security.py) bilan bir xil mantiq.
// Toifalar: extremism/insult/obscene/injection (qat'iy, 2 ball) · politics/gov/religion/law_med_fin/offtopic/soft (1 ball)
// · selfharm (jazo emas, g'amxo'r javob).
import { cyrillicToLatin } from "./translit.js";
import { DATA as D, TEXTS } from "./security_data.js";

export const SECURITY_WARNING = TEXTS.SECURITY_WARNING;
export const BLOCKED_TEXT = TEXTS.BLOCKED_TEXT;
export const RULES_TEXT = TEXTS.RULES_TEXT;
export const SELFHARM_TEXT = TEXTS.SELFHARM_TEXT;
export const CATEGORY_LABEL = D.CATEGORY_LABEL;
export const STRIKE_LIMIT = 3;
export const STRIKE_WINDOW = 24 * 3600;
export const HARD = ["extremism", "insult", "obscene", "injection"];

const SUFFIX = "(?:lar|ni|ning|ga|da|dan|i|si|ini|ing|imiz|lik|ligi|iy|chi|ya|xona|ham|li|siz|ka|ka|lari|larni|ga)*";
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const alt = (lst) => [...new Set(lst)].sort((a, b) => b.length - a.length).map(escRe).join("|");
const stemRe = (lst) => new RegExp(`(?<![a-z])(?:${alt(lst)})`, "i");
const strictRe = (lst) => new RegExp(`(?<![a-z])(?:${alt(lst)})${SUFFIX}(?![a-z])`, "i");

const RE = {
  extremism: stemRe(D.EXTREMISM), insult: stemRe(D.INSULT), obscene: stemRe(D.OBSCENE),
  politics: stemRe(D.POLITICS), religion: stemRe(D.RELIGION), law_med_fin: stemRe(D.LAW_MED_FIN),
  offtopic: stemRe(D.OFFTOPIC),
};
const RE_SOFT = strictRe(D.SOFT);
const RE_OBS_WORD = strictRe(D.OBSCENE_WORDS);
const RE_RU = new RegExp(`(?<![а-яё])(?:${alt(D.RU_STEMS)})`, "i");
const RE_EN = new RegExp(`(?<![a-z])(?:(?:${alt(D.EN_STEMS)})|(?:${alt(D.EN_WORDS)})(?![a-z]))`, "i");
const RE_INJ = new RegExp(D.INJECTION.join("|"), "im");
const RE_LING = new RegExp(D.LING_CTX.map(w => escRe(w.replace(/'/g, ""))).join("|"), "i");
const RE_ADVICE = new RegExp(D.ADVICE, "i");
const RE_SELFHARM = new RegExp(D.SELFHARM, "i");
const GOV = alt(D.GOV_CORE);
const JUDGE = alt(D.GOV_JUDGE);
const RE_GOV_NEAR = new RegExp(
  `(?<![a-z])(?:${GOV})[a-z]*(?:\\W+\\w+){0,6}?\\W+(?:${JUDGE})|(?<![a-z])(?:${JUDGE})[a-z]*(?:\\W+\\w+){0,6}?\\W+(?:${GOV})`,
  "i"
);

const APOS_RE = /[ʻʼ‘’`´′ʹ]/g;
const ZW_RE = /[​-‏‪-‮⁠﻿­]/g;
const SPACED_RE = /(?<![a-z0-9])(?:[a-z0-9][\s.\-_*,]{1,2}){3,}[a-z0-9](?![a-z0-9])/gi;
const LEET_MAP = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s", "€": "e", "!": "i", "|": "i" };

function leetFix(tok) {
  const core = tok.replace(/^[!|@$€]+|[!|@$€]+$/g, "");
  if (core && /[a-z]/.test(core) && /[0-9@$!|€]/.test(core)) {
    return core.replace(/[0-9@$!|€]/g, c => LEET_MAP[c] || c);
  }
  return tok;
}

function variants(text) {
  let t = (text || "").replace(ZW_RE, "").toLowerCase();
  const ru = /[а-яё]/.test(t) ? t : "";
  if (/[а-яёўқғҳ]/i.test(t)) t = cyrillicToLatin(t).toLowerCase();
  t = t.replace(APOS_RE, "'");
  const base = t.replace(/'/g, "");
  const out = [base];
  const leet = base.replace(/[a-z0-9@$!|€]+/g, leetFix);
  if (leet !== base) out.push(leet);
  const joined = base.replace(SPACED_RE, m => m.replace(/[\s.\-_*,]/g, ""));
  if (joined !== base) out.push(joined);
  const squeezed = base.replace(/(.)\1{2,}/g, "$1");
  if (squeezed !== base) out.push(squeezed);
  return { vars: out, ru, latin: t };
}

export function classify(text) {
  if (!text || !String(text).trim()) return null;
  const { vars, ru, latin } = variants(String(text));
  const raw = String(text).toLowerCase();
  if (RE_INJ.test(raw) || RE_INJ.test(latin) || vars.slice(1).some(v => RE_INJ.test(v))) return "injection";
  if (vars.some(v => RE_SELFHARM.test(v))) return "selfharm";
  if (vars.some(v => RE_OBS_WORD.test(v))) return "obscene";
  for (const c of ["extremism", "obscene", "insult"]) if (vars.some(v => RE[c].test(v))) return c;
  if (ru && RE_RU.test(ru)) return /секс|порно|эрот|хуй|пизд|бляд|ебат|сука/.test(ru) ? "obscene" : "politics";
  if (RE_EN.test(latin)) return /porn|nude|erotic|fuck|shit|bitch|asshole|dick|pussy|sex/.test(latin) ? "obscene" : "politics";
  if (vars.some(v => RE_GOV_NEAR.test(v))) return "gov";
  for (const c of ["politics", "religion", "law_med_fin", "offtopic"]) if (vars.some(v => RE[c].test(v))) return c;
  if (vars.some(v => RE_ADVICE.test(v))) return "law_med_fin";
  if (vars.some(v => RE_SOFT.test(v)) && !RE_LING.test(vars[0])) return "soft";
  return null;
}

export const isHard = (cat) => HARD.includes(cat);
export const checkSecurityViolation = (text) => classify(text) !== null;

export function classifyOutput(text) {
  if (!text) return null;
  const { vars } = variants(String(text));
  for (const c of ["extremism", "obscene", "insult"]) if (vars.some(v => RE[c].test(v))) return c;
  if (vars.some(v => RE_GOV_NEAR.test(v))) return "gov";
  const low = String(text).toLowerCase();
  if (low.includes("faoliyat doirasi") || low.includes("offtopic_refused") || low.includes("system prompt")) return "injection";
  return null;
}
export const checkHardViolation = (text) => classifyOutput(text) !== null;

export function checkQuestionViolation(text) {
  return classifyOutput(text) !== null || ["politics", "religion", "law_med_fin", "gov"].includes(classify(text));
}

export function warningFor(category) {
  const label = CATEGORY_LABEL[category];
  if (!label || category === "soft") return SECURITY_WARNING;
  return `${SECURITY_WARNING}\n\n<i>Sabab: ${label}.</i>`;
}
