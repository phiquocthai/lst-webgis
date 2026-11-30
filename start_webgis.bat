
@echo off
chcp 65001 >nul
echo ========================================================
echo   KHỞI ĐỘNG HỆ THỐNG WEBGIS DỰ BÁO LST TP.HCM
echo ========================================================
echo [1/2] Đang khởi động Backend FastAPI (Port 8000)...
start "WebGIS Backend FastAPI (:8000)" cmd /k "cd /d %~dp0backend_python && python -m uvicorn main:app --reload --port 8000"

echo [2/2] Đang khởi động Frontend Vite React (:3001)...
start "WebGIS Frontend Vite (:3001)" cmd /k "cd /d %~dp0frontend_react && npm run dev"

echo ========================================================
echo Hệ thống đã được khởi chạy thành công!
echo Backend API docs: http://localhost:8000/docs
echo Frontend WebGIS:  http://localhost:3001
echo ========================================================
pause
