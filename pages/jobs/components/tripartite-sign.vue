<template>
  <view class="trip-sign">
    <text class="ts-title">换工三方协议</text>
    <text class="ts-hint">你填写确认后，由本次报名的店家核对确认。双方完成后可继续订票与到店准备。</text>
    <template v-if="record && !editing">
      <view class="ts-status"><text>{{ statusText }}</text><text>协议编号：{{ record.agreementNo }}</text><text>本人确认：{{ time(record.signedTime) }}</text><text v-if="record.merchantSigner">店家确认人：{{ record.merchantSigner }}</text><text v-if="record.merchantSignedTime">店家处理时间：{{ time(record.merchantSignedTime) }}</text><text v-if="record.rejectReason">退回原因：{{ record.rejectReason }}</text></view>
      <button class="ts-secondary" :disabled="busy" @click="showRecord = !showRecord">{{ showRecord ? '收起原文' : '查看本次确认原文' }}</button>
      <text v-if="showRecord" class="ts-document" selectable>{{ record.contentMasked }}</text>
      <button v-if="record.status === 'pending'" class="ts-primary" :disabled="busy || refreshing" @click="refresh">{{ refreshing ? '正在刷新…' : '刷新店家核对进度' }}</button>
      <button v-else-if="record.status === 'rejected' && doc.status === 'store_confirmed'" class="ts-primary" @click="editing = true">修改填写内容并重新确认</button>
      <button v-else-if="record.status === 'confirmed'" class="ts-primary" @click="$emit('next')">双方已确认，继续到店准备</button>
    </template>
    <view v-else-if="preview" class="ts-review-mask">
      <view class="ts-review">
        <text class="ts-title">确认完整协议</text>
        <text class="ts-hint">请核对填写信息及条款。身份证号已脱敏，完整号码会加密保存。</text>
        <k-agreement-reader :content-key="preview.hash" :text="preview.text" height="calc(85vh - 260px)" smooth-scroll :complete-label="agree ? '已读完，已勾选同意' : '已读完，请在下方勾选同意'" @read="onPreviewRead" />
        <reading-consent :checked="agree" :disabled="busy || !previewRead" label="我已阅读并同意以上完整协议，确认填写信息真实准确。" @change="agree = $event" />
        <text v-if="error" class="ts-error" role="alert">{{ error }}</text>
        <view class="ts-actions">
          <button class="ts-secondary" :disabled="busy" @click="discardPreview">返回修改</button>
          <button class="ts-primary" :disabled="busy || !previewRead || !agree" @click="submit">{{ busy ? '正在提交…' : !previewRead ? '请先读完协议' : !agree ? '请先勾选同意' : '提交店家核对' }}</button>
        </view>
      </view>
    </view>
    <template v-else>
      <view v-if="storeBlocker" class="ts-wait" role="status">
        <text class="ts-wait-title">等待店家补全资料</text>
        <text>{{ storeBlocker }}</text>
        <button class="ts-copy" @click="copyAddressHelp">复制给店家的补填说明</button>
        <view class="ts-actions">
          <button v-if="canCall" class="ts-secondary" @click="callStore">联系店家</button>
          <button class="ts-primary" :disabled="refreshing" @click="refresh">{{ refreshing ? '正在刷新…' : '刷新门店资料' }}</button>
        </view>
        <text v-if="refreshMessage" class="ts-feedback">{{ refreshMessage }}</text>
      </view>
      <text v-else-if="refreshMessage" class="ts-ready" role="status">{{ refreshMessage }}</text>
      <text class="ts-section">甲方：本人信息</text>
      <text class="ts-name-note">请填写本人身份证上的中文姓名。报名时用过昵称也可直接签署，无需重新报名。原报名资料和昵称会保留。</text>
      <label v-for="f in personalFields" :key="f.key" class="ts-field">
        <text>{{ f.label }} <text class="ts-required">*</text></text>
        <input v-model="form[f.key]" :type="f.key === 'idNo' ? 'idcard' : 'text'" :maxlength="f.max" :disabled="busy" :placeholder="f.hint" :aria-label="f.label" />
      </label>
      <label class="ts-field"><text>需告知的健康状况 <text class="ts-required">*</text></text><textarea v-model="form.health" maxlength="500" :disabled="busy" placeholder="与本次出行、协助工作相关的情况，无特殊情况请写无" aria-label="需告知的健康状况" auto-height /></label>
      <checkbox-group @change="form.familyInformed = $event.detail.value.includes('family')"><label class="ts-check"><checkbox value="family" :checked="form.familyInformed" :disabled="busy" color="#966331" /><text>我已告知家属本次旅行安排，并已告知紧急联系人其姓名和电话将用于本次出行的紧急联系。</text></label></checkbox-group>
      <text class="ts-section">乙方：本次报名店家</text>
      <view class="ts-store">
        <view v-for="f in storeFields" :key="f.key" class="ts-store-row"><text>{{ f.label }}</text><text selectable :class="{ 'ts-missing': missingLabels.includes(f.label) }">{{ missingLabels.includes(f.label) ? '待店家补充' : storeInfo[f.key] }}</text></view>
      </view>
      <text class="ts-section">视频沟通内容核对</text>
      <text class="ts-hint">视频沟通中所述的住宿、工作内容、工时、餐食，是否与平台展示一致？</text>
      <radio-group class="ts-radios" @change="form.consistent = $event.detail.value">
        <label class="ts-radio-option"><radio class="ts-radio-input" value="yes" :checked="form.consistent === 'yes'" :disabled="busy" /><k-icon name="circle" :art="form.consistent === 'yes' ? 'radio-on' : 'circle'" :size="18" /><text>是，一致</text></label>
        <label class="ts-radio-option"><radio class="ts-radio-input" value="no" :checked="form.consistent === 'no'" :disabled="busy" /><k-icon name="circle" :art="form.consistent === 'no' ? 'radio-on' : 'circle'" :size="18" /><text>不一致</text></label>
      </radio-group>
      <label v-if="form.consistent === 'no'" class="ts-field"><text>具体差异 <text class="ts-required">*</text></text><textarea v-model="form.differences" maxlength="1000" :disabled="busy" placeholder="写明何处不同，店家将核对后确认或退回" aria-label="具体差异" auto-height /></label>
      <view class="ts-platform"><text>丙方：袋鼠全球青年</text><text>提前通知：2天 · 免费续住：2天</text><text>协议编号和确认日期由系统生成。平台记录在线确认，不生成印章。</text></view>
      <checkbox-group @change="form.privacyAgreed = $event.detail.value.includes('privacy')"><label class="ts-check"><checkbox value="privacy" :checked="form.privacyAgreed" :disabled="busy" color="#966331" /><text>同意平台为本次协议确认及出行安全处理所填身份证、健康状况和联系方式，并向本次店家的授权处理人展示必要信息；完整身份证加密保存、页面脱敏显示。</text></label></checkbox-group>
      <view v-if="storeBlocker" class="ts-wait ts-wait--end">
        <text class="ts-wait-title">暂时无法预览协议</text>
        <text>{{ storeBlocker }} 刷新会保留本页已填内容。</text>
        <view class="ts-actions">
          <button v-if="canCall" class="ts-secondary" @click="callStore">联系店家</button>
          <button class="ts-primary" :disabled="refreshing" @click="refresh">{{ refreshing ? '正在刷新…' : '刷新门店资料' }}</button>
        </view>
        <text v-if="refreshMessage" class="ts-feedback" role="status">{{ refreshMessage }}</text>
      </view>
      <view v-else-if="doc.status !== 'store_confirmed'" class="ts-wait">
        <text>{{ unavailableReason }}</text>
        <button class="ts-secondary" :disabled="refreshing" @click="refresh">{{ refreshing ? '正在刷新…' : '刷新报名状态' }}</button>
      </view>
      <template v-else>
        <text v-if="refreshMessage" class="ts-ready" role="status">{{ refreshMessage }}</text>
        <button class="ts-primary" :disabled="busy || refreshing" @click="makePreview">{{ busy ? '正在生成…' : '预览完整协议' }}</button>
      </template>
    </template>
    <text v-if="error && !preview" class="ts-error" role="alert">{{ error }}</text>
    <view v-if="!preview && doc.history?.length > 1" class="ts-history"><text class="ts-section">历次确认记录</text><button v-for="h in doc.history" :key="h.contractId" class="ts-secondary" :disabled="busy" @click="readHistory(h.contractId)">{{ h.agreementNo }} · {{ h.status === 'rejected' ? '已退回' : h.status === 'confirmed' ? '双方已确认' : '待店家核对' }}</button><text v-if="historyText" class="ts-document" selectable>{{ historyText }}</text></view>
  </view>
</template>
<script setup>
import ReadingConsent from './reading-consent.vue'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import { experience } from '@/common/experience.js'
import { get, post } from '@/common/request.js'
import { errText } from '@/common/ui.js'
const props = defineProps({ appId: [String, Number], doc: Object, beforeSign: Function, reload: Function })
const emit = defineEmits(['refresh', 'next', 'storeHint'])
const emptyForm = () => ({ name: '', idNo: '', phone: '', emergencyName: '', emergencyPhone: '', health: '', familyInformed: false, consistent: '', differences: '', privacyAgreed: false })
const form = reactive(emptyForm())
const previewRead = ref(false)
function onPreviewRead(value) { previewRead.value = value; if (!value) agree.value = false }
const busy = ref(false), error = ref(''), preview = ref(null), agree = ref(false), editing = ref(false), showRecord = ref(false), historyText = ref(''), savedDoc = ref(null)
const doc = computed(() => savedDoc.value || props.doc)
const record = computed(() => doc.value?.record)
const statusText = computed(() => ['withdrawn', 'terminated', 'review_rejected'].includes(doc.value?.status) && record.value?.status !== 'confirmed' ? '本次报名已结束，协议不再继续确认' : ({ pending: '本人已确认，等待店家核对', rejected: '店家退回，请修改后重新确认', confirmed: '双方已确认' }[record.value?.status] || ''))
const api = () => '/app/application/' + props.appId + '/volunteer-contract'
const personalFields = [{ key: 'name', label: '本人姓名', hint: '填写身份证上的中文姓名，不填昵称', max: 16 }, { key: 'idNo', label: '完整身份证号', hint: '填写本人18位身份证号，末位可为X', max: 24 }, { key: 'phone', label: '本人联系电话', hint: '填写可联系到本人的号码', max: 24 }, { key: 'emergencyName', label: '紧急联系人姓名', hint: '填写真实姓名', max: 32 }, { key: 'emergencyPhone', label: '紧急联系人电话', hint: '填写可接通的联系电话', max: 24 }]
const storeFields = [{ key: 'storeName', label: '店家签约名称' }, { key: 'storeAddress', label: '店家地址' }, { key: 'storeContact', label: '店家联系人' }, { key: 'storePhone', label: '店家联系电话' }]
const storeInfo = computed(() => doc.value?.defaults || {})
const missingLabels = computed(() => storeFields.filter(f => !String(storeInfo.value[f.key] || '').trim()).map(f => f.label))
const missingStoreInfo = computed(() => missingLabels.value.length > 0)
const unavailableReason = computed(() => ['withdrawn', 'terminated', 'review_rejected'].includes(doc.value?.status)
  ? '本次报名已结束，无法继续签署。' : '门店确认录用后才可签署，请先查看报名进度。')
const storeBlocker = computed(() => doc.value?.status === 'store_confirmed' && (!record.value || editing.value) && missingStoreInfo.value
  ? '还缺' + missingLabels.value.join('、') + (missingLabels.value.includes('店家地址')
    ? '。岗位工作地点不会自动填入协议，请联系店家或客服补齐门店详细地址后刷新。'
    : '。请联系店家补齐后刷新。') : '')
watch(storeBlocker, hint => emit('storeHint', hint), { immediate: true })
const refreshing = ref(false), refreshMessage = ref('')
let refreshId = 0
const callNumber = computed(() => String(storeInfo.value.storePhone || '').replace(/[ -]/g, ''))
const canCall = computed(() => /^\+?[0-9]{6,24}$/.test(callNumber.value))
function copyAddressHelp() {
  if (!storeBlocker.value) return
  const store = String(storeInfo.value.storeName || '').trim()
  const details = missingLabels.value.filter(label => label !== '店家地址')
  const address = missingLabels.value.includes('店家地址')
    ? '请在小程序商家工作台点「招募岗位」→「补填地址」，填好门店详细地址并确认。' : ''
  const contact = details.length ? '请联系管理员核实并补齐' + details.join('、') + '。' : ''
  uni.setClipboardData({
    data: (store ? '「' + store + '」' : '本店') + '的换工协议资料尚未补齐。' + address + contact +
      '保存后请告诉我，我点「刷新门店资料」继续签署。',
    fail: () => uni.showToast({ title: '复制失败，请重试', icon: 'none' })
  })
}
function callStore() {
  if (!canCall.value || !storeBlocker.value) return
  uni.makePhoneCall({
    phoneNumber: callNumber.value,
    fail: e => { if (!/cancel/i.test(e?.errMsg || '')) uni.showToast({ title: '电话暂时无法拨出，请通过消息联系店家', icon: 'none' }) }
  })
}
watch(() => props.doc?.defaults, d => {
  if (d && !form.phone) form.phone = d.phone || ''
}, { immediate: true })
watch(() => props.doc, () => { savedDoc.value = null })
const storeReadyMessage = '店家资料已齐，可继续填写并预览协议。'
watch([storeBlocker, () => props.doc?.status], ([hint, status], [previous, oldStatus]) => {
  refreshMessage.value = previous && !hint && status === oldStatus && status === 'store_confirmed' &&
    !missingStoreInfo.value && (!record.value || editing.value) ? storeReadyMessage : ''
}, { flush: 'sync' })
let revision = 0
function discardPreview() {
  revision++
  preview.value = null; previewRead.value = false; agree.value = false
  busy.value = false; error.value = ''
}
watch([() => props.appId, () => experience.account?.id], () => {
  discardPreview()
  refreshId++; refreshing.value = false; refreshMessage.value = ''
  Object.assign(form, emptyForm())
  savedDoc.value = null; historyText.value = ''; showRecord.value = false; editing.value = false
}, { flush: 'sync' })
watch([() => props.doc?.version, () => props.doc?.body, () => props.doc?.status, () => props.doc?.record?.contentHash,
  ...storeFields.map(f => () => props.doc?.defaults?.[f.key])], discardPreview, { flush: 'sync' })
onHide(() => { if (busy.value) discardPreview() })
onBeforeUnmount(() => { revision++; refreshId++ })
const time = value => String(value || '').replace('T', ' ').slice(0, 19)
const payload = () => ({
  ...form,
  name: form.name.replace(/\s/g, '').replace(/[•.．]/g, '·'),
  idNo: form.idNo.replace(/\s/g, '').toUpperCase()
})
watch([() => form.name, () => form.idNo], () => { error.value = '' }, { flush: 'sync' })
async function makePreview() {
  if (busy.value || refreshing.value || preview.value) return
  error.value = ''; agree.value = false; previewRead.value = false
  if (doc.value?.status !== 'store_confirmed') { error.value = unavailableReason.value; return }
  if (missingStoreInfo.value) { error.value = storeBlocker.value; return }
  const dataToCheck = payload()
  if (!dataToCheck.name || /[A-Za-z0-9]/.test(dataToCheck.name)) {
    error.value = '请在「本人姓名」填写身份证上的中文姓名，不要填昵称或证件号'
    return
  }
  for (const f of personalFields) if (!String(form[f.key]).trim()) { error.value = '请填写' + f.label; return }
  if (!form.health.trim()) { error.value = '请填写健康状况，无特殊情况请写“无”'; return }
  if (!form.familyInformed) { error.value = '请先确认已告知家属及紧急联系人'; return }
  if (!form.consistent) { error.value = '请选择视频沟通内容是否一致'; return }
  if (form.consistent === 'no' && !form.differences.trim()) { error.value = '请说明视频沟通中不一致的内容'; return }
  if (!form.privacyAgreed) { error.value = '请阅读并确认个人信息处理说明'; return }
  busy.value = true
  const scope = revision
  try {
    const data = (await post(api() + '/preview', dataToCheck)).data
    if (scope !== revision) return
    if (!data?.hash || !String(data.text || '').trim()) throw new Error('协议正文未加载，请重试')
    preview.value = data
  } catch (e) { if (scope === revision) error.value = errText(e, '预览失败，请重试') }
  finally { if (scope === revision) busy.value = false }
}
async function submit() {
  if (busy.value || !previewRead.value || !agree.value || !preview.value) return
  busy.value = true; error.value = ''
  const scope = revision
  try {
    if (props.beforeSign && !await props.beforeSign()) return
    if (scope !== revision) return
    const data = (await post(api() + '/sign', { ...payload(), agree: true, hash: preview.value.hash })).data
    if (scope !== revision) return
    savedDoc.value = data
    form.idNo = ''; preview.value = null; agree.value = false; editing.value = false; emit('refresh')
  } catch (e) {
    if (scope !== revision) return
    error.value = errText(e, '提交失败，请重试')
    if (e?.code === 409) { preview.value = null; agree.value = false; emit('refresh') }
  } finally { if (scope === revision) busy.value = false }
}
async function refresh() {
  if (refreshing.value || busy.value) return
  if (!props.reload) { emit('refresh'); return }
  const seq = ++refreshId
  refreshing.value = true; refreshMessage.value = ''; error.value = ''
  try {
    const updated = await props.reload()
    if (seq !== refreshId || !updated) return
    if (updated.status === 'store_confirmed' && (!updated.record || editing.value)) {
      refreshMessage.value = storeFields.some(f => !String(updated.defaults?.[f.key] || '').trim())
        ? '已刷新，店家资料尚未补齐。' : storeReadyMessage
    }
  } catch (e) {
    if (seq === refreshId) error.value = errText(e, '刷新失败，请重试')
  } finally { if (seq === refreshId) refreshing.value = false }
}
async function readHistory(id) {
  if (busy.value) return
  const scope = revision
  busy.value = true; error.value = ''; historyText.value = ''
  try {
    const data = (await get(api() + '/records/' + id)).data
    if (scope === revision) historyText.value = data.contentMasked
  } catch (e) { if (scope === revision) error.value = errText(e, '读取失败') }
  finally { if (scope === revision) busy.value = false }
}
</script>
<style scoped>
.trip-sign{padding:20px 18px 40px;color:#40372d;font-size:15px;line-height:1.7}.ts-title{display:block;font-size:23px;font-weight:650}.ts-section{display:block;font-size:18px;font-weight:600;margin:28px 0 12px}.ts-hint{display:block;color:#756b5d;font-size:13px;margin:8px 0 14px}.ts-field{display:block;margin:16px 0}.ts-field>text{display:block;margin-bottom:7px}.ts-required{color:#a84b36}.ts-field input,.ts-field textarea{width:100%;box-sizing:border-box;padding:12px;background:#fffdf8;border:1px solid #d9cebe;border-radius:10px;font-size:15px;min-height:46px}.ts-field textarea{min-height:98px;line-height:1.7}.ts-check{display:flex;align-items:flex-start;font-size:13px;margin:18px 0;gap:6px}.ts-check checkbox{flex-shrink:0;transform:scale(.82);transform-origin:top left}.ts-check text{flex:1}.ts-radios{display:flex;gap:22px;flex-wrap:wrap;margin:15px 0}.ts-platform,.ts-status{padding:16px;background:#eee9dc;border-radius:12px;margin:20px 0}.ts-platform text,.ts-status text{display:block;overflow-wrap:anywhere}.ts-platform{font-size:13px}.ts-primary,.ts-secondary{font-size:15px;line-height:1.5;padding:13px 15px;border-radius:26px;margin:12px 0;min-height:48px}.ts-primary{background:#966331;color:#fffaf0}.ts-secondary{background:#eee8da;color:#76502c}.ts-primary[disabled],.ts-secondary[disabled]{background:#e4ddcf;color:#8a8174}.ts-document{display:block;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.9;font-size:14px;background:#fffdf8;padding:18px 14px;border:1px solid #e4dacb;border-radius:12px;margin:16px 0}.ts-error{display:block;color:#a53c2d;padding:12px 0;overflow-wrap:anywhere}.ts-history{margin-top:24px}
/* 2026-11-17 改版「小而精」：和签约页别的屏一个样子——页边距 12、标题 17 / 小节 15、输入框白底细边 10 圆角、提示块浅色 12 圆角不描边、
   主按钮暖棕渐变胶囊、次按钮白底细棕边。要本人填写的页面：输入框高度和输入字号不动。 */
.trip-sign{padding:8px 12px 32px;color:var(--k-ink);font-size:14px}
.ts-title{font-size:17px;font-weight:700}
.ts-section{font-size:16px;font-weight:700;line-height:22px;margin:16px 2px 8px}
.ts-hint{color:var(--k-muted);font-size:12px;margin:4px 2px 10px}
.ts-name-note{display:block;margin:8px 0 12px;padding:10px 12px;border-radius:10px;background:var(--k-red-soft);color:var(--k-ink2);font-size:13px;line-height:1.6}
.ts-field{margin:12px 0}
.ts-store{background:var(--k-paper);border-radius:10px;padding:3px 12px}
.ts-store-row{display:flex;justify-content:space-between;gap:16px;padding:9px 0;font-size:13px}
.ts-store-row+.ts-store-row{border-top:1px solid var(--k-line2)}
.ts-store-row text:first-child{flex-shrink:0;color:var(--k-muted)}
.ts-store-row text:last-child{text-align:right;overflow-wrap:anywhere}
.ts-field>text{margin:0 2px 6px;font-size:13px;color:var(--k-ink2)}
.ts-required{color:var(--k-alert)}
.ts-field input,.ts-field textarea{background:var(--k-paper);border-color:var(--k-line2)}
.ts-check{margin:14px 2px;font-size:12px;color:var(--k-ink2)}
.ts-radios{margin:10px 2px;font-size:14px}
.ts-radio-option{position:relative;display:inline-flex;align-items:center;gap:4px}
.ts-radio-input{position:absolute;inset:0;z-index:1;opacity:0}
.ts-radio-option:focus-within{outline:2px solid var(--k-red-line);outline-offset:2px}
.ts-platform,.ts-status{padding:12px;margin:12px 0;background:var(--k-paper);font-size:12px;color:var(--k-ink2)}
.ts-status{background:var(--k-red-soft);font-size:13px;color:var(--k-ink)}
.ts-primary,.ts-secondary{margin:10px 0;padding:11px 15px;min-height:44px;border-radius:22px;font-size:15px;font-weight:600}
.ts-primary{background:linear-gradient(135deg,#B5814D,#8E5E33);color:#fff}
.ts-secondary{background:var(--k-paper);box-shadow:inset 0 0 0 1px var(--k-red-line);color:var(--k-red-deep);font-weight:500}
.ts-primary[disabled]{background:linear-gradient(135deg,#B5814D,#8E5E33);box-shadow:none;color:#fff;opacity:.45}.ts-secondary[disabled]{background:var(--k-paper);box-shadow:inset 0 0 0 1px var(--k-red-line);color:var(--k-red-deep);opacity:.45}
.ts-primary::after,.ts-secondary::after{border:0}
.ts-document{padding:14px 12px;margin:12px 0;border:0;background:var(--k-paper);font-size:13px;line-height:1.85}
.ts-error{color:var(--k-alert);font-size:13px}
.ts-history{margin-top:20px}
.ts-wait{margin:14px 0 18px;padding:14px 16px;background:#fff5e6;border:1px solid #efddc3;border-radius:14px;font-size:13px;color:#754b29;line-height:1.6}
.ts-copy{display:block;width:100%;margin:6px 0 0;padding:6px 0;text-align:left;color:#804817;background:transparent;font-size:14px;line-height:24px;text-decoration:underline}
.ts-copy::after{border:0}
.ts-wait-title{display:block;margin-bottom:4px;font-weight:600;font-size:15px;color:var(--k-ink)}
.ts-missing,.ts-feedback{color:var(--k-alert)}
.ts-feedback,.ts-ready,.ts-error{display:block;margin:8px 0 0;font-size:13px}
.ts-ready{color:#426537}
.ts-actions{display:flex;align-items:center;gap:10px;margin-top:12px}
.ts-actions button{margin:0;flex:1;min-width:0;box-sizing:border-box;padding:10px 5px;font-size:14px;line-height:22px}
.ts-actions .ts-primary{flex:1.45}
.ts-review-mask{position:fixed;inset:0;z-index:980;background:rgba(0,0,0,.45);display:flex;align-items:flex-end}
.ts-review{box-sizing:border-box;width:100%;max-height:90vh;overflow:auto;overscroll-behavior:contain;border-radius:18px 18px 0 0;background:var(--k-paper);padding:16px 16px calc(16px + env(safe-area-inset-bottom))}
.ts-review .ts-title{font-size:17px;font-weight:600}
.ts-review .ts-hint{margin:4px 0 10px;font-size:12px}
.ts-review .ts-actions{position:sticky;bottom:0;margin-top:4px;background:var(--k-paper)}
@media(max-height:620px){.ts-review{padding:10px 12px calc(10px + env(safe-area-inset-bottom))}.ts-review .ts-actions{margin-top:6px}}
</style>
