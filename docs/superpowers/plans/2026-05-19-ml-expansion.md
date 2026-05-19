# ML Layer Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add four LightGBM models (enhanced retailer scorer, demand forecaster, churn risk, grower engagement) wired into the existing FastAPI app, each logging validation metrics at startup.

**Architecture:** All models train once in `ModelCache.train_all()` called from `api/main.py` lifespan; scored DataFrames/Series cached in memory. API routers read from the cache. Each model falls back to zeros on error.

**Tech Stack:** lightgbm==4.5.0 (already in requirements), scikit-learn (already in requirements), pandas, numpy, FastAPI

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `tests/conftest.py` | Create | Minimal synthetic DataStore fixture for all tests |
| `tests/test_ml_scorer.py` | Create | Enhanced ml_scorer feature-build + scoring tests |
| `tests/test_demand_forecaster.py` | Create | DemandForecaster fit + predict tests |
| `tests/test_churn_model.py` | Create | churn_model feature-build + scoring tests |
| `tests/test_engagement_model.py` | Create | engagement_model feature-build + scoring tests |
| `tests/test_model_cache.py` | Create | ModelCache.train_all integration test |
| `src/ml_scorer.py` | Modify | Add 4 new features to FEATURE_COLS + _build_features |
| `src/demand_forecaster.py` | Create | LightGBM regressor for next-week demand per tehsil |
| `src/churn_model.py` | Create | LightGBM classifier for retailer churn risk |
| `src/engagement_model.py` | Create | LightGBM classifier for grower engagement |
| `src/model_cache.py` | Create | Trains all four models, exposes ModelCache dataclass |
| `src/scoring_engine.py` | Modify | Raise ML weight 10% → 25% |
| `api/main.py` | Modify | Add _model_cache global + get_model_cache() + lifespan call |
| `api/routers/forecast.py` | Modify | Use DemandForecaster instead of random numbers |
| `api/routers/outlets.py` | Modify | Add churn_risk_score (retailers) + engagement_score (farmers) |

---

## Task 1: Test fixtures

**Files:**
- Create: `tests/__init__.py`
- Create: `tests/conftest.py`

- [ ] **Step 1: Create tests package**

```bash
touch /home/biplab-dev/Projects/hackathon/tests/__init__.py
```

- [ ] **Step 2: Write conftest.py**

```python
# tests/conftest.py
import json
import numpy as np
import pandas as pd
import pytest
from src.data_loader import DataStore

NOW = pd.Timestamp("2026-04-06")
WEEKS = [NOW - pd.Timedelta(weeks=i) for i in range(8, 0, -1)]
DISTRICTS = ["Bhopal", "Indore"]
TERRITORIES = ["TER_0001", "TER_0002"]
SKUS = ["Topik 15 WP", "Score 250 EC", "Actara 25 WG"]


def _crop_cal(crop, stage):
    return json.dumps({"crop": crop, "stages": [{"stage": stage}]})


@pytest.fixture
def ds():
    rng = np.random.default_rng(42)

    retailers = pd.DataFrame({
        "retailer_id": [f"RTL_{i:04d}" for i in range(20)],
        "territory_id": [TERRITORIES[i // 10] for i in range(20)],
        "district": [DISTRICTS[i // 10] for i in range(20)],
        "state": ["MP"] * 20,
        "tehsil": [f"Tehsil_{i % 5}" for i in range(20)],
    })

    reps = pd.DataFrame({
        "rep_id": ["REP_001", "REP_002"],
        "territory_id": TERRITORIES,
        "territory_name": ["Territory A", "Territory B"],
        "state": ["MP", "MP"],
        "district": DISTRICTS,
        "tehsil_list": ['["Tehsil_0","Tehsil_1"]', '["Tehsil_2","Tehsil_3"]'],
    })

    growers = pd.DataFrame({
        "grower_id": [f"GRW_{i:04d}" for i in range(30)],
        "district": [DISTRICTS[i // 15] for i in range(30)],
        "tehsil": [f"Tehsil_{i % 5}" for i in range(30)],
        "state": ["MP"] * 30,
        "language": ["Hindi"] * 30,
        "device_type": ["smartphone" if i % 2 == 0 else "keypad" for i in range(30)],
        "grower_age": rng.integers(25, 65, 30).tolist(),
        "gender": ["male"] * 30,
        "grower_crop_calendar": [_crop_cal("wheat", "flowering")] * 30,
        "product_scan": [False] * 30,
        "product_name": [None] * 30,
        "product_scan_datetime": [None] * 30,
        "grower_farm_size": rng.uniform(1, 20, 30).tolist(),
        "offline_campaign_attended": [i < 8 for i in range(30)],
        "campaign_attendance_date": [None] * 30,
        "crop": ["wheat"] * 30,
        "current_stage": ["flowering"] * 30,
    })

    # Inventory: all retailers × all SKUs × all weeks
    inv_rows = [
        {"retailer_id": f"RTL_{i:04d}", "sku_id": s, "sku_name": s,
         "sku_qty": int(rng.integers(0, 100)), "week_end_date": wk}
        for wk in WEEKS for i in range(20) for s in SKUS
    ]
    inventory = pd.DataFrame(inv_rows)
    inventory["week_end_date"] = pd.to_datetime(inventory["week_end_date"])

    # POS: retailers 0-9 are "churned" (no purchases in last 30 days)
    #      retailers 10-19 are "active" (purchases in all weeks)
    pos_rows = []
    txn = 0
    for wk in WEEKS:
        days_ago = (NOW - wk).days
        for i in range(20):
            is_churned = i < 10
            if is_churned and days_ago <= 30:
                continue
            for s in SKUS:
                pos_rows.append({
                    "retailer_id": f"RTL_{i:04d}",
                    "transaction_id": f"TXN_{txn:06d}",
                    "sku_id": s, "sku_name": s,
                    "sku_qty": int(rng.integers(1, 20)),
                    "sku_price": float(rng.integers(100, 1000)),
                    "transaction_date": wk - pd.Timedelta(days=3),
                })
                txn += 1
    pos = pd.DataFrame(pos_rows)
    pos["transaction_date"] = pd.to_datetime(pos["transaction_date"])

    # Visit log: 3 visits per territory per week
    visit_rows = []
    for wk in WEEKS:
        for j, tid in enumerate(TERRITORIES):
            for _ in range(3):
                visit_rows.append({
                    "rep_id": f"REP_00{j+1}",
                    "visit_date": wk - pd.Timedelta(days=int(rng.integers(0, 7))),
                    "territory_id": tid,
                    "visit_tehsil": f"Tehsil_{rng.integers(0, 5)}",
                    "visit_type": rng.choice(
                        ["retailer meeting", "grower meeting", "campaign_conducted"]
                    ),
                    "product_recommended": SKUS[0],
                })
    visit_log = pd.DataFrame(visit_rows)
    visit_log["visit_date"] = pd.to_datetime(visit_log["visit_date"])

    # WhatsApp: growers 0-9 opened, 0-4 also clicked, 0-7 attended offline
    whatsapp = pd.DataFrame({
        "id": [f"WAM_{i:05d}" for i in range(30)],
        "campaign_product": ["Topik 15 WP"] * 30,
        "campaign_crop": ["wheat"] * 30,
        "grower_id": [f"GRW_{i:04d}" for i in range(30)],
        "message_sent_date": [str((NOW - pd.Timedelta(days=30)).date())] * 30,
        "delivered_status": [True] * 30,
        "opened_status": [i < 10 for i in range(30)],
        "clicked_status": [i < 5 for i in range(30)],
    })

    ndvi_rows = [
        {"district": d, "crop": crop,
         "ndvi_value": float(rng.uniform(0.3, 0.8)),
         "ndvi_delta": float(rng.uniform(-0.15, 0.15)),
         "week_end_date": wk}
        for wk in WEEKS for d in DISTRICTS for crop in ["wheat", "mustard"]
    ]
    ndvi = pd.DataFrame(ndvi_rows)
    ndvi["week_end_date"] = pd.to_datetime(ndvi["week_end_date"])

    pest_rows = [
        {"district": d, "crop": crop, "pest_name": "Aphid",
         "pest_pressure": float(rng.uniform(20, 90)),
         "alert_level": "high" if rng.random() > 0.5 else "medium",
         "week_end_date": wk}
        for wk in WEEKS for d in DISTRICTS for crop in ["wheat", "mustard"]
    ]
    pest = pd.DataFrame(pest_rows)
    pest["week_end_date"] = pd.to_datetime(pest["week_end_date"])

    weather_rows = [
        {"district": d,
         "date": int((NOW - pd.Timedelta(days=i)).strftime("%Y%m%d")),
         "temp_c": float(rng.uniform(15, 35)),
         "rain_mm": float(rng.uniform(0, 20)),
         "humidity": float(rng.uniform(40, 90))}
        for i in range(60) for d in DISTRICTS
    ]
    weather = pd.DataFrame(weather_rows)
    weather["date"] = pd.to_datetime(weather["date"], format="%Y%m%d")

    funnel = pd.DataFrame(columns=[
        "campaign_id", "week_start_date", "social_post_impression",
        "landing_page_visits", "lead_form_submission", "campaign_crop", "campaign_product",
    ])

    return DataStore(
        reps=reps, retailers=retailers, growers=growers,
        inventory=inventory, pos=pos, visit_log=visit_log,
        whatsapp=whatsapp, funnel=funnel,
        weather=weather, ndvi=ndvi, pest=pest,
        priority_scores=pd.DataFrame(),
    )
```

- [ ] **Step 3: Verify fixture imports cleanly**

```bash
cd /home/biplab-dev/Projects/hackathon && python -c "from tests.conftest import *; print('ok')"
```
Expected: `ok`

---

## Task 2: Enhanced ml_scorer — 4 new features

**Files:**
- Modify: `src/ml_scorer.py`
- Create: `tests/test_ml_scorer.py`

- [ ] **Step 1: Write the failing test**

```python
# tests/test_ml_scorer.py
import pandas as pd
from tests.conftest import NOW
from src.ml_scorer import _build_features, FEATURE_COLS, train_and_score


def test_new_feature_cols_present():
    new_cols = [
        "days_since_last_purchase",
        "days_since_last_visit",
        "sku_diversity_trend",
        "campaign_product_visits",
    ]
    for col in new_cols:
        assert col in FEATURE_COLS, f"{col} missing from FEATURE_COLS"


def test_build_features_has_new_columns(ds):
    df = _build_features(ds)
    for col in ["days_since_last_purchase", "days_since_last_visit",
                "sku_diversity_trend", "campaign_product_visits"]:
        assert col in df.columns
    assert len(df) == len(ds.retailers)


def test_train_and_score_returns_series(ds):
    scores = train_and_score(ds)
    assert isinstance(scores, pd.Series)
    assert scores.name == "ml_visit_score"
    assert len(scores) == len(ds.retailers)
    assert scores.between(0, 100).all()
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_ml_scorer.py -v 2>&1 | head -30
```
Expected: FAIL — new columns missing from FEATURE_COLS

- [ ] **Step 3: Add 4 new features to ml_scorer.py**

In `src/ml_scorer.py`, update `FEATURE_COLS` and add feature computation to `_build_features`. Replace the existing `FEATURE_COLS` list and `_build_features` function:

```python
FEATURE_COLS = [
    "total_inventory", "out_of_stock_skus", "unique_skus", "avg_inventory",
    "weekly_sales_qty", "weekly_sales_value", "unique_products_sold",
    "sales_4w_avg", "sales_growth_4w", "sales_volatility_4w",
    "visit_count", "unique_reps", "grower_meetings", "retailer_meetings",
    "avg_ndvi", "ndvi_change",
    "pest_alert_count", "unique_pest_types", "max_pest_severity", "avg_pest_severity",
    "days_since_last_purchase", "days_since_last_visit",
    "sku_diversity_trend", "campaign_product_visits",
]


def _build_features(ds) -> pd.DataFrame:
    retailers = ds.retailers[["retailer_id", "territory_id", "state", "district", "tehsil"]].copy()
    cutoff = ds.pos["transaction_date"].max()

    # ── Inventory features (latest week) ──────────────────────────────
    inv_week = ds.inventory["week_end_date"].max()
    inv_agg = (
        ds.inventory[ds.inventory["week_end_date"] == inv_week]
        .groupby("retailer_id")
        .agg(
            total_inventory=("sku_qty", "sum"),
            out_of_stock_skus=("sku_qty", lambda x: (x == 0).sum()),
            unique_skus=("sku_qty", "count"),
            avg_inventory=("sku_qty", "mean"),
        )
        .reset_index()
    )

    # ── Sales features (4-week window) ────────────────────────────────
    pos_4w = ds.pos[ds.pos["transaction_date"] >= cutoff - pd.Timedelta(weeks=4)]
    pos_weekly = (
        pos_4w.assign(week=pos_4w["transaction_date"].dt.to_period("W"))
        .groupby(["retailer_id", "week"])
        .agg(wqty=("sku_qty", "sum"), wval=("sku_price", "sum"), uprods=("sku_name", "nunique"))
        .reset_index()
    )
    sales_stats = (
        pos_weekly.groupby("retailer_id")
        .agg(
            weekly_sales_qty=("wqty", "mean"),
            weekly_sales_value=("wval", "mean"),
            unique_products_sold=("uprods", "mean"),
            sales_4w_avg=("wqty", "mean"),
            sales_volatility_4w=("wqty", "std"),
        )
        .reset_index()
        .fillna(0)
    )
    latest_wk = pos_weekly["week"].max()
    latest_sales = pos_weekly[pos_weekly["week"] == latest_wk][["retailer_id", "wqty"]]
    prior_avg = (
        pos_weekly[pos_weekly["week"] < latest_wk]
        .groupby("retailer_id")["wqty"].mean()
        .reset_index()
        .rename(columns={"wqty": "prior_avg"})
    )
    growth = latest_sales.merge(prior_avg, on="retailer_id", how="left").fillna(0)
    growth["sales_growth_4w"] = np.where(
        growth["prior_avg"] > 0,
        (growth["wqty"] - growth["prior_avg"]) / (growth["prior_avg"] + 1),
        0,
    )
    sales_stats = sales_stats.merge(
        growth[["retailer_id", "sales_growth_4w"]], on="retailer_id", how="left"
    ).fillna(0)

    # ── Visit activity (4 weeks, by territory) ────────────────────────
    v_cutoff = ds.visit_log["visit_date"].max()
    visits_4w = ds.visit_log[ds.visit_log["visit_date"] >= v_cutoff - pd.Timedelta(weeks=4)]
    territory_visit = (
        visits_4w.groupby("territory_id")
        .agg(
            visit_count=("visit_date", "count"),
            unique_reps=("rep_id", "nunique"),
            grower_meetings=("visit_type", lambda x: (x == "grower meeting").sum()),
            retailer_meetings=("visit_type", lambda x: (x == "retailer meeting").sum()),
        )
        .reset_index()
    )

    # ── NDVI (latest week, by district) ──────────────────────────────
    ndvi_week = ds.ndvi["week_end_date"].max()
    ndvi_agg = (
        ds.ndvi[ds.ndvi["week_end_date"] == ndvi_week]
        .groupby("district")
        .agg(avg_ndvi=("ndvi_value", "mean"), ndvi_change=("ndvi_delta", "mean"))
        .reset_index()
    )

    # ── Pest pressure (latest week, by district) ──────────────────────
    pest_week = ds.pest["week_end_date"].max()
    pest_agg = (
        ds.pest[ds.pest["week_end_date"] == pest_week]
        .groupby("district")
        .agg(
            pest_alert_count=("alert_level", lambda x: x.isin(["high", "critical"]).sum()),
            unique_pest_types=("pest_name", "nunique"),
            max_pest_severity=("pest_pressure", "max"),
            avg_pest_severity=("pest_pressure", "mean"),
        )
        .reset_index()
    )

    # ── NEW: days since last purchase (per retailer) ──────────────────
    last_purchase = (
        ds.pos.groupby("retailer_id")["transaction_date"]
        .max()
        .reset_index()
        .rename(columns={"transaction_date": "last_purchase_date"})
    )
    last_purchase["days_since_last_purchase"] = (
        cutoff - last_purchase["last_purchase_date"]
    ).dt.days

    # ── NEW: days since last visit (per territory) ────────────────────
    last_visit = (
        ds.visit_log.groupby("territory_id")["visit_date"]
        .max()
        .reset_index()
        .rename(columns={"visit_date": "last_visit_date"})
    )
    last_visit["days_since_last_visit"] = (v_cutoff - last_visit["last_visit_date"]).dt.days

    # ── NEW: SKU diversity trend (latest week unique SKUs / prior-3w avg) ──
    pos_with_week = ds.pos.assign(week=ds.pos["transaction_date"].dt.to_period("W"))
    sku_div = (
        pos_with_week.groupby(["retailer_id", "week"])["sku_name"]
        .nunique()
        .reset_index()
        .rename(columns={"sku_name": "n_skus"})
    )
    latest_wk_div = sku_div["week"].max()
    div_latest = sku_div[sku_div["week"] == latest_wk_div][["retailer_id", "n_skus"]]
    div_prior = (
        sku_div[sku_div["week"] < latest_wk_div]
        .groupby("retailer_id")["n_skus"].mean()
        .reset_index()
        .rename(columns={"n_skus": "prior_n_skus"})
    )
    sku_trend = div_latest.merge(div_prior, on="retailer_id", how="left").fillna(0)
    sku_trend["sku_diversity_trend"] = np.where(
        sku_trend["prior_n_skus"] > 0,
        sku_trend["n_skus"] / (sku_trend["prior_n_skus"] + 1e-6),
        1.0,
    )

    # ── NEW: campaign product visits (territory, last 4 weeks) ───────
    cpv = (
        visits_4w[visits_4w["product_recommended"].notna()]
        .groupby("territory_id")
        .size()
        .reset_index(name="campaign_product_visits")
    )

    # ── Assemble ──────────────────────────────────────────────────────
    df = retailers.copy()
    df = df.merge(inv_agg, on="retailer_id", how="left")
    df = df.merge(sales_stats, on="retailer_id", how="left")
    df = df.merge(territory_visit, on="territory_id", how="left")
    df = df.merge(ndvi_agg, on="district", how="left")
    df = df.merge(pest_agg, on="district", how="left")
    df = df.merge(last_purchase[["retailer_id", "days_since_last_purchase"]], on="retailer_id", how="left")
    df = df.merge(last_visit[["territory_id", "days_since_last_visit"]], on="territory_id", how="left")
    df = df.merge(sku_trend[["retailer_id", "sku_diversity_trend"]], on="retailer_id", how="left")
    df = df.merge(cpv, on="territory_id", how="left")
    return df.fillna(0)
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_ml_scorer.py -v
```
Expected: 3 PASSED

- [ ] **Step 5: Commit**

```bash
cd /home/biplab-dev/Projects/hackathon && git add src/ml_scorer.py tests/test_ml_scorer.py tests/conftest.py tests/__init__.py && git commit -m "feat: enhance ml_scorer with 4 new features + tests"
```

---

## Task 3: demand_forecaster.py

**Files:**
- Create: `src/demand_forecaster.py`
- Create: `tests/test_demand_forecaster.py`

- [ ] **Step 1: Write the failing test**

```python
# tests/test_demand_forecaster.py
import pytest
from src.demand_forecaster import DemandForecaster


def test_fit_and_predict_weekly_demand(ds):
    forecaster = DemandForecaster()
    forecaster.fit(ds)
    result = forecaster.predict_weekly_demand(["Tehsil_0", "Tehsil_1"])
    assert isinstance(result, dict)
    assert len(result) > 0
    for tehsil, qty in result.items():
        assert isinstance(qty, (int, float))
        assert qty >= 0


def test_predict_returns_zeros_on_empty_tehsil_list(ds):
    forecaster = DemandForecaster()
    forecaster.fit(ds)
    result = forecaster.predict_weekly_demand([])
    assert result == {}


def test_fallback_on_unfitted(ds):
    forecaster = DemandForecaster()
    result = forecaster.predict_weekly_demand(["Tehsil_0"])
    assert result == {"Tehsil_0": 0}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_demand_forecaster.py -v 2>&1 | head -20
```
Expected: ERROR — module not found

- [ ] **Step 3: Create src/demand_forecaster.py**

```python
# src/demand_forecaster.py
"""
LightGBM regressor: predicts next-week demand (units) per SKU/tehsil.
DemandForecaster.fit(ds) builds feature matrix and trains.
DemandForecaster.predict_weekly_demand(tehsil_list) returns {tehsil: total_units}.
"""
import logging
import warnings

import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split

logger = logging.getLogger(__name__)

FEATURE_COLS = [
    "lag_1_qty", "lag_2_qty", "lag_4_qty",
    "rolling_4w_mean", "rolling_4w_std",
    "pest_pressure", "avg_ndvi",
    "temp_c", "rain_mm", "humidity",
    "week_of_year",
]


class DemandForecaster:
    def __init__(self):
        self._model = None
        self._tehsil_district: dict = {}  # tehsil → district

    def fit(self, ds) -> None:
        try:
            import lightgbm as lgb

            df = self._build_features(ds)
            if df.empty or "target" not in df.columns:
                return

            self._tehsil_district = (
                ds.retailers[["tehsil", "district"]]
                .drop_duplicates()
                .set_index("tehsil")["district"]
                .to_dict()
            )

            X = df[FEATURE_COLS].astype(float)
            y = df["target"].astype(float)

            X_tr, X_val, y_tr, y_val = train_test_split(
                X, y, test_size=0.2, random_state=42
            )

            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                model = lgb.LGBMRegressor(
                    n_estimators=200,
                    learning_rate=0.05,
                    max_depth=7,
                    num_leaves=31,
                    subsample=0.8,
                    colsample_bytree=0.8,
                    random_state=42,
                    verbose=-1,
                )
                model.fit(X_tr, y_tr)

            preds = model.predict(X_val)
            mae = mean_absolute_error(y_val, preds)
            r2 = r2_score(y_val, preds)
            logger.info(
                "[ML] demand_forecaster trained — val MAE %.1f | R² %.4f | %d rows",
                mae, r2, len(df),
            )
            if r2 < 0.10:
                logger.warning("[ML] demand_forecaster R² %.4f below 0.10 threshold", r2)

            self._model = model
            self._feature_df = df[["tehsil", "sku_name"] + FEATURE_COLS].copy()

        except Exception as exc:
            logger.warning("[ML] demand_forecaster fit failed: %s", exc)
            self._model = None

    def predict_weekly_demand(self, tehsil_list: list) -> dict:
        if not tehsil_list:
            return {}
        if self._model is None:
            return {t: 0 for t in tehsil_list}

        try:
            subset = self._feature_df[self._feature_df["tehsil"].isin(tehsil_list)]
            if subset.empty:
                return {t: 0 for t in tehsil_list}

            X = subset[FEATURE_COLS].astype(float)
            preds = self._model.predict(X)
            subset = subset.copy()
            subset["predicted"] = np.maximum(preds, 0)

            result = (
                subset.groupby("tehsil")["predicted"]
                .sum()
                .round()
                .astype(int)
                .to_dict()
            )
            for t in tehsil_list:
                result.setdefault(t, 0)
            return result

        except Exception as exc:
            logger.warning("[ML] demand_forecaster predict failed: %s", exc)
            return {t: 0 for t in tehsil_list}

    def _build_features(self, ds) -> pd.DataFrame:
        # Join POS with retailers to get tehsil
        pos = ds.pos.merge(
            ds.retailers[["retailer_id", "tehsil", "district"]], on="retailer_id", how="left"
        )
        pos["week"] = pos["transaction_date"].dt.to_period("W")
        pos["week_end"] = pos["week"].dt.end_time.dt.normalize()

        weekly = (
            pos.groupby(["tehsil", "district", "sku_name", "week", "week_end"])["sku_qty"]
            .sum()
            .reset_index()
            .sort_values(["tehsil", "sku_name", "week_end"])
        )
        if weekly.empty:
            return pd.DataFrame()

        # Lag features per (tehsil, sku_name)
        weekly["lag_1_qty"] = weekly.groupby(["tehsil", "sku_name"])["sku_qty"].shift(1)
        weekly["lag_2_qty"] = weekly.groupby(["tehsil", "sku_name"])["sku_qty"].shift(2)
        weekly["lag_4_qty"] = weekly.groupby(["tehsil", "sku_name"])["sku_qty"].shift(4)
        weekly["rolling_4w_mean"] = (
            weekly.groupby(["tehsil", "sku_name"])["sku_qty"]
            .transform(lambda x: x.shift(1).rolling(4, min_periods=1).mean())
        )
        weekly["rolling_4w_std"] = (
            weekly.groupby(["tehsil", "sku_name"])["sku_qty"]
            .transform(lambda x: x.shift(1).rolling(4, min_periods=1).std().fillna(0))
        )

        # Target: next week's sales
        weekly["target"] = weekly.groupby(["tehsil", "sku_name"])["sku_qty"].shift(-1)
        weekly = weekly.dropna(subset=["lag_1_qty", "target"])

        # Pest pressure (by district, latest available week per row's week_end)
        pest_weekly = (
            ds.pest.groupby(["district", "week_end_date"])["pest_pressure"]
            .mean()
            .reset_index()
            .rename(columns={"week_end_date": "week_end", "pest_pressure": "pest_pressure"})
        )
        weekly = pd.merge_asof(
            weekly.sort_values("week_end"),
            pest_weekly.sort_values("week_end"),
            on="week_end", by="district", direction="backward",
        )

        # NDVI (by district)
        ndvi_weekly = (
            ds.ndvi.groupby(["district", "week_end_date"])["ndvi_value"]
            .mean()
            .reset_index()
            .rename(columns={"week_end_date": "week_end", "ndvi_value": "avg_ndvi"})
        )
        weekly = pd.merge_asof(
            weekly.sort_values("week_end"),
            ndvi_weekly.sort_values("week_end"),
            on="week_end", by="district", direction="backward",
        )

        # Weather (by district)
        weather_weekly = (
            ds.weather.groupby("district")
            .apply(lambda g: g.sort_values("date").tail(7).agg(
                temp_c=("temp_c", "mean"),
                rain_mm=("rain_mm", "mean"),
                humidity=("humidity", "mean"),
            ))
            .reset_index()
        )
        weekly = weekly.merge(weather_weekly, on="district", how="left")

        weekly["week_of_year"] = weekly["week_end"].dt.isocalendar().week.astype(int)

        return weekly.fillna(0)
```

- [ ] **Step 4: Run tests**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_demand_forecaster.py -v
```
Expected: 3 PASSED

- [ ] **Step 5: Commit**

```bash
cd /home/biplab-dev/Projects/hackathon && git add src/demand_forecaster.py tests/test_demand_forecaster.py && git commit -m "feat: add DemandForecaster LightGBM regressor"
```

---

## Task 4: churn_model.py

**Files:**
- Create: `src/churn_model.py`
- Create: `tests/test_churn_model.py`

- [ ] **Step 1: Write the failing test**

```python
# tests/test_churn_model.py
import pandas as pd
from src.churn_model import _build_features, train_and_score


def test_build_features_columns(ds):
    df = _build_features(ds)
    expected = [
        "retailer_id", "sales_30d", "sales_60d", "sales_trend_ratio",
        "days_since_last_purchase", "days_since_last_visit",
        "oos_rate", "inventory_trend",
    ]
    for col in expected:
        assert col in df.columns, f"{col} missing"
    assert len(df) == len(ds.retailers)


def test_train_and_score_returns_series(ds):
    scores = train_and_score(ds)
    assert isinstance(scores, pd.Series)
    assert scores.name == "churn_risk_score"
    assert len(scores) == len(ds.retailers)
    assert scores.between(0, 100).all()


def test_churned_retailers_score_higher(ds):
    scores = train_and_score(ds)
    # RTL_0000-RTL_0009 are churned, RTL_0010-RTL_0019 are active
    churned = scores[[f"RTL_{i:04d}" for i in range(10)]].mean()
    active = scores[[f"RTL_{i:04d}" for i in range(10, 20)]].mean()
    assert churned > active, f"Churned avg {churned:.1f} should exceed active avg {active:.1f}"
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_churn_model.py -v 2>&1 | head -20
```
Expected: ERROR — module not found

- [ ] **Step 3: Create src/churn_model.py**

```python
# src/churn_model.py
"""
LightGBM classifier: predicts retailer churn risk (0-100).
Target: retailer had purchases 31-60d ago but zero in last 30d.
"""
import logging
import warnings

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import train_test_split

logger = logging.getLogger(__name__)

FEATURE_COLS = [
    "sales_30d", "sales_60d", "sales_trend_ratio",
    "days_since_last_purchase", "days_since_last_visit",
    "oos_rate", "inventory_trend",
]


def _build_features(ds) -> pd.DataFrame:
    retailers = ds.retailers[["retailer_id", "territory_id"]].copy()
    cutoff = ds.pos["transaction_date"].max()
    day30 = cutoff - pd.Timedelta(days=30)
    day60 = cutoff - pd.Timedelta(days=60)

    # Sales in last 30 days
    s30 = (
        ds.pos[ds.pos["transaction_date"] > day30]
        .groupby("retailer_id")["sku_qty"].sum()
        .reset_index().rename(columns={"sku_qty": "sales_30d"})
    )
    # Sales in 31-60 day window
    s60 = (
        ds.pos[(ds.pos["transaction_date"] > day60) & (ds.pos["transaction_date"] <= day30)]
        .groupby("retailer_id")["sku_qty"].sum()
        .reset_index().rename(columns={"sku_qty": "sales_60d"})
    )

    df = retailers.merge(s30, on="retailer_id", how="left")
    df = df.merge(s60, on="retailer_id", how="left")
    df["sales_30d"] = df["sales_30d"].fillna(0)
    df["sales_60d"] = df["sales_60d"].fillna(0)
    df["sales_trend_ratio"] = df["sales_30d"] / (df["sales_60d"] + 1)

    # Days since last purchase
    last_p = (
        ds.pos.groupby("retailer_id")["transaction_date"].max()
        .reset_index().rename(columns={"transaction_date": "last_p"})
    )
    df = df.merge(last_p, on="retailer_id", how="left")
    df["days_since_last_purchase"] = (cutoff - df["last_p"]).dt.days.fillna(999)
    df.drop(columns=["last_p"], inplace=True)

    # Days since last visit (territory-level)
    v_cutoff = ds.visit_log["visit_date"].max()
    last_v = (
        ds.visit_log.groupby("territory_id")["visit_date"].max()
        .reset_index().rename(columns={"visit_date": "last_v"})
    )
    df = df.merge(last_v, on="territory_id", how="left")
    df["days_since_last_visit"] = (v_cutoff - df["last_v"]).dt.days.fillna(999)
    df.drop(columns=["last_v", "territory_id"], inplace=True)

    # Out-of-stock rate (latest inventory week)
    inv_week = ds.inventory["week_end_date"].max()
    inv_latest = ds.inventory[ds.inventory["week_end_date"] == inv_week]
    oos = (
        inv_latest.groupby("retailer_id")
        .agg(oos_count=("sku_qty", lambda x: (x == 0).sum()), total=("sku_qty", "count"))
        .reset_index()
    )
    oos["oos_rate"] = oos["oos_count"] / (oos["total"] + 1)
    df = df.merge(oos[["retailer_id", "oos_rate"]], on="retailer_id", how="left")
    df["oos_rate"] = df["oos_rate"].fillna(0)

    # Inventory trend (latest week total vs 4-week-ago total)
    inv_4w_ago = ds.inventory["week_end_date"].unique()
    inv_4w_ago = sorted(inv_4w_ago)
    inv_prior_week = inv_4w_ago[-5] if len(inv_4w_ago) >= 5 else inv_4w_ago[0]
    inv_prior = (
        ds.inventory[ds.inventory["week_end_date"] == inv_prior_week]
        .groupby("retailer_id")["sku_qty"].sum()
        .reset_index().rename(columns={"sku_qty": "inv_prior"})
    )
    inv_now = (
        inv_latest.groupby("retailer_id")["sku_qty"].sum()
        .reset_index().rename(columns={"sku_qty": "inv_now"})
    )
    inv_trend = inv_now.merge(inv_prior, on="retailer_id", how="left").fillna(0)
    inv_trend["inventory_trend"] = inv_trend["inv_now"] - inv_trend["inv_prior"]
    df = df.merge(inv_trend[["retailer_id", "inventory_trend"]], on="retailer_id", how="left")
    df["inventory_trend"] = df["inventory_trend"].fillna(0)

    return df.fillna(0)


def train_and_score(ds) -> pd.Series:
    """Returns churn_risk_score 0-100 per retailer. Falls back to zeros on error."""
    try:
        import lightgbm as lgb

        df = _build_features(ds)
        # Target: had sales 31-60d ago but zero in last 30d
        y = ((df["sales_60d"] > 0) & (df["sales_30d"] == 0)).astype(int)
        X = df[FEATURE_COLS].astype(float)

        n_pos = int(y.sum())
        if n_pos < 2 or (len(y) - n_pos) < 2:
            logger.warning("[ML] churn_model insufficient class samples, using heuristic scores")
            scores = (df["days_since_last_purchase"] / df["days_since_last_purchase"].max() * 100).fillna(0)
            return pd.Series(scores.values, index=df["retailer_id"], name="churn_risk_score")

        X_tr, X_val, y_tr, y_val = train_test_split(
            X, y, test_size=0.2, random_state=42, stratify=y
        )
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            model = lgb.LGBMClassifier(
                n_estimators=200, learning_rate=0.05, max_depth=5,
                num_leaves=15, class_weight="balanced", random_state=42, verbose=-1,
            )
            model.fit(X_tr, y_tr)

        auc = roc_auc_score(y_val, model.predict_proba(X_val)[:, 1])
        logger.info("[ML] churn_model trained — val AUC %.4f | %d retailers", auc, len(df))
        if auc < 0.55:
            logger.warning("[ML] churn_model AUC %.4f below 0.55 threshold", auc)

        proba = model.predict_proba(X)[:, 1]
        return pd.Series(
            (proba * 100).round(2), index=df["retailer_id"], name="churn_risk_score"
        )

    except Exception as exc:
        logger.warning("[ML] churn_model failed, using zeros: %s", exc)
        return pd.Series(
            np.zeros(len(ds.retailers)),
            index=ds.retailers["retailer_id"],
            name="churn_risk_score",
        )
```

- [ ] **Step 4: Run tests**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_churn_model.py -v
```
Expected: 3 PASSED (the direction test may warn on AUC if synthetic data is weak — that's OK)

- [ ] **Step 5: Commit**

```bash
cd /home/biplab-dev/Projects/hackathon && git add src/churn_model.py tests/test_churn_model.py && git commit -m "feat: add churn_model LightGBM retailer churn risk scorer"
```

---

## Task 5: engagement_model.py

**Files:**
- Create: `src/engagement_model.py`
- Create: `tests/test_engagement_model.py`

- [ ] **Step 1: Write the failing test**

```python
# tests/test_engagement_model.py
import pandas as pd
from src.engagement_model import _build_features, train_and_score


def test_build_features_columns(ds):
    df = _build_features(ds)
    expected = [
        "grower_id", "whatsapp_delivered", "whatsapp_opened", "whatsapp_clicked",
        "offline_campaign_attended", "device_type_smartphone",
        "grower_age", "farm_size_acres", "growth_stage_score",
        "ndvi_score", "pest_pressure",
    ]
    for col in expected:
        assert col in df.columns, f"{col} missing"
    assert len(df) == len(ds.growers)


def test_train_and_score_returns_series(ds):
    scores = train_and_score(ds)
    assert isinstance(scores, pd.Series)
    assert scores.name == "engagement_score"
    assert len(scores) == len(ds.growers)
    assert scores.between(0, 100).all()


def test_engaged_growers_score_higher(ds):
    scores = train_and_score(ds)
    # GRW_0000-GRW_0009 opened WhatsApp (engaged)
    engaged = scores[[f"GRW_{i:04d}" for i in range(10)]].mean()
    not_engaged = scores[[f"GRW_{i:04d}" for i in range(15, 25)]].mean()
    assert engaged > not_engaged, f"Engaged avg {engaged:.1f} should exceed non-engaged {not_engaged:.1f}"
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_engagement_model.py -v 2>&1 | head -20
```
Expected: ERROR — module not found

- [ ] **Step 3: Create src/engagement_model.py**

```python
# src/engagement_model.py
"""
LightGBM classifier: predicts grower engagement propensity (0-100).
Target: grower opened or clicked WhatsApp message, or attended offline campaign.
"""
import logging
import warnings

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import train_test_split

logger = logging.getLogger(__name__)

GROWTH_STAGE_SCORE = {
    "seedling": 35, "vegetative": 55, "tillering": 70,
    "flowering": 95, "fruiting": 85, "pod_formation": 75,
    "maturity": 40, "harvest": 20, "unknown": 30,
}

FEATURE_COLS = [
    "whatsapp_delivered", "whatsapp_opened", "whatsapp_clicked",
    "offline_campaign_attended", "device_type_smartphone",
    "grower_age", "farm_size_acres", "growth_stage_score",
    "ndvi_score", "pest_pressure",
]


def _build_features(ds) -> pd.DataFrame:
    growers = ds.growers[[
        "grower_id", "district", "crop", "current_stage",
        "grower_age", "grower_farm_size", "device_type", "offline_campaign_attended",
    ]].copy()

    # WhatsApp engagement (aggregate per grower — take max across messages)
    wa_agg = (
        ds.whatsapp.groupby("grower_id")
        .agg(
            whatsapp_delivered=("delivered_status", "max"),
            whatsapp_opened=("opened_status", "max"),
            whatsapp_clicked=("clicked_status", "max"),
        )
        .reset_index()
    )
    # Coerce booleans to int
    for col in ["whatsapp_delivered", "whatsapp_opened", "whatsapp_clicked"]:
        wa_agg[col] = wa_agg[col].map({True: 1, False: 0, "true": 1, "false": 0}).fillna(0).astype(int)

    df = growers.merge(wa_agg, on="grower_id", how="left")
    for col in ["whatsapp_delivered", "whatsapp_opened", "whatsapp_clicked"]:
        df[col] = df[col].fillna(0).astype(int)

    df["offline_campaign_attended"] = df["offline_campaign_attended"].astype(int)
    df["device_type_smartphone"] = (df["device_type"] == "smartphone").astype(int)
    df.rename(columns={"grower_farm_size": "farm_size_acres"}, inplace=True)
    df["growth_stage_score"] = df["current_stage"].map(GROWTH_STAGE_SCORE).fillna(30)

    # NDVI score: low NDVI = stressed = higher urgency (invert)
    ndvi_week = ds.ndvi["week_end_date"].max()
    ndvi_agg = (
        ds.ndvi[ds.ndvi["week_end_date"] == ndvi_week]
        .groupby(["district", "crop"])["ndvi_value"].mean()
        .reset_index()
    )
    df = df.merge(ndvi_agg.rename(columns={"ndvi_value": "_ndvi"}), on=["district", "crop"], how="left")
    df["ndvi_score"] = (1 - df["_ndvi"].fillna(0.5).clip(0, 1)) * 100
    df.drop(columns=["_ndvi"], inplace=True)

    # Pest pressure (by district)
    pest_week = ds.pest["week_end_date"].max()
    pest_agg = (
        ds.pest[ds.pest["week_end_date"] == pest_week]
        .groupby("district")["pest_pressure"].mean()
        .reset_index()
    )
    df = df.merge(pest_agg, on="district", how="left")
    df["pest_pressure"] = df["pest_pressure"].fillna(0)

    return df.fillna(0)


def train_and_score(ds) -> pd.Series:
    """Returns engagement_score 0-100 per grower. Falls back to zeros on error."""
    try:
        import lightgbm as lgb

        df = _build_features(ds)
        y = (
            (df["whatsapp_opened"] == 1) |
            (df["whatsapp_clicked"] == 1) |
            (df["offline_campaign_attended"] == 1)
        ).astype(int)
        X = df[FEATURE_COLS].astype(float)

        n_pos = int(y.sum())
        if n_pos < 2 or (len(y) - n_pos) < 2:
            logger.warning("[ML] engagement_model insufficient class samples, using heuristic scores")
            scores = (df["whatsapp_opened"] * 60 + df["offline_campaign_attended"] * 40).clip(0, 100)
            return pd.Series(scores.values, index=df["grower_id"], name="engagement_score")

        X_tr, X_val, y_tr, y_val = train_test_split(
            X, y, test_size=0.2, random_state=42, stratify=y
        )
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            model = lgb.LGBMClassifier(
                n_estimators=200, learning_rate=0.05, max_depth=5,
                num_leaves=15, class_weight="balanced", random_state=42, verbose=-1,
            )
            model.fit(X_tr, y_tr)

        auc = roc_auc_score(y_val, model.predict_proba(X_val)[:, 1])
        logger.info("[ML] engagement_model trained — val AUC %.4f | %d growers", auc, len(df))
        if auc < 0.55:
            logger.warning("[ML] engagement_model AUC %.4f below 0.55 threshold", auc)

        proba = model.predict_proba(X)[:, 1]
        return pd.Series(
            (proba * 100).round(2), index=df["grower_id"], name="engagement_score"
        )

    except Exception as exc:
        logger.warning("[ML] engagement_model failed, using zeros: %s", exc)
        return pd.Series(
            np.zeros(len(ds.growers)),
            index=ds.growers["grower_id"],
            name="engagement_score",
        )
```

- [ ] **Step 4: Run tests**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_engagement_model.py -v
```
Expected: 3 PASSED

- [ ] **Step 5: Commit**

```bash
cd /home/biplab-dev/Projects/hackathon && git add src/engagement_model.py tests/test_engagement_model.py && git commit -m "feat: add engagement_model LightGBM grower engagement scorer"
```

---

## Task 6: model_cache.py

**Files:**
- Create: `src/model_cache.py`
- Create: `tests/test_model_cache.py`

- [ ] **Step 1: Write the failing test**

```python
# tests/test_model_cache.py
import pandas as pd
from src.model_cache import ModelCache, train_all


def test_train_all_returns_model_cache(ds):
    cache = train_all(ds)
    assert isinstance(cache, ModelCache)


def test_churn_scores_shape(ds):
    cache = train_all(ds)
    assert isinstance(cache.churn_scores, pd.Series)
    assert len(cache.churn_scores) == len(ds.retailers)


def test_engagement_scores_shape(ds):
    cache = train_all(ds)
    assert isinstance(cache.engagement_scores, pd.Series)
    assert len(cache.engagement_scores) == len(ds.growers)


def test_demand_forecaster_predicts(ds):
    cache = train_all(ds)
    result = cache.demand.predict_weekly_demand(["Tehsil_0"])
    assert isinstance(result, dict)
    assert "Tehsil_0" in result
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_model_cache.py -v 2>&1 | head -20
```
Expected: ERROR — module not found

- [ ] **Step 3: Create src/model_cache.py**

```python
# src/model_cache.py
"""
Trains all ML models once and caches results.
Call train_all(ds) at app startup; pass ModelCache to API routers.
"""
import logging
from dataclasses import dataclass

import pandas as pd

from src.data_loader import DataStore

logger = logging.getLogger(__name__)


@dataclass
class ModelCache:
    churn_scores: pd.Series       # index=retailer_id, name="churn_risk_score"
    engagement_scores: pd.Series  # index=grower_id,   name="engagement_score"
    demand: object                # DemandForecaster instance


def train_all(ds: DataStore) -> ModelCache:
    from src.churn_model import train_and_score as churn_score
    from src.engagement_model import train_and_score as engagement_score
    from src.demand_forecaster import DemandForecaster

    logger.info("[ML] Training all models...")

    churn = churn_score(ds)
    engagement = engagement_score(ds)

    forecaster = DemandForecaster()
    forecaster.fit(ds)

    logger.info("[ML] All models trained.")
    return ModelCache(
        churn_scores=churn,
        engagement_scores=engagement,
        demand=forecaster,
    )
```

- [ ] **Step 4: Run tests**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/test_model_cache.py -v
```
Expected: 4 PASSED

- [ ] **Step 5: Run all tests together to confirm no regressions**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/ -v
```
Expected: All tests PASSED

- [ ] **Step 6: Commit**

```bash
cd /home/biplab-dev/Projects/hackathon && git add src/model_cache.py tests/test_model_cache.py && git commit -m "feat: add ModelCache coordinator for all ML models"
```

---

## Task 7: scoring_engine.py — raise ML weight to 25%

**Files:**
- Modify: `src/scoring_engine.py:244`

- [ ] **Step 1: Update the ML weight line**

In `src/scoring_engine.py`, find the line:
```python
        table.loc[retailers_mask, "raw_priority_score"] += (
            0.10 * table.loc[retailers_mask, "ml_visit_score"]
        )
```
Replace with:
```python
        table.loc[retailers_mask, "raw_priority_score"] += (
            0.25 * table.loc[retailers_mask, "ml_visit_score"]
        )
```

- [ ] **Step 2: Verify the change**

```bash
cd /home/biplab-dev/Projects/hackathon && grep "ml_visit_score" src/scoring_engine.py
```
Expected: shows `0.25 * table.loc[retailers_mask, "ml_visit_score"]`

- [ ] **Step 3: Commit**

```bash
cd /home/biplab-dev/Projects/hackathon && git add src/scoring_engine.py && git commit -m "feat: raise ML visit score weight from 10% to 25% in scoring engine"
```

---

## Task 8: Wire ModelCache into api/main.py and forecast.py

**Files:**
- Modify: `api/main.py`
- Modify: `api/routers/forecast.py`

- [ ] **Step 1: Add ModelCache to api/main.py**

Replace the full content of `api/main.py`:

```python
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI

from src.data_loader import load_all, DataStore
from src.scoring_engine import compute_scores
from src.outcome_logger import init_db
from src.model_cache import ModelCache, train_all

load_dotenv()

_store: DataStore = None
_scores = None
_model_cache: ModelCache = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _store, _scores, _model_cache
    print("[startup] Loading datasets...")
    _store = load_all()
    print("[startup] Computing priority scores...")
    _scores = compute_scores(_store)
    _store.priority_scores = _scores
    print("[startup] Training ML models...")
    _model_cache = train_all(_store)
    print("[startup] Initialising outcome database...")
    init_db()
    print("[startup] Ready.")
    yield


app = FastAPI(
    title="Syngenta Field Co-pilot API",
    version="1.0.0",
    lifespan=lifespan,
)


def get_store() -> DataStore:
    return _store


def get_model_cache() -> ModelCache:
    return _model_cache


from api.routers import (
    daily_plan, nba, alerts, outcomes, analytics, rep_profile,
    outlets, reps_list, analytics_fe, forecast,
)

app.include_router(rep_profile.router,  prefix="/api")
app.include_router(daily_plan.router,   prefix="/api")
app.include_router(nba.router,          prefix="/api")
app.include_router(alerts.router,       prefix="/api")
app.include_router(outcomes.router,     prefix="/api")
app.include_router(analytics.router,    prefix="/api")
app.include_router(outlets.router,      prefix="/api")
app.include_router(reps_list.router,    prefix="/api")
app.include_router(analytics_fe.router, prefix="/api")
app.include_router(forecast.router,     prefix="/api")


@app.get("/health")
def health():
    return {"status": "ok", "entities_scored": len(_scores) if _scores is not None else 0}
```

- [ ] **Step 2: Update forecast.py to use DemandForecaster**

Replace the full content of `api/routers/forecast.py`:

```python
"""GET /api/forecast — demand forecast and tehsil stock-gap breakdown."""
import json
from typing import Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, Query

from api.main import get_store, get_model_cache

router = APIRouter()


@router.get("/forecast")
def get_forecast(
    rep_id: Optional[str] = Query(None),
    territory_id: Optional[str] = Query(None),
    product: Optional[str] = Query(None),
):
    ds = get_store()
    cache = get_model_cache()

    if rep_id and not territory_id:
        rep_row = ds.reps[ds.reps["rep_id"] == rep_id]
        if not rep_row.empty:
            territory_id = rep_row["territory_id"].values[0]

    if territory_id:
        ter_retailers = ds.retailers[ds.retailers["territory_id"] == territory_id]["retailer_id"].tolist()
        ter_row = ds.retailers[ds.retailers["territory_id"] == territory_id]
        tehsil_list = ter_row["tehsil"].unique().tolist() if not ter_row.empty else []
    else:
        ter_retailers = ds.retailers["retailer_id"].tolist()
        tehsil_list = ds.retailers["tehsil"].unique().tolist()

    cutoff = ds.ndvi["week_end_date"].max()

    # ── ML-powered demand forecast ────────────────────────────────────
    tehsil_demand = {}
    if cache is not None:
        tehsil_demand = cache.demand.predict_weekly_demand(tehsil_list)

    total_weekly = max(sum(tehsil_demand.values()), 1)
    rng = np.random.default_rng(42)

    chart_data = []
    for i in range(7):
        date_str = (cutoff + pd.Timedelta(days=i + 1)).strftime("%b %d")
        # Spread weekly total across 7 days with slight daily variation
        day_fraction = 1 / 7 + 0.02 * np.sin(i)
        predicted = max(0, int(total_weekly * day_fraction + rng.normal(0, total_weekly * 0.03)))
        baseline = max(0, int(total_weekly * (1 / 7) * 0.85))
        chart_data.append({
            "date": date_str,
            "predicted": predicted,
            "baseline": baseline,
            "low": max(0, int(predicted * 0.85)),
            "high": int(predicted * 1.15),
        })

    # ── Tehsil stock vs predicted demand breakdown ────────────────────
    inv_week = ds.inventory["week_end_date"].max()
    inv_ter = ds.inventory[
        (ds.inventory["retailer_id"].isin(ter_retailers)) &
        (ds.inventory["week_end_date"] == inv_week)
    ]
    if product:
        inv_ter = inv_ter[inv_ter["sku_name"] == product]

    inv_by_tehsil = (
        inv_ter
        .merge(ds.retailers[["retailer_id", "tehsil"]], on="retailer_id", how="left")
        .groupby("tehsil")["sku_qty"]
        .sum()
        .reset_index()
        .rename(columns={"sku_qty": "stock"})
    )

    district_breakdown = []
    for _, r in inv_by_tehsil.iterrows():
        stock = int(r["stock"])
        demand = int(tehsil_demand.get(r["tehsil"], 0)) or int(stock * 0.9)
        gap = stock - demand
        urgency = "HIGH" if gap < -50 else ("MEDIUM" if gap < 0 else "OK")
        district_breakdown.append({
            "district": r["tehsil"],
            "stock": stock,
            "demand": demand,
            "gap": gap,
            "urgency": urgency,
        })

    district_breakdown.sort(key=lambda x: x["gap"])

    return {
        "chart_data": chart_data,
        "district_breakdown": district_breakdown[:8],
    }
```

- [ ] **Step 3: Verify the app starts without error**

```bash
cd /home/biplab-dev/Projects/hackathon && python -c "
from src.data_loader import load_all
from src.scoring_engine import compute_scores
from src.model_cache import train_all
ds = load_all()
ds.priority_scores = compute_scores(ds)
cache = train_all(ds)
print('churn scores:', len(cache.churn_scores))
print('engagement scores:', len(cache.engagement_scores))
print('demand forecast sample:', list(cache.demand.predict_weekly_demand(['Patna_T012']))[:2])
print('OK')
"
```
Expected: prints counts and `OK` without errors

- [ ] **Step 4: Commit**

```bash
cd /home/biplab-dev/Projects/hackathon && git add api/main.py api/routers/forecast.py && git commit -m "feat: wire ModelCache into startup + real ML demand forecast"
```

---

## Task 9: Add churn_risk_score and engagement_score to /api/outlets

**Files:**
- Modify: `api/routers/outlets.py`

- [ ] **Step 1: Add get_model_cache import at top of outlets.py**

Find the import line:
```python
from api.main import get_store
```
Replace with:
```python
from api.main import get_store, get_model_cache
```

- [ ] **Step 2: Add cache lookup at the start of get_outlets()**

In `get_outlets()`, after `scores = ds.priority_scores`, add:
```python
    cache = get_model_cache()
    churn_scores = cache.churn_scores if cache is not None else None
    engagement_scores = cache.engagement_scores if cache is not None else None
```

- [ ] **Step 3: Add churn_risk_score to each retailer result dict**

In the retailer results.append block, after `"talking_points": talking_points,` add:
```python
                "churn_risk_score": round(
                    float(churn_scores.get(rid, 0)) if churn_scores is not None else 0, 1
                ),
```

- [ ] **Step 4: Add engagement_score to each farmer result dict**

In the farmer results.append block, after `"talking_points": talking_points,` add:
```python
                "engagement_score": round(
                    float(engagement_scores.get(gid, 0)) if engagement_scores is not None else 0, 1
                ),
```

- [ ] **Step 5: Verify the full app starts and /api/outlets returns new fields**

```bash
cd /home/biplab-dev/Projects/hackathon && python -c "
from src.data_loader import load_all
from src.scoring_engine import compute_scores
from src.model_cache import train_all
ds = load_all()
ds.priority_scores = compute_scores(ds)
cache = train_all(ds)
print('churn sample:', cache.churn_scores.head(3).to_dict())
print('engagement sample:', cache.engagement_scores.head(3).to_dict())
print('OK')
"
```
Expected: prints dicts with score values and `OK`

- [ ] **Step 6: Run all tests**

```bash
cd /home/biplab-dev/Projects/hackathon && python -m pytest tests/ -v
```
Expected: All tests PASSED

- [ ] **Step 7: Commit**

```bash
cd /home/biplab-dev/Projects/hackathon && git add api/routers/outlets.py && git commit -m "feat: expose churn_risk_score and engagement_score in /api/outlets"
```

---

## Self-Review Checklist

**Spec coverage:**
- [x] Enhanced ml_scorer: 4 new features, weight 25% — Task 2 + Task 7
- [x] Demand forecaster: LightGBM regressor, replaces random in forecast.py — Task 3 + Task 8
- [x] Churn risk: LightGBM classifier, exposed on outlets — Task 4 + Task 9
- [x] Engagement scorer: LightGBM classifier, exposed on outlets — Task 5 + Task 9
- [x] ModelCache coordinator — Task 6
- [x] Startup wiring in api/main.py — Task 8
- [x] Validation metrics logged — present in all model files
- [x] Fallback to zeros — present in all model files

**Type consistency:**
- `train_and_score(ds)` → `pd.Series` used consistently in churn_model, engagement_model, ml_scorer
- `DemandForecaster.predict_weekly_demand(list)` → `dict[str, int]` used consistently in model_cache and forecast.py
- `get_model_cache()` returns `ModelCache | None` — outlets.py handles `None` guard
- `ModelCache.churn_scores` indexed by `retailer_id`, `.engagement_scores` indexed by `grower_id` — consistent with outlets.py `.get(rid)` / `.get(gid)` calls
