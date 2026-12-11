// Dars/material ilovalari: fayl (file_id yoki URL) va tashqi havola.
import { btn } from "../keyboards.js";

/** Fayl (Telegram file_id yoki https URL) bo'lsa hujjat sifatida yuboradi. Xato bo'lsa false qaytaradi. */
const SENDERS = {
  document: ["sendDocument", "document"],
  photo: ["sendPhoto", "photo"],
  video: ["sendVideo", "video"],
  audio: ["sendAudio", "audio"],
  voice: ["sendVoice", "voice"],
};

export async function sendAttachment(ctx, chatId, fayl, caption = "", turi = "document") {
  if (!fayl) return true;
  const [method, field] = SENDERS[turi] || SENDERS.document;
  try {
    await ctx.tg.call(method, { chat_id: chatId, [field]: fayl, caption: String(caption).slice(0, 200) });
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
