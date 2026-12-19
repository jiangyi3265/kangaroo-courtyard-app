<template>
  <!-- 11-30 钓鱼（主人选「钓鱼小游戏」）：农场边的小池塘。甩竿 → 等浮漂 → 浮漂一沉马上点「收竿」，越快越容易钓到稀有的 -->
  <view class="pond-veil">
    <!-- 池塘这一层不让手指拖动（后面的房子别跟着动）；图鉴是单独一层，里面能上下滑 -->
    <view class="pond-stage" @touchmove.stop.prevent="noop">
      <image webp class="pond-bg" :src="asset('game/pond')" mode="aspectFill"/>
      <view class="pond-head">
        <button class="pond-back" @click="close">‹ 回去</button>
        <view class="pond-chips"><text class="chip">{{ pantryFull?'厨房的鱼放满啦，先去做几道菜':'今天还能放进厨房 '+fishLeft+' 条' }}</text><text class="chip">图鉴 {{ caughtKinds }} / {{ FISH.length }}</text></view>
      </view>
      <!-- 水面：点水面和点下面的大按钮一样 -->
      <view class="water-hit" @click="tapMain"/>
      <view v-for="r in ripples" :key="r.id" class="ripple" :class="r.big?'big':''" :style="r.style"/>
      <view v-if="lineShown" class="line" :style="lineStyle"/>
      <view class="bobber-wrap" :class="['b-'+state,{nibble:nibbling}]" :style="bobberStyle"><view class="bobber"><view class="bobber-top"/></view></view>
      <image webp class="fisher" :class="{pull:state==='reel'||state==='result',cast:state==='cast'}" :style="fisherStyle" :src="asset('game/fisher')" mode="aspectFit"/>
      <view v-if="bubbleText" class="say" :style="sayStyle">{{ bubbleText }}</view>
      <view class="pond-dock">
        <text class="pond-tip">{{ tip }}</text><text v-if="message" class="pond-care">{{ message }}</text>
        <button class="main" :class="{hot:state==='bite',wait:state==='wait'||state==='cast'}" :disabled="state==='reel'||state==='cast'" @click="tapMain">{{ mainText }}</button>
        <button class="book-btn" @click="bookOpen=true">鱼类图鉴</button>
      </view>
      <!-- 钓上来的东西 -->
      <view v-if="state==='result' && card" class="catch-layer" @click="again">
        <view class="splash-ring"/>
        <view class="catch-card" :class="{rare:card.rare}" @click.stop>
          <image webp class="catch-img" :class="{boot:card.junk}" :src="card.src" mode="aspectFit"/>
          <text class="catch-name">{{ card.title }}</text>
          <text class="catch-cm">{{ card.sub }}</text>
          <view class="tags"><text v-for="t in card.tags" :key="t" class="tag">{{ t }}</text></view>
          <view class="catch-btns"><button class="ghost" @click="bookOpen=true">图鉴</button><button class="go" @click="again">再钓一竿</button></view>
        </view>
      </view>
    </view>
    <!-- 图鉴 -->
    <view v-if="bookOpen" class="book-veil">
      <view class="veil-hit" @touchmove.stop.prevent="noop" @click="bookOpen=false"/>
      <view class="book">
        <view class="book-head" @touchmove.stop.prevent="noop"><text class="book-title">鱼类图鉴 {{ caughtKinds }} / {{ FISH.length }}</text><button class="book-close" @click="bookOpen=false">收起</button></view>
        <scroll-view scroll-y class="book-scroll">
          <view class="book-grid">
            <view v-for="f in bookCards" :key="f.key" class="book-cell" :class="{got:f.n}">
              <image webp class="book-img" :src="f.src" mode="aspectFit"/>
              <text class="book-name">{{ f.n?f.name:'？？？' }}</text>
              <text class="book-n">{{ f.n?'钓到 '+f.n+' 次 · 最大 '+f.cm+' 厘米':f.hint }}</text>
            </view>
          </view>
          <text class="book-tip">浮漂一沉就收竿，越快越容易钓到锦鲤和幸运金鱼。每天前 6 条鱼放进厨房做菜，之后钓到的放生，照样记进图鉴。第一次钓到一种送 3 棵幸运草。</text>
        </scroll-view>
      </view>
    </view>
  </view>
</template>
<script setup>
import {computed,onUnmounted,ref,watch} from 'vue'
import {asset,look} from './catalog.js'
import {fishTip} from './looks.js'
import {play} from './sound.js'
const props=defineProps({message:String,pet:Object,result:Object})
const emit=defineEmits(['close','reel'])
// 和服务器 PetRules.FISH 同一顺序
const FISH=[['crucian','小鲫鱼','最常见'],['carp','小鲤鱼','常见'],['shrimp','河虾','常见'],['catfish','小鲶鱼','收竿快一点'],['crab','小螃蟹','收竿快一点'],['koi','锦鲤','要收得非常快'],['gold','幸运金鱼','很难遇到'],['boot','旧靴子','……？']]
const noop=()=>{}
const win=(()=>{try{return uni.getWindowInfo?uni.getWindowInfo():uni.getSystemInfoSync()}catch(e){return {windowWidth:375,windowHeight:750}}})()
const W=win.windowWidth||375,H=win.windowHeight||750
// 坐在栈桥尽头的袋鼠（图 524×560，鱼竿尖在图的右上角）
const FH=Math.round(H*.24),FW=Math.round(FH*524/560),FL=Math.round(W*.36-FW/2),FT=Math.round(H*.71-FH)
// 竿尖在钓鱼图里的位置：成年 (.965,.065)；宝宝、少年各自量的（12-01 按年龄换样子，looks.js）
const tipAt=(look.value<2 && fishTip[['baby','teen'][look.value]])||[.965,.065]
const TIP={x:FL+FW*tipAt[0],y:FT+FH*tipAt[1]}
const SPOT={x:W*.8,y:H*.52}
const fisherStyle={left:FL+'px',top:FT+'px',width:FW+'px',height:FH+'px'}
const sayStyle={left:Math.max(8,FL-10)+'px',top:Math.max(60,FT-40)+'px'}
// idle 等甩竿 → cast 甩出去 → wait 等鱼 → bite 浮漂沉了（要马上收竿）→ reel 交给服务器 → result 看钓到什么；early 太心急 / miss 太慢
const state=ref('idle'),nibbling=ref(false),bookOpen=ref(false),bubbleText=ref(''),ripples=ref([])
let timers=[],biteAt=0,rippleId=0,waiting=false,calmUntil=0
const later=(fn,ms)=>timers.push(setTimeout(fn,ms))
function clearAll(){timers.forEach(clearTimeout);timers=[]}
function buzz(type){try{uni.vibrateShort({type:type||'light',fail(){}})}catch(e){}}
const fishLeft=computed(()=>props.pet?.fishLeft??6)
// 厨房的鱼最多存 30 条（后端 PANTRY_MAX）：放满了钓上来也只能放生，不计今天的条数
const pantryFull=computed(()=>(props.pet?.pantry?.fish||0)>=30)
const book=computed(()=>props.pet?.fishBook||{})
const caughtKinds=computed(()=>FISH.filter(f=>book.value[f[0]]?.n).length)
const bookCards=computed(()=>FISH.map(([key,name,hint])=>({key,name,hint,n:book.value[key]?.n||0,cm:book.value[key]?.cm||0,src:asset('game/fish-'+key)})))
const bobberStyle=computed(()=>{
  const at=state.value==='idle'||state.value==='early'||state.value==='miss'?{x:TIP.x,y:TIP.y+18}:SPOT
  return {left:at.x+'px',top:at.y+'px',opacity:state.value==='idle'||state.value==='result'?0:1}
})
const lineShown=computed(()=>['wait','bite','reel'].includes(state.value))
const lineStyle=computed(()=>{
  const dx=SPOT.x-TIP.x,dy=SPOT.y-4-TIP.y
  return {left:TIP.x+'px',top:TIP.y+'px',width:Math.hypot(dx,dy).toFixed(1)+'px',transform:'rotate('+(Math.atan2(dy,dx)*180/Math.PI).toFixed(2)+'deg)'}
})
const mainText=computed(()=>({idle:'甩竿',cast:'甩出去啦…',wait:'等鱼上钩…',bite:'收竿！',reel:'往上拉…',early:'甩竿',miss:'甩竿',result:'再钓一竿'})[state.value])
const tip=computed(()=>({idle:'点「甩竿」，浮漂一沉就马上收竿',cast:'',wait:'别急，浮漂整个沉下去再收',bite:'快！',reel:'',early:'太心急啦，鱼被吓跑了',miss:'慢了一点，鱼跑掉了',result:''})[state.value])
function ripple(x,y,big){const id=++rippleId;ripples.value=[...ripples.value.slice(-4),{id,big,style:{left:x+'px',top:y+'px'}}];later(()=>ripples.value=ripples.value.filter(r=>r.id!==id),1300)}
function say(text,ms){bubbleText.value=text;later(()=>{if(bubbleText.value===text)bubbleText.value=''},ms||1800)}
function tapMain(){
  const s=state.value
  // 刚吓跑、刚跑掉的那一下手还没停：0.6 秒内再点不算，免得马上又甩出去
  if((s==='early'||s==='miss') && Date.now()<calmUntil)return
  if(s==='idle'||s==='early'||s==='miss'){cast();return}
  if(s==='result'){again();return}
  if(s==='wait'){
    // 浮漂还没沉：鱼被吓跑
    clearAll();nibbling.value=false;state.value='early';calmUntil=Date.now()+600;play('miss',{volume:.5});ripple(SPOT.x,SPOT.y)
    say('哎呀，太心急了～');return
  }
  if(s==='bite'){
    const react=Date.now()-biteAt
    clearAll();state.value='reel';buzz('medium');play('reel')
    waiting=true;emit('reel',react)
  }
}
function cast(){
  // 今天厨房的鱼放满了也照样能钓（钓到的放生、记进图鉴），结果卡上会说
  clearAll();state.value='cast';nibbling.value=false;bubbleText.value='';play('cast')
  later(()=>{state.value='wait';ripple(SPOT.x,SPOT.y);play('pop',{volume:.4});waitForFish()},700)
}
// 等 2–5 秒；中间可能先轻轻碰一下（假的，别上当）
function waitForFish(){
  const wait=2000+Math.random()*3000
  if(Math.random()<.55){
    const at=600+Math.random()*(wait-1100)
    later(()=>{if(state.value!=='wait')return;nibbling.value=true;ripple(SPOT.x,SPOT.y);buzz('light');later(()=>nibbling.value=false,380)},at)
  }
  later(bite,wait)
}
function bite(){
  if(state.value!=='wait')return
  state.value='bite';biteAt=Date.now();nibbling.value=false
  ripple(SPOT.x,SPOT.y,true);later(()=>ripple(SPOT.x,SPOT.y,true),220);buzz('heavy');play('bite')
  // 服务器只认 1.2 秒内收竿；页面留一点余量，1.1 秒后算跑掉
  later(()=>{if(state.value!=='bite')return;state.value='miss';calmUntil=Date.now()+600;play('miss',{volume:.6});say('跑掉了……下次快一点！')},1100)
}
// 服务器给了结果
watch(()=>props.result,r=>{
  if(!waiting||!r||r.pending)return
  waiting=false
  if(r.failed){state.value='idle';return}
  ripple(SPOT.x,SPOT.y,true)
  later(()=>{state.value='result';play(r.junk?'miss':'catch');buzz(r.first&&!r.junk?'heavy':'medium')},350)
})
const RARE=['koi','gold']
const card=computed(()=>{
  const r=props.result
  if(!r||r.pending||r.failed||!r.kind)return null
  const tags=[]
  if(r.junk)tags.push('逗你玩 · 幸运草 +'+(r.grass||1))
  else{
    if(r.first)tags.push('第一次钓到！幸运草 +'+(r.grass||3))
    if(r.best)tags.push('新纪录')
    tags.push(r.kept?'放进厨房了 · 今天还能放 '+fishLeft.value+' 条':r.pantryFull?'厨房的鱼放满 30 条了，先做几道菜 · 这条放生啦':'今天厨房的鱼够了，放生啦')
  }
  if(r.quick && !r.junk)tags.push('手好快！')
  return {src:asset('game/fish-'+r.kind),title:r.junk?'钓上来一只旧靴子':'钓到'+r.name+'！',sub:r.junk?'谁把靴子丢进池塘里了……':r.cm+' 厘米',tags,rare:RARE.includes(r.kind),junk:r.junk}
})
function again(){if(state.value==='result')cast()}
function close(){if(state.value==='reel'){uni.showToast({title:'稍等一下，鱼快拉上来了',icon:'none'});return}clearAll();emit('close')}
onUnmounted(clearAll)
</script>
<style scoped>
.pond-care{display:block;margin:5px 0;color:#5b4832;background:#fff8e4e8;border-radius:9px;padding:5px 9px;font-size:12px;line-height:1.45}

.pond-veil{position:absolute;left:0;top:0;width:100%;height:100%;z-index:7;overflow:hidden;background:#7cc0d8}
.pond-veil button{margin:0;padding:0;border:0;line-height:1.3;background:transparent}.pond-veil button::after{border:none}
.pond-stage{position:absolute;left:0;top:0;width:100%;height:100%}
.pond-bg{position:absolute;left:0;top:0;width:100%;height:100%}
.pond-head{position:absolute;left:0;right:0;top:0;z-index:4;display:flex;align-items:center;gap:8px;padding:calc(var(--status-bar-height, 0px) + 10px) 12px 8px}
/* #ifdef MP-WEIXIN */
.pond-head{padding-right:104px}
/* #endif */
.pond-back{flex-shrink:0;white-space:nowrap;padding:7px 12px!important;border-radius:16px!important;background:#fffaf0e6!important;color:#5a3a1c;font-size:14px;font-weight:800;box-shadow:0 2px 6px #2a3a2a33}
.pond-chips{display:flex;flex-wrap:wrap;gap:6px}.chip{padding:4px 9px;border-radius:12px;background:#fffaf0d9;color:#5a4a32;font-size:12px;font-weight:700}
.water-hit{position:absolute;left:0;top:28%;width:100%;height:40%;z-index:1}
.fisher{position:absolute;z-index:2;transform-origin:30% 95%;filter:drop-shadow(0 6px 6px #1a3a3a40);pointer-events:none}
.fisher.cast{animation:fisher-cast .7s ease-out}.fisher.pull{animation:fisher-pull .5s ease-out}
.line{position:absolute;z-index:2;height:1.4px;background:#fffffff0;transform-origin:0 50%;box-shadow:0 0 1px #2a3a3a80;pointer-events:none}
.bobber-wrap{position:absolute;z-index:3;width:16px;height:22px;margin:-16px 0 0 -8px;pointer-events:none;transition:left .65s cubic-bezier(.3,.7,.4,1),top .65s cubic-bezier(.2,-.6,.5,1),opacity .2s}
.bobber{width:16px;height:22px;border-radius:50% 50% 45% 45%;background:linear-gradient(#e64a3a 0 48%,#fff 48%);box-shadow:0 1px 2px #1a2a2a66;overflow:hidden}
.bobber-top{width:4px;height:6px;margin:-3px auto 0;border-radius:2px;background:#3a2a1a}
.b-wait .bobber{animation:float 1.6s ease-in-out infinite}
.nibble .bobber{animation:nibble .38s ease-in-out}
.b-bite .bobber{animation:sink .5s ease-in forwards}
.b-reel .bobber{animation:none;transform:translateY(-6px)}
.ripple{position:absolute;z-index:1;width:30px;height:10px;margin:-5px 0 0 -15px;border:2px solid #ffffffd0;border-radius:50%;animation:ripple 1.2s ease-out forwards;pointer-events:none}
.ripple.big{width:44px;height:14px;margin:-7px 0 0 -22px;border-width:2.5px}
.say{position:absolute;z-index:3;padding:6px 10px;border-radius:12px;background:#fffaf0f2;color:#5a3a1c;font-size:13px;font-weight:700;box-shadow:0 2px 6px #2a3a2a33;animation:pop-in .25s ease-out}
.pond-dock{position:absolute;left:0;right:0;bottom:0;z-index:4;display:flex;flex-direction:column;align-items:center;gap:8px;padding:10px 20px calc(16px + env(safe-area-inset-bottom));background:linear-gradient(transparent,#2a1a0a55 40%)}
.pond-tip{min-height:18px;font-size:13px;font-weight:700;color:#fffaf0;text-shadow:0 1px 3px #2a1a0a}
.main{width:72%;height:50px;border-radius:25px!important;background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;font-size:18px;font-weight:900;line-height:50px!important;box-shadow:0 3px 0 #b5621a}
.main.wait{background:linear-gradient(#8fb4c8,#6a92aa)!important;box-shadow:0 3px 0 #4a6a80}
.main.hot{background:linear-gradient(#ff7a5a,#e0402a)!important;box-shadow:0 3px 0 #a02a1a;animation:hot .3s ease-in-out infinite alternate}
.main[disabled]{opacity:.75}
.book-btn{padding:5px 14px!important;border-radius:14px!important;background:#fffaf0d9!important;color:#5a3a1c;font-size:13px;font-weight:700}
.catch-layer{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;background:rgba(20,40,50,.45);animation:fade .25s ease-out}
.splash-ring{position:absolute;left:50%;top:46%;width:300px;height:300px;margin:-150px 0 0 -150px;border-radius:50%;background:radial-gradient(circle,#ffffff50,transparent 65%);animation:glow 2s ease-in-out infinite}
.catch-card{position:relative;width:250px;box-sizing:border-box;padding:16px 16px 14px;border-radius:22px;background:#fffaf0;display:flex;flex-direction:column;align-items:center;box-shadow:0 10px 30px #00000055;animation:card-in .5s cubic-bezier(.3,1.5,.5,1) both}
.catch-card.rare{box-shadow:0 0 0 4px #ffd34d,0 10px 30px #00000055}
.catch-img{width:130px;height:130px;filter:drop-shadow(0 4px 4px #1a3a4a40);animation:jump-out .7s cubic-bezier(.3,1.4,.5,1) both}
.catch-img.boot{animation:jump-out .7s cubic-bezier(.3,1.4,.5,1) both,wobble 1s .7s ease-in-out}
.catch-name{margin-top:6px;font-size:19px;font-weight:900;color:#1f5a7a}.catch-cm{margin-top:2px;font-size:14px;color:#6a7a7a}
.tags{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-top:10px}.tag{padding:3px 9px;border-radius:10px;background:#e6f2f0;color:#2a6a5a;font-size:12px;font-weight:700}
.catch-btns{display:flex;gap:10px;margin-top:14px}
.catch-btns .go{width:120px;height:40px;border-radius:20px!important;background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;font-size:15px;font-weight:900;line-height:40px}
.catch-btns .ghost{width:76px;height:40px;border-radius:20px!important;background:#eef2ee!important;color:#4a5a4a;font-size:14px;font-weight:700;line-height:40px}
.book-veil{position:absolute;inset:0;z-index:8;background:rgba(20,30,30,.45);display:flex;align-items:flex-end}
.veil-hit{position:absolute;left:0;top:0;width:100%;height:100%}
.book{position:relative;z-index:1;width:100%;box-sizing:border-box;padding:18px 18px calc(18px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:#f4f8f2;animation:sheet .3s ease-out}
.book-head{display:flex;align-items:center;justify-content:space-between}.book-title{font-size:18px;font-weight:900;color:#1f4a5a}
.book-close{padding:6px 12px!important;border-radius:14px!important;background:#e2ece6!important;color:#3a5a4a;font-size:13px}
.book-scroll{max-height:68vh;margin-top:12px}
.book-grid{display:flex;flex-wrap:wrap;gap:10px 0}
.book-cell{width:50%;box-sizing:border-box;padding:4px;display:flex;flex-direction:column;align-items:center}
.book-img{width:78px;height:78px;filter:brightness(0) opacity(.2)}.book-cell.got .book-img{filter:drop-shadow(0 3px 3px #1a3a4a30)}
.book-name{margin-top:3px;font-size:14px;font-weight:800;color:#8a9a94}.book-cell.got .book-name{color:#1f4a5a}
.book-n{font-size:11px;color:#7a8a84;text-align:center}
.book-tip{display:block;margin-top:12px;font-size:12px;line-height:1.6;color:#6a7a74}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(3px)}}
@keyframes nibble{0%,100%{transform:translateY(0)}40%{transform:translateY(6px)}}
@keyframes sink{0%{transform:translateY(0)}35%{transform:translateY(10px)}100%{transform:translateY(16px);opacity:.35}}
@keyframes ripple{from{transform:scale(.4);opacity:1}to{transform:scale(2.6);opacity:0}}
@keyframes fisher-cast{0%{transform:rotate(0)}30%{transform:rotate(-6deg)}70%{transform:rotate(4deg)}100%{transform:rotate(0)}}
@keyframes fisher-pull{0%{transform:rotate(0)}40%{transform:rotate(-8deg) translateY(-4px)}100%{transform:rotate(0)}}
@keyframes hot{from{transform:scale(1)}to{transform:scale(1.05)}}
@keyframes pop-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}@keyframes glow{0%,100%{opacity:.6}50%{opacity:1}}
@keyframes card-in{from{opacity:0;transform:translateY(40px) scale(.7)}to{opacity:1;transform:none}}
@keyframes jump-out{0%{transform:translateY(60px) scale(.4) rotate(-30deg);opacity:0}60%{transform:translateY(-16px) scale(1.08) rotate(8deg);opacity:1}100%{transform:none}}
@keyframes wobble{0%,100%{transform:rotate(0)}25%{transform:rotate(-8deg)}75%{transform:rotate(8deg)}}
@keyframes sheet{from{transform:translateY(30%)}to{transform:none}}
@media(prefers-reduced-motion:reduce){.b-wait .bobber,.main.hot,.splash-ring{animation:none}}
</style>
