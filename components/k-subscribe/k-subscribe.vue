<template>
  <view v-if="visible" class="subscribe-entry" :class="{ 'subscribe-compact': compact }"><button hover-class="k-press" @click="open"><k-icon name="bell" :size="16" color="red"/><text>{{ label }}</text><k-icon name="chevron-right" :size="12" color="muted"/></button></view>
</template>
<script setup>
import { computed } from 'vue'
import { experience } from '@/common/experience.js'
import { subscriptionState, visitSubscriptions } from '@/common/visit-subscriptions.js'
const props=defineProps({ compact:Boolean,focused:Boolean,workbench:Boolean,manage:Boolean,scenes:{type:String,default:''},label:{type:String,default:'订阅微信提醒'} })
const visible = computed(() => experience.mode !== 'staff' || (props.workbench && getCurrentPages().slice(-1)[0]?.route === 'pages/staff/index'))
const open = () => {
  // #ifdef MP-WEIXIN
  if (props.focused && props.scenes) {
    if (visitSubscriptions.ask(true, props.scenes)) return
    const state = subscriptionState.value
    if (state.busy || state.loading) return uni.showToast({title:'正在加载，请稍后再点',icon:'none'})
    const selected = state.groups.find(group => group.keys.includes(props.scenes))
    if (!state.retry && !state.error) return uni.showToast({
      title: selected?.quota >= 5 ? '已订满 5 次提醒' : '该提醒暂未开放，请留意「消息」', icon: 'none'
    })
  }
  // #endif
  uni.navigateTo({url:'/pages/profile/subscriptions'})
}
</script>
<style scoped>
.subscribe-entry{padding:8px 12px 0}.subscribe-entry button{display:flex;align-items:center;justify-content:center;gap:6px;min-height:36px;line-height:1.5;font-size:12px;color:var(--k-red-deep);background:var(--k-paper);border-radius:12px}.subscribe-entry button::after{border:0}
.subscribe-entry.subscribe-compact { padding:0; }
.subscribe-entry.subscribe-compact button { height:44px; margin:0; padding:0; font-size:13px; color:var(--k-ink); background:transparent; }
</style>
