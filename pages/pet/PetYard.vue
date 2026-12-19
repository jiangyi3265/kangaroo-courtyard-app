<template>
  <!-- 11-30 夜天气小互动：下雨天撑伞出门踩水坑（踩遍 3 个水坑）；下雪天在门口堆雪人（来回推滚雪球 → 点一下放上小雪球 → 点一下装扮） -->
  <view class="yard" :class="['k-'+kind,{night:night}]" @touchstart="down" @touchmove.stop.prevent="drag" @touchend="up" @touchcancel="up" @mousedown="mouseDown" @mousemove="mouseDrag" @mouseup="up" @mouseleave="up">
    <image webp class="ground" :src="asset('game/field')" mode="aspectFill"/>
    <view class="tint"/>
    <view v-if="falling" class="fall"/>
    <template v-if="kind==='puddle'">
      <button v-for="(pd,i) in puddleViews" :key="i" class="pond" :class="{wet:pd.n>0}" :style="pd.style" :aria-label="'第 '+(i+1)+' 个水坑'" @click="stomp(i)">
        <view class="water"/><view class="ring"/><view class="ring r2"/>
      </button>
    </template>
    <template v-else>
      <image v-if="snowStep>0" :key="snowStep" webp class="snowman-img" :src="asset('game/snowman-'+snowStep)" mode="aspectFit" :style="snowmanStyle" @click="tapSnowman"/>
      <view v-if="snowStep===0" class="roll"><text class="roll-text">来回推，把雪球滚大</text><view class="roll-track"><view class="roll-fill" :style="{transform:'translateX('+(rolled-100).toFixed(1)+'%)'}"/></view></view>
    </template>
    <view class="kid" :style="kidStyle"><view class="kid-in" :class="{hop:hopping,cheer:kidPose==='cheer'}"><image webp class="kid-img" :src="kidSrc" mode="aspectFit" :style="kidFlip"/></view></view>
    <view v-for="d in drops" :key="d.id" class="drop" :class="d.cls" :style="d.style"/>
    <view v-if="!done" class="tip"><text>{{ tip }}</text></view>
    <view v-if="done" class="card" @touchstart.stop @mousedown.stop>
      <text class="card-title">{{ kind==='puddle'?'溅了一身水，好开心！':'雪人堆好啦！' }}</text>
      <text v-if="!result || result.pending" class="card-note">正在记下来…</text>
      <template v-else-if="result.failed"><text class="card-note">{{ result.why?'没记上：'+result.why:'没记上，网络好像不太好。' }}</text></template>
      <view v-else-if="result.rewarded" class="gains"><text class="gain">幸运草 +{{ result.grass }}</text><text class="gain">亲密 +1</text></view>
      <text v-else class="card-note">今天的奖励领过啦，明天{{ kind==='puddle'?'下雨':'下雪' }}再来。</text>
      <view class="card-buttons"><button class="ghost" @click="again">再玩一次</button><button class="go" @click="$emit('close')">回家</button></view>
    </view>
    <button class="quit" @touchstart.stop @mousedown.stop @click="$emit('close')">‹ 回家</button>
  </view>
</template>
<script setup>
import {computed,getCurrentInstance,nextTick,onMounted,onUnmounted,ref} from 'vue'
import {asset} from './catalog.js'
const props=defineProps({kind:String,falling:Boolean,night:Boolean,result:Object})
const emit=defineEmits(['close','finish','restart'])
const stage=ref({left:0,top:0,width:375,height:700})
const instance=getCurrentInstance()
function measure(){uni.createSelectorQuery().in(instance.proxy).select('.yard').boundingClientRect(r=>{if(r?.width && r.height)stage.value=r}).exec()}
onMounted(()=>nextTick(measure))
function buzz(type){try{uni.vibrateShort({type:type||'light',fail(){}})}catch(e){}}
let timers=[],serial=0
function later(fn,ms){const t=setTimeout(fn,ms);timers.push(t);return t}
onUnmounted(()=>timers.forEach(clearTimeout))
// 袋鼠：高占画面 30%，位置是脚底（画面百分比）；只用 transform 挪
const KH=.3
const kid=ref({x:30,y:84}),kidPose=ref(props.kind==='puddle'?'umbrella':'push'),hopping=ref(false),faceLeft=ref(false)
const KID_IMG={umbrella:['game/fun-umbrella',431/560],splash:['game/fun-splash',404/560],push:['game/fun-snowpush',557/560],cheer:['cheer',1]}
const kidSrc=computed(()=>asset(KID_IMG[kidPose.value][0]))
const kidStyle=computed(()=>{
  const h=stage.value.height*KH,w=h*KID_IMG[kidPose.value][1],s=stage.value
  return {width:w+'px',height:h+'px',transform:'translate('+(kid.value.x*s.width/100).toFixed(1)+'px,'+(kid.value.y*s.height/100).toFixed(1)+'px) translate(-50%,-100%)',transition:dragging.value?'none':''}
})
const kidFlip=computed(()=>faceLeft.value?{transform:'scaleX(-1)'}:{})
const done=ref(false)
function finish(){if(done.value)return;done.value=true;buzz('medium');emit('finish')}
function again(){
  done.value=false;emit('restart');puddles.value=PUDDLES.map(()=>0);snowStep.value=0;rolled.value=0
  kid.value={x:30,y:84};kidPose.value=props.kind==='puddle'?'umbrella':'push';faceLeft.value=false
}
// ---------- 踩水坑 ----------
const PUDDLES=[[22,77],[56,88],[80,74]]
const puddles=ref(PUDDLES.map(()=>0))
const puddleViews=computed(()=>{const w=stage.value.width*.3;return PUDDLES.map((p,i)=>({n:puddles.value[i],style:{left:p[0]+'%',top:p[1]+'%',width:w+'px',height:w*.34+'px'}}))})
function splash(px,py){
  for(let i=0;i<9;i++){
    const id=++serial,a=Math.PI*(.12+.76*i/8),r=38+Math.random()*30
    drops.value=[...drops.value.slice(-24),{id,cls:'splash',style:{left:px+'%',top:py+'%','--dx':(-Math.cos(a)*r*1.6).toFixed(1)+'px','--dy':(-Math.sin(a)*r).toFixed(1)+'px'}}]
    later(()=>drops.value=drops.value.filter(d=>d.id!==id),700)
  }
}
const drops=ref([])
function stomp(i){
  if(hopping.value||done.value)return
  const p=PUDDLES[i]
  faceLeft.value=p[0]<kid.value.x;hopping.value=true;kidPose.value='splash'
  kid.value={x:p[0],y:p[1]+1}
  later(()=>{
    hopping.value=false;kidPose.value='umbrella';splash(p[0],p[1]);buzz('medium')
    puddles.value=puddles.value.map((n,j)=>j===i?n+1:n)
    if(puddles.value.every(n=>n>0))later(finish,700)
  },560)
}
// ---------- 堆雪人 ----------
const snowStep=ref(0),rolled=ref(0)
const snowmanStyle=computed(()=>{const h=stage.value.height*.3;return {left:'50%',top:'86%',height:h+'px',width:h*298/384+'px'}})
const dragging=ref(false);let lastX=null,lastTouch=0
function pointX(e){const t=e.touches?.[0]||e.changedTouches?.[0]||e;const cx=t.clientX??t.x;return Number.isFinite(cx)?(cx-stage.value.left)*100/stage.value.width:null}
function down(e){lastTouch=Date.now();if(props.kind!=='snowman'||snowStep.value>0||done.value)return;dragging.value=true;lastX=pointX(e);push(lastX)}
function drag(e){if(!dragging.value)return;const x=pointX(e);if(x==null)return;if(lastX!=null){rolled.value=Math.min(100,rolled.value+Math.abs(x-lastX)*.42)}lastX=x;push(x);if(rolled.value>=100)rolledUp()}
function up(){dragging.value=false;lastX=null}
function mouseDown(e){if(Date.now()-lastTouch>800)down(e)}
function mouseDrag(e){if(dragging.value)drag(e)}
function push(x){if(x==null)return;const nx=Math.max(12,Math.min(88,x));if(Math.abs(nx-kid.value.x)>.6)faceLeft.value=nx<kid.value.x;kid.value={x:nx,y:84}}
function rolledUp(){
  dragging.value=false;snowStep.value=1;buzz('medium')
  kid.value={x:78,y:86};faceLeft.value=true;kidPose.value='cheer'
}
function tapSnowman(){
  if(snowStep.value<1||snowStep.value>=3||done.value)return
  snowStep.value++;buzz('light')
  for(let i=0;i<5;i++){const id=++serial;drops.value=[...drops.value,{id,cls:'spark',style:{left:(44+Math.random()*12)+'%',top:(62+Math.random()*14)+'%'}}];later(()=>drops.value=drops.value.filter(d=>d.id!==id),900)}
  if(snowStep.value===3)later(finish,900)
}
const tip=computed(()=>{
  if(props.kind==='puddle'){const n=puddles.value.filter(v=>v>0).length;return '点水坑，袋鼠会蹦过去踩一脚 · '+n+' / 3'}
  if(snowStep.value===0)return '按住屏幕左右来回划，袋鼠推着雪球滚'
  if(snowStep.value===1)return '点一下大雪球，把小雪球放上去'
  return '再点一下，给雪人装上鼻子、围上围巾'
})
</script>
<style scoped>
.yard{position:absolute;inset:0;z-index:8;overflow:hidden;touch-action:none;user-select:none;background:#9fb3a0}
.yard button{margin:0;padding:0;border:0;line-height:1;background:transparent}.yard button::after{border:none}
.ground{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.tint{position:absolute;inset:0;pointer-events:none}
.yard.k-puddle .tint{background:linear-gradient(#5d7088a0,#4a607850)}
.yard.k-snowman .tint{background:linear-gradient(#dde6f25c 0%,#eef3fa70 33%,#f7f9fdd8 40%,#f4f7fcf2 100%)}
.yard.night .tint{box-shadow:inset 0 0 0 2000px #10183555}
/* 雨丝、雪花一整层只平移（不重画） */
.fall{position:absolute;left:0;top:-80px;right:-40px;bottom:0;pointer-events:none}
.yard.k-puddle .fall{background:repeating-linear-gradient(105deg,transparent 0 9px,#e4f2ff90 9px 10px,transparent 10px 22px);background-size:40px 80px;animation:rain .45s linear infinite}
.yard.k-snowman .fall{left:-30px;top:-120px;background-image:radial-gradient(circle,#fff 0 2px,transparent 3px),radial-gradient(circle,#ffffffc8 0 1.3px,transparent 2.3px),radial-gradient(circle,#ffffffa8 0 2.8px,transparent 3.8px);background-size:40px 40px,24px 24px,60px 60px;background-position:0 0,9px 13px,27px 41px;animation:snow 5s linear infinite}
.pond{position:absolute;transform:translate(-50%,-50%)}
.water{position:absolute;inset:0;border-radius:50%;background:radial-gradient(ellipse at 45% 40%,#c4dcef 0%,#7fa4c4 45%,#5b7f9f 72%,#4a6a8a00 74%);box-shadow:inset 0 -3px 6px #2a4a6a40}
.ring{position:absolute;left:25%;top:25%;width:50%;height:50%;border-radius:50%;border:1.5px solid #e8f4ffb0;animation:ring 1.6s ease-out infinite}.ring.r2{animation-delay:-.8s}
.wet .water{animation:splat .5s ease-out}
.snowman-img{position:absolute;transform:translate(-50%,-100%);transform-origin:50% 100%;animation:pop .45s cubic-bezier(.3,1.6,.5,1);filter:drop-shadow(0 4px 4px #4a5a7a40)}
.kid{position:absolute;left:0;top:0;pointer-events:none;transition:transform .56s cubic-bezier(.4,.1,.4,1)}
.kid-in{width:100%;height:100%}.kid-in.hop{animation:hop .56s ease-in-out}.kid-in.cheer{animation:bounce 1s ease-in-out infinite}
.kid-img{width:100%;height:100%;display:block}
.drop{position:absolute;pointer-events:none}
.drop.splash{width:9px;height:9px;margin:-4px 0 0 -4px;border-radius:50%;background:#bfe0fa;box-shadow:0 0 2px #3a6a9a;animation:fly .65s ease-out forwards}
.drop.spark{width:16px;height:16px;margin:-8px 0 0 -8px;color:#fff6b0;animation:twinkle .9s ease-out forwards;background:radial-gradient(circle,#fffbe0 0 3px,#ffe06688 4px,transparent 8px);border-radius:50%}
.roll{position:absolute;left:24px;right:24px;top:calc(var(--status-bar-height, 0px) + 60px);display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none}
.roll-text{padding:4px 12px;border-radius:14px;background:#ffffffd8;color:#4a5a7a;font-size:14px;font-weight:800}
.roll-track{width:100%;height:10px;border-radius:5px;background:#ffffff90;overflow:hidden;box-shadow:inset 0 1px 2px #4a5a7a40}.roll-fill{width:100%;height:100%;border-radius:5px;background:linear-gradient(90deg,#bcd8f4,#7fb0e0)}
.tip{position:absolute;left:16px;right:16px;bottom:calc(70px + env(safe-area-inset-bottom));display:flex;justify-content:center;pointer-events:none}
.tip text{padding:8px 14px;border-radius:16px;background:#fff6e2ee;color:#5c3d22;font-size:14px;font-weight:700;line-height:1.4;text-align:center;box-shadow:0 2px 8px #3a210d33}
.card{position:absolute;left:22px;right:22px;top:46%;transform:translateY(-50%);z-index:2;box-sizing:border-box;padding:22px 20px 18px;border-radius:24px;background:#fffaf0f5;color:#4a3a28;box-shadow:0 10px 30px #3a210d55;display:flex;flex-direction:column;align-items:center;animation:card-in .4s cubic-bezier(.3,1.4,.5,1)}
.card-title{font-size:21px;font-weight:900;color:#7a3a14}.card-note{margin-top:8px;font-size:13px;line-height:1.55;text-align:center;color:#8a735b}
.gains{display:flex;gap:8px;margin-top:10px}.gain{padding:4px 12px;border-radius:14px;background:#eaf4dc;color:#3d6a22;font-size:14px;font-weight:800}
.card-buttons{display:flex;gap:12px;width:100%;margin-top:16px}.card-buttons button{flex:1;height:44px;border-radius:22px;font-size:16px;font-weight:800;line-height:44px}
.go{background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;box-shadow:0 3px 0 #b5621a}.ghost{background:#f1e4cc!important;color:#6a5238!important}
.quit{position:absolute;left:12px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:3;padding:8px 14px!important;border-radius:16px!important;background:#fff6e2dd!important;color:#7a4a22;font-size:14px;font-weight:800}
@keyframes rain{from{transform:translate(0,0)}to{transform:translate(-16px,80px)}}
@keyframes snow{from{transform:translate(0,0)}to{transform:translate(0,120px)}}
@keyframes ring{0%{transform:scale(.4);opacity:.9}100%{transform:scale(1.6);opacity:0}}
@keyframes splat{0%{transform:scale(1)}30%{transform:scale(1.18,.8)}100%{transform:scale(1)}}
@keyframes fly{0%{transform:translate(0,0);opacity:1}100%{transform:translate(var(--dx),var(--dy));opacity:0}}
@keyframes twinkle{0%{transform:scale(.3);opacity:0}40%{transform:scale(1.3);opacity:1}100%{transform:scale(.6) translateY(-30px);opacity:0}}
@keyframes hop{0%,100%{transform:translateY(0)}50%{transform:translateY(-22%)}}
@keyframes bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-5%)}}
@keyframes pop{0%{transform:translate(-50%,-100%) scale(.6)}100%{transform:translate(-50%,-100%) scale(1)}}
@keyframes card-in{from{opacity:0;transform:translateY(-40%) scale(.85)}to{opacity:1;transform:translateY(-50%) scale(1)}}
@media(prefers-reduced-motion:reduce){.fall,.ring,.kid-in.cheer{animation:none}}
</style>
