// Telegram'dagi bot profili: buyruqlar menyusi va tavsif.
export const COMMANDS = [
  { command: "start", description: "🚀 Boshlash" },
  { command: "test", description: "🎯 Tezkor test (10 savol)" },
  { command: "kun", description: "📅 Kun savoli" },
  { command: "top", description: "🏆 Reyting" },
  { command: "profil", description: "👤 Mening profilim" },
  { command: "stats", description: "📊 Bot statistikasi" },
  { command: "taklif", description: "🤝 Do'st taklif qilish" },
  { command: "musobaqa", description: "🏆 Kunlik musobaqalar" },
  { command: "dars", description: "📚 Online dars" },
  { command: "kanal", description: "📣 Kanal/guruhimga test yuborish" },
  { command: "sozlamalar", description: "⚙️ Sozlamalar (eslatmalar)" },
  { command: "stop", description: "🔕 Xabarlarni o'chirish" },
  { command: "qoidalar", description: "📜 Qoidalar" },
  { command: "maxfiylik", description: "🔒 Maxfiylik va ma'lumotlarim" },
  { command: "yordam", description: "❓ Yordam" },
];

// Guruhlarda ko'rinadigan buyruqlar (hamma uchun) va administratorlar uchun kengaytirilgan ro'yxat.
export const GROUP_COMMANDS = [
  { command: "quiz", description: "🏆 Guruh viktorinasi (lobby bilan)" },
  { command: "reyting", description: "🏆 Guruhning oylik reytingi" },
];
export const ADMIN_GROUP_COMMANDS = [
  ...GROUP_COMMANDS,
  { command: "test", description: "📝 Test yuborish: /test bmb 20" },
  { command: "kunlik", description: "📅 Kunlik savolni yoqish/o'chirish" },
  { command: "ulash", description: "🔗 Guruhni botga ulash" },
];

export const DESCRIPTION =
  "🎓 AI Tilshunos — o'zbek tili va adabiyoti akademiyasi.\n\n" +
  "🎯 Testlar, BMB va Attestatsiya\n🏆 Kunlik musobaqalar (19:30, 20:00, 21:00)\n📚 Online dars · ✍️ Esse tekshirish\n🥇 Oylik reyting va yutuqlar\n\n" +
  "Bepul. Boshlash uchun «Start» ni bosing 👇";
