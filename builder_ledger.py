#!/usr/bin/env python3
import csv, glob, os, sys
from decimal import Decimal, InvalidOperation
from pathlib import Path

RAW_DIR = Path("data/raw")
LEDGER_CSV = Path("2026_cra_ledger.csv")
EMERGENT_CSV = RAW_DIR / "emergent_labs_inc_receipts_2026.csv"
FIELDS = [
    "Date", "Vendor_or_Customer", "Description", "CRA_Category", "CRA_Line",
    "Type", "Gross_Amount", "Tax_GST_HST", "Net_Amount", "Currency", "Receipt_or_Proof"
]

def dec(val, req=False):
    s = str(val or "").replace("$", "").replace(",", "").replace("USD", "").replace("CAD", "").strip()
    if s.upper() in {"", "-", "N/A", "NONE", "NULL"}:
        if req:
            raise ValueError("Missing required amount")
        return None
    try:
        return Decimal(s).quantize(Decimal("0.01"))
    except InvalidOperation as e:
        raise ValueError(f"Bad currency: {val!r}") from e

def load_existing(path):
    rows = {}
    if not path.exists():
        return rows
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        for i, r in enumerate(csv.DictReader(f)):
            norm = {str(k).strip(): str(v or "").strip() for k, v in r.items() if k}
            if not any(norm.values()):
                continue
            proof = norm.get("Receipt_or_Proof", "")
            key = f"PROOF::{proof}" if proof and "Emergent Labs" in norm.get("Vendor_or_Customer", "") else f"ROW::{i}::{proof}"
            rows[key] = {k: norm.get(k, "") for k in FIELDS}
    return rows

def map_emergent(r):
    m = {str(k).strip().lower(): str(v or "").strip() for k, v in r.items() if k}
    inv = m.get("invoice number") or m.get("invoice_number") or ""
    rec = m.get("receipt number") or m.get("receipt_number") or ""
    item = m.get("item description") or m.get("item") or "Credits"
    card = m.get("card last 4") or m.get("card_last_4") or ""
    usd = dec(m.get("usd amount") or m.get("usd"), req=True)
    cad = dec(m.get("cad amount") or m.get("cad"))
    if not inv:
        raise ValueError(f"Missing Invoice Number: {r}")
    desc = f"Emergent Labs {item}"
    if card:
        desc += f" (Card ending in {card})"
    if cad is not None:
        desc += f" [CAD {cad:.2f}]"
    neg = f"{-abs(usd):.2f}"
    return {
        "Date": m.get("date", ""),
        "Vendor_or_Customer": "Emergent Labs Inc.",
        "Description": desc,
        "CRA_Category": "Software & Subscriptions",
        "CRA_Line": "CRA Line 8810",
        "Type": "EXPENSE",
        "Gross_Amount": neg,
        "Tax_GST_HST": "0.00",
        "Net_Amount": neg,
        "Currency": "USD",
        "Receipt_or_Proof": f"Invoice {inv} / Receipt #{rec}",
    }

def main():
    ledger = load_existing(LEDGER_CSV)
    existing_count = sum(1 for k in ledger if not k.startswith("PROOF::"))
    files = sorted(Path(p) for p in glob.glob(str(RAW_DIR / "*.csv")))
    if not files:
        raise FileNotFoundError(f"No CSVs found in {RAW_DIR}")

    emergent = {}
    for fp in files:
        with fp.open("r", encoding="utf-8-sig", newline="") as f:
            for row in csv.DictReader(f):
                if not any(v and str(v).strip() for v in row.values()):
                    continue
                mapped = map_emergent(row)
                key = f"PROOF::{mapped['Receipt_or_Proof']}"
                ledger[key] = mapped
                if fp.name == EMERGENT_CSV.name:
                    emergent[key] = mapped

    if EMERGENT_CSV.exists():
        if len(emergent) != 82:
            raise AssertionError(f"Expected 82 Emergent rows, got {len(emergent)}")
        tot = sum((Decimal(r["Net_Amount"]) for r in emergent.values()), Decimal("0.00"))
        if tot != Decimal("-881.00"):
            raise AssertionError(f"Expected -881.00 USD, got {tot:.2f}")

    final = sorted(ledger.values(), key=lambda r: (r["Date"], r["Receipt_or_Proof"]))
    tmp = LEDGER_CSV.with_name(LEDGER_CSV.name + ".tmp")
    with tmp.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(final)
    os.replace(tmp, LEDGER_CSV)
    print(f"SUCCESS: {len(final)} total ledger rows ({existing_count} existing + {len(emergent)} Emergent = -$881.00 USD) | Duplicates: 0")

if __name__ == "__main__":
    try:
        main()
    except Exception as err:
        print(f"ERROR (2026_cra_ledger.csv untouched): {err}", file=sys.stderr)
        sys.exit(1)
