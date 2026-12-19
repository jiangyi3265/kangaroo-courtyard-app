<template>
  <view v-if="visible" class="city-companions" :class="{ 'city-companions--inset': inset }">
    <view v-if="summary" class="city-info">
      <text>目前报名去{{ summary.city }}的伙伴</text><text class="city-count">{{ summary.count }}位</text>
    </view>
    <text class="city-hint">可在「我的」进入地区群，找到同行的小伙伴</text>
  </view>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ detail: Object, inset: Boolean })
const visible = computed(() => {
  const d = props.detail
  return d?.jobType === 'volunteer' && d.companionVisible != null &&
    ['submitted', 'review_passed', 'interview_booked'].includes(d.status)
})
const summary = computed(() => {
  if (!visible.value) return null
  const city = String(props.detail.destinationCity || '').trim()
  const count = props.detail.cityApplicantCount
  // 只展示全市去重报名人数。旧版的公开同行数和缺失值都不能用来代替。
  return city && Number.isSafeInteger(count) && count >= 0 ? { city, count } : null
})
</script>

<style scoped>
.city-companions { margin: 8px 12px 12px; padding: 11px 14px; border-radius: 14px; background: var(--k-paper); color: var(--k-ink); overflow-wrap: anywhere; }
.city-companions--inset { margin: 12px 0 0; }
.city-info { font-size: 14px; line-height: 1.55; margin-bottom: 3px; }
.city-count { margin-left: 4px; color: var(--k-red-deep); font-size: 16px; font-weight: 600; white-space: nowrap; }
.city-hint { display: block; color: var(--k-muted); font-size: 12px; line-height: 1.55; }
</style>
