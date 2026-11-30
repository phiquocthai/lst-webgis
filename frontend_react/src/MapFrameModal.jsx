import React, { useRef, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, Download } from 'lucide-react';

const LEGEND_TIERS = {
  LST: [
    { color: '#0000FF', label: '< 28.0 °C (Rất mát mẻ)' },
    { color: '#0066FF', label: '28.0 - 30.0 °C (Mát mẻ, nhiều cây)' },
    { color: '#00FFFF', label: '30.0 - 32.0 °C (Dễ chịu, ven sông)' },
    { color: '#00FF00', label: '32.0 - 34.0 °C (Nhiệt độ ổn định)' },
    { color: '#FFFF00', label: '34.0 - 35.5 °C (Ấm nóng vừa)' },
    { color: '#FFCC00', label: '35.5 - 37.0 °C (Nóng, bê tông hóa)' },
    { color: '#FF6600', label: '37.0 - 38.5 °C (Rất nóng, UHI)' },
    { color: '#FF0000', label: '≥ 38.5 °C (Đảo nhiệt cực nóng)' },
  ],
  NDVI: [
    { color: '#FF0000', label: '< 0.15 (Bê tông hóa dày đặc)' },
    { color: '#FF7F00', label: '0.15 - 0.25 (Thực vật rất thưa)' },
    { color: '#FFFF00', label: '0.25 - 0.35 (Thảm cỏ thưa / Đất trống)' },
    { color: '#ADFF2F', label: '0.35 - 0.45 (Cây bụi đô thị)' },
    { color: '#00FF00', label: '0.45 - 0.55 (Cây xanh trung bình)' },
    { color: '#00FFFF', label: '0.55 - 0.65 (Thảm cây xanh tốt)' },
    { color: '#007FFF', label: '0.65 - 0.75 (Rừng rậm rạp)' },
    { color: '#0000FF', label: '≥ 0.75 (Rừng sinh thái / Nước)' },
  ],
  TVDI: [
    { color: '#066b00', label: '< 0.25 (Rất ẩm ướt / Đủ nước)' },
    { color: '#0bc400', label: '0.25 - 0.35 (Ẩm ướt / Đất ngập triều)' },
    { color: '#0ce100', label: '0.35 - 0.45 (Đủ ẩm / Thoát nước tốt)' },
    { color: '#00ff00', label: '0.45 - 0.55 (Bình thường / Cân bằng ẩm)' },
    { color: '#ffff00', label: '0.55 - 0.65 (Bắt đầu khô hạn)' },
    { color: '#ffcc00', label: '0.65 - 0.75 (Khô hạn vừa)' },
    { color: '#ff6600', label: '0.75 - 0.85 (Khô hạn cao)' },
    { color: '#ff0000', label: '≥ 0.85 (Khô hạn đặc biệt gay gắt)' },
  ],
};

// 1. Thang màu chuẩn GEE cho LST (Ảnh 1)
function getLSTColor(val) {
  if (val === null || val === undefined || isNaN(val)) return '#00FFFF';
  const num = Number(val);
  if (num < 28.0) return '#0000FF'; // Xanh dương đậm (< 28°C - Rất mát mẻ)
  if (num < 30.0) return '#0066FF'; // Xanh lam (28 - 30°C - Mát mẻ)
  if (num < 32.0) return '#00FFFF'; // Cyan (30 - 32°C - Dễ chịu)
  if (num < 34.0) return '#00FF00'; // Xanh lá cây (32 - 34°C - Ổn định)
  if (num < 35.5) return '#FFFF00'; // Vàng chanh (34 - 35.5°C - Ấm nóng vừa)
  if (num < 37.0) return '#FFCC00'; // Vàng cam (35.5 - 37°C - Nóng)
  if (num < 38.5) return '#FF6600'; // Cam (37 - 38.5°C - Rất nóng)
  return '#FF0000';                 // Đỏ rực (>= 38.5°C - Đảo nhiệt UHI cực nóng)
}

// 2. Thang màu chuẩn GEE cho NDVI (Ảnh 2)
function getNDVIColor(val) {
  if (val === null || val === undefined || isNaN(val)) return '#00FF00';
  const num = Number(val);
  if (num < 0.15) return '#FF0000'; // Đỏ (< 0.15 - Bê tông hóa dày đặc / Không thực vật)
  if (num < 0.25) return '#FF7F00'; // Cam (0.15 - 0.25 - Cây cối rất thưa)
  if (num < 0.35) return '#FFFF00'; // Vàng (0.25 - 0.35 - Thảm cỏ thưa / Đất trống)
  if (num < 0.45) return '#ADFF2F'; // Xanh vàng GreenYellow (0.35 - 0.45 - Cây bụi)
  if (num < 0.55) return '#00FF00'; // Xanh lá cây (0.45 - 0.55 - Cây xanh trung bình)
  if (num < 0.65) return '#00FFFF'; // Cyan (0.55 - 0.65 - Cây xanh tươi tốt)
  if (num < 0.75) return '#007FFF'; // Xanh lam Azure (0.65 - 0.75 - Rừng rậm rạp)
  return '#0000FF';                 // Xanh dương đậm (>= 0.75 - Rừng nguyên sinh Cần Giờ / Mặt nước)
}

// 3. Thang màu chuẩn GEE cho TVDI (Ảnh 4)
function getTVDIColor(val) {
  if (val === null || val === undefined || isNaN(val)) return '#00ff00';
  const num = Number(val);
  if (num < 0.25) return '#066b00'; // Xanh lục rất đậm (< 0.25 - Rất ẩm ướt / Đủ nước)
  if (num < 0.35) return '#0bc400'; // Xanh lục đậm (0.25 - 0.35 - Ẩm ướt)
  if (num < 0.45) return '#0ce100'; // Xanh lục sáng (0.35 - 0.45 - Đủ ẩm)
  if (num < 0.55) return '#00ff00'; // Xanh chanh tươi (0.45 - 0.55 - Bình thường)
  if (num < 0.65) return '#ffff00'; // Vàng (0.55 - 0.65 - Bắt đầu khô hạn)
  if (num < 0.75) return '#ffcc00'; // Vàng cam (0.65 - 0.75 - Khô hạn vừa)
  if (num < 0.85) return '#ff6600'; // Cam (0.75 - 0.85 - Khô hạn cao)
  return '#ff0000';                 // Đỏ rực (>= 0.85 - Khô hạn đặc biệt gay gắt)
}

function formatDMS(deg, isLat) {
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const m = Math.round((abs - d) * 60);
  const dir = isLat ? (deg >= 0 ? 'N' : 'S') : (deg >= 0 ? 'E' : 'W');
  return `${d}°${String(m).padStart(2, '0')}'${dir}`;
}

export default function MapFrameModal({
  isOpen,
  onClose,
  selectedIndicator = 'LST',
  currentDate = '2025-12-01',
  geoDistricts,
  khuVucLst = [],
  showHeatColors = true,
  isForecast = false,
  forecastModel = '',
}) {
  const printRef = useRef(null);
  const [publishDate] = useState(() => new Date().toLocaleDateString('vi-VN'));
  const [overrideMode, setOverrideMode] = useState(null); // null -> theo bản đồ chính | 'boundary' | 'heatmap'
  const frameMode = overrideMode ?? (showHeatColors ? 'heatmap' : 'boundary');
  const isBoundaryOnly = frameMode === 'boundary';

  const handleClose = () => {
    setOverrideMode(null);
    onClose();
  };

  // Tạo map tra cứu chỉ số nhanh theo ID phường/xã
  const dataMap = useMemo(() => {
    const map = new Map();
    khuVucLst.forEach(item => {
      if (item && item.id) map.set(Number(item.id), item);
    });
    return map;
  }, [khuVucLst]);

  // Tính toán khung tọa độ địa lý (Bounding Box) thực tế 167 phường đất liền TP.HCM (bỏ qua Côn Đảo)
  const { paths, ticks, scaleBar } = useMemo(() => {
    let minLng = 106.35, maxLng = 107.60, minLat = 10.35, maxLat = 11.50;

    if (geoDistricts && geoDistricts.features && geoDistricts.features.length > 0) {
      let bMinLng = Infinity, bMaxLng = -Infinity, bMinLat = Infinity, bMaxLat = -Infinity;
      geoDistricts.features.forEach(f => {
        const props = f.properties || {};
        if (props.name && props.name.includes('Côn Đảo')) return;
        const coords = f.geometry?.coordinates;
        const type = f.geometry?.type;
        const processRing = (ring) => {
          ring.forEach(([lng, lat]) => {
            if (lng < bMinLng) bMinLng = lng;
            if (lng > bMaxLng) bMaxLng = lng;
            if (lat < bMinLat) bMinLat = lat;
            if (lat > bMaxLat) bMaxLat = lat;
          });
        };
        if (type === 'Polygon' && coords) coords.forEach(processRing);
        else if (type === 'MultiPolygon' && coords) coords.forEach(poly => poly.forEach(processRing));
      });
      if (bMinLng !== Infinity) {
        minLng = bMinLng; maxLng = bMaxLng; minLat = bMinLat; maxLat = bMaxLat;
      }
    }

    // Khung vẽ SVG chuẩn đồ bản A4: viewBox 0 0 800 620
    const svgW = 800;
    const svgH = 620;
    const padX = 40;
    const padY = 30;
    const drawW = svgW - padX * 2;
    const drawH = svgH - padY * 2;

    const midLat = (minLat + maxLat) / 2;
    const cosLat = Math.cos((midLat * Math.PI) / 180);
    const spanLng = Math.max(0.01, (maxLng - minLng) * cosLat);
    const spanLat = Math.max(0.01, maxLat - minLat);
    const scale = Math.min(drawW / spanLng, drawH / spanLat) * 0.94;

    const midLng = (minLng + maxLng) / 2;
    const centerX = svgW / 2;
    const centerY = svgH / 2;

    const project = (lng, lat) => {
      const x = centerX + (lng - midLng) * cosLat * scale;
      const y = centerY - (lat - midLat) * scale;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    };

    // Chiếu các đa giác ranh giới 167 phường/xã sang SVG paths
    const polygonPaths = [];
    if (geoDistricts && geoDistricts.features) {
      geoDistricts.features.forEach(f => {
        const props = f.properties || {};
        if (props.name && props.name.includes('Côn Đảo')) return;

        const wardId = Number(props.id || props.ma);
        const wardData = dataMap.get(wardId);
        let val = 33.5;
        if (wardData) {
          if (selectedIndicator === 'LST') val = Number(wardData.gia_tri_lst ?? 33.5);
          else if (selectedIndicator === 'NDVI') val = Number(wardData.ndvi ?? 0.35);
          else if (selectedIndicator === 'TVDI') val = Number(wardData.tvdi ?? 0.55);
        }

        let fillColor = '#00FFFF';
        if (selectedIndicator === 'LST') fillColor = getLSTColor(val);
        else if (selectedIndicator === 'NDVI') fillColor = getNDVIColor(val);
        else if (selectedIndicator === 'TVDI') fillColor = getTVDIColor(val);

        const geom = f.geometry;
        if (!geom) return;

        let dStr = '';
        const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];

        polys.forEach(poly => {
          poly.forEach(ring => {
            if (!ring || ring.length < 3) return;
            ring.forEach(([lng, lat], idx) => {
              const [px, py] = project(lng, lat);
              if (idx === 0) dStr += `M ${px} ${py} `;
              else dStr += `L ${px} ${py} `;
            });
            dStr += 'Z ';
          });
        });

        if (dStr) {
          polygonPaths.push({
            id: wardId,
            name: props.name,
            d: dStr,
            fill: fillColor,
            val
          });
        }
      });
    }

    // Tính tọa độ 3 mốc viền Đông-Tây / Nam-Bắc & thanh tỷ lệ thực tế
    const kmPerDegLat = 111.32;
    const totalHeightKm = (drawH / scale) * kmPerDegLat;
    const scaleTotalKm = Math.max(10, Math.round((totalHeightKm * 0.35) / 5) * 5);
    const stepKm = scaleTotalKm / 4;

    return {
      paths: polygonPaths,
      ticks: {
        lngLeft: formatDMS(minLng + (maxLng - minLng) * 0.12, false),
        lngMid: formatDMS(midLng, false),
        lngRight: formatDMS(maxLng - (maxLng - minLng) * 0.12, false),
        latTop: formatDMS(maxLat - (maxLat - minLat) * 0.12, true),
        latMid: formatDMS(midLat, true),
        latBottom: formatDMS(minLat + (maxLat - minLat) * 0.12, true),
      },
      scaleBar: {
        steps: [0, stepKm, stepKm * 2, stepKm * 3, scaleTotalKm],
        ratioText: `Tỷ lệ tham chiếu: ~1 : ${Math.round((totalHeightKm * 100000) / 17.5).toLocaleString('vi-VN')}`,
      }
    };
  }, [geoDistricts, dataMap, selectedIndicator]);

  if (!isOpen) return null;

  const isForecastView = Boolean(isForecast) || String(currentDate || '') >= '2026-01-01' || khuVucLst.some(w => w?.is_forecast);
  const modelLabel = forecastModel || 'AI';

  const handlePrint = () => {
    window.print();
  };

  const getTitleForMode = (mode) => {
    if (mode === 'boundary') {
      return 'BẢN ĐỒ RANH GIỚI HÀNH CHÍNH 167 PHƯỜNG/XÃ - TP. HỒ CHÍ MINH';
    }
    return selectedIndicator === 'LST'
      ? 'BẢN ĐỒ PHÂN BỐ NHIỆT ĐỘ BỀ MẶT ĐẤT (LST) - TP. HỒ CHÍ MINH'
      : selectedIndicator === 'NDVI'
      ? 'BẢN ĐỒ CHỈ SỐ KHÔNG GIAN THỰC VẬT (NDVI) - TP. HỒ CHÍ MINH'
      : 'BẢN ĐỒ CHỈ SỐ KHÔ HẠN NHIỆT ĐỘ THỰC VẬT (TVDI) - TP. HỒ CHÍ MINH';
  };

  const getSubtitleForMode = (mode) => {
    if (mode === 'boundary') {
      return `Phạm vi hành chính: 167 Phường/Xã đất liền (6.612,78 km²) | Chuẩn PostGIS WGS-84 / VN-2000`;
    }
    const sourceLabel = isForecastView
      ? `Dự báo AI (${modelLabel}) từ chuỗi GEE (2021–2025)`
      : 'Landsat 8/9 & GEE (2021–2025)';
    return `Phạm vi hành chính: 167 Phường/Xã | Nguồn dữ liệu: ${sourceLabel} | Thời điểm: ${currentDate}`;
  };

  // Xuất ảnh PNG độ phân giải cao chuẩn A4 ngang (2400 x 1700) cho cả 2 chế độ: Chỉ ranh giới & Có thang màu
  const handleDownloadPng = (exportMode) => {
    const W = 2400;
    const H = 1700;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isBound = exportMode === 'boundary';
    const tiers = LEGEND_TIERS[selectedIndicator] || LEGEND_TIERS.LST;

    // 1. Nền trắng & khung đôi chuẩn đồ bản
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.lineWidth = 1.8;
    ctx.strokeRect(48, 48, W - 96, H - 96);

    // 2. Quốc hiệu & Tiêu đề bản đồ
    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    ctx.fillText('ỦY BAN NHÂN DÂN THÀNH PHỐ HỒ CHÍ MINH', W / 2, 98);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
    ctx.fillText(getTitleForMode(exportMode), W / 2, 146);

    ctx.fillStyle = '#64748b';
    ctx.font = '22px "Segoe UI", Arial, sans-serif';
    ctx.fillText(getSubtitleForMode(exportMode), W / 2, 184);

    // 3. Khung bản đồ bên trái
    const mapX = 88;
    const mapY = 224;
    const mapW = 1620;
    const mapH = 1280;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(mapX, mapY, mapW, mapH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(mapX, mapY, mapW, mapH);

    // Lưới tọa độ mờ
    ctx.save();
    ctx.beginPath();
    ctx.rect(mapX, mapY, mapW, mapH);
    ctx.clip();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.setLineDash([8, 8]);
    for (let gx = mapX + 160; gx < mapX + mapW; gx += 160) {
      ctx.beginPath();
      ctx.moveTo(gx, mapY);
      ctx.lineTo(gx, mapY + mapH);
      ctx.stroke();
    }
    for (let gy = mapY + 160; gy < mapY + mapH; gy += 160) {
      ctx.beginPath();
      ctx.moveTo(mapX, gy);
      ctx.lineTo(mapX + mapW, gy);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Vẽ 167 đa giác phường/xã từ đường SVG đã chiếu chuẩn
    const scaleMap = Math.min(mapW / 800, mapH / 620);
    const offX = mapX + (mapW - 800 * scaleMap) / 2;
    const offY = mapY + (mapH - 620 * scaleMap) / 2;
    ctx.translate(offX, offY);
    ctx.scale(scaleMap, scaleMap);

    paths.forEach((p) => {
      const pathObj = new Path2D(p.d);
      if (isBound) {
        ctx.fillStyle = '#ffffff';
        ctx.fill(pathObj);
        ctx.strokeStyle = '#be123c';
        ctx.lineWidth = 1.65;
        ctx.lineJoin = 'round';
        ctx.stroke(pathObj);
      } else {
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = p.fill;
        ctx.fill(pathObj);
        ctx.globalAlpha = 1.0;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.85;
        ctx.lineJoin = 'round';
        ctx.stroke(pathObj);
      }
    });
    ctx.restore();

    // Tọa độ viền bản đồ
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 18px "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ticks.lngLeft, mapX + mapW * 0.16, mapY - 10);
    ctx.fillText(ticks.lngMid, mapX + mapW * 0.5, mapY - 10);
    ctx.fillText(ticks.lngRight, mapX + mapW * 0.84, mapY - 10);

    ctx.textAlign = 'right';
    ctx.fillText(ticks.latTop, mapX - 8, mapY + mapH * 0.16);
    ctx.fillText(ticks.latMid, mapX - 8, mapY + mapH * 0.5);
    ctx.fillText(ticks.latBottom, mapX - 8, mapY + mapH * 0.84);

    // La bàn Bắc (góc trên phải khung bản đồ)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px "Segoe UI", Arial, sans-serif';
    ctx.fillText('N', mapX + mapW - 56, mapY + 52);
    ctx.font = 'bold 34px "Segoe UI", Arial, sans-serif';
    ctx.fillText('▲', mapX + mapW - 56, mapY + 86);

    // Thước tỷ lệ (góc dưới trái khung bản đồ)
    const sbX = mapX + 28;
    const sbY = mapY + mapH - 68;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(sbX - 10, sbY - 14, 340, 68);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(sbX - 10, sbY - 14, 340, 68);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#0f172a' : '#ffffff';
      ctx.fillRect(sbX + i * 76, sbY, 76, 12);
      ctx.strokeStyle = '#0f172a';
      ctx.strokeRect(sbX + i * 76, sbY, 76, 12);
    }
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    scaleBar.steps.forEach((km, idx) => {
      const txt = idx === scaleBar.steps.length - 1 ? `${km} km` : String(km);
      ctx.fillText(txt, sbX + idx * 72, sbY + 32);
    });
    ctx.font = '15px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText(scaleBar.ratioText, sbX, sbY + 50);

    // 4. Cột chú giải & thông tin bên phải
    const sideX = mapX + mapW + 32;
    const sideW = W - sideX - 82;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.fillRect(sideX, mapY, sideW, 680);
    ctx.strokeRect(sideX, mapY, sideW, 680);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    ctx.fillText(isBound ? 'CHÚ GIẢI RANH GIỚI HÀNH CHÍNH' : 'CHÚ GIẢI THANG MÀU (GEE)', sideX + 24, mapY + 46);

    ctx.fillStyle = '#64748b';
    ctx.font = '20px "Segoe UI", Arial, sans-serif';
    ctx.fillText(
      isBound
        ? 'Lớp hành chính 167 Phường/Xã (không thang màu)'
        : selectedIndicator === 'LST'
          ? 'Nhiệt độ bề mặt đất LST (°C)'
          : selectedIndicator === 'NDVI'
            ? 'Chỉ số thực vật chuẩn hóa (NDVI)'
            : 'Chỉ số khô hạn nhiệt - thực vật (TVDI)',
      sideX + 24,
      mapY + 80
    );

    if (isBound) {
      // Chú giải bản đồ ranh giới
      ctx.strokeStyle = '#be123c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sideX + 26, mapY + 145);
      ctx.lineTo(sideX + 86, mapY + 145);
      ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.font = '20px "Segoe UI", Arial, sans-serif';
      ctx.fillText('Ranh giới 167 Phường/Xã TP.HCM', sideX + 102, mapY + 152);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sideX + 26, mapY + 185, 60, 34);
      ctx.strokeStyle = '#be123c';
      ctx.lineWidth = 2;
      ctx.strokeRect(sideX + 26, mapY + 185, 60, 34);
      ctx.fillStyle = '#1e293b';
      ctx.fillText('Đơn vị hành chính cấp xã đất liền', sideX + 102, mapY + 209);

      ctx.fillStyle = '#475569';
      ctx.font = '19px "Segoe UI", Arial, sans-serif';
      ctx.fillText('• Không tính huyện đảo Côn Đảo', sideX + 26, mapY + 275);
      ctx.fillText('• Tổng diện tích: 6.612,78 km²', sideX + 26, mapY + 310);
      ctx.fillText('• Nguồn ranh giới: PostGIS KHU_VUC', sideX + 26, mapY + 345);
    } else {
      tiers.forEach((tier, idx) => {
        const ty = mapY + 118 + idx * 66;
        ctx.fillStyle = tier.color;
        ctx.fillRect(sideX + 24, ty, 52, 34);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1;
        ctx.strokeRect(sideX + 24, ty, 52, 34);

        ctx.fillStyle = '#1e293b';
        ctx.font = '20px "Segoe UI", Arial, sans-serif';
        ctx.fillText(tier.label, sideX + 92, ty + 24);
      });
    }

    // Khung Thông tin biên tập
    const metaY = mapY + 710;
    const metaH = mapH - 710;
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.fillRect(sideX, metaY, sideW, metaH);
    ctx.strokeRect(sideX, metaY, sideW, metaH);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    ctx.fillText('THÔNG TIN BIÊN TẬP', sideX + 24, metaY + 46);

    const metaItems = [
      ['Hệ quy chiếu:', 'VN-2000 / WGS-84'],
      ['Kinh tuyến trục:', "105°45', múi 3°"],
      ['Nguồn dữ liệu:', isBound ? 'Ranh giới PostGIS 167 P/X' : (isForecastView ? `Dự báo AI (${modelLabel})` : 'Landsat 8/9 TIRS & OLI')],
      ['Đơn vị hành chính:', '167 Phường/Xã TP.HCM'],
      ['Nền tảng xử lý:', 'Google Earth Engine & AI'],
      ['Đơn vị thực hiện:', 'Nhóm Đồ Án WebGIS LST'],
    ];
    metaItems.forEach(([k, v], idx) => {
      const ry = metaY + 104 + idx * 72;
      ctx.fillStyle = '#64748b';
      ctx.font = '20px "Segoe UI", Arial, sans-serif';
      ctx.fillText(k, sideX + 24, ry);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
      ctx.fillText(v, sideX + 220, ry);
    });

    // 5. Footer
    ctx.fillStyle = '#64748b';
    ctx.font = '20px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Hệ thống WebGIS Dự báo Nhiệt độ Bề mặt Đất (LST) & Đảo nhiệt Đô thị TP. Hồ Chí Minh', 88, H - 78);
    ctx.textAlign = 'right';
    ctx.fillText(`Ngày xuất bản: ${publishDate}`, W - 82, H - 78);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = isBound
        ? `ban_do_ranh_gioi_167_phuong_hcm_${currentDate || '2025'}.png`
        : `ban_do_phan_vung_${selectedIndicator.toLowerCase()}_hcm_${currentDate || '2025'}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  const titleText = getTitleForMode(frameMode);
  const subtitleText = getSubtitleForMode(frameMode);

  return (
    <AnimatePresence>
      <div className="map-frame-backdrop" onClick={handleClose}>
        <motion.div
          className="map-frame-modal"
          initial={{ scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.92, opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={e => e.stopPropagation()}
        >
          {/* Action Toolbar */}
          <div className="map-frame-actions no-print" style={{ flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="map-frame-tag">
                📐 Khung Bản đồ A4
              </span>
              <div style={{ display: 'inline-flex', background: '#e2e8f0', padding: '3px', borderRadius: '8px', gap: '4px' }}>
                <button
                  type="button"
                  onClick={() => setOverrideMode('boundary')}
                  style={{
                    border: 0,
                    padding: '5px 10px',
                    borderRadius: '6px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: isBoundaryOnly ? '#be123c' : 'transparent',
                    color: isBoundaryOnly ? '#ffffff' : '#334155',
                  }}
                >
                  Ảnh 1: Chỉ ranh giới (167 P/X)
                </button>
                <button
                  type="button"
                  onClick={() => setOverrideMode('heatmap')}
                  style={{
                    border: 0,
                    padding: '5px 10px',
                    borderRadius: '6px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: !isBoundaryOnly ? '#0891b2' : 'transparent',
                    color: !isBoundaryOnly ? '#ffffff' : '#334155',
                  }}
                >
                  Ảnh 2: Thang màu {selectedIndicator}
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="map-frame-print-btn"
                style={{ background: '#be123c' }}
                onClick={() => handleDownloadPng('boundary')}
                title="Tải ảnh PNG bản đồ chỉ có ranh giới 167 phường/xã"
              >
                <Download size={14} />
                <span>Tải Ảnh 1 (Ranh giới .PNG)</span>
              </button>
              <button
                type="button"
                className="map-frame-print-btn"
                style={{ background: '#0891b2' }}
                onClick={() => handleDownloadPng('heatmap')}
                title={`Tải ảnh PNG bản đồ phân vùng ${selectedIndicator} có thang màu`}
              >
                <Download size={14} />
                <span>Tải Ảnh 2 (Thang màu .PNG)</span>
              </button>
              <button className="map-frame-print-btn" onClick={handlePrint} title="In hoặc lưu PDF theo chế độ đang xem">
                <Printer size={15} />
                <span>In / PDF</span>
              </button>
              <button className="map-frame-close-btn" onClick={handleClose}>
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Khung bản đồ A4 chuẩn đồ bản */}
          <div className="a4-map-container" ref={printRef}>
            {/* Viền đôi bản đồ tiêu chuẩn */}
            <div className="a4-border-outer">
              <div className="a4-border-inner">

                {/* Tiêu đề bản đồ */}
                <div className="a4-map-header">
                  <div className="a4-gov-label">ỦY BAN NHÂN DÂN THÀNH PHỐ HỒ CHÍ MINH</div>
                  <h1 className="a4-map-main-title">{titleText}</h1>
                  <div className="a4-map-sub-title">{subtitleText}</div>
                </div>

                {/* Phần thân: Bản đồ & Chú giải */}
                <div className="a4-map-body">
                  {/* Khung bản đồ trực quan */}
                  <div className="a4-map-canvas-wrapper">
                    {/* Lưới tọa độ địa lý quanh viền (Tick Coordinates) tính từ bounding box thực */}
                    <div className="a4-coord-tick top left">{ticks.lngLeft}</div>
                    <div className="a4-coord-tick top center">{ticks.lngMid}</div>
                    <div className="a4-coord-tick top right">{ticks.lngRight}</div>
                    <div className="a4-coord-tick left top">{ticks.latTop}</div>
                    <div className="a4-coord-tick left center">{ticks.latMid}</div>
                    <div className="a4-coord-tick left bottom">{ticks.latBottom}</div>

                    {/* La bàn chỉ hướng Bắc */}
                    <div className="a4-compass-box">
                      <div className="a4-compass-arrow">
                        <span className="compass-n">N</span>
                        <div className="compass-needle">▲</div>
                      </div>
                    </div>

                    {/* Vùng bản đồ thực tế TP.HCM với 167 phường/xã */}
                    <div className="a4-map-graphic">
                      <svg viewBox="0 0 800 620" className="a4-svg-map" style={{ background: '#f8fafc' }}>
                        {/* Lưới tọa độ địa lý mờ */}
                        <defs>
                          <pattern id="a4-grid" width="80" height="80" patternUnits="userSpaceOnUse">
                            <path d="M 80 0 L 0 0 0 80" fill="none" stroke="#e2e8f0" strokeWidth="0.6" strokeDasharray="4,4" />
                          </pattern>
                        </defs>
                        <rect width="100%" height="100%" fill="url(#a4-grid)" />

                        {/* Đa giác ranh giới thực tế 167 xã/phường TP.HCM */}
                        <g id="tp-hcm-wards">
                          {paths.map((p) => (
                            <path
                              key={p.id}
                              d={p.d}
                              fill={isBoundaryOnly ? '#ffffff' : p.fill}
                              stroke={isBoundaryOnly ? '#be123c' : '#ffffff'}
                              strokeWidth={isBoundaryOnly ? '1.5' : '0.8'}
                              strokeLinejoin="round"
                              opacity={isBoundaryOnly ? '1' : '0.92'}
                            >
                              <title>{isBoundaryOnly ? `${p.name}` : `${p.name}: ${p.val}`}</title>
                            </path>
                          ))}
                        </g>
                      </svg>
                    </div>

                    {/* Thước đo tỷ lệ chuẩn đồ bản (tính từ tỷ lệ chiếu thực) */}
                    <div className="a4-scalebar-box">
                      <div className="scalebar-ruler">
                        <div className="scalebar-block black" />
                        <div className="scalebar-block white" />
                        <div className="scalebar-block black" />
                        <div className="scalebar-block white" />
                      </div>
                      <div className="scalebar-labels">
                        {scaleBar.steps.map((km, idx) => (
                          <span key={idx}>{idx === scaleBar.steps.length - 1 ? `${km} km` : km}</span>
                        ))}
                      </div>
                      <div className="scalebar-ratio">{scaleBar.ratioText}</div>
                    </div>
                  </div>

                  {/* Cột chú giải đồ bản (Cartographic Legend Panel) */}
                  <div className="a4-sidebar-legend">
                    {isBoundaryOnly ? (
                      <div className="a4-legend-box">
                        <h4 className="a4-legend-title">CHÚ GIẢI RANH GIỚI HÀNH CHÍNH</h4>
                        <p className="a4-legend-sub">
                          Bản đồ ranh giới 167 Phường/Xã đất liền TP.HCM (bỏ thang màu nhiệt)
                        </p>
                        <div className="a4-legend-list">
                          <div className="a4-legend-item">
                            <span style={{ display: 'inline-block', width: '28px', height: '4px', background: '#be123c', borderRadius: '2px', flexShrink: 0 }} />
                            <span className="legend-desc">Ranh giới hành chính cấp Phường/Xã</span>
                          </div>
                          <div className="a4-legend-item">
                            <span className="legend-chip" style={{ background: '#ffffff', border: '2px solid #be123c' }} />
                            <span className="legend-desc">Đơn vị hành chính (167 phường/xã)</span>
                          </div>
                          <div style={{ fontSize: '12px', color: '#475569', marginTop: '6px', lineHeight: 1.5 }}>
                            • Không tính huyện đảo Côn Đảo<br />
                            • Tổng diện tích đất liền: <b>6.612,78 km²</b>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="a4-legend-box">
                        <h4 className="a4-legend-title">CHÚ GIẢI THANG MÀU (GEE)</h4>
                        <p className="a4-legend-sub">
                          {selectedIndicator === 'LST'
                            ? 'Nhiệt độ bề mặt đất LST (°C)'
                            : selectedIndicator === 'NDVI'
                            ? 'Chỉ số thực vật chuẩn hóa (NDVI)'
                            : 'Chỉ số khô hạn nhiệt - thực vật (TVDI)'}
                        </p>

                        <div className="a4-legend-list">
                          {(LEGEND_TIERS[selectedIndicator] || LEGEND_TIERS.LST).map((tier, idx) => (
                            <div key={idx} className="a4-legend-item">
                              <span className="legend-chip" style={{ background: tier.color }} />
                              <span className="legend-desc">{tier.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Khung thông tin kỹ thuật biên tập bản đồ */}
                    <div className="a4-meta-box">
                      <h4 className="a4-legend-title">THÔNG TIN BIÊN TẬP</h4>
                      <div className="a4-meta-row">
                        <span className="a4-meta-k">Hệ quy chiếu:</span>
                        <span className="a4-meta-v">VN-2000 / WGS-84</span>
                      </div>
                      <div className="a4-meta-row">
                        <span className="a4-meta-k">Kinh tuyến trục:</span>
                        <span className="a4-meta-v">105°45', múi 3°</span>
                      </div>
                      <div className="a4-meta-row">
                        <span className="a4-meta-k">Nguồn dữ liệu:</span>
                        <span className="a4-meta-v">{isBoundaryOnly ? 'Ranh giới PostGIS 167 P/X' : (isForecastView ? `Dự báo AI (${modelLabel})` : 'Landsat 8/9 TIRS & OLI')}</span>
                      </div>
                      <div className="a4-meta-row">
                        <span className="a4-meta-k">Đơn vị hành chính:</span>
                        <span className="a4-meta-v">167 Phường/Xã TP.HCM</span>
                      </div>
                      <div className="a4-meta-row">
                        <span className="a4-meta-k">Nền tảng xử lý:</span>
                        <span className="a4-meta-v">Google Earth Engine &amp; AI</span>
                      </div>
                      <div className="a4-meta-row">
                        <span className="a4-meta-k">Đơn vị thực hiện:</span>
                        <span className="a4-meta-v">Nhóm Đồ Án WebGIS LST</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer bản đồ */}
                <div className="a4-map-footer">
                  <span>Hệ thống WebGIS Dự báo Nhiệt độ Bề mặt Đất (LST) & Đảo nhiệt Đô thị TP. Hồ Chí Minh</span>
                  <span>Ngày xuất bản: {publishDate}</span>
                </div>

              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
