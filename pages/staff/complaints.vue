<template>
  <!-- 12-04 主人：用户投诉店铺，换工主理人和总部都知道，由这家店的换工主理人去处理；超时没处理会提醒并记进服务分（第三批） -->
  <view class="k-page staff-surface sc">
    <k-topbar title="店铺投诉" back />
    <view class="sc-tabs">
      <view v-for="t in TABS" :key="t.key" class="sc-tab" :class="{ on: tab === t.key }" @click="switchTab(t.key)"><text>{{ t.label }}</text><text v-if="t.key === 'open' && openCount" class="sc-tab__n">{{ openCount }}</text></view>
    </view>
    <view class="k-body sc-body">
      <view v-if="overdueCount" class="sc-warn"><k-icon name="info" :size="14" color="alert" /><text>有 {{ overdueCount }} 条超时还没回复，请尽快联系用户</text></view>

      <view v-if="error" class="sc-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !rows.length" class="sc-state">正在读取…</view>
      <view v-else-if="!rows.length" class="sc-state">{{ tab === 'open' ? '没有待处理的投诉' : '名下的店还没有收到投诉' }}</view>

      <view v-for="c in rows" :key="c.complaintId" class="sc-card">
        <view class="sc-card__head">
          <text class="sc-card__store">{{ c.storeName || '店铺' }}</text>
          <!-- 超时：还没第一次回复的是「已超时」；后来回复过的只记一笔「曾超时」，不再催 -->
          <text v-if="c.overdue" class="sc-chip" :class="c.status === 'new' ? 'sc-chip--alert' : ''">{{ c.status === 'new' ? '已超时' : '曾超时' }}</text>
          <text class="sc-chip" :class="'sc-chip--' + statusOf(c).tone">{{ statusOf(c).text }}</text>
        </view>
        <text class="sc-card__meta">{{ c.category }} · {{ c.createTime }}<text v-if="c.dueTime && c.status === 'new'"> · {{ c.dueTime }} 前要回复</text></text>
        <text class="sc-card__content">{{ c.content }}</text>
        <view v-if="(c.images || []).length" class="sc-pics">
          <image v-for="(img, i) in c.images" :key="img" class="sc-pic" :src="absUrl(img)" mode="aspectFill" @click="preview(c, i)" />
        </view>
        <view class="sc-user">
          <k-icon name="user" :size="14" color="muted" />
          <text class="sc-user__name">{{ c.userName || '用户' }}<text v-if="c.phoneTail">（尾号 {{ c.phoneTail }}）</text></text>
          <text v-if="c.contactPhone" class="sc-user__call" @click="call(c.contactPhone)">打电话 {{ c.contactPhone }}</text>
        </view>
        <view v-if="c.handleNote" class="sc-note"><text class="sc-note__k">处理进展</text><text>{{ c.handleNote }}</text></view>
        <view v-if="isOpen(c)" class="sc-acts">
          <button class="sc-btn sc-btn--ghost" :disabled="busy" @click="progress(c, false)">写处理进展</button>
          <button class="sc-btn" :disabled="busy" @click="progress(c, true)">已解决</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { toast } from '@/common/screen.js'
import { errText, prompt, confirm } from '@/common/ui.js'
import { absUrl } from '@/common/upload.js'
import { apiStaffComplaints, apiComplaintProgress, COMPLAINT_STATUS } from './host-api.js'

const TABS = [{ key: 'open', label: '待处理' }, { key: 'all', label: '全部' }]
const tab = ref('open')
const rows = ref([])
const openCount = ref(0)
const overdueCount = ref(0)
const loading = ref(false)
const error = ref('')
const busy = ref(false)
let seq = 0
const statusOf = (c) => (!c.ruling && COMPLAINT_STATUS[c.status]) || { text: c.statusLabel || '已提交', tone: 'none' }
const isOpen = (c) => c.status === 'new' || c.status === 'handling'

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    const d = (await apiStaffComplaints(tab.value)) || {}
    if (my !== seq) return
    const list = Array.isArray(d) ? d : (d.rows || d.list || [])
    rows.value = list
    // 服务端给了就用（0 也算数）；没给（老接口）才自己数。超时只数还没第一次回复的
    openCount.value = d.openCount != null ? (Number(d.openCount) || 0) : list.filter(isOpen).length
    overdueCount.value = d.overdueCount != null ? (Number(d.overdueCount) || 0) : list.filter(c => c.overdue && c.status === 'new').length
  } catch (e) {
    if (my === seq) error.value = errText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
function switchTab(k) {
  if (tab.value === k) return
  tab.value = k
  rows.value = []
  load()
}
const preview = (c, i) => uni.previewImage({ urls: c.images.map(absUrl), current: absUrl(c.images[i]) })
const call = (phone) => uni.makePhoneCall({ phoneNumber: String(phone), fail: () => {} })

async function progress(c, resolved) {
  if (busy.value) return
  // 最多 500 字（和服务端一样）；超了带着原文再问一次，不悄悄截掉
  let text = ''
  for (;;) {
    const title = text.length > 500 ? `最多 500 字（现在 ${text.length} 字）` : (resolved ? '怎么解决的？' : '处理进展')
    const note = await prompt(title, { value: text, placeholder: resolved ? '例如：已和店家沟通，退还多收的 50 元，用户认可' : '例如：已电话联系用户，明天去店里核实' })
    if (note === null || note === undefined) return
    text = String(note).trim()
    if (text.length <= 500) break
  }
  if (!text) return toast('写一句处理情况再提交')
  if (resolved && !(await confirm('标记为已解决？', '用户和总部都能看到你写的处理情况。'))) return
  busy.value = true
  try {
    await apiComplaintProgress(c.complaintId, { note: text, resolved })
    toast(resolved ? '已标记解决' : '已记录', 'success')
    await load()
  } catch (e) {
    toast(errText(e, '提交失败'))
  } finally {
    busy.value = false
  }
}

onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped>
.sc-tabs { display: flex; gap: 20px; padding: 0 16px; background: var(--k-paper); }
.sc-tab { position: relative; display: flex; align-items: center; gap: 4px; height: 40px; font-size: 14px; color: var(--k-ink2); }
.sc-tab.on { color: var(--k-ink); font-weight: 600; }
.sc-tab.on::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; border-radius: 1px; background: var(--k-red); }
.sc-tab__n { min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: var(--k-alert); color: #fff; font-size: 10px; font-weight: 600; line-height: 16px; text-align: center; }
.sc-body { padding: 10px 12px 40px; }
.sc-warn { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-alert-soft); color: var(--k-alert); font-size: 13px; }
.sc-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 28px 16px; border-radius: 12px; background: var(--k-paper); font-size: 14px; color: var(--k-ink2); text-align: center; }
.sc-state button { height: 32px; margin: 0; padding: 0 14px; border: 1px solid var(--k-red-line); border-radius: 999px; background: var(--k-paper); color: var(--k-red-deep); font-size: 13px; line-height: 30px; }
.sc-card { margin-bottom: 8px; padding: 12px; border-radius: 12px; background: var(--k-paper); }
.sc-card__head { display: flex; align-items: center; gap: 6px; }
.sc-card__store { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; color: var(--k-ink); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.sc-card__meta { display: block; margin-top: 4px; font-size: 12px; color: var(--k-muted); }
.sc-card__content { display: block; margin-top: 8px; font-size: 14px; line-height: 1.6; color: var(--k-ink); overflow-wrap: anywhere; }
.sc-chip { flex-shrink: 0; height: 20px; padding: 0 7px; border-radius: 5px; font-size: 11px; font-weight: 500; line-height: 20px; background: var(--k-page); color: var(--k-ink2); }
.sc-chip--pending { background: var(--k-ochre-soft); color: var(--k-ochre-deep); }
.sc-chip--approved { background: var(--k-green-soft); color: var(--k-green); }
.sc-chip--alert { background: var(--k-alert-soft); color: var(--k-alert); }
.sc-pics { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.sc-pic { width: 64px; height: 64px; border-radius: 6px; background: var(--k-page); }
.sc-user { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 6px; margin-top: 10px; font-size: 13px; color: var(--k-ink2); }
.sc-user__name { flex: 1; min-width: 0; }
.sc-user__call { color: var(--k-red-deep); font-weight: 500; }
.sc-note { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-page); font-size: 13px; line-height: 1.6; color: var(--k-ink2); }
.sc-note__k { display: block; font-size: 12px; font-weight: 600; color: var(--k-ink); }
.sc-acts { display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }
.sc-btn { height: 34px; margin: 0; padding: 0 16px; border: 0; border-radius: 999px; background: var(--k-grad-brown); color: #fff; font-size: 13px; font-weight: 600; line-height: 34px; }
.sc-btn--ghost { background: var(--k-paper); border: 1px solid var(--k-red-line); color: var(--k-red-deep); line-height: 32px; }
.sc-btn[disabled] { opacity: .45; }
</style>
