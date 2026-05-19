# tests/test_ml_scorer.py
import pandas as pd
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
