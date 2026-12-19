<template>
  <view class="k-page staff-surface city-work">
    <k-topbar :title="activeTab === 'business' ? '大区业务' : '大区工作台'"  />
    <view class="k-body k-pad-tab">
      <view class="req-store staff-pass t-M-staff-components-k-city-work-L5" hover-class="k-press-s" @click="switchStore">
        <view class="req-store__copy">
          <text class="req-store__eyebrow">{{ provinceScope ? '大区经理' : '大区经理 · 原授权' }}</text>
          <text class="req-store__name">{{ identity.scope || '原授权范围' }}</text>
          <text class="identity-scope">{{ identity.name }}{{ provinceScope ? '  ·  ' + areas.length + ' 个城市有门店' : '  ·  仅限原授权门店' }}</text>
        </view>
        <image class="staff-pass__mark" src="/static/user-icons/roo-mark.png" mode="aspectFit" aria-hidden="true"/>
        <k-icon v-if="staffIdentities.length > 1" name="chevron-down" :size="18" color="muted" />
      </view>
      <view v-if="provinceScope && activeTab === 'work'" class="area-tools t-M-staff-area-desk" role="button" hover-class="k-press" @click="go('/pages/host/region')">
        <k-icon name="map-pin" :size="17" color="ochre" /><text>辖区事务</text><text class="area-count">按城市查看</text><k-icon name="chevron-right" :size="13" color="muted"/>
      </view>
      <view v-if="areas.length" class="area-picker">
        <view class="area-row t-M-staff-area-city" v-if="provinceScope" role="button" hover-class="k-press" @click="chooseCity">
          <text class="area-key">当前城市</text><text class="area-name">{{ currentArea.name }}</text><text class="area-count">{{ currentArea.stores.length }} 家店</text>
          <k-icon v-if="areas.length > 1" name="chevron-down" :size="14" color="muted"/>
        </view>
        <view class="area-row t-M-staff-area-store" role="button" hover-class="k-press" @click="chooseStore">
          <text class="area-key">办理门店</text><text class="area-name">{{ currentStaffStore.storeName }}</text>
          <text class="area-count" v-if="currentArea.stores.length > 1">{{ currentArea.stores.length }} 家可切换</text>
          <k-icon v-if="currentArea.stores.length > 1" name="chevron-right" :size="14" color="muted"/>
        </view>
      </view>
      <template v-if="currentStaffStore?.storeId">
      <template v-if="activeTab === 'work'">
      <view class="req-heading"><text>{{ overview?.city || currentArea.name || currentStaffStore.city }} · 今日换工概况</text><text class="req-heading__link" @click="openShops('')">各店情况</text></view>
      <view v-if="overviewError" class="city-tip" hover-class="k-press" @click="load"><text>{{ overviewError }}（点击重试）</text></view>
      <view class="req-tiles"><view v-for="t in overviewTiles" :key="t.key" class="req-tile" hover-class="k-press-s" @click="openShops(t.key)"><text class="req-tile__num">{{ t.value == null ? '—' : t.value }}</text><text class="req-tile__label">{{ t.label }}</text></view></view>
      <!-- 本城数字和财务入口只在角色切换后显示：hub 带 cityRefundPending 才算（见 load） -->
      <template v-if="switched">
        <view class="req-heading"><text>本市数据</text></view>
        <view v-if="summaryError" class="city-tip" hover-class="k-press" @click="load"><text>{{ summaryError }}（点击重试）</text></view>
        <view class="req-tiles city-tiles"><view v-for="t in summaryTiles" :key="t.key" class="req-tile"><text class="req-tile__num">{{ t.value == null ? '—' : t.value }}</text><text class="req-tile__label">{{ t.label }}</text></view></view>
      </template>
      <view v-if="cityLeadFull" class="req-heading"><text>辖区待办</text><text class="req-heading__link t-M-staff-area-business" role="button" @click="go(R.staffBusiness)">大区业务 ›</text></view>
      <view v-if="cityLeadFull" class="req-tiles">
        <view v-for="t in pendingItems" :key="t.label" class="req-tile t-M-staff-area-pending" hover-class="k-press" role="button" @click="openPending(t.label)"><text class="req-tile__num">{{ t.count }}</text><text class="req-tile__label">{{ t.label }}</text></view>
      </view>
      <view class="req-heading"><text>{{ currentStaffStore.city || '本城' }}商家需求</text><text class="req-heading__link" @click="openRequests('')">全部需求</text></view>
      <text class="k-meta">需要你跟进或等待平台安排的需求会在这里提示。点「全部需求」查看本城记录。</text>
      <view v-if="unassigned > 0" class="city-alert" hover-class="k-press-s" @click="openRequests('unassigned')"><k-icon name="bell" :size="16" color="alert" /><text class="city-alert__text">{{ unassigned }} 条需求等平台安排（本城暂时没有接手的人）</text><k-icon name="chevron-right" :size="12" color="muted" /></view>
      <view v-if="error" class="req-state"><text>{{ error }}</text><k-button label="重新加载" size="md" type="outline" @click="load" /></view>
      <template v-else>
        <k-request-row v-for="r in recent" :key="r.requestId" :item="r" @open="openRow(r)" />
        <view v-if="!recent.length" class="req-state"><text>{{ loading ? '正在读取…' : '本城还没有商家需求' }}</text></view>
      </template>
      </template>
      <template v-if="activeTab === 'business' || !cityLeadFull">
      <k-task-entry />
      <view class="req-heading"><text>辖区管理</text></view>
      <view class="req-links">
        <view class="req-link" hover-class="k-press" @click="go('/pages/staff/operations')"><k-icon name="file-text" :size="18" color="ink2"/><view class="req-link__copy"><text class="req-link__title">日报与月度任务</text><text class="req-link__sub">查看授权范围内的日报与月度总结</text></view><k-icon name="chevron-right" :size="12" color="muted"/></view>
        <template v-if="cityLeadFull">
          <view class="req-link" hover-class="k-press" @click="go('/pages/staff/store-care')"><k-icon name="activity" :size="18" color="ink2"/><view class="req-link__copy"><text class="req-link__title">维护门店</text><text class="req-link__sub">查看授权门店的预警、失联与沉默记录</text></view><text v-if="careAlert > 0" class="req-link__num warn">{{ careAlert > 99 ? '99+' : careAlert }}</text><k-icon name="chevron-right" :size="12" color="muted"/></view>
          <view class="req-link" hover-class="k-press" @click="go('/pages/staff/store-onboard')"><k-icon name="user-plus" :size="18" color="ink2"/><view class="req-link__copy"><text class="req-link__title">新店入驻跟进</text><text class="req-link__sub">查看商家申请、跟进人和对接情况</text></view><text v-if="onboardTodo > 0" class="req-link__num warn">{{ onboardTodo > 99 ? '99+' : onboardTodo }}</text><k-icon name="chevron-right" :size="12" color="muted"/></view>
          <view class="req-link" hover-class="k-press" @click="go('/pages/staff/store-interview')"><k-icon name="video" :size="18" color="ink2"/><view class="req-link__copy"><text class="req-link__title">义工采访上传</text><text class="req-link__sub">审核通过自动上店铺页，并发奖励到钱包</text></view><k-icon name="chevron-right" :size="12" color="muted"/></view>
          <view class="req-link" hover-class="k-press" @click="go('/pages/host/weekly')"><k-icon name="trophy" :size="18" color="ink2"/><view class="req-link__copy"><text class="req-link__title">城市鼠排行</text><text class="req-link__sub">查看授权地区的城市鼠战报、服务分和收益</text></view><k-icon name="chevron-right" :size="12" color="muted"/></view>
        </template>
      </view>
      <view class="req-heading"><text>纠纷与退费</text></view>
      <view class="req-links">
        <view class="req-link" hover-class="k-press" @click="go('/pages/governance/mediation?mode=city')"><k-icon name="scale" :size="18" color="ink2"/><view class="req-link__copy"><text class="req-link__title">辖区纠纷调解</text><text class="req-link__sub">查看义工低分评价、商家补充材料及调解进度</text></view><k-icon name="chevron-right" :size="12" color="muted"/></view>
        <template v-if="cityLeadFull">
          <view class="req-link" hover-class="k-press" @click="go('/pages/staff/complaints')"><k-icon name="message-circle" :size="18" color="ink2"/><view class="req-link__copy"><text class="req-link__title">店铺投诉</text><text class="req-link__sub">用户投诉本城的店，城市鼠处理、你来盯进度</text></view><k-icon name="chevron-right" :size="12" color="muted"/></view>
        </template>
        <view class="req-link" hover-class="k-press" @click="go('/pages/staff/insurance-account?tab=refunds')"><k-icon name="receipt" :size="18" color="ink2"/><view class="req-link__copy"><text class="req-link__title">保险退费</text><text class="req-link__sub">查看本城退费进度，核实离店日期后办理退款</text></view><k-icon name="chevron-right" :size="12" color="muted"/></view>
      </view>
      <!-- 全部权限（2026-11-01）：平时不用做日常，下级不在时从这里进这家店的工作台和业务；服务端授权带 fullAccess 才出现 -->
      <template v-if="cityLeadFull">
        <view class="req-heading"><text>协助办理 · {{ currentStaffStore.storeName }}</text></view>
        <view class="req-links">
          <view class="req-link" hover-class="k-press" @click="go(R.staff + '?daily=1')"><k-icon name="file-text" :size="18" color="ink2" /><view class="req-link__copy"><text class="req-link__title">处理门店待办</text><text class="req-link__sub">以大区经理身份办理</text></view><k-icon name="chevron-right" :size="12" color="muted" /></view>
          <view class="req-link" hover-class="k-press" @click="go(R.staffBusiness + '?storeOps=1')"><k-icon name="briefcase-business" :size="18" color="ink2" /><view class="req-link__copy"><text class="req-link__title">协助门店办理</text><text class="req-link__sub">岗位、活动、旅居与日报</text></view><k-icon name="chevron-right" :size="12" color="muted" /></view>
        </view>
      </template>
      <template v-if="switched">
        <view class="req-heading"><text>财务与钱包</text></view>
        <view class="req-links">
          <view class="req-link" hover-class="k-press" @click="openFinance('refunds')"><k-icon name="receipt" :size="18" color="ink2" /><view class="req-link__copy"><text class="req-link__title">活动退款审批</text><text class="req-link__sub">{{ cityLeadFull ? '本城全部门店' : '只含你有授权的门店' }}</text></view><text v-if="refundPending > 0" class="req-link__num warn">{{ refundPending > 99 ? '99+' : refundPending }}</text><k-icon name="chevron-right" :size="12" color="muted" /></view>
          <view class="req-link" hover-class="k-press" @click="openFinance('activities')"><k-icon name="circle-x" :size="18" color="ink2" /><view class="req-link__copy"><text class="req-link__title">取消收费活动</text><text class="req-link__sub">收费或已有报名的活动，会批量退款并通知报名人</text></view><k-icon name="chevron-right" :size="12" color="muted" /></view>
          <view class="req-link" hover-class="k-press" @click="go(R.wallet)"><k-icon name="wallet-cards" :size="18" color="ink2" /><view class="req-link__copy"><text class="req-link__title">我的钱包</text><text class="req-link__sub">收益明细、申请结算</text></view><k-icon name="chevron-right" :size="12" color="muted" /></view>
          <view class="req-link" hover-class="k-press" @click="go(R.honor)"><k-icon name="medal" :size="18" color="ink2" /><view class="req-link__copy"><text class="req-link__title">荣誉与关怀</text><text class="req-link__sub">查看荣誉与奖励记录</text></view><k-icon name="chevron-right" :size="12" color="muted" /></view>
        </view>
      </template>
      </template>
      </template>
      <view v-else class="req-state city-preparing"><k-icon name="map-pin" :size="28" color="ochre" /><text class="city-preparing__title">{{ identity.scope || '当前地区' }}筹备中</text><text>授权范围内暂无可办理的门店。门店开通后会自动显示。</text></view>
      <k-subscribe workbench v-if="activeTab === 'work'" label="订阅工作提醒" />
    </view>
    <k-tabbar mode="staff" :active="activeTab" />
  </view>
</template>

<script setup>
import { chooseDesk as switchStore } from '@/common/staff-desk.js'
// 城市负责人的工作台（pages/staff/index 与 business 显式引入）：看本城需求和各店换工概况；角色切换后多本城数字和财务入口（写操作都在 city-finance 页）。staff 分包内组件，不占主包
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { get } from '@/common/request.js'
import { apiStaffHub } from '@/common/api.js'
import { experience, currentStaffStore, staffIdentities, selectStaffStore, ensureSession, getSessionRevision, refreshAccount, cityLeadFull } from '@/common/experience.js'
import { toast } from '@/common/screen.js'
import { goFromWorkbench as go } from '@/common/visit-subscriptions.js'
import { pickPaged, errText } from '@/common/ui.js'
import R from '@/common/routes.js'
import { CITY_API, CITY_OVERVIEW_API, CITY_PAGE, CITY_FINANCE_API, CITY_FINANCE_PAGE } from '../request-view.js'
import KRequestRow from './k-request-row.vue'
import KTaskEntry from './k-task-entry.vue'
import { workIdentity } from '../work-identity.js'
import { apiStoreCare, apiStoreOnboard } from '../host-api.js'

defineProps({ activeTab: { type: String, default: 'work' } })
const identity = computed(() => workIdentity(experience.account, currentStaffStore.value))

const provinceScope = computed(() => currentStaffStore.value?.scopeKind === 'province')
const areas = computed(() => {
  const rows = new Map()
  for (const g of currentStaffStore.value?.members || []) {
    const name = provinceScope.value ? g.scopeCity || g.city : currentStaffStore.value.scopeName || g.city || '原授权门店'
    if (!rows.has(name)) rows.set(name, { name, stores: [] })
    rows.get(name).stores.push(g)
  }
  return [...rows.values()]
})
const currentArea = computed(() => areas.value.find(a => a.stores.some(g => g.storeId === currentStaffStore.value?.storeId))
  || areas.value[0] || { name: '', stores: [] })
async function selectMember(member) {
  if (!member || currentStaffStore.value?.storeId === member.storeId) return
  try {
    await refreshAccount()
    await selectStaffStore(member)
  } catch (e) { toast(errText(e,'授权已变更，请重新选择')) }
}
async function chooseCity() {
  const rows = areas.value
  if (rows.length < 2) return toast('该省目前只有一个城市有可办理的门店')
  const i = await pickPaged(rows.map(a => a.name + ' · ' + a.stores.length + ' 家店'), '选择城市')
  if (rows[i] && rows[i].name !== currentArea.value.name) await selectMember(rows[i].stores[0])
}
async function chooseStore() {
  const rows = currentArea.value.stores
  if (rows.length < 2) return toast('当前城市只有一家可办理的门店')
  const i = await pickPaged(rows.map(g => g.storeName), '选择办理门店')
  if (rows[i]) await selectMember(rows[i])
}

const recent = ref([]), overview = ref(null), unassigned = ref(0), city = ref('')
const loading = ref(false), error = ref(''), overviewError = ref('')
// 切换前后不用发版：服务端只在切换后、城市负责人身份下给 cityRefundPending，有这个字段才开财务入口、才去取本城数字（切换前那个接口是 403）
const switched = ref(false), refundPending = ref(0), summary = ref(null), summaryError = ref('')
const careAlert = ref('—'), onboardTodo = ref('—')
const pendingItems = computed(() => [
  {label:'入驻跟进',count:onboardTodo.value,open:()=>go('/pages/staff/store-onboard')},
  {label:'维护门店',count:careAlert.value,open:()=>go('/pages/staff/store-care')},
  {label:'活动退款',count:switched.value ? refundPending.value : '—',open:()=>switched.value ? openFinance('refunds') : load()}
])
function openPending(label) {
  const item = pendingItems.value.find(t => t.label === label)
  if (item) item.open()
}
const summaryTiles = computed(() => {
  const o = summary.value
  return [{ key: 'storeCount', label: '本城门店' }, { key: 'todayApplications', label: '今日报名' }, { key: 'openJobs', label: '在招岗位' }, { key: 'inHouseGuests', label: '在住人数' }]
    .map(t => ({ ...t, value: o ? Number(o[t.key]) || 0 : null }))
})
const overviewTiles = computed(() => {
  const o = overview.value
  return [{ key: 'shortfall', label: '招募缺口' }, { key: 'arriving', label: '今日到达' }, { key: 'leaving', label: '一周内离开' }]
    .map(t => ({ ...t, value: o ? Number(o[t.key]) || 0 : null }))
})
let seq = 0
async function load() {
  const id = ++seq
  await ensureSession()
  const store = currentStaffStore.value?.storeId, session = getSessionRevision()
  const current = () => id === seq && currentStaffStore.value?.roleCode === 'city_lead' && store === currentStaffStore.value?.storeId && session === getSessionRevision()
  if (!store || currentStaffStore.value?.roleCode !== 'city_lead') {
    city.value = currentStaffStore.value?.city || ''
    recent.value = []; overview.value = null; unassigned.value = 0
    switched.value = false; summary.value = null; refundPending.value = 0; careAlert.value = '—'; onboardTodo.value = '—'
    loading.value = false; error.value = ''; overviewError.value = ''; summaryError.value = ''
    return
  }
  recent.value = []; overview.value = null; summary.value = null
  switched.value = false; unassigned.value = 0; refundPending.value = 0
  careAlert.value = '—'; onboardTodo.value = '—'; summaryError.value = ''
  loading.value = true
  error.value = ''
  overviewError.value = ''
  // 三份数据互不牵连：概况读不到时，需求列表照样显示
  await Promise.all([
    get(CITY_API, { storeId: store, pageSize: 5 }).then((res) => {
      if (!current()) return
      recent.value = res.data?.rows || []
      city.value = res.data?.city || city.value
    }).catch((e) => { if (current()) { error.value = errText(e, '加载失败，请重试'); recent.value = [] } }),
    get(CITY_OVERVIEW_API, { storeId: store }).then((res) => {
      if (current()) overview.value = res.data || {}
    }).catch((e) => { if (current()) { overview.value = null; overviewError.value = errText(e, '换工概况读取失败') } }),
    apiStaffHub(store).then((res) => {
      if (!current()) return null
      unassigned.value = Number(res.data?.cityUnassigned) || 0
      switched.value = res.data?.cityRefundPending != null
      refundPending.value = Number(res.data?.cityRefundPending) || 0
      if (!switched.value) return null
      summaryError.value = ''
      return get(CITY_FINANCE_API + '/summary', { storeId: store }).then((r) => {
        if (current()) summary.value = r.data || {}
      }).catch((e) => { if (current()) { summary.value = null; summaryError.value = errText(e, '本城数字读取失败') } })
    }).catch(() => { if (current()) unassigned.value = 0 }),
    // 12-05 第二批两个角标：只有全部权限的城市负责人有这两个入口；老服务器没有这两个接口时不显示数字
    cityLeadFull.value ? apiStoreCare().then((d) => { if (current()) { const m = (d && d.summary) || {}; careAlert.value = (Number(m.warning ?? m.warn) || 0) + (Number(m.lost) || 0) + (Number(m.silent) || 0) } }).catch(() => { if (current()) careAlert.value = '—' }) : (careAlert.value = 0),
    cityLeadFull.value ? apiStoreOnboard('open').then((d) => { if (current()) onboardTodo.value = Number(d && d.todoCount) || 0 }).catch(() => { if (current()) onboardTodo.value = '—' }) : (onboardTodo.value = 0)
  ])
  if (current()) loading.value = false
}
const openRequests = (status) => go(CITY_PAGE + '?status=' + status)
const openShops = (tab) => go(CITY_PAGE + '?view=shops' + (tab ? '&tab=' + tab : ''))
const openRow = (r) => go(CITY_PAGE + '?requestId=' + r.requestId)
const openFinance = (tab) => go(CITY_FINANCE_PAGE + '?tab=' + tab)
watch(() => [currentStaffStore.value?.storeId, currentStaffStore.value?.city], load)
onMounted(load)
onShow(load)
onBeforeUnmount(() => { seq++ })
</script>

<style scoped lang="scss">
$req-view: desk;
@import '../request-pages.scss';
/* 2026-11-17 改版「小而精」：浅灰底 + 白卡 12 圆角、去阴影；入口行、数字格收小一档（共用写法在 ../work-lite.scss；.req-* 在 ../request-pages.scss） */
@import '../work-lite.scss';
.city-work{@include lite-page}
.identity-scope{display:block;margin-top:2px;font-size:12px;line-height:1.5;color:var(--k-muted);overflow-wrap:anywhere}
/* 筹备中本来就是白卡：11-18 共用的 .req-state 改成白卡、字 14 / 500 后，这里把说明字留在原来的 13 / muted */
.city-preparing{margin-top:8px;padding:24px;border-radius:12px;background:var(--k-paper);gap:10px;line-height:1.7;font-size:13px;font-weight:400;color:var(--k-muted)}
.city-preparing__title{font-size:15px;font-weight:600;color:var(--k-ink)}
.city-tip{margin:0 0 8px;font-size:12px;line-height:1.6;color:var(--k-alert)}
.city-alert{margin-bottom:8px;padding:10px 12px;border-radius:12px;background:var(--k-alert-soft);display:flex;align-items:center;gap:8px}
.city-alert__text{min-width:0;flex:1;font-size:12px;line-height:1.55;color:var(--k-alert)}
.city-tiles{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:0}
.city-tiles .req-tile{padding:12px 4px}
.area-picker, .area-tools { background: var(--k-surface, #fff); border-radius: 30rpx; margin-top: 20rpx; padding: 0 30rpx; }
.area-tools, .area-row { display:flex; align-items:center; gap:16rpx; color:var(--k-ink); min-height:98rpx; font-size:28rpx; font-weight:600; }
.area-row + .area-row { border-top:1rpx solid #eee9e1; }
.area-key, .area-count { font-size:24rpx; color:var(--k-muted,#817568); font-weight:400; flex-shrink:0; }
.area-count { margin-left:auto; color:#8a5b32; }
.area-name { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
</style>
