<template>
  <view class="rate-row">
    <text v-if="stars" class="rated">本次接待已评价 {{ stars }} 星</text>
    <button v-else-if="!expanded" class="invite" @click="expanded=true" :disabled="busy">
      <text>这次服务怎么样？</text><text class="rate-link">评价客服 ›</text>
    </button>
    <view v-else class="rate-content">
      <text class="rate-title">{{ alias ? '为袋鼠·'+alias+'的服务打分' : '为本次服务打分' }}</text>
      <view class="stars">
        <button v-for="n in [1,2,3,4,5]" :key="n" :aria-label="n+'星'" :class="{lit:score>=n}" :disabled="busy" @click="score=n">★</button>
      </view>
      <view class="actions">
        <button :disabled="busy" @click="expanded=false">稍后评价</button>
        <button class="submit" :disabled="busy || !score" @click="submit">{{busy ? '提交中' : score ? '提交 '+score+' 星' : '请选择星级'}}</button>
      </view>
    </view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
defineOptions({ options: { virtualHost: true } })
const props=defineProps({alias:String,stars:Number,busy:Boolean})
const emit=defineEmits(['rate'])
const score=ref(0),expanded=ref(false)
function submit(){
  if(!props.stars && !props.busy && score.value)emit('rate',score.value)
}
</script>
<style scoped>
.rate-row{display:flex;justify-content:center;width:100%;align-self:center;margin:16px 0 0;color:#795536;font-size:13px}
.rated{color:#786a5c;font-size:12px;line-height:22px}
button{padding:0;margin:0;line-height:36px;background:none;color:#73583f;font-size:13px}
button::after{border:0}
.invite{display:flex;align-items:center;gap:6px;padding:0 15px;background:#fffaf2;border-radius:18px;border:1px solid #ebdfcd}
.rate-link{color:#875026;font-weight:600}
.rate-content{background:#fff;padding:13px 18px;border-radius:16px;text-align:center;max-width:100%;box-sizing:border-box}
.rate-title{font-size:14px;font-weight:500;line-height:1.55;color:#4b3b2f;overflow-wrap:anywhere}
.stars,.actions{display:flex;align-items:center;justify-content:center}
.stars{margin:3px 0 8px}
.stars button{width:40px;line-height:42px;font-size:27px;color:#d8cdc1}
.stars .lit{color:#ce8334}
.actions{gap:24px}
.submit{background:#87532e;color:#fff;padding:0 12px;border-radius:18px}
.submit[disabled]{background:#f1e7d9;color:#826e57}
</style>
