<template>
  <view class="packet">
    <text class="caption">袋鼠的暖心红包</text>
    <template v-if="opened"><text class="message">{{ message }}</text><text class="sub">袋鼠虚拟气氛组 · {{ count }} 位虚拟搭子来给你打气</text></template>
    <template v-else><text class="message">主人，收一封我给你的小红包吧。</text><button class="unseal t-M-community-components-pet-cheer-card-L5" :disabled="busy" @click="unseal">{{ busy?'正在拆开…':'拆开红包' }}</button></template>
    <text v-if="error" class="sub" role="alert">{{ error }}</text>
  </view>
</template>
<script setup>
import { ref, watch } from 'vue'
import { post } from '@/common/request.js'
const props=defineProps({ id:[String,Number], state:String })
const opened=ref(false),busy=ref(false),error=ref(''),message=ref(''),count=ref(3)
watch(()=>[props.id,props.state],()=>{
  opened.value=props.state==='opened';error.value='';message.value='主人别急，我帮你摇人了！';count.value=3
},{immediate:true})
async function unseal(){
  if(busy.value)return
  const id=props.id;busy.value=true;error.value=''
  try{
    const r=await post('/app/activities/'+id+'/pet-cheer/open',{})
    if(id===props.id){message.value=r.data.message;count.value=r.data.virtualCount;opened.value=true}
  }catch(e){if(id===props.id)error.value=e.message || '红包还没拆开，再试一次'}
  finally{busy.value=false}
}
</script>
<style scoped>
.packet{display:flex;flex-direction:column;align-items:flex-start;gap:7px;border-radius:16px;background:#934937;color:#fff8e8;padding:18px;margin:0 0 14px;box-shadow:inset 0 0 0 1px #a55b44}.caption{color:#f9d9a8;font-size:12px}.message{font-size:18px;font-weight:650}.sub{color:#ffe8ce;font-size:12px;line-height:1.6}.unseal{margin:5px 0 0;padding:8px 18px;background:#ffe3a8;color:#6e3e26;font-size:14px;line-height:1.3;border-radius:20px}.unseal::after{border:0}
</style>
