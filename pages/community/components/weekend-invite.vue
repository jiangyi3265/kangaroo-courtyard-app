<template>
  <view class="weekend-invite">
    <view v-if="active" class="weekend-dock">
      <button class="invite t-weekend-invitation t-M-community-components-weekend-invite-L4" hover-class="none" aria-label="和袋鼠一起开周末盲盒局" @click="openWeekend">
        <image class="portrait" :src="portrait" mode="aspectFit" webp aria-hidden="true" @error="faceFailed=true" />
        <view class="original-hop invite-frames"><image webp class="original-hop__sheet" :src="hopSheet" mode="scaleToFill" aria-hidden="true"/></view>
        <view class="words">
          <text class="name">{{ name || '旅行袋鼠' }}</text>
          <text>主人，要不要搞个活动，虽然我只能网上陪你，但是也希望主人现实也有人陪</text>
          <text class="link">一起开周末盲盒局 ›</text>
        </view>
      </button>
    </view>
    <button v-for="item in cheers" :key="item.activityId" class="cheer t-weekend-cheer t-M-community-components-weekend-invite-L14" hover-class="k-press" @click="openCheer(item)">
      <text class="envelope">♥</text><view><text class="cheer-title">{{ item.petCheer==='opened' ? '再看看袋鼠的暖心红包' : '袋鼠给你留了一个暖心红包' }}</text><text class="meta">《{{ item.title }}》 · 3 位虚拟搭子在给你打气</text></view><text class="arrow">›</text>
    </button>
  </view>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { get } from '@/common/request.js'
import { inviteImage } from '../local-art.js'
import { hopAge } from '@/common/pet-hop-age.js'
import { go } from '@/common/screen.js'
import { experience } from '@/common/experience.js'
import { apiMyActivities } from '@/common/api.js'
const props=defineProps({ active:Boolean, city:String })
const name=ref(''), phase=ref(null), faceFailed=ref(false), cheers=ref([])
const hopSheet=computed(()=>inviteImage('pet-faces/hop-'+hopAge(phase.value)+'.webp'))
const portrait=computed(()=>{
  if(faceFailed.value || phase.value === null)return inviteImage('pet-faces/peek.webp')
  return inviteImage('pet-faces/'+phase.value+'.webp')
})
watch(()=>[props.active,experience.account?.id], ([active,uid],old,cleanup)=>{
  let live=true, timer
  cleanup(()=>{live=false;clearTimeout(timer)})
  name.value='';phase.value=null;faceFailed.value=false;cheers.value=[]
  if(!active || !uid)return
  get('/app/travel-pet',{view:'portrait'}).then(r=>{
    if(!live)return
    name.value=r.data?.name || ''
    const age=r.data?.growth?.phase
    phase.value=name.value && Number.isInteger(age) && age>=0 && age<=5 ? age : null
  }).catch(()=>{if(live)faceFailed.value=true})
  async function refresh(){
    try {
      const rows=(await apiMyActivities('mine')).data || []
      if(!live)return
      cheers.value=rows.filter(row=>row.petCheer && row.state==='报名中' && Number(row.count)===0)
      const delays=rows.map(row=>Number(row.petCheerDueMs)).filter(t=>t>0)
      if(delays.length)timer=setTimeout(refresh,Math.min(61500,Math.max(1500,Math.min(...delays))))
    } catch(e) { if(live)cheers.value=[] }
  }
  refresh()
},{immediate:true})
function openWeekend(){go('/pages/community/weekend'+(props.city?'?city='+encodeURIComponent(props.city):''))}
function openCheer(item){go('/pages/community/activity-mine?id='+item.activityId+'&cheer=1')}
</script>
<style src="../../pet/original-hop.css" scoped></style>
<style lang="scss" scoped>
@use '../../../styles/pet-edge' as edge;

.weekend-dock {
  @include edge.anchor;
  --hop-in: 640ms;
  --speech-hold: 4s;
  --tuck-away: 260ms;
  --tuck-delay: calc(var(--hop-in) + var(--speech-hold));
  width: 64px;
  height: 72px;
}
.invite {
  position: relative;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  overflow: visible;
  background: transparent;
  color: #61442d;
  text-align: left;
  white-space: normal;
  pointer-events: auto;
  animation: weekend-hop var(--hop-in) ease-out both,
             weekend-retreat var(--tuck-away) ease-in var(--tuck-delay) forwards;
}
.invite::after, .cheer::after { border: 0; }
.portrait { width: 100%; height: 100%; filter: drop-shadow(0 1px 1px #fff5df); display: block; pointer-events: none; }
.words {
  position: absolute;
  left: 56px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: calc(100vw - 84px);
  max-width: 232px;
  padding: 9px 13px;
  border: 1px solid #e3c9a4;
  border-radius: 16px 16px 16px 5px;
  background: #fff8ea;
  box-shadow: 0 2px 7px rgba(94, 59, 27, .13);
  font-size: 14px;
  line-height: 1.5;
  animation: weekend-speak var(--hop-in) ease-out both,
             weekend-quiet var(--tuck-away) ease-in var(--tuck-delay) forwards;
}
.name, .meta { font-size: 11px; color: #856750; }
.name { margin-bottom: 2px; }
.link { margin-top: 4px; color: #81501e; font-size: 12px; font-weight: 600; }
.invite:focus-visible { outline: 2px solid #956435; outline-offset: -2px; }
@keyframes weekend-hop {
  from { transform: translate(-100%, 6px); }
  65% { transform: translate(4px, -7px); }
  to { transform: translate(0, 0); }
}
@keyframes weekend-retreat {
  from { transform: translateX(0); }
  to { transform: translateX(-46px); }
}
@keyframes weekend-speak {
  from, 45% { opacity: 0; visibility: hidden; }
  to { opacity: 1; visibility: visible; }
}
@keyframes weekend-quiet {
  from { opacity: 1; visibility: visible; }
  to { opacity: 0; visibility: hidden; }
}
@media (prefers-reduced-motion: reduce) {
  .weekend-dock { --hop-in: 0s; --tuck-away: 0s; }
}
.cheer {
  display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box;
  margin: 6px 0 12px; padding: 9px 12px; text-align: left; white-space: normal; line-height: 1.55;
  background: #fff7f1; color: #924938; border: 1px solid #eed4c4; border-radius: 12px;
}
.cheer-title, .meta { display: block; }
.cheer-title { font-size: 14px; font-weight: 650; }
.arrow { margin-left: auto; }
.envelope { background: #a94737; color: #ffe5ad; border-radius: 5px; padding: 2px 7px; }
.invite-frames{animation:invite-hop-end var(--hop-in) steps(1,end) both}
@keyframes invite-hop-end{from{visibility:visible}to{visibility:hidden}}
.portrait{animation:invite-idle var(--hop-in) steps(1,end) both}
@keyframes invite-idle{from{visibility:hidden}to{visibility:visible}}
@media(prefers-reduced-motion:reduce){.invite-frames{display:none}}
</style>
