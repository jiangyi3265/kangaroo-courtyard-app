<template>
  <!-- 11-30 扭蛋机（主人：「做成小游戏」）：拧旋钮 → 机器晃、扭蛋滚出来 → 点开扭蛋看看是什么。每天免费 1 次，之后用扭蛋券 -->
  <view class="gacha-veil">
    <view class="veil-hit" @click="close"/>
    <view class="gacha-card">
      <view class="g-head"><text class="g-title">幸运扭蛋机</text><button class="g-close" @click="close">收起</button></view><text class="pond-care">{{ message }}</text>
      <view class="chips"><text class="chip" :class="{hot:free}">{{ free?'今天免费扭 1 次':'今天的免费次数用过了' }}</text><text class="chip">扭蛋券 × {{ tickets }}</text></view>
      <view class="machine-box">
        <view class="machine" :class="{shake:state==='turning'}">
          <image webp class="machine-img" :src="asset('game/gacha')" mode="aspectFit"/>
          <view class="glint"/>
          <button class="knob" :class="{spin:state==='turning',nudge:state==='idle' && canSpin}" aria-label="拧一下旋钮" @click="turn"/>
        </view>
        <view v-if="state==='drop' || state==='ready'" class="capsule" :class="[tone,state]" @click="openCapsule"><image webp class="capsule-img" :src="asset('game/capsule')" mode="aspectFit"/></view>
        <text v-if="state==='ready'" class="tap-tip">点一下扭蛋，打开看看</text>
      </view>
      <button class="turn" :disabled="state!=='idle'" @click="turn">{{ turnText }}</button>
      <text class="name">小摆件收藏 {{ owned.length }} / {{ FIGS.length }}</text>
      <view class="shelf"><view v-for="f in FIGS" :key="f[0]" class="slot" :class="{got:owned.includes(f[0])}"><image webp class="slot-img" :src="asset('game/fig-'+f[0])" mode="aspectFit"/><text class="slot-name">{{ owned.includes(f[0])?f[1]:'？' }}</text></view></view>
      <text class="hint">扭到重复的小摆件会换成 3 棵幸运草。扭蛋券：每次旅行带回 1 张，小麻雀、兔子邻居有时也会送。</text>
    </view>
    <view v-if="state==='open' && view" class="prize-layer" @click="closePrize">
      <view class="rays"/>
      <image webp class="opened" :src="asset('game/capsule-open')" mode="aspectFit"/>
      <view class="prize-card" :class="{big:view.big}">
        <view class="prize-pic"><image v-if="view.src" webp class="prize-img" :src="view.src" mode="aspectFit"/><k-icon v-else legacy :name="view.icon" :size="64" color="#e0a020"/></view>
        <text class="prize-name">{{ view.title }}</text><text class="prize-sub">{{ view.sub }}</text>
        <button class="take" @click="closePrize">收下</button>
      </view>
    </view>
  </view>
</template>
<script setup>
import {computed,onUnmounted,ref,watch} from 'vue'
import {asset} from './catalog.js'
const props=defineProps({message:String,pet:Object,failSeq:Number})
const emit=defineEmits(['close','spin'])
// 和服务器 PetRules.FIGURES 同一顺序
const FIGS=[['pinecone','小松果'],['mushroom','蘑菇灯'],['shell','粉贝壳'],['pinwheel','纸风车'],['snowman','小雪人'],['lantern','红灯笼'],['boat','纸船'],['balloon','热气球']]
// idle 等着拧 → turning 拧旋钮、机器晃 → drop 扭蛋滚出来 → ready 等着点开 → open 看奖品
const state=ref('idle')
const free=computed(()=>props.pet.gachaFree!==false)
const tickets=computed(()=>props.pet.tickets??props.pet.stock?.ticket??0)
// 扭到新摆件时，打开扭蛋之前收藏架上先不亮（不剧透）
const owned=computed(()=>{
  const all=props.pet.figures||[],p=props.pet.lastGacha
  if(['turning','drop','ready'].includes(state.value) && p?.kind==='figure' && !p.dup)return all.filter(f=>f!==p.figure)
  return all
})
const canSpin=computed(()=>free.value||tickets.value>0)
const turnText=computed(()=>state.value==='turning'?'咔啦咔啦…':state.value!=='idle'?'点开扭蛋看看':free.value?'免费扭一次':tickets.value>0?'用 1 张扭蛋券扭一次':'没有扭蛋券了')
let timers=[],turnedAt=0,waiting=false
const later=(fn,ms)=>timers.push(setTimeout(fn,ms))
function buzz(type){try{uni.vibrateShort({type:type||'light',fail(){}})}catch(e){}}
function turn(){
  if(state.value!=='idle')return
  if(!canSpin.value){uni.showToast({title:'没有扭蛋券了。每次旅行会带回 1 张，小客人有时也送',icon:'none'});return}
  state.value='turning';turnedAt=Date.now();waiting=true;buzz('light')
  later(()=>buzz('light'),300);later(()=>buzz('light'),600)
  emit('spin')
}
// 服务器给了结果：等旋钮转完一圈，扭蛋从出口滚出来
watch(()=>props.pet.lastGacha?.at,(at,old)=>{
  if(!waiting || !at || at===old)return
  waiting=false
  later(()=>{state.value='drop';buzz('medium');later(()=>{if(state.value==='drop')state.value='ready'},900)},Math.max(0,1100-(Date.now()-turnedAt)))
})
watch(()=>props.failSeq,()=>{if(waiting){waiting=false;state.value='idle'}})
const prize=computed(()=>props.pet.lastGacha||null)
// 扭蛋壳的颜色：新摆件粉色、大奖金色、其他薄荷绿/天蓝
const tone=computed(()=>{const p=prize.value;if(!p)return '';if(p.big||p.complete)return 'tone-gold';if(p.kind==='figure' && !p.dup)return '';return p.kind==='seeds'||p.kind==='grass'?'tone-mint':'tone-blue'})
function openCapsule(){if(state.value!=='ready')return;state.value='open';buzz('medium')}
function closePrize(){if(state.value==='open')state.value='idle'}
function close(){if(state.value==='turning'||state.value==='drop'){uni.showToast({title:'稍等一下，扭蛋快出来了',icon:'none'});return}emit('close')}
const view=computed(()=>{
  const p=prize.value;if(!p)return null
  if(p.kind==='figure'){
    const n=owned.value.length
    return {src:asset('game/fig-'+p.figure),title:p.name||'小摆件',sub:p.dup?'已经有这个啦，换成 '+(p.n||3)+' 棵幸运草':p.complete?'8 个小摆件集齐啦！':'新的小摆件！收藏 '+n+' / '+FIGS.length,big:!p.dup}
  }
  if(p.kind==='grass')return {src:asset('clovers'),title:'幸运草 × '+p.n,sub:p.big?'大奖！放进厨房的草罐子了':'放进厨房的草罐子了',big:!!p.big}
  if(p.kind==='seeds')return {src:asset('game/seed'),title:'幸运草种子 × '+p.n,sub:'去小农场种下吧'}
  if(p.kind==='speed')return {icon:'zap',title:'加速卡 × 1',sub:'袋鼠旅行时用它，能让它马上回家'}
  if(p.kind==='snack')return {src:asset('pastry'),title:'蜂蜜小蛋糕',sub:'袋鼠吃得饱饱的（饱腹 +'+(p.n||20)+'）'}
  return {icon:'gift',title:'一份小礼物',sub:''}
})
onUnmounted(()=>timers.forEach(clearTimeout))
</script>
<style scoped>
.pond-care{display:block;margin:5px 0;color:#5b4832;background:#fff8e4e8;border-radius:9px;padding:5px 9px;font-size:12px;line-height:1.45}

.gacha-veil{position:absolute;inset:0;z-index:7;background:rgba(35,27,18,.42);display:flex;align-items:flex-end}
.veil-hit{position:absolute;left:0;top:0;width:100%;height:100%}
.gacha-veil button{margin:0;padding:0;border:0;line-height:1;background:transparent}.gacha-veil button::after{border:none}
.gacha-card{position:relative;z-index:1;box-sizing:border-box;width:100%;max-height:92%;overflow-y:auto;padding:18px 20px calc(18px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;background:#fcf8ef;color:#473c2c;animation:sheet-in .32s cubic-bezier(.3,1.2,.5,1)}
.g-head{display:flex;align-items:center;justify-content:space-between}.g-title{font-size:19px;font-weight:900;color:#6a3a1c}
.g-close{padding:6px 12px!important;border-radius:14px!important;background:#f1e4cc!important;color:#6a5238;font-size:13px}
.chips{display:flex;gap:8px;margin:10px 0 4px}.chip{padding:4px 10px;border-radius:12px;background:#f1e4cc;color:#6a5238;font-size:12px;font-weight:700}.chip.hot{background:#ffe3a3;color:#8a4a10}
.machine-box{position:relative;height:300px;display:flex;justify-content:center;align-items:flex-start}
.machine{position:relative;height:236px;width:138px;transform-origin:50% 100%}
.machine-img{position:absolute;inset:0;width:100%;height:100%}
.shake{animation:machine-shake .18s linear infinite}
.glint{position:absolute;left:14%;top:14%;width:22%;height:16%;border-radius:50%;background:radial-gradient(ellipse,#ffffffb0,transparent 70%);pointer-events:none;animation:glint 3.2s ease-in-out infinite}
.knob{position:absolute;left:48%;top:71%;width:27%;height:15.8%;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3b0 0%,#f0c24a 38%,#b07a1c 78%);box-shadow:inset 0 -2px 3px #7a4a1088,0 2px 4px #3a210d55}
.knob::after{content:'';position:absolute;left:11%;right:11%;top:39%;height:22%;border-radius:8px;background:linear-gradient(#ffe48a,#c08a24);box-shadow:0 1px 2px #6a3a1066}
.knob.spin{animation:knob-spin 1s cubic-bezier(.5,0,.4,1)}.knob.nudge{animation:knob-nudge 2.4s ease-in-out infinite}
.capsule{position:absolute;left:50%;bottom:0;width:62px;height:62px;margin-left:-31px;z-index:2}
.capsule-img{width:100%;height:100%}
.capsule.drop{animation:capsule-drop .9s cubic-bezier(.3,.6,.4,1) both}.capsule.ready{animation:capsule-wiggle 1.1s ease-in-out infinite}
.tone-gold .capsule-img{filter:hue-rotate(-40deg) saturate(2.4) brightness(1.08)}.tone-mint .capsule-img{filter:hue-rotate(150deg) saturate(1.3)}.tone-blue .capsule-img{filter:hue-rotate(200deg) saturate(1.3)}
.tap-tip{position:absolute;bottom:68px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:4px 10px;border-radius:12px;background:#85552fef;color:#fff8ea;font-size:12px;font-weight:700;animation:tip 1.2s ease-in-out infinite}
.turn{display:block;width:100%;height:46px;margin-top:10px!important;border-radius:23px!important;background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;font-size:16px;font-weight:900;line-height:46px!important;box-shadow:0 3px 0 #b5621a}
.turn[disabled]{opacity:.6}
.name{display:block;margin:16px 0 8px;font-size:15px;font-weight:800;color:#4a3a28}
.shelf{display:flex;flex-wrap:wrap;gap:8px 0;padding:10px 6px 20px;border-radius:14px;background:linear-gradient(to top,#a8703c 0 5px,#c99257 5px 14px,#f3e6cf 14px)}
.slot{width:25%;display:flex;flex-direction:column;align-items:center}.slot-img{width:46px;height:46px;filter:brightness(0) opacity(.18)}.slot.got .slot-img{filter:drop-shadow(0 2px 2px #4a2a1240)}
.slot-name{margin-top:2px;font-size:11px;color:#a8957c}.slot.got .slot-name{color:#6a4a2c;font-weight:700}
.hint{display:block;margin-top:10px;font-size:12px;line-height:1.6;color:#8a735b}
.prize-layer{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(35,22,10,.55);animation:fade-in .25s ease-out}
.rays{position:absolute;left:50%;top:44%;width:520px;height:520px;margin:-260px 0 0 -260px;border-radius:50%;background:repeating-conic-gradient(#fff3b040 0 10deg,transparent 10deg 20deg);animation:rays 9s linear infinite;pointer-events:none}
.opened{position:relative;width:120px;height:120px;margin-bottom:-26px;animation:pop-open .5s cubic-bezier(.3,1.6,.5,1)}
.prize-card{position:relative;width:240px;box-sizing:border-box;padding:18px 16px 16px;border-radius:22px;background:#fffaf0;display:flex;flex-direction:column;align-items:center;box-shadow:0 10px 30px #00000055;animation:prize-in .55s .12s cubic-bezier(.3,1.5,.5,1) both}
.prize-card.big{box-shadow:0 0 0 4px #ffd34d,0 10px 30px #00000055}
.prize-pic{width:110px;height:110px;display:flex;align-items:center;justify-content:center}.prize-img{width:110px;height:110px;filter:drop-shadow(0 4px 4px #4a2a1238)}
.prize-name{margin-top:8px;font-size:20px;font-weight:900;color:#7a3a14}.prize-sub{margin-top:4px;font-size:13px;line-height:1.5;text-align:center;color:#8a735b}
.take{margin-top:14px!important;width:140px;height:42px;border-radius:21px!important;background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;font-size:16px;font-weight:900;line-height:42px!important}
@keyframes sheet-in{from{transform:translateY(40%);opacity:.4}to{transform:none;opacity:1}}
@keyframes machine-shake{0%,100%{transform:rotate(0)}25%{transform:rotate(-1.6deg)}75%{transform:rotate(1.6deg)}}
@keyframes knob-spin{from{transform:translate(-50%,-50%) rotate(0)}to{transform:translate(-50%,-50%) rotate(360deg)}}
@keyframes knob-nudge{0%,70%,100%{transform:translate(-50%,-50%) rotate(0)}78%{transform:translate(-50%,-50%) rotate(-24deg)}88%{transform:translate(-50%,-50%) rotate(8deg)}}
@keyframes glint{0%,100%{opacity:.5}50%{opacity:1}}
@keyframes capsule-drop{0%{opacity:0;transform:translateY(-66px) scale(.45)}22%{opacity:1;transform:translateY(-60px) scale(.5)}55%{transform:translateY(0) scale(1.05,.92)}72%{transform:translateY(-14px) scale(.98,1.03)}86%{transform:translateY(0) scale(1.03,.96)}100%{transform:translateY(0) scale(1)}}
@keyframes capsule-wiggle{0%,60%,100%{transform:rotate(0)}70%{transform:rotate(-12deg) scale(1.05)}80%{transform:rotate(10deg) scale(1.05)}90%{transform:rotate(-5deg)}}
@keyframes tip{0%,100%{transform:translateX(-50%)}50%{transform:translateX(-50%) translateY(-4px)}}
@keyframes fade-in{from{opacity:0}to{opacity:1}}@keyframes rays{to{transform:rotate(360deg)}}
@keyframes pop-open{from{opacity:0;transform:scale(.3) rotate(-20deg)}to{opacity:1;transform:scale(1) rotate(0)}}
@keyframes prize-in{from{opacity:0;transform:translateY(30px) scale(.7)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.glint,.knob.nudge,.capsule.ready,.tap-tip,.rays{animation:none}}
</style>
