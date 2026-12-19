<template>
  <view class="k-page staff-surface hi">
    <k-topbar title="大区工作台" back />
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <view v-else-if="loaded && !d.isCityLead" class="h-state">大区经理授权已变更，请重新选择工作身份</view>
      <template v-else-if="loaded && areaView">
        <!-- 12-06 第五批：生效中的处罚、没完成的新兵向导 / 回炉培训放最上面 -->
        <view v-for="p in penalties" :key="p.penId" class="hi-pen" :class="'hi-pen--' + p.level" @click="onPen(p)">
          <text class="hi-pen__t">{{ penaltyName(p) }}</text>
          <text class="hi-pen__m">{{ p.text }}<text v-if="p.until">（到 {{ p.until }}）</text></text>
        </view>
        <view v-if="trainNeed" class="hi-train" hover-class="k-press" @click="goGuide(trainNeed)">
          <view class="hi-train__main">
            <text class="hi-train__t">{{ trainNeed === 'retrain' ? '回炉培训还没完成' : '先完成新兵向导' }}</text>
            <text class="hi-train__m">看完视频、测验答对及格线才能接派单、认领新店、接活动落地</text>
          </view>
          <text class="hi-train__go">去完成</text>
        </view>
        <view v-if="hostView" class="hi-hero">
          <view class="hi-hero__top">
            <text class="hi-level">城市鼠</text>
          </view>
          <view class="hi-nums">
            <view class="hi-num" hover-class="k-press-s" @click="go('score')">
              <text class="hi-num__v" :class="tierTone(d.scoreTier)">{{ scoreText(d.score) }}</text>
              <text class="hi-num__k">服务分</text>
            </view>
            <view class="hi-num" hover-class="k-press-s" @click="go('income')">
              <text class="hi-num__v">{{ d.estimateFen == null ? '—' : money(d.estimateFen) }}</text>
              <text class="hi-num__k">本月预估收益</text>
            </view>
          </view>
          <text v-if="d.scoreDate" class="hi-hero__note">服务分每天早上自动结算（{{ d.scoreDate }}）· 收益是按今天的数据预估</text>
        </view>

        <view class="hi-list">
          <view v-for="e in entries" :key="e.key" class="hi-entry" hover-class="k-press" @click="go(e.page)">
            <view class="hi-entry__icon"><k-icon :name="e.icon" :size="20" color="red" :stroke="1.7" /></view>
            <view class="hi-entry__main">
              <text class="hi-entry__t">{{ e.title }}</text>
              <text class="hi-entry__m">{{ e.meta }}</text>
            </view>
            <text v-if="e.badge" class="hi-badge">{{ e.badge }}</text>
            <k-icon name="chevron-right" :size="12" color="muted" />
          </view>
        </view>
        <text class="h-foot">规则和金额以总部后台设置为准，有疑问找辖区大区经理</text>
      </template>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { currentStaffStore, ensureSession } from '@/common/experience.js'
import { apiSummary, money, scoreText, tierTone, denyText, penaltyName } from './api.js'

const d = ref({})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
let seq = 0

// 旧链接仍可从历史消息打开。汇总按账号返回，双身份账号在大区视图不能混入城市鼠的个人数据。
const areaView = computed(() => currentStaffStore.value?.roleCode === 'city_lead' && currentStaffStore.value.active !== false)
const hostView = computed(() => d.value.isHost && !areaView.value)
const penalties = computed(() => (hostView.value && Array.isArray(d.value.penalties) ? d.value.penalties : []))
const trainNeed = computed(() => (hostView.value && d.value.train && d.value.train.required ? (d.value.train.course === 'retrain' ? 'retrain' : 'recruit') : ''))
const goGuide = (course) => uni.navigateTo({ url: '/pages/host/guide?course=' + course })
// 一级（回炉重造）点横条去回炉培训；别的级别只是告知
const onPen = (p) => { if (Number(p && p.level) === 1) goGuide('retrain') }
const entries = computed(() => {
  const v = d.value || {}
  const list = []
  if (hostView.value) {
    const cw = v.contentWeek || {}
    list.push({ key: 'score', page: 'score', icon: 'target', title: '服务分', meta: '六项分数怎么算、扣分原因都在这里' })
    list.push({ key: 'content', page: 'content', icon: 'link', title: '内容链接', meta: `抖音、小红书、视频号发完在这里交 · 本周 ${Number(cw.done) || 0}/${Number(cw.need) || 3} 条` })
    list.push({ key: 'weekly', page: 'weekly', icon: 'trophy', title: '本周战报', meta: v.weeklyWeek ? '上周的数据、全国排名和本周任务' : '每周一早上自动推上周战报' })
    list.push({ key: 'income', page: 'income', icon: 'wallet', title: '收益与工资单', meta: '本月预估、每月工资单、红包' })
    list.push({ key: 'landing', page: 'landing', icon: 'flag', title: '活动落地', meta: '总部发来的活动，接了办完扣除成本后按净利分成', badge: Number(v.landingOpen) > 0 ? v.landingOpen + ' 个待接' : '' })
    list.push({ key: 'appeal', page: 'appeal', icon: 'scale', title: '申诉', meta: '被扣分、活动被驳回觉得不对，在这里申诉', badge: Number(v.appealPending) > 0 ? v.appealPending + ' 个处理中' : '' })
    // 保留原有的整改和区域活动待办、结果和申诉入口。
    const fix = fixEntry(v)
    if (fix.badge) list.unshift(fix); else list.push(fix)
    const rp = { key: 'rplan', page: 'rplan?mine=1', icon: 'calendar-days', title: '大区排的活动', meta: '大区经理排给你或本城的活动，接下后自己发起再关联', badge: Number(v.rplanTodo) > 0 ? v.rplanTodo + ' 个待办' : '' }
    if (rp.badge) list.unshift(rp); else list.push(rp)
    list.push({ key: 'guide', page: 'guide?course=recruit', icon: 'graduation-cap', title: '新兵向导', meta: '平台规则、四大红线、怎么赚钱的视频和测验' })
  } else {
    // 大区经理按原授权范围代办门店整改。
    if (Number(v.inspectTodo) > 0) list.push(fixEntry(v))
    list.push({ key: 'weekly', page: 'weekly', icon: 'trophy', title: '城市鼠排行', meta: '每周一更新，点击查看城市鼠的战报、服务分和收益' })
  }
  if (v.region) list.push({ key: 'region', page: 'appeal?region=1&tab=region', icon: 'users', title: '本区申诉', meta: '本区城市鼠的申诉，总部处理，你会同时收到', badge: Number(v.appealRegion) > 0 ? v.appealRegion + ' 个待处理' : '' })
  if (v.region) list.unshift({ key: 'rm', page: 'region', icon: 'map', title: '大区工作台', meta: '总部随机抽查、终裁客诉、排区域活动、开城方案', badge: regionBadge(v.region) })
  return list
})

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    if (my !== seq) return
    if (!areaView.value) {
      loaded.value = false
      d.value = {}
      uni.redirectTo({ url: '/pages/staff/business' })
      return
    }
    const grant = currentStaffStore.value
    const r = (await apiSummary()) || {}
    if (my !== seq || currentStaffStore.value !== grant) return
    d.value = r
    loaded.value = true
  } catch (e) {
    if (my === seq) error.value = denyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
const go = (page) => uni.navigateTo({ url: '/pages/host/' + page })
// 大区工作台角标：先说最急的（申请终裁、待复查、待审活动）
function fixEntry(v) {
  const n = Number(v.inspectTodo) || 0
  return { key: 'fix', page: 'inspect?mine=1', icon: 'clipboard-check', title: n ? '总部随机抽查整改' : '总部随机抽查记录', meta: n ? '查看抽查结果，按期提交门店整改材料' : '查看门店抽查结果、整改进度和扣分', badge: n ? n + ' 个要整改' : '' }
}
function regionBadge(r) {
  if (!r) return ''
  const n = (k) => Number(r[k]) || 0
  if (n('complaintEscalated')) return n('complaintEscalated') + ' 个申请终裁'
  if (n('inspectSubmitted')) return n('inspectSubmitted') + ' 个待复查'
  if (n('activityPending')) return n('activityPending') + ' 个活动待审'
  return ''
}

onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hi-hero { padding: 14px; border-radius: 14px; background: linear-gradient(145deg, #FCF4E8, #F4E4CC); }
.hi-hero__top { display: flex; align-items: center; justify-content: space-between; }
.hi-level { font-size: 16px; font-weight: 700; color: var(--k-ink); }
.hi-ready { height: 24px; padding: 0 10px; border-radius: 12px; background: var(--k-red); color: #fff; font-size: 12px; line-height: 24px; }
.hi-nums { display: flex; gap: 8px; margin-top: 12px; }
.hi-num { flex: 1; display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 10px; background: rgba(255, 255, 255, .7); }
.hi-num__v { font-size: 24px; font-weight: 700; line-height: 1.2; color: var(--k-ink); }
.hi-num__k { font-size: 12px; color: var(--k-ink2); }
.hi-hero__note { display: block; margin-top: 10px; font-size: 11px; line-height: 1.5; color: var(--k-ink2); }
.hi-list { margin-top: 10px; border-radius: 12px; background: var(--k-paper); overflow: hidden; }
.hi-entry { display: flex; align-items: center; gap: 10px; padding: 12px; border-bottom: 1px solid var(--k-page); }
.hi-entry:last-child { border-bottom: 0; }
.hi-entry__icon { display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 10px; background: linear-gradient(145deg, #FCF4E8, #F4E4CC); }
.hi-entry__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.hi-entry__t { font-size: 15px; font-weight: 600; color: var(--k-ink); }
.hi-entry__m { font-size: 12px; line-height: 1.5; color: var(--k-muted); }
.hi-pen { margin-bottom: 8px; padding: 10px 12px; border-radius: 12px; background: var(--k-ochre-soft); }
.hi-pen--2 { background: var(--k-ochre-soft); }
.hi-pen--1, .hi-pen--3 { background: var(--k-alert-soft); }
.hi-pen__t { display: block; font-size: 14px; font-weight: 700; color: var(--k-alert); }
.hi-pen--2 .hi-pen__t { color: var(--k-ochre-deep); }
.hi-pen__m { display: block; margin-top: 2px; font-size: 12px; line-height: 1.6; color: var(--k-ink2); }
.hi-train { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; padding: 12px; border: 1px solid var(--k-red-line); border-radius: 12px; background: var(--k-paper); }
.hi-train__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.hi-train__t { font-size: 15px; font-weight: 700; color: var(--k-ink); }
.hi-train__m { font-size: 12px; line-height: 1.5; color: var(--k-muted); }
.hi-train__go { flex-shrink: 0; height: 28px; padding: 0 12px; border-radius: 14px; background: var(--k-red); color: #fff; font-size: 13px; line-height: 28px; }
.hi-badge { flex-shrink: 0; height: 20px; padding: 0 7px; border-radius: 10px; background: var(--k-alert-soft); color: var(--k-alert); font-size: 11px; line-height: 20px; }
</style>
