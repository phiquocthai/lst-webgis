"""
ai_lab.py - Thí nghiệm huấn luyện AI cho tab "Huấn luyện AI Lab".

Khác với bản cũ (models_ai.run_model_training được gọi trực tiếp):
  1. Các lựa chọn tiền xử lý trên giao diện (thiếu / nhiễu / chuẩn hóa) được ÁP DỤNG THẬT.
     Trước đây backend nhận nhưng bỏ qua, luôn dùng IQR mặc định và không chuẩn hóa.
  2. Mọi ngưỡng (IQR, Z-score, khí hậu trạm-tháng, scaler) chỉ tính trên tập TRAIN.
  3. Luôn chạy kèm 2 mô hình cơ sở (Persistence, Climatology) để biết AI có thật sự
     tốt hơn "đoán theo mùa" hay không. R² cao một mình không nói lên điều đó.
  4. Trả thêm: độ quan trọng đặc trưng, sai số theo khu vực, chuỗi thực/dự báo,
     số dòng mỗi tập và các cảnh báo trung thực.
  5. Chỉ chấm điểm trên dòng có LST đo thật; nhãn nhiễu ở train/val bị loại,
     nhãn test giữ nguyên để đánh giá trung thực.

Thư viện nặng (xgboost, statsmodels, torch) chỉ được import khi chọn đúng mô hình.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
try:
    from sklearn.ensemble import RandomForestRegressor
    from sklearn.preprocessing import MinMaxScaler, StandardScaler
except Exception:
    RandomForestRegressor = None
    MinMaxScaler = None
    StandardScaler = None

SEED = 42
KEY = "ma_khu_vuc"


# --------------------------------------------------------------------------- chỉ số
def metrics(y, p) -> Dict[str, float]:
    y = np.asarray(y, dtype=float)
    p = np.asarray(p, dtype=float)
    ok = ~(np.isnan(y) | np.isnan(p))
    y, p = y[ok], p[ok]
    n = len(y)
    if n == 0:
        return {"n": 0, "mae": None, "rmse": None, "r2": None, "mape": None, "bias": None}
    d = y - p
    ss_tot = float(np.sum((y - y.mean()) ** 2))
    nz = np.abs(y) > 1e-4
    return {
        "n": int(n),
        "mae": round(float(np.mean(np.abs(d))), 3),
        "rmse": round(float(np.sqrt(np.mean(d ** 2))), 3),
        "r2": round(float(1 - np.sum(d ** 2) / ss_tot), 3) if ss_tot > 1e-9 else None,
        "mape": round(float(np.mean(np.abs(d[nz]) / np.abs(y[nz])) * 100), 2) if nz.any() else None,
        "bias": round(float(np.mean(d)), 3),
    }


# --------------------------------------------------------------------------- tiền xử lý
def _norm_choice(value: str, options: Dict[str, List[str]], default: str) -> str:
    v = (value or "").strip().lower().replace("-", "_")
    for key, words in options.items():
        if any(w in v for w in words):
            return key
    return default


def _prepare(df: pd.DataFrame, missing: str, outlier: str, norm: str,
             train_end: str, val_end: str, upper_bound: float, lower_bound: float):
    d = df.copy()
    d["date"] = pd.to_datetime(d["thoi_gian"])
    if KEY not in d.columns:
        d[KEY] = d["kinh_do"].round(4).astype(str) + "_" + d["vi_do"].round(4).astype(str)
    d[KEY] = d[KEY].astype(str)
    for c in ("ndvi", "luong_mua", "do_am_dat"):
        if c not in d.columns:
            d[c] = np.nan
    if "lop_phu_be_mat" not in d.columns:
        d["lop_phu_be_mat"] = "NA"
    d["lop_phu_be_mat"] = d["lop_phu_be_mat"].fillna("NA").astype(str)
    d["lst"] = pd.to_numeric(d["gia_tri_lst"], errors="coerce")
    d = d.drop_duplicates([KEY, "date"]).sort_values([KEY, "date"]).reset_index(drop=True)

    t_end, v_end = pd.to_datetime(train_end), pd.to_datetime(val_end)
    d["split"] = np.where(d["date"] <= t_end, "train", np.where(d["date"] <= v_end, "val", "test"))
    is_train = d["split"] == "train"
    if is_train.sum() < 10 or (d["split"] == "val").sum() < 1 or (d["split"] == "test").sum() < 1:
        raise ValueError(
            f"Không đủ dữ liệu theo mốc train_end={train_end}, val_end={val_end} "
            f"(train={int(is_train.sum())}, val={int((d['split']=='val').sum())}, test={int((d['split']=='test').sum())}). "
            "Hãy chọn mốc khác ở tab Nạp dữ liệu & Tiền xử lý."
        )

    missing_found = int(d["lst"].isna().sum())
    if missing == "drop":
        d = d.dropna(subset=["lst"]).reset_index(drop=True)
        is_train = d["split"] == "train"

    # --- Ngưỡng nhiễu: CHỈ tính trên train
    tr_lst = d.loc[is_train, "lst"].dropna()
    if outlier == "iqr":
        q1, q3 = tr_lst.quantile(0.25), tr_lst.quantile(0.75)
        lo, hi = float(q1 - 1.5 * (q3 - q1)), float(q3 + 1.5 * (q3 - q1))
    elif outlier == "z_score":
        lo, hi = float(tr_lst.mean() - 3 * tr_lst.std()), float(tr_lst.mean() + 3 * tr_lst.std())
    else:  # ngưỡng vật lý
        lo, hi = float(lower_bound), float(upper_bound)
    out_mask = d["lst"].notna() & ((d["lst"] < lo) | (d["lst"] > hi))
    outliers = {s: int((out_mask & (d["split"] == s)).sum()) for s in ("train", "val", "test")}

    # Nhãn dùng để học: bỏ nhãn nhiễu ở train/val. Test giữ nguyên để đánh giá trung thực.
    d["label"] = d["lst"].mask(out_mask & (d["split"] != "test"))
    # Đặc trưng lịch sử: kẹp về ngưỡng, rồi điền theo QUÁ KHỨ (không dùng tương lai).
    d["hist"] = d["lst"].clip(lo, hi)
    d["hist_ff"] = d.groupby(KEY)["hist"].ffill()
    d["lag1"] = d.groupby(KEY)["hist_ff"].shift(1)
    d["lag2"] = d.groupby(KEY)["hist_ff"].shift(2)
    d["roll3"] = d.groupby(KEY)["hist_ff"].transform(lambda s: s.shift(1).rolling(3, min_periods=1).mean())
    d["month"] = d["date"].dt.month
    d["ms"] = np.sin(2 * np.pi * d["month"] / 12)
    d["mc"] = np.cos(2 * np.pi * d["month"] / 12)

    train_mean = float(d.loc[is_train, "label"].mean())
    clim = d[is_train].groupby([KEY, "month"])["label"].mean().rename("clim")
    d = d.join(clim, on=[KEY, "month"])
    d["clim"] = d["clim"].fillna(train_mean)

    for c in ("ndvi", "luong_mua", "do_am_dat"):
        d[c] = d[c].fillna(d.loc[is_train, c].median() if d.loc[is_train, c].notna().any() else 0.0)
    for c in ("kinh_do", "vi_do"):
        if c not in d.columns:
            d[c] = 0.0
    lc = pd.get_dummies(d["lop_phu_be_mat"], prefix="lc", dtype=int)
    d = pd.concat([d, lc], axis=1)
    feats = ["kinh_do", "vi_do", "lag1", "lag2", "roll3", "ms", "mc", "clim",
             "ndvi", "luong_mua", "do_am_dat"] + list(lc.columns)
    d = d.dropna(subset=["lag1", "lag2"]).reset_index(drop=True)

    # --- Chuẩn hóa: fit trên TRAIN, áp lên cả 3 tập
    tr_rows = d["split"] == "train"
    scaler_info: Dict[str, Any] = {"method": "none"}
    if norm == "min_max":
        sc = MinMaxScaler().fit(d.loc[tr_rows, feats])
        scaler_info = {"method": "min_max", "min": round(float(tr_lst.min()), 2), "max": round(float(tr_lst.max()), 2)}
    elif norm == "z_score":
        sc = StandardScaler().fit(d.loc[tr_rows, feats])
        scaler_info = {"method": "z_score", "mean": round(float(tr_lst.mean()), 2), "std": round(float(tr_lst.std()), 2)}
    else:
        sc = None
    X = sc.transform(d[feats]) if sc is not None else d[feats].to_numpy(dtype=float)

    info = {
        "missing_found": missing_found,
        "missing_pct": round(missing_found / max(1, len(df)) * 100, 2),
        "bounds": [round(lo, 2), round(hi, 2)],
        "outliers_by_split": outliers,
        "scaler": scaler_info,
    }
    return d, X, feats, info


# --------------------------------------------------------------------------- mô hình
def _fit_tree(model_key: str, params: Optional[Dict[str, Any]]):
    if model_key == "RANDOM":
        p = {"n_estimators": 300, "max_depth": 10, "min_samples_leaf": 3, "random_state": SEED, "n_jobs": -1}
        p.update(params or {})
        return lambda: RandomForestRegressor(**p)
    try:
        import xgboost as xgb
    except Exception as e:  # noqa
        raise RuntimeError("Thiếu thư viện xgboost. Chạy: pip install -r requirements.txt") from e
    p = {"n_estimators": 300, "learning_rate": 0.05, "max_depth": 4, "subsample": 0.9, "random_state": SEED}
    p.update(params or {})
    return lambda: xgb.XGBRegressor(**p)


def _predict_tabular(model_key, d, X, feats, params):
    make = _fit_tree(model_key, params)
    split = d["split"].to_numpy()
    lab = d["label"].notna().to_numpy()
    tr = (split == "train") & lab
    va = split == "val"
    te = split == "test"
    m = make()
    m.fit(X[tr], d.loc[tr, "label"])
    val_pred = np.full(len(d), np.nan)
    val_pred[va] = m.predict(X[va])
    # refit train+val để dự báo test (không dùng nhãn test)
    tv = ((split == "train") | (split == "val")) & lab
    m2 = make()
    m2.fit(X[tv], d.loc[tv, "label"])
    pred = val_pred.copy()
    pred[te] = m2.predict(X[te])
    imp = getattr(m2, "feature_importances_", None)
    importances = dict(zip(feats, map(float, imp))) if imp is not None else None
    return pred, importances, f"{len(feats)} đặc trưng; train {int(tr.sum())}, val {int(va.sum())}, test {int(te.sum())} dòng"


def _predict_arima(d, params):
    try:
        from statsmodels.tsa.arima.model import ARIMA
    except Exception as e:  # noqa
        raise RuntimeError("Thiếu thư viện statsmodels. Chạy: pip install -r requirements.txt") from e
    order = (int((params or {}).get("p", 2)), int((params or {}).get("d", 1)), int((params or {}).get("q", 1)))
    obs = d[d["lst"].notna() & (d["label"].notna() | (d["split"] == "test"))]
    s = obs.groupby("date")["lst"].mean().sort_index()
    sp = obs.groupby("date")["split"].first().reindex(s.index)
    tr_s, va_s, te_s = s[sp == "train"], s[sp == "val"], s[sp == "test"]
    if len(tr_s) < 8 or len(va_s) == 0 or len(te_s) == 0:
        raise ValueError("Không đủ mốc thời gian để chạy ARIMA theo mốc chia đã chọn.")
    f_val = ARIMA(tr_s, order=order).fit().forecast(len(va_s))
    f_te = ARIMA(pd.concat([tr_s, va_s]), order=order).fit().forecast(len(te_s))
    mp = {**dict(zip(va_s.index, np.asarray(f_val))), **dict(zip(te_s.index, np.asarray(f_te)))}
    pred = d["date"].map(mp).to_numpy(dtype=float)
    return pred, None, f"ARIMA{order} chỉ dự báo trung bình toàn vùng ({len(tr_s)} mốc train), gán cho mọi khu vực"


def _predict_gcn(d, params, train_end, val_end):
    try:
        from gcn_lstm_torch import train_gcn_lstm, TORCH_AVAILABLE
        if not TORCH_AVAILABLE:
            raise ImportError("torch")
    except Exception as e:  # noqa
        raise RuntimeError("Thiếu thư viện torch. Chạy: pip install -r requirements.txt") from e
    hp = params or {}
    src = d.rename(columns={"date": "thoi_gian"})[["thoi_gian", "kinh_do", "vi_do", "ndvi", "luong_mua", "do_am_dat"]].copy()
    src["gia_tri_lst"] = d["label"].where(d["split"] != "test", d["lst"]).values
    res = train_gcn_lstm(
        src, train_end_date=train_end, val_end_date=val_end,
        seq_len=int(hp.get("seq_len", 4)), gcn_hidden=int(hp.get("gcn_hidden", 16)),
        lstm_hidden=int(hp.get("lstm_hidden", 32)), epochs=int(hp.get("epochs", 150)),
        lr=float(hp.get("lr", 0.01)), k_neighbors=int(hp.get("k_neighbors", 4)),
    )
    return res


# --------------------------------------------------------------------------- điểm vào chính
def run_experiment(
    df: pd.DataFrame,
    model_name: str,
    missing_strategy: str = "Noi_suy_tuyen_tinh",
    outlier_strategy: str = "IQR",
    norm_method: str = "Min-Max",
    train_end_date: str = "2023-12-31",
    val_end_date: str = "2024-12-31",
    hyper_params: Optional[Dict[str, Any]] = None,
    upper_bound: float = 60.0,
    lower_bound: float = 15.0,
) -> Dict[str, Any]:
    if df is None or df.empty or len(df) < 30:
        raise ValueError("Không đủ dữ liệu LST để huấn luyện (cần tối thiểu 30 bản ghi).")

    missing = _norm_choice(missing_strategy, {"drop": ["loai_bo", "drop"]}, "interpolate")
    outlier = _norm_choice(outlier_strategy, {"iqr": ["iqr"], "z_score": ["z_score", "zscore"], "threshold": ["nguong", "thresh"]}, "iqr")
    norm = _norm_choice(norm_method, {"min_max": ["min_max", "minmax"], "z_score": ["z_score", "zscore"], "none": ["khong", "none"]}, "min_max")

    d, X, feats, pre = _prepare(df, missing, outlier, norm, train_end_date, val_end_date, upper_bound, lower_bound)
    name = model_name.strip().upper()
    warnings: List[str] = []
    importances = None
    gcn_extra = None

    if "ARIMA" in name:
        pred, importances, details = _predict_arima(d, hyper_params)
        model_label = "ARIMA"
        warnings.append("ARIMA chỉ dự báo một đường trung bình toàn vùng nên không phân biệt được các khu vực với nhau.")
    elif "LSTM" in name or "GCN" in name:
        gcn_extra = _predict_gcn(d, hyper_params, train_end_date, val_end_date)
        pred = None
        model_label = "GCN-LSTM"
        details = (f"GCN-LSTM: {gcn_extra['num_stations']} khu vực, seq_len={gcn_extra['seq_len']}, "
                   f"{gcn_extra['epochs_run']} epoch, best_val_loss={gcn_extra['best_val_loss']}")
        warnings.append("GCN-LSTM đánh giá trên cửa sổ trượt riêng nên số mẫu có thể lệch vài mốc so với hai mô hình cơ sở.")
    elif "XGB" in name:
        pred, importances, details = _predict_tabular("XGB", d, X, feats, hyper_params)
        model_label = "XGBoost"
    else:
        pred, importances, details = _predict_tabular("RANDOM", d, X, feats, hyper_params)
        model_label = "Random Forest"

    d["pred"] = pred if pred is not None else np.nan
    d["persistence"] = d["lag1"]
    d["climatology"] = d["clim"]

    def score(col, split):
        sub = d[(d["split"] == split) & d["lst"].notna()]
        if split != "test":
            sub = sub[sub["label"].notna()]
        return metrics(sub["lst"], sub[col])

    if gcn_extra is not None:
        val_m = metrics(gcn_extra["val_true"], gcn_extra["val_pred"])
        test_m = metrics(gcn_extra["test_true"], gcn_extra["test_pred"])
    else:
        val_m, test_m = score("pred", "val"), score("pred", "test")
    base = {
        "persistence": {"val": score("persistence", "val"), "test": score("persistence", "test")},
        "climatology": {"val": score("climatology", "val"), "test": score("climatology", "test")},
    }

    clim_mae = base["climatology"]["test"]["mae"]
    skill = None
    if test_m["mae"] is not None and clim_mae:
        skill = round((clim_mae - test_m["mae"]) / clim_mae * 100, 1)
        if skill <= 0:
            warnings.append("Mô hình KHÔNG vượt mô hình Climatology (chỉ dùng trung bình theo khu vực và tháng). R² cao chủ yếu do tính mùa vụ.")
        elif skill < 10:
            warnings.append(f"Mô hình chỉ cải thiện MAE {skill}% so với Climatology: mức cải thiện nhỏ, R² cao chủ yếu do tính mùa vụ.")
    if test_m["mae"] is not None and val_m["mae"] and test_m["mae"] > 1.3 * val_m["mae"]:
        warnings.append("Sai số tập Test cao hơn Val đáng kể: mô hình có thể không ổn định khi dữ liệu thay đổi theo thời gian.")
    if test_m["n"] and test_m["n"] < 100:
        warnings.append(f"Tập Test chỉ có {test_m['n']} mẫu có LST đo thật, kết luận cần thận trọng.")
    if pre["outliers_by_split"]["test"]:
        warnings.append(f"{pre['outliers_by_split']['test']} giá trị nhiễu ở tập Test được giữ nguyên để đánh giá trung thực.")

    split_counts = {s: int(((d["split"] == s) & d["lst"].notna()).sum()) for s in ("train", "val", "test")}

    # --- dữ liệu cho biểu đồ
    series: List[Dict[str, Any]] = []
    scatter: List[List[float]] = []
    per_area: List[Dict[str, Any]] = []
    if pred is not None:
        te = d[(d["split"] == "test") & d["lst"].notna() & d["pred"].notna()]
        g = te.groupby("date").agg(actual=("lst", "mean"), pred=("pred", "mean"), base=("climatology", "mean"))
        series = [{"date": i.strftime("%Y-%m-%d"), "actual": round(float(r.actual), 2),
                   "pred": round(float(r.pred), 2), "clim": round(float(r.base), 2)} for i, r in g.iterrows()]
        samp = te.sample(min(250, len(te)), random_state=SEED) if len(te) else te
        scatter = [[round(float(a), 2), round(float(b), 2)] for a, b in zip(samp["lst"], samp["pred"])]
        err = te.assign(ae=(te["lst"] - te["pred"]).abs()).groupby(KEY)["ae"].agg(["mean", "size"]).sort_values("mean", ascending=False)
        per_area = [{"ma_khu_vuc": str(k), "mae": round(float(r["mean"]), 3), "n": int(r["size"])} for k, r in err.head(8).iterrows()]
    else:
        n = len(gcn_extra["test_true"])
        idx = np.random.default_rng(SEED).choice(n, min(250, n), replace=False) if n else []
        scatter = [[round(float(gcn_extra["test_true"][i]), 2), round(float(gcn_extra["test_pred"][i]), 2)] for i in idx]

    top_imp = []
    if importances:
        top_imp = [{"feature": k, "value": round(v, 4)} for k, v in sorted(importances.items(), key=lambda kv: -kv[1])[:10]]

    return {
        "model": model_label,
        "val_metrics": val_m,
        "test_metrics": test_m,
        "baselines": base,
        "skill_vs_climatology_pct": skill,
        "split": {"train_end": train_end_date, "val_end": val_end_date, "rows": split_counts},
        "preprocessing": {
            "missing": missing, "outlier": outlier, "norm": norm,
            "missing_note": ("Hàng thiếu bị loại" if missing == "drop" else "Điền theo giá trị trước đó (không dùng thông tin tương lai)"),
            **pre,
        },
        "feature_importances": top_imp,
        "series": series,
        "scatter": scatter,
        "per_area": per_area,
        "warnings": warnings,
        "details": details,
    }
