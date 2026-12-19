<template>
  <view class="k-page feedback" :class="$userSurface">
    <k-topbar title="意见反馈" back :fab="false" />
    <view v-if="sent" class="done">
      <k-icon name="circle-check" :size="46" color="red" />
      <text class="title">已收到你的反馈</text>
      <text class="hint">谢谢你帮我们改进袋鼠！团队会认真查看。</text>
      <k-button block @click="back">返回</k-button>
    </view>
    <view v-else class="body">
      <view class="heading">
        <text class="title">帮袋鼠挑挑刺</text>
        <image class="roo" src="/static/media/brand-kangaroo-lg.png" mode="aspectFit" aria-hidden="true"/>
      </view>
      <text class="hint">不用客气也不用留面子。点不动、看不懂、界面觉得丑或者希望加点什么好玩的，全写在这里，每一条袋鼠都会自己看、自己改</text>
      <view class="field-name">提问题</view>
      <view class="write" :class="{editing:focused==='problem'}">
        <textarea v-model="problem" :maxlength="limit" :disabled="busy" :cursor-spacing="70" :show-confirm-bar="true"
          :adjust-position="true" aria-label="提问题" placeholder="比如：哪个页面丑，哪句话看着怪，哪个功能不好用或者你觉得这里该加个什么功能？随便写，越具体我越好改～"
          placeholder-style="color:#8a7b6c;line-height:1.65" @focus="focused='problem'" @blur="focused=''" @input="error=''"/>
      </view>
      <view class="field-name">您觉得优化到啥样会喜欢？<text class="optional">（选填）</text></view>
      <view class="write suggestion" :class="{editing:focused==='suggestion'}">
        <textarea v-model="suggestion" :maxlength="limit" :disabled="busy" :cursor-spacing="70" :show-confirm-bar="true"
          :adjust-position="true" aria-label="您觉得优化到啥样会喜欢？（选填）" placeholder="说说你心里最顺手的样子～"
          placeholder-style="color:#8a7b6c;line-height:1.65" @focus="focused='suggestion'" @blur="focused=''" @input="error=''"/>
      </view>
      <text class="count" :class="{over:question.length > limit}">{{ question.length > limit ? '请再精简 ' + (question.length - limit) + ' 字' : '合计 ' + question.length + ' / ' + limit + ' 字' }}</text>
      <view class="media-head"><text>截图或视频（选填）</text><text>{{files.length}} / 3</text></view>
      <view class="media-list">
        <view v-for="(f,i) in files" :key="f.path" class="media-item">
          <video v-if="f.video" :src="f.path" :controls="true" :show-center-play-btn="true" object-fit="contain" />
          <image v-else :src="f.path" mode="aspectFill" @click="preview(f)"/>
          <button :disabled="busy" @click="remove(i)">移除</button>
        </view>
        <button v-if="files.length<3" class="add-media" :disabled="busy || picking" @click="pick">＋ 添加</button>
      </view>
      <text class="hint upload-hint">每个文件不超过 20 MB，视频请控制在 60 秒内。</text>
      <text v-if="error" class="error" role="alert">{{error}}</text>
      <k-button block :disabled="!canSend" @click="send">{{busy ? progress : '提交反馈'}}</k-button>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { back } from '@/common/screen.js'
import { post } from '@/common/request.js'
import { feedbackRequest } from './feedback-model.js'
import { uploadTo } from '@/common/upload.js'
const problem=ref(''), suggestion=ref(''), busy=ref(false), sent=ref(false), error=ref(''), focused=ref('')
const files=ref([]), picking=ref(false), progress=ref('')
// 后台仍接收一份反馈，分隔文字也计入原有的总长度。
const limit=1000
const question=computed(()=>problem.value.trim() + (suggestion.value.trim() ? '\n\n改进建议：' + suggestion.value.trim() : ''))
const canSend=computed(()=>!!problem.value.trim() && question.value.length<=limit && !busy.value && !picking.value && !sent.value)
let last, postedId, stopWaiting
let visible = true, attempt = 0, posting = false
function pauseUpload() {
  visible = false
  // 已发出的正文等待真实结果，不在回到页面时自动重新提交。
  if (!busy.value || posting) return
  ++attempt
  stopWaiting?.()
  stopWaiting = null
  busy.value = false
  error.value = '上传已暂停，内容已保留，请重新提交。'
}
onHide(pauseUpload)
onShow(() => { visible = true })
onUnload(() => { pauseUpload(); ++attempt })

// 一旦正文发出就不能用原编号更换附件。仅上传失败时，可保留同批已成功的附件。
function mediaChanged() {
  if (last && last.id === postedId) last = null
}
function preview(f) {
  uni.previewImage({ current:f.path, urls:files.value.filter(x=>!x.video).map(x=>x.path) })
}
function remove(i) {
  if (!busy.value) { files.value.splice(i,1); mediaChanged(); error.value='' }
}
function pick() {
  if (busy.value || picking.value || files.value.length>=3) return
  picking.value=true
  error.value=''
  const finish=()=>{picking.value=false}
  const fail=e=>{ if(!/cancel/i.test(e?.errMsg||'')) error.value='没能选择文件，请检查相册权限后重试。' }
  function add(path,size,video,duration=0) {
    if (!path || size === 0) { error.value='文件无法读取，请重新选择。'; return }
    if (size>20*1024*1024 || duration>60) { error.value='请选择 20 MB 以内的图片或不超过 60 秒的视频。';return }
    if(files.value.length<3 && !files.value.some(f=>f.path===path)) {
      files.value.push({path,video})
      mediaChanged()
    }
  }
  uni.showActionSheet({itemList:['添加截图','添加视频'],fail:e=>{fail(e);finish()},success:r=>{
    if(r.tapIndex===0) uni.chooseImage({count:3-files.value.length,sourceType:['album'],sizeType:['compressed'],
      success:v=>v.tempFilePaths.forEach((path,i)=>add(path,v.tempFiles?.[i]?.size,false)),fail,complete:finish})
    else uni.chooseVideo({sourceType:['album'],maxDuration:60,compressed:true,
      success:v=>add(v.tempFilePath,v.size,true,v.duration),fail,complete:finish})
  }})
}
function uploadCode(e) {
  return e?.httpStatus >= 400 ? Number(e.httpStatus) : Number(e?.code)
}
function temporary(e) {
  return e?.uploadFailure === 'network' || [408,502,503,504].includes(uploadCode(e))
}
function uploadHint(e, index) {
  const file = '第' + (index + 1) + '个附件'
  const code = uploadCode(e)
  if (e?.uploadFailure === 'file') return file + '已失效，请移除后重新选择。'
  if (e?.uploadFailure === 'cancel') return '上传已取消，内容已保留。'
  if (e?.uploadFailure === 'access' || code === 401 || code === 403) return '暂时无法连接附件服务，请联系平台客服。'
  if (code === 413) return file + '过大，请移除并压缩后再添加。'
  if (code === 429) return '附件上传频繁，内容已保留，请稍后再试。'
  if (code === 422) return file + '无效，请重新选择 20 MB 以内的 JPG、PNG、WebP 图片或 MP4、MOV 视频。'
  if (e?.uploadFailure === 'network' || code === 408) return file + '上传中断，内容已保留，请检查网络后重试。'
  if (code >= 500) return '附件服务暂时不可用，内容已保留，请稍后重试。'
  return file + '未能上传，请重新选择或移除后提交文字。'
}
async function send() {
  if (!visible || !canSend.value) return
  const ticket = ++attempt
  let uploading = -1
  busy.value=true
  error.value=''
  try {
    last=feedbackRequest(question.value,last)
    for(const [i,f] of files.value.entries()) {
      if(f.submit===last.id && f.key) continue
      uploading = i
      const counter = (i+1)+' / '+files.value.length
      progress.value = '正在上传 ' + counter
      const upload = () => uploadTo('/app/care/question/media', f.path, {id:last.id}, {auth:false})
      let result
      try { result = await upload() }
      catch (e) {
        if (ticket !== attempt) return
        if (!temporary(e)) throw e
        progress.value = '正在重试 ' + counter
        await new Promise(resolve => {
          const timer = setTimeout(resolve, 800)
          stopWaiting = () => { clearTimeout(timer); resolve() }
        })
        if (ticket !== attempt) return
        stopWaiting = null
        result = await upload()
      }
      if (ticket !== attempt) return
      if (!result?.data?.key) throw new Error('附件上传结果不完整')
      f.key=result.data.key
      f.submit=last.id
    }
    uploading = -1
    if(files.value.length) last.media=files.value.map(f=>f.key).join(',')
    progress.value='提交中…'
    postedId = last.id
    posting = true
    await post('/app/care/question',last,{auth:false,retry:false})
    if (ticket !== attempt) return
    sent.value=true
    problem.value=''
    suggestion.value=''
    last=null
  } catch (e) {
    if (ticket !== attempt) return
    if (uploading >= 0) { error.value = uploadHint(e, uploading); return }
    if(e?.code===422) last=null
    error.value=[422,429].includes(e?.code) ? e.message : '暂时没能确认提交，内容已保留，请稍后重试。'
  } finally {
    if (ticket === attempt) { busy.value=false; posting=false }
  }
}
</script>

<style scoped>
.feedback{background:#faf8f4;min-height:100vh}
.body,.done{padding:16px 20px calc(32px + env(safe-area-inset-bottom))}
.heading{display:flex;align-items:center;justify-content:space-between;gap:14px}
.roo{width:44px;height:44px;border-radius:50%;background:white}
.media-head,.media-list{display:flex;gap:10px;margin-top:14px}
.media-head{justify-content:space-between;font-size:14px;color:#665545}
.media-item,.add-media{width:30%;min-width:0;margin:0;text-align:center}
.media-item image,.media-item video,.add-media{height:86px;border-radius:12px;background:#efe8df}
.media-item image,.media-item video{display:block;width:100%}
.media-list button{padding:0;font-size:14px;color:#815531}
.media-item button{background:transparent}
.media-list button::after{border:none}
.add-media{line-height:86px;border:1px dashed #cfb79c}
.title,.hint,.count,.error{display:block}
.title{color:#3f3126;font-size:21px;font-weight:600;line-height:1.4}
.hint{margin-top:7px;font-size:14px;color:#77685d;line-height:1.65}
.field-name{margin:18px 0 8px;color:#49372a;font-size:15px;font-weight:600;line-height:1.5}
.optional{color:#77685d;font-weight:400;font-size:13px;white-space:nowrap}
.write{padding:13px 14px;border-radius:14px;background:#fff;border:1px solid #e9e0d6;transition:border-color .2s}
.write.editing{border-color:#ab784b}
.write textarea{width:100%;height:116px;font-size:16px;line-height:1.65;color:#392f26}
.suggestion textarea{height:82px}
.count{margin-top:7px;font-size:12px;color:#77685d;text-align:right;font-variant-numeric:tabular-nums}
.over{color:#a34b32}
.upload-hint{font-size:13px;margin-bottom:22px}
.error{font-size:14px;color:#a34b32;line-height:1.5;margin-bottom:14px}
.done{text-align:center;padding-top:15vh}
.done .title{margin-top:18px}
.done .hint{margin-bottom:32px}
</style>
