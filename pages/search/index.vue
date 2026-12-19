<template>
  <view class="k-page search-page" :class="$userSurface">
    <template v-if="recruitmentEnabled || stayBookingEnabled || communityEnabled">
      <k-topbar title="搜索" back :fab="false">
        <view class="search-head">
          <view class="search-field">
            <k-icon name="search" :size="16" color="muted" />
            <input v-model="keyword" :focus="focusInput" maxlength="80" placeholder="说说想去哪里、做什么、住哪种房" placeholder-class="k-placeholder" confirm-type="search" aria-label="搜索关键词" @confirm="search" @focus="focusInput = true" @blur="focusInput = false" />
            <button v-if="keyword" class="clear" aria-label="清空搜索" @click="clear"><k-icon name="x" :size="16" color="muted" /></button>
            <button class="search-submit" hover-class="k-press-s" @click="search">搜索</button>
          </view>
        </view>
      </k-topbar>
      <view class="search-body">
        <view v-if="!submitted" class="search-state search-state--idle">
          <text class="state-title">这次想去哪里？</text>
          <button v-if="stayBookingEnabled" class="suggestion" @click="example('下周去大理住双床房，2人住7晚')">下周去大理住双床房，2人住7晚</button>
          <button v-if="recruitmentEnabled" class="suggestion" @click="example('海边做一休二的换工')">海边做一休二的换工</button>
          <button v-if="communityEnabled" class="suggestion" @click="example('青岛的帖子')">青岛的帖子</button>
        </view>
        <view v-else-if="loading" class="search-state search-state--loading">正在搜索…</view>
        <view v-else-if="error" class="search-state">
          <text class="state-title">{{ error }}</text>
          <k-button size="md" type="secondary" label="重新加载" @click="load()" />
        </view>
        <template v-else>
          <view v-for="section in sections" :key="section.kind" class="result-group">
            <view class="group-head">
              <text class="group-name">{{ section.name }}</text>
              <text :class="{ found: section.rows.length }">{{ statusOf(section) }}</text>
            </view>
            <view v-if="section.kind === 'stays' && room.checkIn && room.checkOut && (plan.scope === 'stays' || plan.detailed)" class="dates">
              <view class="dates-top">
                <text class="dates-title">{{ roomLabel() }}</text>
                <text>{{ plan.ai ? '智能推荐' : '入住条件' }}</text>
              </view>
              <view class="date-fields">
                <picker mode="date" :value="room.checkIn" :start="todayCn()" :end="shiftDate(todayCn(), 180)" @change="adjustRoom('checkIn', $event.detail.value)"><view><text>入住</text><view class="pick-value">{{ room.checkIn.slice(5) }}<k-icon name="chevron-down" :size="11" color="muted" /></view></view></picker>
                <picker mode="date" :value="room.checkOut" :start="shiftDate(room.checkIn, 7)" :end="shiftDate(room.checkIn, 30)" @change="adjustRoom('checkOut', $event.detail.value)"><view><text>离店</text><view class="pick-value">{{ room.checkOut.slice(5) }}<k-icon name="chevron-down" :size="11" color="muted" /></view></view></picker>
                <picker :range="people" :value="Number(room.guests) - 1" @change="adjustRoom('guests', Number($event.detail.value) + 1)"><view><text>人数</text><view class="pick-value">{{ room.guests }} 人<k-icon name="chevron-down" :size="11" color="muted" /></view></view></picker>
              </view>
              <text>{{ datesHint() }}</text>
            </view>
            <text v-if="section.hints.length" class="match-hint">{{ section.hints.join(' · ') }}</text>
            <view v-for="item in section.rows.slice(0, section.limit)" :key="item.resultKey" class="search-result" hover-class="k-press" aria-role="button" :aria-label="'查看' + titleOf(item)" @click="openResult(item)">
              <image v-if="coverOf(item) !== EMPTY_COVER" class="result-cover" :src="coverOf(item)" mode="aspectFill" @error="failedImages[item.resultKey] = true" />
              <view v-else class="result-cover result-cover--blank"><k-icon :name="item.jobId ? 'briefcase-business' : (item.postId || item.activityId) ? 'message-circle-more' : 'house'" :size="24" color="red" /></view>
              <view class="result-copy">
                <k-job-urgency v-if="item.jobId" :job="item" />
                <text class="result-title k-clamp2">{{ titleOf(item) }}</text>
                <text class="result-meta k-clamp2">{{ metaOf(item) }}</text>
                <text v-if="item.jobId && item.salaryText && item.jobType !== 'volunteer'" class="result-price">{{ salaryParts(item.salaryText)[0] }}<text class="price-unit">{{ salaryParts(item.salaryText)[1] }}</text></text>
                <template v-else-if="item.roomTypeId">
                  <text class="result-price"><text class="price-yen">¥</text>{{ item.price }}<text class="price-unit"> / 晚均价</text></text>
                  <text class="result-meta">{{ item.checkIn.slice(5) }} 入住 · {{ item.checkOut.slice(5) }} 离店</text>
                  <text class="result-meta">{{ item.nights }}晚{{ item.guests }}人{{ item.bookingChannel === 'direct_service' ? '参考价' : '合计' }} ¥{{ money(item.payFen) }}</text>
                  <button class="book" @click.stop="book(item)">{{ item.bookingChannel === 'direct_service' ? '联系订房' : '确认预订' }}</button>
                </template>
                <text v-else-if="item.stayId && Number(item.priceFromFen) > 0" class="result-price"><text class="price-yen">¥</text>{{ money(item.priceFromFen) }}<text class="price-unit"> / 晚起</text></text>
                <text v-if="item.stayId && !item.roomTypeId" class="detail-link">查看房源详情</text>
              </view>
              <k-icon name="chevron-right" :size="12" color="muted" />
            </view>
            <text v-if="section.error" class="match-hint">{{ section.error }}</text>
            <text v-else-if="section.partial" class="match-hint">部分结果暂未显示</text>
            <button v-if="!section.busy && (section.error || section.rows.length > section.limit || section.hasMore)" class="group-more" hover-class="k-press" @click="more(section)">{{ section.error ? '重新加载' : '查看更多' + section.name }}</button>
          </view>
        </template>
      </view>
    </template>
    <view v-else><k-topbar title="搜索" back :fab="false"/><view class="search-body"><view class="search-state"><text class="state-title">搜索服务暂未开放</text></view></view></view>
  </view>
</template>

<script setup>
import { ref, watch, computed } from 'vue'
import { stayBookingEnabled, recruitmentEnabled, communityEnabled, refreshFeatures } from '@/common/features.js'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { apiJobList, apiJobCities, apiStayList, apiFeed, apiSearchIntent, apiSearchRooms, apiStayCities, apiCities, apiActivities, apiBuddies } from '@/common/api.js'
import { experience } from '@/common/experience.js'
import { shiftDate, todayCn } from '@/common/ui.js'
import { absUrl } from '@/common/upload.js'
import { displayWording } from '@/common/display-wording.js'
import { decodeQuery, go } from '@/common/screen.js'
import R from '@/common/routes.js'

import { planSearch, searchJobs } from './search-plan.js'
import { searchStays } from './stay-results.js'
import { searchCommunity } from './community-results.js'

const keyword = ref(''), submitted = ref(''), focusInput = ref(false)
const sections = ref([]), loading = ref(false), error = ref('')
const plan = ref({}), room = ref({}), failedImages = ref({}), editedDates = ref(false)
const rows = computed(() => sections.value.flatMap(section => section.rows))
const people = ['1 人','2 人','3 人','4 人','5 人','6 人']
const types = [{ value: '', label: '全部岗位' }, { value: 'volunteer', label: '换工' }, { value: 'parttime', label: '兼职' }, { value: 'fulltime', label: '全职' }, { value: 'online', label: '线上任务' }]
const labels = { jobs: '岗位', stays: '旅居', activities: '活动', buddy: '搭子', posts: '帖子' }
function channels() {
  return Object.keys(labels).filter(kind => kind === 'jobs' ? recruitmentEnabled.value :
    kind === 'stays' ? stayBookingEnabled.value : kind === 'activities' || communityEnabled.value)
}
function statusOf(group) {
  if (group.busy) return '正在检索…'
  if (group.rows.length) return '已检索到 ' + group.rows.length + ' 条' + (group.hasMore ? '，还有更多' : '')
  if (group.error) return '加载失败'
  return group.hasMore || group.partial ? '当前未检索到' : '未检索到'
}
const roomLabel = () => [plan.value.province || room.value.city || '全国', room.value.keyword, room.value.roomType, room.value.minPrice ? room.value.minPrice + '元起' : '', room.value.maxPrice ? '均价≤¥' + room.value.maxPrice : ''].filter(Boolean).join(' · ')
const datesHint = () => editedDates.value ? '可选 7 至 30 晚' :
  (plan.value.defaultDates ? '默认今天入住，可调整日期和人数' : plan.value.defaultNights ? '默认住 7 晚，可调整日期和人数' : '可调整入住日期和人数')
const money = fen => (Number(fen) / 100).toFixed(2).replace(/\.00$/, '')
const salaryParts = t => { const m = /^(\D*[\d.,]+[KkWw千万]?(?:\s*[-~–]\s*[\d.,]+[KkWw千万]?)?)(.*)$/.exec(t || ''); return m ? [m[1], m[2]] : [t || '', ''] }
const typeName = value => types.find(item => item.value === value)?.label || '岗位'
function titleOf(item) {
  if (item.postId) return item.title || item.content || item.kindLabel || '帖子'
  if (item.activityId) return item.title || '活动详情'
  if (item.stayId || item.stayName) return item.typeName || item.stayName || '旅居详情'
  return item.title ? displayWording(item.title, [item.storeName]) : item.storeName || '岗位详情'
}
function metaOf(item) {
  if (item.postId) return [item.kindLabel || (item.kind === 'buddy' ? '搭子' : '帖子'), item.city, item.dateText].filter(Boolean).join(' · ')
  if (item.activityId) return [item.city, item.place, item.dateText || item.time].filter(Boolean).join(' · ')
  if (item.roomTypeId) return [item.stayName, item.city, item.bedDesc].filter(Boolean).join(' · ')
  if (item.stayId) return ['旅居', item.city, item.sub || item.district || item.areaDesc].filter(Boolean).join(' · ')
  return [typeName(item.jobType), item.city, item.storeName].filter(Boolean).join(' · ')
}
const EMPTY_COVER = '/static/media/cover-empty.png'
const coverOf = item => failedImages.value[item.resultKey] ? EMPTY_COVER : absUrl((Array.isArray(item.images) && item.images[0]) || item.cover) || EMPTY_COVER
const openResult = item => {
  if (!rows.value.includes(item)) return
  if (item.postId) go(R.community + '?postId=' + item.postId)
  else if (item.activityId) go(R.activity + '?id=' + item.activityId + '&channel=home')
  else if (item.stayId) go(R.stayDetail + '?stayId=' + item.stayId)
  else if (item.jobId) go(R.jobDetail + '?jobId=' + item.jobId)
}
function book(item) {
  if (!stayBookingEnabled.value || !rows.value.some(row => row.resultKey === item.resultKey && row.bookingUrl === item.bookingUrl)) return
  const direct = item.bookingChannel === 'direct_service'
  const route = direct ? '/pages/stays/booking-chat' : R.stayPay
  const args = ['stayId','roomTypeId','checkIn','checkOut','guests'].map(k => k + '=' + encodeURIComponent(item[k])).join('&')
  if (item.bookingUrl === route + '?' + args) go(item.bookingUrl)
}
let generation = 0
function reset() {
  generation++
  sections.value = []; plan.value = {}; room.value = {}; failedImages.value = {}
  loading.value = false; error.value = ''; editedDates.value = false
}
function clear() {
  keyword.value = ''; submitted.value = ''; reset(); focusInput.value = true
}
function example(text) {
  keyword.value = text
  return search()
}
function search() {
  submitted.value = keyword.value.trim()
  keyword.value = submitted.value
  if (!submitted.value) return clear()
  focusInput.value = false
  uni.hideKeyboard()
  uni.pageScrollTo({ scrollTop: 0, duration: 0 })
  return load()
}
watch([recruitmentEnabled, stayBookingEnabled, communityEnabled], () => {
  if (submitted.value) return load()
})
function emptySection(kind) {
  return { kind, name: labels[kind], rows: [], page: 0, limit: 2, busy: false, hasMore: false, partial: false, hints: [], error: '' }
}
async function load() {
  reset()
  if (!submitted.value || !(recruitmentEnabled.value || stayBookingEnabled.value || communityEnabled.value)) return
  const current = generation, term = submitted.value
  loading.value = true
  try {
    const currentCity = !experience.allCities && experience.cities?.[0] || ''
    const data = (await apiSearchIntent({ keyword: term, currentCity })).data
    if (current !== generation) return
    const parsed = await planSearch(term, data, apiCities)
    if (current !== generation) return
    plan.value = parsed
    room.value = { guests: '1', ...parsed.roomQuery }
    sections.value = channels().map(emptySection)
    loading.value = false
    await Promise.all(sections.value.map(fetchSection))
  } catch (failure) {
    if (current === generation) error.value = failure.message || '搜索失败，请重试'
  } finally {
    if (current === generation) loading.value = false
  }
}
function adjustRoom(key, value) {
  const index = sections.value.findIndex(group => group.kind === 'stays')
  if (index < 0 || room.value[key] === String(value)) return
  if (key === 'checkIn') {
    const days = Math.round((Date.parse(room.value.checkOut) - Date.parse(room.value.checkIn)) / 86400000)
    room.value.checkOut = shiftDate(value, days >= 7 && days <= 30 ? days : 7)
  }
  room.value[key] = String(value)
  if (key !== 'guests') { plan.value.dateError = ''; editedDates.value = true }
  plan.value.detailed = true
  sections.value[index] = emptySection('stays')
  return fetchSection(sections.value[index])
}
async function fetchKind(kind, page) {
  const p = plan.value
  if (kind === 'jobs') {
    const jobCities = async type => (await apiJobCities({ type })).data.map(r => r.name)
    return searchJobs({ plan: p, page, apiJobList, jobCities })
  }
  if (kind === 'stays') {
    if (!p.related && !p.detailed && p.scope !== 'stays' && !/海边|海岛|沿海/.test(p.roomQuery.keyword || '')) {
      return (await apiStayList({ pageNum: page, pageSize: 10, keyword: submitted.value })).data
    }
    return searchStays({ query: { ...room.value }, cities: p.cities, page, dateError: p.dateError,
      detailed: p.detailed, apiStayList, apiSearchRooms, apiStayCities })
  }
  return searchCommunity({ kind, page, keyword: p.socialKeyword, city: p.city, cities: p.cities,
    apiFeed, apiActivities, apiBuddies, communityEnabled: communityEnabled.value })
}
async function fetchSection(section) {
  if (section.busy || !sections.value.includes(section)) return
  const page = section.page + 1, current = generation, kind = section.kind
  section.busy = true
  section.error = ''
  try {
    const data = await fetchKind(kind, page)
    if (current !== generation || !sections.value.includes(section)) return
    const seen = new Set(section.rows.map(row => row.resultKey))
    for (const item of data.rows || []) {
      const id = item.postId || item.roomTypeId || item.jobId || item.stayId || item.activityId
      const resultKey = kind + (item.roomTypeId ? '-room-' : '-') + id
      if (!id || seen.has(resultKey)) continue
      seen.add(resultKey)
      section.rows.push({ ...item, resultKey })
    }
    section.hints = [...(data.searchHints || [])]
    if (data.includesSimilarRooms) section.hints.push('含按入住人数匹配的房间，床型以门店食宿说明为准')
    section.hasMore = data.hasMore ?? (Number(data.total) > page * 10)
    section.partial = !!data.partial
    section.page = page
    if (page > 1) section.limit = section.rows.length
  } catch (failure) {
    section.error = failure.message || '暂时无法加载，请重试'
  } finally {
    section.busy = false
  }
}
function more(section) {
  if (section.busy) return
  if (section.rows.length > section.limit) { section.limit = section.rows.length; return }
  if (section.error || section.hasMore) return fetchSection(section)
}
onLoad(query => {
  keyword.value = String(decodeQuery(query).keyword || '').slice(0, 80)
  search()
  refreshFeatures()
})
onUnload(() => { generation++ })
</script>

<style scoped lang="scss">
@use '../../styles/user-search' as user-search;

.search-page { --k-bg: var(--k-page); min-height: 100vh; background: var(--k-bg); }
.search-page :deep(.k-topbar) { background: var(--k-paper); }
.search-head { position: relative; padding: 4px 16px 12px; }
.search-head::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 1px; background: var(--k-line); transform: scaleY(.5); }
.search-field { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 0 0 14px; border-radius: 20px; background: var(--k-fill); }
.search-field input { flex: 1; min-width: 0; height: 40px; font-size: 14px; }
.search-field button { margin: 0; border: 0; }
.search-field button::after { border: 0; }
.clear { display: flex; align-items: center; justify-content: center; width: 32px; height: 40px; padding: 0; background: transparent; flex-shrink: 0; }
/* 「搜索」钮：看上去 32 高，外面一圈透明边把可点范围撑到 40 */
.search-field .search-submit { position: relative; flex-shrink: 0; height: 40px; padding: 0 16px; border-radius: 0 20px 20px 0; background: none; color: var(--k-red-deep); font-size: 14px; font-weight: 600; line-height: 40px; }
.search-field .search-submit::before { content: ''; position: absolute; left: 0; top: 12px; width: 1px; height: 16px; background: var(--k-line2); transform: scaleX(.5); }
.result-group { background: var(--k-paper); border-radius: 14px; padding: 0 14px; margin-bottom: 10px; }
.group-head { min-height: 50px; display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--k-muted); }
.group-name { font-size: 16px; color: var(--k-ink); font-weight: 600; }
.found, .group-more, .detail-link { color: var(--k-red-deep); }
.group-more { font-size: 13px; background: transparent; line-height: 44px; }
.group-more::after { border: none; }
.detail-link { margin-top: 6px; font-size: 12px; }
.search-body { padding: 12px 16px calc(28px + var(--k-safe-bottom)); }
.search-result { display: flex; align-items: center; gap: 12px; min-height: 96px; box-sizing: border-box; padding: 12px 0; border-top: 1px solid var(--k-line); }
.result-cover { flex-shrink: 0; width: 72px; height: 72px; border-radius: 8px; background: var(--k-red-soft); }
.result-cover--blank { display: flex; align-items: center; justify-content: center; }
/* 文字列和封面一样高、竖直居中：没价格的卡不再「上挤下空」 */
.result-copy { flex: 1; min-width: 0; min-height: 72px; display: flex; flex-direction: column; justify-content: center; }
.result-title { color: var(--k-ink); font-weight: 600; font-size: 15px; line-height: 21px; }
.result-meta { margin-top: 4px; font-size: 12px; line-height: 17px; color: var(--k-muted); }
.result-price { display: block; margin-top: 6px; color: var(--k-red); font-size: 18px; font-weight: 700; line-height: 22px; font-variant-numeric: tabular-nums; }
.price-yen { font-size: 12px; }
.price-unit { font-size: 11px; font-weight: 400; color: var(--k-muted); }
.result-copy :deep(.job-urgency) { display: flex; width: fit-content; margin-bottom: 4px; padding: 0 6px; border-radius: 4px; font-size: 11px; font-weight: 500; line-height: 18px; }
.result-copy :deep(.job-urgency__label) { gap: 3px; }
.search-state { box-sizing: border-box; display: flex; align-items: center; flex-direction: column; gap: 8px; padding: 72px 16px 32px; text-align: center; color: var(--k-muted); font-size: 12px; line-height: 1.6; }
.search-state--loading { padding: 48px 16px; background: transparent; }
.search-state--idle { padding-top: 44px; }
.suggestion { padding: 10px 15px; margin-top: 4px; border-radius: 22px; background: var(--k-paper); font-size: 14px; line-height: 22px; color: var(--k-ink2); }
.suggestion::after, .book::after { border: none; }
.dates { margin-bottom: 4px; padding: 6px 0 10px; border-radius: 14px; color: var(--k-muted); font-size: 12px; line-height: 1.5; background: var(--k-paper); }
.dates-top, .date-fields { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dates-title { flex: 1; color: var(--k-red-deep); font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.date-fields { margin: 12px 0 8px; }
.date-fields picker { flex: 1; padding: 7px; background: var(--k-fill); border-radius: 9px; }
.pick-value { display: flex; align-items: center; gap: 3px; color: var(--k-ink); font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }
.match-hint { display: block; padding: 2px 0 8px; font-size: 13px; line-height: 20px; color: var(--k-red-deep); }
.book { margin: 10px 0 0; align-self: flex-start; padding: 0 16px; border-radius: 20px; background: var(--k-red-deep); color: #fff; font-size: 14px; line-height: 38px; }
.state-icon { width: 56px; height: 56px; margin-bottom: 4px; display: flex; align-items: center; justify-content: center; border-radius: 16px; background: var(--k-red-soft); }
.state-title { color: var(--k-ink); font-size: 14px; font-weight: 500; }
.search-state :deep(.k-button) { margin-top: 8px; height: 32px; padding: 0 12px; border-radius: 16px; font-size: 13px; font-weight: 500; }
@media (max-width: 359px) { .search-head, .search-body { padding-left: 12px; padding-right: 12px; } .search-result { gap: 10px; padding: 10px 0; } .result-cover { width: 64px; height: 64px; } .result-copy { min-height: 64px; } .search-field .search-submit { padding: 0 12px; } }

.search-page.user-surface {
  .search-field { @include user-search.field; }
  .search-field input { @include user-search.input; }
  .search-field .search-submit { @include user-search.submit; }
  .result-cover { border-radius: 9px; }
  .result-title { line-height: 1.45; }
  .result-price { font-variant-numeric: tabular-nums; }
  .state-icon { background-color: var(--user-icon-field); }
}
</style>
