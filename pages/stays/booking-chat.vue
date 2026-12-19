<template>
  <k-feature-gate feature="stay-booking">
    <view class="k-page desk" :class="$userSurface">
      <k-topbar title="直营订房客服" back :fab="false" />
      <view class="property">
        <k-icon name="house" color="red" :size="22"/>
        <view class="property-text">
          <text class="title">{{ stayName || '袋鼠直营' }}</text>
          <text class="sub">专属客服接待 · 房型和日期以客服确认为准</text>
        </view>
      </view>
      <!-- #ifdef MP-WEIXIN -->
      <k-reply-reminder ref="replyReminder" :target="replyTarget" :active="foreground && ready && available && !login" :last-id="rows.length ? rows[rows.length-1].msgId : 0" />
      <!-- #endif -->
      <scroll-view class="history" scroll-y :scroll-into-view="anchor">
        <view v-if="login" class="state"><text>登录后可以咨询这家小院，查看之前的回复。</text><button class="login" @click="go(R.login)">登录后咨询</button></view>
        <view v-else-if="!ready && !error" class="state">正在连接订房客服…</view>
        <view v-else class="transcript">
          <button v-if="more" class="earlier" @click="load(true)">查看更早消息</button>
          <view v-if="ready && available && !rows.length" class="row">
            <text class="time">直营订房客服</text>
            <text class="bubble">你好，想住哪几天？告诉我入住日期、住几晚和几个人，我来帮你确认房型和价格。</text>
          </view>
          <view v-for="m in rows" :id="'msg'+m.msgId" :key="m.msgId" class="row" :class="{ mine: m.senderRole === 'user' }">
            <text v-if="m.recalled" class="withdrawn">客服已撤回一条消息</text>
            <template v-else>
            <text class="time">{{ m.senderRole === 'user' ? '我' : m.alias ? '袋鼠·'+m.alias+'为您回复' : '直营订房客服' }} · {{ m.createTime }}</text>
            <view class="offer-card" v-if="m.senderRole === 'agent' && m.offer">
              <text class="offer-caption">客服选房方案</text>
              <text class="offer-title">{{ m.offer.stayName }}</text>
              <text>{{ m.offer.typeName }} · {{ m.offer.guests }}人 · {{ m.offer.nights }}晚</text>
              <text class="offer-dates">{{ m.offer.checkIn }} 入住 — {{ m.offer.checkOut }} 离店</text>
              <view class="offer-total"><text>{{ m.offer.basis }}</text><text class="offer-price">¥{{ offerPrice(m.offer.payFen) }}</text></view>
              <text class="offer-hint">{{ offerEnded(m.offer) ? '这笔预订已取消或关闭。还想住的话，请让客服重新发一份方案。' : m.offer.orderNo ? '已提交预订，订单状态和实付金额请查看原订单。' : (m.offer.payable ? '提交前不占房，实际应付金额以确认页为准。' : m.offer.notice) }}</text>
              <button class="offer-go" v-if="m.offer.payable || available" :disabled="sending" @click="openOffer(m)">{{ m.offer.orderNo ? '查看原订单' : (m.offer.payable ? '核对并预订' : '联系原客服确认') }}</button>
              <button class="offer-again t-M-stays-booking-chat-again" v-if="offerEnded(m.offer) && available" :disabled="sending" @click="askAgain(m)">请客服重新发方案</button>
            </view>
            <k-care-body v-else-if="m.content && m.content.includes('[袋鼠·')" :content="m.content" :mine="m.senderRole==='user'" channel="stays" />
            <text v-else class="bubble" selectable>{{ m.content }}</text>
            <button class="chat-link" v-for="link in bookingActions(m)" :key="link.value" @click="followLink(link)">{{ link.label }}</button>
            <k-care-rating v-if="m.senderRole==='agent' && m.rateable" :alias="m.alias" :stars="m.stars || 0" :busy="!!ratingId" @rate="submitRating(m,$event)" />
            </template>
          </view>
          <view v-if="ready && !available" class="state">该房源暂不可咨询，已有记录仍可查看。</view>
          <view id="last" class="tail"/>
        </view>
      </scroll-view>
      <view v-if="error" class="error" @click="refresh">{{ error }}{{ wrongStay ? '' : ' · 点此刷新' }}</view>
      <view v-if="ready && available && !login" class="composer" :class="{expanded:faces}">
        <button class="face" aria-label="选择袋鼠表情" @click="faces=!faces" :disabled="sending"><k-icon v-if="faces" name="x" :size="24" color="red"/><image v-else mode="aspectFit" :webp="true" :src="careFace"/></button>
        <k-care-draft v-model="draft" channel="stays" @focus="faces=false" :disabled="sending" :cursor-spacing="20" placeholder="输入订房问题" />
        <button class="send" :disabled="sending || !draft.trim()" @click="send">{{ sending ? '发送中' : '发送' }}</button>
      </view>
      <k-care-stickers v-if="faces && ready && available" channel="stays" :disabled="sending" @pick="addSticker" />
    </view>
  </k-feature-gate>
</template>

<script setup>
import { ref, nextTick, watch } from 'vue'
import { onShow, onHide, onLoad, onUnload } from '@dcloudio/uni-app'
import { get, post } from '@/common/request.js'
import { ensureSession, experience, refreshUnread } from '@/common/experience.js'
import { go, back } from '@/common/screen.js'
import { errText, todayCn } from '@/common/ui.js'
import { stayPayEntry } from './stays-pay-entry.js'
import { careFace } from './care-art.js'
import R from '@/common/routes.js'

// 仅客服发出的房源路径可以站内跳转，外部网址只允许复制。
function bookingActions(m){
  if(m.senderRole!=='agent'||m.offer)return []
  const actions=[]
  const add=(value,label,id)=>{
    if(!actions.some(item=>item.value===value))actions.push({value,label,id})
  }
  for(const line of String(m.content||'').split(/\r?\n/)){
    const match=line.trim().match(/^(?:https:\/\/daishu\.uuok\.top(?:\/#)?)?\/pages\/stays\/detail\?stayId=([1-9]\d*)$/)
    if(match && Number.isSafeInteger(Number(match[1]))){
      add(match[1],'查看房源',match[1])
      continue
    }
    const urls=line.match(/https?:\/\/[^\s<>"'，。！？；、【】「」（）]+/gi)||[]
    for(const raw of urls){
      const url=raw.replace(/[.,;!?]+$/,'')
      if(/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:[/?#]|$)/i.test(url))add(url,'复制网址','')
    }
  }
  if(actions.length>1)actions.forEach((a,i)=>{a.label+=' '+(i+1)})
  return actions
}
function followLink(link){
  if(link.id && /^[1-9]\d*$/.test(link.id) && Number.isSafeInteger(Number(link.id)))return go(R.stayDetail+'?stayId='+link.id)
  if(/^https?:\/\//i.test(link.value))uni.setClipboardData({data:link.value,fail:()=>uni.showToast({title:'请长按消息复制网址',icon:'none'})})
}
const ready=ref(false),available=ref(false),login=ref(false),sending=ref(false),more=ref(false)
const stayName=ref(''),draft=ref(''),rows=ref([]),anchor=ref(''),error=ref(''),replyTarget=ref(''),wrongStay=ref(false)
const replyReminder=ref(null)
const ratingId=ref(0),faces=ref(false),foreground=ref(false)
let stayId,owner,visible=false,timer,request=0,pending,session=0,loading=false,blocked=false,unsent=false
function addSticker(token){
  if(!visible || !available.value || sending.value || !owner || owner!==experience.account?.id)return
  if(draft.value.length+token.length>500)return uni.showToast({title:'消息最多 500 字，请分开发送',icon:'none'})
  draft.value+=token
}
function offerPrice(fen){return (Number(fen)/100).toFixed(2)}
// 一份方案只能下一次单，取消或超时关闭后要由客服重新发
function offerEnded(c){return !!c.orderNo && ['closed','cancelled'].includes(c.orderStatus)}
function fillDraft(line){
  if(!draft.value.includes(line)){
    const next=draft.value ? draft.value+'\n'+line : line
    if(next.length>500)return uni.showToast({title:'请先发送输入框里的消息',icon:'none'})
    draft.value=next
  }
  return uni.showToast({title:'已填好咨询内容，请核对后发送',icon:'none'})
}
function offerLine(c){return '「'+c.stayName+'」的'+c.typeName+'，'+c.checkIn+' 至 '+c.checkOut+'，'+c.guests+'人。'}
function askAgain(m){
  if(!visible || !available.value || sending.value || !offerEnded(m.offer))return
  fillDraft('之前的预订没有完成，请重新发一份方案：'+offerLine(m.offer))
}
function openOffer(m){
  if(!visible || !owner || owner!==experience.account?.id || sending.value || m.senderRole!=='agent' || !m.offer)return
  const c=m.offer
  if(c.orderNo)return go(R.stayPay+'?orderNo='+encodeURIComponent(c.orderNo))
  if(!c.payable){
    if(!available.value)return
    return fillDraft('请帮我确认'+offerLine(c))
  }
  const ids=[m.msgId,c.stayId,c.roomTypeId,c.guests]
  if(!ids.every(n=>Number.isSafeInteger(Number(n))&&Number(n)>0) || ![c.checkIn,c.checkOut].every(v=>/^\d{4}-\d{2}-\d{2}$/.test(v)))
    return uni.showToast({title:'方案信息不完整，请联系原客服',icon:'none'})
  return go(R.stayPay+'?offerMsgId='+m.msgId+'&stayId='+c.stayId+'&roomTypeId='+c.roomTypeId+'&checkIn='+c.checkIn+'&checkOut='+c.checkOut+'&guests='+c.guests)
}
const url=()=>'/app/stay/'+stayId+'/booking-chat'
let recommendedRoom=null
onLoad(q=>{
  stayId=Number(q?.stayId)
  replyTarget.value='booking-'+stayId
  if(q?.roomTypeId)recommendedRoom=stayPayEntry(q,todayCn())
})

// 只采纳本店当前仍可订的房型，不信任链接里的房型名、文案或金额，咨询必须由住客核对后发送。
async function prefillRecommendation(){
  const entry=recommendedRoom, seq=session
  recommendedRoom=null
  if(!entry?.valid || draft.value || sending.value)return
  const { roomTypeId,checkIn,checkOut,guests }=entry
  const active=()=>visible && session===seq && owner===experience.account?.id && available.value && !draft.value && !sending.value
  try {
    const {data}=await get('/app/stay/'+stayId+'/room-types',{checkIn,checkOut,guests})
    if(!active())return
    const room=(data||[]).find(r=>Number(r.roomTypeId)===roomTypeId && r.bookable===true)
    if(!room)return uni.showToast({title:'该房型房态已变，请咨询客服',icon:'none'})
    fillDraft('请帮我确认'+offerLine({stayName:stayName.value,typeName:room.typeName,checkIn,checkOut,guests}))
  }catch(e){
    if(active())uni.showToast({title:'未能核实房态，请咨询客服',icon:'none'})
  }
}
onShow(start)
onHide(stop)
onUnload(stop)
watch(()=>experience.account?.id,id=>{
  if(owner && id!==owner){ recommendedRoom=null;clear(); if(visible)start() }
})
function stop(){
  // 看过的客服回复在服务端已算已读，离开时同步红点
  if(visible && ready.value)refreshUnread().catch(()=>{})
  foreground.value=false;faces.value=false
  visible=false;session++;request++;clearInterval(timer);loading=false;sending.value=false
}
function clear(){
  faces.value=false;ratingId.value=0
  request++;owner=null;ready.value=false;available.value=false;rows.value=[];stayName.value=''
  anchor.value='';draft.value='';error.value='';pending=null;more.value=false
}
async function start(){
  stop();visible=true;blocked=false;unsent=false
  const seq=session
  if(!Number.isSafeInteger(stayId)||stayId<1){wrongStay.value=true;error.value='房源信息有误，点此返回重新选择';return}
  await ensureSession().catch(()=>{})
  if(!visible || seq!==session)return
  const uid=experience.account?.id
  if(uid!==owner)clear()
  login.value=!uid
  if(!uid)return
  owner=uid
  foreground.value=true
  load()
  // 网络抖动后自动恢复。登录失效、没有权限、会话不存在时不再重试。
  timer=setInterval(()=>{if(!sending.value && !loading && !blocked)load()},4000)
}
function current(seq){
  return visible && seq===request && owner && owner===experience.account?.id
}
async function render(data,older,seq){
  const initial=!rows.value.length
  const first=rows.value[0]?.msgId
  const last=Number(rows.value[rows.value.length-1]?.msgId)
  const merged=new Map(rows.value.map(m=>[m.msgId,m]))
  let update=false
  let page=data
  // 消息编号跨会话共用，不能按相邻编号推断缺口。先分页追到旧末条，再一次性显示。
  while(true){
    page.rows.forEach(m=>{
      const old=merged.get(m.msgId)
      if(old?.recalled)return
      if(Number(m.recalled)){
        merged.set(m.msgId,{msgId:m.msgId,senderRole:'agent',recalled:true,content:'客服已撤回一条消息'})
        update=true
        return
      }
      // 轮询可能早于提交评分发出，空值不能覆盖已确认的星级。
      const stars=Number(m.stars)||old?.stars||null,rateable=Number(m.rateable)===1 || (m.rateable==null && !!stars)
      if(stars!==old?.stars || rateable!==old?.rateable || m.offer)update=true
      merged.set(m.msgId,{...m,recalled:false,stars,rateable})
    })
    for(const id of page.recalledIds||[]){
      const m=merged.get(id)
      if(!m)continue
      merged.set(id,{msgId:id,senderRole:'agent',recalled:true,content:'客服已撤回一条消息'})
      update=true
    }
    const before=Number(page.rows[0]?.msgId)
    if(older || initial || !page.hasMore || before<=last)break
    if(!before)throw new Error('消息记录未同步完整')
    page=(await get(url(),{before})).data
    if(!current(seq))return
    if(!(Number(page.rows[0]?.msgId)<before))throw new Error('消息记录未同步完整')
  }
  const changed=merged.size!==rows.value.length
  if(initial || older)more.value=data.hasMore
  if(update || changed)rows.value=[...merged.values()].sort((a,b)=>a.msgId-b.msgId)
  stayName.value=data.stayName;available.value=data.available;ready.value=true
  if(recommendedRoom && available.value && !older)prefillRecommendation()
  if(changed){
    anchor.value=''
    await nextTick()
    if(current(seq))anchor.value=older&&first?'msg'+first:'last'
  }
}
function refresh(){if(wrongStay.value)return back();unsent=false;blocked=false;load()}
async function load(older=false){
  if(!visible||loading||sending.value||!owner)return
  const seq=++request
  loading=true
  try{
    const res=await get(url(), older ? {before:rows.value[0]?.msgId}:{})
    // 发送没有确认时保留提示，直到重发成功或用户点刷新
    if(current(seq)){if(!unsent)error.value='';await render(res.data,older,seq)}
  }catch(e){if(current(seq)){unsent=false;blocked=[401,403,404].includes(Number(e.code));error.value=errText(e,'会话加载失败')}}
  finally{if(seq===request)loading=false}
}
async function submitRating(m,score){
  if(!visible || !owner || ratingId.value || owner!==experience.account?.id || ![1,2,3,4,5].includes(score))return
  const who=owner,msgId=m.msgId
  const item=rows.value.find(r=>r.msgId===msgId)
  if(!item?.rateable || item.senderRole!=='agent' || item.recalled || item.stars)return
  ratingId.value=msgId
  try{
    await post(url()+'/rating',{msgId,stars:score})
    if(who!==owner || who!==experience.account?.id || ratingId.value!==msgId)return
    const saved=rows.value.find(r=>r.msgId===msgId)
    if(saved && !saved.recalled)saved.stars=score
    if(visible)uni.showToast({title:'谢谢你的评价',icon:'none'})
  }catch(e){
    if(who===owner && visible){
      uni.showToast({title:errText(e,'评价失败，请重试'),icon:'none'})
      if(Number(e.code)===409)load()
    }
  }finally{if(who===owner && ratingId.value===msgId)ratingId.value=0}
}
async function send(){
  const text=draft.value.trim()
  if(!text||sending.value||!visible||!available.value||!owner||owner!==experience.account?.id)return
  const sent=replyReminder.value?.topUp?.()
  if(!pending||pending.text!==text)pending={text,clientId:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}
  const seq=++request,attempt=pending,submitted=draft.value
  sending.value=true;loading=false
  try{
    const res=await post(url(),attempt)
    sent?.(true)
    // 切到后台后仍可能收到发送回执，只清理对应的原稿，旧页面的消息列表继续作废。
    if(pending===attempt && owner===experience.account?.id){
      pending=null
      if(draft.value===submitted)draft.value=''
    }
    if(!current(seq))return
    error.value='';unsent=false;faces.value=false
    await render(res.data,false,seq)
  }catch(e){sent?.(false);if(current(seq)){unsent=!!pending;error.value=pending?errText(e,'发送未确认，请重试'):'消息已发送，记录未同步完整'}}
  finally{if(seq===request)sending.value=false}
}
</script>

<style scoped>
.desk{height:100vh;display:flex;flex-direction:column;background:#f8f6f2;color:#382f27;overflow:hidden}
.property,.composer{flex:none;display:flex;align-items:center;gap:12px;background:#fff;padding:15px 18px}
.property{border-bottom:1px solid #ede7dd}
.property-text{min-width:0;flex:1}.title,.sub,.time{display:block}.title{font-size:17px;font-weight:600}.sub,.time,.earlier{font-size:12px;color:#80766c;margin-top:5px}
.history{height:0;flex:1;min-height:0}.transcript{padding:12px 16px}.state{padding:32px 22px;text-align:center;color:#796d61;font-size:14px;line-height:1.8}
.row{margin:14px 0;display:flex;flex-direction:column;align-items:flex-start}
.bubble{margin-top:7px;max-width:82%;border-radius:4px 16px 16px 16px;padding:12px 15px;box-sizing:border-box;overflow-wrap:anywhere;white-space:pre-wrap;line-height:1.6;font-size:15px;background:white}
.offer-card{margin:7px 0;width:100%;max-width:350px;display:flex;flex-direction:column;gap:7px;padding:16px;background:#fff;border:1px solid #eadcc8;border-radius:4px 16px 16px 16px;box-sizing:border-box;font-size:14px;line-height:1.55;overflow-wrap:anywhere}
.offer-caption{font-size:12px;color:#855429;letter-spacing:1px}
.offer-title{font-weight:600;font-size:18px;line-height:1.4;color:#372c23}
.offer-dates,.offer-hint{font-size:13px;color:#716452}
.offer-total{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 12px;border-top:1px solid #f0e8dd;padding-top:9px;margin-top:3px}
.offer-price{font-size:20px;font-weight:600;color:#895328}
.offer-go{background:#88572f;color:white;margin:6px 0 0;line-height:43px;font-size:15px;border-radius:24px}
.offer-again{background:#fff5e6;color:#814b21;margin:0;line-height:41px;font-size:15px;border-radius:24px}
.mine{align-items:flex-end}.mine .bubble{border-radius:16px 4px 16px 16px;background:#f3e4d1;color:#49341e}
.tail{height:6px}.earlier{padding:6px 12px;background:transparent}
.composer{border-top:1px solid #ede7dd;padding:12px 14px calc(12px + env(safe-area-inset-bottom));align-items:flex-end}
.send,.login{flex:none;margin:0;color:white;background:#88572f;padding:0 17px;font-size:15px;line-height:42px;border-radius:12px}
.login{margin:20px auto;max-width:160px}.send[disabled]{opacity:.5;background:#986d48;color:white}
.error{padding:10px;text-align:center;font-size:13px;color:#94482a;background:#fff1de}
button::after{border:0}
.chat-link{display:block;align-self:flex-start;background:#fff5e6;color:#814b21;border:1px solid #eed9bc;font-size:14px;line-height:38px;border-radius:20px;margin:6px 0 0;padding:0 18px}
.face{display:flex;align-items:center;justify-content:center;width:38px;height:42px;flex:none;padding:0;margin:0;background:none}
.face image{width:36px;height:36px}
.composer.expanded{padding-bottom:8px}
.withdrawn{align-self:center;font-size:12px;color:#887b70;padding:8px 0}
</style>
