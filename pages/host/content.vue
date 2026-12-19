<template>
  <view class="k-page staff-surface hc">
    <k-topbar title="内容链接" back />
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading || !d.week" class="h-state">正在读取…</view>
      <template v-else>
        <view class="hc-week"><view class="hc-week__top"><text class="hc-week__t">{{ d.week.start }} 至 {{ d.week.end }}</text><text>{{ publishedWorks }} / 3 份达标</text></view>
          <text class="h-meta">每周一开放本周提交。每周更新三份作品，同一份作品可分次补齐三个平台的链接。输入后草稿会自动保存在本机。分享时请带上「袋鼠青年义工旅行」。本人和总部审核人员可查看。</text></view>
        <content-rewards />
        <view class="h-tabs"><view v-for="w in weeks" :key="w" class="h-tab t-M-host-content-L11" :class="{on:d.week.start===w}" @click="selectWeek(w)">{{ w === weeks[0] ? '本周' : md(w) }}</view></view>
        <view v-for="work in 3" :key="work" class="h-card hc-work">
          <view class="h-card__head"><text class="h-card__title">第 {{ work }} 份作品</text><text class="h-meta">{{ completedLinks(work) }} / 3 个平台</text></view>
          <view v-for="p in platforms" :key="p.key" class="hc-platform">
            <text class="hc-label">{{ p.name }}</text>
            <text v-if="submitted(work,p.key)" class="hc-saved">{{ submitted(work,p.key).url }}</text>
            <textarea v-else-if="editable" :value="drafts[work]?.[p.key] || ''" class="hc-text" maxlength="1000" auto-height :disabled="busy" :placeholder="'粘贴' + p.name + '分享链接'" @input="saveDraft(work,p.key,$event.detail.value)" />
            <text v-else class="h-meta">未提交</text>
          </view>
          <button v-if="editable && completedLinks(work)<3" class="h-btn t-M-host-content-L20" :disabled="busy || !pending(work).length" @click="submit(work)">提交这份作品的链接</button>
        </view>
        <text class="h-sec">{{ d.week.start===weeks[0]?'本周提交记录':'该周提交记录' }}</text>
        <view v-if="!d.rows.length" class="h-state">这一周暂无提交记录</view>
        <view v-for="r in d.rows" :key="r.contentId" class="h-card">
          <view class="h-card__head"><text class="h-card__title">{{ (r.workNo || receipts[r.contentId]) ? '第 '+(r.workNo || receipts[r.contentId])+' 份 · ' : '' }}{{ platformText(r) }}</text><text>{{ r.status === 'invalid' || !r.complete ? r.statusLabel : (r.rewardLabel || r.statusLabel) }}</text></view>
          <text class="h-meta">{{ r.title || r.url }}</text><text class="h-meta">{{ r.createTime }}</text>
          <text v-if="r.invalidReason || r.missingText" class="h-meta">{{ r.invalidReason || r.missingText }}</text>
          <view class="h-acts"><text class="h-link t-M-host-content-L28" @click="copy(r.url)">复制链接</text><text v-if="r.status === 'ok' && !r.settled" class="h-link t-M-host-content-L28-2" @click="remove(r)">删除</text></view>
        </view>
      </template>
    </view>
  </view>
</template>
<script setup>
import { ref, computed, watch } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { experience, ensureSession } from '@/common/experience.js'
import { confirm, copy } from '@/common/ui.js'
import ContentRewards from './components/content-rewards.vue'
import { apiContent, apiAddContent, apiDeleteContent, platformText, md, denyText, hasLink } from './api.js'
const platforms = [{key:'douyin',name:'抖音'}, {key:'xiaohongshu',name:'小红书'}, {key:'weixin',name:'视频号'}]
const drafts = ref({}), receipts = ref({})
let storageKey = ''
const d = ref({}), week = ref(''), busy = ref(false), error = ref('')
const weeks = computed(() => d.value.weeks || [])
const loading = ref(false)
const editable = computed(() => !loading.value && !error.value && !!d.value.week?.start && d.value.week.start === weeks.value[0])
function resetDrafts(owner, start) {
  storageKey = 'host-content-v2:' + owner + ':' + start
  const saved = uni.getStorageSync(storageKey) || {}
  drafts.value = saved.drafts || {}
  receipts.value = saved.receipts || {}
}
function persist() {
  uni.setStorageSync(storageKey, {drafts:drafts.value, receipts:receipts.value})
}
function saveDraft(work, channel, value) {
  if (!editable.value || !storageKey) return
  drafts.value[work] = {...drafts.value[work], [channel]:value}
  persist()
}
function submitted(work, platform) {
  return (d.value.rows || []).find(row => row.platform === platform && Number(row.workNo || receipts.value[row.contentId]) === work)
}
function completedLinks(work) { return platforms.filter(p => submitted(work,p.key)).length }
// 总部标为无效或待核验的作品仍有链接，不可把链接数直接作为达标数。
const publishedWorks = computed(() => Number(d.value.week?.done) || 0)
function pending(work) { return platforms.filter(p => !submitted(work,p.key) && drafts.value[work]?.[p.key]?.trim()) }
let request = 0
watch(() => experience.account?.id, () => {
  d.value = {}; drafts.value = {}; receipts.value = {}
  week.value = ''; storageKey = ''
}, { flush: 'sync' })
function load() {
  loading.value = true
  error.value = ''
  const id = ++request
  return ensureSession().then(() => {
    if (id !== request) return
    const owner = experience.account?.id
    if (!owner) throw new Error('请先登录')
    return apiContent(week.value).then(response => {
      if (id === request && owner === experience.account?.id) {
        resetDrafts(owner, response.week.start)
        d.value = response
      }
    })
  }).catch(e => { if (id === request) error.value = denyText(e, '读取失败') })
    .finally(() => { if (id === request) loading.value = false })
}
function selectWeek(w) { if (!busy.value) { week.value = w; load() } }
async function submit(work) {
  if (busy.value || !editable.value) return
  const owner = experience.account?.id, start = d.value.week.start, inputs = pending(work)
  if (!owner || storageKey !== 'host-content-v2:' + owner + ':' + start) return
  if (!inputs.length) return uni.showToast({title:'请先粘贴分享链接',icon:'none'})
  const missing = inputs.find(p => !hasLink(drafts.value[work][p.key]))
  if (missing) return uni.showToast({title:'请粘贴' + missing.name + '完整分享链接',icon:'none'})
  busy.value = true
  try {
    for (const p of inputs) {
      if (owner !== experience.account?.id || start !== d.value.week?.start) return
      const result = await apiAddContent({platform:p.key, workNo:work, text:drafts.value[work][p.key].trim(), week:start})
      if (owner !== experience.account?.id || start !== d.value.week?.start) return
      if (!result?.contentId) throw new Error('未确认提交结果，请刷新后重试')
      receipts.value[result.contentId] = work
      saveDraft(work,p.key,'')
    }
    uni.showToast({title:'链接已提交',icon:'success'})
  } catch (e) { uni.showToast({title:denyText(e,'提交失败，草稿已保留'),icon:'none'}) }
  finally { await load(); busy.value = false }
}
async function remove(row) {
  if (busy.value || loading.value || row.status !== 'ok' || row.settled) return
  const id = request, owner = experience.account?.id
  busy.value = true
  try {
    if (!await confirm('删除这条链接', '删除后本周记录会同步更新。') || id !== request || !owner || owner !== experience.account?.id) return
    await apiDeleteContent(row.contentId)
    await load()
  }
  catch (e) { uni.showToast({title:denyText(e,'删除失败'),icon:'none'}) }
  finally { busy.value=false }
}
onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>
<style scoped lang="scss">
@import './host.scss';
.hc-week { margin-bottom: 8px; padding: 12px; border-radius: 12px; background: var(--k-paper); }
.hc-week__top { display: flex; justify-content: space-between; align-items: baseline; }
.hc-week__t { font-size: 15px; font-weight: 600; color: var(--k-ink); }
.hc-week__n { font-size: 18px; font-weight: 700; }
.hc-dots { display: flex; gap: 6px; margin-top: 8px; }
.hc-dot { flex: 1; height: 6px; border-radius: 3px; background: var(--k-page); }
.hc-dot.on { background: var(--k-green); }
.hc-paste { flex-shrink: 0; font-size: 13px; }
.hc-text { box-sizing: border-box; width: 100%; min-height: 88px; margin-top: 8px; padding: 10px; border-radius: 10px; background: var(--k-page); font-size: 14px; line-height: 1.6; color: var(--k-ink); }
.hc-line { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 0 0; font-size: 14px; color: var(--k-ink); }
.hc-line__k { flex-shrink: 0; color: var(--k-ink2); }
.hc-input { flex: 1; height: 32px; padding: 0 10px; border-radius: 8px; background: var(--k-page); font-size: 14px; text-align: right; }
.hc-checks { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 8px; font-size: 13px; }
.hc-plays { color: var(--k-ink2); }
.hc-why { display: block; margin-top: 6px; font-size: 12px; line-height: 1.6; }
.hc-platform+.hc-platform {margin-top:18px;padding-top:16px;border-top:1px solid var(--k-page)}.hc-platform .h-btn {margin:8px 0 0 auto}.hc-platform .hc-text {box-sizing:border-box;width:100%}
.hc-work{margin:12px 0}.hc-work .hc-text{min-height:36px;margin:4px 0 0;padding:7px 10px}.hc-work .hc-platform{margin:10px 0;padding:0;border:0}.hc-label{font-size:13px;font-weight:600}.hc-saved{display:block;word-break:break-all;color:var(--k-green);font-size:13px}.hc-work .h-btn{margin:14px 0 0 auto}
</style>
