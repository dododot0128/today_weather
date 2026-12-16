/**
 * 기상청 체감온도 공식 (겨울철: Wind Chill, 여름철/일반: 습구온도 기반 체감온도)
 */
export function calcFeelsLike(tempC, windMs, humidityPct) {
  const t = Number(tempC)
  const v = Math.max(0, Number(windMs))
  const rh = Math.min(100, Math.max(1, Number(humidityPct)))

  if (Number.isNaN(t)) return 0

  // 겨울철 체감온도 (기온 10°C 이하, 풍속 1.3 m/s 이상)
  if (t <= 10 && v >= 1.3) {
    const vKmh = v * 3.6
    const vPow = Math.pow(vKmh, 0.16)
    const chill = 13.12 + 0.6215 * t - 11.37 * vPow + 0.3965 * t * vPow
    return Math.round(chill * 10) / 10
  }

  // 여름철/온난기 체감온도 (기상청 습구온도 Tw 기반)
  if (t > 10) {
    const tw =
      t * Math.atan(0.151977 * Math.pow(rh + 8.313659, 0.5)) +
      Math.atan(t + rh) -
      Math.atan(rh - 1.676331) +
      0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) -
      4.686035
    const apparent = -0.2442 + 0.55399 * tw + 0.45535 * t - 0.0022 * tw * tw + 0.00278 * tw * t + 3.0
    return Math.round(apparent * 10) / 10
  }

  return Math.round(t * 10) / 10
}

/**
 * 기상청 하늘상태 코드(SKY: 1맑음, 3구름많음, 4흐림) 또는 전운량(0~10) 변환
 */
export function getCloudInfo({ skyCode, cloudOcta }) {
  if (skyCode !== undefined && skyCode !== null) {
    const code = Number(skyCode)
    if (code === 1) return { label: '맑음', level: 1, icon: '☀️', percent: 10 }
    if (code === 3) return { label: '구름많음', level: 3, icon: '⛅', percent: 65 }
    if (code === 4) return { label: '흐림', level: 4, icon: '☁️', percent: 90 }
  }
  if (cloudOcta !== undefined && cloudOcta !== null && cloudOcta >= 0) {
    const octa = Number(cloudOcta)
    const percent = Math.min(100, Math.round((octa / 10) * 100))
    if (octa <= 2) return { label: '맑음', level: 1, icon: '☀️', percent }
    if (octa <= 5) return { label: '구름조금', level: 2, icon: '🌤️', percent }
    if (octa <= 8) return { label: '구름많음', level: 3, icon: '⛅', percent }
    return { label: '흐림', level: 4, icon: '☁️', percent }
  }
  return { label: '맑음', level: 1, icon: '☀️', percent: 20 }
}

/**
 * 강수형태 코드(PTY) 및 강수량 파싱
 */
export function getPrecipitationInfo(ptyCode, rainValue) {
  const pty = Number(ptyCode || 0)
  const ptyMap = {
    0: '없음',
    1: '비',
    2: '비/눈',
    3: '눈',
    4: '소나기',
    5: '빗방울',
    6: '빗방울/눈날림',
    7: '눈날림',
  }
  const typeLabel = ptyMap[pty] || '없음'

  let mm = 0
  let display = '0mm'
  if (rainValue !== undefined && rainValue !== null) {
    const str = String(rainValue).trim()
    if (str === '강수없음' || str === '-' || str === '' || Number(str) < 0) {
      mm = 0
      display = '0mm'
    } else if (str.includes('미만')) {
      mm = 0.5
      display = str
    } else if (str.includes('이상')) {
      mm = 50
      display = str
    } else {
      const parsed = parseFloat(str)
      if (!Number.isNaN(parsed) && parsed > 0) {
        mm = parsed
        display = `${parsed}mm`
      }
    }
  }

  return { typeLabel, mm, display, hasRain: pty > 0 || mm > 0 }
}

function formatDiff(diff, unit = '°C') {
  const abs = Math.abs(diff).toFixed(1).replace(/\.0$/, '')
  return `${abs}${unit}`
}

/**
 * 오늘 기준 어제/내일 자연어 비교 문장 생성
 */
export function buildComparisonSummary(yesterday, today, tomorrow) {
  const todayVsYesterday = compareTwoDays('오늘', '어제', today, yesterday, true)
  const tomorrowVsToday = compareTwoDays('내일', '오늘', tomorrow, today, false)
  return {
    todayVsYesterday,
    tomorrowVsToday,
  }
}

function compareTwoDays(targetName, baseName, target, base, isPastCompare) {
  if (!target || !base) {
    return `${targetName}과 ${baseName}의 기상 데이터를 비교하는 중입니다.`
  }

  const tempDiff = Number((target.temp - base.temp).toFixed(1))
  const feelsDiff = Number((target.feelsLike - base.feelsLike).toFixed(1))
  const windDiff = Number((target.windSpeed - base.windSpeed).toFixed(1))
  const cloudDiff = target.cloud.level - base.cloud.level

  // 온도 표현
  let tempPhrase = ''
  if (Math.abs(tempDiff) < 0.3) {
    tempPhrase = `온도는 ${baseName}과 비슷`
  } else if (tempDiff > 0) {
    tempPhrase = `온도는 ${formatDiff(tempDiff, '도')} 더 높`
  } else {
    tempPhrase = `온도는 ${formatDiff(tempDiff, '도')} 낮`
  }

  // 부가 요인 (구름, 바람, 강수)
  const factors = []
  if (target.precipitation.hasRain && !base.precipitation.hasRain) {
    factors.push(`${target.precipitation.typeLabel} 소식이 있`)
  } else if (!target.precipitation.hasRain && base.precipitation.hasRain) {
    factors.push('비가 그쳐 맑아지')
  } else if (cloudDiff >= 1 || target.cloud.level >= 3) {
    factors.push(target.cloud.level >= 4 ? '하늘이 흐리' : '구름이 껴있')
  } else if (cloudDiff <= -1 || target.cloud.level === 1) {
    factors.push('해가 떠 맑')
  }

  if (windDiff >= 1.0 || target.windSpeed >= 4.5) {
    factors.push('바람이 많이 불어')
  } else if (windDiff <= -1.0 && base.windSpeed >= 3.5) {
    factors.push('바람이 잦아들어')
  }

  // 연결어미 자연스럽게 조합
  const hasOppositeFeels =
    (tempDiff > 0 && feelsDiff < 0) || (tempDiff < 0 && feelsDiff > 0)
  const tempConnector = hasOppositeFeels || (tempDiff < 0 && factors.length > 0) ? '지만' : '고'

  let factorPhrase = ''
  if (factors.length === 1) {
    factorPhrase = factors[0].endsWith('어') ? `${factors[0]} ` : `${factors[0]}고 `
  } else if (factors.length >= 2) {
    const first = factors[0].endsWith('어') ? `${factors[0]} ` : `${factors[0]}고 `
    const second = factors[1].endsWith('어') ? `${factors[1]} ` : `${factors[1]}어 `
    factorPhrase = `${first}${second}`
  } else {
    factorPhrase = ' '
  }

  // 체감온도 결론
  let feelsPhrase = ''
  if (Math.abs(feelsDiff) < 0.5) {
    feelsPhrase = `체감온도는 ${baseName}과 비슷하겠습니다.`
  } else if (feelsDiff > 0) {
    feelsPhrase = `체감온도는 더 높겠습니다.`
  } else {
    feelsPhrase = `체감온도는 더 낮겠습니다.`
  }

  if (tempPhrase.endsWith('비슷')) {
    return `${targetName}은 ${baseName}보다 ${tempPhrase}하${tempConnector} ${factorPhrase}${feelsPhrase}`.replace(/\s+/g, ' ')
  }
  return `${targetName}은 ${baseName}보다 ${tempPhrase}${tempConnector} ${factorPhrase}${feelsPhrase}`.replace(/\s+/g, ' ')
}
