<template>
  <view class="k-page reception" :class="$userSurface">
    <k-topbar title="客服工作台" back :fab="false" />
    <view class="tabs">
      <button v-for="tab in tabs" :key="tab.key" :class="{selected:channel===tab.key}" @click="switchTab(tab.key)">{{ tab.name }}</button>
      <button class="refresh" @click="refreshDesk">{{ loading ? '更新中' : '刷新' }}</button>
    </view>
    <view v-if="tabs.length" class="identity">
      <template v-if="editing">
        <view class="alias-line">
          <text>袋鼠·</text>
          <input class="alias-field" :focus="editing" :disabled="saving" v-model="newAlias" :maxlength="12" placeholder="输入客服艺名" confirm-type="done" @confirm="saveAlias"/>
          <button :disabled="saving" @click="editing=false">取消</button>
          <button class="alias-save" :disabled="saving" @click="saveAlias">{{saving ? '保存中' : '保存'}}</button>
        </view>
        <text class="alias-hint">最多 12 个中英文或数字，留空恢复默认称呼。只影响新回复。</text>
      </template>
      <view v-else class="alias-line">
        <text class="alias-name">{{alias ? '袋鼠·'+alias : '客服艺名'}}</text>
        <button @click="editAlias"><k-icon name="edit" color="red" :size="14" /> {{alias ? '修改艺名' : '设置艺名'}}</button>
      </view>
    </view>
    <!-- #ifdef MP-WEIXIN -->
    <k-care-reminder ref="reminder" :active="ready && tabs.length > 0" />
    <k-care-reminder v-if="canManageGroups" :group-codes="true" :active="canManageGroups" :expand-cities="openGroups" />
    <!-- #endif -->
    <view v-if="error" class="state" @click="start">{{ error }} · 点此重试</view>
    <view v-if="!ready && !error" class="state">正在读取咨询…</view>
    <view v-else-if="ready && !rows.length && !error" class="state">
      <k-icon name="message-circle" color="muted" :size="30" />
      <text>暂无{{ channel==='booking'?'订房':'普通' }}咨询</text>
    </view>
    <view v-if="rows.length" class="list">
      <view v-for="chatRow in rows" :key="chatRow.convId" class="conversation" hover-class="k-press" @click="openRoom(chatRow)">
        <view class="tile"><k-icon :name="channel==='booking'?'house':'message-circle'" color="red" :size="22" /></view>
        <view class="body">
          <view class="heading">
            <text class="name">{{ chatRow.nickname || '会员 '+chatRow.memberNo }}</text>
            <text class="time">{{ chatRow.time }}</text>
          </view>
          <text class="context">{{ chatRow.context }}</text>
          <view class="preview">
            <text class="snippet">{{ chatRow.lastRole==='user'?'':'客服 · ' }}{{ chatRow.lastMsg }}</text>
            <text v-if="chatRow.transferred" class="pending">待接手</text>
            <text v-else-if="chatRow.lastRole==='user'" class="pending">待回复</text>
          </view>
        </view>
      </view>
    </view>
    <view v-if="ready && (page>1 || more)" class="pager">
      <button :disabled="page===1 || loading" @click="load(page-1)">上一页</button>
      <text>第 {{ page }} 页</text>
      <button :disabled="!more || loading" @click="load(page+1)">下一页</button>
    </view>
    <text v-if="ready" class="note">这里只显示分给你的咨询。微信客服会话请在微信中回复。</text>
  </view>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { ensureSession, experience } from '@/common/experience.js'
import { get, post } from '@/common/request.js'
import { go, toast } from '@/common/screen.js'
import { errText } from '@/common/ui.js'
const channel=ref(''),tabs=ref([]),rows=ref([]),error=ref('')
const reminder=ref(null), openGroups=ref(false)
const canManageGroups=computed(()=>tabs.value.some(t=>t.key==='general'))
const page=ref(1),more=ref(false),loading=ref(false),ready=ref(false)
const alias=ref(''),newAlias=ref(''),editing=ref(false),saving=ref(false)
let revision=0
function resetAlias(){
  revision++
  alias.value='';newAlias.value='';editing.value=false;saving.value=false
}
function editAlias(){
  if(!active || !tabs.value.length || owner!==experience.account?.id || saving.value)return
  newAlias.value=alias.value;editing.value=true
}
async function saveAlias(){
  if(!active || !editing.value || !tabs.value.length || owner!==experience.account?.id || saving.value)return
  const value=newAlias.value.trim()
  if(!/^[\u4e00-\u9fffA-Za-z0-9]{0,12}$/.test(value))return toast('请填写 12 字内的中英文或数字')
  if(value===alias.value){editing.value=false;return}
  const rev=revision,user=owner
  const current=()=>active && rev===revision && user===experience.account?.id
  saving.value=true
  try{
    await post('/app/care/alias',{alias:value})
    if(!current())return
    alias.value=value;editing.value=false;toast(value?'艺名已更新':'已恢复默认称呼')
  }catch(e){
    if(!current())return
    if([401,403].includes(Number(e.code)))return start()
    toast(errText(e,'艺名保存失败，请重试'))
  }finally{if(current())saving.value=false}
}
let active=false,timer,owner,serial=0,preferred='',blocked=false
onLoad(q=>{preferred=q?.channel==='booking'?'booking':'general';openGroups.value=q?.panel==='groups'})
onShow(start)
onHide(stop)
onUnload(stop)
watch(()=>experience.account?.id,uid=>{if(owner && owner!==uid){const restart=active;stop();owner=null;preferred='';if(restart)start()}})
function reset(){rows.value=[];more.value=false;ready.value=false;error.value='';page.value=1}
function stop(){
  if(channel.value)preferred=channel.value
  resetAlias()
  active=false;clearInterval(timer);serial++;loading.value=false;tabs.value=[];channel.value='';reset()
}
async function start(){
  stop();active=true;blocked=false
  const seq=serial
  await ensureSession().catch(()=>{})
  if(!active || seq!==serial)return
  owner=experience.account?.id
  if(!owner){error.value='请先登录接待账号';return}
  loading.value=true
  try{
    const {data}=await get('/app/care/access')
    if(!valid(seq))return
    const available=[]
    if(data.general)available.push({key:'general',name:'普通咨询'})
    if(data.booking)available.push({key:'booking',name:'直营订房'})
    if(!available.length){error.value='当前账号没有接待权限';return}
    alias.value=data.alias||''
    tabs.value=available
    loading.value=false
    choose(available.some(t=>t.key===preferred)?preferred:available[0].key)
    // 网络抖动后自动恢复。接待资格被取消时不再重试。
    timer=setInterval(()=>{if(!loading.value && !blocked)load(page.value)},6000)
  }catch(e){if(valid(seq))error.value=errText(e)||'无法读取接待权限'}
  finally{if(valid(seq))loading.value=false}
}
function valid(seq){return active && seq===serial && owner && owner===experience.account?.id}
function switchTab(key){
  if(!active || !owner || owner!==experience.account?.id || key===channel.value || !tabs.value.some(t=>t.key===key))return
  reminder.value?.topUp?.()
  choose(key)
}
function refreshDesk(){
  if(!active || loading.value)return
  if(ready.value && owner && owner===experience.account?.id)reminder.value?.topUp?.()
  return start()
}
function choose(key){
  if(key===channel.value || !tabs.value.some(t=>t.key===key))return
  reset();channel.value=key;load(1)
}
async function load(n){
  if(!active || !channel.value || n<1)return
  const seq=++serial,kind=channel.value
  loading.value=true
  try{
    const {data}=await get('/app/care/rooms/'+kind,{page:n})
    if(!valid(seq))return
    rows.value=data.rows.map(r=>({...r,transferred:Number(r.pendingTransfer)===1,time:String(r.lastTime||'').replace('T',' ').slice(5,16),
      context:(r.title?r.title+' · ':'')+'会员 '+r.memberNo}))
    more.value=!!data.hasMore;page.value=n;ready.value=true;error.value=''
  }catch(e){
    if(!valid(seq))return
    blocked=[401,403].includes(Number(e.code))
    if(blocked){resetAlias();reset();tabs.value=[];channel.value=''}
    error.value=errText(e)||'咨询加载失败'
  }finally{if(valid(seq))loading.value=false}
}
function openRoom(r){
  if(active && owner===experience.account?.id && channel.value && rows.value.some(row=>row.convId===r.convId)){
    reminder.value?.topUp?.()
    go('/pages/notice/care-chat?channel='+channel.value+'&id='+r.convId)
  }
}
</script>

<style scoped>
.reception{background:#f7f5f1;color:#3b322b;min-height:100vh;padding-bottom:calc(28px + env(safe-area-inset-bottom))}
.tabs,.heading,.preview,.conversation,.pager{display:flex;align-items:center}
.tabs{padding:0 18px;gap:22px;background:#fff;border-bottom:1px solid #eee9e2}
button{background:none;font-size:15px;line-height:46px;padding:0;margin:0;color:#74695e;border-radius:0}
button::after{border:0}
.tabs .selected{color:#825126;font-weight:600;box-shadow:inset 0 -3px #ae7841}
.tabs .refresh{margin-left:auto;font-size:14px;color:#825126}
.identity{background:#fff;padding:5px 16px 6px;border-bottom:1px solid #f0e9df}
.alias-line{display:flex;align-items:center;gap:10px;color:#584531;font-size:14px}
.alias-line button{display:flex;align-items:center;gap:5px;line-height:36px;font-size:13px;flex:none;color:#84552f}
.alias-line .alias-save{color:white;padding:0 14px;border-radius:18px;background:#875730}
.alias-name,.alias-field{min-width:0;flex:1;font-size:15px}
.alias-name{font-weight:600;overflow-wrap:anywhere}
.alias-field{line-height:36px;height:36px;padding:0 8px;border-radius:9px;background:#faf6f1}
.alias-hint{display:block;font-size:12px;color:#766858;line-height:1.55;margin:4px 0}
.list{margin:14px;background:#fff;border-radius:16px;padding:0 14px}
.conversation{gap:12px;padding:17px 0}
.conversation+.conversation{border-top:1px solid #f0ece6}
.tile{width:44px;height:44px;flex:none;border-radius:14px;background:#f9f0e4;display:flex;align-items:center;justify-content:center}
.body,.name,.snippet{flex:1;min-width:0}
.name,.snippet,.context{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.name{font-size:16px;font-weight:600}
.heading,.preview{gap:8px}
.time,.note,.context,.pending{font-size:12px;font-variant-numeric:tabular-nums;color:#85786d}
.context{display:block;margin:4px 0 7px}
.snippet{font-size:14px;color:#685e55}
.pending{color:#97571f;background:#fcf1df;border-radius:6px;padding:2px 6px}
.state,.note{display:block;line-height:1.7;padding:8px 22px;text-align:center}
.state{font-size:15px;padding:80px 28px 56px;color:#766858}
.state text{display:block;margin-top:10px}
.pager{gap:24px;justify-content:center;font-size:13px}
.pager button[disabled]{opacity:.45}
</style>
