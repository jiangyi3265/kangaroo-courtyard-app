<template>
  <view class="k-page care" :class="$userSurface">
    <k-topbar :title="agent ? (channel==='booking'?'订房接待':'普通咨询') : '袋鼠在线客服'" back :fab="false" />
    <!-- #ifndef MP-WEIXIN -->
    <view v-if="!agent" class="banner">
      <view class="tile"><k-icon name="headset" :size="23" color="red"/></view>
      <view class="person"><text class="name">袋鼠客服</text><text class="sub">可以先离开，回复会保留在「消息」里</text></view>
    </view>
    <!-- #endif -->
    <view v-if="agent && ready" class="banner">
      <view class="tile"><k-icon :name="channel==='booking'?'house':'message-circle'" :size="22" color="red"/></view>
      <view class="person">
        <text class="name">{{ header.nickname || '咨询用户' }} · 会员 {{ header.memberNo }}</text>
        <text class="sub">{{ header.title || '袋鼠内普通咨询' }}</text>
      </view>
      <button class="handoff" :disabled="sending || !!recalling || transferring" @click="showTransfer">转接</button>
    </view>
    <!-- #ifdef MP-WEIXIN -->
    <k-care-reminder v-if="agent" ref="agentReminder" :active="ready && !login" :last-id="rows.length ? rows[rows.length-1].msgId : 0" compact />
    <k-reply-reminder v-else ref="guestReminder" target="general" :active="ready && !login" :last-id="rows.length ? rows[rows.length-1].msgId : 0"
      compact channel-note="微信客服会另开会话，回复在微信里查看，提醒以微信设置为准，不参加袋鼠内评分。">
      <button class="wechat" open-type="contact" :session-from="contactFrom" hover-class="k-press"><k-icon name="wechat" :size="19" color="green"/>微信客服</button>
    </k-reply-reminder>
    <!-- #endif -->
    <scroll-view class="history" scroll-y :scroll-into-view="anchor">
      <view v-if="login" class="state">登录后可以发送咨询和查看回复<button class="primary" @click="go(R.login)">去登录</button></view>
      <view v-else-if="!ready && !error" class="state">正在打开会话…</view>
      <view v-else class="stream">
        <button v-if="more" class="earlier" :disabled="sending || loading" @click="load(true)">查看更早消息</button>
        <view v-if="!agent && ready && !rows.length" class="row">
          <text class="who">袋鼠客服</text>
          <text class="bubble">你好，今天想问点什么？</text>
          <text class="hint">袋鼠客服的回复保留在「消息」里。</text>
          <!-- #ifdef MP-WEIXIN -->
          <text class="sub">点「发送」时可选微信提醒。勾选「总是保持以上选择」后可自动补充，不订阅也能咨询。</text>
          <text class="sub">发截图可点上方「微信客服」，两边的记录分开保存。</text>
          <!-- #endif -->
        </view>
        <view v-for="m in rows" :key="m.msgId" :id="'line'+m.msgId" class="row" :class="{mine:m.mine}">
          <text v-if="m.recalled" class="withdrawn">客服已撤回一条消息</text>
          <template v-else>
          <view class="who">
            <text>{{ m.label }} · {{ m.time }}</text>
            <button v-if="agent && m.until > clock" class="recall" :disabled="!!recalling" @click="recall(m)">撤回</button>
          </view>
          <k-care-body v-if="m.content && m.content.includes('[袋鼠·')" :content="m.content" :mine="m.mine" channel="notice" />
          <text v-else class="bubble" selectable>{{ m.content }}</text>
          <view v-if="m.links.length" class="links">
            <button v-for="a in m.links" :key="a.value" @click="followLink(a)">{{a.label}} ›</button>
          </view>
          <k-care-rating v-if="m.rateable && (m.stars || (!agent && !m.mine))" :alias="m.alias" :stars="m.stars || 0" :busy="!!ratingId" @rate="submitRating(m,$event)" />
          </template>
        </view>
        <view id="chatend" class="bottom" />
      </view>
    </scroll-view>
    <button v-if="error" class="retry" :disabled="sending" @click="retry">{{ error }} · 点此刷新</button>
    <view v-if="ready && agent && channel==='booking'" class="tools">
      <button @click="openPicker" :disabled="sending || transferring || !!recalling"><k-icon name="house" :size="15" color="red"/> 发送房源</button>
      <button @click="pasteUrl" :disabled="sending">粘贴网址</button>
    </view>
    <view v-if="ready && !login" class="composer" :class="{expanded:faces}">
      <button class="face" aria-label="选择袋鼠表情" @click="faces=!faces" :disabled="sending"><k-icon v-if="faces" name="x" :size="24" color="red"/><image v-else mode="aspectFit" :webp="true" :src="careFace"/></button>
      <k-care-draft v-model="draft" channel="notice" @focus="faces=false" :disabled="sending" :placeholder="agent?'输入客服回复':'输入想咨询的问题'" />
      <button class="primary" :disabled="sending || !draft.trim()" @click="send">{{ sending?'发送中':'发送' }}</button>
    </view>
    <k-care-stickers v-if="faces && ready" channel="notice" :disabled="sending" @pick="appendText" />
    <view v-if="picking || forwarding" class="shade" @click.self="dismiss">
      <view class="sheet">
        <view class="tools"><text class="sheet-title">{{picking ? (stay ? '选房方案' : '选择直营房源') : '转接给其他客服'}}</text><button :disabled="transferring || sending" @click="dismiss">关闭</button></view>
        <template v-if="picking && stay">
          <view class="tools"><text class="person name">{{stay.stayName}}</text><button :disabled="sending" @click="findStays(stayPage)">换房源</button></view>
          <view class="dates">
            <picker mode="date" :value="checkIn" :start="today" :end="latest" :disabled="sending" @change="changeDates('date',$event)"><text class="sub">入住</text>{{checkIn}}</picker>
            <picker :range="nightOptions" :value="nights-7" :disabled="sending" @change="changeDates('nights',$event)"><text class="sub">晚数</text>{{nights}} 晚</picker>
            <picker :range="guestOptions" :value="guests-1" :disabled="sending" @change="changeDates('guests',$event)"><text class="sub">人数</text>{{guests}} 人</picker>
          </view>
          <view class="tools"><text class="sub">{{checkOut}} 离店</text><button :disabled="sending" @click="loadRooms">刷新房型</button></view>
          <scroll-view scroll-y class="choices rooms">
            <text class="sub" v-if="!rooms.length">{{ pickerHint || '暂无房型，请更换日期或房源' }}</text>
            <button v-for="r in rooms" :key="r.roomTypeId" class="option" :class="{picked:r.roomTypeId===roomId}" :disabled="sending || !r.bookable" @click="previewRoom(r)">
              {{r.typeName}}<text class="sub">{{r.bookable ? (r.bedDesc || r.summary || '可订') : (r.reason || '暂不可订')}}</text>
            </button>
          </scroll-view>
          <view v-if="quote && !expired" class="quote">
            <view class="tools"><text class="person">{{quote.typeName}} · {{quote.basis}}</text><text class="name">¥{{quote.amount}}</text></view>
            <text class="sub">{{quote.notice || '由用户核对后预订并付款，发送方案不锁房。'}}</text>
            <button class="primary" :disabled="sending" @click="sendOffer">{{sending?'发送中':'确认发送给会员 '+header.memberNo}}</button>
          </view>
          <text v-else-if="rooms.length" class="hint">{{expired ? '会话或报价已更新，请重新选择房型核价' : (pickerHint || '点选可订房型，查看实时总价。')}}</text>
        </template>
        <template v-else-if="picking">
          <view class="tools"><input v-model="keyword" class="editor" maxlength="50" placeholder="输入直营房源名称" confirm-type="search" @confirm="findStays(1)"/><button @click="findStays(1)">搜索</button></view>
          <scroll-view scroll-y class="choices">
            <text class="sub" v-if="!options.length">{{ pickerHint || '没有找到直营房源' }}</text>
            <view class="option source" v-for="s in options" :key="s.stayId">
              <view class="person">{{s.stayName}}<text class="sub">{{s.city}}</text></view>
              <button @click="insertStay(s)">发链接</button><button class="pick" @click="chooseStay(s)">选房型</button>
            </view>
            <view class="tools"><button v-if="stayPage>1" @click="findStays(stayPage-1)">上一页</button><button v-if="stayMore" @click="findStays(stayPage+1)">下一页</button></view>
          </scroll-view>
          <text class="hint">链接会放入输入框。选房型可核价后发送预订卡片。</text>
        </template>
        <template v-else-if="forwarding">
          <text class="sub">转接后对方将继续接待，你将无法再查看和回复这段咨询。</text>
          <scroll-view scroll-y class="choices">
            <text v-if="!options.length" class="sub">{{ pickerHint || '暂无其他可接待的客服' }}</text>
            <button class="option" v-for="a in options" :key="a.memberNo" :disabled="transferring" @click="transfer(a)">{{ a.alias || '客服' }} · 会员 {{a.memberNo}}</button>
          </scroll-view>
        </template>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, nextTick, watch } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { ensureSession, experience, refreshUnread } from '@/common/experience.js'
import { get, post } from '@/common/request.js'
import { go, toast, back } from '@/common/screen.js'
import { errText, confirm, todayCn, shiftDate } from '@/common/ui.js'
import { careFace } from './care-art.js'
import R from '@/common/routes.js'
const agent=ref(false),channel=ref(''),header=ref({}),ready=ref(false),login=ref(false)
const rows=ref([]),draft=ref(''),anchor=ref(''),more=ref(false),error=ref('')
const loading=ref(false),sending=ref(false)
const agentReminder=ref(null),guestReminder=ref(null)
const faces=ref(false),ratingId=ref(0)
const forwarding=ref(false),transferring=ref(false)
const picking=ref(false),keyword=ref(''),options=ref([]),pickerHint=ref(''),stayPage=ref(1),stayMore=ref(false)
let lookup=0
function resetTools(){++lookup;picking.value=false;faces.value=false;forwarding.value=false;transferring.value=false;options.value=[];clearOffer()}
function dismiss(){if(!transferring.value&&!sending.value)resetTools()}
async function submitRating(m,n){
  const id=m.msgId,user=owner
  if(ratingId.value || agent.value || !id || ![1,2,3,4,5].includes(n) || !visible || !user || user!==experience.account?.id)return
  const item=rows.value.find(r=>r.msgId===id)
  if(!item?.rateable || item.mine || item.recalled || item.stars)return
  ratingId.value=id
  try{
    await post('/app/care/mine/'+id+'/rating/'+n,{})
    if(visible && owner===user && ratingId.value===id){
      const found=rows.value.find(r=>r.msgId===id)
      if(found && !found.recalled)found.stars=n
      ratingId.value=0;toast('谢谢你的评价')
    }
  }catch(e){
    if(visible && owner===user && ratingId.value===id){toast(errText(e)||'评价失败，请重试');if(Number(e.code)===409){ratingId.value=0;load()}}
  }finally{if(owner===user && ratingId.value===id)ratingId.value=0}
}
function appendText(text){
  if(!ready.value||!visible||owner!==experience.account?.id||sending.value)return
  if(draft.value.length+text.length>500)return toast('消息最多 500 字，请分开发送')
  draft.value+=text
}
function inTransfer(n){
  return n===lookup && agent.value && visible && ready.value && forwarding.value && owner && owner===experience.account?.id
}
async function showTransfer(){
  if(!agent.value || !visible || !ready.value || owner!==experience.account?.id || sending.value || recalling.value || transferring.value)return
  resetTools()
  const n=lookup
  forwarding.value=true;pickerHint.value='正在查找可接待的客服…'
  try{
    const {data}=await get(path+'/agents')
    if(!inTransfer(n))return
    options.value=data.filter(a=>a.memberNo);pickerHint.value=''
  }catch(e){
    if(!inTransfer(n))return
    if([401,403,404].includes(Number(e.code)))return fail(e)
    pickerHint.value=errText(e,'未能加载，请关闭后再试')
  }
}
async function transfer(a){
  const n=lookup
  if(!inTransfer(n) || transferring.value || !options.value.some(item=>item.memberNo===a.memberNo))return
  transferring.value=true
  try{
    const yes=await confirm('确认转接？','转给'+(a.alias||'客服')+'（会员 '+a.memberNo+'）后，你将无法继续查看或回复此咨询。未发送的草稿也将清除。')
    if(!yes || !inTransfer(n))return
    ++serial;loading.value=false
    await post(path+'/transfer',{memberNo:a.memberNo},{retry:false})
    if(!inTransfer(n))return
    stop();clearDraft();toast('已转接');back()
  }catch(e){
    if(!inTransfer(n))return
    if([401,403,404].includes(Number(e.code)))return fail(e)
    resetTools()
    toast(errText(e,'转接结果未确认，请刷新查看'))
    load()
  }finally{if(n===lookup)transferring.value=false}
}
const stay=ref(null),rooms=ref([]),roomId=ref(0),quote=ref(null)
const today=ref(''),checkIn=ref(''),nights=ref(7),guests=ref(1)
const latest=computed(()=>shiftDate(today.value,180)),checkOut=computed(()=>shiftDate(checkIn.value,nights.value))
const nightOptions=Array.from({length:24},(_,i)=>(i+7)+' 晚'),guestOptions=['1 人','2 人','3 人','4 人','5 人','6 人']
const lastMessage=()=>String(rows.value[rows.value.length-1]?.msgId||0)
const expired=computed(()=>!!quote.value && (lastMessage()!==quote.value.lastId || (clock.value && checkIn.value<todayCn())))
function clearOffer(){
  stay.value=null;rooms.value=[];roomId.value=0;quote.value=null;pickerHint.value=''
}
function canChoose(n=lookup){
  return n===lookup && agent.value && channel.value==='booking' && visible && ready.value && !blocked && owner && owner===experience.account?.id &&
    !forwarding.value && !transferring.value && !sending.value && !recalling.value && lastMessage()!=='0'
}
function openPicker(){
  if(!canChoose())return
  faces.value=false;keyword.value='';picking.value=true;return findStays(1)
}
async function findStays(pageNum){
  if(!picking.value||!canChoose())return
  const n=++lookup
  clearOffer()
  options.value=[];pickerHint.value='正在查找…';stayMore.value=false;stayPage.value=pageNum
  try{
    const {data}=await get('/app/stay/list',{keyword:keyword.value.trim(),operateMode:'direct',pageNum,pageSize:20})
    if(!canChoose(n))return
    options.value=data.rows.filter(s=>s.operateMode==='direct'&&Number.isSafeInteger(+s.stayId)&&s.stayId>0&&s.stayName)
    stayMore.value=!!data.hasMore;pickerHint.value=''
  }catch(e){offerError(n,e,'房源加载失败，请重新搜索')}
}
function offerError(n,e,hint){
  if(!canChoose(n))return
  if([401,403].includes(Number(e.code)))return fail(e)
  pickerHint.value=errText(e,hint)
}
function directStay(s){
  return picking.value && canChoose() && !stay.value && options.value.find(x=>x.stayId===s?.stayId && x.operateMode==='direct')
}
function insertStay(s){
  s=directStay(s)
  if(!s)return
  appendText((draft.value?'\n':'')+'「房源」'+s.stayName.replace(/[\r\n]+/g,' ')+'\n/pages/stays/detail?stayId='+Number(s.stayId)+'\n')
  dismiss()
}
function chooseStay(s){
  const found=directStay(s)
  if(!found)return
  stay.value=found;today.value=checkIn.value=todayCn();nights.value=7;guests.value=1
  return loadRooms()
}
function changeDates(field,event){
  if(!canChoose()||!stay.value)return
  const val=event.detail.value
  if(field==='date' && val>=todayCn() && val<=latest.value && shiftDate(val,0)===val)checkIn.value=val
  else if(field==='nights' && nightOptions[val])nights.value=7+Number(val)
  else if(field==='guests' && guestOptions[val])guests.value=1+Number(val)
  else return
  return loadRooms()
}
function dates(){return {checkIn:checkIn.value,checkOut:checkOut.value,guests:guests.value}}
async function loadRooms(){
  if(!canChoose()||!stay.value)return
  const n=++lookup
  today.value=todayCn()
  rooms.value=[];roomId.value=0;quote.value=null;pickerHint.value='正在查询可订房型…'
  if(checkIn.value<today.value){pickerHint.value='请重新选择入住日期';return}
  try{
    const {data}=await get('/app/stay/'+stay.value.stayId+'/room-types',dates())
    if(!canChoose(n))return
    rooms.value=data.filter(r=>Number.isSafeInteger(+r.roomTypeId)&&r.roomTypeId>0&&r.typeName)
    pickerHint.value=''
  }catch(e){offerError(n,e,'请刷新房型重试')}
}
async function previewRoom(r){
  if(!canChoose()||!stay.value||!rooms.value.some(x=>x.roomTypeId===r?.roomTypeId&&x.bookable===true))return
  const n=++lookup,lastId=lastMessage()
  const selection={stayId:stay.value.stayId,roomTypeId:r.roomTypeId,...dates()}
  roomId.value=r.roomTypeId;quote.value=null;pickerHint.value='正在核对实时价格…'
  try{
    const {data}=await get(path+'/offer',selection)
    if(!canChoose(n))return
    if(!data?.previewKey || !Number.isSafeInteger(Number(data.payFen)) || Number(data.payFen)<=0 ||
       Object.keys(selection).some(k=>String(data[k])!==String(selection[k])))throw new Error('报价已变化，请刷新房型')
    quote.value={...data,lastId,amount:(data.payFen/100).toFixed(2),clientId:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,13),
      notice:data.payable?'':(data.notice||'暂不支持在线支付，用户可联系确认。')}
    pickerHint.value=''
  }catch(e){offerError(n,e,'请重新点选房型核价')}
}
async function sendOffer(){
  if(!canChoose()||!stay.value||!quote.value||expired.value||checkIn.value<todayCn())return
  const {stayId,roomTypeId,previewKey,lastId,clientId}=quote.value
  const seq=++serial
  sending.value=true;loading.value=false
  agentReminder.value?.topUp?.()
  try{
    const {data}=await post(path,{kind:'offer',stayId,roomTypeId,...dates(),previewKey,lastId,clientId},{retry:false})
    if(!valid(seq))return
    resetTools()
    await apply(data,false,seq)
  }catch(e){
    if(!valid(seq))return
    const code=Number(e.code)
    if([401,403].includes(code))return fail(e)
    if([404,409,422,423].includes(code)){
      quote.value=null;roomId.value=0
      pickerHint.value=errText(e,'房态或会话已变化，请刷新后重新核价')
    }else toast(errText(e,'发送结果未确认，请查看会话后重试'))
    sending.value=false
    return load()
  }finally{if(valid(seq))sending.value=false}
}
function pasteUrl(){
  const user=owner
  uni.getClipboardData({success:r=>{
    if(user!==owner||!visible)return
    const link=String(r.data||'').trim()
    if(!/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:[/?#][^\s]*)?$/i.test(link))return toast('请先复制完整的网页地址')
    appendText((draft.value?'\n':'')+link+'\n')
  },fail:()=>toast('请长按输入框粘贴网址')})
}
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
const contactFrom=computed(()=>String(experience.account?.id||'guest')+'|support-fab')
const recalling=ref(0),clock=ref(Date.now())
let tick
function hideReply(m){
  return {...m,content:'客服已撤回一条消息',recalled:true,until:0,links:[],stars:null,rateable:false}
}
function recall(m){
  if(!agent.value || !visible || recalling.value || !m.until || m.recalled)return
  const user=owner,room=path
  uni.showModal({title:'撤回这条回复？',content:'对方会看到撤回提示。已送达的微信通知无法撤回。',confirmText:'撤回',success:async r=>{
    if(!r.confirm || recalling.value || !visible || user!==owner || owner!==experience.account?.id || room!==path)return
    if(Date.now()>=m.until)return toast('已超过两分钟')
    recalling.value=m.msgId
    try{
      await post(room+'/recall/'+m.msgId,{})
      if(visible && owner===user && room===path){
        const row=rows.value.find(x=>x.msgId===m.msgId)
        if(row)Object.assign(row,hideReply(row))
        toast('已撤回')
      }
    }catch(e){if(visible && owner===user)toast(errText(e)||'撤回失败，请刷新查看')}
    finally{recalling.value=0;if(visible && owner===user)load()}
  }})
}
let path='',owner,visible=false,timer,serial=0,pending=null,blocked=false
onLoad(q=>{
  agent.value=!!(q?.channel || q?.id)
  if(!agent.value)path='/app/care/mine'
  else if(['booking','general'].includes(q.channel) && /^[1-9]\d{0,15}$/.test(q.id||'')){
    channel.value=q.channel;path='/app/care/rooms/'+q.channel+'/'+q.id
  }
})
onShow(start)
onHide(stop)
onUnload(stop)
watch(()=>experience.account?.id,uid=>{
  if(owner && owner!==uid){const restart=visible;stop();clearDraft();owner=null;if(restart)start()}
})
function clearDraft(){draft.value='';pending=null}
function clearHistory(){header.value={};rows.value=[];more.value=false;anchor.value='';ready.value=false;ratingId.value=0}
function stop(){
  // 看过的会话提醒在服务端已算已读，离开时同步红点
  if(visible && ready.value)refreshUnread().catch(()=>{})
  resetTools()
  visible=false;clearInterval(timer);clearInterval(tick);serial++;loading.value=false;sending.value=false;clearHistory()
}
async function start(){
  stop();visible=true;blocked=false;error.value='';login.value=false
  if(!path){error.value='会话地址无效，请从列表重新进入';return}
  const seq=serial
  await ensureSession().catch(()=>{})
  if(!visible || seq!==serial)return
  if(owner!==experience.account?.id)clearDraft()
  owner=experience.account?.id
  if(!owner){login.value=true;return}
  load()
  // 网络抖动后自动恢复。登录失效、没有权限、会话不存在时不再重试。
  clearInterval(tick)
  clock.value=Date.now()
  if(agent.value)tick=setInterval(()=>{clock.value=Date.now()},1000)
  timer=setInterval(()=>{if(!loading.value && !sending.value && !blocked && !transferring.value)load()},4000)
}
function valid(seq){return visible && seq===serial && owner && owner===experience.account?.id}
function line(m){
  const fromUser=m.senderRole==='user'
  const mine=agent.value?!fromUser:fromUser
  const card=m.offer
  const label=fromUser?(mine?'我':'用户'):m.alias?'袋鼠·'+m.alias+(agent.value?'':'为您回复'):'客服'
  return {msgId:m.msgId,recalled:!!Number(m.recalled),until:m.recallSeconds?Date.now()+1000*Number(m.recallSeconds):0,stars:Number(m.stars)||null,rateable:Number(m.rateable)===1 || (m.rateable==null && !!Number(m.stars)),alias:m.alias||'',links:bookingActions(m),mine,label,time:String(m.createTime||'').replace('T',' ').slice(5,16),
    content:card?'选房方案 · '+card.stayName+' '+card.typeName+'\n'+card.checkIn+' 至 '+card.checkOut+' · '+card.guests+'人'+(card.payFen?' · ¥'+(card.payFen/100).toFixed(2):''):m.content}
}
async function apply(data,older,seq){
  const oldFirst=rows.value[0]?.msgId,oldLast=rows.value[rows.value.length-1]?.msgId
  const merged=new Map(rows.value.map(m=>[m.msgId,m]))
  let batch=data
  while(true){
    for(const row of batch.rows){
      const old=merged.get(row.msgId),now=line(row)
      if(old?.stars && !now.stars)now.stars=old.stars
      if(old?.until && now.until)now.until=Math.min(old.until,now.until)
      merged.set(row.msgId,old?.recalled||now.recalled?hideReply(now):now)
    }
    for(const id of batch.recalledIds||[])if(merged.has(id))merged.set(id,hideReply(merged.get(id)))
    const before=batch.rows[0]?.msgId
    if(older || !oldLast || !batch.hasMore || before<=oldLast)break
    if(!before)throw new Error('会话加载不完整')
    batch=(await get(path,{before})).data
    if(!valid(seq))return
    if(!(batch.rows[0]?.msgId<before))throw new Error('会话加载不完整')
  }
  if(older || !oldLast)more.value=!!data.hasMore
  header.value={memberNo:data.memberNo,nickname:data.nickname,title:data.title}
  error.value='';ready.value=true
  if(merged.size===rows.value.length){
    for(const r of rows.value){
      const fresh=merged.get(r.msgId)
      if(fresh && !r.recalled)Object.assign(r,fresh)
    }
    if(merged.get(ratingId.value)?.recalled)ratingId.value=0
    return
  }
  for(const r of rows.value)if(r.recalled)merged.set(r.msgId,r)
  if(merged.get(ratingId.value)?.recalled)ratingId.value=0
  rows.value=[...merged.values()].sort((a,b)=>a.msgId-b.msgId)
  anchor.value='';await nextTick()
  if(valid(seq))anchor.value=older?'line'+oldFirst:'chatend'
}
function fail(e){
  blocked=[401,403,404].includes(Number(e.code))
  if(blocked){++serial;loading.value=false;sending.value=false;clearHistory();clearDraft();resetTools()}
  error.value=errText(e)||'会话更新失败'
}
function retry(){if(ready.value)load();else start()}
async function load(older=false){
  if(!visible || !owner || owner!==experience.account?.id || sending.value || loading.value || transferring.value)return
  const seq=++serial;loading.value=true
  try{
    const {data}=await get(path,older?{before:rows.value[0].msgId}:{})
    if(valid(seq))await apply(data,older,seq)
  }catch(e){if(valid(seq))fail(e)}
  finally{if(valid(seq))loading.value=false}
}
async function send(){
  const text=draft.value.trim()
  if(!text || !ready.value || sending.value || !visible || !owner || owner!==experience.account?.id || forwarding.value)return
  const lastId=String(rows.value[rows.value.length-1]?.msgId||0)
  if(agent.value && lastId==='0')return
  const reminder = agent.value ? agentReminder.value : guestReminder.value
  const sent = reminder?.topUp?.()
  if(!pending || pending.text!==text)
    pending={text,lastId,clientId:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,13)}
  const seq=++serial
  sending.value=true;loading.value=false
  try{
    const {data}=await post(path,pending)
    sent?.(true)
    if(!valid(seq))return
    faces.value=false;clearDraft()
    await apply(data,false,seq)
  }catch(e){
    sent?.(false)
    if(!valid(seq))return
    if(Number(e.code)===409){pending=null;toast('会话已更新，请刷新后核对草稿')}
    if(Number(e.code)===422){pending=null;toast(errText(e)||'请修改消息后重试')}
    else fail(e)
  }finally{if(valid(seq))sending.value=false}
}
</script>

<style scoped>
.care{height:100vh;display:flex;flex-direction:column;overflow:hidden;background:linear-gradient(#fcf4e7,#f7f5f1 40%);color:#392f27}
.banner,.composer{display:flex;align-items:center;background:#fff;gap:12px;flex:none;padding:13px 16px}
.banner{border-bottom:1px solid #eee8df}
.tile{width:42px;height:42px;background:#faecd7;border-radius:14px;display:flex;align-items:center;justify-content:center}
.person{min-width:0;flex:1}
.name,.sub{display:block;overflow-wrap:anywhere}
.name{font-size:16px;font-weight:600}
.sub,.hint,.who{font-size:12px;line-height:1.6;color:#756653}
.sub{margin-top:3px}
.history{flex:1;height:0;min-height:0}
.stream{padding:0 16px}
.row{display:flex;align-items:flex-start;flex-direction:column;margin:17px 0}
.row:first-child{margin-top:24px}
.row.mine{align-items:flex-end}
.bubble{white-space:pre-wrap;word-break:break-all;max-width:82%;border-radius:4px 16px 16px 16px;background:#fff;padding:11px 14px;font-size:16px;line-height:1.55;margin-top:5px}
.mine .bubble{background:#825631;color:#fff;border-radius:16px 4px 16px 16px}
.hint{margin-top:14px}
button{padding:0;margin:0;background:none;color:#815128;font-size:14px;line-height:40px}
button::after{border:none}
.wechat,.handoff{display:flex;flex:none;align-items:center;gap:4px;padding:0 12px;border-radius:18px;font-weight:500;background:#fbf2e6;line-height:38px}
.wechat{position:relative;background:transparent;padding:0 14px 0 0;color:#386435;font-size:13px;white-space:nowrap}
.wechat::after{content:'';position:absolute;left:auto;right:0;top:10px;width:1px;height:18px;background:#eee8df;transform:none;border-radius:0}
@media(max-width:350px){.wechat{padding-right:8px;gap:3px}}
.earlier{margin:10px auto 0}
.primary{padding:0 18px;font-size:15px;background:#89572e;color:#fff;line-height:42px;border-radius:13px}
.primary[disabled]{background:#eee4d7;color:#887664}
.state{padding:54px 20px;text-align:center;color:#796b60;font-size:15px}
.state .primary{margin:18px auto;width:120px}
.retry{padding:10px 16px;line-height:1.65;background:#fff0de;color:#8d4626;border-radius:0}
.composer{border-top:1px solid #eee8df;align-items:flex-end;padding:12px 14px calc(12px + env(safe-area-inset-bottom))}
.editor{flex:1;min-width:0;min-height:22px;max-height:124px;line-height:22px;font-size:16px;border-radius:13px;padding:10px 12px;background:#f6f4ef}
.bottom{height:2px}
.links button{color:#87582f;line-height:32px;font-size:13px;margin-top:3px}
.links,.tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.links button{background:white;border:1px solid #eadcca;border-radius:12px;padding:0 12px}
.tools{background:#fff;flex-shrink:0;padding:4px 16px 0}
.tools button{display:flex;align-items:center;gap:5px}
.face{display:flex;align-items:center;justify-content:center;width:38px;height:42px;flex:none}
.face image{width:36px;height:36px}
.composer.expanded{padding-bottom:8px}
.shade{position:fixed;inset:0;z-index:20;background:rgba(40,27,14,.36);display:flex;align-items:flex-end}
.sheet{width:100%;max-height:90vh;overflow:auto;background:white;border-radius:22px 22px 0 0;padding:16px 20px calc(20px + env(safe-area-inset-bottom));box-sizing:border-box}
.sheet .tools{padding:0 0 10px;justify-content:space-between}
.sheet-title{font-size:17px;font-weight:600}
.choices{height:38vh}
.option{display:block;width:100%;padding:12px 4px;line-height:22px;font-weight:500;text-align:left;border-bottom:1px solid #f1ece7;border-radius:0}
.source,.dates{display:flex;align-items:center;gap:12px;font-size:15px;box-sizing:border-box;overflow-wrap:anywhere}
.source button{flex:none;font-size:13px}
.source .pick{background:#87582f;color:white;border-radius:18px;line-height:36px;padding:0 12px}
.dates{gap:6px}
.dates picker,.quote{display:block;border-radius:12px;background:#faf5ed;padding:6px 10px 10px}
.dates picker{flex:1;color:#87582f;white-space:nowrap}
.rooms{height:24vh}
.rooms .option{padding:9px;border-radius:10px;white-space:normal;box-sizing:border-box}
.rooms .picked{background:#fff1dc;font-weight:600}
.quote{margin-top:8px;font-size:14px;overflow-wrap:anywhere}
.quote .tools{padding:4px 0;background:none}
.quote .primary{margin-top:8px;width:100%}
.withdrawn{align-self:center;font-size:12px;color:#887b70;padding:8px 0}
.who{display:flex;align-items:center;gap:8px}
.who .recall{font-size:13px;color:#8b542e;padding:0 8px;line-height:30px;margin:0;background:#f7ecdf;border-radius:14px}
.who .recall::after{border:0}
</style>
