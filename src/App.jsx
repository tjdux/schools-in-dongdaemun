import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { toPng } from "html-to-image";
import schoolsData from "./data/schools.json";

// SVG 뷰박스 설정
const SVG_WIDTH = 800;
const SVG_HEIGHT = 700;
const PADDING = 20;

// 표시할 동 목록
const VISIBLE_DONGS = [
  "신설동", "용두동", "제기동", "청량리동",
  "회기동", "휘경1동", "휘경2동", "이문1동", "이문2동",
];

// 위경도 → SVG 좌표 변환 (bounds를 인자로 받음)
const lngLatToSvg = (lng, lat, bounds) => {
  const x =
    PADDING +
    ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) *
      (SVG_WIDTH - 2 * PADDING);
  const y =
    PADDING +
    ((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) *
      (SVG_HEIGHT - 2 * PADDING);
  return { x, y };
};

// GeoJSON 좌표를 SVG path 문자열로 변환
const coordsToPath = (coordinates, geometryType, bounds) => {
  const rings =
    geometryType === "MultiPolygon" ? coordinates[0][0] : coordinates[0];
  if (!rings || rings.length === 0) return "";

  const points = rings.map((coord) => {
    const { x, y } = lngLatToSvg(coord[0], coord[1], bounds);
    return `${x},${y}`;
  });

  return `M ${points.join(" L ")} Z`;
};

// 폴리곤 centroid 계산
const getPolygonCentroid = (coordinates, geometryType, bounds) => {
  const rings =
    geometryType === "MultiPolygon" ? coordinates[0][0] : coordinates[0];
  if (!rings || rings.length === 0) return { x: 0, y: 0 };

  const points = rings.map((coord) => lngLatToSvg(coord[0], coord[1], bounds));

  let signedArea = 0;
  let cx = 0;
  let cy = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const x0 = points[i].x;
    const y0 = points[i].y;
    const x1 = points[i + 1].x;
    const y1 = points[i + 1].y;

    const a = x0 * y1 - x1 * y0;
    signedArea += a;
    cx += (x0 + x1) * a;
    cy += (y0 + y1) * a;
  }

  signedArea *= 0.5;
  cx = cx / (6 * signedArea);
  cy = cy / (6 * signedArea);

  return { x: cx, y: cy };
};

// 학교 타입별 색상
const SCHOOL_COLORS = {
  "초": "#4ade80", // green
  "중": "#60a5fa", // blue
  "고": "#f472b6", // pink
  "대": "#facc15"
};

// 특정 동에 대한 라벨 위치 수동 조정
const labelOffsets = {
  회기동: {x: 0, y: 25}
};

const getLabelPosition = (coordinates, geometryType, dongName, bounds) => {
  const center = getPolygonCentroid(coordinates, geometryType, bounds);
  const offset = labelOffsets[dongName] || { x: 0, y: 0 };
  return {
    x: center.x + offset.x,
    y: center.y + offset.y,
  };
};

// 행정동 이름 추출
const extractDongName = (fullName) => {
  const parts = fullName.split(" ");
  return parts[parts.length - 1];
};

// 필터링된 피처에서 bounds 계산
const computeBounds = (features) => {
  let minLng = Infinity, maxLng = -Infinity;
  let minLat = Infinity, maxLat = -Infinity;

  features.forEach((feature) => {
    const type = feature.geometry.type;
    const rings =
      type === "MultiPolygon"
        ? feature.geometry.coordinates[0][0]
        : feature.geometry.coordinates[0];

    rings.forEach(([lng, lat]) => {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    });
  });

  // 약간의 여백
  const lngPad = (maxLng - minLng) * 0.03;
  const latPad = (maxLat - minLat) * 0.03;

  return {
    minLng: minLng - lngPad,
    maxLng: maxLng + lngPad,
    minLat: minLat - latPad,
    maxLat: maxLat + latPad,
  };
};

function App() {
  const [geoData, setGeoData] = useState(null);
  const [loading, setLoading] = useState(true);
  const mapRef = useRef(null);

  // GeoJSON 데이터 로드
  useEffect(() => {
    fetch("/dongdaemun.geojson")
      .then((res) => res.json())
      .then((data) => {
        setGeoData(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error("GeoJSON 로드 실패:", err);
        setLoading(false);
      });
  }, []);

  // 필터링된 피처와 bounds를 메모이제이션
  const { filteredFeatures, bounds } = useMemo(() => {
    if (!geoData) return { filteredFeatures: [], bounds: null };

    const filtered = geoData.features.filter((feature) => {
      const dongName = extractDongName(feature.properties.adm_nm);
      return VISIBLE_DONGS.includes(dongName);
    });

    return {
      filteredFeatures: filtered,
      bounds: computeBounds(filtered),
    };
  }, [geoData]);

  const handleExportPng = useCallback(() => {
    if (mapRef.current === null) return;

    toPng(mapRef.current, {
      cacheBust: true,
      backgroundColor: "#2a2a2a",
      pixelRatio: 2,
    })
      .then((dataUrl) => {
        const link = document.createElement("a");
        link.download = "dongdaemun-map.png";
        link.href = dataUrl;
        link.click();
      })
      .catch((err) => {
        console.error("PNG 저장 실패:", err);
      });
  }, [mapRef]);

  if (loading || !bounds) {
    return (
      <div className="min-h-screen bg-gray-900 text-white flex items-center justify-center">
        <div className="text-xl">지도 데이터 로딩 중...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 text-white p-4">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold text-center mb-4">
          동대문구 학교 지도
        </h1>

        <div ref={mapRef} className="bg-gray-800 rounded-lg p-2 mb-4">
          <svg
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="w-full h-auto"
          >
            {/* 배경 */}
            <rect
              x="0"
              y="0"
              width={SVG_WIDTH}
              height={SVG_HEIGHT}
              fill="#3a3a3a"
            />

            {/* 제목 */}
            <rect
              x={46}
              y={49}
              width={368}
              height={72}
              rx={8}
              fill="none"
              stroke="#888"
              strokeWidth="2"
            />
            <rect
              x={52}
              y={55}
              width={356}
              height={60}
              rx={5}
              fill="none"
              stroke="#888"
              strokeWidth="2"
            />
            <text
              x={230}
              y={53 + 35}
              fill="#fff"
              fontSize="44"
              fontWeight="700"
              textAnchor="middle"
              dominantBaseline="middle"
            >
              동대문구 학교
            </text>

            {/* 행정동 폴리곤 */}
            {filteredFeatures.map((feature, idx) => {
              const geometryType = feature.geometry.type;
              const path = coordsToPath(
                feature.geometry.coordinates,
                geometryType,
                bounds,
              );
              const dongName = extractDongName(feature.properties.adm_nm);
              const labelPos = getLabelPosition(
                feature.geometry.coordinates,
                geometryType,
                dongName,
                bounds,
              );

              return (
                <g key={idx}>
                  <path
                    d={path}
                    fill="#5a5a5a"
                    stroke="#888"
                    strokeWidth="1.5"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    fill="#bbb"
                    fontSize="13"
                    fontWeight="500"
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {dongName}
                  </text>
                </g>
              );
            })}

            {/* 학교 마커 */}
            {bounds && schoolsData.features.map((school, idx) => {
              const [lng, lat] = school.geometry.coordinates;
              if (lat > 90 || lat < -90) return null;
              const { x, y } = lngLatToSvg(lng, lat, bounds);
              const color = SCHOOL_COLORS[school.properties.type] || "#fff";
              const name = school.properties.name
                .replace("초등학교", "초")
                .replace("여자중학교", "여중")
                .replace("여자고등학교", "여고")
                .replace("중학교", "중")
                .replace("고등학교", "고");
              const labelBelow = name === "대광고" || name === "성일중" || name === "정화여중" || name === "경희여중" || name === "휘경여고" || name === "휘경여중" || name === "서울시립대";
              const labelRight = name === "서울정화고" || name === "청량고" || name === "청량중" || name === "경희고" || name === "경희중" || name === "청량초" || name === "전동중" || name === "삼육초" || name === "홍릉초";
              const labelLeft = name === "경희초" || name === "KAIST 서울캠퍼스";
              const labelFiveClock = name.includes("(구");
              const labelX = labelFiveClock ? x + 8 : labelRight ? x + 8 : labelLeft ? x - 8 : name === "휘봉초" ? x + 10 : x;
              const labelY = labelFiveClock ? y + 10 : labelBelow ? y + 16 : labelRight ? (name === "청량중" || name === "경희중" ? y + 5 : y) : labelLeft ? y : y - 12;
              const anchor = labelFiveClock ? "start" : labelRight ? "start" : labelLeft ? "end" : "middle";

              return (
                <g key={`school-${idx}`}>
                  <circle
                    cx={x}
                    cy={y}
                    r={5}
                    fill={color}
                    stroke="#222"
                    strokeWidth="1.5"
                  />
                  <text
                    x={labelX}
                    y={labelY}
                    fill={color}
                    fontSize="13"
                    fontWeight="700"
                    textAnchor={anchor}
                    dominantBaseline="middle"
                  >
                    {name.includes("(구") ? (
                      <>
                        <tspan x={labelX} dy="0">{name.split(" (구")[0]}</tspan>
                        <tspan x={labelX} dy="15">(구{name.split("(구")[1]}</tspan>
                      </>
                    ) : name}
                  </text>
                </g>
              );
            })}

            {/* 범례 */}
            <g transform={`translate(${SVG_WIDTH - 140}, ${SVG_HEIGHT - 90})`}>
              <rect x={0} y={0} width={120} height={100} rx={6} fill="#333" stroke="#666" strokeWidth="1" />
              {[
                { label: "초등학교", color: SCHOOL_COLORS["초"], dy: 20 },
                { label: "중학교", color: SCHOOL_COLORS["중"], dy: 40 },
                { label: "고등학교", color: SCHOOL_COLORS["고"], dy: 60 },
                { label: "대학교", color: SCHOOL_COLORS["대"], dy: 80 },
              ].map((item) => (
                <g key={item.label}>
                  <circle cx={20} cy={item.dy} r={5} fill={item.color} />
                  <text x={32} y={item.dy} fill="#ddd" fontSize="12" dominantBaseline="middle">
                    {item.label}
                  </text>
                </g>
              ))}
            </g>
          </svg>
        </div>

        {/* PNG 저장 버튼 */}
        <div className="flex justify-end">
          <button
            onClick={handleExportPng}
            className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg font-medium transition-colors flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
              />
            </svg>
            PNG 저장
          </button>
        </div>
      </div>
    </div>
  );
}

export default App;
