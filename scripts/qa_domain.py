#!/usr/bin/env python3
from __future__ import annotations
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "web" / "data" / "study.json").read_text(encoding="utf-8"))
assert len(DATA["monthly_history"]) == 46
last = DATA["monthly_history"][-1]
assert last["ym"] == "2026-12"
assert len(DATA["dec2026_data_load_projects"]) == 26
assert 2380.0 <= last["data_load_dts_mw"] <= 2386.0
assert DATA["ab_grid"]["capacity_by_fuel_mw"]["gas"] >= 12000
print("OK: 46 monthly AESO snapshots and 26 Dec-2026 Data Load projects verified")
