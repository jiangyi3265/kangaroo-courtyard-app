<template>
  <view class="handbook-hero">
    <swiper class="handbook-carousel" :current="current" :duration="motionLimited ? 0 : 430"
      @change="changed" @touchstart="touching = true" @touchend="touching = false" @touchcancel="touching = false">
      <swiper-item v-for="(slide, index) in videos" :key="slide.id">
        <button class="handbook-slide" hover-class="none" :aria-hidden="index !== current" :tabindex="index === current ? 0 : -1"
          :aria-label="'播放袋鼠青年旅行使用手册，' + slide.title" @click="emit('open', slide.id)">
          <view v-if="!loaded[slide.id]" class="handbook-copy">
            <text class="handbook-name">袋鼠青年旅行使用手册</text>
            <text class="handbook-title">▶ {{ slide.id }}　{{ slide.title }}</text>
          </view>
          <image class="handbook-photo" :src="slide.image" mode="aspectFit" aria-hidden="true" @load="loaded[slide.id] = true" />
        </button>
      </swiper-item>
    </swiper>
    <view class="handbook-indicators" aria-hidden="true"><view v-for="(slide, index) in videos" :key="slide.id" class="handbook-dot" :class="{ 'is-active': index === current }" /></view>
  </view>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { videos } from '../handbook-videos.js'

const props = defineProps({ active: Boolean, reduceMotion: Boolean })
const emit = defineEmits(['open', 'ready'])
const loaded = ref({})
const current = ref(0)
const touching = ref(false)
const background = ref(false)
const systemReduceMotion = ref(false)
const motionLimited = computed(() => props.reduceMotion || systemReduceMotion.value)
let direction = 1
let timer

function schedule() {
  clearTimeout(timer)
  if (!props.active || motionLimited.value || touching.value || background.value) return
  timer = setTimeout(() => {
    if (current.value === 0) direction = 1
    if (current.value === videos.length - 1) direction = -1
    current.value += direction
  }, 4500)
}
function changed(event) {
  const next = Number(event.detail.current)
  if (next !== current.value) {
    direction = next > current.value ? 1 : -1
    current.value = next
  }
  schedule()
}
watch([() => props.active, motionLimited, touching, background, current], schedule)
// #ifdef H5
let media
const syncPreferences = () => {
  background.value = document.hidden
  systemReduceMotion.value = !!media?.matches
}
// #endif
onMounted(() => {
  emit('ready')
  // #ifdef H5
  media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  syncPreferences()
  media?.addEventListener?.('change', syncPreferences)
  document.addEventListener('visibilitychange', syncPreferences)
  // #endif
  schedule()
})
onUnmounted(() => {
  clearTimeout(timer)
  // #ifdef H5
  media?.removeEventListener?.('change', syncPreferences)
  document.removeEventListener('visibilitychange', syncPreferences)
  // #endif
})
</script>

<style scoped>
.handbook-hero, .handbook-photo, .handbook-carousel { position: absolute; inset: 0; width: 100%; height: 100%; }
.handbook-hero { overflow: hidden; max-width: 637px; margin: 0 auto; background: #efe2c9; }
.handbook-slide { display: block; position: relative; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; border-radius: 0; text-align: left; line-height: 1.2; color: #392b20; background: transparent; }
.handbook-slide::after { border: 0; }
.handbook-copy { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; padding: 0 7%; }
.handbook-name { font-size: clamp(19px, 5.5vw, 29px); font-weight: 700; }
.handbook-title { margin-top: 14px; color: #67462c; font-size: 15px; }
.handbook-indicators { position: absolute; right: 5%; bottom: 12px; display: flex; gap: 4px; pointer-events: none; }
.handbook-dot { width: 5px; height: 3px; border-radius: 3px; background: rgba(255,255,255,.55); }
.handbook-dot.is-active { width: 17px; background: #fff8eb; }
</style>
