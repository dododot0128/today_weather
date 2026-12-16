import { calcFeelsLike, getCloudInfo, getPrecipitationInfo } from '../utils/weatherCalc'

const AUTH_KEY = import.meta.env.VITE_KMA_AUTH_KEY || 'ymZtbkUCTdSmbW5FAq3U9w'
const API_BASE = '/kma-api'

export class KmaApiError extends Error {
  constructor(message, status = 500, isNotApplied = false) {
    super(message)
    this.name = 'KmaApiError'
    this.status = status
    this.isNotApplied = isNotApplied
  }
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function formatDateYMD(date) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`
}

/**
 * 단기예보(getVilageFcst) 발표 시각 계산 (02, 05, 08, 11, 14, 17, 20, 23시 + 15분 이후 제공)
 */
function getLatestVilageBase(now) {
  const baseHours = [2, 5, 8, 11, 14, 17, 20, 23]
  const currentMinutes = now.getHours() * 60 + now.getMinutes()
  let selectedHour = null

  for (let i = baseHours.length - 1; i >= 0; i--) {
    if (currentMinutes >= baseHours[i] * 60 + 15) {
      selectedHour = baseHours[i]
      break
    }
  }

  const baseDateObj = new Date(now)
  if (selectedHour === null) {
    baseDateObj.setDate(baseDateObj.getDate() - 1)
    selectedHour = 23
  }

  return {
    baseDate: formatDateYMD(baseDateObj),
    baseTime: `${pad2(selectedHour)}00`,
  }
}

async function fetchJsonWithCheck(url) {
  const res = await fetch(url)
  const text = await res.text()
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    throw new KmaApiError('기상청 API 응답을 JSON으로 파싱할 수 없습니다.', res.status)
  }

  if (data?.result?.status === 403 || res.status === 403) {
    throw new KmaApiError(
      data?.result?.message || '활용신청이 필요한 API 입니다.',
      403,
      true
    )
  }

  const header = data?.response?.header
  if (header && header.resultCode !== '00') {
    throw new KmaApiError(header.resultMsg || '기상청 API 오류', res.status)
  }

  return data
}

/**
 * 지상관측 시간자료(kma_sfctm2.php, disp=1 JSON) 단건 조회
 */
async function fetchAsosHourly(stn, targetDate, label) {
  const tm = `${formatDateYMD(targetDate)}${pad2(targetDate.getHours())}00`
  const url = `${API_BASE}/api/typ01/url/kma_sfctm2.php?tm=${tm}&stn=${stn}&help=0&disp=1&authKey=${AUTH_KEY}`

  const res = await fetch(url)
  const text = await res.text()

  let parsed = null
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new KmaApiError('지상관측 시간자료 응답을 파싱할 수 없습니다.', res.status)
  }

  if (parsed?.result?.status === 403 || res.status === 403) {
    throw new KmaApiError(
      parsed?.result?.message || '지상관측 시간자료 API 활용신청이 필요합니다.',
      403,
      true
    )
  }

  const row = Array.isArray(parsed) ? parsed[0] : parsed
  if (!row || !row.TM) {
    throw new KmaApiError(`${label} 관측 데이터를 찾을 수 없습니다. (${tm})`, 404)
  }

  const rawTemp = parseFloat(row.TA)
  const rawWind = parseFloat(row.WS)
  const rawHum = parseFloat(row.HM)
  const rawRain = parseFloat(row.RN)
  const rawCloud = parseFloat(row.CA_TOT)

  const temp = Number.isNaN(rawTemp) || rawTemp <= -90 ? 0 : Math.round(rawTemp * 10) / 10
  const windSpeed = Number.isNaN(rawWind) || rawWind < 0 ? 0 : Math.round(rawWind * 10) / 10
  const humidity = Number.isNaN(rawHum) || rawHum < 0 ? 50 : Math.round(rawHum)
  const rainMm = Number.isNaN(rawRain) || rawRain < 0 ? 0 : rawRain
  const cloud = getCloudInfo({
    cloudOcta: Number.isNaN(rawCloud) || rawCloud < 0 ? 0 : rawCloud,
  })

  return {
    label,
    dateLabel: `${targetDate.getMonth() + 1}월 ${targetDate.getDate()}일 ${pad2(targetDate.getHours())}:00`,
    temp,
    humidity,
    windSpeed,
    cloud,
    precipitation: getPrecipitationInfo(rainMm > 0 ? 1 : 0, rainMm > 0 ? `${rainMm}` : '0'),
    pop: rainMm > 0 ? 100 : 0,
    feelsLike: calcFeelsLike(temp, windSpeed, humidity),
  }
}

/**
 * 동네예보 격자자료(nph-dfs_shrt_grd) 단일 변수 조회
 * 전국 149 x 253 격자(37,697개) 중 (nx, ny) 위치 값 추출
 */
async function fetchDfsGridVar(tmfc, tmef, varName, nx, ny) {
  const url =
    `${API_BASE}/api/typ01/cgi-bin/url/nph-dfs_shrt_grd` +
    `?tmfc=${tmfc}&tmef=${tmef}&vars=${varName}&authKey=${AUTH_KEY}`

  const res = await fetch(url)
  const text = await res.text()

  if (text.trim().startsWith('{')) {
    const json = JSON.parse(text)
    if (json?.result?.status === 403 || res.status === 403) {
      throw new KmaApiError(
        json?.result?.message || '동네예보 격자자료 API 활용신청이 필요합니다.',
        403,
        true
      )
    }
  }

  // 주석(#) 제외 후 콤마/공백 구분 숫자 배열로 평탄화
  const values = text
    .split('\n')
    .filter((line) => line.trim() && !line.trim().startsWith('#'))
    .join(' ')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)

  if (values.length < 149 * 253) {
    throw new KmaApiError(`격자자료(${varName}) 응답 길이가 부족합니다.`, 500)
  }

  const idx = (ny - 1) * 149 + (nx - 1)
  const raw = values[idx]
  const num = parseFloat(raw)
  return Number.isNaN(num) ? raw : num
}

/**
 * 동네예보 격자자료(nph-dfs_shrt_grd)로 내일 같은 시각 예보 조회
 */
async function fetchTomorrowFromGrid(nx, ny, now) {
  const { baseDate, baseTime } = getLatestVilageBase(now)
  const tmfc = `${baseDate}${baseTime.slice(0, 2)}`

  const tomorrowDate = new Date(now)
  tomorrowDate.setDate(tomorrowDate.getDate() + 1)
  const tmef = `${formatDateYMD(tomorrowDate)}${pad2(now.getHours())}`

  const [tmp, reh, wsd, sky, pty, pcp, pop] = await Promise.all([
    fetchDfsGridVar(tmfc, tmef, 'TMP', nx, ny),
    fetchDfsGridVar(tmfc, tmef, 'REH', nx, ny),
    fetchDfsGridVar(tmfc, tmef, 'WSD', nx, ny),
    fetchDfsGridVar(tmfc, tmef, 'SKY', nx, ny),
    fetchDfsGridVar(tmfc, tmef, 'PTY', nx, ny),
    fetchDfsGridVar(tmfc, tmef, 'PCP', nx, ny),
    fetchDfsGridVar(tmfc, tmef, 'POP', nx, ny),
  ])

  const tmrTemp = Number(tmp) <= -90 ? 0 : Number(tmp)
  const tmrHumidity = Number(reh) < 0 ? 50 : Number(reh)
  const tmrWind = Number(wsd) < 0 ? 1.5 : Number(wsd)
  const tmrCloud = getCloudInfo({ skyCode: Number(sky) < 0 ? 1 : Number(sky) })
  const tmrPty = Number(pty) < 0 ? 0 : Number(pty)
  const tmrRain = Number(pcp) < 0 ? '0' : String(pcp)

  return {
    label: '내일',
    dateLabel: `${tomorrowDate.getMonth() + 1}월 ${tomorrowDate.getDate()}일 ${pad2(now.getHours())}:00`,
    temp: Math.round(tmrTemp * 10) / 10,
    humidity: Math.round(tmrHumidity),
    windSpeed: Math.round(tmrWind * 10) / 10,
    cloud: tmrCloud,
    precipitation: getPrecipitationInfo(tmrPty, tmrRain),
    pop: Math.max(0, Number(pop) || 0),
    feelsLike: calcFeelsLike(tmrTemp, tmrWind, tmrHumidity),
  }
}

/**
 * 단기예보(getVilageFcst)로 내일 같은 시각 예보 조회 (폴백용)
 */
async function fetchTomorrowForecast(nx, ny, now) {
  try {
    return await fetchTomorrowFromGrid(nx, ny, now)
  } catch (gridErr) {
    // 격자 API 실패 시 VilageFcstInfoService_2.0 폴백 시도
    const { baseDate, baseTime } = getLatestVilageBase(now)
    const fcstUrl =
      `${API_BASE}/api/typ02/openApi/VilageFcstInfoService_2.0/getVilageFcst` +
      `?pageNo=1&numOfRows=1000&dataType=JSON&base_date=${baseDate}&base_time=${baseTime}` +
      `&nx=${nx}&ny=${ny}&authKey=${AUTH_KEY}`

    try {
      const fcstData = await fetchJsonWithCheck(fcstUrl)
      const items = fcstData?.response?.body?.items?.item || []

      const tomorrowDate = new Date(now)
      tomorrowDate.setDate(tomorrowDate.getDate() + 1)
      const tomorrowYMD = formatDateYMD(tomorrowDate)
      const targetHourStr = `${pad2(now.getHours())}00`

      const pickByDateTime = (fcstDate, fcstTime) => {
        const map = {}
        for (const item of items) {
          if (item.fcstDate === fcstDate && item.fcstTime === fcstTime) {
            map[item.category] = item.fcstValue
          }
        }
        return map
      }

      let tomorrowMap = pickByDateTime(tomorrowYMD, targetHourStr)
      if (Object.keys(tomorrowMap).length === 0) {
        tomorrowMap = pickByDateTime(tomorrowYMD, '1200')
      }

      const tmrTemp = Number(tomorrowMap.TMP ?? 0)
      const tmrHumidity = Number(tomorrowMap.REH ?? 50)
      const tmrWind = Number(tomorrowMap.WSD ?? 1.5)
      const tmrPty = tomorrowMap.PTY ?? 0
      const tmrRain = tomorrowMap.PCP ?? '0'
      const tmrCloud = getCloudInfo({ skyCode: tomorrowMap.SKY ?? 1 })

      return {
        label: '내일',
        dateLabel: `${tomorrowDate.getMonth() + 1}월 ${tomorrowDate.getDate()}일 ${pad2(now.getHours())}:00`,
        temp: Math.round(tmrTemp * 10) / 10,
        humidity: Math.round(tmrHumidity),
        windSpeed: Math.round(tmrWind * 10) / 10,
        cloud: tmrCloud,
        precipitation: getPrecipitationInfo(tmrPty, tmrRain),
        pop: Number(tomorrowMap.POP ?? 0),
        feelsLike: calcFeelsLike(tmrTemp, tmrWind, tmrHumidity),
      }
    } catch {
      throw gridErr
    }
  }
}

/**
 * 어제 / 오늘 / 내일 전체 날씨 데이터 조회
 * - 어제, 오늘(현재 기준 가장 최근 정시): 지상관측 시간자료(kma_sfctm2.php)
 * - 내일: 단기예보(getVilageFcst)
 */
export async function fetchWeatherBundle(location, now = new Date()) {
  const todayTarget = new Date(now)
  // 매시 정각 자료는 약 5~10분 이후 안정적으로 제공되므로 10분 이전이면 직전 정시 사용
  if (todayTarget.getMinutes() < 10) {
    todayTarget.setHours(todayTarget.getHours() - 1)
  }

  const yesterdayTarget = new Date(todayTarget)
  yesterdayTarget.setDate(yesterdayTarget.getDate() - 1)

  const [ystResult, todResult, tmrResult] = await Promise.allSettled([
    fetchAsosHourly(location.stn, yesterdayTarget, '어제'),
    fetchAsosHourly(location.stn, todayTarget, '오늘'),
    fetchTomorrowForecast(location.nx, location.ny, now),
  ])

  if (todResult.status === 'rejected' && ystResult.status === 'rejected') {
    throw todResult.reason
  }

  const yesterday = ystResult.status === 'fulfilled' ? ystResult.value : null
  const today = todResult.status === 'fulfilled' ? todResult.value : null
  const tomorrow = tmrResult.status === 'fulfilled' ? tmrResult.value : null

  const notices = []
  if (ystResult.status === 'rejected') {
    notices.push(`어제 관측자료 오류: ${ystResult.reason?.message}`)
  }
  if (tmrResult.status === 'rejected') {
    if (tmrResult.reason?.isNotApplied) {
      notices.push(
        '어제·오늘 날씨는 지상관측 시간자료(kma_sfctm2) 실측 데이터입니다. 내일 예보는 기상청 API허브에서 "단기예보 조회서비스(VilageFcstInfoService_2.0)" 활용신청 시 표시됩니다.'
      )
    } else {
      notices.push(`내일 예보 조회 실패: ${tmrResult.reason?.message}`)
    }
  }

  return {
    yesterday,
    today,
    tomorrow,
    notice: notices.join(' '),
    isDemo: false,
  }
}

/**
 * API 활용신청 전 UI 미리보기용 샘플 데이터 생성 (현재 시각 기준)
 */
export function getDemoWeatherBundle(location, now = new Date()) {
  const ystDate = new Date(now)
  ystDate.setDate(ystDate.getDate() - 1)
  const tmrDate = new Date(now)
  tmrDate.setDate(tmrDate.getDate() + 1)

  const month = now.getMonth() + 1
  const isWinter = month === 12 || month <= 2
  const baseTemp = isWinter ? 3.5 : month >= 6 && month <= 8 ? 27.5 : 16.5
  const latOffset = Math.round((37.5 - location.lat) * 1.4 * 10) / 10

  const ystTemp = Math.round((baseTemp + latOffset + 1.0) * 10) / 10
  const ystHum = 48
  const ystWind = 1.8

  const todTemp = Math.round((ystTemp - 1.0) * 10) / 10
  const todHum = 62
  const todWind = 4.6

  const tmrTemp = Math.round((todTemp + 3.0) * 10) / 10
  const tmrHum = 42
  const tmrWind = 1.6

  const hhmm = `${pad2(now.getHours())}:00`

  return {
    yesterday: {
      label: '어제',
      dateLabel: `${ystDate.getMonth() + 1}월 ${ystDate.getDate()}일 ${hhmm}`,
      temp: ystTemp,
      humidity: ystHum,
      windSpeed: ystWind,
      cloud: getCloudInfo({ skyCode: 1 }),
      precipitation: getPrecipitationInfo(0, '0'),
      pop: 10,
      feelsLike: calcFeelsLike(ystTemp, ystWind, ystHum),
    },
    today: {
      label: '오늘',
      dateLabel: `${now.getMonth() + 1}월 ${now.getDate()}일 ${hhmm}`,
      temp: todTemp,
      humidity: todHum,
      windSpeed: todWind,
      cloud: getCloudInfo({ skyCode: 3 }),
      precipitation: getPrecipitationInfo(0, '0'),
      pop: 30,
      feelsLike: calcFeelsLike(todTemp, todWind, todHum),
    },
    tomorrow: {
      label: '내일',
      dateLabel: `${tmrDate.getMonth() + 1}월 ${tmrDate.getDate()}일 ${hhmm}`,
      temp: tmrTemp,
      humidity: tmrHum,
      windSpeed: tmrWind,
      cloud: getCloudInfo({ skyCode: 1 }),
      precipitation: getPrecipitationInfo(0, '0'),
      pop: 0,
      feelsLike: calcFeelsLike(tmrTemp, tmrWind, tmrHum),
    },
    notice: '',
    isDemo: true,
  }
}
