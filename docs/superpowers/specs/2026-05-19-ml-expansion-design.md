# ML Layer Expansion — Design Spec
**Date:** 2026-05-19  
**Project:** Syngenta IITM Hackathon 2026

---

## Overview

Expand the existing ML layer from a single LightGBM binary classifier (10% weight in scoring) to four production-ready models covering retailer visit scoring, demand forecasting, churn risk, and grower engagement. All models train at server startup, results are cached in memory, and each logs a validation metric. Graceful fallback to zeros on failure — nothing crashes the API.

---

## Architecture

A new `src/model_cache.py` coordinates training of all four models and exposes scored DataFrames. API routers read from the cache. No disk persistence.

```
DataStore (loaded at startup)
    └─> ModelCache.train_all()
            ├─> ml_scorer.py          → retailer_visit_score  (enhanced)
            ├─> demand_forecaster.py  → next_week_demand per SKU/tehsil
            ├─> churn_model.py        → churn_risk_score per retailer
            └─> engagement_model.py   → engagement_score per grower
```

`api/main.py` initialises `ModelCache` after `DataStore` loads. Existing routers are updated to pull new scores from the cache.

---

## Model 1 — Enhanced Retailer Visit Scorer (`src/ml_scorer.py`)

**What changes:** Add four new features; raise weight in `scoring_engine.py` from 10% → 25%.

**New features added to FEATURE_COLS:**
- `days_since_last_purchase` — recency signal
- `whatsapp_campaign_clicks` — digital engagement proxy (joined from whatsapp table)
- `campaign_attended_count` — offline engagement
- `sku_diversity_trend` — change in unique SKUs sold vs prior 4 weeks

**Target:** retailer's latest-week sales > district median (unchanged)  
**Model:** LightGBM Classifier  
**Validation:** ROC-AUC on 20% stratified holdout, logged at startup

---

## Model 2 — Demand Forecaster (`src/demand_forecaster.py`)

**Purpose:** Replace the fake random-number forecast in `api/routers/forecast.py` with real next-week demand predictions per SKU per tehsil.

**Feature matrix** (one row = SKU × tehsil × week):
- `lag_1_qty`, `lag_2_qty`, `lag_4_qty` — previous week sales
- `rolling_4w_mean`, `rolling_4w_std` — trend and volatility
- `pest_pressure` — district pest pressure for that week
- `avg_ndvi` — district NDVI for that week
- `temp_c`, `rain_mm`, `humidity` — district weather averages
- `week_of_year` — seasonal position

**Target:** `next_week_qty` (actual sales qty the following week)  
**Model:** LightGBM Regressor  
**Validation:** MAE and R² on 20% holdout, logged at startup  
**Output:** `demand_forecaster.predict(tehsil, sku_name)` → predicted units + confidence band (±1 std of residuals)

`forecast.py` router calls this instead of `np.random`.

---

## Model 3 — Retailer Churn Risk (`src/churn_model.py`)

**Purpose:** Score retailers 0–100 on likelihood of disengaging so reps can intervene.

**Features:**
- `sales_30d` — total units purchased last 30 days
- `sales_60d` — total units purchased prior 30–60 days
- `sales_trend_ratio` — sales_30d / (sales_60d + 1); < 1 = declining
- `days_since_last_purchase` — recency
- `days_since_last_visit` — rep visit gap
- `oos_rate` — fraction of SKUs out-of-stock in latest inventory week
- `inventory_trend` — total inventory now vs 4 weeks ago (negative = declining)

**Target:** 1 = churned (had purchases in days 30–60 window, zero in last 30 days)  
**Model:** LightGBM Classifier → `churn_risk_score` 0–100 (probability × 100)  
**Validation:** ROC-AUC on 20% holdout  
**Exposed on:** `GET /api/outlets` — new `churn_risk_score` field per retailer

---

## Model 4 — Grower Engagement Scorer (`src/engagement_model.py`)

**Purpose:** Predict which growers will respond to the next WhatsApp message or rep visit.

**Features:**
- `whatsapp_delivered` — bool (0/1)
- `whatsapp_opened` — bool
- `whatsapp_clicked` — bool
- `offline_campaign_attended` — bool
- `device_type_smartphone` — encoded (1 if smartphone)
- `grower_age` — raw age
- `farm_size_acres` — raw farm size
- `growth_stage_score` — mapped from current_stage (uses GROWTH_SCORE_MAP from scoring_engine)
- `ndvi_score` — from scoring_engine NDVI signal
- `pest_pressure` — district pest pressure

**Target:** 1 = engaged (opened OR clicked OR attended offline campaign)  
**Model:** LightGBM Classifier → `engagement_score` 0–100  
**Validation:** ROC-AUC on 20% holdout  
**Exposed on:** `GET /api/customers` — new `engagement_score` field per grower

---

## Validation Strategy

Each model logs on startup:
```
[ML] demand_forecaster trained — val MAE 12.3 | R² 0.61 | 8420 rows
[ML] churn_model trained — val AUC 0.7812 | 4000 retailers scored
[ML] engagement_model trained — val AUC 0.6934 | 6000 growers scored
[ML] ml_scorer (enhanced) trained — val AUC 0.7201 | 4000 retailers scored
```

Thresholds for warning (not failure):
- Classifiers: AUC < 0.55 → log warning
- Regressor: R² < 0.10 → log warning

All models fall back to zeros on any exception — API never crashes.

---

## File Changes Summary

| File | Change |
|------|--------|
| `src/ml_scorer.py` | Add 4 new features, update FEATURE_COLS |
| `src/demand_forecaster.py` | New — LightGBM regressor |
| `src/churn_model.py` | New — LightGBM classifier |
| `src/engagement_model.py` | New — LightGBM classifier |
| `src/model_cache.py` | New — coordinates all model training |
| `src/scoring_engine.py` | Raise ML weight 10% → 25% |
| `api/main.py` | Initialise ModelCache at startup |
| `api/routers/forecast.py` | Use demand_forecaster predictions |
| `api/routers/outlets.py` | Add churn_risk_score field |
| `api/routers/analytics_fe.py` | Add engagement_score to customer data |

---

## Out of Scope

- Model persistence to disk (no joblib/pickle)
- Real-time retraining (train once at startup)
- Hyperparameter tuning beyond existing defaults
- A/B testing between approaches
