#!/usr/bin/env python3
"""يسحب عناوين الأخبار من خلاصات RSS ويحفظها في site/data/news.json"""
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

OUTPUT = Path(__file__).parent / "site" / "data" / "news.json"
MAX_AGE = timedelta(days=7)
PER_CATEGORY = 60
PER_SOURCE = 6  # أقصى عدد أخبار من مصدر واحد في كل قسم


def google_news(query):
    params = {"q": query + " when:3d", "hl": "ar", "gl": "EG", "ceid": "EG:ar"}
    return "https://news.google.com/rss/search?" + urllib.parse.urlencode(params)


# مواقع ليها خلاصة أخبار مباشرة: (اسم المصدر، اللينك)
DIRECT = [
    ("جريدة حابي", "https://hapijournal.com/category/%D8%B9%D9%82%D8%A7%D8%B1%D8%A7%D8%AA/feed/"),
    ("جريدة حابي", "https://hapijournal.com/feed/"),
    ("جريدة العقارية", "https://aleqaria.com.eg/rss"),
    ("عقار 24", "https://aqaar24.com/feed/"),
    ("الاقتصادي نيوز", "https://eleqtisadenews.com/feed/"),
    ("الاقتصادي المصري", "https://masreconomist.com/feed/"),
    ("Enterprise", "https://enterprise.news/feed/"),
    ("Daily News Egypt", "https://www.dailynewsegypt.com/feed/"),
    ("Invest-Gate", "https://invest-gate.me/feed/"),
    ("EGX Hub", "https://egxhub.com/feed/"),
]

# مواقع بنجيب عناوينها عن طريق أخبار جوجل: (اسم المصدر، الدومين)
VIA_GOOGLE = [
    ("جريدة المال", "almalnews.com"),
    ("جريدة البورصة", "alborsaanews.com"),
    ("مصراوي", "masrawy.com"),
    ("بوابة الشروق", "shorouknews.com"),
    ("المصري اليوم", "almasryalyoum.com"),
    ("اليوم السابع", "youm7.com"),
    ("اقتصاد الشرق", "asharqbusiness.com"),
    ("آراب فاينانس", "arabfinance.com"),
    ("وزارة الإسكان", "mhuc.gov.eg"),
    ("مجلس الوزراء", "cabinet.gov.eg"),
    ("البنك المركزي المصري", "cbe.org.eg"),
]
TOPICS = ["عقارات OR الإسكان", "الاقتصاد OR البورصة OR الذهب"]


# مصادر عالمية بالإنجليزي، بتتعرض في قسم "عالمي"
GLOBAL = [
    ("CNBC", "https://www.cnbc.com/id/10000664/device/rss/rss.html"),
    ("CNBC", "https://www.cnbc.com/id/20910258/device/rss/rss.html"),
    ("CNBC", "https://www.cnbc.com/id/10000115/device/rss/rss.html"),
    ("Financial Times", "https://www.ft.com/markets?format=rss"),
    ("MarketWatch", "https://feeds.content.dowjones.io/public/rss/mw_topstories"),
    ("Wall Street Journal", "https://feeds.content.dowjones.io/public/rss/RSSMarketsMain"),
    ("The Economist", "https://www.economist.com/finance-and-economics/rss.xml"),
    ("Investing.com", "https://www.investing.com/rss/news_25.rss"),
    ("Investing.com", "https://www.investing.com/rss/news_11.rss"),
    ("Nasdaq", "https://www.nasdaq.com/feed/rssoutbound?category=Markets"),
    ("Seeking Alpha", "https://seekingalpha.com/market_currents.xml"),
    ("Federal Reserve", "https://www.federalreserve.gov/feeds/press_monetary.xml"),
    ("European Central Bank", "https://www.ecb.europa.eu/rss/press.html"),
]


def feeds():
    yield from DIRECT
    for name, domain in VIA_GOOGLE:
        for topic in TOPICS:
            extra = " مصر" if domain == "asharqbusiness.com" else ""
            yield name, google_news(f"site:{domain} {topic}{extra}")
    # أخبار عن الجهات الرسمية من أي مصدر
    yield None, google_news('"هيئة المجتمعات العمرانية" OR "وزارة الإسكان"')
    yield None, google_news("عقارات مصر")


def words(pattern):
    return re.compile(pattern, re.IGNORECASE)


SKIP = words(r"مباراة|الدوري|كأس |منتخب|الأهلي والزمالك|مصرع|حريق|جريمة|الصفحة الرئيسية|للبيع في |للإيجار في ")
# أسماء بنوك فيها كلمة "الإسكان" أو "العقاري" ومش أخبار عقارية
BANKS = words(r"بنك التعمير والإسكان|بنك الإسكان|البنك العقاري")
# الترتيب مهم: أول قسم ينطبق هو اللي بيتاخد
CATEGORIES = [
    ("realestate", words(r"عقار|الإسكان|إسكان|شقق|شقة|وحدات سكنية|الوحدات السكنية|أراضي|الأراضي|المطور|مطورين|"
                         r"التطوير العمراني|المجتمعات العمرانية|المدن الجديدة|كمبوند|سكن لكل|"
                         r"real estate|\bpropert(y|ies)\b|\bhousing\b")),
    ("gold", words(r"(?<!\w)(?:و|ب)?(?:ال|لل)?(?:ذهب)(?!\w)|عيار (?:18|21|24)|(?:سعر|أسعار) (?:الدولار|العملات|اليورو|الريال)|"
                   r"\bgold\b|exchange rate")),
    ("markets", words(r"بورصة|البورصة|الأسهم|أسهم شركة|سهم |EGX|\bstocks?\b|\bshares\b")),
    ("economy", words(r"اقتصاد|استثمار|مستثمر|بنك|البنك|المركزي|التضخم|الجنيه|الفائدة|صادرات|الصادرات|واردات|"
                      r"الموازنة|الضرائب|الضريبة|المالية|صناعة|الصناعة|econom|invest|\bbank|inflation|\bEGP\b")),
]


# مواقع اسمها طالع على شكل عنوان إنترنت، غالباً مش مصادر معروفة
ADDRESS = words(r"https?:|www\.|\.(com|net|org|info|news|eg)\b")
KNOWN_DOMAIN_NAMES = {"Investing.com"}
MIN_WORDS = 4  # أقل من كده بيبقى غالباً عنوان قسم مش خبر


def classify(title):
    if len(title.split()) < MIN_WORDS or SKIP.search(title):
        return None
    text = BANKS.sub("بنك", title)
    return next((name for name, pattern in CATEGORIES if pattern.search(text)), None)


def parse_date(text):
    try:
        return parsedate_to_datetime(text)
    except (TypeError, ValueError):
        return datetime.fromisoformat(text)  # صيغة Investing.com


def parse_feed(data, source, world=False):
    items = []
    for node in ET.fromstring(data.strip()).iter("item"):
        title = (node.findtext("title") or "").strip()
        url = (node.findtext("link") or "").strip()
        try:
            date = parse_date((node.findtext("pubDate") or "").strip())
        except (TypeError, ValueError):
            continue
        if date.tzinfo is None:
            date = date.replace(tzinfo=timezone.utc)
        publisher = (node.findtext("source") or "").strip()
        name = source or publisher
        # أخبار جوجل بتضيف اسم المصدر في آخر العنوان
        if publisher and title.endswith(" - " + publisher):
            title = title[: -len(publisher) - 3].strip()
        if publisher in ("Facebook", "Instagram", "TikTok"):
            continue
        if not source and publisher not in KNOWN_DOMAIN_NAMES and ADDRESS.search(publisher):
            continue
        name = {"Masrawy": "مصراوي"}.get(name, name)
        # بعض المواقع بتكرر اسمها جوه العنوان
        title = re.sub(r"\s*\|\s*مصراوي$", "", title)
        category = "global" if world else classify(title)
        title = " ".join(title.split())
        if category and url.startswith("http"):
            item = {"title": title, "url": url, "source": name,
                    "category": category, "date": date.astimezone(timezone.utc).isoformat()}
            if world:
                item["lang"] = "en"
            items.append(item)
    return items


def fetch(feed):
    source, url, *world = feed
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (news-reader)"})
        with urllib.request.urlopen(request, timeout=30) as response:
            return parse_feed(response.read(), source, bool(world))
    except Exception as error:  # مصدر واقع ما يوقفش الباقي
        print(f"FAILED {source}: {error}", file=sys.stderr)
        return []


def main():
    now = datetime.now(timezone.utc)
    with ThreadPoolExecutor(6) as pool:
        everything = [*feeds(), *((name, url, True) for name, url in GLOBAL)]
        collected = [item for items in pool.map(fetch, everything) for item in items]

    collected.sort(key=lambda i: i["date"], reverse=True)
    seen, per_source, per_category, kept = set(), Counter(), Counter(), []
    for item in collected:
        title_key = "".join(item["title"].split())
        source_key = (item["source"], item["category"])
        age = now - datetime.fromisoformat(item["date"])
        if age < -timedelta(hours=1):  # تاريخ في المستقبل
            continue
        if (title_key in seen or age > MAX_AGE or per_source[source_key] >= PER_SOURCE
                or per_category[item["category"]] >= PER_CATEGORY):
            continue
        seen.add(title_key)
        per_source[source_key] += 1
        per_category[item["category"]] += 1
        kept.append(item)

    if not kept:
        sys.exit("No news fetched; keeping the old file.")
    OUTPUT.write_text(json.dumps({"updated": now.isoformat(), "items": kept}, ensure_ascii=False, indent=1),
                      encoding="utf-8")
    print(f"Saved {len(kept)} items", dict(per_category))
    print(dict(Counter(i["source"] for i in kept)))


if __name__ == "__main__":
    main()
