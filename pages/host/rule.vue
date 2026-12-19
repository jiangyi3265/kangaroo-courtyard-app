<template>
  <!-- 12-06 主人：大区经理「可以终裁客诉」。本区用户投诉门店，当地主理人处理；处理不好、或投诉人申请终裁时，大区经理给最终结论：
       成立 / 部分成立 / 不成立，判谁的责任；主理人的责任可同时登记扣分（对方能申诉），店家的责任可警告店家或建议总部摘牌。
       终裁后投诉关闭，投诉人和当事主理人都会收到消息；自己负责的店的投诉交总部 -->
  <view class="k-page staff-surface hu">
    <k-topbar title="终裁客诉" back />
    <view class="h-tabs">
      <view v-for="t in TABS" :key="t.v" class="h-tab" :class="{ on: tab === t.v }" @click="setTab(t.v)">{{ t.t }}<text v-if="t.v === 'escalated' && escCount"> {{ escCount }}</text></view>
    </view>
    <view class="k-body h-body">
      <view v-if="cities.length > 1" class="hu-cities">
        <text class="hu-cityb" :class="{ on: !city }" @click="pickCity('')">全部城市</text>
        <text v-for="c in cities" :key="c" class="hu-cityb" :class="{ on: city === c }" @click="pickCity(c)">{{ c }}</text>
      </view>
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <template v-else-if="loaded">
        <view v-if="tab === 'open'" class="h-tip"><k-icon name="info" :size="14" color="ochre" /><text>这里是本区还没结束的投诉。城市鼠要在规则时限内回复；处理不好的你可以直接终裁，终裁结果是最终结果。</text></view>
        <view v-if="!rows.length" class="h-state">{{ emptyText }}</view>
        <view v-for="r in rows" :key="r.complaintId" :id="'hf-' + r.complaintId" class="h-card" :class="{ 'hu-hl': String(r.complaintId) === String(focusId) }">
          <view class="h-card__head">
            <text class="h-card__title">{{ r.storeName || '门店' }}</text>
            <text class="h-chip" :class="'h-chip--' + complaintStateTone(r)">{{ complaintStateText(r) }}</text>
          </view>
          <text class="h-meta">{{ r.city }} · {{ r.category }} · {{ r.createTime }}<text v-if="r.hostName"> · 负责人 {{ r.hostName }}</text></text>
          <text v-if="r.overdue && !r.ruling" class="hu-warn">超时没人回复</text>
          <text class="hu-text">{{ r.content }}</text>
          <view v-if="arr(r.images).length" class="hu-imgs">
            <image v-for="(u, i) in arr(r.images)" :key="i" class="hu-img" :src="absUrl(u)" mode="aspectFill" @click="preview(r.images, i)" />
          </view>
          <view v-if="r.handleNote" class="hu-note"><text class="hu-note__k">处理记录</text><text>{{ r.handleNote }}</text></view>
          <view v-if="r.escalated" class="hu-note hu-note--esc"><text class="hu-note__k">投诉人申请终裁<text v-if="r.escalateTime">（{{ r.escalateTime }}）</text></text><text>{{ r.escalateNote || '对处理结果不满意' }}</text></view>
          <view v-if="r.ruling" class="hu-note hu-note--rule">
            <text class="hu-note__k">终裁：{{ rulingText(r) }} · {{ dutyText(r.rulingDuty) }}<text v-if="r.rulingTime">（{{ r.rulingTime }}）</text></text>
            <text>{{ r.rulingNote }}</text>
            <text v-if="r.rulingMeasure" class="hu-sub">{{ measureText(r.rulingMeasure) }}</text>
          </view>
          <view v-if="r.canRule" class="h-acts"><button class="h-btn h-btn--main" @click="openForm(r)">终裁</button></view>
        </view>
      </template>
    </view>

    <view v-if="form" class="hu-mask" @click="closeForm">
      <view class="hu-sheet" @click.stop="noop">
        <text class="hu-sheet__t">终裁：{{ form.row.storeName }}</text>
        <text class="hu-sheet__m">{{ form.row.category }} · {{ form.row.content }}</text>
        <text class="hu-k">结论</text>
        <view class="hu-ops"><text v-for="o in RULING_OPTIONS" :key="o.v" class="hu-op" :class="{ on: form.ruling === o.v }" @click="form.ruling = o.v">{{ o.t }}</text></view>
        <text class="hu-k">谁的责任</text>
        <view class="hu-ops"><text v-for="o in DUTY_OPTIONS" :key="o.v" class="hu-op" :class="{ on: form.duty === o.v }" @click="setDuty(o.v)">{{ o.t }}</text></view>
        <template v-if="form.duty === 'store'">
          <text class="hu-k">对店家</text>
          <view class="hu-ops"><text v-for="o in MEASURE_OPTIONS" :key="o.v" class="hu-op" :class="{ on: form.measure === o.v }" @click="form.measure = o.v">{{ o.t }}</text></view>
          <text v-if="form.measure === 'delist'" class="hu-sheet__m">只是建议，总部看过后决定要不要把这家店摘牌</text>
        </template>
        <template v-if="form.duty === 'host'">
          <view v-if="form.row.hostName" class="hu-line" @click="form.vio = !form.vio">
            <text class="hu-check" :class="{ on: form.vio }">{{ form.vio ? '✓' : '' }}</text><text class="hu-line__k">同时给{{ form.row.hostName }}登记扣分</text>
          </view>
          <template v-if="form.vio">
            <view class="hu-ops"><text v-for="k in kinds" :key="k.kind" class="hu-op" :class="{ on: form.vioKind === k.kind }" @click="form.vioKind = k.kind">{{ k.label }} 扣{{ k.points }}分</text></view>
            <input v-model="form.vioNote" class="hu-in" :maxlength="200" placeholder="扣分理由（必填，对方会看到）" placeholder-class="k-placeholder" />
          </template>
        </template>
        <text class="hu-k">终裁说明（投诉人会看到）</text>
        <textarea v-model="form.note" class="hu-area" :maxlength="500" placeholder="说清楚怎么判的、接下来怎么处理（必填）" :show-confirm-bar="false" />
        <view class="h-acts">
          <button class="h-btn" :disabled="busy" @click="closeForm">取消</button>
          <button class="h-btn h-btn--main" :disabled="busy" @click="submit">确认终裁</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { absUrl } from '@/common/upload.js'
import { confirm } from '@/common/ui.js'
import { apiRegion, apiRegionComplaints, apiRule, RULING_OPTIONS, DUTY_OPTIONS, MEASURE_OPTIONS, RM_KINDS, rulingText, complaintStateText, complaintStateTone, rmDenyText, scrollToCard, arr } from './api.js'

const TABS = [{ v: 'open', t: '处理中' }, { v: 'escalated', t: '申请终裁' }, { v: 'ruled', t: '已终裁' }, { v: 'all', t: '全部' }]
const tab = ref('open')
const city = ref('')
const cities = ref([])
const focusId = ref('')
const d = ref({})
const escCount = ref(0)
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const busy = ref(false)
const form = ref(null)
let seq = 0

const noop = () => {}
const toast = (title) => uni.showToast({ title, icon: 'none' })
const rows = computed(() => arr(d.value.rows))
const kinds = computed(() => (arr(d.value.kinds).length ? d.value.kinds : RM_KINDS))
const emptyText = computed(() => ({ open: '本区现在没有没结束的投诉', escalated: '没有投诉人申请终裁', ruled: '还没有终裁过', all: '本区还没有投诉' })[tab.value])
const dutyText = (v) => (DUTY_OPTIONS.find(o => o.v === v) || {}).t || ''
const measureText = (v) => ({ warn: '已给店家发警告', delist: '已建议总部摘牌' })[v] || ''
const preview = (list, i) => { const urls = arr(list).map(absUrl); uni.previewImage({ urls, current: urls[i] }) }

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiRegionComplaints(tab.value, city.value)) || {}
    if (my !== seq) return
    d.value = r
    if (tab.value === 'escalated') escCount.value = rows.value.filter(x => x.canRule).length
    loaded.value = true
    focusOnce()
  } catch (e) {
    if (my === seq) error.value = rmDenyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
// 从消息点进来：滚到那一条；当前页签里没有（比如已经被别人终裁了）就切到「全部」再找一次，还没有就说一声
let focused = false
function focusOnce() {
  if (!focusId.value || focused) return
  if (rows.value.some(r => String(r.complaintId) === String(focusId.value))) {
    focused = true
    nextTick(() => scrollToCard(focusId.value))
  } else if (tab.value !== 'all') {
    tab.value = 'all'
    load()
  } else {
    focused = true
    toast('没找到这条投诉，可能不在你的大区了')
  }
}
async function loadMeta() {
  try {
    const r = (await apiRegion()) || {}
    cities.value = arr(r.cities)
    escCount.value = Number(r.counts && r.counts.complaintEscalated) || 0
  } catch (e) { /* 只影响城市按钮和角标 */ }
}
function setTab(t) { tab.value = t; load() }
function pickCity(c) { city.value = c; load() }

function openForm(r) {
  form.value = { row: r, ruling: '', duty: '', measure: '', vio: false, vioKind: '', vioNote: '', note: '' }
}
function setDuty(v) {
  const f = form.value
  if (!f) return
  f.duty = v
  if (v !== 'store') f.measure = ''
  if (v !== 'host') f.vio = false
}
function closeForm() {
  if (busy.value) return
  form.value = null
}
async function submit() {
  const f = form.value
  if (!f || busy.value) return
  if (!f.ruling) { toast('选一下结论'); return }
  if (!f.duty) { toast('选一下是谁的责任'); return }
  const note = f.note.trim()
  if (!note) { toast('写一下终裁说明'); return }
  if (f.vio && !f.vioKind) { toast('选一下扣分的类型'); return }
  if (f.vio && !f.vioNote.trim()) { toast('写一下扣分理由'); return }
  const tail = f.vio ? '同时会给负责人登记扣分。' : ''
  // 先占住：确认框弹着时再点一次不会再弹一个
  busy.value = true
  try {
    if (!(await confirm('确认终裁？', '终裁后这条投诉就结束了，投诉人和城市鼠都会收到结果。' + tail)) || f !== form.value) return
    await apiRule(f.row.complaintId, {
      ruling: f.ruling, note, duty: f.duty,
      measure: f.duty === 'store' ? f.measure : '',
      vioKind: f.vio ? f.vioKind : '', vioNote: f.vio ? f.vioNote.trim() : ''
    })
    if (f === form.value) form.value = null
    toast('已终裁，已通知投诉人')
    load()
    loadMeta()
  } catch (e) {
    toast((e && e.message) || '提交失败，请重试')
    if (e && e.code === 409) { form.value = null; load() }
  } finally {
    busy.value = false
  }
}

onLoad((q) => {
  if (q && TABS.some(t => t.v === q.tab)) tab.value = q.tab
  if (q && q.id) focusId.value = q.id
  loadMeta()
})
onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hu-cities { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.hu-cityb { height: 26px; padding: 0 10px; border-radius: 13px; background: var(--k-paper); font-size: 12px; line-height: 26px; color: var(--k-ink2); }
.hu-cityb.on { background: var(--k-ink); color: #fff; }
.hu-hl { box-shadow: inset 0 0 0 1px var(--k-red-line); }
.hu-warn { display: block; margin-top: 4px; font-size: 12px; color: var(--k-alert); }
.hu-text { display: block; margin-top: 8px; font-size: 13px; line-height: 1.6; color: var(--k-ink); white-space: pre-wrap; word-break: break-all; }
.hu-imgs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.hu-img { width: 72px; height: 72px; border-radius: 8px; background: var(--k-page); }
.hu-note { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-page); font-size: 12px; line-height: 1.6; color: var(--k-ink2); white-space: pre-wrap; word-break: break-all; }
.hu-note--esc { background: var(--k-ochre-soft); }
.hu-note--rule { background: var(--k-green-soft); }
.hu-note__k { display: block; font-weight: 600; color: var(--k-ink); }
.hu-sub { display: block; margin-top: 2px; color: var(--k-muted); }
.hu-mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 50; display: flex; align-items: flex-end; background: rgba(0, 0, 0, .4); }
.hu-sheet { width: 100%; max-height: 88vh; padding: 16px 16px calc(16px + env(safe-area-inset-bottom)); border-radius: 16px 16px 0 0; background: var(--k-paper); box-sizing: border-box; overflow-y: auto; }
.hu-sheet__t { display: block; font-size: 16px; font-weight: 700; color: var(--k-ink); }
.hu-sheet__m { display: block; margin-top: 4px; font-size: 12px; line-height: 1.6; color: var(--k-muted); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
.hu-k { display: block; margin-top: 14px; font-size: 13px; font-weight: 600; color: var(--k-ink); }
.hu-ops { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.hu-op { height: 30px; padding: 0 12px; border-radius: 15px; background: var(--k-page); font-size: 13px; line-height: 30px; color: var(--k-ink2); }
.hu-op.on { background: var(--k-red-soft, #F6EBDD); color: var(--k-red-deep); box-shadow: inset 0 0 0 1px var(--k-red-line); font-weight: 600; }
.hu-line { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: var(--k-page); }
.hu-line__k { flex: 1; font-size: 13px; line-height: 1.5; color: var(--k-ink2); }
.hu-check { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 18px; height: 18px; border-radius: 4px; box-shadow: inset 0 0 0 1px var(--k-red-line); font-size: 12px; color: #fff; }
.hu-check.on { background: var(--k-red); box-shadow: none; }
.hu-in { height: 36px; margin-top: 8px; padding: 0 10px; border-radius: 8px; background: var(--k-page); font-size: 13px; }
.hu-area { width: 100%; height: 100px; margin-top: 8px; padding: 10px; border-radius: 10px; background: var(--k-page); font-size: 14px; line-height: 1.6; box-sizing: border-box; }
</style>
