// Dars/material ilovalari: fayl (file_id yoki URL) va tashqi havola.
import { btn } from "../keyboards.js";

/** Fayl (Telegram file_id yoki https URL) bo'lsa hujjat sifatida yuboradi. Xato bo'lsa false qaytaradi. */
export async function sendAttachment(ctx, chatId, fayl, caption = "") {
  if (!fayl) return true;
  try {
    await ctx.tg.call("sendDocument", { chat_id: chatId, document: fayl, caption: String(caption).slice(0, 200) });
    return true;
  } catch (e) {
    console.error("sendAttachment:", e.message);
    return false;
  }
}

export function linkRow(havola, text = "🔗 Havola") {
  return havola ? [{ text, url: havola }] : null;
}

export { btn };
