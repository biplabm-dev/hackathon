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

    # Inventory: all retailers x all SKUs x all weeks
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
