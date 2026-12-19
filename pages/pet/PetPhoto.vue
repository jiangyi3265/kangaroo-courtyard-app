<template>
  <!-- 11-30 夜「给袋鼠拍照」的相册：拍过的照片（最多 24 张，新的在前）；点开一张能存到手机、发给微信好友、删掉 -->
  <view class="photos">
    <view class="head"><button class="back" @click="back">‹ {{ open?'全部照片':'回家' }}</button><text class="title">袋鼠写真 · {{ photos.length }} 张</text></view>
    <scroll-view v-if="!open" scroll-y class="grid-wrap">
      <view v-if="!photos.length" class="empty"><text>还没有照片。每日小任务里有「拍照」时，袋鼠会摆好姿势等你按快门。</text></view>
      <view class="grid">
        <view v-for="c in cards" :key="c.at" class="card" :class="c.tilt" @click="openAt=c.at">
          <view class="shot" :style="c.l.frame"><image webp class="shot-bg" :style="c.l.bg.style" :src="c.l.bg.src" mode="scaleToFill"/><image webp class="shot-pet" :style="c.l.pet.style" :src="c.l.pet.src" mode="aspectFit"/></view>
          <text class="cap">{{ c.date }}</text>
        </view>
      </view>
    </scroll-view>
    <view v-else class="big-wrap">
      <view class="big card">
        <view class="shot" :style="open.l.frame"><image webp class="shot-bg" :style="open.l.bg.style" :src="open.l.bg.src" mode="scaleToFill"/><image webp class="shot-pet" :style="open.l.pet.style" :src="open.l.pet.src" mode="aspectFit"/></view>
        <text class="cap big-cap">{{ open.caption }}</text>
      </view>
      <view class="tools">
        <button class="tool go" :disabled="!!working" @click="save">{{ working==='save'?'正在存…':'存到手机' }}</button>
        <!-- #ifdef MP-WEIXIN -->
        <button class="tool go" :disabled="!!working" @click="share">{{ working==='share'?'正在准备…':'发给好友' }}</button>
        <!-- #endif -->
        <button class="tool ghost" :disabled="!!working" @click="remove">删掉</button>
      </view>
      <text class="note">照片存在小窝里，最多留 24 张，新拍的会把最早的挤掉；想一直留着就存到手机。</text>
    </view>
  </view>
</template>
<script setup>
import {computed,ref} from 'vue'
import {layout,caption,dateText,renderPhoto} from './photo.js'
import {savePoster} from './poster.js'
const props=defineProps({photos:{type:Array,default:()=>[]},stage:Number,name:String,focus:Number})
const emit=defineEmits(['close','remove'])
const win=(()=>{try{return uni.getWindowInfo?uni.getWindowInfo():uni.getSystemInfoSync()}catch(e){return {windowWidth:375}}})()
const cardW=Math.floor((Math.min(win.windowWidth||375,520)-16*2-14)/2-12)
const bigW=Math.floor(Math.min(win.windowWidth||375,520)*.72)
const openAt=ref(props.focus||0)
const cards=computed(()=>props.photos.map((p,i)=>({at:p.at,tilt:'tilt-'+(i%4),date:dateText(p.at),l:layout(p,props.stage,cardW)})))
const open=computed(()=>{const p=props.photos.find(v=>v.at===openAt.value);return p?{p,caption:caption(p,props.name),l:layout(p,props.stage,bigW)}:null})
const working=ref('')
const toast=t=>uni.showToast({title:t,icon:'none'})
function back(){if(open.value)openAt.value=0;else emit('close')}
async function draw(){return renderPhoto(open.value.p,props.stage,props.name)}
async function save(){
  if(working.value||!open.value)return
  working.value='save'
  try{await savePoster(await draw(),'袋鼠写真.png');toast('存到手机相册啦')}catch(e){if(!e.shown)toast(e.message||'没存上，请重试')}finally{working.value=''}
}
async function share(){
  if(working.value||!open.value)return
  working.value='share'
  try{
    const path=await draw()
    // #ifdef MP-WEIXIN
    if(wx.showShareImageMenu)await new Promise((resolve,reject)=>wx.showShareImageMenu({path,success:resolve,fail:e=>/cancel/.test(e?.errMsg||'')?resolve():reject(new Error('没发出去，可以先存到手机再发'))}))
    else{await savePoster(path);toast('微信版本有点旧，已存到手机相册，可以从相册发给好友')}
    // #endif
  }catch(e){if(!e.shown)toast(e.message||'没发出去，请重试')}finally{working.value=''}
}
function remove(){
  if(working.value||!open.value)return
  const at=open.value.p.at
  uni.showModal({title:'删掉这张照片？',content:'删掉后找不回来。',confirmText:'删掉',success:r=>{if(r.confirm){emit('remove',at);openAt.value=0}}})
}
</script>
<style scoped>
.photos{position:absolute;inset:0;z-index:9;display:flex;flex-direction:column;background:#f6ead6}
.photos button{margin:0;padding:0;border:0;line-height:1;background:transparent}.photos button::after{border:none}
.head{display:flex;align-items:center;gap:10px;padding:calc(var(--status-bar-height, 0px) + 50px) 16px 10px}
.back{padding:8px 12px!important;border-radius:16px!important;background:#fff6e2!important;color:#7a4a22;font-size:14px;font-weight:800}
.title{font-size:17px;font-weight:900;color:#5c3d22}
.grid-wrap{flex:1;height:0}
.empty{padding:40px 30px;text-align:center;color:#8a735b;font-size:14px;line-height:1.6}
.grid{display:flex;flex-wrap:wrap;justify-content:space-between;gap:14px;padding:6px 16px 40px}
.card{padding:6px 6px 0;background:#fffdf7;border-radius:4px;box-shadow:0 4px 12px #4a2a1233;display:flex;flex-direction:column;align-items:center}
.tilt-0{transform:rotate(-1.6deg)}.tilt-1{transform:rotate(1.2deg)}.tilt-2{transform:rotate(.6deg)}.tilt-3{transform:rotate(-.8deg)}
.shot{position:relative;overflow:hidden;background:#e8d2b0}
.shot-bg,.shot-pet{position:absolute;left:0;top:0}
.cap{padding:8px 0 10px;font-size:12px;font-weight:700;color:#7a5a3a}
.big-wrap{flex:1;display:flex;flex-direction:column;align-items:center;padding:10px 20px 30px}
.big{padding:10px 10px 0;transform:rotate(-1deg)}.big-cap{font-size:15px;padding:12px 0 16px}
.tools{display:flex;gap:10px;margin-top:22px}
.photos .tool{height:42px;padding:0 18px!important;border-radius:21px!important;font-size:15px;font-weight:800;line-height:42px}
.go{background:linear-gradient(#f6b84a,#e08a2a)!important;color:#fff!important;box-shadow:0 3px 0 #b5621a}.ghost{background:#f1e4cc!important;color:#6a5238!important}.tool[disabled]{opacity:.55}
.note{margin-top:14px;font-size:12px;line-height:1.6;color:#8a735b;text-align:center}
</style>
