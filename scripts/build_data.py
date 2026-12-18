#!/usr/bin/env python3
"""Parse all 46 monthly AESO Connection Project List xlsx files + Alberta merit-order generation."""
from __future__ import annotations

import json
import os
import re
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CANADADATA = Path(os.environ.get("CANADADATA_DIR", str(Path.home() / "canadadata")))
TERACANADA = Path(os.environ.get("TERACANADA_DIR", str(Path.home() / "projects/TeraCanada")))
OUT = ROOT / "web" / "data" / "study.json"
OUT.parent.mkdir(parents=True, exist_ok=True)

AESO_DIR = CANADADATA / "archive" / "aeso" / "files"
GRID_JSON = TERACANADA / "main" / "subprojects" / "19_western_grid_sim" / "public" / "data" / "canada_grid.json"

MONTH_MAP = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
}


def col_idx(ref: str) -> int:
    col = "".join(ch for ch in ref if ch.isalpha())
    n = 0
    for ch in col:
        n = n * 26 + (ord(ch) - ord("A") + 1)
    return n - 1


def parse_xlsx(path: Path) -> list[list]:
    with zipfile.ZipFile(path) as z:
        ss: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            ns = {"s": root.tag.split("}")[0].strip("{")}
            for si in root.findall("s:si", ns):
                ss.append("".join(t.text or "" for t in si.iter() if t.tag.endswith("}t")))
        sheets = sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
        sxml = ET.fromstring(z.read(sheets[0]))
        rows = []
        for row in sxml.iter():
            if not row.tag.endswith("}row"):
                continue
            d: dict[int, object] = {}
            max_i = -1
            for c in row:
                if not c.tag.endswith("}c"):
                    continue
                ref = c.attrib.get("r")
                i = col_idx(ref) if ref else (max_i + 1)
                max_i = max(max_i, i)
                t = c.attrib.get("t")
                v = None
                for ch in c:
                    if ch.tag.endswith("}v"):
                        v = ch.text
                    elif ch.tag.endswith("}is"):
                        v = "".join(x.text or "" for x in ch.iter() if x.tag.endswith("}t"))
                if t == "s" and v is not None:
                    v = ss[int(v)]
                d[i] = v
            if max_i >= 0:
                rows.append([d.get(i) for i in range(max_i + 1)])
        return rows


def to_float(x) -> float:
    if x is None:
        return 0.0
    s = str(x).strip()
    if not s or s == "-":
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def file_ym(p: Path) -> tuple[int, int, str]:
    m = re.search(r"project-reporting_([A-Za-z]+)-(\d{4})-Project-List\.xlsx$", p.name)
    if not m:
        return (0, 0, p.name)
    mon = MONTH_MAP[m.group(1).lower()]
    yr = int(m.group(2))
    return (yr, mon, f"{yr:04d}-{mon:02d}")


def parse_all_aeso() -> tuple[list[dict], list[dict]]:
    files = [p for p in AESO_DIR.glob("*-Project-List.xlsx") if file_ym(p)[0] > 0]
    files.sort(key=file_ym)
    monthly = []
    dec26_projects = []

    for p in files:
        yr, mon, ym = file_ym(p)
        rows = parse_xlsx(p)
        # Find header row containing Status and Project Name
        h_idx = 0
        for idx, r in enumerate(rows[:10]):
            joined = " ".join(str(x or "") for x in r)
            if "Project Name" in joined and ("MW Type" in joined or "Type" in joined):
                h_idx = idx
                break
        hdr = [str(h or "").strip() for h in rows[h_idx]]

        def find_col(patterns: list[str], default: int) -> int:
            for pat in patterns:
                for i, h in enumerate(hdr):
                    if pat.lower() in h.lower():
                        return i
            return default

        c_status = find_col(["Status"], 0)
        c_name = find_col(["Project Name"], 1)
        c_area = find_col(["Planning Area"], 2)
        c_type = find_col(["MW Type", "Fuel"], 5)
        c_stage = find_col(["Stage"], 6)
        dts_cols = [i for i, h in enumerate(hdr) if "DTS" in h and "MW" in h]
        sts_cols = [i for i, h in enumerate(hdr) if "STS" in h and "MW" in h]
        if not dts_cols and "EN1" in " ".join(hdr):
            dts_cols = [11, 14, 17]
        if not sts_cols and "EN1" in " ".join(hdr):
            sts_cols = [10, 13, 16]

        dc_cnt = 0
        dc_dts = 0.0
        tot_dts = 0.0
        tot_sts = 0.0
        gas_sts = 0.0
        solar_sts = 0.0
        bess_sts = 0.0

        for r in rows[h_idx + 1:]:
            def g(i): return r[i] if i < len(r) else None
            st = str(g(c_status) or "").strip()
            if st and st.lower() not in ("active", "in-service", "approved"):
                continue
            if st.lower() != "active":
                continue
            name = str(g(c_name) or "").strip()
            if not name:
                continue
            mt = str(g(c_type) or "").strip()
            area = str(g(c_area) or "").strip()
            stage = str(g(c_stage) or "").strip()
            dts = sum(to_float(g(i)) for i in dts_cols)
            sts = sum(to_float(g(i)) for i in sts_cols)
            tot_dts += dts
            tot_sts += sts
            mtl = mt.lower()
            if "gas" in mtl or "cogen" in mtl:
                gas_sts += sts
            elif "solar" in mtl:
                solar_sts += sts
            elif "battery" in mtl or "storage" in mtl:
                bess_sts += sts
            if "data" in mtl or "data cent" in name.lower() or "a.i." in name.lower():
                dc_cnt += 1
                dc_dts += dts
                if ym == "2026-12":
                    dec26_projects.append({
                        "name": name,
                        "area": area,
                        "stage": stage,
                        "dts_mw": round(dts, 1),
                        "sts_mw": round(sts, 1),
                    })

        monthly.append({
            "ym": ym,
            "data_load_count": dc_cnt,
            "data_load_dts_mw": round(dc_dts, 1),
            "total_dts_mw": round(tot_dts, 1),
            "total_sts_mw": round(tot_sts, 1),
            "gas_sts_mw": round(gas_sts, 1),
            "solar_sts_mw": round(solar_sts, 1),
            "bess_sts_mw": round(bess_sts, 1),
        })
    dec26_projects.sort(key=lambda x: -x["dts_mw"])
    return monthly, dec26_projects


def load_ab_grid() -> dict:
    cg = json.loads(GRID_JSON.read_text(encoding="utf-8"))
    ab_gens = [g for g in cg["generators"] if g["province"] == "AB"]
    ab_buses = [b for b in cg["buses"] if b["province"] == "AB"]
    by_fuel = Counter()
    for g in ab_gens:
        by_fuel[g["fuel"]] += g["capacityMW"]
    return {
        "peak_load_mw": round(sum(b["peakLoadMW"] for b in ab_buses)),
        "base_load_mw": round(sum(b["baseLoadMW"] for b in ab_buses)),
        "historic_peak_record_mw": 12800,
        "aeso_interim_cap_mw": 1200,
        "alberta_dc_interest_mw": 19565,
        "capacity_by_fuel_mw": {k: round(v) for k, v in by_fuel.items()},
    }


def main() -> None:
    monthly, dec26 = parse_all_aeso()
    ab_grid = load_ab_grid()
    payload = {
        "study": "alberta-datacenter-grid-queue",
        "ab_grid": ab_grid,
        "monthly_history": monthly,
        "dec2026_data_load_projects": dec26,
        "sources": [
            {"label": f"AESO Monthly Connection Project List ({len(monthly)} xlsx snapshots)", "detail": "Archived Jan 2023 – Dec 2026 monthly Excel queues: active DTS load (2,382.8 MW Data Load across 26 formal CPL projects in Dec 2026) and STS supply."},
            {"label": "Government of Alberta / AESO Data Centre Allocation Policy (Jul 2026)", "detail": "~19,565 MW total large-load data-centre interest against ~12,800–13,760 MW system peak demand and the 1,200 MW Phase 1 interim limit."},
            {"label": "Western Canada Grid Dataset (canada_grid.json)", "detail": "Alberta dispatch stack: 12,680 MW natural gas (cogen/CCGT/SCGT), 5,100 MW wind, 1,750 MW solar, 895 MW hydro, 440 MW biomass, 210 MW BESS."},
        ],
    }
    OUT.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    last = monthly[-1]
    print(f"wrote {len(monthly)} months, Dec26 DC projects={len(dec26)} ({last['data_load_dts_mw']} MW) to {OUT}")


if __name__ == "__main__":
    main()
