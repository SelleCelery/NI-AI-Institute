#!/usr/bin/env python3
"""Structural preflight for the public navigator; not a publication-rights audit."""
import argparse
import datetime
import json
import re
import shutil
import subprocess
import struct
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
SITE = (
    "navigator/index.html", "navigator/assets/app.js", "navigator/assets/style.css",
    "navigator/assets/ogp.png", "navigator/assets/reader_storage.js",
    "navigator/data/catalog.js", "navigator/data/editorial.js",
    "navigator/data/learning.js", "navigator/data/manual_catalog.js",
)
TRACKED = set(SITE) | {
    ".gitattributes", ".gitignore", "README.md", "scripts/validate_public.py",
    ".github/workflows/pages.yml", "scripts/reader_contract.json", "scripts/test_reader_storage.js",
}
OGP_PATH = "navigator/assets/ogp.png"
PAGE_URL = "https://sellecelery.github.io/NI-AI-Institute/navigator/"
OGP_URL = PAGE_URL + "assets/ogp.png"
BASE_FIELDS = set("id title url date source theme topics axes series series_status short source_status classification chapter url_check archive_source_status recommendation_hold".split())
MANUAL_FIELDS = set("id title url date source theme series short".split())
EDIT_FIELDS = set("importance readability summary form audience moods color claim_status display_candidate reading_state theme topics axes classification content_note craft short science_note related_ids dialogue recommendation_hold series series_status axis_pending".split())
SEED_FIELDS = set("id source_ids title seed premise limit alpha beta gamma related spoiler beta_paths gamma_paths science_note".split())
QUESTION_FIELDS = set("question options correct explanation".split())
PATH_FIELDS = QUESTION_FIELDS | set("id label context added limit target_seed_id".split())
HOLD_TITLE = re.compile(r"冥府局|転生課|非公開用|非公開ログ|限定公開")

def require(condition, message):
    if not condition:
        raise ValueError(message)

def only(obj, allowed, where, required=()):
    require(isinstance(obj, dict), f"{where}: expected object")
    require(not (set(obj)-set(allowed)), f"{where}: unexpected field(s): {sorted(set(obj)-set(allowed))}")
    require(set(required) <= set(obj), f"{where}: missing field(s)")

def list_of(value, where):
    require(isinstance(value, list), f"{where}: expected array")
    return value

def unique(values, where):
    require(len(values) == len(set(values)), f"{where}: duplicate")
    return set(values)

def strict_pairs(pairs):
    obj = {}
    for key, val in pairs:
        require(key not in obj, "Duplicate JSON key")
        obj[key] = val
    return obj

def load_data(name, variable):
    text = (ROOT / ("navigator/data/" + name)).read_text(encoding="utf-8")
    prefix = f"window.{variable} = "
    text = text.strip()
    require(text.startswith(prefix) and text.endswith(";"), f"{name}: expected JSON assignment")
    return json.loads(text[len(prefix):-1], object_pairs_hook=strict_pairs,
                      parse_constant=lambda _: (_ for _ in ()).throw(ValueError("Nonfinite JSON value")))

def validate_article(a, manual=False):
    only(a, MANUAL_FIELDS if manual else BASE_FIELDS, "article",
         ("id","title","url","date","source") if manual else ("id","title","url","date","source","source_status"))
    i, title, url, source, date = (a[k] for k in ("id","title","url","source","date"))
    require(all(isinstance(v,str) and v.strip() for v in (i,title,url,source)), "Missing article identity")
    require(not HOLD_TITLE.search(title), f"{i}: publication boundary needs review")
    require(manual or a["source_status"] == "publish", f"{i}: not marked publish")
    require(not manual or source == "note", f"{i}: manual entries must be note")
    if date is not None or manual:
        require(isinstance(date,str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}",date), f"{i}: invalid date")
        datetime.date.fromisoformat(date)
    u = urlsplit(url)
    require(u.scheme == "https" and not u.query and not u.fragment and
            not u.username and not u.password and not u.port, f"{i}: invalid URL")
    if source == "note":
        require(re.fullmatch(r"n[0-9a-f]{12}",i) and url == f"https://note.com/selle_celery/n/{i}", f"{i}: note ID/URL mismatch")
    elif source == "エキサイト":
        require(re.fullmatch(r"excite:\d+",i) and url == f"https://celery.exblog.jp/{i.split(':')[1]}/",
                f"{i}: excite ID/URL mismatch")
        require(a.get("archive_source_status") == "unknown" and str(a.get("url_check","")).startswith("Human報告："),
                f"{i}: missing publication confirmation provenance")
    elif source in ("はてな表","はてな裏"):
        host = "scientific-ontology.com" if source == "はてな表" else "blogsub.scientific-ontology.com"
        require(u.netloc == host and u.path.startswith("/entry/") and len(u.path) > 7 and
                i == f"hatena:{host}:{u.path[7:]}", f"{i}: hatena ID/URL mismatch")
    else:
        raise ValueError(f"{i}: unknown source")
    if manual:
        require(all(isinstance(a.get(k,""),str) for k in ("theme","series")) and
                isinstance(a.get("short",False),bool), f"{i}: invalid manual metadata")

def refs(values, allowed, where):
    require(isinstance(values,list) and all(isinstance(v,str) and v in allowed for v in values),
            f"{where}: unknown reference")

def question(q, where, path=False):
    only(q, PATH_FIELDS if path else QUESTION_FIELDS, where, QUESTION_FIELDS)
    opts = list_of(q["options"], where)
    require(len(opts)>=2 and all(isinstance(x,str) and x.strip() for x in opts) and
            type(q["correct"]) is int and 0 <= q["correct"] < len(opts), f"{where}: invalid answer")
    require(all(isinstance(q[k],str) and q[k].strip() for k in ("question","explanation")), f"{where}: empty question")

def science(note, where):
    only(note, {"label","summary","terms","conditions","status"}, where, ("label","summary","terms"))
    for t in list_of(note["terms"],where):
        only(t, {"term","use","caution"},where,("term","use","caution"))


class ShareMetadata(HTMLParser):
    """Read metadata that a crawler can obtain without running JavaScript."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_head = False
        self.values = {}

    def handle_starttag(self, tag, attrs):
        if tag == "head":
            self.in_head = True
        if not self.in_head:
            return
        a = dict(attrs)
        if tag == "meta":
            key = a.get("property") or a.get("name")
            if key and (key.startswith(("og:", "twitter:")) or key == "description"):
                require(key not in self.values, f"Duplicate metadata: {key}")
                self.values[key] = a.get("content", "")
        elif tag == "link" and a.get("rel") == "canonical":
            require("canonical" not in self.values, "Duplicate canonical URL")
            self.values["canonical"] = a.get("href", "")

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False


def validate_share_metadata(html):
    parser = ShareMetadata()
    parser.feed(html)
    v = parser.values
    expected = {
        "canonical": PAGE_URL, "og:url": PAGE_URL,
        "og:type": "website", "og:locale": "ja_JP",
        "og:image": OGP_URL, "og:image:type": "image/png",
        "og:image:width": "1200", "og:image:height": "630",
        "twitter:card": "summary_large_image", "twitter:image": OGP_URL,
    }
    for key, value in expected.items():
        require(v.get(key) == value, f"Share metadata mismatch: {key}")
    for key in ("description", "og:title", "og:site_name", "og:description",
                "og:image:alt", "twitter:title", "twitter:description", "twitter:image:alt"):
        require(bool(v.get(key, "").strip()), f"Missing share metadata: {key}")
    require(v["description"] == v["og:description"] == v["twitter:description"],
            "Share descriptions differ")
    require(v["og:title"] == v["twitter:title"], "Share titles differ")
    require(v["og:image:alt"] == v["twitter:image:alt"], "Share image descriptions differ")


def validate_reader_contract(c, l):
    """Append-only published IDs. A removal needs an explicit reviewed migration, not silent pruning."""
    path = "scripts/reader_contract.json"
    contract = json.loads((ROOT/path).read_text(encoding="utf-8"), object_pairs_hook=strict_pairs)
    require(contract.get("version") == 1, "Unsupported reader contract")
    require(contract["storage_key"] == "ni-ai-navigator-preview-v03-reader", "Reader storage key changed")
    require(contract["card_prefix"] == contract["storage_key"] + ":save-card:", "Save-card prefix changed")
    require(contract["schemas"] == ["ni-reader-state-0.1", "ni-reader-state-0.2"], "Reader schemas changed without migration review")
    aliases = c.get("id_aliases", {})
    ids = {a["id"] for a in c["articles"]}
    protected = unique(contract["article_ids"], "Reader contract article IDs")
    require(ids <= protected, "Reader contract must append newly published base article IDs")
    require(protected <= ids | set(aliases), "Published article ID disappeared without an explicit alias")
    require(aliases == contract["article_aliases"], "Reader contract article aliases do not match catalog")
    current = {s["id"]: {f: sorted(p["id"] for p in s[f]) for f in ("beta_paths", "gamma_paths")}
               for s in l["seeds"]}
    require(current == contract["seed_paths"], "Reader contract: card/path IDs changed; append new IDs, never silently remove old IDs")
    episodes = {str(e["number"]): e["id"] for e in l["story"]["episodes"]}
    require(episodes == contract["story_episodes"], "Reader contract: story reading-number mapping changed")
    # With the full reachable history (Pages checkout uses fetch-depth: 0), compare
    # every earlier committed version. This also checks a staged or unstaged update.
    history = subprocess.check_output(["git", "log", "--full-history", "--format=%H", "HEAD", "--", path], cwd=ROOT).decode().splitlines()
    for rev in history:
        result = subprocess.run(["git", "show", f"{rev}:{path}"], cwd=ROOT, capture_output=True)
        require(result.returncode == 0, "Reader contract was removed from history")
        old = json.loads(result.stdout)
        for key in ("version", "storage_key", "card_prefix", "schemas"):
            require(old[key] == contract[key], f"Reader contract history: {key} changed")
        require(set(old["article_ids"]) <= protected, "Reader contract history: article ID removed")
        for source, target in old["article_aliases"].items():
            require(contract["article_aliases"].get(source) == target, "Reader contract history: alias removed or reassigned")
        for seed, fields in old["seed_paths"].items():
            require(seed in current, f"Reader contract history: card {seed} removed")
            for f, values in fields.items():
                require(set(values) <= set(current[seed][f]), f"Reader contract history: {seed}/{f} path removed")
        for n, article in old["story_episodes"].items():
            require(episodes.get(n) == article, f"Reader contract history: story episode {n} reassigned")
    subprocess.run(["node", str(ROOT/"scripts/test_reader_storage.js")], cwd=ROOT, check=True)
    print("PASS: reader contract (published IDs, paths, storage format and available Git history).")


def run():
    # Git paths, not a recursive copy of the working directory.
    paths = subprocess.check_output(["git","ls-files","-z"],cwd=ROOT).decode("utf-8").split("\0")
    actual = set(filter(None, paths))
    require(actual == TRACKED, f"Tracked path mismatch: extra={sorted(actual-TRACKED)}, missing={sorted(TRACKED-actual)}")
    for path in TRACKED:
        f=ROOT/path
        require(f.is_file() and not f.is_symlink() and f.resolve().is_relative_to(ROOT),
                f"{path}: missing or unsafe file")
        raw=f.read_bytes()
        if path == OGP_PATH:
            require(len(raw) >= 33 and raw[:16] == b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR",
                    f"{path}: invalid PNG header")
            require(struct.unpack(">II", raw[16:24]) == (1200, 630),
                    f"{path}: expected 1200 x 630 pixels")
        else:
            raw.decode("utf-8")
            require(b"\r" not in raw and b"\0" not in raw, f"{path}: use UTF-8/LF text")
    for path in SITE:
        if path.endswith(".js"):
            subprocess.run(["node","--check",str(ROOT/path)],check=True)
    c = load_data("catalog.js","NI_CATALOG")
    m = load_data("manual_catalog.js","NI_MANUAL_CATALOG")
    e = load_data("editorial.js","NI_EDITORIAL")
    l = load_data("learning.js","NI_LEARNING")
    only(c,{"articles","guides","hubs","id_aliases"},"catalog",("articles","guides","hubs"))
    only(m,{"articles"},"manual",("articles",))
    articles = list_of(c["articles"],"articles")
    manual = list_of(m["articles"],"manual articles")
    for a in articles:
        validate_article(a)
    for a in manual:
        validate_article(a,True)
    ids = unique([a["id"] for a in articles],"base IDs")
    unique([a["url"] for a in articles],"base URLs")
    manual_ids = unique([a["id"] for a in manual],"manual IDs")
    unique([a["url"] for a in manual],"manual URLs")
    # Same ID in manual and base is intentional: base wins after editorial import.
    all_ids = ids | manual_ids
    for g in ("guides","hubs"):
        rows=list_of(c[g],g)
        unique([row["id"] for row in rows],g)
        for row in rows:
            only(row,{"id","members"},g,("id","members"))
            refs([row["id"]],ids,g)
            refs(row["members"],ids,g)
    for old,new in c.get("id_aliases",{}).items():
        require(old not in all_ids and new in ids, "Invalid article alias")
    require(isinstance(e,dict), "editorial: expected object")
    refs(list(e),ids,"editorial")
    event_count=0
    for i,r in e.items():
        only(r,EDIT_FIELDS,i,("summary","reading_state","importance"))
        if "related_ids" in r:
            refs(r["related_ids"],all_ids,i)
        if "science_note" in r:
            science(r["science_note"],i)
        if "dialogue" in r:
            d=r["dialogue"]
            only(d,{"models","overview","coverage","events"},i,("events",))
            for order,event in enumerate(list_of(d["events"],i),1):
                only(event,{"order","kind","summary","change","source"},i,("order","kind","summary","change","source"))
                require(event["order"] == order, f"{i}: dialogue order")
                src=event["source"]
                only(src,{"article_id","anchor","anchor_status"},i,("article_id","anchor"))
                require(src["article_id"]==i,f"{i}: dialogue source mismatch")
                event_count+=1
    only(l,{"schema","seeds","story","so_url","spec_version","learning_note"},"learning",("seeds","story","so_url"))
    require(l["so_url"]=="https://sellecelery.github.io/Scientific-Ontology/navigator/","Unexpected SO URL")
    seeds=list_of(l["seeds"],"seeds")
    seed_ids=unique([r["id"] for r in seeds],"seed IDs")
    for r in seeds:
        only(r,SEED_FIELDS,r["id"],("id","source_ids","related","alpha","beta_paths","gamma_paths"))
        refs(r["source_ids"],all_ids,r["id"])
        require(bool(r["source_ids"]),f'{r["id"]}: no source')
        refs(r["related"],all_ids,r["id"])
        question(r["alpha"],r["id"])
        if "science_note" in r:
            science(r["science_note"],r["id"])
        for k in ("beta_paths","gamma_paths"):
            paths=list_of(r[k],r["id"])
            unique([x["id"] for x in paths],r["id"]+k)
            for x in paths:
                question(x,r["id"],True)
                if "target_seed_id" in x:
                    refs([x["target_seed_id"]],seed_ids,r["id"])
    story=l["story"]
    only(story,{"title","base_id","episodes","basis","craft"},"story",("base_id","episodes"))
    refs([story["base_id"]],ids,"story")
    for ep in list_of(story["episodes"],"episodes"):
        only(ep,{"id","number","title","branch","concept","before","after","note"},"episode",("id","number"))
        refs([ep["id"]],ids,"episode")
    validate_reader_contract(c, l)
    html=(ROOT/"navigator/index.html").read_text(encoding="utf-8")
    validate_share_metadata(html)
    expected=["data/catalog.js","data/manual_catalog.js","data/editorial.js","data/learning.js","assets/reader_storage.js","assets/app.js"]
    require(re.findall(r'<script\s+src="([^"]+)"',html)==expected,"Unexpected HTML script reference or order")
    require('<link rel="stylesheet" href="assets/style.css">' in html,"Stylesheet reference missing")
    require("公開プレビュー" in html and "公開Repositoryには置かないでください" not in html,"Public label mismatch")
    print(f"PASS: {len(ids)} base articles, {len(manual_ids-ids)} new manual entries, {len(e)} editorial records, {len(seeds)} cards, {event_count} dialogue items.")
    print("Structural and reader compatibility checks only; no URL reachability, rights, semantic or general publication-history audit.")

def build():
    dest=ROOT/"_build/pages"
    require(not dest.exists(),"Build destination exists; choose a fresh checkout or move the old build manually.")
    dest.mkdir(parents=True)
    for rel in SITE:
        target=dest/rel
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(ROOT/rel,target)
    (dest/"index.html").write_text(
        '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>自然・人工知能研究所</title></head><body><main><h1>自然・人工知能研究所</h1><p>物語、科学、哲学、AIの文章ナビゲーター。</p><p><a href="navigator/">知恵の小径を開く</a></p><p>公開プレビュー・継続増補中</p></main></body></html>\n',
        encoding="utf-8",newline="\n")
    require({str(f.relative_to(dest)).replace("\\","/") for f in dest.rglob("*") if f.is_file()}==set(SITE)|{"index.html"},
            "Unexpected output path")
    print(f"Pages artifact created: _build/pages ({len(SITE)+1} files)")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build",action="store_true")
    args=parser.parse_args()
    try:
        run()
        if args.build:
            build()
    except (ValueError,KeyError,TypeError,OSError,subprocess.CalledProcessError) as err:
        raise SystemExit(f"FAIL: {err}")
