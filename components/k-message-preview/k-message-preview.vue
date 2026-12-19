<template>
  <view class="msg-layer">
    <view class="msg-shade" @touchmove.stop.prevent @click="$emit('close')" />
    <view class="msg-sheet" role="dialog" :aria-label="message.title" @click.stop>
      <view class="msg-meta">
        <view class="msg-seal"><k-icon name="bell" :size="20" color="#925e34" /></view>
        <text class="msg-source">{{ message.source || '袋鼠通知' }}</text>
        <text v-if="message.time" class="msg-time">{{ message.time }}</text>
      </view>
      <scroll-view class="msg-scroll" scroll-y>
        <text class="msg-title" user-select>{{ message.title }}</text>
        <text v-if="message.content" class="msg-copy" user-select>{{ message.content }}</text>
      </scroll-view>
      <view class="msg-actions">
        <button class="msg-btn" :class="{ 'msg-btn--main': !canOpenDetail }" hover-class="k-press" @click="$emit('close')">{{ canOpenDetail ? '关闭' : '知道了' }}</button>
        <button v-if="canOpenDetail" class="msg-btn msg-btn--main" hover-class="k-press" @click="$emit('detail')">查看详情</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
import { recruitmentEnabled, recruitmentPage } from '@/common/features.js'
const props = defineProps({ message: { type: Object, required: true } })
const canOpenDetail = computed(() => !!props.message.route && (recruitmentEnabled.value || !recruitmentPage(props.message.route)))
defineEmits(['close', 'detail'])
</script>

<style scoped>
.msg-layer,.msg-shade{position:fixed;inset:0}
.msg-layer{z-index:12000;display:flex;align-items:flex-end;justify-content:center}
.msg-shade{background:rgba(40,31,22,.38)}
.msg-sheet{position:relative;box-sizing:border-box;width:100%;max-width:540px;background:linear-gradient(180deg,#fff5e6,#fff 112px);border-radius:24px 24px 0 0;padding:20px 22px calc(18px + env(safe-area-inset-bottom));animation:msg-enter .19s ease-out}
@keyframes msg-enter{from{opacity:.5;transform:translateY(18px)}to{opacity:1;transform:translateY(0)}}
.msg-meta,.msg-seal,.msg-actions{display:flex;align-items:center}
.msg-meta{gap:8px;margin-bottom:15px}
.msg-seal{justify-content:center;background:#f6e7d3;width:34px;height:34px;border-radius:50%;flex:none}
.msg-source{font-size:14px;color:#87582f;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.msg-time{margin-left:auto;color:#837363;font-size:12px;flex:none}
.msg-scroll{display:block;max-height:48vh;overflow-y:auto;overscroll-behavior:contain}
.msg-title,.msg-copy{display:block;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-all}
.msg-title{color:#35291f;font-size:21px;font-weight:700;line-height:1.45}
.msg-copy{margin-top:10px;color:#574a40;font-size:16px;line-height:1.75}
.msg-actions{gap:12px;margin-top:22px;padding-top:16px;border-top:1px solid #f1eae2}
.msg-btn{flex:1;margin:0;padding:0 8px;min-height:46px;line-height:46px;color:#78512e;background:#f6efe7;border-radius:24px;font-size:16px;font-weight:600}
.msg-btn::after{border:none}
.msg-btn--main{flex:1.55;color:#fff;background:linear-gradient(115deg,#a66a38,#89552d)}
@media (max-height:440px){.msg-scroll{max-height:35vh}.msg-sheet{padding-top:12px}.msg-meta,.msg-actions{margin:0;padding:6px 0}}
</style>
