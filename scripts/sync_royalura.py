#!/usr/bin/env python3
"""
Henter og strukturerer jaktprøveresultater (2024–2026) fra Royalura.com
til et rent, søkbart JSON-format for resultatportalen.

Bruk:
    python3 scripts/sync_royalura.py
"""

import json
import os
import re
import urllib.request
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / ".cache_html"
OUT_FILE = ROOT / "data" / "results.json"

SOURCES = [
    # 2026 (nyeste først)
    (2026, "Høyfjell høst", "Høst 2026", "https://royalura.com/resultater/AArets%20res/Host2026.htm"),
    (2026, "Skog", "Skog 2026", "https://royalura.com/resultater/AArets%20res/Skog2026.htm"),
    (2026, "Lavland", "Lavland 2026", "https://royalura.com/resultater/AArets%20res/Lavland2026.htm"),
    (2026, "Høyfjell vinter", "Vinter 2026", "https://royalura.com/resultater/AArets%20res/Vinter2026.htm"),
    # 2025
    (2025, "Høyfjell høst", "Høst 2025", "https://royalura.com/resultater/Host2025.htm"),
    (2025, "Skog", "Skog 2025", "https://royalura.com/resultater/Skog2025.htm"),
    (2025, "Lavland", "Lavland 2025", "https://royalura.com/resultater/Lavland2025.htm"),
    (2025, "Høyfjell vinter", "Vinter 2025", "https://royalura.com/resultater/Vinter2025.htm"),
    # 2024
    (2024, "Høyfjell høst", "Høst 2024", "https://royalura.com/resultater/Host2024.htm"),
    (2024, "Skog", "Skog 2024", "https://royalura.com/resultater/Skog2024.htm"),
    (2024, "Lavland", "Lavland 2024", "https://royalura.com/resultater/Lavland2024.htm"),
    (2024, "Høyfjell vinter", "Vinter 2024", "https://royalura.com/resultater/Vinter2024.htm"),
]

BREED_NORM = {
    "IRSH": "ISRH",
    "KM": "KLM",
    "GM": "GML",
    "BFP": "BFP",
    "BF": "BFP",
    "V": "KV",
}

VALID_BREEDS = {
    "ES", "IS", "GS", "P", "B", "KV", "SV", "LV",
    "KLM", "GML", "ISRH", "BFP", "BB", "SLSV", "WK", "WL", "W",
    "DP", "KP", "SH", "BR", "IT", "VI", "VU", "ST"
}

IGNORE_HDR_PATTERNS = [
    "Til nå er det lagt ut",
    "Gå tilbake",
    "RESULTATER ",
    "Også denne",
    "Lykke til",
    "Vennligst gi",
    "En * foran",
    "prøver:",
]


def clean(s: str) -> str:
    if not s:
        return ""
    s = s.replace("\xa0", " ").replace("\r", " ").replace("\n", " ")
    s = re.sub(r"\s+", " ", s).strip()
    return s


class TableExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.in_tr = False
        self.in_cell = False
        self.cur_row = []
        self.cur_cell = []

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        if t == "tr":
            self.in_tr = True
            self.cur_row = []
        elif t in ("td", "th") and self.in_tr:
            self.in_cell = True
            self.cur_cell = []

    def handle_endtag(self, tag):
        t = tag.lower()
        if t in ("td", "th") and self.in_cell:
            self.in_cell = False
            self.cur_row.append(clean(" ".join(self.cur_cell)))
        elif t == "tr" and self.in_tr:
            self.in_tr = False
            if any(c != "" for c in self.cur_row):
                self.rows.append(self.cur_row)

    def handle_data(self, data):
        if self.in_cell:
            self.cur_cell.append(data)


def fetch_html(url: str, cache_name: str) -> str:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cached = CACHE_DIR / cache_name
    if not cached.exists():
        req = urllib.request.Request(url, headers={"User-Agent": "Royalura-Resultater-Sync/1.0"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read()
        cached.write_bytes(raw)
    else:
        raw = cached.read_bytes()
    # Detect UTF-8 vs legacy FrontPage windows-1252 cleanly
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("windows-1252", errors="replace")


def parse_all():
    all_trials = []
    all_results = []
    quality_issues = []

    for year, gren, season, url in SOURCES:
        fname = url.split("/")[-1]
        text = fetch_html(url, f"{year}_{fname}")
        parser = TableExtractor()
        parser.feed(text)

        current_trial = None
        trial_cnt = 0
        res_cnt = 0

        for row in parser.rows:
            non_empty = [c for c in row if c != ""]
            if not non_empty:
                continue

            if len(non_empty) == 1:
                hdr = non_empty[0]
                if any(p.lower() in hdr.lower() for p in IGNORE_HDR_PATTERNS):
                    continue
                if (":" in hdr or str(year) in hdr or "AVLYST" in hdr.upper()) and 8 < len(hdr) < 190:
                    complete = hdr.startswith("*")
                    cancelled = "AVLYST" in hdr.upper()
                    hdr_clean = hdr.lstrip("*").strip()
                    if cancelled:
                        hdr_clean = re.sub(r":?\s*AVLYST.*$", "", hdr_clean, flags=re.I).strip()
                    hdr_clean = hdr_clean.rstrip(":").strip().replace("`", "'")
                    current_trial = {
                        "id": len(all_trials),
                        "y": year,
                        "name": hdr_clean,
                        "gren": gren,
                        "season": season,
                        "complete": complete,
                        "cancelled": cancelled,
                    }
                    all_trials.append(current_trial)
                    trial_cnt += 1
                    continue

            if len(row) >= 5 and current_trial is not None:
                c0, c1, c2, c3, c4 = row[0], row[1], row[2], row[3], row[4]
                if not c0 or not c4:
                    continue

                # Skip team-level NM-lag rows
                if re.search(r"\bNM[\s\-]*lag\b", c4, re.I) and "individuelt" not in c4.lower():
                    continue
                if c4.lower() == "uplassert" and not c1 and not c2:
                    continue
                # Skip summary point rows
                if re.match(r"^\d+\s*poeng$", c3, re.I) and not c1 and not c2:
                    continue

                c0 = c0.replace("`", "'")
                c1 = c1.replace("`", "'")
                parts = c0.split(" ", 1)
                breed = ""
                dog = c0
                if len(parts) > 1 and parts[0].upper() in (VALID_BREEDS | set(BREED_NORM.keys())):
                    b_raw = parts[0].upper()
                    if b_raw in BREED_NORM and BREED_NORM[b_raw] != b_raw:
                        quality_issues.append({
                            "type": "Rasekode-variant",
                            "detail": f"«{b_raw}» normalisert til «{BREED_NORM[b_raw]}» for {parts[1]}",
                            "trial": current_trial["name"],
                            "file": f"{season} ({fname})",
                        })
                    breed = BREED_NORM.get(b_raw, b_raw)
                    dog = parts[1].strip()
                else:
                    quality_issues.append({
                        "type": "Manglende rasekode",
                        "detail": f"Ingen rasekode foran «{c0}»",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })

                # Handle NM-lag individuelt shifted columns
                if "individuelt" in c4.lower() and re.match(r"^(NO|SE|DK|FI)\d+/\d+$", c1, re.I):
                    reg = c1
                    owner = c2
                    sire, dam = "", ""
                else:
                    sire, dam = "", ""
                    if " - " in c1:
                        sire, dam = [x.strip() for x in c1.split(" - ", 1)]
                    elif "-" in c1:
                        sire, dam = [x.strip() for x in c1.split("-", 1)]
                    else:
                        sire = c1
                    reg = c2
                    owner = c3

                if not reg:
                    quality_issues.append({
                        "type": "Manglende reg.nr",
                        "detail": f"{breed} {dog} mangler registreringsnummer",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })
                elif re.match(r"^NONO", reg, re.I):
                    quality_issues.append({
                        "type": "Tastefeil i reg.nr",
                        "detail": f"«{reg}» på {breed} {dog} (dobbel NO)",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })
                elif re.search(r"[a-z]", reg) and re.match(r"^(NO|SE|DK|FI)", reg, re.I):
                    quality_issues.append({
                        "type": "Tastefeil i reg.nr",
                        "detail": f"«{reg}» på {breed} {dog} (bokstav i talldel)",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })
                elif not re.match(
                    r"^(NO|SE|DK|FI|N|S|LOE|CLP|LOSH|NHSB|VDH|KC|AKC|LOI|LOF|IS|SHSB|ROI|MET|JR|ZB|RRC|REG|EST|LV|LT|PKR|CMKU|HR|SLR|COR|DPSZ|ZB)[A-Z0-9/\-\.\s]+$",
                    reg,
                    re.I,
                ):
                    quality_issues.append({
                        "type": "Uvanlig reg.nr-format",
                        "detail": f"«{reg}» på {breed} {dog}",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })

                if (not sire or not dam) and "individuelt" not in c4.lower():
                    quality_issues.append({
                        "type": "Manglende foreldre",
                        "detail": f"{breed} {dog} ({reg or 'uten reg.nr'}) mangler far/mor",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })

                all_results.append([
                    current_trial["id"],
                    breed,
                    dog,
                    sire,
                    dam,
                    reg,
                    owner,
                    c4,
                ])
                res_cnt += 1

        print(f"{season:14s}: {trial_cnt:3d} prøver, {res_cnt:4d} resultatrader")

    # Cross-year backfill of missing breed/pedigree by reg.nr
    reg_info = {}
    for r in all_results:
        reg = r[5].strip().upper()
        if reg and len(reg) >= 6:
            if reg not in reg_info:
                reg_info[reg] = {"breed": r[1], "sire": r[3], "dam": r[4]}
            else:
                if not reg_info[reg]["breed"] and r[1]:
                    reg_info[reg]["breed"] = r[1]
                if not reg_info[reg]["sire"] and r[3]:
                    reg_info[reg]["sire"] = r[3]
                if not reg_info[reg]["dam"] and r[4]:
                    reg_info[reg]["dam"] = r[4]

    backfilled = 0
    for r in all_results:
        reg = r[5].strip().upper()
        if reg in reg_info:
            if not r[1] and reg_info[reg]["breed"]:
                r[1] = reg_info[reg]["breed"]
                backfilled += 1
            if (not r[3] or not r[4]) and reg_info[reg]["sire"] and reg_info[reg]["dam"]:
                r[3] = reg_info[reg]["sire"]
                r[4] = reg_info[reg]["dam"]
                backfilled += 1

    # Detect possible duplicate reg.nr across different dog names
    reg_names = {}
    for r in all_results:
        reg = r[5].strip().upper()
        if reg and len(reg) >= 6:
            reg_names.setdefault(reg, set()).add(r[2].lower())
    for reg, names in reg_names.items():
        if len(names) > 1:
            nlist = sorted(names)
            if nlist[0][:4] != nlist[-1][:4]:
                quality_issues.append({
                    "type": "Mulig duplikat reg.nr",
                    "detail": f"{reg} er brukt på ulike hunder: {' / '.join(nlist[:2])}",
                    "trial": "På tvers av 2024–2026",
                    "file": "Registerkontroll",
                })

    total_prizes = sum(len([p for p in r[7].split("+") if p.strip()]) for r in all_results)
    qtypes = Counter(q["type"] for q in quality_issues)
    breeds = Counter(r[1] for r in all_results)

    print(f"\nTOTALT 2024–2026: {len(all_trials)} prøver, {len(all_results)} rader, {total_prizes} enkeltpremier")
    print(f"Auto-utfylte manglende felter på tvers av år: {backfilled}")
    print(f"Datakvalitetsfunn: {len(quality_issues)} -> {dict(qtypes)}")
    print(f"Raser: {breeds.most_common(20)}")

    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "years": [2026, 2025, 2024],
        "meta": {
            "source": "Royalura.com",
            "backfilledFields": backfilled,
            "totalQualityIssues": len(quality_issues),
        },
        "trials": all_trials,
        "results": all_results,
        "qualityIssues": quality_issues[:120],
        "qualitySummary": dict(qtypes),
    }
    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Skrev {OUT_FILE} ({OUT_FILE.stat().st_size:,} bytes)")


if __name__ == "__main__":
    parse_all()
