<template>
<view class="low-section"><view class="low-head"><text>义工低分评价</text><text>{{ total }} 条</text></view>
  <view class="low-process">
    <text>义工给出 1 或 2 星后，商家可在「店家回复」说明情况并补充凭证。</text>
    <text>城市鼠查看材料后联系商家，协助双方沟通。义工对处理结果有异议，可申请调解。进入大众评审后，这里能查看投票进度和结果。</text>
  </view>
  <text v-if="error" class="gov-error t-M-governance-components-low-review-list-L7" @click="load">{{ error }} · 重试</text>
  <text v-else-if="!rows.length" class="gov-muted">{{ loading?'正在读取…':'暂无低分评价' }}</text>
  <view v-for="r in rows" :key="r.reviewId" class="low-card">
    <view class="low-head"><text>{{ r.storeName }} · {{ r.rating }} 星</text><text>{{ stage(r) }}</text></view><text class="low-copy">{{ r.content || '义工仅提交了评分' }}</text>
    <view v-if="r.note" class="reply"><text>商家补充材料</text><text class="low-copy">{{ r.note }}</text><EvidenceView :files="r.files"/></view>
    <view class="actions"><button class="t-M-governance-components-low-review-list-L12" v-if="mode==='merchant' && !r.note" @click="start(r)">回复并补充材料</button><button class="t-M-governance-components-low-review-list-L12-2" v-if="r.merchantUserId" @click="contact(r)">联系商家</button>
      <button class="t-M-governance-components-low-review-list-L13" v-if="r.caseId" @click="details(r)">查看调解进度</button><button class="t-M-governance-components-low-review-list-L13-2" v-else-if="mode==='user' && r.note" @click="escalate(r)">申请调解或大众评审</button></view>
    <view v-if="editing===r.reviewId" class="reply"><textarea v-model="note" maxlength="2000" placeholder="说明情况和已采取的处理措施"/><EvidenceUpload v-model="files" @busy="uploading=$event"/><button class="t-M-governance-components-low-review-list-L14" :disabled="saving||uploading||!note.trim()" @click="submit(r)">提交回复</button></view>
  </view>
  <view v-if="total>10" class="actions"><button class="t-M-governance-components-low-review-list-L16" :disabled="page<=1" @click="change(-1)">上一页</button><text>{{page}} / {{Math.ceil(total/10)}}</text><button class="t-M-governance-components-low-review-list-L16-2" :disabled="page*10>=total" @click="change(1)">下一页</button></view>
</view></template>
<script setup>
import {ref,watch,onBeforeUnmount} from 'vue'
import {governanceGet as get,governancePost as post,mediationStates} from '@/common/governance.js'
import {getMessageScopeKey} from '@/common/experience.js'
import EvidenceUpload from './evidence-upload.vue'
import EvidenceView from './evidence-view.vue'
const props=defineProps({mode:String})
const rows=ref([]),total=ref(0),page=ref(1),error=ref(''),loading=ref(false),editing=ref(null),note=ref(''),files=ref([]),uploading=ref(false),saving=ref(false)
let seq=0
const stage=r=>r.juryStatus?(r.juryStatus==='open'?'大众评审投票中':'大众评审已结束'):r.caseId?(mediationStates[r.caseStatus] || '调解处理中'):r.note?'等待沟通跟进':'待商家回复'
const go=url=>uni.navigateTo({url})
const contact=r=>go('/pages/community/chat?userId='+r.merchantUserId)
const details=r=>go('/pages/governance/mediation?id='+r.caseId+'&mode='+props.mode)
const escalate=r=>go('/pages/governance/mediation?orderType=application&orderId='+r.appId)
function start(r){editing.value=r.reviewId;note.value='';files.value=[]}
async function load(){const my=++seq;loading.value=true;error.value='';try{const d=(await get('low-reviews',{mode:props.mode,pageNum:page.value})).data;if(my===seq){rows.value=d.rows||[];total.value=Number(d.total)||0}}catch(e){if(my===seq)error.value=e.message||'读取失败'}finally{if(my===seq)loading.value=false}}
function change(delta){page.value+=delta;editing.value=null;load()}
async function submit(r){if(saving.value||uploading.value)return;saving.value=true;try{await post('low-reviews/'+r.reviewId+'/material',{note:note.value,fileIds:files.value.map(f=>f.fileId)});editing.value=null;await load()}catch(e){uni.showToast({title:e.message||'提交失败',icon:'none'})}finally{saving.value=false}}
watch([()=>props.mode,getMessageScopeKey],()=>{editing.value=null;rows.value=[];total.value=0;page.value=1;load()},{immediate:true})
onBeforeUnmount(()=>{seq++})
</script>
<style scoped>
.low-section{background:#fff;border:1px solid var(--k-line);border-radius:14px;padding:15px;margin:14px 0}.low-head,.actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.low-head{font-weight:650;font-size:15px}.low-head text+text,.gov-muted{font-size:12px;color:var(--k-muted);font-weight:400}.low-card{margin-top:12px;padding-top:12px;border-top:1px solid var(--k-line)}.low-copy{display:block;line-height:1.65;font-size:14px;margin:6px 0;white-space:pre-wrap}.reply{padding:12px;background:#faf7f2;border-radius:10px;font-size:13px}.reply textarea{width:100%;height:72px;background:white}.actions{justify-content:flex-start}.actions button,.reply button{margin:5px 0;font-size:12px;line-height:30px}
.low-process{margin:9px 0 12px;padding:10px 12px;border-radius:8px;background:#f5f2ec}.low-process text{display:block;color:var(--k-ink2);font-size:13px;line-height:1.65}.low-process text+text{margin-top:4px}
</style>
