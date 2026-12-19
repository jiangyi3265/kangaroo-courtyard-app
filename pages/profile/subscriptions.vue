<template>
  <view class="k-page subscriptions" :class="[$userSurface, $staffSurface]">
    <k-topbar title="微信提醒" back />
    <view class="k-body">
      <view v-if="!account" class="empty">
        <text>登录后设置自己的提醒</text>
        <k-button @click="goLogin">去登录</k-button>
      </view>
      <view v-else-if="loading && !rows.length" class="empty">正在读取微信提醒…</view>
      <template v-else>
        <view v-if="rows.length" class="summary">
          <view class="headline">
            <k-icon name="bell" :size="21" color="red" />
            <text>一次订阅多项提醒</text>
          </view>
          <text class="guide">想免去反复确认，可在微信弹窗勾选「总是保持以上选择」，再点「允许」。每次允许，每个模板可多收 1 条。</text>
          <view class="toggle">
            <text>自动补充次数</text>
            <switch :checked="pref.enabled" color="#956238" :disabled="busy" @change="toggle" />
          </view>
          <text class="note">{{ refillHint }}</text>
          <text v-if="extra.length" class="note">客服接待和每段咨询单独计次。共用同一个微信模板时，需要分次确认。</text>
          <view class="primary">
            <k-button v-if="retry" block :disabled="busy" @click="saveAgain">重试保存授权</k-button>
            <k-button v-else block :disabled="busy || !available" @click="subscribe">{{ buttonText }}</k-button>
          </view>
          <text v-if="pending > 0 && !retry" class="note center">{{ batchHint }}</text>
          <text v-else-if="!retry && !busy" class="note center">{{ available ? '本轮已结束，实际可收次数见下方。' : hasClosed ? '已关闭的提醒可在下方单独重新订阅。' : '提醒次数已满，使用后可再补充。' }}</text>
        </view>
        <view v-else-if="!error" class="empty">微信提醒暂未开放，站内消息照常接收。</view>
        <text v-if="error" class="problem">{{ error }}</text>
        <k-button v-if="error && !retry" :disabled="busy" type="secondary" block @click="reload">重新读取</k-button>
        <text v-else-if="notice && !error" class="notice">{{ notice }}</text>
        <view v-if="rows.length" class="list-title">
          <text>提醒范围与剩余次数</text>
          <button class="link" @click="openSettings">微信设置</button>
        </view>
        <view class="list">
          <view v-for="item in rows" :key="item.key" class="item">
            <view class="main">
              <text class="name">{{ item.name }}</text>
              <text class="note">{{ item.detail }}</text>
            </view>
            <button v-if="item.closed" class="link" :disabled="busy || retry" @click="resume(item)">重新订阅</button>
            <button v-else-if="item.quota || item.auto" class="link stop" :disabled="busy || retry" @click="stop(item)">关闭</button>
          </view>
        </view>
        <text v-if="rows.length" class="note footer">共用模板的业务共用剩余次数。客服回复每段咨询最多 1 条，其他每组最多 5 条。实际送达以微信为准，站内消息不受影响。</text>
      </template>
    </view>
  </view>
</template>

<script setup>
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { apiSubscribeRevoke } from '@/common/api.js'
import { get, post } from '@/common/request.js'
import { experience, ensureSession } from '@/common/experience.js'
import { allowsRefill, createSubscriptionController } from '@/common/subscription-core.js'
import { subscriptionState as state, subscriptionScope, visitSubscriptions as controller,
  currentReplyTarget, refill, refillState as pref } from '@/common/visit-subscriptions.js'

const account = computed(() => experience.account)
const extra = shallowRef([])
const reading = ref(false), stopping = ref(false), issue = ref(''), last = ref('')
let owner, generation = 0, alive = true
const loading = computed(() => reading.value || state.value.loading || extra.value.some(item => item.loading))
const busy = computed(() => loading.value || stopping.value || state.value.busy || extra.value.some(item => item.busy))
const retry = computed(() => state.value.retry || extra.value.some(item => item.retry))
const error = computed(() => issue.value || state.value.error || extra.value.find(item => item.error)?.error)
const notice = computed(() => last.value === 'normal' ? state.value.notice : extra.value.find(item => item.key === last.value)?.notice)
const refillHint = computed(() => pref.value.enabled
  ? '微信记住允许后，点菜单或处理咨询时可补充次数。客服新咨询和回复在对应会话中单独补充。退出后不会补充。'
  : '已暂停本机自动补充，剩余次数仍可使用。')
const rows = computed(() => {
  const all = state.value.groups.map(g => ({ key: g.templateId, id: g.templateId, name: g.labels.join('、'), quota: g.quota, bizKey: g.keys[0] }))
  for (const item of extra.value) {
    const group = item.groups?.[0]
    if (group) all.push({ key: item.key, id: group.templateId, name: item.name, quota: group.quota, purpose: item.key })
  }
  return all.map(item => {
    const p = pref.value
    const auto = allowsRefill(p, item.id, item.purpose, true)
    const selected = p.selected.includes(item.id) || p.selected.includes(item.key + '/' + item.id)
    const detail = '剩余 ' + item.quota + ' 条' + (auto ? ' · 可自动补充' : p.paused.includes(item.key) ? ' · 已暂停补充'
      : selected && p.enabled ? ' · 未确认微信已记住允许' : '')
    return { ...item, auto, detail, closed: !!p.closed?.includes(item.key) }
  })
})
const general = computed(() => state.value.groups.filter(g => g.quota < 5 && !pref.value.closed?.includes(g.templateId)))
const special = computed(() => extra.value.filter(item => item.groups?.length && item.groups[0].quota < item.limit && !pref.value.closed?.includes(item.key)))
const available = computed(() => general.value.length + special.value.length)
const waiting = computed(() => special.value.filter(item => !item.done))
const pending = computed(() => state.value.remaining + waiting.value.length)
const hasClosed = computed(() => rows.value.some(item => item.closed))
const buttonText = computed(() => {
  if (busy.value) return '正在处理…'
  if (!available.value) return hasClosed.value ? '暂无可补充的提醒' : '提醒次数已满'
  if (!pending.value) return '再补充一次'
  if (!state.value.remaining && waiting.value.length) return '订阅' + waiting.value[0].name
  if (pending.value < available.value || last.value) return '继续订阅'
  return '订阅全部提醒'
})
const batchHint = computed(() => {
  const total = state.value.remaining
  if (!total) return '下一项为' + waiting.value[0]?.name
  if (state.value.separate) return '微信跳过了部分提醒，再点一次可单独确认'
  if (total <= 3 && !waiting.value.length) return '本次可一起确认 ' + total + ' 组提醒'
  return '还需确认 ' + pending.value + ' 组，微信一次最多确认 3 个不同模板'
})

// 各用途的票据彼此隔离。同一微信模板被个人消息、客服接待和会话共用时，一张回执只能交给其中一处。
function addExtra(key, name, url, limit, seq) {
  const item = { key, name, url, limit, done: false }
  const valid = () => alive && generation === seq && owner === subscriptionScope()
  const session = createSubscriptionController({
    identity: subscriptionScope,
    prepare: async () => {
      const { data } = await post(url + '/prepare', {})
      if (data.firstMessage) return { enabled: false, rows: [] }
      item.limit = Number(data.limit) > 0 ? Number(data.limit) : limit
      return data
    },
    accept: async data => (await post(url + '/accept', data)).data,
    request: options => uni.requestSubscribeMessage(options),
    answered(ids, results) {
      if (!valid()) return
      item.done = true
      refill.record(ids, results, key, true)
    },
    changed(next) {
      if (!valid()) return
      Object.assign(item, next)
      if (next.error && !next.ticket && !next.retry) item.groups = []
      extra.value = [...extra.value]
    }
  })
  item.session = session
  extra.value = [...extra.value, item]
  return session.refresh()
}
function reset() {
  generation++
  for (const item of extra.value) item.session.dispose()
  extra.value = []
  last.value = issue.value = ''
  reading.value = stopping.value = false
}
async function reload() {
  if (!alive || !account.value || reading.value || stopping.value || retry.value || state.value.busy || extra.value.some(item => item.busy)) return
  const next = subscriptionScope()
  if (!next) return
  if (owner !== next) { reset(); owner = next; controller.beginRound() }
  reading.value = true
  issue.value = ''
  const seq = generation
  const valid = () => alive && generation === seq && owner === subscriptionScope()
  const tasks = [controller.warm(true)]
  const target = currentReplyTarget()
  let allowed = false
  try {
    const { data } = await get('/app/care/access')
    allowed = data?.general === true || data?.booking === true
  } catch {
    if (valid()) issue.value = '客服提醒暂时无法核对，其他提醒仍可订阅。'
  }
  if (!valid()) return
  // 刷新时重新核验接待资格和会话，过期的凭据不再出现在下一次点击的候选项里。
  extra.value = extra.value.filter(item => {
    const keep = item.key === 'care' ? allowed : !!target && item.key === 'reply:' + target
    if (!keep) item.session.dispose()
    return keep
  })
  for (const item of extra.value) tasks.push(item.session.refresh())
  if (allowed && !extra.value.some(item => item.key === 'care'))
    tasks.push(addExtra('care', '客服新咨询', '/app/care/reminders', 5, seq))
  if (target && !extra.value.some(item => item.key === 'reply:' + target))
    tasks.push(addExtra('reply:' + target, target === 'general' ? '普通咨询回复' : '最近的订房回复', '/app/care/reply-reminders/' + target, 1, seq))
  await Promise.all(tasks)
  if (valid()) reading.value = false
}
function resume(row) {
  if (busy.value || retry.value || owner !== subscriptionScope() || !refill.isClosed(row.key)) return
  const item = extra.value.find(entry => entry.key === row.key)
  last.value = item ? item.key : 'normal'
  if (item) item.session.ask([item.groups[0].templateId])
  else if (row.bizKey) controller.ask(true, row.bizKey)
}
function subscribe() {
  if (busy.value || retry.value || !available.value || owner !== subscriptionScope()) return
  if (!pending.value) {
    controller.beginRound()
    for (const item of extra.value) item.done = false
    extra.value = [...extra.value]
  }
  if (state.value.remaining) {
    last.value = 'normal'
    controller.ask(true)
  } else {
    const item = waiting.value[0]
    if (!item) return
    last.value = item.key
    item.session.ask([item.groups[0].templateId])
  }
}
function saveAgain() {
  if (state.value.retry) return controller.retrySave()
  extra.value.find(item => item.retry)?.session.retrySave()
}
function toggle(e) { refill.toggle(e.detail.value) }
function openSettings() {
  // #ifdef MP-WEIXIN
  wx.openSetting({ withSubscriptions: true, complete: () => refill.refresh() })
  // #endif
}
function stop(item) {
  const scope = owner
  uni.showModal({
    title: '关闭这组提醒？', content: '将清空「' + item.name + '」剩余次数，并停止自动补充。站内消息照常接收。',
    confirmText: '关闭提醒',
    success: async result => {
      if (!result.confirm || busy.value || retry.value || !alive || owner !== scope || scope !== subscriptionScope()) return
      stopping.value = true
      try {
        const other = extra.value.find(r => r.key === item.key)
        if (other) await post(other.url + '/stop', {})
        else await apiSubscribeRevoke(item.bizKey)
        if (!alive || owner !== scope || scope !== subscriptionScope()) return
        refill.pause(item.key)
        last.value = ''
        if (other) { other.done = true; await other.session.refresh() }
        else await controller.warm(true)
      } catch { if (owner === scope) issue.value = '未能关闭提醒，请重试。' }
      finally { if (owner === scope) stopping.value = false }
    }
  })
}
const goLogin = () => uni.navigateTo({ url: '/pages/auth/login' })
watch(subscriptionScope, () => { reset(); owner = ''; reload() })
onShow(async () => { await ensureSession(); await reload() })
onBeforeUnmount(() => { alive = false; reset() })
</script>

<style scoped>
.subscriptions{background:var(--k-page);color:var(--k-ink)}
.k-body{padding:12px 15px 40px}
.summary,.list,.empty{border-radius:16px;background:var(--k-paper);padding:0 16px}
.summary,.empty{padding:18px 16px}
.headline,.toggle,.item,.list-title{display:flex;align-items:center;gap:8px}
.headline{font-size:17px;font-weight:600}
.guide,.note,.problem,.notice{display:block;line-height:1.65}
.guide{font-size:14px;margin-top:10px;color:var(--k-ink2)}
.toggle{margin-top:14px;padding-top:12px;border-top:1px solid var(--k-line2);font-size:15px;justify-content:space-between}
.toggle switch{transform:scale(.85);transform-origin:right center}
.note{margin-top:5px;font-size:12px;color:var(--k-muted)}
.primary{margin-top:16px}
.center{text-align:center}
.list-title{margin:14px 2px 4px;font-size:15px;font-weight:600}
.link{padding:4px;margin:0 0 0 auto;border:0;background:transparent;color:var(--k-red-deep);font-size:13px;line-height:28px}
.link::after{border:0}
.item{padding:12px 0}
.item+.item{border-top:1px solid var(--k-line2)}
.main{flex:1;min-width:0}
.name{font-size:14px;line-height:1.55;overflow-wrap:anywhere}
.stop{color:var(--k-muted)}
.footer,.problem,.notice{margin:12px 2px}
.problem,.notice{font-size:13px;color:var(--k-alert)}
.notice{color:var(--k-green)}
.empty{display:flex;align-items:center;gap:12px;flex-direction:column;text-align:center;font-size:14px}
</style>
