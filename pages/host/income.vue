<template>
  <!-- 12-05 主人：换工主理人能看到自己这个月的营收——底薪和提成就是本月预估收益，点进去就能看到。
       每月 1 号自动出上月工资单，总部点确认才进钱包；红包达成就自动进钱包，工资单里列出来。服务分扣钱只扣提成、分红、红包，底薪只看店数 -->
  <view class="k-page staff-surface hm">
    <k-topbar :title="other ? '收益（只读）' : '本月预估收益'" back />
    <view class="h-tabs">
      <view class="h-tab" :class="{ on: !month }" @click="pickMonth('')">本月预估</view>
      <view v-for="m in months" :key="m.month" class="h-tab" :class="{ on: month === m.month }" @click="pickMonth(m.month)">{{ shortMonth(m.month) }}工资单</view>
    </view>
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <template v-else-if="loaded">
        <view class="h-card hm-quota">
          <text class="h-card__title">全国前 50,000 家门店 · 每家奖励 8 元</text>
          <view class="hm-quota__numbers"><text>{{ quotaUsed === null ? '全国名额待同步' : '已占 ' + formatPlaces(quotaUsed) + ' 家' }}</text><text>共 50,000 家</text></view>
          <view class="hm-quota__track" role="progressbar" aria-label="全国门店奖励名额" aria-valuemin="0" aria-valuemax="50000" :aria-valuenow="quotaUsed">
            <view v-if="quotaUsed !== null" class="hm-quota__fill" :class="{ 'hm-quota__fill--started': quotaUsed > 0 }" :style="{width: quotaPercent + '%'}"/>
          </view>
          <text v-if="quotaUsed !== null" class="hm-quota__remaining">{{ quotaUsed === 50000 ? '名额已满' : '剩余 ' + formatPlaces(50000 - quotaUsed) + ' 个名额' }}</text>
          <text class="h-meta">全国城市鼠共用名额，每家店只计一次。门店达到当月有效店标准，建群并由客服接管计 4 元，随后 30 天内首位义工上岗再计 4 元。</text>
        </view>
        <view class="hm-hero">
          <view class="hm-hero__top">
            <text class="hm-month">{{ monthText(d.month) }}{{ d.estimate ? '' : ' 工资单' }}</text>
            <text class="h-chip" :class="'h-chip--' + slipTone(d.status)">{{ d.statusLabel || (d.estimate ? '预估' : d.status) }}</text>
          </view>
          <text class="hm-pay">{{ money(d.payableFen) }}</text>
          <text class="hm-pay__k">{{ statusNote }}</text>
          <view class="hm-facts">
            <text>有效店 {{ num(d.storeCount) }} 家<text v-if="d.storeFloor"> / {{ floorScope }}底线 {{ d.storeFloor }} 家</text></text>
          </view>
        </view>
        <view v-if="baseHint" class="h-tip"><k-icon name="info" :size="14" color="ochre" /><text>{{ baseHint }}</text></view>

        <text class="h-sec">服务分怎么扣</text>
        <view class="hm-rules">
          <view class="hm-rules__heading"><text>{{ d.deductionRules ? '本城当前扣减档位' : '基础扣减档位' }}</text><text>{{ appliedRate }}</text></view>
          <view class="hm-bands"><text v-for="band in deductionBands" :key="band">{{ band }}</text></view>
          <text class="hm-rules__note">签店提成、换工提成、活动分红、招聘分红、区域阶梯分红及已入账红包合计后，乘以该月扣减比例。底薪按有效店数核算，总部活动落地净利分成也免扣。</text>
          <text v-if="d.tier?.code" class="hm-equation">{{ money(deductionBase) }} × {{ Number(d.tier.deductRate) }}% ＝ {{ money(d.deductFen) }}</text>
        </view>
        <text class="h-sec">各项收益明细</text>
        <view class="h-card hm-lines">
          <view v-for="l in lines" :key="l.key" class="hm-line">
            <view class="hm-line__head t-M-host-income-L46" role="button" :aria-expanded="!!open[l.key]" @click="toggle(l.key)">
              <text class="hm-line__k">{{ l.label }}</text>
              <text v-if="l.deducted" class="hm-tag">{{ lineRate }}</text><text v-else-if="l.key === 'base' || l.key === 'landing'" class="hm-tag">服务分免扣</text>
              <text class="hm-line__v" :class="{ zero: !Number(l.amountFen) }">{{ money(l.amountFen) }}</text>
              <k-icon :name="open[l.key] ? 'chevron-up' : 'chevron-down'" :size="12" color="muted" />
            </view>
            <text v-if="l.note" class="hm-line__note">{{ l.note }}</text>
            <view v-if="open[l.key]" class="hm-details">
              <text v-if="!hasDetails(l)" class="hm-detail hm-detail--empty">该月暂无逐笔明细</text>
              <view v-for="(x, i) in l.details" :key="i" class="hm-detail">
                <text class="hm-detail__t">{{ x.text }}</text>
                <text v-if="x.amountFen != null" class="hm-detail__v">{{ money(x.amountFen) }}</text>
              </view>
            </view>
          </view>
          <view v-if="Number(d.deductFen)" class="hm-line hm-line--sum">
            <view class="hm-line__head"><text class="hm-line__k">服务分扣减（扣 {{ deductPct }}）</text><text class="hm-line__v bad">-{{ money(d.deductFen) }}</text></view>
            <text class="hm-line__note">按该月适用比例，从应发收益中合计扣减一次。</text>
          </view>
          <view v-if="Number(d.deductFen) && !other" class="hm-appeal t-M-host-income-L65" @click="submitAppeal('service')">{{ appealLabel('service') }}</view>
          <view v-if="Number(d.redPaidFen)" class="hm-line hm-line--sum">
            <view class="hm-line__head"><text class="hm-line__k">红包（已进钱包，不算在应发里）</text><text class="hm-line__v">{{ money(d.redPaidFen) }}</text></view>
            <text class="hm-line__note">红包达成时已经自动进钱包，这里只列出来算扣减用，不再重复发</text>
          </view>
          <view v-if="Number(d.adjustFen)" class="hm-line hm-line--sum">
            <view class="hm-line__head"><text class="hm-line__k">总部调整</text><text class="hm-line__v">{{ money(d.adjustFen) }}</text></view>
            <text v-if="d.adjustNote" class="hm-line__note">{{ d.adjustNote }}</text>
          </view>
          <view v-if="Number(d.adjustFen)<0 && !other" class="hm-appeal t-M-host-income-L74" @click="submitAppeal('adjust')">{{ appealLabel('adjust') }}</view>
          <view class="hm-line hm-line--total">
            <view class="hm-line__head"><text class="hm-line__k">{{ d.estimate ? '预估应发' : '应发' }}</text><text class="hm-line__v">{{ money(d.payableFen) }}</text></view>
            <text v-if="d.note" class="hm-line__note">{{ d.note }}</text>
          </view>
        </view>

        <template v-if="reds.length">
          <text class="h-sec">这个月的红包</text>
          <view class="h-card">
            <view v-for="(r, i) in reds" :key="i" class="hm-red">
              <text class="hm-red__k">{{ r.label || r.kind }}</text>
              <text class="hm-red__t">{{ r.createTime }}</text>
              <text class="hm-red__v good">{{ money(r.amountFen) }}</text>
            </view>
          </view>
        </template>

        <text class="h-foot">每月 1 号自动出上个月的工资单，总部确认后进钱包。</text>
        <view v-if="!other" class="hm-wallet" hover-class="k-press" @click="goWallet"><text>去钱包看入账和提现</text><k-icon name="chevron-right" :size="12" color="muted" /></view>
      </template>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { prompt } from '@/common/ui.js'
import { apiIncomeAppeal, apiIncome, money, scoreText, levelName, monthText, slipTone, denyText } from './api.js'

const d = ref({})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const userId = ref('')
const month = ref('')       // '' = 本月预估
const open = ref({})
let seq = 0

const appealFor = source => (d.value.appeals || []).find(a => a.source === source)
const appealLabel = source => {
  const a = appealFor(source)
  return !a ? '对此项扣减申诉' : a.status === 'pending' ? '申诉已提交 · 等待总部答复' : '总部答复 · ' + a.reply
}
let sendingAppeal=false
async function submitAppeal(source) {
  if (sendingAppeal || appealFor(source)) return
  const reason=await prompt('填写这项扣减的申诉理由（最多 500 字）')
  if (!reason?.trim()) return
  sendingAppeal=true
  try { await apiIncomeAppeal({month:d.value.month,source,reason:reason.trim()}); await load() }
  catch(e) { uni.showToast({title:denyText(e,'提交失败'),icon:'none'}) }
  finally { sendingAppeal=false }
}
const other = computed(() => !!userId.value)
// 红包和手动调整在下面单独成行（redPaidFen / adjustFen），这里不重复列
const lines = computed(() => (Array.isArray(d.value.lines) ? d.value.lines : []).filter((l) => l && l.key !== 'red' && l.key !== 'adjust'))
const reds = computed(() => (Array.isArray(d.value.reds) ? d.value.reds : []))
// 月份页签：本月预估之外，最近的工资单（服务端给，新的在前）
const months = computed(() => (Array.isArray(d.value.months) ? d.value.months : []).filter(m => m && m.month))
const tier = computed(() => d.value.tier || {})
const quotaUsed = computed(() => {
  const n = d.value.nationalStores
  return n == null || n === '' || !Number.isFinite(Number(n)) ? null : Math.max(0, Math.min(50000, Math.floor(Number(n))))
})
const quotaPercent = computed(() => quotaUsed.value === null ? 0 : quotaUsed.value / 500)
const formatPlaces = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const deductionBands = computed(() => {
  const rule = (d.value.deductionRules || '').trim()
  // 兼容旧接口的整句配置。未知格式按服务端原文显示，避免覆盖城市自定比例。
  if (rule.includes('\n')) return rule.split('\n').filter(Boolean)
  if (!rule) return ['80 分及以上 · 免扣', '60 至未满 80 分 · 扣 10%', '50 至未满 60 分 · 扣 40%', '低于 50 分 · 扣 60%']
  const bands = rule.match(/≥\s*([\d.]+)\s*分免扣.*?≥\s*([\d.]+)\s*分扣\s*([\d.]+)%.*?≥\s*([\d.]+)\s*分扣\s*([\d.]+)%.*?更低扣\s*([\d.]+)%/)
  if (!bands) return [rule]
  const [, a, b, rb, c, rc, rd] = bands
  return [a + ' 分及以上 · 免扣', b + ' 至未满 ' + a + ' 分 · 扣 ' + rb + '%', c + ' 至未满 ' + b + ' 分 · 扣 ' + rc + '%', '低于 ' + c + ' 分 · 扣 ' + rd + '%']
})
const deductionBase = computed(() => (d.value.lines || []).filter(l => l.deducted).reduce((sum,l) => sum + Number(l.amountFen || 0), 0))
const deductPct = computed(() => Number(tier.value.deductRate || 0) + '%')
const appliedRate = computed(() => !tier.value.code ? '该月档位待结算' : Number(tier.value.deductRate) ? '该月扣 ' + deductPct.value : '该月免扣')
const lineRate = computed(() => !tier.value.code ? '参与服务分扣减' : appliedRate.value)
// 双城主理人（三级）的底线是两座城相加
const floorScope = computed(() => (Number(d.value.level) === 3 ? '两城合计' : '本城'))
// 底薪没拿满时说一句为什么；和服务端一样：店数 ≥ 半数线就发一半（半数线可以是 0）。已结算的月份不再劝「再签几家」
const baseHint = computed(() => {
  const v = d.value
  const floor = Number(v.storeFloor)
  const n = Number(v.storeCount) || 0
  if (!(floor > 0) || Number(v.level) >= 4 || n >= floor) return ''
  const half = v.storeHalf == null || v.storeHalf === '' ? NaN : Number(v.storeHalf)
  const scope = floorScope.value
  if (Number.isFinite(half) && n >= half) return `有效店 ${n} 家，到了 ${half} 家、还没到${scope}底线 ${floor} 家，底薪发一半${v.estimate ? `；再签 ${floor - n} 家就能拿全额` : ''}。`
  return `有效店 ${n} 家，${Number.isFinite(half) ? '不到 ' + half + ' 家' : '没到底线'}，这个月没有底薪；${scope}底线是 ${floor} 家。`
})
// 金额下面那句：预估 / 草稿 / 作废 / 已确认（0 元确认不会有钱包流水）
const statusNote = computed(() => {
  const v = d.value
  if (v.estimate) return '按今天的数据预估，月底按实际结算'
  if (v.status === 'void') return '这份工资单已作废，不会发放'
  if (v.status === 'confirmed') return Number(v.payableFen) > 0 ? '总部已确认，已进钱包' : '总部已确认，这个月没有入账'
  return '等总部确认，确认后进钱包'
})
const num = (v) => Number(v) || 0
const shortMonth = (ym) => {
  const m = /^(\d{4})-(\d{2})/.exec(String(ym || ''))
  return m ? Number(m[2]) + '月' : ym
}
const hasDetails = (l) => Array.isArray(l.details) && l.details.length > 0
const toggle = (key) => { open.value = { ...open.value, [key]: !open.value[key] } }

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiIncome(month.value, userId.value)) || {}
    if (my !== seq) return
    d.value = r
    loaded.value = true
  } catch (e) {
    if (my === seq) error.value = denyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
function pickMonth(m) {
  if (m === month.value) return
  month.value = m
  open.value = {}
  load()
}
const goWallet = () => uni.navigateTo({ url: '/pages/manage/wallet' })

onLoad((q) => {
  userId.value = (q && q.userId) || ''
  month.value = (q && q.month) || ''
})
onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hm-hero { padding: 14px; border-radius: 14px; background: linear-gradient(145deg, #FCF4E8, #F4E4CC); }
.hm-hero__top { display: flex; align-items: center; justify-content: space-between; }
.hm-month { font-size: 14px; font-weight: 600; color: var(--k-ink); }
.hm-pay { display: block; margin-top: 10px; font-size: 34px; font-weight: 700; line-height: 1.2; color: var(--k-ink); }
.hm-pay__k { display: block; margin-top: 2px; font-size: 12px; color: var(--k-ink2); }
.hm-facts { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 10px; font-size: 12px; color: var(--k-ink2); }
.hm-lines { padding: 4px 12px; }
.hm-line { padding: 10px 0; border-bottom: 1px solid var(--k-page); }
.hm-line:last-child { border-bottom: 0; }
.hm-line__head { display: flex; align-items: center; gap: 6px; }
.hm-line__k { flex: 1; min-width: 0; font-size: 14px; color: var(--k-ink); }
.hm-line__v { flex-shrink: 0; font-size: 15px; font-weight: 600; color: var(--k-ink); }
.hm-line__v.zero { color: var(--k-muted); font-weight: 400; }
.hm-line__note { display: block; margin-top: 4px; font-size: 12px; line-height: 1.6; color: var(--k-muted); }
.hm-line--total .hm-line__k { font-weight: 700; }
.hm-line--total .hm-line__v { font-size: 18px; color: var(--k-red-deep); }
.hm-tag { flex-shrink: 0; height: 18px; padding: 0 5px; border-radius: 4px; background: var(--k-page); font-size: 10px; line-height: 18px; color: var(--k-muted); }
.hm-details { margin-top: 6px; padding: 6px 8px; border-radius: 8px; background: var(--k-page); }
.hm-detail { display: flex; gap: 8px; padding: 3px 0; font-size: 12px; line-height: 1.5; color: var(--k-ink2); }
.hm-detail__t { flex: 1; min-width: 0; }
.hm-detail__v { flex-shrink: 0; }
.hm-red { display: flex; align-items: center; gap: 8px; padding: 6px 0; font-size: 13px; }
.hm-red__k { flex: 1; min-width: 0; color: var(--k-ink); }
.hm-red__t { flex-shrink: 0; font-size: 11px; color: var(--k-muted); }
.hm-red__v { flex-shrink: 0; font-weight: 600; }
.hm-wallet { display: flex; align-items: center; justify-content: center; gap: 4px; margin-top: 10px; padding: 12px; border-radius: 12px; background: var(--k-paper); font-size: 14px; color: var(--k-red-deep); }
.hm-appeal{padding:12px 0;color:var(--k-red);font-size:13px}
.hm-quota__numbers,.hm-rules__heading{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:13px;color:var(--k-ink);font-weight:600}
.hm-quota__numbers{margin-top:13px}.hm-quota__numbers text+text,.hm-quota__remaining{font-size:12px;color:var(--k-muted);font-weight:400}
.hm-quota__track{height:10px;margin:7px 0 4px;border-radius:8px;background:#e7ecdf;overflow:hidden}
.hm-quota__fill{position:relative;height:100%;border-radius:inherit;background:#718958}
.hm-quota__fill--started::after{content:'';position:absolute;right:-2px;top:0;width:4px;height:100%;border-radius:4px;background:#536d41}
.hm-quota__remaining{display:block;font-variant-numeric:tabular-nums}
.hm-rules{padding:14px;border-radius:13px;background:var(--k-paper)}
.hm-rules__heading text+text{color:var(--k-red-deep);font-size:12px}
.hm-bands{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:10px 0}
.hm-bands text{padding:7px;border-radius:6px;background:#f5f2ec;font-size:12px;color:var(--k-ink2);line-height:1.5}
.hm-bands text:only-child{grid-column:1/-1}.hm-rules__note,.hm-equation{display:block;font-size:12px;line-height:1.65;color:var(--k-ink2)}
.hm-equation{margin-top:6px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--k-red-deep)}
</style>
