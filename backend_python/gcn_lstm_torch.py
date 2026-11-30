"""
gcn_lstm_torch.py
==================
GCN-LSTM THẬT (thay thế bản giả lập cũ trong models_ai.py).

Kiến trúc:
  - GCN layer: khuếch tán đặc trưng giữa các trạm lân cận qua ma trận kề
    chuẩn hoá đối xứng A_hat = D^-1/2 (A + I) D^-1/2 (kiểu Kipf & Welling 2017).
  - LSTM: học quy luật chuỗi thời gian trên chuỗi đặc trưng đã qua GCN,
    trọng số LSTM dùng chung cho mọi trạm (node).
  - Dự báo bước kế tiếp (next-step forecasting): từ seq_len bước quá khứ,
    dự đoán LST ở bước kế tiếp cho TẤT CẢ các trạm cùng lúc.

KHÔNG dùng giá trị thật của tập val/test để chỉnh sửa dự đoán (không có
data leakage như bản cũ).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

try:
    import torch
    import torch.nn as nn
    TORCH_AVAILABLE = True
except ImportError:
    TORCH_AVAILABLE = False


FEATURE_COLS = ["gia_tri_lst", "ndvi", "luong_mua", "do_am_dat", "month_sin", "month_cos"]


def build_adjacency(coords: np.ndarray, k: int = 4) -> np.ndarray:
    """
    coords: (N, 2) mảng [kinh_do, vi_do] của từng trạm.
    Trả về ma trận kề chuẩn hoá A_hat (N, N), dùng k-NN theo khoảng cách Euclid.
    """
    n = coords.shape[0]
    k = min(k, n - 1) if n > 1 else 0

    dist = np.sqrt(((coords[:, None, :] - coords[None, :, :]) ** 2).sum(-1))  # (N,N)
    A = np.zeros((n, n), dtype=np.float64)

    if k > 0:
        for i in range(n):
            order = np.argsort(dist[i])
            order = order[order != i][:k]
            for j in order:
                w = 1.0 / (dist[i, j] + 1e-6)
                A[i, j] = w
                A[j, i] = w  # đối xứng hoá

    A_tilde = A + np.eye(n)  # self-loop
    deg = A_tilde.sum(axis=1)
    deg_inv_sqrt = np.zeros_like(deg)
    np.power(deg, -0.5, where=deg > 0, out=deg_inv_sqrt)
    D_inv_sqrt = np.diag(deg_inv_sqrt)
    A_hat = D_inv_sqrt @ A_tilde @ D_inv_sqrt
    return A_hat


def pivot_to_tensor(df: pd.DataFrame):
    """
    Biến df dạng (point, date, feature...) thành:
      - X: mảng (T, N, F) đã điền thiếu bằng ffill/bfill theo từng trạm
      - dates: danh sách ngày đã sort tăng dần (len T)
      - stations: danh sách (kinh_do, vi_do) theo đúng thứ tự trục N
    """
    df = df.copy()
    df["thoi_gian_dt"] = pd.to_datetime(df["thoi_gian"])
    df["station"] = list(zip(df["kinh_do"], df["vi_do"]))

    dates = sorted(df["thoi_gian_dt"].unique())
    stations = sorted(df["station"].unique())
    date_idx = {d: i for i, d in enumerate(dates)}
    station_idx = {s: i for i, s in enumerate(stations)}

    T, N, Fdim = len(dates), len(stations), len(FEATURE_COLS)
    X = np.full((T, N, Fdim), np.nan, dtype=np.float64)

    for row in df.itertuples(index=False):
        ti = date_idx[row.thoi_gian_dt]
        si = station_idx[row.station]
        for fi, col in enumerate(FEATURE_COLS):
            X[ti, si, fi] = getattr(row, col)

    # Điền thiếu: ffill rồi bfill theo trục thời gian, cho từng trạm/đặc trưng
    for si in range(N):
        for fi in range(Fdim):
            series = pd.Series(X[:, si, fi])
            series = series.ffill().bfill()
            X[:, si, fi] = series.fillna(0.0).values

    coords = np.array(stations, dtype=np.float64)  # (N, 2) = [kinh_do, vi_do]
    return X, dates, coords


def make_windows(X: np.ndarray, seq_len: int):
    """
    X: (T, N, F). Trả về (inputs, targets):
      inputs:  (num_samples, seq_len, N, F)
      targets: (num_samples, N)   -- LST (cột 0 của FEATURE_COLS) ở bước kế tiếp
    """
    T = X.shape[0]
    inputs, targets = [], []
    for t in range(seq_len, T):
        inputs.append(X[t - seq_len:t])     # seq_len bước quá khứ
        targets.append(X[t, :, 0])          # LST thật ở bước t (chỉ dùng để tính loss, KHÔNG đưa vào input)
    if not inputs:
        return np.empty((0, seq_len, X.shape[1], X.shape[2])), np.empty((0, X.shape[1]))
    return np.stack(inputs), np.stack(targets)


if TORCH_AVAILABLE:

    class _GCNLayer(nn.Module):
        def __init__(self, in_f: int, out_f: int):
            super().__init__()
            self.lin = nn.Linear(in_f, out_f)

        def forward(self, x: "torch.Tensor", a_hat: "torch.Tensor") -> "torch.Tensor":
            # x: (B, N, in_f), a_hat: (N, N)
            support = self.lin(x)                 # (B, N, out_f)
            out = torch.matmul(a_hat, support)     # khuếch tán qua đồ thị: (B, N, out_f)
            return torch.relu(out)

    class GCNLSTM(nn.Module):
        def __init__(self, in_features: int, gcn_hidden: int = 16, lstm_hidden: int = 32):
            super().__init__()
            self.gcn = _GCNLayer(in_features, gcn_hidden)
            self.lstm = nn.LSTM(gcn_hidden, lstm_hidden, batch_first=True)
            self.out = nn.Linear(lstm_hidden, 1)

        def forward(self, x_seq: "torch.Tensor", a_hat: "torch.Tensor") -> "torch.Tensor":
            # x_seq: (B, T, N, F)
            B, T, N, _ = x_seq.shape
            gcn_outs = [self.gcn(x_seq[:, t], a_hat) for t in range(T)]
            gcn_seq = torch.stack(gcn_outs, dim=1)                      # (B, T, N, gcn_hidden)
            gcn_seq = gcn_seq.permute(0, 2, 1, 3).reshape(B * N, T, -1)  # mỗi trạm thành 1 chuỗi riêng, LSTM dùng chung trọng số
            lstm_out, _ = self.lstm(gcn_seq)                            # (B*N, T, lstm_hidden)
            last = lstm_out[:, -1, :]                                   # trạng thái cuối chuỗi
            pred = self.out(last).reshape(B, N)                         # (B, N) dự báo LST bước kế tiếp
            return pred


def _fit_scaler(X_train: np.ndarray, norm_method: str = "z_score"):
    """Fit tham số chuẩn hoá CHỈ trên tập train (tránh rò rỉ dữ liệu): hỗ trợ z_score, min_max, none."""
    flat = X_train.reshape(-1, X_train.shape[-1])
    if norm_method == "min_max":
        lo = flat.min(axis=0)
        hi = flat.max(axis=0)
        span = hi - lo
        span[span < 1e-6] = 1.0
        return lo, span
    if norm_method == "none":
        offset = np.zeros(X_train.shape[-1], dtype=np.float64)
        scale = np.ones(X_train.shape[-1], dtype=np.float64)
        return offset, scale
    mean = flat.mean(axis=0)
    std = flat.std(axis=0)
    std[std < 1e-6] = 1.0
    return mean, std


def _standardize_fit(X_train: np.ndarray):
    """Giữ tương thích: chuẩn hoá Z-score fit CHỈ trên tập train."""
    return _fit_scaler(X_train, "z_score")


def _standardize_apply(X: np.ndarray, mean: np.ndarray, std: np.ndarray) -> np.ndarray:
    return (X - mean) / std


def train_gcn_lstm(
    df: pd.DataFrame,
    train_end_date: str,
    val_end_date: str,
    seq_len: int = 8,
    gcn_hidden: int = 16,
    lstm_hidden: int = 32,
    epochs: int = 40,
    lr: float = 0.01,
    k_neighbors: int = 4,
    norm_method: str = "z_score",
):
    """
    Huấn luyện GCN-LSTM thật, chia TRAIN/VAL/TEST theo mốc thời gian
    (không theo vị trí dòng như bản cũ), áp dụng chuẩn hoá theo norm_method
    fit thuần trên TRAIN, và trả về đầy đủ ma trận dự báo để dựng biểu đồ & sai số từng khu vực.
    """
    if not TORCH_AVAILABLE:
        raise ImportError(
            "Thiếu thư viện 'torch' để chạy GCN-LSTM thật. "
            "Cài bằng: pip install torch (xem requirements.txt)."
        )

    df = df.copy()
    df["thoi_gian"] = pd.to_datetime(df["thoi_gian"])
    df["month"] = df["thoi_gian"].dt.month
    df["month_sin"] = np.sin(2 * np.pi * df["month"] / 12)
    df["month_cos"] = np.cos(2 * np.pi * df["month"] / 12)
    for col in ["ndvi", "luong_mua", "do_am_dat"]:
        if col not in df.columns:
            df[col] = 0.0
        df[col] = df[col].fillna(df[col].median() if not df[col].isna().all() else 0.0)

    X, dates, coords = pivot_to_tensor(df)
    # Ánh xạ coords (kinh_do, vi_do) -> mã khu vực để thống kê sai số theo khu vực
    if "ma_khu_vuc" in df.columns:
        coord_map = (
            df.dropna(subset=["ma_khu_vuc"])
            .drop_duplicates(subset=["kinh_do", "vi_do"])
            .set_index(["kinh_do", "vi_do"])["ma_khu_vuc"]
            .to_dict()
        )
        station_labels = [str(coord_map.get((c[0], c[1]), f"{c[0]:.4f}_{c[1]:.4f}")) for c in coords]
    else:
        station_labels = [f"{c[0]:.4f}_{c[1]:.4f}" for c in coords]

    dates = pd.to_datetime(dates)
    train_end = pd.to_datetime(train_end_date)
    val_end = pd.to_datetime(val_end_date)

    train_mask = dates <= train_end
    if train_mask.sum() <= seq_len:
        raise ValueError(
            f"Không đủ dữ liệu TRAIN trước {train_end_date} để tạo cửa sổ {seq_len} bước "
            f"(chỉ có {int(train_mask.sum())} mốc thời gian)."
        )

    # Chuẩn hoá theo lựa chọn giao diện: fit CHỈ trên TRAIN (tránh rò rỉ)
    offset, scale = _fit_scaler(X[train_mask], norm_method=norm_method)
    X_norm = _standardize_apply(X, offset, scale)
    lst_offset, lst_scale = offset[0], scale[0]

    a_hat = build_adjacency(coords, k=k_neighbors)

    X_all, y_all = make_windows(X_norm, seq_len)
    target_dates = dates[seq_len:]

    train_idx = np.where(target_dates <= train_end)[0]
    val_idx = np.where((target_dates > train_end) & (target_dates <= val_end))[0]
    test_idx = np.where(target_dates > val_end)[0]

    if len(val_idx) == 0 or len(test_idx) == 0:
        raise ValueError(
            "Không đủ dữ liệu để tạo tập VAL/TEST cho GCN-LSTM với seq_len="
            f"{seq_len}. Hãy giảm seq_len hoặc nạp thêm dữ liệu."
        )

    device = torch.device("cpu")
    torch.manual_seed(42)
    model = GCNLSTM(in_features=X.shape[-1], gcn_hidden=gcn_hidden, lstm_hidden=lstm_hidden).to(device)
    a_hat_t = torch.tensor(a_hat, dtype=torch.float32, device=device)
    eff_lr = min(lr, 0.005) if norm_method == "none" else lr
    optimizer = torch.optim.Adam(model.parameters(), lr=eff_lr)
    loss_fn = nn.MSELoss()

    X_train_t = torch.tensor(X_all[train_idx], dtype=torch.float32, device=device)
    y_train_t = torch.tensor(y_all[train_idx], dtype=torch.float32, device=device)

    best_val_loss = float("inf")
    best_state = None

    model.train()
    for epoch in range(epochs):
        optimizer.zero_grad()
        pred = model(X_train_t, a_hat_t)
        loss = loss_fn(pred, y_train_t)
        loss.backward()
        optimizer.step()

        model.eval()
        with torch.no_grad():
            X_val_t = torch.tensor(X_all[val_idx], dtype=torch.float32, device=device)
            y_val_t = torch.tensor(y_all[val_idx], dtype=torch.float32, device=device)
            val_pred = model(X_val_t, a_hat_t)
            val_loss = loss_fn(val_pred, y_val_t).item()
        model.train()

        if val_loss < best_val_loss:
            best_val_loss = val_loss
            best_state = {k: v.clone() for k, v in model.state_dict().items()}

    if best_state is not None:
        model.load_state_dict(best_state)

    def _predict_unstandardized(idx):
        model.eval()
        with torch.no_grad():
            Xt = torch.tensor(X_all[idx], dtype=torch.float32, device=device)
            pred_norm = model(Xt, a_hat_t).numpy()
        return pred_norm * lst_scale + lst_offset

    val_pred_mat = _predict_unstandardized(val_idx)
    val_true_mat = y_all[val_idx] * lst_scale + lst_offset
    test_pred_mat = _predict_unstandardized(test_idx)
    test_true_mat = y_all[test_idx] * lst_scale + lst_offset

    return {
        "val_pred": val_pred_mat.flatten(),
        "val_true": val_true_mat.flatten(),
        "test_pred": test_pred_mat.flatten(),
        "test_true": test_true_mat.flatten(),
        "test_pred_mat": test_pred_mat,
        "test_true_mat": test_true_mat,
        "test_dates": [pd.Timestamp(dt).strftime("%Y-%m-%d") for dt in target_dates[test_idx]],
        "station_labels": station_labels,
        "norm_method": norm_method,
        "num_stations": X.shape[1],
        "seq_len": seq_len,
        "epochs_run": epochs,
        "best_val_loss": round(float(best_val_loss), 5),
    }
