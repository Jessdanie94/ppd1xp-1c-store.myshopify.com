#!/usr/bin/env python3
"""Weekly read-only sales, fulfillment, payout-context, and ROAS tracker.

Important:
- This script does not call Sellvia private dashboard endpoints.
- Sellvia's public help pages describe dashboard reports, but no public
  reporting API was available in the documentation checked on 2026-11-30.
- Shopify order data is read through the Shopify Admin GraphQL API.
- Sellvia Ads metrics are loaded from an official CSV export supplied with
  --sellvia-ads-csv. The CSV is never uploaded anywhere.
- This script never fulfills orders, requests payouts, changes payout
  destinations, charges customers, changes store settings, or starts ads.

Required environment variables:
  SHOPIFY_STORE_DOMAIN   e.g. wonderfulgemspoint.myshopify.com
  SHOPIFY_ADMIN_TOKEN    Admin API token with read_orders access

Optional environment variables:
  SHOPIFY_API_VERSION    default: 2026-01
  SHOPIFY_CURRENCY       default: CAD (display/documentation only)
  SHOPIFY_BACKLOG_QUERY  default: fulfillment_status:unfulfilled

Example:
  python sellvia_weekly_tracker.py \
    --sellvia-ads-csv sellvia_ads_export.csv \
    --output weekly_report.json

Expected Sellvia Ads CSV columns (case-insensitive):
  date, campaign, attributed_orders, attributed_revenue, ad_spend

Optional columns:
  commission, net_profit

The script accepts dates in YYYY-MM-DD, ISO-8601, and MM/DD/YYYY forms.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from dataclasses import dataclass, asdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Iterable

import requests

SHOPIFY_API_VERSION = os.getenv("SHOPIFY_API_VERSION", "2026-01")
SHOPIFY_CURRENCY = os.getenv("SHOPIFY_CURRENCY", "CAD")
DEFAULT_BACKLOG_QUERY = os.getenv(
    "SHOPIFY_BACKLOG_QUERY",
    "fulfillment_status:unfulfilled",
)


class TrackerError(RuntimeError):
    pass


def money(value: Any) -> Decimal:
    if value is None or value == "":
        return Decimal("0")
    try:
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError) as exc:
        raise TrackerError(f"Invalid money value: {value!r}") from exc


def parse_date(value: str) -> date:
    value = value.strip()
    for parser in (
        lambda v: datetime.fromisoformat(v.replace("Z", "+00:00")).date(),
        lambda v: datetime.strptime(v, "%Y-%m-%d").date(),
        lambda v: datetime.strptime(v, "%m/%d/%Y").date(),
        lambda v: datetime.strptime(v, "%m/%d/%y").date(),
    ):
        try:
            return parser(value)
        except ValueError:
            pass
    raise TrackerError(f"Unsupported date format: {value!r}")


def decimal_string(value: Decimal) -> str:
    return format(value.quantize(Decimal("0.01")), "f")


def shop_money(node: dict[str, Any] | None) -> Decimal:
    if not node:
        return Decimal("0")
    shop = node.get("shopMoney") or {}
    return money(shop.get("amount"))


def require_env(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise TrackerError(f"Required environment variable is missing: {name}")
    return value


class ShopifyClient:
    """Small read-only Shopify GraphQL client with no retry on mutations."""

    def __init__(self) -> None:
        domain = require_env("SHOPIFY_STORE_DOMAIN").strip().replace("https://", "")
        domain = domain.rstrip("/")
        self.url = (
            f"https://{domain}/admin/api/{SHOPIFY_API_VERSION}/graphql.json"
        )
        self.token = require_env("SHOPIFY_ADMIN_TOKEN")
        self.session = requests.Session()
        self.session.headers.update(
            {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "X-Shopify-Access-Token": self.token,
            }
        )

    def query(self, query: str, variables: dict[str, Any]) -> dict[str, Any]:
        try:
            response = self.session.post(
                self.url,
                json={"query": query, "variables": variables},
                timeout=30,
            )
        except requests.RequestException as exc:
            raise TrackerError(f"Shopify network error: {exc}") from exc

        if response.status_code >= 400:
            raise TrackerError(
                f"Shopify returned HTTP {response.status_code}; response body was not stored."
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise TrackerError("Shopify returned non-JSON data.") from exc

        errors = payload.get("errors") or []
        if errors:
            messages = "; ".join(
                str(item.get("message", "unknown error")) for item in errors
            )
            raise TrackerError(f"Shopify GraphQL error: {messages}")

        data = payload.get("data")
        if not isinstance(data, dict):
            raise TrackerError("Shopify response did not contain a data object.")
        return data

    def get_orders(self, query_string: str) -> list[dict[str, Any]]:
        query = """
        query Orders($first: Int!, $after: String,$query: String) {
          orders(first: $first, after: $after, query:$query, sortKey: CREATED_AT, reverse: false) {
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              id
              name
              createdAt
              cancelledAt
              displayFinancialStatus
              displayFulfillmentStatus
              currentTotalPriceSet {
                shopMoney {
                  amount
                  currencyCode
                }
              }
              lineItems(first: 100) {
                nodes {
                  sku
                  title
                  quantity
                  discountedTotalSet {
                    shopMoney {
                      amount
                      currencyCode
                    }
                  }
                }
              }
            }
          }
        }
        """
        orders: list[dict[str, Any]] = []
        after: str | None = None

        while True:
            data = self.query(
                query,
                {"first": 250, "after": after, "query": query_string},
            )
            connection = data["orders"]
            orders.extend(connection.get("nodes") or [])
            page = connection.get("pageInfo") or {}
            if not page.get("hasNextPage"):
                break
            after = page.get("endCursor")
            if not after:
                raise TrackerError("Shopify pagination returned no end cursor.")

        return orders


@dataclass
class AdsTotals:
    rows: int = 0
    attributed_orders: int = 0
    attributed_revenue: Decimal = Decimal("0")
    ad_spend: Decimal = Decimal("0")
    commission: Decimal = Decimal("0")
    net_profit: Decimal = Decimal("0")


def normalized_row(row: dict[str, str]) -> dict[str, str]:
    return {
        (key or "").strip().lower(): (value or "").strip()
        for key, value in row.items()
    }


def load_ads_csv(path: Path, start: date, end: date) -> AdsTotals:
    required = {"date", "attributed_orders", "attributed_revenue", "ad_spend"}
    totals = AdsTotals()

    try:
        handle = path.open("r", newline="", encoding="utf-8-sig")
    except OSError as exc:
        raise TrackerError(f"Could not read Sellvia Ads CSV: {exc}") from exc

    with handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames:
            raise TrackerError("Sellvia Ads CSV has no header row.")
        headers = {
            header.strip().lower() for header in reader.fieldnames if header
        }
        missing = required - headers
        if missing:
            raise TrackerError(
                "Sellvia Ads CSV is missing required columns: "
                + ", ".join(sorted(missing))
            )

        for raw in reader:
            row = normalized_row(raw)
            row_date = parse_date(row["date"])
            if not (start <= row_date <= end):
                continue
            totals.rows += 1
            try:
                totals.attributed_orders += int(
                    row.get("attributed_orders", "0") or "0"
                )
            except ValueError as exc:
                raise TrackerError(
                    f"Invalid attributed_orders on {row_date}: {row.get('attributed_orders')!r}"
                ) from exc

            totals.attributed_revenue += money(row.get("attributed_revenue"))
            totals.ad_spend += money(row.get("ad_spend"))
            totals.commission += money(row.get("commission"))
            totals.net_profit += money(row.get("net_profit"))

    return totals


def date_range_from_args(args: argparse.Namespace) -> tuple[date, date]:
    if args.start and args.end:
        start = date.fromisoformat(args.start)
        end = date.fromisoformat(args.end)
    elif args.start or args.end:
        raise TrackerError("Use --start and --end together.")
    else:
        end = datetime.now(timezone.utc).date() - timedelta(days=1)
        start = end - timedelta(days=6)

    if end < start:
        raise TrackerError("End date must not be before start date.")
    return start, end


def iso_start(d: date) -> str:
    return f"{d.isoformat()}T00:00:00Z"


def iso_end_exclusive(d: date) -> str:
    return f"{(d + timedelta(days=1)).isoformat()}T00:00:00Z"


def shopify_order_query(start: date, end: date) -> str:
    # Shopify search syntax. This query is read-only and excludes cancelled orders.
    return (
        f"created_at:>={iso_start(start)} "
        f"created_at:<{iso_end_exclusive(end)} "
        "-status:cancelled"
    )


def summarize_orders(orders: Iterable[dict[str, Any]]) -> dict[str, Any]:
    orders = list(orders)
    sales = Decimal("0")
    paid_orders = 0
    unfulfilled = 0
    line_items = 0

    for order in orders:
        status = (order.get("displayFinancialStatus") or "").upper()
        fulfillment = (order.get("displayFulfillmentStatus") or "").upper()
        amount = shop_money(order.get("currentTotalPriceSet"))

        if status in {
            "PAID",
            "PARTIALLY_REFUNDED",
            "REFUNDED",
            "AUTHORIZED",
        }:
            paid_orders += 1
            sales += amount
            if fulfillment in {"UNFULFILLED", "PARTIALLY_FULFILLED"}:
                unfulfilled += 1
            for item in (order.get("lineItems") or {}).get("nodes") or []:
                line_items += int(item.get("quantity") or 0)

    return {
        "orders_returned": len(orders),
        "paid_or_authorized_orders": paid_orders,
        "sales": decimal_string(sales),
        "average_order_value": decimal_string(
            sales / paid_orders if paid_orders else Decimal("0")
        ),
        "unfulfilled_orders_in_period": unfulfilled,
        "units": line_items,
    }


def safe_ads_report(totals: AdsTotals) -> dict[str, Any]:
    revenue = totals.attributed_revenue
    spend = totals.ad_spend
    return {
        "csv_rows": totals.rows,
        "attributed_orders": totals.attributed_orders,
        "attributed_revenue": decimal_string(revenue),
        "ad_spend": decimal_string(spend),
        "commission": decimal_string(totals.commission),
        "net_profit": decimal_string(totals.net_profit),
        "roas": decimal_string(revenue / spend if spend else Decimal("0")),
        "roas_definition": (
            "attributed_revenue / ad_spend; verify Sellvia's own definition before comparing"
        ),
    }


def build_report(
    client: ShopifyClient,
    start: date,
    end: date,
    ads_csv: Path | None,
    backlog_query: str,
) -> dict[str, Any]:
    period_orders = client.get_orders(shopify_order_query(start, end))
    period_summary = summarize_orders(period_orders)

    # Separate read-only call for the current unfulfilled queue.
    backlog_orders = client.get_orders(backlog_query)
    backlog_summary = summarize_orders(backlog_orders)

    report: dict[str, Any] = {
        "
