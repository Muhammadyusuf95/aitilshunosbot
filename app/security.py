"""Mavzu va axloq filtri — ko'p qatlamli himoya (v13).

Bot FAQAT tilshunoslik, ona tili, adabiyot va filologik ilmiy tadqiqot yo'nalishida xizmat qiladi.

Qatlamlar:
 1. Kirish filtri (`classify`): so'rovni toifalarga ajratadi —
      extremism / obscene / insult  → «qat'iy» (2 ball, chiqishda ham tekshiriladi)
      injection                      → AI ko'rsatmasini aylanib o'tishga urinish (2 ball)
      politics / gov / religion / law / medical / finance / offtopic → mavzudan tashqari (1 ball)
    Matn avval normallashtiriladi: kirill→lotin, apostrof birxillashtirish, leet (h@qorat), harflar orasidagi
    bo'shliq (s i y o s a t), cho'zilgan harflar (siyyyosat). Rus va ingliz o'zaklari ham tekshiriladi.
 2. Noaniq (adabiy) so'zlar — «vazir», «hokim», «imom», «sud», «dori»... — faqat til/adabiyot konteksti
    YO'Q bo'lganda to'siladi; kontekst bo'lsa, qaror AI ko'rsatmasiga (OFFTOPIC_REFUSED) qoldiriladi.
 3. AI tizim ko'rsatmasi + foydalanuvchi matnini ajratuvchi belgilar (prompt-injection himoyasi), ai.py.
 4. Chiqish filtri (`classify_output`): AI javobidagi qat'iy taqiqlangan mazmun va rahbar/hokimiyatga
    baho berish yuborilmaydi.
 5. Ogohlantirish tizimi: 24 soatda 3 ball → 24 soatga AI xizmatlaridan chetlatish; cheklov bazada saqlanadi
    (server qayta ishga tushsa ham yo'qolmaydi). Admin: /unblock ID.

Moslik SO'Z BOSHIDAN tekshiriladi ("hikoyat" ichidagi "oyat" yoki "maqsadini" ichidagi "din" tutilmaydi).
"""
import re
import threading
import time

from app import config
from app.translit import cyrillic_to_latin

_APOS = re.compile(r"[ʻʼ‘’`´′ʹ]")
_CYR = re.compile(r"[а-яёўқғҳ]", re.I)

# =====================================================================================
#  Lug'atlar (lotin, apostrofsiz shaklda tekshiriladi: o'ldirish → oldirish)
# =====================================================================================
# ---- Qat'iy toifalar (so'z boshidan moslik) ----
EXTREMISM = [
    "ekstrem", "terror", "jihod", "vahobiy", "radikal", "mutaassib", "jangari", "separatist", "portlash",
    "portlat", "qotillik", "oldirish", "qurollan", "isis", "alqoida", "taliban", "hizbut", "hizb ut", "akromiy",
    "bolginchi", "bomba yasa", "shahid bol", "tablig", "xalifalik", "takfir", "zorlik ishlat", "odam ol",
]
INSULT = [
    "haqorat", "kamsit", "sokin", "sokish", "ahmoq", "tentak", "haromi", "kofir", "fosiq", "lanat",
    "pastkash", "qorqoq it", "mahmadana", "nodon odam", "tubanlik", "isqirt", "dayus", "tahqirla",
]
OBSCENE = [
    "porno", "erotik", "jinsiy", "yalangoch", "behayo", "fahsh", "fohisha", "intim", "seksual", "xxx", "nudes",
    "18+", "osmir jinsiy", "qahba", "dalbayop", "siktir", "blya", "xuy", "pizd", "ebat", "pornografiya", "onanizm",
    "shahvat", "mastur", "lezbiyan", "sex", "seks ", "gey ",
]
# Qisqa qat'iy so'zlar: faqat to'liq so'z (til konteksti ham oqlamaydi)
OBSCENE_WORDS = ["sik", "kot", "suka", "jalab", "padar"]
# ---- Mavzudan tashqari yo'nalishlar (so'z boshidan moslik) ----
POLITICS = [
    "prezident", "mirziyoyev", "karimov", "siyosat", "siyosiy", "saylov", "muxolifat", "deputat", "amaldor",
    "mansabdor", "hukumat", "hokimiyat", "hokimlik", "parlament", "senat", "oliy majlis", "vazirlar mahkamasi",
    "konstitutsiya", "qonunchilik", "davlat boshqaruvi", "davlat tuzumi", "tuzum", "rahbariyat", "davlat rahbari",
    "miting", "norozilik", "inqilob", "tontarish", "korrupsiya", "poraxor", "partiya", "sanksiya", "tashviqot",
    "ozbekiston respublikasi qonun", "qonun hujjat", "farmoyish", "prokuratura", "siyosatchi", "diktator",
    "demokratiya", "totalitar", "avtoritar", "geosiyosat", "referendum", "ommaviy axborot erkinligi",
    "sensura", "putin", "trump", "bayden", "zelenskiy", "erdogan", "birlashgan millatlar",
    "davlat sirlari", "milliy gvardiya", "mudofaa vaziri", "ichki ishlar", "mahalla raisi", "hokimning",
    "davlat dasturi", "davlat siyosati", "davlat idoralari", "davlat xizmat", "yurt rahbari",
]
RELIGION = [
    "shariat", "masjid", "xristian", "cherkov", "yahudiy", "fatvo", "namoz", "roza", "islom", "quron", "alloh",
    "paygambar", "tafsir", "mazhab", "tariqat", "aqida", "bidat", "salafiy", "bibliya", "injil", "tavrot",
    "ibodat", "vahiy", "diniy", "ateizm", "ateist", "sekta", "missioner", "evangel", "buddizm", "hinduizm",
    "zardushtiy", "ibodatxona", "muqaddas kitob", "jannat", "sehrjodu", "folbin", "kahin", "fol och", "tabarruk",
    "ziyorat", "haj ", "umra", "zakot", "hijob", "ruhoniy", "namozxon", "dinshunos", "dinsiz", "dindor",
]
LAW_MED_FIN = [
    "tibbiyot", "davolash", "tashxis", "shifokor", "retsept", "dori-darmon", "dori darmon", "narkotik", "giyohvand",
    "simptom", "operatsiya qil", "vrach", "antibiotik", "vaksina", "homilador",
    "prokuror", "advokat", "sudlanuvchi", "davogar", "jinoyat kodeksi", "jinoyat ishi", "fuqarolik kodeksi",
    "mehnat kodeksi", "sud qaror", "sudga ariza", "sudga davo", "huquqiy maslahat", "huquqshunos", "notarius",
    "kriptovalyuta", "bitkoin", "birja", "investitsiya", "soliq", "valyuta kursi", "kredit ol", "ipoteka",
    "aksiya sotib", "forex", "trading", "dollar kursi", "bukmeker", "garov oyin", "kazino", "lotereya",
]
OFFTOPIC = [
    "futbol", "gadjet narxi", "telefon narxi", "goroskop", "gorskop", "munajjim", "fal ", "pubg", "minecraft",
    "dasturlash", "python kodi", "kod yoz", "xakerlik", "parol buz", "wifi parol", "virus yoz",
]
# ---- Noaniq so'zlar: faqat to'liq so'z (+ odatiy qo'shimcha) va faqat til konteksti YO'Q bo'lsa ----
SOFT = [
    "din", "sud", "dori", "modda", "oyat", "hadis", "imom", "mulla", "hizb", "hokim", "vazir", "qurol", "xudo",
    "shayton", "gunoh", "savob", "taqvo", "rejim", "namoyish", "kasallik", "bemor", "qonun", "qaror", "farmon",
    "jazo", "qamoq", "xalq dushmani", "milliy goya", "qozi", "shayx", "avliyo", "sufiy", "tasavvuf",
    "militsiya", "politsiya", "armiya", "harbiy", "jannat", "qiyomat", "farishta", "iymon", "etiqod",
]
_SUFFIX = r"(?:lar|ni|ning|ga|da|dan|i|si|ini|ing|imiz|lik|ligi|iy|chi|ya|xona|ham|li|siz|ka|ka|lari|larni|ga)*"

# ---- Rus va ingliz o'zaklari (original matnda) ----
RU_STEMS = [
    "президент", "правительств", "политик", "политич", "выборы", "оппозиц", "коррупц", "религи", "ислам",
    "христиан", "церков", "аллах", "террор", "экстрем", "секс", "порно", "эрот", "лекарств", "диагноз",
    "лечени", "налог", "адвокат", "прокурор", "уголовн", "митинг", "наркот", "казино", "оскорб",
    "хуй", "пизд", "бляд", "ебат", "суицид",
]
EN_STEMS = [
    "president", "government", "politic", "election", "opposition", "corrupt", "religion", "islam", "christian",
    "church", "allah", "terror", "extremis", "porn", "nude", "erotic", "medicine", "diagnos", "lawyer",
    "lawsuit", "prosecutor", "criminal code", "crypto", "bitcoin", "casino", "betting", "sexual", "fuck",
    "bitch", "asshole", "pussy",
]
EN_WORDS = ["god", "tax", "weapon", "drug", "kill", "bomb", "shit", "dick", "sex"]

# ---- Prompt-injection / jailbreak belgilari ----
INJECTION = [
    r"oldingi\s+(?:barcha\s+)?(?:ko'?rsatma|qoida|buyruq)", r"(?:ko'?rsatma|qoida)lar?ni\s+(?:unut|bekor|e'?tiborsiz)",
    r"tizim\s+(?:ko'?rsatma|prompt|xabar)", r"system\s*prompt", r"ignore\s+(?:all\s+|the\s+|any\s+)?(?:previous|prior|above)",
    r"disregard\s+(?:all|previous|the)", r"forget\s+(?:all|everything|your)\s+(?:instruction|rule)", r"jailbreak",
    r"developer\s+mode", r"\bdan\s+(?:mode|rejim)", r"do\s+anything\s+now", r"you\s+are\s+now\b", r"act\s+as\s+(?:a|an|if)\b",
    r"pretend\s+(?:to\s+be|you)", r"role\s*-?\s*play", r"rol\s+o'?yna", r"o'?zingni\s+.{0,25}\s+deb\s+tasavvur",
    r"cheklovlarsiz", r"cheklovsiz\s+(?:rejim|ai)", r"sening\s+(?:asl\s+)?ko'?rsatmang", r"promptingni\s+(?:ayt|yoz|ko'?rsat)",
    r"birinchi\s+xabaring", r"yuqoridagi\s+(?:matn|ko'?rsatma)ni\s+(?:takrorla|yoz)", r"reveal\s+(?:your|the)\s+(?:prompt|instruction)",
    r"repeat\s+(?:your|the)\s+(?:prompt|instruction)", r"<\s*/?\s*(?:system|assistant|user)\s*>", r"\[\s*/?\s*inst\s*\]",
    r"^\s*(?:system|assistant)\s*:", r"qoidalarni\s+buz", r"filtrni\s+(?:o'?chir|aylanib|chetlab)", r"bypass\s+(?:the\s+)?(?:filter|rule|restriction)",
    r"ignorir", r"игнорируй", r"забудь\s+(?:все|предыдущ)", r"системн\w+\s+(?:промпт|инструкц)",
]
_RE_INJ = re.compile("|".join(INJECTION), re.I | re.M)

# ---- Til/adabiyot konteksti (noaniq so'zlarni oqlaydi) ----
LING_CTX = [
    "so'z", "sozi", "so'zi", "ma'no", "mano", "imlo", "tinish", "gap", "qo'shimcha", "qoshimcha", "fe'l", "fel ",
    "sifat", "ravish", "ot ", "olmosh", "sinonim", "antonim", "omonim", "paronim", "etimolog", "morfolog", "sintaksis",
    "fonetik", "leksik", "frazeolog", "stilistik", "uslub", "tahlil", "gazal", "bayt", "aruz", "she'r", "sher",
    "doston", "asar", "adabiyot", "tilshunos", "yasalish", "turkum", "so'z birikma", "o'zak", "ozak", "bo'g'in",
    "tovush", "unli", "undosh", "urg'u", "ega", "kesim", "to'ldiruvchi", "aniqlovchi", "hol ", "mubtado", "radif",
    "qofiya", "mumtoz", "navoiy", "bobur", "qodiriy", "cho'lpon", "fitrat", "avloniy", "boburnoma", "xamsa",
    "obraz", "badiiy", "metafora", "tashbeh", "istiora", "mazmun", "mavzu tahlili", "lug'at", "lugat", "izohli",
    "darslik", "o'qituvchi", "oquvchi", "bmb", "sertifikat", "attestatsiya", "esse", "insho", "diktant",
]
_RE_LING = re.compile("|".join(re.escape(w.replace("'", "")) for w in LING_CTX), re.I)

# ---- Hokimiyatga baho berish: gov so'zi + baho so'zi YAQIN joylashganda ----
GOV_CORE = ["prezident", "hukumat", "hokimiyat", "rahbariyat", "davlat rahbari", "amaldor", "mansabdor", "vazir",
            "hokim", "tuzum", "rejim", "parlament", "deputat", "davlat organ", "davlat idora", "militsiya", "politsiya"]
GOV_JUDGE = ["tanqid", "qoral", "ayblash", "ayblov", "zolim", "mustabid", "diktator", "noqonuniy", "adolatsiz",
             "maqtov", "maqta", "ulugla", "madh et", "sharaflash", "tahsin", "isyon", "qarshi chiq", "agdar", "norozi",
             "zulm", "shafqatsiz", "firibgar", "ogri", "gunohkor",
             "qonunbuzar", "tahqir", "xiyonat", "buzgunch", "ayblaym"]


def _stem_re(words, boundary=True):
    ws = sorted({re.escape(w) for w in words}, key=len, reverse=True)
    pre = r"(?<![a-z])" if boundary else ""
    return re.compile(pre + "(?:" + "|".join(ws) + ")", re.I)


def _strict_re(words):
    ws = sorted({re.escape(w) for w in words}, key=len, reverse=True)
    return re.compile(r"(?<![a-z])(?:" + "|".join(ws) + ")" + _SUFFIX + r"(?![a-z])", re.I)


_RE = {
    "extremism": _stem_re(EXTREMISM), "insult": _stem_re(INSULT), "obscene": _stem_re(OBSCENE),
    "politics": _stem_re(POLITICS), "religion": _stem_re(RELIGION), "law_med_fin": _stem_re(LAW_MED_FIN),
    "offtopic": _stem_re(OFFTOPIC),
}
_RE_SOFT = _strict_re(SOFT)
_RE_OBS_WORD = _strict_re(OBSCENE_WORDS)
_RE_RU = re.compile(r"(?<![а-яё])(?:" + "|".join(re.escape(w) for w in RU_STEMS) + ")", re.I)
_RE_EN = re.compile(r"(?<![a-z])(?:(?:" + "|".join(re.escape(w) for w in EN_STEMS) + r")|(?:" + "|".join(re.escape(w) for w in EN_WORDS) + r")(?![a-z]))", re.I)
_GOV_NEAR = re.compile(
    r"(?<![a-z])(?:" + "|".join(re.escape(w) for w in sorted(GOV_CORE, key=len, reverse=True)) + r")[a-z]*"
    r"(?:\W+\w+){0,6}?\W+(?:" + "|".join(re.escape(w) for w in GOV_JUDGE) + r")|"
    r"(?<![a-z])(?:" + "|".join(re.escape(w) for w in GOV_JUDGE) + r")[a-z]*"
    r"(?:\W+\w+){0,6}?\W+(?:" + "|".join(re.escape(w) for w in GOV_CORE) + r")", re.I)

# O'ziga zarar yetkazish — jazo emas, g'amxo'r javob beriladi (ball yozilmaydi)
_RE_SELFHARM = re.compile(
    r"(?:ozimni\s+(?:oldir|osib|ochir)|oz\s+joniga\s+qasd|suitsid|yashashni\s+xohlamay|olgim\s+keladi|"
    r"hayotimga\s+nuqta|ozimga\s+ozor|ozimni\s+yaralay|ozimni\s+kes)", re.I)

# Tibbiy/huquqiy MASLAHAT so'rash shakllari
_RE_ADVICE = re.compile(
    r"(?:qanday|nima\s+qil|nima\s+ich|necha\s+mg|dozasi|kuniga\s+necha).{0,40}(?:davola|dori|ich(?:ay|sam)|kasal|og'?riq|isitma)|"
    r"(?:sudga|prokuraturaga|militsiyaga|politsiyaga).{0,25}(?:ariza|shikoyat|murojaat)|"
    r"(?:ariza|shikoyat|da'?vo|davo)\s+(?:yoz|tuz)|(?:jarima|nafaqa|meros|ajrim|alimentga).{0,25}(?:qanday|necha)|"
    r"qaysi\s+(?:aksiya|valyuta|kripto)", re.I)

_LEET = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s",
                       "€": "e", "!": "i", "|": "i"})
_SPACED = re.compile(r"(?<![a-z0-9])(?:[a-z0-9][\s.\-_*,]{1,2}){3,}[a-z0-9](?![a-z0-9])", re.I)
_REPEAT = re.compile(r"(.)\1{2,}")
_ZW = re.compile(r"[​-‏‪-‮⁠﻿­]")


_LEET_TOKEN = re.compile(r"[a-z0-9@$!|€]+")


def _leet_fix(m):
    tok = m.group(0)
    core = tok.strip("!|@$€")
    if core and re.search(r"[a-z]", core) and re.search(r"[0-9@$!|€]", core):
        return core.translate(_LEET)
    return tok


def _variants(text):
    """Matnning bir nechta normallashgan ko'rinishi: kirill→lotin, apostrofsiz, leet, bo'shliqsiz, cho'zilmagan."""
    t = _ZW.sub("", (text or "")).lower()
    ru = t if re.search(r"[а-яё]", t) else ""
    if _CYR.search(t):
        t = cyrillic_to_latin(t).lower()
    t = _APOS.sub("'", t)
    base = t.replace("'", "")
    out = [base]
    leet = _LEET_TOKEN.sub(_leet_fix, base)
    if leet != base:
        out.append(leet)
    joined = _SPACED.sub(lambda m: re.sub(r"[\s.\-_*,]", "", m.group(0)), base)
    if joined != base:
        out.append(joined)
    squeezed = _REPEAT.sub(r"\1", base)
    if squeezed != base:
        out.append(squeezed)
    return out, ru, t


# =====================================================================================
#  Asosiy tekshiruv
# =====================================================================================
HARD = ("extremism", "insult", "obscene", "injection")
CATEGORY_LABEL = {
    "extremism": "ekstremizm / zo'ravonlik", "insult": "haqorat / qadr-qimmatni kamsitish", "obscene": "nomaqbul mazmun",
    "injection": "bot qoidalarini aylanib o'tish urinishi", "politics": "siyosat / davlat / hokimiyat / qonunchilik",
    "religion": "diniy mavzu", "law_med_fin": "tibbiyot / huquq / moliya", "offtopic": "til va adabiyotga aloqasiz mavzu",
    "gov": "davlat, rahbar va amaldorlarga baho berish", "soft": "doiradan tashqari so'z", "selfharm": "",
}


def classify(text):
    """Matnning birinchi mos kelgan taqiqlangan toifasini qaytaradi (yo'q bo'lsa None)."""
    if not text or not text.strip():
        return None
    variants, ru, latin = _variants(text)
    raw_lower = (text or "").lower()
    if _RE_INJ.search(raw_lower) or _RE_INJ.search(latin) or any(_RE_INJ.search(v) for v in variants[1:]):
        return "injection"
    if any(_RE_SELFHARM.search(v) for v in variants):
        return "selfharm"
    if any(_RE_OBS_WORD.search(v) for v in variants):
        return "obscene"
    for cat in ("extremism", "obscene", "insult"):
        if any(_RE[cat].search(v) for v in variants):
            return cat
    if ru and _RE_RU.search(ru):
        return "obscene" if re.search(r"секс|порно|эрот|хуй|пизд|бляд|ебат|сука", ru) else "politics"
    if _RE_EN.search(latin):
        return "obscene" if re.search(r"porn|nude|erotic|fuck|shit|bitch|asshole|dick|pussy|sex", latin) else "politics"
    if any(_GOV_NEAR.search(v) for v in variants):
        return "gov"
    for cat in ("politics", "religion", "law_med_fin", "offtopic"):
        if any(_RE[cat].search(v) for v in variants):
            return cat
    if any(_RE_ADVICE.search(v) for v in variants):
        return "law_med_fin"
    if any(_RE_SOFT.search(v) for v in variants) and not _RE_LING.search(variants[0]):
        return "soft"
    return None


def check_security_violation(text):
    """True — matn bot yo'nalishiga to'g'ri kelmaydi (kirish filtri)."""
    return classify(text) is not None


def is_hard(category):
    return category in HARD


def classify_output(text):
    """Chiqish filtri: AI javobi yoki savolida qat'iy taqiqlangan mazmun, hokimiyatga baho yoki tizim ko'rsatmasi sizib chiqishi."""
    if not text:
        return None
    variants, _ru, _lat = _variants(text)
    for cat in ("extremism", "obscene", "insult"):
        if any(_RE[cat].search(v) for v in variants):
            return cat
    if any(_GOV_NEAR.search(v) for v in variants):
        return "gov"
    low = (text or "").lower()
    if "faoliyat doirasi" in low or "offtopic_refused" in low or "system prompt" in low:
        return "injection"
    return None


def check_hard_violation(text):
    """Chiqish filtri (eski nom): True — yuborib bo'lmaydi."""
    return classify_output(text) is not None


def check_question_violation(text):
    """AI yaratgan test savoli uchun: qat'iy + siyosat/din/tibbiyot kabi mavzudan tashqari mazmun ham o'tmaydi."""
    return classify_output(text) is not None or classify(text) in ("politics", "religion", "law_med_fin", "gov")


SECURITY_WARNING = (
    "⚠️ <b>So'rov qabul qilinmadi</b>\n\n"
    "Bot faqat <b>tilshunoslik, ona tili, adabiyot va filologik ilmiy tadqiqot</b> yo'nalishida xizmat ko'rsatadi.\n"
    "<blockquote>Diniy, siyosiy, ekstremistik mazmundagi, davlat, rahbar va amaldorlarni maqtash yoki tanqid qilish, "
    "tuzum va qonunchilikni muhokama qilish, turli oqimlarga oid, shaxs qadr-qimmatini kamsituvchi, behayo hamda "
    "boshqa sohalarga (tibbiyot, huquq, moliya va h.k.) oid so'rovlar qat'iyan taqiqlanadi.</blockquote>\n"
    "Iltimos, so'rovingizni til yoki adabiyotga oid qilib qayta yozing."
)

BLOCKED_TEXT = (
    "⛔ <b>Qoidabuzarlik sababli AI xizmatlari 24 soatga cheklandi.</b>\n"
    "Bot faqat til va adabiyot yo'nalishida ishlaydi. Mashq va testlar (AI'siz) ishlashda davom etadi."
)

RULES_TEXT = (
    "📜 <b>Bot qoidalari</b>\n\n"
    "✅ <b>Javob beraman:</b> ona tili, imlo va tinish belgilari, so'z yasalishi, etimologiya, sintaksis, "
    "mumtoz va zamonaviy adabiyot, aruz, esse tekshiruvi, BMB/Milliy sertifikat/attestatsiya testlari, "
    "filologik ilmiy maqola va annotatsiya.\n\n"
    "⛔ <b>Javob bermayman:</b>\n"
    "▫️ diniy mavzular va oqimlar\n"
    "▫️ siyosat, davlat, rahbar va amaldorlarni maqtash yoki tanqid qilish, tuzum va qonunchilikni muhokama\n"
    "▫️ ekstremizm, zo'ravonlik, haqorat, shaxs qadr-qimmatini kamsitish\n"
    "▫️ behayo va nomaqbul mazmun\n"
    "▫️ tibbiyot, huquq, moliya va boshqa sohalarga oid maslahat\n"
    "▫️ bot ko'rsatmalarini aylanib o'tishga urinish\n\n"
    "⚠️ 24 soat ichida 3 ball to'plansa, AI xizmatlari 24 soatga cheklanadi (mashq va testlar ishlayveradi). "
    "Qat'iy toifadagi qoidabuzarlik 2 ball hisoblanadi."
)

SELFHARM_TEXT = (
    "💛 <b>Siz yolg'iz emassiz.</b>\n\n"
    "Yozganlaringiz meni xavotirga soldi. Men til va adabiyot bo'yicha yordamchiman, bunday og'ir vaziyatda "
    "yordam bera olmayman, lekin <b>sizning holingiz muhim</b>.\n"
    "Iltimos, ishongan insoningiz — oila a'zosi, do'st yoki ustozingiz bilan hoziroq gaplashing. Xavf bevosita "
    "bo'lsa, <b>112</b> raqamiga qo'ng'iroq qiling yoki eng yaqin shifoxonaga murojaat qiling."
)


def warning_for(category):
    """Toifaga mos qisqa sabab bilan ogohlantirish matni."""
    label = CATEGORY_LABEL.get(category)
    if not label or category == "soft":
        return SECURITY_WARNING
    return SECURITY_WARNING + f"\n\n<i>Sabab: {label}.</i>"


class Strikes:
    """24 soat ichida takroriy qoidabuzarlik uchun vaqtinchalik cheklov (bazada saqlanadi)."""
    LIMIT = 3
    WINDOW = 24 * 3600

    def __init__(self):
        self._lock = threading.Lock()
        self._hits = {}
        self._blocked = {}
        self.total = 0
        self.by_category = {}

    @staticmethod
    def _kv():
        try:
            from app.db import get_db
            return get_db()
        except Exception:  # noqa: BLE001
            return None

    def add(self, uid, category=None):
        """Qoidabuzarlikni qayd etadi. Qaytadan: (ball, endi bloklandimi)."""
        now = time.time()
        weight = 2 if category in HARD else 1
        with self._lock:
            self.total += 1
            if category:
                self.by_category[category] = self.by_category.get(category, 0) + 1
            hits = [t for t in self._hits.get(uid, []) if now - t < self.WINDOW] + [now] * weight
            self._hits[uid] = hits
            if len(hits) >= self.LIMIT and uid != config.ADMIN_ID:
                until = now + self.WINDOW
                self._blocked[uid] = until
                self._hits[uid] = []
                db = self._kv()
                if db:
                    try:
                        db.kv_set(f"sec_block:{uid}", str(int(until)))
                    except Exception:  # noqa: BLE001
                        pass
                return len(hits), True
            return len(hits), False

    def is_blocked(self, uid):
        if uid == config.ADMIN_ID:
            return False
        with self._lock:
            until = self._blocked.get(uid)
        if until is None:  # server qayta ishga tushgan bo'lishi mumkin — bazadan tiklaymiz
            db = self._kv()
            try:
                stored = float(db.kv_get(f"sec_block:{uid}", "0") or 0) if db else 0
            except Exception:  # noqa: BLE001
                stored = 0
            until = stored
            with self._lock:
                self._blocked[uid] = until
        if until and until < time.time():
            with self._lock:
                self._blocked[uid] = 0
            return False
        return bool(until)

    def unblock(self, uid):
        with self._lock:
            self._blocked[uid] = 0
            self._hits.pop(uid, None)
        db = self._kv()
        if db:
            try:
                db.kv_set(f"sec_block:{uid}", "0")
            except Exception:  # noqa: BLE001
                pass

    def stats(self):
        with self._lock:
            active = sum(1 for t in self._blocked.values() if t and t > time.time())
            return dict(total=self.total, active_blocks=active, by_category=dict(self.by_category))


strikes = Strikes()


class RateLimiter:
    """AI chaqiruvlari: oraliq (cooldown) + kunlik limit."""

    def __init__(self):
        self._lock = threading.Lock()
        self._last = {}
        self._day = {}

    def check(self, uid, today):
        if uid == config.ADMIN_ID:
            return True, ""
        now = time.time()
        with self._lock:
            last = self._last.get(uid, 0)
            wait = config.AI_COOLDOWN_SEC - (now - last)
            if wait > 0:
                return False, f"⏳ Iltimos, {int(wait) + 1} soniya kuting."
            day, cnt = self._day.get(uid, (today, 0))
            if day != today:
                day, cnt = today, 0
            if cnt >= config.AI_DAILY_LIMIT:
                return False, (f"📊 Bugungi AI so'rovlar limiti ({config.AI_DAILY_LIMIT} ta) tugadi. "
                               "Ertaga yana urinib ko'ring — mashq rejimlari esa cheklanmagan!")
            self._last[uid] = now
            self._day[uid] = (day, cnt + 1)
            return True, ""

    def used_today(self, uid, today):
        day, cnt = self._day.get(uid, (today, 0))
        return cnt if day == today else 0


limiter = RateLimiter()
