<template>
  <view v-if="speech && active && !moving" class="pet-whisper" :class="{away,expanded:open,compact:!open,tiny}" :style="anchor">
    <view class="speech-line" :key="line" :aria-label="open ? line : speech" @click.stop="nextLine">
      <text v-if="open" class="heart" aria-hidden="true">♥</text>
      <text class="whisper-text" aria-live="polite">{{ line }}</text>
    </view>
    <view v-if="open" class="feeling-choices">
      <button v-for="item in feelingChoices" :key="item.key" :class="'choice '+item.key" class="t-M-pet-PetWhisper-L5" hover-class="pressed" @click.stop="$emit('feeling', item.key)">
        <text class="face" aria-hidden="true">{{ faces[item.key] }}</text><text>{{ item.label }}</text>
      </button>
      <button class="later" hover-class="pressed" @click.stop="$emit('talk',false)"><text class="face" aria-hidden="true">🌙</text>晚点再说</button>
    </view>
    <view v-else-if="canTalk || lines.length > 1" class="reply-row">
      <view v-if="lines.length > 1" class="beats" role="button" aria-label="下一句" @click.stop="nextLine">
        <view v-for="(part,i) in lines" :key="i" class="beat" :class="{current:i===index}"/>
      </view>
      <button v-if="canTalk" class="reply t-M-pet-PetWhisper-L7" hover-class="pressed" @click.stop="$emit('talk',true)">和它说句话 ›</button>
    </view>
  </view>
</template>
<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { feelingChoices, readingTime } from './companion-voice.js'
const props=defineProps({speech:String, open:Boolean, canTalk:Boolean, active:Boolean, away:Boolean, moving:Boolean,
  roomWidth:Number, roomHeight:Number, size:Number, x:Number, y:Number, leftward:Boolean, promptTurn:Number})
defineEmits(['talk','feeling'])
const faces={tired:'🥱',hurt:'🥺',glad:'🥳',hungry:'🍙',quiet:'😌'}
const prompts=['今天的心情，想分我一小口吗？','耳朵竖好啦，今天想跟我说什么？','给你留了个软垫，坐下聊一会儿？','今天是想撒欢，还是想要一个抱抱？','把心事悄悄放进我的口袋吧。','靠近一点，今天的小秘密我替你藏好。']
const tiny=computed(()=>props.roomHeight<356)
const lines=computed(()=>{
  const result=[], chars=Array.from(props.speech || '')
  while(chars.length>18){
    let n=18
    for(let i=17;i>=7;i--) if(/[。？！～，、…]/.test(chars[i])){ n=i+1; break }
    result.push(chars.splice(0,n).join(''))
  }
  if(chars.length)result.push(chars.join(''))
  return result
})
const index=ref(0)
const line=computed(()=>props.open?prompts[(props.promptTurn||0)%prompts.length]:lines.value[index.value] || '')
let timer
function schedule(){
  clearTimeout(timer)
  if(!props.active || props.open || props.moving || index.value+1>=lines.value.length)return
  timer=setTimeout(nextLine,Math.floor(readingTime(props.speech)/lines.value.length))
}
function nextLine(){
  if(props.open || lines.value.length<2)return
  index.value=(index.value+1)%lines.value.length
  schedule()
}
watch(()=>props.speech,()=>{index.value=0;schedule()},{flush:'sync'})
watch(()=>[props.open,props.active,props.moving],schedule,{immediate:true})
onBeforeUnmount(()=>clearTimeout(timer))


const anchor=computed(()=>{
  const room=props.roomWidth, h=props.roomHeight||530
  if(props.open){
    const w=Math.min(room-24,315)
    // 上面始终能点到称号和来客，下方给扭蛋与滑梯留出空间。
    const height=Math.max(94,Math.min(233,h*.76-55))
    return {width:w+'px',left:(room-w)/2+'px',top:Math.max(55,(h-height)*.45)+'px',maxHeight:height+'px'}
  }
  // 旅行留言留在楼上右侧，左边的访客、下方的行程便签和行囊都要露出来。
  if(props.away)return {width:'54%',left:'43%',top:'5%'}
  const mouth=room*props.x/100+(props.leftward?-1:1)*props.size*.19
  const upstairs=props.y<50
  // 左上预留挂匾和客人的位置，右下预留扭蛋机，尖角跟着嘴巴。
  const min=upstairs?Math.ceil(room*.42):8, max=upstairs?room-8:Math.floor(room*.739)
  const w=Math.min(max-min,206)
  const left=Math.min(max-w,Math.max(min,mouth-w*.45))
  const gap=Math.max(props.size+8,Math.min(43,props.size+12))
  return {width:w+'px',left:left+'px',bottom:'calc('+(100-props.y)+'% + '+gap+'px)',
    '--tail':Math.max(10,Math.min(w-10,mouth-left))+'px'}
})
</script>
<style scoped>
.pet-whisper{position:absolute;z-index:4;box-sizing:border-box;color:#60391f;font-size:14px;line-height:20px;background:linear-gradient(140deg,#fff9e9,#ffebcd);box-shadow:0 3px 10px #622c1633,inset 0 1px #fffdf5;border-radius:24px 28px 22px 26px;transform-origin:var(--tail,50%) 100%;animation:hello .24s ease-out}
.compact{padding:10px 14px 0}
.compact:not(.away)::before{content:'';position:absolute;top:calc(100% - 3px);left:var(--tail);transform:translateX(-50%);border-top:12px solid #ffedcf;border-left:9px solid transparent;border-right:8px solid transparent;pointer-events:none}
.speech-line{position:relative;word-break:break-all}
.compact .speech-line:last-child{padding-bottom:10px}
.reply-row,.beats,.reply,.choice,.later{display:flex;align-items:center}
.reply-row{height:34px;justify-content:space-between}
.beats{gap:3px;min-height:36px;max-width:40%;overflow:hidden}
.beat{width:4px;height:4px;border-radius:4px;background:#deb88f}
.beat.current{background:#ad6730;width:9px}
.reply,.choice,.later{position:relative;justify-content:center;box-sizing:border-box;border:0;background:transparent;font-family:inherit;line-height:1.35;min-height:44px}
.reply::after,.choice::after,.later::after{border:0}
.reply{width:auto;margin:0 0 0 auto;padding:0;color:#904716;font-size:12px;font-weight:600}
.expanded{padding:14px 13px 15px;overflow-y:auto;border:2px solid #fff9ed;border-radius:34px 26px 36px 28px;background:linear-gradient(150deg,#fffbf0,#ffe9d1 86%);box-shadow:0 7px 25px #56290d38}
.expanded .speech-line{display:flex;gap:7px;align-items:center;min-height:28px;margin:0 3px 8px;font-weight:600}
.heart{color:#d97855;font-size:17px}
.feeling-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.choice,.later{width:100%;margin:0;gap:5px;padding:5px 2px;border-radius:24px;color:#51382a;background:#fffaf1;font-size:13px;box-shadow:0 2px 0 #a26a391c}
.face{font-size:20px}
.hurt{background:#ffe0dc}.glad{background:#ffe2a6}.quiet{background:#dcecd5}.tired{background:#e8e5fa}.hungry{background:#fff8df}.later{background:transparent;color:#825b42;box-shadow:none}
.pressed{opacity:.65}
.tiny.compact{font-size:13px;line-height:17px;padding:6px 11px 0}.tiny.compact .reply-row{height:31px}
.tiny.expanded{padding:6px 10px 9px}.tiny .feeling-choices{gap:3px}.tiny.expanded .speech-line{font-size:13px;line-height:16px;margin:0 2px 4px}
@keyframes hello{from{opacity:0;transform:scale(.76)}to{opacity:1;transform:scale(1)}}
@media(prefers-reduced-motion:reduce){.pet-whisper{animation:none}}
</style>
