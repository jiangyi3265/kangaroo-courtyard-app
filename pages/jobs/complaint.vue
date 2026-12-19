<template>
  <!-- 12-04 主人：用户投诉店铺——这家店的换工主理人和袋鼠总部同时收到，由换工主理人去处理；下面列出自己投诉过的处理进度 -->
  <view class="k-page cp" :class="$userSurface">
    <k-topbar title="投诉这家店" back />
    <view class="k-body cp-body">
      <view class="cp-intro">
        <text class="cp-intro__t">{{ storeName || '这家店' }}</text>
        <text class="cp-intro__p">投诉会送到袋鼠总部，并通知负责这家店的人跟进；提交后下面会写最晚什么时候回复你，有进展会发消息告诉你。你留的电话不会给店家看到。</text>
      </view>

      <view class="cp-card">
        <text class="cp-label">遇到了什么问题</text>
        <view class="cp-cats">
          <view v-for="c in CATEGORIES" :key="c" class="cp-cat" :class="{ on: category === c }" hover-class="k-press" @click="category = c"><text>{{ c }}</text></view>
        </view>
        <text class="cp-label cp-label--gap">说说经过</text>
        <view class="cp-area-box">
          <textarea v-model="content" class="cp-area" :maxlength="500" placeholder="什么时候、发生了什么、希望怎么处理" placeholder-class="k-placeholder" />
          <text class="cp-count">{{ content.length }}/500</text>
        </view>
        <text class="cp-label cp-label--gap">照片（选填，最多 {{ PIC_MAX }} 张）</text>
        <view class="cp-pics">
          <view v-for="(pic, i) in pics" :key="pic.url" class="cp-pic">
            <image class="cp-pic__img" :src="pic.img" mode="aspectFill" @click="previewPic(i)" />
            <view class="cp-pic__del" @click.stop="pics.splice(i, 1)"><k-icon name="x" :size="12" color="white" /></view>
          </view>
          <view v-if="pics.length < PIC_MAX" class="cp-pic cp-pic--add" hover-class="k-press" @click="addPics"><k-icon name="image-plus" :size="22" color="red" /><text>{{ uploading ? '上传中' : '添加' }}</text></view>
        </view>
        <text class="cp-label cp-label--gap">联系电话（选填）</text>
        <input v-model="contact" class="cp-input" type="number" :maxlength="20" placeholder="想让当地主理人打电话给你就留个号码" placeholder-class="k-placeholder" />
        <text class="cp-hint">不留电话的话，处理进展只在这里和消息里告诉你</text>
        <button class="cp-submit" :disabled="submitting || !storeId" @click="submit">{{ submitting ? '提交中…' : '提交投诉' }}</button>
      </view>

      <view v-if="mineError" class="cp-mine cp-retry" hover-class="k-press" @click="loadMine"><text>我提交过的投诉没加载出来，点这里重试</text></view>
      <view v-if="mine.length" class="cp-mine">
        <text class="cp-mine__h">我提交过的投诉</text>
        <view v-for="m in mine" :key="m.complaintId" class="cp-item">
          <view class="cp-item__head">
            <text class="cp-item__store">{{ m.storeName || '店铺' }}</text>
            <text class="cp-chip" :class="'cp-chip--' + statusOf(m).tone">{{ statusOf(m).text }}</text>
          </view>
          <text class="cp-item__meta">{{ m.category }} · {{ m.createTime }}</text>
          <text v-if="m.status === 'new' && m.dueTime" class="cp-item__due">最晚 {{ String(m.dueTime).replace('T', ' ').slice(0, 16) }} 前会有人回复你</text>
          <text class="cp-item__content">{{ m.content }}</text>
          <view v-if="m.handleNote" class="cp-item__note"><text class="cp-item__note-k">处理进展</text><text>{{ m.handleNote }}</text></view>
          <!-- 12-06 第六批：处理不满意可以申请复核裁定（交本区上级负责人，没有时袋鼠总部），裁定结果是最终结果 -->
          <view v-if="m.ruling" class="cp-item__note cp-item__note--rule"><text class="cp-item__note-k">最终裁定：{{ RULINGS[m.ruling] || m.rulingLabel || '已裁定' }}<text v-if="m.rulingTime">（{{ String(m.rulingTime).replace('T', ' ').slice(0, 16) }}）</text></text><text>{{ m.rulingNote }}</text></view>
          <text v-else-if="m.escalated" class="cp-item__due">已申请复核裁定，上级负责人会尽快给你结果</text>
          <view v-else-if="m.canEscalate" class="cp-esc" hover-class="k-press" @click="escalate(m)"><text>对处理结果不满意？申请复核裁定</text></view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { go, toast, decodeQuery } from '@/common/screen.js'
import { get, post } from '@/common/request.js'
import { ensureSession, experience } from '@/common/experience.js'
import { modal, errText, prompt } from '@/common/ui.js'
import { absUrl, uploadTo, chooseImages } from '@/common/upload.js'
import R from '@/common/routes.js'

const CATEGORIES = ['服务态度', '安全卫生', '与描述不符', '收费问题', '其他']
const STATUS = {
  new: { text: '待处理', tone: 'pending' },
  handling: { text: '处理中', tone: 'pending' },
  resolved: { text: '已解决', tone: 'approved' },
  closed: { text: '已关闭', tone: 'none' }
}
const PIC_MAX = 6
const storeId = ref(0)
const storeName = ref('')
const category = ref('')
const content = ref('')
const contact = ref('')
const pics = ref([])
const uploading = ref(false)
const submitting = ref(false)
const mine = ref([])
const mineError = ref(false)
const RULINGS = { upheld: '投诉成立', partial: '部分成立', rejected: '投诉不成立' }
const statusOf = (m) => (m.ruling ? { text: '已裁定', tone: 'approved' } : STATUS[m.status] || { text: m.statusLabel || '已提交', tone: 'none' })
// 冷启动时第一次 onShow 可能比登录恢复早：等 onLoad 里恢复完再读，之后每次回到页面再刷新
let ready = false

onLoad(async (q) => {
  storeId.value = Number(q && q.storeId) || 0
  // 店名按端解码一次（H5 进页时已经解过，再解一次遇到「100%海边小店」这种带 % 的名字会出错，连投诉记录都读不出来）
  const qq = decodeQuery(q)
  storeName.value = qq.name ? String(qq.name) : ''
  await ensureSession()
  ready = true
  loadMine()
})
onShow(() => { if (ready) loadMine() })

// 只认最后一次读取：进页时的读取可能比提交后的那次晚到，不能把刚提交的投诉和回复期限抹掉
let mineSeq = 0
async function loadMine() {
  if (!experience.account) return
  const my = ++mineSeq
  try {
    const r = await get('/app/me/complaints')
    if (my !== mineSeq) return
    const d = r && r.data
    mine.value = Array.isArray(d) ? d : ((d && (d.rows || d.list)) || [])
    mineError.value = false
  } catch (e) {
    // 读不到时留着上次的列表，给个重试的入口
    if (my === mineSeq) mineError.value = true
  }
}

let escalating = false
async function escalate(m) {
  if (escalating) return
  // 先占住：弹窗还开着时再点一次不会再弹一套
  escalating = true
  try {
    const ok = await modal('申请复核裁定', '会交给本区上级负责人（没有时由袋鼠总部）重新看这件事并给出最终结论，裁定结果是最终结果。', { confirmText: '申请' })
    if (!ok.confirm) return
    const note = await prompt('哪里不满意', { placeholder: '比如：问题没解决、只回复没处理' })
    if (note === null) return
    if (!note) return toast('写一下哪里不满意')
    await post('/app/me/complaints/' + m.complaintId + '/escalate', { note: note.slice(0, 200) })
    toast('已申请，裁定结果会发消息告诉你')
    await loadMine()
  } catch (e) {
    toast(errText(e, '申请失败，请重试'))
    if (e && e.code === 409) loadMine()
  } finally {
    escalating = false
  }
}

async function askLogin() {
  const r = await modal('请先登录', '登录后才能提交投诉，方便我们联系你处理。', { confirmText: '去登录', cancelText: '稍后' })
  if (r.confirm) go(R.login)
}

async function addPics() {
  if (uploading.value) return
  if (!experience.account) return askLogin()
  const left = PIC_MAX - pics.value.length
  if (left <= 0) return toast(`最多 ${PIC_MAX} 张照片`)
  const paths = await chooseImages(left)
  if (!paths.length) return
  uploading.value = true
  uni.showLoading({ title: '上传中', mask: true })
  let err = null
  try {
    for (const p of paths.slice(0, left)) {
      const up = await uploadTo('/app/upload/image', p)
      pics.value.push({ url: up.data.url, img: absUrl(up.data.url) })
    }
  } catch (e) {
    err = e
  } finally {
    uni.hideLoading()
    uploading.value = false
  }
  if (err) toast(errText(err, '照片上传失败'))
}
const previewPic = (i) => uni.previewImage({ urls: pics.value.map(x => x.img), current: pics.value[i] && pics.value[i].img })

async function submit() {
  if (submitting.value) return
  if (!storeId.value) return toast('没找到这家店，请从店铺页重新进入')
  if (!experience.account) return askLogin()
  if (!category.value) return toast('先选一下遇到了什么问题')
  const text = content.value.trim()
  if (!text) return toast('说说经过，比如「乱收费」')
  if (text.length > 500) return toast('经过不超过 500 字')
  // 和服务端同一条：手机号、座机（可带区号、横线）都行，5–20 位
  const phone = contact.value.trim()
  if (phone && !/^[+0-9 ()-]{5,20}$/.test(phone)) return toast('联系电话格式不对，请检查一下')
  if (uploading.value) return toast('照片还在上传，请稍等')
  submitting.value = true
  try {
    const res = await post('/app/stores/' + storeId.value + '/complaints', { category: category.value, content: text, images: pics.value.map(x => x.url), contact: phone })
    // 这家店还没指定当地主理人时（服务端回 hostAssigned=false），投诉交给袋鼠总部和城市负责人，不能说主理人已收到
    const toHost = !(res && res.data && res.data.hostAssigned === false)
    await modal('投诉已提交', `${toHost ? '这家店的当地主理人和袋鼠总部都已收到。' : '袋鼠总部已收到，会安排当地负责人跟进。'}${phone ? '会按你留的电话联系你，' : ''}最晚什么时候回复写在下面的列表里，有进展也会发消息告诉你。`, { showCancel: false, confirmText: '知道了' })
    category.value = ''
    content.value = ''
    contact.value = ''
    pics.value = []
    await loadMine()
  } catch (e) {
    if (e && e.code === 401) { e.loginHandled = true; return askLogin() }
    toast(errText(e, '提交失败，请重试'))
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.cp-body { padding: 10px 12px 40px; }
.cp-intro { padding: 12px; border-radius: 12px; background: var(--k-paper); }
.cp-intro__t { display: block; font-size: 15px; font-weight: 600; color: var(--k-ink); }
.cp-intro__p { display: block; margin-top: 6px; font-size: 12px; line-height: 1.7; color: var(--k-ink2); }
.cp-card { margin-top: 10px; padding: 14px 12px; border-radius: 12px; background: var(--k-paper); }
.cp-label { display: block; font-size: 14px; font-weight: 600; color: var(--k-ink); }
.cp-label--gap { margin-top: 16px; }
.cp-cats { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.cp-cat { height: 30px; padding: 0 12px; border-radius: 15px; background: var(--k-page); color: var(--k-ink2); font-size: 13px; line-height: 30px; }
.cp-cat.on { background: var(--k-red-soft); color: var(--k-red-deep); font-weight: 600; box-shadow: inset 0 0 0 1px var(--k-red-line); }
.cp-area-box { position: relative; margin-top: 10px; padding: 10px 12px 22px; border-radius: 8px; background: var(--k-page); }
.cp-area { width: 100%; height: 110px; font-size: 14px; line-height: 1.6; color: var(--k-ink); }
.cp-count { position: absolute; right: 10px; bottom: 6px; font-size: 11px; color: var(--k-muted); }
.cp-pics { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.cp-pic { position: relative; width: 72px; height: 72px; border-radius: 8px; overflow: hidden; background: var(--k-page); }
.cp-pic__img { width: 100%; height: 100%; }
.cp-pic__del { position: absolute; right: 0; top: 0; width: 22px; height: 22px; border-radius: 0 0 0 8px; background: rgba(40, 32, 24, .55); display: flex; align-items: center; justify-content: center; }
.cp-pic--add { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 11px; color: var(--k-red-deep); box-shadow: inset 0 0 0 1px var(--k-red-line); }
.cp-input { height: 40px; margin-top: 10px; padding: 0 12px; border-radius: 8px; background: var(--k-page); font-size: 14px; color: var(--k-ink); }
.cp-hint { display: block; margin-top: 6px; font-size: 12px; color: var(--k-muted); }
.cp-retry { padding: 12px; border-radius: 12px; background: var(--k-paper); font-size: 13px; color: var(--k-red-deep); text-align: center; }
.cp-item__due { display: block; margin-top: 4px; font-size: 12px; color: var(--k-ochre-deep); }
.cp-submit { height: 44px; margin: 20px 0 0; border: 0; border-radius: 22px; background: var(--k-grad-brown, linear-gradient(135deg, #B5814D, #8E5E33)); color: #fff; font-size: 15px; font-weight: 600; line-height: 44px; }
.cp-submit[disabled] { opacity: .5; }
.cp-mine { margin-top: 16px; }
.cp-mine__h { display: block; padding: 0 4px 8px; font-size: 14px; font-weight: 600; color: var(--k-ink); }
.cp-item { margin-bottom: 8px; padding: 12px; border-radius: 12px; background: var(--k-paper); }
.cp-item__head { display: flex; align-items: center; gap: 8px; }
.cp-item__store { flex: 1; min-width: 0; font-size: 14px; font-weight: 600; color: var(--k-ink); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cp-item__meta { display: block; margin-top: 4px; font-size: 12px; color: var(--k-muted); }
.cp-item__content { display: block; margin-top: 6px; font-size: 13px; line-height: 1.6; color: var(--k-ink2); overflow-wrap: anywhere; }
.cp-item__note { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-page); font-size: 13px; line-height: 1.6; color: var(--k-ink2); }
.cp-item__note-k { display: block; font-size: 12px; font-weight: 600; color: var(--k-ink); }
.cp-chip { flex-shrink: 0; height: 20px; padding: 0 7px; border-radius: 5px; font-size: 11px; font-weight: 500; line-height: 20px; background: var(--k-page); color: var(--k-ink2); }
.cp-chip--pending { background: var(--k-ochre-soft); color: var(--k-ochre-deep); }
.cp-chip--approved { background: var(--k-green-soft); color: var(--k-green); }
.cp-item__note--rule { background: var(--k-green-soft); }
.cp-esc { margin-top: 8px; padding: 8px 10px; border-radius: 8px; box-shadow: inset 0 0 0 1px var(--k-red-line); font-size: 13px; color: var(--k-red-deep); text-align: center; }
</style>
