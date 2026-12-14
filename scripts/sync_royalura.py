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
                if re.match(r"^(NO|SE|DK|FI|N|S)\s*\d+/\d{2,4}$", c1, re.I):
                    reg = c1.replace(" ", "")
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
                    if re.match(r"^\d+\s*poeng$", c3, re.I) and not re.search(r"\d", c2):
                        reg = ""
                        owner = c2
                    else:
                        reg = c2
                        owner = c3

                reg_clean = reg.strip()
                m_nordic = re.match(r"^(NO|SE|DK|FI)(.+)$", reg_clean, re.I)

                if not reg_clean:
                    if "individuelt" not in c4.lower() and "nm-lag" not in current_trial["name"].lower():
                        quality_issues.append({
                            "type": "Manglende reg.nr",
                            "detail": f"{breed} {dog} mangler registreringsnummer",
                            "trial": current_trial["name"],
                            "file": f"{season} ({fname})",
                        })
                elif re.match(r"^NONO", reg_clean, re.I):
                    quality_issues.append({
                        "type": "Tastefeil i reg.nr",
                        "detail": f"«{reg_clean}» på {breed} {dog} (dobbel NO)",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })
                elif m_nordic and re.search(r"[a-zA-Z]", m_nordic.group(2)):
                    quality_issues.append({
                        "type": "Tastefeil i reg.nr",
                        "detail": f"«{reg_clean}» på {breed} {dog} (bokstav i talldel)",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })
                elif not re.match(
                    r"^(NO|SE|DK|FI|N|S|LOE|CLP|LOSH|NHSB|VDH|KC|AKC|LOI|LOF|IS|SHSB|ROI|MET|JR|ZB|RRC|REG|EST|LV|LT|PKR|CMKU|HR|SLR|COR|DPSZ|RKF|UKU|LSVK|BSH|FCI)[A-Z0-9/\-\.\s]+$",
                    reg_clean,
                    re.I,
                ):
                    quality_issues.append({
                        "type": "Uvanlig reg.nr-format",
                        "detail": f"«{reg_clean}» på {breed} {dog}",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })

                if (not sire or not dam) and "individuelt" not in c4.lower() and "nm-lag" not in current_trial["name"].lower():
                    quality_issues.append({
                        "type": "Manglende foreldre",
                        "detail": f"{breed} {dog} ({reg_clean or 'uten reg.nr'}) mangler far/mor",
                        "trial": current_trial["name"],
                        "file": f"{season} ({fname})",
                    })

                all_results.append([
                    current_trial["id"],
                    breed,
                    dog,
                    sire,
                    dam,
                    reg_clean,
                    owner,
                    c4,
                ])
                res_cnt += 1

        print(f"{season:14s}: {trial_cnt:3d} prøver, {res_cnt:4d} resultatrader")

    # Cross-year backfill of missing breed/pedigree by reg.nr (prefer most common sire/dam per reg.nr)
    reg_breeds = {}
    reg_sires = {}
    reg_dams = {}
    for r in all_results:
        reg = r[5].strip().upper()
        if reg and len(reg) >= 6:
            if r[1]:
                reg_breeds.setdefault(reg, Counter())[r[1]] += 1
            if r[3]:
                reg_sires.setdefault(reg, Counter())[r[3]] += 1
            if r[4]:
                reg_dams.setdefault(reg, Counter())[r[4]] += 1

    backfilled = 0
    for r in all_results:
        reg = r[5].strip().upper()
        if not reg or len(reg) < 6:
            continue
        if not r[1] and reg in reg_breeds:
            r[1] = reg_breeds[reg].most_common(1)[0][0]
            backfilled += 1
        if not r[3] and reg in reg_sires:
            r[3] = reg_sires[reg].most_common(1)[0][0]
            backfilled += 1
        if not r[4] and reg in reg_dams:
            r[4] = reg_dams[reg].most_common(1)[0][0]
            backfilled += 1

    # Safe 1-character typo canonicalization for parent names within the same breed
    def norm_key(s: str) -> str:
        return re.sub(r"\s+", " ", s.lower().replace("'", "").replace("`", "")).strip()

    def is_edit_dist_1(a: str, b: str) -> bool:
        if a == b:
            return False
        la, lb = len(a), len(b)
        if abs(la - lb) > 1:
            return False
        if la == lb:
            diffs = sum(1 for x, y in zip(a, b) if x != y)
            return diffs == 1
        # Ensure a is shorter
        if la > lb:
            a, b = b, a
            la, lb = lb, la
        i = j = diffs = 0
        while i < la and j < lb:
            if a[i] == b[j]:
                i += 1
                j += 1
            else:
                diffs += 1
                if diffs > 1:
                    return False
                j += 1
        return True

    # Build frequency table of canonical names per breed (from both dog names and parent names)
    name_counts = {}   # (breed, norm_key) -> Counter of display spellings
    registered_dogs = set()  # (breed, norm_key)
    for r in all_results:
        b = r[1]
        if r[2]:
            nk = norm_key(r[2])
            name_counts.setdefault((b, nk), Counter())[r[2]] += 2
            registered_dogs.add((b, nk))
        for p_idx in (3, 4):
            if r[p_idx]:
                nk = norm_key(r[p_idx])
                name_counts.setdefault((b, nk), Counter())[r[p_idx]] += 1

    totals_by_breed = {}
    for (b, nk), cnt in name_counts.items():
        totals_by_breed.setdefault(b, []).append((nk, sum(cnt.values()), cnt.most_common(1)[0][0]))

    # Map rare 1-char typo variants (len >= 12) to higher-frequency canonical names of same breed
    parent_remap = {}  # (breed, nk) -> canonical_display
    for b, items in totals_by_breed.items():
        items.sort(key=lambda x: -x[1])
        for i, (nk_rare, cnt_rare, disp_rare) in enumerate(items):
            if len(nk_rare) < 12 or (b, nk_rare) in registered_dogs:
                continue
            for nk_canon, cnt_canon, disp_canon in items:
                if cnt_canon <= cnt_rare:
                    break
                if len(nk_canon) < 12:
                    continue
                # Must share first 4 chars to avoid accidental cross-kennel merges
                if nk_rare[:4] != nk_canon[:4]:
                    continue
                if is_edit_dist_1(nk_rare, nk_canon):
                    parent_remap[(b, nk_rare)] = disp_canon
                    break

    unified_parents = 0
    for r in all_results:
        b = r[1]
        for p_idx in (3, 4):
            if r[p_idx]:
                nk = norm_key(r[p_idx])
                if (b, nk) in parent_remap:
                    r[p_idx] = parent_remap[(b, nk)]
                    unified_parents += 1
    print(f"Samlet stavemåte-varianter på foreldre (1 bokstav): {unified_parents} rader ({len(parent_remap)} varianter)")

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
