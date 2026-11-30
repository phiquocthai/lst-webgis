import React, { useState, useEffect, useRef, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Map as MapIcon,
  Cpu,
  BarChart3,
  Database,
  Layers,
  Play,
  Pause,
  RotateCcw,
  Flame,
  Thermometer,
  CloudRain,
  Wind,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  ChevronRight,
  Filter,
  LogIn,
  UserPlus,
  Search,
  ArrowUpDown,
  FileText,
  Download,
  TrendingUp,
  Calendar,
  UploadCloud,
  Check,
  Lock,
  AlertTriangle,
  Sliders,
  Settings,
  ShieldCheck,
  FileSpreadsheet,
  Eye,
  RefreshCw,
  Globe,
  Maximize2,
  SlidersHorizontal,
  ListFilter,
  Crosshair,
  Compass,
  MapPin,
  Leaf,
  SunMedium,
  BookOpen,
  HelpCircle,
  Info,
  Activity,
  Zap,
  Radio
} from 'lucide-react';
import AuthModal from './AuthModal';
import UserProfilePopup from './UserProfilePopup';
import Map3DView from './Map3DView';
import './datasets.css';
import { PredChart, ScatterPlot, ImportanceBars } from './TrainingViz';
import WardListPanel from './WardListPanel';
import MapFrameModal from './MapFrameModal';

const API_BASE = '/api';

// 46 mốc quan sát chu kỳ 16 ngày Landsat qua 2 chu kỳ năm
const ACQUISITION_DATES = [
  '01-01', '01-17', '02-02', '02-18', '03-06', '03-21', '04-06', '04-22', '05-08', '05-24',
  '06-09', '06-25', '07-11', '07-27', '08-12', '08-28', '09-13', '09-29', '10-15', '10-31',
  '11-16', '12-02', '12-18', '01-03', '01-19', '02-04', '02-20', '03-08', '03-24', '04-09',
  '04-25', '05-11', '05-27', '06-12', '06-28', '07-14', '07-30', '08-15', '08-31', '09-16',
  '10-02', '10-18', '11-03', '11-19', '12-05', '12-21'
];

// Cấu hình vi khí hậu và chuỗi quan trắc 6 khu vực đặc trưng tại TP.HCM
const PREP_DISTRICT_CONFIGS = {
  'Quận 1': {
    name: 'Quận 1 (Trung tâm)',
    fullName: 'Quận 1 (Trung tâm - Bến Nghé)',
    desc: 'Lõi đô thị mật độ cao, hiệu ứng đảo nhiệt UHI mạnh, tỷ lệ bê tông hóa > 85%',
    baseLST: 34.6,
    seasonAmp: 2.8,
    outliers: [
      { date: '06-09', raw: 150.0, note: 'Bão hòa cảm biến nhiệt TIRS Band 10 (150.0 °C)' },
      { date: '11-16', raw: -8.0, note: 'Nhiễu âm do đỉnh mây đối lưu lạnh cao tầng (-8.0 °C)' },
      { date: '07-14', raw: 82.0, note: 'Bức xạ chói phản xạ từ mái tôn nhà cao tầng (82.0 °C)' }
    ],
    missingDates: ['06-25', '08-28', '10-15', '09-16']
  },
  'Tân Bình': {
    name: 'Tân Bình (Sân bay TSN)',
    fullName: 'Tân Bình (Sân bay Tân Sơn Nhất)',
    desc: 'Bề mặt đường băng và mái kho logistics hấp thụ nhiệt mạnh, nhiệt độ nền cao nhất thành phố',
    baseLST: 35.8,
    seasonAmp: 3.1,
    outliers: [
      { date: '05-08', raw: 142.0, note: 'Bức xạ nhiệt mặt đường băng bê tông TSN (142.0 °C)' },
      { date: '11-03', raw: -5.0, note: 'Bóng mây dông nhiệt làm suy giảm bức xạ (-5.0 °C)' },
      { date: '07-30', raw: 88.0, note: 'Phản xạ chói nhà kho logistics KCN (88.0 °C)' }
    ],
    missingDates: ['07-11', '08-12', '10-02']
  },
  'Thủ Đức': {
    name: 'TP. Thủ Đức (Khu CNC)',
    fullName: 'TP. Thủ Đức (Khu Công nghệ Cao)',
    desc: 'Đô thị công nghệ & công nghiệp kết hợp mảng xanh sinh thái ven sông Đồng Nai',
    baseLST: 34.2,
    seasonAmp: 2.7,
    outliers: [
      { date: '04-22', raw: 135.0, note: 'Mái xưởng bán dẫn bão hòa quang phổ (135.0 °C)' },
      { date: '10-31', raw: -6.0, note: 'Bóng đổ mây dông mùa mưa (-6.0 °C)' },
      { date: '06-28', raw: 78.0, note: 'Phản xạ mặt kính khu văn phòng (78.0 °C)' }
    ],
    missingDates: ['06-09', '08-28', '10-15']
  },
  'Bình Thạnh': {
    name: 'Bình Thạnh (Thanh Đa)',
    fullName: 'Bình Thạnh (Bán đảo Thanh Đa)',
    desc: 'Được bao bọc bởi sông Sài Gòn, vi khí hậu sông nước làm mát hơn trung tâm 2–3 °C',
    baseLST: 32.2,
    seasonAmp: 2.3,
    outliers: [
      { date: '07-11', raw: 110.0, note: 'Nhiễu gương phản xạ mặt nước sông (110.0 °C)' },
      { date: '11-16', raw: -7.0, note: 'Nhiễu nhiệt mây tầng thấp (-7.0 °C)' }
    ],
    missingDates: ['06-25', '07-27', '09-13', '10-15']
  },
  'Cần Giờ': {
    name: 'Cần Giờ (Rừng Sác)',
    fullName: 'Cần Giờ (Khu DTSQ Rừng Sác)',
    desc: 'Rừng ngập mặn diện tích lớn, độ che phủ thực vật > 75%, đóng vai trò lá phổi xanh làm mát',
    baseLST: 29.5,
    seasonAmp: 1.9,
    outliers: [
      { date: '06-12', raw: 95.0, note: 'Lỗi đo trạm bến phà ven cửa sông (95.0 °C)' },
      { date: '12-02', raw: -12.0, note: 'Nhiễu tầng mây biển cận duyên (-12.0 °C)' }
    ],
    missingDates: ['05-24', '06-25', '08-15', '09-29', '10-18']
  },
  'Củ Chi': {
    name: 'Củ Chi (Ven đô)',
    fullName: 'Củ Chi (Nông nghiệp ven đô)',
    desc: 'Đất vườn cây ăn trái, cao su và lúa nước, biên độ nhiệt ngày đêm lớn',
    baseLST: 32.0,
    seasonAmp: 2.5,
    outliers: [
      { date: '05-11', raw: 120.0, note: 'Nhiễu nhiệt đốt rơm rạ đồng ruộng (120.0 °C)' },
      { date: '11-19', raw: -5.0, note: 'Bóng mây che phủ viễn thám (-5.0 °C)' }
    ],
    missingDates: ['06-09', '07-11', '08-31', '10-02']
  }
};

// Hàm tính toán tiền xử lý chuỗi LST phản hồi tức thì
function computePreprocessingSeries(districtKey, missingMethod, outlierMethod, threshold, normMethod, trainEndYear) {
  const cfg = PREP_DISTRICT_CONFIGS[districtKey] || PREP_DISTRICT_CONFIGS['Quận 1'];

  // 1. Tạo chuỗi quan trắc thô 46 mốc
  const rawList = ACQUISITION_DATES.map((date, idx) => {
    const month = parseInt(date.slice(0, 2), 10);
    const seasonal = cfg.seasonAmp * Math.sin((month - 1) * Math.PI / 6.0);
    const noise = Math.sin(idx * 1.7) * 0.45;
    let val = Math.round((cfg.baseLST + seasonal + noise) * 10) / 10;

    const outlierObj = cfg.outliers.find(o => o.date === date);
    if (outlierObj) {
      return { date, raw: outlierObj.raw, note: outlierObj.note, isNaturalMissing: false };
    }
    if (cfg.missingDates.includes(date)) {
      return { date, raw: null, note: 'Khuyết mây mùa mưa nhiệt đới TP.HCM', isNaturalMissing: true };
    }
    return { date, raw: val, note: null, isNaturalMissing: false };
  });

  // 2. Nhận diện nhiễu ngoại lai theo thuật toán người dùng chọn
  const numericVals = rawList.map(p => p.raw).filter(v => v !== null);
  let lowerBound = 15.0;
  let upperBound = Number(threshold) || 60.0;

  if (outlierMethod === 'IQR') {
    const sorted = [...numericVals].sort((a, b) => a - b);
    const q1 = sorted[Math.floor(sorted.length * 0.25)];
    const q3 = sorted[Math.floor(sorted.length * 0.75)];
    const iqr = q3 - q1;
    lowerBound = Math.round((q1 - 1.5 * iqr) * 10) / 10;
    upperBound = Math.round((q3 + 1.5 * iqr) * 10) / 10;
  } else if (outlierMethod === 'Z-score') {
    const mean = numericVals.reduce((a, b) => a + b, 0) / numericVals.length;
    const variance = numericVals.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / numericVals.length;
    const std = Math.sqrt(variance) || 1.0;
    lowerBound = Math.round((mean - 3.0 * std) * 10) / 10;
    upperBound = Math.round((mean + 3.0 * std) * 10) / 10;
  }

  const flaggedList = rawList.map(p => {
    if (p.raw === null) {
      return { ...p, isOutlier: false, isMissing: true };
    }
    const isOut = p.raw < lowerBound || p.raw > upperBound;
    return {
      ...p,
      isOutlier: isOut,
      isMissing: isOut || p.isNaturalMissing
    };
  });

  const outlierPoints = flaggedList.filter(p => p.isOutlier);
  const outlierValues = outlierPoints.map(p => `${p.raw} °C`);
  const missingCount = flaggedList.filter(p => p.isNaturalMissing).length;

  // 3. Xử lý dữ liệu thiếu và ngoại lai
  let cleanPoints = [];
  if (missingMethod === 'Loai_bo') {
    cleanPoints = flaggedList
      .filter(p => !p.isOutlier && !p.isNaturalMissing)
      .map(p => ({ ...p, clean: p.raw }));
  } else {
    cleanPoints = flaggedList.map((p, i) => {
      if (!p.isOutlier && !p.isNaturalMissing) {
        return { ...p, clean: p.raw };
      }
      let prevVal = null;
      for (let j = i - 1; j >= 0; j--) {
        if (!flaggedList[j].isOutlier && !flaggedList[j].isNaturalMissing) {
          prevVal = flaggedList[j].raw;
          break;
        }
      }
      let nextVal = null;
      for (let j = i + 1; j < flaggedList.length; j++) {
        if (!flaggedList[j].isOutlier && !flaggedList[j].isNaturalMissing) {
          nextVal = flaggedList[j].raw;
          break;
        }
      }
      const filled = prevVal !== null && nextVal !== null
        ? Math.round(((prevVal + nextVal) / 2) * 10) / 10
        : (prevVal ?? nextVal ?? cfg.baseLST);
      return { ...p, clean: filled };
    });
  }

  // 4. Chuẩn hóa đặc trưng dựa DUY NHẤT trên tập Train (chống rò rỉ dữ liệu)
  const trainCutoff = Math.floor(cleanPoints.length * 0.70);
  const trainSubset = cleanPoints.slice(0, trainCutoff);
  const trainValues = trainSubset.map(p => p.clean);
  const trainMin = trainValues.length > 0 ? Math.min(...trainValues) : 30.0;
  const trainMax = trainValues.length > 0 ? Math.max(...trainValues) : 38.0;
  const trainMean = trainValues.length > 0 ? (trainValues.reduce((a, b) => a + b, 0) / trainValues.length) : 34.0;
  const trainVariance = trainValues.length > 0 ? (trainValues.reduce((a, b) => a + Math.pow(b - trainMean, 2), 0) / trainValues.length) : 2.0;
  const trainStd = Math.sqrt(trainVariance) || 1.0;

  const finalPoints = cleanPoints.map(p => {
    let norm = p.clean;
    if (normMethod === 'Min-Max') {
      const denom = trainMax - trainMin || 1.0;
      norm = Math.round(((p.clean - trainMin) / denom) * 1000) / 1000;
    } else if (normMethod === 'Z-score') {
      norm = Math.round(((p.clean - trainMean) / trainStd) * 1000) / 1000;
    }
    return { ...p, normVal: norm };
  });

  return {
    cfg,
    points: finalPoints,
    missingCount,
    outlierCount: outlierPoints.length,
    outlierValues,
    cleanCount: finalPoints.length,
    lowerBound,
    upperBound,
    trainStats: {
      min: Math.round(trainMin * 100) / 100,
      max: Math.round(trainMax * 100) / 100,
      mean: Math.round(trainMean * 100) / 100,
      std: Math.round(trainStd * 100) / 100
    }
  };
}

// 1. LST Color Palette (Ảnh 1 chuẩn GEE: #0000FF -> #0066FF -> #00FFFF -> #00FF00 -> #FFFF00 -> #FFCC00 -> #FF6600 -> #FF0000)
const getLSTColor = (val) => {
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
};

// 2. NDVI Color Palette (Ảnh 2 chuẩn GEE: #FF0000 -> #FF7F00 -> #FFFF00 -> #ADFF2F -> #00FF00 -> #00FFFF -> #007FFF -> #0000FF)
const getNDVIColor = (val) => {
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
};

// 3. TVDI Color Palette (Ảnh 4 chuẩn GEE: #066b00 -> #0bc400 -> #0ce100 -> #00ff00 -> #ffff00 -> #ffcc00 -> #ff6600 -> #ff0000)
const getTVDIColor = (val) => {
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
};

// Danh sách 10 trạm quan trắc viễn thám & khí tượng bề mặt trọng điểm TP.HCM
const TRAM_VIEN_THAM_HCM = [
  {
    id: 'TSH',
    ten: 'Trạm Khí tượng Tân Sơn Hòa',
    ma: 'WMO-48900',
    khu_vuc: 'Quận Tân Bình',
    lat: 10.7984,
    lng: 106.6631,
    loai: 'Trạm Bề mặt Quốc gia WMO / Hiệu chuẩn Viễn thám',
    cam_bien: 'Landsat 8/9 Band 10 TIRS + AWS Davis Vantage Pro2',
    do_cao: '8.5 m',
    do_chinh_xac: '±0.4 °C (Chuẩn viễn thám)',
    dac_diem: 'Trạm gốc kiểm chuẩn đảo nhiệt viễn thám sân bay & KCN Tân Bình'
  },
  {
    id: 'TCV',
    ten: 'Trạm Quan trắc Lõi UHI Quận 1',
    ma: 'UHI-Q1',
    khu_vuc: 'Quận 1',
    lat: 10.7875,
    lng: 106.7053,
    loai: 'Trạm Vi khí hậu Đô thị Lõi',
    cam_bien: 'Landsat 8/9 TIRS + Cảm biến hồng ngoại nhiệt Testo',
    do_cao: '4.2 m',
    do_chinh_xac: '±0.5 °C',
    dac_diem: 'Đối chứng giữa lõi bê tông hóa cao tầng và mảng xanh công viên'
  },
  {
    id: 'SHTP',
    ten: 'Trạm Tháp Viễn thám Khu CNC',
    ma: 'FLUX-TD',
    khu_vuc: 'TP. Thủ Đức',
    lat: 10.8542,
    lng: 106.7905,
    loai: 'Tháp Thông lượng Eddy Covariance',
    cam_bien: 'Landsat 8/9 + MODIS/Terra + Tháp Flux Tower',
    do_cao: '22.0 m',
    do_chinh_xac: '±0.3 °C',
    dac_diem: 'Đo thông lượng nhiệt bề mặt, bức xạ mặt đất và chỉ số NDVI viễn thám'
  },
  {
    id: 'LMX',
    ten: 'Trạm Nông nghiệp Lê Minh Xuân',
    ma: 'AGR-BC',
    khu_vuc: 'Huyện Bình Chánh',
    lat: 10.7302,
    lng: 106.5304,
    loai: 'Trạm Sinh thái Nông nghiệp Tây Nam',
    cam_bien: 'Landsat 8/9 TIRS + Cảm biến độ ẩm đất SMAP 5cm',
    do_cao: '3.0 m',
    do_chinh_xac: '±0.5 °C',
    dac_diem: 'Quan trắc nhiệt độ đất canh tác, đất trống và vùng trũng Tây Nam'
  },
  {
    id: 'CG',
    ten: 'Trạm Sinh thái Rừng Cần Giờ',
    ma: 'ECO-CG',
    khu_vuc: 'Huyện Cần Giờ',
    lat: 10.4208,
    lng: 106.8702,
    loai: 'Trạm Sinh quyển UNESCO Viễn thám',
    cam_bien: 'Landsat 8/9 TIRS + Sentinel-3 SLSTR + Tháp khí tượng rừng',
    do_cao: '16.0 m',
    do_chinh_xac: '±0.4 °C',
    dac_diem: 'Đánh giá khả năng hạ nhiệt tự nhiên của tán rừng đước ngập mặn'
  },
  {
    id: 'CC',
    ten: 'Trạm Nông nghiệp Củ Chi',
    ma: 'AGR-CC',
    khu_vuc: 'Huyện Củ Chi',
    lat: 11.0005,
    lng: 106.5204,
    loai: 'Trạm Vi khí hậu Vùng đệm Tây Bắc',
    cam_bien: 'Landsat 8/9 TIRS + CHIRPS Rain Gauge + AWS',
    do_cao: '12.0 m',
    do_chinh_xac: '±0.5 °C',
    dac_diem: 'Theo dõi chỉ số khô hạn thực vật TVDI và nhiệt độ bề mặt đất nông thôn'
  },
  {
    id: 'BT',
    ten: 'Trạm Đô thị KCN Tân Tạo',
    ma: 'IND-BT',
    khu_vuc: 'Quận Bình Tân',
    lat: 10.7501,
    lng: 106.6002,
    loai: 'Trạm Đảo nhiệt Công nghiệp',
    cam_bien: 'Landsat 8/9 TIRS Band 10 + Thiết bị đo bức xạ phản xạ mái tôn',
    do_cao: '6.5 m',
    do_chinh_xac: '±0.6 °C',
    dac_diem: 'Giám sát hiện tượng phản xạ gương từ mái tôn mạ kẽm gây dị thường nhiệt'
  },
  {
    id: 'CTL',
    ten: 'Trạm Cảng Cát Lái - Logistics',
    ma: 'LOG-CTL',
    khu_vuc: 'TP. Thủ Đức',
    lat: 10.7603,
    lng: 106.7904,
    loai: 'Trạm Bề mặt Hạ tầng Logistics',
    cam_bien: 'Landsat 8/9 TIRS + Camera nhiệt quang học ven sông',
    do_cao: '10.0 m',
    do_chinh_xac: '±0.5 °C',
    dac_diem: 'Nhiệt bề mặt bãi container, mặt đường nhựa giao thông và sông Đồng Nai'
  },
  {
    id: 'NB',
    ten: 'Trạm Cửa sông Thủy văn Nhà Bè',
    ma: 'HYD-NB',
    khu_vuc: 'Huyện Nhà Bè',
    lat: 10.6805,
    lng: 106.7402,
    loai: 'Trạm Vi khí hậu Cửa sông - Ngập triều',
    cam_bien: 'Landsat 8/9 TIRS + Trạm đo triều ký tự động',
    do_cao: '3.0 m',
    do_chinh_xac: '±0.4 °C',
    dac_diem: 'Nghiên cứu tác động làm mát của chế độ bán nhật triều sông Soài Rạp'
  },
  {
    id: 'HM',
    ten: 'Trạm Vành đai Xanh Hóc Môn',
    ma: 'GRN-HM',
    khu_vuc: 'Huyện Hóc Môn',
    lat: 10.8804,
    lng: 106.5902,
    loai: 'Trạm Đệm Chuyển tiếp Ngoại thành',
    cam_bien: 'Landsat 8/9 TIRS + AWS vi khí hậu',
    do_cao: '5.5 m',
    do_chinh_xac: '±0.5 °C',
    dac_diem: 'Đo gradien giảm nhiệt độ từ khu vực nội thành ra vành đai xanh'
  }
];

const getStationsWithLST = (stations, khuVucData, pointsData, curDate) => {
  return stations.map(st => {
    let matchedLST = 34.5;
    let matchedNDVI = 0.35;
    let matchedTVDI = 0.55;
    let rain = 15;
    let humidity = 68;

    if (khuVucData && khuVucData.length > 0) {
      const cleanDistrict = st.khu_vuc.replace('Quận ', '').replace('Huyện ', '').replace('TP. ', '').trim();
      const found = khuVucData.find(k => k.ten_khu_vuc && k.ten_khu_vuc.includes(cleanDistrict));
      if (found) {
        matchedLST = Number(found.gia_tri_lst) || 34.5;
        matchedNDVI = Number(found.ndvi) || 0.35;
        matchedTVDI = Number(found.tvdi) || 0.55;
      }
    }

    if (st.id === 'TSH') matchedLST = Math.round((matchedLST + 1.2) * 10) / 10;
    if (st.id === 'CG') { matchedLST = Math.round((matchedLST - 2.8) * 10) / 10; matchedNDVI = 0.76; matchedTVDI = 0.28; }
    if (st.id === 'BT') matchedLST = Math.round((matchedLST + 1.8) * 10) / 10;
    if (st.id === 'TCV') { matchedLST = Math.round((matchedLST + 0.6) * 10) / 10; matchedNDVI = 0.22; }
    if (st.id === 'CC') { matchedLST = Math.round((matchedLST - 1.1) * 10) / 10; matchedNDVI = 0.58; }

    return {
      ...st,
      date: curDate || '2025-12-01',
      lst: matchedLST,
      ndvi: matchedNDVI,
      tvdi: matchedTVDI,
      rain,
      humidity
    };
  });
};

export default function App({ initialTab = 'gis', onHome, currentUser, setCurrentUser }) {
  const [activeTab, setActiveTab] = useState(initialTab); // 'gis' | 'training' | 'comparison' | 'datasets'
  const [selectedIndicator, setSelectedIndicator] = useState('LST'); // 'LST' | 'NDVI' | 'TVDI'
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [profileOpen, setProfileOpen] = useState(false);
  const [stats, setStats] = useState(null);
  const [khuVucList, setKhuVucList] = useState([]);
  const [timeline, setTimeline] = useState([]);
  const [selectedDateIdx, setSelectedDateIdx] = useState(0);
  const currentDateInfo = timeline[selectedDateIdx] || {};
  const [isPlaying, setIsPlaying] = useState(false);
  const [lstPoints, setLstPoints] = useState([]);
  const [khuVucLst, setKhuVucLst] = useState([]);
  const [forecastPoints, setForecastPoints] = useState([]);
  const [selectedPoint, setSelectedPoint] = useState(null);
  const [selectedDistrict, setSelectedDistrict] = useState(null);
  const [districtSearchText, setDistrictSearchText] = useState('');

  // Layers Toggles (Ưu tiên hiển thị bản đồ phân vùng LST 167 xã/phường sau sáp nhập)
  const [showObservation, setShowObservation] = useState(false);
  const [stationMode, setStationMode] = useState('KEY'); // 'KEY' = 10 trạm trọng điểm | 'ALL' = 168 điểm lưới Landsat
  const [stationDrawerOpen, setStationDrawerOpen] = useState(false);
  const [showForecast, setShowForecast] = useState(false);
  const [showDistricts, setShowDistricts] = useState(true);
  const [showWardBorders, setShowWardBorders] = useState(true); // Bật/tắt đường ranh giới phường/xã (khi tắt: lấy LST/NDVI TB toàn thành phố, map thấy hệt)
  const [showProvinces, setShowProvinces] = useState(false);
  const [geoProvinces, setGeoProvinces] = useState(null);
  const [geoDistricts, setGeoDistricts] = useState(null);

  // 3D Map, 167 Ward Panel, A4 Frame & Threshold Filter
  const [mapMode, setMapMode] = useState('2D'); // '2D' | '3D'
  const [extrusionScale, setExtrusionScale] = useState(1.0); // 1.0 | 1.5 | 2.0
  const [reset3dTrigger, setReset3dTrigger] = useState(0);
  const [wardListOpen, setWardListOpen] = useState(false);
  const [mapFrameOpen, setMapFrameOpen] = useState(false);
  const [thresholdFilter, setThresholdFilter] = useState({
    enabled: false,
    metric: 'LST',
    op: '>=',
    value: 35.0,
  });
  const [mouseCoords, setMouseCoords] = useState({ lat: 10.7760, lng: 106.7000 });

  // Future Forecast State (Dự báo tương lai đồng bộ Bản đồ + Biểu đồ + Thống kê)
  const [forecastTargetYear, setForecastTargetYear] = useState(2027);
  const [forecastModelName, setForecastModelName] = useState('GCN-LSTM');
  const [forecastGenerating, setForecastGenerating] = useState(false);
  const [forecastBanner, setForecastBanner] = useState(null);
  const [allTimeline, setAllTimeline] = useState([]);

  // Scenario Simulation State (Giả lập kịch bản biến đổi môi trường)
  const [simNdviPct, setSimNdviPct] = useState(20);
  const [simWaterPct, setSimWaterPct] = useState(10);
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState(null);

  // AI Training Form State
  const [modelsList, setModelsList] = useState([]);
  const [selectedModelId, setSelectedModelId] = useState(4); // GCN-LSTM default
  const [missingStrategy, setMissingStrategy] = useState('Noi_suy_tuyen_tinh');
  const [outlierStrategy, setOutlierStrategy] = useState('IQR');
  const [normMethod, setNormMethod] = useState('Min-Max');
  const [trainingLoading, setTrainingLoading] = useState(false);
  const [trainingResult, setTrainingResult] = useState(null);
  const [trainingError, setTrainingError] = useState('');

  // Benchmarks State
  const [benchmarkMetrics, setBenchmarkMetrics] = useState([]);

  // Tab Thống kê khu vực State (Ảnh 1, Ảnh 5)
  const [statsIndicator, setStatsIndicator] = useState('LST'); // LST | NDVI | TVDI
  const [statsMonth, setStatsMonth] = useState(''); // YYYY-MM
  const [statsSource, setStatsSource] = useState('GEE / AI dự báo');
  const [statsThreshold, setStatsThreshold] = useState(35.0);
  const [statsCondition, setStatsCondition] = useState('ALL'); // 'ALL' | 'GTE' | 'LTE'
  const [statsSearchText, setStatsSearchText] = useState('');
  const [statsData, setStatsData] = useState({ city_summary: null, items: [] });
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsSortCol, setStatsSortCol] = useState('tb'); // 'tb' | 'min' | 'max' | 'khu_vuc' | 'dien_tich_km2'
  const [statsSortAsc, setStatsSortAsc] = useState(false);
  const [hoveredBar, setHoveredBar] = useState(null);

  // Tab Chuỗi thời gian State (Chức năng 3: Xếp hạng phường/xã theo Ảnh 4)
  const [tsWardId, setTsWardId] = useState(''); // '' = Toàn TP.HCM
  const [tsMonth, setTsMonth] = useState(1); // 1 -> 12
  const [tsRankingOrder, setTsRankingOrder] = useState('DESC'); // 'DESC' = Nóng nhất | 'ASC' = Mát nhất
  const [tsData, setTsData] = useState(null);
  const [tsLoading, setTsLoading] = useState(false);
  const [tsHoverPoint, setTsHoverPoint] = useState(null);
  const [tsMonthlyHover, setTsMonthlyHover] = useState(null);

  // Tab Nạp dữ liệu & Tiền xử lý State
  const [datasetsList, setDatasetsList] = useState([]);
  const [tienXuLyList, setTienXuLyList] = useState([]);
  const [prepDistrict, setPrepDistrict] = useState('Quận 1');
  const [prepMissing, setPrepMissing] = useState('Noi_suy_tuyen_tinh');
  const [prepOutlier, setPrepOutlier] = useState('Nguong_hop_ly');
  const [prepThreshold, setPrepThreshold] = useState(60);
  const [prepSyncTime, setPrepSyncTime] = useState('Giu_nguyen');
  const [prepNorm, setPrepNorm] = useState('Z-score');
  const [prepTrainEndYear, setPrepTrainEndYear] = useState('2023');
  const [prepSaving, setPrepSaving] = useState(false);
  const [prepAlert, setPrepAlert] = useState(null);
  const [prepPointHover, setPrepPointHover] = useState(null);
  const [showDataGuide, setShowDataGuide] = useState(true);
  const [uploadingDataset, setUploadingDataset] = useState(false);
  const [quickLoadingResearch, setQuickLoadingResearch] = useState(false);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [pipelineReport, setPipelineReport] = useState(null);
  const [scienceTab, setScienceTab] = useState('cloud'); // 'cloud' | 'outlier' | 'norm'
  const [simTemp, setSimTemp] = useState(35.0);

  // Tính toán chuỗi tiền xử lý phản hồi tức thì theo khu vực và tham số
  const currentPrepData = useMemo(() => {
    return computePreprocessingSeries(
      prepDistrict,
      prepMissing,
      prepOutlier,
      prepThreshold,
      prepNorm,
      prepTrainEndYear
    );
  }, [prepDistrict, prepMissing, prepOutlier, prepThreshold, prepNorm, prepTrainEndYear]);

  // Phân quyền thực tế: Chỉ tài khoản đã đăng nhập có vai_tro === 'ADMIN' mới có quyền Admin
  const isAdmin = Boolean(currentUser && String(currentUser.vai_tro || '').trim().toUpperCase() === 'ADMIN');

  // Kiểm tra tính hợp lệ của auth_token với máy chủ khi tải trang để tránh trạng thái "Admin ảo" khi token hết hạn/thiếu
  useEffect(() => {
    const token = localStorage.getItem('auth_token');
    const validToken = token && token !== 'null' && token !== 'undefined';
    if (!validToken) {
      if (localStorage.getItem('auth_user')) {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
        if (setCurrentUser) setCurrentUser(null);
      }
      return;
    }

    fetch(`${API_BASE}/auth/me`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(async (r) => {
        if (!r.ok) {
          localStorage.removeItem('auth_token');
          localStorage.removeItem('auth_user');
          if (setCurrentUser) setCurrentUser(null);
          return;
        }
        const data = await r.json();
        if (data?.user) {
          localStorage.setItem('auth_user', JSON.stringify(data.user));
          if (setCurrentUser) setCurrentUser(data.user);
        }
      })
      .catch(() => { });
  }, []);

  // Người dùng thường không được phép truy cập vào mục nạp dữ liệu hay huấn luyện AI
  useEffect(() => {
    if (!isAdmin && (activeTab === 'datasets' || activeTab === 'training')) {
      setActiveTab('gis');
    }
  }, [isAdmin, activeTab]);

  const handleResetView = () => {
    setSelectedDistrict(null);
    setSelectedPoint(null);

    if (mapMode === '3D') {
      setReset3dTrigger(prev => prev + 1);
      return;
    }

    const map = mapInstanceRef.current;
    if (!map) return;

    // Đóng mọi tooltip phường/xã đang mở
    if (districtLayerRef.current) {
      districtLayerRef.current.eachLayer(l => {
        if (l.closeTooltip) l.closeTooltip();
      });
    }

    // Tính khung bao (bounds) toàn bộ TP.HCM sau sáp nhập (loại trừ Côn Đảo)
    let targetBounds = null;
    try {
      const layers = districtLayerRef.current?.getLayers?.() || [];
      const mainland = layers.filter(l => !l.feature?.properties?.name?.includes('Côn Đảo'));
      if (mainland.length > 0) {
        targetBounds = L.featureGroup(mainland).getBounds();
      } else if (geoDistricts?.features?.length > 0) {
        const mainlandGeo = geoDistricts.features.filter(f => !f.properties?.name?.includes('Côn Đảo'));
        if (mainlandGeo.length > 0) {
          targetBounds = L.geoJSON({ type: 'FeatureCollection', features: mainlandGeo }).getBounds();
        }
      }
    } catch (e) {
      console.error(e);
    }

    if (!targetBounds || !targetBounds.isValid()) {
      targetBounds = L.latLngBounds([10.35, 106.35], [11.50, 107.60]);
    }

    const w = map.getSize()?.x || window.innerWidth;
    const padLeft = Math.min(340, Math.round(w * 0.25));
    const padRight = Math.min(390, Math.round(w * 0.28));
    map.invalidateSize();
    map.flyToBounds(targetBounds, {
      paddingTopLeft: [padLeft, 40],
      paddingBottomRight: [padRight, 80],
      maxZoom: 12,
      duration: 0.7
    });
  };

  const handleFlyToStation = (st) => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([st.lat, st.lng], 13.5, { duration: 1.0 });
    }
    setSelectedDistrict(null);
    setSelectedPoint({
      type: `Trạm Quan Trắc Viễn Thám (${st.ma})`,
      name: st.ten,
      code: st.ma,
      date: st.date,
      lst: st.lst,
      ndvi: st.ndvi,
      tvdi: st.tvdi,
      rain: st.rain,
      humidity: st.humidity,
      sensor: st.cam_bien,
      note: st.dac_diem,
      lat: st.lat,
      lng: st.lng
    });
  };

  const getAuthHeaders = () => {
    const token = localStorage.getItem('auth_token');
    if (!token || token === 'null' || token === 'undefined') return {};
    return { 'Authorization': `Bearer ${token}` };
  };

  const handleAuthExpired = (msg) => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    if (setCurrentUser) setCurrentUser(null);
    setAuthMode('login');
    setAuthOpen(true);
    return msg || 'Phiên đăng nhập Quản trị viên (ADMIN) đã hết hạn. Vui lòng đăng nhập lại.';
  };

  const loadDatasets = () => {
    fetch(`${API_BASE}/datasets`)
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setDatasetsList(d); })
      .catch(console.error);
  };

  const loadTienXuLy = () => {
    fetch(`${API_BASE}/tien-xu-ly`)
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setTienXuLyList(d); })
      .catch(console.error);
  };

  // Map Reference
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const districtLayerRef = useRef(null);
  const districtLayersMapRef = useRef({});
  const provinceLayerRef = useRef(null);
  const timerRef = useRef(null);

  // Load real administrative boundaries (static GeoJSON in /public/geo)
  useEffect(() => {
    // 167 phường/xã/đặc khu (sau sáp nhập, đã loại Côn Đảo) lấy trực tiếp từ bảng khu_vuc của PostGIS
    fetch(`${API_BASE}/khu-vuc?cha=HCM&geometry=true`)
      .then(r => r.json())
      .then(rows => setGeoDistricts({
        type: 'FeatureCollection',
        features: rows.filter(k => k.geojson && !k.ten_khu_vuc?.includes('Côn Đảo')).map(k => ({
          type: 'Feature',
          geometry: k.geojson,
          properties: {
            id: k.id,
            name: k.ten_khu_vuc,
            ma: k.ma_khu_vuc,
            loai: k.loai_khu_vuc,
            dien_tich_km2: k.dien_tich_km2
          }
        }))
      }))
      .catch(() => { });

    // Tải ranh giới Toàn TP.HCM và các tỉnh lân cận (phục vụ chức năng xóa ranh giới phường và xem toàn cảnh)
    fetch('/geo/provinces.geojson')
      .then(r => r.json())
      .then(data => setGeoProvinces(data))
      .catch(console.error);
  }, []);

  // Fetch initial system data
  useEffect(() => {
    fetch(`${API_BASE}/overview-stats`)
      .then(r => r.json())
      .then(d => setStats(d))
      .catch(console.error);

    fetch(`${API_BASE}/khu-vuc`)
      .then(r => r.json())
      .then(d => setKhuVucList(d.filter(k => k.ten_khu_vuc && !k.ten_khu_vuc.includes('Côn Đảo'))))
      .catch(console.error);

    fetch(`${API_BASE}/lst-data/timeline?include_forecast=true`)
      .then(r => r.json())
      .then(d => {
        if (Array.isArray(d)) {
          setAllTimeline(d);
          const obsOnly = d.filter(item => !item.is_forecast);
          const activeList = showForecast ? d : (obsOnly.length > 0 ? obsOnly : d);
          setTimeline(activeList);
          if (activeList.length > 0) {
            setSelectedDateIdx(activeList.length - 1);
          }
        }
      })
      .catch(console.error);

    fetch(`${API_BASE}/models`)
      .then(r => r.json())
      .then(d => setModelsList(d))
      .catch(console.error);

    fetch(`${API_BASE}/metrics/comparison`)
      .then(r => r.json())
      .then(d => setBenchmarkMetrics(d))
      .catch(console.error);

    fetch(`${API_BASE}/forecast`)
      .then(r => r.json())
      .then(d => setForecastPoints(d))
      .catch(console.error);

    loadDatasets();
    loadTienXuLy();
  }, []);

  // Fetch LST data for all 168 wards & point stations when date changes
  useEffect(() => {
    if (!timeline || timeline.length === 0) return;
    const curDate = timeline[selectedDateIdx]?.thoi_gian;
    if (!curDate) return;

    // 1. Phủ kín nhiệt độ cho toàn bộ 167 xã/phường sau sáp nhập (gồm cả dữ liệu dự báo tương lai nếu là tháng tương lai)
    fetch(`${API_BASE}/khu-vuc-lst?thoi_gian=${curDate}&include_forecast=true`)
      .then(r => r.json())
      .then(data => setKhuVucLst(Array.isArray(data) ? data.filter(k => k.ten_khu_vuc && !k.ten_khu_vuc.includes('Côn Đảo')) : []))
      .catch(console.error);

    // 2. Điểm trạm đo quan trắc viễn thám
    fetch(`${API_BASE}/lst-data?thoi_gian=${curDate}`)
      .then(r => r.json())
      .then(pts => setLstPoints(pts))
      .catch(console.error);
  }, [selectedDateIdx, timeline]);

  // Đồng bộ timeline khi bật/tắt checkbox Dự báo Tương lai
  useEffect(() => {
    if (!allTimeline || allTimeline.length === 0) return;
    const obsOnly = allTimeline.filter(item => !item.is_forecast);
    const nextList = showForecast ? allTimeline : (obsOnly.length > 0 ? obsOnly : allTimeline);
    setTimeline(nextList);
    setSelectedDateIdx(prev => {
      const curDate = timeline[prev]?.thoi_gian;
      if (showForecast) {
        const firstFc = nextList.findIndex(x => x.is_forecast);
        if (firstFc >= 0 && (!curDate || !nextList[prev]?.is_forecast)) {
          return firstFc;
        }
      }
      if (curDate) {
        const sameIdx = nextList.findIndex(x => x.thoi_gian === curDate);
        if (sameIdx >= 0) return sameIdx;
      }
      return Math.max(0, nextList.length - 1);
    });
  }, [showForecast, allTimeline]);

  const loadStatsData = (monthOverride) => {
    setStatsLoading(true);
    const m = monthOverride || statsMonth || (timeline[selectedDateIdx]?.thoi_gian?.substring(0, 7)) || '2025-12';
    const params = new URLSearchParams({
      chi_so: statsIndicator,
      thoi_gian: m,
      nguon: statsSource
    });
    if (statsCondition && statsCondition !== 'ALL') {
      params.append('dieu_kien', statsCondition);
      params.append('nguong_tren', statsThreshold);
    }

    fetch(`${API_BASE}/thong-ke-khu-vuc?${params.toString()}`)
      .then(r => r.json())
      .then(d => {
        setStatsData(d || { city_summary: null, items: [] });
      })
      .catch(err => {
        console.error('Lỗi lấy thống kê khu vực:', err);
      })
      .finally(() => {
        setStatsLoading(false);
      });
  };

  const loadTimeseriesData = (yearOverride) => {
    setTsLoading(true);
    const params = new URLSearchParams({
      thang: tsMonth,
      order: tsRankingOrder,
      nam_ket_thuc: String(Math.max(2030, Number(yearOverride || forecastTargetYear || 2027)))
    });
    if (tsWardId) {
      params.append('kv_id', tsWardId);
    }

    fetch(`${API_BASE}/timeseries-analysis?${params.toString()}`)
      .then(r => r.json())
      .then(d => {
        setTsData(d);
      })
      .catch(err => {
        console.error('Lỗi lấy chuỗi thời gian:', err);
      })
      .finally(() => {
        setTsLoading(false);
      });
  };

  // Chạy mô hình AI dự báo tương lai đến targetYear (2026..2030) và cập nhật Bản đồ + Biểu đồ + Thống kê
  const handleRunFutureForecast = async (yearOverride, modelOverride, options = {}) => {
    const targetYr = Number(yearOverride || forecastTargetYear || 2027);
    const modelNm = modelOverride || forecastModelName || 'GCN-LSTM';
    setForecastGenerating(true);
    setForecastBanner(null);

    try {
      const res = await fetch(`${API_BASE}/forecast/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ma_dataset: 1,
          model_name: modelNm,
          target_year: targetYr
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Lỗi khi tạo dự báo tương lai');

      setForecastBanner({
        type: 'success',
        msg: data.message,
        model: data.model,
        targetYear: data.target_year,
        yearlySummary: data.yearly_summary
      });

      // 1. Nạp lại danh sách điểm dự báo và timeline (bao gồm các tháng tương lai)
      const [fcList, tlList] = await Promise.all([
        fetch(`${API_BASE}/forecast`).then(r => r.json()).catch(() => []),
        fetch(`${API_BASE}/lst-data/timeline?include_forecast=true`).then(r => r.json()).catch(() => [])
      ]);

      if (Array.isArray(fcList)) setForecastPoints(fcList);
      if (Array.isArray(tlList) && tlList.length > 0) {
        setAllTimeline(tlList);
        setShowForecast(true);
        setTimeline(tlList);
        const targetFirstMonth = `${targetYr}-01-01`;
        const jumpIdx = tlList.findIndex(x => x.thoi_gian >= targetFirstMonth);
        const firstFcIdx = tlList.findIndex(x => x.is_forecast);
        if (options.jumpToFirstForecast && firstFcIdx >= 0) {
          setSelectedDateIdx(firstFcIdx);
        } else if (jumpIdx >= 0) {
          setSelectedDateIdx(jumpIdx);
        } else if (firstFcIdx >= 0) {
          setSelectedDateIdx(firstFcIdx);
        }
      }

      // 2. Nếu đang có kịch bản giả lập (SIMULATION), đồng bộ lại theo dải năm dự báo mới
      const hasSim = Boolean(simResult) || Boolean(tsData?.monthly_series?.some(s => s.lst_scenario !== null));
      if (hasSim) {
        try {
          const simRes = await fetch(`${API_BASE}/scenario/simulate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ndvi_change_pct: Number(simNdviPct),
              water_change_pct: Number(simWaterPct),
              scenario_name: `Phủ xanh +${simNdviPct}% NDVI, +${simWaterPct}% mặt nước`,
              save_to_db: true,
              reset: false,
              kv_id: tsWardId ? Number(tsWardId) : null
            })
          });
          if (simRes.ok) {
            const simData = await simRes.json();
            setSimResult(simData);
          }
        } catch (e) { }
      }

      // 3. Cập nhật dữ liệu Biểu đồ Chuỗi thời gian
      loadTimeseriesData(targetYr);

      // 3. Cập nhật dữ liệu Thống kê khu vực (chuyển sang tháng tương lai nếu đang ở tab Thống kê hoặc theo tùy chọn)
      const futureStatsYm = `${targetYr}-${String(tsMonth || 1).padStart(2, '0')}`;
      if (options.switchStatsToForecast || activeTab === 'statistics') {
        setStatsMonth(futureStatsYm);
        loadStatsData(futureStatsYm);
      } else {
        loadStatsData();
      }

      // 4. Cập nhật biểu đồ năm của phường đang chọn trên bản đồ (nếu có)
      if (selectedDistrict?.id) {
        fetch(`${API_BASE}/khu-vuc/${selectedDistrict.id}/yearly-lst`)
          .then(r => r.json())
          .then(yd => setSelectedDistrict(prev => prev && prev.id === selectedDistrict.id ? { ...prev, yearlyData: yd } : prev))
          .catch(() => { });
      }
    } catch (err) {
      setForecastBanner({ type: 'error', msg: err.message });
    } finally {
      setForecastGenerating(false);
    }
  };

  // Fetch dữ liệu Thống kê khu vực (Tab: statistics)
  useEffect(() => {
    if (activeTab !== 'statistics') return;
    loadStatsData();
  }, [activeTab, statsIndicator, statsMonth, statsSource, statsThreshold, statsCondition, selectedDateIdx, timeline]);

  // Fetch dữ liệu Chuỗi thời gian (Tab: timeseries)
  useEffect(() => {
    if (activeTab !== 'timeseries') return;
    loadTimeseriesData();
  }, [activeTab, tsWardId, tsMonth, tsRankingOrder]);

  // Handle Play/Pause Timeline Slider
  useEffect(() => {
    if (isPlaying) {
      timerRef.current = setInterval(() => {
        setSelectedDateIdx(prev => {
          if (prev >= timeline.length - 1) return 0;
          return prev + 1;
        });
      }, 1400);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPlaying, timeline.length]);

  // Initialize Leaflet Map
  useEffect(() => {
    if (activeTab !== 'gis') return;
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [10.776, 106.700],
        zoom: 11,
        zoomControl: false,
        attributionControl: false
      });

      // Nền bản đồ OpenStreetMap
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors'
      }).addTo(map);

      // Custom Zoom Control top right
      L.control.zoom({ position: 'topright' }).addTo(map);

      map.createPane('provincePane').style.zIndex = 350;
      map.createPane('districtPane').style.zIndex = 360;
      provinceLayerRef.current = L.layerGroup().addTo(map);
      districtLayerRef.current = L.layerGroup().addTo(map);
      markersLayerRef.current = L.layerGroup().addTo(map);
      // Bắt sự kiện di chuột cập nhật toạ độ địa lý thời gian thực
      map.on('mousemove', (e) => {
        setMouseCoords({
          lat: e.latlng.lat,
          lng: e.latlng.lng,
        });
      });

      mapInstanceRef.current = map;
    }
  }, [activeTab]);

  // Khắc phục triệt để lỗi chuyển tab sang tab khác rồi quay lại không load lại map
  useEffect(() => {
    if (activeTab === 'gis' && mapMode === '2D' && mapInstanceRef.current) {
      setTimeout(() => {
        mapInstanceRef.current?.invalidateSize();
      }, 120);
    }
  }, [activeTab, mapMode]);

  // Provinces (real boundaries) around TP.HCM
  useEffect(() => {
    if (!mapInstanceRef.current || !provinceLayerRef.current) return;
    provinceLayerRef.current.clearLayers();
    if (!showProvinces || !geoProvinces) return;

    const layer = L.geoJSON(geoProvinces, {
      pane: 'provincePane',
      style: f => f.properties.is_hcm
        ? { color: '#f97316', weight: 2.5, opacity: 0.95, fillColor: '#f97316', fillOpacity: 0.05 }
        : { color: '#64748b', weight: 1.5, opacity: 0.9, fillColor: '#475569', fillOpacity: 0.12 },
      onEachFeature: (f, lyr) => {
        lyr.bindTooltip(`<b>${f.properties.name}</b>`, { className: 'glass-panel', sticky: true });
        lyr.on('click', () => setSelectedDistrict({
          ten_khu_vuc: f.properties.name,
          loai_khu_vuc: f.properties.is_hcm ? 'Thành phố trực thuộc TW' : 'Tỉnh lân cận',
          mo_ta: f.properties.is_hcm
            ? 'Ranh giới hành chính TP.HCM (geoBoundaries).'
            : 'Tỉnh giáp ranh vùng TP.HCM, hiển thị để đối chiếu không gian.'
        }));
      }
    });
    provinceLayerRef.current.addLayer(layer);
  }, [geoProvinces, showProvinces, activeTab]);

  // Districts of TP.HCM (167 đơn vị hành chính sau sáp nhập - Khi tắt ranh giới: lấy LST/NDVI/TVDI trung bình toàn thành phố, bản đồ đồng nhất)
  useEffect(() => {
    if (!mapInstanceRef.current || !districtLayerRef.current) return;
    districtLayerRef.current.clearLayers();
    if (!showDistricts || !geoDistricts) return;

    // Các chỉ số trung bình của Toàn TP.HCM tại mốc thời gian đang chọn
    const avgLst = currentDateInfo?.avg_lst != null ? Number(currentDateInfo.avg_lst) : 35.49;
    const avgNdvi = currentDateInfo?.avg_ndvi != null ? Number(currentDateInfo.avg_ndvi) : 0.586;
    const avgTvdi = 0.55;
    const maxLst = currentDateInfo?.max_lst != null ? Number(currentDateInfo.max_lst) : 41.7;
    const minLst = currentDateInfo?.min_lst != null ? Number(currentDateInfo.min_lst) : 23.08;
    const thoiGian = currentDateInfo?.thoi_gian || 'Hiện tại';

    // Màu trung bình toàn thành phố
    let cityFillColor = '#38bdf8';
    if (selectedIndicator === 'LST') {
      cityFillColor = getLSTColor(avgLst);
    } else if (selectedIndicator === 'NDVI') {
      cityFillColor = getNDVIColor(avgNdvi);
    } else if (selectedIndicator === 'TVDI') {
      cityFillColor = getTVDIColor(avgTvdi);
    }

    // Tạo bản đồ tra cứu LST theo ma_khu_vuc từ 167 xã/phường
    const lstByKhuVuc = {};
    khuVucLst.forEach(p => {
      if (p.id) {
        lstByKhuVuc[p.id] = p;
      }
    });

    const layer = L.geoJSON(geoDistricts, {
      pane: 'districtPane',
      style: (f) => {
        // KHI TẮT RANH GIỚI PHƯỜNG/XÃ: Toàn bộ bản đồ hiển thị màu trung bình của toàn thành phố, không viền ("map thấy hệt")
        if (!showWardBorders) {
          return {
            stroke: false,
            weight: 0,
            opacity: 0,
            fillColor: cityFillColor,
            fillOpacity: 0.85
          };
        }

        const p = f.properties;
        const info = lstByKhuVuc[p.id];
        let fillColor = '#38bdf8';
        if (info) {
          if (selectedIndicator === 'LST') {
            fillColor = getLSTColor(Number(info.gia_tri_lst));
          } else if (selectedIndicator === 'NDVI') {
            fillColor = getNDVIColor(Number(info.ndvi));
          } else if (selectedIndicator === 'TVDI') {
            fillColor = getTVDIColor(Number(info.tvdi));
          }
        }
        // Kiểm tra điều kiện lọc ngưỡng
        let isMatch = true;
        if (thresholdFilter && thresholdFilter.enabled) {
          const tVal = Number(thresholdFilter.value);
          const metricVal = thresholdFilter.metric === 'NDVI' ? Number(info?.ndvi || 0) : thresholdFilter.metric === 'TVDI' ? Number(info?.tvdi || 0) : Number(info?.gia_tri_lst || 0);
          if (thresholdFilter.op === '>') isMatch = metricVal > tVal;
          else if (thresholdFilter.op === '>=') isMatch = metricVal >= tVal;
          else if (thresholdFilter.op === '<') isMatch = metricVal < tVal;
          else if (thresholdFilter.op === '<=') isMatch = metricVal <= tVal;
        }

        const strokeColor = isMatch
          ? (selectedIndicator === 'NDVI' ? '#065f46' : selectedIndicator === 'TVDI' ? '#b45309' : '#0369a1')
          : '#94a3b8';

        return {
          stroke: true,
          color: strokeColor,
          weight: isMatch ? 1.1 : 0.4,
          opacity: isMatch ? 0.85 : 0.2,
          fillColor: isMatch ? fillColor : '#e2e8f0',
          fillOpacity: isMatch ? (info ? 0.72 : 0.20) : 0.1
        };
      },
      onEachFeature: (f, lyr) => {
        const p = f.properties;
        const info = lstByKhuVuc[p.id];
        const loaiTxt = { PHUONG: 'Phường', XA: 'Xã', DAC_KHU: 'Đặc khu', PHUONG_XA: 'Phường/Xã' }[p.loai] || p.loai;

        // KHI TẮT RANH GIỚI PHƯỜNG: Tooltip và Click hiển thị thông số Toàn TP.HCM
        if (!showWardBorders) {
          let valText = '';
          if (selectedIndicator === 'LST') {
            valText = `Nhiệt độ LST TB: <b style="color: #ea580c; font-size: 14px;">${avgLst.toFixed(1)} °C</b><br/>
                       <span style="font-size: 11.5px; color: #475569;">(Cực đại: ${Number(maxLst).toFixed(1)} °C | Tối thiểu: ${Number(minLst).toFixed(1)} °C)</span>`;
          } else if (selectedIndicator === 'NDVI') {
            valText = `Chỉ số NDVI TB: <b style="color: #059669; font-size: 14px;">${avgNdvi.toFixed(3)}</b>`;
          } else {
            valText = `Chỉ số TVDI TB: <b style="color: #d97706; font-size: 14px;">0.550</b>`;
          }

          lyr.bindTooltip(
            `<div style="font-size: 13px; line-height: 1.5; padding: 4px; color: #000000; background: #ffffff;">
              <b style="color: #0284c7; font-size: 14px;">Thành phố Hồ Chí Minh</b> <span style="color: #475569;">(Toàn thành phố)</span><br/>
              <div style="margin-top: 4px;">${valText}</div>
              <div style="margin-top: 4px; font-size: 12px; color: #0284c7;">🌿 Chỉ số thực vật NDVI TB: <b>${avgNdvi.toFixed(3)}</b></div>
              <div style="margin-top: 3px; font-size: 11px; color: #64748b;">📅 Thời điểm: ${thoiGian}</div>
            </div>`,
            { className: 'glass-panel', sticky: true }
          );

          lyr.on('mouseover', () => lyr.setStyle({ fillOpacity: 0.95 }));
          lyr.on('mouseout', () => lyr.setStyle({ fillOpacity: 0.85 }));

          lyr.on('click', () => {
            setSelectedDistrict({
              id: 1,
              ten_khu_vuc: 'Toàn TP. Hồ Chí Minh',
              loai_khu_vuc: 'Thành phố trực thuộc TW',
              dien_tich_km2: 2095,
              current_lst: avgLst.toFixed(1),
              current_ndvi: avgNdvi.toFixed(3),
              current_tvdi: 0.55,
              max_lst: Number(maxLst).toFixed(1),
              min_lst: Number(minLst).toFixed(1),
              thoi_gian: thoiGian,
              yearlyData: []
            });

            fetch(`${API_BASE}/khu-vuc/1/yearly-lst`)
              .then(r => r.json())
              .then(data => {
                setSelectedDistrict(prev => prev && prev.id === 1 ? { ...prev, yearlyData: data } : prev);
              })
              .catch(console.error);
          });
          return;
        }

        // KHI BẬT RANH GIỚI PHƯỜNG: Tooltip & Click theo từng phường/xã cụ thể
        let valText = '';
        if (selectedIndicator === 'LST') {
          valText = `Nhiệt độ LST: <b style="color: #ea580c;">${info ? Number(info.gia_tri_lst).toFixed(1) + ' °C' : 'Chưa có'}</b>`;
        } else if (selectedIndicator === 'NDVI') {
          valText = `Chỉ số thực vật NDVI: <b style="color: #059669;">${info ? Number(info.ndvi).toFixed(3) : 'Chưa có'}</b>`;
        } else if (selectedIndicator === 'TVDI') {
          valText = `Chỉ số khô hạn TVDI: <b style="color: #d97706;">${info ? Number(info.tvdi).toFixed(3) : 'Chưa có'}</b>`;
        }

        lyr.bindTooltip(
          `<div style="font-size: 13px; line-height: 1.4; color: #000000; background: #ffffff;">
            <b style="color: #0891b2;">${p.name}</b> (${loaiTxt})<br/>
            <span>${valText}</span>
          </div>`,
          { className: 'glass-panel', sticky: true }
        );

        lyr.on('mouseover', () => lyr.setStyle({ fillOpacity: 0.88, stroke: true, weight: 2.2, color: '#f59e0b' }));
        lyr.on('mouseout', () => {
          let fillColor = '#38bdf8';
          if (info) {
            if (selectedIndicator === 'LST') fillColor = getLSTColor(Number(info.gia_tri_lst));
            else if (selectedIndicator === 'NDVI') fillColor = getNDVIColor(Number(info.ndvi));
            else if (selectedIndicator === 'TVDI') fillColor = getTVDIColor(Number(info.tvdi));
          }
          const defaultStroke = selectedIndicator === 'NDVI' ? '#065f46' : selectedIndicator === 'TVDI' ? '#b45309' : '#0369a1';
          lyr.setStyle({
            stroke: true,
            fillOpacity: info ? 0.68 : 0.20,
            weight: 0.9,
            color: defaultStroke,
            fillColor: fillColor
          });
        });

        // Lưu tham chiếu layer theo id để điều hướng từ Dropdown/Search
        districtLayersMapRef.current[p.id] = lyr;

        lyr.on('click', () => {
          setSelectedDistrict({
            id: p.id,
            ten_khu_vuc: p.name,
            loai_khu_vuc: loaiTxt,
            dien_tich_km2: p.dien_tich_km2,
            current_lst: info ? Number(info.gia_tri_lst).toFixed(1) : null,
            current_ndvi: info ? info.ndvi : null,
            current_tvdi: info ? info.tvdi : null,
            yearlyData: []
          });

          // Tải dữ liệu LST từng năm (2021 -> 2026) cho phường/xã này
          fetch(`${API_BASE}/khu-vuc/${p.id}/yearly-lst`)
            .then(r => r.json())
            .then(data => {
              setSelectedDistrict(prev => prev && prev.id === p.id ? { ...prev, yearlyData: data } : prev);
            })
            .catch(console.error);
        });
      }
    });
    districtLayerRef.current.addLayer(layer);

    // Tự động căn chỉnh bản đồ vừa vặn với vùng đô thị TP.HCM sau sáp nhập (bỏ qua huyện Côn Đảo ở xa ngoài biển để không bị kéo xa)
    if (!mapInstanceRef.current._hasFitBounds && layer.getLayers().length > 0) {
      const mainlandLayers = layer.getLayers().filter(l => l.feature?.properties?.name !== 'Côn Đảo');
      if (mainlandLayers.length > 0) {
        const group = L.featureGroup(mainlandLayers);
        mapInstanceRef.current.fitBounds(group.getBounds(), {
          paddingTopLeft: [340, 40], // chừa khoảng trống cho panel bên trái
          paddingBottomRight: [390, 80], // chừa khoảng trống cho panel bên phải và timeline dưới
          maxZoom: 12
        });
        mapInstanceRef.current._hasFitBounds = true;
      }
    }
  }, [geoDistricts, khuVucLst, selectedIndicator, showDistricts, showWardBorders, activeTab, thresholdFilter, currentDateInfo]);

  // Hàm chọn Phường/Xã từ Select/Search: zoom tới ranh giới và mở popup chi tiết
  const handleSelectWard = (wardId) => {
    if (!wardId) {
      setSelectedDistrict(null);
      return;
    }
    const targetId = Number(wardId);
    const wardFeature = geoDistricts?.features?.find(f => f.properties.id === targetId);
    const wardKhuVuc = khuVucList.find(k => k.id === targetId);
    const info = khuVucLst.find(k => k.id === targetId);

    const name = wardFeature?.properties?.name || wardKhuVuc?.ten_khu_vuc || `Khu vực #${targetId}`;
    const loai = wardFeature?.properties?.loai || wardKhuVuc?.loai_khu_vuc || 'PHUONG_XA';
    const loaiTxt = { PHUONG: 'Phường', XA: 'Xã', DAC_KHU: 'Đặc khu', PHUONG_XA: 'Phường/Xã' }[loai] || loai;
    const dienTich = wardFeature?.properties?.dien_tich_km2 || wardKhuVuc?.dien_tich_km2;

    setSelectedDistrict({
      id: targetId,
      ten_khu_vuc: name,
      loai_khu_vuc: loaiTxt,
      dien_tich_km2: dienTich,
      current_lst: info ? Number(info.gia_tri_lst).toFixed(1) : null,
      current_ndvi: info ? info.ndvi : null,
      current_tvdi: info ? info.tvdi : null,
      yearlyData: []
    });

    // Zoom và mở tooltip trên bản đồ nếu layer tồn tại
    const targetLayer = districtLayersMapRef.current[targetId];
    if (targetLayer && mapInstanceRef.current) {
      try {
        const bounds = targetLayer.getBounds();
        mapInstanceRef.current.flyToBounds(bounds, {
          paddingTopLeft: [320, 50],
          paddingBottomRight: [360, 80],
          maxZoom: 14,
          duration: 1.2
        });
        targetLayer.fire('mouseover');
        setTimeout(() => targetLayer.openTooltip(), 600);
      } catch (e) {
        console.error(e);
      }
    }

    // Tải dữ liệu LST theo năm (2021-2026)
    fetch(`${API_BASE}/khu-vuc/${targetId}/yearly-lst`)
      .then(r => r.json())
      .then(data => {
        setSelectedDistrict(prev => prev && prev.id === targetId ? { ...prev, yearlyData: data } : prev);
      })
      .catch(console.error);
  };

  // Update Observation & Forecast Markers on Map
  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current) return;
    markersLayerRef.current.clearLayers();

    // 1. Observations (Đã tắt điểm quan trắc theo yêu cầu)
    if (false) {
      const activeStations = stationMode === 'KEY'
        ? getStationsWithLST(TRAM_VIEN_THAM_HCM, khuVucLst, lstPoints, timeline[selectedDateIdx]?.thoi_gian)
        : lstPoints.map((p, idx) => ({
          id: `LST-GRID-${idx + 1}`,
          ten: `Điểm Lưới Landsat #${idx + 1}`,
          ma: `GRID-${p.ma_lst || idx + 1}`,
          khu_vuc: 'Toạ độ Lưới Landsat',
          lat: p.vi_do,
          lng: p.kinh_do,
          loai: 'Điểm Lưới Chu kỳ 16 ngày',
          cam_bien: 'Landsat 8/9 Band 10 TIRS',
          do_cao: 'Vệ tinh 705 km',
          do_chinh_xac: 'Pixel 30m x 30m',
          dac_diem: 'Quan trắc chuỗi thời gian GEE Landsat 8/9',
          date: p.thoi_gian,
          lst: Math.round(p.gia_tri_lst * 10) / 10,
          ndvi: p.ndvi !== null && p.ndvi !== undefined ? Math.round(p.ndvi * 1000) / 1000 : 0.35,
          tvdi: 0.55,
          rain: p.luong_mua,
          humidity: p.do_am_dat
        }));

      activeStations.forEach(st => {
        const color = getLSTColor(st.lst);
        const isKey = stationMode === 'KEY';

        const html = `
          <div class="station-radar-marker" style="${isKey ? '' : 'transform: scale(0.72);'}">
            <div class="station-radar-pulse" style="background: ${color};"></div>
            <div class="station-radar-pill" style="background: rgba(15, 23, 42, 0.88); border-color: ${color}; box-shadow: 0 0 10px ${color};">
              <span style="font-size: 11px;">📡</span>
              <span style="color: ${color}; font-weight: 800;">${st.lst}°C</span>
              ${isKey ? `<span style="font-size: 9.5px; opacity: 0.85; margin-left: 2px;">${st.id}</span>` : ''}
            </div>
          </div>
        `;

        const icon = L.divIcon({
          className: 'station-radar-icon',
          html: html,
          iconSize: isKey ? [90, 32] : [60, 26],
          iconAnchor: isKey ? [45, 16] : [30, 13]
        });

        const marker = L.marker([st.lat, st.lng], { icon, zIndexOffset: isKey ? 1000 : 500 });

        // Tooltip khi hover
        marker.bindTooltip(`
          <div style="font-family: system-ui; font-size: 11.5px; line-height: 1.45; color: #f8fafc; padding: 2px 4px;">
            <div style="display: flex; align-items: center; gap: 5px; font-weight: 700; color: #38bdf8;">
              <span>📡</span> ${st.ten}
            </div>
            <div style="font-size: 10.5px; color: #94a3b8;">Mã: ${st.ma} · ${st.khu_vuc}</div>
            <div style="margin-top: 4px; display: flex; gap: 8px; font-weight: 600;">
              <span>LST: <b style="color: ${color}">${st.lst} °C</b></span>
              <span>NDVI: <b style="color: #10b981">${st.ndvi}</b></span>
            </div>
            <div style="font-size: 10px; color: #cbd5e1; margin-top: 3px;">${st.cam_bien}</div>
          </div>
        `, { className: 'glass-panel', sticky: true, opacity: 0.96 });

        // Popup đầy đủ khi click
        const popupContent = `
          <div class="station-popup-card">
            <div class="station-popup-header">
              <span style="font-size: 20px;">📡</span>
              <div>
                <h4 class="station-popup-name">${st.ten}</h4>
                <span style="font-size: 11px; color: #94a3b8;">${st.ma} · ${st.loai}</span>
              </div>
            </div>
            <div class="station-popup-grid">
              <div class="station-popup-cell">
                <span class="station-popup-cell-label">Nhiệt độ LST</span>
                <span class="station-popup-cell-val" style="color: ${color};">${st.lst} °C</span>
              </div>
              <div class="station-popup-cell">
                <span class="station-popup-cell-label">Chỉ số thực vật NDVI</span>
                <span class="station-popup-cell-val" style="color: #10b981;">${st.ndvi}</span>
              </div>
              <div class="station-popup-cell">
                <span class="station-popup-cell-label">Khô hạn TVDI</span>
                <span class="station-popup-cell-val" style="color: #f59e0b;">${st.tvdi}</span>
              </div>
              <div class="station-popup-cell">
                <span class="station-popup-cell-label">Độ ẩm đất</span>
                <span class="station-popup-cell-val" style="color: #06b6d4;">${st.humidity || 68}%</span>
              </div>
            </div>
            <div style="font-size: 11px; color: #cbd5e1; margin-bottom: 6px;">
              • <b>Cảm biến:</b> ${st.cam_bien}<br/>
              • <b>Độ cao & Vị trí:</b> ${st.do_cao} · (${st.lat.toFixed(4)}°N, ${st.lng.toFixed(4)}°E)<br/>
              • <b>Đặc điểm:</b> ${st.dac_diem}
            </div>
            <div style="display: flex; justify-content: flex-end; margin-top: 8px;">
              <span style="font-size: 10.5px; color: #38bdf8; font-style: italic;">Đã đồng bộ quan trắc ${st.date}</span>
            </div>
          </div>
        `;

        marker.bindPopup(popupContent, {
          className: 'station-popup',
          maxWidth: 320,
          closeButton: true
        });

        // Bắt sự kiện click
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setSelectedDistrict(null);
          setSelectedPoint({
            type: `Trạm Quan Trắc Viễn Thám (${st.ma})`,
            name: st.ten,
            code: st.ma,
            date: st.date,
            lst: st.lst,
            ndvi: st.ndvi,
            tvdi: st.tvdi,
            rain: st.rain,
            humidity: st.humidity,
            sensor: st.cam_bien,
            note: st.dac_diem,
            lat: st.lat,
            lng: st.lng
          });
        });

        markersLayerRef.current.addLayer(marker);
      });
    }

    // 2. AI Forecasts (hiển thị điểm dự báo theo tháng đang chọn hoặc 12 điểm đại diện)
    if (showForecast && forecastPoints.length > 0) {
      const targetDate = timeline[selectedDateIdx]?.thoi_gian;
      const matched = targetDate ? forecastPoints.filter(fp => fp.thoi_gian_du_bao === targetDate) : [];
      const sourcePts = matched.length > 0 ? matched : forecastPoints;
      const step = Math.max(1, Math.floor(sourcePts.length / 16));
      const pts = sourcePts.filter((_, i) => i % step === 0).slice(0, 16);
      pts.forEach(fp => {
        const color = getLSTColor(fp.gia_tri_lst_du_bao);
        const icon = L.divIcon({
          className: 'forecast-heat-pin',
          html: `<div class="heat-point-marker" style="background:${color}; width:24px; height:24px; border:2px dashed #ffffff; box-shadow:0 0 10px ${color}">✦${Math.round(fp.gia_tri_lst_du_bao)}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12]
        });

        const marker = L.marker([fp.vi_do, fp.kinh_do], { icon });
        marker.on('click', () => {
          setSelectedPoint({
            type: `Dự báo (${fp.ten_model || 'GCN-LSTM'})`,
            name: fp.ten_khu_vuc,
            date: fp.thoi_gian_du_bao,
            lst: fp.gia_tri_lst_du_bao,
            ndvi: fp.ndvi ?? 0.35,
            tvdi: fp.tvdi ?? 0.55,
            district: fp.ten_khu_vuc,
            lat: fp.vi_do,
            lng: fp.kinh_do
          });
        });

        markersLayerRef.current.addLayer(marker);
      });
    }
  }, [lstPoints, khuVucLst, forecastPoints, showObservation, stationMode, showForecast, selectedDateIdx, timeline]);

  // Execute AI Training (Yêu cầu quyền ADMIN)
  const handleStartTraining = async () => {
    if (!isAdmin) {
      setTrainingError('🔒 Từ chối truy cập: Chỉ Quản trị viên (ADMIN) mới có quyền khởi chạy huấn luyện mô hình.');
      return;
    }
    const headers = getAuthHeaders();
    if (!headers.Authorization) {
      setTrainingError(handleAuthExpired('Phiên đăng nhập ADMIN không còn token hợp lệ. Vui lòng đăng nhập lại.'));
      return;
    }
    setTrainingLoading(true);
    setTrainingResult(null);
    setTrainingError('');

    try {
      const resp = await fetch(`${API_BASE}/training/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers
        },
        body: JSON.stringify({
          ma_dataset: 1,
          ma_model: Number(selectedModelId),
          cach_xu_ly_thieu: missingStrategy,
          cach_xu_ly_nhieu: outlierStrategy,
          phuong_phap_chuan_hoa: normMethod,
          tham_so: {}
        })
      });

      const data = await resp.json();
      if (resp.status === 401) {
        const msg = handleAuthExpired(data.detail);
        setTrainingError(msg);
        return;
      }
      if (!resp.ok) throw new Error(data.detail || 'Lỗi huấn luyện');
      setTrainingResult(data);

      // Refresh benchmarks
      fetch(`${API_BASE}/metrics/comparison`)
        .then(r => r.json())
        .then(d => setBenchmarkMetrics(d));
    } catch (err) {
      setTrainingError(`Huấn luyện thất bại: ${err.message}`);
    } finally {
      setTrainingLoading(false);
    }
  };

  // Chạy Giả lập kịch bản môi trường (SIMULATION) và cập nhật đường giả lập lên Biểu đồ Chuỗi thời gian
  const handleRunScenarioSimulation = async (reset = false) => {
    setSimLoading(true);
    try {
      const res = await fetch(`${API_BASE}/scenario/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ndvi_change_pct: reset ? 0 : Number(simNdviPct),
          water_change_pct: reset ? 0 : Number(simWaterPct),
          scenario_name: reset ? 'Xóa kịch bản' : `Phủ xanh +${simNdviPct}% NDVI, +${simWaterPct}% mặt nước`,
          save_to_db: true,
          reset,
          kv_id: tsWardId ? Number(tsWardId) : null
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Lỗi chạy giả lập kịch bản');
      setSimResult(reset ? null : data);
      loadTimeseriesData();
    } catch (err) {
      console.error(err);
    } finally {
      setSimLoading(false);
    }
  };

  // Xuất bảng Thống kê khu vực ra file CSV chuẩn UTF-8 BOM (mở trực tiếp bằng Excel)
  const handleExportStatsCsv = () => {
    const items = getFilteredStatsItems();
    const header = ['Khu vuc', 'Loai', 'Trung binh', 'Min', 'Max', 'Do lech', 'Dien tich (km2)', '% Dien tich', 'Muc do canh bao', 'Delta cung ky'];
    const rows = [];
    if (statsData?.city_summary && !statsSearchText) {
      const c = statsData.city_summary;
      rows.push([c.khu_vuc, c.loai_khu_vuc, c.tb, c.min, c.max, c.do_lech, c.dien_tich_km2, c.phan_tram_dien_tich, c.muc_do_canh_bao, c.delta_cung_ky]);
    }
    items.forEach(it => {
      rows.push([it.khu_vuc, it.loai_khu_vuc, it.tb, it.min, it.max, it.do_lech, it.dien_tich_km2, it.phan_tram_dien_tich, it.muc_do_canh_bao, it.delta_cung_ky]);
    });
    const csvContent = '\uFEFF' + [header, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `thong_ke_${statsIndicator.toLowerCase()}_${statsMonth || '2025-12'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Lưu cấu hình tiền xử lý (Yêu cầu quyền ADMIN)
  const handleSaveTienXuLy = async () => {
    if (!isAdmin) {
      setPrepAlert({ type: 'error', msg: '🔒 Từ chối truy cập: Chỉ Quản trị viên (ADMIN) mới có quyền lưu cấu hình tiền xử lý.' });
      return;
    }
    setPrepSaving(true);
    setPrepAlert(null);
    try {
      const res = await fetch(`${API_BASE}/tien-xu-ly/save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders()
        },
        body: JSON.stringify({
          ma_dataset: 1,
          cach_xu_ly_thieu: prepMissing,
          cach_xu_ly_nhieu: prepOutlier,
          phuong_phap_chuan_hoa: prepNorm,
          ngay_ket_thuc_train: `${prepTrainEndYear}-12-31`,
          ngay_ket_thuc_val: `${Number(prepTrainEndYear) + 1}-12-31`
        })
      });
      const data = await res.json();
      if (res.status === 401) {
        setPrepAlert({ type: 'error', msg: handleAuthExpired(data.detail) });
        return;
      }
      if (!res.ok) throw new Error(data.detail || 'Lỗi khi lưu cấu hình tiền xử lý');
      setPrepAlert({ type: 'success', msg: `✅ ${data.message || 'Lưu cấu hình tiền xử lý thành công!'}` });
      loadTienXuLy();
    } catch (err) {
      setPrepAlert({ type: 'error', msg: err.message });
    } finally {
      setPrepSaving(false);
    }
  };

  // Nạp tệp CSV thật lên CSDL (Yêu cầu quyền ADMIN)
  const [csvReport, setCsvReport] = useState(null);
  const handleUploadCsv = async (file, validateOnly = false) => {
    if (!isAdmin) {
      setPrepAlert({ type: 'error', msg: '🔒 Yêu cầu quyền ADMIN: Chỉ Quản trị viên mới được nạp bộ dữ liệu mới.' });
      return;
    }
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setPrepAlert({ type: 'error', msg: 'Chỉ nhận tệp .csv' });
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setPrepAlert({ type: 'error', msg: 'Tệp vượt quá 50MB.' });
      return;
    }
    setUploadingDataset(true);
    setPrepAlert(null);
    setCsvReport(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('ten_dataset', file.name.replace(/\.csv$/i, ''));
      fd.append('chi_kiem_tra', validateOnly ? 'true' : 'false');
      const res = await fetch(`${API_BASE}/datasets/upload-csv`, {
        method: 'POST',
        headers: { ...getAuthHeaders() },
        body: fd
      });
      const data = await res.json();
      if (res.status === 401) {
        setPrepAlert({ type: 'error', msg: handleAuthExpired(data.detail) });
        return;
      }
      if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Lỗi nạp CSV');
      setCsvReport(data.report);
      setPrepAlert({ type: 'success', msg: `✅ ${data.message}` });
      if (!validateOnly) loadDatasets();
    } catch (err) {
      setPrepAlert({ type: 'error', msg: err.message });
    } finally {
      setUploadingDataset(false);
    }
  };

  // Nạp nhanh bộ dữ liệu nghiên cứu chuẩn GEE (1,150 dòng, 10 trạm TP.HCM)
  const handleQuickLoadResearch = async () => {
    if (!isAdmin) {
      setPrepAlert({ type: 'error', msg: '🔒 Yêu cầu quyền ADMIN: Chỉ Quản trị viên mới được nạp bộ dữ liệu mới.' });
      return;
    }
    setQuickLoadingResearch(true);
    setPrepAlert(null);
    try {
      const res = await fetch(`${API_BASE}/datasets/quick-load-research`, {
        method: 'POST',
        headers: { ...getAuthHeaders() }
      });
      const data = await res.json();
      if (res.status === 401) {
        setPrepAlert({ type: 'error', msg: handleAuthExpired(data.detail) });
        return;
      }
      if (!res.ok) throw new Error(data.detail || 'Lỗi nạp bộ dữ liệu nghiên cứu');
      setCsvReport(data.report);
      setPrepAlert({ type: 'success', msg: `✅ ${data.message}` });
      loadDatasets();
    } catch (err) {
      setPrepAlert({ type: 'error', msg: err.message });
    } finally {
      setQuickLoadingResearch(false);
    }
  };

  // Chạy thử nghiệm Tiền xử lý trên CSDL thật (10,080 dòng)
  const handleRunPipelineTest = async () => {
    if (!isAdmin) {
      setPrepAlert({ type: 'error', msg: '🔒 Yêu cầu quyền ADMIN: Chỉ Quản trị viên mới được kích hoạt pipeline trên CSDL.' });
      return;
    }
    setPipelineLoading(true);
    setPrepAlert(null);
    try {
      const q = new URLSearchParams({
        ma_dataset: '1',
        cach_xu_ly_thieu: prepMissing,
        cach_xu_ly_nhieu: prepOutlier,
        phuong_phap_chuan_hoa: prepNorm,
        nguong_lst_max: String(prepThreshold),
        train_end_year: String(prepTrainEndYear)
      });
      const res = await fetch(`${API_BASE}/tien-xu-ly/pipeline?${q.toString()}`, {
        method: 'POST',
        headers: { ...getAuthHeaders() }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Lỗi chạy thử nghiệm tiền xử lý');
      setPipelineReport(data);
      setPrepAlert({
        type: 'success',
        msg: `🧪 Thử nghiệm tiền xử lý thành công trên ${data.data_split?.total_records?.toLocaleString() || 10080} bản ghi CSDL! Tỷ lệ phân chia: ${data.data_split?.split_ratio}`
      });
    } catch (err) {
      setPrepAlert({ type: 'error', msg: err.message });
    } finally {
      setPipelineLoading(false);
    }
  };

  // Lọc danh sách phường/xã theo điều kiện ngưỡng và từ khóa tìm kiếm (phản hồi tức thì)
  const getFilteredStatsItems = () => {
    let list = statsData.items || [];
    // Lọc theo ngưỡng nếu người dùng chọn GTE hoặc LTE
    if (statsCondition === 'GTE' && statsThreshold !== undefined && statsThreshold !== '') {
      list = list.filter(it => Number(it.tb) >= Number(statsThreshold));
    } else if (statsCondition === 'LTE' && statsThreshold !== undefined && statsThreshold !== '') {
      list = list.filter(it => Number(it.tb) <= Number(statsThreshold));
    }
    // Lọc theo từ khóa tìm kiếm
    if (statsSearchText && statsSearchText.trim()) {
      const q = statsSearchText.trim().toLowerCase();
      list = list.filter(it => it.khu_vuc.toLowerCase().includes(q));
    }
    return list;
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* 1. Header Navigation */}
      <header className="app-header">
        <div className="brand-wrapper" onClick={onHome} role="button" tabIndex={0} title="Về trang chủ" style={{ cursor: onHome ? 'pointer' : 'default' }}>
          <div className="brand-icon">
            <Flame size={22} color="#ffffff" />
          </div>
          <div>
            <h1 className="brand-title">LST-HCM AI WebGIS</h1>
            <div className="brand-subtitle">
              <Sparkles size={12} />
              Dự báo Nhiệt độ Bề mặt Đất & Đảo nhiệt Đô thị TP.HCM
            </div>
          </div>
        </div>

        <nav className="nav-tabs">
          <button
            className={`nav-tab-btn ${activeTab === 'gis' ? 'active' : ''}`}
            onClick={() => setActiveTab('gis')}
          >
            <MapIcon size={16} />
            Bản đồ LST
          </button>
          <button
            className={`nav-tab-btn ${activeTab === 'timeseries' ? 'active' : ''}`}
            onClick={() => setActiveTab('timeseries')}
          >
            <TrendingUp size={16} />
            Chuỗi thời gian
          </button>
          <button
            className={`nav-tab-btn ${activeTab === 'statistics' ? 'active' : ''}`}
            onClick={() => setActiveTab('statistics')}
          >
            <BarChart3 size={16} />
            Thống kê khu vực
          </button>
          {isAdmin && (
            <>
              <button
                className={`nav-tab-btn ${activeTab === 'datasets' ? 'active' : ''}`}
                onClick={() => setActiveTab('datasets')}
              >
                <Database size={16} />
                Nạp dữ liệu & Tiền xử lý
              </button>
              <button
                className={`nav-tab-btn ${activeTab === 'training' ? 'active' : ''}`}
                onClick={() => setActiveTab('training')}
              >
                <Cpu size={16} />
                Huấn luyện AI Lab
              </button>
            </>
          )}
          <button
            className={`nav-tab-btn ${activeTab === 'comparison' ? 'active' : ''}`}
            onClick={() => setActiveTab('comparison')}
          >
            <BarChart3 size={16} />
            So sánh mô hình
          </button>
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {currentUser ? (
            <div style={{ position: 'relative' }}>
              <div
                className="user-badge clickable"
                onClick={() => setProfileOpen(!profileOpen)}
                title="Bấm để xem thông tin tài khoản"
              >
                <div
                  className="user-avatar"
                  style={{
                    backgroundColor: isAdmin ? '#ef4444' : '#0284c7',
                    color: '#ffffff',
                    fontWeight: 700
                  }}
                >
                  {isAdmin ? 'AD' : 'ND'}
                </div>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#0f172a' }}>
                    {isAdmin ? 'Quản trị viên' : 'Người dùng'}
                  </div>
                  <div style={{ fontSize: '12px', color: isAdmin ? '#ef4444' : 'var(--accent-emerald)', fontWeight: 600 }}>
                    ● {isAdmin ? 'Quyền Admin' : 'Khách xem'}
                  </div>
                </div>
              </div>
              <UserProfilePopup
                user={currentUser}
                isOpen={profileOpen}
                onClose={() => setProfileOpen(false)}
                onLogout={() => {
                  localStorage.removeItem('auth_token');
                  localStorage.removeItem('auth_user');
                  setCurrentUser(null);
                  setProfileOpen(false);
                }}
              />
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                className="app-auth-btn app-auth-login"
                onClick={() => { setAuthMode('login'); setAuthOpen(true); }}
              >
                <LogIn size={13} />
                Đăng nhập
              </button>
              <button
                className="app-auth-btn app-auth-register"
                onClick={() => { setAuthMode('register'); setAuthOpen(true); }}
              >
                <UserPlus size={13} />
                Đăng ký
              </button>
            </div>
          )}
        </div>
      </header>

      <AuthModal
        isOpen={authOpen}
        initialMode={authMode}
        onClose={() => setAuthOpen(false)}
        onAuthSuccess={(user) => {
          setCurrentUser(user);
        }}
      />

      {/* 2. Main Body Tabs */}
      <main className="app-content">
        {/* ================= TAB 1: WEBGIS VIEW (BẢN ĐỒ CHỦ ĐẠO LUÔN GIỮ TRONG DOM) ================= */}
        <div className="gis-container" style={{ display: activeTab === 'gis' ? 'flex' : 'none' }}>
          {/* Top Map Toolbar - Chuẩn theo thiết kế ảnh giao diện */}
          <div className="gis-top-toolbar">
            <div className="gis-toolbar-scope">
              <MapPin size={13} color="#f97316" />
              <span>
                <strong>Phạm vi:</strong> TP.HCM (167 phường/xã) | <strong>Chuỗi dữ liệu:</strong>{' '}
                {timeline && timeline.length > 0
                  ? `${timeline[0]?.thoi_gian?.slice(0, 4) || '2021'} – ${timeline[timeline.length - 1]?.thoi_gian?.slice(0, 4) || '2025'}`
                  : '2021 – 2025'}{' '}
                ({showForecast && timeline.some(t => t.is_forecast) ? 'GEE & Dự báo AI' : 'Landsat 8/9 & GEE'})
              </span>
            </div>

            <div className="gis-toolbar-controls">
              {/* Nút chuyển đổi 2D / 3D */}
              <div className="map-mode-toggle">
                <button
                  type="button"
                  className={`map-mode-btn ${mapMode === '2D' ? 'active' : ''}`}
                  onClick={() => setMapMode('2D')}
                >
                  <MapIcon size={13} />
                  <span>Bản đồ 2D</span>
                </button>
                <button
                  type="button"
                  className={`map-mode-btn ${mapMode === '3D' ? 'active mode-3d' : ''}`}
                  onClick={() => setMapMode('3D')}
                >
                  <Globe size={13} />
                  <span>Bản đồ 3D</span>
                </button>
              </div>

              {/* Hệ số độ đùn 3D Extrusion Factor */}
              {mapMode === '3D' && (
                <div className="extrusion-toggle">
                  <span className="extrusion-label">Độ đùn:</span>
                  {[1.0, 1.5, 2.0].map(sc => (
                    <button
                      key={sc}
                      type="button"
                      className={`extrusion-btn ${extrusionScale === sc ? 'active' : ''}`}
                      onClick={() => setExtrusionScale(sc)}
                    >
                      {sc}x
                    </button>
                  ))}
                </div>
              )}

              {/* Nút Toàn cảnh */}
              <button
                type="button"
                className="gis-action-btn"
                onClick={handleResetView}
                title="Góc nhìn toàn cảnh TP.HCM"
              >
                <Maximize2 size={13} />
                <span>Toàn cảnh</span>
              </button>

              {/* Nút Khung Bản đồ A4 */}
              <button
                type="button"
                className="gis-action-btn frame"
                onClick={() => setMapFrameOpen(true)}
                title="Khung bản đồ chuẩn A4 in ấn / xuất báo cáo"
              >
                <Compass size={13} />
                <span>Khung Bản đồ A4</span>
              </button>

              {/* Nút 167 Phường & Lọc ngưỡng */}
              <button
                type="button"
                className={`gis-action-btn wards ${wardListOpen ? 'active' : ''}`}
                onClick={() => setWardListOpen(true)}
                title="Danh sách 167 phường & Lọc ngưỡng"
              >
                <ListFilter size={13} />
                <span>167 Phường</span>
                {thresholdFilter.enabled && <span className="filter-dot" />}
              </button>
            </div>
          </div>

          {/* Khung bản đồ 2D Leaflet */}
          <div
            ref={mapContainerRef}
            className="leaflet-container"
            style={{ display: mapMode === '2D' ? 'block' : 'none' }}
          />

          {/* Khung bản đồ 3D Three.js đùn đa giác */}
          {mapMode === '3D' && (
            <div className="map-3d-wrapper">
              <Map3DView
                geoDistricts={geoDistricts}
                khuVucLst={khuVucLst}
                selectedIndicator={selectedIndicator}
                extrusionScale={extrusionScale}
                selectedWard={selectedDistrict}
                onSelectWard={(w) => handleSelectWard(w.id || w.ma_khu_vuc)}
                thresholdFilter={thresholdFilter}
                currentDate={currentDateInfo.thoi_gian}
                showBorders={showWardBorders}
                currentDateInfo={currentDateInfo}
                resetViewTrigger={reset3dTrigger}
              />
            </div>
          )}

          {/* Thanh hiển thị Toạ độ, Thước tỷ lệ và Thang màu trực tiếp trên bản đồ */}
          <div className="in-map-cartography-bar">
            <div className="in-map-coords">
              <Compass size={13} color="#0891b2" />
              <span>{mouseCoords.lat.toFixed(4)}° N, {mouseCoords.lng.toFixed(4)}° E</span>
            </div>
            <div className="in-map-scale">
              <div className="mini-scale-ruler" />
              <span>0 — 5 — 10 km</span>
            </div>
            <div className="in-map-legend">
              <span className="in-map-legend-title">
                {selectedIndicator === 'LST' ? 'Thang nhiệt LST (°C):' : selectedIndicator === 'NDVI' ? 'Thang NDVI:' : 'Thang TVDI:'}
              </span>
              <div className="in-map-legend-gradient">
                <div
                  className="legend-grad-bar"
                  style={{
                    background: selectedIndicator === 'LST'
                      ? 'linear-gradient(90deg, #0000FF 0%, #0066FF 14.3%, #00FFFF 28.6%, #00FF00 42.9%, #FFFF00 57.1%, #FFCC00 71.4%, #FF6600 85.7%, #FF0000 100%)'
                      : selectedIndicator === 'NDVI'
                        ? 'linear-gradient(90deg, #FF0000 0%, #FF7F00 14.3%, #FFFF00 28.6%, #ADFF2F 42.9%, #00FF00 57.1%, #00FFFF 71.4%, #007FFF 85.7%, #0000FF 100%)'
                        : 'linear-gradient(90deg, #066b00 0%, #0bc400 14.3%, #0ce100 28.6%, #00ff00 42.9%, #ffff00 57.1%, #ffcc00 71.4%, #ff6600 85.7%, #ff0000 100%)'
                  }}
                />
                <div className="legend-grad-ticks">
                  {selectedIndicator === 'LST' ? (
                    <>
                      <span>&lt;28°</span>
                      <span>30°</span>
                      <span>32°</span>
                      <span>34°</span>
                      <span>35.5°</span>
                      <span>37°</span>
                      <span>&gt;38.5°C</span>
                    </>
                  ) : selectedIndicator === 'NDVI' ? (
                    <>
                      <span>&lt;0.15</span>
                      <span>0.25</span>
                      <span>0.35</span>
                      <span>0.45</span>
                      <span>0.55</span>
                      <span>0.65</span>
                      <span>&gt;0.75</span>
                    </>
                  ) : (
                    <>
                      <span>&lt;0.25</span>
                      <span>0.35</span>
                      <span>0.45</span>
                      <span>0.55</span>
                      <span>0.65</span>
                      <span>0.75</span>
                      <span>&gt;0.85</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* La bàn chỉ hướng Bắc trong khung bản đồ */}
          <div className="in-map-compass">
            <div className="north-arrow">
              <span className="north-letter">N</span>
              <div className="north-pointer">▲</div>
            </div>
          </div>

          {/* Floating Left GIS Panel: Controls & Layers */}
          <div className="gis-left-panel">
            {/* CHỌN CHỈ SỐ LST / NDVI / TVDI (Giống Ảnh 3, 4) */}
            <div className="glass-panel" style={{ padding: '12px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '14px', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  CHỈ SỐ
                </span>
                <div style={{ display: 'flex', background: '#e2e8f0', padding: '3px', borderRadius: '10px', gap: '3px' }}>
                  <button
                    type="button"
                    onClick={() => setSelectedIndicator('LST')}
                    style={{
                      border: 0,
                      padding: '5px 14px',
                      borderRadius: '7px',
                      fontSize: '15px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      background: selectedIndicator === 'LST' ? '#ffffff' : 'transparent',
                      color: selectedIndicator === 'LST' ? '#0891b2' : '#64748b',
                      boxShadow: selectedIndicator === 'LST' ? '0 2px 6px rgba(0,0,0,0.1)' : 'none'
                    }}
                  >
                    LST
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIndicator('NDVI')}
                    style={{
                      border: 0,
                      padding: '5px 14px',
                      borderRadius: '7px',
                      fontSize: '15px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      background: selectedIndicator === 'NDVI' ? '#ffffff' : 'transparent',
                      color: selectedIndicator === 'NDVI' ? '#059669' : '#64748b',
                      boxShadow: selectedIndicator === 'NDVI' ? '0 2px 6px rgba(0,0,0,0.1)' : 'none'
                    }}
                  >
                    NDVI
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIndicator('TVDI')}
                    style={{
                      border: 0,
                      padding: '5px 14px',
                      borderRadius: '7px',
                      fontSize: '15px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      background: selectedIndicator === 'TVDI' ? '#ffffff' : 'transparent',
                      color: selectedIndicator === 'TVDI' ? '#ea580c' : '#64748b',
                      boxShadow: selectedIndicator === 'TVDI' ? '0 2px 6px rgba(0,0,0,0.1)' : 'none'
                    }}
                  >
                    TVDI
                  </button>
                </div>
              </div>
            </div>

            {/* Layer Controller */}
            <div className="glass-panel">
              <div className="card-header">
                <span className="card-title">
                  <Layers size={14} color="#22d3ee" />
                  Lớp Bản đồ GIS
                </span>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', cursor: 'pointer', fontWeight: 600, color: '#0891b2' }}>
                  <input
                    type="checkbox"
                    checked={showDistricts}
                    onChange={e => setShowDistricts(e.target.checked)}
                  />
                  <span>
                    {selectedIndicator === 'LST' ? '🔥 Bản đồ phân vùng nhiệt LST (167 phường xã)' :
                      selectedIndicator === 'NDVI' ? '🌿 Bản đồ phân vùng thực vật NDVI (167 phường xã)' :
                        '☀️ Bản đồ phân vùng khô hạn TVDI (167 phường xã)'}
                  </span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={showWardBorders}
                    onChange={e => setShowWardBorders(e.target.checked)}
                  />
                  <span style={{ fontWeight: showWardBorders ? 700 : 400 }}>
                    Hiển thị đường ranh giới phường/xã
                  </span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', cursor: 'pointer', fontWeight: showForecast ? 700 : 400, color: showForecast ? '#ea580c' : 'inherit' }}>
                  <input
                    type="checkbox"
                    checked={showForecast}
                    onChange={e => {
                      const checked = e.target.checked;
                      setShowForecast(checked);
                      if (checked && !allTimeline.some(t => t.is_forecast) && !forecastGenerating) {
                        handleRunFutureForecast(forecastTargetYear, forecastModelName, { jumpToFirstForecast: true });
                      }
                    }}
                  />
                  <span>Dự báo Tương lai ({forecastModelName})</span>
                </label>

                <div style={{ marginTop: '4px', padding: '8px 10px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <select
                      value={forecastTargetYear}
                      onChange={e => setForecastTargetYear(Number(e.target.value))}
                      style={{ flex: 1, padding: '4px 6px', borderRadius: '6px', border: '1px solid #fdba74', fontSize: '12.5px', fontWeight: 600, background: '#ffffff', color: '#0f172a' }}
                      title="Chọn năm đích cần dự báo tương lai"
                    >
                      <option value={2026}>Đến năm 2026</option>
                      <option value={2027}>Đến năm 2027</option>
                      <option value={2028}>Đến năm 2028</option>
                      <option value={2029}>Đến năm 2029</option>
                      <option value={2030}>Đến năm 2030</option>
                    </select>
                    <select
                      value={forecastModelName}
                      onChange={e => setForecastModelName(e.target.value)}
                      style={{ flex: 1, padding: '4px 6px', borderRadius: '6px', border: '1px solid #fdba74', fontSize: '12.5px', fontWeight: 600, background: '#ffffff', color: '#0f172a' }}
                      title="Chọn mô hình AI dự báo"
                    >
                      <option value="GCN-LSTM">GCN-LSTM</option>
                      <option value="XGBoost">XGBoost</option>
                      <option value="Random Forest">Random Forest</option>
                      <option value="ARIMA">ARIMA</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={forecastGenerating}
                    onClick={() => handleRunFutureForecast(forecastTargetYear, forecastModelName, { jumpToFirstForecast: true })}
                    style={{
                      width: '100%',
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: 'none',
                      background: forecastGenerating ? '#fdba74' : 'linear-gradient(135deg, #ea580c, #f97316)',
                      color: '#ffffff',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      cursor: forecastGenerating ? 'wait' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      boxShadow: '0 2px 6px rgba(234, 88, 12, 0.25)'
                    }}
                  >
                    <Sparkles size={13} />
                    {forecastGenerating ? 'Đang chạy mô hình AI...' : `Dự báo đến ${forecastTargetYear} (Bản đồ + Biểu đồ + TK)`}
                  </button>
                  {forecastBanner && (
                    <div style={{ fontSize: '11.5px', lineHeight: 1.35, color: forecastBanner.type === 'error' ? '#b91c1c' : '#9a3412', fontWeight: 600 }}>
                      {forecastBanner.type === 'error' ? `⚠️ ${forecastBanner.msg}` : `✅ ${forecastBanner.msg}`}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Dynamic Heat / Vegetation / Drought Scale Legend */}
            <div className="glass-panel">
              <div className="card-header">
                <span className="card-title">
                  <Thermometer size={14} color={selectedIndicator === 'NDVI' ? '#059669' : selectedIndicator === 'TVDI' ? '#ea580c' : '#f97316'} />
                  {selectedIndicator === 'LST' ? 'Thang Đo Nhiệt Bề Mặt LST (°C)' :
                    selectedIndicator === 'NDVI' ? 'Thang Đo Chỉ Số Thực Vật (NDVI)' :
                      'Thang Đo Chỉ Số Khô Hạn (TVDI)'}
                </span>
              </div>
              <div className="card-body">
                <div
                  className="legend-bar"
                  style={{
                    background: selectedIndicator === 'LST'
                      ? 'linear-gradient(90deg, #0000FF 0%, #0066FF 14.3%, #00FFFF 28.6%, #00FF00 42.9%, #FFFF00 57.1%, #FFCC00 71.4%, #FF6600 85.7%, #FF0000 100%)'
                      : selectedIndicator === 'NDVI'
                        ? 'linear-gradient(90deg, #FF0000 0%, #FF7F00 14.3%, #FFFF00 28.6%, #ADFF2F 42.9%, #00FF00 57.1%, #00FFFF 71.4%, #007FFF 85.7%, #0000FF 100%)'
                        : 'linear-gradient(90deg, #066b00 0%, #0bc400 14.3%, #0ce100 28.6%, #00ff00 42.9%, #ffff00 57.1%, #ffcc00 71.4%, #ff6600 85.7%, #ff0000 100%)'
                  }}
                />
                {selectedIndicator === 'LST' && (
                  <>
                    <div className="legend-labels">
                      <span>&lt;28°C</span>
                      <span>32°C</span>
                      <span>35.5°C</span>
                      <span>&gt;38.5°C</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      <span style={{ color: '#0066FF', fontWeight: 600 }}>Rất mát mẻ</span>
                      <span>Ổn định</span>
                      <span style={{ color: '#FF0000', fontWeight: 700 }}>Đảo nhiệt UHI</span>
                    </div>
                  </>
                )}
                {selectedIndicator === 'NDVI' && (
                  <>
                    <div className="legend-labels">
                      <span>&lt;0.15</span>
                      <span>0.35</span>
                      <span>0.55</span>
                      <span>&gt;0.75</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      <span style={{ color: '#FF0000', fontWeight: 600 }}>Bê tông / Đất trống</span>
                      <span style={{ color: '#0000FF', fontWeight: 700 }}>Rừng rậm / Cây xanh dày</span>
                    </div>
                  </>
                )}
                {selectedIndicator === 'TVDI' && (
                  <>
                    <div className="legend-labels">
                      <span>&lt;0.25</span>
                      <span>0.45</span>
                      <span>0.65</span>
                      <span>&gt;0.85</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      <span style={{ color: '#066b00', fontWeight: 600 }}>Rất ẩm / Đủ nước</span>
                      <span style={{ color: '#ff0000', fontWeight: 700 }}>Khô hạn gay gắt</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Real-time Observation Quick KPI */}
            <div className="glass-panel">
              <div className="card-header">
                <span className="card-title">
                  <Clock size={14} color={currentDateInfo.is_forecast ? '#ea580c' : '#10b981'} />
                  Thời điểm: {currentDateInfo.thoi_gian || 'Đang tải...'}
                </span>
                {currentDateInfo.is_forecast && (
                  <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 7px', borderRadius: '10px', background: '#ffedd5', color: '#c2410c' }}>
                    DỰ BÁO AI
                  </span>
                )}
              </div>
              <div className="card-body">
                <div className="metrics-grid">
                  <div className="metric-box">
                    <div className="metric-name">LST Trung Bình</div>
                    <div className="metric-val" style={{ color: '#ca8a04' }}>{currentDateInfo.avg_lst || '--'}°C</div>
                  </div>
                  <div className="metric-box">
                    <div className="metric-name">LST Cực Đại</div>
                    <div className="metric-val" style={{ color: '#ef4444' }}>{currentDateInfo.max_lst || '--'}°C</div>
                  </div>
                  <div className="metric-box">
                    <div className="metric-name">Chỉ số NDVI TB</div>
                    <div className="metric-val" style={{ color: '#10b981' }}>{currentDateInfo.avg_ndvi || '--'}</div>
                  </div>
                  <div className="metric-box">
                    <div className="metric-name">LST Tối Thiểu</div>
                    <div className="metric-val" style={{ color: '#0891b2' }}>{currentDateInfo.min_lst || '--'}°C</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Floating Right GIS Panel: Point & District Inspector */}
          <div className="gis-right-panel">
            {/* KHỐI CHỌN & TRA CỨU PHƯỜNG / XÃ (167 đơn vị hành chính) */}
            <div className="glass-panel" style={{ padding: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label style={{ fontSize: '14px', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <MapIcon size={14} color="#0891b2" />
                  Khu vực (Phường / Xã)
                </label>
                <span style={{ fontSize: '13px', color: '#0891b2', fontWeight: 600 }}>
                  {khuVucList.length > 0 ? `${khuVucList.length} đơn vị` : '167 phường xã'}
                </span>
              </div>

              {/* Dropdown danh sách toàn bộ Phường/Xã */}
              <select
                className="styled-select"
                value={selectedDistrict?.id || ''}
                onChange={(e) => handleSelectWard(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #0891b2',
                  fontSize: '15px',
                  fontWeight: 600,
                  color: '#0f172a',
                  background: '#ffffff',
                  cursor: 'pointer',
                  boxShadow: '0 2px 6px rgba(8, 145, 178, 0.12)'
                }}
              >
                <option value="">-- Chọn Phường / Xã để định vị & tra cứu --</option>
                {khuVucList
                  .slice()
                  .sort((a, b) => a.ten_khu_vuc.localeCompare(b.ten_khu_vuc, 'vi'))
                  .map((kv) => {
                    const loai = { PHUONG: 'Phường', XA: 'Xã', DAC_KHU: 'Đặc khu', PHUONG_XA: 'Phường/Xã' }[kv.loai_khu_vuc] || kv.loai_khu_vuc;
                    return (
                      <option key={kv.id} value={kv.id}>
                        {kv.ten_khu_vuc} ({loai})
                      </option>
                    );
                  })}
              </select>

              {/* Ô tìm kiếm nhanh phường/xã */}
              <div style={{ position: 'relative', marginTop: '8px' }}>
                <Search size={13} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  placeholder="Gõ tên tìm nhanh (vd: Bến Nghé, Tân Thới Nhất...)"
                  value={districtSearchText}
                  onChange={(e) => setDistrictSearchText(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '6px 10px 6px 30px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '14px',
                    background: '#f8fafc',
                    outline: 'none'
                  }}
                />
                {districtSearchText && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      zIndex: 1000,
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      boxShadow: '0 6px 16px rgba(0,0,0,0.15)',
                      maxHeight: '180px',
                      overflowY: 'auto',
                      marginTop: '4px'
                    }}
                  >
                    {khuVucList
                      .filter(k => k.ten_khu_vuc.toLowerCase().includes(districtSearchText.toLowerCase()))
                      .slice(0, 15)
                      .map(kv => (
                        <div
                          key={kv.id}
                          onClick={() => {
                            handleSelectWard(kv.id);
                            setDistrictSearchText('');
                          }}
                          style={{
                            padding: '7px 12px',
                            fontSize: '14px',
                            cursor: 'pointer',
                            borderBottom: '1px solid #f1f5f9',
                            display: 'flex',
                            justifyContent: 'space-between'
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.background = '#f0fdf4'}
                          onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                        >
                          <span style={{ fontWeight: 600, color: '#0f172a' }}>{kv.ten_khu_vuc}</span>
                          <span style={{ color: '#64748b', fontSize: '13px' }}>{kv.loai_khu_vuc}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>

            {selectedPoint ? (
              <div className="glass-panel">
                <div className="card-header">
                  <span className="card-title">
                    <Thermometer size={14} color="#f97316" />
                    Chi tiết Tọa độ Trạm Quan trắc
                  </span>
                  <button
                    onClick={() => setSelectedPoint(null)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                  >
                    ✕
                  </button>
                </div>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Phân loại:</span>
                    <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--accent-sky)' }}>{selectedPoint.type}</span>
                  </div>
                  {selectedPoint.name && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                      <span style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Tên trạm:</span>
                      <span style={{ fontWeight: 700, fontSize: '14px', color: '#f8fafc' }}>{selectedPoint.name}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Thời gian:</span>
                    <span style={{ fontWeight: 600, fontSize: '14px' }}>{selectedPoint.date}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Nhiệt độ LST:</span>
                    <span style={{ fontWeight: 800, fontSize: '17px', color: getLSTColor(selectedPoint.lst) }}>
                      {selectedPoint.lst}°C
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Chỉ số thực vật (NDVI):</span>
                    <span style={{ fontWeight: 600, fontSize: '14px', color: '#10b981' }}>{selectedPoint.ndvi}</span>
                  </div>
                  {selectedPoint.tvdi !== undefined && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                      <span style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Khô hạn (TVDI):</span>
                      <span style={{ fontWeight: 600, fontSize: '14px', color: '#f59e0b' }}>{selectedPoint.tvdi}</span>
                    </div>
                  )}
                  {selectedPoint.sensor && (
                    <div style={{ fontSize: '13px', color: '#cbd5e1', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                      <span style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>Cảm biến viễn thám:</span>
                      <b>{selectedPoint.sensor}</b>
                    </div>
                  )}
                  {selectedPoint.note && (
                    <div style={{ fontSize: '13px', color: 'var(--text-dim)', fontStyle: 'italic', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                      {selectedPoint.note}
                    </div>
                  )}
                  {selectedPoint.rain !== undefined && selectedPoint.rain !== null && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                      <span style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Lượng mưa:</span>
                      <span style={{ fontWeight: 600, fontSize: '14px' }}>{selectedPoint.rain} mm</span>
                    </div>
                  )}
                  {selectedPoint.humidity !== undefined && selectedPoint.humidity !== null && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                      <span style={{ color: 'var(--text-muted)', fontSize: '14px' }}>Độ ẩm đất:</span>
                      <span style={{ fontWeight: 600, fontSize: '14px' }}>{selectedPoint.humidity}%</span>
                    </div>
                  )}
                  <div style={{ fontSize: '13px', color: 'var(--text-dim)', marginTop: '4px' }}>
                    Tọa độ WGS84: {selectedPoint.lat.toFixed(4)}°N, {selectedPoint.lng.toFixed(4)}°E
                  </div>
                </div>
              </div>
            ) : selectedDistrict ? (
              <div className="glass-panel">
                <div className="card-header">
                  <span className="card-title">
                    <MapIcon size={14} color="#22d3ee" />
                    Thông tin Khu vực Hành chính
                  </span>
                  <button
                    onClick={() => setSelectedDistrict(null)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                  >
                    ✕
                  </button>
                </div>
                <div className="card-body">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <h3 style={{ fontSize: '17px', color: 'var(--text-main)', margin: 0, fontWeight: 700 }}>{selectedDistrict.ten_khu_vuc}</h3>
                    <span style={{ fontSize: '13px', color: '#0891b2', background: 'rgba(8, 145, 178, 0.1)', padding: '2px 8px', borderRadius: '12px', fontWeight: 600 }}>
                      {selectedDistrict.loai_khu_vuc}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: '12px', fontSize: '14px', color: 'var(--text-muted)', marginBottom: '12px', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
                    {selectedDistrict.dien_tich_km2 && (
                      <span>Diện tích: <b>{Number(selectedDistrict.dien_tich_km2).toFixed(2)} km²</b></span>
                    )}
                    {selectedDistrict.current_lst && (
                      <span>LST hiện tại: <b style={{ color: '#ea580c' }}>{selectedDistrict.current_lst}°C</b></span>
                    )}
                  </div>

                  {/* Bảng Diễn biến LST theo từng năm */}
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Thermometer size={14} color="#f97316" />
                      Diễn biến LST qua các năm ({selectedDistrict.yearlyData?.length > 0 ? `${selectedDistrict.yearlyData[0].nam} – ${selectedDistrict.yearlyData[selectedDistrict.yearlyData.length - 1].nam}` : '2021 – 2025'}):
                    </div>

                    {selectedDistrict.yearlyData && selectedDistrict.yearlyData.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {selectedDistrict.yearlyData.map((y) => (
                          <div
                            key={y.nam}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              background: y.is_forecast ? '#fff7ed' : '#f8fafc',
                              padding: '6px 10px',
                              borderRadius: '8px',
                              fontSize: '14px',
                              border: y.is_forecast ? '1px dashed #fb923c' : '1px solid var(--border-color)'
                            }}
                          >
                            <span style={{ fontWeight: 700, color: y.is_forecast ? '#c2410c' : '#0f172a', minWidth: '45px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              {y.nam}
                              {y.is_forecast && <span style={{ fontSize: '10px', background: '#ffedd5', color: '#c2410c', padding: '1px 4px', borderRadius: '4px', fontWeight: 700 }}>DB</span>}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, padding: '0 8px' }}>
                              <div style={{ height: '6px', background: '#e2e8f0', borderRadius: '4px', flex: 1, overflow: 'hidden' }}>
                                <div
                                  style={{
                                    height: '100%',
                                    width: `${Math.min(100, Math.max(10, ((y.lst_trung_binh - 25) / 18) * 100))}%`,
                                    background: getLSTColor(y.lst_trung_binh),
                                    borderRadius: '4px'
                                  }}
                                />
                              </div>
                            </div>
                            <span style={{ fontWeight: 700, color: getLSTColor(y.lst_trung_binh), width: '55px', textAlign: 'right' }}>
                              {y.lst_trung_binh}°C
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontStyle: 'italic', padding: '8px 0' }}>
                        Đang tải số liệu chuỗi thời gian...
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="glass-panel" style={{ padding: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--accent-sky)', fontSize: '15px', fontWeight: 600 }}>
                  <ShieldAlert size={16} />
                  Chỉ dẫn Thao tác GIS
                </div>
                <div style={{ fontSize: '14px', color: 'var(--text-muted)', marginTop: '8px', lineHeight: '1.5' }}>
                  • Nhấp vào bất kỳ phường/xã nào trên bản đồ để tra cứu nhiệt độ LST, chỉ số NDVI, diện tích và diễn biến các năm.<br />
                  • Nhấp vào ranh giới hoặc chọn từ danh sách để định vị nhanh khu vực.<br />
                  • Sử dụng thanh trượt thời gian bên dưới để phát chuỗi thời gian 2021–2025.
                </div>
              </div>
            )}

            {/* Best Model Overview Card */}
            {stats?.best_model && (
              <div className="glass-panel">
                <div className="card-header">
                  <span className="card-title">
                    <Sparkles size={14} color="#a855f7" />
                    Mô hình Đạt Chuẩn Cao Nhất
                  </span>
                </div>
                <div className="card-body">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-sky)' }}>
                      {stats.best_model.ten_model}
                    </span>
                    <span style={{ fontSize: '13px', background: 'rgba(16, 185, 129, 0.2)', color: '#10b981', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                      Tối ưu nhất
                    </span>
                  </div>
                  <div className="metrics-grid">
                    <div className="metric-box">
                      <div className="metric-name">RMSE (Kiểm tra)</div>
                      <div className="metric-val">{stats.best_model.rmse}</div>
                    </div>
                    <div className="metric-box">
                      <div className="metric-name">R² Score</div>
                      <div className="metric-val" style={{ color: '#10b981' }}>{stats.best_model.r2}</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Floating Time Slider Controller at bottom (Thiết kế chuẩn giống Ảnh 1) */}
          {timeline && timeline.length > 0 && (
            <div className="time-slider-card">
              {/* Nút Play / Dừng */}
              <button
                type="button"
                className="time-slider-play-btn"
                onClick={() => setIsPlaying(!isPlaying)}
              >
                {isPlaying ? (
                  <>
                    <Pause size={15} />
                    <span>Dừng</span>
                  </>
                ) : (
                  <>
                    <Play size={15} style={{ marginLeft: '2px' }} />
                    <span>Phát</span>
                  </>
                )}
              </button>

              {/* Nhãn Tháng MM/YYYY hiện tại */}
              <div className="time-slider-cur-label">
                Tháng <span className="time-slider-date-txt" style={{ color: currentDateInfo.is_forecast ? '#ea580c' : undefined }}>
                  {(() => {
                    const d = currentDateInfo.thoi_gian;
                    if (!d) return '--/----';
                    const parts = d.split('-');
                    return `${parts[1]}/${parts[0]}`;
                  })()}
                </span>
                {currentDateInfo.is_forecast && (
                  <span style={{ marginLeft: '6px', fontSize: '11px', fontWeight: 700, padding: '2px 6px', borderRadius: '10px', background: '#ffedd5', color: '#c2410c' }}>
                    Dự báo AI
                  </span>
                )}
              </div>

              {/* Thanh kéo Timeline trực quan với phần fill đã chạy */}
              <div className="time-slider-track-wrap">
                <input
                  type="range"
                  min="0"
                  max={timeline.length - 1}
                  value={selectedDateIdx}
                  onChange={e => {
                    setIsPlaying(false);
                    setSelectedDateIdx(Number(e.target.value));
                  }}
                  className="time-range-slider"
                  style={{
                    '--slider-progress': `${(selectedDateIdx / Math.max(1, timeline.length - 1)) * 100}%`
                  }}
                />
              </div>

              {/* Khoảng thời gian Bắt đầu -> Kết thúc */}
              <div className="time-slider-bounds">
                <div>01/2021 &rarr;</div>
                <div>
                  {(() => {
                    const lastD = timeline[timeline.length - 1]?.thoi_gian;
                    if (!lastD) return '12/2025';
                    const p = lastD.split('-');
                    return `${p[1]}/${p[0]}`;
                  })()}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ================= TAB: THỐNG KÊ KHU VỰC (Làm lại logic theo Ảnh 5) ================= */}
        {activeTab === 'statistics' && (
          <div style={{ flex: 1, padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', background: '#f8fafc' }}>

            {/* 1. Hàng bộ lọc trên cùng (Chỉ số, Tháng, Nguồn, Điều kiện, Ngưỡng, Tìm kiếm) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', background: '#ffffff', padding: '16px 20px', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>

                {/* Chỉ số */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '13px', color: '#64748b', fontWeight: 600 }}>Chỉ số quan trắc</label>
                  <select
                    value={statsIndicator}
                    onChange={(e) => {
                      const newInd = e.target.value;
                      setStatsIndicator(newInd);
                      if (newInd === 'LST') setStatsThreshold(35);
                      else if (newInd === 'NDVI') setStatsThreshold(0.25);
                      else setStatsThreshold(0.60);
                    }}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '15px',
                      fontWeight: 600,
                      color: '#0f172a',
                      background: '#ffffff',
                      cursor: 'pointer',
                      minWidth: '100px'
                    }}
                  >
                    <option value="LST">LST (Nhiệt độ °C)</option>
                    <option value="NDVI">NDVI (Thực vật)</option>
                    <option value="TVDI">TVDI (Khô hạn)</option>
                  </select>
                </div>

                {/* Tháng */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '13px', color: '#64748b', fontWeight: 600 }}>Tháng quan trắc / dự báo</label>
                  <select
                    value={statsMonth || (timeline[selectedDateIdx]?.thoi_gian?.substring(0, 7)) || '2025-12'}
                    onChange={(e) => setStatsMonth(e.target.value)}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '15px',
                      fontWeight: 600,
                      color: '#0f172a',
                      background: '#ffffff',
                      cursor: 'pointer',
                      minWidth: '175px'
                    }}
                  >
                    {(() => {
                      const srcTimeline = allTimeline && allTimeline.length > 0 ? allTimeline : timeline;
                      if (!srcTimeline || srcTimeline.length === 0) {
                        return <option value="2025-12">Tháng 12/2025</option>;
                      }
                      const fcMap = {};
                      srcTimeline.forEach(t => {
                        const ym = t.thoi_gian?.substring(0, 7);
                        if (ym) fcMap[ym] = Boolean(t.is_forecast);
                      });
                      return Object.keys(fcMap)
                        .sort()
                        .reverse()
                        .map(m => {
                          const [y, mon] = m.split('-');
                          return (
                            <option key={m} value={m}>
                              Tháng {mon}/{y}{fcMap[m] ? ' (Dự báo AI)' : ''}
                            </option>
                          );
                        });
                    })()}
                  </select>
                </div>

                {/* Nguồn */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '13px', color: '#64748b', fontWeight: 600 }}>Nguồn viễn thám</label>
                  <select
                    value={statsSource}
                    onChange={(e) => setStatsSource(e.target.value)}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '15px',
                      fontWeight: 600,
                      color: '#0f172a',
                      background: '#ffffff',
                      cursor: 'pointer',
                      minWidth: '160px'
                    }}
                  >
                    <option value="GEE / AI dự báo">GEE / AI dự báo</option>
                    <option value="Landsat/MODIS">Landsat/MODIS Gốc</option>
                    <option value="Mô hình GCN-LSTM">Mô hình GCN-LSTM</option>
                  </select>
                </div>

                {/* Điều kiện lọc ngưỡng */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '13px', color: '#64748b', fontWeight: 600 }}>Điều kiện lọc</label>
                  <select
                    value={statsCondition}
                    onChange={(e) => setStatsCondition(e.target.value)}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '15px',
                      fontWeight: 600,
                      color: '#0f172a',
                      background: '#ffffff',
                      cursor: 'pointer',
                      minWidth: '140px'
                    }}
                  >
                    <option value="ALL">Tất cả (167 phường)</option>
                    <option value="GTE">Lớn hơn hoặc bằng (≥)</option>
                    <option value="LTE">Nhỏ hơn hoặc bằng (≤)</option>
                  </select>
                </div>

                {/* Giá trị ngưỡng (chỉ bật khi không chọn ALL) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '13px', color: '#64748b', fontWeight: 600 }}>
                    Ngưỡng {statsIndicator === 'LST' ? '(°C)' : '(0.0 - 1.0)'}
                  </label>
                  <input
                    type="number"
                    step={statsIndicator === 'LST' ? '0.5' : '0.05'}
                    min={statsIndicator === 'LST' ? '20' : '0.0'}
                    max={statsIndicator === 'LST' ? '50' : '1.0'}
                    disabled={statsCondition === 'ALL'}
                    value={statsThreshold}
                    onChange={(e) => setStatsThreshold(Number(e.target.value))}
                    style={{
                      width: '90px',
                      padding: '7px 10px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '15px',
                      fontWeight: 600,
                      color: statsCondition === 'ALL' ? '#94a3b8' : '#0f172a',
                      background: statsCondition === 'ALL' ? '#f1f5f9' : '#ffffff'
                    }}
                  />
                </div>

                {/* Ô tìm kiếm nhanh phường/xã */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, minWidth: '180px' }}>
                  <label style={{ fontSize: '13px', color: '#64748b', fontWeight: 600 }}>Tìm tên phường/xã</label>
                  <input
                    type="text"
                    placeholder="Gõ tên để tìm nhanh..."
                    value={statsSearchText}
                    onChange={(e) => setStatsSearchText(e.target.value)}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '15px',
                      color: '#0f172a',
                      background: '#ffffff'
                    }}
                  />
                </div>

                {/* Dự báo tương lai trực tiếp cho Thống kê khu vực */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '13px', color: '#c2410c', fontWeight: 700 }}>Dự báo tương lai (AI)</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <select
                      value={forecastTargetYear}
                      onChange={e => setForecastTargetYear(Number(e.target.value))}
                      style={{ padding: '7px 8px', borderRadius: '8px', border: '1px solid #fdba74', fontSize: '14px', fontWeight: 600, background: '#fff7ed', color: '#9a3412', cursor: 'pointer' }}
                    >
                      <option value={2026}>2026</option>
                      <option value={2027}>2027</option>
                      <option value={2028}>2028</option>
                      <option value={2029}>2029</option>
                      <option value={2030}>2030</option>
                    </select>
                    <select
                      value={forecastModelName}
                      onChange={e => setForecastModelName(e.target.value)}
                      style={{ padding: '7px 8px', borderRadius: '8px', border: '1px solid #fdba74', fontSize: '14px', fontWeight: 600, background: '#fff7ed', color: '#9a3412', cursor: 'pointer' }}
                    >
                      <option value="GCN-LSTM">GCN-LSTM</option>
                      <option value="XGBoost">XGBoost</option>
                      <option value="Random Forest">Random Forest</option>
                      <option value="ARIMA">ARIMA</option>
                    </select>
                    <button
                      type="button"
                      disabled={forecastGenerating}
                      onClick={() => handleRunFutureForecast(forecastTargetYear, forecastModelName, { switchStatsToForecast: true })}
                      style={{
                        padding: '7px 14px',
                        borderRadius: '8px',
                        border: 'none',
                        background: forecastGenerating ? '#fdba74' : 'linear-gradient(135deg, #ea580c, #f97316)',
                        color: '#ffffff',
                        fontSize: '14px',
                        fontWeight: 700,
                        cursor: forecastGenerating ? 'wait' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap',
                        boxShadow: '0 2px 6px rgba(234, 88, 12, 0.25)'
                      }}
                    >
                      <Sparkles size={14} />
                      {forecastGenerating ? 'Đang dự báo...' : 'Dự báo tương lai'}
                    </button>
                  </div>
                </div>

                {statsLoading && (
                  <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#0891b2', fontWeight: 600 }}>
                    <div className="spinner" style={{ width: '14px', height: '14px' }} />
                    Đang tổng hợp...
                  </div>
                )}
              </div>

              {/* Hàng nút gợi ý ngưỡng nhanh khoa học (Presets) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', borderTop: '1px dashed #e2e8f0', paddingTop: '10px' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#64748b' }}>Gợi ý ngưỡng:</span>

                {statsIndicator === 'LST' && (
                  <>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('ALL'); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #cbd5e1',
                        background: statsCondition === 'ALL' ? '#0891b2' : '#ffffff',
                        color: statsCondition === 'ALL' ? '#ffffff' : '#334155'
                      }}
                    >
                      Tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('GTE'); setStatsThreshold(35); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #facc15',
                        background: statsCondition === 'GTE' && statsThreshold === 35 ? '#facc15' : '#fffbeb',
                        color: '#b45309'
                      }}
                    >
                      ≥ 35.0 °C (Ấm áp)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('GTE'); setStatsThreshold(37); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #fb923c',
                        background: statsCondition === 'GTE' && statsThreshold === 37 ? '#fb923c' : '#fff7ed',
                        color: statsCondition === 'GTE' && statsThreshold === 37 ? '#ffffff' : '#c2410c'
                      }}
                    >
                      ≥ 37.0 °C (Nắng nóng)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('GTE'); setStatsThreshold(38); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #f87171',
                        background: statsCondition === 'GTE' && statsThreshold === 38 ? '#ef4444' : '#fef2f2',
                        color: statsCondition === 'GTE' && statsThreshold === 38 ? '#ffffff' : '#b91c1c'
                      }}
                    >
                      ≥ 38.0 °C (Đảo nhiệt cao)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('LTE'); setStatsThreshold(33); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #60a5fa',
                        background: statsCondition === 'LTE' && statsThreshold === 33 ? '#3b82f6' : '#eff6ff',
                        color: statsCondition === 'LTE' && statsThreshold === 33 ? '#ffffff' : '#1d4ed8'
                      }}
                    >
                      ≤ 33.0 °C (Vùng dịu mát)
                    </button>
                  </>
                )}

                {statsIndicator === 'NDVI' && (
                  <>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('ALL'); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #cbd5e1',
                        background: statsCondition === 'ALL' ? '#0891b2' : '#ffffff',
                        color: statsCondition === 'ALL' ? '#ffffff' : '#334155'
                      }}
                    >
                      Tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('LTE'); setStatsThreshold(0.20); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #f87171',
                        background: statsCondition === 'LTE' && statsThreshold === 0.20 ? '#ef4444' : '#fef2f2',
                        color: statsCondition === 'LTE' && statsThreshold === 0.20 ? '#ffffff' : '#b91c1c'
                      }}
                    >
                      ≤ 0.20 (Bê tông hóa nặng / Thiếu cây)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('LTE'); setStatsThreshold(0.30); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #fbbf24',
                        background: statsCondition === 'LTE' && statsThreshold === 0.30 ? '#f59e0b' : '#fffbeb',
                        color: statsCondition === 'LTE' && statsThreshold === 0.30 ? '#ffffff' : '#b45309'
                      }}
                    >
                      ≤ 0.30 (Mảng xanh thưa)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('GTE'); setStatsThreshold(0.45); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #34d399',
                        background: statsCondition === 'GTE' && statsThreshold === 0.45 ? '#10b981' : '#ecfdf5',
                        color: statsCondition === 'GTE' && statsThreshold === 0.45 ? '#ffffff' : '#047857'
                      }}
                    >
                      ≥ 0.45 (Cây xanh bao phủ tốt)
                    </button>
                  </>
                )}

                {statsIndicator === 'TVDI' && (
                  <>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('ALL'); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #cbd5e1',
                        background: statsCondition === 'ALL' ? '#0891b2' : '#ffffff',
                        color: statsCondition === 'ALL' ? '#ffffff' : '#334155'
                      }}
                    >
                      Tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('GTE'); setStatsThreshold(0.60); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #fbbf24',
                        background: statsCondition === 'GTE' && statsThreshold === 0.60 ? '#f59e0b' : '#fffbeb',
                        color: statsCondition === 'GTE' && statsThreshold === 0.60 ? '#ffffff' : '#b45309'
                      }}
                    >
                      ≥ 0.60 (Khô hạn vừa)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('GTE'); setStatsThreshold(0.70); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #fb923c',
                        background: statsCondition === 'GTE' && statsThreshold === 0.70 ? '#ea580c' : '#fff7ed',
                        color: statsCondition === 'GTE' && statsThreshold === 0.70 ? '#ffffff' : '#c2410c'
                      }}
                    >
                      ≥ 0.70 (Khô hạn nặng)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('GTE'); setStatsThreshold(0.80); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #f87171',
                        background: statsCondition === 'GTE' && statsThreshold === 0.80 ? '#dc2626' : '#fef2f2',
                        color: statsCondition === 'GTE' && statsThreshold === 0.80 ? '#ffffff' : '#991b1b'
                      }}
                    >
                      ≥ 0.80 (Cực kỳ khô cằn)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setStatsCondition('LTE'); setStatsThreshold(0.40); }}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '20px',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid #38bdf8',
                        background: statsCondition === 'LTE' && statsThreshold === 0.40 ? '#0284c7' : '#f0f9ff',
                        color: statsCondition === 'LTE' && statsThreshold === 0.40 ? '#ffffff' : '#0369a1'
                      }}
                    >
                      ≤ 0.40 (Đủ độ ẩm đất)
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* 2. Bố cục 2 cột chính: Cột trái (Biểu đồ thanh ngang) & Cột phải (Bảng thống kê) */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: '20px', flex: '1 0 580px', minHeight: '580px' }}>

              {/* CỘT TRÁI: GIÁ TRỊ TRUNG BÌNH THEO KHU VỰC (HORIZONTAL BAR CHART) */}
              <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 4px rgba(0,0,0,0.06)', padding: '20px', display: 'flex', flexDirection: 'column', minHeight: 0, maxHeight: '680px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', gap: '8px', flexWrap: 'wrap' }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>Giá trị trung bình theo khu vực ({statsIndicator})</span>
                    {statsData?.is_forecast && (
                      <span style={{ fontSize: '12px', fontWeight: 700, padding: '2px 8px', borderRadius: '10px', background: '#ffedd5', color: '#c2410c' }}>
                        Dự báo AI{statsData.forecast_model ? ` · ${statsData.forecast_model}` : ''}
                      </span>
                    )}
                  </h3>
                  {(() => {
                    const filtered = getFilteredStatsItems();
                    return (
                      <span style={{ fontSize: '13px', fontWeight: 700, color: '#0891b2', background: '#ecfeff', padding: '3px 8px', borderRadius: '12px' }}>
                        {filtered.length} / 167 phường {statsCondition !== 'ALL' ? `(${statsCondition === 'GTE' ? '≥' : '≤'} ${statsThreshold}${statsIndicator === 'LST' ? '°C' : ''})` : ''}
                      </span>
                    );
                  })()}
                </div>

                {/* Container biểu đồ thanh ngang cuộn */}
                <div style={{ flex: 1, overflowY: 'auto', paddingRight: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(() => {
                    const items = getFilteredStatsItems();

                    if (items.length === 0) {
                      return (
                        <div style={{ color: '#94a3b8', fontStyle: 'italic', padding: '30px 10px', textAlign: 'center' }}>
                          Không có phường/xã nào thỏa mãn điều kiện lọc {statsCondition !== 'ALL' ? `(${statsCondition === 'GTE' ? '≥' : '≤'} ${statsThreshold}${statsIndicator === 'LST' ? '°C' : ''})` : ''}.
                        </div>
                      );
                    }

                    // Thang đo khoa học theo từng chỉ số
                    let domainMin = 0;
                    let domainMax = 1;
                    if (statsIndicator === 'LST') {
                      domainMin = 24;
                      domainMax = 42;
                    } else if (statsIndicator === 'NDVI') {
                      domainMin = 0.0;
                      domainMax = 0.9;
                    } else { // TVDI
                      domainMin = 0.0;
                      domainMax = 1.0;
                    }
                    const range = domainMax - domainMin;

                    return items.map((item, idx) => {
                      const val = Number(item.tb);
                      const pct = Math.max(6, Math.min(100, ((val - domainMin) / range) * 100));
                      const isHovered = hoveredBar === item.id;

                      // Màu sắc thanh ngang theo từng chỉ số
                      let barColor = '#0284c7';
                      if (statsIndicator === 'LST') {
                        if (val >= 37.0) barColor = '#ef4444';
                        else if (val >= 35.5) barColor = '#f97316';
                        else if (val >= 33.5) barColor = '#eab308';
                        else if (val >= 31.0) barColor = '#60a5fa';
                        else barColor = '#38bdf8';
                      } else if (statsIndicator === 'NDVI') {
                        if (val >= 0.45) barColor = '#10b981';
                        else if (val >= 0.30) barColor = '#34d399';
                        else if (val >= 0.20) barColor = '#eab308';
                        else barColor = '#cbd5e1';
                      } else { // TVDI
                        if (val >= 0.75) barColor = '#dc2626';
                        else if (val >= 0.60) barColor = '#ea580c';
                        else if (val >= 0.45) barColor = '#f59e0b';
                        else barColor = '#0284c7';
                      }

                      return (
                        <div
                          key={item.id || idx}
                          onMouseEnter={() => setHoveredBar(item.id)}
                          onMouseLeave={() => setHoveredBar(null)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            fontSize: '14px',
                            gap: '12px',
                            position: 'relative',
                            padding: '2px 0'
                          }}
                        >
                          {/* Tên khu vực */}
                          <div
                            style={{
                              width: '125px',
                              textAlign: 'right',
                              fontWeight: isHovered ? 700 : 500,
                              color: isHovered ? '#0891b2' : '#334155',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                            title={item.khu_vuc}
                          >
                            {item.khu_vuc}
                          </div>

                          {/* Thanh Bar */}
                          <div style={{ flex: 1, height: '18px', background: '#f1f5f9', borderRadius: '4px', overflow: 'hidden', position: 'relative' }}>
                            <div
                              style={{
                                width: `${pct}%`,
                                height: '100%',
                                background: barColor,
                                borderRadius: '4px',
                                transition: 'width 0.4s ease',
                                opacity: isHovered ? 1 : 0.88
                              }}
                            />
                          </div>

                          {/* Tooltip khi hover thanh */}
                          {isHovered && (
                            <div
                              style={{
                                position: 'absolute',
                                left: `calc(137px + ${pct * 0.55}%)`,
                                top: '-28px',
                                background: '#0f172a',
                                color: '#ffffff',
                                padding: '4px 10px',
                                borderRadius: '6px',
                                fontSize: '13px',
                                fontWeight: 600,
                                zIndex: 20,
                                boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
                                pointerEvents: 'none',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              <span style={{ color: '#38bdf8' }}>{item.khu_vuc}:</span> {val} {statsIndicator === 'LST' ? '°C' : ''} · Diện tích: {item.dien_tich_km2} km²
                            </div>
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>

                {/* Trục X số liệu dưới chân biểu đồ */}
                <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '8px', marginTop: '12px', display: 'flex', justifyContent: 'space-between', paddingLeft: '137px', fontSize: '13px', color: '#64748b', fontWeight: 600 }}>
                  {statsIndicator === 'LST' ? (
                    <>
                      <span>24°C</span>
                      <span>28°C</span>
                      <span>32°C</span>
                      <span>36°C</span>
                      <span>40°C</span>
                    </>
                  ) : (
                    <>
                      <span>0.0</span>
                      <span>0.25</span>
                      <span>0.50</span>
                      <span>0.75</span>
                      <span>1.0</span>
                    </>
                  )}
                </div>
              </div>

              {/* CỘT PHẢI: BẢNG THỐNG KÊ CHI TIẾT (TABLE VIEW) */}
              <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 4px rgba(0,0,0,0.06)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ padding: '14px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>Bảng thống kê chi tiết</span>
                    {statsData?.is_forecast && (
                      <span style={{ fontSize: '12px', fontWeight: 700, padding: '2px 8px', borderRadius: '10px', background: '#ffedd5', color: '#c2410c' }}>
                        Dự báo {statsMonth || statsData.thoi_gian}
                      </span>
                    )}
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '13px', color: '#64748b' }}>
                      Đơn vị: <b>{statsIndicator === 'LST' ? '°C' : 'Chỉ số (0-1)'}</b>
                    </span>
                    <button
                      type="button"
                      onClick={handleExportStatsCsv}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '5px 10px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        color: '#0f172a',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                      title="Xuất bảng thống kê ra tệp CSV"
                    >
                      <Download size={13} />
                      <span>Xuất CSV</span>
                    </button>
                  </div>
                </div>

                {/* Table Scrollable Container */}
                <div style={{ flex: 1, overflowX: 'auto', overflowY: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px', textAlign: 'right' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', color: '#64748b', borderBottom: '1.5px solid #e2e8f0', userSelect: 'none' }}>
                        <th
                          onClick={() => { setStatsSortCol('khu_vuc'); setStatsSortAsc(!statsSortAsc); }}
                          style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                        >
                          KHU VỰC {statsSortCol === 'khu_vuc' && (statsSortAsc ? '▲' : '▼')}
                        </th>
                        <th
                          onClick={() => { setStatsSortCol('tb'); setStatsSortAsc(!statsSortAsc); }}
                          style={{ padding: '10px 10px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap', color: '#0f172a' }}
                        >
                          TB {statsSortCol === 'tb' && (statsSortAsc ? '▲' : '▼')}
                        </th>
                        <th
                          onClick={() => { setStatsSortCol('min'); setStatsSortAsc(!statsSortAsc); }}
                          style={{ padding: '10px 8px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                        >
                          MIN {statsSortCol === 'min' && (statsSortAsc ? '▲' : '▼')}
                        </th>
                        <th
                          onClick={() => { setStatsSortCol('max'); setStatsSortAsc(!statsSortAsc); }}
                          style={{ padding: '10px 8px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                        >
                          MAX {statsSortCol === 'max' && (statsSortAsc ? '▲' : '▼')}
                        </th>
                        <th style={{ padding: '10px 8px', fontWeight: 700, whiteSpace: 'nowrap' }}>ĐỘ LỆCH</th>
                        <th
                          onClick={() => { setStatsSortCol('dien_tich_km2'); setStatsSortAsc(!statsSortAsc); }}
                          style={{ padding: '10px 10px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                        >
                          DIỆN TÍCH (KM²) {statsSortCol === 'dien_tich_km2' && (statsSortAsc ? '▲' : '▼')}
                        </th>
                        <th style={{ padding: '10px 10px', fontWeight: 700, whiteSpace: 'nowrap' }}>% DIỆN TÍCH</th>
                        <th style={{ padding: '10px 10px', fontWeight: 700, whiteSpace: 'nowrap', textAlign: 'center' }}>MỨC ĐỘ</th>
                        <th style={{ padding: '10px 14px', fontWeight: 700, whiteSpace: 'nowrap' }}>Δ CÙNG KỲ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {/* Dòng tổng hợp đặc biệt: Toàn TP.HCM */}
                      {statsData.city_summary && !statsSearchText && (
                        <tr style={{ background: '#f1f5f9', fontWeight: 700, color: '#0f172a', borderTop: '2px solid #cbd5e1', borderBottom: '2px solid #cbd5e1' }}>
                          <td style={{ padding: '10px 14px', textAlign: 'left', color: '#0891b2' }}>
                            {statsData.city_summary.khu_vuc}
                          </td>
                          <td style={{ padding: '10px 10px', color: '#ea580c' }}>
                            {statsData.city_summary.tb} {statsIndicator === 'LST' ? '°C' : ''}
                          </td>
                          <td style={{ padding: '10px 8px' }}>{statsData.city_summary.min}</td>
                          <td style={{ padding: '10px 8px' }}>{statsData.city_summary.max}</td>
                          <td style={{ padding: '10px 8px' }}>{statsData.city_summary.do_lech}</td>
                          <td style={{ padding: '10px 10px' }}>{statsData.city_summary.dien_tich_km2}</td>
                          <td style={{ padding: '10px 10px' }}>100%</td>
                          <td style={{ padding: '10px 10px', textAlign: 'center' }}>
                            <span style={{ padding: '2px 8px', borderRadius: '10px', fontSize: '12px', fontWeight: 700, background: '#e0f2fe', color: '#0369a1' }}>
                              ĐÔ THỊ
                            </span>
                          </td>
                          <td style={{ padding: '10px 14px', color: statsData.city_summary.delta_cung_ky >= 0 ? '#ef4444' : '#10b981' }}>
                            {statsData.city_summary.delta_cung_ky > 0 ? `+${statsData.city_summary.delta_cung_ky}` : statsData.city_summary.delta_cung_ky}
                          </td>
                        </tr>
                      )}

                      {/* Danh sách từng phường / xã */}
                      {(() => {
                        const items = getFilteredStatsItems().slice();

                        items.sort((a, b) => {
                          let va = a[statsSortCol];
                          let vb = b[statsSortCol];
                          if (typeof va === 'string') {
                            return statsSortAsc ? va.localeCompare(vb, 'vi') : vb.localeCompare(va, 'vi');
                          }
                          va = Number(va) || 0;
                          vb = Number(vb) || 0;
                          return statsSortAsc ? va - vb : vb - va;
                        });

                        if (items.length === 0) {
                          return (
                            <tr>
                              <td colSpan="9" style={{ padding: '30px', textAlign: 'center', color: '#94a3b8', fontStyle: 'italic' }}>
                                Không có phường/xã nào thỏa mãn điều kiện lọc {statsCondition !== 'ALL' ? `(${statsCondition === 'GTE' ? '≥' : '≤'} ${statsThreshold}${statsIndicator === 'LST' ? '°C' : ''})` : ''}.
                              </td>
                            </tr>
                          );
                        }

                        return items.map((row, idx) => {
                          const areaVal = Number(row.dien_tich_km2);
                          const areaFormatted = isNaN(areaVal) ? row.dien_tich_km2 : areaVal.toFixed(2);
                          const pctArea = row.phan_tram_dien_tich ? `${row.phan_tram_dien_tich}%` : `${row.phan_tram_nguy_co || 0}%`;

                          // Mức độ cảnh báo
                          const warn = row.muc_do_canh_bao || 'AN_TOAN';
                          const warnBadge = warn === 'CAO' ? (
                            <span style={{ padding: '2px 8px', borderRadius: '10px', fontSize: '12px', fontWeight: 700, background: '#fee2e2', color: '#b91c1c' }}>
                              NGUY CƠ CAO
                            </span>
                          ) : warn === 'TRUNG_BINH' ? (
                            <span style={{ padding: '2px 8px', borderRadius: '10px', fontSize: '12px', fontWeight: 700, background: '#fef3c7', color: '#b45309' }}>
                              CẢNH BÁO
                            </span>
                          ) : (
                            <span style={{ padding: '2px 8px', borderRadius: '10px', fontSize: '12px', fontWeight: 600, background: '#ecfdf5', color: '#047857' }}>
                              AN TOÀN
                            </span>
                          );

                          return (
                            <tr
                              key={row.id || idx}
                              style={{
                                borderBottom: '1px solid #f1f5f9',
                                transition: 'background 0.15s'
                              }}
                              onMouseEnter={(e) => e.currentTarget.style.background = '#f8fafc'}
                              onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                            >
                              <td style={{ padding: '8px 14px', textAlign: 'left', fontWeight: 600, color: '#334155' }}>
                                {row.khu_vuc}
                              </td>
                              <td style={{ padding: '8px 10px', fontWeight: 700, color: '#0f172a' }}>
                                {row.tb}
                              </td>
                              <td style={{ padding: '8px 8px', color: '#64748b' }}>{row.min}</td>
                              <td style={{ padding: '8px 8px', color: '#64748b' }}>{row.max}</td>
                              <td style={{ padding: '8px 8px', color: '#64748b' }}>{row.do_lech}</td>
                              <td style={{ padding: '8px 10px', color: '#475569', fontWeight: 500 }}>{areaFormatted}</td>
                              <td style={{ padding: '8px 10px', color: '#0284c7', fontWeight: 600 }}>{pctArea}</td>
                              <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                                {warnBadge}
                              </td>
                              <td style={{ padding: '8px 14px', fontWeight: 600, color: row.delta_cung_ky >= 0 ? '#ef4444' : '#10b981' }}>
                                {row.delta_cung_ky > 0 ? `+${row.delta_cung_ky}` : row.delta_cung_ky}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>

                {/* Footer Chú thích */}
                <div style={{ padding: '10px 20px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', fontSize: '13px', color: '#64748b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Dữ liệu tính toán từ 167 phường/xã TP.HCM. Bấm tiêu đề cột để sắp xếp.</span>
                  <span style={{ fontWeight: 600, color: '#0891b2' }}>
                    Hiển thị: {getFilteredStatsItems().length} / 167 phường/xã {statsCondition !== 'ALL' ? `(${statsCondition === 'GTE' ? '≥' : '≤'} ${statsThreshold}${statsIndicator === 'LST' ? '°C' : ''})` : ''}
                  </span>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* ================= TAB: CHUỖI THỜI GIAN (Time-series Dashboard theo Ảnh 1 & Ảnh 2) ================= */}
        {activeTab === 'timeseries' && (
          <div style={{ flex: 1, padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '18px', background: '#f8fafc' }}>

            {/* 1. KHỐI TRÊN: LST THÁNG CỤ THỂ QUA CÁC NĂM (Khớp hoàn toàn nửa trên Ảnh 2) */}
            <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 4px rgba(0,0,0,0.06)', padding: '20px 24px', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a', margin: '0 0 6px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>LST tháng {tsMonth} qua các năm · {tsData?.ten_khu_vuc || 'TP.HCM'}</span>
                  </h2>
                  <div style={{ fontSize: '15px', color: '#475569' }}>
                    {tsData?.insight_text || `Từ 2021 đến 2025 LST tháng ${tsMonth} đang tải...`}
                  </div>
                </div>

                {/* Bộ chọn Phường/Xã và Tháng */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {/* Chọn Phường / Xã */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '14px', color: '#64748b', fontWeight: 600 }}>Khu vực:</span>
                    <select
                      value={tsWardId}
                      onChange={(e) => setTsWardId(e.target.value)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '14px',
                        fontWeight: 600,
                        color: '#0f172a',
                        background: '#ffffff',
                        cursor: 'pointer',
                        maxWidth: '180px'
                      }}
                    >
                      <option value="">Toàn TP. Hồ Chí Minh</option>
                      {khuVucList
                        .slice()
                        .sort((a, b) => a.ten_khu_vuc.localeCompare(b.ten_khu_vuc, 'vi'))
                        .map(kv => (
                          <option key={kv.id} value={kv.id}>
                            {kv.ten_khu_vuc}
                          </option>
                        ))}
                    </select>
                  </div>

                  {/* Chọn Tháng */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '14px', color: '#64748b', fontWeight: 600 }}>Tháng:</span>
                    <select
                      value={tsMonth}
                      onChange={(e) => setTsMonth(Number(e.target.value))}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '14px',
                        fontWeight: 700,
                        color: '#0f172a',
                        background: '#ffffff',
                        cursor: 'pointer'
                      }}
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => (
                        <option key={m} value={m}>Tháng {m}</option>
                      ))}
                    </select>
                  </div>

                  {/* Nút chạy Dự báo tương lai cập nhật trực tiếp biểu đồ & xếp hạng */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingLeft: '8px', borderLeft: '1px solid #e2e8f0' }}>
                    <select
                      value={forecastTargetYear}
                      onChange={e => setForecastTargetYear(Number(e.target.value))}
                      style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #fdba74', fontSize: '13.5px', fontWeight: 600, background: '#fff7ed', color: '#9a3412', cursor: 'pointer' }}
                      title="Chọn năm đích cần dự báo tương lai"
                    >
                      <option value={2026}>Đến 2026</option>
                      <option value={2027}>Đến 2027</option>
                      <option value={2028}>Đến 2028</option>
                      <option value={2029}>Đến 2029</option>
                      <option value={2030}>Đến 2030</option>
                    </select>
                    <select
                      value={forecastModelName}
                      onChange={e => setForecastModelName(e.target.value)}
                      style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #fdba74', fontSize: '13.5px', fontWeight: 600, background: '#fff7ed', color: '#9a3412', cursor: 'pointer' }}
                      title="Mô hình dự báo tương lai"
                    >
                      <option value="GCN-LSTM">GCN-LSTM</option>
                      <option value="XGBoost">XGBoost</option>
                      <option value="Random Forest">Random Forest</option>
                      <option value="ARIMA">ARIMA</option>
                    </select>
                    <button
                      type="button"
                      disabled={forecastGenerating}
                      onClick={() => handleRunFutureForecast(forecastTargetYear, forecastModelName)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: 'none',
                        background: forecastGenerating ? '#fdba74' : 'linear-gradient(135deg, #ea580c, #f97316)',
                        color: '#ffffff',
                        fontSize: '13.5px',
                        fontWeight: 700,
                        cursor: forecastGenerating ? 'wait' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <Sparkles size={13} />
                      {forecastGenerating ? 'Đang dự báo...' : 'Dự báo tương lai'}
                    </button>
                  </div>
                </div>
              </div>

              {/* BIỂU ĐỒ LINE CHART SVG CHUỖI NĂM (2021 -> 2027) */}
              <div style={{ position: 'relative', width: '100%', height: '240px', marginTop: '16px' }}>
                {(() => {
                  const items = tsData?.years_data || [];
                  if (items.length === 0) {
                    return <div style={{ color: '#94a3b8', textAlign: 'center', paddingTop: '80px' }}>{tsData ? 'Chưa có dữ liệu LST trong CSDL cho lựa chọn này. Hãy nạp CSV ở tab Dữ liệu.' : 'Đang tải biểu đồ...'}</div>;
                  }

                  const minLST = Math.floor(Math.min(...items.map(i => i.lst)) * 2) / 2 - 0.5;
                  const maxLST = Math.ceil(Math.max(...items.map(i => i.lst)) * 2) / 2 + 0.5;
                  const svgWidth = 860;
                  const svgHeight = 200;
                  const padLeft = 45;
                  const padRight = 30;
                  const padTop = 15;
                  const padBottom = 30;

                  const getX = (idx) => padLeft + (idx / Math.max(1, items.length - 1)) * (svgWidth - padLeft - padRight);
                  const getY = (val) => padTop + (1 - (val - minLST) / (maxLST - minLST)) * (svgHeight - padTop - padBottom);

                  // Chia làm 2 path: Quá khứ (nét liền xanh đậm #0f766e) & Tương lai (nét đứt cam đỏ #ea580c)
                  const pastPoints = [];
                  const futurePoints = [];

                  items.forEach((item, idx) => {
                    const pt = { x: getX(idx), y: getY(item.lst), item, idx };
                    if (!item.is_forecast) {
                      pastPoints.push(pt);
                    } else {
                      if (futurePoints.length === 0 && pastPoints.length > 0) {
                        futurePoints.push(pastPoints[pastPoints.length - 1]); // Nối điểm giáp ranh 2025
                      }
                      futurePoints.push(pt);
                    }
                  });

                  const pastD = pastPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                  const futureD = futurePoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

                  const yTicks = [minLST, (minLST + maxLST) / 2, maxLST];

                  return (
                    <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                      {/* Grid ngang & Nhãn trục Y */}
                      {yTicks.map(t => {
                        const yPos = getY(t);
                        return (
                          <g key={t}>
                            <line x1={padLeft} y1={yPos} x2={svgWidth - padRight} y2={yPos} stroke="#e2e8f0" strokeDasharray="3 3" />
                            <text x={padLeft - 8} y={yPos + 4} textAnchor="end" fontSize="11" fill="#64748b" fontWeight="500">
                              {t.toFixed(1).replace('.', ',')}
                            </text>
                          </g>
                        );
                      })}

                      {/* Trục X nhãn năm */}
                      {items.map((it, idx) => {
                        const xPos = getX(idx);
                        return (
                          <g key={it.nam}>
                            <line x1={xPos} y1={svgHeight - padBottom} x2={xPos} y2={svgHeight - padBottom + 4} stroke={it.is_forecast ? '#ea580c' : '#94a3b8'} />
                            <text x={xPos} y={svgHeight - padBottom + 16} textAnchor="middle" fontSize="11" fontWeight={it.is_forecast ? '700' : '500'} fill={it.is_forecast ? '#ea580c' : '#64748b'}>
                              {it.nam}{it.is_forecast ? '*' : ''}
                            </text>
                          </g>
                        );
                      })}

                      {/* Đường quá khứ (Nét liền màu xanh lục đậm #0d9488) */}
                      {pastD && <path d={pastD} fill="none" stroke="#0f766e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}

                      {/* Đường dự báo (Nét đứt màu cam gạch #ea580c) */}
                      {futureD && <path d={futureD} fill="none" stroke="#ea580c" strokeWidth="2.5" strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round" />}

                      {/* Các điểm tròn (dots) */}
                      {items.map((it, idx) => {
                        const cx = getX(idx);
                        const cy = getY(it.lst);
                        const isFc = it.is_forecast;
                        const isHovered = tsHoverPoint?.nam === it.nam;

                        return (
                          <g key={it.nam} style={{ cursor: 'pointer' }} onMouseEnter={() => setTsHoverPoint(it)} onMouseLeave={() => setTsHoverPoint(null)}>
                            <circle
                              cx={cx}
                              cy={cy}
                              r={isHovered ? 6 : 4}
                              fill={isFc ? '#ea580c' : '#0f766e'}
                              stroke="#ffffff"
                              strokeWidth={2}
                            />
                            {isHovered && (
                              <g>
                                <rect x={cx - 38} y={cy - 28} width="76" height="22" rx="4" fill="#1e293b" />
                                <text x={cx} y={cy - 14} textAnchor="middle" fontSize="11" fill="#ffffff" fontWeight="700">
                                  {it.lst}°C ({it.nam})
                                </text>
                              </g>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  );
                })()}
              </div>
            </div>

            {/* 2. KHỐI DƯỚI: CHIA 2 CỘT (Khớp nửa dưới Ảnh 2) */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.45fr 1fr', gap: '20px', flexShrink: 0, alignItems: 'stretch' }}>

              {/* CỘT TRÁI: LST THEO THÁNG (CHUỖI LIÊN TỤC 12 THÁNG/NĂM CÓ DẢI BÓNG DỰ BÁO) */}
              <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 4px rgba(0,0,0,0.06)', padding: '20px', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                    LST theo tháng · {tsData?.ten_khu_vuc || 'TP.HCM'}
                  </h3>
                  <span style={{ fontSize: '13px', color: '#94a3b8' }}>Bấm vào biểu đồ để chọn tháng</span>
                </div>

                {/* SVG Line Chart Monthly Cycle */}
                <div style={{ position: 'relative', width: '100%', height: '270px', marginTop: '8px', flexShrink: 0 }}>
                  {(() => {
                    const series = tsData?.monthly_series || [];
                    if (series.length === 0) return <div style={{ color: '#94a3b8', textAlign: 'center', paddingTop: '60px' }}>{tsData ? 'Chưa có dữ liệu chuỗi thời gian.' : 'Đang nạp chuỗi thời gian...'}</div>;

                    const allVals = series.flatMap(x => [x.lst_obs, x.lst_forecast, x.lst_scenario, x.upper_bound, x.lower_bound]).filter(v => v !== null && v !== undefined);
                    const minVal = Math.floor(Math.min(...allVals)) - 1;
                    const maxVal = Math.ceil(Math.max(...allVals)) + 1;
                    const yStep = Math.max(1, Math.round((maxVal - minVal) / 5));
                    const yTickList = [];
                    for (let t = Math.ceil(minVal); t <= maxVal; t += yStep) yTickList.push(t);
                    const w = 680;
                    const h = 230;
                    const pL = 38;
                    const pR = 20;
                    const pT = 18;
                    const pB = 34;

                    const tOf = (i) => (series[i].nam - series[0].nam) * 12 + series[i].thang - 1;
                    const tMax = Math.max(1, tOf(series.length - 1));
                    const getX = (idx) => pL + (tOf(idx) / tMax) * (w - pL - pR);
                    const getY = (val) => pT + (1 - (val - minVal) / (maxVal - minVal)) * (h - pT - pB);

                    // Phân chia dữ liệu Hiện trạng (trước 2026) và Dự báo (từ 2026 trở đi)
                    const obsPts = [];
                    const fcPts = [];
                    const scPts = [];
                    const upperPts = [];
                    const lowerPts = [];

                    series.forEach((it, idx) => {
                      const x = getX(idx);
                      if (it.lst_obs !== null) {
                        obsPts.push(`${obsPts.length === 0 ? 'M' : 'L'} ${x} ${getY(it.lst_obs)}`);
                      }
                      if (it.lst_forecast !== null) {
                        fcPts.push(`${fcPts.length === 0 ? 'M' : 'L'} ${x} ${getY(it.lst_forecast)}`);
                      }
                      if (it.lst_scenario !== null) {
                        scPts.push(`${scPts.length === 0 ? 'M' : 'L'} ${x} ${getY(it.lst_scenario)}`);
                      }
                      if (it.upper_bound !== null && it.lower_bound !== null) {
                        upperPts.push(`${x},${getY(it.upper_bound)}`);
                        lowerPts.unshift(`${x},${getY(it.lower_bound)}`);
                      }
                    });

                    // Vị trí vạch ngăn "dự báo"
                    const fcStartIdx = series.findIndex(s => s.lst_forecast !== null && s.lst_obs === null);
                    const hasFc = fcStartIdx >= 0;
                    const fcStartX = hasFc ? getX(fcStartIdx) : w - pR;

                    return (
                      <>
                        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                          {/* Vùng bóng dự báo đỏ nhạt (Forecast Shaded Zone) */}
                          {hasFc && <rect x={fcStartX} y={pT} width={w - pR - fcStartX} height={h - pT - pB} fill="rgba(239, 68, 68, 0.08)" />}
                          {hasFc && <line x1={fcStartX} y1={pT} x2={fcStartX} y2={h - pB} stroke="#ea580c" strokeWidth="1.5" />}
                          {hasFc && <text x={fcStartX + 6} y={pT + 12} fontSize="11" fill="#ea580c" fontWeight="600">dự báo</text>}

                          {/* Dải bóng tin cậy confidence band */}
                          {upperPts.length > 0 && (
                            <polygon
                              points={`${upperPts.join(' ')} ${lowerPts.join(' ')}`}
                              fill="rgba(234, 88, 12, 0.15)"
                            />
                          )}

                          {/* Đường lưới ngang Y */}
                          {yTickList.map(t => {
                            const yPos = getY(t);
                            return (
                              <g key={t}>
                                <line x1={pL} y1={yPos} x2={w - pR} y2={yPos} stroke="#f1f5f9" />
                                <text x={pL - 6} y={yPos + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
                                  {t}
                                </text>
                              </g>
                            );
                          })}

                          {/* Đường Hiện trạng GEE (Xanh đậm #0f766e) */}
                          <path d={obsPts.join(' ')} fill="none" stroke="#0f766e" strokeWidth="2" strokeLinecap="round" />

                          {/* Đường Dự báo AI GCN-LSTM (Đỏ cam nét đứt) */}
                          <path d={fcPts.join(' ')} fill="none" stroke="#ea580c" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />

                          {/* Đường Giả lập kịch bản (Xanh rêu nét đứt) */}
                          <path d={scPts.join(' ')} fill="none" stroke="#16a34a" strokeWidth="1.8" strokeDasharray="3 3" />

                          {/* Nhãn năm trục X (tự động theo toàn bộ chuỗi năm gồm cả dự báo tương lai) */}
                          {Array.from(new Set(series.map(s => s.nam))).sort((a, b) => a - b).map(yr => {
                            const idx = series.findIndex(s => s.nam === yr);
                            if (idx < 0) return null;
                            const x = getX(idx);
                            const isFcYear = yr > 2025;
                            return (
                              <text key={yr} x={x} y={h - pB + 16} textAnchor="middle" fontSize="10" fontWeight={isFcYear ? '700' : '500'} fill={isFcYear ? '#ea580c' : '#64748b'}>
                                {yr}
                              </text>
                            );
                          })}

                          {/* Điểm tương tác Hover & Vạch chỉ định */}
                          {tsMonthlyHover && (
                            <g pointerEvents="none">
                              <line
                                x1={tsMonthlyHover.x}
                                y1={pT}
                                x2={tsMonthlyHover.x}
                                y2={h - pB}
                                stroke="#0284c7"
                                strokeWidth="1.2"
                                strokeDasharray="3 3"
                                opacity="0.75"
                              />
                              <circle
                                cx={tsMonthlyHover.x}
                                cy={tsMonthlyHover.y}
                                r="5"
                                fill="#ea580c"
                                stroke="#ffffff"
                                strokeWidth="2"
                              />
                            </g>
                          )}

                          {/* Vùng bắt sự kiện chuột cho từng mốc tháng */}
                          {series.map((it, idx) => {
                            const x = getX(idx);
                            const val = it.lst_obs !== null ? it.lst_obs : (it.lst_forecast !== null ? it.lst_forecast : it.lst_scenario);
                            if (val === null || val === undefined) return null;
                            const y = getY(val);
                            return (
                              <circle
                                key={idx}
                                cx={x}
                                cy={y}
                                r={8}
                                fill="transparent"
                                style={{ cursor: 'pointer' }}
                                onMouseEnter={() => setTsMonthlyHover({ ...it, idx, x, y, val })}
                                onMouseLeave={() => setTsMonthlyHover(null)}
                                onClick={() => { if (it.thang) setTsMonth(it.thang); }}
                              />
                            );
                          })}
                        </svg>
                        {/* Tooltip khi di chuột: Thứ nhất là nhiệt độ, Thứ 2 là tháng */}
                        {tsMonthlyHover && (
                          <div
                            style={{
                              position: 'absolute',
                              left: `${(tsMonthlyHover.x / w) * 100}%`,
                              top: `${(tsMonthlyHover.y / h) * 100}%`,
                              transform: 'translate(-50%, -120%)',
                              pointerEvents: 'none',
                              background: 'rgba(15, 23, 42, 0.94)',
                              backdropFilter: 'blur(6px)',
                              border: '1.5px solid #38bdf8',
                              borderRadius: '8px',
                              padding: '6px 12px',
                              boxShadow: '0 8px 20px rgba(0,0,0,0.28)',
                              zIndex: 30,
                              textAlign: 'center',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {/* 1. Nhiệt độ */}
                            <div style={{ fontSize: '15px', fontWeight: 800, color: '#f97316', lineHeight: 1.2 }}>
                              {tsMonthlyHover.val} °C
                            </div>
                            {/* 2. Tháng */}
                            <div style={{ fontSize: '11.5px', color: '#e2e8f0', marginTop: '2px', fontWeight: 600 }}>
                              Tháng {tsMonthlyHover.thang < 10 ? `0${tsMonthlyHover.thang}` : tsMonthlyHover.thang}/{tsMonthlyHover.nam}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                {/* Chú giải đường line */}
                <div style={{ display: 'flex', gap: '16px', fontSize: '13px', color: '#64748b', marginTop: '12px', justifyContent: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <div style={{ width: '16px', height: '3px', background: '#0f766e', borderRadius: '2px' }} />
                    <span>Hiện trạng GEE</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <div style={{ width: '16px', height: '0px', borderTop: '2px dashed #ea580c' }} />
                    <span style={{ color: '#ea580c', fontWeight: 600 }}>Dự báo AI ({tsData?.forecast_model || forecastModelName})</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <div style={{ width: '16px', height: '0px', borderTop: '2px dashed #16a34a' }} />
                    <span>Giả lập kịch bản</span>
                  </div>
                </div>
              </div>

              {/* CỘT PHẢI: XẾP HẠNG PHƯỜNG / XÃ (Làm lại kỹ theo Ảnh 4) */}
              <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 4px rgba(0,0,0,0.06)', padding: '20px', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <BarChart3 size={16} color="#0891b2" />
                    <span>Xếp hạng phường/xã</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTsRankingOrder(prev => prev === 'DESC' ? 'ASC' : 'DESC')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: '#f8fafc',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: '#0891b2',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                    title="Bấm để chuyển đổi giữa 15 phường nóng nhất và 15 phường mát nhất"
                  >
                    <ArrowUpDown size={12} />
                    <span>{tsRankingOrder === 'DESC' ? 'Xem mát nhất' : 'Xem nóng nhất'}</span>
                  </button>
                </div>
                <div style={{ fontSize: '13px', color: '#64748b', marginBottom: '16px' }}>
                  LST trung bình {tsData?.forecast_period || `tháng ${tsMonth.toString().padStart(2, '0')}/2025, Hiện trạng (${tsRankingOrder === 'DESC' ? '15 phường/xã nóng nhất' : '15 phường/xã mát nhất'})`}
                </div>

                {/* Danh sách thanh progress bar xếp hạng */}
                <div style={{ flex: 1, maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '4px' }}>
                  {tsLoading && (
                    <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', fontSize: '14px' }}>
                      <div className="spinner" style={{ width: '16px', height: '16px', margin: '0 auto 8px auto' }} />
                      Đang cập nhật bảng xếp hạng...
                    </div>
                  )}
                  {!tsLoading && (tsData?.rankings || []).length === 0 && (
                    <div style={{ color: '#94a3b8', fontSize: '14px', padding: '20px', textAlign: 'center' }}>
                      Chưa có dữ liệu phường/xã cho tháng này.
                    </div>
                  )}
                  {!tsLoading && (tsData?.rankings || []).map((rk, idx) => {
                    const rankNum = rk.rank || (idx + 1);
                    const rankBg = rankNum === 1 ? '#f59e0b' : rankNum === 2 ? '#94a3b8' : rankNum === 3 ? '#d97706' : '#e2e8f0';
                    const rankColor = rankNum <= 3 ? '#ffffff' : '#475569';

                    // Màu thanh bar theo dải nhiệt độ thực tế
                    let barColor = '#38bdf8';
                    if (rk.lst >= 37.0) barColor = '#ea580c';
                    else if (rk.lst >= 35.5) barColor = '#f97316';
                    else if (rk.lst >= 34.0) barColor = '#eab308';
                    else if (rk.lst >= 32.0) barColor = '#60a5fa';
                    else barColor = '#34d399';

                    return (
                      <div
                        key={rk.id || rk.name || idx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          fontSize: '14px',
                          gap: '8px',
                          padding: '3px 0'
                        }}
                      >
                        {/* Huy hiệu thứ hạng */}
                        <span
                          style={{
                            width: '22px',
                            height: '22px',
                            borderRadius: '50%',
                            background: rankBg,
                            color: rankColor,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '12px',
                            fontWeight: 700,
                            flexShrink: 0
                          }}
                        >
                          #{rankNum}
                        </span>

                        {/* Tên phường/xã */}
                        <span
                          style={{
                            width: '95px',
                            fontWeight: 600,
                            color: '#334155',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                          title={rk.name}
                        >
                          {rk.name}
                        </span>

                        {/* Thanh Progress */}
                        <div style={{ flex: 1, height: '8px', background: '#f1f5f9', borderRadius: '4px', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${rk.pct}%`,
                              height: '100%',
                              background: barColor,
                              borderRadius: '4px',
                              transition: 'width 0.4s ease'
                            }}
                          />
                        </div>

                        {/* Điểm số LST kèm đơn vị */}
                        <span style={{ width: '58px', textAlign: 'right', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap' }}>
                          {rk.lst} <span style={{ fontSize: '12px', fontWeight: 500, color: '#64748b' }}>°C</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>

            {/* 3. KHỐI GIẢ LẬP KỊCH BẢN BIẾN ĐỔI MÔI TRƯỜNG (SIMULATION) */}
            <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #bbf7d0', boxShadow: '0 1px 4px rgba(0,0,0,0.05)', padding: '16px 22px', flexShrink: 0, position: 'relative', zIndex: 2 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
                <div>
                  <h3 style={{ fontSize: '15.5px', fontWeight: 700, color: '#166534', margin: '0 0 4px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>🌿 Giả lập kịch bản biến đổi môi trường (SIMULATION)</span>
                  </h3>
                  <div style={{ fontSize: '13.5px', color: '#475569' }}>
                    Điều chỉnh tỷ lệ tăng/giảm mảng xanh (NDVI) và mặt nước/độ ẩm để mô phỏng tác động giảm nhiệt Đảo nhiệt đô thị (vẽ đường xanh lá nét đứt trên biểu đồ).
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '170px' }}>
                    <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#15803d' }}>
                      Thay đổi NDVI (Cây xanh): {simNdviPct > 0 ? `+${simNdviPct}%` : `${simNdviPct}%`}
                    </label>
                    <input
                      type="range"
                      min="-30"
                      max="50"
                      step="5"
                      value={simNdviPct}
                      onChange={e => setSimNdviPct(Number(e.target.value))}
                      style={{ accentColor: '#16a34a' }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '170px' }}>
                    <label style={{ fontSize: '12.5px', fontWeight: 700, color: '#0369a1' }}>
                      Thay đổi Mặt nước/Độ ẩm: {simWaterPct > 0 ? `+${simWaterPct}%` : `${simWaterPct}%`}
                    </label>
                    <input
                      type="range"
                      min="-20"
                      max="40"
                      step="5"
                      value={simWaterPct}
                      onChange={e => setSimWaterPct(Number(e.target.value))}
                      style={{ accentColor: '#0284c7' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      disabled={simLoading}
                      onClick={() => handleRunScenarioSimulation(false)}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: 'none',
                        background: simLoading ? '#86efac' : '#16a34a',
                        color: '#ffffff',
                        fontSize: '13.5px',
                        fontWeight: 700,
                        cursor: simLoading ? 'wait' : 'pointer'
                      }}
                    >
                      {simLoading ? 'Đang mô phỏng...' : 'Chạy giả lập kịch bản'}
                    </button>
                    <button
                      type="button"
                      disabled={simLoading}
                      onClick={() => handleRunScenarioSimulation(true)}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        color: '#475569',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Xóa đường giả lập
                    </button>
                  </div>
                </div>
              </div>
              {simResult && (
                <div style={{ marginTop: '10px', padding: '10px 14px', borderRadius: '8px', background: '#f0fdf4', border: '1px solid #86efac', fontSize: '13.5px', color: '#14532d', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <span>✅ {simResult.description}</span>
                  <span style={{ fontWeight: 700 }}>ΔLST: {simResult.delta_lst > 0 ? `+${simResult.delta_lst}` : simResult.delta_lst}°C · Giảm UHI: {simResult.uhi_pct_reduction}%</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 2: AI TRAINING LAB ================= */}
        {activeTab === 'training' && (() => {
          const fm = (v, suf = '') => (v === null || v === undefined ? '—' : `${v}${suf}`);
          const tr = trainingResult;
          const saved = tienXuLyList && tienXuLyList.length > 0 ? tienXuLyList[0] : null;
          const trainEnd = tr?.split?.train_end || (saved ? String(saved.ngay_ket_thuc_train).substring(0, 10) : '2023-12-31');
          const valEnd = tr?.split?.val_end || (saved ? String(saved.ngay_ket_thuc_val).substring(0, 10) : '2024-12-31');
          const rows = tr?.split?.rows;
          const totalRows = rows ? rows.train + rows.val + rows.test : 0;
          const pct = (n) => (totalRows ? Math.round((n / totalRows) * 100) : null);
          const skill = tr?.skill_vs_climatology_pct;
          const verdictCls = skill === null || skill === undefined ? 'weak' : skill >= 10 ? 'good' : skill > 0 ? 'weak' : 'bad';
          const metricRow = (label, m, hl) => (
            <tr className={hl ? 'hl' : ''} key={label}>
              <td>{label}</td>
              <td className="dsx-mono">{fm(m?.mae)}</td>
              <td className="dsx-mono">{fm(m?.rmse)}</td>
              <td className="dsx-mono">{fm(m?.r2)}</td>
              <td className="dsx-mono">{fm(m?.mape, '%')}</td>
              <td className="dsx-mono">{fm(m?.n)}</td>
            </tr>
          );
          const metricTable = (title, which) => (
            <div>
              <div className="dsx-sub" style={{ marginBottom: 8 }}><span>{title}</span></div>
              <div className="dsx-table-wrap" style={{ maxHeight: 'none' }}>
                <table className="dsx-table">
                  <thead><tr><th>Mô hình</th><th>MAE °C</th><th>RMSE °C</th><th>R²</th><th>MAPE</th><th>Số mẫu</th></tr></thead>
                  <tbody>
                    {metricRow(tr.model, which === 'val' ? tr.val_metrics : tr.test_metrics, true)}
                    {metricRow('Climatology (cơ sở)', tr.baselines?.climatology?.[which])}
                    {metricRow('Persistence (cơ sở)', tr.baselines?.persistence?.[which])}
                  </tbody>
                </table>
              </div>
            </div>
          );
          return (
            <div className="dsx">
              <div className="dsx-wrap">
                <div className="dsx-head">
                  <div>
                    <h1>Huấn luyện AI</h1>
                    <p>Chọn mô hình và cách tiền xử lý, rồi so với hai mô hình cơ sở để biết AI có thật sự tốt hơn đoán theo mùa.</p>
                  </div>
                </div>

                <div className="dsx-split-train">
                  {/* ---- Cấu hình ---- */}
                  <section className="dsx-card">
                    <h2>Cấu hình</h2>
                    <div className="dsx-field">
                      <label htmlFor="t-model">Mô hình dự báo</label>
                      <select id="t-model" className="dsx-select" value={selectedModelId} onChange={e => setSelectedModelId(e.target.value)}>
                        {modelsList.map(m => <option key={m.ma_model} value={m.ma_model}>{m.ten_model} ({m.loai_model})</option>)}
                      </select>
                    </div>
                    <div className="dsx-field">
                      <label htmlFor="t-miss">Xử lý giá trị thiếu</label>
                      <select id="t-miss" className="dsx-select" value={missingStrategy} onChange={e => setMissingStrategy(e.target.value)}>
                        <option value="Noi_suy_tuyen_tinh">Điền theo giá trị kỳ trước</option>
                        <option value="Loai_bo">Loại bỏ hàng thiếu</option>
                      </select>
                    </div>
                    <div className="dsx-field">
                      <label htmlFor="t-out">Xử lý ngoại lai (ngưỡng tính trên Train)</label>
                      <select id="t-out" className="dsx-select" value={outlierStrategy} onChange={e => setOutlierStrategy(e.target.value)}>
                        <option value="IQR">Tứ phân vị (IQR 1.5x)</option>
                        <option value="Z-score">Z-score (&gt; 3 std)</option>
                        <option value="Nguong_hop_ly">Ngưỡng vật lý 15–60 °C</option>
                      </select>
                    </div>
                    <div className="dsx-field">
                      <label htmlFor="t-norm">Chuẩn hóa đặc trưng (fit trên Train)</label>
                      <select id="t-norm" className="dsx-select" value={normMethod} onChange={e => setNormMethod(e.target.value)}>
                        <option value="Min-Max">Min-Max [0, 1]</option>
                        <option value="Z-score">Z-score</option>
                        <option value="Khong">Không chuẩn hóa</option>
                      </select>
                    </div>

                    <div className="dsx-note">
                      <b>Chia tập theo thời gian</b><br />
                      Train đến {trainEnd}, Val đến {valEnd}, Test sau đó.
                      {rows && <><br />Số dòng có LST đo thật: Train {rows.train}, Val {rows.val}, Test {rows.test}{totalRows ? ` (${pct(rows.train)}% / ${pct(rows.val)}% / ${pct(rows.test)}%)` : ''}.</>}
                      <br />Mốc chia chỉnh ở tab Nạp dữ liệu &amp; Tiền xử lý.
                    </div>

                    {!isAdmin && (
                      <div className="dsx-note" style={{ color: '#92400e', background: '#fffbeb', borderColor: '#fde68a' }}>
                        <Lock size={16} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                        Chỉ Quản trị viên (ADMIN) mới được chạy huấn luyện.
                      </div>
                    )}
                    {trainingError && (
                      <div className="dsx-note" style={{ color: '#991b1b', background: '#fef2f2', borderColor: '#fecaca' }}>
                        ⚠️ {trainingError}
                      </div>
                    )}
                    <button className="dsx-btn primary" onClick={handleStartTraining} disabled={trainingLoading || !isAdmin} title={isAdmin ? 'Chạy huấn luyện và đánh giá' : 'Yêu cầu quyền ADMIN'}>
                      {isAdmin ? <Sparkles size={18} /> : <Lock size={18} />}
                      {trainingLoading ? 'Đang huấn luyện...' : 'Huấn luyện và đánh giá'}
                    </button>
                  </section>

                  {/* ---- Kết quả ---- */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
                    {tr ? (
                      <section className="dsx-card">
                        <h2>
                          {tr.model} <small>Lần chạy #{tr.ma_training} · {tr.execution_seconds}s</small>
                        </h2>

                        <div className={`dsx-verdict ${verdictCls}`}>
                          {skill === null || skill === undefined ? 'Chưa đủ dữ liệu để so với Climatology.'
                            : skill > 0 ? <>So với Climatology (chỉ dùng trung bình khu vực theo tháng), MAE trên tập Test <b>giảm {skill}%</b>.</>
                              : <>MAE trên tập Test <b>không tốt hơn</b> Climatology ({skill}%).</>}
                        </div>
                        {tr.warnings?.length > 0 && (
                          <ul className="dsx-warns">{tr.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
                        )}

                        {metricTable('Tập Test (độc lập)', 'test')}
                        {metricTable('Tập Validation', 'val')}

                        {tr.series?.length > 1 && (
                          <div>
                            <div className="dsx-sub" style={{ marginBottom: 8 }}><span>LST trung bình tập Test: thực tế và dự báo</span></div>
                            <div className="dsx-legend" style={{ justifyContent: 'flex-start', gap: 18 }}>
                              <span><i className="dsx-line" style={{ background: '#0f172a' }} /> Thực tế</span>
                              <span><i className="dsx-line" style={{ background: '#1e40af' }} /> Dự báo</span>
                              <span><i className="dsx-line" style={{ background: '#94a3b8' }} /> Climatology</span>
                            </div>
                            <PredChart series={tr.series} />
                          </div>
                        )}

                        {(tr.scatter?.length > 0 || tr.feature_importances?.length > 0) && (
                          <div className="dsx-two">
                            <div>
                              {tr.feature_importances?.length > 0 && (
                                <>
                                  <div className="dsx-sub" style={{ marginBottom: 10 }}><span>Đặc trưng quan trọng nhất</span></div>
                                  <ImportanceBars items={tr.feature_importances} />
                                </>
                              )}
                            </div>
                            <ScatterPlot points={tr.scatter} />
                          </div>
                        )}

                        {tr.per_area?.length > 0 && (
                          <div>
                            <div className="dsx-sub" style={{ marginBottom: 8 }}><span>Khu vực sai số lớn nhất (MAE trên Test)</span></div>
                            <div className="dsx-table-wrap" style={{ maxHeight: 220 }}>
                              <table className="dsx-table">
                                <thead><tr><th>Khu vực</th><th>MAE °C</th><th>Số mẫu</th></tr></thead>
                                <tbody>{tr.per_area.map(a => <tr key={a.ma_khu_vuc}><td>{a.ma_khu_vuc}</td><td className="dsx-mono">{a.mae}</td><td className="dsx-mono">{a.n}</td></tr>)}</tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        <div className="dsx-note">
                          <b>Tiền xử lý đã áp dụng</b>
                          <div className="dsx-kv" style={{ marginTop: 8 }}>
                            <div><span>Giá trị thiếu</span><b>{tr.preprocessing?.missing_note}</b></div>
                            <div><span>Khoảng hợp lệ (tính trên Train)</span><b>{tr.preprocessing?.bounds?.[0]} đến {tr.preprocessing?.bounds?.[1]} °C</b></div>
                            <div><span>Ngoại lai Train / Val / Test</span><b>{tr.preprocessing?.outliers_by_split?.train} / {tr.preprocessing?.outliers_by_split?.val} / {tr.preprocessing?.outliers_by_split?.test}</b></div>
                            <div><span>Chuẩn hóa</span><b>{tr.preprocessing?.scaler?.method === 'min_max' ? `Min-Max (Train ${tr.preprocessing.scaler.min}–${tr.preprocessing.scaler.max} °C)` : tr.preprocessing?.scaler?.method === 'z_score' ? `Z-score (mean ${tr.preprocessing.scaler.mean}, std ${tr.preprocessing.scaler.std})` : 'Không'}</b></div>
                          </div>
                          {tr.details && <div style={{ marginTop: 8 }}>{tr.details}</div>}
                        </div>
                      </section>
                    ) : (
                      <section className="dsx-card">
                        <h2>Chưa có kết quả</h2>
                        <p className="dsx-text">
                          Bấm <b>Huấn luyện và đánh giá</b> để chạy một trong bốn mô hình: ARIMA, Random Forest, XGBoost hoặc GCN-LSTM.
                          Kết quả luôn đi kèm hai mô hình cơ sở (Climatology và Persistence) để thấy mô hình AI đóng góp thêm bao nhiêu.
                        </p>
                      </section>
                    )}

                    <section className="dsx-card">
                      <h2>Lịch sử huấn luyện <small>trung bình theo mô hình</small></h2>
                      <div className="dsx-table-wrap" style={{ maxHeight: 320 }}>
                        <table className="dsx-table">
                          <thead><tr><th>Mô hình</th><th>Tập</th><th>MAE</th><th>RMSE</th><th>R²</th><th>MAPE</th></tr></thead>
                          <tbody>
                            {benchmarkMetrics.slice(0, 12).map((b, idx) => (
                              <tr key={idx}>
                                <td>{b.ten_model}</td>
                                <td><span className="dsx-tag">{b.tap_danh_gia === 'Kiem_tra' ? 'Kiểm tra' : 'Kiểm định'}</span></td>
                                <td className="dsx-mono">{b.mae}</td>
                                <td className="dsx-mono">{b.rmse}</td>
                                <td className="dsx-mono">{b.r2}</td>
                                <td className="dsx-mono">{b.mape}%</td>
                              </tr>
                            ))}
                            {benchmarkMetrics.length === 0 && <tr><td colSpan={6} style={{ color: '#475569' }}>Chưa có lần huấn luyện nào.</td></tr>}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ================= TAB 3: BENCHMARK COMPARISON ================= */}
        {activeTab === 'comparison' && (() => {
          const testRows = benchmarkMetrics.filter(r => r.tap_danh_gia === 'Kiem_tra');
          const bestTestModel = testRows.length > 0
            ? testRows.reduce((best, cur) => (Number(cur.rmse) < Number(best.rmse) ? cur : best), testRows[0]).ten_model
            : null;
          const maxRmse = testRows.length > 0 ? Math.max(...testRows.map(r => Number(r.rmse) || 1), 1) : 1;
          const byModelTest = Object.fromEntries(testRows.map(r => [r.ten_model, r]));

          return (
          <div style={{ flex: 1, padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="glass-panel" style={{ flexShrink: 0 }}>
              <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="card-title">
                  <BarChart3 size={16} color="#22d3ee" />
                  Bảng So sánh Toàn diện 4 Mô hình AI (Benchmark Comparison)
                </span>
                <span style={{ fontSize: '13.5px', color: isAdmin ? '#34d399' : '#f59e0b', display: 'flex', alignItems: 'center', gap: '5px', background: 'rgba(255, 255, 255, 0.05)', padding: '3px 10px', borderRadius: '20px' }}>
                  {isAdmin ? <ShieldCheck size={14} /> : <Lock size={14} />}
                  {isAdmin ? 'Quyền ADMIN: Đầy đủ quyền điều chỉnh & tái huấn luyện' : 'Chế độ Khảo sát / Đánh giá (Chỉ xem)'}
                </span>
              </div>
              <div className="card-body" style={{ padding: 0 }}>
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Tên Mô hình</th>
                      <th>Thuật toán</th>
                      <th>Tập Đánh giá</th>
                      <th>MAE (Sai số tuyệt đối)</th>
                      <th>RMSE (Căn bậc 2 sai số)</th>
                      <th>R² (Hệ số tương quan)</th>
                      <th>MAPE (%)</th>
                      <th>Đánh giá Chuyên môn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmarkMetrics.map((row, idx) => {
                      const isBest = bestTestModel && row.ten_model === bestTestModel && row.tap_danh_gia === 'Kiem_tra';
                      return (
                        <tr key={idx} style={{ background: isBest ? 'rgba(6, 182, 212, 0.08)' : 'transparent' }}>
                          <td style={{ fontWeight: 700, color: isBest ? 'var(--accent-cyan)' : 'var(--text-main)' }}>
                            {row.ten_model} {isBest && '🏆 (Tốt nhất Test)'}
                          </td>
                          <td style={{ color: 'var(--text-muted)' }}>{row.loai_model}</td>
                          <td>{row.tap_danh_gia === 'Kiem_tra' ? 'Kiểm tra (Test)' : 'Kiểm định (Val)'}</td>
                          <td style={{ fontFamily: 'JetBrains Mono' }}>{row.mae} °C</td>
                          <td style={{ fontFamily: 'JetBrains Mono', fontWeight: 700, color: Number(row.rmse) < 3.0 ? '#10b981' : '#f59e0b' }}>
                            {row.rmse} °C
                          </td>
                          <td style={{ fontFamily: 'JetBrains Mono', color: Number(row.r2) >= 0 ? '#10b981' : '#ef4444', fontWeight: 700 }}>{row.r2}</td>
                          <td style={{ fontFamily: 'JetBrains Mono' }}>{row.mape}%</td>
                          <td style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                            {row.ten_model === 'GCN-LSTM'
                              ? 'Nắm bắt tương quan không gian đồ thị và phụ thuộc thời gian sâu.'
                              : row.ten_model === 'XGBoost'
                                ? 'Học máy tăng cường gradient rất nhanh trên đặc trưng bảng.'
                                : row.ten_model === 'Random Forest'
                                  ? 'Cây quyết định ensemble ổn định, chống nhiễu tốt.'
                                  : 'Mô hình tự hồi quy tuyến tính theo chuỗi trung bình toàn vùng.'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Biểu đồ trực quan so sánh sai số RMSE & MAE trên tập Test */}
            {testRows.length > 0 && (
              <div className="glass-panel" style={{ padding: '18px 20px' }}>
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a', marginBottom: '12px' }}>
                  Biểu đồ trực quan so sánh sai số RMSE &amp; MAE trên tập Kiểm tra (Test — càng thấp càng tốt)
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {testRows.map((r, i) => {
                    const rmsePct = Math.max(8, Math.min(100, (Number(r.rmse) / maxRmse) * 100));
                    const maePct = Math.max(6, Math.min(100, (Number(r.mae) / maxRmse) * 100));
                    const isBest = r.ten_model === bestTestModel;
                    return (
                      <div key={i} style={{ display: 'grid', gridTemplateColumns: '140px 1fr 180px', alignItems: 'center', gap: '12px', fontSize: '13.5px' }}>
                        <div style={{ fontWeight: 700, color: isBest ? '#0891b2' : '#334155' }}>
                          {r.ten_model} {isBest && '🏆'}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <div style={{ height: '10px', background: '#f1f5f9', borderRadius: '5px', overflow: 'hidden' }}>
                            <div style={{ width: `${rmsePct}%`, height: '100%', background: isBest ? '#0891b2' : '#f97316', borderRadius: '5px' }} />
                          </div>
                          <div style={{ height: '7px', background: '#f1f5f9', borderRadius: '4px', overflow: 'hidden' }}>
                            <div style={{ width: `${maePct}%`, height: '100%', background: '#10b981', borderRadius: '4px' }} />
                          </div>
                        </div>
                        <div style={{ fontFamily: 'JetBrains Mono', fontSize: '12.5px', color: '#475569', textAlign: 'right' }}>
                          RMSE: <b>{r.rmse}</b> · MAE: <b>{r.mae}</b>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Scientific Analysis Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
              {[
                { name: 'ARIMA', color: '#0891b2', type: 'Thống kê cổ điển', desc: 'Phù hợp chuỗi đơn biến trung bình vùng. Không tận dụng được tương quan không gian giữa các phường lân cận và biến phụ trợ (NDVI, TVDI).' },
                { name: 'Random Forest', color: '#f59e0b', type: 'Học máy Ensemble', desc: 'Xử lý tốt quan hệ phi tuyến giữa LST, trễ thời gian (lag1, lag2) và thảm thực vật (NDVI), ít nhạy cảm với ngoại lai.' },
                { name: 'XGBoost', color: '#ec4899', type: 'Gradient Boosting', desc: 'Tối ưu hóa hàm mất mát kèm chính quy hóa L1/L2 giúp học nhanh các đặc trưng khí hậu và mùa vụ theo từng phường/xã.' },
                { name: 'GCN-LSTM', color: 'var(--accent-sky)', type: 'Học sâu Không gian - Thời gian', desc: 'Kết hợp đồ thị k-NN kề không gian 168 khu vực (GCN) và mạng nhớ chuỗi thời gian (LSTM) để học đồng thời lan truyền nhiệt không gian.' }
              ].map((card) => {
                const m = byModelTest[card.name];
                const isBest = bestTestModel === card.name;
                return (
                  <div key={card.name} className="glass-panel" style={{ padding: '16px', border: isBest ? '1.5px solid #0891b2' : undefined }}>
                    <div style={{ fontSize: '15px', fontWeight: 700, color: card.color }}>
                      {card.name} {isBest && '🏆'}
                    </div>
                    <div style={{ fontSize: '13px', color: 'var(--text-dim)', margin: '4px 0 10px' }}>{card.type}</div>
                    <p style={{ fontSize: '14px', color: 'var(--text-muted)', lineHeight: '1.5', margin: '0 0 8px' }}>
                      {card.desc}
                    </p>
                    {m && (
                      <div style={{ fontSize: '12.5px', fontFamily: 'JetBrains Mono', color: '#0f172a', background: '#f8fafc', padding: '6px 8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                        Test: RMSE {m.rmse}°C · MAE {m.mae}°C · R² {m.r2}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          );
        })()}

        {/* ================= TAB 4: NẠP DỮ LIỆU & TIỀN XỬ LÝ (UPGRADED PREPROCESSING STUDIO) ================= */}
        {activeTab === 'datasets' && (
          <div className="dsx">
            <div className="dsx-wrap">

              {/* Tiêu đề + vai trò */}
              <div className="dsx-head">
                <div>
                  <h1>Nạp dữ liệu &amp; Tiền xử lý</h1>
                  <p>Dữ liệu LST, NDVI, TVDI của 167 phường xã TP.HCM (Landsat 8/9 và MODIS, chu kỳ 16 ngày).</p>
                </div>
                <div className="dsx-role">
                  {isAdmin ? (
                    <span className="dsx-pill ok">Quản trị viên: toàn quyền</span>
                  ) : (
                    <>
                      <span className="dsx-pill ro">Chỉ xem ({currentUser ? (currentUser.vai_tro === 'CHUYEN_GIA' ? 'Chuyên gia' : 'Người xem') : 'Khách'})</span>
                      <button className="dsx-btn" onClick={() => { setAuthMode('login'); setAuthOpen(true); }}>
                        <LogIn size={18} /> Đăng nhập ADMIN
                      </button>
                    </>
                  )}
                </div>
              </div>

              {prepAlert && (
                <div className={`dsx-alert ${prepAlert.type === 'success' ? 'success' : 'error'}`} role="status">
                  <span>{prepAlert.msg}</span>
                  <button onClick={() => setPrepAlert(null)} aria-label="Đóng thông báo">✕</button>
                </div>
              )}

              {/* KHỐI HƯỚNG DẪN THAO TÁC & QUY CHUẨN FILE CSV THEO ĐẶC TẢ ĐỀ ÁN */}
              <div style={{ background: '#ffffff', border: '1px solid #bfdbfe', borderRadius: '14px', padding: '20px', boxShadow: '0 2px 8px rgba(30, 64, 175, 0.06)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }} onClick={() => setShowDataGuide(!showDataGuide)}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1e40af' }}>
                      <BookOpen size={18} />
                    </div>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 700, color: '#1e3a8a' }}>
                        📖 Hướng dẫn thao tác &amp; Quy chuẩn tệp dữ liệu CSV (Theo tài liệu đặc tả đồ án)
                      </h3>
                      <p style={{ margin: '2px 0 0', fontSize: '13.5px', color: '#64748b' }}>
                        Quy trình 4 bước thực hiện tại màn hình này và định dạng chi tiết 10 cột dữ liệu đầu vào.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '5px 12px', fontSize: '13px', fontWeight: 600, color: '#334155', cursor: 'pointer' }}
                  >
                    {showDataGuide ? 'Thu gọn ▲' : 'Xem hướng dẫn ▼'}
                  </button>
                </div>

                {showDataGuide && (
                  <div style={{ marginTop: '16px', borderTop: '1px solid #e2e8f0', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {/* 1. Người dùng cần làm gì ở đây */}
                    <div>
                      <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#0f172a', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ background: '#1e40af', color: '#fff', borderRadius: '50%', width: '20px', height: '20px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px' }}>1</span>
                        <span>Quy trình 4 bước người dùng cần thực hiện tại màn hình này:</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
                        <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                          <b style={{ color: '#1e40af', fontSize: '13.5px' }}>Bước 1: Nạp CSV</b>
                          <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#475569', lineHeight: '1.4' }}>
                            Tải tệp CSV chuỗi thời gian vệ tinh lên hệ thống (hoặc bấm <i>Nạp nhanh vào CSDL</i>). Dữ liệu được ghi vào bảng <code>DATASET</code> và <code>DU_LIEU_CHI_SO</code>.
                          </p>
                        </div>
                        <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                          <b style={{ color: '#1e40af', fontSize: '13.5px' }}>Bước 2: Cấu hình Tiền xử lý</b>
                          <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#475569', lineHeight: '1.4' }}>
                            Chọn cách xử lý dữ liệu thiếu do mây (<i>Nội suy tuyến tính</i> / <i>Loại bỏ</i>), lọc nhiễu viễn thám (<i>Ngưỡng 60°C</i> / <i>Z-score</i>) và phương pháp chuẩn hóa.
                          </p>
                        </div>
                        <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                          <b style={{ color: '#1e40af', fontSize: '13.5px' }}>Bước 3: Chia tập thời gian</b>
                          <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#475569', lineHeight: '1.4' }}>
                            Chia tập theo thời gian: <b>Train 70%</b> (2021–2023), <b>Val 15%</b> (2024), <b>Test 15%</b> (2025). Tham số chuẩn hóa chỉ tính trên Train để <b>tránh rò rỉ dữ liệu</b>.
                          </p>
                        </div>
                        <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                          <b style={{ color: '#1e40af', fontSize: '13.5px' }}>Bước 4: Lưu &amp; Huấn luyện</b>
                          <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#475569', lineHeight: '1.4' }}>
                            Bấm <i>Thử trên CSDL thật</i> → Bấm <i>Lưu cấu hình</i> vào bảng <code>TIEN_XU_LY</code> → Bấm <i>Sang Huấn luyện AI</i> để chạy 4 mô hình (ARIMA, RF, XGB, GCN-LSTM).
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 2. Cấu trúc file CSV bao gồm những gì */}
                    <div>
                      <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#0f172a', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ background: '#1e40af', color: '#fff', borderRadius: '50%', width: '20px', height: '20px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px' }}>2</span>
                        <span>Cấu trúc tệp dữ liệu CSV chuẩn (Gồm 10 cột dữ liệu):</span>
                      </div>
                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                          <thead>
                            <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>
                              <th style={{ padding: '8px 12px', fontWeight: 700, color: '#1e293b' }}>Tên cột</th>
                              <th style={{ padding: '8px 12px', fontWeight: 700, color: '#1e293b' }}>Bắt buộc?</th>
                              <th style={{ padding: '8px 12px', fontWeight: 700, color: '#1e293b' }}>Kiểu dữ liệu</th>
                              <th style={{ padding: '8px 12px', fontWeight: 700, color: '#1e293b' }}>Ví dụ mẫu</th>
                              <th style={{ padding: '8px 12px', fontWeight: 700, color: '#1e293b' }}>Ý nghĩa &amp; Vai trò trong mô hình</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>ngay</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#fef2f2', color: '#dc2626', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px', fontWeight: 700 }}>Bắt buộc</span></td>
                              <td style={{ padding: '8px 12px' }}>Date (YYYY-MM-DD)</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>2023-04-15</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}>Ngày vệ tinh Landsat 8/9 hoặc MODIS chụp ảnh quan sát bề mặt.</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #f1f5f9', background: '#fafafa' }}>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>kinh_do</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#fef2f2', color: '#dc2626', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px', fontWeight: 700 }}>Bắt buộc</span></td>
                              <td style={{ padding: '8px 12px' }}>Float (WGS84)</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>106.6923</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}>Tọa độ kinh độ X (khoảng 106.35°E – 107.02°E khu vực TP.HCM).</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>vi_do</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#fef2f2', color: '#dc2626', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px', fontWeight: 700 }}>Bắt buộc</span></td>
                              <td style={{ padding: '8px 12px' }}>Float (WGS84)</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>10.7769</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}>Tọa độ vĩ độ Y (khoảng 10.35°N – 11.16°N khu vực TP.HCM).</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #f1f5f9', background: '#fafafa' }}>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>lst</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#fef2f2', color: '#dc2626', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px', fontWeight: 700 }}>Bắt buộc</span></td>
                              <td style={{ padding: '8px 12px' }}>Float (°C)</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', color: '#ea580c', fontWeight: 700 }}>34.8</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}><b>Biến mục tiêu dự báo:</b> Nhiệt độ bề mặt đất trích xuất từ Band 10 TIRS.</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>ndvi</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#ecfdf5', color: '#059669', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px', fontWeight: 600 }}>Khuyên dùng</span></td>
                              <td style={{ padding: '8px 12px' }}>Float [-1..1]</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>0.352</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}>Biến giải thích thảm thực vật (ảnh hưởng nghịch biến tới đảo nhiệt UHI).</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #f1f5f9', background: '#fafafa' }}>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>tvdi</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#ecfdf5', color: '#059669', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px', fontWeight: 600 }}>Khuyên dùng</span></td>
                              <td style={{ padding: '8px 12px' }}>Float [0..1]</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>0.584</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}>Biến giải thích khô hạn nhiệt độ - thực vật (không gian tam giác LST-NDVI).</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>luong_mua</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#f1f5f9', color: '#64748b', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px' }}>Tùy chọn</span></td>
                              <td style={{ padding: '8px 12px' }}>Float (mm)</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>12.5</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}>Biến khí tượng tích lũy hỗ trợ giải thích hạ nhiệt bề mặt mùa mưa.</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #f1f5f9', background: '#fafafa' }}>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>do_am_dat</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#f1f5f9', color: '#64748b', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px' }}>Tùy chọn</span></td>
                              <td style={{ padding: '8px 12px' }}>Float (%)</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>68.2</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}>Độ ẩm đất bề mặt ảnh hưởng trực tiếp đến bức xạ hồng ngoại.</td>
                            </tr>
                            <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>lop_phu_be_mat</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#f1f5f9', color: '#64748b', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px' }}>Tùy chọn</span></td>
                              <td style={{ padding: '8px 12px' }}>Chuỗi / Số</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>Do_thi</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}>Phân loại thảm phủ: Đô thị/Bê tông, Cây xanh, Mặt nước, Đất trống.</td>
                            </tr>
                            <tr>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>ma_khu_vuc</td>
                              <td style={{ padding: '8px 12px' }}><span style={{ background: '#f1f5f9', color: '#64748b', padding: '2px 6px', borderRadius: '4px', fontSize: '11.5px' }}>Tùy chọn</span></td>
                              <td style={{ padding: '8px 12px' }}>Integer</td>
                              <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>1</td>
                              <td style={{ padding: '8px 12px', color: '#475569' }}>Mã ID khu vực hành chính (1–168) liên kết không gian với bảng <code>KHU_VUC</code>.</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="dsx-grid">
                {/* ===== 1. Nạp dữ liệu ===== */}
                <section className="dsx-card">
                  <h2>1. Nạp dữ liệu <small>167 phường xã</small></h2>

                  <p className="dsx-text">
                    Tệp mẫu nghiên cứu gồm <b>1.150 dòng</b>, chuỗi dữ liệu không gian – thời gian 167 phường/xã TP.HCM, các cột:
                    {' '}<span className="dsx-mono">ngay, kinh_do, vi_do, lst, ndvi, tvdi, luong_mua, do_am_dat, lop_phu_be_mat, ma_khu_vuc</span>.
                  </p>

                  <div className="dsx-row">
                    <a className="dsx-btn primary" href="/dataset_lst_hcm_landsat_modis_2021_2025_nghiencuu.csv" download="dataset_lst_hcm_landsat_modis_2021_2025_nghiencuu.csv">
                      <Download size={18} /> Tải CSV (86 KB)
                    </a>
                    <button
                      type="button"
                      className="dsx-btn"
                      onClick={handleQuickLoadResearch}
                      disabled={quickLoadingResearch || !isAdmin}
                      title={isAdmin ? 'Nạp nhanh bộ dữ liệu nghiên cứu vào CSDL' : 'Yêu cầu quyền ADMIN'}
                    >
                      <Zap size={18} /> {quickLoadingResearch ? 'Đang nạp...' : 'Nạp nhanh vào CSDL'}
                    </button>
                  </div>

                  <div
                    className={`dsx-drop ${!isAdmin ? 'disabled' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (!isAdmin) setPrepAlert({ type: 'error', msg: 'Yêu cầu quyền ADMIN: chỉ Quản trị viên mới được nạp tệp dữ liệu.' });
                      else document.getElementById('hidden-csv-input')?.click();
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}
                  >
                    <input
                      id="hidden-csv-input"
                      type="file"
                      accept=".csv"
                      style={{ display: 'none' }}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => { handleUploadCsv(e.target.files?.[0]); e.target.value = ''; }}
                    />
                    <UploadCloud size={30} color="#1e40af" style={{ margin: '0 auto 8px' }} />
                    <strong>{uploadingDataset ? 'Đang tải dữ liệu lên CSDL...' : 'Chọn tệp CSV của bạn'}</strong>
                    <span>Cột bắt buộc: ngay, kinh_do, vi_do, lst (tối đa 50MB)</span>
                    <div className="dsx-row" style={{ justifyContent: 'center', marginTop: 14 }}>
                      <a
                        className="dsx-btn"
                        href={`${API_BASE}/datasets/csv-template`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <FileText size={18} /> Tải mẫu CSV
                      </a>
                    </div>
                  </div>

                  {csvReport && (
                    <div className="dsx-report">
                      <b>Báo cáo kiểm tra CSV:</b> {csvReport.dong_hop_le}/{csvReport.tong_dong} dòng hợp lệ, {csvReport.so_diem} điểm, {csvReport.ngay_dau} đến {csvReport.ngay_cuoi}.<br />
                      LST trung bình {csvReport.lst_tb} °C, thấp nhất {csvReport.lst_min} °C, cao nhất {csvReport.lst_max} °C.
                      {csvReport.cot_tuy_chon_thieu?.length > 0 && <><br />Thiếu cột tùy chọn: {csvReport.cot_tuy_chon_thieu.join(', ')}</>}
                      {csvReport.dong_bi_loai > 0 && (
                        <><br /><span style={{ color: '#b45309', fontWeight: 600 }}>
                          Đã loại {csvReport.dong_bi_loai} dòng: {Object.entries(csvReport.ly_do_bi_loai || {}).map(([k, v]) => `${k} (${v})`).join('; ')}
                        </span></>
                      )}
                    </div>
                  )}

                  <div>
                    <div className="dsx-sub">
                      <span>Bộ dữ liệu trong CSDL</span>
                      <button className="dsx-link" onClick={loadDatasets}><RefreshCw size={16} /> Làm mới</button>
                    </div>
                    <div className="dsx-table-wrap">
                      <table className="dsx-table">
                        <thead><tr><th>ID</th><th>Tên</th><th>Nguồn</th><th>Số dòng</th><th>LST TB</th></tr></thead>
                        <tbody>
                          {datasetsList.length > 0 ? datasetsList.map((ds) => (
                            <tr key={ds.ma_dataset}>
                              <td className="dsx-mono">#{ds.ma_dataset}</td>
                              <td style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }} title={ds.ten_dataset}>{ds.ten_dataset}</td>
                              <td>{ds.nguon_du_lieu}</td>
                              <td className="dsx-mono">{(ds.so_ban_ghi ?? 0).toLocaleString()}</td>
                              <td>{ds.lst_trung_binh ? `${ds.lst_trung_binh} °C` : '—'}</td>
                            </tr>
                          )) : (
                            <tr>
                              <td className="dsx-mono">#1</td>
                              <td>LST-NDVI-TVDI 167 phường xã TP.HCM</td>
                              <td>Landsat 8/9</td>
                              <td className="dsx-mono">10.080</td>
                              <td>34,06 °C</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </section>

                {/* ===== 2. Tiền xử lý ===== */}
                <section className="dsx-card">
                  <h2>2. Tiền xử lý <small>Mẫu thử 46 quan trắc</small></h2>

                  <div className="dsx-note">
                    Chuỗi LST tại <b>{currentPrepData.cfg.name}</b>: {currentPrepData.cfg.desc}.{' '}
                    Phát hiện <b className="bad">{currentPrepData.outlierCount} giá trị nhiễu</b>
                    {currentPrepData.outlierValues.length > 0 && <> ({currentPrepData.outlierValues.join(', ')})</>}
                    {' '}và <b className="warn">{currentPrepData.missingCount} ô thiếu do mây</b>.
                  </div>

                  <div className="dsx-controls">
                    <div className="dsx-field">
                      <label htmlFor="p-district">Khu vực</label>
                      <select id="p-district" className="dsx-select" value={prepDistrict} onChange={e => setPrepDistrict(e.target.value)}>
                        <option value="Quận 1">Quận 1 (Trung tâm)</option>
                        <option value="Tân Bình">Tân Bình (Sân bay)</option>
                        <option value="Thủ Đức">TP. Thủ Đức (Khu CNC)</option>
                        <option value="Bình Thạnh">Bình Thạnh</option>
                        <option value="Cần Giờ">Cần Giờ (Rừng Sác)</option>
                        <option value="Củ Chi">Củ Chi (Ven đô)</option>
                      </select>
                    </div>
                    <div className="dsx-field">
                      <label htmlFor="p-missing">Dữ liệu thiếu</label>
                      <select id="p-missing" className="dsx-select" value={prepMissing} onChange={e => setPrepMissing(e.target.value)}>
                        <option value="Noi_suy_tuyen_tinh">Nội suy tuyến tính</option>
                        <option value="Loai_bo">Loại bỏ hàng thiếu</option>
                        <option value="KNN_Imputer">K-NN theo mùa</option>
                        <option value="Spline">Nội suy Spline bậc 3</option>
                      </select>
                    </div>
                    <div className="dsx-field">
                      <label htmlFor="p-outlier">Dữ liệu nhiễu</label>
                      <select id="p-outlier" className="dsx-select" value={prepOutlier} onChange={e => setPrepOutlier(e.target.value)}>
                        <option value="Nguong_hop_ly">Ngưỡng hợp lý viễn thám</option>
                        <option value="IQR">Tứ phân vị (IQR 1.5x)</option>
                        <option value="Z-score">Z-score (&gt; 3 std)</option>
                      </select>
                    </div>
                    <div className="dsx-field">
                      <label htmlFor="p-thr">Ngưỡng °C</label>
                      <div className="dsx-range">
                        <input id="p-thr" type="range" min={35} max={85} step={1} value={prepThreshold} onChange={e => setPrepThreshold(Number(e.target.value))} />
                        <input type="number" aria-label="Ngưỡng nhiệt độ" className="dsx-input" value={prepThreshold} min={35} max={85} onChange={e => setPrepThreshold(Number(e.target.value))} />
                      </div>
                    </div>
                    <div className="dsx-field">
                      <label htmlFor="p-sync">Đồng bộ thời gian</label>
                      <select id="p-sync" className="dsx-select" value={prepSyncTime} onChange={e => setPrepSyncTime(e.target.value)}>
                        <option value="Giu_nguyen">Giữ mốc quan sát thực</option>
                        <option value="Noi_suy_16_ngay">Chuẩn hóa chu kỳ 16 ngày</option>
                      </select>
                    </div>
                    <div className="dsx-field">
                      <label htmlFor="p-norm">Chuẩn hóa</label>
                      <select id="p-norm" className="dsx-select" value={prepNorm} onChange={e => setPrepNorm(e.target.value)}>
                        <option value="Z-score">Z-score (Mean=0, Std=1)</option>
                        <option value="Min-Max">Min-Max [0, 1]</option>
                        <option value="Khong">Không chuẩn hóa (°C)</option>
                      </select>
                    </div>
                  </div>

                  {/* Biểu đồ nền sáng */}
                  <div className="dsx-chart">
                    <div className="dsx-legend">
                      <span>
                        {prepOutlier === 'IQR' ? `Khoảng hợp lệ IQR: ${currentPrepData.lowerBound} đến ${currentPrepData.upperBound} °C`
                          : prepOutlier === 'Z-score' ? `Khoảng 3-Sigma: ${currentPrepData.lowerBound} đến ${currentPrepData.upperBound} °C`
                            : `Ngưỡng cắt trên: ${currentPrepData.upperBound} °C`}
                      </span>
                      <span><i className="dsx-line" style={{ background: '#1e40af' }} /> Sau xử lý</span>
                      <span><i className="dsx-dot" style={{ background: '#94a3b8' }} /> Dữ liệu gốc</span>
                      <span><i className="dsx-dot" style={{ background: '#dc2626' }} /> Nhiễu đã lọc</span>
                      <span><i className="dsx-dot" style={{ background: '#fff', border: '2px solid #d97706' }} /> Thiếu (mây)</span>
                    </div>
                    <svg viewBox="0 0 640 210" style={{ width: '100%', height: 240, overflow: 'visible' }} role="img" aria-label="Chuỗi LST trước và sau tiền xử lý">
                      {[-15, 0, 20, 40, 60, 80, 100, 120, 140, 160].map((yVal) => {
                        const yPos = 20 + ((160 - yVal) / 180) * 160;
                        return (
                          <g key={yVal}>
                            <line x1={42} y1={yPos} x2={625} y2={yPos} stroke="#e2e8f0" />
                            <text x={36} y={yPos + 4} fill="#475569" fontSize={12.5} textAnchor="end">{yVal}</text>
                          </g>
                        );
                      })}
                      {(() => {
                        const threshVal = Math.min(155, Math.max(-10, currentPrepData.upperBound));
                        const threshY = 20 + ((160 - threshVal) / 180) * 160;
                        return (
                          <g>
                            <line x1={42} y1={threshY} x2={625} y2={threshY} stroke="#d97706" strokeDasharray="5,4" strokeWidth={1.5} />
                            <text x={620} y={threshY - 5} fill="#b45309" fontSize={12.5} textAnchor="end" fontWeight={600}>Ngưỡng {currentPrepData.upperBound} °C</text>
                          </g>
                        );
                      })()}
                      {prepOutlier !== 'Nguong_hop_ly' && (() => {
                        const lowVal = Math.min(150, Math.max(-15, currentPrepData.lowerBound));
                        const lowY = 20 + ((160 - lowVal) / 180) * 160;
                        return (
                          <g>
                            <line x1={42} y1={lowY} x2={625} y2={lowY} stroke="#1e40af" strokeDasharray="3,4" strokeWidth={1} opacity={0.5} />
                            <text x={620} y={lowY + 14} fill="#1e40af" fontSize={12.5} textAnchor="end">Cận dưới {currentPrepData.lowerBound} °C</text>
                          </g>
                        );
                      })()}
                      {currentPrepData.points.length > 1 && (
                        <path
                          d={currentPrepData.points.map((pt, i) => {
                            const x = 45 + (i / Math.max(1, currentPrepData.points.length - 1)) * 575;
                            const y = 20 + ((160 - pt.clean) / 180) * 160;
                            return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
                          }).join(' ')}
                          fill="none" stroke="#1e40af" strokeWidth={2.5}
                        />
                      )}
                      {currentPrepData.points.map((pt, i) => {
                        const x = 45 + (i / Math.max(1, currentPrepData.points.length - 1)) * 575;
                        const yRaw = pt.raw !== null ? (20 + ((160 - pt.raw) / 180) * 160) : null;
                        const yClean = 20 + ((160 - pt.clean) / 180) * 160;
                        if (pt.isOutlier && yRaw !== null) {
                          return (
                            <g key={i} style={{ cursor: 'pointer' }} onMouseEnter={() => setPrepPointHover({ ...pt, x, y: yRaw })} onMouseLeave={() => setPrepPointHover(null)}>
                              <circle cx={x} cy={yRaw} r={10} fill="rgba(220,38,38,0.15)" />
                              <circle cx={x} cy={yRaw} r={5} fill="#dc2626" stroke="#fff" strokeWidth={1.5} />
                            </g>
                          );
                        }
                        if (pt.isMissing) {
                          return (
                            <g key={i} style={{ cursor: 'pointer' }} onMouseEnter={() => setPrepPointHover({ ...pt, x, y: yClean })} onMouseLeave={() => setPrepPointHover(null)}>
                              <circle cx={x} cy={yClean} r={5} fill="#fff" stroke="#d97706" strokeWidth={2} />
                            </g>
                          );
                        }
                        return (
                          <g key={i} style={{ cursor: 'pointer' }} onMouseEnter={() => setPrepPointHover({ ...pt, x, y: yRaw })} onMouseLeave={() => setPrepPointHover(null)}>
                            <circle cx={x} cy={yRaw} r={3.5} fill="#94a3b8" />
                          </g>
                        );
                      })}
                      {currentPrepData.points.filter((_, idx) => idx % 5 === 0 || idx === currentPrepData.points.length - 1).map((pt, idx) => {
                        const originalIdx = currentPrepData.points.findIndex(p => p.date === pt.date);
                        const x = 45 + (originalIdx / Math.max(1, currentPrepData.points.length - 1)) * 575;
                        return <text key={idx} x={x} y={200} fill="#475569" fontSize={12.5} textAnchor="middle">{pt.date}</text>;
                      })}
                    </svg>
                    {prepPointHover && (
                      <div className="dsx-tip" style={{ left: `${(prepPointHover.x / 640) * 100}%`, top: `${(prepPointHover.y / 210) * 100 + 8}%` }}>
                        <b>Ngày {prepPointHover.date} ({prepDistrict})</b><br />
                        LST gốc: {prepPointHover.raw !== null ? `${prepPointHover.raw} °C` : 'khuyết (mây)'}<br />
                        Sau xử lý: {prepPointHover.clean} °C<br />
                        Chuẩn hóa ({prepNorm}): {prepPointHover.normVal}
                        {prepPointHover.note && <><br /><span style={{ color: '#fca5a5' }}>{prepPointHover.note}</span></>}
                      </div>
                    )}
                  </div>

                  <div className="dsx-kpis">
                    <div className="dsx-kpi">
                      <div className="k"><i className="dsx-dot" style={{ background: '#d97706' }} /> Thiếu (mây)</div>
                      <div className="v">{currentPrepData.missingCount}</div>
                      <div className="d">{prepMissing === 'Loai_bo' ? 'Đã loại khỏi chuỗi' : prepMissing === 'KNN_Imputer' ? 'K-NN theo mùa' : prepMissing === 'Spline' ? 'Spline bậc 3' : 'Nội suy chuỗi thời gian'}</div>
                    </div>
                    <div className="dsx-kpi">
                      <div className="k"><i className="dsx-dot" style={{ background: '#dc2626' }} /> Nhiễu bị đánh dấu</div>
                      <div className="v">{currentPrepData.outlierCount}</div>
                      <div className="d" title={currentPrepData.outlierValues.join(', ')}>{currentPrepData.outlierValues.length > 0 ? currentPrepData.outlierValues.join(', ') + ' °C' : 'Không có nhiễu'}</div>
                    </div>
                    <div className="dsx-kpi">
                      <div className="k"><i className="dsx-dot" style={{ background: '#047857' }} /> Bản ghi còn lại</div>
                      <div className="v">{currentPrepData.cleanCount}</div>
                      <div className="d">{prepNorm === 'Min-Max' ? 'Chuẩn hóa [0, 1]' : prepNorm === 'Z-score' ? 'Chuẩn hóa Z-score' : 'Giữ nguyên °C'}</div>
                    </div>
                  </div>
                </section>
              </div>

              <div className="dsx-grid even">
                {/* ===== 3. Chia tập ===== */}
                <section className="dsx-card">
                  <h2>3. Chia tập theo thời gian <small>Không rò rỉ dữ liệu</small></h2>
                  <div>
                    <div className="dsx-split" aria-label="Tỉ lệ chia tập">
                      <div className="tr" style={{ flex: 36 }}>Train 70%</div>
                      <div className="va" style={{ flex: 12 }}>Val 15%</div>
                      <div className="te" style={{ flex: 12 }}>Test 15%</div>
                    </div>
                    <div className="dsx-split-lbl">
                      <span>2021 – {prepTrainEndYear} (huấn luyện)</span>
                      <span>{Number(prepTrainEndYear) + 1} (kiểm định)</span>
                      <span>{Number(prepTrainEndYear) + 2} – 2025 (kiểm tra)</span>
                    </div>
                  </div>

                  <div className="dsx-note">
                    Tham số chuẩn hóa chỉ tính trên tập Train:{' '}
                    <span className="dsx-mono">mean {currentPrepData.trainStats.mean} · std {currentPrepData.trainStats.std} · min {currentPrepData.trainStats.min} · max {currentPrepData.trainStats.max} °C</span>
                    <div className="dsx-row" style={{ marginTop: 12 }}>
                      <label htmlFor="sim-temp" style={{ fontWeight: 600 }}>Thử nhiệt độ</label>
                      <input id="sim-temp" type="number" step={0.5} className="dsx-input narrow" value={simTemp} onChange={e => setSimTemp(Number(e.target.value))} />
                      <span>°C →{' '}
                        <b>
                          {prepNorm === 'Min-Max'
                            ? (Math.round(((simTemp - currentPrepData.trainStats.min) / (currentPrepData.trainStats.max - currentPrepData.trainStats.min || 1)) * 1000) / 1000)
                            : prepNorm === 'Z-score'
                              ? `${Math.round(((simTemp - currentPrepData.trainStats.mean) / currentPrepData.trainStats.std) * 1000) / 1000} σ`
                              : `${simTemp} °C`}
                        </b>
                      </span>
                    </div>
                  </div>

                  <div className="dsx-row">
                    <div className="dsx-row" style={{ gap: 8 }}>
                      <label htmlFor="train-end" style={{ fontWeight: 600 }}>Train đến năm</label>
                      <select id="train-end" className="dsx-select" style={{ width: 100 }} value={prepTrainEndYear} onChange={e => setPrepTrainEndYear(e.target.value)}>
                        <option value="2021">2021</option>
                        <option value="2022">2022</option>
                        <option value="2023">2023</option>
                      </select>
                    </div>
                  </div>
                  <div className="dsx-row">
                    <button type="button" className="dsx-btn" disabled={pipelineLoading || !isAdmin} onClick={handleRunPipelineTest} title={isAdmin ? 'Chạy thử pipeline trên CSDL' : 'Yêu cầu quyền ADMIN'}>
                      <Activity size={18} /> {pipelineLoading ? 'Đang chạy...' : 'Thử trên CSDL thật'}
                    </button>
                    <button type="button" className="dsx-btn primary" disabled={prepSaving || !isAdmin} onClick={handleSaveTienXuLy} title={isAdmin ? 'Lưu cấu hình vào CSDL' : 'Yêu cầu quyền ADMIN'}>
                      {isAdmin ? <Check size={18} /> : <Lock size={18} />} {prepSaving ? 'Đang lưu...' : 'Lưu cấu hình'}
                    </button>
                    <button type="button" className="dsx-btn" onClick={() => setActiveTab('training')}>Sang Huấn luyện AI →</button>
                  </div>

                  {pipelineReport && (
                    <div className="dsx-report">
                      <b>Kết quả pipeline trên CSDL</b> ({pipelineReport.data_split?.total_records?.toLocaleString()} dòng)<br />
                      Thiếu: {pipelineReport.missing_stats?.missing_found} ({pipelineReport.missing_stats?.missing_pct}%), xử lý bằng {pipelineReport.missing_stats?.strategy}<br />
                      Dị thường: {pipelineReport.outlier_stats?.outliers_detected} bản ghi, thuật toán {pipelineReport.outlier_stats?.strategy}<br />
                      Chia tập: Train {pipelineReport.data_split?.train_count}, Val {pipelineReport.data_split?.val_count}, Test {pipelineReport.data_split?.test_count} ({pipelineReport.data_split?.split_ratio})
                    </div>
                  )}
                </section>

                {/* ===== 4. Cấu hình đã lưu ===== */}
                <section className="dsx-card">
                  <h2>
                    4. Cấu hình đã lưu <small>bảng TIEN_XU_LY</small>
                  </h2>
                  <div className="dsx-sub" style={{ marginTop: -8 }}>
                    <span />
                    <button className="dsx-link" onClick={loadTienXuLy}><RefreshCw size={16} /> Làm mới</button>
                  </div>
                  <div className="dsx-table-wrap" style={{ maxHeight: 340 }}>
                    <table className="dsx-table">
                      <thead><tr><th>ID</th><th>Thiếu</th><th>Nhiễu</th><th>Chuẩn hóa</th><th>Train đến</th><th>Val đến</th></tr></thead>
                      <tbody>
                        {tienXuLyList.length > 0 ? tienXuLyList.map((txl) => (
                          <tr key={txl.ma_tien_xu_ly}>
                            <td className="dsx-mono">#{txl.ma_tien_xu_ly}</td>
                            <td>{txl.cach_xu_ly_thieu}</td>
                            <td>{txl.cach_xu_ly_nhieu}</td>
                            <td><span className="dsx-tag">{txl.phuong_phap_chuan_hoa}</span></td>
                            <td className="dsx-mono">{String(txl.ngay_ket_thuc_train || '').substring(0, 10)}</td>
                            <td className="dsx-mono">{String(txl.ngay_ket_thuc_val || '').substring(0, 10)}</td>
                          </tr>
                        )) : (
                          <tr>
                            <td className="dsx-mono">#1</td>
                            <td>Noi_suy_tuyen_tinh</td>
                            <td>Nguong_hop_ly</td>
                            <td><span className="dsx-tag">Z-score</span></td>
                            <td className="dsx-mono">2023-12-31</td>
                            <td className="dsx-mono">2024-12-31</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* Ghi chú khoa học: thu gọn mặc định */}
              <details>
                <summary>Ghi chú khoa học về tiền xử lý LST</summary>
                <div>
                  <section>
                    <h3>Mây mùa mưa</h3>
                    <p>Mùa mưa (tháng 5–10) mây phủ 60–85% ảnh Landsat/MODIS nên chuỗi LST bị khuyết. Nội suy tuyến tính phù hợp khi mất 1–2 chu kỳ; K-NN theo mùa tận dụng NDVI và lượng mưa; loại bỏ khi chỉ cần quan trắc không mây.</p>
                  </section>
                  <section>
                    <h3>Nhiễu bức xạ (150 °C, −8 °C)</h3>
                    <p>Giá trị cực đại do phản xạ mái tôn hoặc bão hòa kênh nhiệt; cực tiểu do bóng mây bị gán nhầm. Dùng ngưỡng vật lý, IQR hoặc Z-score để đánh dấu rồi coi như dữ liệu thiếu.</p>
                  </section>
                  <section>
                    <h3>Chống rò rỉ dữ liệu</h3>
                    <p>Chỉ fit tham số chuẩn hóa (min, max, mean, std) trên tập Train, rồi dùng lại cho Val và Test. Chuẩn hóa toàn chuỗi trước khi chia tập sẽ làm sai số đẹp một cách giả tạo.</p>
                  </section>
                </div>
              </details>

            </div>
          </div>
        )}
      </main>

      {/* Drawer 167 Phường & Lọc Ngưỡng LST/NDVI/TVDI */}
      <WardListPanel
        isOpen={wardListOpen}
        onClose={() => setWardListOpen(false)}
        khuVucLst={khuVucLst}
        onSelectWard={(w) => handleSelectWard(w.id || w.ma_khu_vuc)}
        thresholdFilter={thresholdFilter}
        setThresholdFilter={setThresholdFilter}
        selectedIndicator={selectedIndicator}
      />

      {/* Modal Khung Bản Đồ A4 Tiêu chuẩn Cartography */}
      <MapFrameModal
        isOpen={mapFrameOpen}
        onClose={() => setMapFrameOpen(false)}
        selectedIndicator={selectedIndicator}
        currentDate={currentDateInfo.thoi_gian}
        geoDistricts={geoDistricts}
        khuVucLst={khuVucLst}
      />
    </div>
  );
}