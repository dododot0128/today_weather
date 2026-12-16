<script setup>
import { ref, computed, onMounted } from 'vue'
import { KOREA_LOCATIONS, findNearestLocation } from './data/locations'
import { buildComparisonSummary } from './utils/weatherCalc'
import { fetchWeatherBundle, getDemoWeatherBundle } from './services/kmaApi'

const selectedLocationId = ref('auto')
const currentLocation = ref(KOREA_LOCATIONS[0]) // 기본 폴백: 서울
const geoStatus = ref('위치 확인 중...')
const nowTime = ref(new Date())

const loading = ref(false)
const apiNotice = ref('')
const isDemoMode = ref(false)
const weather = ref({
  yesterday: null,
  today: null,
  tomorrow: null,
})

const formattedNow = computed(() => {
  const d = nowTime.value
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())} 기준`
})

const comparison = computed(() => {
  return buildComparisonSummary(
    weather.value.yesterday,
    weather.value.today,
    weather.value.tomorrow
  )
})

const dayCards = computed(() => [
  { key: 'yesterday', title: '어제', data: weather.value.yesterday, isToday: false },
  { key: 'today', title: '오늘', data: weather.value.today, isToday: true },
  { key: 'tomorrow', title: '내일', data: weather.value.tomorrow, isToday: false },
])

function formatTempDiffBadge(target, base) {
  if (!target || !base) return null
  const diff = Number((target.temp - base.temp).toFixed(1))
  if (Math.abs(diff) < 0.1) return { text: '어제/오늘과 동일', cls: 'same' }
  const sign = diff > 0 ? '▲' : '▼'
  return {
    text: `${sign} ${Math.abs(diff).toFixed(1).replace(/\.0$/, '')}°`,
    cls: diff > 0 ? 'warm' : 'cool',
  }
}

async function loadWeather(loc) {
  loading.value = true
  apiNotice.value = ''
  nowTime.value = new Date()

  try {
    const bundle = await fetchWeatherBundle(loc, nowTime.value)
    weather.value = {
      yesterday: bundle.yesterday,
      today: bundle.today,
      tomorrow: bundle.tomorrow,
    }
    isDemoMode.value = false
    if (bundle.notice) {
      apiNotice.value = bundle.notice
    }
  } catch (err) {
    // 403 활용신청 미완료 또는 네트워크 오류 시 샘플 데이터로 미리보기 제공
    const demo = getDemoWeatherBundle(loc, nowTime.value)
    weather.value = {
      yesterday: demo.yesterday,
      today: demo.today,
      tomorrow: demo.tomorrow,
    }
    isDemoMode.value = true
    if (err?.isNotApplied) {
      apiNotice.value =
        '기상청 API허브 인증키(ymZtbkUCTdSmbW5FAq3U9w)에 해당 API 활용신청이 완료되지 않아 샘플 데이터로 표시 중입니다. (apihub.kma.go.kr에서 단기예보 조회서비스 & 지상관측 시간자료 활용신청 필요)'
    } else {
      apiNotice.value = `기상청 API 호출 중 오류가 발생하여 샘플 데이터로 표시합니다. (${err?.message || '알 수 없는 오류'})`
    }
  } finally {
    loading.value = false
  }
}

function detectMyLocation() {
  if (!navigator.geolocation) {
    geoStatus.value = '위치 정보 미지원 (서울 기본)'
    currentLocation.value = KOREA_LOCATIONS[0]
    loadWeather(currentLocation.value)
    return
  }

  geoStatus.value = '내 위치 확인 중...'
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const detected = findNearestLocation(pos.coords.latitude, pos.coords.longitude)
      currentLocation.value = detected
      geoStatus.value = detected.name
      loadWeather(detected)
    },
    () => {
      geoStatus.value = '위치 권한 거부됨 (서울 기본)'
      currentLocation.value = KOREA_LOCATIONS[0]
      loadWeather(currentLocation.value)
    },
    { enableHighAccuracy: false, timeout: 6000 }
  )
}

function onLocationChange() {
  if (selectedLocationId.value === 'auto') {
    detectMyLocation()
    return
  }
  const found = KOREA_LOCATIONS.find((l) => l.id === selectedLocationId.value)
  if (found) {
    currentLocation.value = found
    geoStatus.value = found.name
    loadWeather(found)
  }
}

function refreshWeather() {
  loadWeather(currentLocation.value)
}

onMounted(() => {
  detectMyLocation()
})
</script>

<template>
  <div class="container">
    <!-- 상단 헤더 & 위치 선택 Selectbox -->
    <header class="top-bar">
      <div class="title-area">
        <h1>오늘의 날씨</h1>
        <p class="subtitle">
          <span>{{ formattedNow }}</span>
          <span class="dot">·</span>
          <span>{{ currentLocation.name }}</span>
        </p>
      </div>

      <div class="controls">
        <label class="select-wrap" for="location-select">
          <span class="sr-only">지역 선택</span>
          <select
            id="location-select"
            v-model="selectedLocationId"
            @change="onLocationChange"
          >
            <option value="auto">📍 현재 위치 (내 위치 자동)</option>
            <option
              v-for="loc in KOREA_LOCATIONS"
              :key="loc.id"
              :value="loc.id"
            >
              {{ loc.name }}
            </option>
          </select>
        </label>

        <button class="refresh-btn" :disabled="loading" @click="refreshWeather">
          {{ loading ? '불러오는 중...' : '새로고침' }}
        </button>
      </div>
    </header>

    <!-- API 안내 배너 -->
    <div v-if="apiNotice" class="notice-banner" :class="{ demo: isDemoMode }">
      <strong>{{ isDemoMode ? '미리보기 모드' : '알림' }}</strong>
      <span>{{ apiNotice }}</span>
    </div>

    <!-- 상단: 어제 / 오늘 / 내일 날씨(온도) 카드 -->
    <section class="cards-grid" aria-label="어제 오늘 내일 기온">
      <article
        v-for="card in dayCards"
        :key="card.key"
        class="day-card"
        :class="{ today: card.isToday }"
      >
        <div class="card-head">
          <span class="day-badge" :class="{ active: card.isToday }">
            {{ card.title }}
          </span>
          <span class="date-text">{{ card.data?.dateLabel || '-' }}</span>
        </div>

        <div v-if="card.data" class="card-body">
          <div class="weather-icon">{{ card.data.cloud.icon }}</div>
          <div class="temp-row">
            <span class="temp-value">{{ card.data.temp }}°</span>
            <span class="sky-label">{{ card.data.cloud.label }}</span>
          </div>
          <div class="feels-sub">
            체감온도 <strong>{{ card.data.feelsLike }}°C</strong>
          </div>

          <div
            v-if="card.key === 'today' && weather.yesterday"
            class="diff-pill"
            :class="formatTempDiffBadge(weather.today, weather.yesterday)?.cls"
          >
            어제보다 {{ formatTempDiffBadge(weather.today, weather.yesterday)?.text }}
          </div>
          <div
            v-else-if="card.key === 'tomorrow' && weather.today"
            class="diff-pill"
            :class="formatTempDiffBadge(weather.tomorrow, weather.today)?.cls"
          >
            오늘보다 {{ formatTempDiffBadge(weather.tomorrow, weather.today)?.text }}
          </div>
          
        </div>
        <div v-else class="card-empty">데이터 없음</div>
      </article>
    </section>

    <!-- 하단: 오늘 기준 어제·내일 비교 텍스트 요약 -->
    <section class="summary-panel" aria-label="날씨 비교 요약">
      <div class="summary-list">
        <div class="summary-item">
          <span class="summary-tag past">오늘은?</span>
          <p>{{ comparison.todayVsYesterday }}</p>
        </div>
        <div class="summary-item">
          <span class="summary-tag future">내일은?</span>
          <p>{{ comparison.tomorrowVsToday }}</p>
        </div>
      </div>
    </section>

    <!-- 하단: 상세 기상 정보 비교표 (온도/강수/습도/구름/바람/체감온도) -->
    <section class="details-panel" aria-label="상세 날씨 수치 비교">
      <div class="panel-header">
        <h2>상세 기상 정보 (어제 · 오늘 · 내일)</h2>
        <span class="grid-info">
          격자 ({{ currentLocation.nx }}, {{ currentLocation.ny }}) · 관측소 {{ currentLocation.stn }}
        </span>
      </div>

      <div class="table-wrap">
        <table class="metrics-table">
          <thead>
            <tr>
              <th>항목</th>
              <th>어제</th>
              <th class="today-col">오늘 (현재)</th>
              <th>내일</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>🌡️ 온도</th>
              <td>{{ weather.yesterday ? `${weather.yesterday.temp}°C` : '-' }}</td>
              <td class="today-col">{{ weather.today ? `${weather.today.temp}°C` : '-' }}</td>
              <td>{{ weather.tomorrow ? `${weather.tomorrow.temp}°C` : '-' }}</td>
            </tr>
            <tr>
              <th>☔ 강수</th>
              <td>
                <template v-if="weather.yesterday">
                  {{ weather.yesterday.precipitation.typeLabel }}
                  ({{ weather.yesterday.precipitation.display }})
                </template>
                <template v-else>-</template>
              </td>
              <td class="today-col">
                <template v-if="weather.today">
                  {{ weather.today.precipitation.typeLabel }}
                  ({{ weather.today.precipitation.display }} · {{ weather.today.pop }}%)
                </template>
                <template v-else>-</template>
              </td>
              <td>
                <template v-if="weather.tomorrow">
                  {{ weather.tomorrow.precipitation.typeLabel }}
                  ({{ weather.tomorrow.precipitation.display }} · {{ weather.tomorrow.pop }}%)
                </template>
                <template v-else>-</template>
              </td>
            </tr>
            <tr>
              <th>💧 습도</th>
              <td>{{ weather.yesterday ? `${weather.yesterday.humidity}%` : '-' }}</td>
              <td class="today-col">{{ weather.today ? `${weather.today.humidity}%` : '-' }}</td>
              <td>{{ weather.tomorrow ? `${weather.tomorrow.humidity}%` : '-' }}</td>
            </tr>
            <tr>
              <th>☁️ 구름</th>
              <td>
                {{ weather.yesterday ? `${weather.yesterday.cloud.label} (${weather.yesterday.cloud.percent}%)` : '-' }}
              </td>
              <td class="today-col">
                {{ weather.today ? `${weather.today.cloud.label} (${weather.today.cloud.percent}%)` : '-' }}
              </td>
              <td>
                {{ weather.tomorrow ? `${weather.tomorrow.cloud.label} (${weather.tomorrow.cloud.percent}%)` : '-' }}
              </td>
            </tr>
            <tr>
              <th>💨 바람</th>
              <td>{{ weather.yesterday ? `${weather.yesterday.windSpeed} m/s` : '-' }}</td>
              <td class="today-col">{{ weather.today ? `${weather.today.windSpeed} m/s` : '-' }}</td>
              <td>{{ weather.tomorrow ? `${weather.tomorrow.windSpeed} m/s` : '-' }}</td>
            </tr>
            <tr>
              <th>🧥 체감온도</th>
              <td>{{ weather.yesterday ? `${weather.yesterday.feelsLike}°C` : '-' }}</td>
              <td class="today-col highlight-feels">
                {{ weather.today ? `${weather.today.feelsLike}°C` : '-' }}
              </td>
              <td>{{ weather.tomorrow ? `${weather.tomorrow.feelsLike}°C` : '-' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    
  </div>
</template>

<style scoped>
.container {
  max-width: 980px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.top-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  padding: 18px 22px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: 18px;
  backdrop-filter: blur(12px);
}

.title-area h1 {
  font-size: 1.45rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.subtitle {
  font-size: 0.9rem;
  color: var(--text-muted);
  margin-top: 2px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.select-wrap select {
  appearance: none;
  background: rgba(15, 23, 42, 0.55);
  color: var(--text-main);
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 10px;
  padding: 9px 32px 9px 12px;
  font-size: 0.92rem;
  font-family: inherit;
  cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' fill='%23f8fafc' viewBox='0 0 16 16'%3E%3Cpath d='M7.247 11.14 2.451 5.658C1.885 5.013 2.345 4 3.204 4h9.592a1 1 0 0 1 .753 1.659l-4.796 5.48a1 1 0 0 1-1.506 0z'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 10px center;
}

.refresh-btn {
  background: #3b82f6;
  color: #fff;
  border: none;
  border-radius: 10px;
  padding: 9px 15px;
  font-size: 0.9rem;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.15s ease;
}

.refresh-btn:hover:not(:disabled) {
  background: #2563eb;
}

.refresh-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.notice-banner {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 16px;
  border-radius: 12px;
  background: rgba(245, 158, 11, 0.18);
  border: 1px solid rgba(251, 191, 36, 0.45);
  font-size: 0.88rem;
  color: #fef3c7;
}

.notice-banner strong {
  flex-shrink: 0;
  background: rgba(251, 191, 36, 0.25);
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.8rem;
}

.cards-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}

.day-card {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: 20px;
  padding: 20px;
  backdrop-filter: blur(12px);
  display: flex;
  flex-direction: column;
  gap: 14px;
  transition: transform 0.18s ease;
}

.day-card.today {
  background: var(--card-today-bg);
  border: 1.5px solid var(--card-today-border);
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.28);
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.day-badge {
  font-size: 0.9rem;
  font-weight: 700;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.15);
}

.day-badge.active {
  background: #3b82f6;
  color: #fff;
}

.date-text {
  font-size: 0.82rem;
  color: var(--text-muted);
}

.card-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 6px;
}

.weather-icon {
  font-size: 2.6rem;
  line-height: 1.1;
}

.temp-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.temp-value {
  font-size: 2.7rem;
  font-weight: 800;
  letter-spacing: -0.03em;
}

.sky-label {
  font-size: 1rem;
  font-weight: 600;
  color: var(--text-muted);
}

.feels-sub {
  font-size: 0.9rem;
  color: var(--text-muted);
}

.feels-sub strong {
  color: var(--text-main);
}

.diff-pill {
  margin-top: 6px;
  font-size: 0.82rem;
  font-weight: 600;
  padding: 4px 12px;
  border-radius: 999px;
}

.diff-pill.warm {
  background: rgba(245, 158, 11, 0.22);
  color: #fde68a;
}

.diff-pill.cool {
  background: rgba(56, 189, 248, 0.22);
  color: #bae6fd;
}

.diff-pill.same,
.diff-pill.neutral {
  background: rgba(255, 255, 255, 0.12);
  color: var(--text-muted);
}

.card-empty {
  text-align: center;
  color: var(--text-muted);
  padding: 28px 0;
}

.details-panel,
.summary-panel {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: 20px;
  padding: 22px;
  backdrop-filter: blur(12px);
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.panel-header h2,
.summary-panel h2 {
  font-size: 1.12rem;
  font-weight: 700;
}

.grid-info {
  font-size: 0.82rem;
  color: var(--text-muted);
}

.table-wrap {
  overflow-x: auto;
}

.metrics-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.94rem;
}

.metrics-table th,
.metrics-table td {
  padding: 12px 14px;
  text-align: center;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}

.metrics-table tbody th {
  text-align: left;
  font-weight: 600;
  color: var(--text-muted);
  white-space: nowrap;
}

.metrics-table thead th {
  font-weight: 700;
  color: var(--text-muted);
  font-size: 0.88rem;
}

.metrics-table .today-col {
  background: rgba(59, 130, 246, 0.16);
  font-weight: 700;
  color: #fff;
}

.highlight-feels {
  color: #fde68a !important;
}

.summary-panel h2 {
  margin-bottom: 14px;
}

.summary-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.summary-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  background: rgba(15, 23, 42, 0.35);
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.summary-tag {
  flex-shrink: 0;
  font-size: 0.8rem;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 8px;
}

.summary-tag.past {
  background: rgba(96, 165, 250, 0.25);
  color: #bfdbfe;
}

.summary-tag.future {
  background: rgba(251, 191, 36, 0.25);
  color: #fde68a;
}

.summary-item p {
  font-size: 0.98rem;
  font-weight: 500;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

@media (max-width: 720px) {
  .cards-grid {
    grid-template-columns: 1fr;
  }

  .summary-item {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
