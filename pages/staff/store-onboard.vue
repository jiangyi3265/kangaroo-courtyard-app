<template>
  <view class="k-page staff-surface so">
    <k-topbar :title="tab === 'review' ? '门店入驻审核' : '新店入驻跟进'" back />
    <view class="so-tabs">
      <view v-for="t in TABS" :key="t.key" class="so-tab" :class="{ on: tab === t.key }" @click="switchTab(t.key)"><text>{{ t.label }}</text><text v-if="t.key === 'open' && todoCount" class="so-tab__n">{{ todoCount }}</text></view>
    </view>
    <view class="k-body so-body">
      <view class="so-tip"><k-icon name="info" :size="14" color="ochre" /><text>{{ tab === 'review' ? '先认领，核实店名、城市和联系人。通过后直接开店，未通过的原因会发给商家。' : '认领后可审核入驻资料。拉群和客服接管请按实际进度记录，不影响开店。' }}</text></view>

      <view v-if="error" class="so-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !rows.length" class="so-state">正在读取…</view>
      <view v-else-if="!visibleRows.length" class="so-state">{{ tab === 'review' ? '暂无可认领或待你审核的申请' : tab === 'open' ? '现在没有要跟进的新店' : '本城还没有入驻申请' }}</view>

      <view v-for="r in visibleRows" :id="'so-' + r.applyId" :key="r.applyId" class="so-card" :class="{ hot: String(r.applyId) === String(focusId) }">
        <view class="so-card__head" @click="toggle(r)">
          <text class="so-card__name">{{ r.storeName || '店铺' }}</text>
          <text v-if="r.storeTypeLabel" class="so-chip">{{ r.storeTypeLabel }}</text>
          <text v-if="r.applyStatus" class="so-chip" :class="{ 'so-chip--none': stepIndex(r) < 0, 'so-chip--settled': r.applyStatus === 'settled' }">{{ r.applyStatusLabel || r.stepLabel }}</text>
          <k-icon :name="open[r.applyId] ? 'chevron-up' : 'chevron-down'" :size="14" color="muted" />
        </view>
        <text class="so-card__meta">{{ r.city }} · {{ r.createTime }} 提交<text v-if="r.wantTypes"> · 想招 {{ r.wantTypes }}</text></text>

        <text v-if="followUpHint(r)" class="so-hint so-hint--settled">{{ followUpHint(r) }}</text>
        <view v-if="stepIndex(r) >= 0 && !r.history" class="so-steps">
          <view v-for="s in STEPS" :key="s.key" class="so-step" :class="{ done: !!r[s.field], now: !r[s.field] && r.step === s.key }">
            <view class="so-step__dot" /><text class="so-step__t">{{ s.text }}</text>
          </view>
        </view>

        <text class="so-who">{{ whoText(r) }}</text>
        <text v-if="r.selfApplied" class="so-hint">本人提交的申请不能自审，请联系其他工作人员处理。</text>

        <view v-if="open[r.applyId]" class="so-detail">
          <view class="so-row"><text class="so-row__k">店铺名称</text><text class="so-row__v">{{ r.storeName }}</text></view>
          <view v-if="r.intro" class="so-row"><text class="so-row__k">介绍</text><text class="so-row__v">{{ r.intro }}</text></view>
          <view class="so-row"><text class="so-row__k">联系人</text><text class="so-row__v">{{ r.contactName || '—' }}<text v-if="r.phone"> {{ r.phone }}</text></text></view>
          <view v-if="fullPhone(r)" class="so-row so-row--acts"><text class="so-link" @click="call(r.phone)">打电话</text><text class="so-link" @click="copy(r.phone)">复制号码</text></view>
          <view v-else-if="r.phone" class="so-row"><text class="so-row__k" /><text class="so-row__v so-muted">认领后能看到完整号码</text></view>
          <view class="so-row"><text class="so-row__k">当地低价</text><text class="so-row__v">{{ r.localPrice || '还没填' }}</text></view>
          <!-- 上线前已入驻的老申请（history）：拉群、接管时间是补的，不显示 -->
          <view v-if="r.history" class="so-row"><text class="so-row__k">拉群接管</text><text class="so-row__v so-muted">上线前已入驻，没有记录拉群和接管时间</text></view>
          <template v-else>
            <view v-if="r.groupTime" class="so-row"><text class="so-row__k">拉群</text><text class="so-row__v">{{ r.groupTime }}</text></view>
            <view v-if="r.takeoverTime" class="so-row"><text class="so-row__k">客服接管</text><text class="so-row__v">{{ r.takeoverTime }}</text></view>
          </template>
        </view>

        <view v-if="canReview(r) && open[r.applyId]" class="so-edit">
          <button class="so-btn so-btn--ghost" :disabled="busy || loading" @click="toggleEdit(r)">{{editing === r.applyId ? '取消补充' : '编辑、补充门店资料'}}</button>
          <view v-if="editing === r.applyId" class="so-fields">
            <text class="so-hint">通过后用于开店，申请人账号、绑定手机和所属城市保持不变。</text>
            <label>店铺名称<input v-model="draft.storeName" maxlength="64" /></label>
            <label>联系人<input v-model="draft.contactName" maxlength="32" /></label>
            <label>门店联系电话<input v-model="draft.contactPhone" type="number" maxlength="11" /></label>
            <label>详细地址<input v-model="draft.address" maxlength="255" placeholder="补充门牌号等信息" /></label>
            <label>门店介绍<textarea v-model="draft.intro" maxlength="1000" auto-height placeholder="填写门店介绍" /></label>
            <label>修改原因<textarea v-model="editReason" maxlength="200" auto-height placeholder="如已向店家核实详细地址" /></label>
          </view>
        </view>
        <view v-if="canReview(r)" class="so-review">
          <button v-if="!open[r.applyId]" class="so-btn" :disabled="busy" @click="toggle(r)">查看资料并审核</button>
          <template v-else>
            <button class="so-btn so-btn--ghost" :disabled="busy || loading" @click="review(r, false)">不通过</button>
            <button class="so-btn" :disabled="busy || loading" @click="review(r, true)">{{ editing === r.applyId ? '保存并通过' : '通过并开店' }}</button>
          </template>
        </view>
        <view v-if="stepIndex(r) >= 0 && (tab !== 'review' || stepIndex(r) === 0)" class="so-acts">
          <button v-if="canReassign(r)" class="so-btn so-btn--ghost" :disabled="busy" @click="reassign(r)">改派</button>
          <button v-if="canPrice(r)" class="so-btn so-btn--ghost" :disabled="busy" @click="editPrice(r)">{{ r.localPrice ? '改当地低价' : '填当地低价' }}</button>
          <button v-if="canUngroup(r)" class="so-btn so-btn--ghost" :disabled="busy" @click="setGroup(r, false)">撤销拉群</button>
          <button v-if="stepIndex(r) === 0 && r.canClaim && !r.selfApplied" class="so-btn" :disabled="busy" @click="claim(r)">我来跟进</button>
          <button v-else-if="canGroup(r)" class="so-btn" :disabled="busy" @click="setGroup(r, true)">已拉进企微群</button>
        </view>
        <text v-if="leadHint(r)" class="so-hint">{{ candidates(r).length ? '大区经理不能自己跟进：请点「改派」交给本城的城市鼠' : '大区经理不能自己跟进，本城还没有可改派的城市鼠：请联系总部开通主理人授权' }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, reactive, nextTick, computed } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { toast } from '@/common/screen.js'
import { errText, prompt, confirm, pickPaged } from '@/common/ui.js'
import { apiStoreOnboard, apiOnboardClaim, apiOnboardGroup, apiOnboardPrice, apiOnboardReview, onboardStepIndex, LOCAL_PRICE_MAX } from './host-api.js'

const TABS = [{ key: 'open', label: '待跟进' }, { key: 'review', label: '入驻审核' }, { key: 'all', label: '全部' }]
const STEPS = [{ key: 'claim', field: 'claimUserId', text: '认领' }, { key: 'group', field: 'groupTime', text: '拉群' }, { key: 'takeover', field: 'takeoverTime', text: '客服接管' }]
const tab = ref('open')
const rows = ref([])
const pendingReview = r => r.applyStatus === 'new' || r.applyStatus === 'contacted'
function followUpHint(r) {
  if (r.applyStatus !== 'settled' || r.history) return ''
  const remaining = [!r.groupTime && '拉群', !r.takeoverTime && '客服接管'].filter(Boolean)
  return remaining.length ? '门店已开通，无需重复审核。' + remaining.join('、') + '尚未登记。' : ''
}
const canReview = r => r.canReview === true && r.mine && !r.selfApplied && pendingReview(r)
const visibleRows = computed(() => tab.value !== 'review' ? rows.value
  : rows.value.filter(r => canReview(r) || (pendingReview(r) && !r.selfApplied && r.canClaim)))
const managers = ref([])
const todoCount = ref(0)
const loading = ref(false)
const error = ref('')
const busy = ref(false)
const open = reactive({})
const editing = ref(null), draft = ref({}), editReason = ref('')
const original = r => ({ storeName: r.storeName || '', contactName: r.contactName || '', contactPhone: r.phone || '', address: '', intro: r.intro || '' })
function toggleEdit(r) {
  editing.value = editing.value === r.applyId ? null : r.applyId
  draft.value = original(r)
  editReason.value = ''
}
const focusId = ref('')
let seq = 0
// 消息点进来只找一次：找到后用户再切「待跟进」不会又被拉回「全部」
let focusPending = false

const isCity = ref(false)
const stepIndex = (r) => onboardStepIndex(r)
// 号码里有 * 就是只给了尾号（不是认领人）：不能拨、不能复制
const fullPhone = (r) => !!r.phone && !String(r.phone).includes('*')
// 按每条申请判断：r.lead = 我是这条申请所在城市的城市负责人（一人管几个城、或兼任别城主理人时不会串）
const isLead = (r) => (r.lead === undefined ? isCity.value : r.lead === true)
const live = (r) => stepIndex(r) >= 0 && stepIndex(r) < 4
const mineOrLead = (r) => !!r.mine || isLead(r)
// 当地低价：没办完、办完以后都能补（门店合同价还空着时服务端会补上）
const canPrice = (r) => stepIndex(r) >= 0 && mineOrLead(r)
// 标拉群要先有人认领：城市负责人不能把自己记成跟进人（开店后负责人得是换工主理人），先「改派」
const canGroup = (r) => live(r) && !!r.claimUserId && !r.groupTime && mineOrLead(r)
const canUngroup = (r) => live(r) && !!r.groupTime && mineOrLead(r)
// 改派候选只列申请所在城市的换工主理人
const candidates = (r) => managers.value.filter(m => !m.city || m.city === r.city)
const canReassign = (r) => isLead(r) && live(r) && candidates(r).length > 0
const leadHint = (r) => stepIndex(r) === 0 && !r.canClaim && isLead(r)
function whoText(r) {
  if (stepIndex(r) < 0) return '入驻申请未通过'
  if (!r.claimUserId) return stepIndex(r) >= 4 ? '已入驻，没有记跟进人' : '还没有人跟进'
  return '跟进人：' + (r.mine ? '我' : (r.claimName || '城市鼠'))
}

async function load() {
  const my = ++seq
  editing.value = null
  draft.value = {}
  editReason.value = ''
  loading.value = true
  error.value = ''
  try {
    const d = (await apiStoreOnboard(tab.value === 'review' ? 'open' : tab.value)) || {}
    if (my !== seq) return
    rows.value = Array.isArray(d.rows) ? d.rows : []
    managers.value = Array.isArray(d.managers) ? d.managers : []
    isCity.value = d.role ? d.role === 'city_lead' : managers.value.length > 0
    todoCount.value = Number(d.todoCount) || 0
    // 消息点进来带着申请：展开那一张并滚过去；待跟进里没有（已办完）就去「全部」再找一次，都没有就说一声
    if (focusPending) {
      const hit = rows.value.find(r => String(r.applyId) === String(focusId.value))
      if (hit) {
        focusPending = false
        open[hit.applyId] = true
        nextTick(() => setTimeout(() => uni.pageScrollTo({ selector: '#so-' + hit.applyId, duration: 200, fail: () => {} }), 60))
      } else if (tab.value === 'open') { tab.value = 'all'; return load() }
      else { focusPending = false; toast('这条申请已经看不到了（办完超过 60 天，或不在你负责的城市）') }
    }
  } catch (e) {
    if (my === seq) {
      rows.value = []
      todoCount.value = 0
      error.value = errText(e, '读取失败，请重试')
    }
  } finally {
    if (my === seq) loading.value = false
  }
}
function switchTab(k) {
  if (tab.value === k) return
  tab.value = k
  rows.value = []
  return load()
}
const toggle = (r) => { open[r.applyId] = !open[r.applyId]; if (!open[r.applyId] && editing.value === r.applyId) editing.value = null }
const call = (phone) => uni.makePhoneCall({ phoneNumber: String(phone), fail: () => {} })
const copy = (phone) => uni.setClipboardData({ data: String(phone) })

async function act(fn, ok) {
  if (busy.value) return
  busy.value = true
  try {
    await fn()
    if (ok) toast(ok, 'success')
  } catch (e) {
    // 没过新兵向导 / 回炉培训（409 + needTrain，STF-08）：弹窗说原因、确认后去培训，和活动落地、大区排期页一样（不引 host 分包的 askTrain，员工分包很满）
    const t = e?.data?.data?.needTrain
    if (t === 'recruit' || t === 'retrain') { if (await confirm('先去完成培训？', e.message)) uni.navigateTo({ url: '/pages/host/guide?course=' + t }) }
    // 409（已经有人跟进、申请状态变了）等：说原因，再按服务端最新的显示
    else toast(errText(e, '操作失败'))
  } finally {
    busy.value = false
  }
  await load()
}
async function claim(r) {
  if (!(await confirm('跟进这家店？', '请联系店家核实入驻资料，再审核申请。认领不会直接开店或绑定负责人。'))) return
  await act(() => apiOnboardClaim(r.applyId), '已认领')
  open[r.applyId] = true
}
async function review(r, approve) {
  if (busy.value || loading.value || !canReview(r)) return
  const revision = seq
  let reason = ''
  let edits
  if (approve && editing.value === r.applyId) {
    const seen = original(r), changes = {}
    for (const key of Object.keys(seen)) {
      seen[key] = seen[key].trim()
      const value = draft.value[key].trim()
      if (value !== seen[key]) changes[key] = value
    }
    if (!Object.keys(changes).length) return toast('请先修改资料或取消补充')
    if (!draft.value.storeName.trim() || !draft.value.contactName.trim()) return toast('请填写店名和联系人')
    if (!/^1[3-9]\d{9}$/.test(draft.value.contactPhone.trim())) return toast('请核对门店联系电话')
    reason = editReason.value.trim()
    if (!reason) return toast('请填写修改原因')
    edits = { changes, seen }
  }
  if (!approve) {
    const value = await prompt('未通过原因', { placeholder: '请写明需要补充的资料，将发给商家' })
    if (value == null) return
    reason = String(value).trim()
    if (!reason || reason.length > 200) return toast('请填写 1 到 200 字的原因')
  }
  const title = approve ? '确认通过并开店？' : '确认不通过？'
  const detail = approve ? '确认后立即开店并开通申请人的商家身份。' : '将通知商家，原因是' + reason
  if (!(await confirm(title, '「' + (edits?.changes.storeName || r.storeName) + '」 · ' + r.city + '\n' + (edits ? '将按补充后的资料开店。' : '') + detail))) return
  if (revision !== seq || loading.value || busy.value || !canReview(r)) return
  await act(() => apiOnboardReview(r.applyId, approve ? 'approve' : 'reject', reason, edits),
    approve ? '已通过并开店' : '已通知商家')
}
async function setGroup(r, joined) {
  const ok = joined
    ? await confirm('已经把店家拉进企微群了？', '请确认店家已在袋鼠企业微信群里，客服会在群里接管后续。')
    : await confirm('撤销「已拉群」？', '店家还没进群、或者点错了再撤销。')
  if (!ok) return
  await act(() => apiOnboardGroup(r.applyId, joined), joined ? '已记录拉群' : '已撤销')
}
async function editPrice(r) {
  // 最多 200 字（和服务端一样）；超了带着原文再问一次，不悄悄截掉
  let text = r.localPrice || ''
  for (;;) {
    const title = text.length > LOCAL_PRICE_MAX ? `最多 ${LOCAL_PRICE_MAX} 字（现在 ${text.length} 字）` : '当地低价'
    const v = await prompt(title, { value: text, placeholder: '例如：淡季标间 128 元/晚，给换工朋友 9 折' })
    if (v === null || v === undefined) return
    text = String(v).trim()
    if (text.length <= LOCAL_PRICE_MAX) break
  }
  if (text === (r.localPrice || '')) return
  await act(() => apiOnboardPrice(r.applyId, text), '已保存')
}
async function reassign(r) {
  const list = candidates(r)
  // 多于 6 人时打开可搜索的整屏名单（pickPaged），不会漏掉后面的人
  const i = await pickPaged(list.map(m => (m.name || ('主理人 ' + m.userId)) + (String(m.userId) === String(r.claimUserId) ? '（正在跟进）' : '')), '改派给')
  const m = list[i]
  if (i < 0 || !m || String(m.userId) === String(r.claimUserId)) return
  await act(() => apiOnboardClaim(r.applyId, m.userId), '已改派给' + (m.name || '主理人'))
}

onLoad((q) => {
  if (q && q.id) { focusId.value = String(q.id); focusPending = true }
  else if (q && q.review === '1') tab.value = 'review'
})
onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped>
.so-tabs { display: flex; gap: 20px; padding: 0 16px; background: var(--k-paper); }
.so-tab { position: relative; display: flex; align-items: center; gap: 4px; height: 40px; font-size: 14px; color: var(--k-ink2); }
.so-tab.on { color: var(--k-ink); font-weight: 600; }
.so-tab.on::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; border-radius: 1px; background: var(--k-red); }
.so-tab__n { min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: var(--k-alert); color: #fff; font-size: 10px; font-weight: 600; line-height: 16px; text-align: center; }
.so-body { padding: 10px 12px 40px; }
.so-tip { display: flex; align-items: flex-start; gap: 6px; margin-bottom: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-ochre-soft); color: var(--k-ochre-deep); font-size: 12px; line-height: 1.6; }
.so-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 28px 16px; border-radius: 12px; background: var(--k-paper); font-size: 14px; color: var(--k-ink2); text-align: center; }
.so-state button { height: 32px; margin: 0; padding: 0 14px; border: 1px solid var(--k-red-line); border-radius: 999px; background: var(--k-paper); color: var(--k-red-deep); font-size: 13px; line-height: 30px; }
.so-card { margin-bottom: 8px; padding: 12px; border: 1px solid transparent; border-radius: 12px; background: var(--k-paper); }
.so-card.hot { border-color: var(--k-red-line); }
.so-card__head { display: flex; align-items: center; gap: 6px; }
.so-card__name { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; color: var(--k-ink); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.so-card__meta { display: block; margin-top: 4px; font-size: 12px; color: var(--k-muted); }
.so-chip { flex-shrink: 0; height: 20px; padding: 0 7px; border-radius: 5px; font-size: 11px; line-height: 20px; background: var(--k-page); color: var(--k-ink2); }
.so-chip--none { color: var(--k-muted); }
.so-chip--settled { background: var(--k-green-soft); color: var(--k-green); font-weight: 600; }
.so-steps { display: flex; margin-top: 12px; }
.so-step { position: relative; flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.so-step::before { content: ''; position: absolute; top: 4px; left: -50%; right: 50%; height: 2px; background: var(--k-line, #e8e2da); }
.so-step:first-child::before { display: none; }
.so-step.done::before, .so-step.now::before { background: var(--k-green); }
.so-step__dot { position: relative; z-index: 1; width: 10px; height: 10px; border-radius: 5px; background: var(--k-line, #e8e2da); }
.so-step.done .so-step__dot { background: var(--k-green); }
.so-step.now .so-step__dot { background: var(--k-paper); border: 2px solid var(--k-red); width: 8px; height: 8px; }
.so-step__t { font-size: 11px; color: var(--k-muted); }
.so-step.now .so-step__t { color: var(--k-ink); font-weight: 600; }
.so-who { display: block; margin-top: 10px; font-size: 13px; color: var(--k-ink2); }
.so-hint { display: block; margin-top: 6px; font-size: 12px; line-height: 1.5; color: var(--k-ochre-deep); }
.so-hint--settled { color: var(--k-green); }
.so-detail { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-page); }
.so-row { display: flex; gap: 8px; padding: 3px 0; font-size: 13px; line-height: 1.6; }
.so-row__k { flex-shrink: 0; width: 56px; color: var(--k-muted); }
.so-row__v { flex: 1; min-width: 0; color: var(--k-ink); overflow-wrap: anywhere; }
.so-row--acts { padding-left: 64px; gap: 16px; }
.so-link { color: var(--k-red-deep); font-weight: 500; }
.so-muted { color: var(--k-muted); }
.so-acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 10px; }
.so-review { display:flex; gap:10px; margin-top:14px; padding-top:12px; border-top:1px solid var(--k-line); }
.so-review .so-btn { flex:1; height:42px; line-height:42px; padding:0 6px; font-size:14px; }
.so-review .so-btn--ghost { flex:.72; line-height:40px; }
.so-btn { height: 34px; margin: 0; padding: 0 14px; border: 0; border-radius: 999px; background: var(--k-grad-brown); color: #fff; font-size: 13px; font-weight: 600; line-height: 34px; }
.so-btn--ghost { background: var(--k-paper); border: 1px solid var(--k-red-line); color: var(--k-red-deep); line-height: 32px; }
.so-btn[disabled] { opacity: .45; }
.so-edit{margin-top:12px}
.so-fields{margin:10px 0;background:var(--k-page);border-radius:12px;padding:12px}
.so-fields label{display:block;margin-top:12px;font-size:13px;color:var(--k-muted)}
.so-fields input,.so-fields textarea{width:100%;box-sizing:border-box;min-height:42px;background:#fff;color:#443733;font-size:15px;padding:10px;border-radius:8px;margin-top:5px}
</style>
