<template>
  <view class="loft" :class="{'loft-night':night,chatting:talkOpen,'loft-sea':pet.looks?.room==='sea'}">
    <image webp class="architecture" :src="homeBackdrop" mode="scaleToFill"/>
    <view class="floor t-M-pet-PetLoft-L4" role="button" aria-label="点地板叫袋鼠跳过来，按住拖动让它跟着跳" @click="callHere"
      @touchstart="startLead" @touchmove.stop.prevent="follow" @touchend="endLead" @touchcancel="endLead"
      @mousedown="startLead" @mousemove="follow" @mouseup="endLead" @mouseleave="endLead"/>
    <view class="light"/>
    <view v-if="weather==='snow'||weather==='rain'" class="window-weather" aria-hidden="true">
      <view v-for="n in 12" :key="n" class="drop" :class="weather" :style="{left:(n*29%97)+'%',animationDelay:-(n%7)*0.47+'s'}"/>
    </view>
    <view v-if="weather==='rainbow'" class="rainbow"/>
    <PetWhisper :speech="speech" :open="talkOpen" :can-talk="!away && !asleep && !playing && !fun"
      :x="pos.x" :y="pos.y" :room-width="bounds.width" :room-height="bounds.height" :prompt-turn="promptTurn" :size="petSize" :leftward="facingLeft"
      :away="away" :moving="air || sliding || fun==='hide'" :active="active"
      @talk="$emit('talk',$event)" @feeling="$emit('feeling',$event)"/>
    <button class="slide t-pet-loft-slide t-M-pet-PetLoft-L10" aria-label="玩滑梯" @click="slide"><text class="slide-label">滑梯</text></button>
    <button v-if="!away" class="actor t-pet-loft-pet t-M-pet-PetLoft-L11" :style="actorStyle" :class="[{hopping,air,landed,high,far,frameless:!egg&&!framed,turned:turned&&framed,sliding,riding,egg,dozing:asleep,hiding:fun==='hide',leftward:facingLeft},'phase-'+phase]" :aria-label="asleep?'轻轻唤醒它':'摸摸'+pet.name" @click="touchPet" @longpress="head.pat" @touchstart="startTouch" @touchmove="rub" @touchend="endTouch" @touchcancel="head.end" @mousedown="mouseStart" @mouseup="release" @mouseleave="head.end" @contextmenu.prevent>
      <!-- 12-13 图层一直挂着，只切显示：站姿和跳跃图来回换时不重建图片，微信里不会闪白。12-14 高清跳跃图没下载好之前（frameless）站着的那张自己蹦，不用分包里取景对不上的旧小图。 -->
      <view class="figure" :class="air||riding||waiting?'':'pose-'+pose" :style="morph">
        <view class="stand">
          <image v-for="v in standViews" :key="v.name" webp class="portrait" :class="{on:v.name===standName}" :src="v.src" mode="aspectFit"/>
        </view>
        <!-- 12-16 站着 ↔ 跳的过渡图：任何一刻站姿、过渡图、跳跃图只露一张。戴的东西单独一层，一直挂着，跟着眼睛和身子走。 -->
        <view v-if="!egg" class="turn-frames" :style="turnBox"><image webp class="turn-sheet" mode="scaleToFill" :src="bigTurn" @load="turnLoaded" @error="turnReady=false"/></view>
        <view v-if="!egg" class="hop-frames" :style="shift"><view class="original-hop" :style="clip"><image webp class="original-hop__sheet hd" :class="{ready:hdReady}" mode="scaleToFill" :src="bigSheet" @load="hdLoaded" @error="hdReady=false"/></view></view>
        <view v-if="!egg && worn.length" class="wears" :class="{on:dressed||air,live:framed}"><image v-for="item in worn" :key="item" webp class="accessory" :class="'wear-'+item" :style="wearStyle(stage,item,fresh)" :src="asset('life/wear-'+item)" mode="aspectFit"/></view>
      </view><pet-hearts v-if="hearts" /><text v-if="asleep" class="zzz">Z z</text>
    </button>
    <button v-if="fun==='photo'" class="camera t-pet-loft-photo t-M-pet-PetLoft-L16" aria-label="拍照" @click="$emit('capture',{x:pos.x,y:pos.y})"><k-icon legacy name="camera" :size="21"/> 拍照</button>
    <button class="plaque t-pet-home-title t-M-pet-index-L8-2" :aria-label="pet.title ? '更换称号，当前'+pet.title : '挂上称号'" @click.stop="$emit('titles')">
      <view class="plaque-wood"><text class="brass">✦</text><text>{{ pet.title || '挂上称号' }}</text><text class="brass">✦</text></view>
    </button>
    <view v-if="pet.visitor || pet.table?.guest" class="visitors" :class="{pair:pet.visitor && pet.table?.guest}">
      <button v-if="pet.visitor" class="guest t-pet-loft-neighbor t-M-pet-PetLoft-L17" aria-label="门口有客人，看看是谁" @click.stop="$emit('guest')">
        <image v-if="!doorFailed" webp class="guest-img" :src="asset('game/neighbor')" mode="aspectFit" @error="doorFailed=true"/><text v-else>🐰</text>
        <text>{{ pet.table?.guest ? '门口' : '门口有客人' }}</text>
      </button>
      <button v-if="pet.table?.guest" class="guest table-guest t-pet-loft-table-guest t-M-pet-PetLoft-L17-2" :aria-label="(pet.table.name||'小客人')+'来吃点心了'" @click.stop="$emit('greet')">
        <image v-if="!tableFailed" webp class="guest-img" :src="asset('game/guest-'+pet.table.guest)" mode="aspectFit" @error="tableFailed=true"/><text v-else>🍪</text>
        <text>{{ pet.visitor ? '餐桌' : '餐桌有客人' }}</text>
      </button>
    </view>
    <button v-if="pet.findSpot" class="spark t-pet-loft-find t-M-pet-PetLoft-L18" :class="'spark-'+pet.findSpot" :style="sparkStyle" aria-label="找幸运草" @click="$emit('find',pet.findSpot)">✧</button>
    <button class="machine t-pet-loft-gacha t-M-pet-PetLoft-L19" aria-label="扭蛋机" @click="$emit('gacha')"><image webp :src="asset('game/gacha')" mode="aspectFit"/><text>扭蛋</text></button>
  </view>
</template>
<script setup>
import {computed,onBeforeUnmount,ref,watch} from 'vue'
import {asset,homeBackdrop} from './catalog.js'
import PetWhisper from './PetWhisper.vue'
import PetHearts from './PetHearts.vue'
import {DRESSABLE,HOP_MORPH,HOP_SHIFT,POSE_ART,eggArt,hdSheet,hopClip,stageOf,standArt,turnClip,turnSheet} from './loft-art.js'
import {wearStyle} from './loft-wear.js'
import {useHeadPat} from './head-pat.js'
import {useLoftMotion} from './loft-motion.js'
const props=defineProps({pet:Object,phase:Number,night:Boolean,asleep:Boolean,away:Boolean,weather:String,speech:String,talkOpen:Boolean,promptTurn:Number,pose:String,poseKey:Number,fun:String,playing:String,active:Boolean})
const emit=defineEmits(['slide','touch','tickle','wake','gacha','guest','greet','find','capture','seek','activity','rest','talk','feeling','titles'])
const {pos,bounds,actorStyle,hopping,air,landed,fresh,sliding,riding,high,far,facingLeft,playOriginalHop,callHere,startLead,follow,endLead,ride,stop:stopMotion}=useLoftMotion(props)
const petSize=computed(()=>parseFloat(actorStyle.value['--pet-size']))
const doorFailed=ref(false),tableFailed=ref(false)
// 小窝里的闪光也要能点到。发言时把被挡住的闪光移到家具上沿。
const sparkStyle=computed(()=>{
  if(!props.speech || air.value || sliding.value)return {}
  if(props.away)return props.pet.findSpot==='bed'?{top:'38%',left:'79%'}:{}
  if(props.talkOpen)return {left:'84%',top:'77%',transform:'translateY(-100%)'}
  if(pos.value.y<50)return props.pet.findSpot==='bed'?{top:'45%'}:{}
  if(props.pet.findSpot==='bed')return {}
  const top=Math.min(58,Math.floor(pos.value.y-100*(petSize.value+128)/bounds.value.height))
  return {top:Math.max(36,top)+'%',left:props.pet.findSpot==='sofa'?'57%':'49%'}
})
const egg=computed(()=>props.phase===0)
const stage=computed(()=>stageOf(props.phase))
// 这一年龄会用到的动作图一次挂好（提前下载），只切换哪张露出来。
const standViews=computed(()=>egg.value?eggArt():standArt(stage.value))
const giggling=ref(false), waiting=ref(false)
const standName=computed(()=>egg.value?'egg':props.asleep?'sleepy':riding.value?'stretch':giggling.value?'giggle':waiting.value?'idle':POSE_ART[props.pose]||'idle')
const worn=computed(()=>['hat','scarf','flower'].filter(k=>props.pet.looks?.[k]))
const dressed=computed(()=>!egg.value && DRESSABLE.includes(standName.value))
const clip=computed(()=>hopClip(stage.value))
const shift=computed(()=>'left:'+HOP_SHIFT[stage.value]+'%')
const morph=computed(()=>HOP_MORPH[stage.value])
const bigSheet=computed(()=>hdSheet(stage.value))
const hdReady=ref(false)
let hdFor=''
function hdLoaded(){hdFor=bigSheet.value;hdReady.value=true}
watch(bigSheet,src=>{hdReady.value=src===hdFor})
const turnBox=computed(()=>turnClip(stage.value))
const bigTurn=computed(()=>turnSheet(stage.value))
const turnReady=ref(false), turned=ref(false)
let turnFor=''
function turnLoaded(){turnFor=bigTurn.value;turnReady.value=true}
watch(bigTurn,src=>{turnReady.value=src===turnFor})
// 起跳、落地那一刻定下来这一下用不用过渡图，中途才下载好也不换，免得一半换图。
watch(air,()=>{turned.value=turnReady.value},{flush:'sync'})
// 12-17 跳跃图也在起跳那一刻定下来（framed）：第一次打开、网慢时图常常晚到，站着时到了不能抽一下，空中到了等这一跳跳完。
// 连着跳时，下一跳起跳就用上，当作从站着起跳。图没了（换年龄、下载失败）马上退回站着的那张自己蹦。
const framed=ref(false)
watch(hopping,v=>{if(v&&!framed.value&&hdReady.value){framed.value=fresh.value=true;turned.value=turnReady.value}},{flush:'sync'})
watch(hdReady,v=>{if(!v)framed.value=false},{flush:'sync'})
// 进门问候那一跳等图到了再跳：微信里图哪怕下载过，也要晚 0.3 秒左右才说好了，马上跳就成了站着硬蹦。先站好等着，最多等 2 秒；自己先被叫去跳了就不补。
let waitTimer
const artReady=()=>egg.value||hdReady.value&&turnReady.value
function stopWaiting(){clearTimeout(waitTimer);waiting.value=false}
function greetHop(){stopWaiting();if(artReady()){playOriginalHop();return}waiting.value=true;waitTimer=setTimeout(()=>{stopWaiting();playOriginalHop()},2000)}
watch([hdReady,turnReady],()=>{if(waiting.value&&artReady()){stopWaiting();playOriginalHop()}})
watch(hopping,v=>{if(v&&waiting.value)stopWaiting()},{flush:'sync'})
const head=useHeadPat(()=>{charged=true;tickle()}), hearts=head.hearts
let startY=0,gesture=false,charged=false,giggleTimer
function slide(){
  if(props.away){uni.showToast({title:'等它旅行回来，一起玩滑梯',icon:'none'});return}
  if(sliding.value)return
  emit('slide');ride()
}
function tickle(){gesture=true;emit('tickle');giggling.value=true;clearTimeout(giggleTimer);giggleTimer=setTimeout(()=>{giggling.value=false},1600)}
function rub(e){head.move(e);if(props.playing)emit('activity')}
function startTouch(e){head.start(e);gesture=false;charged=false;startY=e.touches?.[0]?.clientY || 0}
function mouseStart(e){head.mouseStart(e);if(head.pressing.value){gesture=false;charged=false}}
// 摸着笑，松手就跳：起跳时收起笑，不然落地站好了又闪一下躺着大笑的图
function release(){head.end();if(charged){charged=false;giggling.value=false;playOriginalHop(true)}}
function endTouch(e){release();if(props.playing){emit('rest');return}if(!gesture&&Math.abs((e.changedTouches?.[0]?.clientY??startY)-startY)>16)tickle()}
function touchPet(){if(head.consume()){gesture=false;return}if(props.fun==='hide'){emit('seek');return}if(!gesture){playOriginalHop();emit(props.asleep?'wake':'touch')};gesture=false}
function stop(){stopWaiting();stopMotion();charged=false;gesture=false;head.reset()}
watch(()=>props.active,v=>{if(v)greetHop();else stop()},{immediate:true,flush:'post'})
watch(()=>props.away || props.asleep || !!props.fun,v=>{if(v)stop()})
watch(()=>props.poseKey,()=>{if(props.pose==='hop'&&!hopping.value)greetHop()})
onBeforeUnmount(()=>{stop();clearTimeout(giggleTimer)})
</script>
<style src="./loft-hop.css" scoped></style>
<style scoped>
.loft{position:absolute;top:calc(113px + var(--status-bar-height,0px));bottom:calc(129px + env(safe-area-inset-bottom));left:0;right:0;width:100%;max-width:min(100%,580px);margin:auto;overflow:hidden;background:#d8ab7b}
.architecture,.light{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.light{background:linear-gradient(180deg,#68401c0e 0%,transparent 24%,transparent 80%,#7941230c 100%)}
.loft-night .light{background:linear-gradient(125deg,#24294f62,transparent 75%),linear-gradient(0deg,#453a5847,#403a5726)}
.loft-sea .light{background:linear-gradient(100deg,#82d2e557,transparent 68%)}
.window-weather{position:absolute;left:7.2%;top:18.6%;width:8.8%;height:11.6%;overflow:hidden;pointer-events:none}
.drop{position:absolute;top:-12%;animation:fall 2.8s linear infinite;background:#fff9ea;border-radius:50%;width:4px;height:4px}
.drop.rain{width:1px;height:12px;background:#e4f6ff;animation-duration:.95s}.rainbow{position:absolute;left:7.3%;top:21%;width:8.5%;height:5%;border-radius:50%;border-top:3px solid #f5c89a;box-shadow:0 -2px #98beaf,0 -4px #aca7cb;opacity:.65}
.loft button{position:absolute;margin:0;padding:0;background:transparent;border:none;line-height:1.2;overflow:visible}.loft button:after{border:none}
.slide{left:1%;top:38%;width:43%;height:53%;z-index:2;clip-path:polygon(72% 0,100% 0,78% 43%,40% 100%,0 100%,4% 86%,38% 39%)}
.slide-label{position:absolute;bottom:2%;left:4%;padding:3px 7px;border-radius:10px;background:#fff6dded;color:#644625;font-size:11px}
.floor{position:absolute;inset:0;width:100%;height:100%;z-index:1;touch-action:none}
.loft .actor{z-index:3;min-width:0;transform:translate(-50%,-100%);transform-origin:50% 100%;display:flex;align-items:flex-end;justify-content:center;touch-action:none}
.figure{position:relative;width:var(--pet-size);height:var(--pet-size);transform-origin:50% 95%;pointer-events:none}
.stand{position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:50% 99.04%}
.portrait{position:absolute;left:0;top:0;width:100%;height:100%;display:block;opacity:0}.portrait.on{opacity:1}
.loft .actor.leftward{transform:translate(-50%,-100%) scaleX(-1)}
.leftward .zzz{transform:scaleX(-1)}
.actor.hiding{left:78%;top:43%;height:10%;width:12%;opacity:.88}.zzz{position:absolute;right:2%;top:1%;font-weight:700;font-size:16px;font-family:var(--k-sans);color:#fcf0cf}
.machine{right:2.5%;bottom:2%;width:22%;height:20%;z-index:4;display:flex;flex-direction:column;align-items:center;justify-content:flex-end}.machine image{height:83%;width:100%}.machine text,.camera{color:#533622;background:#ffedc9ed!important;border-radius:20px;padding:3px 10px!important;font-size:12px}
.camera{z-index:5;left:40%;bottom:2%}
.loft .plaque{left:4%;top:0;width:35%;max-width:148px;height:50px;padding-top:12px;z-index:5}
.plaque::before{content:"";position:absolute;left:23%;right:23%;top:0;height:16px;border-left:2px solid #865326;border-right:2px solid #865326}
.plaque-wood{position:relative;display:flex;align-items:center;justify-content:space-evenly;gap:2px;min-height:30px;padding:0 3px;color:#ffecc6;font-size:13px;font-weight:700;letter-spacing:.5px;border:2px solid #bc834c;border-radius:9px;background:linear-gradient(#99572e,#743c1c);box-shadow:0 2px 0 #562c15,0 4px 6px #3f210f42,inset 0 0 0 1px #5f321b}
.brass{font-size:10px;color:#ffd485}
.visitors{position:absolute;left:3%;top:26%;transform:translateY(-50%);width:37%;max-width:154px;display:flex;gap:4px;z-index:5}
.loft .visitors .guest{position:relative;display:flex;align-items:center;justify-content:center;gap:3px;min-width:0;flex:1;min-height:44px;padding:1px 4px;border-radius:24px;color:#603616;font-size:12px;font-weight:600;background:#ffefd1;box-shadow:0 2px 6px #6e31154d,inset 0 0 0 2px #fff9eb}
.guest-img{width:33px;height:41px;flex:none}
.loft .pair .guest{flex-direction:column;gap:0;font-size:11px;padding:1px 0 4px;border-radius:18px}
.pair .guest-img{width:28px;height:27px}
.chatting .visitors{left:auto;right:4%;top:5px;transform:none;width:47%}
@media(max-height:580px){.loft .plaque{height:43px;padding-top:6px}.visitors{top:27%}}
.spark{color:#fff6a4;font-size:25px;text-shadow:0 0 5px #805c24;z-index:3}.spark-bed{left:65%;top:33%}.spark-rug{left:35%;top:80%}.spark-sofa{left:48%;top:68%}.spark-books{left:36%;top:60%}
.pose-listen{animation:listen 1.3s ease 2}.pose-pat{animation:pat 1s ease 2}.pose-lean{animation:lean 1.25s ease 2}.pose-rub{animation:rub 1s ease 2}
@keyframes listen{40%{transform:rotate(8deg) translateY(-2%)}}@keyframes pat{35%{transform:scale(1.04,.94)}70%{transform:scale(1.02,.98)}}@keyframes lean{50%{transform:translateX(7%) rotate(5deg)}}@keyframes rub{30%{transform:scale(.95,.91) rotate(-4deg)}65%{transform:scale(.95,.91) rotate(4deg)}}
.pose-wave{animation:wave 1.1s ease 2}.pose-nuzzle{animation:nuzzle .9s ease 2}.pose-curl{animation:curl 1.4s ease 2}.pose-sway{animation:sway 1.05s ease 2}
@keyframes fall{to{transform:translate(5px,130px)}}
@keyframes wave{35%{transform:rotate(-6deg)}70%{transform:rotate(4deg)}}@keyframes nuzzle{50%{transform:translateX(-6%) rotate(-9deg)}}@keyframes curl{50%{transform:scale(.91,.84) rotate(5deg)}}@keyframes sway{50%{transform:scale(1.05,.96) rotate(-4deg)}}
/* 玩滑梯：先跳到楼上栏杆开口的滑梯口（loft-motion 的 MOUTH），脚底沿原画里的木滑道滑到楼下左边的出口（FOOT），越滑越快；时长和 loft-motion 的 RIDE_MS 一致。 */
.actor.riding{animation:ride 1.5s linear both}.actor.riding .figure{animation:none}
@keyframes ride{
  0%{left:37%;top:41.4%;transform:translate(-50%,-100%) scaleX(-1)}
  10%{left:36.2%;top:43%;transform:translate(-50%,-100%) scaleX(-1) rotate(-8deg)}
  35%{left:31.2%;top:52%;transform:translate(-50%,-100%) scaleX(-1) rotate(-10deg)}
  58%{left:25.2%;top:63%;transform:translate(-50%,-100%) scaleX(-1) rotate(-10deg)}
  76%{left:19.2%;top:74%;transform:translate(-50%,-100%) scaleX(-1) rotate(-10deg)}
  88%{left:13.5%;top:82.5%;transform:translate(-50%,-100%) scaleX(-1) rotate(-6deg);animation-timing-function:ease-out}
  95%{left:11.5%;top:87.5%;transform:translate(-50%,-100%) scaleX(-1) scale(1.04,.94)}
  100%{left:11.5%;top:89.2%;transform:translate(-50%,-100%) scaleX(-1)}
}
@media(prefers-reduced-motion:reduce){.figure,.drop,.stand,.portrait,.hop-frames,.original-hop,.original-hop__sheet,.turn-frames,.turn-sheet,.wears,.accessory{animation:none!important}.actor .accessory{transform:none!important}.actor.riding{animation-duration:.25s}}
@media(max-height:650px){.loft{top:calc(102px + var(--status-bar-height,0px));bottom:calc(107px + env(safe-area-inset-bottom))}}
</style>
