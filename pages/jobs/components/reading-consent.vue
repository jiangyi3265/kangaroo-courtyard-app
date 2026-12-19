<template>
  <checkbox-group @change="change">
    <label ref="row" class="consent">
      <checkbox value="agree" :checked="checked" :disabled="disabled" color="#966331" />
      <text>{{ label }}</text>
    </label>
  </checkbox-group>
</template>

<script setup>
import { watch, ref, onMounted, onBeforeUnmount } from 'vue'
const props = defineProps({ checked: Boolean, disabled: Boolean, label: String })
const emit = defineEmits(['change'])
function change(e) {
  if (!props.disabled) emit('change', e.detail.value.includes('agree'))
}

const row = ref(null)
// #ifdef H5
// 微信使用原生 checkbox/label。网页端快速滚动后浏览器可能吞掉下一次 click，
// 只响应在同一行按下和抬起的单指轻点。拖动、长按、未读完时的触摸均不算同意。
let press
function cancel() { press = null }
watch(() => [props.disabled, props.checked, props.label], cancel, { flush: 'sync' })
function start(e) {
  cancel()
  if (props.disabled || e.touches?.length !== 1) return
  const t = e.touches[0]
  press = { id:t.identifier, x:t.clientX, y:t.clientY, time:Date.now() }
}
function end(e) {
  const from = press, t = e.changedTouches?.[0]
  cancel()
  if (!from || !t || props.disabled || e.touches.length || t.identifier !== from.id) return
  if (Date.now() - from.time > 450 || Math.hypot(t.clientX - from.x, t.clientY - from.y) > 6) return
  if (!e.cancelable || typeof e.preventDefault !== 'function') return
  e.preventDefault()
  if (e.defaultPrevented) emit('change', !props.checked)
}
let el
const handlers = { touchstart:start, touchmove:cancel, touchcancel:cancel, touchend:end }
onMounted(() => {
  el = row.value?.$el || row.value
  for (const [type, fn] of Object.entries(handlers)) el?.addEventListener(type, fn, { passive:false, capture:true })
})
onBeforeUnmount(() => {
  for (const [type, fn] of Object.entries(handlers)) el?.removeEventListener(type, fn, true)
})
// #endif
</script>

<style scoped>
.consent{display:flex;align-items:center;gap:6px;min-height:44px;padding:4px 0;box-sizing:border-box;font-size:13px;line-height:1.55;color:var(--k-ink2);touch-action:manipulation}
.consent checkbox{flex-shrink:0}
</style>
