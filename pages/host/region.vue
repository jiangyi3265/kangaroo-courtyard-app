<template>
  <!-- 12-06 主人（换工主理人成长体系第六批）：大区经理「管四个城起，权限变了：可以总部随机抽查、可以终裁客诉、可以提开城方案、可以排区域活动」。
       这里是大区经理的工作台：本区城市、各项待办、四个入口、本区主理人名单 -->
  <view class="k-page staff-surface hr">
    <k-topbar title="大区工作台" back />
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <template v-else-if="loaded">
        <view class="hr-hero">
          <text class="hr-hero__k">我管的城市</text>
          <view class="hr-cities">
            <text v-for="c in cities" :key="c" class="hr-city">{{ c }}</text>
            <text v-if="!cities.length" class="hr-hero__m">暂无可管理的城市，请联系总部核对员工授权</text>
          </view>
          <text class="hr-hero__m">只能处理这些城市的门店、投诉和活动；自己负责的店、自己发起的活动交总部处理</text>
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

        <text class="h-sec">本区城市鼠（{{ hosts.length }}）</text>
        <view v-if="!hosts.length" class="h-state">本区还没有城市鼠</view>
        <view v-for="g in hostGroups" :key="g.city" class="h-card">
          <text class="hr-group">{{ g.city }}</text>
          <view class="hr-hosts">
            <text v-for="h in g.list" :key="h.userId" class="hr-host">{{ h.name || '城市鼠' }}</text>
          </view>
        </view>
        <text class="h-foot">总部随机抽查扣分、终裁扣分对方都能在 48 小时申诉通道里申诉；开城方案由总部审批</text>
      </template>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { apiRegion, rmDenyText, arr } from './api.js'

const d = ref({})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
let seq = 0

const cities = computed(() => arr(d.value.cities))
const hosts = computed(() => arr(d.value.hosts))
const hostGroups = computed(() => {
  const map = {}
  const order = []
  hosts.value.forEach((h) => {
    const c = h.city || '未定城市'
    if (!map[c]) { map[c] = []; order.push(c) }
    map[c].push(h)
  })
  return order.map(c => ({ city: c, list: map[c] }))
})
const n = (v) => Number(v) || 0
const entries = computed(() => {
  const c = d.value.counts || {}
  const list = []
  const fixing = n(c.inspectSubmitted)
  list.push({ key: 'inspect', page: 'inspect', icon: 'clipboard-check', title: '总部随机抽查', meta: '不打招呼去门店看：住宿、工作、待遇、安全、卫生，拍照留底', badge: fixing ? fixing + ' 个待复查' : (n(c.inspectFixing) ? n(c.inspectFixing) + ' 个整改中' : '') })
  const esc = n(c.complaintEscalated)
  const open = n(c.complaintOpen)
  list.push({ key: 'rule', page: 'rule', icon: 'scale', title: '终裁客诉', meta: '用户投诉门店，城市鼠处理不好或用户不满意时由你裁定', badge: esc ? esc + ' 个申请终裁' : (open ? open + ' 个处理中' : '') })
  const act = n(c.activityPending)
  list.push({ key: 'rplan', page: 'rplan', icon: 'calendar-days', title: '排区域活动', meta: '给本区城市排活动、交给城市鼠去办；审核本区活动、看活动日历', badge: act ? act + ' 个活动待审' : (n(c.rplanOpen) ? n(c.rplanOpen) + ' 个排期待接' : '') })
  list.push({ key: 'cityplan', page: 'cityplan', icon: 'building-2', title: '开城方案', meta: '想去新城市开荒，写好方案交总部审批', badge: n(c.cityPlanOpen) ? n(c.cityPlanOpen) + ' 个审批中' : '' })
  list.push({ key: 'appeal', page: 'appeal?region=1&tab=region', icon: 'users', title: '本区申诉', meta: '本区城市鼠的申诉，总部处理，你会同时收到' })
  return list
})

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiRegion()) || {}
    if (my !== seq) return
    d.value = r
    loaded.value = true
  } catch (e) {
    if (my === seq) error.value = rmDenyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
const go = (page) => uni.navigateTo({ url: '/pages/host/' + page })

onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hr-hero { padding: 14px; border-radius: 14px; background: linear-gradient(145deg, #FCF4E8, #F4E4CC); }
.hr-hero__k { display: block; font-size: 13px; font-weight: 600; color: var(--k-ink2); }
.hr-hero__m { display: block; margin-top: 8px; font-size: 12px; line-height: 1.6; color: var(--k-ink2); }
.hr-cities { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.hr-city { height: 26px; padding: 0 10px; border-radius: 13px; background: rgba(255, 255, 255, .8); font-size: 14px; font-weight: 600; line-height: 26px; color: var(--k-ink); }
.hi-list { margin-top: 10px; border-radius: 12px; background: var(--k-paper); overflow: hidden; }
.hi-entry { display: flex; align-items: center; gap: 10px; padding: 12px; border-bottom: 1px solid var(--k-page); }
.hi-entry:last-child { border-bottom: 0; }
.hi-entry__icon { display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 10px; background: linear-gradient(145deg, #FCF4E8, #F4E4CC); }
.hi-entry__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.hi-entry__t { font-size: 15px; font-weight: 600; color: var(--k-ink); }
.hi-entry__m { font-size: 12px; line-height: 1.5; color: var(--k-muted); }
.hi-badge { flex-shrink: 0; height: 20px; padding: 0 7px; border-radius: 10px; background: var(--k-alert-soft); color: var(--k-alert); font-size: 11px; line-height: 20px; }
.hr-group { display: block; font-size: 13px; font-weight: 600; color: var(--k-ink2); }
.hr-hosts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.hr-host { height: 26px; padding: 0 10px; border-radius: 13px; background: var(--k-page); font-size: 13px; line-height: 26px; color: var(--k-ink); }
.hr-host__lv { font-size: 11px; color: var(--k-muted); }
</style>
