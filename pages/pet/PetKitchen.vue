<template>
  <!-- 11-30 下厨（主人选「下厨做菜」）：农场的菜、果园的苹果、池塘的鱼放进厨房；挑一道菜，看火候点 3 下，做好了喂袋鼠或端给小客人 -->
  <view class="k-veil">
    <view class="veil-hit" @click="close"/>
    <view class="k-card">
      <view class="k-head"><text class="k-title">吃饭</text><button class="k-close" @click="close">收起</button></view>
      <text class="meal-line">{{ message }}</text>
      <view v-if="!cooking" class="meal-actions"><button class="t-pet-meal-apple t-M-pet-PetKitchen-L8" :disabled="away" @click="$emit('simple-meal','feed')">吃苹果 · 2 草</button><button class="t-pet-meal-drink t-M-pet-PetKitchen-L8-2" :disabled="away" @click="$emit('simple-meal','coffee')">喝咖啡 · 2 草</button><button class="t-pet-meal-table t-M-pet-PetKitchen-L8-3" @click="$emit('set-table')">{{ pet.table?.guest?'看看来吃饭的小客人':pet.table?'看看桌上的点心':'为客人摆一盘' }}</button></view>
      <view v-if="fest" class="fest" :class="{done:fest.done}"><text class="fest-name">{{ fest.name }}快乐！</text><text class="fest-text">{{ fest.done?'节日的'+fest.dishName+'已经做过啦，收进了节日纪念':'限定菜谱「'+fest.dishName+'」只有这几天能做，第一次做好送 8 棵幸运草 + 1 张扭蛋券' }}</text></view>
      <view v-if="!pet.kitchenGift" class="gift-bar"><text>第一次进厨房？送你 2 根胡萝卜、1 个南瓜、2 个苹果</text><button class="small-go" @click="$emit('gift')">收下</button></view>
      <!-- 做菜：锅、火、火候条 -->
      <view v-if="cooking" class="stove-box">
        <text class="cook-title">正在做 {{ cooking.name }}</text>
        <view class="stove">
          <image webp class="pot" :class="{boil:round>0}" :src="asset(step==='done'?'game/pot-full':'game/pot')" mode="aspectFit"/>
          <image v-for="d in drops" :key="d.key" webp class="drop" :style="d.style" :src="d.src" mode="aspectFit"/>
          <view v-for="s in 3" :key="'s'+s" class="steam" :class="['st'+s,{on:round>0}]"/>
          <view class="flames"><view v-for="f in 5" :key="f" class="flame" :class="'f'+f"/></view>
        </view>
        <template v-if="step==='heat'">
          <text class="heat-tip">指针走到绿色那一段时点「翻炒」· 第 {{ Math.min(round+1,3) }} / 3 下</text>
          <view class="heat-track"><view class="zone" :style="{left:zone[0]+'%',width:zone[1]+'%'}"/><view :key="round+'-'+run" class="needle-run" :style="{animationDuration:period+'ms'}"><view class="needle"/></view></view>
          <view class="marks"><text v-for="(m,i) in marks" :key="i" class="mark" :class="m?'good':'bad'">{{ m?'正好':'差一点' }}</text></view>
          <button class="go" @click="stir">翻炒</button>
        </template>
        <text v-else-if="step==='wait'" class="heat-tip">出锅啦…</text>
      </view>
      <!-- 做好了 -->
      <view v-if="done" class="done-card">
        <view class="rays"/>
        <image webp class="done-img" :src="asset('game/dish-'+done.dish)" mode="aspectFit"/>
        <text class="done-name">{{ done.name }}</text>
        <text class="stars">{{ '★'.repeat(done.quality)+'☆'.repeat(3-done.quality) }}</text>
        <view class="tags"><text v-if="done.first" class="tag hot">新菜谱！</text><text v-if="done.quality>=3" class="tag">火候刚刚好 · 幸运草 +1</text><text v-if="done.fest" class="tag hot">{{ done.fest }}限定 · 幸运草 +8 · 扭蛋券 +1</text></view>
        <view class="done-btns"><button class="ghost" @click="done=null">收起来</button><button class="go" :disabled="away" @click="feed(done.dish)">{{ away?'等它回家再喂':'喂它吃' }}</button></view>
      </view>
      <template v-if="!cooking && !done">
        <!-- 做好的菜放最上面：进厨房多半是来喂它、摆上桌的，不用翻过 12 道菜谱 -->
        <template v-if="madeDishes.length"><text class="name">做好的菜</text>
        <view v-for="d in madeDishes" :key="d.key" class="made"><image webp class="made-img" :src="d.src" mode="aspectFit"/><view class="made-text"><text class="made-name">{{ d.name }} × {{ d.n }}</text><text class="hint">饱腹 +{{ d.full }}</text></view>
          <button class="small-go" :disabled="away" @click="feed(d.key)">喂它</button><button class="small" @click="$emit('serve','dish:'+d.key)">摆上桌</button></view>
        </template>
        <text class="name">食材</text>
        <view class="pantry"><view v-for="g in pantry" :key="g.key" class="ing"><image webp class="ing-img" :src="g.src" mode="aspectFit"/><text class="ing-n">{{ g.name }} × {{ g.n }}</text></view></view>
        <text class="hint">胡萝卜、南瓜：小农场收获时顺手拔到；苹果：在农场摇果树；鱼：去池塘钓。</text>
        <text class="name">菜谱 {{ learned }} / {{ DISHES.length }}</text>
        <view class="recipes">
          <button v-for="d in recipeCards" :key="d.key" class="recipe" :class="{off:!d.can,locked:d.locked}" @click="pick(d)">
            <image webp class="recipe-img" :class="{unknown:!d.learned}" :src="d.src" mode="aspectFit"/>
            <text class="recipe-name">{{ d.name }}</text>
            <text class="recipe-need">{{ d.need }}</text>
            <text v-if="d.locked" class="recipe-lock">{{ d.lockText }}</text>
          </button>
        </view>
        <template v-if="!madeDishes.length"><text class="name">做好的菜</text>
        <text class="hint">还没有做好的菜。做好的菜能喂袋鼠（饱腹多一大截），也能从冰箱「招待」里摆上桌请小客人吃。</text></template>
      </template>
    </view>
  </view>
</template>
<script setup>
import {computed,getCurrentInstance,onUnmounted,ref,watch} from 'vue'
import {asset} from './catalog.js'
import {play} from './sound.js'
const props=defineProps({message:String,pet:Object,result:Object,active:{type:Boolean,default:true}})
const emit=defineEmits(['close','gift','cook','eat','serve','simple-meal','set-table'])
// 和服务器 PetRules 同一顺序：材料（胡萝卜、南瓜、苹果、鱼）、菜、每道菜要的材料、饱腹
const INGS=[['carrot','胡萝卜','game/ing-carrot'],['pumpkin','南瓜','game/ing-pumpkin'],['apple','苹果','apple'],['fish','鱼','game/fish-crucian']]
const DISHES=[['soup','胡萝卜浓汤'],['pancake','南瓜小饼'],['grill','盐烤小鱼'],['fishsoup','鲜鱼豆腐汤'],['salad','田园沙拉'],['turnover','苹果酥'],
  ['dumpling','饺子'],['ginger','姜饼小人'],['cake','草莓奶油蛋糕'],['tangyuan','汤圆'],['zongzi','粽子'],['mooncake','月饼']]
const RECIPES=[[2,0,0,0],[0,1,1,0],[0,0,0,1],[1,0,0,1],[1,1,1,0],[0,0,3,0],[1,0,0,1],[0,0,2,0],[0,1,2,0],[0,1,1,0],[1,1,0,0],[0,1,1,0]]
const FULL=[20,20,25,30,25,20,30,25,30,25,30,30]
// 节日限定的菜（哪个节日能做）
const FEST_OF={dumpling:'冬至、春节',ginger:'圣诞节',cake:'元旦',tangyuan:'元宵节',zongzi:'端午节',mooncake:'中秋节'}
const away=computed(()=>!!(props.pet.trip||props.pet.batch))
// 做好的菜最多放 30 份（和服务器 PetRules.DISHES_MAX 一样）：放满了先别开火，免得翻炒完才说做不了
const DISHES_MAX=30
const dishTotal=computed(()=>Object.values(props.pet.dishes||{}).reduce((n,v)=>n+(Number(v)||0),0))
const fest=computed(()=>props.pet.festival||null)
const stock=computed(()=>props.pet.pantry||{})
const pantry=computed(()=>INGS.map(([key,name,src])=>({key,name,n:stock.value[key]||0,src:asset(src)})))
const learned=computed(()=>Object.keys(props.pet.recipes||{}).length)
const recipeCards=computed(()=>DISHES.map(([key,name],i)=>{
  const need=RECIPES[i].map((n,j)=>n?INGS[j][1]+n:'').filter(Boolean).join(' ')
  const lack=RECIPES[i].some((n,j)=>(stock.value[INGS[j][0]]||0)<n)
  const festOnly=!!FEST_OF[key],locked=festOnly && fest.value?.dish!==key
  return {key,name,i,need,learned:!!props.pet.recipes?.[key],src:asset('game/dish-'+key),locked,lockText:locked?FEST_OF[key]+'限定':'',can:!lack && !locked}
}))
const madeDishes=computed(()=>DISHES.map(([key,name],i)=>({key,name,n:props.pet.dishes?.[key]||0,full:FULL[i],src:asset('game/dish-'+key)})).filter(d=>d.n>0))
// 做菜：pick → 材料掉进锅里 → 3 下火候 → 交给服务器 → 出锅
const cooking=ref(null),step=ref(''),round=ref(0),marks=ref([]),zone=ref([30,22]),period=ref(1700),drops=ref([]),done=ref(null),run=ref(0)
let timers=[],roundStart=0,waiting=false,paused=false
const inst=getCurrentInstance()
const later=(fn,ms)=>timers.push(setTimeout(fn,ms))
function buzz(type){try{uni.vibrateShort({type:type||'light',fail(){}})}catch(e){}}
const toast=t=>uni.showToast({title:t,icon:'none'})
function pick(d){
  if(d.locked){toast('这是'+d.lockText+'的菜，节日那几天再来做');return}
  if(!d.can){toast('食材不够：要 '+d.need);return}
  if(cooking.value)return
  if(dishTotal.value>=DISHES_MAX){toast('做好的菜满 '+DISHES_MAX+' 份了，先喂它吃掉一些');return}
  cooking.value=d;step.value='drop';round.value=0;marks.value=[];done.value=null
  // 用到的材料一个个掉进锅里
  const list=[];RECIPES[d.i].forEach((n,j)=>{for(let k=0;k<n;k++)list.push(INGS[j][2])})
  drops.value=list.map((src,k)=>({key:k,src:asset(src),style:{left:(38+((k*17)%28))+'%',animationDelay:(k*.22).toFixed(2)+'s'}}))
  list.forEach((_,k)=>later(()=>play('pop',{volume:.45,rate:1+k*.08}),k*220+380))
  later(()=>{drops.value=[];step.value='heat';play('sizzle',{volume:.5});nextRound()},list.length*220+700)
}
function nextRound(){
  // 越往后指针走得越快、绿色那段越窄
  period.value=[1700,1400,1150][round.value]||1150
  const w=[24,20,17][round.value]||17
  zone.value=[12+Math.round(Math.random()*(76-w)),w]
  startClock()
}
// 新一轮的指针画到屏幕上、从头开始走以后才开始计时（不然指针看着和算的不在一个位置）
function startClock(){
  roundStart=0
  const at=()=>{if(!paused && step.value==='heat')roundStart=Date.now()}
  if(inst?.proxy?.$nextTick)inst.proxy.$nextTick(at);else setTimeout(at,0)
}
// 指针来回走一趟是 period 毫秒（和 CSS 动画一样）：按点下去的时刻算它在哪
function needleAt(){const t=(Date.now()-roundStart)%period.value,h=period.value/2;return 100*(t<h?t/h:2-t/h)}
function stir(){
  if(step.value!=='heat'||!roundStart)return
  // 手指点下去到算出来有一点点延迟：绿色段两边各多放 4%
  const at=needleAt(),good=at>=zone.value[0]-4 && at<=zone.value[0]+zone.value[1]+4
  marks.value=[...marks.value,good];round.value++
  play(good?'ding':'stir',{volume:good?.6:.5});buzz(good?'medium':'light')
  if(round.value>=3){step.value='wait';waiting=true;play('bubble2',{volume:.8});emit('cook',cooking.value.key,marks.value.filter(Boolean).length);return}
  nextRound()
}
watch(()=>props.result,r=>{
  if(!waiting||!r||r.pending)return
  waiting=false
  if(r.failed){cooking.value=null;step.value='';return}
  step.value='done'
  later(()=>{done.value={...r};cooking.value=null;step.value='';play('chest',{volume:.45});buzz('medium')},900)
})
function feed(key){if(away.value){toast('它出门旅行了，等回家再喂');return}emit('eat',key)}
// 切到后台再回来：这一下重新开始（指针从头走，已经点的几下不变），不白白算错
watch(()=>props.active,a=>{
  if(!a){paused=true;roundStart=0;return}
  if(!paused)return
  paused=false
  if(step.value==='heat'){run.value++;startClock()}
})
function close(){if(step.value==='wait'||step.value==='drop'){toast(step.value==='wait'?'稍等一下，菜快出锅了':'稍等一下，材料正在下锅');return}timers.forEach(clearTimeout);emit('close')}
onUnmounted(()=>timers.forEach(clearTimeout))
</script>
<style scoped>
.meal-line{display:block;color:#735037;font-size:14px;line-height:1.5;padding:5px 2px}.meal-actions{display:flex;flex-wrap:wrap;gap:6px}.meal-actions button{padding:7px 10px;border-radius:12px;background:#e8dec4;color:#433827;font-size:12px}

.k-veil{position:absolute;inset:0;z-index:7;background:rgba(35,27,18,.42);display:flex;align-items:flex-end}
.veil-hit{position:absolute;left:0;top:0;width:100%;height:100%}
.k-veil button{margin:0;padding:0;border:0;line-height:1.3;background:transparent}.k-veil button::after{border:none}
.k-card{position:relative;z-index:1;box-sizing:border-box;width:100%;max-height:calc(100% - var(--status-bar-height, 0px) - 64px);overflow-y:auto;padding:18px 18px calc(18px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:#fcf8ef;color:#473c2c;animation:sheet-in .32s cubic-bezier(.3,1.2,.5,1)}
.k-head{display:flex;align-items:center;justify-content:space-between}.k-title{font-size:19px;font-weight:900;color:#6a3a1c}
.k-close{padding:6px 12px!important;border-radius:14px!important;background:#f1e4cc!important;color:#6a5238;font-size:13px}
.fest{margin:10px 0 2px;padding:10px 12px;border-radius:14px;background:linear-gradient(90deg,#ffe0c2,#ffeed6);border:1.5px dashed #e0703a}
.fest.done{background:#f1ecdf;border-color:#c9b48f}
.fest-name{display:block;font-size:15px;font-weight:900;color:#b4452f}.fest-text{display:block;margin-top:2px;font-size:12px;line-height:1.55;color:#7a5a3a}
.gift-bar{display:flex;align-items:center;gap:10px;margin:10px 0 4px;padding:10px 12px;border-radius:14px;background:#fff1c9;font-size:13px;color:#6a4a20;font-weight:700}
.gift-bar text{flex:1}
.name{display:block;margin:14px 0 8px;font-size:15px;font-weight:800;color:#4a3a28}
.hint{display:block;font-size:12px;line-height:1.6;color:#8a735b}
.pantry{display:flex;padding:10px 4px;border-radius:14px;background:#f3e6cf}
.ing{width:25%;display:flex;flex-direction:column;align-items:center}.ing-img{width:42px;height:42px;filter:drop-shadow(0 2px 2px #4a2a1230)}.ing-n{margin-top:3px;font-size:12px;font-weight:700;color:#5a3f26}
.recipes{display:flex;flex-wrap:wrap;gap:10px 0;justify-content:space-between}
.recipe{position:relative;width:31.5%;box-sizing:border-box;padding:8px 4px 8px!important;border-radius:14px!important;background:#fff6e4!important;display:flex;flex-direction:column;align-items:center;box-shadow:0 2px 0 #ead7b2}
.recipe:active{transform:scale(.96)}
.recipe.off{background:#f4eee2!important;box-shadow:none}.recipe.off .recipe-img{opacity:.55}
.recipe-img{width:64px;height:52px}.recipe-img.unknown{filter:grayscale(1) opacity(.45)}
.recipe-name{margin-top:3px;font-size:13px;font-weight:800;color:#4a3a28}.recipe-need{margin-top:1px;font-size:11px;color:#8a735b;text-align:center}
.recipe-lock{position:absolute;right:4px;top:4px;padding:1px 5px;border-radius:7px;background:#e0703a;color:#fff;font-size:10px;font-weight:800}
.made{display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid #eadfca}
.made-img{width:52px;height:42px;flex-shrink:0}.made-text{flex:1;min-width:0}.made-name{display:block;font-size:14px;font-weight:800;color:#4a3a28}
.small-go{padding:6px 12px!important;border-radius:14px!important;background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;font-size:13px;font-weight:800}
.small{padding:6px 12px!important;border-radius:14px!important;background:#efe5d1!important;color:#5a4a32;font-size:13px;font-weight:700}
.small-go[disabled],.go[disabled]{opacity:.55}
.stove-box{display:flex;flex-direction:column;align-items:center;margin-top:10px}
.cook-title{font-size:16px;font-weight:900;color:#6a3a1c}
.stove{position:relative;width:220px;height:190px;margin-top:6px}
.pot{position:absolute;left:30px;bottom:34px;width:160px;height:128px;z-index:2;transform-origin:50% 100%}
.pot.boil{animation:boil .5s ease-in-out infinite alternate}
.drop{position:absolute;top:-10px;width:40px;height:40px;z-index:3;animation:drop .7s cubic-bezier(.5,0,.8,.6) both}
.flames{position:absolute;left:50px;right:50px;bottom:10px;height:34px;display:flex;justify-content:space-around;align-items:flex-end;border-radius:6px;background:linear-gradient(#4a3a30,#2a1f18)}
.flame{width:14px;height:22px;margin-bottom:22px;border-radius:50% 50% 40% 40%;background:radial-gradient(circle at 50% 75%,#ffe27a,#ff8a2a 55%,#e8452a);animation:flick .35s ease-in-out infinite alternate}
.f2,.f4{height:18px;animation-delay:-.15s}.f3{height:26px;animation-delay:-.25s}
.steam{position:absolute;bottom:150px;width:18px;height:18px;border-radius:50%;background:#ffffffb0;opacity:0}
.steam.on{animation:steam 1.6s ease-out infinite}.st1{left:80px}.st2{left:105px;animation-delay:-.5s!important}.st3{left:130px;animation-delay:-1s!important}
.heat-tip{display:block;margin:4px 0 8px;font-size:13px;font-weight:700;color:#7a5a3a;text-align:center}
.heat-track{position:relative;width:260px;height:22px;border-radius:11px;background:linear-gradient(90deg,#ffd27a,#ff9a4a 60%,#e8452a);box-shadow:inset 0 1px 3px #6a3a1a55;overflow:hidden}
.zone{position:absolute;top:0;bottom:0;background:#6fcf5a;box-shadow:0 0 0 2px #ffffffa0 inset}
.needle-run{position:absolute;left:0;top:0;width:100%;height:100%;animation:sweep 1.7s linear infinite}
.needle{position:absolute;left:0;top:-2px;width:4px;height:26px;margin-left:-2px;border-radius:2px;background:#3a2a1a;box-shadow:0 0 0 1.5px #fff}
.marks{display:flex;gap:8px;min-height:22px;margin:8px 0}.mark{padding:2px 9px;border-radius:10px;font-size:12px;font-weight:800}.mark.good{background:#dff3d4;color:#3a7a2a}.mark.bad{background:#f6e2d6;color:#a0523a}
.go{display:block;width:180px;height:44px;border-radius:22px!important;background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;font-size:16px;font-weight:900;line-height:44px!important;box-shadow:0 3px 0 #b5621a}
.done-card{position:relative;display:flex;flex-direction:column;align-items:center;margin-top:8px;padding:14px 10px 16px;border-radius:20px;background:#fff6e4;overflow:hidden}
.rays{position:absolute;left:50%;top:70px;width:360px;height:360px;margin:-180px 0 0 -180px;border-radius:50%;background:repeating-conic-gradient(#ffe7a040 0 10deg,transparent 10deg 20deg);animation:rays 9s linear infinite;pointer-events:none}
.done-img{position:relative;width:140px;height:112px;filter:drop-shadow(0 4px 4px #4a2a1238);animation:pop-in .55s cubic-bezier(.3,1.6,.5,1)}
.done-name{position:relative;margin-top:6px;font-size:20px;font-weight:900;color:#7a3a14}.stars{position:relative;margin-top:2px;font-size:18px;letter-spacing:3px;color:#f0a020}
.tags{position:relative;display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-top:8px}.tag{padding:3px 9px;border-radius:10px;background:#f1e4cc;color:#6a4a2c;font-size:12px;font-weight:700}.tag.hot{background:#ffd9b0;color:#a0401a}
.done-btns{position:relative;display:flex;gap:10px;margin-top:14px}.done-btns .go{width:130px}
.done-btns .ghost{width:96px;height:44px;border-radius:22px!important;background:#efe5d1!important;color:#5a4a32;font-size:15px;font-weight:700;line-height:44px}
@keyframes sheet-in{from{transform:translateY(40%);opacity:.4}to{transform:none;opacity:1}}
@keyframes sweep{0%{transform:translateX(0)}50%{transform:translateX(100%)}100%{transform:translateX(0)}}
@keyframes boil{from{transform:scale(1,1)}to{transform:scale(1.02,.98) translateY(1px)}}
@keyframes drop{0%{transform:translateY(-30px) rotate(-20deg);opacity:0}30%{opacity:1}100%{transform:translateY(90px) rotate(30deg) scale(.7);opacity:0}}
@keyframes flick{from{transform:scaleY(.85)}to{transform:scaleY(1.12)}}
@keyframes steam{0%{opacity:0;transform:translateY(0) scale(.6)}30%{opacity:.8}100%{opacity:0;transform:translateY(-60px) scale(1.6)}}
@keyframes rays{to{transform:rotate(360deg)}}
@keyframes pop-in{from{opacity:0;transform:scale(.3)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.pot.boil,.flame,.rays,.steam.on{animation:none}}
</style>
