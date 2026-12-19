<template>
  <!-- 采访在卡片内完整播放，点击原生全屏键才进入横屏。独立视频层仍按素材方向展开。 -->
  <view v-if="src" class="svp" :class="{ 'svp--inline': inline }">
    <view v-if="!inline" class="svp__bar" :style="'padding-top: ' + top + 'px'">
      <view class="svp__close" hover-class="k-press-s" @click="close"><k-icon name="x" :size="18" color="white" /><text class="svp__close-text">关闭</text></view>
      <text v-if="title" class="svp__title">{{ title }}</text>
    </view>
    <video :id="vid" class="svp__video" :src="fullSrc" :poster="fullPoster" :autoplay="!preview" controls playsinline webkit-playsinline :show-fullscreen-btn="true" show-center-play-btn enable-progress-gesture
      :object-fit="filled ? 'cover' : 'contain'" :direction="direction == null ? 90 : direction"
      @play="onPlay" @loadedmetadata="onMeta" @fullscreenchange="onFull" @error="onError">
      <cover-view v-if="started && !inline" class="svp__fit" role="button" @click.stop="toggleFit">{{ filled ? '完整画面' : '最大化' }}</cover-view>
      <cover-view v-if="started" class="svp__rate" @click.stop="changeRate">{{rate}}× 倍速</cover-view>
    </video>
  </view>
</template>

<script setup>
import { ref, computed, watch, nextTick, getCurrentInstance, onBeforeUnmount } from 'vue'
import { absUrl } from '@/common/upload.js'

const props = defineProps({
  src: { type: String, default: '' },      // 平台视频路径（/profile/upload/videos/…）；空 = 不显示
  poster: { type: String, default: '' },   // 封面（可以没有，没有就是黑底）
  title: { type: String, default: '' },
  inline: { type: Boolean, default: false },
  preview: { type: Boolean, default: false }
})
defineOptions({ options: { virtualHost: true } })
const emit = defineEmits(['close'])
const inst = getCurrentInstance()
// 一个页面里只会同时放一段视频，id 写死就行；带上组件编号，免得以后一页放两个播放层撞 id
const vid = 'job-video-' + (inst ? inst.uid : 0)
const fullSrc = computed(() => absUrl(props.src))
const fullPoster = computed(() => (props.poster ? absUrl(props.poster) : ''))

const filled = ref(false)
const toggleFit = () => { filled.value = !filled.value }
const direction = ref(null)
const started = ref(false)
const rate=ref(1)
function changeRate(){const options=[0.5,0.8,1,1.25,1.5];const next=options[(options.indexOf(rate.value)+1)%options.length];try{ctx=uni.createVideoContext(vid,inst&&inst.proxy);ctx.playbackRate(next);rate.value=next}catch(e){uni.showToast({title:'当前设备暂不支持倍速',icon:'none'})}}
let top = 20
// #ifndef H5
try { top = (uni.getSystemInfoSync().statusBarHeight || 20) + 4 } catch (e) { top = 24 }
// #endif

let wentFull = false
let ctx = null
let fallback = null
let revision = 0
let requested = false
const clearFallback = () => { clearTimeout(fallback); fallback = null }

function expandOverlay() {
  // #ifdef MP-WEIXIN
  if (props.inline || !started.value || !props.src || requested || wentFull) return
  clearFallback()
  requested = true
  const current = revision
  nextTick(() => {
    if (current !== revision || props.inline || !started.value || wentFull) return
    try {
      ctx = uni.createVideoContext(vid, inst && inst.proxy)
      ctx.requestFullScreen(direction.value == null ? {} : { direction: direction.value })
    } catch (e) { requested = false }
  })
  // #endif
}

function onPlay() {
  if (started.value || !props.src) return
  started.value = true
  // #ifdef MP-WEIXIN
  if (props.inline) return
  if (direction.value != null) expandOverlay()
  else fallback = setTimeout(expandOverlay, 2500)
  // #endif
}

function onMeta(e) {
  // 微信 direction 只指定手动全屏时的方向，竖拍采访也沿用横屏，不触发全屏请求。
  if (props.inline) return
  const { width, height } = e?.detail || {}
  if (Number(width) > 0 && Number(height) > 0) direction.value = Number(width) > Number(height) ? 90 : 0
  if (direction.value != null) expandOverlay()
}

function resetPlayback() {
  revision++
  clearFallback()
  wentFull = requested = started.value = filled.value = false
  ctx = null
}

watch(() => props.src, (v) => {
  resetPlayback()
  rate.value = 1
  direction.value = props.inline ? 90 : null
  // 义工采访是列表，未点播放的预览不能因为预加载而抢占全屏。
  if (v && !props.preview) onPlay()
}, { immediate: true })
onBeforeUnmount(resetPlayback)

function onFull(e) {
  // 采访收起全屏后沿用同一个原生播放器，保留进度、倍速和暂停状态。
  if (props.inline) return
  const full = !!(e && e.detail && e.detail.fullScreen)
  if (full) { wentFull = true; clearFallback(); return }
  // #ifdef MP-WEIXIN
  // 从系统全屏退出（点了返回 / 收起）就是看完了：关掉播放层，回到原来的页面
  if (wentFull) close()
  // #endif
}

function onError() {
  if (!started.value) return
  uni.showToast({ title: '视频暂时播放不了，请稍后再试', icon: 'none' })
  close()
}

function close() {
  const video = ctx
  resetPlayback()
  try { (video || uni.createVideoContext(vid, inst && inst.proxy)).stop() } catch (e) { /* 已经停了 */ }
  if (!props.preview) emit('close')
}
</script>

<style scoped lang="scss">
.svp__fit,.svp__rate { position: absolute; right: 20px; bottom: 68px; z-index: 3; padding: 0 16px; line-height: 40px; color: white; background: rgba(0, 0, 0, .62); border-radius: 20px; font-size: 14px; }
.svp__rate { right: auto; left: 20px; }
.svp { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 900; background: #000; display: flex; flex-direction: column; }
.svp__bar { flex: 0 0 auto; padding-left: 12px; padding-right: 12px; padding-bottom: 8px; display: flex; align-items: center; gap: 10px; }
.svp__close { height: 32px; padding: 0 12px; border-radius: 999px; background: rgba(255, 255, 255, .16); display: flex; align-items: center; gap: 4px; }
.svp__close-text { color: #fff; font-size: 14px; }
.svp__title { flex: 1; min-width: 0; color: rgba(255, 255, 255, .86); font-size: 14px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.svp__video { flex: 1; width: 100%; height: 0; min-height: 0; background: #000; }
.svp--inline { position: relative; width: 100%; height: 100%; z-index: auto; display: block; }
.svp--inline .svp__video { display: block; width: 100%; height: 100%; }
</style>
