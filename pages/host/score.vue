<template>
  <!-- 12-05 主人：工作台加服务分，点开有明细页——六项分数各多少、怎么算的，自己能看到，也看到扣分原因；服务分每天自动结算。
       大区经理从本城排行点进来带 userId，只读 -->
  <view class="k-page staff-surface hs">
    <k-topbar :title="other ? (d.name || '主理人') + '的服务分' : '服务分'" back />
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <view v-else-if="loaded && !d.date" class="h-state">还没有服务分。每天早上 8:40 自动结算一次，明天再来看看。</view>
      <template v-else-if="loaded">
        <view class="hs-hero">
          <view class="hs-hero__main">
            <text class="hs-total" :class="tierTone(tier.code)">{{ scoreText(d.total) }}</text>
            <text class="hs-total__unit">/ 100</text>
          </view>
          <text class="h-chip hs-tier" :class="'h-chip--' + tierTone(tier.code)">{{ tier.label || '—' }}</text>
          <text v-if="tier.note" class="hs-tier__note">{{ tier.note }}</text>
          <text class="hs-date">{{ d.date }} {{ d.preview ? '试算 · 等待首次日结' : '结算' }} · 算的是{{ d.window || '近 30 天' }}</text>
        </view>
        <view v-if="d.redline" class="hs-red"><k-icon name="info" :size="14" color="alert" /><text>近 30 天有红线记录，按规则服务分整份记 0。有疑问请找大区经理或总部。</text></view>

        <view v-if="trend.length > 1" class="h-card">
          <view class="h-card__head"><text class="h-card__title">近 30 天走势</text><text class="h-meta hs-trend__range">{{ trendRange }}</text></view>
          <view class="hs-bars">
            <view v-for="t in trend" :key="t.date" class="hs-bar" :class="{ on: t.date === d.date }" :style="{ height: barH(t.total) }" />
          </view>
        </view>

        <text class="h-sec">六项分数</text>
        <view v-for="dim in dims" :key="dim.key" class="h-card">
          <view class="h-card__head" @click="toggle(dim.key)">
            <text class="h-card__title">{{ dim.label }}</text>
            <text class="hs-dim__score"><text :class="dimTone(dim)">{{ scoreText(dim.score) }}</text> / {{ scoreText(dim.max) }}</text>
            <k-icon v-if="dim.items && dim.items.length" :name="open[dim.key] ? 'chevron-up' : 'chevron-down'" :size="14" color="muted" />
          </view>
          <view class="hs-meter"><view class="hs-meter__fill" :class="dimTone(dim)" :style="{ width: pct(dim.score, dim.max) }" /></view>
          <text v-if="dim.note" class="h-meta">{{ dim.note }}</text>
          <view v-if="open[dim.key] && dim.items && dim.items.length" class="hs-items">
            <view v-for="it in dim.items" :key="it.key" class="hs-item">
              <view class="hs-item__head">
                <text class="hs-item__label">{{ it.label }}</text>
                <text class="hs-item__score">{{ scoreText(it.score) }} / {{ scoreText(it.max) }}</text>
              </view>
              <text v-if="it.value" class="hs-item__value">{{ it.value }}</text>
              <text v-if="!other && dim.key==='relation' && it.score<it.max && dim.appealMonth" class="h-link t-M-host-score-L45" @click="goAppeal('relation',dim.appealMonth)">申诉本月关系分扣减</text>
              <text v-if="it.desc" class="hs-item__desc">{{ it.desc }}</text>
              <text v-if="itemMeta(it)" class="hs-item__desc">{{ itemMeta(it) }}</text>
            </view>
          </view>
        </view>

        <text class="h-sec">扣分原因</text>
        <view v-if="!deductions.length" class="h-card hs-none">近 30 天没有扣分记录</view>
        <view v-for="(x, i) in deductions" :key="i" class="h-card hs-deduct">
          <view class="h-card__head">
            <text class="h-card__title">{{ x.kindLabel || '扣分' }}</text>
            <text class="bad hs-deduct__pts">{{ deductPts(x) }}</text>
          </view>
          <text class="h-meta">{{ x.date }}<text v-if="x.source === 'complaint'"> · 店铺投诉超时没回复（系统自动）</text><text v-else> · 总部登记</text></text>
          <text v-if="x.note" class="hs-deduct__note">{{ x.note }}</text>
          <!-- 能不能申诉（期限、申诉过没有）申诉页按服务端算，这里只带上是哪一条 -->
          <view v-if="!other && x.targetId != null" class="hs-deduct__act"><text class="h-link" @click="goAppeal('violation', x.targetId)">申诉这条</text></view>
        </view>
        <text class="h-foot">总部随机抽查的结果和需要整改的事项会发到消息页。</text>
        <text class="h-foot">A 档名下店的岗位优先展示；不到 A 档按档扣提成、分红和红包，底薪不扣。各档分数线和比例以总部规则为准。<text v-if="d.computedTime">最近结算 {{ d.computedTime }}</text></text>
      </template>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { apiScore, scoreText, tierTone, denyText, md } from './api.js'

const d = ref({})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const open = ref({})
const userId = ref('')
let seq = 0

const other = computed(() => !!userId.value)
const tier = computed(() => d.value.tier || {})
// 子项的目标和算了几条（服务端给 target、sample；比例类目标是 0–1，换成百分数）
const RATIO_ITEMS = ['onboard', 'retention', 'dispatch', 'deal', 'complaint', 'location']
const ITEM_UNITS = { stars: ' 星', activities: ' 场', valid: ' 场', contents: ' 条', plays: ' 次' }
function itemMeta(it) {
  if (!it) return ''
  const parts = []
  const t = Number(it.target)
  if (it.target != null && Number.isFinite(t)) {
    if (RATIO_ITEMS.includes(it.key)) parts.push('目标 ' + Math.round(t * 100) + '%')
    else if (ITEM_UNITS[it.key]) parts.push('目标 ' + t + ITEM_UNITS[it.key])
  }
  // 其他子项的「数值」里已经带了条数（如 3 / 5），只给这两项补上
  const n = Number(it.sample)
  if (n > 0 && it.key === 'plays') parts.push('按 ' + n + ' 条的平均')
  if (n > 0 && it.key === 'valid') parts.push('近 30 天共 ' + n + ' 场')
  return parts.join(' · ')
}
const dims = computed(() => (Array.isArray(d.value.dims) ? d.value.dims : []))
const deductions = computed(() => (Array.isArray(d.value.deductions) ? d.value.deductions : []))
const trend = computed(() => (Array.isArray(d.value.trend) ? d.value.trend : []).filter(t => t && t.date))
const trendRange = computed(() => {
  const t = trend.value
  if (!t.length) return ''
  const vals = t.map(x => Number(x.total) || 0)
  return `${md(t[0].date)}–${md(t[t.length - 1].date)} · 最低 ${scoreText(Math.min(...vals))}，最高 ${scoreText(Math.max(...vals))}`
})

const pct = (v, max) => {
  const m = Number(max) || 0
  if (m <= 0) return '0%'
  return Math.max(0, Math.min(100, (Number(v) || 0) / m * 100)) + '%'
}
// 柱高：按这 30 天的最低分往下留 10 分起画（分数都在 60–80 之间时，从 0 画看不出起伏）；0 分也留一点点高
const barFloor = computed(() => {
  const vals = trend.value.map(x => Number(x.total) || 0)
  return vals.length ? Math.max(0, Math.min(...vals) - 10) : 0
})
const barH = (v) => {
  const lo = barFloor.value
  const n = ((Number(v) || 0) - lo) / Math.max(1, 100 - lo) * 100
  return Math.max(4, Math.min(100, n)) + '%'
}
const dimTone = (dim) => {
  const m = Number(dim.max) || 0
  if (m <= 0) return ''
  const r = (Number(dim.score) || 0) / m
  return r >= 0.8 ? 'good' : r >= 0.5 ? 'warn' : 'bad'
}
const deductPts = (x) => {
  if (x.kind && String(x.kind).indexOf('redline') === 0) return '整份记 0'
  const n = Number(x.points)
  return Number.isFinite(n) && n ? '-' + scoreText(Math.abs(n)) : ''
}
const toggle = (key) => { open.value = { ...open.value, [key]: !open.value[key] } }

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiScore(userId.value)) || {}
    if (my !== seq) return
    d.value = r
    loaded.value = true
    // 第一次进来：没满分的维度默认展开，一眼看到丢分在哪
    if (!Object.keys(open.value).length) {
      const o = {}
      ;(Array.isArray(r.dims) ? r.dims : []).forEach(x => { if ((Number(x.score) || 0) < (Number(x.max) || 0)) o[x.key] = true })
      open.value = o
    }
  } catch (e) {
    if (my === seq) error.value = denyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}

// 带 type + id 时申诉页直接打开这一条（店家关系分是 '2026-11' 这样的月份，超时投诉是负数编号，原样带过去）
const goAppeal = (type, id) => uni.navigateTo({ url: '/pages/host/appeal' + (type && id != null ? '?type=' + type + '&id=' + encodeURIComponent(String(id)) : '') })
onLoad((q) => { userId.value = (q && q.userId) || '' })
onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hs-appeal { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; padding: 10px 12px; border-radius: 12px; background: var(--k-paper); }
.hs-appeal__t { flex: 1; min-width: 0; font-size: 12px; line-height: 1.6; color: var(--k-ink2); }
.hs-appeal .h-link { flex-shrink: 0; font-size: 13px; }
.hs-hero { display: flex; flex-direction: column; align-items: center; padding: 18px 14px 14px; border-radius: 14px; background: linear-gradient(145deg, #FCF4E8, #F4E4CC); }
.hs-hero__main { display: flex; align-items: baseline; gap: 4px; }
.hs-total { font-size: 44px; font-weight: 700; line-height: 1.1; color: var(--k-ink); }
.hs-total__unit { font-size: 14px; color: var(--k-ink2); }
.hs-tier { margin-top: 8px; }
.hs-tier__note { margin-top: 6px; font-size: 12px; line-height: 1.5; color: var(--k-ink2); text-align: center; }
.hs-date { margin-top: 8px; font-size: 11px; color: var(--k-ink2); }
.hs-red { display: flex; gap: 6px; margin-top: 8px; padding: 10px 12px; border-radius: 12px; background: var(--k-alert-soft); font-size: 12px; line-height: 1.6; color: var(--k-alert); }
.hs-red text { flex: 1; }
.hs-trend__range { margin-top: 0; }
.hs-bars { display: flex; align-items: flex-end; gap: 2px; height: 56px; margin-top: 10px; }
.hs-bar { flex: 1; min-width: 2px; border-radius: 2px 2px 0 0; background: var(--k-red-line); }
.hs-bar.on { background: var(--k-red); }
.hs-dim__score { flex-shrink: 0; font-size: 13px; color: var(--k-ink2); }
.hs-dim__score text { font-size: 17px; font-weight: 700; }
.hs-meter { height: 6px; margin-top: 8px; border-radius: 3px; background: var(--k-page); overflow: hidden; }
.hs-meter__fill { height: 100%; border-radius: 3px; background: var(--k-green); }
.hs-meter__fill.warn { background: var(--k-ochre); }
.hs-meter__fill.bad { background: var(--k-alert); }
.hs-items { margin-top: 8px; border-top: 1px solid var(--k-page); }
.hs-item { padding: 8px 0; border-bottom: 1px dashed var(--k-page); }
.hs-item:last-child { border-bottom: 0; }
.hs-item__head { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; }
.hs-item__label { color: var(--k-ink); font-weight: 500; }
.hs-item__score { flex-shrink: 0; color: var(--k-ink2); }
.hs-item__value { display: block; margin-top: 2px; font-size: 13px; color: var(--k-ink2); }
.hs-item__desc { display: block; margin-top: 2px; font-size: 12px; line-height: 1.6; color: var(--k-muted); }
.hs-none { font-size: 13px; color: var(--k-muted); text-align: center; }
.hs-deduct__pts { flex-shrink: 0; font-size: 14px; font-weight: 600; }
.hs-deduct__act { display: flex; justify-content: flex-end; margin-top: 6px; font-size: 13px; }
.hs-deduct__note { display: block; margin-top: 4px; font-size: 13px; line-height: 1.6; color: var(--k-ink2); }
</style>
