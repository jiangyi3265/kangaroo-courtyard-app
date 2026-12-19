<template>
  <view class="coordinator">
    <view class="coordinator__identity">
      <view class="coordinator__avatar">
        <image v-if="hasMouse && contact.avatar && !avatarError" class="coordinator__photo" :src="absUrl(contact.avatar)" mode="aspectFill" @error="avatarError = true" />
        <image v-else class="coordinator__photo" src="/static/media/brand-kangaroo.png" mode="aspectFit" />
      </view>
      <view class="coordinator__copy">
        <text class="coordinator__name">{{ contactName }}</text>
        <text v-if="!hasMouse" class="coordinator__person">{{ contact?.kind === 'service' ? '当地暂无城市鼠，由平台为你服务' : '有问题可以直接联系平台客服' }}</text>
      </view>
      <view v-if="hasMouse" class="coordinator__rating">
        <k-icon name="star" :size="14" color="ochre" :fill="!!rating" />
        <text>{{ rating || '暂无评分' }}</text>
      </view>
    </view>
    <text class="coordinator__description">{{ hasMouse ? '我' : '平台' }}负责当地的岗位探访与用户服务，实地探访岗位，一对一解决问题。</text>
    <text class="coordinator__promise">我就是你的娘家人，后续有任何问题找我即可。</text>
  </view>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { absUrl } from '@/common/upload.js'
defineOptions({ options: { virtualHost: true, styleIsolation: 'isolated' } })
const props = defineProps({ contact: Object })
const hasMouse = computed(() => props.contact?.kind === 'manager')
const rating = computed(() => {
  const n = Number(props.contact?.rating)
  return n >= 1 && n <= 5 ? n.toFixed(1) + ' 分' : ''
})
const contactName = computed(() => {
  if (!hasMouse.value) return '袋鼠官方客服'
  const alias = String(props.contact.name || '').trim()
  return alias ? '城市鼠——' + alias : '城市鼠'
})
const avatarError = ref(false)
watch(() => props.contact?.avatar, () => { avatarError.value = false })
</script>

<style scoped>
.coordinator { margin: 6px 0 12px; padding: 18px 16px; border-radius: 16px; background: linear-gradient(125deg, var(--k-red-soft), var(--k-paper)); color: var(--k-ink2); box-sizing: border-box; }
.coordinator__identity { display: flex; align-items: center; gap: 10px; }
.coordinator__avatar { width: 46px; height: 46px; flex-shrink: 0; border-radius: 50%; background: var(--k-paper); overflow: hidden; }
.coordinator__photo { display: block; width: 100%; height: 100%; border-radius: 50%; }
.coordinator__copy { flex: 1; min-width: 0; }
.coordinator__name { display: block; font-size: 16px; font-weight: 600; line-height: 24px; overflow-wrap: anywhere; color: var(--k-ink); }
.coordinator__person { display: block; margin-top: 2px; font-size: 12px; line-height: 18px; }
.coordinator__rating { display:flex; align-items:center; flex-shrink:0; gap:4px; padding:4px 9px; border-radius:16px; color:var(--k-red-deep); background:var(--k-paper); font-size:13px; font-weight:600; line-height:18px; }
.coordinator__description, .coordinator__promise { display: block; margin-top: 10px; font-size: 14px; line-height: 23px; }
.coordinator__promise { margin-top: 4px; color: var(--k-red-deep); }
</style>
