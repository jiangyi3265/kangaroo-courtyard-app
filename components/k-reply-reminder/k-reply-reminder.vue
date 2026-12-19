<template>
  <view v-if="!silent && (compact || available)" class="reply-reminder" :class="{ compact }">
    <view class="reminder-main">
      <template v-if="compact">
        <slot />
        <button class="reminder-toggle" :class="{ alone: !available, warn: available && (problem || issueNote) }" :aria-expanded="expanded" hover-class="k-press" @click="expanded=!expanded">
          <text>{{ toggleLabel }}</text>
          <text v-if="available && state.groups?.length" class="quota">剩{{ quota }}次</text>
          <k-icon :name="expanded ? 'chevron-up' : 'chevron-down'" :size="13" color="muted" />
        </button>
        <button v-if="available && showSettings" class="reminder-settings" aria-label="查看微信订阅设置" hover-class="k-press" @click="openSettings">设置</button>
      </template>
      <template v-else>
        <k-icon name="bell" :size="17" color="red" />
        <view class="reminder-copy">
          <text class="reminder-title">{{ subscribed ? '未读回复提醒' : '客服回复时微信提醒我' }}<text v-if="state.groups?.length" class="quota"> · 剩 {{ quota }} 次</text></text>
          <text class="reminder-note" :class="{ issue: problem }">{{ hint }}</text>
          <button v-if="showSettings" class="reminder-settings" hover-class="k-press" @click="openSettings">查看微信订阅设置</button>
        </view>
      </template>
      <button v-if="available" class="reminder-action" :class="{ muted: subscribed && !state.retry }" hover-class="k-press"
        :disabled="busy" @click="act">{{ label }}</button>
    </view>
    <view v-if="compact && expanded" class="reminder-info">
      <text class="reminder-note">{{ channelNote }}</text>
      <text v-if="available" class="reminder-note" :class="{ issue: problem }">{{ hint }}</text>
    </view>
    <text v-if="available && issueNote && (!compact || expanded)" class="reminder-note issue">{{ issueNote }}</text>
  </view>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { experience, getSessionRevision } from '@/common/experience.js'
import { post } from '@/common/request.js'
import { allowsRefill, createSubscriptionController } from '@/common/subscription-core.js'
import { refill, refillState, noteReplyTarget } from '@/common/visit-subscriptions.js'

const props = defineProps({ active: Boolean, target: String, silent: Boolean, compact: Boolean, channelNote: String, lastId: [Number,String] })
const expanded = ref(false)
const available = computed(() => !!(props.active && props.target))
const state = shallowRef({})
const stopping = ref(false), error = ref(''), declined = ref(false)
const phase = ref(''), settingsHelp = ref(false)
const lastIssue = ref('')
const quota = computed(() => Number(state.value.groups?.[0]?.quota) || 0)
const limit = ref(1)
const full = computed(() => quota.value >= limit.value)
const subscribed = computed(() => quota.value > 0)
const busy = computed(() => !!(stopping.value || state.value.loading || state.value.busy))
const problem = computed(() => error.value || state.value.error)
const purpose = () => 'reply:' + props.target
const first = ref(false), queued = ref(false)
const beforeFirst = computed(() => first.value && !Number(props.lastId))
const canRefill = computed(() => !declined.value && !settingsHelp.value && !problem.value && !lastIssue.value.includes('微信未允许') &&
  allowsRefill(refillState.value, state.value.groups?.[0]?.templateId, purpose(), true))
const invite = computed(() => !subscribed.value && !queued.value && !problem.value && !lastIssue.value &&
  !!state.value.ticket && refillState.value.canPrompt && refill.firstChat?.(state.value.groups?.[0]?.templateId, 'guest'))
const showSettings = computed(() => !busy.value && !subscribed.value && (settingsHelp.value || declined.value ||
  refillState.value.remembered[state.value.groups?.[0]?.templateId] === 'reject' || lastIssue.value.includes('微信未允许')))
const issueNote = computed(() => !subscribed.value && !problem.value ? lastIssue.value : '')
// 普通咨询常驻一行，异常状态、重试和设置入口直接可见，详细原因点开看。
const toggleLabel = computed(() => {
  if (!available.value) return '客服渠道说明'
  if (state.value.retry) return '未保存'
  if (problem.value || issueNote.value) return '提醒异常'
  if (invite.value) return '发送时询问'
  if (queued.value) return '待发送'
  if (showSettings.value) return '未订阅'
  if (!busy.value && !state.value.enabled) return '提醒暂停'
  if (!full.value && canRefill.value) return '发送时补'
  return '回复提醒'
})
const label = computed(() => {
  if (stopping.value) return '取消中'
  if (busy.value) return phase.value || '读取中'
  if (state.value.retry) return '重试保存'
  if (subscribed.value) return '取消提醒'
  if (invite.value) return '跳过提醒'
  if (beforeFirst.value && state.value.ticket) return queued.value || canRefill.value ? '取消补充' : '发送时订阅'
  return state.value.ticket ? '订阅 1 次' : '重新加载'
})
const hint = computed(() => {
  if (problem.value) return problem.value
  if (phase.value === '授权中') return '请在微信中点「允许」，勾选「总是保持以上选择」可免重复确认'
  if (phase.value === '待发送') return '消息发送成功后，才会保存本次咨询的授权'
  if (phase.value === '保存中') return '正在保存微信的授权结果'
  if (invite.value) return '发送时可选微信提醒，勾选「总是保持以上选择」可自动补充。不订阅也能发送。'
  if (subscribed.value) {
    if (!refillState.value.enabled) return '自动补充已关闭，剩余次数仍可用于本次未读回复'
    if (!canRefill.value) return '点微信「服务通知」回到这里。订阅时可勾选「总是保持以上选择」'
    return (full.value ? '次数已满' : '发送时自动补 1 次') + '，有未读回复时点微信「服务通知」回到这里'
  }
  if (beforeFirst.value && state.value.ticket) {
    if (canRefill.value) return '点「发送」自动为本次咨询补 1 次，点微信「服务通知」回到这里'
    return queued.value ? '发送时点「允许」，勾选「总是保持以上选择」可自动补充'
      : '可选「发送时订阅」，发送首条咨询时再向微信申请提醒'
  }
  if (declined.value) return '未订阅。请检查微信订阅设置，再点「订阅 1 次」并允许'
  if (!busy.value && !state.value.enabled) return '提醒暂不可用，回复仍在「消息」里'
  if (!state.value.enabled) return '正在读取本次咨询的提醒设置'
  if (!refillState.value.enabled) return '自动补充已关闭，可手动订阅本次咨询的未读回复'
  if (canRefill.value) return '当前没有提醒次数。点「发送」可为本次咨询自动补 1 次'
  return '先订阅并勾选「总是保持以上选择」，以后点「发送」可自动补 1 次'
})
const identity = () => experience.account?.id && props.target
  ? [experience.account.id, getSessionRevision(), props.target].join('/') : ''
let controller, owner = '', base = '', timer, authTimer, delivery
function dispose() {
  clearInterval(timer)
  clearTimeout(authTimer)
  first.value = queued.value = false
  limit.value = 1
  delivery = null
  expanded.value = false
  phase.value = ''
  settingsHelp.value = false
  controller?.dispose()
  controller = null
  owner = ''
  state.value = {}
  stopping.value = declined.value = false
  error.value = ''
  lastIssue.value = ''
}
function init() {
  owner = identity()
  base = '/app/care/reply-reminders/' + props.target
  const session = owner, url = base
  const current = createSubscriptionController({
    identity,
    prepare: async () => {
      const { data } = await post(url + '/prepare', {})
      if (controller === current && identity() === session) {
        lastIssue.value = data.lastIssue || ''
        limit.value = Math.max(1, Number(data.limit) || 1)
        first.value = data.firstMessage === true
        if (data.enabled && !first.value) noteReplyTarget(props.target)
      }
      return data
    },
    // 不复用历史票据，每次都以微信真实返回的结果为准。
    answered: (ids, results) => refill.record(ids, results, purpose(), true),
    accept: async body => {
      phase.value = '保存中'
      try {
        const { data } = await post(url + '/accept', body)
        if (controller === current && identity() === session) declined.value = data.accepted === 0
        return data
      } finally {
        if (controller === current) phase.value = ''
      }
    },
    changed: next => {
      if (controller === current && identity() === session) state.value = next
    },
    // 只在主动点击时申请。进入聊天、返回和定时刷新不会发起授权。
    request: options => {
      refill.firstChat?.(options.tmplIds[0], 'guest', true)
      const receipt = delivery
      phase.value = '授权中'
      settingsHelp.value = false
      let settled = false
      const finish = (res, reason, settings = false) => {
        if (settled || controller !== current || identity() !== session) return
        settled = true
        clearTimeout(authTimer)
        phase.value = ''
        settingsHelp.value = settings
        if (reason) return options.fail({ message: reason })
        if (!receipt) return options.success(res)
        phase.value = '待发送'
        receipt.then(sent => {
          if (controller !== current || identity() !== session) return
          phase.value = ''
          if (sent) return options.success(res)
          if (settings) refill.record(options.tmplIds, res, purpose())
          options.fail({ message: '消息未确认发送，本次未订阅，请重试' })
        })
      }
      authTimer = setTimeout(() => finish(null, '微信未返回授权结果，请重新订阅'), 45000)
      try {
        uni.requestSubscribeMessage({
          tmplIds: options.tmplIds,
          success: res => {
            const answer = res?.[options.tmplIds[0]]
            if (answer === 'filter' || answer === 'ban') return finish(null, '微信暂未开放此提醒', true)
            if (answer !== 'accept' && answer !== 'reject') return finish(null, '微信授权未完成，请重新订阅')
            finish(res, '', answer === 'reject')
          },
          fail: e => {
            const off = Number(e?.errCode) === 20004
            finish(null, off ? '请先在微信设置中开启订阅消息' : '微信授权未完成，可重新订阅', off)
          }
        })
      } catch { finish(null, '未能打开微信授权，请重新订阅') }
    }
  })
  controller = current
}
function refresh() {
  if (!props.active || !controller || busy.value || state.value.retry || identity() !== owner) return
  return controller.refresh()
}
watch(() => [props.active, props.target, experience.account?.id, props.lastId], (next, prev) => {
  if (prev && next[0] && prev[0] && identity() === owner && next[3] !== prev[3]) {
    if (first.value || subscribed.value || !controller?.fresh()) refresh()
    return
  }
  clearInterval(timer)
  if (identity() !== owner) dispose()
  if (!props.active || !identity()) return
  if (!controller) init()
  refill.refresh?.(true)
  refresh()
  timer = setInterval(() => { if (controller && (subscribed.value || !controller.fresh())) refresh() }, 12000)
}, { immediate: true })
onBeforeUnmount(dispose)
function topUp() {
  if (!props.active || !controller || busy.value || state.value.retry || identity() !== owner ||
      full.value || !state.value.ticket || !state.value.enabled) return
  const id = state.value.groups?.[0]?.templateId
  const manual = queued.value && beforeFirst.value
  if (!id || (!manual && (declined.value || settingsHelp.value || problem.value || lastIssue.value.includes('微信未允许') ||
      (!refill.can(id, purpose(), true) && !invite.value)))) return
  let sent
  // 微信只允许在点击时申请。新会话还不存在，等发送成功后再提交授权。
  if (beforeFirst.value) delivery = new Promise(resolve => { sent = resolve })
  try {
    if (controller.ask([id], manual ? '' : 'auto')) {
      queued.value = false
      return sent
    }
  } finally { delivery = null }
}
defineExpose({ topUp })
function openSettings() {
  if (!showSettings.value || !props.active || identity() !== owner) return
  // #ifdef MP-WEIXIN
  const current = controller
  wx.openSetting({ withSubscriptions: true, success: () => {
    if (controller !== current || identity() !== owner) return
    refill.refresh()
    settingsHelp.value = declined.value = false
    refresh()
  } })
  // #endif
}
function act() {
  if (!props.active || !controller || busy.value || identity() !== owner) return
  error.value = ''
  if (state.value.retry) return controller.retrySave()
  if (!subscribed.value) {
    if (!state.value.ticket || state.value.groups?.length !== 1) return refresh()
    if (invite.value) return refill.pause(purpose())
    if (beforeFirst.value) {
      if (queued.value || canRefill.value) {
        queued.value = false
        refill.pause(purpose())
      } else {
        queued.value = true
        if (props.compact) expanded.value = true
      }
      return
    }
    declined.value = false
    return controller.ask([state.value.groups[0].templateId])
  }
  const current = controller
  uni.showModal({ title: '取消这次微信提醒？', content: '客服回复仍会保留在小程序「消息」里。', confirmText: '取消提醒', cancelText: '保留',
    success: async result => {
      if (!result.confirm || !props.active || controller !== current || identity() !== owner || busy.value) return
      stopping.value = true
      try {
        await post(base + '/stop', {})
        if (current === controller && identity() === owner) {
          refill.pause(purpose())
          state.value = { ...state.value, groups: [] }
          declined.value = true
          await current.refresh()
        }
      } catch {
        if (current === controller) error.value = '取消失败，请稍后再试'
      } finally {
        if (current === controller) stopping.value = false
      }
    }
  })
}
</script>

<style scoped>
.reply-reminder { flex: none; background: #fff7e9; color: #59381f; padding: 9px 15px; }
.reminder-main { display: flex; align-items: center; gap: 9px; }
.reminder-copy { flex: 1; min-width: 0; }
.reminder-title, .reminder-note { display: block; line-height: 1.5; }
.reminder-title { font-size: 14px; font-weight: 600; }
.quota { color: #885320; font-size: 12px; font-weight: 500; white-space: nowrap; }
.reminder-note { font-size: 12px; color: #785a41; margin-top: 2px; }
.issue { color: #a23e25; }
.reminder-settings { margin: 3px 0 0; padding: 0; width: fit-content; text-align: left; font-size: 12px; line-height: 22px; color: #85542e; text-decoration: underline; background: transparent; }
.reminder-settings::after { border: none; }
.reminder-action { margin: 0; flex: none; padding: 0 13px; border-radius: 18px; background: #85542e; color: #fffaf1; font-size: 13px; line-height: 36px; font-weight: 600; }
.reminder-action::after { border: 0; }
.muted, .reminder-action[disabled] { background: #f3e6d4; color: #785334; }
@media (max-width: 350px) { .reply-reminder { padding: 9px 11px; } .reminder-main { gap: 6px; } }
.reply-reminder.compact { background: #fff; padding: 4px 14px; border-bottom: 1px solid #eee8df; }
.compact .reminder-main { gap: 6px; }
.reminder-toggle { display: flex; flex: 1; min-width: 0; align-items: center; justify-content: center; gap: 5px; min-height: 38px; padding: 0; margin: 0; background: transparent; color: #60452e; font-size: 13px; line-height: 18px; white-space: nowrap; }
.reminder-toggle::after { border: none; }
.reminder-toggle.alone { justify-content: flex-end; color: #756653; }
.reminder-toggle.warn { color: #a23e25; }
.compact .reminder-settings { flex: none; min-width: 36px; margin: 0; text-align: center; line-height: 38px; }
.compact .reminder-action { padding: 0 11px; white-space: nowrap; }
.compact .quota { color: #85694d; font-variant-numeric: tabular-nums; }
.reminder-info { margin-top: 5px; padding: 5px 0 2px; border-top: 1px solid #eee8df; }
.compact .reminder-note { overflow-wrap: anywhere; }
@media (max-width: 350px) {
  .reply-reminder.compact { padding: 4px 9px; }
  .compact .reminder-main { gap: 3px; }
  .reminder-toggle { gap: 3px; }
  .compact .reminder-action { padding: 0 8px; }
}
</style>
