<template>
  <view class="body" :class="{mine,solo}">
    <template v-for="(part,i) in parts" :key="i">
      <image v-if="part.sticker && !failed[part.text]" :src="part.sticker.image" :webp="true" mode="aspectFit" class="sticker" :aria-label="'袋鼠'+part.sticker.label" @error="failed[part.text]=true"/>
      <text v-else selectable>{{part.text}}</text>
    </template>
  </view>
</template>
<script setup>
import {computed,ref} from 'vue'
import {careParts} from '@/common/care-stickers.js'
defineOptions({options:{virtualHost:true}})
const props=defineProps({channel:String,content:String,mine:Boolean})
const failed=ref({})
const parts=computed(()=>careParts(props.content,props.channel))
const solo=computed(()=>parts.value.length===1 && !!parts.value[0].sticker && !failed.value[parts.value[0].text])
</script>
<style scoped>
.body{margin-top:5px;max-width:82%;border-radius:4px 16px 16px 16px;background:white;color:#392f27;padding:10px 14px;box-sizing:border-box;word-break:break-all;white-space:pre-wrap;font-size:16px;line-height:1.55}
.body.mine{background:#825631;color:#fff;border-radius:16px 4px 16px 16px}
.sticker{display:inline-block;width:40px;height:40px;vertical-align:middle}
.body.solo{padding:0;background:transparent}
.solo .sticker{width:100px;height:100px}
</style>
