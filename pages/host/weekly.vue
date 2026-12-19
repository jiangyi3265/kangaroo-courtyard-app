<template>
  <!-- 12-05 主人：本周战报——周一自动推上周数据、排名、本周任务。
       城市鼠看自己的战报 + 城市鼠群英榜；大区经理看所管城市的排行，点人（服务端给 canView 的行）看他的战报、服务分、成长、收益 -->
  <view class="k-page staff-surface hw">
    <k-topbar :title="reportTitle" back />
    <view v-if="weeks.length > 1" class="h-tabs">
      <view v-for="w in weeks" :key="w" class="h-tab" :class="{ on: curWeek === w }" @click="pickWeek(w)">{{ md(w) }}那周</view>
    </view>
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <template v-else-if="loaded">
        <view v-if="!report && !board.length" class="h-state">还没有战报。每周一早上 9 点自动生成上一周的。</view>

        <template v-if="report">
          <view class="hw-hero">
            <text class="hw-hero__t">{{ md(report.weekStart) }}–{{ md(report.weekEnd) }} 战报</text>
            <text class="hw-hero__who">{{ report.name || '' }}<text v-if="report.city"> · {{ report.city }}</text></text>
            <view class="hw-ranks">
              <view class="hw-rank">
                <text class="hw-rank__v">{{ rankText(ranks.onboarded) }}</text>
                <text class="hw-rank__k">义工上岗 · 全国名次</text>
              </view>
              <view class="hw-rank">
                <text class="hw-rank__v">{{ rankText(ranks.score) }}</text>
                <text class="hw-rank__k">服务分 · 全国名次</text>
              </view>
            </view>
          </view>

          <text class="h-sec">上周数据汇总</text>
          <view class="hw-grid">
            <view v-for="s in statTiles" :key="s.k" class="hw-tile">
              <text class="hw-tile__v" :class="s.tone">{{ s.v }}</text>
              <text class="hw-tile__k">{{ s.k }}</text><text v-if="s.k === '有效店'" class="h-meta">已签约且处于新签、活跃或预警状态</text><text v-if="s.k === '等效满月'" class="h-meta">总在岗满 7 天后按在岗天数折算，累计取整</text>
            </view>
          </view>

          <text class="h-sec">本周任务</text>
          <view class="h-card">
            <view v-if="!tasks.length" class="hw-task"><text class="hw-task__t">没有要特别留意的事，保持住</text></view>
            <view v-for="t in tasks" :key="t.key" class="hw-task">
              <text class="hw-task__mark" :class="t.done ? 'good' : 'warn'">{{ t.done ? '✓' : '○' }}</text>
              <view class="hw-task__main">
                <text class="hw-task__t" :class="{ done: t.done }">{{ t.label }}</text>
                <text v-if="t.text" class="hw-task__m">{{ t.text }}</text>
              </view>
            </view>
          </view>
        </template>

        <template v-for="g in groups" :key="g.city">
          <text class="h-sec">城市鼠群英榜（{{ g.rows.length }} 位城市鼠）</text>
          <view class="h-card hw-board">
            <view class="hw-brow hw-brow--head">
              <text class="hw-bc hw-bc--rank">名次</text><text class="hw-bc hw-bc--name">城市鼠</text>
              <text class="hw-bc">上岗</text><text class="hw-bc">服务分</text><text class="hw-bc">有效店</text>
            </view>
            <view v-for="b in g.rows" :key="b.userId" class="hw-brow t-M-host-weekly-L59" role="button" :class="{ 'hw-brow--public': !b.canView, me: subjectId && String(b.userId) === subjectId }" :hover-class="b.canView ? 'k-press' : 'none'" @click="openHost(b)">
              <text class="hw-bc hw-bc--rank">{{ b.rank }}</text>
              <text class="hw-bc hw-bc--name">{{ b.name || '城市鼠' }}</text>
              <text class="hw-bc">{{ b.onboarded || 0 }}</text>
              <text class="hw-bc">{{ scoreText(b.score) }}</text>
              <text class="hw-bc">{{ b.effectiveStores == null ? '—' : b.effectiveStores }}</text>
            </view>
          </view>
        </template>
        <text v-if="board.length" class="h-foot">按上周换工上岗人数排名，人数相同时按服务分排序。<text v-if="anyViewable">点击有查看权限的行，可看个人明细。</text></text>
      </template>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { currentStaffStore, ensureSession } from '@/common/experience.js'
import { sheet } from '@/common/ui.js'
import { apiWeekly, scoreText, md, denyText } from './api.js'

const d = ref({})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const week = ref('')
const userId = ref('')
let seq = 0

const weeks = computed(() => (Array.isArray(d.value.weeks) ? d.value.weeks : []))
const report = computed(() => d.value.report || null)
const board = computed(() => (Array.isArray(d.value.board) ? d.value.board : []))
// 城市负责人管几座城时，服务端逐城排名（每行带 city），这里按城分开放
const reportTitle = computed(() => {
  if (userId.value && report.value) return (report.value.name || '城市鼠') + '的战报'
  return currentStaffStore.value?.roleCode === 'city_lead' && !userId.value ? '辖区城市鼠排行' : '本周战报'
})
const groups = computed(() => board.value.length ? [{ city: 'all', rows: board.value }] : [])
const anyViewable = computed(() => board.value.some(b => b && b.canView))
// 这份战报是谁的（高亮排行里那一行；按 ID，同名不会一起亮）
const subjectId = computed(() => (d.value.userId == null ? '' : String(d.value.userId)))
const curWeek = computed(() => (report.value && report.value.weekStart) || week.value || weeks.value[0] || '')
const ranks = computed(() => (report.value && report.value.ranks) || {})
const tasks = computed(() => ((report.value && report.value.tasks) || []).filter(Boolean))
const statTiles = computed(() => {
  const s = (report.value && report.value.stats) || {}
  const n = (v) => Number(v) || 0
  const delta = Number(s.scoreDelta)
  const deltaText = Number.isFinite(delta) && delta !== 0 ? (delta > 0 ? ' ↑' : ' ↓') + scoreText(Math.abs(delta)) : ''
  return [
    { k: '服务分', v: scoreText(s.score) + deltaText, tone: Number.isFinite(delta) && delta < 0 ? 'bad' : '' },
    { k: '新上岗换工', v: n(s.onboarded) + ' 人' },
    { k: '等效满月', v: scoreText(s.fullMonths) },
    { k: '新签店', v: n(s.newStores) + ' 家' },
    { k: '有效店', v: s.effectiveStores == null ? '—' : n(s.effectiveStores) + ' 家' },
    { k: '活动（有效场）', v: `${n(s.activities)}（${n(s.validActivities)}）` },
    { k: '内容', v: `${n(s.contents)} / ${n(s.contentNeed) || 3}`, tone: n(s.contents) >= (n(s.contentNeed) || 3) ? 'good' : 'warn' },
    { k: '投诉 新/解决/超时', v: `${n(s.complaintsNew)} / ${n(s.complaintsResolved)} / ${n(s.complaintsOverdue)}`, tone: n(s.complaintsOverdue) ? 'bad' : '' }
  ]
})
const rankText = (r) => (r && Number(r.total) > 0 ? `第 ${r.rank} / ${r.total}` : '—')

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiWeekly(week.value, userId.value)) || {}
    if (my !== seq) return
    d.value = r
    loaded.value = true
  } catch (e) {
    if (my === seq) error.value = denyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
function pickWeek(w) {
  if (w === curWeek.value) return
  week.value = w
  load()
}
// 个人明细权限由服务端按工作范围返回。
async function openHost(b) {
  if (!b || !b.userId) return
  if (!b.canView) {
    uni.showToast({ title: '仅可查看这位城市鼠的排名数据', icon: 'none' })
    return
  }
  const i = await sheet(['本周战报', '服务分', '周边城市申领情况', '本月预估收益'])
  if (i === 0) return uni.navigateTo({ url: `/pages/host/weekly?userId=${b.userId}${curWeek.value ? '&week=' + curWeek.value : ''}` })
  const page = ['', 'score', 'growth', 'income'][i]
  if (page) uni.navigateTo({ url: `/pages/host/${page}?userId=${b.userId}` })
}

onLoad((q) => {
  week.value = (q && q.week) || ''
  userId.value = (q && q.userId) || ''
})
onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hw-hero { padding: 14px; border-radius: 14px; background: linear-gradient(145deg, #FCF4E8, #F4E4CC); }
.hw-hero__t { display: block; font-size: 17px; font-weight: 700; color: var(--k-ink); }
.hw-hero__who { display: block; margin-top: 2px; font-size: 12px; color: var(--k-ink2); }
.hw-ranks { display: flex; gap: 8px; margin-top: 12px; }
.hw-rank { flex: 1; display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 10px; background: rgba(255, 255, 255, .7); }
.hw-rank__v { font-size: 18px; font-weight: 700; color: var(--k-ink); }
.hw-rank__k { font-size: 12px; color: var(--k-ink2); }
.hw-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.hw-tile { box-sizing: border-box; width: calc(50% - 3px); display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 10px; background: var(--k-paper); }
.hw-tile__v { font-size: 17px; font-weight: 700; color: var(--k-ink); }
.hw-tile__k { font-size: 12px; color: var(--k-muted); }
.hw-task { display: flex; gap: 8px; padding: 6px 0; }
.hw-task__mark { flex-shrink: 0; width: 16px; font-size: 14px; font-weight: 700; }
.hw-task__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.hw-task__t { font-size: 14px; color: var(--k-ink); }
.hw-task__t.done { color: var(--k-muted); text-decoration: line-through; }
.hw-task__m { font-size: 12px; line-height: 1.5; color: var(--k-muted); }
.hw-board { padding: 4px 0; }
.hw-brow { display: flex; align-items: center; padding: 8px 12px; font-size: 13px; color: var(--k-ink); border-bottom: 1px solid var(--k-page); }
.hw-brow:last-child { border-bottom: 0; }
.hw-brow--head { font-size: 12px; color: var(--k-muted); }
.hw-brow.me { background: var(--k-ochre-soft); }
.hw-bc { width: 52px; flex-shrink: 0; text-align: right; }
.hw-bc--rank { width: 36px; text-align: left; font-weight: 600; }
.hw-bc--name { flex: 1; min-width: 0; width: auto; text-align: left; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
</style>
