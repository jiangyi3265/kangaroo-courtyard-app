<template>
  <!-- 12-06 主人：48 小时申诉通道（防客服瞎审）——被客服或大区驳回活动 / 扣分时点「申诉」，系统直接抄送大区经理和创始人；
       超 48 小时不处理，系统默认申诉成功、恢复积分。主人拍板：被驳回的活动超时只回到待审核并加急，不自动上线。
       能申诉什么、期限多久都以服务端给的为准（appealable、rules）；大区经理（?region=1）多一个「本区申诉」只读页签 -->
  <view class="k-page staff-surface ha">
    <k-topbar title="申诉" back />
    <view class="h-tabs">
      <view class="h-tab" :class="{ on: tab === 'can' }" @click="tab = 'can'">可以申诉<text v-if="appealable.length"> {{ appealable.length }}</text></view>
      <view class="h-tab" :class="{ on: tab === 'mine' }" @click="tab = 'mine'">我的申诉<text v-if="pendingCount"> {{ pendingCount }}</text></view>
      <view v-if="region" class="h-tab" :class="{ on: tab === 'region' }" @click="tab = 'region'">本区申诉<text v-if="regionPending"> {{ regionPending }}</text></view>
    </view>
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <template v-else-if="loaded">
        <view class="h-tip"><k-icon name="info" :size="14" color="ochre" /><text>{{ rulesText }}</text></view>

        <template v-if="tab === 'can'">
          <view v-if="!appealable.length" class="h-state">现在没有能申诉的扣分或驳回</view>
          <view v-for="a in appealable" :key="a.type + ':' + a.targetId" class="h-card">
            <view class="h-card__head">
              <text class="h-chip h-chip--warn">{{ appealTypeText(a) }}</text>
              <text class="h-card__title">{{ a.title }}</text>
            </view>
            <text v-if="a.detail" class="ha-detail">{{ a.detail }}</text>
            <text class="h-meta"><text v-if="a.happenTime">{{ a.happenTime }} · </text><text v-if="a.lastDay">{{ a.lastDay }} 前可以申诉</text></text>
            <view class="h-acts"><button class="h-btn h-btn--main" @click="openForm(a)">申诉</button></view>
          </view>
        </template>

        <template v-else>
          <view v-if="tab === 'region' && regionError" class="h-state">{{ regionError }}</view>
          <view v-else-if="!shownRows.length" class="h-state">{{ tab === 'region' ? '本区还没有人申诉' : '还没有申诉过' }}</view>
          <view v-for="r in shownRows" :key="r.appealId" class="h-card">
            <view class="h-card__head">
              <text class="h-chip">{{ appealTypeText(r) }}</text>
              <text class="h-card__title">{{ r.targetTitle || '申诉' }}</text>
              <text class="h-chip" :class="'h-chip--' + appealTone(r.status)">{{ appealStateText(r) }}</text>
            </view>
            <text v-if="tab === 'region' && r.userName" class="h-meta">{{ r.userName }}<text v-if="r.city"> · {{ r.city }}</text></text>
            <text class="ha-reason">{{ r.reason }}</text>
            <view v-if="imgs(r).length" class="ha-imgs">
              <image v-for="(u, i) in imgs(r)" :key="i" class="ha-img" :src="u" mode="aspectFill" @click="preview(imgs(r), i)" />
            </view>
            <text class="h-meta">{{ r.createTime }} 提交<text v-if="r.status === 'pending'" class="warn"> · {{ leftOf(r) }}，到时没处理按申诉成功</text></text>
            <text v-if="r.handleNote" class="ha-note">处理说明：{{ r.handleNote }}</text>
            <view v-if="tab === 'mine' && r.status === 'pending'" class="h-acts">
              <button class="h-btn" :disabled="busy" @click="withdraw(r)">撤回</button>
            </view>
          </view>
        </template>
      </template>
    </view>

    <!-- 填申诉 -->
    <view v-if="form" class="ha-mask" @click="closeForm">
      <view class="ha-sheet" @click.stop="noop">
        <text class="ha-sheet__t">申诉：{{ form.title }}</text>
        <text class="ha-sheet__m">{{ appealTypeText(form) }}<text v-if="form.detail"> · {{ form.detail }}</text></text>
        <textarea v-model="form.reason" class="ha-input" :maxlength="APPEAL_MAX" placeholder="说清楚哪里判得不对、当时是什么情况（必填）" :show-confirm-bar="false" />
        <text class="ha-count">{{ form.reason.length }}/{{ APPEAL_MAX }}</text>
        <view class="ha-imgs">
          <view v-for="(u, i) in form.images" :key="i" class="ha-img-wrap">
            <image class="ha-img" :src="absUrl(u)" mode="aspectFill" />
            <text class="ha-img-x" @click="removeImg(i)">×</text>
          </view>
          <view v-if="form.images.length < APPEAL_IMAGES" class="ha-img ha-img--add" @click="addImages">{{ uploading ? '上传中' : '+ 截图' }}</view>
        </view>
        <text class="ha-sheet__m">最多 {{ APPEAL_IMAGES }} 张截图或照片，可以不传</text>
        <view class="h-acts">
          <button class="h-btn" :disabled="busy" @click="closeForm">取消</button>
          <button class="h-btn h-btn--main" :disabled="busy || uploading" @click="submit">提交申诉</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onHide, onUnload, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { uploadTo, chooseImages, absUrl } from '@/common/upload.js'
import { confirm } from '@/common/ui.js'
import { apiAppeal, apiAddAppeal, apiWithdrawAppeal, APPEAL_MAX, APPEAL_IMAGES, leftText, appealTone, appealStateText, appealTypeText, denyText } from './api.js'

const tab = ref('can')
const region = ref(false)
const d = ref({})
const regionRows = ref([])
const regionError = ref('')
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const busy = ref(false)
const uploading = ref(false)
const form = ref(null)
const now = ref(Date.now())
let loadedAt = Date.now()
let seq = 0
let timer = null
const targetFilter=ref(null)
const matchesTarget = a => !targetFilter.value || (a.type === targetFilter.value.type && String(a.targetId)===String(targetFilter.value.id))
let want = null // 从别的页带过来的「申诉这一条」

const noop = () => {}
const toast = (title) => uni.showToast({ title, icon: 'none' })
const rules = computed(() => d.value.rules || {})
const appealable = computed(() => (Array.isArray(d.value.appealable) ? d.value.appealable.filter(matchesTarget) : []))
const rows = computed(() => (Array.isArray(d.value.rows) ? d.value.rows.filter(matchesTarget) : []))
const shownRows = computed(() => (tab.value === 'region' ? regionRows.value : rows.value))
const pendingCount = computed(() => rows.value.filter(r => r.status === 'pending').length)
const regionPending = computed(() => regionRows.value.filter(r => r.status === 'pending').length)
const rulesText = computed(() => {
  const days = Number(rules.value.windowDays) || 7
  const hours = Number(rules.value.hours) || 48
  return `被扣分、店家关系分偏低、活动或特殊场地被驳回，${days} 天内可以申诉，同时抄送大区经理和总部。` +
    `超过 ${hours} 小时没人处理按申诉成功：扣的分撤销、分数恢复；被驳回的活动重新排队、加急审核（不会自动上线）。`
})
const imgs = (r) => (Array.isArray(r && r.images) ? r.images : []).map(absUrl)
const preview = (urls, i) => uni.previewImage({ urls, current: urls[i] })
// leftSec 是读取那一刻的剩余秒数；页面开着时每 30 秒往下走
const leftOf = (r) => leftText(Number(r.leftSec) - Math.floor((now.value - loadedAt) / 1000))

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiAppeal()) || {}
    if (my !== seq) return
    d.value = r
    loadedAt = Date.now()
    now.value = loadedAt
    loaded.value = true
    if (region.value) {
      apiAppeal('region')
        .then((x) => { if (my === seq) { regionRows.value = (x && Array.isArray(x.rows)) ? x.rows : []; regionError.value = '' } })
        .catch((e) => { if (my === seq) regionError.value = denyText(e, '本区申诉没读出来，下拉刷新重试') })
    }
    if (want) {
      const w = want
      want = null
      const hit = appealable.value.find(a => a.type === w.type && String(a.targetId) === String(w.id))
      if (hit) openForm(hit)
      else if (rows.value.some(x => x.type === w.type && String(x.targetId) === String(w.id))) { tab.value = 'mine'; toast('这一条已经申诉过了') }
      else toast('这一条已过申诉期限或不能申诉')
    }
  } catch (e) {
    if (my === seq) error.value = denyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}

function openForm(a) {
  form.value = { type: a.type, targetId: a.targetId, title: a.title, detail: a.detail, typeLabel: a.typeLabel, reason: '', images: [] }
}
// 提交中、上传中不能关表单、不能改图：不然以为取消了其实已经交上去
function closeForm() {
  if (uploading.value || busy.value) return
  form.value = null
}
function removeImg(i) {
  if (uploading.value || busy.value || !form.value) return
  form.value.images.splice(i, 1)
}
async function addImages() {
  const f = form.value
  if (!f || uploading.value || busy.value) return
  const paths = await chooseImages(APPEAL_IMAGES - f.images.length)
  if (!paths.length) return
  uploading.value = true
  try {
    for (const p of paths) {
      if (f !== form.value || f.images.length >= APPEAL_IMAGES) break
      const up = await uploadTo('/app/upload/image', p)
      const url = up && up.data && up.data.url
      if (url) f.images.push(url)
    }
  } catch (e) {
    toast(e.message || '图片上传失败')
  } finally {
    uploading.value = false
  }
}
async function submit() {
  const f = form.value
  if (!f || busy.value || uploading.value) return
  const reason = f.reason.trim()
  if (!reason) { toast('请写申诉理由'); return }
  busy.value = true
  try {
    await apiAddAppeal({ type: f.type, targetId: f.targetId, reason, images: f.images })
    if (f === form.value) form.value = null
    toast('已提交，总部和大区经理会看到')
    tab.value = 'mine'
    load()
  } catch (e) {
    toast(e.message || '提交失败，请重试')
    if (e && e.code === 409) { form.value = null; load() }
  } finally {
    busy.value = false
  }
}
async function withdraw(r) {
  if (busy.value) return
  if (!(await confirm('撤回申诉？', '撤回后，在申诉期限内还可以重新提交。'))) return
  busy.value = true
  try {
    await apiWithdrawAppeal(r.appealId)
    await load()
    toast('已撤回')
  } catch (e) {
    toast((e && e.message) || '撤回失败')
    if (e && e.code === 409) load() // 总部刚处理完：刷新看结果
  } finally {
    busy.value = false
  }
}

onLoad((q) => {
  // 大区经理：工作台入口带 region=1；「本区收到申诉」消息带 scope=region
  region.value = !!(q && (q.region === '1' || q.scope === 'region'))
  if (q && q.tab && ['can', 'mine', 'region'].includes(q.tab)) tab.value = q.tab
  else if (q && q.scope === 'region') tab.value = 'region'
  if (q && q.type && q.id) want = targetFilter.value = { type: q.type, id: q.id }
})
onShow(() => {
  load()
  if (!timer) timer = setInterval(() => { now.value = Date.now() }, 30000)
})
const stop = () => { if (timer) { clearInterval(timer); timer = null } }
onHide(stop)
onUnload(stop)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.ha-detail { display: block; margin-top: 6px; font-size: 13px; line-height: 1.6; color: var(--k-ink2); }
.ha-reason { display: block; margin-top: 8px; font-size: 13px; line-height: 1.6; color: var(--k-ink); white-space: pre-wrap; word-break: break-all; }
.ha-note { display: block; margin-top: 6px; padding: 8px 10px; border-radius: 8px; background: var(--k-page); font-size: 12px; line-height: 1.6; color: var(--k-ink2); }
.ha-imgs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.ha-img { width: 72px; height: 72px; border-radius: 8px; background: var(--k-page); }
.ha-img--add { display: flex; align-items: center; justify-content: center; border: 1px dashed var(--k-red-line); font-size: 12px; color: var(--k-red-deep); box-sizing: border-box; }
.ha-img-wrap { position: relative; }
.ha-img-x { position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; border-radius: 10px; background: rgba(0, 0, 0, .55); color: #fff; font-size: 14px; line-height: 20px; text-align: center; }
.ha-mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 50; display: flex; align-items: flex-end; background: rgba(0, 0, 0, .4); }
.ha-sheet { width: 100%; max-height: 85vh; padding: 16px 16px calc(16px + env(safe-area-inset-bottom)); border-radius: 16px 16px 0 0; background: var(--k-paper); box-sizing: border-box; overflow-y: auto; }
.ha-sheet__t { display: block; font-size: 16px; font-weight: 700; color: var(--k-ink); }
.ha-sheet__m { display: block; margin-top: 4px; font-size: 12px; line-height: 1.6; color: var(--k-muted); }
.ha-input { width: 100%; height: 120px; margin-top: 10px; padding: 10px; border-radius: 10px; background: var(--k-page); font-size: 14px; line-height: 1.6; box-sizing: border-box; }
.ha-count { display: block; margin-top: 4px; font-size: 11px; color: var(--k-muted); text-align: right; }
</style>
