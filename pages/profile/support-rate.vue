<template>
 <view class="k-page" :class="$userSurface"><k-topbar title="服务评价" back/><view class="k-body rate">
  <text v-if="loading" class="rate-loading">正在读取…</text>
  <view v-else-if="state==='open'" class="rate-card">
   <text class="rate-title">请为本次客服服务打个分</text>
   <text v-if="info.endTime" class="rate-sub">会话结束于 {{info.endTime}}</text>
   <view class="rate-stars">
    <view v-for="n in 5" :key="n" class="rate-star" @click="stars=n"><k-icon name="star" :size="34" :fill="n<=stars" :color="n<=stars?'ochre':'line'"/></view>
   </view>
   <text class="rate-word">{{stars?WORDS[stars-1]:'点星星打分'}}</text>
   <text class="rate-label">选择标签（至少选一个，可多选）</text>
   <view class="rate-tags">
    <view v-for="t in tags" :key="t.code" class="rate-tag" :class="{on:chosen.includes(t.code)}" @click="toggle(t.code)">{{t.label}}</view>
   </view>
   <view v-if="chosen.includes('other')" class="rate-field">
    <textarea v-model="comment" class="rate-input" maxlength="300" placeholder="说说具体情况（选填）" :auto-height="true"/>
    <text class="rate-count">{{comment.length}}/300</text>
   </view>
   <k-button block :disabled="!stars||!chosen.length||sending" :label="sending?'正在提交…':'提交评价'" @click="submit"/>
   <text class="rate-tip">你的评价会帮我们把服务做得更好。</text>
  </view>
  <view v-else class="rate-state">
   <view class="rate-state__ico"><k-icon :name="state==='done'?'circle-check':'clock'" :size="32" :color="state==='done'?'green':'red'"/></view>
   <text class="rate-state__title">{{state==='done'?'谢谢你的评价':state==='expired'?'评价已过期':state==='invalid'?'评价链接无效':'暂时打不开'}}</text>
   <text class="rate-state__body">{{state==='done'?(doneText||'我们会认真看每一条评价，继续改进服务。'):state==='expired'?'会话结束 7 天内可以评价，这次已经超过时间了。':error}}</text>
   <k-button v-if="state==='error'" size="md" @click="load">重新读取</k-button>
   <k-button v-else size="md" type="secondary" @click="home">回到首页</k-button>
  </view>
 </view></view>
</template>
<script setup>
import {ref,computed} from 'vue'
import {onLoad} from '@dcloudio/uni-app'
import {get,post} from '@/common/request.js'
// 客服在后台点「结束会话」后，用户在微信客服里收到一张小程序卡片，点开就是这里（链接带 t=评价令牌，7 天有效，不用登录）
const WORDS=['很不满意','不满意','一般','满意','非常满意']
const TAGS=[{code:'good',label:'态度好'},{code:'cold',label:'态度冷漠/敷衍推诿'},{code:'unsolved',label:'商户或平台问题未解决'},{code:'other',label:'其他'}]
const loading=ref(true),sending=ref(false),state=ref(''),error=ref(''),info=ref({}),stars=ref(0),chosen=ref([]),comment=ref('')
let token=''
const tags=computed(()=>Array.isArray(info.value.tags)&&info.value.tags.length?info.value.tags:TAGS)
const doneText=computed(()=>{
 const s=Number(info.value.stars)||0, picked=(info.value.chosenTags||[]).map(c=>(tags.value.find(t=>t.code===c)||{}).label).filter(Boolean)
 return s?`你打了 ${s} 星${picked.length?'：'+picked.join('、'):''}。我们会认真看每一条评价，继续改进服务。`:''
})
onLoad(q=>{token=String(q?.t||'');load()})
const load=async()=>{
 loading.value=true;error.value=''
 try{
  if(!/^[A-Za-z0-9_-]{8,64}$/.test(token)){state.value='invalid';error.value='请从客服消息中的评价卡片重新打开';return}
  const r=await get('/app/support/rating/'+token)
  info.value=r.data||{}
  state.value=['open','done','expired'].includes(info.value.status)?info.value.status:'invalid'
  if(state.value==='invalid')error.value='请从客服消息中的评价卡片重新打开'
 }catch(e){state.value=[400,404].includes(e?.code)?'invalid':'error';error.value=e?.message||'评价暂时打不开，请稍后再试'}
 finally{loading.value=false}
}
const toggle=c=>{const i=chosen.value.indexOf(c);i<0?chosen.value.push(c):chosen.value.splice(i,1)}
const submit=async()=>{
 if(!stars.value)return uni.showToast({title:'先点星星打分',icon:'none'})
 if(!chosen.value.length)return uni.showToast({title:'至少选一个标签',icon:'none'})
 if(sending.value)return
 sending.value=true
 try{
  await post('/app/support/rating/'+token,{stars:stars.value,tags:chosen.value.slice(),comment:chosen.value.includes('other')?comment.value.trim():''})
  info.value={...info.value,status:'done',stars:stars.value,chosenTags:chosen.value.slice()}
  state.value='done'
 }catch(e){
  const msg=e?.message||'提交失败，请重试'
  if(/已经评价/.test(msg)){info.value={...info.value,stars:0,chosenTags:[]};state.value='done'}
  else if(/过期/.test(msg))state.value='expired'
  else uni.showToast({title:msg,icon:'none'})
 }finally{sending.value=false}
}
const home=()=>uni.reLaunch({url:'/pages/home/index'})
</script>
<style scoped>
.k-page{--k-bg:var(--k-page);--k-radius:12px;background:var(--k-page)}
.k-page :deep(.k-navbar__title){font-family:var(--k-sans);font-size:16px;font-weight:600}
.rate{padding:12px 16px 32px}
.rate-loading{display:block;padding:40px 0;text-align:center;font-size:12px;color:var(--k-muted)}
.rate-card{padding:20px 16px 16px;border-radius:12px;background:var(--k-paper)}
.rate-title{display:block;font-size:17px;font-weight:700;line-height:1.45;text-align:center}
.rate-sub{display:block;margin-top:4px;font-size:12px;color:var(--k-muted);text-align:center}
.rate-stars{display:flex;justify-content:center;gap:6px;margin-top:20px}
.rate-star{display:flex;align-items:center;justify-content:center;width:44px;height:44px}
.rate-word{display:block;margin-top:4px;font-size:14px;font-weight:600;color:var(--k-ink2);text-align:center}
.rate-label{display:block;margin:22px 0 10px;font-size:13px;color:var(--k-ink2)}
.rate-tags{display:flex;flex-wrap:wrap;gap:8px}
.rate-tag{padding:0 14px;height:36px;line-height:34px;border:1px solid var(--k-line2);border-radius:18px;font-size:13px;color:var(--k-ink2);box-sizing:border-box}
.rate-tag.on{border-color:var(--k-red);background:var(--k-red-soft);color:var(--k-red-deep);font-weight:600}
.rate-field{position:relative;margin-top:12px;padding:10px 12px 22px;border-radius:10px;background:var(--k-page)}
.rate-input{width:100%;min-height:72px;font-size:14px;line-height:1.6}
.rate-count{position:absolute;right:10px;bottom:6px;font-size:11px;color:var(--k-muted)}
.rate-card :deep(.k-button){margin-top:20px;height:44px;border-radius:22px;background:var(--k-grad-brown);font-size:15px;box-shadow:none}
.rate-card :deep(.k-button.is-disabled){opacity:.45}
.rate-tip{display:block;margin-top:10px;font-size:11px;color:var(--k-muted);text-align:center}
.rate-state{display:flex;flex-direction:column;align-items:center;margin-top:88px;padding:0 16px;text-align:center}
.rate-state__ico{display:flex;align-items:center;justify-content:center;width:56px;height:56px;margin-bottom:12px;border-radius:16px;background:var(--k-red-soft)}
.rate-state__title{font-size:16px;font-weight:600}
.rate-state__body{margin:8px 0 16px;font-size:14px;line-height:1.6;color:var(--k-ink2)}
</style>
