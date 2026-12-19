<template>
  <!-- 12-04 主人：换工主理人采访上传——拍完的义工采访在这里提交，审核通过自动进小程序店铺页展示，自动发奖励到钱包 -->
  <view class="k-page staff-surface si">
    <k-topbar title="义工采访上传" back />
    <view class="k-body si-body">
      <view class="si-intro">
        <text class="si-intro__t">义工采访视频模板</text>
        <view :class="{ 'sample-space--open': exampleClock.expanded }">
          <view :class="{ 'sample-stage--open': exampleClock.expanded }">
            <video v-if="templateVideo !== null" :id="exampleVid" class="si-example" :src="absUrl(templateVideo || '/profile/interview-templates/volunteer-7dc2e3d1.mp4')"
              :controls="!!exampleClock.fullscreen" :show-progress="true" :show-fullscreen-btn="true" :enable-progress-gesture="true" show-center-play-btn object-fit="contain"
              @timeupdate="syncExample" @loadedmetadata="syncExample" @fullscreenchange="syncExample" @play="syncExample" @pause="syncExample" @ended="syncExample" @error="syncExample" />
            <view class="sample-action-row">
              <k-interview-controls v-if="templateVideo !== null" :key="templateVideo" :clock="exampleClock" :original-duration="templateVideo ? 0 : 301.5" @control="playback" />
            </view>
          </view>
        </view>
      </view>
      <view class="si-intro">
        <text class="si-intro__t">文字提问模板</text>
        <InterviewHandbook />
      </view>
      <view class="si-intro">
        <text class="si-intro__t">上传素材</text><text class="si-intro__p">选择受访义工所在门店，上传真实采访。每条经总部审核通过的采访奖励 5 元，展示在该店的「过往义工采访」。支持 5 分钟、300 MB 内的 MP4 或 MOV。</text>
      </view>

      <view v-if="previewOnly" class="si-state">当前城市暂无可管理门店，可先查看拍摄模板。门店开通并授权后即可选择门店上传。</view>
      <view v-else-if="error" class="si-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !stores.length" class="si-state">正在读取…</view>
      <view v-else-if="!stores.length" class="si-state">你名下还没有店铺，签约后的店会出现在这里</view>

      <view v-for="s in (previewOnly ? [] : stores)" :key="s.storeId" class="si-card">
        <view class="si-card__head">
          <image v-if="s.cover" class="si-card__img" :src="absUrl(s.cover)" mode="aspectFill" />
          <view v-else class="si-card__img si-card__img--empty"><k-icon name="store" :size="18" color="muted" /></view>
          <view class="si-card__copy">
            <text class="si-card__name">{{ s.storeName }}</text>
            <text v-if="s.latest && s.latest.createTime" class="si-card__meta">最近提交 {{ s.latest.createTime }}</text>
            <text v-if="rewardDue(s) && rewardOf(s) > 0" class="si-card__meta si-card__reward">审核通过奖 {{ rewardOf(s) }} 元</text>
          </view>
          <text class="si-chip" :class="'si-chip--' + chip(s).tone">{{ chip(s).text }}</text>
        </view>
        <view v-if="s.latest && s.latest.status === 'rejected'" class="si-reject">
          <text class="si-reject__t">驳回原因</text>
          <text class="si-reject__p">{{ s.latest.rejectReason || '未写原因，可以联系总部' }}</text>
        </view>
        <view class="si-card__acts">
          <!-- 同一家店只能有一条在审核：自己传的可以撤回；别人传的只能等审核结果 -->
          <button v-if="s.latest && s.latest.status === 'pending' && s.latest.canWithdraw" class="si-btn si-btn--ghost" :disabled="busy" @click="withdraw(s)">撤回</button>
          <text v-else-if="s.latest && s.latest.status === 'pending'" class="si-wait">同事传的采访正在审核</text>
          <button v-else class="si-btn" :disabled="busy" @click="upload(s)">{{ s.hasInterview || (s.latest && s.latest.status === 'rejected') ? '重新上传' : '上传采访' }}</button>
        </view>
      </view>
    </view>

    <view v-if="progress !== null" class="si-mask">
      <view class="si-mask__box">
        <text class="si-mask__t">{{ progress < 100 ? '正在上传视频' : '正在提交' }}</text>
        <view class="si-bar"><view class="si-bar__fill" :style="{ width: progress + '%' }" /></view>
        <text class="si-mask__p">{{ progress }}%，请不要离开这个页面</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, getCurrentInstance } from 'vue'
import { currentStaffStore, ensureSession, getMessageScopeKey } from '@/common/experience.js'
import { pendingStaffScope } from '@/common/staff-scope.js'
import InterviewHandbook from './components/interview-handbook.vue'
import { sampleClock, controlSample } from '@/common/interview-playback.js'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { toast } from '@/common/screen.js'
import { errText, prompt, confirm } from '@/common/ui.js'
import { absUrl } from '@/common/upload.js'
import { apiInterviewStores, apiSubmitInterview, apiWithdrawInterview, chooseAndUploadInterview, interviewChip } from './host-api.js'

const stores = ref([])
const previewOnly = computed(() => currentStaffStore.value?.roleCode === 'manager' && pendingStaffScope(currentStaffStore.value))
let loadedScope = ''
const reward = ref(5)
// 首次读取后再加载视频，避免总部已替换模板时提前请求默认原片。
const templateVideo = ref(null)
const instance = getCurrentInstance()
const exampleVid = 'volunteer-interview-' + (instance?.uid || 0)
const exampleClock = ref({})
function syncExample(e) { exampleClock.value = sampleClock(exampleClock.value, e) }
function playback(action) { controlSample(uni.createVideoContext(exampleVid, instance?.proxy), action, exampleClock) }
const loading = ref(false)
const error = ref('')
const busy = ref(false)
const progress = ref(null)
const chip = interviewChip
// 奖励金额按店铺所在城市定（后台可按城市改），每家店单独给；老服务器只给了顶上的一个数
const rewardOf = (s) => Number(s.rewardYuan != null ? s.rewardYuan : reward.value) || 0
// 下一条审核通过还发不发奖励：服务端按「每店只奖一次」开关和这家店领过没有算好（rewardDue）；老服务器没这个字段，按没展示过采访估
const rewardDue = (s) => (typeof s.rewardDue === 'boolean' ? s.rewardDue : !s.hasInterview)

// 只认最后一次读取：选完视频回到页面时（onShow）发出的读取可能比提交后的那次晚到，不能把刚提交的「待审核」盖回去、又露出上传按钮
let loadSeq = 0
async function load() {
  const my = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    if (my !== loadSeq) return
    const scope = getMessageScopeKey()
    if (scope !== loadedScope) {
      loadedScope = scope
      stores.value = []
      templateVideo.value = null
      exampleClock.value = {}
    }
    if (previewOnly.value) {
      stores.value = []
      templateVideo.value = ''
      return
    }
    const d = (await apiInterviewStores()) || {}
    if (my !== loadSeq || scope !== getMessageScopeKey() || previewOnly.value) return
    const url = String(d.templateVideo || '').trim()
    if (templateVideo.value !== url) exampleClock.value = {}
    templateVideo.value = url
    stores.value = d.stores || []
    if (d.rewardYuan !== undefined && d.rewardYuan !== null) reward.value = d.rewardYuan
  } catch (e) {
    if (my === loadSeq) error.value = errText(e, '读取失败，请重试')
  } finally {
    if (my === loadSeq) loading.value = false
  }
}

async function upload(s) {
  if (previewOnly.value || loadedScope !== getMessageScopeKey()) return toast('请先刷新门店授权')
  const scope = loadedScope
  if (busy.value) return
  busy.value = true
  try {
    progress.value = 0
    const v = await chooseAndUploadInterview((p) => { progress.value = p })
    if (!v) return
    progress.value = null
    // 点「取消」= 这次不提交（视频传上去了，但不进审核）；选填留空点「确定」照常提交；超过 100 字带着原文再问一次，不悄悄截掉
    let text = ''
    for (;;) {
      const note = await prompt(text.length > 100 ? `说明最多 100 字（现在 ${text.length} 字）` : '采访说明（选填）', { value: text, placeholder: '例如：义工小林讲工作、吃住和店里氛围；不写直接点确定' })
      if (note === null || note === undefined) return toast('已取消，没有提交')
      text = String(note).trim()
      if (text.length <= 100) break
    }
    progress.value = 100
    if (previewOnly.value || scope !== getMessageScopeKey()) return toast('身份已变化，请重新选择门店')
    await apiSubmitInterview({ storeId: s.storeId, video: v.url, cover: v.cover || '', seconds: v.seconds, note: text })
    toast('已提交，等总部审核', 'success')
    await load()
  } catch (e) {
    uni.showModal({ title: '没能提交', content: errText(e, '上传失败，请重试'), showCancel: false })
  } finally {
    progress.value = null
    busy.value = false
  }
}

async function withdraw(s) {
  if (previewOnly.value || loadedScope !== getMessageScopeKey()) return toast('请先刷新门店授权')
  const scope = loadedScope
  if (busy.value || !(await confirm('撤回这条采访？撤回后可以重新上传。'))) return
  if (previewOnly.value || scope !== getMessageScopeKey()) return toast('身份已变化，请重新选择门店')
  busy.value = true
  try {
    await apiWithdrawInterview(s.latest.subId)
    toast('已撤回')
    await load()
  } catch (e) {
    toast(errText(e, '撤回失败'))
  } finally {
    busy.value = false
  }
}

onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@use "../../common/interview-stage.css";
.si-body { padding: 10px 12px 40px; }
.si-intro { padding: 12px; border-radius: 12px; background: var(--k-paper); margin-bottom: 10px; }
.si-intro__t { display: block; font-size: 15px; font-weight: 600; color: var(--k-ink); }
.si-intro__p { display: block; margin-top: 6px; font-size: 12px; line-height: 1.7; color: var(--k-ink2); }
.si-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 28px 16px; border-radius: 12px; background: var(--k-paper); font-size: 14px; color: var(--k-ink2); text-align: center; }
.si-state button { height: 32px; margin: 0; padding: 0 14px; border: 1px solid var(--k-red-line); border-radius: 999px; background: var(--k-paper); color: var(--k-red-deep); font-size: 13px; line-height: 30px; }
.si-card { padding: 12px; border-radius: 12px; background: var(--k-paper); margin-bottom: 8px; }
.si-card__head { display: flex; align-items: center; gap: 10px; }
.si-card__img { width: 48px; height: 48px; border-radius: 8px; flex-shrink: 0; background: #F5F1EB; }
.si-card__img--empty { display: flex; align-items: center; justify-content: center; }
.si-card__copy { flex: 1; min-width: 0; }
.si-card__name { display: block; font-size: 15px; font-weight: 600; color: var(--k-ink); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.si-card__meta { display: block; margin-top: 2px; font-size: 12px; color: var(--k-muted); }
.si-chip { flex-shrink: 0; height: 20px; padding: 0 7px; border-radius: 5px; font-size: 11px; font-weight: 500; line-height: 20px; background: #F5F1EB; color: var(--k-ink2); }
.si-chip--pending { background: var(--k-ochre-soft); color: var(--k-ochre-deep); }
.si-chip--rejected { background: var(--k-alert-soft); color: var(--k-alert); }
.si-chip--approved { background: var(--k-green-soft); color: var(--k-green); }
.si-reject { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: var(--k-alert-soft); }
.si-reject__t { display: block; font-size: 12px; font-weight: 600; color: var(--k-alert); }
.si-reject__p { display: block; margin-top: 2px; font-size: 13px; line-height: 1.6; color: var(--k-alert); }
.si-card__acts { display: flex; justify-content: flex-end; align-items: center; margin-top: 10px; }
.si-card__reward { color: var(--k-ochre-deep); }
.si-wait { font-size: 12px; color: var(--k-muted); }
.si-btn { height: 34px; margin: 0; padding: 0 16px; border: 0; border-radius: 999px; background: linear-gradient(135deg, #B5814D, #8E5E33); color: #fff; font-size: 13px; font-weight: 600; line-height: 34px; }
.si-btn--ghost { background: var(--k-paper); border: 1px solid var(--k-red-line); color: var(--k-red-deep); line-height: 32px; }
.si-btn[disabled] { opacity: .45; }
.si-mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 50; display: flex; align-items: center; justify-content: center; background: rgba(40, 32, 24, .45); }
.si-mask__box { width: 260px; padding: 18px 16px; border-radius: 14px; background: var(--k-paper); text-align: center; }
.si-mask__t { display: block; font-size: 15px; font-weight: 600; color: var(--k-ink); }
.si-bar { height: 6px; margin: 12px 0 8px; border-radius: 3px; background: #EFE8DF; overflow: hidden; }
.si-bar__fill { height: 100%; border-radius: 3px; background: linear-gradient(90deg, #B5814D, #8E5E33); }
.si-mask__p { display: block; font-size: 12px; color: var(--k-ink2); }
.si-example { display: block; width: 100%; height: 800rpx; max-height: 56vh; margin: 10px auto 0; background: #241e1a; border-radius: 10px; }
.si-intro__p+.si-intro__t { margin-top: 16px; }
</style>
