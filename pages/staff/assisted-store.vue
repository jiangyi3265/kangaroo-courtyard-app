<template>
  <view class="assist">
    <text class="assist-title">绑定店家</text>
    <text class="assist-store">{{ storeName }} · 门店编号 {{ storeId }}</text>
    <view class="bind">
      <input v-model="code" class="assist-input bind-code" type="number" maxlength="19"
        placeholder="请输入店家会员编号" aria-label="店家小程序用户码（会员编号）"
        confirm-type="done" :cursor-spacing="24" @input="changeCode" />
      <button class="bind-action t-M-staff-assisted-store-L4" :class="{ 'bind-action--disabled': busy || !code }"
        :disabled="busy || !code" @click="bind">{{ busy ? '查询中' : '确认绑定' }}</button>
    </view>
    <text v-if="codeError" class="assist-caption code-error">{{ codeError }}</text>
    <text v-else-if="draftHint" class="assist-caption">{{ draftHint }}</text>
    <text v-else-if="!account && matchesStoreNumber()" class="assist-caption code-error">这个号码和门店编号相同，请核对店家「我的」里的会员编号。</text>
    <text v-else-if="!account" class="assist-caption">小程序用户码就是会员编号。请让店家在「我的」里点编号，复制后发给你。</text>
    <view v-if="account"><text class="bound">已绑定 · {{ account.nickname || account.userId }}</text>
      <view class="profile-toggle t-M-staff-assisted-store-L6" @click="expanded=!expanded"><text>门店资料</text><k-icon :name="expanded?'chevron-up':'chevron-down'" :size="15"/></view>
      <view v-if="expanded">
        <text class="assist-caption">门店资料中，草稿只保留交通说明、交通费和门店亮点。店长资料、证照和影像请在提交前填写。</text>
        <view v-for="field in fields" :key="field.key" class="field"><text>{{ field.label }}</text><input v-model="draft[field.key]" class="assist-input" :maxlength="field.max" :placeholder="field.label" :cursor-spacing="24"/></view>
        <text class="assist-caption">门店亮点</text><view class="chips"><text class="t-M-staff-assisted-store-L9" v-for="f in amenities" :key="f[0]" :class="{on:draft.facilities.includes(f[0])}" @click="toggleFacility(f[0])">{{ f[1] }}</text></view>
        <view class="field"><text>店里日常</text><view class="photos"><image class="t-M-staff-assisted-store-L10" v-for="(url,i) in draft.dailyImages" :key="url" :src="absUrl(url)" mode="aspectFill" @click="removePhoto(i)"/><button class="t-M-staff-assisted-store-L10-2" @click="addPhotos">添加照片</button></view></view>
        <view class="field"><text>店铺采访视频</text><video v-if="draft.interviewVideo" :src="absUrl(draft.interviewVideo)" controls/><button class="t-M-staff-assisted-store-L11" @click="addVideo">{{ draft.interviewVideo?'更换视频':'上传采访' }}</button></view>
        <view class="field"><text>营业执照（自动加水印）</text><image v-if="draft.licenseImage" :src="absUrl(draft.licenseImage)" mode="aspectFit"/><button class="t-M-staff-assisted-store-L12" @click="license">上传执照</button></view>
        <view class="field"><text>店长头像</text><image v-if="draft.managerAvatar" :src="absUrl(draft.managerAvatar)" mode="aspectFill"/><button class="t-M-staff-assisted-store-L13" @click="avatar">上传头像</button></view>
      </view>
    </view>
  </view>
</template>
<script setup>
import {ref,watch} from 'vue'
import {post} from '@/common/request.js'
import {absUrl,chooseImages,uploadTo} from '@/common/upload.js'
import {chooseAndUploadVideo} from './stay-video.js'
import {confirm} from '@/common/ui.js'
const props=defineProps({storeId:[String,Number],storeName:String,draftSeed:Object})
const emit=defineEmits(['draft-change'])
const code=ref(''),account=ref(null),draft=ref({}),busy=ref(false),expanded=ref(false),uploading=ref(false)
const codeError=ref('')
let original={},revision=0,verifiedCode=''
const fields=[['managerName','店长称呼',32],['managerYears','在店时间',32],['managerSkills','店长擅长',100],['managerQuote','店长介绍',200],['travelRail','火车或高铁到店路线',500],['travelAirport','机场到店路线',500],['travelCost','预计最低交通费',32],['interviewNote','采访说明',100]].map(([key,label,max])=>({key,label,max}))
const amenities=[['gym','健身房'],['pool','泳池'],['ebike','电动车'],['parking','停车'],['cook','可做饭'],['lounge','公共休闲区'],['wifi','无线网络'],['ac','空调'],['washer','洗衣机'],['study','学习室'],['bath','独立卫浴']]
const toast=e=>uni.showToast({title:e?.message || String(e),icon:'none'})
function matchesStoreNumber(){return !!props.storeId && String(code.value).trim()===String(props.storeId)}
// 本机草稿只带会员编号和公开交通、设施的改动。恢复时以重新核对后的门店资料为准。
const draftHint=ref('')
const draftFields=['travelRail','travelAirport','travelCost','facilities']
const clone=v=>JSON.parse(JSON.stringify(v))
function validChange(key,v){
  if(key==='facilities')return Array.isArray(v) && v.length<=amenities.length &&
    v.every(x=>amenities.some(a=>a[0]===x)) && new Set(v).size===v.length
  return typeof v==='string' && v.length<=fields.find(f=>f.key===key).max &&
    !/(?:\d[\s-]*){7}|@|微信|手机号|身份证/.test(v)
}
// 原文不随改动一起保存。字段已被其他人改过时，保留服务器的新值。
function fingerprint(value){
  const text=JSON.stringify(value)
  let hash=2166136261
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619)
  return text.length+'-'+(hash>>>0)
}
function readSeed(seed){
  if(!props.storeId || String(seed?.storeId)!==String(props.storeId) || !/^[1-9]\d{0,18}$/.test(seed?.memberCode))return null
  const changes={}
  for(const key of draftFields){
    const item=seed.changes?.[key]
    if(typeof item?.base==='string' && /^\d{1,6}-\d{1,10}$/.test(item.base) && validChange(key,item.value))
      changes[key]={base:item.base,value:clone(item.value)}
  }
  return {storeId:String(props.storeId),memberCode:String(seed.memberCode),changes}
}
let pending=readSeed(props.draftSeed)
if(pending){
  code.value=pending.memberCode
  draftHint.value='已带入草稿中的会员编号，请核对后点「确认绑定」。'
}
function emitDraft(){
  const memberCode=String(code.value).trim()
  if(!props.storeId || !/^[1-9]\d{0,18}$/.test(memberCode))return emit('draft-change',null)
  const changes={}
  if(account.value && verifiedCode===memberCode){
    for(const key of draftFields){
      const value=draft.value[key]
      if(validChange(key,value) && JSON.stringify(value)!==JSON.stringify(original[key]))
        changes[key]={base:fingerprint(original[key]),value:clone(value)}
    }
  }
  emit('draft-change',{storeId:String(props.storeId),memberCode,changes})
}
function invalidate(){
  revision++; account.value=null; verifiedCode='';busy.value=false;expanded.value=false;codeError.value=''
  pending=null; draftHint.value=''; original={}; draft.value={}
}
function changeCode(e){
  invalidate()
  code.value=String(e.detail.value)
  emitDraft()
}
watch(draft,()=>{if(account.value)emitDraft()},{deep:true,flush:'sync'})
watch(()=>props.storeId,()=>{invalidate();code.value=''}, {flush:'sync'})
async function bind(){
  if(busy.value || (account.value && verifiedCode===String(code.value).trim()))return
  const seq=++revision, entered=String(code.value).trim()
  codeError.value=''
  busy.value=true
  try {
    const res=(await post('/app/staff/jobs/assisted-store?storeId='+props.storeId,{memberCode:entered})).data
    if(seq!==revision || entered!==String(code.value).trim())return
    const p=res.profile
    original=Object.fromEntries([...fields.map(f=>f.key),'dailyImages','facilities','managerAvatar','licenseImage','interviewVideo','interviewSeconds','interviewCover'].map(k=>[k,p[k]??(['facilities','dailyImages'].includes(k)?[]:'')]))
    const profile=clone(original)
    draftHint.value=''
    if(pending && pending.storeId===String(props.storeId) && pending.memberCode===entered && String(res.account?.userId)===entered){
      const edits=Object.entries(pending.changes)
      let conflict=false
      for(const [key,item] of edits){
        if(fingerprint(original[key])===item.base)profile[key]=item.value
        else conflict=true
      }
      if(edits.length){
        expanded.value=true
        draftHint.value=conflict?'部分门店资料已有更新，已保留最新内容，请核对。':'已恢复草稿中的门店改动，请核对。'
      }
    }
    pending=null
    draft.value=profile
    account.value=res.account;verifiedCode=entered
    emitDraft()
  } catch(e){
    if(seq!==revision)return
    if(e?.message==='未找到这位小程序用户' || e?.message==='请输入店家的小程序用户码')
      codeError.value='未找到该会员编号。请让店家在「我的」里复制会员编号，不要填门店编号。'
    else if(e?.message==='用户码与这家门店的商家账号不一致')
      codeError.value='会员编号与本店商家不符。请核对所选门店和店家「我的」里的会员编号。'
    else toast(e)
  } finally {if(seq===revision)busy.value=false}
}
function toggleFacility(key){const a=draft.value.facilities;draft.value.facilities=a.includes(key)?a.filter(x=>x!==key):[...a,key]}
async function removePhoto(i){if(await confirm('移除这张照片？','提交招募后同步到门店资料。'))draft.value.dailyImages.splice(i,1)}
async function upload(fn){if(uploading.value)return;const target=draft.value;uploading.value=true;try{await fn(target)}catch(e){toast(e)}finally{uploading.value=false}}
const addPhotos=()=>upload(async target=>{if(target.dailyImages.length>=9)return toast('最多 9 张照片');for(const path of await chooseImages(9-target.dailyImages.length)){const u=(await uploadTo('/app/upload/image',path)).data.url;target.dailyImages.push(u)}})
const license=()=>upload(async target=>{const [path]=await chooseImages(1);if(path)target.licenseImage=(await uploadTo('/app/staff/jobs/assisted-license',path,{storeId:String(props.storeId),memberCode:verifiedCode})).data.url})
const avatar=()=>upload(async target=>{const [path]=await chooseImages(1);if(path)target.managerAvatar=(await uploadTo('/app/upload/image',path)).data.url})
const addVideo=()=>upload(async target=>{const v=await chooseAndUploadVideo();if(v?.url)Object.assign(target,{interviewVideo:v.url,interviewCover:v.cover || '',interviewSeconds:Math.round(v.duration)})})
function payload(){
  if(!account.value || verifiedCode!==String(code.value).trim())throw new Error('请先输入店家的小程序用户码并绑定')
  if(uploading.value)throw new Error('门店素材上传中')
  return {memberCode:verifiedCode,storeProfile:Object.fromEntries(Object.entries(draft.value).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(original[k])))}
}
defineExpose({payload})
</script>
<style scoped>
.assist { background: var(--k-bg); border: 1px solid var(--k-line2); border-radius: 16px; padding: 16px; margin-bottom: 14px; color: var(--k-ink); }
.assist-title, .assist-store, .assist-caption, .bound { display: block; overflow-wrap: anywhere; }
.assist-title { font-size: 18px; font-weight: 700; }
.assist-store { margin: 4px 0 12px; font-size: 14px; line-height: 1.5; color: var(--k-ink2); }
.assist-caption, .bound { font-size: 14px; line-height: 1.5; margin-top: 10px; color: var(--k-muted); }
.code-error { color: #a33c2e; }
.bound { color: var(--k-green); }
.bind, .profile-toggle, .chips, .photos { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
/* 微信原生输入框的上下内边距会挤占文字高度，留白只放在左右。 */
.assist-input { display: block; box-sizing: border-box; width: 100%; height: 48px; padding: 0 12px; background: var(--k-paper); border: 1px solid var(--k-line2); border-radius: 12px; font-size: 16px; color: var(--k-ink); }
.assist-input:focus { border-color: var(--k-red); }
.bind-code { flex: 1; min-width: 0; font-variant-numeric: tabular-nums; }
.bind-action { flex: none; display: flex; align-items: center; justify-content: center; height: 48px; padding: 0 16px; margin: 0; border-radius: 12px; background: var(--k-red-deep); color: var(--k-paper); font-size: 15px; font-weight: 600; line-height: 1.4; white-space: nowrap; }
.bind-action--disabled { background: var(--k-fill); color: var(--k-muted); }
@media (max-width: 359px) {
  .bind-code, .bind-action { flex: none; width: 100%; }
}
.profile-toggle { justify-content: space-between; font-weight: 600; padding-top: 10px; }
.field { margin: 12px 0; }
.field > text { display: block; margin-bottom: 5px; font-size: 14px; }
.field button { font-size: 13px; padding: 0 12px; margin: 0; line-height: 34px; }
.chips text { padding: 4px 8px; background: white; border: 1px solid #e0d6c7; border-radius: 16px; font-size: 12px; }
.chips .on { background: #75502e; color: white; }
.field image { width: 58px; height: 58px; border-radius: 6px; }
.field video { width: 100%; height: 170px; }
</style>
