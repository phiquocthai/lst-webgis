import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// Hàm tính màu theo 8 thang màu chuẩn GEE từ ảnh 1, 2, 4
function getIndicatorColorHex(val, indicator) {
  if (val === undefined || val === null || isNaN(val)) return 0x94a3b8;
  const num = Number(val);

  if (indicator === 'LST') {
    // Ảnh 1: ["#0000FF", "#0066FF", "#00FFFF", "#00FF00", "#FFFF00", "#FFCC00", "#FF6600", "#FF0000"]
    if (num < 28.0) return 0x0000FF; // Xanh lam đậm (< 28°C - Rất mát mẻ)
    if (num < 30.0) return 0x0066FF; // Xanh lam sáng (28 - 30°C - Mát mẻ)
    if (num < 32.0) return 0x00FFFF; // Xanh lơ cyan (30 - 32°C - Dễ chịu)
    if (num < 34.0) return 0x00FF00; // Xanh lục (32 - 34°C - Ổn định)
    if (num < 35.5) return 0xFFFF00; // Vàng tươi (34 - 35.5°C - Ấm nhẹ)
    if (num < 37.0) return 0xFFCC00; // Vàng cam (35.5 - 37°C - Nóng đô thị)
    if (num < 38.5) return 0xFF6600; // Cam đậm (37 - 38.5°C - Bê tông hóa cao)
    return 0xFF0000;                 // Đỏ rực (>= 38.5°C - Đảo nhiệt UHI cực đoan)
  }

  if (indicator === 'NDVI') {
    // Ảnh 2: ['#FF0000', '#FF7F00', '#FFFF00', '#ADFF2F', '#00FF00', '#00FFFF', '#007FFF', '#0000FF']
    if (num < 0.15) return 0xFF0000; // Đỏ (< 0.15 - Mặt nước, bê tông đặc)
    if (num < 0.25) return 0xFF7F00; // Cam (0.15 - 0.25 - Đất trống, ít cây)
    if (num < 0.35) return 0xFFFF00; // Vàng (0.25 - 0.35 - Thảm cỏ thưa)
    if (num < 0.45) return 0xADFF2F; // Vàng chanh GreenYellow (0.35 - 0.45 - Cây bụi)
    if (num < 0.55) return 0x00FF00; // Lục nhạt (0.45 - 0.55 - Cây xanh vừa)
    if (num < 0.65) return 0x00FFFF; // Cyan (0.55 - 0.65 - Cây xanh tươi tốt)
    if (num < 0.75) return 0x007FFF; // Xanh biển Azure (0.65 - 0.75 - Rừng rậm rạp)
    return 0x0000FF;                 // Xanh lam đậm (>= 0.75 - Rừng Cần Giờ)
  }

  if (indicator === 'TVDI') {
    // Ảnh 4: ['#066b00', '#0bc400', '#0ce100', '#00ff00', '#ffff00', '#ffcc00', '#ff6600', '#ff0000']
    if (num < 0.25) return 0x066b00; // Xanh lục đậm (< 0.25 - Rất ẩm / Rừng ngập mặn)
    if (num < 0.35) return 0x0bc400; // Xanh lục (0.25 - 0.35 - Ẩm cao)
    if (num < 0.45) return 0x0ce100; // Xanh lục tươi (0.35 - 0.45 - Đủ ẩm)
    if (num < 0.55) return 0x00ff00; // Xanh nõn chuối (0.45 - 0.55 - Ẩm trung bình)
    if (num < 0.65) return 0xffff00; // Vàng tươi (0.55 - 0.65 - Bắt đầu khô nhẹ)
    if (num < 0.75) return 0xffcc00; // Vàng cam (0.65 - 0.75 - Khô hạn vừa)
    if (num < 0.85) return 0xff6600; // Cam (0.75 - 0.85 - Khô hạn cao)
    return 0xff0000;                 // Đỏ rực (>= 0.85 - Khô hạn cực độ)
  }

  return 0x00FFFF;
}

export default function Map3DView({
  geoDistricts,
  khuVucLst = [],
  selectedIndicator = 'LST',
  extrusionScale = 1.0,
  selectedWard = null,
  onSelectWard,
  thresholdFilter = null,
  showBorders = true, // Bật/tắt đường ranh giới phường/xã (khi tắt: hiển thị đồng nhất LST/NDVI TB toàn thành phố)
  showHeatColors = true, // Bật/tắt thang màu nhiệt (khi tắt: bỏ thang màu, chỉ hiển thị ranh giới 167 phường/xã đậm nổi bật)
  currentDateInfo = {},
  resetViewTrigger = 0,
}) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const controlsRef = useRef(null);
  const meshesMapRef = useRef(new Map());
  const reqAnimRef = useRef(null);
  const [tooltip, setTooltip] = useState(null);

  // Tạo map tra cứu chỉ số nhanh theo ID phường/xã
  const dataLookup = useMemo(() => {
    const map = new Map();
    khuVucLst.forEach(item => {
      if (item && item.id) {
        map.set(Number(item.id), item);
      }
    });
    return map;
  }, [khuVucLst]);

  const totalMainlandArea = useMemo(() => {
    const features = geoDistricts?.features || [];
    const sum = features
      .filter(f => !f?.properties?.name?.includes('Côn Đảo'))
      .reduce((acc, f) => acc + (Number(f?.properties?.dien_tich_km2) || 0), 0);
    return sum > 0 ? Math.round(sum * 100) / 100 : 6612.78;
  }, [geoDistricts]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // 1. Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color(0xf1f5f9); // Nền sáng nhẹ nhàng thanh lịch

    // Sương mù mỏng tạo chiều sâu không gian 3D
    scene.fog = new THREE.FogExp2(0xf1f5f9, 0.008);

    // 2. Camera: Góc nghiêng Perspective 3D
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 1000);
    camera.position.set(2, 42, 48); // Nhìn xéo từ hướng Nam - Đông Nam lên TP.HCM
    cameraRef.current = camera;

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 4. OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.08; // Không cho camera chìm xuống dưới mặt đất
    controls.minDistance = 15;
    controls.maxDistance = 130;
    controls.target.set(0, 0, 0); // Trọng tâm TP.HCM
    controlsRef.current = controls;

    // 5. Hệ thống Chiếu sáng 3D chân thực
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.4);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xfff7ed, 1.8);
    dirLight.position.set(35, 60, 40);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 10;
    dirLight.shadow.camera.far = 150;
    dirLight.shadow.camera.left = -45;
    dirLight.shadow.camera.right = 45;
    dirLight.shadow.camera.top = 45;
    dirLight.shadow.camera.bottom = -45;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.7);
    fillLight.position.set(-30, 30, -30);
    scene.add(fillLight);

    // 6. Mặt phẳng bản đồ nền (Basemap Ground Plane)
    const groundGeo = new THREE.PlaneGeometry(160, 160);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.9,
      metalness: 0.05,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.05;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    // Lưới tọa độ địa lý mờ nhẹ
    const grid = new THREE.GridHelper(120, 24, 0x94a3b8, 0xcbd5e1);
    grid.position.y = 0;
    scene.add(grid);

    // Animation Loop
    const animate = () => {
      reqAnimRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // Resize Handler
    const handleResize = () => {
      if (!container || !camera || !renderer) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (reqAnimRef.current) cancelAnimationFrame(reqAnimRef.current);
      controls.dispose();
      renderer.dispose();
      if (container && renderer.domElement) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Reset camera về góc nhìn toàn cảnh TP.HCM 3D khi bấm nút Toàn cảnh
  useEffect(() => {
    if (!resetViewTrigger || !cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(2, 42, 48);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  }, [resetViewTrigger]);

  // Xây dựng các khối 3D đùn đa giác (3D Extrusion) cho 167 phường/xã hoặc khối Toàn TP.HCM
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    // Xóa các mesh cũ
    meshesMapRef.current.forEach(mesh => {
      scene.remove(mesh);
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) mesh.material.forEach(m => m.dispose());
        else mesh.material.dispose();
      }
    });
    meshesMapRef.current.clear();

    // Tọa độ tâm TP.HCM để quy đổi sang không gian cục bộ 3D
    const centerLng = 106.69;
    const centerLat = 10.78;
    const scaleFactor = 75.0; // Phóng tỷ lệ kinh vĩ độ ra đơn vị 3D
    const cosLat = Math.cos((centerLat * Math.PI) / 180);

    const projectTo3D = (lng, lat) => [
      (lng - centerLng) * scaleFactor * cosLat,
      (lat - centerLat) * scaleFactor
    ];

    const group3D = new THREE.Group();
    group3D.name = 'wardsGroup';

    if (!geoDistricts || !geoDistricts.features || (!showHeatColors && !showBorders)) return;

    // Helper dựng dải đường viền thật sự dày (vì WebGL giới hạn LineBasicMaterial linewidth = 1px)
    const buildThickBorderGeom = (ringCoords, yTop, halfWidth = 0.042) => {
      const positions = [];
      for (let i = 0; i < ringCoords.length - 1; i++) {
        const [lng1, lat1] = ringCoords[i];
        const [lng2, lat2] = ringCoords[i + 1];
        const [x1, y2d1] = projectTo3D(lng1, lat1);
        const [x2, y2d2] = projectTo3D(lng2, lat2);
        // Sau rotateX(-PI/2), tọa độ 2D (x, y) thành (x, -y) trên mặt phẳng XZ
        const z1 = -y2d1;
        const z2 = -y2d2;
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 1e-5) continue;
        const nx = (-dz / len) * halfWidth;
        const nz = (dx / len) * halfWidth;

        // Hai tam giác tạo đoạn viền dày trên mặt đỉnh
        positions.push(
          x1 + nx, yTop, z1 + nz,
          x1 - nx, yTop, z1 - nz,
          x2 + nx, yTop, z2 + nz,

          x1 - nx, yTop, z1 - nz,
          x2 - nx, yTop, z2 - nz,
          x2 + nx, yTop, z2 + nz
        );
      }
      if (positions.length === 0) return null;
      const bGeom = new THREE.BufferGeometry();
      bGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      return bGeom;
    };

    // Các thông số trung bình toàn thành phố tại thời điểm đang chọn
    const avgLst = currentDateInfo?.avg_lst != null ? Number(currentDateInfo.avg_lst) : 35.49;
    const avgNdvi = currentDateInfo?.avg_ndvi != null ? Number(currentDateInfo.avg_ndvi) : 0.586;
    const avgTvdi = 0.55;
    const maxLst = currentDateInfo?.max_lst != null ? Number(currentDateInfo.max_lst) : 41.7;
    const minLst = currentDateInfo?.min_lst != null ? Number(currentDateInfo.min_lst) : 23.08;

    // Đùn đa giác 3D cho 167 Phường/Xã:
    // - showHeatColors=true, showBorders=true: đùn theo giá trị & tô 8 màu GEE
    // - showHeatColors=true, showBorders=false: tô đồng nhất TB toàn thành phố
    // - showHeatColors=false, showBorders=true: bỏ thang màu nhiệt, khối trung tính sạch với ranh giới đậm nổi bật
    geoDistricts.features.forEach(feature => {
      const props = feature.properties || {};
      const wardId = Number(props.id || props.ma);
      if (props.name && props.name.includes('Côn Đảo')) return;

      let metricVal = 32.0;
      if (showHeatColors && !showBorders) {
        // KHI BẬT MÀU NHIỆT & TẮT RANH GIỚI: Toàn bộ thành phố nhận cùng một giá trị trung bình
        metricVal = selectedIndicator === 'LST' ? avgLst : selectedIndicator === 'NDVI' ? avgNdvi : avgTvdi;
      } else {
        const wardData = dataLookup.get(wardId);
        if (wardData) {
          if (selectedIndicator === 'LST') metricVal = Number(wardData.gia_tri_lst ?? 32.0);
          else if (selectedIndicator === 'NDVI') metricVal = Number(wardData.ndvi ?? 0.35);
          else if (selectedIndicator === 'TVDI') metricVal = Number(wardData.tvdi ?? 0.55);
        }
      }

      // Tính chiều cao khối 3D (nếu tắt thang màu thì dùng chiều cao phẳng trung tính)
      let extrudeHeight = 0.65 * extrusionScale;
      if (showHeatColors) {
        let normHeight = 1.0;
        if (selectedIndicator === 'LST') {
          normHeight = Math.max(0.3, (metricVal - 26.0) * 0.42);
        } else if (selectedIndicator === 'NDVI') {
          normHeight = Math.max(0.3, (0.8 - metricVal) * 5.0);
        } else if (selectedIndicator === 'TVDI') {
          normHeight = Math.max(0.3, (metricVal - 0.25) * 6.0);
        }
        extrudeHeight = Math.max(0.3, normHeight * extrusionScale);
      }

      const hexColor = showHeatColors ? getIndicatorColorHex(metricVal, selectedIndicator) : 0xf8fafc;
      let isMatch = true;
      if (thresholdFilter && thresholdFilter.enabled && thresholdFilter.value !== '' && thresholdFilter.value !== null && thresholdFilter.value !== undefined) {
        const v = Number(metricVal);
        const target = Number(thresholdFilter.value);
        if (!Number.isNaN(v) && !Number.isNaN(target)) {
          if (thresholdFilter.op === '>') isMatch = v > target;
          else if (thresholdFilter.op === '>=') isMatch = v >= target;
          else if (thresholdFilter.op === '<') isMatch = v < target;
          else if (thresholdFilter.op === '<=') isMatch = v <= target;
        }
      }

      // Phân tích hình học Polygon / MultiPolygon
      const geomType = feature.geometry?.type;
      const coords = feature.geometry?.coordinates;
      if (!coords) return;

      const polygons = geomType === 'Polygon' ? [coords] : geomType === 'MultiPolygon' ? coords : [];

      polygons.forEach((polyCoords) => {
        if (!polyCoords || !polyCoords[0] || polyCoords[0].length < 3) return;

        const outerRing = polyCoords[0];
        const shape = new THREE.Shape();

        outerRing.forEach(([lng, lat], idx) => {
          const [x, y] = projectTo3D(lng, lat);
          if (idx === 0) shape.moveTo(x, y);
          else shape.lineTo(x, y);
        });

        // Xử lý các lỗ thủng (Holes) nếu có
        for (let h = 1; h < polyCoords.length; h++) {
          const holeRing = polyCoords[h];
          if (holeRing.length >= 3) {
            const holePath = new THREE.Path();
            holeRing.forEach(([lng, lat], hIdx) => {
              const [hx, hy] = projectTo3D(lng, lat);
              if (hIdx === 0) holePath.moveTo(hx, hy);
              else holePath.lineTo(hx, hy);
            });
            shape.holes.push(holePath);
          }
        }

        // Tạo ExtrudeGeometry 3D
        const extrudeSettings = {
          steps: 1,
          depth: extrudeHeight,
          bevelEnabled: showBorders && showHeatColors,
          bevelThickness: 0.08,
          bevelSize: 0.08,
          bevelSegments: 2,
        };

        const geom = new THREE.ExtrudeGeometry(shape, extrudeSettings);
        geom.rotateX(-Math.PI / 2);

        const mat = new THREE.MeshStandardMaterial({
          color: isMatch ? hexColor : 0xe2e8f0,
          roughness: showHeatColors ? 0.35 : 0.72,
          metalness: showHeatColors ? 0.12 : 0.04,
          transparent: true,
          opacity: isMatch ? (showHeatColors ? 0.95 : 0.92) : 0.22,
        });

        const mesh = new THREE.Mesh(geom, mat);
        mesh.castShadow = isMatch;
        mesh.receiveShadow = true;
        mesh.userData = {
          isStation: false,
          isWholeCity: showHeatColors && !showBorders,
          boundaryOnly: !showHeatColors,
          wardId: (showHeatColors && !showBorders) ? 1 : wardId,
          wardName: (showHeatColors && !showBorders) ? 'Toàn TP. Hồ Chí Minh' : (props.name || dataLookup.get(wardId)?.ten_khu_vuc || `Phường ${wardId}`),
          metricVal: Number(metricVal).toFixed(selectedIndicator === 'LST' ? 1 : 3),
          avgLst: avgLst.toFixed(1),
          avgNdvi: avgNdvi.toFixed(3),
          maxLst: Number(maxLst).toFixed(1),
          minLst: Number(minLst).toFixed(1),
          extrudeHeight,
          elevationPct: Math.min(100, Math.round((extrudeHeight / (4.5 * extrusionScale)) * 100)),
          originalColor: hexColor,
          isMatch,
        };

        // Viền cạnh polygon: khi tắt thang màu nhiệt thì tô màu đỏ ruby nổi bật + dải viền dày ở đỉnh khối
        const edgesGeom = new THREE.EdgesGeometry(geom, 25);
        const edgesMat = new THREE.LineBasicMaterial({
          color: showHeatColors ? 0xffffff : (isMatch ? 0xbe123c : 0x94a3b8),
          transparent: true,
          opacity: isMatch ? (showHeatColors ? 0.75 : 1.0) : 0.2,
          linewidth: 1,
        });
        const line = new THREE.LineSegments(edgesGeom, edgesMat);
        line.visible = showBorders;
        mesh.add(line);

        if (!showHeatColors && showBorders) {
          const thickBorderGeom = buildThickBorderGeom(outerRing, extrudeHeight + 0.03, 0.042);
          if (thickBorderGeom) {
            const thickMat = new THREE.MeshBasicMaterial({
              color: isMatch ? 0xbe123c : 0x94a3b8,
              side: THREE.DoubleSide,
              transparent: !isMatch,
              opacity: isMatch ? 1.0 : 0.25,
            });
            const borderMesh = new THREE.Mesh(thickBorderGeom, thickMat);
            mesh.add(borderMesh);
          }
        }

        group3D.add(mesh);
        meshesMapRef.current.set(`${wardId}_${mesh.id}`, mesh);
      });
    });

    scene.add(group3D);

    return () => {
      scene.remove(group3D);
    };
  }, [geoDistricts, dataLookup, selectedIndicator, extrusionScale, thresholdFilter, showBorders, showHeatColors, currentDateInfo]);

  // Highlight phường được chọn
  useEffect(() => {
    if (!meshesMapRef.current) return;
    meshesMapRef.current.forEach(mesh => {
      const isSelected = selectedWard && (mesh.userData.wardId === Number(selectedWard.id || selectedWard.ma_khu_vuc));
      if (isSelected) {
        mesh.material.emissive = new THREE.Color(0x38bdf8);
        mesh.material.emissiveIntensity = 0.55;
      } else {
        mesh.material.emissive = new THREE.Color(0x000000);
        mesh.material.emissiveIntensity = 0;
      }
    });
  }, [selectedWard]);

  // Xử lý di chuột tương tác Raycasting để hiện Popup 3D
  const handlePointerMove = (event) => {
    const container = mountRef.current;
    if (!container || !cameraRef.current || !sceneRef.current) return;

    const rect = container.getBoundingClientRect();
    const mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const mouseY = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), cameraRef.current);

    // Kiểm tra va chạm với các khối 3D phường/xã
    const meshes = Array.from(meshesMapRef.current.values());
    const intersects = raycaster.intersectObjects(meshes, false);

    if (intersects.length > 0) {
      const hit = intersects[0];
      const data = hit.object.userData;
      if (data && data.wardName) {
        setTooltip({
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
          isStation: false,
          isWholeCity: !!data.isWholeCity,
          boundaryOnly: !!data.boundaryOnly,
          wardName: data.wardName,
          val: data.metricVal,
          avgLst: data.avgLst,
          avgNdvi: data.avgNdvi,
          pct: data.elevationPct || 52,
          indicator: selectedIndicator,
        });
        document.body.style.cursor = 'pointer';
        return;
      }
    }
    setTooltip(null);
    document.body.style.cursor = 'default';
  };

  const handleClick = (event) => {
    const container = mountRef.current;
    if (!container || !cameraRef.current) return;

    const rect = container.getBoundingClientRect();
    const mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const mouseY = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), cameraRef.current);

    // Kiểm tra va chạm phường/xã
    const meshes = Array.from(meshesMapRef.current.values());
    const intersects = raycaster.intersectObjects(meshes, false);

    if (intersects.length > 0) {
      const hit = intersects[0];
      const data = hit.object.userData;
      if (data && onSelectWard && data.wardId) {
        if (data.isWholeCity) {
          onSelectWard({
            id: 1,
            ma_khu_vuc: 1,
            ten_khu_vuc: 'Toàn TP. Hồ Chí Minh',
            loai_khu_vuc: 'Thành phố trực thuộc TW',
            dien_tich_km2: totalMainlandArea,
            current_lst: data.avgLst,
            current_ndvi: data.avgNdvi,
          });
        } else {
          const fullWard = dataLookup.get(data.wardId) || {
            id: data.wardId,
            ten_khu_vuc: data.wardName,
            gia_tri_lst: data.metricVal,
          };
          onSelectWard(fullWard);
        }
      }
    }
  };

  // Reset góc nhìn 3D chuẩn
  const handleResetCamera = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(2, 42, 48);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  };

  return (
    <div
      style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}
      onPointerMove={handlePointerMove}
      onClick={handleClick}
    >
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* Floating 3D Control HUD Overlay */}
      <div
        style={{
          position: 'absolute',
          top: '16px',
          left: '16px',
          display: 'flex',
          gap: '8px',
          alignItems: 'center',
          zIndex: 50,
        }}
      >
        <button
          type="button"
          onClick={handleResetCamera}
          style={{
            padding: '7px 12px',
            borderRadius: '8px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#475569',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)',
          }}
          title="Đặt lại góc quay camera 3D về mặc định"
        >
          🔄 Đặt lại góc nhìn
        </button>
      </div>

      {/* Floating 3D Tooltip Card */}
      {tooltip && (
        <div
          className="map3d-tooltip"
          style={{
            position: 'absolute',
            left: `${tooltip.x + 18}px`,
            top: `${tooltip.y - 45}px`,
            pointerEvents: 'none',
            zIndex: 100,
            minWidth: '210px',
            background: '#ffffff',
            backdropFilter: 'blur(8px)',
            border: '1px solid #cbd5e1',
            borderRadius: '10px',
            padding: '10px 14px',
            color: '#000000',
            boxShadow: '0 10px 25px -4px rgba(0, 0, 0, 0.18), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
          }}
        >
          <div>
            <div className="map3d-tooltip-header" style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '5px', marginBottom: '6px' }}>
              <span className="map3d-tooltip-name" style={{ color: tooltip.boundaryOnly ? '#be123c' : '#0284c7', fontWeight: 700, fontSize: '15px' }}>{tooltip.wardName}</span>
              <span className="map3d-tooltip-sub" style={{ color: '#000000', fontSize: '12px', fontWeight: 500, marginLeft: '6px' }}>
                {tooltip.isWholeCity ? '(Toàn thành phố)' : tooltip.boundaryOnly ? '(Ranh giới hành chính)' : '(Phường/Xã)'}
              </span>
            </div>
            <div className="map3d-tooltip-body">
              <div className="map3d-tooltip-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '4px 0' }}>
                <span className="map3d-tooltip-label" style={{ color: '#000000', fontWeight: 600, fontSize: '13px' }}>
                  {tooltip.isWholeCity ? 'Nhiệt độ LST TB:' : (tooltip.indicator === 'LST' ? 'Nhiệt độ LST:' : tooltip.indicator === 'NDVI' ? 'Chỉ số NDVI:' : 'Chỉ số TVDI:')}
                </span>
                <span className="map3d-tooltip-val" style={{ color: '#ea580c', fontWeight: 700, fontSize: '14px' }}>
                  {tooltip.isWholeCity ? tooltip.avgLst : tooltip.val} {tooltip.indicator === 'LST' || tooltip.isWholeCity ? '°C' : ''}
                </span>
              </div>
              {tooltip.isWholeCity && (
                <div className="map3d-tooltip-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '4px 0' }}>
                  <span className="map3d-tooltip-label" style={{ color: '#000000', fontWeight: 600, fontSize: '13px' }}>Chỉ số NDVI TB:</span>
                  <span className="map3d-tooltip-val" style={{ color: '#059669', fontWeight: 700, fontSize: '14px' }}>{tooltip.avgNdvi}</span>
                </div>
              )}
              {!tooltip.boundaryOnly && (
                <div className="map3d-tooltip-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '4px 0' }}>
                  <span className="map3d-tooltip-label" style={{ color: '#000000', fontWeight: 600, fontSize: '13px' }}>Độ cao khối 3D:</span>
                  <span className="map3d-tooltip-pct" style={{ color: '#059669', fontWeight: 700, fontSize: '14px' }}>{tooltip.pct}%</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3D View Helper Hint */}
      <div className="map3d-hint">
        <span>💡 Giữ chuột trái & kéo để xoay 360° | Chuột phải để di chuyển | Cuộn để phóng to/thu nhỏ | Di chuột vào Phường/Xã để xem thông tin</span>
      </div>
    </div>
  );
}
