<template>
  <!-- 11-30 果园接苹果（主人：「做成小游戏」）：左右拖动袋鼠，用篮子接住掉下来的苹果、金苹果、幸运草，躲开小石子。一局 30 秒 -->
  <view class="catch" :class="{shake:shaking,flash:goldFlash}" @touchstart="grab" @touchmove.stop.prevent="drag" @touchend="release" @touchcancel="release" @mousedown="mouseGrab" @mousemove="mouseDrag" @mouseup="release" @mouseleave="release">
    <!-- 微信里由这一层（wxs 模块 fast）直接把袋鼠挪到手指下；网页版 fast.move 什么也不做，照旧由外层的页面代码挪 -->
    <view class="catch-in" :data-l="stage.left" :data-w="stage.width" :data-on="phase==='count'||phase==='play'?1:0" @touchstart="fast.move" @touchmove="fast.move">
    <image webp class="sky" :src="asset('game/orchard')" mode="aspectFill"/>
    <view v-for="l in petals" :key="l" class="petal" :class="'petal-'+l"/>
    <view v-for="d in drops" :key="d.id" class="lane" :style="d.style"><image webp class="drop" :class="'drop-'+d.kind" :style="d.img" :src="d.src" mode="aspectFit"/></view>
    <view v-for="r in [round]" :key="r" class="catcher" :class="[lean,{bump:bump,ouch:ouch}]" :style="catcherStyle">
      <view class="catcher-shadow"/>
      <image webp class="catcher-img" :class="{on:!ouch}" :src="asset('game/catcher')" mode="aspectFit"/>
      <image webp class="catcher-img" :class="{on:ouch}" :src="asset('game/catcher-ouch')" mode="aspectFit"/>
    </view>
    <view v-for="p in pops" :key="p.id" class="pop" :class="p.cls" :style="p.style"><text>{{ p.text }}</text></view>
    <view v-if="phase==='play'" class="hud">
      <view class="hud-row">
        <view class="hud-score"><image webp class="hud-apple" :src="asset('game/c-apple')" mode="aspectFit"/><text>{{ score }}</text></view>
        <view class="hearts"><text v-for="h in 3" :key="h" class="heart" :class="{lost:h>hearts}">♥</text></view>
        <text class="hud-time" :class="{hurry:left<=5}">{{ left }}″</text>
      </view>
      <view class="time-track"><view class="time-fill" :style="{transform:'translateX('+(left/ROUND_S*100-100)+'%)'}"/></view>
      <text v-if="combo>=3" :key="combo" class="combo">连击 × {{ combo }}</text>
    </view>
    <view v-if="phase==='count'" class="count"><text :key="count" class="count-n">{{ count || '接！' }}</text></view>
    <view v-if="phase==='ready'" class="card">
      <text class="card-title">果园接苹果</text>
      <text class="card-lead">按住屏幕左右拖，袋鼠会跟着跑，用篮子接住掉下来的东西</text>
      <view class="legend">
        <view v-for="k in legend" :key="k.kind" class="legend-item"><image webp class="legend-img" :src="k.src" mode="aspectFit"/><text class="legend-text" :class="{bad:k.bad}">{{ k.text }}</text></view>
      </view>
      <text class="card-note">一局 30 秒，3 颗心扣完也会结束。{{ rewardNote }}</text>
      <text v-if="pet.catchBest" class="card-note">最高纪录 {{ pet.catchBest }} 分</text>
      <view class="card-buttons"><button class="ghost" @click="$emit('close')">回家</button><button class="go" @click="start">开始</button></view>
    </view>
    <view v-if="phase==='over'" class="card result">
      <view v-for="c in confetti" :key="c.id" class="confetti" :style="c.style"/>
      <text class="card-title">{{ hearts<=0?'哎呀，被石子砸晕了':'时间到！' }}</text>
      <view class="final"><image webp class="final-apple" :src="asset('game/c-apple')" mode="aspectFit"/><text class="final-n">{{ score }}</text><text class="final-unit">分</text></view>
      <text v-if="!result || result.pending" class="card-note">正在记分…</text>
      <template v-else-if="result.failed"><text class="card-note">{{ result.why?'这局没记上分：'+result.why:'这局没记上分，网络好像不太好。' }}</text></template>
      <template v-else>
        <text v-if="result.best" class="badge">新纪录！</text>
        <view v-if="result.rewarded" class="gains">
          <text class="gain">幸运草 +{{ result.grass }}</text><text v-if="result.score>0" class="gain">饱腹 +10</text><text v-if="result.score>0" class="gain">亲密 +1</text>
        </view>
        <text v-else class="card-note">今天的 3 局奖励已经领完，这局只记分，明天再来领幸运草。</text>
        <text class="card-note">{{ (pet.catchLeft||0)>0?'今天还有 '+pet.catchLeft+' 局有奖励':'最高纪录 '+(pet.catchBest||score)+' 分' }}</text>
      </template>
      <view class="card-buttons"><button class="ghost" @click="$emit('close')">回家</button><button class="go" :disabled="!result || result.pending" @click="again">再玩一局</button></view>
    </view>
    <button v-if="phase!=='ready' && phase!=='over'" class="quit" @click="quit">‹ 不玩了</button>
    </view>
  </view>
</template>
<!-- #ifdef MP-WEIXIN -->
<script module="fast" lang="wxs">
// 手指一动，画面这边直接把袋鼠挪到手指下面（不等页面代码来回传，手机上跟手）；和页面代码用同一个算法：7%–93% 之间
function move(e,ins){
  var ds=e.currentTarget.dataset
  if(ds.on!=1||!(ds.w>0))return
  var t=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0])
  if(!t)return
  var x=(t.clientX-ds.l)*100/ds.w
  x=Math.max(7,Math.min(93,x))
  var c=ins.selectComponent('.catcher')
  if(c)c.setStyle({transform:'translateX('+(x*ds.w/100).toFixed(1)+'px) translate(-50%,-100%)'})
}
module.exports={move:move}
</script>
<!-- #endif -->
<script setup>
import {computed,getCurrentInstance,nextTick,onMounted,onUnmounted,ref} from 'vue'
import {asset} from './catalog.js'
import {play as sfx,preload} from './sound.js'
const props=defineProps({pet:Object,result:Object})
const emit=defineEmits(['close','finish','restart'])
const ROUND_S=30
// 掉下来的东西：分数、出现的机会（石子越往后越多）
const KINDS={apple:{src:asset('game/c-apple'),points:1},gold:{src:asset('game/c-gold'),points:5},clover:{src:asset('game/c-clover'),points:2},pebble:{src:asset('game/c-pebble'),points:0}}
const legend=[{kind:'apple',src:KINDS.apple.src,text:'+1'},{kind:'gold',src:KINDS.gold.src,text:'+5'},{kind:'clover',src:KINDS.clover.src,text:'+2'},{kind:'pebble',src:KINDS.pebble.src,text:'扣 1 颗心',bad:true}]
const rewardNote=computed(()=>(props.pet.catchLeft??3)>0?'今天还有 '+(props.pet.catchLeft??3)+' 局有奖励：每 4 分换 1 棵幸运草（最多 10 棵），还能吃饱一点。':'今天的奖励局玩完啦，还能接着玩、刷新纪录。')
const phase=ref('ready'),count=ref(3),score=ref(0),hearts=ref(3),left=ref(ROUND_S),combo=ref(0)
const drops=ref([]),pops=ref([]),catcherX=ref(50),lean=ref(''),bump=ref(false),ouch=ref(false),shaking=ref(false),goldFlash=ref(false)
const petals=[1,2,3,4,5]
const stage=ref({left:0,top:0,width:375,height:700})
const instance=getCurrentInstance()
function measure(){uni.createSelectorQuery().in(instance.proxy).select('.catch').boundingClientRect(r=>{if(r?.width && r.height)stage.value=r}).exec()}
onMounted(()=>{nextTick(measure);preload(['pop','ding','miss','catch'])})
// 袋鼠高占画面的 20%，脚底在 95% 处；篮子大约在身高 45%–60% 的地方
const CATCHER_H=.2,FOOT=95,ITEM_RATIO=.072
const catcherPx=computed(()=>stage.value.height*CATCHER_H)
const itemPx=computed(()=>Math.round(Math.min(stage.value.height*ITEM_RATIO,stage.value.width*.15)))
const round=ref(0)
// #ifndef MP-WEIXIN
const fast={move(){}}
// #endif
const catcherStyle=computed(()=>{
  let x=catcherX.value
  // #ifdef MP-WEIXIN
  x=50
  // #endif
  return {top:FOOT+'%',height:catcherPx.value+'px',width:catcherPx.value*352/512+'px',transform:'translateX('+(x*stage.value.width/100).toFixed(1)+'px) translate(-50%,-100%)'}
})
let timers=[],loop=0,spawnTimer=0,clock=0,startAt=0,serial=0,lastX=null,leanTimer=0,touching=false
function later(fn,ms){const t=setTimeout(fn,ms);timers.push(t);return t}
function clearAll(){timers.forEach(clearTimeout);timers=[];clearInterval(loop);clearTimeout(spawnTimer);clearInterval(clock);clearTimeout(leanTimer);loop=0}
function buzz(type){try{uni.vibrateShort({type:type||'light',fail(){}})}catch(e){}}
// 手指（或鼠标）按住拖：袋鼠跟着手指横着跑
function point(e){
  const t=e.touches?.[0]||e.changedTouches?.[0]||e.detail||e
  const cx=t.clientX??t.x??e.clientX
  if(!Number.isFinite(cx))return null
  return (cx-stage.value.left)*100/stage.value.width
}
function follow(px){
  if(px==null || phase.value==='ready' || phase.value==='over')return
  const x=Math.max(7,Math.min(93,px))
  if(Math.abs(x-catcherX.value)<.4)return
  const dir=x>catcherX.value?'lean-r':'lean-l'
  if(lean.value!==dir)lean.value=dir
  clearTimeout(leanTimer);leanTimer=setTimeout(()=>lean.value='',160)
  catcherX.value=x
}
function grab(e){touching=true;follow(point(e))}
function drag(e){follow(point(e))}
function release(){touching=false}
function mouseGrab(e){grab(e)}
function mouseDrag(e){if(touching)follow(point(e))}
function start(){
  clearAll();score.value=0;hearts.value=3;left.value=ROUND_S;combo.value=0;drops.value=[];pops.value=[];catcherX.value=50;round.value++;ouch.value=false
  emit('restart');measure();phase.value='count';count.value=3
  const step=n=>{count.value=n;buzz('light');sfx(n>0?'pop':'ding',{volume:.55,rate:n>0?1+(3-n)*.12:1});if(n>0)later(()=>step(n-1),700);else later(play,520)}
  step(3)
}
function again(){start()}
function play(){
  phase.value='play';startAt=Date.now()
  spawn();loop=setInterval(check,40)
  clock=setInterval(()=>{left.value=Math.max(0,ROUND_S-Math.floor((Date.now()-startAt)/1000));if(left.value<=0)finish()},250)
}
// 越往后掉得越快、越密，石子也越多；后半局偶尔一次掉两个
function spawn(){
  if(phase.value!=='play')return
  const e=(Date.now()-startAt)/1000
  const n=e>14 && Math.random()<.3?2:1
  const used=[]
  for(let i=0;i<n;i++){
    const r=Math.random(),pebble=.14+e*.004
    const kind=r<pebble?'pebble':r<pebble+.06?'gold':r<pebble+.18?'clover':'apple'
    let x=8+Math.random()*84
    if(used.length && Math.abs(x-used[0])<22)x=used[0]>50?x-30:x+30
    used.push(x)
    const id=++serial,dur=Math.max(1500,2700-e*36)+Math.random()*250
    const px=itemPx.value
    drops.value=[...drops.value,{id,kind,x,t0:Date.now(),dur,src:KINDS[kind].src,img:{width:px+'px',height:px+'px'},style:{left:x+'%',width:px+'px',marginLeft:-px/2+'px',animationDuration:Math.round(dur)+'ms'}}]
  }
  spawnTimer=setTimeout(spawn,Math.max(420,880-e*15))
}
// 每 40 毫秒算一次每样东西掉到哪儿了（和 CSS 动画同一条直线：从 -10% 掉到 102%）
function check(){
  if(phase.value!=='play')return
  const now=Date.now(),h=stage.value.height,w=stage.value.width
  const itemPct=itemPx.value/h*100
  const cx=catcherX.value*w/100,half=catcherPx.value*352/512*.27+itemPx.value*.3
  let changed=false
  const keep=[]
  for(const d of drops.value){
    const y=-10+112*(now-d.t0)/d.dur,mid=y+itemPct/2
    if(mid>=FOOT-CATCHER_H*100*.6 && mid<=FOOT-CATCHER_H*100*.3 && Math.abs(d.x*w/100-cx)<=half){caught(d);changed=true;continue}
    if(y>101){changed=true;if(d.kind==='apple'||d.kind==='gold')combo.value=0;continue}
    keep.push(d)
  }
  if(changed)drops.value=keep
}
function pop(text,cls,x,y){
  const id=++serial
  pops.value=[...pops.value.slice(-6),{id,text,cls,style:{left:x+'%',top:y+'%'}}]
  later(()=>pops.value=pops.value.filter(p=>p.id!==id),900)
}
function caught(d){
  const y=FOOT-CATCHER_H*100*.62
  if(d.kind==='pebble'){
    hearts.value--;combo.value=0;ouch.value=true;shaking.value=true;buzz('heavy');sfx('miss',{volume:.55})
    pop('哎哟','bad',catcherX.value,y-8)
    later(()=>{ouch.value=false},750);later(()=>shaking.value=false,420)
    if(hearts.value<=0)later(finish,450)
    return
  }
  combo.value++
  let gain=KINDS[d.kind].points
  if(combo.value>0 && combo.value%5===0)gain++
  score.value+=gain
  bump.value=false;nextTick(()=>{bump.value=true;later(()=>bump.value=false,260)})
  pop('+'+gain,d.kind,catcherX.value,y)
  if(d.kind==='apple')sfx('pop',{volume:.6,rate:1+Math.min(combo.value,10)*.03})
  else sfx('ding',{volume:d.kind==='gold'?.75:.55,rate:d.kind==='gold'?1:1.15})
  if(d.kind==='gold'){goldFlash.value=true;buzz('medium');later(()=>goldFlash.value=false,380);pop('✦','spark',catcherX.value-6,y-4);pop('✦','spark',catcherX.value+6,y-6)}
  else buzz('light')
}
const confetti=ref([])
function finish(){
  if(phase.value!=='play')return
  clearAll();phase.value='over';drops.value=[];ouch.value=false
  const colors=['#f2b43a','#e0603f','#8fb46a','#6fb3e0','#f08aa8']
  confetti.value=Array.from({length:18},(_,i)=>({id:i,style:{left:(4+Math.random()*92)+'%',background:colors[i%5],animationDelay:(Math.random()*.6).toFixed(2)+'s',transform:'rotate('+Math.round(Math.random()*180)+'deg)'}}))
  buzz('medium');sfx(score.value>0?'catch':'miss',{volume:.7});emit('finish',score.value)
}
function quit(){clearAll();emit('close')}
onUnmounted(clearAll)
</script>
<style scoped>
.catch{position:absolute;inset:0;z-index:8;overflow:hidden;touch-action:none;user-select:none;background:#a7d3f0}
.catch button{margin:0;padding:0;border:0;line-height:1;background:transparent}.catch button::after{border:none}
.sky{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.shake{animation:shake .4s ease-in-out}.flash::after{content:'';position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 80%,#fff3a855,transparent 65%);animation:fade .38s ease-out}
.lane{position:absolute;top:-10%;height:100%;pointer-events:none;animation-name:fall;animation-timing-function:linear;animation-fill-mode:forwards}
.drop{display:block}
.drop-gold{filter:drop-shadow(0 0 6px #ffe27a)}.drop-pebble{animation:spin 1.2s linear infinite}.drop-apple,.drop-clover{animation:sway .9s ease-in-out infinite}
.catch-in{position:absolute;inset:0}
.catcher{position:absolute;left:0;transform:translate(-50%,-100%);pointer-events:none}
/* #ifndef MP-WEIXIN */
.catcher{transition:transform 70ms linear}
/* #endif */
.catcher-img{position:absolute;inset:0;width:100%;height:100%;opacity:0;transform-origin:50% 100%}.catcher-img.on{opacity:1}
.catcher-shadow{position:absolute;left:15%;right:15%;bottom:-3%;height:9%;border-radius:50%;background:radial-gradient(ellipse,#2d4a1c66,transparent 70%)}
.lean-l .catcher-img{transform:rotate(-6deg)}.lean-r .catcher-img{transform:rotate(6deg)}
.bump .catcher-img.on{animation:bump .26s ease-out}.ouch .catcher-img.on{animation:wobble .7s ease-in-out}
.pop{position:absolute;transform:translate(-50%,-50%);pointer-events:none;font-size:22px;font-weight:900;color:#fff;text-shadow:0 2px 0 #b5531f,0 0 6px #7a3a10;animation:pop-up .9s ease-out forwards;white-space:nowrap}
.pop.gold{color:#ffe14d;font-size:28px}.pop.clover{color:#c8f08a;text-shadow:0 2px 0 #3d7a24}.pop.bad{color:#fff;font-size:20px;text-shadow:0 2px 0 #8a2a1a,0 0 6px #5a1a0a}.pop.spark{color:#fff6b0;font-size:20px;text-shadow:0 0 6px #e0a020}
.hud{position:absolute;left:12px;right:12px;top:calc(var(--status-bar-height, 0px) + 54px);pointer-events:none}
.hud-row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.hud-score{display:flex;align-items:center;gap:6px;padding:4px 12px 4px 6px;border-radius:18px;background:#fff6e2e8;color:#7a3a14;font-size:22px;font-weight:900;box-shadow:0 2px 8px #3a210d33}.hud-apple{width:28px;height:28px}
.hearts{display:flex;gap:3px;padding:4px 10px;border-radius:16px;background:#fff6e2e8}.heart{font-size:20px;color:#e0503a;transition:transform .2s,opacity .2s}.heart.lost{opacity:.25;transform:scale(.8);color:#9a8a7a}
.hud-time{min-width:52px;text-align:center;padding:5px 10px;border-radius:16px;background:#fff6e2e8;color:#5a3a1c;font-size:18px;font-weight:800}.hud-time.hurry{color:#d0402a;animation:beat .5s ease-in-out infinite}
.time-track{height:7px;margin-top:8px;border-radius:4px;background:#ffffff80;overflow:hidden}.time-fill{width:100%;height:100%;border-radius:4px;background:linear-gradient(90deg,#f2b43a,#8fb46a);transition:transform .25s linear}
.combo{display:block;margin-top:10px;text-align:center;font-size:18px;font-weight:900;color:#fff;text-shadow:0 2px 0 #c05a1c,0 0 8px #7a3a10;animation:combo .5s cubic-bezier(.3,1.6,.5,1)}
.count{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}
.count-n{font-size:84px;font-weight:900;color:#fff;text-shadow:0 4px 0 #c05a1c,0 0 18px #7a3a10;animation:count .7s ease-out}
.card{position:absolute;left:22px;right:22px;top:50%;transform:translateY(-58%);z-index:2;box-sizing:border-box;padding:22px 20px 18px;border-radius:24px;background:#fffaf0f5;color:#4a3a28;box-shadow:0 10px 30px #3a210d55;display:flex;flex-direction:column;align-items:center;overflow:hidden;animation:card-in .4s cubic-bezier(.3,1.4,.5,1)}
.card-title{font-size:22px;font-weight:900;color:#7a3a14}.card-lead{margin-top:8px;font-size:14px;line-height:1.55;text-align:center;color:#6a5238}
.legend{display:flex;justify-content:space-around;width:100%;margin:14px 0 6px}.legend-item{display:flex;flex-direction:column;align-items:center;width:23%}.legend-img{width:44px;height:44px}.legend-text{margin-top:4px;font-size:13px;font-weight:800;color:#4a7a2e}.legend-text.bad{color:#b4452f;font-size:12px}
.card-note{margin-top:6px;font-size:13px;line-height:1.55;text-align:center;color:#8a735b}
.card-buttons{display:flex;gap:12px;width:100%;margin-top:16px}.card-buttons button{flex:1;height:44px;border-radius:22px;font-size:16px;font-weight:800;line-height:44px}
.go{background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;box-shadow:0 3px 0 #b5621a}.ghost{background:#f1e4cc!important;color:#6a5238!important}.go[disabled]{opacity:.55}
.final{display:flex;align-items:flex-end;gap:6px;margin:12px 0 4px}.final-apple{width:46px;height:46px}.final-n{font-size:56px;line-height:56px;font-weight:900;color:#c0441e}.final-unit{font-size:18px;font-weight:800;color:#8a5a2c;margin-bottom:6px}
.badge{margin:4px 0;padding:3px 12px;border-radius:12px;background:#ffd34d;color:#7a3a14;font-size:14px;font-weight:900;animation:beat .9s ease-in-out infinite}
.gains{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:8px}.gain{padding:4px 12px;border-radius:14px;background:#eaf4dc;color:#3d6a22;font-size:14px;font-weight:800;animation:card-in .5s cubic-bezier(.3,1.4,.5,1) both}.gain:nth-child(2){animation-delay:.12s}.gain:nth-child(3){animation-delay:.24s}
.confetti{position:absolute;top:-12px;width:8px;height:12px;border-radius:2px;pointer-events:none;animation:confetti 1.8s ease-in forwards}
.quit{position:absolute;left:12px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:3;padding:8px 14px!important;border-radius:16px!important;background:#fff6e2dd!important;color:#7a4a22;font-size:14px;font-weight:800}
.petal{position:absolute;top:-4%;width:9px;height:9px;border-radius:60% 10% 60% 10%;background:#fff1f1;opacity:.85;pointer-events:none;animation:petal 7s linear infinite}
.petal-1{left:12%;animation-delay:-1s}.petal-2{left:34%;animation-delay:-4s;animation-duration:8s}.petal-3{left:58%;animation-delay:-2.5s}.petal-4{left:76%;animation-delay:-5.5s;animation-duration:9s}.petal-5{left:90%;animation-delay:-3s}
@keyframes fall{from{transform:translateY(0)}to{transform:translateY(112%)}}
@keyframes sway{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}@keyframes spin{to{transform:rotate(360deg)}}
@keyframes bump{0%{transform:scale(1,1)}40%{transform:scale(1.08,.9)}100%{transform:scale(1,1)}}
@keyframes wobble{0%,100%{transform:rotate(0)}20%{transform:rotate(-9deg)}45%{transform:rotate(7deg)}70%{transform:rotate(-4deg)}}
@keyframes pop-up{0%{opacity:0;transform:translate(-50%,-50%) scale(.5)}20%{opacity:1;transform:translate(-50%,-80%) scale(1.2)}100%{opacity:0;transform:translate(-50%,-260%) scale(1)}}
@keyframes shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-7px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
@keyframes fade{from{opacity:1}to{opacity:0}}@keyframes beat{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}
@keyframes combo{from{opacity:0;transform:scale(.5)}to{opacity:1;transform:scale(1)}}
@keyframes count{0%{opacity:0;transform:scale(2.2)}35%{opacity:1;transform:scale(.92)}55%{transform:scale(1.05)}100%{opacity:1;transform:scale(1)}}
@keyframes card-in{from{opacity:0;transform:translateY(-50%) scale(.85)}to{opacity:1;transform:translateY(-58%) scale(1)}}
.gain{animation-name:gain-in}@keyframes gain-in{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}
@keyframes confetti{0%{opacity:1;transform:translateY(0) rotate(0)}100%{opacity:0;transform:translateY(420px) rotate(540deg)}}
@keyframes petal{0%{transform:translate(0,0) rotate(0)}50%{transform:translate(26px,50vh) rotate(180deg)}100%{transform:translate(-10px,105vh) rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.petal,.drop-pebble,.drop-apple,.drop-clover,.badge,.hud-time.hurry{animation:none}}
</style>
