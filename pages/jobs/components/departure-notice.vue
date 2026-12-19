<template>
  <view v-if="visible" class="ma">
    <view class="ma__mask" @click="close">
      <view class="ma__sheet" @click.stop>
        <view class="ma__head">
          <view class="ma__book"><k-icon name="book-open" :size="23" color="red" /></view>
          <view class="ma__heading">
            <text class="ma__title">{{ history ? '协议确认记录' : '行前安全须知' }}</text>
            <text v-if="doc && !history && !error" class="ma__store">报名门店 · {{ doc.storeName }}</text>
          </view>
          <button class="ma__close" aria-label="关闭" hover-class="k-press" :disabled="saving" @click="close"><k-icon name="x" :size="18" color="ink" /></button>
        </view>
        <view class="ma__scroll" :class="{ 'ma__scroll--reading': doc && !doc.accepted && !doc.draft && !history && !error }">
          <view v-if="loading" class="ma__state">正在读取协议…</view>
          <view v-else-if="error" class="ma__state"><text>{{ error }}</text><button class="ma__secondary" @click="retry">重新加载</button></view>
          <view v-else-if="history" class="ma__body">
            <text class="ma__hint">门店：{{ history.storeName }} · 确认人：{{ history.operatorName }}</text>
            <text class="ma__hint">确认时间：{{ history.confirmedAt }}</text>
            <rich-text :nodes="history.contentHtml" />
            <button class="ma__secondary" @click="history = null">返回当前协议</button>
          </view>
          <view v-else-if="doc" class="ma__body">
            <view v-if="doc.accepted && !doc.draft" class="ma__accepted">
              <k-icon name="circle-check" :size="18" color="green" />
              <text>已确认本次行前须知，无需再次勾选</text>
            </view>
            <k-agreement-reader v-else-if="!doc.draft" departure :read-seconds="3" :content-key="doc.version" :html="noticeHtml" height="calc(87vh - 241px - env(safe-area-inset-bottom))" smooth-scroll :complete-label="agreed ? '已勾选同意' : '请在下方勾选同意'" @read="markRead" />
            <view v-if="doc.records?.length" class="ma__records">
              <text class="ma__title">我的确认记录</text>
              <view v-for="record in doc.records" :key="record.id" class="ma__record" @click="readRecord(record.id)"><text>{{ record.confirmedAt }}</text><view class="ma__more"><text class="ma__link">查看原文</text><k-icon name="chevron-right" :size="12" color="red" /></view></view>
            </view>
            <view v-if="doc.accepted || doc.draft" class="ma__original">
              <text class="ma__title">须知全文</text>
              <rich-text :nodes="noticeHtml" />
            </view>
          </view>
        </view>
        <view v-if="!loading && !error && doc && !history" class="ma__foot">
          <text v-if="notice" class="ma__notice">{{ notice }}</text>
          <template v-if="doc.draft"><text class="ma__notice">协议草稿，尚未生效；定稿发布后再阅读确认。</text><button class="ma__secondary" @click="close">关闭</button></template>
          <template v-else-if="!doc.accepted">
            <reading-consent :checked="agreed" :disabled="saving || !readComplete" :label="'我已阅读并同意《' + doc.title + '》'" @change="agreed = $event" />
            <button class="ma__primary" hover-class="k-press" :disabled="!readComplete || !agreed || saving" @click="accept">{{ saving ? '正在保存…' : !readComplete ? '阅读后确认' : '确认同意' }}</button>
          </template>
          <template v-else>
            <text v-if="returnHint" class="ma__notice">{{ returnHint }}</text>
            <button class="ma__primary" @click="finish(true)">{{ returnLabel || '完成' }}</button>
          </template>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import ReadingConsent from './reading-consent.vue'
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { get, post } from '@/common/request.js'
import { errText } from '@/common/ui.js'
import { experience } from '@/common/experience.js'
const props = defineProps({ appId: [String, Number], autoPrompt: Boolean, showStatus: Boolean, returnLabel: String, returnHint: String })
const api = () => '/app/application/' + props.appId + '/departure-notice'
const visible = ref(false), loading = ref(false), saving = ref(false), agreed = ref(false)
const readComplete = ref(false)
function markRead(value) { readComplete.value = value; if (!value) agreed.value = false }
const doc = ref(null), history = ref(null), error = ref(''), notice = ref('')
// 只为没有自定义样式的段落和标题补排版，原始正文、版本号和签署记录不变。
const noticeHtml = computed(() => (doc.value?.html || '').replace(/<(h[1-6]|p|strong)(\s[^<>]*)?>/gi, (tag, key, attrs='') => {
  if (/\bstyle\s*=/i.test(attrs)) return tag
  const name=key.toLowerCase()
  const style=name==='p' ? 'margin:0 0 12px' : name==='strong' ? 'font-weight:600;color:#814b23'
    : 'font-size:16px;line-height:1.55;color:#55351f;font-weight:650;margin:0 0 12px'
  return '<'+key+attrs+' style="'+style+'">'
}))
let generation = 0, pending = null, recordId = null
function finish(value) { visible.value = false; const resolve = pending; pending = null; if (resolve) resolve(value) }
function close() {
  if (saving.value) return
  generation++
  loading.value = false
  finish(false)
}
async function load() {
  const seq = ++generation
  saving.value = false
  doc.value = null; history.value = null; recordId = null; agreed.value = false; readComplete.value = false; error.value = ''; loading.value = true
  try {
    if (!props.appId) throw new Error('请从具体报名进入')
    const d = (await get(api())).data
    if (seq !== generation) return false
    if (!d?.html || !d?.version) throw new Error('协议内容未加载，请重试')
    doc.value = d; return true
  } catch (e) { if (seq === generation) error.value = errText(e, '协议读取失败，请重试'); return false }
  finally { if (seq === generation) loading.value = false }
}
// 签署页只预取状态。实际确认仍重新核对当前报名和协议版本。
watch([() => props.showStatus, () => props.appId, () => experience.account?.id, () => experience.mode], async ([enabled, id]) => {
  if (!enabled || !id || visible.value || loading.value || saving.value) return
  const seq = generation
  try {
    const d = (await get(api())).data
    if (seq === generation && d?.html && d.version) doc.value = d
  } catch { /* 确认时仍重新读取，可在弹层内重试 */ }
}, { immediate: true })
async function open() {
  if (visible.value || pending || saving.value || loading.value) return
  visible.value = true; notice.value = ''; await load()
}
async function confirm() {
  if (pending || saving.value || loading.value) return false
  notice.value = ''
  const reading = load(), seq = generation
  const ready = await reading
  if (seq !== generation) return false
  if (!ready) { visible.value = true; return false }
  if (doc.value.draft || doc.value.accepted) return true
  visible.value = true
  return new Promise(resolve => { pending = resolve })
}
async function accept() {
  if (!readComplete.value || !agreed.value || saving.value || !doc.value || doc.value.accepted || doc.value.draft || loading.value) return
  saving.value = true; const seq = generation
  try {
    const d = (await post(api() + '/accept', { agreed: true, version: doc.value.version })).data
    if (seq !== generation) return
    if (!d?.accepted) throw new Error('确认未保存，请重试')
    doc.value = d; finish(true)
  } catch (e) {
    if (seq !== generation) return
    if (e.code === 409) { if (await load()) notice.value = '协议已更新，请重新阅读并勾选。' }
    else notice.value = errText(e, '确认失败，请重试')
  } finally { if (seq === generation) saving.value = false }
}
async function readRecord(id) {
  if (saving.value) return
  const seq = ++generation; recordId = id; loading.value = true; error.value = ''; markRead(false)
  try { const d = (await get(api() + '/records/' + id)).data; if (seq === generation) history.value = d }
  catch (e) { if (seq === generation) error.value = errText(e, '记录读取失败，请重试') }
  finally { if (seq === generation) loading.value = false }
}
function retry() { return recordId ? readRecord(recordId) : load() }
watch([() => props.appId, () => experience.account?.id, () => experience.mode], () => {
  generation++
  finish(false)
  doc.value = null; history.value = null; loading.value = false; saving.value = false
  markRead(false)
}, { flush: 'sync' })
// 进入确认信息时主动提示。已确认的同一报名和版本静默跳过。
watch([() => props.autoPrompt, () => props.appId], ([enabled, id], previous) => {
  if (enabled && id && !visible.value) confirm()
  else if (!enabled && previous?.[0]) close()
}, { immediate: true })
onBeforeUnmount(() => { generation++; finish(false) })
defineExpose({ confirm, open })
</script>

<style scoped>
.ma { color:var(--k-ink); font-size:14px; }
.ma__mask { position:fixed; inset:0; z-index:999; background:rgba(42,33,24,.45); display:flex; align-items:flex-end; }
.ma__sheet { width:100%; height:87vh; background:var(--k-paper); border-radius:24px 24px 0 0; display:flex; flex-direction:column; padding-bottom:env(safe-area-inset-bottom); box-sizing:border-box; overflow:hidden; }
.ma__head { display:flex; align-items:center; gap:12px; flex-shrink:0; padding:18px 14px 13px 20px; background:linear-gradient(110deg,#fff3dc,#fffaf3); }
.ma__heading { min-width:0; flex:1; }
.ma__title { display:block; font-size:16px; font-weight:650; line-height:1.4; }
.ma__head .ma__title { font-size:19px; letter-spacing:.4px; color:#4c321d; }
.ma__book { display:flex; align-items:center; justify-content:center; flex-shrink:0; width:42px; height:42px; background:#fffdf8; border-radius:14px; }
.ma__close { margin:0; width:44px; height:44px; padding:0; border-radius:50%; background:transparent; display:flex; align-items:center; justify-content:center; }
.ma__store { display:block; margin-top:3px; font-size:12px; line-height:18px; color:#835e3e; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.ma__hint { display:block; margin:3px 0 8px; color:var(--k-muted); font-size:13px; }
.ma__scroll { flex:1; height:0; min-height:0; overflow:auto; overscroll-behavior:contain; }
.ma__body { padding:14px 20px 20px; line-height:1.82; overflow-wrap:anywhere; }
.ma__scroll--reading .ma__body { padding-top:0; padding-bottom:8px; }
.ma__state { padding:38px 22px; text-align:center; line-height:1.8; }
.ma__foot { flex-shrink:0; border-top:1px solid #f1e8dd; padding:8px 20px 13px; box-shadow:0 -6px 20px rgba(96,66,38,.04); }
.ma__primary,.ma__secondary { border-radius:15px; font-size:15px; font-weight:600; line-height:46px; margin-top:7px; }
.ma__primary { background:linear-gradient(110deg,#b07845,#89522c); color:#fff; }
.ma__primary[disabled] { color:#8a725c; background:#f2e9dc; opacity:1; }
.ma__secondary { background:#fff6e9; color:var(--k-red-deep); }
.ma__primary::after,.ma__secondary::after,.ma__close::after { border:0; }
.ma__link { color:var(--k-red-deep); padding:8px 0; }
.ma__records,.ma__original { margin-top:16px; padding-top:14px; border-top:1px solid var(--k-line); }
.ma__record { display:flex; justify-content:space-between; align-items:center; gap:10px; font-size:13px; padding:8px 0; }
.ma__more { flex-shrink:0; display:flex; align-items:center; gap:2px; }
.ma__notice { display:block; color:var(--k-alert); font-size:12px; margin-bottom:8px; }
.ma__accepted { display:flex; align-items:center; gap:8px; margin:12px 0; padding:12px; background:#edf4e6; color:#426537; border-radius:12px; font-weight:600; }
.ma__original .ma__title { margin-bottom:10px; }
@media(max-height:650px) {
  .ma__head { padding-top:10px; padding-bottom:9px; }
  .ma__foot { padding-top:4px; padding-bottom:8px; }
}
@media(max-width:359px) {
  .ma__body,.ma__foot { padding-left:15px; padding-right:15px; }
}

</style>
