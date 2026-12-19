<template>
  <!-- 11-30 夜跳绳（主人 8 个全选）：小松鼠和小鸭子摇绳，绳子快转到脚下时点屏幕，袋鼠跳过去；越跳越快。一局 40 秒，绊倒 3 次也结束 -->
  <view class="rope" :class="{shake:shaking}" @touchstart="tap" @mousedown="mouseTap">
    <image webp class="sky" :src="asset('game/field')" mode="aspectFill"/>
    <view class="friend friend-l" :style="friendL"><image webp class="friend-img" :src="asset('game/guest-squirrel')" mode="aspectFit"/></view>
    <view class="friend friend-r" :style="friendR"><image webp class="friend-img" :src="asset('game/guest-duck')" mode="aspectFit"/></view>
    <!-- 绳子画两份：转到后面那半圈在袋鼠身后，转到前面那半圈盖在袋鼠身上；每转一圈换个新节点，跟着越转越快 -->
    <view v-for="c in [cycle]" :key="'b'+c" class="line back" :class="{spin:spinning}" :style="lineStyle"/>
    <view class="jumper" :class="{air:air,trip:tripped}" :style="jumperStyle">
      <view class="jumper-shadow"/>
      <view class="jumper-body"><image v-for="p in POSES" :key="p" webp class="jumper-img" :class="{on:p===pose}" :src="asset(p)" mode="aspectFit"/></view>
    </view>
    <view v-for="c in [cycle]" :key="'f'+c" class="line front" :class="{spin:spinning}" :style="lineStyle"/>
    <view class="grip grip-l" :style="gripL"/><view class="grip grip-r" :style="gripR"/>
    <view v-for="p in pops" :key="p.id" class="pop" :class="p.cls" :style="p.style"><text>{{ p.text }}</text></view>
    <view v-if="phase==='play'" class="hud">
      <view class="hud-row">
        <view class="hud-score"><text class="hud-label">跳了</text><text>{{ score }}</text></view>
        <view class="hearts"><text v-for="h in 3" :key="h" class="heart" :class="{lost:h>hearts}">♥</text></view>
        <text class="hud-time" :class="{hurry:left<=5}">{{ left }}″</text>
      </view>
      <view class="time-track"><view class="time-fill" :style="{transform:'translateX('+(left/ROUND_S*100-100)+'%)'}"/></view>
      <text v-if="combo>=5" :key="combo" class="combo">连跳 × {{ combo }}</text>
    </view>
    <view v-if="phase==='count'" class="count"><text :key="count" class="count-n">{{ count || '跳！' }}</text></view>
    <view v-if="phase==='ready'" class="card" @touchstart.stop @mousedown.stop>
      <text class="card-title">跳绳</text>
      <text class="card-lead">小松鼠和小鸭子帮忙摇绳。绳子快转到袋鼠脚下时，点一下屏幕，袋鼠就跳起来</text>
      <text class="card-note">绳子会越转越快；绊倒 3 次或 40 秒到了就结束。{{ rewardNote }}</text>
      <text v-if="pet.ropeBest" class="card-note">最高纪录 {{ pet.ropeBest }} 下</text>
      <view class="card-buttons"><button class="ghost" @click="$emit('close')">回家</button><button class="go" @click="start">开始</button></view>
    </view>
    <view v-if="phase==='over'" class="card result" @touchstart.stop @mousedown.stop>
      <view v-for="c in confetti" :key="c.id" class="confetti" :style="c.style"/>
      <text class="card-title">{{ hearts<=0?'绊倒啦，歇一歇':'时间到！' }}</text>
      <view class="final"><text class="final-n">{{ score }}</text><text class="final-unit">下</text></view>
      <text v-if="!result || result.pending" class="card-note">正在记分…</text>
      <template v-else-if="result.failed"><text class="card-note">{{ result.why?'这局没记上分：'+result.why:'这局没记上分，网络好像不太好。' }}</text></template>
      <template v-else>
        <text v-if="result.best" class="badge">新纪录！</text>
        <view v-if="result.rewarded" class="gains">
          <text v-if="result.grass>0" class="gain">幸运草 +{{ result.grass }}</text><text v-if="result.score>0" class="gain">亲密 +1</text><text v-if="!result.grass" class="card-note">跳满 5 下换 1 棵幸运草</text>
        </view>
        <text v-else class="card-note">今天的 3 局奖励已经领完，这局只记分，明天再来领幸运草。</text>
        <text class="card-note">{{ (pet.ropeLeft||0)>0?'今天还有 '+pet.ropeLeft+' 局有奖励':'最高纪录 '+(pet.ropeBest||score)+' 下' }}</text>
      </template>
      <view class="card-buttons"><button class="ghost" @click="$emit('close')">回家</button><button class="go" :disabled="!result || result.pending" @click="start">再跳一局</button></view>
    </view>
    <button v-if="phase!=='ready' && phase!=='over'" class="quit" @touchstart.stop @mousedown.stop @click="quit">‹ 不玩了</button>
  </view>
</template>
<script setup>
import {computed,getCurrentInstance,nextTick,onMounted,onUnmounted,ref} from 'vue'
import {asset} from './catalog.js'
import {play as sfx,preload} from './sound.js'
const props=defineProps({pet:Object,result:Object})
const emit=defineEmits(['close','finish','restart'])
// 一局 40 秒；跳一下在空中 0.48 秒；绳子转一圈从 1.15 秒开始，每跳过一次快 3%，最快 0.56 秒
const ROUND_S=40,JUMP_MS=480,START_P=1150,MIN_P=560
const POSES=['idle','jump','plop','cheer']
const rewardNote=computed(()=>(props.pet.ropeLeft??3)>0?'今天还有 '+(props.pet.ropeLeft??3)+' 局有奖励：每跳 5 下换 1 棵幸运草（最多 10 棵）。':'今天的奖励局跳完啦，还能接着跳、刷新纪录。')
const phase=ref('ready'),count=ref(3),score=ref(0),hearts=ref(3),left=ref(ROUND_S),combo=ref(0)
const cycle=ref(0),period=ref(START_P),spinning=ref(false),air=ref(false),pose=ref('idle'),tripped=ref(false),pops=ref([]),shaking=ref(false),confetti=ref([])
const stage=ref({left:0,top:0,width:375,height:700})
const instance=getCurrentInstance()
function measure(){uni.createSelectorQuery().in(instance.proxy).select('.rope').boundingClientRect(r=>{if(r?.width && r.height)stage.value=r}).exec()}
onMounted(()=>{nextTick(measure);preload(['hop2','land2','swish','miss'])})
// 袋鼠高占画面 24%，脚底在 86%；两头摇绳的手在袋鼠身高一半的地方，绳子转一圈的半径刚好过头顶、扫过脚底
const KH=.24,FOOT=86,HAND=.48
const kh=computed(()=>stage.value.height*KH)
const handY=computed(()=>stage.value.height*FOOT/100-kh.value*HAND)
const radius=computed(()=>kh.value*.56)
const lineStyle=computed(()=>({top:handY.value.toFixed(1)+'px',height:radius.value.toFixed(1)+'px',animationDuration:period.value+'ms'}))
const jumperStyle=computed(()=>({top:FOOT+'%',height:kh.value+'px',width:kh.value+'px','--j':JUMP_MS+'ms'}))
function friend(x,ratio){const h=stage.value.height*.17;return {left:x+'%',top:(FOOT+1)+'%',height:h+'px',width:h*ratio+'px'}}
const friendL=computed(()=>friend(14,359/448)),friendR=computed(()=>friend(86,260/448))
const gripL=computed(()=>({left:'22%',top:handY.value+'px'})),gripR=computed(()=>({left:'78%',top:handY.value+'px'}))
let timers=[],clock=0,startAt=0,jumpAt=0,lastTouch=0,serial=0
function later(fn,ms){const t=setTimeout(fn,ms);timers.push(t);return t}
function clearAll(){timers.forEach(clearTimeout);timers=[];clearInterval(clock)}
function buzz(type){try{uni.vibrateShort({type:type||'light',fail(){}})}catch(e){}}
function pop(text,cls,y){
  const id=++serial
  pops.value=[...pops.value.slice(-5),{id,text,cls,style:{left:'50%',top:(y??FOOT-KH*100-4)+'%'}}]
  later(()=>pops.value=pops.value.filter(p=>p.id!==id),900)
}
// 手机上按下就跳（不等松手）；网页版鼠标点。手机网页会在触摸后再补一个鼠标事件，跳过它
function tap(){lastTouch=Date.now();jump()}
function mouseTap(){if(Date.now()-lastTouch>800)jump()}
function jump(){
  if(phase.value!=='play'||air.value||tripped.value)return
  jumpAt=Date.now();air.value=true;pose.value='jump';buzz('light');sfx('hop2',{volume:.7})
  later(()=>{air.value=false;if(!tripped.value){pose.value='idle';sfx('land2',{volume:.5})}},JUMP_MS)
}
function start(){
  clearAll();score.value=0;hearts.value=3;left.value=ROUND_S;combo.value=0;pops.value=[];period.value=START_P
  spinning.value=false;air.value=false;tripped.value=false;pose.value='idle'
  emit('restart');measure();phase.value='count';count.value=3
  const step=n=>{count.value=n;buzz('light');sfx(n>0?'pop':'ding',{volume:.55,rate:n>0?1+(3-n)*.12:1});if(n>0)later(()=>step(n-1),700);else later(play,520)}
  step(3)
}
function play(){
  phase.value='play';startAt=Date.now()
  clock=setInterval(()=>{left.value=Math.max(0,ROUND_S-Math.floor((Date.now()-startAt)/1000));if(left.value<=0)finish()},250)
  turn()
}
// 转一圈：从头顶开始，转半圈（period/2）正好扫到脚下，这一刻袋鼠在空中就算跳过
function turn(){
  if(phase.value!=='play')return
  cycle.value++;spinning.value=true
  const P=period.value
  later(()=>judge(P),P/2)
}
function judge(P){
  if(phase.value!=='play')return
  const t=Date.now()-jumpAt
  if(air.value && t>=50 && t<=JUMP_MS-30){
    score.value++;combo.value++;period.value=Math.max(MIN_P,Math.round(P*.97))
    pop('+1','ok');sfx('swish',{volume:.55})
    if(combo.value%10===0){pop('连跳 '+combo.value+'！','big',FOOT-KH*100-12);buzz('medium');sfx('ding',{volume:.6})}
    later(turn,P/2)
    return
  }
  trip()
}
function trip(){
  spinning.value=false;tripped.value=true;air.value=false;pose.value='plop';hearts.value--;combo.value=0
  shaking.value=true;later(()=>shaking.value=false,420);buzz('heavy');sfx('miss',{volume:.6});pop('绊了一跤','bad')
  if(hearts.value<=0){later(finish,900);return}
  // 绊倒后绳子慢一点重新摇
  period.value=Math.min(START_P,Math.round(period.value*1.18))
  later(()=>{tripped.value=false;pose.value='idle'},1000)
  later(turn,1500)
}
function finish(){
  if(phase.value!=='play')return
  clearAll();phase.value='over';spinning.value=false;air.value=false;tripped.value=false;pose.value=score.value>0?'cheer':'plop'
  const colors=['#f2b43a','#e0603f','#8fb46a','#6fb3e0','#f08aa8']
  confetti.value=Array.from({length:18},(_,i)=>({id:i,style:{left:(4+Math.random()*92)+'%',background:colors[i%5],animationDelay:(Math.random()*.6).toFixed(2)+'s',transform:'rotate('+Math.round(Math.random()*180)+'deg)'}}))
  buzz('medium');sfx(score.value>0?'catch':'miss',{volume:.7});emit('finish',score.value)
}
function quit(){clearAll();emit('close')}
onUnmounted(clearAll)
</script>
<style scoped>
.rope{position:absolute;inset:0;z-index:8;overflow:hidden;touch-action:none;user-select:none;background:#a7d3f0}
.rope button{margin:0;padding:0;border:0;line-height:1;background:transparent}.rope button::after{border:none}
.sky{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.shake{animation:shake .4s ease-in-out}
.friend{position:absolute;transform:translate(-50%,-100%);pointer-events:none}.friend-img{width:100%;height:100%;transform-origin:50% 100%;animation:sway 1.1s ease-in-out infinite}.friend-r .friend-img{animation-delay:-.55s}
/* 绳子：从两只手中间往下垂的半圈（U 形），绕两手连线转：上下压扁再翻过去就是转圈；只改 transform 和透明度 */
.line{position:absolute;left:22%;width:56%;box-sizing:border-box;border:3px solid #d8483a;border-top:0;border-radius:0 0 50% 50%/0 0 100% 100%;transform-origin:50% 0;pointer-events:none}
.line.back{opacity:0}.line.front{opacity:1}
.line.spin{animation-timing-function:linear;animation-fill-mode:both;animation-iteration-count:1}
.line.spin.front{animation-name:turn,show-front}.line.spin.back{animation-name:turn,show-back}
.grip{position:absolute;width:7px;height:16px;margin:-8px 0 0 -3.5px;border-radius:3px;background:#c8915a;box-shadow:0 1px 2px #5a3a1a66;pointer-events:none}
.jumper{position:absolute;left:50%;transform:translate(-50%,-100%);pointer-events:none}
.jumper-shadow{position:absolute;left:22%;right:22%;bottom:-2%;height:7%;border-radius:50%;background:radial-gradient(ellipse,#2d4a1c66,transparent 70%)}
.air .jumper-shadow{animation:shadow var(--j) ease-in-out}
.jumper-body{position:absolute;inset:0}.air .jumper-body{animation:hop var(--j) linear}.trip .jumper-body{animation:wobble .7s ease-in-out}
.jumper-img{position:absolute;inset:0;width:100%;height:100%;opacity:0}.jumper-img.on{opacity:1}
.pop{position:absolute;transform:translate(-50%,-50%);pointer-events:none;font-size:24px;font-weight:900;color:#fff;text-shadow:0 2px 0 #b5531f,0 0 6px #7a3a10;animation:pop-up .9s ease-out forwards;white-space:nowrap}
.pop.big{font-size:26px;color:#ffe14d}.pop.bad{font-size:19px;text-shadow:0 2px 0 #8a2a1a,0 0 6px #5a1a0a}
.hud{position:absolute;left:12px;right:12px;top:calc(var(--status-bar-height, 0px) + 54px);pointer-events:none}
.hud-row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.hud-score{display:flex;align-items:baseline;gap:6px;padding:4px 14px;border-radius:18px;background:#fff6e2e8;color:#7a3a14;font-size:22px;font-weight:900;box-shadow:0 2px 8px #3a210d33}.hud-label{font-size:13px;color:#8a5a2c}
.hearts{display:flex;gap:3px;padding:4px 10px;border-radius:16px;background:#fff6e2e8}.heart{font-size:20px;color:#e0503a;transition:transform .2s,opacity .2s}.heart.lost{opacity:.25;transform:scale(.8);color:#9a8a7a}
.hud-time{min-width:52px;text-align:center;padding:5px 10px;border-radius:16px;background:#fff6e2e8;color:#5a3a1c;font-size:18px;font-weight:800}.hud-time.hurry{color:#d0402a;animation:beat .5s ease-in-out infinite}
.time-track{height:7px;margin-top:8px;border-radius:4px;background:#ffffff80;overflow:hidden}.time-fill{width:100%;height:100%;border-radius:4px;background:linear-gradient(90deg,#f2b43a,#8fb46a);transition:transform .25s linear}
.combo{display:block;margin-top:10px;text-align:center;font-size:18px;font-weight:900;color:#fff;text-shadow:0 2px 0 #c05a1c,0 0 8px #7a3a10;animation:combo .5s cubic-bezier(.3,1.6,.5,1)}
.count{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}
.count-n{font-size:84px;font-weight:900;color:#fff;text-shadow:0 4px 0 #c05a1c,0 0 18px #7a3a10;animation:count .7s ease-out}
.card{position:absolute;left:22px;right:22px;top:50%;transform:translateY(-58%);z-index:2;box-sizing:border-box;padding:22px 20px 18px;border-radius:24px;background:#fffaf0f5;color:#4a3a28;box-shadow:0 10px 30px #3a210d55;display:flex;flex-direction:column;align-items:center;overflow:hidden;animation:card-in .4s cubic-bezier(.3,1.4,.5,1)}
.card-title{font-size:22px;font-weight:900;color:#7a3a14}.card-lead{margin-top:8px;font-size:14px;line-height:1.55;text-align:center;color:#6a5238}
.card-note{margin-top:6px;font-size:13px;line-height:1.55;text-align:center;color:#8a735b}
.card-buttons{display:flex;gap:12px;width:100%;margin-top:16px}.card-buttons button{flex:1;height:44px;border-radius:22px;font-size:16px;font-weight:800;line-height:44px}
.go{background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;box-shadow:0 3px 0 #b5621a}.ghost{background:#f1e4cc!important;color:#6a5238!important}.go[disabled]{opacity:.55}
.final{display:flex;align-items:flex-end;gap:6px;margin:12px 0 4px}.final-n{font-size:56px;line-height:56px;font-weight:900;color:#c0441e}.final-unit{font-size:18px;font-weight:800;color:#8a5a2c;margin-bottom:6px}
.badge{margin:4px 0;padding:3px 12px;border-radius:12px;background:#ffd34d;color:#7a3a14;font-size:14px;font-weight:900;animation:beat .9s ease-in-out infinite}
.gains{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:8px}.gain{padding:4px 12px;border-radius:14px;background:#eaf4dc;color:#3d6a22;font-size:14px;font-weight:800;animation:gain-in .5s cubic-bezier(.3,1.4,.5,1) both}.gain:nth-child(2){animation-delay:.12s}
.confetti{position:absolute;top:-12px;width:8px;height:12px;border-radius:2px;pointer-events:none;animation:confetti 1.8s ease-in forwards}
.quit{position:absolute;left:12px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:3;padding:8px 14px!important;border-radius:16px!important;background:#fff6e2dd!important;color:#7a4a22;font-size:14px;font-weight:800}
/* 绳子转一圈：0% 在头顶（翻上去），50% 扫到脚下；按余弦取 8 个点 */
@keyframes turn{0%{transform:scaleY(-1)}12.5%{transform:scaleY(-.71)}25%{transform:scaleY(0)}37.5%{transform:scaleY(.71)}50%{transform:scaleY(1)}62.5%{transform:scaleY(.71)}75%{transform:scaleY(0)}87.5%{transform:scaleY(-.71)}100%{transform:scaleY(-1)}}
@keyframes show-front{0%,49.9%{opacity:1}50%,100%{opacity:0}}@keyframes show-back{0%,49.9%{opacity:0}50%,100%{opacity:1}}
@keyframes hop{0%{transform:translateY(0)}12%{transform:translateY(-14%)}30%{transform:translateY(-24%)}50%{transform:translateY(-27%)}70%{transform:translateY(-24%)}88%{transform:translateY(-14%)}100%{transform:translateY(0)}}
@keyframes shadow{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.6);opacity:.45}}
@keyframes sway{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(4deg)}}
@keyframes wobble{0%,100%{transform:rotate(0)}20%{transform:rotate(-9deg)}45%{transform:rotate(7deg)}70%{transform:rotate(-4deg)}}
@keyframes pop-up{0%{opacity:0;transform:translate(-50%,-50%) scale(.5)}20%{opacity:1;transform:translate(-50%,-80%) scale(1.2)}100%{opacity:0;transform:translate(-50%,-260%) scale(1)}}
@keyframes shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-7px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
@keyframes beat{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}
@keyframes combo{from{opacity:0;transform:scale(.5)}to{opacity:1;transform:scale(1)}}
@keyframes count{0%{opacity:0;transform:scale(2.2)}35%{opacity:1;transform:scale(.92)}55%{transform:scale(1.05)}100%{opacity:1;transform:scale(1)}}
@keyframes card-in{from{opacity:0;transform:translateY(-50%) scale(.85)}to{opacity:1;transform:translateY(-58%) scale(1)}}
@keyframes gain-in{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}
@keyframes confetti{0%{opacity:1;transform:translateY(0) rotate(0)}100%{opacity:0;transform:translateY(420px) rotate(540deg)}}
@media(prefers-reduced-motion:reduce){.friend-img,.badge,.hud-time.hurry{animation:none}}
</style>
