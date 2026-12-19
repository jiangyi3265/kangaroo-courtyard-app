<template>
  <!-- 12-05 主人（换工主理人成长体系第二批）：名下每家店是正常、预警、失联还是沉默，一眼看清；连续两个月没有招募判为失联；分润停在哪家也标出来。
       城市鼠看名下的店，大区经理看全城（可按主理人筛）。状态每天早上自动算一次 -->
  <view class="k-page staff-surface cs">
    <k-topbar title="维护门店" back />
    <view class="k-body cs-body">
      <view v-if="error" class="cs-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="cs-state">正在读取…</view>
      <template v-else>
        <view v-if="isCity && hosts.length" class="cs-filter">
          <text class="cs-filter__k">城市鼠</text>
          <picker :range="hostOptions" range-key="name" :value="hostIndex" @change="pickHost">
            <view class="cs-filter__v"><text>{{ hostOptions[hostIndex] ? hostOptions[hostIndex].name : '全部' }}</text><k-icon name="chevron-down" :size="14" color="muted" /></view>
          </picker>
        </view>

        <view class="cs-tiles">
          <view v-for="t in tiles" :key="t.key" class="cs-tile" :class="['cs-tile--' + t.tone, { on: filter === t.key }]" hover-class="k-press-s" @click="pickTile(t)">
            <text class="cs-tile__n">{{ t.count }}</text>
            <text class="cs-tile__k">{{ t.text }}</text>
          </view>
        </view>
        <view class="cs-rule"><text v-for="line in ruleLines" :key="line" class="cs-rule__line">{{ line }}</text><text v-if="!isCity" class="cs-rule__line">这里只列需要联系的门店。请向门店了解原因，跟进记录会同步给总部。</text><text>分润为预览，实际发放以总部确认的账单为准。</text></view>

        <view v-if="filter" class="cs-chosen"><text>只看「{{ chosenText }}」 {{ shown.length }} 家</text><text class="cs-chosen__x" @click="filter = ''">看全部</text></view>
        <view v-if="!shown.length" class="cs-state">{{ emptyText }}</view>
        <view v-for="r in shown" :key="r.storeId" class="cs-card">
          <view class="cs-card__head">
            <text class="cs-card__name">{{ r.storeName || '店铺' }}</text>
            <text class="cs-chip" :class="'cs-chip--' + chipOf(r).tone">{{ chipOf(r).text }}</text>
          </view>
          <text class="cs-card__idle" :class="{ warn: r.state === 'lost' || r.state === 'silent' }">{{ idleOf(r) }}</text>
          <text v-if="r.followReason" class="cs-card__idle">最近联系 · {{ r.followReason }}　{{ r.followTime }}</text>
          <button v-if="!isCity" class="cs-follow t-M-staff-store-care-L34" :disabled="saving" @click="follow(r)">填写联系原因</button>
          <view class="cs-card__foot">
            <text v-if="payoutOf(r)" class="cs-pay" :class="'cs-pay--' + r.state">分润预览：{{ payoutOf(r) }}</text>
            <text v-if="isCity" class="cs-host">{{ r.hostName ? '负责人 ' + r.hostName : '没设负责人' }}</text>
            <text v-if="r.city && (isCity || multipleCities)" class="cs-city">{{ r.city }}</text>
          </view>
        </view>
        <text v-if="computedTime" class="cs-foot">状态每天早上自动更新 · 最近一次 {{ computedTime }}</text>
      </template>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { errText, prompt } from '@/common/ui.js'
import { apiCareFollow, apiStoreCare, CARE_STATES, careChip, payoutText, idleText } from './host-api.js'

const rows = ref([])
const summary = ref({})
const hosts = ref([])
const rules = ref({})
const rulesByCity = ref({})
const role = ref('')
const computedTime = ref('')
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const filter = ref('')
const hostIndex = ref(0)
let seq = 0

const isCity = computed(() => role.value === 'city_lead')
// 筛选：第一项「全部」，第二项「没设负责人」（hostUserId=0），后面是本城的换工主理人
const hostOptions = computed(() => [{ userId: '', name: '全部' }, { userId: 0, name: '没设负责人' }].concat(hosts.value))
const tiles = computed(() => CARE_STATES.filter(s => isCity.value || ['warning','lost','silent'].includes(s.key)).map(s => ({ ...s, count: Number(summary.value[s.key]) || 0 })))
const shown = computed(() => rows.value.filter(r => (isCity.value || ['warning','lost','silent'].includes(r.state)) && (!filter.value || r.state === filter.value)))
const chosenText = computed(() => (CARE_STATES.find(s => s.key === filter.value) || {}).text || '')
function describeDays(r) {
  return '满 ' + r.warnDays + ' 天没有招募算预警，满 ' + r.lostDays + ' 天算失联，满 ' + r.silentDays + ' 天算沉默。'
}
const multipleCities = computed(() => Object.keys(rulesByCity.value).length > 1)
const ruleLines = computed(() => {
  const groups = new Map()
  for (const [city, days] of Object.entries(rulesByCity.value)) {
    const text = describeDays(days)
    if (!groups.has(text)) groups.set(text, [])
    groups.get(text).push(city)
  }
  if (!groups.size) return rules.value.warnDays ? [describeDays(rules.value)] : []
  return Array.from(groups, ([text, cities]) => groups.size === 1 ? text : cities.join('、') + ' · ' + text)
})
const emptyText = computed(() => {
  if (filter.value) return '没有这个状态的店'
  if (isCity.value) return hostIndex.value ? '这位主理人名下没有店' : '本城还没有门店'
  return '目前没有需要联系的门店。'
})
const chipOf = (r) => careChip(r.state, r.stateLabel)
const payoutOf = (r) => payoutText(r)
const idleOf = (r) => idleText(r)

const saving = ref(false)
async function follow(row) {
  if (saving.value) return
  const reason = await prompt('联系门店后记录原因', '填写本次沟通结果，最多 500 字')
  if (!reason?.trim()) return
  saving.value = true
  try { await apiCareFollow(row.storeId, {state:row.state, reason:reason.trim()}); await load() }
  catch (e) { uni.showToast({title:errText(e,'记录失败'),icon:'none'}) }
  finally { saving.value=false }
}
async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    const opt = hostOptions.value[hostIndex.value]
    const d = (await apiStoreCare(opt && opt.userId !== '' ? opt.userId : null)) || {}
    if (my !== seq) return
    role.value = d.role || ''
    rows.value = Array.isArray(d.rows) ? d.rows : []
    summary.value = d.summary || {}
    hosts.value = Array.isArray(d.hosts) ? d.hosts : []
    rules.value = d.rules || {}
    rulesByCity.value = d.rulesByCity || {}
    computedTime.value = d.computedTime || ''
    loaded.value = true
    // 换了主理人以后，下拉里原来那一项可能没了：回到「全部」
    if (hostIndex.value >= hostOptions.value.length) hostIndex.value = 0
  } catch (e) {
    if (my === seq) error.value = errText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
function pickTile(t) {
  // 待签是还没开店的入驻申请，不在这张列表里：去「新店入驻跟进」
  if (t.key === 'pending') return uni.navigateTo({ url: '/pages/staff/store-onboard' })
  filter.value = filter.value === t.key ? '' : t.key
}
function pickHost(e) {
  const i = Number(e.detail.value) || 0
  if (i === hostIndex.value) return
  hostIndex.value = i
  filter.value = ''
  load()
}

onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped>
.cs-body { padding: 10px 12px 40px; }
.cs-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 28px 16px; border-radius: 12px; background: var(--k-paper); font-size: 14px; color: var(--k-ink2); text-align: center; }
.cs-state button { height: 32px; margin: 0; padding: 0 14px; border: 1px solid var(--k-red-line); border-radius: 999px; background: var(--k-paper); color: var(--k-red-deep); font-size: 13px; line-height: 30px; }
.cs-filter { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; padding: 10px 12px; border-radius: 12px; background: var(--k-paper); font-size: 14px; }
.cs-filter__k { color: var(--k-ink2); }
.cs-filter__v { display: flex; align-items: center; gap: 4px; color: var(--k-ink); font-weight: 500; }
.cs-tiles { display: flex; flex-wrap: wrap; gap: 6px; }
.cs-tile { flex: 1 0 22%; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 0; border: 1px solid transparent; border-radius: 10px; background: var(--k-paper); }
.cs-tile.on { border-color: var(--k-red-line); }
.cs-tile__n { font-size: 20px; font-weight: 700; line-height: 1.2; color: var(--k-ink); }
.cs-tile__k { font-size: 12px; color: var(--k-ink2); }
.cs-tile--pending .cs-tile__n { color: var(--k-ochre-deep); }
.cs-tile--alert .cs-tile__n { color: var(--k-alert); }
.cs-tile--approved .cs-tile__n { color: var(--k-green); }
.cs-rule__line { display: block; }
.cs-rule { display: block; margin: 8px 2px 10px; font-size: 12px; line-height: 1.6; color: var(--k-muted); }
.cs-chosen { display: flex; justify-content: space-between; margin: 0 2px 8px; font-size: 13px; color: var(--k-ink2); }
.cs-chosen__x { color: var(--k-red-deep); }
.cs-card { margin-bottom: 8px; padding: 12px; border-radius: 12px; background: var(--k-paper); }
.cs-card__head { display: flex; align-items: center; gap: 6px; }
.cs-card__name { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; color: var(--k-ink); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cs-card__idle { display: block; margin-top: 6px; font-size: 13px; color: var(--k-ink2); }
.cs-card__idle.warn { color: var(--k-alert); }
.cs-card__foot { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-top: 8px; font-size: 12px; color: var(--k-muted); }
.cs-pay { padding: 1px 6px; border-radius: 4px; background: var(--k-page); color: var(--k-ink2); }
.cs-pay--warning { background: var(--k-ochre-soft); color: var(--k-ochre-deep); }
.cs-pay--lost, .cs-pay--silent { background: var(--k-alert-soft); color: var(--k-alert); }
.cs-chip { flex-shrink: 0; height: 20px; padding: 0 7px; border-radius: 5px; font-size: 11px; font-weight: 500; line-height: 20px; background: var(--k-page); color: var(--k-ink2); }
.cs-chip--pending { background: var(--k-ochre-soft); color: var(--k-ochre-deep); }
.cs-chip--approved { background: var(--k-green-soft); color: var(--k-green); }
.cs-chip--alert { background: var(--k-alert-soft); color: var(--k-alert); }
.cs-foot { display: block; margin-top: 12px; font-size: 12px; color: var(--k-muted); text-align: center; }
</style>
