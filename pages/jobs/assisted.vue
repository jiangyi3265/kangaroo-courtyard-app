<template><view class="k-page" :class="$userSurface"><k-topbar title="门店代发招募" back/><view class="records"><text v-if="error || !rows.length">{{ error || (loading?'正在读取…':'暂无代发招募') }}</text><view v-for="r in rows" :key="r.jobId" class="record"><text>{{ r.storeName }}</text><text>{{ r.title }}</text><text>{{ labels[r.status] || r.status }}</text><button class="t-M-jobs-assisted-L1" v-if="recruitmentEnabled && r.status==='published'" @click="detail(r)">查看岗位</button></view></view></view></template>
<script setup>
import {ref} from 'vue'
import {onShow} from '@dcloudio/uni-app'
import {get} from '@/common/request.js'
import {ensureSession} from '@/common/experience.js'
import {recruitmentEnabled} from '@/common/features.js'
import {go} from '@/common/screen.js'
import R from '@/common/routes.js'
const rows=ref([]),error=ref(''),loading=ref(false)
const labels={draft:'待审核',published:'招募中',paused:'已暂停',closed:'已结束',rejected:'审核未通过',offline:'已下架'}
const detail=r=>{if(recruitmentEnabled.value && r.status==='published') go(R.jobDetail+'?jobId='+r.jobId)}
onShow(async()=>{ loading.value=true;error.value='';try{await ensureSession();rows.value=(await get('/app/application/assisted-jobs')).data||[]}catch(e){error.value=e.message||'读取失败'}finally{loading.value=false} })
</script>
<style scoped>.records{padding:16px}.record{background:white;border:1px solid var(--k-line);border-radius:14px;padding:16px;margin-bottom:12px}.record text{display:block;color:var(--k-muted);font-size:13px}.record text:nth-child(2){color:var(--k-ink);font-size:17px;font-weight:600;margin:8px 0}</style>
