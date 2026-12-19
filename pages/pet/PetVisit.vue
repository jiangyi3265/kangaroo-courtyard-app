<template>
  <!-- 11-30 去旅伴家串门（主人选「去好友家串门」）：看 TA 的小农场，帮 TA 浇水、留一份礼物、留句暗号；TA 打开小窝会在信箱里看到 -->
  <view class="v-veil">
    <!-- 这一层不让手指拖动（后面的房子别跟着动）；选礼物、选暗号是单独一层，里面能上下滑 -->
    <view class="v-stage" @touchmove.stop.prevent="noop">
      <image webp class="v-bg" :src="asset('game/field')" mode="aspectFill"/>
      <view class="v-head">
        <button class="v-back" @click="$emit('close')">‹ 回家</button>
        <view class="v-name"><text class="v-title">{{ name }}的小窝</text><view class="v-sub"><template v-for="(b,i) in subBits" :key="i"><text v-if="i"> · </text><text class="v-bit">{{ b }}</text></template></view></view>
      </view>
      <view class="v-friend" :class="{hop:cheer}"><image webp class="v-pet" :style="petSize" :src="asset('life/'+(peer?.phase??[1,3,5][peer?.stage??1]))" mode="aspectFit"/>
        <view v-if="line || message" class="v-say">{{ line || message }}</view></view>
      <view class="plots">
        <view v-for="t in tiles" :key="t.i" class="plot" :class="t.cls">
          <image v-if="t.crop" webp class="crop" :src="asset('game/'+t.crop)" mode="aspectFit"/>
          <text v-if="t.thirsty" class="thirst">渴</text>
          <view v-if="t.splash" class="drops"/>
        </view>
      </view>
      <view v-if="flying" class="fly-gift"><image webp class="fly-img" :src="asset('game/parcel')" mode="aspectFit"/></view>
      <view class="v-dock">
        <text class="v-tip">{{ tip }}</text>
        <view class="v-btns">
          <button class="vb" :class="{off:!canHelp}" @click="help"><image webp class="vb-img" :src="asset('game/can')" mode="aspectFit"/><text>{{ helped?'今天浇过了':'帮 TA 浇水' }}</text></button>
          <button class="vb" :class="{off:presented}" @click="openGift"><image webp class="vb-img" :src="asset('game/parcel')" mode="aspectFit"/><text>{{ presented?'礼物送过了':'留一份礼物' }}</text></button>
          <button class="vb" @click="choose='note'"><image webp class="vb-img" :src="asset('envelope')" mode="aspectFit"/><text>留句暗号</text></button>
        </view>
        <button class="tree-link" @click="$emit('tree')">去看你们的友谊树 ›</button>
      </view>
    </view>
    <!-- 选礼物 / 选暗号（微信的选项框最多 6 个，暗号有 8 句，所以自己画一个） -->
    <view v-if="choose" class="pick-veil">
      <view class="veil-hit" @touchmove.stop.prevent="noop" @click="choose=''"/>
      <view class="pick">
        <view @touchmove.stop.prevent="noop"><text class="pick-title">{{ choose==='gift'?'给 '+name+' 留一份礼物':'留一句暗号 · 2 棵幸运草' }}</text>
        <text class="pick-hint">{{ choose==='gift'?'每天能给每位旅伴留一份，TA 打开信箱就能拆':'暗号会写在你们的友谊树上，也寄进 TA 的信箱' }}</text></view>
        <scroll-view scroll-y class="pick-scroll"><view class="pick-list">
          <button v-for="o in options" :key="o.key" class="opt" :class="{off:o.off}" @click="pick(o)">
            <image v-if="o.src" webp class="opt-img" :src="o.src" mode="aspectFit"/><text class="opt-text">{{ o.text }}</text><text v-if="o.sub" class="opt-sub">{{ o.sub }}</text>
          </button>
        </view></scroll-view>
      </view>
    </view>
  </view>
</template>
<script setup>
import {computed,onUnmounted,ref,watch} from 'vue'
import {asset} from './catalog.js'
import {play} from './sound.js'
const props=defineProps({message:String,peer:Object,info:Object,pet:Object})
const emit=defineEmits(['close','help','present','note','tree'])
const noop=()=>{}
const NOTES=['来蹭饭啦','一起去散步','下次见','你家的菜长得真好','我家袋鼠想你家袋鼠了','下雨记得收衣服','周末一起去旅行吧','给你留了好吃的']
const DISH_NAMES={soup:'胡萝卜浓汤',pancake:'南瓜小饼',grill:'盐烤小鱼',fishsoup:'鲜鱼豆腐汤',salad:'田园沙拉',turnover:'苹果酥',dumpling:'饺子',ginger:'姜饼小人',cake:'草莓奶油蛋糕',tangyuan:'汤圆',zongzi:'粽子',mooncake:'月饼'}
const STAGES=['初生','宝宝','幼童','少年','青年','成年']
const choose=ref(''),cheer=ref(false),line=ref(''),flying=ref(false),wet=ref([])
let timers=[]
const later=(fn,ms)=>timers.push(setTimeout(fn,ms))
const toast=t=>uni.showToast({title:t,icon:'none'})
const id=computed(()=>props.peer?.userId)
const name=computed(()=>props.peer?.name||props.info?.nickname||'旅伴')
const has=(list,v)=>(list||[]).some(x=>Number(x)===Number(v))
const helped=computed(()=>has(props.pet.helpedToday,id.value))
const presented=computed(()=>has(props.pet.presentedToday,id.value))
const subBits=computed(()=>{
  const p=props.peer||{},bits=[STAGES[p.phase??[1,3,5][p.stage??1]]]
  if(p.title)bits.push('「'+p.title+'」')
  if(p.cities)bits.push('去过 '+p.cities+' 座城')
  if(p.recipes)bits.push('会做 '+p.recipes+' 道菜')
  if(props.info?.affinity!=null)bits.push('默契 '+props.info.affinity)
  return bits
})
const petSize=computed(()=>{const s=[.6,.8,1][props.peer?.stage??1]||.8;return {width:Math.round(130*s)+'px',height:Math.round(150*s)+'px'}})
const tiles=computed(()=>(props.peer?.field||[]).map((t,i)=>{
  const watered=t.watered>0||wet.value.includes(i),thirsty=t.planted && !t.ripe && !watered
  return {i,crop:t.planted?(t.ripe?'ripe':'young'):'',thirsty,splash:wet.value.includes(i),
    cls:[!t.open?'locked':t.tilled||t.planted?'soil':'grass',watered && t.planted?'wet':'']}
}))
const thirsty=computed(()=>tiles.value.filter(t=>t.thirsty).length)
const canHelp=computed(()=>!helped.value && thirsty.value>0)
const tip=computed(()=>{
  if(props.peer?.away)return name.value+'的袋鼠出门旅行了，帮 TA 照看一下小农场吧'
  if(!helped.value && thirsty.value)return 'TA 有 '+thirsty.value+' 块地还没浇水，浇了能早 1 小时熟，你也得 2 棵幸运草'
  if(!helped.value)return 'TA 的地现在不用浇水'
  return '谢谢你帮忙！明天再来串门吧'
})
const options=computed(()=>{
  if(choose.value==='note')return NOTES.map(n=>({key:n,text:'「'+n+'」',note:n}))
  const p=props.pet,out=[{key:'grass',text:'3 棵幸运草',sub:'从你的草罐子里拿',src:asset('clovers'),off:(p.grass||0)<3}]
  out.push({key:'fish',text:'一条鲜鱼',sub:'厨房里还有 '+(p.pantry?.fish||0)+' 条',src:asset('game/fish-crucian'),off:!(p.pantry?.fish>0)})
  for(const k of Object.keys(p.dishes||{}))if(p.dishes[k]>0)out.push({key:'dish:'+k,text:DISH_NAMES[k]||k,sub:'你做的，还剩 '+p.dishes[k]+' 份',src:asset('game/dish-'+k)})
  return out
})
function say(text,ms){line.value=text;later(()=>{if(line.value===text)line.value=''},ms||2400)}
function hop(){cheer.value=false;later(()=>cheer.value=true,20);later(()=>cheer.value=false,1500)}
function help(){
  if(helped.value){toast('今天已经帮 TA 浇过水啦');return}
  if(!thirsty.value){toast('TA 的地现在不用浇水');return}
  emit('help')
}
// 今天已经给 TA 留过礼物：不打开选礼物，直接说
function openGift(){
  if(presented.value){toast('今天已经给 TA 留过礼物啦，明天再来');return}
  choose.value='gift'
}
function pick(o){
  if(o.off){toast(o.key==='grass'?'幸运草不够了':'厨房里没有鱼了，先去池塘钓几条');return}
  choose.value=''
  if(o.note)emit('note',o.note);else emit('present',o.key)
}
// 页面告诉我做成了什么：播动画
function done(kind){
  if(kind==='help'){
    const list=tiles.value.filter(t=>t.thirsty).map(t=>t.i);wet.value=[...wet.value,...list];play('splash');say('谢谢你帮我浇水！')
  }else if(kind==='present'){flying.value=true;play('pop');later(()=>{flying.value=false;say('哇，是给我的礼物吗？我会好好收着！')},900)}
  else if(kind==='note'){play('page');say('收到你的暗号啦～')}
  hop()
}
defineExpose({done})
watch(id,()=>{wet.value=[];line.value=''})
onUnmounted(()=>timers.forEach(clearTimeout))
</script>
<style scoped>
.v-veil{position:absolute;left:0;top:0;width:100%;height:100%;z-index:6;overflow:hidden;background:#9cc77a}
.v-veil button{margin:0;padding:0;border:0;line-height:1.3;background:transparent}.v-veil button::after{border:none}
.v-stage{position:absolute;left:0;top:0;width:100%;height:100%}
.v-bg{position:absolute;left:0;top:0;width:100%;height:100%}
.v-head{position:absolute;left:0;right:0;top:0;z-index:3;display:flex;align-items:center;gap:10px;padding:calc(var(--status-bar-height, 0px) + 10px) 12px 8px}
/* #ifdef MP-WEIXIN */
.v-head{padding-right:104px}
/* #endif */
.v-back{flex-shrink:0;white-space:nowrap;padding:7px 12px!important;border-radius:16px!important;background:#fffaf0e6!important;color:#5a3a1c;font-size:14px;font-weight:800;box-shadow:0 2px 6px #2a3a2a33}
.v-name{flex:1;padding:6px 12px;border-radius:14px;background:#fffaf0d9;min-width:0}
.v-title{display:block;font-size:16px;font-weight:900;color:#5a3a1c}.v-sub{display:block;font-size:11px;line-height:1.5;color:#7a6a52}.v-bit{white-space:nowrap}
.v-friend{position:absolute;left:50%;top:21%;z-index:2;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center}
.v-friend.hop .v-pet{animation:hop .5s ease-out 2}
.v-pet{filter:drop-shadow(0 6px 5px #2a3a1a40)}
.v-say{position:absolute;bottom:100%;margin-bottom:4px;white-space:nowrap;padding:6px 10px;border-radius:12px;background:#fffaf0f2;color:#5a3a1c;font-size:13px;font-weight:700;box-shadow:0 2px 6px #2a3a2a33}
.plots{position:absolute;left:8%;right:8%;top:47%;z-index:2;display:flex;flex-wrap:wrap;gap:6px}
.plot{position:relative;width:calc(25% - 4.5px);height:54px;border-radius:10px;display:flex;align-items:center;justify-content:center;box-sizing:border-box}
.plot.grass{background:#8fc46aa0;border:2px dashed #ffffff80}
.plot.locked{background:#6a9a4a60}
.plot.soil{background:linear-gradient(#a8784a,#8a5a32);box-shadow:inset 0 2px 4px #4a2a1260}
.plot.wet{background:linear-gradient(#7a5434,#5e3e22)}
.crop{width:42px;height:42px}
.thirst{position:absolute;right:3px;top:3px;padding:0 4px;border-radius:6px;background:#4aa0d8;color:#fff;font-size:10px;font-weight:800}
.drops{position:absolute;top:-14px;left:50%;width:10px;height:14px;margin-left:-5px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:#5ab0e8;box-shadow:0 1px 2px #1a4a6a50;animation:rain .9s ease-in 2 forwards}
.fly-gift{position:absolute;left:50%;bottom:20%;z-index:4;margin-left:-30px;animation:gift-fly .9s cubic-bezier(.3,.6,.4,1) forwards}
.fly-img{width:60px;height:60px}
.v-dock{position:absolute;left:0;right:0;bottom:0;z-index:3;padding:10px 14px calc(14px + env(safe-area-inset-bottom));background:linear-gradient(transparent,#2a1a0a50 30%)}
.v-tip{display:block;margin-bottom:8px;font-size:13px;font-weight:700;color:#fffaf0;text-align:center;text-shadow:0 1px 3px #2a1a0a}
.v-btns{display:flex;gap:8px}
.vb{flex:1;height:74px;border-radius:16px!important;background:#fffaf0f2!important;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#5a3a1c;font-size:13px;font-weight:800;box-shadow:0 3px 0 #d8c29a}
.vb.off{opacity:.6}.vb-img{width:36px;height:30px;margin-bottom:3px}
.tree-link{display:block;margin:10px auto 0!important;padding:4px 12px!important;color:#fffaf0;font-size:13px;font-weight:700;text-shadow:0 1px 3px #2a1a0a}
.pick-veil{position:absolute;inset:0;z-index:7;background:rgba(35,27,18,.42);display:flex;align-items:flex-end}
.veil-hit{position:absolute;left:0;top:0;width:100%;height:100%}
.pick{position:relative;z-index:1;width:100%;box-sizing:border-box;padding:18px 16px calc(16px + env(safe-area-inset-bottom));border-radius:22px 22px 0 0;background:#fcf8ef}
.pick-title{display:block;font-size:17px;font-weight:900;color:#5a3a1c}.pick-hint{display:block;margin:4px 0 10px;font-size:12px;color:#8a735b}
.pick-scroll{max-height:58vh}
.pick-list{display:flex;flex-direction:column;gap:8px}
.opt{display:flex!important;align-items:center;gap:10px;padding:10px 12px!important;border-radius:14px!important;background:#f3e9d6!important;text-align:left}
.opt.off{opacity:.5}.opt-img{width:40px;height:34px;flex-shrink:0}.opt-text{flex:1;font-size:14px;font-weight:800;color:#4a3a28}.opt-sub{font-size:12px;color:#8a735b}
@keyframes hop{0%,100%{transform:translateY(0)}40%{transform:translateY(-22px)}}
@keyframes rain{from{transform:translateY(-10px);opacity:0}30%{opacity:1}to{transform:translateY(26px);opacity:0}}
@keyframes gift-fly{0%{transform:translateY(0) scale(.6);opacity:0}30%{opacity:1}100%{transform:translateY(-200px) scale(1);opacity:0}}
</style>
