<template>
  <view class="k-page staff-surface"><k-topbar title="申领周边城市" back/><view class="k-body h-body">
    <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重试</button></view>
    <view v-else-if="!loaded" class="h-state">正在读取…</view><template v-else>
    <view class="h-card"><text class="h-card__title">年度任务 · {{ d.metMonths }} / 12 个月达标</text>
      <text class="h-meta">连续十二个完整月份，每月有效门店达到该月标准，且每月服务分至少 80 分，即可申领周边城市。每座城市仅设一位城市鼠，由总部核实相邻范围和归属。</text></view>
    <view class="h-card"><text class="h-card__title">{{ d.homeCity }} · 周边城市</text>
      <template v-if="cityMap"><image class="hg-map" :src="cityMap.image" mode="aspectFit" :aria-label="d.homeCity+'及接壤城市地图'"/>
        <text class="h-meta">★ 为当前城市。{{ d.ready ? '选择要申领的城市，再提交总部审核。' : '年度任务达标后，周边城市将自动解锁。' }}</text>
        <view class="hg-choices"><button v-for="(area,i) in cityMap.neighbors" :key="area.name" class="hg-choice t-M-host-growth-L10" :class="{chosen:city===area.name}" :disabled="!d.ready || other || busy || app?.status==='pending'" :aria-disabled="!d.ready || other || busy || app?.status==='pending'" role="button" @click="chooseCity(area.name)">{{ i+1 }} · {{ area.name }}</button></view>
        <text v-if="!cityMap.neighbors.length" class="h-meta">当前地图没有接壤的地级市</text>
      </template><text v-else class="h-meta">暂未找到该城市的市级边界</text></view>
    <view class="h-card"><view v-for="m in d.months" :key="m.month" class="hg-row"><text>{{ m.month }}</text><text>{{ m.stores == null ? '暂缺月结数据' : m.stores + '/' + m.floor + ' 家 · ' + m.score + ' 分' }}</text><text>{{ m.met ? '达标' : '未达标' }}</text></view></view>
    <view v-if="app" class="h-card"><text class="h-card__title">{{ app.targetCity }} · {{ ({pending:'总部审核中',approved:'已通过',rejected:'未通过',withdrawn:'已撤回'})[app.status] }}</text><text class="h-meta">{{ app.reviewNote }}</text><button v-if="!other && app.status==='pending'" class="h-btn t-M-host-growth-L14" :disabled="busy" @click="withdraw">撤回申请</button></view>
    <view v-if="!other && d.ready && app?.status !== 'pending'" class="h-card"><text class="h-card__title">{{ city || '请先选择周边城市' }}</text><textarea v-model="plan" maxlength="500" placeholder="补充说明（选填）"/><button class="h-btn h-btn--main" :disabled="!d.ready || busy || !city" @click="apply">提交申领</button></view>
    </template></view></view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession, getSessionRevision } from '@/common/experience.js'
import { surroundingMap } from './city-map.js'
import { confirm } from '@/common/ui.js'
import { apiGrowth, apiApplyPromotion, apiWithdrawPromotion, levelName, scoreText, denyText, PLAN_MAX } from './api.js'

const d = ref({})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const userId = ref('')
const plan = ref('')
const city = ref('')
const busy = ref(false)
let seq = 0

const other = computed(() => !!userId.value)
const cityMap = computed(() => surroundingMap(d.value.homeCity,city.value))
const app = computed(() => d.value.application || null)

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiGrowth(userId.value)) || {}
    if (my !== seq) return
    if (r.homeCity !== d.value.homeCity || !r.ready) city.value = ''
    d.value = r
    loaded.value = true
  } catch (e) {
    if (my === seq) error.value = denyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
function chooseCity(name) {
  if (d.value.ready && !other.value && !busy.value && app.value?.status!=='pending') city.value = name
}
async function apply() {
  if (busy.value || loading.value || other.value || app.value?.status === 'pending') return
  const request = seq, revision = getSessionRevision()
  const p = String(plan.value || '').trim()
  const c = String(city.value || '').trim()
  if (!d.value.ready || !cityMap.value?.neighbors.some(area => area.name === c)) return uni.showToast({ title: '请填写周边城市', icon: 'none' })
  busy.value = true
  try {
    if (!(await confirm('申领这座周边城市？', '总部审核通过后生效，审核结果会发消息告诉你。'))) return
    if (request !== seq || revision !== getSessionRevision() || other.value || !d.value.ready || app.value?.status === 'pending') return
    await apiApplyPromotion({ plan: p, targetCity: c })
    plan.value = ''
    city.value = ''
    await load()
    uni.showToast({ title: '已提交，等总部审核', icon: 'none' })
  } catch (e) {
    uni.showToast({ title: (e && e.message) || '提交失败，请重试', icon: 'none' })
    if (e && e.code === 409) load()
  } finally {
    busy.value = false
  }
}
async function withdraw() {
  if (busy.value || loading.value || other.value || app.value?.status !== 'pending') return
  const request = seq, revision = getSessionRevision(), id = app.value.applyId
  busy.value = true
  try {
    if (!(await confirm('撤回城市申请？', '撤回后条件还够的话可以重新申请。'))) return
    if (request !== seq || revision !== getSessionRevision() || other.value || app.value?.applyId !== id || app.value?.status !== 'pending') return
    await apiWithdrawPromotion(id)
    await load()
    uni.showToast({ title: '已撤回', icon: 'none' })
  } catch (e) {
    uni.showToast({ title: (e && e.message) || '撤回失败', icon: 'none' })
    if (e && e.code === 409) load() // 总部刚审完：刷新看结果
  } finally {
    busy.value = false
  }
}

onLoad((q) => { userId.value = (q && q.userId) || '' })
onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hg-hero { padding: 16px 14px; border-radius: 14px; background: linear-gradient(145deg, #FCF4E8, #F4E4CC); }
.hg-level { display: block; font-size: 22px; font-weight: 700; color: var(--k-ink); }
.hg-sub { display: block; margin-top: 4px; font-size: 12px; line-height: 1.5; color: var(--k-ink2); }
.hg-next { display: flex; align-items: center; justify-content: space-between; margin-top: 12px; padding: 8px 10px; border-radius: 10px; background: rgba(255, 255, 255, .7); font-size: 13px; color: var(--k-ink); }
.hg-mark { flex-shrink: 0; width: 16px; font-size: 14px; font-weight: 700; }
.hg-cond { font-size: 14px; font-weight: 500; white-space: normal; }
.hg-val { flex-shrink: 0; font-size: 13px; color: var(--k-ink2); }
.hg-bar { height: 6px; margin-top: 8px; border-radius: 3px; background: var(--k-page); overflow: hidden; }
.hg-bar__fill { height: 100%; border-radius: 3px; background: var(--k-ochre); }
.hg-bar__fill.met { background: var(--k-green); }
.hg-note { display: block; margin-top: 6px; font-size: 13px; line-height: 1.6; color: var(--k-ink2); }
.hg-label { display: block; margin-top: 10px; font-size: 13px; color: var(--k-ink2); }
.hg-input { height: 36px; margin-top: 6px; padding: 0 10px; border-radius: 8px; background: var(--k-page); font-size: 14px; }
.hg-plan { box-sizing: border-box; width: 100%; min-height: 88px; margin-top: 6px; padding: 10px; border-radius: 10px; background: var(--k-page); font-size: 14px; line-height: 1.6; }
.hg-count { display: block; margin-top: 4px; font-size: 11px; color: var(--k-muted); text-align: right; }
.hg-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.hg-tile { box-sizing: border-box; width: calc(33.33% - 4px); display: flex; flex-direction: column; gap: 2px; padding: 10px; border-radius: 10px; background: var(--k-paper); }
.hg-tile__v { font-size: 17px; font-weight: 700; color: var(--k-ink); }
.hg-tile__k { font-size: 11px; color: var(--k-muted); }
.hg-ladder.now { border: 1px solid var(--k-red-line); }
.hg-base { flex-shrink: 0; font-size: 13px; color: var(--k-red-deep); }
.hg-map{width:100%;height:204px;background:#f3f6f1;border-radius:12px;margin:10px 0}.hg-choices{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.hg-choice{margin:0;padding:0 10px;font-size:13px;background:#eff5ef;color:#405d41}.hg-choice.chosen{background:#f4ddba;color:#694719}.hg-choice[disabled]{color:#979a96;background:#f1f2ef}
</style>
