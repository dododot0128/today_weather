/**
 * 대한민국 주요 지역 목록 (기상청 단기예보 격자 nx/ny 및 ASOS 종관관측소 stn 포함)
 */
export const KOREA_LOCATIONS = [
  { id: 'seoul', name: '서울특별시', lat: 37.5665, lon: 126.978, nx: 60, ny: 127, stn: 108 },
  { id: 'busan', name: '부산광역시', lat: 35.1796, lon: 129.0756, nx: 98, ny: 76, stn: 159 },
  { id: 'daegu', name: '대구광역시', lat: 35.8714, lon: 128.6014, nx: 89, ny: 90, stn: 143 },
  { id: 'incheon', name: '인천광역시', lat: 37.4563, lon: 126.7052, nx: 55, ny: 124, stn: 112 },
  { id: 'gwangju', name: '광주광역시', lat: 35.1595, lon: 126.8526, nx: 58, ny: 74, stn: 156 },
  { id: 'daejeon', name: '대전광역시', lat: 36.3504, lon: 127.3845, nx: 67, ny: 100, stn: 133 },
  { id: 'ulsan', name: '울산광역시', lat: 35.5384, lon: 129.3114, nx: 102, ny: 84, stn: 152 },
  { id: 'sejong', name: '세종특별자치시', lat: 36.48, lon: 127.289, nx: 66, ny: 103, stn: 239 },
  { id: 'suwon', name: '수원시 (경기)', lat: 37.2636, lon: 127.0286, nx: 60, ny: 121, stn: 119 },
  { id: 'chuncheon', name: '춘천시 (강원)', lat: 37.8813, lon: 127.7298, nx: 73, ny: 134, stn: 101 },
  { id: 'gangneung', name: '강릉시 (강원)', lat: 37.7519, lon: 128.8761, nx: 92, ny: 131, stn: 105 },
  { id: 'cheongju', name: '청주시 (충북)', lat: 36.6424, lon: 127.489, nx: 69, ny: 106, stn: 131 },
  { id: 'jeonju', name: '전주시 (전북)', lat: 35.8242, lon: 127.148, nx: 63, ny: 89, stn: 146 },
  { id: 'changwon', name: '창원시 (경남)', lat: 35.228, lon: 128.6811, nx: 90, ny: 77, stn: 155 },
  { id: 'jeju', name: '제주시 (제주)', lat: 33.4996, lon: 126.5312, nx: 52, ny: 38, stn: 184 },
]

/**
 * 위도/경도를 기상청 단기예보 격자 좌표(nx, ny)로 변환 (LCC DFS 투영)
 */
export function latLonToGrid(lat, lon) {
  const RE = 6371.00877
  const GRID = 5.0
  const SLAT1 = 30.0
  const SLAT2 = 60.0
  const OLON = 126.0
  const OLAT = 38.0
  const XO = 43
  const YO = 136

  const DEGRAD = Math.PI / 180.0
  const re = RE / GRID
  const slat1 = SLAT1 * DEGRAD
  const slat2 = SLAT2 * DEGRAD
  const olon = OLON * DEGRAD
  const olat = OLAT * DEGRAD

  let sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5)
  sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn)
  let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5)
  sf = (Math.pow(sf, sn) * Math.cos(slat1)) / sn
  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5)
  ro = (re * sf) / Math.pow(ro, sn)

  let ra = Math.tan(Math.PI * 0.25 + lat * DEGRAD * 0.5)
  ra = (re * sf) / Math.pow(ra, sn)
  let theta = lon * DEGRAD - olon
  if (theta > Math.PI) theta -= 2.0 * Math.PI
  if (theta < -Math.PI) theta += 2.0 * Math.PI
  theta *= sn

  const nx = Math.floor(ra * Math.sin(theta) + XO + 0.5)
  const ny = Math.floor(ro - ra * Math.cos(theta) + YO + 0.5)
  return { nx, ny }
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * 현재 위도/경도에서 가장 가까운 지역 및 ASOS 관측소 찾기
 */
export function findNearestLocation(lat, lon) {
  let nearest = KOREA_LOCATIONS[0]
  let minDist = Infinity
  for (const loc of KOREA_LOCATIONS) {
    const dist = haversineKm(lat, lon, loc.lat, loc.lon)
    if (dist < minDist) {
      minDist = dist
      nearest = loc
    }
  }
  const { nx, ny } = latLonToGrid(lat, lon)
  return {
    id: 'current',
    name: `현재 위치 (${nearest.name} 인근)`,
    shortName: nearest.name,
    lat,
    lon,
    nx,
    ny,
    stn: nearest.stn,
  }
}
