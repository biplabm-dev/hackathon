"""
Anomaly and opportunity detection.

Checks five signal types (in priority order):
1. pest_outbreak  — any pest at "critical"/"high" in last 4 weeks in district
2. demand_spike   — retailer+SKU rolling POS > mean + 1.5σ
3. stockout_risk  — inventory < 10 units AND recent district pest_pressure > 50
4. ndvi_crash     — week-on-week NDVI delta < -0.10
5. visit_gap      — entity not visited in >= 30 days AND priority > 60
"""

from dataclasses import dataclass
from typing import List, Optional

import pandas as pd

from src.data_loader import DataStore


@dataclass
class Alert:
    alert_type: str          # demand_spike | stockout_risk | ndvi_crash | pest_outbreak | visit_gap
    severity: str            # low | medium | high | critical
    entity_id: str
    district: str
    detail: str
    action: str


def _pest_severity(pressure: float) -> str:
    if pressure >= 80:
        return "critical"
    if pressure >= 65:
        return "high"
    return "medium"


def _stockout_severity(pest_max: float) -> str:
    if pest_max > 80:
        return "critical"
    if pest_max > 65:
        return "high"
    return "medium"


def _detect_pest_outbreaks(
    ds: DataStore, district: str, cutoff: pd.Timestamp,
    ter_retailers: List[str], latest_inv_week: pd.Timestamp,
) -> List[Alert]:
    pest_window = ds.pest[
        (ds.pest["district"] == district) &
        (ds.pest["week_end_date"] >= cutoff - pd.Timedelta(weeks=4)) &
        (ds.pest["week_end_date"] <= cutoff + pd.Timedelta(days=7))
    ]

    outbreak_pests = (
        pest_window[pest_window["alert_level"].isin(["critical", "high"])]
        .sort_values("pest_pressure", ascending=False)
        .drop_duplicates(subset=["pest_name"])
    )

    low_skus = (
        ds.inventory[
            (ds.inventory["retailer_id"].isin(ter_retailers)) &
            (ds.inventory["week_end_date"] == latest_inv_week) &
            (ds.inventory["sku_qty"] < 15)
        ]["sku_name"].unique().tolist()[:3]
    )
    sku_note = f" Low stock on: {', '.join(low_skus)}." if low_skus else ""

    alerts = []
    for _, row in outbreak_pests.iterrows():
        pressure = float(row["pest_pressure"])
        alerts.append(Alert(
            alert_type="pest_outbreak",
            severity=row["alert_level"],
            entity_id=f"DISTRICT_{district}",
            district=district,
            detail=(
                f"{row['pest_name']} outbreak detected in {row['crop']} crops — "
                f"pressure {pressure:.0f}/100 ({row['alert_level'].upper()}).{sku_note} "
                f"Affecting entire {district} district."
            ),
            action=(
                f"URGENT: Visit all retailers in {district} today. "
                f"Push pesticide/fungicide range immediately. "
                f"Advise farmers on {row['crop']} crop protection. "
                f"Check and restock: {', '.join(low_skus) if low_skus else 'relevant pest-control SKUs'}."
            ),
        ))
    return alerts


def _detect_demand_spikes(
    ds: DataStore, district: str, cutoff: pd.Timestamp, ter_retailers: List[str],
) -> List[Alert]:
    recent_pos = ds.pos[
        (ds.pos["retailer_id"].isin(ter_retailers)) &
        (ds.pos["transaction_date"] <= cutoff) &
        (ds.pos["transaction_date"] >= cutoff - pd.Timedelta(weeks=4))
    ]
    if recent_pos.empty:
        return []

    weekly_sales = (
        recent_pos
        .assign(week=recent_pos["transaction_date"].dt.to_period("W"))
        .groupby(["retailer_id", "sku_name", "week"])["sku_qty"]
        .sum()
        .reset_index()
    )
    stats = (
        weekly_sales.groupby(["retailer_id", "sku_name"])["sku_qty"]
        .agg(["mean", "std"])
        .reset_index()
    )
    latest_week = weekly_sales["week"].max()
    latest = weekly_sales[weekly_sales["week"] == latest_week]
    spike = latest.merge(stats, on=["retailer_id", "sku_name"])
    spike = spike[spike["sku_qty"] > spike["mean"] + 1.5 * spike["std"].fillna(0)]
    spike = spike.nlargest(5, "sku_qty")

    alerts = []
    for _, row in spike.iterrows():
        pct_above = int((row["sku_qty"] - row["mean"]) / max(row["mean"], 1) * 100)
        alerts.append(Alert(
            alert_type="demand_spike",
            severity="high",
            entity_id=row["retailer_id"],
            district=district,
            detail=(
                f"{row['sku_name']} demand surged to {row['sku_qty']:.0f} units "
                f"(+{pct_above}% above avg {row['mean']:.0f}) at {row['retailer_id']}. "
                f"Likely driven by current pest pressure in {district}."
            ),
            action=(
                f"Visit {row['retailer_id']} today to confirm stock level. "
                f"Suggest ordering {int(row['sku_qty'] * 1.5):.0f} units to cover expected demand. "
                f"Cross-sell complementary crop protection products."
            ),
        ))
    return alerts


def _detect_stockout_risk(
    ds: DataStore, district: str, cutoff: pd.Timestamp,
    ter_retailers: List[str], latest_inv_week: pd.Timestamp,
) -> List[Alert]:
    pest_window = ds.pest[
        (ds.pest["district"] == district) &
        (ds.pest["week_end_date"] >= cutoff - pd.Timedelta(weeks=4)) &
        (ds.pest["week_end_date"] <= cutoff + pd.Timedelta(days=7))
    ]
    pest_max = float(pest_window["pest_pressure"].max()) if not pest_window.empty else 0
    if pest_max <= 50:
        return []

    low_stock = ds.inventory[
        (ds.inventory["retailer_id"].isin(ter_retailers)) &
        (ds.inventory["week_end_date"] == latest_inv_week) &
        (ds.inventory["sku_qty"] < 10)
    ]
    sev = _stockout_severity(pest_max)

    alerts = []
    for _, row in low_stock.iterrows():
        alerts.append(Alert(
            alert_type="stockout_risk",
            severity=sev,
            entity_id=row["retailer_id"],
            district=district,
            detail=(
                f"{row['sku_name']} critically low: only {row['sku_qty']} units remaining "
                f"at {row['retailer_id']}. District pest pressure {pest_max:.0f}/100 — demand will spike."
            ),
            action=(
                f"Trigger emergency reorder for {row['sku_name']} at {row['retailer_id']} immediately. "
                f"Target restock of at least 50 units. Arrange express delivery if possible."
            ),
        ))
    return alerts


def _detect_ndvi_crash(ds: DataStore, district: str, cutoff: pd.Timestamp) -> List[Alert]:
    ndvi_latest_week = ds.ndvi[ds.ndvi["week_end_date"] <= cutoff]["week_end_date"].max()
    ndvi_rows = ds.ndvi[
        (ds.ndvi["district"] == district) &
        (ds.ndvi["week_end_date"] == ndvi_latest_week)
    ]
    crashed = ndvi_rows[ndvi_rows["ndvi_delta"] < -0.10]

    alerts = []
    for _, row in crashed.iterrows():
        drop_pct = abs(float(row["ndvi_delta"])) * 100
        sev = "high" if float(row["ndvi_delta"]) < -0.20 else "medium"
        alerts.append(Alert(
            alert_type="ndvi_crash",
            severity=sev,
            entity_id=f"DISTRICT_{district}",
            district=district,
            detail=(
                f"Vegetation health dropped {drop_pct:.1f}% this week for {row['crop']} in {district}. "
                f"NDVI now {float(row['ndvi_value']):.3f}. Possible disease, pest stress, or drought."
            ),
            action=(
                f"Prioritise farmer visits across {district}. "
                f"Recommend fungicide/irrigation advisory for {row['crop']}. "
                f"Cross-sell crop protection range at all retailer visits."
            ),
        ))
    return alerts


def _detect_visit_gaps(
    ds: DataStore, territory_id: str, district: str,
    cutoff: pd.Timestamp, priority_scores: pd.DataFrame,
) -> List[Alert]:
    ter_scores = priority_scores[
        (priority_scores["territory_id"] == territory_id) &
        (priority_scores["final_priority_score"] > 60)
    ]
    last_visit = (
        ds.visit_log[ds.visit_log["territory_id"] == territory_id]
        .groupby("visit_tehsil")["visit_date"]
        .max()
        .reset_index()
        .rename(columns={"visit_date": "last_visit_date"})
    )

    alerts = []
    for _, row in ter_scores.iterrows():
        tehsil = row.get("tehsil") or row.get("visit_tehsil", "")
        lv = last_visit[last_visit["visit_tehsil"] == tehsil]["last_visit_date"]
        days_ago = int((cutoff - lv.values[0]).days) if not lv.empty else 999
        if days_ago < 30:
            continue
        sev = "high" if days_ago >= 45 else "medium"
        alerts.append(Alert(
            alert_type="visit_gap",
            severity=sev,
            entity_id=row["id"],
            district=district,
            detail=(
                f"High-priority {row['entity_type']} {row['id']} has not been visited "
                f"in {days_ago} days (score {row['final_priority_score']:.1f}/100). "
                f"Account at risk of competitor capture."
            ),
            action=(
                f"Schedule visit to {row['id']} this week — overdue {days_ago} days. "
                f"Bring latest product catalogue and promotional offers. "
                f"Reestablish relationship and capture pending order."
            ),
        ))
    return alerts


def detect_anomalies(
    ds: DataStore,
    territory_id: str,
    as_of_date: Optional[str] = None,
    priority_scores: Optional[pd.DataFrame] = None,
    tehsil_list: Optional[List[str]] = None,
) -> List[Alert]:
    """Detect anomalies for a given territory. Returns list of Alert objects."""
    cutoff = pd.Timestamp(as_of_date) if as_of_date else ds.visit_log["visit_date"].max()

    if tehsil_list:
        ter_retailers = ds.retailers[
            ds.retailers["tehsil"].isin(tehsil_list)
        ]["retailer_id"].tolist()
    else:
        ter_retailers = ds.retailers[
            ds.retailers["territory_id"] == territory_id
        ]["retailer_id"].tolist()

    if not ter_retailers:
        return []

    district = ds.retailers[ds.retailers["territory_id"] == territory_id]["district"].iloc[0]
    latest_inv_week = ds.inventory["week_end_date"].max()

    alerts: List[Alert] = []
    alerts.extend(_detect_pest_outbreaks(ds, district, cutoff, ter_retailers, latest_inv_week))
    alerts.extend(_detect_demand_spikes(ds, district, cutoff, ter_retailers))
    alerts.extend(_detect_stockout_risk(ds, district, cutoff, ter_retailers, latest_inv_week))
    alerts.extend(_detect_ndvi_crash(ds, district, cutoff))
    if priority_scores is not None and not priority_scores.empty:
        alerts.extend(_detect_visit_gaps(ds, territory_id, district, cutoff, priority_scores))

    return alerts
