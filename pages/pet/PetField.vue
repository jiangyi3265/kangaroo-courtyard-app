<template>
  <!-- 小农场（11-29 晚第二版）：一整片草地，拿着工具在地上点或者划过去：锄头挖三下开出一块地、撒种子、浇水、施肥、用手收获和赶走捣乱的小家伙 -->
  <view class="field" @touchstart="down" @touchmove.stop.prevent="drag" @touchend="up" @touchcancel="cancel" @mousedown="down" @mousemove="drag" @mouseup="up" @mouseleave="cancel">
    <view v-for="t in tiles" :key="t.i" class="tile" :class="t.cls" :style="t.box">
      <view v-if="t.hint" class="tile-hint"/>
      <image v-if="t.soil" webp class="soil" :style="t.soil" :src="soilSrc" mode="scaleToFill"/>
      <image v-if="t.crop" webp class="crop" :class="'crop-'+t.crop" :src="t.cropSrc" mode="aspectFit"/>
      <text v-if="t.fed" class="tile-fed">✦</text>
      <view v-if="t.wet" class="tile-drop"/>
      <image v-if="t.pest" webp class="pest" :class="'pest-'+t.pest" :src="t.pestSrc" mode="aspectFit"/>
      <text v-if="t.tag" class="tile-tag">{{ t.tag }}</text>
    </view>
    <view v-for="p in fx" :key="p.id" class="fx" :class="'fx-'+p.kind" :style="p.style"><image v-if="p.src" webp class="fx-img" :src="p.src" mode="aspectFit"/><text v-else>{{ p.text }}</text></view>
    <image v-if="cursor" webp class="cursor" :class="['cursor-'+tool,{swing:swing}]" :style="cursor" :src="toolSrc" mode="aspectFit"/>
    <view v-if="weather==='rain'" class="sky-rain"/>
    <view v-if="weather==='snow'" class="sky-snow"/>
    <view v-if="weather==='rainbow'" class="sky-bow"/>
  </view>
</template>
<script setup>
import {computed,onUnmounted,ref,watch} from 'vue'
import {asset} from './catalog.js'
const props=defineProps({field:Array,tool:String,seeds:Number,bounds:Object,now:Number,weather:String,stage:Number})
const emit=defineEmits(['work','walk','hint'])
// 12 块地在草坪上排成 3 行 4 列（近大远小）。顺序和服务器一致：0–3 宝宝就能开（中间两列的前两行），4–7 少年开（两边），8–11 成年开（最后一行）
const CELLS=[[2,1],[2,2],[1,1],[1,2],[2,0],[2,3],[1,0],[1,3],[0,0],[0,1],[0,2],[0,3]]
// 每行：底边 y、行高、每列宽（都是屏幕百分比）
const ROWS=[{y:61,h:7.6,w:17.5},{y:71.5,h:9.4,w:20.5},{y:83.5,h:11.6,w:23.5}]
const ACTION={hoe:'till',seed:'sow',can:'irrigate',fert:'fertilize'}
const STRIKES=3
const soilSrc=asset('game/soil')
const toolSrc=computed(()=>asset('game/'+({hoe:'hoe',seed:'seed',can:'can',fert:'fert'}[props.tool]||'can')))
const strikes=ref({}),pending=ref({}),fx=ref([]),cursor=ref(null),swing=ref(false),peek=ref(-1)
let stroke=null,serial=0,timers=[],peekTimer
// 服务器回来新的地就清掉「先显示上」的状态
watch(()=>props.field,()=>{pending.value={}})
function rect(i){
  const [r,c]=CELLS[i],row=ROWS[r],cx=50+(c-1.5)*row.w
  return {x:cx-row.w/2-.8,y:row.y-row.h,w:row.w+1.6,h:row.h,cx,cy:row.y-row.h*.45}
}
const pct=v=>v.toFixed(2)+'%'
function cropOf(t,now){
  if(!t.plantedAt)return ''
  if(t.ripe||now>=t.ripeAt)return 'ripe'
  return (now-t.plantedAt)/Math.max(1,t.ripeAt-t.plantedAt)<.5?'sprout':'young'
}
function left(t,now){
  const mins=Math.max(1,Math.ceil((t.ripeAt-now)/60000))
  return mins>=60?Math.floor(mins/60)+' 小时 '+mins%60+' 分':mins+' 分钟'
}
// 每块地的样子（模板里不调函数，小程序更稳）
const model=computed(()=>(props.field||[]).slice(0,12).map((t,i)=>{
  const p=pending.value[i]||'',now=props.now||Date.now()
  const tilled=t.tilled||p==='tilled',planted=(!!t.plantedAt&&p!=='reaped')||p==='sown'
  const crop=p==='sown'?'sprout':p==='reaped'?'':cropOf(t,now)
  return {i,open:t.open,tilled,planted,ripe:crop==='ripe',crop,wet:planted&&(t.watered>0||p==='wet'),fed:planted&&(t.fed||p==='fed'),
    pest:p==='cleared'||p==='reaped'?'':t.pest||'',left:planted&&crop!=='ripe'&&t.ripeAt?left(t,now):''}
}))
const tiles=computed(()=>model.value.map(m=>{
  const r=rect(m.i),hit=strikes.value[m.i]||0,tool=props.tool
  const showSoil=m.tilled||hit>0
  return {i:m.i,box:{left:pct(r.x),top:pct(r.y),width:pct(r.w),height:pct(r.h)},
    cls:{locked:!m.open,ripe:m.ripe,wet:m.wet,'show-lock':!m.open && tool==='hoe'},
    hint:!m.tilled && !hit && ((m.open && tool==='hoe')||(!m.open && tool==='hoe')),
    soil:showSoil?(m.tilled?'opacity:1':'opacity:'+(.25+.25*hit)):'',
    crop:m.crop,cropSrc:m.crop?asset('game/'+m.crop):'',fed:m.fed,wet:m.wet,
    pest:m.pest,pestSrc:m.pest?asset('game/'+m.pest):'',
    tag:peek.value===m.i?(m.left?'还要 '+m.left:!m.open?(m.i<8?'少年后开放':'成年后开放'):''):(!m.open && tool==='hoe'?'🔒':'')}
}))
function point(e){
  const t=e.touches?.[0]||e.changedTouches?.[0]||e.detail||e
  const cx=t.clientX??t.x??e.clientX,cy=t.clientY??t.y??e.clientY,b=props.bounds
  if(!b||!Number.isFinite(cx)||!Number.isFinite(cy))return null
  return {x:(cx-b.left)*100/b.width,y:(cy-b.top)*100/b.height}
}
// 先认正好点在哪块地上；没点在地上，再看是不是点到了地上长着的幸运草（地上方一截）。
// 不能一上来就放宽：前排地往上放宽的那截会盖住后一排的地（11-29 晚查到中间一排点不到）
function hitTile(p){
  for(let i=0;i<12;i++){const r=rect(i);if(p.x>=r.x && p.x<=r.x+r.w && p.y>=r.y && p.y<=r.y+r.h)return i}
  for(let i=0;i<12;i++){const r=rect(i);if(p.x>=r.x && p.x<=r.x+r.w && p.y>=r.y-r.h*.6 && p.y<r.y)return i}
  return -1
}
function burst(kind,x,y,extra={}){
  const id=++serial
  fx.value=[...fx.value.slice(-14),{id,kind,src:extra.src||'',text:extra.text||'',style:{left:pct(x),top:pct(y),...(extra.style||{})}}]
  const t=setTimeout(()=>{fx.value=fx.value.filter(v=>v.id!==id);timers=timers.filter(v=>v!==t)},extra.ms||1000);timers.push(t)
}
function buzz(){try{uni.vibrateShort({type:'light',fail(){}})}catch(e){}}
// 一块地被工具碰到一次：先在本地演出来，攒起来等手指抬起时一起交给页面
function touchTile(i){
  const m=model.value[i];if(!m||stroke.done.has(i))return
  const r=rect(i),tool=props.tool
  if(tool==='hoe'){
    if(!m.open){stroke.blocked=stroke.blocked||(i<8?'袋鼠长成少年后，才能开垦这块地':'袋鼠长成成年后，才能开垦这块地');return}
    if(m.tilled)return
    stroke.done.add(i)
    const n=(strikes.value[i]||0)+1
    strikes.value={...strikes.value,[i]:n};swing.value=false;setTimeout(()=>swing.value=true,10)
    for(let k=0;k<3;k++)burst('dirt',r.cx+(k-1)*3,r.cy-1)
    buzz()
    if(n>=STRIKES){stroke.items.push(i);pending.value={...pending.value,[i]:'tilled'};burst('pop',r.cx,r.cy-3,{text:'开垦好啦'})}
    return
  }
  if(tool==='seed'){
    if(!m.tilled||m.planted)return
    if(stroke.items.length>=(props.seeds||0)){stroke.blocked='种子不够啦，带袋鼠去旅行能捡到种子';return}
    stroke.done.add(i);stroke.items.push(i);pending.value={...pending.value,[i]:'sown'}
    for(let k=0;k<4;k++)burst('seed',r.cx+(k-1.5)*2.4,r.cy-6)
    return
  }
  if(tool==='can'){
    if(!m.planted||m.ripe||m.wet)return
    stroke.done.add(i);stroke.items.push(i);pending.value={...pending.value,[i]:'wet'}
    for(let k=0;k<5;k++)burst('drop',r.cx+(k-2)*2.2,r.cy-7-(k%2)*2)
    return
  }
  if(tool==='fert'){
    if(!m.planted||m.ripe||m.fed)return
    stroke.done.add(i);stroke.items.push(i);pending.value={...pending.value,[i]:'fed'}
    for(let k=0;k<4;k++)burst('spark',r.cx+(k-1.5)*3,r.cy-5)
    return
  }
  // 手：先赶走捣乱的，再收熟了的
  if(m.pest){
    stroke.done.add(i);stroke.clear.push(i);pending.value={...pending.value,[i]:'cleared'}
    burst('flee',r.cx,r.cy-4,{src:asset('game/'+m.pest),ms:900});buzz();return
  }
  if(m.ripe){
    stroke.done.add(i);stroke.items.push(i);pending.value={...pending.value,[i]:'reaped'}
    flyClovers(r);buzz();return
  }
  if(stroke.tap){
    // 点一下长着的地：看看还要多久
    clearTimeout(peekTimer);peek.value=i;peekTimer=setTimeout(()=>peek.value=-1,2400)
    if(!m.open)stroke.blocked=i<8?'长成少年后，这块地就能开垦':'长成成年后，这块地就能开垦'
    else if(!m.tilled)stroke.blocked='拿起锄头，在这块地上挖三下'
    else if(!m.planted)stroke.blocked='拿起种子袋，撒在开好的地上'
  }
}
// 收获：三棵幸运草蹦起来，飞向左上角的幸运草数
function flyClovers(r){
  for(let k=0;k<3;k++)burst('fly',r.cx+(k-1)*3,r.cy-5,{text:'☘',ms:1100,style:{'--dx':((10-r.cx-(k-1)*3)*props.bounds.width/100).toFixed(0)+'px','--dy':((8-r.cy)*props.bounds.height/100).toFixed(0)+'px','animation-delay':k*90+'ms'}})
}
// 手机浏览器在手指抬起后还会补发一遍鼠标事件：刚碰过屏幕就不认鼠标，免得一下算两锄
let touchedAt=0
function down(e){
  if(e.type==='touchstart')touchedAt=Date.now()
  else if(Date.now()-touchedAt<800)return
  const p=point(e);if(!p)return
  stroke={items:[],clear:[],done:new Set(),blocked:'',tap:true,start:p,last:-1,mouse:e.type==='mousedown'}
  move(p)
}
function move(p){
  if(props.tool!=='hand')cursor.value={left:pct(p.x),top:pct(p.y)}
  const i=hitTile(p)
  if(i>=0 && i!==stroke.last){stroke.last=i;touchTile(i)}
  else if(i<0)stroke.last=-1
}
function drag(e){
  if(!stroke)return
  const p=point(e);if(!p)return
  if(Math.hypot(p.x-stroke.start.x,(p.y-stroke.start.y)*2)>2.5)stroke.tap=false
  move(p)
}
function up(e){
  if(!stroke)return
  const s=stroke,p=point(e)||s.start;stroke=null;cursor.value=null;swing.value=false
  if(s.blocked && !s.items.length && !s.clear.length)emit('hint',s.blocked)
  if(s.clear.length)emit('work','clear',s.clear)
  const done=s.items.length?s.items:[]
  if(done.length)emit('work',props.tool==='hand'?'reap':ACTION[props.tool],done)
  // 点到地外面的草坪：袋鼠蹦过去；干完活袋鼠蹦到最后那块地旁边帮忙
  const last=done.length?done[done.length-1]:s.clear.length?s.clear[s.clear.length-1]:-1
  if(last>=0){const r=rect(last);emit('walk',{x:r.cx+(r.cx<50?r.w*.55:-r.w*.55),y:r.y+1.5})}
  else if(s.tap && hitTile(p)<0 && p.y>52)emit('walk',{x:p.x,y:p.y})
}
// 被系统打断、或鼠标移出：已经做了的照样交上去
function cancel(e){if(!stroke||(e?.type==='mouseleave' && !stroke.mouse))return;up(e)}
onUnmounted(()=>{timers.forEach(clearTimeout);clearTimeout(peekTimer)})
</script>
<style scoped>
.field{position:absolute;left:0;top:0;width:100%;height:100%}
/* 地块只是画面：手指一直落在 .field 上（锄第一下地块里的虚线框就没了，手指要是按在它上面，后面的划动会跟着它一起丢掉） */
.tile{pointer-events:none}
.tile{position:absolute}.tile-hint{position:absolute;left:8%;top:12%;right:8%;bottom:6%;border:2px dashed #fff8e0b0;border-radius:40%/50%}
.locked .tile-hint{border-color:#ffffff55}
.soil{position:absolute;left:0;top:0;width:100%;height:100%;transition:opacity .2s}.wet .soil{filter:brightness(.72) saturate(1.15)}
.crop{position:absolute;left:50%;bottom:32%;width:58%;height:150%;transform:translateX(-50%);transform-origin:50% 100%;animation:grow-in .45s cubic-bezier(.3,1.6,.5,1)}
.crop-sprout{width:44%;height:90%}.crop-young{width:56%;height:130%}.crop-ripe{width:64%;height:175%;animation:ripe-bob 1.6s ease-in-out infinite}
.ripe::after{content:"✦";position:absolute;right:16%;top:-80%;color:#fff3a8;font-size:15px;text-shadow:0 0 6px #ffe266;animation:twinkle 1.4s ease-in-out infinite}
.tile-fed{position:absolute;left:12%;top:-12%;color:#ffd45c;font-size:12px;text-shadow:0 1px 2px #7a4c12}
.tile-drop{position:absolute;right:12%;top:-10%;width:8px;height:11px;border-radius:50% 50% 50% 50%/62% 62% 38% 38%;background:#7cc6f0;box-shadow:0 1px 2px #1d5b7d80}
.pest{position:absolute;left:58%;bottom:30%;width:48%;height:120%;transform-origin:50% 100%}
.pest-weed{left:18%;width:52%;height:140%;animation:weed-sway 2s ease-in-out infinite}.pest-bug{width:34%;height:70%;bottom:20%;animation:bug-crawl 3.2s ease-in-out infinite}.pest-bird{width:44%;height:100%;animation:bird-peck 1.1s ease-in-out infinite}
.tile-tag{position:absolute;left:50%;top:-58%;transform:translateX(-50%);white-space:nowrap;padding:3px 8px;border-radius:10px;background:#fff6e2ee;color:#5c3f24;font-size:11px;font-weight:600;box-shadow:0 2px 5px #3a240f40}
.locked .tile-tag{background:transparent;box-shadow:none;top:20%;font-size:14px}
.cursor{position:absolute;width:64px;height:64px;margin:-58px 0 0 -14px;pointer-events:none;filter:drop-shadow(0 4px 4px #2d1a0a55)}
.cursor-can{transform:rotate(-28deg)}.cursor-fert{transform:rotate(-18deg)}.cursor-seed{transform:rotate(-12deg)}.cursor-hoe{transform-origin:20% 90%;transform:rotate(-10deg)}.cursor-hoe.swing{animation:hoe .32s ease-in}
.fx{position:absolute;pointer-events:none;transform:translate(-50%,-50%)}
.fx-dirt{width:9px;height:7px;border-radius:40%;background:#7a4a26;animation:dirt .6s ease-out forwards}.fx-dirt:nth-child(2n){animation-name:dirt2}
.fx-seed{width:5px;height:7px;border-radius:50%;background:#c79a52;animation:seed .7s ease-in forwards}
.fx-drop{width:6px;height:9px;border-radius:50% 50% 50% 50%/62% 62% 38% 38%;background:#86cdf3;animation:drop .6s ease-in forwards}
.fx-spark{color:#ffd45c;font-size:13px;animation:spark .8s ease-out forwards}.fx-spark::after{content:"✦"}
.fx-pop{padding:3px 9px;border-radius:10px;background:#fff6e2;color:#6a4523;font-size:12px;font-weight:700;white-space:nowrap;animation:pop-up 1s ease-out forwards}
.fx-flee{width:44px;height:44px;animation:flee .9s ease-in forwards}.fx-img{width:100%;height:100%}
.fx-fly{color:#5fae3e;font-size:24px;text-shadow:0 1px 3px #23461599;animation:fly 1.1s cubic-bezier(.4,-.4,.6,1) both}
.sky-rain,.sky-snow,.sky-bow{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
.sky-rain{background:repeating-linear-gradient(105deg,transparent 0 13px,#dbeeffa0 13px 14px,transparent 14px 31px);background-size:62px 90px;animation:rain .45s linear infinite;opacity:.8}
.sky-snow{background-image:radial-gradient(circle,#fff 0 2px,transparent 3px),radial-gradient(circle,#ffffffc0 0 1.5px,transparent 2.5px);background-size:46px 46px,29px 29px;animation:snow 4s linear infinite}
.sky-bow{top:-18%;left:-15%;width:130%;height:62%;border-radius:50%;background:radial-gradient(ellipse at 50% 100%,transparent 54%,#ff8a8a55 55%,#ffc66d55 57%,#fff17a55 59%,#8ee08a55 61%,#7ac8ff55 63%,#b48cff55 65%,transparent 67%);animation:fade-in 2s ease-out}
@keyframes grow-in{from{transform:translateX(-50%) scale(.3)}to{transform:translateX(-50%) scale(1)}}
@keyframes ripe-bob{0%,100%{transform:translateX(-50%) rotate(0)}50%{transform:translateX(-50%) rotate(2.5deg) scale(1.03)}}
@keyframes twinkle{0%,100%{opacity:.2;transform:scale(.7)}50%{opacity:1;transform:scale(1.15)}}
@keyframes weed-sway{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(5deg)}}
@keyframes bug-crawl{0%,100%{transform:translateX(0)}25%{transform:translateX(-30%) rotate(-8deg)}50%{transform:translateX(-55%)}75%{transform:translateX(-20%) rotate(6deg)}}
@keyframes bird-peck{0%,60%,100%{transform:rotate(0)}70%{transform:rotate(22deg) translateY(4%)}80%{transform:rotate(0)}}
@keyframes hoe{0%{transform:rotate(-50deg)}70%{transform:rotate(18deg)}100%{transform:rotate(-10deg)}}
@keyframes dirt{0%{opacity:1;transform:translate(-50%,-50%)}100%{opacity:0;transform:translate(-160%,-420%) rotate(90deg)}}
@keyframes dirt2{0%{opacity:1;transform:translate(-50%,-50%)}100%{opacity:0;transform:translate(90%,-380%) rotate(-70deg)}}
@keyframes seed{0%{opacity:1;transform:translate(-50%,-160%)}100%{opacity:0;transform:translate(-50%,180%)}}
@keyframes drop{0%{opacity:1;transform:translate(-50%,-180%)}100%{opacity:0;transform:translate(-50%,160%) scaleY(.6)}}
@keyframes spark{0%{opacity:0;transform:translate(-50%,0) scale(.4)}40%{opacity:1}100%{opacity:0;transform:translate(-50%,-260%) scale(1.2)}}
@keyframes pop-up{0%{opacity:0;transform:translate(-50%,0) scale(.6)}20%{opacity:1;transform:translate(-50%,-60%) scale(1.05)}100%{opacity:0;transform:translate(-50%,-160%)}}
@keyframes flee{0%{transform:translate(-50%,-50%)}100%{opacity:0;transform:translate(120%,-420%) rotate(25deg) scale(.6)}}
@keyframes fly{0%{opacity:0;transform:translate(-50%,-50%) scale(.4)}18%{opacity:1;transform:translate(-50%,-160%) scale(1.25)}100%{opacity:.2;transform:translate(calc(-50% + var(--dx)),calc(-50% + var(--dy))) scale(.6)}}
@keyframes rain{from{background-position:0 0}to{background-position:-24px 90px}}
@keyframes snow{from{background-position:0 0,0 0}to{background-position:20px 184px,-12px 116px}}
@keyframes fade-in{from{opacity:0}to{opacity:1}}
@media(prefers-reduced-motion:reduce){.crop,.pest,.fx,.sky-rain,.sky-snow,.ripe::after{animation-duration:.01s;animation-iteration-count:1}}
</style>
