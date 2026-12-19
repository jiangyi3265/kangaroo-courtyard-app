<template>
  <view class="panel">
    <view class="caption"><text>袋鼠表情</text><text class="tip">点选后按发送</text></view>
    <scroll-view scroll-y class="faces" :show-scrollbar="true">
      <view class="grid">
        <button v-for="face in items" :key="face.token" hover-class="k-press" :disabled="disabled" :aria-label="'添加表情'+face.label" @click="emit('pick',face.token)">
          <image mode="aspectFit" :webp="true" :src="face.image" />
          <text>{{face.label}}</text>
        </button>
      </view>
    </scroll-view>
  </view>
</template>
<script setup>
import {computed} from 'vue'
import {careStickers} from '@/common/care-stickers.js'
defineOptions({options:{virtualHost:true}})
const props=defineProps({channel:String,disabled:Boolean})
const emit=defineEmits(['pick'])
const items=computed(()=>careStickers(props.channel))
</script>
<style scoped>
.panel{flex:none;background:#fff;padding:0 12px calc(8px + env(safe-area-inset-bottom));box-sizing:border-box}
.caption{margin:3px 6px 6px;display:flex;align-items:center;justify-content:space-between;color:#5c432f;font-size:14px;font-weight:600;line-height:22px}
.tip{font-weight:400;font-size:12px;color:#82715f}
.faces{height:30vh;max-height:270px}
.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr))}
.grid button{display:flex;flex-direction:column;align-items:center;margin:0;padding:6px 0;color:#6a5440;background:none;font-size:12px;line-height:20px;white-space:nowrap}
.grid button::after{border:0}
.grid image{width:98rpx;height:98rpx;max-width:60px;max-height:60px}
@media(max-height:580px){.faces{height:24vh}}
</style>
