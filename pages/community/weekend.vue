<template>
  <k-community-gate>
    <view class="k-page weekend" :class="$userSurface">
      <k-topbar title="周末盲盒局" back />
      <view v-if="travelPetEnabled" class="body">
        <view v-if="!plan" class="form">
          <view class="invitation">
            <view class="invitation-text">
              <text class="title">想和搭子怎么玩？</text>
              <text class="intro">说出你的安排，或直接填写下方信息</text>
            </view>
            <image class="mascot" src="/static/media/brand-kangaroo.png" mode="aspectFit" />
          </view>

          <view class="meeting">
            <view class="summary">
              <view class="group-head"><text class="label">语音总结</text><text class="counter">选填</text></view>
              <text class="hint">用键盘麦克风说出安排，收起键盘后自动填写，可再修改。</text>
              <textarea v-model="summary" class="free-input summary-input" maxlength="240" aria-label="语音总结" placeholder="例：北京，周三下午三点，在公园东门集合，一起拍照，五个人" placeholder-class="placeholder" @blur="summarize" />
              <view class="group-head"><text class="result" role="status">{{ summaryHint }}</text><button class="extract" @click="summarize">自动填写</button></view>
            </view>
            <button class="location t-M-community-weekend-L9" @click="pickCity" hover-class="k-press">
              <k-icon name="map-pin" :size="18" color="#966238" />
              <text class="location-label">所在城市</text>
              <text class="city" :class="{ placeholder: !city }">{{ city || '选择城市' }}</text>
              <k-icon name="chevron-right" :size="16" color="#967555" />
            </button>
            <view class="location">
              <k-icon name="star" :size="18" color="#966238" />
              <text class="location-label">集合地点</text>
              <input v-model="place" class="place" maxlength="100" aria-label="集合地点" placeholder="如公园南门、咖啡店门口" placeholder-class="placeholder" />
            </view>
          </view>

          <view class="group">
            <text class="label">什么时候碰头</text>
            <view class="choices">
              <button class="chip day" @click="chooseDate"><k-icon name="calendar" :size="16" color="red" />{{ date || '选择日期' }}</button>
              <button class="chip day" @click="chooseTime"><k-icon name="clock" :size="16" color="red" />{{ time || '开始时间' }}</button>
            </view>
            <text class="hint">北京时间，至少提前 1 小时发起</text>
          </view>
          <view class="group">
            <view class="group-head"><text class="label">想和搭子一起做什么</text><text class="counter">{{ idea.length }} / 120</text></view>
            <textarea v-model="idea" class="free-input" maxlength="120" aria-label="想做的事" placeholder="写下想做的事，比如沿河骑车、看日落" placeholder-class="placeholder" />
          </view>
          <view class="group">
            <text class="label">开放几个报名名额</text>
            <view class="seats"><input v-model="capacity" type="number" maxlength="3" aria-label="报名名额" placeholder="填写 2–50" placeholder-class="placeholder" /><text>人</text></view>
          </view>
          <button class="primary t-M-community-weekend-L19" :disabled="loading" hover-class="k-press" @click="generate">组局开玩</button>
          <text class="fine preview-hint">先预览安排，确认后再发起</text>
        </view>
        <view v-else class="preview">
          <image :src="plan.cover" class="cover" mode="aspectFill" />
          <view class="ticket">
            <text class="eyebrow">袋鼠给你的周末邀请</text><text class="title">{{ plan.title }}</text>
            <text class="details">{{ plan.date }} · {{ plan.city }}</text>
            <text class="details">在{{ plan.place }}碰头 · 开放 {{ plan.capacity }} 个名额</text>
            <text v-if="plan.endTime" class="details">预计结束 {{ plan.endTime }}</text>
            <view v-for="stop in plan.stops" :key="stop.time" class="stop"><text class="time">{{ stop.time }}</text><view><text class="stop-title">{{ stop.title }}</text><text class="hint">{{ stop.text }}</text></view></view>
            <text class="fine">免费报名，现场消费自理。确认后你就是发起人，活动会按社区规则审核并同步到找搭子。</text>
          </view>
          <text v-if="status" class="feedback" role="status">{{ status }}</text>
          <button v-if="createdId" class="primary t-M-community-weekend-L31" :disabled="busy" @click="finishSync">同步到找搭子</button>
          <button v-else class="primary t-M-community-weekend-L32" :disabled="busy" @click="participate">{{ busy ? '正在确认…' : '确认参加' }}</button>
          <button v-if="createdId" class="quiet t-M-community-weekend-L33" @click="openResult">查看我发起的活动</button>
          <button v-else-if="!attempted" class="quiet t-M-community-weekend-L34" @click="editPlan">改一下安排</button>
        </view>
      </view>
      <text v-else class="feedback">旅行袋鼠暂未开放</text>
    </view>
  </k-community-gate>
</template>
<script setup>
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { apiCities, apiCreateActivity, apiActivitySyncCommunity } from '@/common/api.js'
import { experience, ensureSession } from '@/common/experience.js'
import { travelPetEnabled } from '@/common/features.js'
import { communityCity, gated } from '@/common/community.js'
import { selectCity } from '@/common/city-picker.js'
import { go, replace, toast } from '@/common/screen.js'
import { askTime, askYmd } from '@/common/ui.js'
import { cityEntries } from '@/common/city-directory.js'
import { customWeekendPlan, localDay, parseWeekendSummary } from './weekend-plan.js'

const city=ref(''), place=ref(''), date=ref(''), time=ref(''), idea=ref(''), capacity=ref('')
const summary=ref(''), summaryHint=ref('')
const plan=ref(null), createdId=ref(null), attempted=ref(false), busy=ref(false), loading=ref(false)
const status=ref('')
let owner, requestId='', cityNames=[], lastSummary='', initialCity=''
const key=id=>'kangaroo:weekend-box:'+id
// 小程序路由可能保留百分号编码。兼容旧草稿，不能把“全部城市”当成活动地点。
function weekendCity(value) {
  let name = String(value || '').trim()
  try {
    for (let n = 0; n < 2 && name.includes('%'); n++) name = decodeURIComponent(name).trim()
  } catch { return '' }
  return name === '全部城市' || name.includes('%') ? '' : name
}
onLoad(q=>{ initialCity=city.value=weekendCity(q?.city || communityCity()) })
onShow(async()=>{
  loading.value=true
  try {
    await ensureSession()
    const uid=experience.account?.id || null
    if(uid===owner)return
    owner=uid
    plan.value=null;createdId.value=null;attempted.value=false;status.value=''
    city.value=initialCity
    place.value=date.value=time.value=idea.value=capacity.value=summary.value=summaryHint.value=lastSummary=''
    if(!uid)return
    const saved=uni.getStorageSync(key(uid))
    if(saved?.plan && saved.requestId){
      city.value=weekendCity(saved.plan.city)
      requestId=saved.requestId;createdId.value=saved.createdId || null;attempted.value=!!saved.attempted
      if(city.value || createdId.value)plan.value={...saved.plan,city:city.value}
      place.value=saved.plan.place||'';date.value=saved.plan.date||''
      time.value=saved.plan.startTime?.slice(11,16)||''
      idea.value=saved.idea||saved.tags?.join('、')||saved.plan.intro?.slice(0,120)||''
      capacity.value=String(saved.plan.capacity||'')
    }
    apiCities().then(res=>{ cityNames=cityEntries(res.data||{}).map(v=>v.name).filter(Boolean) }).catch(()=>{})
  } finally {loading.value=false}
})
function remember(){if(owner)uni.setStorageSync(key(owner),{plan:plan.value,requestId,createdId:createdId.value,attempted:attempted.value,idea:idea.value})}
async function chooseDate(){
  const value=await askYmd('活动日期',{value:date.value,min:localDay()})
  if(value)date.value=value
}
async function chooseTime(){
  const value=await askTime('开始时间',time.value,1)
  if(value)time.value=value
}
function summarize(event){
  if(event?.type==='blur' && event.detail?.value!=null)summary.value=event.detail.value
  const raw=summary.value.trim()
  if(!raw){ if(event?.type!=='blur')summaryHint.value='请先说出或输入你的安排'; return }
  if(event?.type==='blur' && raw===lastSummary)return
  lastSummary=raw
  const fields=parseWeekendSummary(raw,cityNames.length?cityNames:[city.value])
  const names=[]
  for(const [k,field,label] of [['city',city,'城市'],['place',place,'地点'],['date',date,'日期'],['time',time,'时间'],['idea',idea,'内容'],['capacity',capacity,'人数']]){
    if(fields[k]){field.value=fields[k];names.push(label)}
  }
  summaryHint.value=names.length ? '请核对'+names.join('、') : '请补充具体安排'
}
async function pickCity(){const v=weekendCity(await selectCity({value:city.value}));if(v)city.value=v}
function generate(){
  if(!owner || experience.account?.id!==owner)return go('/pages/auth/login')
  if(summary.value.trim()!==lastSummary)summarize()
  try {
    plan.value=customWeekendPlan({city:city.value,place:place.value,date:date.value,time:time.value,idea:idea.value,capacity:capacity.value})
  } catch (e) {return toast(e.message)}
  requestId=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)
  status.value='';remember()
}
function editPlan(){if(busy.value)return;plan.value=null;status.value='';uni.removeStorageSync(key(owner))}
function openResult(){if(createdId.value){uni.removeStorageSync(key(owner));replace('/pages/community/activity-mine?id='+createdId.value)}}
async function sync(){
  try{await gated(()=>apiActivitySyncCommunity(createdId.value))}
  catch(e){if(!(e.code===409 && e.message==='这场活动已经同步到社区了'))throw e}
  openResult()
}
async function finishSync(){
  if(busy.value || !createdId.value)return
  busy.value=true
  try{await sync()}catch(e){status.value='活动已创建。'+(e.silent?'可以稍后同步到找搭子。':e.message || '请重试同步。')}
  finally{busy.value=false}
}
async function participate(){
  if(busy.value || !plan.value || createdId.value)return
  busy.value=true;status.value=''
  try{
    const activeOwner=owner, current=plan.value
    attempted.value=true;remember()
    const data={...current,feeKind:'free',safetyNote:'请在约定的公共地点碰面。',weekendRequestId:requestId}
    const reply=await gated(()=>apiCreateActivity(data))
    if(owner!==activeOwner || experience.account?.id!==activeOwner)return
    createdId.value=reply.data.activityId;remember()
    await sync()
  }catch(e){
    if(createdId.value)status.value='活动已创建。'+(e.silent?'可以稍后同步到找搭子。':e.message || '请重试同步。')
    else{
      if(e.silent || [400,403,409,422,423,428,429].includes(e.code)){attempted.value=false;remember()}
      status.value=e.silent?'准备好后，可以继续确认参加。':e.message || '确认结果暂时没回来，再点一次即可查询。'
    }
  }finally{busy.value=false}
}
</script>
<style scoped>
.weekend{min-height:100vh;background:#f8f6f1;color:#392e25}
.body{max-width:520px;margin:auto;padding:12px 18px calc(35px + env(safe-area-inset-bottom))}
.form,.ticket{display:flex;flex-direction:column}
.invitation,.location,.group-head,.choices,.day,.radio{display:flex;align-items:center}
.invitation{position:relative;z-index:1;justify-content:space-between;padding:17px 15px 16px 17px;background:linear-gradient(110deg,#fff2dc,#f7deb8);border-radius:20px 20px 0 0}
.invitation-text{min-width:0}
.title{display:block;font-size:21px;font-weight:700;line-height:1.4;letter-spacing:-.5px}
.intro{display:block;color:#825a37;font-size:13px;line-height:1.55;margin-top:4px}
.mascot{width:58px;height:63px;flex:none;transform:rotate(7deg)}
.meeting{background:#fff;border-radius:0 0 18px 18px;padding:0 16px;box-shadow:0 4px 18px rgba(94,60,26,.04)}
button{margin:0;padding:0;font:inherit;line-height:1.4;white-space:normal;box-sizing:border-box}
button::after{border:0}
.location{width:100%;min-height:52px;gap:8px;background:transparent;font-size:14px;text-align:left;color:#463629}
.location + .location{border-top:1px dashed #e8ded1}
.location-label{flex:none;font-weight:600}
.city,.place{flex:1;min-width:0;text-align:right;color:#7d4c28;font-size:14px}
.city{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.place{height:44px;color:#382e25}
.placeholder{color:#948677}
.group{margin-top:21px}
.group-head{justify-content:space-between}
.label{font-size:16px;line-height:1.5;font-weight:650}
.counter{font-size:12px;color:#876346}
.choices{gap:8px;margin-top:10px}
.chip{flex:1;min-height:42px;padding:8px 3px;background:#fff;border:1px solid #e9e2d9;border-radius:12px;font-size:14px;color:#574c41}
.day{gap:8px;padding:12px;min-height:51px;font-weight:600}
.summary{padding:16px 0 6px;border-bottom:1px solid #eee7dc}
.free-input,.seats{display:block;margin-top:10px;width:100%;box-sizing:border-box;background:#fff;border:1px solid #e9e2d9;border-radius:12px;padding:12px 14px;font-size:15px;line-height:1.6}
.free-input{height:102px}
.summary-input{height:96px;background:#fcfaf6;font-size:14px}
.result{flex:1;font-size:12px;color:#755330;line-height:1.6}
.extract{flex:none;font-size:14px;font-weight:600;color:#884a1d;background:transparent;line-height:44px;padding-left:10px}
.day{justify-content:center}
.seats{display:flex;align-items:center;gap:8px}
.seats input{flex:1;min-width:0;height:26px}
.preview-hint{text-align:center;margin-top:8px;padding-top:0;border:0}
.hint,.fine,.details{display:block;font-size:13px;line-height:1.6;color:#786451}
.hint{margin-top:4px}
.primary{width:100%;margin:24px 0 0;padding:14px;background:linear-gradient(115deg,#aa703e,#87532c);color:#fff;border-radius:28px;font-size:16px;font-weight:650}
.primary[disabled]{opacity:.65}
.cover{display:block;width:100%;height:170px;border-radius:18px 18px 0 0}
.ticket{background:#fff;border:1px solid #eee6da;border-top:0;padding:18px;border-radius:0 0 18px 18px;word-break:break-all}
.eyebrow{font-size:13px;color:#966437;margin-bottom:5px}
.details{margin-top:6px}
.stop{display:flex;gap:12px;margin-top:17px;padding-top:15px;border-top:1px solid #f1eae2}
.time{flex:none;color:#8c5f39;font-size:14px;font-weight:700}
.stop-title{font-size:15px;font-weight:650}
.fine{margin-top:17px;padding-top:13px;border-top:1px dashed #dbc7aa}
.quiet{width:100%;background:transparent;color:#79593d;font-size:14px;padding:13px}
.feedback{display:block;padding:12px;font-size:14px;color:#84562d}
@media (max-width:370px){
  .body{padding-left:13px;padding-right:13px}
  .invitation{padding:15px 12px}.title{font-size:19px}.intro{font-size:12px}.mascot{width:44px;height:54px}
  .meeting{padding:0 11px}.location{gap:5px}.place{font-size:13px}
  .day{gap:5px;padding:10px 5px;font-size:13px}
}
</style>
