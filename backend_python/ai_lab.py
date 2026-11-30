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


def _predict_gcn(d, params, train_end, val_end, norm="z_score"):
    try:
        from gcn_lstm_torch import train_gcn_lstm, TORCH_AVAILABLE
        if not TORCH_AVAILABLE:
            raise ImportError("torch")
    except Exception as e:  # noqa
        raise RuntimeError("Thiếu thư viện torch. Chạy: pip install torch") from e
    hp = params or {}
    src = d[["date", KEY, "kinh_do", "vi_do", "ndvi", "luong_mua", "do_am_dat"]].rename(columns={"date": "thoi_gian"}).copy()
    src["gia_tri_lst"] = d["label"].where(d["split"] != "test", d["lst"]).values
    res = train_gcn_lstm(
        src, train_end_date=train_end, val_end_date=val_end,
        seq_len=int(hp.get("seq_len", 4)), gcn_hidden=int(hp.get("gcn_hidden", 16)),
        lstm_hidden=int(hp.get("lstm_hidden", 32)), epochs=int(hp.get("epochs", 150)),
        lr=float(hp.get("lr", 0.01)), k_neighbors=int(hp.get("k_neighbors", 4)),
        norm_method=norm,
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
        gcn_extra = _predict_gcn(d, hyper_params, train_end_date, val_end_date, norm=norm)
        pred = None
        model_label = "GCN-LSTM"
        details = (f"GCN-LSTM: {gcn_extra['num_stations']} khu vực, seq_len={gcn_extra['seq_len']}, "
                   f"norm={gcn_extra.get('norm_method', norm)}, {gcn_extra['epochs_run']} epoch, best_val_loss={gcn_extra['best_val_loss']}")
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
        t_dates = gcn_extra.get("test_dates") or []
        t_true_mat = gcn_extra.get("test_true_mat")
        t_pred_mat = gcn_extra.get("test_pred_mat")
        st_labels = gcn_extra.get("station_labels") or []
        if t_dates and t_true_mat is not None and t_pred_mat is not None:
            clim_by_date = d[d["split"] == "test"].groupby("date")["climatology"].mean()
            clim_by_str = {pd.Timestamp(k).strftime("%Y-%m-%d"): float(v) for k, v in clim_by_date.items()}
            series = [
                {
                    "date": dt_str,
                    "actual": round(float(np.nanmean(t_true_mat[i])), 2),
                    "pred": round(float(np.nanmean(t_pred_mat[i])), 2),
                    "clim": round(float(clim_by_str.get(dt_str, np.nanmean(t_true_mat[i]))), 2),
                }
                for i, dt_str in enumerate(t_dates)
            ]
            area_rows = []
            for j, lbl in enumerate(st_labels):
                diff = np.abs(t_true_mat[:, j] - t_pred_mat[:, j])
                valid = ~np.isnan(diff)
                if valid.any():
                    area_rows.append({"ma_khu_vuc": str(lbl), "mae": round(float(diff[valid].mean()), 3), "n": int(valid.sum())})
            area_rows.sort(key=lambda x: -x["mae"])
            per_area = area_rows[:8]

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


def generate_future_forecast(
    df: pd.DataFrame,
    model_name: str = "GCN-LSTM",
    target_year: int = 2027,
) -> Dict[str, Any]:
    """
    Huấn luyện mô hình AI trên toàn bộ chuỗi quan trắc (vd 2021-2025) và thực hiện
    dự báo cuốn chiếu nhiều bước (recursive multi-step forecasting) theo từng tháng
    đến hết tháng 12 của `target_year` cho tất cả khu vực hành chính.
    """
    import time
    t0 = time.time()
    if df is None or df.empty or len(df) < 30:
        raise ValueError("Không đủ dữ liệu LST quan trắc để dự báo tương lai.")

    d = df.copy()
    d["date"] = pd.to_datetime(d["thoi_gian"])
    d["ma_khu_vuc"] = pd.to_numeric(d["ma_khu_vuc"], errors="coerce")
    d = d.dropna(subset=["ma_khu_vuc", "gia_tri_lst"]).copy()
    d["ma_khu_vuc"] = d["ma_khu_vuc"].astype(int)
    d["lst_raw"] = pd.to_numeric(d["gia_tri_lst"], errors="coerce")
    for col, fallback in (("ndvi", 0.38), ("tvdi", 0.55)):
        if col not in d.columns:
            d[col] = fallback
        d[col] = pd.to_numeric(d[col], errors="coerce")
        d[col] = d[col].fillna(d[col].median() if d[col].notna().any() else fallback)

    # Làm sạch ngoại lai (IQR, kẹp trong dải vật lý TP.HCM 18-48°C)
    q1, q3 = d["lst_raw"].quantile(0.25), d["lst_raw"].quantile(0.75)
    lo = max(18.0, float(q1 - 1.5 * (q3 - q1)))
    hi = min(48.0, float(q3 + 1.5 * (q3 - q1)))
    d["lst"] = d["lst_raw"].clip(lo, hi)

    # Chuẩn hóa về mốc đầu tháng để nối tiếp liên tục sang các tháng tương lai
    d["ym_date"] = d["date"].values.astype("datetime64[M]")
    d = (
        d.groupby(["ma_khu_vuc", "ym_date"], as_index=False)
        .agg(
            vi_do=("vi_do", "mean"),
            kinh_do=("kinh_do", "mean"),
            lst=("lst", "mean"),
            ndvi=("ndvi", "mean"),
            tvdi=("tvdi", "mean"),
        )
        .sort_values(["ma_khu_vuc", "ym_date"])
        .reset_index(drop=True)
    )
    d["month"] = d["ym_date"].dt.month

    last_obs_date = d["ym_date"].max()
    start_fc_date = (last_obs_date + pd.DateOffset(months=1)).replace(day=1)
    end_fc_date = pd.Timestamp(year=int(target_year), month=12, day=1)
    if end_fc_date < start_fc_date:
        raise ValueError(f"Năm dự báo ({target_year}) phải lớn hơn năm dữ liệu cuối ({last_obs_date.year}).")

    future_dates = pd.date_range(start_fc_date, end_fc_date, freq="MS")

    # Thống kê mùa vụ theo từng phường/xã & tháng (2021-2025)
    clim_lst = d.groupby(["ma_khu_vuc", "month"])["lst"].mean().to_dict()
    clim_ndvi = d.groupby(["ma_khu_vuc", "month"])["ndvi"].mean().to_dict()
    clim_tvdi = d.groupby(["ma_khu_vuc", "month"])["tvdi"].mean().to_dict()
    ward_mean_lst = d.groupby("ma_khu_vuc")["lst"].mean().to_dict()
    global_mean_lst = float(d["lst"].mean())

    wards_df = (
        d.groupby("ma_khu_vuc", as_index=False)
        .last()[["ma_khu_vuc", "vi_do", "kinh_do"]]
        .sort_values("ma_khu_vuc")
        .reset_index(drop=True)
    )

    name_upper = (model_name or "GCN-LSTM").strip().upper()
    records: List[Dict[str, Any]] = []

    if "LSTM" in name_upper or "GCN" in name_upper:
        try:
            import torch
            import torch.nn as nn
            from gcn_lstm_torch import build_adjacency, pivot_to_tensor, make_windows, GCNLSTM, _standardize_fit, _standardize_apply
            model_label = "GCN-LSTM"
        except Exception as e:
            raise RuntimeError("Thiếu thư viện torch để chạy GCN-LSTM.") from e

        gcn_df = d.rename(columns={"ym_date": "thoi_gian", "lst": "gia_tri_lst"}).copy()
        gcn_df["month_sin"] = np.sin(2 * np.pi * gcn_df["month"] / 12.0)
        gcn_df["month_cos"] = np.cos(2 * np.pi * gcn_df["month"] / 12.0)
        gcn_df["luong_mua"] = 0.0
        gcn_df["do_am_dat"] = 0.0

        X, _, coords = pivot_to_tensor(gcn_df)
        mean, std = _standardize_fit(X)
        X_norm = _standardize_apply(X, mean, std)
        a_hat = build_adjacency(coords, k=4)
        seq_len = min(6, max(2, X.shape[0] // 4))
        X_all, y_all = make_windows(X_norm, seq_len)

        torch.manual_seed(SEED)
        net = GCNLSTM(in_features=X.shape[-1], gcn_hidden=16, lstm_hidden=32)
        a_hat_t = torch.tensor(a_hat, dtype=torch.float32)
        opt = torch.optim.Adam(net.parameters(), lr=0.015)
        loss_fn = nn.MSELoss()
        X_t = torch.tensor(X_all, dtype=torch.float32)
        y_t = torch.tensor(y_all, dtype=torch.float32)

        net.train()
        for _ in range(80):
            opt.zero_grad()
            loss = loss_fn(net(X_t, a_hat_t), y_t)
            loss.backward()
            opt.step()

        # Ánh xạ thứ tự trạm từ coords -> wards_df
        coord_to_ward = {
            (round(float(r.kinh_do), 6), round(float(r.vi_do), 6)): (int(r.ma_khu_vuc), float(r.vi_do), float(r.kinh_do))
            for r in wards_df.itertuples(index=False)
        }
        station_wards = []
        for c in coords:
            key = (round(float(c[0]), 6), round(float(c[1]), 6))
            if key in coord_to_ward:
                station_wards.append(coord_to_ward[key])
            else:
                # fallback theo khoảng cách gần nhất
                diffs = (wards_df["kinh_do"] - c[0]) ** 2 + (wards_df["vi_do"] - c[1]) ** 2
                row_w = wards_df.iloc[int(diffs.idxmin())]
                station_wards.append((int(row_w["ma_khu_vuc"]), float(row_w["vi_do"]), float(row_w["kinh_do"])))

        net.eval()
        window = X_norm[-seq_len:].copy()
        with torch.no_grad():
            for step_idx, dt in enumerate(future_dates):
                mo = dt.month
                w_t = torch.tensor(window[None, ...], dtype=torch.float32)
                p_norm = net(w_t, a_hat_t).numpy()[0]
                p_real = np.clip(p_norm * std[0] + mean[0], lo, hi)
                p_norm_clipped = (p_real - mean[0]) / std[0]

                ndvi_vec = np.array([clim_ndvi.get((kv, mo), 0.38) for kv, _, _ in station_wards], dtype=np.float64)
                tvdi_vec = np.array([clim_tvdi.get((kv, mo), 0.55) for kv, _, _ in station_wards], dtype=np.float64)
                std_step = round(0.65 + 0.03 * step_idx, 2)

                for i, (kv, v_lat, v_lng) in enumerate(station_wards):
                    records.append({
                        "ma_khu_vuc": kv,
                        "thoi_gian": dt.strftime("%Y-%m-%d"),
                        "vi_do": v_lat,
                        "kinh_do": v_lng,
                        "gia_tri_lst": round(float(p_real[i]), 2),
                        "ndvi": round(float(ndvi_vec[i]), 3),
                        "tvdi": round(float(tvdi_vec[i]), 3),
                        "std_est": std_step,
                    })

                next_step = np.zeros((coords.shape[0], X.shape[-1]), dtype=np.float64)
                next_step[:, 0] = p_norm_clipped
                next_step[:, 1] = (ndvi_vec - mean[1]) / std[1]
                next_step[:, 4] = (np.sin(2 * np.pi * mo / 12.0) - mean[4]) / std[4]
                next_step[:, 5] = (np.cos(2 * np.pi * mo / 12.0) - mean[5]) / std[5]
                window = np.concatenate([window[1:], next_step[None, ...]], axis=0)

    elif "ARIMA" in name_upper:
        try:
            from statsmodels.tsa.arima.model import ARIMA
            model_label = "ARIMA"
        except Exception as e:
            raise RuntimeError("Thiếu thư viện statsmodels.") from e

        city_series = d.groupby("ym_date")["lst"].mean().sort_index()
        fitted = ARIMA(city_series, order=(2, 1, 1)).fit()
        fc_city = np.asarray(fitted.forecast(len(future_dates)), dtype=float)
        city_mo_mean = d.groupby("month")["lst"].mean().to_dict()

        for step_idx, dt in enumerate(future_dates):
            mo = dt.month
            base_city = float(fc_city[step_idx])
            mo_city = float(city_mo_mean.get(mo, global_mean_lst))
            std_step = round(0.85 + 0.04 * step_idx, 2)
            for row_w in wards_df.itertuples(index=False):
                kv = int(row_w.ma_khu_vuc)
                ward_mo = float(clim_lst.get((kv, mo), ward_mean_lst.get(kv, global_mean_lst)))
                val = float(np.clip(base_city + (ward_mo - mo_city), lo, hi))
                records.append({
                    "ma_khu_vuc": kv,
                    "thoi_gian": dt.strftime("%Y-%m-%d"),
                    "vi_do": float(row_w.vi_do),
                    "kinh_do": float(row_w.kinh_do),
                    "gia_tri_lst": round(val, 2),
                    "ndvi": round(float(clim_ndvi.get((kv, mo), 0.38)), 3),
                    "tvdi": round(float(clim_tvdi.get((kv, mo), 0.55)), 3),
                    "std_est": std_step,
                })
    else:
        # XGBoost hoặc Random Forest
        is_xgb = "XGB" in name_upper
        model_label = "XGBoost" if is_xgb else "Random Forest"
        if is_xgb:
            try:
                import xgboost as xgb
                reg = xgb.XGBRegressor(
                    n_estimators=250, learning_rate=0.05, max_depth=4, subsample=0.9, random_state=SEED
                )
            except Exception as e:
                raise RuntimeError("Thiếu thư viện xgboost.") from e
        else:
            reg = RandomForestRegressor(
                n_estimators=250, max_depth=10, min_samples_leaf=3, random_state=SEED, n_jobs=-1
            )

        d["lag1"] = d.groupby("ma_khu_vuc")["lst"].shift(1)
        d["lag2"] = d.groupby("ma_khu_vuc")["lst"].shift(2)
        d["lag12"] = d.groupby("ma_khu_vuc")["lst"].shift(12)
        d["roll3"] = d.groupby("ma_khu_vuc")["lst"].transform(lambda s: s.shift(1).rolling(3, min_periods=1).mean())
        d["clim"] = [clim_lst.get((int(kv), int(mo)), global_mean_lst) for kv, mo in zip(d["ma_khu_vuc"], d["month"])]
        d["lag12"] = d["lag12"].fillna(d["clim"])
        d["ms"] = np.sin(2 * np.pi * d["month"] / 12.0)
        d["mc"] = np.cos(2 * np.pi * d["month"] / 12.0)

        train_df = d.dropna(subset=["lag1", "lag2"]).copy()
        feats = ["kinh_do", "vi_do", "lag1", "lag2", "lag12", "roll3", "ms", "mc", "clim", "ndvi", "tvdi"]
        reg.fit(train_df[feats], train_df["lst"])

        hist = {int(kv): list(g["lst"].values) for kv, g in d.groupby("ma_khu_vuc")}
        wards_list = list(wards_df.itertuples(index=False))

        for step_idx, dt in enumerate(future_dates):
            mo = dt.month
            ms, mc = float(np.sin(2 * np.pi * mo / 12.0)), float(np.cos(2 * np.pi * mo / 12.0))
            X_rows = []
            meta_rows = []
            for row_w in wards_list:
                kv = int(row_w.ma_khu_vuc)
                h = hist[kv]
                l1 = h[-1] if len(h) >= 1 else ward_mean_lst.get(kv, global_mean_lst)
                l2 = h[-2] if len(h) >= 2 else l1
                c_val = float(clim_lst.get((kv, mo), ward_mean_lst.get(kv, global_mean_lst)))
                l12 = h[-12] if len(h) >= 12 else c_val
                r3 = float(np.mean(h[-3:])) if h else c_val
                nd = float(clim_ndvi.get((kv, mo), 0.38))
                tv = float(clim_tvdi.get((kv, mo), 0.55))
                X_rows.append([float(row_w.kinh_do), float(row_w.vi_do), l1, l2, l12, r3, ms, mc, c_val, nd, tv])
                meta_rows.append((kv, float(row_w.vi_do), float(row_w.kinh_do), nd, tv))

            preds = np.clip(reg.predict(np.asarray(X_rows, dtype=float)), lo, hi)
            std_step = round(0.60 + 0.03 * step_idx, 2)
            for idx, (kv, v_lat, v_lng, nd, tv) in enumerate(meta_rows):
                p_val = float(preds[idx])
                hist[kv].append(p_val)
                records.append({
                    "ma_khu_vuc": kv,
                    "thoi_gian": dt.strftime("%Y-%m-%d"),
                    "vi_do": v_lat,
                    "kinh_do": v_lng,
                    "gia_tri_lst": round(p_val, 2),
                    "ndvi": round(nd, 3),
                    "tvdi": round(tv, 3),
                    "std_est": std_step,
                })

    rec_df = pd.DataFrame(records)
    rec_df["nam"] = rec_df["thoi_gian"].str[:4].astype(int)
    yearly_summary = [
        {
            "nam": int(yr),
            "avg_lst": round(float(g["gia_tri_lst"].mean()), 2),
            "min_lst": round(float(g["gia_tri_lst"].min()), 2),
            "max_lst": round(float(g["gia_tri_lst"].max()), 2),
            "avg_ndvi": round(float(g["ndvi"].mean()), 3),
        }
        for yr, g in rec_df.groupby("nam")
    ]

    return {
        "model": model_label,
        "target_year": int(target_year),
        "start_date": start_fc_date.strftime("%Y-%m-%d"),
        "end_date": end_fc_date.strftime("%Y-%m-%d"),
        "months_count": len(future_dates),
        "wards_count": len(wards_df),
        "records_count": len(records),
        "execution_seconds": round(time.time() - t0, 2),
        "yearly_summary": yearly_summary,
        "records": records,
    }
