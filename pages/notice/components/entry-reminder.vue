<template>
  <view v-if="open" class="entry-mask" @touchmove.stop.prevent="noop">
    <view class="entry-dialog">
      <view class="entry-bell"><k-icon name="bell" :size="26" color="red" /></view>
      <text class="entry-title">有新进展，微信提醒你</text>
      <text class="entry-copy">{{ guest ? '登录后可订阅报名、面试、活动和订单提醒。' : '订阅' + labels + '提醒。离开小程序后，也能在微信「服务通知」里查看。' }}</text>
      <text v-if="!guest" class="entry-help">每个模板可提醒 1 次。选中「总是保持以上选择」，下次使用时可自动补充。</text>
      <view class="entry-actions">
        <button class="entry-skip" hover-class="k-press" :disabled="waiting" @click="close">暂不订阅</button>
        <button class="entry-primary" hover-class="k-press" :disabled="waiting" @click="subscribe">{{ waiting ? '正在处理…' : guest ? '登录后订阅' : '微信提醒我' }}</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { experience } from '@/common/experience.js'
import { subscriptionState as state, subscriptionScope, visitSubscriptions as controller, refillState as pref } from '@/common/visit-subscriptions.js'

const topics = [['apply_progress', '报名和面试'], ['activity', '活动'], ['order', '订单']]
const open = ref(false), waiting = ref(false)
const guest = computed(() => !experience.account?.id)
const labels = ref('')
let version = 0, shownScope = '', shownIds = []
const noop = () => {}
const close = () => { open.value = false }
const tell = title => uni.showToast({ title, icon: 'none' })
const settings = ref(null)
const options = computed(() => {
  const p = pref.value, st = state.value
  if (!settings.value || !p.enabled || !st.enabled || st.loading || st.busy || st.retry || !st.ticket) return []
  const rows = []
  for (const [key, name] of topics) {
    const item = st.groups.find(g => g.keys.includes(key))
    if (!item || item.quota !== 0) continue
    const id = item.templateId
    if (p.closed?.includes(id) || p.paused.includes(id) || ['reject', 'ban'].includes(settings.value[id])) continue
    rows.push({ id, name })
  }
  return rows
})

function show(rows) {
  const key = 'kangaroo:entry-reminder:' + (experience.account?.id || 'guest')
  const today = new Date().toDateString()
  try {
    if (uni.getStorageSync(key) === today) return
    uni.setStorageSync(key, today)
  } catch { return }
  shownScope = subscriptionScope()
  shownIds = [...new Set(rows.map(row => row.id))]
  labels.value = rows.map(row => row.name).join('、')
  open.value = true
}

// 先核对微信设置及当前账号的真实可用模板。仅显示引导，不在启动回调内申请订阅。
watch(subscriptionScope, scope => {
  const rev = ++version
  close()
  settings.value = null
  waiting.value = false
  if (experience.account?.preview || experience.mode === 'staff') return
  if (guest.value) return show([])
  if (!scope) return
  controller.warm()
  wx.getSetting({
    withSubscriptions: true,
    success(res) {
      if (version !== rev || scope !== subscriptionScope() || res.subscriptionsSetting?.mainSwitch === false) return
      settings.value = res.subscriptionsSetting?.itemSettings || {}
    }
  })
}, { immediate: true })
watch(options, rows => {
  if (waiting.value || guest.value) return
  if (!rows.length) close()
  else if (!open.value) show(rows)
}, { immediate: true })
onBeforeUnmount(() => { version++ })

function subscribe() {
  if (!open.value || waiting.value || subscriptionScope() !== shownScope) return
  if (guest.value) {
    close()
    uni.navigateTo({ url: '/pages/auth/login', fail: () => tell('登录页打开失败，请稍后重试') })
    return
  }
  const ids = [...new Set(options.value.map(row => row.id))]
  if (!ids.length || ids.join() !== shownIds.join()) {
    close()
    return tell('提醒已更新，可在「消息」中查看')
  }
  waiting.value = true
  if (!controller.askEntry(ids, shownScope)) {
    waiting.value = false
    close()
    tell('提醒设置已更新，请到「消息」中重新订阅')
  }
}
watch(() => state.value.busy, (busy, wasBusy) => {
  if (!waiting.value || busy || !wasBusy || shownScope !== subscriptionScope()) return
  waiting.value = false
  close()
  const st = state.value
  if (st.retry) return tell('授权待保存，请在「消息 → 微信提醒」重试')
  tell(st.error || st.notice || '可在「消息」中查看提醒设置')
}, { flush: 'sync' })
</script>

<style scoped>
.entry-mask{position:fixed;inset:0;z-index:1200;display:flex;align-items:flex-end;justify-content:center;background:rgba(45,32,19,.4)}
.entry-dialog{box-sizing:border-box;width:100%;max-width:540px;padding:22px 22px calc(18px + env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;background:linear-gradient(180deg,#fff4e4 0,#fff 44%);border-radius:24px 24px 0 0;color:var(--k-ink)}
.entry-bell{width:52px;height:52px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#f7e4cb}
.entry-title{margin:14px 0 8px;font-weight:600;font-size:19px;text-align:center}
.entry-copy,.entry-help{font-size:14px;line-height:1.65;text-align:center;color:var(--k-ink2)}
.entry-help{margin-top:8px;font-size:12px;color:var(--k-muted)}
.entry-actions{display:flex;gap:12px;width:100%;margin-top:20px}
.entry-primary,.entry-skip{flex:1;min-width:0;padding:0;border:0;font-size:15px;line-height:44px;border-radius:22px}
.entry-primary{background:var(--k-grad-brown);font-weight:600;color:white}
.entry-skip{background:#f5eee6;color:#71513a}
.entry-primary::after,.entry-skip::after{border:0}
</style>
