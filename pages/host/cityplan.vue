<template>
  <!-- 12-06 主人：大区经理「可以提开城方案」。想去新城市开荒，写好方案（哪座城、哪天开、三个月目标、首批十家店、城市负责人人选、人手、预算、风险）交总部审批；
       总部通过 / 退回修改 / 驳回。通过时总部可以把这座城加进你的管辖城市。面签、开城红包在线下办 -->
  <view class="k-page staff-surface hc">
    <k-topbar title="开城方案" back />
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <template v-else-if="loaded">
        <view class="hc-new" hover-class="k-press" @click="openForm(null)"><k-icon name="building-2" :size="18" color="red" /><text>写一份开城方案</text></view>
        <view v-if="!rows.length" class="h-state">还没有提过开城方案</view>
        <view v-for="r in rows" :key="r.planId" class="h-card">
          <view class="h-card__head">
            <text class="h-card__title">{{ r.city }}</text>
            <text class="h-chip" :class="'h-chip--' + cityPlanTone(r.status)">{{ cityPlanStateText(r) }}</text>
          </view>
          <text class="h-meta">计划 {{ r.openDate }} 开城 · 3 个月目标：{{ r.targetStores || 0 }} 家店、{{ r.targetActivities || 0 }} 场活动、{{ r.targetPeople || 0 }} 个换工</text>
          <view class="hc-rows" v-if="openId === r.planId">
            <view v-for="f in DETAIL" :key="f.k" class="h-row" v-show="r[f.k] !== '' && r[f.k] != null">
              <text class="h-row__k">{{ f.t }}</text><text class="h-row__v">{{ f.k === 'budgetYuan' ? r[f.k] + ' 元' : r[f.k] }}</text>
            </view>
            <view v-if="arr(r.images).length" class="hc-imgs">
              <image v-for="(u, i) in arr(r.images)" :key="i" class="hc-img" :src="absUrl(u)" mode="aspectFill" @click="preview(r.images, i)" />
            </view>
          </view>
          <text class="hc-more" @click="openId = openId === r.planId ? 0 : r.planId">{{ openId === r.planId ? '收起' : '看方案全文' }}</text>
          <view v-if="r.reviewNote || r.status === 'approved'" class="hc-note" :class="{ 'hc-note--bad': r.status === 'revise' || r.status === 'rejected' }">
            <text class="hc-note__k">总部意见<text v-if="r.reviewTime">（{{ r.reviewTime }}）</text></text><text v-if="r.reviewNote">{{ r.reviewNote }}</text>
            <text v-if="r.status === 'approved'" class="hc-sub">{{ r.addRegion ? '已加进你的管辖城市' : '没有加进管辖城市' }}{{ r.enableCity ? '，城市已启用' : '' }}</text>
          </view>
          <view v-if="r.canEdit || r.canWithdraw" class="h-acts">
            <button v-if="r.canWithdraw" class="h-btn" :disabled="busy" @click="withdraw(r)">撤回</button>
            <button v-if="r.canEdit" class="h-btn h-btn--main" :disabled="busy" @click="openForm(r)">修改重交</button>
          </view>
        </view>
        <text class="h-foot">方案通过后，到总部面签、开城红包在线下办理</text>
      </template>
    </view>

    <view v-if="form" class="hc-mask" @click="closeForm">
      <view class="hc-sheet" @click.stop="noop">
        <text class="hc-sheet__t">{{ form.planId ? '修改开城方案' : '开城方案' }}</text>
        <view class="hc-line" @click="pickCity">
          <text class="hc-line__k">开哪座城</text><text class="hc-line__v">{{ form.city || '选城市' }}</text><k-icon name="chevron-right" :size="12" color="muted" />
        </view>
        <view class="hc-line" @click="pickDate">
          <text class="hc-line__k">计划开城日期</text><text class="hc-line__v">{{ form.openDate || '选日期' }}</text><k-icon name="chevron-right" :size="12" color="muted" />
        </view>
        <text class="hc-k">三个月目标</text>
        <view class="hc-nums">
          <view class="hc-num"><input v-model="form.targetStores" class="hc-num__in" type="number" :maxlength="4" placeholder="0" /><text class="hc-num__k">签店（家）</text></view>
          <view class="hc-num"><input v-model="form.targetActivities" class="hc-num__in" type="number" :maxlength="4" placeholder="0" /><text class="hc-num__k">活动（场）</text></view>
          <view class="hc-num"><input v-model="form.targetPeople" class="hc-num__in" type="number" :maxlength="5" placeholder="0" /><text class="hc-num__k">换工（人）</text></view>
        </view>
        <text class="hc-k">首批先跑哪十家店</text>
        <textarea v-model="form.firstStores" class="hc-area hc-area--s" :maxlength="500" placeholder="店名或类型，一行一家" :show-confirm-bar="false" />
        <text class="hc-k">城市鼠人选</text>
        <input v-model="form.leadCandidate" class="hc-in" :maxlength="100" placeholder="谁来负责这座城，选填" placeholder-class="k-placeholder" />
        <text class="hc-k">人手安排</text>
        <input v-model="form.team" class="hc-in" :maxlength="300" placeholder="谁帮你看着老城、新城谁去跑，选填" placeholder-class="k-placeholder" />
        <view class="hc-line">
          <text class="hc-line__k">预算（元）</text>
          <input v-model="form.budgetYuan" class="hc-line__in" type="digit" :maxlength="9" placeholder="选填" placeholder-class="k-placeholder" />
        </view>
        <text class="hc-k">风险和应对</text>
        <textarea v-model="form.risk" class="hc-area hc-area--s" :maxlength="500" placeholder="选填" :show-confirm-bar="false" />
        <text class="hc-k">方案正文（必填，至少 20 字）</text>
        <textarea v-model="form.plan" class="hc-area" :maxlength="1000" placeholder="为什么开这座城、怎么开、节奏怎么排" :show-confirm-bar="false" />
        <text class="hc-count">{{ form.plan.length }}/1000</text>
        <text class="hc-k">附件图片（选填，最多 {{ CITYPLAN_IMAGES }} 张）</text>
        <view class="hc-imgs">
          <view v-for="(u, i) in form.images" :key="i" class="hc-img-wrap">
            <image class="hc-img" :src="absUrl(u)" mode="aspectFill" />
            <text class="hc-img-x" @click="removeImg(i)">×</text>
          </view>
          <view v-if="form.images.length < CITYPLAN_IMAGES" class="hc-img hc-img--add" @click="addImages">{{ uploading ? '上传中' : '+ 图片' }}</view>
        </view>
        <view class="h-acts">
          <button class="h-btn" :disabled="busy" @click="closeForm">取消</button>
          <button class="h-btn h-btn--main" :disabled="busy || uploading" @click="submit">提交审批</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { uploadTo, chooseImages, absUrl } from '@/common/upload.js'
import { confirm, prompt, pickPaged, askYmd } from '@/common/ui.js'
import { apiCityPlan, apiSaveCityPlan, apiWithdrawCityPlan, cityPlanStateText, cityPlanTone, CITYPLAN_IMAGES, rmDenyText, todayYmd, arr } from './api.js'

const DETAIL = [
  { k: 'firstStores', t: '首批十家店' }, { k: 'leadCandidate', t: '城市鼠' }, { k: 'team', t: '人手安排' },
  { k: 'budgetYuan', t: '预算' }, { k: 'risk', t: '风险和应对' }, { k: 'plan', t: '方案正文' }
]
const d = ref({})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const busy = ref(false)
const uploading = ref(false)
const form = ref(null)
const openId = ref(0)
let seq = 0

const noop = () => {}
const toast = (title) => uni.showToast({ title, icon: 'none' })
const rows = computed(() => arr(d.value.rows))
const cities = computed(() => arr(d.value.cities))
const preview = (list, i) => { const urls = arr(list).map(absUrl); uni.previewImage({ urls, current: urls[i] }) }
const numStr = (v) => (v == null || v === 0 || v === '0' ? '' : String(v))

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiCityPlan()) || {}
    if (my !== seq) return
    d.value = r
    loaded.value = true
  } catch (e) {
    if (my === seq) error.value = rmDenyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}

function openForm(r) {
  form.value = r ? {
    planId: r.planId, city: r.city, openDate: r.openDate || '', targetStores: numStr(r.targetStores), targetActivities: numStr(r.targetActivities), targetPeople: numStr(r.targetPeople),
    firstStores: r.firstStores || '', leadCandidate: r.leadCandidate || '', team: r.team || '', budgetYuan: numStr(r.budgetYuan), risk: r.risk || '', plan: r.plan || '', images: arr(r.images).slice()
  } : { planId: null, city: '', openDate: '', targetStores: '', targetActivities: '', targetPeople: '', firstStores: '', leadCandidate: '', team: '', budgetYuan: '', risk: '', plan: '', images: [] }
}
async function pickCity() {
  const f = form.value
  if (!f) return
  const list = cities.value
  let city = null
  if (list.length) {
    const i = await pickPaged(list.concat(['列表里没有，手动填']), '开哪座城')
    if (i < 0) return
    city = i < list.length ? list[i] : await prompt('开哪座城', { value: f.city, placeholder: '城市名，比如：泉州' })
  } else {
    city = await prompt('开哪座城', { value: f.city, placeholder: '城市名，比如：泉州' })
  }
  if (city && f === form.value) f.city = city.slice(0, 32)
}
async function pickDate() {
  const f = form.value
  if (!f) return
  const v = await askYmd('计划开城日期', { value: f.openDate || todayYmd(), min: todayYmd() })
  if (v && f === form.value) f.openDate = v
}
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
  const paths = await chooseImages(CITYPLAN_IMAGES - f.images.length)
  if (!paths.length) return
  uploading.value = true
  try {
    for (const p of paths) {
      if (f !== form.value || f.images.length >= CITYPLAN_IMAGES) break
      const up = await uploadTo('/app/upload/image', p)
      const url = up && up.data && up.data.url
      if (url) f.images.push(url)
    }
  } catch (e) {
    toast((e && e.message) || '图片上传失败')
  } finally {
    uploading.value = false
  }
}
const intOf = (v) => { const s = String(v == null ? '' : v).trim(); return s ? (/^\d{1,6}$/.test(s) ? Number(s) : NaN) : 0 }
async function submit() {
  const f = form.value
  if (!f || busy.value || uploading.value) return
  if (!f.city) { toast('选一下开哪座城'); return }
  if (!f.openDate) { toast('选一下计划开城日期'); return }
  if (f.openDate < todayYmd()) { toast('计划开城日期已经过了，请重新选'); return }
  const nums = [intOf(f.targetStores), intOf(f.targetActivities), intOf(f.targetPeople)]
  if (nums.some(n => Number.isNaN(n))) { toast('三个月目标填整数'); return }
  const b = String(f.budgetYuan || '').trim()
  if (b && !/^\d{1,7}(\.\d{1,2})?$/.test(b)) { toast('预算填数字，最多两位小数'); return }
  const plan = f.plan.trim()
  if (plan.length < 20) { toast('方案正文至少写 20 字'); return }
  // 先占住：确认框弹着时再点一次不会再弹一个、交两份
  busy.value = true
  try {
    if (!(await confirm('交总部审批？', '总部审批后会发消息告诉你结果。')) || f !== form.value) return
    await apiSaveCityPlan({
      planId: f.planId || undefined, city: f.city, openDate: f.openDate,
      targetStores: nums[0], targetActivities: nums[1], targetPeople: nums[2],
      firstStores: f.firstStores.trim(), leadCandidate: f.leadCandidate.trim(), team: f.team.trim(),
      budgetYuan: b ? Number(b) : 0, risk: f.risk.trim(), plan, images: f.images
    })
    if (f === form.value) form.value = null
    toast('已交总部审批')
    load()
  } catch (e) {
    toast((e && e.message) || '提交失败，请重试')
    if (e && e.code === 409) load()
  } finally {
    busy.value = false
  }
}
async function withdraw(r) {
  if (busy.value) return
  busy.value = true
  try {
    if (!(await confirm('撤回这份方案？', '撤回后总部就看不到了，可以重新写一份再交。'))) return
    await apiWithdrawCityPlan(r.planId)
    await load()
    toast('已撤回')
  } catch (e) {
    toast((e && e.message) || '撤回失败')
    if (e && e.code === 409) load()
  } finally {
    busy.value = false
  }
}

onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hc-new { display: flex; align-items: center; justify-content: center; gap: 6px; height: 44px; margin-bottom: 8px; border: 1px dashed var(--k-red-line); border-radius: 12px; background: var(--k-paper); font-size: 14px; color: var(--k-red-deep); }
.hc-rows { margin-top: 6px; }
.hc-more { display: inline-block; margin-top: 6px; font-size: 12px; color: var(--k-red-deep); }
.hc-note { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-green-soft); font-size: 12px; line-height: 1.6; color: var(--k-ink2); white-space: pre-wrap; }
.hc-note--bad { background: var(--k-alert-soft); }
.hc-note__k { display: block; font-weight: 600; color: var(--k-ink); }
.hc-sub { display: block; margin-top: 2px; color: var(--k-muted); }
.hc-imgs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.hc-img { width: 72px; height: 72px; border-radius: 8px; background: var(--k-page); }
.hc-img--add { display: flex; align-items: center; justify-content: center; border: 1px dashed var(--k-red-line); font-size: 12px; color: var(--k-red-deep); box-sizing: border-box; }
.hc-img-wrap { position: relative; }
.hc-img-x { position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; border-radius: 10px; background: rgba(0, 0, 0, .55); color: #fff; font-size: 14px; line-height: 20px; text-align: center; }
.hc-mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 50; display: flex; align-items: flex-end; background: rgba(0, 0, 0, .4); }
.hc-sheet { width: 100%; max-height: 90vh; padding: 16px 16px calc(16px + env(safe-area-inset-bottom)); border-radius: 16px 16px 0 0; background: var(--k-paper); box-sizing: border-box; overflow-y: auto; }
.hc-sheet__t { display: block; font-size: 16px; font-weight: 700; color: var(--k-ink); }
.hc-k { display: block; margin-top: 14px; font-size: 13px; font-weight: 600; color: var(--k-ink); }
.hc-line { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: var(--k-page); }
.hc-line__k { flex-shrink: 0; font-size: 13px; color: var(--k-ink2); }
.hc-line__v { flex: 1; font-size: 14px; color: var(--k-ink); text-align: right; }
.hc-line__in { flex: 1; height: 24px; font-size: 14px; text-align: right; }
.hc-nums { display: flex; gap: 8px; margin-top: 8px; }
.hc-num { flex: 1; padding: 8px; border-radius: 10px; background: var(--k-page); }
.hc-num__in { height: 28px; font-size: 18px; font-weight: 700; text-align: center; }
.hc-num__k { display: block; margin-top: 2px; font-size: 11px; color: var(--k-muted); text-align: center; }
.hc-in { height: 38px; margin-top: 8px; padding: 0 10px; border-radius: 8px; background: var(--k-page); font-size: 14px; }
.hc-area { width: 100%; height: 120px; margin-top: 8px; padding: 10px; border-radius: 10px; background: var(--k-page); font-size: 14px; line-height: 1.6; box-sizing: border-box; }
.hc-area--s { height: 80px; }
.hc-count { display: block; margin-top: 4px; font-size: 11px; color: var(--k-muted); text-align: right; }
</style>
