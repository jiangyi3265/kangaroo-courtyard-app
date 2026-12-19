<template>
  <!-- 12-06 主人：大区经理「可以总部随机抽查」。大区经理不打招呼去本区门店看，逐项打勾、拍照，给出合格 / 需整改 / 严重问题；
       需整改的门店负责人在期限内交整改说明和照片，大区经理复查。需要时可同时登记扣分（代签、拉黑、超时三类，红线只能提报总部），对方能申诉。
       ?mine=1 是门店负责人看「我名下店的总部随机抽查」（交整改） -->
  <view class="k-page staff-surface hn">
    <k-topbar :title="mine ? '总部随机抽查整改' : '总部随机抽查'" back />
    <view v-if="!mine" class="h-tabs">
      <view class="h-tab" :class="{ on: tab === 'go' }" @click="setTab('go')">去总部随机抽查</view>
      <view class="h-tab" :class="{ on: tab === 'list' }" @click="setTab('list')">总部随机抽查记录<text v-if="todoCount"> {{ todoCount }}</text></view>
    </view>
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="reload">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <template v-else-if="loaded">
        <!-- 大区经理：选店 -->
        <template v-if="!mine && tab === 'go'">
          <view class="hn-filter">
            <view class="hn-search">
              <k-icon name="search" :size="14" color="muted" />
              <input v-model="keyword" class="hn-search__in" confirm-type="search" placeholder="搜店名" placeholder-class="k-placeholder" @confirm="loadStores(true)" />
            </view>
            <view class="hn-cities">
              <text class="hn-cityb" :class="{ on: !city }" @click="pickCity('')">全部</text>
              <text v-for="c in cities" :key="c" class="hn-cityb" :class="{ on: city === c }" @click="pickCity(c)">{{ c }}</text>
            </view>
          </view>
          <view v-if="storeError" class="h-state"><text>{{ storeError }}</text><button @click="loadStores(true)">重新加载</button></view>
          <view v-else-if="!stores.length && !storeLoading" class="h-state">没有找到门店（只列本区已签约的店）</view>
          <view v-for="s in stores" :key="s.storeId" class="h-card">
            <view class="h-card__head">
              <text class="h-card__title">{{ s.storeName }}</text>
              <text v-if="s.careLabel" class="h-chip" :class="'h-chip--' + careTone(s.careState)">{{ s.careLabel }}</text>
            </view>
            <text class="h-meta">{{ s.city }} · 负责人：{{ s.hostName || '还没指定' }}</text>
            <text class="h-meta">{{ s.lastVisit ? '上次总部随机抽查 ' + s.lastVisit + '（' + (s.lastResultLabel || '') + '）' : '还没总部随机抽查过' }}</text>
            <view class="h-acts">
              <text v-if="s.self" class="hn-self">这是你自己负责的店，交总部随机抽查</text>
              <button v-else class="h-btn h-btn--main" @click="openForm(s)">抽查这家</button>
            </view>
          </view>
          <view v-if="storeMore" class="hn-more" @click="loadStores(false)">{{ storeLoading ? '正在读取…' : '加载更多' }}</view>
        </template>

        <!-- 总部随机抽查记录（大区经理看本区，负责人看自己名下店） -->
        <template v-else>
          <view class="hn-states">
            <text v-for="f in FILTERS" :key="f.v" class="hn-cityb" :class="{ on: status === f.v }" @click="pickStatus(f.v)">{{ f.t }}</text>
          </view>
          <view v-if="!rows.length" class="h-state">{{ mine ? '你名下的店还没有被总部随机抽查过' : '还没有总部随机抽查记录' }}</view>
          <view v-for="r in rows" :key="r.inspId" :id="'hf-' + r.inspId" class="h-card" :class="{ 'hn-hl': String(r.inspId) === String(focusId) }">
            <view class="h-card__head">
              <text class="h-card__title">{{ r.storeName }}</text>
              <text class="h-chip" :class="'h-chip--' + inspectResultTone(r.result)">{{ inspectResultText(r) }}</text>
            </view>
            <text class="h-meta">{{ r.city }} · {{ r.visitDate }} 总部随机抽查<text v-if="!mine && r.hostName"> · 负责人 {{ r.hostName }}</text><text v-if="mine && r.rmName"> · {{ r.rmName }}</text></text>
            <view class="hn-st">
              <text class="h-chip" :class="'h-chip--' + inspectStateTone(r.status)">{{ inspectStateText(r) }}</text>
              <text v-if="r.fixDeadline && (r.status === 'fixing' || r.status === 'submitted')" class="hn-due" :class="{ bad: r.overdue }">整改期限 {{ r.fixDeadline }}<text v-if="r.overdue">（已超期）</text></text>
            </view>
            <view v-if="badItems(r).length" class="hn-bad">
              <text class="hn-bad__k">不合格的项</text>
              <text v-for="it in badItems(r)" :key="it.key" class="hn-bad__i">· {{ it.label || labelOf(it.key) }}<text v-if="it.note">：{{ it.note }}</text></text>
            </view>
            <text v-if="r.finding" class="hn-text">{{ r.finding }}</text>
            <view v-if="arr(r.photos).length" class="hn-imgs">
              <image v-for="(u, i) in arr(r.photos)" :key="i" class="hn-img" :src="absUrl(u)" mode="aspectFill" @click="preview(r.photos, i)" />
            </view>
            <view v-if="r.fixNote || arr(r.fixPhotos).length" class="hn-note">
              <text class="hn-note__k">整改说明<text v-if="r.fixTime">（{{ r.fixTime }}）</text></text>
              <text>{{ r.fixNote }}</text>
              <view v-if="arr(r.fixPhotos).length" class="hn-imgs">
                <image v-for="(u, i) in arr(r.fixPhotos)" :key="i" class="hn-img" :src="absUrl(u)" mode="aspectFill" @click="preview(r.fixPhotos, i)" />
              </view>
            </view>
            <view v-if="r.recheckNote" class="hn-note"><text class="hn-note__k">复查<text v-if="r.recheckTime">（{{ r.recheckTime }}）</text></text><text>{{ r.recheckNote }}</text></view>
            <text v-if="r.vio" class="hn-vio">同时登记扣分：{{ r.vio.kindLabel || kindLabel(r.vio.kind) }}<text v-if="r.vio.status === 'revoked'">（已撤销）</text><text v-else-if="mine">，觉得不对可以去申诉</text></text>
            <text v-if="r.redlineReport" class="hn-vio">已提报总部：疑似红线<text v-if="r.hqNote">；总部：{{ r.hqNote }}</text></text>
            <view v-if="r.canFix || r.canRecheck || (mine && r.vio && r.vio.status !== 'revoked')" class="h-acts">
              <button v-if="mine && r.vio && r.vio.status !== 'revoked'" class="h-btn" @click="goAppeal(r)">申诉扣分</button>
              <button v-if="r.canFix" class="h-btn h-btn--main" @click="openFix(r)">交整改</button>
              <button v-if="r.canRecheck" class="h-btn h-btn--main" @click="openRecheck(r)">复查</button>
            </view>
          </view>
        </template>
      </template>
    </view>

    <!-- 总部随机抽查表 -->
    <view v-if="form" class="hn-mask" @click="closeSheet">
      <view class="hn-sheet" @click.stop="noop">
        <text class="hn-sheet__t">总部随机抽查：{{ form.storeName }}</text>
        <text class="hn-sheet__m">{{ form.city }} · 负责人：{{ form.hostName || '还没指定' }}</text>
        <view class="hn-line" @click="pickDate">
          <text class="hn-line__k">总部随机抽查日期</text><text class="hn-line__v">{{ form.visitDate }}</text><k-icon name="chevron-right" :size="12" color="muted" />
        </view>
        <text class="hn-k">逐项检查</text>
        <view v-for="it in form.items" :key="it.key" class="hn-item">
          <text class="hn-item__t">{{ it.label }}</text>
          <view class="hn-item__ops">
            <text class="hn-op" :class="{ on: it.ok === true }" @click="setOk(it, true)">合格</text>
            <text class="hn-op hn-op--bad" :class="{ on: it.ok === false }" @click="setOk(it, false)">不合格</text>
          </view>
          <input v-if="it.ok === false" v-model="it.note" class="hn-in" :maxlength="100" placeholder="哪里不合格（选填）" placeholder-class="k-placeholder" />
        </view>
        <text class="hn-k">现场照片（至少 1 张，最多 {{ INSPECT_PHOTOS }} 张）</text>
        <view class="hn-imgs">
          <view v-for="(u, i) in form.photos" :key="i" class="hn-img-wrap">
            <image class="hn-img" :src="absUrl(u)" mode="aspectFill" />
            <text class="hn-img-x" @click="removeImg(form.photos, i)">×</text>
          </view>
          <view v-if="form.photos.length < INSPECT_PHOTOS" class="hn-img hn-img--add" @click="addImages(form.photos, INSPECT_PHOTOS)">{{ uploading ? '上传中' : '+ 照片' }}</view>
        </view>
        <text class="hn-k">结论</text>
        <view class="hn-ops">
          <text v-for="o in RESULTS" :key="o.v" class="hn-op" :class="{ on: form.result === o.v, off: o.v === 'pass' && anyBad }" @click="setResult(o.v)">{{ o.t }}</text>
        </view>
        <text v-if="form.result && form.result !== 'pass'" class="hn-sheet__m">门店负责人要在 {{ fixDays }} 天内（{{ addDays(form.visitDate, fixDays) }} 前）交整改</text>
        <textarea v-model="form.finding" class="hn-area" :maxlength="FINDING_MAX" :placeholder="form.result === 'pass' ? '补充说明（选填）' : '写清楚问题和要怎么整改（必填）'" :show-confirm-bar="false" />
        <template v-if="form.result && form.result !== 'pass'">
          <view v-if="form.hostUserId" class="hn-line" @click="form.vio = !form.vio">
            <text class="hn-check" :class="{ on: form.vio }">{{ form.vio ? '✓' : '' }}</text><text class="hn-line__k hn-line__k--w">同时给负责人登记扣分</text>
          </view>
          <template v-if="form.vio">
            <view class="hn-ops">
              <text v-for="k in kinds" :key="k.kind" class="hn-op" :class="{ on: form.vioKind === k.kind }" @click="form.vioKind = k.kind">{{ k.label }} 扣{{ k.points }}分</text>
            </view>
            <input v-model="form.vioNote" class="hn-in" :maxlength="200" placeholder="扣分理由（必填，对方会看到）" placeholder-class="k-placeholder" />
          </template>
          <view v-if="form.result === 'serious'" class="hn-line" @click="form.redline = !form.redline">
            <text class="hn-check" :class="{ on: form.redline }">{{ form.redline ? '✓' : '' }}</text><text class="hn-line__k hn-line__k--w">疑似飞单、私收、造假或安全红线，提报总部</text>
          </view>
        </template>
        <view class="h-acts">
          <button class="h-btn" :disabled="busy" @click="closeSheet">取消</button>
          <button class="h-btn h-btn--main" :disabled="busy || uploading" @click="submitForm">提交抽查</button>
        </view>
      </view>
    </view>

    <!-- 交整改 / 复查 -->
    <view v-if="act" class="hn-mask" @click="closeSheet">
      <view class="hn-sheet" @click.stop="noop">
        <text class="hn-sheet__t">{{ act.kind === 'fix' ? '交整改' : '复查' }}：{{ act.row.storeName }}</text>
        <text class="hn-sheet__m">{{ act.row.finding }}</text>
        <template v-if="act.kind === 'recheck'">
          <view class="hn-ops">
            <text class="hn-op" :class="{ on: act.pass === true }" @click="act.pass = true">整改通过</text>
            <text class="hn-op hn-op--bad" :class="{ on: act.pass === false }" @click="act.pass = false">整改不合格</text>
          </view>
        </template>
        <textarea v-model="act.note" class="hn-area" :maxlength="FINDING_MAX" :placeholder="act.kind === 'fix' ? '改了什么、怎么改的（必填）' : '复查情况（必填）'" :show-confirm-bar="false" />
        <template v-if="act.kind === 'fix'">
          <text class="hn-k">整改后的照片（至少 1 张）</text>
          <view class="hn-imgs">
            <view v-for="(u, i) in act.photos" :key="i" class="hn-img-wrap">
              <image class="hn-img" :src="absUrl(u)" mode="aspectFill" />
              <text class="hn-img-x" @click="removeImg(act.photos, i)">×</text>
            </view>
            <view v-if="act.photos.length < INSPECT_PHOTOS" class="hn-img hn-img--add" @click="addImages(act.photos, INSPECT_PHOTOS)">{{ uploading ? '上传中' : '+ 照片' }}</view>
          </view>
        </template>
        <template v-if="act.kind === 'recheck' && act.pass === false && !act.row.vio && act.row.hostName">
          <view class="hn-line" @click="act.vio = !act.vio">
            <text class="hn-check" :class="{ on: act.vio }">{{ act.vio ? '✓' : '' }}</text><text class="hn-line__k hn-line__k--w">同时给负责人登记扣分</text>
          </view>
          <template v-if="act.vio">
            <view class="hn-ops">
              <text v-for="k in kinds" :key="k.kind" class="hn-op" :class="{ on: act.vioKind === k.kind }" @click="act.vioKind = k.kind">{{ k.label }} 扣{{ k.points }}分</text>
            </view>
            <input v-model="act.vioNote" class="hn-in" :maxlength="200" placeholder="扣分理由（必填，对方会看到）" placeholder-class="k-placeholder" />
          </template>
        </template>
        <view class="h-acts">
          <button class="h-btn" :disabled="busy" @click="closeSheet">取消</button>
          <button class="h-btn h-btn--main" :disabled="busy || uploading" @click="submitAct">提交</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { uploadTo, chooseImages, absUrl } from '@/common/upload.js'
import { confirm, askYmd } from '@/common/ui.js'
import { apiRegion, apiRegionStores, apiInspect, apiAddInspect, apiInspectFix, apiInspectRecheck, INSPECT_ITEMS, RM_KINDS, INSPECT_PHOTOS, FINDING_MAX,
  inspectResultText, inspectResultTone, inspectStateText, inspectStateTone, rmDenyText, denyText, todayYmd, addDays, scrollToCard, arr } from './api.js'

const RESULTS = [{ v: 'pass', t: '合格' }, { v: 'fix', t: '需整改' }, { v: 'serious', t: '严重问题' }]
const FILTERS = [{ v: '', t: '全部' }, { v: 'fixing', t: '待整改' }, { v: 'submitted', t: '待复查' }, { v: 'fixed', t: '整改通过' }, { v: 'failed', t: '不合格' }, { v: 'closed', t: '合格' }]
const mine = ref(false)
const tab = ref('go')
const status = ref('')
const focusId = ref('')
const d = ref({})
const cities = ref([])
const city = ref('')
const keyword = ref('')
const stores = ref([])
const storePage = ref(1)
const storeMore = ref(false)
const storeLoading = ref(false)
const storeError = ref('')
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const busy = ref(false)
const uploading = ref(false)
const form = ref(null)
const act = ref(null)
let seq = 0
let storeSeq = 0

const noop = () => {}
const toast = (title) => uni.showToast({ title, icon: 'none' })
const rows = computed(() => arr(d.value.rows))
const items = computed(() => (arr(d.value.items).length ? d.value.items : INSPECT_ITEMS))
const kinds = computed(() => (arr(d.value.kinds).length ? d.value.kinds : RM_KINDS))
const fixDays = computed(() => Number(d.value.fixDays) || 7)
const todoCount = computed(() => rows.value.filter(r => r.status === 'submitted').length)
const anyBad = computed(() => !!(form.value && form.value.items.some(it => it.ok === false)))
const labelOf = (key) => (items.value.find(x => x.key === key) || {}).label || key
const kindLabel = (k) => (kinds.value.find(x => x.kind === k) || {}).label || '扣分'
const badItems = (r) => arr(r.items).filter(it => it && it.ok === false)
const careTone = (s) => (s === 'active' || s === 'signed' ? 'good' : s === 'warning' ? 'warn' : s === 'lost' || s === 'silent' ? 'bad' : 'none')
const preview = (list, i) => { const urls = arr(list).map(absUrl); uni.previewImage({ urls, current: urls[i] }) }
const goAppeal = (r) => uni.navigateTo({ url: '/pages/host/appeal?type=violation&id=' + r.vio.vioId })

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiInspect(mine.value ? 'mine' : 'region', status.value)) || {}
    if (my !== seq) return
    d.value = r
    loaded.value = true
    focusOnce()
  } catch (e) {
    if (my === seq) error.value = mine.value ? denyText(e, '读取失败，请重试') : rmDenyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
// 从消息点进来：列表读出来后滚到那一条；找不到（被筛掉或已删）就说一声。只做一次
let focused = false
function focusOnce() {
  if (!focusId.value || focused || (!mine.value && tab.value !== 'list')) return
  focused = true
  if (rows.value.some(r => String(r.inspId) === String(focusId.value))) nextTick(() => scrollToCard(focusId.value))
  else toast('没找到这条总部随机抽查记录，可能已经处理过了')
}
async function loadCities() {
  try {
    const r = (await apiRegion()) || {}
    cities.value = arr(r.cities)
  } catch (e) { /* 城市按钮读不到就只有「全部」 */ }
}
async function loadStores(reset) {
  if (storeLoading.value && !reset) return
  const my = ++storeSeq
  const page = reset ? 1 : storePage.value + 1
  storeLoading.value = true
  storeError.value = ''
  try {
    await ensureSession()
    const r = (await apiRegionStores({ city: city.value, keyword: keyword.value.trim(), pageNum: page })) || {}
    if (my !== storeSeq) return
    const list = arr(r.rows)
    stores.value = reset ? list : stores.value.concat(list)
    storePage.value = page
    storeMore.value = stores.value.length < (Number(r.total) || 0) && list.length > 0
  } catch (e) {
    if (my === storeSeq) storeError.value = rmDenyText(e, '门店没读出来，请重试')
  } finally {
    if (my === storeSeq) storeLoading.value = false
  }
}
function reload() {
  load()
  if (!mine.value && tab.value === 'go') loadStores(true)
}
function setTab(t) {
  tab.value = t
  if (t === 'go' && !stores.value.length) loadStores(true)
}
function pickCity(c) { city.value = c; loadStores(true) }
function pickStatus(v) { status.value = v; load() }

function openForm(s) {
  form.value = {
    storeId: s.storeId, storeName: s.storeName, city: s.city, hostName: s.hostName, hostUserId: s.hostUserId,
    visitDate: todayYmd(), items: items.value.map(x => ({ key: x.key, label: x.label, ok: null, note: '' })),
    photos: [], result: '', finding: '', vio: false, vioKind: '', vioNote: '', redline: false
  }
}
function setOk(it, ok) {
  it.ok = ok
  if (!ok && form.value && form.value.result === 'pass') form.value.result = ''
  if (ok) it.note = ''
}
function setResult(v) {
  const f = form.value
  if (!f) return
  if (v === 'pass' && anyBad.value) { toast('有不合格的项，不能选合格'); return }
  f.result = v
  if (v === 'pass') { f.vio = false; f.redline = false }
  if (v !== 'serious') f.redline = false
}
async function pickDate() {
  const f = form.value
  if (!f) return
  const t = todayYmd()
  const v = await askYmd('总部随机抽查日期', { value: f.visitDate, min: addDays(t, -7), max: t })
  if (v && f === form.value) f.visitDate = v
}
// 提交中、上传中不能关：不然以为取消了其实已经交上去
function closeSheet() {
  if (uploading.value || busy.value) return
  form.value = null
  act.value = null
}
function removeImg(list, i) {
  if (uploading.value || busy.value) return
  list.splice(i, 1)
}
async function addImages(list, max) {
  if (uploading.value || busy.value) return
  const owner = form.value || act.value
  const paths = await chooseImages(max - list.length)
  if (!paths.length) return
  uploading.value = true
  try {
    for (const p of paths) {
      if (owner !== (form.value || act.value) || list.length >= max) break
      const up = await uploadTo('/app/upload/image', p)
      const url = up && up.data && up.data.url
      if (url) list.push(url)
    }
  } catch (e) {
    toast((e && e.message) || '照片上传失败')
  } finally {
    uploading.value = false
  }
}
async function submitForm() {
  const f = form.value
  if (!f || busy.value || uploading.value) return
  if (f.items.some(it => it.ok !== true && it.ok !== false)) { toast('每一项都要选合格或不合格'); return }
  if (!f.photos.length) { toast('至少传 1 张现场照片'); return }
  if (!f.result) { toast('选一下结论'); return }
  const finding = f.finding.trim()
  if (f.result !== 'pass' && !finding) { toast('写清楚问题和要怎么整改'); return }
  if (f.vio && !f.vioKind) { toast('选一下扣分的类型'); return }
  if (f.vio && !f.vioNote.trim()) { toast('写一下扣分理由'); return }
  // 先占住：确认框弹着时再点一次不会交两份（新建总部随机抽查后端没有防重，重复会多扣一次分）
  busy.value = true
  try {
    if (f.vio && (!(await confirm('同时登记扣分？', '扣分会马上计入负责人的服务分，对方可以在 48 小时申诉通道里申诉。')) || f !== form.value)) return
    await apiAddInspect({
      storeId: f.storeId, visitDate: f.visitDate, photos: f.photos, result: f.result, finding,
      items: f.items.map(it => ({ key: it.key, ok: it.ok, note: it.ok === false ? it.note.trim() : '' })),
      vioKind: f.vio ? f.vioKind : '', vioNote: f.vio ? f.vioNote.trim() : '', redline: !!f.redline
    })
    if (f === form.value) form.value = null
    toast(f.result === 'pass' ? '已记录，总部随机抽查合格' : '已提交，已通知负责人整改')
    tab.value = 'list'
    status.value = ''
    load()
    loadStores(true)
  } catch (e) {
    toast((e && e.message) || '提交失败，请重试')
  } finally {
    busy.value = false
  }
}
function openFix(r) { act.value = { kind: 'fix', row: r, note: '', photos: [] } }
function openRecheck(r) { act.value = { kind: 'recheck', row: r, pass: null, note: '', vio: false, vioKind: '', vioNote: '' } }
async function submitAct() {
  const a = act.value
  if (!a || busy.value || uploading.value) return
  const note = a.note.trim()
  if (a.kind === 'recheck' && a.pass !== true && a.pass !== false) { toast('选一下整改通过还是不合格'); return }
  if (!note) { toast(a.kind === 'fix' ? '写一下改了什么' : '写一下复查情况'); return }
  if (a.kind === 'fix' && !a.photos.length) { toast('至少传 1 张整改后的照片'); return }
  const vio = a.kind === 'recheck' && a.pass === false && a.vio
  if (vio && !a.vioKind) { toast('选一下扣分的类型'); return }
  if (vio && !a.vioNote.trim()) { toast('写一下扣分理由'); return }
  busy.value = true
  try {
    if (a.kind === 'fix') await apiInspectFix(a.row.inspId, { note, photos: a.photos })
    else await apiInspectRecheck(a.row.inspId, { pass: a.pass, note, vioKind: vio ? a.vioKind : '', vioNote: vio ? a.vioNote.trim() : '' })
    if (a === act.value) act.value = null
    toast(a.kind === 'fix' ? '已提交，等大区经理复查' : '复查结果已通知负责人')
    load()
  } catch (e) {
    toast((e && e.message) || '提交失败，请重试')
    if (e && e.code === 409) { act.value = null; load() }
  } finally {
    busy.value = false
  }
}

onLoad((q) => {
  mine.value = !!(q && q.mine === '1')
  if (q && (q.tab === 'list' || q.tab === 'go')) tab.value = q.tab
  if (q && q.id) { focusId.value = q.id; if (!mine.value) tab.value = 'list' }
  if (!mine.value) { loadCities(); loadStores(true) }
})
onShow(load)
onPullDownRefresh(async () => {
  await Promise.all([load(), !mine.value && tab.value === 'go' ? loadStores(true) : null])
  uni.stopPullDownRefresh()
})
</script>

<style scoped lang="scss">
@import './host.scss';
.hn-filter { margin-bottom: 8px; }
.hn-search { display: flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px; border-radius: 18px; background: var(--k-paper); }
.hn-search__in { flex: 1; height: 36px; font-size: 14px; }
.hn-cities, .hn-states { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; margin-bottom: 8px; }
.hn-cityb { height: 26px; padding: 0 10px; border-radius: 13px; background: var(--k-paper); font-size: 12px; line-height: 26px; color: var(--k-ink2); }
.hn-cityb.on { background: var(--k-ink); color: #fff; }
.hn-self { flex: 1; font-size: 12px; line-height: 32px; color: var(--k-muted); text-align: right; }
.hn-more { padding: 12px; font-size: 13px; color: var(--k-red-deep); text-align: center; }
.hn-hl { box-shadow: inset 0 0 0 1px var(--k-red-line); }
.hn-st { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 6px; }
.hn-due { font-size: 12px; color: var(--k-ochre-deep); }
.hn-bad { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-alert-soft); }
.hn-bad__k { display: block; font-size: 12px; font-weight: 600; color: var(--k-alert); }
.hn-bad__i { display: block; margin-top: 2px; font-size: 12px; line-height: 1.6; color: var(--k-ink2); }
.hn-text { display: block; margin-top: 8px; font-size: 13px; line-height: 1.6; color: var(--k-ink); white-space: pre-wrap; word-break: break-all; }
.hn-note { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-page); font-size: 12px; line-height: 1.6; color: var(--k-ink2); }
.hn-note__k { display: block; font-weight: 600; color: var(--k-ink); }
.hn-vio { display: block; margin-top: 6px; font-size: 12px; line-height: 1.6; color: var(--k-alert); }
.hn-imgs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.hn-img { width: 72px; height: 72px; border-radius: 8px; background: var(--k-page); }
.hn-img--add { display: flex; align-items: center; justify-content: center; border: 1px dashed var(--k-red-line); font-size: 12px; color: var(--k-red-deep); box-sizing: border-box; }
.hn-img-wrap { position: relative; }
.hn-img-x { position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; border-radius: 10px; background: rgba(0, 0, 0, .55); color: #fff; font-size: 14px; line-height: 20px; text-align: center; }
.hn-mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 50; display: flex; align-items: flex-end; background: rgba(0, 0, 0, .4); }
.hn-sheet { width: 100%; max-height: 88vh; padding: 16px 16px calc(16px + env(safe-area-inset-bottom)); border-radius: 16px 16px 0 0; background: var(--k-paper); box-sizing: border-box; overflow-y: auto; }
.hn-sheet__t { display: block; font-size: 16px; font-weight: 700; color: var(--k-ink); }
.hn-sheet__m { display: block; margin-top: 4px; font-size: 12px; line-height: 1.6; color: var(--k-muted); }
.hn-k { display: block; margin-top: 14px; font-size: 13px; font-weight: 600; color: var(--k-ink); }
.hn-line { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: var(--k-page); }
.hn-line__k { flex-shrink: 0; font-size: 13px; color: var(--k-ink2); }
.hn-line__k--w { flex: 1; flex-shrink: 1; line-height: 1.5; }
.hn-line__v { flex: 1; font-size: 14px; color: var(--k-ink); text-align: right; }
.hn-item { margin-top: 8px; padding: 10px 12px; border-radius: 10px; background: var(--k-page); }
.hn-item__t { display: block; font-size: 13px; line-height: 1.5; color: var(--k-ink); }
.hn-item__ops, .hn-ops { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.hn-op { height: 30px; padding: 0 12px; border-radius: 15px; background: var(--k-paper); font-size: 13px; line-height: 30px; color: var(--k-ink2); box-shadow: inset 0 0 0 1px var(--k-line, #E6DED3); }
.hn-ops .hn-op { background: var(--k-page); }
.hn-op.on { background: var(--k-green-soft); color: var(--k-green); box-shadow: inset 0 0 0 1px var(--k-green); font-weight: 600; }
.hn-op--bad.on { background: var(--k-alert-soft); color: var(--k-alert); box-shadow: inset 0 0 0 1px var(--k-alert); }
.hn-ops .hn-op.on { background: var(--k-red-soft, #F6EBDD); color: var(--k-red-deep); box-shadow: inset 0 0 0 1px var(--k-red-line); }
.hn-ops .hn-op--bad.on { background: var(--k-alert-soft); color: var(--k-alert); box-shadow: inset 0 0 0 1px var(--k-alert); }
.hn-op.off { opacity: .4; }
.hn-in { height: 36px; margin-top: 8px; padding: 0 10px; border-radius: 8px; background: var(--k-paper); font-size: 13px; }
.hn-ops + .hn-in, .hn-line + .hn-in { background: var(--k-page); }
.hn-area { width: 100%; height: 100px; margin-top: 10px; padding: 10px; border-radius: 10px; background: var(--k-page); font-size: 14px; line-height: 1.6; box-sizing: border-box; }
.hn-check { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 18px; height: 18px; border-radius: 4px; box-shadow: inset 0 0 0 1px var(--k-red-line); font-size: 12px; color: #fff; }
.hn-check.on { background: var(--k-red); box-shadow: none; }
</style>
