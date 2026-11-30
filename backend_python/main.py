"""
FastAPI Backend - Hệ thống WebGIS AI Dự báo LST TP.HCM
Kết nối trực tiếp CSDL PostgreSQL/PostGIS `lst_hcm` (v8_Final, 10 bảng):
  nguoi_dung, khu_vuc, danh_muc_chi_so, dataset, tien_xu_ly,
  model, training_run, model_metric, du_lieu_chi_so, thong_ke_va_lop_ban_do

Quy ước dữ liệu trong bảng du_lieu_chi_so (bảng trung tâm):
  - ma_chi_so = 'LST' (hoặc 'NDVI', 'TVDI'); gia_tri = giá trị chỉ số
  - loai_nguon_du_lieu: GEE_ACTUAL | GEE_INTERPOLATED (hiện trạng), AI_FORECAST (dự báo), SIMULATION (giả lập)
  - bien_phu_giai_thich (jsonb) chứa biến giải thích tại cùng điểm/ngày với các khóa:
        ndvi, tvdi, luong_mua, do_am_dat, lop_phu_be_mat
JSON trả về giữ nguyên tên trường cũ để giao diện React không phải sửa.
"""

import sys
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

import os
import json
import math
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any, Tuple

import bcrypt
import jwt
import pandas as pd
from fastapi import FastAPI, HTTPException, Query, Header, UploadFile, File, Form, Body
from fastapi.responses import Response, FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from database import db
try:
    from models_ai import run_model_training  # noqa: F401 (giữ tương thích)
except Exception:
    run_model_training = None

try:
    import ai_lab
except Exception:
    ai_lab = None
from preprocessor import LSTPreprocessor
import csv_import

app = FastAPI(
    title="Hệ thống WebGIS AI Dự báo LST - TP.HCM (API Service)",
    description="REST API đọc/ghi CSDL PostgreSQL/PostGIS lst_hcm: dữ liệu LST, tiền xử lý, huấn luyện 4 mô hình AI và bản đồ WebGIS",
    version="3.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

JWT_SECRET = os.getenv("JWT_SECRET", "webgis_lst_hcm_ai_secret_key_2026")


def _issue_token(ma_nguoi_dung: int, vai_tro: str, ten_dang_nhap: str) -> str:
    return jwt.encode(
        {
            "ma_nguoi_dung": ma_nguoi_dung,
            "vai_tro": vai_tro,
            "ten_dang_nhap": ten_dang_nhap,
            "exp": datetime.now(timezone.utc) + timedelta(days=30),
        },
        JWT_SECRET,
        algorithm="HS256",
    )


def _decode_token_with_reason(authorization: Optional[str] = None) -> Tuple[Optional[Dict[str, Any]], str]:
    """Giải mã token JWT từ header Authorization và trả về lý do nếu không hợp lệ."""
    if not authorization:
        return None, "missing"
    token = authorization.replace("Bearer ", "").replace("bearer ", "").strip()
    if not token or token in ("null", "undefined"):
        return None, "missing"
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        return payload, "ok"
    except jwt.ExpiredSignatureError:
        return None, "expired"
    except Exception:
        return None, "invalid"


def get_current_user_from_token(authorization: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Giải mã token JWT từ header Authorization."""
    payload, _ = _decode_token_with_reason(authorization)
    return payload


def _hydrate_user_from_db(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Đồng bộ vai trò và trạng thái mới nhất từ bảng nguoi_dung."""
    uid = payload.get("ma_nguoi_dung")
    uname = payload.get("ten_dang_nhap")
    rows = []
    if uid is not None:
        rows = db.query(
            "SELECT ma_nguoi_dung, ten_dang_nhap, email, vai_tro, trang_thai FROM nguoi_dung WHERE ma_nguoi_dung = %s",
            (uid,),
        )
    elif uname:
        rows = db.query(
            "SELECT ma_nguoi_dung, ten_dang_nhap, email, vai_tro, trang_thai FROM nguoi_dung WHERE ten_dang_nhap = %s",
            (uname,),
        )
    if rows:
        u = rows[0]
        if u.get("trang_thai") == "KHOA":
            raise HTTPException(status_code=403, detail="Tài khoản đã bị khóa.")
        return u
    return payload


def require_admin(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    """Bắt buộc người dùng phải đăng nhập với vai trò ADMIN."""
    payload, reason = _decode_token_with_reason(authorization)
    if not payload:
        if reason == "expired":
            raise HTTPException(
                status_code=401,
                detail="Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại tài khoản Quản trị viên (ADMIN)."
            )
        raise HTTPException(
            status_code=401,
            detail="Yêu cầu đăng nhập tài khoản Quản trị viên (ADMIN) để thực hiện thao tác này."
        )
    user = _hydrate_user_from_db(payload)
    role = str(user.get("vai_tro") or "").strip().upper()
    if role != "ADMIN":
        raise HTTPException(
            status_code=403,
            detail="Từ chối truy cập: Bạn không có quyền thực hiện. Chỉ người dùng có vai trò Quản trị viên (ADMIN) mới được nạp dữ liệu, cấu hình tiền xử lý và huấn luyện mô hình."
        )
    return user

# Điều kiện lọc dữ liệu LST hiện trạng (alias bảng: f)
LST_OBS = "f.ma_chi_so = 'LST' AND f.loai_nguon_du_lieu IN ('GEE_ACTUAL', 'GEE_INTERPOLATED')"


def _bv(key: str) -> str:
    """Lấy một biến giải thích dạng số từ jsonb."""
    return f"(f.bien_phu_giai_thich->>'{key}')::double precision"


# Dạng "bảng rộng" quen thuộc cho giao diện và module AI
LST_WIDE_COLUMNS = f"""
    f.ma_ban_ghi AS ma_lst, f.ma_dataset, f.ma_khu_vuc,
    to_char(f.thoi_gian, 'YYYY-MM-DD') AS thoi_gian,
    f.vi_do, f.kinh_do, f.gia_tri AS gia_tri_lst,
    {_bv('ndvi')} AS ndvi,
    {_bv('tvdi')} AS tvdi,
    {_bv('luong_mua')} AS luong_mua,
    {_bv('do_am_dat')} AS do_am_dat,
    f.bien_phu_giai_thich->>'lop_phu_be_mat' AS lop_phu_be_mat
"""


def _f(x):
    """Ép về float an toàn (NaN/None -> None) trước khi ghi DB."""
    if x is None:
        return None
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(x) or math.isinf(x) else x


def _resolve_khu_vuc(code: Optional[str]) -> Optional[int]:
    """
    Đổi mã khu vực gửi từ giao diện sang ma_khu_vuc (bigint) của DB.
    - 'HCM' hoặc 'HCMC'  -> dòng THANH_PHO
    - mã hành chính (vd '27316') -> theo cột ma_hanh_chinh
    - số nguyên -> theo ma_khu_vuc
    """
    if not code:
        return None
    c = str(code).strip()
    if c.upper() in ("HCM", "HCMC"):
        rows = db.query("SELECT ma_khu_vuc FROM khu_vuc WHERE loai_khu_vuc = 'THANH_PHO' ORDER BY ma_khu_vuc LIMIT 1")
    else:
        rows = db.query("SELECT ma_khu_vuc FROM khu_vuc WHERE ma_hanh_chinh = %s", (c,))
        if not rows and c.isdigit():
            rows = db.query("SELECT ma_khu_vuc FROM khu_vuc WHERE ma_khu_vuc = %s", (int(c),))
    return rows[0]["ma_khu_vuc"] if rows else None


def _is_city(code: Optional[str]) -> bool:
    return bool(code) and str(code).strip().upper() in ("HCM", "HCMC")


def _load_lst_df(ma_dataset: int) -> pd.DataFrame:
    rows = db.query(
        f"SELECT {LST_WIDE_COLUMNS} FROM du_lieu_chi_so f WHERE {LST_OBS} AND f.ma_dataset = %s",
        (ma_dataset,),
    )
    return pd.DataFrame(rows)


def _admin_id() -> Optional[int]:
    rows = db.query("SELECT ma_nguoi_dung FROM nguoi_dung WHERE vai_tro = 'ADMIN' AND trang_thai = 'HOAT_DONG' ORDER BY ma_nguoi_dung LIMIT 1")
    return rows[0]["ma_nguoi_dung"] if rows else None


# ==========================================
# PYDANTIC SCHEMAS
# ==========================================
class LoginRequest(BaseModel):
    ten_dang_nhap: str
    mat_khau: str


class RegisterRequest(BaseModel):
    ten_dang_nhap: str
    mat_khau: str
    email: str
    vai_tro: Optional[str] = "NGUOI_XEM"


class TrainingRequest(BaseModel):
    ma_dataset: int = 1
    ma_model: int
    cach_xu_ly_thieu: str = "Noi_suy_tuyen_tinh"
    cach_xu_ly_nhieu: str = "IQR"
    phuong_phap_chuan_hoa: str = "Min-Max"
    tham_so: Optional[Dict[str, Any]] = None


class TienXuLySaveRequest(BaseModel):
    ma_dataset: int = 1
    cach_xu_ly_thieu: str = "LINEAR_INTERPOLATION"
    cach_xu_ly_nhieu: str = "THRESHOLD_ZSCORE"
    phuong_phap_chuan_hoa: str = "MIN_MAX"
    ngay_ket_thuc_train: str = "2023-12-31"
    ngay_ket_thuc_val: str = "2024-12-31"


class DatasetCreateRequest(BaseModel):
    ten_dataset: str = "Landsat 8/9 LST TP.HCM (2021-2025)"
    nguon_du_lieu: str = "Landsat 8/9 OLI-TIRS (30m)"
    thoi_gian_bat_dau: str = "2021-01-01"
    thoi_gian_ket_thuc: str = "2025-12-31"
    duong_dan_file: Optional[str] = "gee_landsat_lst_hcm.csv"


class FutureForecastRequest(BaseModel):
    ma_dataset: int = 1
    model_name: str = "GCN-LSTM"
    target_year: int = 2027


# ==========================================
# 0. KIỂM TRA HỆ THỐNG
# ==========================================
@app.get("/api/health", tags=["Hệ thống"])
def health():
    """Số dòng của 10 bảng - dùng để kiểm tra web đang đọc đúng CSDL."""
    tables = ["nguoi_dung", "khu_vuc", "danh_muc_chi_so", "dataset", "tien_xu_ly",
              "model", "training_run", "model_metric", "du_lieu_chi_so", "thong_ke_va_lop_ban_do"]
    counts = {t: db.query(f"SELECT COUNT(*) AS c FROM {t}")[0]["c"] for t in tables}
    info = db.query("SELECT current_database() AS db, version() AS version")[0]
    return {"status": "ok", "database": info["db"], "postgres": info["version"].split(",")[0], "row_counts": counts}


# ==========================================
# 1. XÁC THỰC & NGƯỜI DÙNG (NGUOI_DUNG)
# ==========================================
@app.post("/api/auth/register", tags=["Xác thực & Người dùng"])
def register(req: RegisterRequest):
    if len(req.ten_dang_nhap.strip()) < 3:
        raise HTTPException(status_code=400, detail="Tên đăng nhập phải có ít nhất 3 ký tự")
    if len(req.mat_khau) < 6:
        raise HTTPException(status_code=400, detail="Mật khẩu phải có ít nhất 6 ký tự")

    # Kiểm tra trùng tên hoặc email
    existing = db.query(
        "SELECT ten_dang_nhap, email FROM nguoi_dung WHERE ten_dang_nhap = %s OR email = %s",
        (req.ten_dang_nhap.strip(), req.email.strip()),
    )
    if existing:
        if existing[0]["ten_dang_nhap"] == req.ten_dang_nhap.strip():
            raise HTTPException(status_code=400, detail="Tên đăng nhập đã tồn tại")
        raise HTTPException(status_code=400, detail="Email này đã được sử dụng")

    hashed_pw = bcrypt.hashpw(req.mat_khau.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
    vai_tro = "ADMIN" if req.vai_tro == "ADMIN" else "NGUOI_XEM"

    new_id = db.execute_insert(
        """
        INSERT INTO nguoi_dung (ten_dang_nhap, mat_khau_ma_hoa, email, vai_tro, trang_thai)
        VALUES (%s, %s, %s, %s, 'HOAT_DONG')
        RETURNING ma_nguoi_dung
        """,
        (req.ten_dang_nhap.strip(), hashed_pw, req.email.strip(), vai_tro),
    )

    token = _issue_token(new_id, vai_tro, req.ten_dang_nhap.strip())

    return {
        "token": token,
        "user": {
            "ma_nguoi_dung": new_id,
            "ten_dang_nhap": req.ten_dang_nhap.strip(),
            "email": req.email.strip(),
            "vai_tro": vai_tro,
        },
    }


@app.post("/api/auth/login", tags=["Xác thực & Người dùng"])
def login(req: LoginRequest):
    users = db.query(
        "SELECT ma_nguoi_dung, ten_dang_nhap, mat_khau_ma_hoa, email, vai_tro, trang_thai "
        "FROM nguoi_dung WHERE ten_dang_nhap = %s",
        (req.ten_dang_nhap,),
    )
    invalid = HTTPException(status_code=401, detail="Tên đăng nhập hoặc mật khẩu không chính xác")
    if not users:
        raise invalid
    user = users[0]

    try:
        ok = bcrypt.checkpw(req.mat_khau.encode("utf-8"), user["mat_khau_ma_hoa"].encode("utf-8"))
    except Exception:
        ok = False
    if not ok:
        raise invalid
    if user.get("trang_thai") == "KHOA":
        raise HTTPException(status_code=403, detail="Tài khoản đã bị khóa")

    token = _issue_token(user["ma_nguoi_dung"], user["vai_tro"], user["ten_dang_nhap"])
    return {
        "token": token,
        "user": {
            "ma_nguoi_dung": user["ma_nguoi_dung"],
            "ten_dang_nhap": user["ten_dang_nhap"],
            "email": user["email"],
            "vai_tro": user["vai_tro"],
        },
    }


@app.get("/api/auth/me", tags=["Xác thực & Người dùng"])
def get_me(authorization: Optional[str] = Header(None)):
    """Xác thực token hiện tại và trả về thông tin người dùng đồng bộ từ CSDL."""
    payload, reason = _decode_token_with_reason(authorization)
    if not payload:
        msg = "Phiên đăng nhập đã hết hạn" if reason == "expired" else "Chưa đăng nhập hoặc token không hợp lệ"
        raise HTTPException(status_code=401, detail=msg)
    user = _hydrate_user_from_db(payload)
    return {
        "user": {
            "ma_nguoi_dung": user.get("ma_nguoi_dung"),
            "ten_dang_nhap": user.get("ten_dang_nhap"),
            "email": user.get("email"),
            "vai_tro": user.get("vai_tro"),
        }
    }


@app.get("/api/users", tags=["Xác thực & Người dùng"])
def get_users():
    return db.query("SELECT ma_nguoi_dung, ten_dang_nhap, email, vai_tro, trang_thai FROM nguoi_dung ORDER BY ma_nguoi_dung")


# ==========================================
# 2. KHU VỰC HÀNH CHÍNH & RANH GIỚI (KHU_VUC)
# ==========================================
@app.get("/api/khu-vuc", tags=["Khu vực & Ranh giới WebGIS"])
def get_khu_vuc(
    loai: Optional[str] = Query(None, description="THANH_PHO | PHUONG_XA"),
    cha: Optional[str] = Query(None, description="Mã khu vực cha, vd 'HCM' để lấy 168 phường/xã"),
    geometry: bool = Query(False, description="true: kèm ranh giới GeoJSON"),
):
    """
    Trả về ma_khu_vuc = mã hành chính (chuỗi) để giao diện dùng làm mã khu vực.
    Trường `id` là khóa số thật trong DB.
    """
    # Sử dụng ST_SimplifyPreserveTopology(0.0008) để tối ưu web: giảm dung lượng từ 4.5MB xuống 150KB, load tức thì cực mượt
    geo = ", ST_AsGeoJSON(ST_SimplifyPreserveTopology(kv.ranh_gioi, 0.0008), 4) AS geojson" if geometry else ""
    where, params = [], []
    if loai and isinstance(loai, str):
        loai_db = "PHUONG_XA" if loai.upper() in ("PHUONG", "XA", "DAC_KHU") else loai
        where.append("kv.loai_khu_vuc = %s")
        params.append(loai_db)
    if cha and isinstance(cha, str):
        cha_id = _resolve_khu_vuc(cha)
        if cha_id is None:
            return []
        where.append("kv.ma_khu_vuc_cha = %s")
        params.append(cha_id)
    where.append("kv.ma_khu_vuc != 55")
    where_sql = (" WHERE " + " AND ".join(where)) if where else ""

    rows = db.query(
        f"""
        SELECT kv.ma_khu_vuc AS id, kv.ma_hanh_chinh AS ma_khu_vuc, kv.ma_hanh_chinh,
               kv.ten_khu_vuc, kv.loai_khu_vuc, p.ma_hanh_chinh AS ma_khu_vuc_cha,
               kv.dien_tich_km2{geo}
        FROM khu_vuc kv
        LEFT JOIN khu_vuc p ON p.ma_khu_vuc = kv.ma_khu_vuc_cha
        {where_sql}
        ORDER BY (kv.ma_khu_vuc_cha IS NOT NULL), kv.ten_khu_vuc
        """,
        tuple(params),
    )
    if geometry:
        for r in rows:
            g = r.get("geojson")
            try:
                r["geojson"] = json.loads(g) if isinstance(g, str) else g
            except Exception:
                r["geojson"] = None
    return rows


# ==========================================
# 3. BỘ DỮ LIỆU (DATASET)
# ==========================================
@app.get("/api/datasets", tags=["Bộ dữ liệu LST"])
def get_datasets():
    return db.query(
        f"""
        SELECT d.*, u.ten_dang_nhap AS nguoi_tao,
               (SELECT COUNT(*) FROM du_lieu_chi_so f WHERE {LST_OBS} AND f.ma_dataset = d.ma_dataset) AS so_ban_ghi,
               (SELECT ROUND(AVG(f.gia_tri)::numeric, 2) FROM du_lieu_chi_so f WHERE {LST_OBS} AND f.ma_dataset = d.ma_dataset) AS lst_trung_binh,
               (SELECT ROUND(MAX(f.gia_tri)::numeric, 2) FROM du_lieu_chi_so f WHERE {LST_OBS} AND f.ma_dataset = d.ma_dataset) AS lst_cao_nhat,
               (SELECT ROUND(MIN(f.gia_tri)::numeric, 2) FROM du_lieu_chi_so f WHERE {LST_OBS} AND f.ma_dataset = d.ma_dataset) AS lst_thap_nhat
        FROM dataset d
        LEFT JOIN nguoi_dung u ON d.ma_nguoi_dung = u.ma_nguoi_dung
        ORDER BY d.ma_dataset
        """
    )


@app.post("/api/datasets/create", tags=["Bộ dữ liệu LST"])
def create_dataset(req: DatasetCreateRequest, authorization: Optional[str] = Header(None)):
    """Nạp bộ dữ liệu mới (chỉ Quản trị viên ADMIN)."""
    user = require_admin(authorization)
    admin_id = user.get("ma_nguoi_dung") or _admin_id() or 1
    new_id = db.execute_insert(
        """
        INSERT INTO dataset (ma_nguoi_dung, ten_dataset, nguon_du_lieu, thoi_gian_bat_dau, thoi_gian_ket_thuc, duong_dan_file, ngay_tao)
        VALUES (%s, %s, %s, %s::date, %s::date, %s, CURRENT_TIMESTAMP)
        RETURNING ma_dataset
        """,
        (admin_id, req.ten_dataset, req.nguon_du_lieu, req.thoi_gian_bat_dau, req.thoi_gian_ket_thuc, req.duong_dan_file),
    )
    return {
        "status": "success",
        "ma_dataset": new_id,
        "message": f"Đã nạp thành công bộ dữ liệu #{new_id} ({req.ten_dataset})!",
    }


@app.get("/api/datasets/csv-template", tags=["Bộ dữ liệu LST"])
def csv_template():
    """Tệp CSV mẫu đúng định dạng để nạp."""
    return Response(csv_import.TEMPLATE_CSV, media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": "attachment; filename=lst_hcm_mau.csv"})


@app.get("/api/datasets/research-csv", tags=["Bộ dữ liệu LST"])
def download_research_csv():
    """Tải tệp CSV Nghiên cứu chuẩn GEE (2021-2025, 115 chu kỳ 16 ngày, 10 trạm TP.HCM)."""
    p = os.path.join(os.path.dirname(__file__), "dataset_lst_hcm_landsat_modis_2021_2025_nghiencuu.csv")
    if not os.path.exists(p):
        raise HTTPException(404, "Chưa tìm thấy tệp CSV nghiên cứu.")
    return FileResponse(p, media_type="text/csv", filename="dataset_lst_hcm_landsat_modis_2021_2025_nghiencuu.csv")


@app.post("/api/datasets/quick-load-research", tags=["Bộ dữ liệu LST"])
def quick_load_research(authorization: Optional[str] = Header(None)):
    """Nạp nhanh bộ dữ liệu nghiên cứu chuẩn GEE (2021-2025) vào CSDL (ADMIN)."""
    user = require_admin(authorization)
    p = os.path.join(os.path.dirname(__file__), "dataset_lst_hcm_landsat_modis_2021_2025_nghiencuu.csv")
    if not os.path.exists(p):
        raise HTTPException(404, "Tệp CSV nghiên cứu không tồn tại trên máy chủ.")
    with open(p, "rb") as f:
        raw = f.read()
    try:
        res = csv_import.parse_and_validate(raw)
    except csv_import.CsvError as e:
        raise HTTPException(422, str(e))
    report = res["report"]
    ten = "Bộ dữ liệu Nghiên cứu Chuẩn GEE TP.HCM (2021-2025)"
    conn = db._connect()
    try:
        info = csv_import.insert_dataset(conn, res["df"], user.get("ma_nguoi_dung") or _admin_id() or 1,
                                         ten, "Landsat 8/9 + MODIS (GEE)", "dataset_lst_hcm_landsat_modis_2021_2025_nghiencuu.csv")
        conn.commit()
    except Exception as e:
        conn.rollback()
        raise HTTPException(500, f"Lỗi ghi CSDL: {e}")
    finally:
        conn.close()
    return {"status": "success", "report": report, **info,
            "message": f"Đã nạp nhanh thành công {info['so_dong_nap']} dòng vào dataset #{info['ma_dataset']}!"}


@app.post("/api/datasets/upload-csv", tags=["Bộ dữ liệu LST"])
async def upload_csv(
    file: UploadFile = File(...),
    ten_dataset: str = Form(""),
    nguon_du_lieu: str = Form("Landsat 8/9 (GEE)"),
    chi_kiem_tra: bool = Form(False),
    authorization: Optional[str] = Header(None),
):
    """Nạp CSV thật vào CSDL (ADMIN). chi_kiem_tra=true: chỉ kiểm tra, không ghi."""
    user = require_admin(authorization)
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(400, "Chỉ nhận tệp .csv")
    raw = await file.read()
    try:
        res = csv_import.parse_and_validate(raw)
    except csv_import.CsvError as e:
        raise HTTPException(422, str(e))
    report = res["report"]
    if chi_kiem_tra:
        return {"status": "validated", "report": report, "message": "Tệp hợp lệ, chưa ghi vào CSDL."}
    ten = ten_dataset.strip() or f"{file.filename} ({report['ngay_dau']} → {report['ngay_cuoi']})"
    conn = db._connect()
    try:
        info = csv_import.insert_dataset(conn, res["df"], user.get("ma_nguoi_dung") or _admin_id() or 1,
                                         ten, nguon_du_lieu, file.filename)
        conn.commit()
    except Exception as e:
        conn.rollback()
        raise HTTPException(500, f"Lỗi ghi CSDL (đã hoàn tác): {e}")
    finally:
        conn.close()
    return {"status": "success", "report": report, **info,
            "message": f"Đã nạp {info['so_dong_nap']} dòng vào dataset #{info['ma_dataset']}."}


# ==========================================
# 4. DỮ LIỆU LST (du_lieu_chi_so, ma_chi_so = 'LST')
# ==========================================
@app.get("/api/lst-data", tags=["Dữ liệu LST"])
def get_lst_data(
    ma_dataset: int = 1,
    thoi_gian: Optional[str] = None,
    tu_ngay: Optional[str] = None,
    den_ngay: Optional[str] = None,
    limit: int = 1000,
):
    sql = f"SELECT {LST_WIDE_COLUMNS} FROM du_lieu_chi_so f WHERE {LST_OBS} AND f.ma_dataset = %s"
    params = [ma_dataset]
    if thoi_gian:
        sql += " AND f.thoi_gian = %s::date"
        params.append(thoi_gian)
    if tu_ngay:
        sql += " AND f.thoi_gian >= %s::date"
        params.append(tu_ngay)
    if den_ngay:
        sql += " AND f.thoi_gian <= %s::date"
        params.append(den_ngay)
    sql += " ORDER BY f.thoi_gian DESC, f.ma_ban_ghi ASC LIMIT %s"
    params.append(max(1, min(limit, 20000)))
    try:
        return db.query(sql, tuple(params))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Tham số ngày không hợp lệ hoặc lỗi truy vấn: {e}")


@app.get("/api/khu-vuc-lst", tags=["Dữ liệu LST"])
def get_khu_vuc_lst(
    ma_dataset: int = 1,
    thoi_gian: Optional[str] = None,
    include_forecast: bool = True,
):
    """
    Trả về LST, NDVI và TVDI cho toàn bộ 168 phường/xã tại thời điểm `thoi_gian`.
    Hỗ trợ cả hiện trạng (GEE_ACTUAL/GEE_INTERPOLATED) và dự báo tương lai (AI_FORECAST).
    """
    source_filter = (
        "AND d.loai_nguon_du_lieu IN ('GEE_ACTUAL', 'GEE_INTERPOLATED', 'AI_FORECAST')"
        if include_forecast
        else "AND d.loai_nguon_du_lieu IN ('GEE_ACTUAL', 'GEE_INTERPOLATED')"
    )
    date_filter = (
        "AND d.thoi_gian = %s::date"
        if thoi_gian
        else f"AND d.thoi_gian = (SELECT MAX(thoi_gian) FROM du_lieu_chi_so d WHERE d.ma_dataset = %s AND d.ma_chi_so = 'LST' {source_filter})"
    )
    params = [ma_dataset, thoi_gian] if thoi_gian else [ma_dataset, ma_dataset]

    sql = f"""
        SELECT kv.ma_khu_vuc AS id, kv.ten_khu_vuc, kv.loai_khu_vuc,
               ROUND(n.gia_tri::numeric, 1) AS gia_tri_lst,
               ROUND(COALESCE((n.bien_phu_giai_thich->>'ndvi')::numeric, 0.45)::numeric, 3) AS ndvi,
               ROUND(COALESCE((n.bien_phu_giai_thich->>'tvdi')::numeric, 0.55)::numeric, 3) AS tvdi,
               to_char(n.thoi_gian, 'YYYY-MM-DD') AS thoi_gian,
               n.loai_nguon_du_lieu,
               (n.loai_nguon_du_lieu = 'AI_FORECAST') AS is_forecast
        FROM khu_vuc kv
        CROSS JOIN LATERAL (
            SELECT d.gia_tri, d.bien_phu_giai_thich, d.thoi_gian, d.loai_nguon_du_lieu
            FROM du_lieu_chi_so d
            WHERE d.ma_dataset = %s {date_filter}
              AND d.ma_chi_so = 'LST' {source_filter}
            ORDER BY (d.ma_khu_vuc = kv.ma_khu_vuc) DESC,
                     (d.loai_nguon_du_lieu = 'AI_FORECAST') ASC,
                     kv.ranh_gioi <-> d.toa_do_diem
            LIMIT 1
        ) n
        WHERE kv.ma_khu_vuc_cha = 1 AND kv.ma_khu_vuc != 55
        ORDER BY kv.ma_khu_vuc
    """
    return db.query(sql, tuple(params))


@app.get("/api/lst-data/timeline", tags=["Dữ liệu LST"])
def get_lst_timeline(ma_dataset: int = 1, include_forecast: bool = False):
    """Các ngày quan sát (và tùy chọn cả các tháng dự báo tương lai) + LST trung bình toàn TP.HCM."""
    kinds = "'GEE_ACTUAL', 'GEE_INTERPOLATED', 'AI_FORECAST'" if include_forecast else "'GEE_ACTUAL', 'GEE_INTERPOLATED'"
    return db.query(
        f"""
        SELECT to_char(f.thoi_gian, 'YYYY-MM-DD') AS thoi_gian,
               ROUND(AVG(f.gia_tri)::numeric, 2) AS avg_lst,
               ROUND(MAX(f.gia_tri)::numeric, 2) AS max_lst,
               ROUND(MIN(f.gia_tri)::numeric, 2) AS min_lst,
               ROUND(AVG({_bv('ndvi')})::numeric, 3) AS avg_ndvi,
               COUNT(*) AS points_count,
               BOOL_OR(f.loai_nguon_du_lieu = 'AI_FORECAST') AS is_forecast,
               MAX(f.bien_phu_giai_thich->>'model') AS forecast_model
        FROM du_lieu_chi_so f
        WHERE f.ma_chi_so = 'LST'
          AND f.loai_nguon_du_lieu IN ({kinds})
          AND f.ma_dataset = %s
        GROUP BY f.thoi_gian
        ORDER BY f.thoi_gian ASC
        """,
        (ma_dataset,),
    )


# ==========================================
# 5. TIỀN XỬ LÝ (TIEN_XU_LY)
# ==========================================
@app.get("/api/tien-xu-ly", tags=["Tiền xử lý dữ liệu"])
def get_tien_xu_ly():
    return db.query("SELECT * FROM tien_xu_ly ORDER BY ma_tien_xu_ly DESC")


@app.post("/api/tien-xu-ly/pipeline", tags=["Tiền xử lý dữ liệu"])
def run_preprocessing_pipeline(
    ma_dataset: int = 1,
    cach_xu_ly_thieu: str = "interpolate",
    cach_xu_ly_nhieu: str = "iqr",
    phuong_phap_chuan_hoa: str = "min_max",
    nguong_lst_max: float = 60.0,
    nguong_lst_min: float = 15.0,
    train_end_year: int = 2023,
    authorization: Optional[str] = Header(None),
):
    require_admin(authorization)
    df = _load_lst_df(ma_dataset)
    if df.empty:
        raise HTTPException(status_code=404, detail="Chưa có dữ liệu LST quan trắc cho dataset này trong bảng du_lieu_chi_so")

    outlier_strat = "threshold" if ("nguong" in cach_xu_ly_nhieu.lower() or "thresh" in cach_xu_ly_nhieu.lower()) else ("z_score" if "z" in cach_xu_ly_nhieu.lower() else "iqr")
    missing_strat = "drop" if ("drop" in cach_xu_ly_thieu.lower() or "loai_bo" in cach_xu_ly_thieu.lower()) else "interpolate"
    norm_strat = "z_score" if "z" in phuong_phap_chuan_hoa.lower() else ("none" if "khong" in phuong_phap_chuan_hoa.lower() else "min_max")

    prep = LSTPreprocessor(
        missing_strategy=missing_strat,
        outlier_strategy=outlier_strat,
        norm_method=norm_strat,
        lower_bound=nguong_lst_min,
        upper_bound=nguong_lst_max,
        train_end_date=f"{train_end_year}-12-31",
        val_end_date=f"{train_end_year + 1}-12-31",
    )
    df_clean, miss_stats = prep.handle_missing(df)
    df_clean, outlier_stats = prep.handle_outliers(df_clean)
    train_df, val_df, test_df = prep.chronological_split(df_clean)
    train_df, val_df, test_df, scaler_info = prep.fit_normalize(train_df, val_df, test_df)
    n = max(len(df_clean), 1)
    return {
        "status": "success",
        "missing_stats": miss_stats,
        "outlier_stats": outlier_stats,
        "scaler_info": scaler_info,
        "data_split": {
            "total_records": len(df_clean),
            "train_count": len(train_df),
            "val_count": len(val_df),
            "test_count": len(test_df),
            "split_ratio": f"{round(len(train_df)/n*100)}% / {round(len(val_df)/n*100)}% / {round(len(test_df)/n*100)}%",
        },
    }


@app.post("/api/tien-xu-ly/save", tags=["Tiền xử lý dữ liệu"])
def save_tien_xu_ly(req: TienXuLySaveRequest, authorization: Optional[str] = Header(None)):
    """Lưu cấu hình tiền xử lý vào CSDL (chỉ Quản trị viên ADMIN)."""
    user = require_admin(authorization)
    new_id = db.execute_insert(
        """
        INSERT INTO tien_xu_ly (ma_dataset, cach_xu_ly_thieu, cach_xu_ly_nhieu, phuong_phap_chuan_hoa, ngay_ket_thuc_train, ngay_ket_thuc_val, ngay_tao)
        VALUES (%s, %s, %s, %s, %s::date, %s::date, CURRENT_TIMESTAMP)
        RETURNING ma_tien_xu_ly
        """,
        (req.ma_dataset, req.cach_xu_ly_thieu, req.cach_xu_ly_nhieu, req.phuong_phap_chuan_hoa, req.ngay_ket_thuc_train, req.ngay_ket_thuc_val),
    )
    return {
        "status": "success",
        "ma_tien_xu_ly": new_id,
        "message": f"Đã lưu thành công cấu hình tiền xử lý #{new_id} vào hệ thống!",
    }


# ==========================================
# 6. MÔ HÌNH AI (MODEL, TRAINING_RUN, MODEL_METRIC)
# ==========================================
# Giao diện dùng nhãn cũ 'Kiem_dinh'/'Kiem_tra'; DB lưu 'VALIDATION'/'TEST'.
TAP_LABEL = "CASE mm.tap_danh_gia WHEN 'TEST' THEN 'Kiem_tra' ELSE 'Kiem_dinh' END"


@app.get("/api/models", tags=["Mô hình AI"])
def get_models():
    return db.query("SELECT * FROM model ORDER BY ma_model")


@app.get("/api/training-runs", tags=["Huấn luyện & Đánh giá"])
def get_training_runs():
    return db.query(
        """
        SELECT tr.*, m.ten_model, m.loai_model, d.ten_dataset,
               m_val.mae AS val_mae, m_val.rmse AS val_rmse, m_val.r2 AS val_r2, m_val.mape AS val_mape,
               m_test.mae AS test_mae, m_test.rmse AS test_rmse, m_test.r2 AS test_r2, m_test.mape AS test_mape
        FROM training_run tr
        JOIN model m ON tr.ma_model = m.ma_model
        LEFT JOIN dataset d ON tr.ma_dataset = d.ma_dataset
        LEFT JOIN model_metric m_val ON tr.ma_training = m_val.ma_training AND m_val.tap_danh_gia = 'VALIDATION'
        LEFT JOIN model_metric m_test ON tr.ma_training = m_test.ma_training AND m_test.tap_danh_gia = 'TEST'
        ORDER BY tr.ma_training DESC
        """
    )


@app.post("/api/training/run", tags=["Huấn luyện & Đánh giá"])
def trigger_training(req: TrainingRequest, authorization: Optional[str] = Header(None)):
    """Huấn luyện mô hình đã chọn trên LST quan trắc, ghi training_run + model_metric (VALIDATION, TEST). Yêu cầu quyền ADMIN."""
    user = require_admin(authorization)
    admin_uid = user.get("ma_nguoi_dung") or _admin_id()
    model_row = db.query("SELECT * FROM model WHERE ma_model = %s", (req.ma_model,))
    if not model_row:
        raise HTTPException(status_code=404, detail="Không tìm thấy mô hình tương ứng")
    model_name = model_row[0]["ten_model"]

    df = _load_lst_df(req.ma_dataset)
    if df.empty or len(df) < 15:
        raise HTTPException(
            status_code=400,
            detail="Không đủ dữ liệu LST để huấn luyện: bảng du_lieu_chi_so chưa có (hoặc quá ít) dữ liệu LST quan trắc cho dataset này. Hãy nạp dữ liệu từ GEE trước.",
        )

    txl_rows = db.query(
        "SELECT * FROM tien_xu_ly WHERE ma_dataset = %s ORDER BY ma_tien_xu_ly DESC LIMIT 1", (req.ma_dataset,)
    )
    txl = txl_rows[0] if txl_rows else {}
    ma_tien_xu_ly = txl.get("ma_tien_xu_ly")
    train_end_date = str(txl.get("ngay_ket_thuc_train") or "2023-12-31")
    val_end_date = str(txl.get("ngay_ket_thuc_val") or "2024-12-31")

    hyper_params = req.tham_so or {}
    start_time = datetime.now()
    try:
        # Áp dụng ĐÚNG các lựa chọn tiền xử lý từ giao diện (trước đây bị bỏ qua)
        train_res = ai_lab.run_experiment(
            df, model_name,
            missing_strategy=req.cach_xu_ly_thieu,
            outlier_strategy=req.cach_xu_ly_nhieu,
            norm_method=req.phuong_phap_chuan_hoa,
            train_end_date=train_end_date, val_end_date=val_end_date,
            hyper_params=hyper_params,
        )
        val_m = train_res["val_metrics"]
        test_m = train_res["test_metrics"]
    except (ValueError, RuntimeError) as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi khi huấn luyện mô hình: {str(e)}")
    end_time = datetime.now()
    hyper_params = {
        **hyper_params,
        "tien_xu_ly": {
            "thieu": req.cach_xu_ly_thieu, "nhieu": req.cach_xu_ly_nhieu, "chuan_hoa": req.phuong_phap_chuan_hoa,
        },
    }

    run_id = db.execute_insert(
        """
        INSERT INTO training_run (ma_dataset, ma_tien_xu_ly, ma_model, ma_nguoi_dung, ma_chi_so_muc_tieu,
                                  tham_so, trang_thai, thoi_gian_bat_dau, thoi_gian_ket_thuc)
        VALUES (%s, %s, %s, %s, 'LST', %s::jsonb, 'HOAN_THANH', %s, %s)
        RETURNING ma_training
        """,
        (req.ma_dataset, ma_tien_xu_ly, req.ma_model, admin_uid, json.dumps(hyper_params), start_time, end_time),
    )

    for tap, m in (("VALIDATION", val_m), ("TEST", test_m)):
        db.query(
            "INSERT INTO model_metric (ma_training, tap_danh_gia, mae, rmse, r2, mape) VALUES (%s, %s, %s, %s, %s, %s)",
            (run_id, tap, _f(m["mae"]), _f(m["rmse"]), _f(m["r2"]), _f(m["mape"])),
        )

    return {
        "status": "success",
        "ma_training": run_id,
        "model": model_name,
        "val_metrics": val_m,
        "test_metrics": test_m,
        "execution_seconds": round((end_time - start_time).total_seconds(), 2),
        "details": train_res.get("details"),
        "baselines": train_res["baselines"],
        "skill_vs_climatology_pct": train_res["skill_vs_climatology_pct"],
        "split": train_res["split"],
        "preprocessing": train_res["preprocessing"],
        "feature_importances": train_res["feature_importances"],
        "series": train_res["series"],
        "scatter": train_res["scatter"],
        "per_area": train_res["per_area"],
        "warnings": train_res["warnings"],
    }


@app.get("/api/metrics/comparison", tags=["Huấn luyện & Đánh giá"])
def get_metrics_comparison():
    """Bảng so sánh 4 chỉ số MAE, RMSE, R², MAPE giữa các mô hình."""
    return db.query(
        f"""
        SELECT m.ten_model, m.loai_model,
               {TAP_LABEL} AS tap_danh_gia,
               ROUND(AVG(mm.mae)::numeric, 3) AS mae,
               ROUND(AVG(mm.rmse)::numeric, 3) AS rmse,
               ROUND(AVG(mm.r2)::numeric, 3) AS r2,
               ROUND(AVG(mm.mape)::numeric, 2) AS mape
        FROM model_metric mm
        JOIN training_run tr ON mm.ma_training = tr.ma_training
        JOIN model m ON tr.ma_model = m.ma_model
        GROUP BY m.ten_model, m.loai_model, mm.tap_danh_gia
        ORDER BY m.ten_model, (mm.tap_danh_gia = 'TEST')
        """
    )


# ==========================================
# 7. DỰ BÁO & LỚP BẢN ĐỒ (du_lieu_chi_so AI_FORECAST, thong_ke_va_lop_ban_do)
# ==========================================
@app.get("/api/forecast", tags=["Dự báo LST & Bản đồ WebGIS"])
def get_forecast(
    ma_training: Optional[int] = None,
    ma_khu_vuc: Optional[str] = None,
    thoi_gian: Optional[str] = None,
    limit: Optional[int] = None,
):
    sql = """
        SELECT f.ma_ban_ghi AS ma_du_bao, f.ma_training,
               f.ma_khu_vuc AS id,
               kv.ma_hanh_chinh AS ma_khu_vuc,
               to_char(f.thoi_gian, 'YYYY-MM-DD') AS thoi_gian_du_bao,
               f.vi_do, f.kinh_do, f.gia_tri AS gia_tri_lst_du_bao,
               (f.bien_phu_giai_thich->>'ndvi')::double precision AS ndvi,
               (f.bien_phu_giai_thich->>'tvdi')::double precision AS tvdi,
               kv.ten_khu_vuc,
               COALESCE(m.ten_model, f.bien_phu_giai_thich->>'model', 'GCN-LSTM') AS ten_model
        FROM du_lieu_chi_so f
        LEFT JOIN khu_vuc kv ON f.ma_khu_vuc = kv.ma_khu_vuc
        LEFT JOIN training_run tr ON f.ma_training = tr.ma_training
        LEFT JOIN model m ON tr.ma_model = m.ma_model
        WHERE f.ma_chi_so = 'LST' AND f.loai_nguon_du_lieu = 'AI_FORECAST'
    """
    params = []
    if ma_training:
        sql += " AND f.ma_training = %s"
        params.append(ma_training)
    if ma_khu_vuc and not _is_city(ma_khu_vuc):
        kv_id = _resolve_khu_vuc(ma_khu_vuc)
        if kv_id is None:
            return []
        sql += " AND (f.ma_khu_vuc = %s OR kv.ma_khu_vuc_cha = %s)"
        params.extend([kv_id, kv_id])
    if thoi_gian:
        sql += " AND f.thoi_gian = %s::date"
        params.append(thoi_gian)
    sql += " ORDER BY f.thoi_gian ASC, f.ma_ban_ghi ASC"
    if limit:
        sql += " LIMIT %s"
        params.append(max(1, limit))
    return db.query(sql, tuple(params))


@app.post("/api/forecast/generate", tags=["Dự báo LST & Bản đồ WebGIS"])
def generate_future_forecast_api(req: FutureForecastRequest):
    """
    Chạy mô hình AI dự báo LST tương lai (theo tháng từ 2026 đến hết `target_year`, tối đa 2030)
    cho toàn bộ 168 khu vực, lưu vào `du_lieu_chi_so` (loai_nguon_du_lieu = 'AI_FORECAST')
    để đồng bộ lên Bản đồ WebGIS, Biểu đồ Chuỗi thời gian và Bảng Thống kê khu vực.
    """
    if req.target_year < 2026 or req.target_year > 2030:
        raise HTTPException(status_code=400, detail="Năm dự báo tương lai hợp lệ từ 2026 đến 2030.")
    if ai_lab is None:
        raise HTTPException(status_code=500, detail="Module ai_lab chưa sẵn sàng.")

    df = _load_lst_df(req.ma_dataset)
    if df.empty or len(df) < 30:
        raise HTTPException(status_code=400, detail="Không đủ dữ liệu LST quan trắc để chạy dự báo tương lai.")

    try:
        res = ai_lab.generate_future_forecast(df, model_name=req.model_name, target_year=req.target_year)
    except (ValueError, RuntimeError) as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi khi sinh dự báo tương lai: {str(e)}")

    # Tìm ma_training gần nhất của mô hình tương ứng (nếu có) để liên kết khóa ngoại
    tr_rows = db.query(
        """
        SELECT tr.ma_training
        FROM training_run tr
        JOIN model m ON tr.ma_model = m.ma_model
        WHERE tr.ma_dataset = %s AND UPPER(m.ten_model) LIKE %s
        ORDER BY tr.ma_training DESC LIMIT 1
        """,
        (req.ma_dataset, f"%{res['model'].split()[0].upper()}%"),
    )
    ma_training = tr_rows[0]["ma_training"] if tr_rows else None

    from psycopg2.extras import execute_values
    conn = db._connect()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM du_lieu_chi_so WHERE ma_dataset = %s AND loai_nguon_du_lieu = 'AI_FORECAST'",
                (req.ma_dataset,),
            )
            values = [
                (
                    req.ma_dataset,
                    r["ma_khu_vuc"],
                    r["thoi_gian"],
                    r["vi_do"],
                    r["kinh_do"],
                    r["gia_tri_lst"],
                    ma_training,
                    json.dumps({
                        "ndvi": r["ndvi"],
                        "tvdi": r["tvdi"],
                        "model": res["model"],
                        "std_est": r["std_est"],
                        "nguon": "ai_future_forecast",
                    }),
                )
                for r in res["records"]
            ]
            execute_values(
                cur,
                """
                INSERT INTO du_lieu_chi_so
                    (ma_dataset, ma_khu_vuc, thoi_gian, vi_do, kinh_do, ma_chi_so, gia_tri,
                     loai_nguon_du_lieu, ma_training, bien_phu_giai_thich)
                VALUES %s
                """,
                values,
                template="(%s, %s, %s::date, %s, %s, 'LST', %s, 'AI_FORECAST', %s, %s::jsonb)",
                page_size=500,
            )

            # Cập nhật bảng 10: thong_ke_va_lop_ban_do cho các tháng dự báo toàn TP.HCM (ma_khu_vuc = 1)
            cur.execute("DELETE FROM thong_ke_va_lop_ban_do WHERE loai_nguon_du_lieu = 'AI_FORECAST' AND ma_chi_so = 'LST'")
            cur.execute("SELECT ma_khu_vuc, COALESCE(dien_tich_km2, 10.0) AS dt FROM khu_vuc WHERE ma_khu_vuc_cha = 1")
            area_map = {row[0]: float(row[1]) for row in cur.fetchall()}

            from collections import defaultdict
            import statistics
            by_month = defaultdict(list)
            for r in res["records"]:
                by_month[r["thoi_gian"]].append((r["ma_khu_vuc"], float(r["gia_tri_lst"])))

            layer_rows = []
            for dt_str, items in sorted(by_month.items()):
                vals = [v for _, v in items]
                v_min = round(min(vals), 2)
                v_max = round(max(vals), 2)
                v_avg = round(sum(vals) / len(vals), 2)
                v_std = round(statistics.pstdev(vals), 2) if len(vals) > 1 else 0.0
                risk_area = round(sum(area_map.get(kv, 10.0) for kv, v in items if v >= 35.5), 2)
                warn_lvl = "NGUY_CO_CAO" if v_avg >= 36.0 else "CANH_BAO" if v_avg >= 34.0 else "BINH_THUONG"
                layer_rows.append((
                    1, dt_str, "LST", "AI_FORECAST", ma_training,
                    v_min, v_max, v_avg, v_std, risk_area, warn_lvl,
                    f"/api/khu-vuc-lst?thoi_gian={dt_str}&include_forecast=true", "GeoJSON"
                ))
            if layer_rows:
                execute_values(
                    cur,
                    """
                    INSERT INTO thong_ke_va_lop_ban_do
                        (ma_khu_vuc, thoi_gian, ma_chi_so, loai_nguon_du_lieu, ma_training,
                         gia_tri_min, gia_tri_max, gia_tri_trung_binh, do_lech_chuan,
                         dien_tich_nguy_co_km2, muc_do_canh_bao, duong_dan_ban_do, dinh_dang_ban_do)
                    VALUES %s
                    """,
                    layer_rows,
                    template="(%s, %s::date, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                )
        conn.commit()
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Lỗi lưu dữ liệu dự báo vào CSDL: {str(e)}")
    finally:
        conn.close()

    return {
        "status": "success",
        "model": res["model"],
        "target_year": res["target_year"],
        "start_date": res["start_date"],
        "end_date": res["end_date"],
        "months_count": res["months_count"],
        "wards_count": res["wards_count"],
        "records_count": res["records_count"],
        "execution_seconds": res["execution_seconds"],
        "yearly_summary": res["yearly_summary"],
        "message": f"Đã dự báo thành công {res['months_count']} tháng (đến 12/{res['target_year']}) cho {res['wards_count']} khu vực bằng mô hình {res['model']}!",
    }


@app.get("/api/layers", tags=["Dự báo LST & Bản đồ WebGIS"])
def get_map_layers():
    return db.query(
        """
        SELECT t.ma_thong_ke_layer AS ma_layer, t.ma_training,
               kv.ma_hanh_chinh AS ma_khu_vuc, kv.ten_khu_vuc,
               t.ma_chi_so, t.loai_nguon_du_lieu,
               (t.ma_chi_so || ' - ' || COALESCE(kv.ten_khu_vuc, '') || ' - ' || t.thoi_gian::text) AS ten_layer,
               t.thoi_gian, t.gia_tri_min, t.gia_tri_max, t.gia_tri_trung_binh,
               t.do_lech_chuan, t.dien_tich_nguy_co_km2, t.muc_do_canh_bao,
               t.duong_dan_ban_do AS duong_dan_du_lieu, t.dinh_dang_ban_do AS loai_du_lieu,
               m.ten_model
        FROM thong_ke_va_lop_ban_do t
        LEFT JOIN khu_vuc kv ON t.ma_khu_vuc = kv.ma_khu_vuc
        LEFT JOIN training_run tr ON t.ma_training = tr.ma_training
        LEFT JOIN model m ON tr.ma_model = m.ma_model
        ORDER BY t.ma_thong_ke_layer DESC
        """
    )


@app.get("/api/thong-ke-khu-vuc", tags=["Dự báo LST & Bản đồ WebGIS"])
def get_thong_ke_khu_vuc(
    chi_so: str = Query("LST", description="LST | NDVI | TVDI"),
    thoi_gian: Optional[str] = Query(None, description="Thời điểm quan sát YYYY-MM-DD hoặc YYYY-MM"),
    nguon: str = Query("GEE / AI dự báo", description="Nguồn dữ liệu"),
    nguong_tren: Optional[float] = Query(None, description="Ngưỡng lọc giá trị"),
    dieu_kien: str = Query("ALL", description="ALL | GTE | LTE"),
):
    """
    Thống kê tổng hợp theo từng khu vực hành chính (167 xã/phường + dòng tổng thể Toàn TP.HCM)
    cho giao diện Bảng thống kê và Biểu đồ thanh ngang (Horizontal Bar Chart).
    Hỗ trợ cả hiện trạng GEE và dữ liệu Dự báo Tương lai (AI_FORECAST).
    """
    nguon_l = (nguon or "").lower()
    if "ai_forecast" in nguon_l or "mô hình" in nguon_l or "chỉ dự báo" in nguon_l:
        src_filter = "AND d.loai_nguon_du_lieu = 'AI_FORECAST'"
    elif "landsat" in nguon_l or "gốc" in nguon_l:
        src_filter = "AND d.loai_nguon_du_lieu IN ('GEE_ACTUAL', 'GEE_INTERPOLATED')"
    else:
        src_filter = "AND d.loai_nguon_du_lieu IN ('GEE_ACTUAL', 'GEE_INTERPOLATED', 'AI_FORECAST')"

    date_filter = ""
    params = []
    if thoi_gian:
        if len(thoi_gian) == 7:  # YYYY-MM
            date_filter = "AND to_char(d.thoi_gian, 'YYYY-MM') = %s"
            params.append(thoi_gian)
        else:
            date_filter = "AND d.thoi_gian = %s::date"
            params.append(thoi_gian)
    else:
        date_filter = f"AND d.thoi_gian = (SELECT MAX(thoi_gian) FROM du_lieu_chi_so d WHERE d.ma_dataset = 1 AND d.ma_chi_so = 'LST' {src_filter})"

    chi_so_u = chi_so.upper()
    val_expr = (
        "COALESCE((w.bien_phu_giai_thich->>'ndvi')::numeric, 0.35)"
        if chi_so_u == "NDVI"
        else "COALESCE((w.bien_phu_giai_thich->>'tvdi')::numeric, 0.55)"
        if chi_so_u == "TVDI"
        else "w.val::numeric"
    )

    sql = f"""
        WITH ward_data AS (
            SELECT kv.ma_khu_vuc, kv.ten_khu_vuc, kv.loai_khu_vuc, kv.dien_tich_km2,
                   n.gia_tri AS val,
                   n.bien_phu_giai_thich,
                   n.thoi_gian,
                   n.loai_nguon_du_lieu
            FROM khu_vuc kv
            CROSS JOIN LATERAL (
                SELECT d.gia_tri, d.bien_phu_giai_thich, d.thoi_gian, d.loai_nguon_du_lieu
                FROM du_lieu_chi_so d
                WHERE d.ma_dataset = 1 {date_filter} {src_filter}
                  AND d.ma_chi_so = 'LST'
                ORDER BY (d.ma_khu_vuc = kv.ma_khu_vuc) DESC,
                         (d.loai_nguon_du_lieu = 'AI_FORECAST') ASC,
                         kv.ranh_gioi <-> d.toa_do_diem
                LIMIT 1
            ) n
            WHERE kv.ma_khu_vuc_cha = 1 AND kv.ma_khu_vuc != 55
        )
        SELECT 
            w.ma_khu_vuc AS id,
            w.ten_khu_vuc AS khu_vuc,
            w.loai_khu_vuc,
            ROUND(COALESCE(w.dien_tich_km2, 10.0)::numeric, 2) AS dien_tich_km2,
            ROUND({val_expr}, 2) AS tb,
            to_char(w.thoi_gian, 'YYYY-MM-DD') AS thoi_gian_thuc,
            w.loai_nguon_du_lieu,
            w.bien_phu_giai_thich->>'model' AS forecast_model
        FROM ward_data w
    """
    rows = db.query(sql, tuple(params))

    # Tổng diện tích thực của 167 phường/xã đất liền (không tính Côn Đảo id=55)
    total_area_km2 = round(sum(float(r["dien_tich_km2"]) for r in rows), 2) if rows else 6612.78

    # Thống kê phân bố thực tế (MIN, MAX, STDDEV) trong từng phường tại tháng đang chọn
    # và delta cùng kỳ thực tế (so với cùng tháng năm trước)
    ward_spread_map = {}
    prev_map = {}
    actual_date = rows[0]["thoi_gian_thuc"] if rows else None
    if actual_date:
        try:
            dt_cur = datetime.strptime(actual_date, "%Y-%m-%d")
            cur_ym = f"{dt_cur.year}-{dt_cur.month:02d}"
            spread_rows = db.query(
                f"""
                SELECT d.ma_khu_vuc,
                       COUNT(*) AS n_pts,
                       ROUND(MIN(
                           CASE
                               WHEN %s = 'NDVI' THEN COALESCE((d.bien_phu_giai_thich->>'ndvi')::numeric, 0.35)
                               WHEN %s = 'TVDI' THEN COALESCE((d.bien_phu_giai_thich->>'tvdi')::numeric, 0.55)
                               ELSE d.gia_tri::numeric
                           END
                       ), 2) AS v_min,
                       ROUND(MAX(
                           CASE
                               WHEN %s = 'NDVI' THEN COALESCE((d.bien_phu_giai_thich->>'ndvi')::numeric, 0.35)
                               WHEN %s = 'TVDI' THEN COALESCE((d.bien_phu_giai_thich->>'tvdi')::numeric, 0.55)
                               ELSE d.gia_tri::numeric
                           END
                       ), 2) AS v_max,
                       ROUND(COALESCE(STDDEV_SAMP(
                           CASE
                               WHEN %s = 'NDVI' THEN COALESCE((d.bien_phu_giai_thich->>'ndvi')::numeric, 0.35)
                               WHEN %s = 'TVDI' THEN COALESCE((d.bien_phu_giai_thich->>'tvdi')::numeric, 0.55)
                               ELSE d.gia_tri::numeric
                           END
                       ), 0), 2) AS v_std
                FROM du_lieu_chi_so d
                WHERE d.ma_dataset = 1 AND d.ma_chi_so = 'LST'
                  AND to_char(d.thoi_gian, 'YYYY-MM') = %s
                  {src_filter}
                  AND d.ma_khu_vuc IS NOT NULL
                GROUP BY d.ma_khu_vuc
                """,
                (chi_so_u, chi_so_u, chi_so_u, chi_so_u, chi_so_u, chi_so_u, cur_ym),
            )
            ward_spread_map = {
                r["ma_khu_vuc"]: {
                    "n_pts": int(r["n_pts"]),
                    "min": float(r["v_min"]),
                    "max": float(r["v_max"]),
                    "std": float(r["v_std"]),
                }
                for r in spread_rows
            }
        except Exception:
            ward_spread_map = {}

        try:
            dt_cur = datetime.strptime(actual_date, "%Y-%m-%d")
            prev_ym = f"{dt_cur.year - 1}-{dt_cur.month:02d}"
            prev_rows = db.query(
                """
                SELECT d.ma_khu_vuc,
                       ROUND(AVG(
                           CASE
                               WHEN %s = 'NDVI' THEN COALESCE((d.bien_phu_giai_thich->>'ndvi')::numeric, 0.35)
                               WHEN %s = 'TVDI' THEN COALESCE((d.bien_phu_giai_thich->>'tvdi')::numeric, 0.55)
                               ELSE d.gia_tri::numeric
                           END
                       ), 2) AS prev_val
                FROM du_lieu_chi_so d
                WHERE d.ma_dataset = 1 AND d.ma_chi_so = 'LST'
                  AND to_char(d.thoi_gian, 'YYYY-MM') = %s
                  AND d.ma_khu_vuc IS NOT NULL
                GROUP BY d.ma_khu_vuc
                """,
                (chi_so_u, chi_so_u, prev_ym),
            )
            prev_map = {r["ma_khu_vuc"]: float(r["prev_val"]) for r in prev_rows if r["prev_val"] is not None}
        except Exception:
            prev_map = {}

    is_forecast = bool(rows and any(r.get("loai_nguon_du_lieu") == "AI_FORECAST" for r in rows))
    forecast_model = next((r.get("forecast_model") for r in rows if r.get("forecast_model")), None)

    processed = []
    all_processed = []
    for r in rows:
        val = float(r["tb"])
        dt = float(r["dien_tich_km2"])
        pct_area = round((dt / total_area_km2 * 100), 2) if total_area_km2 > 0 else 0.0
        prev_v = prev_map.get(r["id"])
        delta_ck = round(val - prev_v, 2) if prev_v is not None else 0.0
        sp = ward_spread_map.get(r["id"])

        if sp and sp["n_pts"] > 1:
            min_v = round(sp["min"], 2 if chi_so_u in ("NDVI", "TVDI") else 1)
            max_v = round(sp["max"], 2 if chi_so_u in ("NDVI", "TVDI") else 1)
            do_lech = round(sp["std"], 2)
        else:
            # Mỗi phường/tháng chỉ có 1 giá trị tổng hợp trung bình trong CSDL -> min = max = tb, độ lệch = 0.0
            min_v = round(val, 2 if chi_so_u in ("NDVI", "TVDI") else 1)
            max_v = round(val, 2 if chi_so_u in ("NDVI", "TVDI") else 1)
            do_lech = 0.0

        if chi_so_u == "NDVI":
            if val <= 0.25:
                canh_bao = "CAO"
            elif val <= 0.45:
                canh_bao = "TRUNG_BINH"
            else:
                canh_bao = "AN_TOAN"
        elif chi_so_u == "TVDI":
            if val >= 0.70:
                canh_bao = "CAO"
            elif val >= 0.50:
                canh_bao = "TRUNG_BINH"
            else:
                canh_bao = "AN_TOAN"
        else:
            if val >= 36.0:
                canh_bao = "CAO"
            elif val >= 33.5:
                canh_bao = "TRUNG_BINH"
            else:
                canh_bao = "AN_TOAN"

        match = True
        if nguong_tren is not None and dieu_kien in ("GTE", "LTE"):
            if dieu_kien == "GTE" and val < nguong_tren:
                match = False
            elif dieu_kien == "LTE" and val > nguong_tren:
                match = False

        item = {
            "id": r["id"],
            "khu_vuc": r["khu_vuc"],
            "loai_khu_vuc": r["loai_khu_vuc"],
            "dien_tich_km2": dt,
            "tb": round(val, 2 if chi_so_u in ("NDVI", "TVDI") else 1),
            "min": min_v,
            "max": max_v,
            "do_lech": do_lech,
            "phan_tram_dien_tich": pct_area,
            "delta_cung_ky": delta_ck,
            "muc_do_canh_bao": canh_bao,
            "thoa_man_nguong": match,
            "is_forecast": r.get("loai_nguon_du_lieu") == "AI_FORECAST",
        }
        all_processed.append(item)
        if match:
            processed.append(item)

    if chi_so_u == "NDVI":
        processed.sort(key=lambda x: x["tb"])
    else:
        processed.sort(key=lambda x: x["tb"], reverse=True)

    city_summary = None
    summary_source = all_processed if all_processed else processed
    if summary_source:
        import statistics
        tb_vals = [r["tb"] for r in summary_source]
        avg_tb = round(sum(tb_vals) / len(tb_vals), 2 if chi_so_u in ("NDVI", "TVDI") else 1)
        min_all = min(r["min"] for r in summary_source)
        max_all = max(r["max"] for r in summary_source)
        city_std = round(statistics.pstdev(tb_vals), 2) if len(tb_vals) > 1 else 0.0
        avg_delta = round(sum(r["delta_cung_ky"] for r in summary_source) / len(summary_source), 2)
        city_summary = {
            "id": 0,
            "khu_vuc": "Toàn TP.HCM",
            "loai_khu_vuc": "THANH_PHO",
            "dien_tich_km2": total_area_km2,
            "tb": avg_tb,
            "min": min_all,
            "max": max_all,
            "do_lech": city_std,
            "phan_tram_dien_tich": 100.0,
            "delta_cung_ky": avg_delta,
            "muc_do_canh_bao": "TRUNG_BINH",
            "is_total": True,
            "is_forecast": is_forecast,
        }

    return {
        "chi_so": chi_so,
        "thoi_gian": thoi_gian,
        "nguon": nguon,
        "nguong_tren": nguong_tren,
        "dieu_kien": dieu_kien,
        "is_forecast": is_forecast,
        "forecast_model": forecast_model,
        "total_wards": len(all_processed),
        "matching_wards": len(processed),
        "total_matching_area_km2": round(sum(it["dien_tich_km2"] for it in processed), 2),
        "city_summary": city_summary,
        "items": processed
    }


@app.get("/api/khu-vuc/{kv_id}/yearly-lst", tags=["Khu vực & Ranh giới WebGIS"])
def get_khu_vuc_yearly_lst(kv_id: int):
    """
    Trả về chuỗi nhiệt độ LST trung bình, max, min theo từng năm (2021 -> 2025 và các năm dự báo)
    cho Toàn TP.HCM (kv_id=1) hoặc một phường/xã cụ thể.
    """
    kv_rows = db.query("SELECT ma_khu_vuc, loai_khu_vuc FROM khu_vuc WHERE ma_khu_vuc = %s", (kv_id,))
    if not kv_rows:
        return []
    is_city = kv_rows[0]["loai_khu_vuc"] == "THANH_PHO"
    if is_city:
        sql = """
            SELECT EXTRACT(YEAR FROM d.thoi_gian)::int AS nam,
                   ROUND(AVG(d.gia_tri)::numeric, 1) AS lst_trung_binh,
                   ROUND(MAX(d.gia_tri)::numeric, 1) AS lst_cao_nhat,
                   ROUND(MIN(d.gia_tri)::numeric, 1) AS lst_thap_nhat,
                   ROUND(AVG((d.bien_phu_giai_thich->>'ndvi')::numeric)::numeric, 3) AS ndvi_trung_binh,
                   BOOL_AND(d.loai_nguon_du_lieu = 'AI_FORECAST') AS is_forecast
            FROM du_lieu_chi_so d
            WHERE d.ma_dataset = 1 AND d.ma_chi_so = 'LST'
              AND d.loai_nguon_du_lieu IN ('GEE_ACTUAL', 'GEE_INTERPOLATED', 'AI_FORECAST')
            GROUP BY nam
            ORDER BY nam ASC
        """
        return db.query(sql)

    sql = """
        SELECT EXTRACT(YEAR FROM d.thoi_gian)::int AS nam,
               ROUND(AVG(d.gia_tri)::numeric, 1) AS lst_trung_binh,
               ROUND(MAX(d.gia_tri)::numeric, 1) AS lst_cao_nhat,
               ROUND(MIN(d.gia_tri)::numeric, 1) AS lst_thap_nhat,
               ROUND(AVG((d.bien_phu_giai_thich->>'ndvi')::numeric)::numeric, 3) AS ndvi_trung_binh,
               BOOL_AND(d.loai_nguon_du_lieu = 'AI_FORECAST') AS is_forecast
        FROM du_lieu_chi_so d
        WHERE d.ma_dataset = 1 AND d.ma_chi_so = 'LST'
          AND d.ma_khu_vuc = %s
          AND d.loai_nguon_du_lieu IN ('GEE_ACTUAL', 'GEE_INTERPOLATED', 'AI_FORECAST')
        GROUP BY nam
        ORDER BY nam ASC
    """
    rows = db.query(sql, (kv_id,))
    if rows:
        return rows

    # Fallback theo tọa độ điểm gần nhất cho từng tháng nếu phường chưa gắn trực tiếp ma_khu_vuc
    fallback_sql = """
        WITH nearest_pt AS (
            SELECT d.vi_do, d.kinh_do
            FROM khu_vuc kv
            JOIN du_lieu_chi_so d ON d.ma_dataset = 1 AND d.ma_chi_so = 'LST'
            WHERE kv.ma_khu_vuc = %s
            ORDER BY kv.ranh_gioi <-> d.toa_do_diem
            LIMIT 1
        )
        SELECT EXTRACT(YEAR FROM d.thoi_gian)::int AS nam,
               ROUND(AVG(d.gia_tri)::numeric, 1) AS lst_trung_binh,
               ROUND(MAX(d.gia_tri)::numeric, 1) AS lst_cao_nhat,
               ROUND(MIN(d.gia_tri)::numeric, 1) AS lst_thap_nhat,
               ROUND(AVG((d.bien_phu_giai_thich->>'ndvi')::numeric)::numeric, 3) AS ndvi_trung_binh,
               BOOL_AND(d.loai_nguon_du_lieu = 'AI_FORECAST') AS is_forecast
        FROM du_lieu_chi_so d, nearest_pt np
        WHERE d.ma_dataset = 1 AND d.ma_chi_so = 'LST'
          AND d.vi_do = np.vi_do AND d.kinh_do = np.kinh_do
          AND d.loai_nguon_du_lieu IN ('GEE_ACTUAL', 'GEE_INTERPOLATED', 'AI_FORECAST')
        GROUP BY nam
        ORDER BY nam ASC
    """
    return db.query(fallback_sql, (kv_id,))


@app.get("/api/timeseries-analysis", tags=["Dự báo LST & Bản đồ WebGIS"])
def get_timeseries_analysis(
    kv_id: Optional[int] = Query(None, description="ma_khu_vuc (None = Toàn TP.HCM)"),
    thang: int = Query(1, ge=1, le=12, description="Tháng cần so sánh qua các năm (1 -> 12)"),
    nam_bat_dau: int = Query(2021, description="Năm bắt đầu"),
    nam_ket_thuc: int = Query(2030, description="Năm kết thúc"),
    ma_dataset: Optional[int] = Query(None, description="Chỉ lấy 1 dataset (None = tất cả)"),
    order: str = Query("DESC", description="DESC = Nóng nhất, ASC = Mát nhất"),
):
    """
    Chuỗi thời gian LST tính từ dữ liệu thật trong du_lieu_chi_so (không sinh số mẫu):
      - hiện trạng : GEE_ACTUAL / GEE_INTERPOLATED
      - dự báo AI  : AI_FORECAST ; giả lập kịch bản: SIMULATION
    Năm/tháng không có dữ liệu thì bỏ trống.
    """
    ten_kv = "Toàn TP.HCM"
    where_kv, p_kv = "", []
    if kv_id and kv_id > 0:
        kv_row = db.query("SELECT ten_khu_vuc, loai_khu_vuc FROM khu_vuc WHERE ma_khu_vuc = %s", (kv_id,))
        if not kv_row:
            raise HTTPException(404, "Không tìm thấy khu vực")
        if kv_row[0]["loai_khu_vuc"] == "THANH_PHO":
            kv_id = None
        else:
            ten_kv = kv_row[0]["ten_khu_vuc"]
            where_kv, p_kv = " AND f.ma_khu_vuc = %s", [kv_id]
    where_ds, p_ds = ("", []) if ma_dataset is None else (" AND f.ma_dataset = %s", [ma_dataset])
    base_params = [f"{nam_bat_dau}-01-01", f"{nam_ket_thuc}-12-31"] + p_kv + p_ds

    def monthly(kinds: str):
        return db.query(
            f"""
            SELECT EXTRACT(YEAR FROM f.thoi_gian)::int AS nam, EXTRACT(MONTH FROM f.thoi_gian)::int AS thang,
                   AVG(f.gia_tri) AS tb, STDDEV_SAMP(f.gia_tri) AS sd, COUNT(*) AS n,
                   AVG((f.bien_phu_giai_thich->>'std_est')::double precision) AS std_est,
                   MAX(f.bien_phu_giai_thich->>'model') AS model_name
            FROM du_lieu_chi_so f
            WHERE f.ma_chi_so = 'LST' AND f.loai_nguon_du_lieu IN ({kinds})
              AND f.thoi_gian BETWEEN %s::date AND %s::date {where_kv} {where_ds}
            GROUP BY 1, 2 ORDER BY 1, 2
            """,
            tuple(base_params),
        )

    obs = {(r["nam"], r["thang"]): r for r in monthly("'GEE_ACTUAL','GEE_INTERPOLATED'")}
    fc = {(r["nam"], r["thang"]): r for r in monthly("'AI_FORECAST'")}
    sc = {(r["nam"], r["thang"]): r for r in monthly("'SIMULATION'")}
    r1 = lambda v: None if v is None else round(float(v), 1)

    # 1. LST của tháng `thang` qua các năm
    years_data = []
    for y in range(nam_bat_dau, nam_ket_thuc + 1):
        o, f_ = obs.get((y, thang)), fc.get((y, thang))
        if o:
            years_data.append({"nam": y, "lst": r1(o["tb"]), "is_forecast": False})
        elif f_:
            years_data.append({"nam": y, "lst": r1(f_["tb"]), "is_forecast": True})

    past = [it for it in years_data if not it["is_forecast"]]
    future = [it for it in years_data if it["is_forecast"]]
    if len(past) >= 2 and past[-1]["nam"] > past[0]["nam"]:
        a_, b_ = past[0], past[-1]
        diff = round(b_["lst"] - a_["lst"], 1)
        rate = round(diff / (b_["nam"] - a_["nam"]), 3)
        insight_text = (f"Từ {a_['nam']} đến {b_['nam']} LST tháng {thang} "
                        f"{'tăng' if diff >= 0 else 'giảm'} {abs(diff)}°C ({a_['lst']} → {b_['lst']}), "
                        f"xu hướng {'+' if rate >= 0 else ''}{rate}/năm.")
    elif len(past) == 1:
        insight_text = f"Chỉ có dữ liệu năm {past[0]['nam']} cho tháng {thang} ({past[0]['lst']}°C), chưa đủ để tính xu hướng."
    else:
        insight_text = f"Chưa có dữ liệu LST tháng {thang} cho khu vực này."

    if future:
        f_last = future[-1]
        insight_text += f" Dự báo AI đến tháng {thang}/{f_last['nam']}: {f_last['lst']}°C."

    # 2. Chuỗi theo từng tháng
    last_obs = max(obs) if obs else None
    monthly_series = []
    for y in range(nam_bat_dau, nam_ket_thuc + 1):
        for m in range(1, 13):
            o, f_, c_ = obs.get((y, m)), fc.get((y, m)), sc.get((y, m))
            if not (o or f_ or c_ or (y, m) == last_obs):
                continue
            sd_raw = f_["sd"] if f_ and f_["sd"] is not None else (f_["std_est"] if f_ and f_["std_est"] is not None else None)
            sd = float(sd_raw) if sd_raw is not None else None
            monthly_series.append({
                "date": f"{y}-{m:02d}", "nam": y, "thang": m,
                "lst_obs": r1(o["tb"]) if o else None,
                "lst_forecast": r1(f_["tb"]) if f_ else (r1(o["tb"]) if (y, m) == last_obs and fc else None),
                "lst_scenario": r1(c_["tb"]) if c_ else None,
                "upper_bound": r1(float(f_["tb"]) + 1.96 * sd) if f_ and sd is not None else None,
                "lower_bound": r1(float(f_["tb"]) - 1.96 * sd) if f_ and sd is not None else None,
            })

    # 3. Xếp hạng phường/xã theo LST tháng `thang` (năm dự báo mới nhất nếu có, ngược lại năm hiện trạng mới nhất)
    fc_years = sorted({y for (y, m) in fc if m == thang})
    obs_years = sorted({y for (y, m) in obs if m == thang})
    if fc_years:
        rank_year, kinds, rank_label = fc_years[-1], "'AI_FORECAST'", "Dự báo AI"
    elif obs_years:
        rank_year, kinds, rank_label = obs_years[-1], "'GEE_ACTUAL','GEE_INTERPOLATED'", "Hiện trạng"
    else:
        rank_year, kinds, rank_label = None, None, ""
    rankings = []
    if rank_year:
        order_sql = "ASC" if order.upper() == "ASC" else "DESC"
        rows = db.query(
            f"""
            SELECT k.ma_khu_vuc AS id, k.ten_khu_vuc AS name, AVG(f.gia_tri) AS tb
            FROM du_lieu_chi_so f JOIN khu_vuc k ON k.ma_khu_vuc = f.ma_khu_vuc
            WHERE f.ma_chi_so = 'LST' AND f.loai_nguon_du_lieu IN ({kinds})
              AND EXTRACT(YEAR FROM f.thoi_gian) = %s AND EXTRACT(MONTH FROM f.thoi_gian) = %s AND k.ma_khu_vuc != 55 AND k.ma_khu_vuc_cha = 1 {where_ds}
            GROUP BY k.ma_khu_vuc, k.ten_khu_vuc ORDER BY tb {order_sql} LIMIT 15
            """,
            tuple([rank_year, thang] + p_ds),
        )
        if rows:
            for idx, r in enumerate(rows):
                v = float(r["tb"])
                # Thang nhiệt độ TP.HCM từ 24.0°C đến 40.0°C cho thanh bar hiển thị trung thực
                pct = round(max(20, min(100, ((v - 24.0) / (40.0 - 24.0)) * 100)))
                canh_bao = "Đảo nhiệt cực cao" if v >= 37.0 else "Nhiệt cao" if v >= 35.0 else "Ấm nóng" if v >= 33.0 else "Mát mẻ"
                rankings.append({
                    "rank": idx + 1,
                    "id": r["id"],
                    "name": r["name"],
                    "lst": round(v, 1),
                    "pct": pct,
                    "canh_bao": canh_bao
                })

    is_asc = order.upper() == "ASC"
    order_label = "15 phường/xã mát nhất" if is_asc else "15 phường/xã nóng nhất"
    fc_max_year = max((y for (y, _) in fc), default=None)
    fc_model = next((r["model_name"] for r in fc.values() if r.get("model_name")), None)

    return {
        "kv_id": kv_id,
        "ten_khu_vuc": ten_kv,
        "thang": thang,
        "order": order.upper(),
        "insight_text": insight_text,
        "years_data": years_data,
        "monthly_series": monthly_series,
        "rankings": rankings,
        "has_forecast": bool(fc),
        "forecast_max_year": fc_max_year,
        "forecast_model": fc_model,
        "forecast_period": f"tháng {thang:02d}/{rank_year}, {rank_label} ({order_label})" if rank_year else "chưa có dữ liệu",
        "co_du_lieu": bool(obs or fc or sc),
    }


# ==========================================
# 7B. GIẢ LẬP KỊCH BẢN BIẾN ĐỔI MÔI TRƯỜNG (SCENARIO SIMULATION)
# ==========================================
@app.post("/api/scenario/simulate", tags=["Dự báo LST & Bản đồ WebGIS"])
def run_scenario_simulation(payload: dict = Body(...)):
    """
    Giả lập kịch bản biến đổi môi trường theo yêu cầu nghiên cứu (Đặc tả Nhóm 3 LST):
    - Tăng/giảm độ che phủ thực vật NDVI (%)
    - Thay đổi độ ẩm/mặt nước (%)
    - Tính toán độ suy giảm/gia tăng nhiệt độ LST (°C) và diện tích đảo nhiệt UHI
    - Tùy chọn lưu vào CSDL bảng du_lieu_chi_so với loai_nguon_du_lieu = 'SIMULATION'
    """
    ndvi_change = float(payload.get("ndvi_change_pct", 20.0))
    water_change = float(payload.get("water_change_pct", 10.0))
    scenario_name = payload.get("scenario_name", "Kịch bản phủ xanh đô thị")
    save_to_db = bool(payload.get("save_to_db", False))
    kv_id = payload.get("kv_id", None)

    # Hệ số vật lý thực nghiệm viễn thám TP.HCM:
    # 10% tăng NDVI tương đương giảm ~0.6°C LST do thoát hơi nước & che phủ
    # 10% tăng mặt nước/độ ẩm tương đương giảm ~0.35°C LST
    delta_lst = round(-(ndvi_change * 0.06 + water_change * 0.035), 2)
    uhi_pct_reduction = round(max(-50.0, min(60.0, (ndvi_change * 1.1 + water_change * 0.6))), 1)

    where_kv = ""
    p_kv = []
    if kv_id and int(kv_id) > 1:
        where_kv = " AND f.ma_khu_vuc = %s"
        p_kv = [int(kv_id)]

    base_rows = db.query(
        f"""
        SELECT EXTRACT(YEAR FROM f.thoi_gian)::int AS nam, EXTRACT(MONTH FROM f.thoi_gian)::int AS thang,
               AVG(f.gia_tri) AS tb
        FROM du_lieu_chi_so f
        WHERE f.ma_chi_so = 'LST' AND f.loai_nguon_du_lieu IN ('AI_FORECAST', 'GEE_ACTUAL')
        {where_kv}
        GROUP BY 1, 2 ORDER BY 1, 2
        """,
        tuple(p_kv)
    )

    simulated_series = []
    for r in base_rows:
        orig = round(float(r["tb"]), 1)
        sim = round(orig + delta_lst, 1)
        simulated_series.append({
            "nam": r["nam"],
            "thang": r["thang"],
            "date": f"{r['nam']}-{r['thang']:02d}",
            "original_lst": orig,
            "simulated_lst": sim,
            "delta": delta_lst
        })

    # Nếu chọn lưu vào CSDL thật để vẽ trên biểu đồ Chuỗi thời gian:
    if save_to_db:
        from psycopg2.extras import execute_values
        reset_only = bool(payload.get("reset", False))
        conn = db._connect()
        try:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM du_lieu_chi_so WHERE loai_nguon_du_lieu = 'SIMULATION'")
                if not reset_only:
                    cur.execute(
                        """
                        SELECT ma_khu_vuc, to_char(thoi_gian, 'YYYY-MM-DD') AS tg, vi_do, kinh_do, gia_tri, ma_training
                        FROM du_lieu_chi_so
                        WHERE ma_dataset = 1 AND ma_chi_so = 'LST' AND loai_nguon_du_lieu = 'AI_FORECAST'
                        ORDER BY thoi_gian ASC
                        """
                    )
                    fc_points = cur.fetchall()
                    if not fc_points:
                        cur.execute(
                            """
                            SELECT ma_khu_vuc, to_char(thoi_gian, 'YYYY-MM-DD') AS tg, vi_do, kinh_do, gia_tri, ma_training
                            FROM du_lieu_chi_so
                            WHERE ma_dataset = 1 AND ma_chi_so = 'LST'
                              AND loai_nguon_du_lieu IN ('GEE_ACTUAL', 'GEE_INTERPOLATED')
                              AND thoi_gian >= '2025-01-01'::date
                            ORDER BY thoi_gian ASC
                            """
                        )
                        fc_points = cur.fetchall()
                    sim_meta = json.dumps({
                        "scenario": scenario_name,
                        "ndvi_change_pct": ndvi_change,
                        "water_change_pct": water_change,
                        "delta_lst": delta_lst,
                    })
                    sim_values = [
                        (
                            1, pt[0], pt[1], pt[2], pt[3],
                            round(max(18.0, min(48.0, float(pt[4]) + delta_lst)), 2),
                            pt[5], sim_meta
                        )
                        for pt in fc_points
                    ]
                    if sim_values:
                        execute_values(
                            cur,
                            """
                            INSERT INTO du_lieu_chi_so
                                (ma_dataset, ma_khu_vuc, thoi_gian, vi_do, kinh_do, ma_chi_so, gia_tri,
                                 loai_nguon_du_lieu, ma_training, bien_phu_giai_thich)
                            VALUES %s
                            """,
                            sim_values,
                            template="(%s, %s, %s::date, %s, %s, 'LST', %s, 'SIMULATION', %s, %s::jsonb)",
                            page_size=500,
                        )
            conn.commit()
        except Exception as e:
            conn.rollback()
            raise HTTPException(status_code=500, detail=f"Lỗi lưu kịch bản giả lập: {str(e)}")
        finally:
            conn.close()

    desc = ""
    if delta_lst < 0:
        desc = f"Kịch bản '{scenario_name}' giúp hạ nhiệt độ bề mặt đất trung bình {abs(delta_lst)}°C và giảm {abs(uhi_pct_reduction)}% diện tích nguy cơ đảo nhiệt UHI tại khu vực."
    else:
        desc = f"Kịch bản '{scenario_name}' làm gia tăng nhiệt độ bề mặt đất {delta_lst}°C và tăng {uhi_pct_reduction}% nguy cơ đảo nhiệt UHI do suy giảm mảng xanh."

    return {
        "success": True,
        "scenario_name": scenario_name,
        "ndvi_change_pct": ndvi_change,
        "water_change_pct": water_change,
        "delta_lst": delta_lst,
        "uhi_pct_reduction": uhi_pct_reduction,
        "description": desc,
        "simulated_series": simulated_series[-12:], # 12 tháng dự báo
        "saved_to_db": save_to_db
    }


# ==========================================
# 8. THỐNG KÊ TỔNG QUAN
# ==========================================
@app.get("/api/overview-stats", tags=["Thống kê"])
def get_overview_stats():
    def count(sql):
        return db.query(sql)[0]["c"]

    cnt_ds = count("SELECT COUNT(*) AS c FROM dataset")
    cnt_lst = count(f"SELECT COUNT(*) AS c FROM du_lieu_chi_so f WHERE {LST_OBS}")
    cnt_models = count("SELECT COUNT(*) AS c FROM model")
    cnt_runs = count("SELECT COUNT(*) AS c FROM training_run")
    cnt_fc = count("SELECT COUNT(*) AS c FROM du_lieu_chi_so f WHERE f.ma_chi_so = 'LST' AND f.loai_nguon_du_lieu = 'AI_FORECAST'")

    best = db.query(
        """
        SELECT m.ten_model, mm.rmse, mm.r2, mm.mae, mm.mape
        FROM model_metric mm
        JOIN training_run tr ON mm.ma_training = tr.ma_training
        JOIN model m ON tr.ma_model = m.ma_model
        WHERE mm.tap_danh_gia = 'TEST' AND mm.rmse IS NOT NULL
        ORDER BY mm.rmse ASC
        LIMIT 1
        """
    )

    span = db.query(f"SELECT MIN(f.thoi_gian) AS d1, MAX(f.thoi_gian) AS d2 FROM du_lieu_chi_so f WHERE {LST_OBS}")[0]
    if span["d1"] is None:
        span = db.query("SELECT MIN(thoi_gian_bat_dau) AS d1, MAX(thoi_gian_ket_thuc) AS d2 FROM dataset")[0]
    time_span = f"{span['d1'].year} - {span['d2'].year}" if span["d1"] and span["d2"] else "Chưa có dữ liệu"

    return {
        "datasets_count": cnt_ds,
        "lst_records_count": cnt_lst,
        "models_count": cnt_models,
        "training_runs_count": cnt_runs,
        "forecast_points_count": cnt_fc,
        "best_model": best[0] if best else None,
        "time_span": time_span,
        "city_focus": "TP. Hồ Chí Minh",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
