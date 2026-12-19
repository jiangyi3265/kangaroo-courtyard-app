<template>
  <view class="sample-controls" :class="{ 'sample-controls--open': clock.expanded }">
    <button class="sample-toggle t-M-interview-controls-play" :aria-label="clock.playing ? '暂停' : '播放'" hover-class="k-press" @click="toggle">
      <view :class="clock.playing ? 'sample-pause' : 'sample-play'" />
    </button>
    <text class="sample-time">{{ positionLabel }}</text>
    <slider class="sample-track" :value="progress" :max="1000" :step="1"
      :disabled="!duration" :block-size="15" activeColor="#99643c" backgroundColor="#e9ddce"
      block-color="#a67144" aria-label="拖动调整视频进度" @changing="preview" @change="seek" @touchcancel="drag = null" />
    <text class="sample-time">{{ duration ? sampleStamp(duration) : '--:--' }}</text>
    <button class="sample-expand t-M-interview-controls-full" hover-class="k-press" @click="expand">
      <view class="sample-corners" />{{ clock.expanded ? '退出全屏' : '全屏' }}
    </button>
  </view>
</template>
<script setup>
import { ref, computed } from 'vue'
import { sampleStamp, seekSample } from '@/common/interview-playback.js'
const props = defineProps({ clock: Object, originalDuration: Number })
const emit = defineEmits(['control'])
const drag = ref(null)
const duration = computed(() => props.clock?.duration || props.originalDuration || 0)
const position = computed(() => drag.value === null ? (props.clock?.currentTime || 0) : seekSample(drag.value, duration.value))
const positionLabel = computed(() => sampleStamp(position.value))
const progress = computed(() => duration.value ? Math.min(1000, Math.round(position.value / duration.value * 1000)) : 0)
function preview(e) { drag.value = Number(e.detail.value) }
function seek(e) {
  drag.value = null
  if (duration.value) emit('control', seekSample(Number(e.detail.value), duration.value))
}
function expand() { emit('control', 'fullscreen') }
function toggle() { emit('control', props.clock.playing ? 'pause' : 'play') }
</script>
<style scoped>
.sample-controls { display:flex; align-items:center; width:100%; gap:6px; min-height:48px; color:var(--k-ink2); }
.sample-toggle { display:flex; align-items:center; justify-content:center; flex-shrink:0; width:32px; height:40px; margin:0; padding:0; background:transparent; color:var(--k-red-deep); }
.sample-toggle::after { border:none; }
.sample-play { width:0; height:0; border-left:11px solid currentColor; border-top:7px solid transparent; border-bottom:7px solid transparent; }
.sample-pause { box-sizing:border-box; width:11px; height:14px; border-inline:4px solid currentColor; }
.sample-track { flex:1; min-width:0; margin:0 7px; padding:8px 0; }
.sample-time { font-size:12px; font-variant-numeric:tabular-nums; white-space:nowrap; }
.sample-expand { display:flex; align-items:center; justify-content:center; flex-shrink:0; gap:5px; min-height:38px; border:none; background:transparent; color:var(--k-red-deep); font-size:13px; line-height:20px; margin:0; padding:0 3px 0 6px; }
.sample-expand::after { border:0; }
.sample-corners { width:14px; height:14px; background:linear-gradient(currentColor,currentColor) top left,linear-gradient(currentColor,currentColor) top right,linear-gradient(currentColor,currentColor) bottom left,linear-gradient(currentColor,currentColor) bottom right; background-size:5px 5px; background-repeat:no-repeat; position:relative; }
.sample-corners::after { content:''; position:absolute; inset:2px; background:var(--k-paper); }
.sample-controls--open { color:#fff; --k-paper:#141210; --k-red-deep:#ffd39d; }
.sample-controls--open .sample-toggle,.sample-controls--open .sample-expand { color:#ffd39d; }
</style>
