// Hamkor kanal/guruh testlari va guruh viktorinasi natijalari ostidagi bot va kanal havolalari.
import { esc } from "./textfmt.js";

export function botUrl(cfg, start = "") {
  return `https://t.me/${cfg.BOT_USERNAME}${start ? `?start=${start}` : ""}`;
}

/** Natija xabari ostidagi matnli havolalar (HTML). */
export function linksFooter(cfg) {
  const lines = [`🤖 Bot: <a href="${esc(botUrl(cfg))}">@${esc(cfg.BOT_USERNAME)}</a>`];
  if (cfg.CHANNEL_URL) {
    lines.push(`📢 Kanal: <a href="${esc(cfg.CHANNEL_URL)}">${esc(cfg.CHANNEL_USERNAME || cfg.CHANNEL_URL)}</a>`);
  }
  return lines.join("\n");
}

/** Natija xabari ostidagi tugmalar: avval berilgan qatorlar, oxirida bot va kanal. */
export function linksKb(cfg, rows = []) {
  const last = [{ text: "🚀 Botga o'tish", url: botUrl(cfg) }];
  if (cfg.CHANNEL_URL) last.push({ text: "📢 Kanalga a'zo bo'lish", url: cfg.CHANNEL_URL });
  return { inline_keyboard: [...rows, last] };
}
