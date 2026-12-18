# UO'K (UDK) ma'lumotlar bazasini qayta tayyorlash

`src/data/udk.json` — "Universal o'nli klassifikatsiya, qisqartirilgan nashr" (Toshkent, 2023) PDF'idan tayyorlangan.
Bot uni to'g'ridan-to'g'ri import qiladi (D1 yoki qo'lda SQL kerak emas).

Qayta tayyorlash (faqat qo'llanma yangilansa kerak):

1. `pdftotext -layout qo'llanma.pdf udk.txt`
2. `python3 extract_pdf.py` → `udk_raw2.json` (jadvallar: asosiy 79–283-betlar, yordamchi 10–77-betlar)
3. `node build_udk.mjs` → `src/data/udk.json` (kirill → lotin, ierarxiya, maxsus aniqlovchilar)

Qator formati: `[kod, matn, ota, bayroqlar, bet, owner, qo'shimcha, izoh]`
bayroqlar: 1 — guruh (kod oralig'i, tanlanmaydi), 2 — maxsus aniqlovchi (’ - .0), 4 — yashirin.
`bet` — qo'llanmaning bosma sahifa raqami.
