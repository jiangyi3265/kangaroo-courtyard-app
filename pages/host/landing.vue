<template>
  <!-- 12-05 主人：换工主理人可以在员工端创办活动，也可以收到我们的活动落地申请（他拿走 80%）。
       总部发来活动方案 → 主理人「我来接」→ 在员工端发起活动后回来「关联活动」→ 活动结束那个月，实收报名费的八成进工资单。
       12-06 主人补：「这个是扣除成本后净利的 80%」——成本由总部在后台填，没填之前这一场写「待总部填成本」、先不进工资单 -->
  <view class="k-page staff-surface hl">
    <k-topbar title="配合总部落地活动" back />
    <view class="h-tabs">
      <view v-for="t in TABS" :key="t.key" class="h-tab" :class="{ on: tab === t.key }" @click="pickTab(t.key)">{{ t.label }}</view>
    </view>
    <view class="k-body h-body">
      <view class="h-tip"><k-icon name="info" :size="14" color="ochre" /><text>本次收益为扣除成本后净利润的 80%。总部发布方案后，你可以查看要求、私信对接人并接单；活动结束后，总部录入成本，分成计入当月工资单。</text></view>
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <view v-else-if="loaded && !rows.length && !regional.length" class="h-state">{{ tab === 'open' ? '现在没有待接的活动落地申请' : '还没有活动落地申请' }}</view>
      <template v-if="!error">
      <view v-for="r in regional" :key="r.rplanId" class="h-card t-M-host-landing-L16" @click="openRegional(r)"><text class="h-card__title">{{ r.title }}</text><text class="h-meta">区域协作活动 · {{ r.statusLabel }} · 查看安排</text></view>
      <view v-for="r in rows" :key="r.landingId" class="h-card">
        <view class="h-card__head" @click="toggle(r.landingId)">
          <text class="h-card__title">{{ r.title || '活动' }}</text>
          <text class="h-chip" :class="'h-chip--' + landingTone(r)">{{ r.statusLabel || r.status }}</text>
          <k-icon :name="open[r.landingId] ? 'chevron-up' : 'chevron-down'" :size="14" color="muted" />
        </view>
        <text class="h-meta">{{ r.city }}<text v-if="r.suggestedDate"> · 建议 {{ r.suggestedDate }} 办</text><text v-if="r.targeted"> · 指定给你</text> · 净利分成 {{ rateText(r.shareRate) }}</text>
        <view v-if="open[r.landingId]" class="hl-plan">
          <text class="hl-plan__k">活动方案</text>
          <button v-if="r.contactUserId" class="h-btn t-M-host-landing-L26" @click="contact(r)">私信活动对接人</button>
          <text class="hl-plan__v">{{ r.plan || '没写方案，接了以后问大区经理' }}</text>
        </view>
        <view v-if="r.activityId" class="h-row">
          <text class="h-row__k">关联活动</text>
          <text class="h-row__v">{{ r.activityTitle || ('活动 #' + r.activityId) }}<text v-if="activityStateText(r.activityStatus)" class="hl-muted">（{{ activityStateText(r.activityStatus) }}）</text></text>
        </view>
        <view v-if="r.revenueFen != null && r.activityId" class="h-row">
          <text class="h-row__k">实收</text>
          <text class="h-row__v">{{ money(r.revenueFen) }}</text>
        </view>
        <view v-if="r.revenueFen != null && r.activityId" class="h-row">
          <text class="h-row__k">成本 / 净利</text>
          <!-- 第五批上线前已确认工资单的：按当时的规则结算过，不算待填成本 -->
          <text v-if="r.legacySettled" class="h-row__v">按旧规则已结算</text>
          <text v-else-if="r.costFen != null" class="h-row__v">{{ money(r.costFen) }} / {{ money(r.netFen) }}</text>
          <text v-else-if="r.pendingCost" class="h-row__v warn">待总部填成本，填好后算分成</text>
          <text v-else class="h-row__v">活动结束后总部填成本</text>
        </view>
        <view v-if="r.revenueFen != null && r.activityId && !r.legacySettled && r.costFen != null && r.shareFen != null" class="h-row">
          <text class="h-row__k">你的分成</text>
          <text class="h-row__v good">{{ money(r.shareFen) }}</text>
        </view>
        <view v-if="r.mine && r.status === 'accepted' && !r.activityId" class="hl-todo">已接下，下一步：去发起活动，再回来关联</view>
        <view class="h-acts">
          <button v-if="r.canAccept" class="h-btn h-btn--main" :disabled="busy" @click="accept(r)">我来接</button>
          <button v-if="r.canAccept || (r.mine && r.status === 'accepted')" class="h-btn" :disabled="busy" @click="decline(r)">不接了</button>
          <button v-if="r.mine && r.status === 'accepted' && !r.activityId" class="h-btn" @click="createActivity">去发起活动</button>
          <button v-if="r.mine && r.status === 'accepted'" class="h-btn" :class="{ 'h-btn--main': !r.activityId }" :disabled="busy" @click="link(r)">{{ r.activityId ? '换一场关联' : '关联活动' }}</button>
        </view>
      </view>
      </template>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { confirm, prompt, sheet } from '@/common/ui.js'
import { apiRplan, apiLanding, apiAcceptLanding, apiDeclineLanding, apiLinkLanding, money, landingTone, denyText, activityStateText, askTrain } from './api.js'

const TABS = [{ key: 'open', label: '待办' }, { key: 'all', label: '全部' }]
// 和员工工作台「创办活动」同一个入口（pages/staff/request-view.js 的 ACTIVITY_CREATE_PAGE）；跨分包不能 import，这里写一份
const ACTIVITY_CREATE = '/pages/staff/activities?s=2&create=1'

const d = ref({})
const regional=ref([])
const openRegional=r=>uni.navigateTo({url:'/pages/host/rplan?mine=1&id='+r.rplanId})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const tab = ref('open')
const open = ref({})
const busy = ref(false)
let seq = 0

const rows = computed(() => (Array.isArray(d.value.rows) ? d.value.rows : []))
const activities = computed(() => (Array.isArray(d.value.activities) ? d.value.activities : []))
// shareRate 服务端给的是百分数（80）；万分比（8000）也认；总部可以设 0（不分成），不能当成没给
function rateText(v) {
  if (v == null || v === '') return '—'
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) return '—'
  const p = n > 100 ? n / 100 : n
  if (p === 0) return '不分成'
  if (p === 100) return '全部'
  return (p % 10 === 0 ? p / 10 + ' 成' : p + '%')
}

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const [r,plans]=await Promise.all([apiLanding(tab.value),apiRplan('mine')])
    if (my !== seq) return
    regional.value=(plans?.rows || []).filter(x=>tab.value==='all' || ['open','accepted'].includes(x.status))
    d.value = r || {}
    loaded.value = true
  } catch (e) {
    if (my !== seq) return
    error.value = denyText(e, '读取失败，请重试')
    if (e && e.code === 403) { d.value = {}; loaded.value = false } // 身份变了：旧卡片和按钮不能留着
  } finally {
    if (my === seq) loading.value = false
  }
}
function pickTab(key) {
  if (key === tab.value) return
  tab.value = key
  load()
}
const contact = r => uni.navigateTo({url:'/pages/community/chat?userId='+encodeURIComponent(r.contactUserId)})
const toggle = (id) => { open.value = { ...open.value, [id]: !open.value[id] } }

async function run(fn, okText) {
  if (busy.value) return
  busy.value = true
  try {
    await fn()
    await load()
    if (okText) uni.showToast({ title: okText, icon: 'none' })
  } catch (e) {
    if (askTrain(e)) return // 没过新兵向导 / 回炉中：问一句，去向导
    uni.showToast({ title: (e && e.message) || '操作失败，请重试', icon: 'none' })
    if (e && e.code === 409) load()
  } finally {
    busy.value = false
  }
}
async function accept(r) {
  if (!(await confirm('接下这个活动？', '接了以后请在建议日期前后办起来；办完总部填好成本，净利的分成进你当月工资单。'))) return
  run(() => apiAcceptLanding(r.landingId), '已接下')
}
async function decline(r) {
  // 已接下的退回：关联的活动会解除；公开的单重新给本城其他人接，指定给你的单退回总部
  if (r.mine && r.status === 'accepted' && !(await confirm('不接这单了？', `${r.activityId ? '已关联的活动会解除关联，' : ''}${r.targeted ? '这单会退回总部。' : '这单会重新开放给本城其他主理人。'}`))) return
  const reason = await prompt('不接的原因', { placeholder: '比如：那几天没有合适的场地' })
  if (reason === null) return
  if (!reason) return uni.showToast({ title: '请写一下原因', icon: 'none' })
  run(() => apiDeclineLanding(r.landingId, reason.slice(0, 200)), '已退回')
}
async function link(r) {
  const list = activities.value
  if (!list.length) {
    if (await confirm('还没有可以关联的活动', '只能关联你发起的、还没结束的活动。现在去发起一个？')) createActivity()
    return
  }
  const i = await sheet(list.map(a => `${a.title || '活动'}${a.startTime ? ' · ' + String(a.startTime).slice(5, 16) : ''}`))
  if (i < 0 || !list[i]) return
  run(() => apiLinkLanding(r.landingId, list[i].activityId), r.activityId ? '已换成这场' : '已关联')
}
const createActivity = () => uni.navigateTo({ url: ACTIVITY_CREATE })

onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hl-plan { margin-top: 8px; padding: 10px; border-radius: 10px; background: var(--k-page); }
.hl-plan__k { display: block; font-size: 12px; color: var(--k-muted); }
.hl-plan__v { display: block; margin-top: 4px; font-size: 13px; line-height: 1.7; color: var(--k-ink); white-space: pre-wrap; }
.hl-muted { color: var(--k-muted); }
.hl-todo { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-ochre-soft); font-size: 12px; color: var(--k-ochre-deep); }
</style>
