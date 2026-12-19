<template>
  <!-- 在原位拆信、翻明信片或打开包裹，始终给「收好」留出位置。 -->
  <view class="mail-veil">
    <view class="veil-hit" @click="close"/>
    <view v-if="!reading" class="desk">
      <view class="desk-head"><text class="desk-title">我的信箱</text><button @click="close">收起</button></view>
      <text v-if="!list.length" class="empty">信箱空空的。刺猬邮差白天会来一两趟；袋鼠出门旅行，走到半路也会寄明信片回来。</text>
      <view class="stack">
        <button v-for="m in list" :key="m.id" class="env" :class="['env-'+m.kind,'tilt-'+m.tilt]" @click="open(m)">
          <image v-if="m.kind==='parcel'" webp class="env-box" :src="parcelSrc" mode="aspectFit"/>
          <image v-else-if="m.kind==='postcard'" webp class="env-card" :src="m.pic" mode="aspectFill" @error="picFailed(m)"/>
          <view v-else class="env-paper"><view class="env-flap"/><view class="env-seal">☘</view></view>
          <view class="env-text"><text class="env-from">{{ m.from }}</text><text class="env-kind">{{ m.label }}</text></view>
        </button>
      </view>
      <button class="wall-link" @click="$emit('album')">明信片墙 ›</button>
    </view>
    <view v-else class="reading" @click="tapReading">
      <!-- 信 -->
      <view v-if="reading.kind==='letter'" class="letter-stage" :class="stage">
        <view class="envelope"><view class="envelope-back"/><view class="letter-paper"><text class="hand">{{ reading.text }}</text><text class="sign">—— {{ reading.from }}</text></view><view class="envelope-front"/><view class="envelope-flap"/>
          <view class="seal"><view class="seal-half seal-l"/><view class="seal-half seal-r"/><text class="seal-mark">☘</text></view></view>
      </view>
      <!-- 明信片 -->
      <view v-else-if="reading.kind==='postcard'" class="card-stage" :class="[stage,{flipped:flipped}]">
        <view class="card">
          <view class="card-face card-front"><image webp class="card-pic" :src="reading.pic" mode="aspectFill" @error="picFailed(reading)"/><text class="card-city">{{ reading.city }}</text></view>
          <view class="card-face card-back">
            <view class="card-words"><text class="hand">{{ reading.text }}</text><text class="sign">—— {{ reading.from }}</text></view>
            <view class="card-side"><image webp class="stamp" :src="reading.pic" mode="aspectFill" @error="picFailed(reading)"/><view class="postmark"><text class="pm-city" :class="{long:(reading.city||'').length>4}">{{ reading.city }}</text><text>{{ reading.date }}</text></view></view>
          </view>
        </view>
        <text class="card-hint">{{ flipped?(reading.giftText?reading.giftText+' · ':'')+'点一下翻回正面 · 已收进明信片墙':'点一下翻到背面' }}</text>
      </view>
      <!-- 包裹 -->
      <view v-else class="parcel-stage" :class="stage">
        <image webp class="parcel" :src="parcelSrc" mode="aspectFit"/>
        <view class="ribbon-pop">✦</view>
        <view class="gift"><text class="gift-n">{{ reading.giftText }}</text><text class="hand small">{{ reading.text }}</text><text class="sign">—— {{ reading.from }}</text></view>
        <text v-for="k in 6" :key="k" class="confetti" :class="'c'+k">{{ k%2?'☘':'✦' }}</text>
      </view>
      <view class="keep-slot"><button v-if="stage==='done'" class="keep" @click.stop="finish">收好</button></view>
    </view>
  </view>
</template>
<script setup>
import {computed,onUnmounted,ref,watch} from 'vue'
import {asset,postcardPic,giftLabel} from './catalog.js'
import {absUrl} from '@/common/upload.js'
import {play} from './sound.js'
const props=defineProps({mail:Array,failed:Number})
const emit=defineEmits(['open','close','album'])
const parcelSrc=asset('game/parcel')
const LABEL={letter:'一封信',parcel:'一个包裹',postcard:'路上寄回的明信片'}
// 11-30：你真的去玩了（报名活动、住小院、发动态）寄来的纪念明信片带照片；旅伴串门留下的信和礼物
const label=m=>m.real?'纪念明信片':m.peer?(m.kind==='parcel'?'旅伴留的礼物':'旅伴的信'):(LABEL[m.kind]||'一封信')
// 纪念明信片的照片打不开（被删了、没网）就换回普通明信片的画
const broken=ref({})
const decorate=m=>({...m,label:label(m),tilt:m.id%3,art:asset('game/'+(m.pic||postcardPic(m.city))),
  pic:m.photo && !broken.value[m.id]?absUrl(m.photo):asset('game/'+(m.pic||postcardPic(m.city))),
  date:(()=>{const d=new Date(m.at||Date.now());return (d.getMonth()+1)+'.'+d.getDate()})(),
  giftText:m.gift?('收到 '+giftLabel(m.gift,m.n)):''})
const list=computed(()=>(props.mail||[]).slice().reverse().map(decorate))
const reading=ref(null),stage=ref(''),flipped=ref(false)
function picFailed(m){
  if(!m || !m.photo || broken.value[m.id])return
  broken.value={...broken.value,[m.id]:1}
  if(reading.value && reading.value.id===m.id)reading.value={...reading.value,pic:reading.value.art}
}
let timers=[]
function later(fn,ms){timers.push(setTimeout(fn,ms))}
function buzz(){try{uni.vibrateShort({type:'light',fail(){}})}catch(e){}}
// 手快连点两下：第二下不再拆（不然会把正在拆的那封收起来）
function open(m){
  if(reading.value)return
  timers.forEach(clearTimeout);timers=[]
  reading.value=m;flipped.value=false;stage.value='fly'
  play(m.kind==='parcel'?'pop':'page',{volume:.6})
  emit('open',m)
  if(m.kind==='letter'){later(()=>stage.value='wobble',650);later(()=>{stage.value='crack';buzz()},1250);later(()=>stage.value='unfold',1650);later(()=>stage.value='done',2500)}
  else if(m.kind==='postcard'){later(()=>stage.value='land',700);later(()=>{flipped.value=true;stage.value='done'},2000)}
  else{later(()=>stage.value='shake',600);later(()=>{stage.value='burst';buzz()},1300);later(()=>stage.value='done',2100)}
}
function tapReading(){if(reading.value?.kind==='postcard' && stage.value!=='fly')flipped.value=!flipped.value}
function finish(){reading.value=null;stage.value='';if(!list.value.length)emit('close')}
function close(){if(reading.value){finish();return}emit('close')}
// 拆信没成功（网络或已经拆过）：收起来
watch(()=>props.failed,()=>{timers.forEach(clearTimeout);reading.value=null;stage.value=''})
onUnmounted(()=>timers.forEach(clearTimeout))
</script>
<style scoped>
.mail-veil{position:absolute;left:0;top:0;width:100%;height:100%;z-index:6;background:rgba(36,24,14,.42);display:flex;align-items:flex-end}
.veil-hit{position:absolute;left:0;top:0;width:100%;height:100%}
.mail-veil button{margin:0;padding:0;background:transparent;border:0;line-height:1.4}.mail-veil button::after{border:none}
.desk{position:relative;z-index:1;width:100%;box-sizing:border-box;padding:20px 18px calc(22px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:#f7ecd8;box-shadow:0 -6px 30px #2b1a0c40}
.desk-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}.desk-title{font-size:20px;font-weight:700;color:#4c3524}
.desk-head button,.wall-link{padding:7px 14px!important;border-radius:15px;background:#ead6b4!important;color:#5a3d25;font-size:13px}
.empty{display:block;font-size:13px;line-height:1.7;color:#7a6550;margin:8px 0 14px}
.stack{display:flex;flex-wrap:wrap;gap:14px;justify-content:center;padding:6px 0 14px;max-height:52vh;overflow-y:auto}
.env{width:46%;display:flex!important;flex-direction:column;align-items:center;gap:6px;padding:10px 6px!important;border-radius:14px;background:#fffaf0!important;box-shadow:0 3px 10px #4a2f1830;animation:env-in .45s cubic-bezier(.3,1.5,.5,1) both}
.tilt-0{transform:rotate(-2deg)}.tilt-1{transform:rotate(1.5deg)}.tilt-2{transform:rotate(-.5deg)}
.env-paper{position:relative;width:86px;height:56px;border-radius:5px;background:#f3e2c2;box-shadow:inset 0 0 0 1px #d9be92;overflow:hidden}
.env-flap{position:absolute;left:0;top:0;width:0;height:0;border-left:43px solid transparent;border-right:43px solid transparent;border-top:32px solid #e8cf9f}
.env-seal{position:absolute;left:50%;top:22px;width:22px;height:22px;margin-left:-11px;border-radius:50%;background:#b8392c;color:#ffd7c8;font-size:12px;text-align:center;line-height:22px;box-shadow:0 1px 2px #5b160e80}
.env-card{width:96px;height:64px;border-radius:5px;border:3px solid #fff;box-shadow:0 1px 4px #4a2f1844}.env-box{width:70px;height:62px}
.env-text{display:flex;flex-direction:column;align-items:center}.env-from{font-size:13px;font-weight:700;color:#4c3524}.env-kind{font-size:11px;color:#8a735a}
.reading{position:absolute;left:0;top:0;width:100%;height:100%;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center}
.hand{display:block;font-size:16px;line-height:1.8;color:#3f2c1e;letter-spacing:.5px}.hand.small{font-size:14px}
.sign{display:block;text-align:right;margin-top:8px;font-size:13px;color:#6d5038}
/* 只在原位淡入。外层阶段名与火漆印 .seal 分开，避免信纸套上印章的绝对定位。 */
.fly .envelope,.fly .card,.fly .parcel{animation:mail-open .26s ease-out both}
.letter-stage{position:relative;width:300px;height:330px}
.envelope{position:absolute;left:20px;bottom:0;width:260px;height:170px;perspective:600px}
.envelope-back{position:absolute;left:0;top:0;width:100%;height:100%;border-radius:8px;background:#e9d2a6}
.envelope-front{position:absolute;left:0;bottom:0;width:100%;height:100%;border-radius:8px;background:linear-gradient(160deg,transparent 49.5%,#f1dcb3 50%),linear-gradient(200deg,transparent 49.5%,#f1dcb3 50%);z-index:2}
.envelope-flap{position:absolute;left:0;top:0;width:0;height:0;border-left:130px solid transparent;border-right:130px solid transparent;border-top:96px solid #e2c48f;transform-origin:50% 0;z-index:3;transition:transform .45s ease-in}
.crack .envelope-flap,.unfold .envelope-flap,.done .envelope-flap{transform:rotateX(180deg);z-index:0}
.seal{position:absolute;left:50%;top:72px;width:46px;height:46px;margin-left:-23px;z-index:4}
.seal-half{position:absolute;top:0;width:23px;height:46px;background:#b23427;box-shadow:inset 0 0 0 2px #8f2419}
.seal-l{left:0;border-radius:23px 0 0 23px}.seal-r{right:0;border-radius:0 23px 23px 0}
.seal-mark{position:absolute;left:0;top:0;width:46px;line-height:46px;text-align:center;color:#ffd2c2;font-size:20px}
.seal .seal-l,.seal .seal-r,.seal-mark{transition:transform .5s ease-in,opacity .5s}
.letter-stage.wobble .seal{animation:wobble .5s ease-in-out}
.crack .seal-l,.unfold .seal-l,.done .seal-l{transform:translate(-30px,60px) rotate(-50deg);opacity:0}
.crack .seal-r,.unfold .seal-r,.done .seal-r{transform:translate(30px,60px) rotate(50deg);opacity:0}
.crack .seal-mark,.unfold .seal-mark,.done .seal-mark{opacity:0}
.letter-paper{position:absolute;left:14px;right:14px;top:10px;height:150px;box-sizing:border-box;padding:18px 18px 14px;border-radius:4px;background:repeating-linear-gradient(#fffdf5 0 27px,#e7dcc6 27px 28px);box-shadow:0 2px 8px #3b261440;z-index:1;transform-origin:50% 100%;transition:transform .8s cubic-bezier(.3,1.3,.5,1),height .8s}
.unfold .letter-paper,.done .letter-paper{transform:translateY(-175px);height:230px;z-index:5}
/* 明信片在原位翻面，给背面的礼物提示预留两行。 */
.card-stage{perspective:900px;display:flex;flex-direction:column;align-items:center;gap:14px}
.card{position:relative;width:310px;height:207px;transform-style:preserve-3d;transition:transform .8s cubic-bezier(.4,.2,.2,1)}
.flipped .card{transform:rotateY(180deg)}
.card-face{position:absolute;left:0;top:0;width:100%;height:100%;border-radius:8px;backface-visibility:hidden;-webkit-backface-visibility:hidden;box-shadow:0 6px 22px #2b190b66;overflow:hidden}
.card-front{border:6px solid #fffaf0;box-sizing:border-box}.card-pic{width:100%;height:100%}
.card-city{position:absolute;left:10px;bottom:8px;padding:2px 9px;border-radius:8px;background:#fff8ecd9;color:#5a3c24;font-size:13px;font-weight:700}
.card-back{transform:rotateY(180deg);background:#fdf6e6;display:flex;padding:14px;box-sizing:border-box;gap:10px}
.card-words{flex:1;border-right:1px dashed #cdb998;padding-right:10px}.card-words .hand{font-size:15px;line-height:1.65}
.card-side{width:84px;display:flex;flex-direction:column;align-items:center;gap:10px}
.stamp{width:60px;height:72px;border:4px dotted #fdf6e6;outline:2px solid #c9b085;box-sizing:border-box}
.postmark{width:70px;height:70px;box-sizing:border-box;border-radius:50%;border:2px solid #c0473a;color:#c0473a;font-size:11px;display:flex;flex-direction:column;align-items:center;justify-content:center;transform:rotate(-14deg);opacity:.85;margin-top:-34px;margin-left:-26px;overflow:hidden}
/* 城市名长的缩小字号，再长就省略，不出圈 */
.pm-city{display:block;max-width:56px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:center}.pm-city.long{font-size:9px}
.card-hint{min-height:3em;max-width:92vw;text-align:center;line-height:1.5;color:#fff4e2;font-size:13px;text-shadow:0 1px 3px #2b1a0c}
/* 包裹：抖动，蝴蝶结崩开、礼物蹦出来 */
.parcel-stage{position:relative;width:300px;height:340px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end}
.parcel{width:170px;height:170px;transform-origin:50% 100%}
.shake .parcel{animation:shake .14s linear infinite}
.burst .parcel,.done .parcel{animation:burst .5s ease-out forwards}
.ribbon-pop{position:absolute;left:50%;bottom:150px;font-size:44px;color:#ffe07a;opacity:0;transform:translateX(-50%)}
.burst .ribbon-pop{animation:ribbon .6s ease-out}
.gift{position:absolute;left:10px;right:10px;top:10px;padding:16px;border-radius:14px;background:#fffaf0;box-shadow:0 6px 20px #2b190b55;opacity:0;transform:translateY(60px) scale(.7);transition:all .5s cubic-bezier(.3,1.5,.5,1)}
.burst .gift,.done .gift{opacity:1;transform:none}.gift-n{display:block;font-size:19px;font-weight:800;color:#4e7f2e;margin-bottom:6px}
.confetti{position:absolute;left:50%;bottom:120px;font-size:20px;color:#7fbf4f;opacity:0}
.burst .confetti{animation:confetti .9s ease-out forwards}.c2{color:#ffd45c!important}.c4{color:#ffd45c!important}.c6{color:#ffd45c!important}
.burst .c1{--tx:-120px;--ty:-180px}.burst .c2{--tx:-60px;--ty:-230px}.burst .c3{--tx:10px;--ty:-250px}.burst .c4{--tx:70px;--ty:-210px}.burst .c5{--tx:120px;--ty:-160px}.burst .c6{--tx:-20px;--ty:-140px}
.keep-slot{height:42px;padding-top:22px}
.keep{padding:10px 34px!important;border-radius:22px;background:#ffd16b!important;color:#4c3524;font-size:15px;font-weight:700;box-shadow:0 3px 10px #2b190b55}
@keyframes env-in{from{opacity:0;transform:translateY(30px) rotate(-8deg)}}
@keyframes mail-open{from{opacity:0}}
@keyframes wobble{0%,100%{transform:rotate(0)}25%{transform:rotate(-14deg) scale(1.08)}75%{transform:rotate(12deg) scale(1.08)}}
@keyframes shake{0%,100%{transform:rotate(0)}25%{transform:rotate(-5deg)}75%{transform:rotate(5deg)}}
@keyframes burst{0%{transform:scale(1)}40%{transform:scale(1.15,.85)}100%{transform:scale(.8);opacity:.35}}
@keyframes ribbon{0%{opacity:1;transform:translateX(-50%) scale(.3)}100%{opacity:0;transform:translateX(-50%) translateY(-60px) scale(2.2)}}
@keyframes confetti{0%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(calc(-50% + var(--tx)),var(--ty)) rotate(200deg)}}
@media(prefers-reduced-motion:reduce){.envelope,.card,.parcel,.letter-paper,.gift,.confetti,.ribbon-pop{animation-duration:.01s!important;transition-duration:.01s!important}}
</style>
