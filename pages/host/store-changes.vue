<template>
  <view class="k-page change-page">
    <k-topbar :title="editor ? (manager ? '修改资料' : '申请修改') : (manager ? '资料修改与审核' : '门店资料与岗位')" back />
    <view class="k-body k-pad-safe">
      <view v-if="error" class="surface empty">
        <text>{{ error }}</text>
        <button class="soft" @click="reload">重新加载</button>
      </view>
      <view v-else-if="!board" class="surface empty"><text>正在读取门店资料…</text></view>
      <template v-else-if="editor">
        <view class="surface">
          <text class="eyebrow">{{board.storeName}} · {{isJob ? '岗位资料' : '门店资料'}}</text>
          <text class="heading">{{isJob ? original.title : original.storeName}}</text>
          <text class="hint">{{ manager ? '保存后直接生效，记录修改人、时间和原因。' : board.hasReviewer ? '负责本店的城市鼠审核通过后更新，审核期间继续展示原内容。' : '本店暂未绑定可审核的城市鼠。可以先提交，安排负责人后再审核。' }}</text>
        </view>
        <view class="surface">
          <view v-for="f in fields" :key="f.key" class="field">
            <view class="between"><text class="label">{{f.label}}</text><text v-if="edited(f.key)" class="undo" @click="resetField(f.key)">恢复原值</text></view>
            <button v-if="f.key==='travelRail' && manager" class="soft full" :disabled="busy" @click="directions">AI 整理到店路线</button>
            <view v-if="f.key==='facilities'" class="photos">
              <button v-for="item in choices" :key="item.id" class="soft" :class="{chosen:selected.includes(item.id)}" :disabled="busy" @click="toggleFacility(item.id)">{{selected.includes(item.id)?'✓ ':''}}{{item.label}}</button>
            </view>
            <template v-else-if="f.key==='images' || f.key==='dailyImages'">
              <view class="photos">
                <view v-for="(url,i) in images" :key="url" class="thumb">
                  <image mode="aspectFill" :src="absUrl(url)" @click="preview(images,i)" />
                  <button class="remove" @click="removePhoto(i)">移除</button>
                </view>
                <button v-if="images.length<9" class="add" :disabled="busy" @click="addPhotos">+ 添加</button>
              </view>
              <text class="hint">{{ isJob?'第一张用作封面，最多 9 张。':'最多 9 张，仅上传本店实拍。' }}</text>
            </template>
            <switch v-else-if="f.key==='monthRedpacket'" :checked="draft.monthRedpacket==='0'" :disabled="busy" color="#95613c" @change="updateMonthGift" />
            <textarea v-else-if="f.large" class="input" :maxlength="f.max" :value="draft[f.key]" auto-height :disabled="busy" :placeholder="'填写'+f.label" @input="updateField(f.key,$event)" />
            <input v-else class="input" :maxlength="f.max" :value="draft[f.key]" :type="f.key==='contactPhone'?'number':'text'" :disabled="busy" :placeholder="'填写'+f.label" @input="updateField(f.key,$event)" />
            <text v-if="f.key==='address' && edited('address')" class="hint">地址变更后将清除原导航坐标。</text>
          </view>
        </view>
        <view class="surface">
          <text class="label">修改原因 · 必填</text>
          <textarea v-model="reason" class="input" auto-height maxlength="200" :disabled="busy" placeholder="写明需要变更的原因" />
        </view>
        <view class="actions bottom">
          <button class="soft" :disabled="busy" @click="cancel">取消</button>
          <button class="primary" :disabled="busy" @click="submit">{{busy ? '处理中…' : manager ? '保存修改' : '提交审核'}}</button>
        </view>
      </template>
      <template v-else>
        <view class="surface">
          <view class="between"><text class="eyebrow">{{board.city}} · {{manager?'负责门店':'本店资料'}}</text>
            <picker v-if="stores.length>1" :range="stores" range-key="display" :value="selectedIndex" :disabled="busy" @change="chooseStore"><text class="undo">切换门店 ›</text></picker>
          </view>
          <text class="heading">{{board.storeName}}</text>
          <text class="hint">{{ manager ? '审核通过后，修改内容将立即展示。' : board.hasReviewer ? '店家提交修改后，由负责本店的城市鼠审核。' : '暂未安排可审核的城市鼠，提交后需等待平台安排。' }}</text>
          <button class="primary full" :disabled="busy" @click="edit(0)">{{pendingStore ? '查看门店待审申请' : manager ? '修改门店资料' : '申请修改门店资料'}}</button>
        </view>
        <view class="tabs">
          <button v-for="t in tabs" :key="t.id" :class="{chosen:tab===t.id}" @click="tab=t.id">{{t.text}}</button>
        </view>
        <template v-if="tab==='jobs'">
          <view v-if="!jobs.length" class="surface empty">暂无已上架的换工、兼职或全职岗位</view>
          <view v-else class="surface">
            <view v-for="j in jobs" :key="j.jobId" class="between line">
              <view class="grow"><text class="label">{{j.title}}</text><text class="hint">{{j.typeName}} · {{j.status==='paused'?'已暂停':'已上架'}}</text></view>
              <button class="soft" :disabled="busy" @click="edit(j.jobId)">{{j.pending ? '查看待审' : manager ? '修改岗位' : '申请修改'}}</button>
            </view>
          </view>
        </template>
        <template v-else-if="tab==='pending'">
          <view v-if="!pending.length" class="surface empty">暂无待审核的申请</view>
          <view v-for="r in pending" :key="r.changeId" class="surface">
            <text class="eyebrow">{{ r.kind }} · {{ board.hasReviewer ? '待审核' : '待安排城市鼠' }}</text>
            <text class="heading">{{r.targetName}}</text>
            <text class="hint">{{r.actorName || '店家'}} · {{r.createdAt}}</text>
            <text class="why">修改原因　{{r.reason}}</text>
            <view v-for="f in r.diff" :key="f.key" class="field">
              <text class="label">{{f.label}}</text>
              <template v-if="f.key==='images' || f.key==='dailyImages'">
                <text class="hint">原照片</text>
                <view class="photos"><image v-for="(url,i) in f.oldPhotos" :key="url" mode="aspectFill" :src="absUrl(url)" @click="preview(f.oldPhotos,i)" /></view>
                <text class="hint">拟展示照片</text>
                <view class="photos"><image v-for="(url,i) in f.newPhotos" :key="url" mode="aspectFill" :src="absUrl(url)" @click="preview(f.newPhotos,i)" /></view>
              </template>
              <template v-else>
                <text class="before">原　{{f.before}}</text><text class="after">改　{{f.after}}</text>
              </template>
            </view>
            <view v-if="r.canReview" class="actions">
              <button class="soft" :disabled="busy" @click="decide(r,'reject')">退回补充</button>
              <button class="primary" :disabled="busy" @click="decide(r,'approve')">通过并更新</button>
            </view>
            <button v-if="r.canWithdraw" class="soft full" :disabled="busy" @click="decide(r,'withdraw')">撤回申请</button>
          </view>
        </template>
        <template v-else>
          <view v-if="!history.length" class="surface empty">暂无修改记录</view>
          <view v-for="h in history" :key="h.changeId" class="surface">
            <view class="between"><text class="label grow">{{h.targetName}}</text><text class="eyebrow">{{h.statusText}}</text></view>
            <text class="hint">{{h.actorName || h.actorLabel}} · {{h.createdAt}}</text>
            <text class="why">修改原因　{{h.reason}}</text>
            <text v-if="h.reviewReason" class="why">退回原因　{{h.reviewReason}}</text>
            <text v-if="h.reviewedAt" class="hint">{{h.reviewerName || '处理人'}} · {{h.reviewedAt}}</text>
          </view>
          <button v-if="more" class="soft full" :disabled="busy" @click="loadMore">加载更多</button>
        </template>
      </template>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow, onUnload, onPullDownRefresh } from '@dcloudio/uni-app'
import { get, post } from '@/common/request.js'
import { errText, confirm, prompt } from '@/common/ui.js'
import { toast } from '@/common/screen.js'
import { absUrl, chooseImages, uploadTo } from '@/common/upload.js'
import { ensureSession, currentStaffStore, getSessionRevision, experience } from '@/common/experience.js'
import { facilityNames, fieldsFor, editPayload, differences, photos, stateLabel } from './store-change-form.js'

const board=ref(null), stores=ref([]), storeId=ref(''), role=ref(''), tab=ref('jobs')
const busy=ref(false), error=ref(''), history=ref([]), page=ref(1), more=ref(false)
const editor=ref(false), jobId=ref('0'), original=ref({}), draft=ref({}), reason=ref('')
const manager=computed(()=>role.value==='manager')
const isJob=computed(()=>jobId.value!=='0')
const editJobType=ref('')
const fields=computed(()=>fieldsFor(isJob.value).filter(f=>editJobType.value==='volunteer' ? f.key!=='commissionDesc' : f.key!=='monthRedpacket'))
const photoKey=computed(()=>isJob.value?'images':'dailyImages')
const images=computed(()=>photos(draft.value[photoKey.value]))
const choices=Object.entries(facilityNames).map(([id,label])=>({id,label}))
const selected=computed(()=>String(draft.value.facilities||'').split(',').filter(k=>Object.hasOwnProperty.call(facilityNames,k)))
function toggleFacility(code) {
  if(busy.value)return
  const values=new Set(selected.value)
  if(values.has(code))values.delete(code);else values.add(code)
  draft.value.facilities=choices.filter(c=>values.has(c.id)).map(c=>c.id).join(',')||'[]'
}
async function directions() {
  if(!manager.value||busy.value||isJob.value||!valid(seq))return
  const n=seq
  busy.value=true
  try {
    const {data}=await post(api.value+'/directions',{})
    if(!valid(n))return
    const summary='高铁 / 火车　'+(data.travelRail||'待补充')+'\n机场　'+(data.travelAirport||'待补充')+'\n\n请核实后再保存。是否填入这份草稿？'
    if(await confirm(data.ai?'AI 路线草稿':'AI 暂不可用，按已有资料整理',summary)&&valid(n)) {
      draft.value.travelRail=data.travelRail;draft.value.travelAirport=data.travelAirport
    }
  }catch(e){if(valid(n))toast(errText(e,'请先保存地址或手工补充路线'))}
  finally{if(n===seq)busy.value=false}
}
const selectedIndex=computed(()=>stores.value.findIndex(s=>String(s.storeId)===storeId.value))
const target=computed(()=>'/app/staff/store-changes/'+role.value)
const api=computed(()=>target.value+'/'+storeId.value)
const pending=computed(()=>(board.value?.pending||[]).map(r=>({...r,kind:String(r.jobId)==='0'?'门店':'岗位',diff:differences(r)})))
const pendingStore=computed(()=>pending.value.some(r=>String(r.jobId)==='0'))
const types={volunteer:'换工',parttime:'兼职',fulltime:'全职'}
const jobs=computed(()=>(board.value?.jobs||[]).map(j=>({...j,typeName:types[j.jobType],pending:pending.value.some(r=>String(r.jobId)===String(j.jobId))})))
const tabs=computed(()=>[{id:'jobs',text:'已上架岗位'},{id:'pending',text:'待审核 '+pending.value.length},{id:'history',text:'修改记录'}])
let seq=0, entry={}, session='', first=true
const scope=()=>[experience.account?.id,getSessionRevision(),currentStaffStore.value?.roleCode,currentStaffStore.value?.storeId].join('/')
const valid=n=>n===seq && session===scope()
function clearEditor() { editor.value=false; original.value={}; draft.value={}; reason.value='' }
function top() { uni.pageScrollTo({scrollTop:0,duration:0}) }
function readHistory(data,append=false) {
  const rows=data.rows.map(r=>({...r,statusText:stateLabel[r.state],actorLabel:r.actorRole==='manager'?'城市鼠':'店家'}))
  history.value=append ? history.value.concat(rows) : rows
  more.value=!!data.hasMore
  page.value=data.pageNum
}
async function reload() {
  const n=++seq
  clearEditor()
  error.value=''; board.value=null; history.value=[]; busy.value=true
  try {
    await ensureSession()
    if(n!==seq) return
    session=scope()
    role.value=currentStaffStore.value?.roleCode||''
    if(!['merchant','manager'].includes(role.value) || (entry.role && role.value!==entry.role))
      throw Error('请先切换到'+(entry.role==='manager'?'负责本店的城市鼠':'店家')+'身份再打开')
    const list=(await get(target.value)).data || []
    if(!valid(n)) return
    stores.value=list.map(s=>({...s,display:s.storeName+(s.pendingCount?' · 待审 '+s.pendingCount:'')}))
    const wanted=storeId.value || entry.storeId || list[0]?.storeId
    const picked=list.find(s=>String(s.storeId)===String(wanted))
    if(!picked) throw Error(wanted?'本工作台没有该门店，请核对当前身份和门店。':'暂无已绑定且可维护的门店')
    storeId.value=String(picked.storeId)
    const data=(await get(api.value)).data
    if(!valid(n)) return
    readHistory(data.history)
    board.value=data
    tab.value=data.pending.length ? 'pending' : entry.history ? 'history' : 'jobs'
    const openJob=entry.jobId
    entry={}
    busy.value=false
    if(openJob) await edit(openJob)
  } catch(e) { if(n===seq) error.value=errText(e,'门店读取失败，请重试') }
  finally { if(n===seq) busy.value=false }
}
async function loadMore() {
  if(busy.value || !valid(seq)) return
  const n=seq
  busy.value=true
  try {
    const data=(await get(api.value,{page:page.value+1})).data
    if(valid(n)) readHistory(data.history,true)
  } catch(e) { if(valid(n)) toast(errText(e,'读取失败')) }
  finally { if(n===seq) busy.value=false }
}
function chooseStore(e) {
  if(busy.value) return
  const s=stores.value[Number(e.detail.value)]
  if(s) { storeId.value=String(s.storeId); reload() }
}
async function edit(id) {
  if(busy.value || !valid(seq)) return
  if(pending.value.some(r=>String(r.jobId)===String(id))) { tab.value='pending'; top(); return }
  const n=seq
  busy.value=true
  try {
    const data=(await get(api.value+'/edit/'+id)).data
    if(!valid(n)) return
    jobId.value=String(id)
    editJobType.value=data.jobType||''
    original.value=data.values
    draft.value={...data.values}
    board.value.hasReviewer=data.hasReviewer
    reason.value=''
    editor.value=true
    top()
  } catch(e) { if(valid(n)) toast(errText(e,'加载失败')) }
  finally { if(n===seq) busy.value=false }
}
const edited=key=>draft.value[key]!==original.value[key]
const resetField=key=>{ if(!busy.value) draft.value[key]=original.value[key] }
function updateMonthGift(e){if(!busy.value) draft.value.monthRedpacket=e.detail.value?'0':'1'}
const updateField=(key,e)=>{ if(!busy.value) draft.value[key]=e.detail.value }
function preview(urls,i) { const all=urls.map(u=>absUrl(u)); uni.previewImage({urls:all,current:all[i]}) }
function removePhoto(i) {
  if(busy.value) return
  const list=images.value.slice()
  list.splice(i,1)
  draft.value[photoKey.value]=list.length?JSON.stringify(list):''
}
async function addPhotos() {
  if(busy.value||!valid(seq)) return
  const n=seq
  busy.value=true
  try {
    const files=await chooseImages(9-images.value.length)
    for(const f of files) {
      if(!valid(n)) return
      const url=(await uploadTo('/app/upload/image',f)).data?.url
      if(!valid(n)) return
      if(!url) throw Error('上传失败，请重试')
      draft.value[photoKey.value]=JSON.stringify([...new Set([...images.value,url])])
    }
  } catch(e) { if(valid(n)) toast(errText(e,'上传失败')) }
  finally { if(n===seq) busy.value=false }
}
async function cancel() {
  if(busy.value) return
  if((reason.value || fields.value.some(f=>edited(f.key))) && !await confirm('放弃本次修改？','未提交的内容将不保留。')) return
  clearEditor()
  top()
}
async function submit() {
  if(busy.value || !valid(seq)) return
  const n=seq
  busy.value=true
  try {
    const data=editPayload(isJob.value,original.value,draft.value,reason.value)
    const title=manager.value?'确认保存修改？':'确认提交申请？'
    if(!await confirm(title,(original.value.title||original.value.storeName)+'\n'+(manager.value?'保存后立即生效。':'审核通过后才会更新。')) || !valid(n)) return
    const result=(await post(api.value+'/edit/'+jobId.value,data)).data
    if(!valid(n)) return
    toast(result.state==='direct'?'已更新':result.hasReviewer?'已提交审核':'已提交，待安排负责人')
    entry={history:result.state==='direct'}
    top()
    await reload()
  } catch(e) { if(valid(n)) toast(errText(e,'保存失败，请重试')) }
  finally { if(n===seq) busy.value=false }
}
async function decide(r,action) {
  if(busy.value || !valid(seq)) return
  const n=seq
  busy.value=true
  try {
    let why=''
    if(action==='reject') {
      const value=await prompt('退回原因',{placeholder:'请告诉店家如何补充'})
      if(value==null) return
      why=String(value).trim()
      if(!why || why.length>200) return toast('请填写1到200字的退回原因')
    }
    const title=action==='approve'?'通过并更新？':action==='reject'?'退回这份申请？':'撤回这份申请？'
    if(!await confirm(title,r.targetName+'\n'+(action==='approve'?'原内容将按所列修改更新。':'原内容保持不变。')) || !valid(n)) return
    await post(api.value+'/review/'+r.changeId,{action,reason:why})
    if(!valid(n)) return
    toast(action==='approve'?'已通过并更新':action==='withdraw'?'已撤回':'已退回')
    entry={history:true}
    top()
    await reload()
  } catch(e) { if(valid(n)) toast(errText(e,'处理失败，请刷新核对')) }
  finally { if(n===seq) busy.value=false }
}
onLoad(q=>{entry={...q}})
onShow(()=>{
  if(first) { first=false; reload(); return }
  if(session && session!==scope()) { storeId.value=''; entry={}; reload() }
})
onPullDownRefresh(async()=>{
  if(!busy.value && !editor.value) await reload()
  uni.stopPullDownRefresh()
})
onUnload(()=>{++seq;clearEditor()})
</script>

<style scoped>
.change-page{background:#f7f5f1;color:#352e28;min-height:100vh;font-size:15px;line-height:1.55}
.k-body{padding:12px 16px calc(44px + env(safe-area-inset-bottom))}
.surface{padding:18px 16px;border-radius:16px;background:#fff;margin-bottom:12px;overflow-wrap:anywhere}
.empty{text-align:center;color:#76685e;padding:36px 20px}
.empty button{margin:16px auto 0}
.between,.actions,.tabs,.photos{display:flex;align-items:center;justify-content:space-between;gap:10px}
.grow{flex:1;min-width:0}
.heading,.hint,.before,.after,.why,.label{display:block;white-space:pre-wrap;word-break:break-all}
.heading{font-size:21px;font-weight:700;margin-top:6px}
.label{font-weight:600}
.hint,.before{color:#796e63;font-size:13px;margin-top:5px}
.before,.after,.why{margin-top:8px;font-size:14px}
.after{color:#286951;background:#edf7ef;border-radius:8px;padding:8px 10px}
.eyebrow,.undo{color:#915627;font-weight:600;font-size:13px}
.undo{padding:6px 0}
.line,.field{padding:16px 0;border-bottom:1px solid #f1ebe6}
.line:first-child,.field:first-child{padding-top:0}
.line:last-child,.field:last-child{border:0;padding-bottom:0}
.input{display:block;background:#f8f6f2;border-radius:10px;font-size:15px;box-sizing:border-box;width:100%;min-height:46px;line-height:23px;margin-top:8px;padding:12px}
button{margin:0;padding:0 14px;line-height:42px;font-size:14px;border-radius:22px;font-weight:600;color:inherit;background:transparent}
button::after{border:0}
.primary{background:#855331;color:#fff}
.soft{background:#fbefdf;color:#794421}
.full,.actions{margin-top:16px;width:100%}
.actions .primary{flex:2}
.actions .soft{flex:1}
.actions button,.full{line-height:46px;font-size:15px}
.tabs{margin:8px 0 12px;gap:0}
.tabs button{padding:0 5px;color:#776c62;flex:1;font-size:14px}
.tabs .chosen{color:#744323;background:#f2e5d4}
.photos{flex-wrap:wrap;justify-content:flex-start;margin-top:8px}
.thumb,.photos image,.add{width:76px;height:76px;border-radius:10px}
.thumb{position:relative;overflow:hidden}
.add{font-size:14px;color:#784b28;background:#f8f2e9;padding:0}
.remove{position:absolute;bottom:0;left:0;background:rgba(41,34,27,.7);line-height:25px;width:100%;border-radius:0;color:#fff;font-size:12px}
</style>
