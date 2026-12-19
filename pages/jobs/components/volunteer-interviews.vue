<template>
  <view v-if="videos.length" class="past-interviews">
    <text class="past-title">过往义工采访</text>
    <view v-for="item in videos" :key="item.subId" class="past-film">
      <view class="past-film__preview"><job-video-player inline preview :src="item.video" :poster="item.cover" title="过往义工采访" /></view>
      <text v-if="item.note">{{ item.note }}</text>
    </view>
  </view>
</template>
<script setup>
import { computed } from 'vue'
import JobVideoPlayer from './job-video-player.vue'
const props = defineProps({ items: Array })
const videos = computed(() => (props.items || []).filter(item => String(item?.video || '').trim()))
</script>
<style scoped>.past-interviews{margin:16px 0}.past-title{display:block;font-weight:650;font-size:17px;margin-bottom:10px}.past-film__preview{width:100%;height:190px;overflow:hidden;border-radius:12px;background:#2b2927}.past-film text{display:block;font-size:13px;margin:6px 0 12px;color:var(--k-ink2)}</style>
