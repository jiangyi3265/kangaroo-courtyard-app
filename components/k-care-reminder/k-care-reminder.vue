<template>
  <view v-if="active" class="care-wx" :class="{ compact, regional: groupCodes }">
    <view class="wx-line">
      <view class="wx-label">
        <k-icon name="bell" color="red" :size="17"/>
        <text>{{ groupCodes ? '群码到期提醒' : '微信提醒' }}</text>
        <text v-if="ready" class="wx-left">剩 {{ quota }} 条</text>
      </view>
      <button v-if="ready && quota && !s.retry" class="wx-off" :disabled="busy" @click="stop">关闭</button>
      <button v-else-if="invite" class="wx-off" :disabled="busy" @click="skip">跳过</button>
      <button class="wx-add" :disabled="busy || (full && !s.retry)" @click="subscribe">{{ action }}</button>
    </view>
    <view v-if="groupCodes && loaded" class="due">
      <button class="due-toggle" @click="expanded=!expanded" :aria-expanded="expanded">
        <text>{{ cities.length ? '待换码 · ' + cities.length + ' 个城市' : '当前没有到期的群码' }}</text>
        <text v-if="cities.length">{{ expanded ? '收起' : '查看城市' }}</text>
      </button>
      <view v-if="expanded && cities.length">
        <scroll-view scroll-y class="due-list" :style="{ height: Math.min(5,cities.length)*38+'px' }">
          <view v-for="city in cities" :key="city.cityId" class="due-city">
            <text class="city-name">{{ city.fullName || city.name }}</text>
            <text :class="{ late: city.expiry !== day }">{{ city.expiry === day ? '今天到期' : city.expiry + ' 已到期' }}</text>
          </view>
        </scroll-view>
        <text class="wx-note">在电脑后台「城市字典 → 地区群码」上传新码，名单会自动更新。</text>
      </view>
    </view>
    <text v-if="hint" class="wx-note" :class="{issue: !!s.error || !!problem}">{{ hint }}</text>
    <button v-if="showSettings" class="settings" :disabled="busy" @click="openSettings">查看微信订阅设置</button>
  </view>
</template>

<script setup>
import { computed, ref, shallowRef, onBeforeUnmount, watch } from 'vue'
import { experience, getSessionRevision } from '@/common/experience.js'
import { get, post } from '@/common/request.js'
import { createSubscriptionController } from '@/common/subscription-core.js'
import { refill, refillState } from '@/common/visit-subscriptions.js'

const props=defineProps({ active:Boolean, compact:Boolean, groupCodes:Boolean, expandCities:Boolean, lastId:[Number,String] })
const cities=ref([]),day=ref(''),loaded=ref(false),expanded=ref(!!props.expandCities)
const s=shallowRef({}), quota=ref(0), limit=ref(5), problem=ref(''), stopping=ref(false), kinds=ref('')
const ready=computed(()=>!!s.value.enabled && s.value.groups?.length===1)
const full=computed(()=>ready.value && quota.value>=limit.value)
const settingsHelp=ref(false)
const showSettings=computed(()=>!props.groupCodes && (settingsHelp.value || refillState.value.remembered[s.value.groups?.[0]?.templateId]==='reject'))
const invite=computed(()=>!props.groupCodes && !quota.value && !s.value.error && !!s.value.ticket &&
  refillState.value.canPrompt && refill.firstChat?.(s.value.groups?.[0]?.templateId,'care'))
const busy=computed(()=>s.value.loading || s.value.busy || stopping.value)
const action=computed(()=>busy.value?'请稍候':s.value.retry?'重试保存':!ready.value?'重新加载':full.value?'已订满':quota.value?'再订 1 条':'订阅 1 条')
const hint=computed(()=>{
  if(problem.value || s.value.error)return problem.value || s.value.error
  if(!ready.value)return busy.value?'正在读取订阅设置…':'暂时无法订阅，请在工作台查看新消息。'
  if(props.groupCodes)return s.value.notice || '到期当天上午 9 点起通过微信提醒，多地合并一条。每次允许可收一条，和咨询分开计数。'
  if(s.value.notice?.startsWith('已关闭'))return s.value.notice
  if(showSettings.value)return '没有新增授权，请检查微信订阅设置后再手动订阅。'
  if(invite.value)return (props.compact?'首次回复':'首次切换、刷新或点开咨询')+'时可选微信提醒。勾选「总是保持以上选择」可自动补充，不订阅也能接待。'
  if(!refillState.value.enabled)return '自动补充已关闭，可手动订阅新咨询提醒。'
  const id=s.value.groups[0].templateId
  if(refillState.value.remembered[id]==='accept' && refill.can(id,'care'))
    return full.value?'微信提醒已订满，点「服务通知」可直接回复。':'手动切换、刷新、点开咨询或回复时自动补 1 条。点微信「服务通知」直接回复。'
  return (props.compact?'':kinds.value+'，')+'点「允许」并勾选「总是保持以上选择」，接待时可自动补充。'
})
const base=props.groupCodes?'/app/care/region-reminders':'/app/care/reminders'
const identity=()=>experience.account?.id ? experience.account.id+'@'+getSessionRevision() : ''
let controller, owner='', timer, cycle=0, authTimer
function dispose(){
  clearInterval(timer)
  clearTimeout(authTimer)
  controller?.dispose()
  controller=null;owner='';cycle++;settingsHelp.value=false
  cities.value=[];loaded.value=false;day.value=''
  s.value={};quota.value=0;stopping.value=false;problem.value='';kinds.value=''
}
function sync(data){
  if(props.groupCodes){
    cities.value=Array.isArray(data.cities)?data.cities:[]
    day.value=data.today||''
    loaded.value=true
  }
  quota.value=Number(data.quota)||0
  limit.value=Number(data.limit)||5
  kinds.value=[data.general?'普通咨询':'',data.booking?'直营订房':''].filter(Boolean).join('、')
}
function create(){
  const id=owner, generation=cycle
  const valid=()=>id===identity() && generation===cycle
  async function call(path,body){
    const {data}=await post(base+path,body)
    if(valid())sync(data)
    return data
  }
  return createSubscriptionController({
    identity,prepare:()=>call('/prepare',{}),accept:body=>call('/accept',body),
    answered: (ids,results)=>{if(!props.groupCodes)refill.record(ids,results,'care',true)},
    changed:state=>{if(valid())s.value=state},
    request:options=>{
      if(!props.groupCodes)refill.firstChat?.(options.tmplIds[0],'care',true)
      let settled=false
      const finish=(res,error,settings=false)=>{
        if(settled || !valid())return
        settled=true;clearTimeout(authTimer);settingsHelp.value=settings
        if(error)return options.fail({message:error})
        options.success(res)
      }
      authTimer=setTimeout(()=>finish(null,'微信未返回授权结果，请重新订阅'),45000)
      try{
        uni.requestSubscribeMessage({
          tmplIds:options.tmplIds,
          success:res=>{
            const result=res?.[options.tmplIds[0]]
            if(result==='filter'||result==='ban')return finish(null,'微信未开放此模板，请稍后重试。',true)
            if(!['accept','reject'].includes(result))return finish(null,'微信授权未完成，可重新点击订阅。')
            finish(res,'',result==='reject')
          },
          fail:e=>{
            const off=Number(e?.errCode)===20004
            finish(null,off?'请在微信小程序设置中开启订阅消息。':'微信授权未完成，可重新点击订阅。',off)
          }
        })
      }catch{finish(null,'微信授权未完成，可重新点击订阅。')}
    }
  })
}
async function update(){
  if(!props.active || !controller || busy.value || s.value.retry)return
  if(!controller.fresh())return controller.refresh()
  const generation=cycle, snapshot=s.value
  try{
    const {data}=await get(base)
    if(cycle!==generation || snapshot!==s.value || owner!==identity() || !props.active || busy.value)return
    if(data.rows?.[0]?.templateId!==snapshot.groups?.[0]?.templateId ||
      (data.enabled && !snapshot.ticket && Number(data.quota)<limit.value))return controller.refresh()
    sync(data)
    if(s.value.notice && !quota.value)s.value={...s.value,notice:''}
  }catch(e){
    if(props.groupCodes && cycle===generation && [401,403].includes(e?.code))dispose()
  }
}
watch(()=>[props.active,experience.account?.id,props.lastId],(next,prev)=>{
  if(prev && next[0] && prev[0] && owner===identity() && next[2]!==prev[2]){
    if(quota.value)update()
    return
  }
  clearInterval(timer)
  if(owner && owner!==identity())dispose()
  if(!props.active || !identity())return
  if(!props.groupCodes)refill.refresh?.(true)
  if(!controller){owner=identity();controller=create()}
  update()
  timer=setInterval(update,props.groupCodes?30000:12000)
},{immediate:true})
onBeforeUnmount(dispose)
function subscribe(){
  if(!props.active || busy.value || !controller || owner!==identity())return
  problem.value=''
  if(s.value.retry)return controller.retrySave()
  if(!ready.value || !s.value.ticket)return controller.refresh()
  if(!full.value)controller.ask([s.value.groups[0].templateId])
}
// 每次主动查看或回复时最多补一条。轮询、返回前台和自动切换分类不申请。
function topUp(){
  if(props.groupCodes)return
  if(!props.active || !controller || owner!==identity() || settingsHelp.value || s.value.error || !ready.value ||
    full.value || busy.value || s.value.retry || !s.value.ticket)return
  const tid=s.value.groups[0].templateId
  if(refill.can(tid,'care') || invite.value)controller.ask([tid],'auto')
}
defineExpose({topUp})
function skip(){
  if(props.active && owner===identity() && !busy.value && invite.value)refill.pause('care')
}
function openSettings(){
  if(!props.active || owner!==identity() || !showSettings.value || busy.value)return
  const c=controller
  wx.openSetting({withSubscriptions:true,success:()=>{
    if(c!==controller || owner!==identity())return
    refill.refresh()
    settingsHelp.value=false
    c.refresh()
  }})
}
function stop(){
  if(busy.value || !controller)return
  const c=controller
  uni.showModal({title:props.groupCodes?'关闭群码到期提醒？':'关闭客服微信提醒？',content:props.groupCodes?'群码提醒次数会清零，不影响新咨询提醒。':'剩余的客服提醒次数会清零，工作台仍可查看和回复消息。',confirmText:'关闭提醒',
    success:async r=>{
      if(!r.confirm || c!==controller || owner!==identity() || busy.value || !props.active)return
      stopping.value=true;problem.value=''
      try{
        await post(base+'/stop',{})
        if(c===controller && owner===identity()){
          if(!props.groupCodes)refill.pause('care')
          quota.value=0
          await c.refresh()
          if(c===controller)s.value={...s.value,notice:'已关闭，需要时可再次订阅。'}
        }
      }catch{if(c===controller)problem.value='关闭失败，请稍后再试。'}
      finally{if(c===controller)stopping.value=false}
    }
  })
}
</script>

<style scoped>
.care-wx{flex:none;background:#fff9ef;padding:10px 16px 12px;color:#593a20}
.wx-line,.wx-label{display:flex;align-items:center;gap:6px}
.wx-line{flex-wrap:wrap}
.wx-label{font-size:14px;font-weight:600;margin-right:auto}
.wx-left,.wx-note{font-size:12px;color:#795637;font-weight:400}
.wx-note{display:block;margin-top:3px;line-height:1.55}
.wx-note.issue{color:#943e2b}
.settings{font-size:12px;line-height:32px;color:#85542e;text-align:left;padding:0;background:none;text-decoration:underline}
.settings::after{border:none}
.wx-line button{margin:0;padding:0 12px;line-height:34px;border-radius:18px;font-size:13px;white-space:nowrap}
.wx-line button::after{border:0}
.wx-line .wx-off{color:#785740;background:transparent;padding:0 6px}
.wx-line .wx-add{background:#89572e;color:#fff}
.wx-line button[disabled]{background:#f1e6d7;color:#805f44}
.care-wx.compact{padding:5px 14px}
.care-wx.regional{background:#fffdf9;border-top:1px solid #efe5d6}
.due-toggle,.due-city{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px}
.due-toggle{padding:0;margin:5px 0 0;line-height:34px;color:#86552d;background:none}
.due-toggle::after{border:0}
.due-city{height:38px;border-top:1px solid #f0e9df;box-sizing:border-box;color:#79614b}
.city-name{color:#3b322b;font-weight:600;max-width:60%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.late{color:#b05135}
</style>
