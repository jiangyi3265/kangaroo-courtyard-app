<template>
  <!-- 入门课程要求看完三段必修视频、答对全部 10 题。回炉培训另按总部设置。 -->
  <view class="k-page staff-surface hg">
    <k-topbar :title="title" back />
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <template v-else-if="loaded">
        <view v-if="!retrain && d.passed && stage !== 'videos-again'" class="h-card"><text class="h-card__title">跟老板讲清楚我们能做什么</text><text class="hg-copy">{{ chapters[2].copy }}</text><button class="h-btn t-M-host-guide-L11" @click="stage='videos-again'">重温课程</button></view>
        <view v-else-if="!d.enabled || (!retrain && missingLessons.length)">
          <view v-if="retrain" class="h-state">{{ closedText }}</view>
          <template v-else>
            <view class="h-card hg-closed">
              <text class="h-card__title">{{ missingLessons.length ? '必修视频待补齐' : '课程暂未开放' }}</text>
              <text class="hg-copy">总部已配置 {{ 3 - missingLessons.length }}/3 段必修视频。{{ missingLessons.length ? '缺少' + missingLessons.join('、') + '。' : '' }}</text>
              <text class="hg-copy">{{ closedText }}</text>
              <text class="hg-copy">结业前暂不能认领新店、接总部活动或上架派单岗位。你可以先阅读下方内容，采访示范不计入培训进度。</text>
            </view>
            <view class="h-card"><view v-for="chapter in chapters" :key="chapter.title"><text class="h-card__title">{{ chapter.title }}</text><text class="hg-copy">{{ chapter.copy }}</text></view><text class="h-card__title">四大红线</text><text class="hg-copy">{{ redLines }}</text></view>
          </template>
        </view>

        <!-- 答题 -->
        <template v-else-if="stage === 'quiz' && quiz">
          <view class="hg-qhead">
            <text class="hg-qhead__n">第 {{ idx + 1 }} / {{ quiz.questions.length }} 题</text>
            <text class="hg-qhead__m">已答 {{ answeredCount }} 题 · 答对 {{ d.passCount }} 题通过</text>
          </view>
          <view class="h-card hg-q">
            <text class="hg-q__stem">{{ curQ.stem }}</text>
            <view v-for="(o, k) in curQ.options" :key="k" class="hg-opt" :class="{ on: answers[idx] === k }" hover-class="k-press" @click="pick(k)">
              <text class="hg-opt__l">{{ LETTERS[k] }}</text>
              <text class="hg-opt__t">{{ o }}</text>
            </view>
          </view>
          <view class="hg-nav">
            <button class="h-btn" :disabled="idx === 0" @click="move(-1)">上一题</button>
            <button v-if="idx < quiz.questions.length - 1" class="h-btn h-btn--main" @click="move(1)">下一题</button>
            <button v-else class="h-btn h-btn--main" :disabled="busy" @click="submit">交卷</button>
          </view>
          <view class="hg-grid">
            <text v-for="(q, i) in quiz.questions" :key="i" class="hg-dot" :class="{ done: answers[i] >= 0, cur: i === idx }" @click="jump(i)">{{ i + 1 }}</text>
          </view>
          <text class="h-foot">交卷前可以随时改答案 · <text class="h-link" @click="quitQuiz">退出测验</text>（退出要重新抽题）</text>
        </template>

        <!-- 交卷结果 -->
        <template v-else-if="stage === 'result' && result">
          <view class="h-card hg-res">
            <text class="hg-res__big" :class="result.passed ? 'good' : 'bad'">{{ result.score }} / {{ result.total }}</text>
            <text class="hg-res__t">{{ result.passed ? passText : '还差 ' + Math.max(0, result.passCount - result.score) + ' 题，答对 ' + result.passCount + ' 题才算通过' }}</text>
            <text v-if="wrongText" class="hg-res__m">{{ wrongText }}</text>
            <text v-if="!result.passed" class="hg-res__m">可以马上再考，每次重新抽题；也可以回去再看看视频</text>
          </view>
          <view class="h-acts hg-res__acts">
            <button v-if="!result.passed" class="h-btn" @click="stage = 'videos'">回去看视频</button>
            <button v-if="!result.passed" class="h-btn h-btn--main" :disabled="busy" @click="startQuiz">再考一次</button>
            <button v-else class="h-btn h-btn--main" @click="leave">好的</button>
          </view>
        </template>

        <!-- 看视频 -->
        <template v-else>
          <view class="hg-hero">
            <view class="hg-hero__top">
              <text class="hg-hero__t">{{ title }}</text>
              <text class="h-chip" :class="d.passed ? 'h-chip--good' : 'h-chip--warn'">{{ d.passed ? '已通过' : '未完成' }}</text>
            </view>
            <text class="hg-hero__m">{{ introText }}</text>
            <view class="hg-steps">
              <text :class="{ good: allWatched }">① 看完视频 {{ watchedCount }}/{{ videos.length }}</text>
              <text :class="{ good: d.passed }">② 测验 {{ d.quizCount }} 题，答对 {{ d.passCount }} 题</text>
            </view>
            <text v-if="d.passed" class="hg-hero__note">{{ d.passedTime ? d.passedTime + ' 通过' : '已通过' }}<text v-if="d.bestScore != null"> · 最好成绩 {{ d.bestScore }} 题</text></text>
            <text v-else-if="d.last" class="hg-hero__note">上次 {{ d.last.score }} 题<text v-if="d.attempts"> · 已考 {{ d.attempts }} 次</text></text>
          </view>

          <view v-if="cur && cur.videoId && cur.url" class="hg-player">
            <video :id="vid" class="hg-video" :src="curSrc" :poster="curPoster" controls show-center-play-btn object-fit="contain"
              :show-progress="!!cur.watched" :enable-progress-gesture="!!cur.watched"
              @play="pauseExample" @timeupdate="onTime" @ended="onEnded" @loadedmetadata="onMeta" @error="onVideoError" />
            <text class="hg-player__t">{{ retrain ? cur.title : chapters[curIndex].title }}</text>
            <text class="hg-player__m" :class="{ 'hg-player__error': failedCourseSrc === curSrc }">{{ failedCourseSrc === curSrc ? '本节课程视频暂时无法播放，请稍后重试或联系总部。' : cur.watched ? '已看完，可以随意拖动' : '第一次看不能快进，看到最后自动记为看完' }}</text>
          </view>

          <view v-if="cur && !retrain" class="h-card"><text class="h-card__title">{{ chapters[curIndex]?.title }}</text><text class="hg-copy">{{ chapters[curIndex]?.copy }}</text></view>
          <text class="h-sec">学习进度</text>
          <view v-for="(v, i) in videos" :key="v.videoId || v.title" class="h-card hg-v" :class="{ on: curIndex === i }" hover-class="k-press" @click="pickVideo(i)">
            <view class="h-card__head">
              <text class="hg-v__n">{{ i + 1 }}</text>
              <text class="h-card__title">{{ retrain ? v.title : chapters[i]?.title || v.title }}</text>
              <text class="h-chip" :class="v.watched ? 'h-chip--good' : ''">{{ !v.videoId ? '待总部上传' : v.watched ? '已看完' : (v.maxSec > 0 ? '看到 ' + clock(v.maxSec) : '未观看') }}</text>
            </view>
            <view v-if="!retrain" class="hg-progress"><view class="hg-progress__track"><view :style="{width: videoPercent(v) + '%'}" /></view><text>{{ videoPercent(v) }}%</text></view>
            <text v-if="v.durationSec" class="h-meta">时长 {{ clock(v.durationSec) }}</text>
          </view>

          <view v-if="!retrain" class="h-card"><text class="h-card__title">四大红线</text><text class="hg-copy">{{ redLines }}</text></view>
          <view v-if="!d.passed" class="hg-go">
            <button class="h-btn h-btn--main hg-go__btn" :disabled="!d.canQuiz || busy" @click="startQuiz">{{ d.canQuiz ? '开始测验（' + d.quizCount + ' 题）' : '视频都看完才能开始测验' }}</button>
          </view>
          <text class="h-foot">{{ footText }}</text>
        </template>
        <view v-if="!retrain && (stage === 'videos' || stage === 'videos-again')" class="h-card hg-interview">
          <view class="h-card__head">
            <text class="h-card__title">采访店家 · 视频模板</text>
            <text class="h-chip">选看</text>
          </view>
          <text class="hg-copy">采访示范不计入培训进度。拍摄前先征得店家同意，可以从店里的一天聊起，再问问工作安排和食宿条件。</text>
          <view :class="{ 'sample-space--open': exampleClock.expanded }">
            <view :class="{ 'sample-stage--open': exampleClock.expanded }">
              <video :id="exampleVid" class="hg-merchant-example" :src="absUrl('/profile/interview-templates/merchant-ed1121c3.mp4')"
                :controls="!!exampleClock.fullscreen" :show-progress="true" :show-fullscreen-btn="true" :enable-progress-gesture="true" show-center-play-btn object-fit="contain"
                @timeupdate="syncExample" @loadedmetadata="syncExample" @fullscreenchange="syncExample" @play="syncExample" @pause="syncExample" @ended="syncExample" @error="syncExample" />
              <view class="sample-action-row">
                <k-interview-controls :clock="exampleClock" :original-duration="239.08" @control="playback" />
              </view>
            </view>
          </view>
        </view>
      </template>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, getCurrentInstance } from 'vue'
import { sampleClock, controlSample } from '@/common/interview-playback.js'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { absUrl } from '@/common/upload.js'
import { apiTrain, apiTrainProgress, apiQuizStart, apiQuizSubmit, COURSE_NAMES, courseKey, denyText } from './api.js'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
const inst = getCurrentInstance()
const vid = 'host-guide-video-' + (inst ? inst.uid : 0)
const exampleVid = 'host-interview-' + (inst ? inst.uid : 0)
const exampleClock = ref({})
function syncExample(e) {
  if (e.type === 'play') pauseCourse()
  exampleClock.value = sampleClock(exampleClock.value, e)
}
function playback(action) { controlSample(uni.createVideoContext(exampleVid, inst?.proxy), action, exampleClock) }

const course = ref('recruit')
const d = ref({})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const busy = ref(false)
const stage = ref('videos') // videos / quiz / result
const curIndex = ref(-1)
const quiz = ref(null)
const answers = ref([])
const idx = ref(0)
const result = ref(null)
let seq = 0

const redLines="严禁飞单、私自收款、造假和触碰安全红线。触及任何一项将清退、扣质保金并追偿。情节严重的报警处理。"
const chapters = [
  {title:'第 1 关 · 认识商家端',copy:'陪老板进入商家端，演示发布义工、兼职、全职、线上任务和活动。请老板选一个真实需求，从填写信息走到查看报名。'},
  {title:'第 2 关 · 熟悉城市鼠工作台',copy:'从工作台看今日需求和服务分，到业务页查看报名进度、跟进入驻、维护门店、提交采访和日报。'},
  {title:'第 3 关 · 怎么跟老板开口',copy:'“您现在最需要人手做什么，需要多久？”长期岗位选全职，短期有偿工作选兼职，适合换宿的工作选义工。能远程交付的可发线上任务，有确定的场地和日期可发布活动。问清每天工时、做几休几、餐食住宿和福利，按实际约定填。保险按真实保单的保障期限、责任和生效状态向老板说明。'}
]
const title = computed(() => COURSE_NAMES[course.value])
const videos = computed(() => {
  const configured = Array.isArray(d.value.videos) ? d.value.videos : []
  if (course.value === 'retrain') return configured
  return chapters.map((chapter, index) => configured[index] || {title:chapter.title, watched:false, maxSec:0})
})
const cur = computed(() => videos.value[curIndex.value] || null)
const missingLessons = computed(() => chapters.filter((_, i) => {
  const v = videos.value[i]
  return !v?.videoId || !String(v.url || '').trim()
}).map(chapter => chapter.title.split(' · ')[0]))
const curSrc = computed(() => (cur.value ? absUrl(cur.value.url) : ''))
const failedCourseSrc = ref('')
const videoPercent = video => video.watched ? 100 : (Number(video.durationSec) > 0 ? Math.min(99, Math.floor(100 * Number(video.maxSec || 0) / Number(video.durationSec))) : 0)
const curPoster = computed(() => (cur.value && cur.value.poster ? absUrl(cur.value.poster) : ''))
const watchedCount = computed(() => videos.value.filter(v => v.watched).length)
const allWatched = computed(() => videos.value.length > 0 && watchedCount.value === videos.value.length)
const curQ = computed(() => (quiz.value && quiz.value.questions[idx.value]) || { stem: '', options: [] })
const answeredCount = computed(() => answers.value.filter(a => a >= 0).length)
const retrain = computed(() => course.value === 'retrain')
const introText = computed(() => (retrain.value
  ? `回炉重造：看完《回炉培训》视频，再做一次测验，答对 ${d.value.passCount} 题接单自动解冻。`
  : `依次完成三段视频，阅读配套文字和四大红线，再做一次测验，答对 ${d.value.passCount} 题（共 ${d.value.quizCount} 题）就开放接单。`))
const closedText = computed(() => (retrain.value
  ? (d.value.required ? '总部还在准备回炉培训，准备好会通知你；在这之前接单由总部解冻。' : '回炉培训还没开放。')
  : '总部正在准备三段培训视频。课程开放后，学完并答对全部十题即可正式接单。'))
const passText = computed(() => (retrain.value ? '通过了！回炉处罚已解除' : '通过了！通关秘籍已通关'))
const footText = computed(() => (d.value.passed
  ? (retrain.value ? '回炉已完成，视频可以随时回来再看' : '通关秘籍已完成，视频可以随时回来再看')
  : '没通过之前不能接派单、认领新店、接活动落地；工作台、服务分和收益照常能看'))
const wrongText = computed(() => {
  const w = (result.value && Array.isArray(result.value.wrongNos)) ? result.value.wrongNos : []
  return w.length ? '答错的是第 ' + w.join('、') + ' 题' : ''
})

const toast = (title) => uni.showToast({ title, icon: 'none' })
const clock = (s) => {
  const n = Math.max(0, Math.floor(Number(s) || 0))
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
}

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    const r = (await apiTrain(course.value)) || {}
    if (my !== seq) return
    d.value = r
    loaded.value = true
    const list = videos.value
    retries = 0
    drain()
    if (curIndex.value < 0 || curIndex.value >= list.length) {
      const first = list.findIndex(v => !v.watched)
      selectVideo(first >= 0 ? first : (list.length ? 0 : -1))
    } else if (cur.value) {
      watchMax = Math.max(watchMax, Number(cur.value.maxSec) || 0)
    }
  } catch (e) {
    if (my === seq) error.value = denyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}

// ── 看视频：记看到的最远处，每 10 秒和播完时报给服务端；没看完的视频往后拖会被拉回来
let watchMax = 0
let reported = 0
let duration = 0
let reporting = false
let lastWarn = 0
// 还没报上去的进度，按视频分开记（正在报时又来了新的、或网络断了没报上）：切视频后补报也不会记到别的视频头上
const pendingReports = {}
let retryTimer = null
let retries = 0

function selectVideo(i) {
  curIndex.value = i
  const v = videos.value[i]
  watchMax = v ? Number(v.maxSec) || 0 : 0
  reported = watchMax
  duration = v ? Number(v.durationSec) || 0 : 0
}
function pickVideo(i) {
  if (i === curIndex.value) return
  flush()
  selectVideo(i)
}
function ctx() {
  try { return uni.createVideoContext(vid, inst && inst.proxy) } catch (e) { return null }
}
// 示范片与培训视频互斥播放。只有培训播放器上报进度。
function pauseExample() {
  if (!retrain.value) uni.createVideoContext(exampleVid, inst && inst.proxy).pause()
}
function pauseCourse() {
  if (d.value.enabled && (!d.value.passed || stage.value === 'videos-again') && cur.value?.url) ctx()?.pause()
}
function onMeta(e) {
  failedCourseSrc.value = ''
  const dur = Number(e && e.detail && e.detail.duration) || 0
  if (dur) duration = dur
  // 上次看到一半：接着那里放
  if (cur.value && !cur.value.watched && watchMax > 3) {
    const c = ctx()
    if (c) c.seek(Math.floor(watchMax))
  }
}
function onTime(e) {
  const v = cur.value
  if (!v) return
  const t = Number(e && e.detail && e.detail.currentTime) || 0
  const dur = Number(e && e.detail && e.detail.duration) || 0
  if (dur) duration = dur
  if (!v.watched && t > watchMax + 3) {
    const c = ctx()
    if (c) c.seek(Math.floor(watchMax))
    const now = Date.now()
    if (now - lastWarn > 3000) { lastWarn = now; toast('第一次看不能快进') }
    return
  }
  if (t > watchMax) watchMax = t
  if (watchMax - reported >= 10) queue(v, false)
}
function onEnded() {
  const v = cur.value
  if (!v) return
  if (duration) watchMax = Math.max(watchMax, duration)
  queue(v, true)
}
function onVideoError() {
  failedCourseSrc.value = curSrc.value
}
function flush() {
  if (cur.value && watchMax - reported >= 1) queue(cur.value, false)
}
// 记下这一刻的进度（看到哪、视频多长、是不是播完了），再按顺序报给服务端
function queue(v, ended) {
  if (!v?.videoId) return
  const mine = v === cur.value
  const job = { v, sec: mine ? watchMax : 0, dur: mine ? duration : 0, ended: !!ended }
  const old = pendingReports[v.videoId]
  pendingReports[v.videoId] = old ? merge(old, job) : job
  drain()
}
const merge = (a, b) => ({ v: a.v, sec: Math.max(a.sec, b.sec), dur: Math.max(a.dur, b.dur), ended: a.ended || b.ended })
async function drain() {
  if (reporting) return
  const key = Object.keys(pendingReports)[0]
  if (key == null) return
  const job = pendingReports[key]
  delete pendingReports[key]
  reporting = true
  let failed = false
  try {
    const v = job.v
    const r = await apiTrainProgress(v.videoId, { sec: Math.floor(job.sec), duration: Math.floor(job.dur), ended: job.ended })
    retries = 0
    if (v === cur.value) reported = Math.max(reported, job.sec)
    if (r) {
      if (r.maxSec != null) v.maxSec = Math.max(Number(v.maxSec) || 0, Number(r.maxSec) || 0)
      if (r.watched && !v.watched) {
        v.watched = true
        toast('这个视频看完了')
      }
      if (r.canQuiz != null) d.value.canQuiz = !!r.canQuiz
    }
  } catch (e) {
    // 视频下架、课程关了（409 / 404 / 403）不用再报；别的（多半是网络）放回去等会儿再报，看到的最远处一直留着
    if (!(e && [403, 404, 409].includes(e.code))) {
      const again = pendingReports[key]
      pendingReports[key] = again ? merge(job, again) : job
      failed = true
    }
  } finally {
    reporting = false
    if (!failed) drain()
    else if (retries < 3 && !retryTimer) {
      retries += 1
      retryTimer = setTimeout(() => { retryTimer = null; drain() }, 3000 * retries)
    }
  }
}

// ── 测验
async function startQuiz() {
  if (busy.value) return
  flush()
  busy.value = true
  try {
    const r = await apiQuizStart(course.value)
    const qs = r && Array.isArray(r.questions) ? r.questions : []
    if (!qs.length) { toast('题目没取到，请重试'); return }
    quiz.value = { attemptId: r.attemptId, questions: qs }
    answers.value = qs.map(() => -1)
    idx.value = 0
    result.value = null
    stage.value = 'quiz'
  } catch (e) {
    toast(e.message || '开始测验失败，请重试')
    if (e && e.code === 409) load()
  } finally {
    busy.value = false
  }
}
function pick(k) {
  const a = answers.value.slice()
  a[idx.value] = k
  answers.value = a
  // 选完自动到下一题（最后一题不动，等交卷）。连点、选完马上点「下一题」都不能跳过题：只留一个定时器，跳之前核对还在原来那题
  clearTimeout(nextTimer)
  const q = quiz.value, at = idx.value
  if (q && at < q.questions.length - 1) nextTimer = setTimeout(() => { if (stage.value === 'quiz' && quiz.value === q && idx.value === at) idx.value = at + 1 }, 220)
}
let nextTimer = null
function move(step) {
  clearTimeout(nextTimer)
  const n = quiz.value ? quiz.value.questions.length : 0
  idx.value = Math.min(n - 1, Math.max(0, idx.value + step))
}
function jump(i) {
  clearTimeout(nextTimer)
  idx.value = i
}
function quitQuiz() {
  uni.showModal({
    title: '退出测验',
    content: '这次没交卷就不算，下次要重新抽题。确定退出？',
    confirmText: '退出',
    success: (r) => { if (r.confirm) { stage.value = 'videos'; quiz.value = null } }
  })
}
function submit() {
  if (!quiz.value || busy.value) return
  const miss = answers.value.findIndex(a => a < 0)
  if (miss >= 0) {
    jump(miss)
    toast('还有 ' + answers.value.filter(a => a < 0).length + ' 题没答')
    return
  }
  uni.showModal({
    title: '交卷',
    content: '交卷后这次就不能再改了。',
    confirmText: '交卷',
    success: (r) => { if (r.confirm) doSubmit() }
  })
}
async function doSubmit() {
  const q = quiz.value
  if (!q || busy.value) return
  busy.value = true
  try {
    const r = (await apiQuizSubmit(q.attemptId, answers.value)) || {}
    if (q !== quiz.value) return
    result.value = {
      score: Number(r.score) || 0,
      total: Number(r.total) || q.questions.length,
      passCount: Number(r.passCount) || Number(d.value.passCount) || 0,
      passed: !!r.passed,
      wrongNos: Array.isArray(r.wrongNos) ? r.wrongNos : []
    }
    quiz.value = null
    stage.value = 'result'
    load()
  } catch (e) {
    toast(e.message || '交卷失败，请重试')
    // 这次测验已过期或已交过：回到视频页重新开始
    if (e && e.code === 409) { quiz.value = null; stage.value = 'videos'; load() }
  } finally {
    busy.value = false
  }
}
function leave() {
  const pages = getCurrentPages()
  if (pages.length > 1) uni.navigateBack()
  else uni.reLaunch({ url: '/pages/staff/business' })
}

onLoad((q) => { course.value = courseKey(q && q.course) })
onShow(() => { if (stage.value === 'videos') load() })
onHide(flush)
onUnload(flush)
</script>

<style scoped lang="scss">
@use "../../common/interview-stage.css";
@import './host.scss';
.hg-hero { padding: 14px; border-radius: 14px; background: linear-gradient(145deg, #FCF4E8, #F4E4CC); }
.hg-hero__top { display: flex; align-items: center; gap: 8px; }
.hg-hero__t { flex: 1; font-size: 17px; font-weight: 700; color: var(--k-ink); }
.hg-hero__m { display: block; margin-top: 8px; font-size: 13px; line-height: 1.6; color: var(--k-ink2); }
.hg-hero__note { display: block; margin-top: 8px; font-size: 12px; color: var(--k-ink2); }
.hg-steps { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: rgba(255, 255, 255, .7); font-size: 13px; color: var(--k-ink); }
.hg-player { margin-top: 10px; border-radius: 12px; background: var(--k-paper); overflow: hidden; }
.hg-video { display: block; width: 100%; height: 200px; background: #000; }
.hg-interview { margin-top: 14px; }
.hg-merchant-example { display: block; width: 100%; height: 800rpx; max-height: 56vh; margin: 10px auto 0; background: #241e1a; border-radius: 10px; }
.hg-player__t { display: block; padding: 10px 12px 0; font-size: 14px; font-weight: 600; color: var(--k-ink); }
.hg-player__m { display: block; padding: 2px 12px 10px; font-size: 12px; color: var(--k-muted); }
.hg-player__error { color: var(--k-alert); }
.hg-v.on { box-shadow: inset 0 0 0 1px var(--k-red-line); }
.hg-v__n { flex-shrink: 0; width: 22px; height: 22px; border-radius: 11px; background: var(--k-page); font-size: 12px; line-height: 22px; text-align: center; color: var(--k-ink2); }
.hg-go { margin-top: 14px; }
.hg-go__btn { width: 100%; height: 42px; font-size: 15px; line-height: 40px; }
.hg-qhead { display: flex; align-items: baseline; justify-content: space-between; margin: 4px 2px 10px; }
.hg-qhead__n { font-size: 16px; font-weight: 700; color: var(--k-ink); }
.hg-qhead__m { font-size: 12px; color: var(--k-muted); }
.hg-q__stem { display: block; margin-bottom: 12px; font-size: 15px; line-height: 1.7; color: var(--k-ink); }
.hg-opt { display: flex; align-items: flex-start; gap: 10px; margin-top: 8px; padding: 10px 12px; border: 1px solid var(--k-page); border-radius: 10px; }
.hg-opt.on { border-color: var(--k-red); background: var(--k-red-soft, #FCEEEA); }
.hg-opt__l { flex-shrink: 0; width: 22px; height: 22px; border-radius: 11px; background: var(--k-page); font-size: 12px; font-weight: 600; line-height: 22px; text-align: center; color: var(--k-ink2); }
.hg-opt.on .hg-opt__l { background: var(--k-red); color: #fff; }
.hg-opt__t { flex: 1; font-size: 14px; line-height: 1.6; color: var(--k-ink); }
.hg-nav { display: flex; justify-content: space-between; margin-top: 12px; }
.hg-grid { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
.hg-dot { width: 30px; height: 30px; border-radius: 8px; background: var(--k-paper); font-size: 12px; line-height: 30px; text-align: center; color: var(--k-muted); }
.hg-dot.done { background: var(--k-green-soft); color: var(--k-green); }
.hg-dot.cur { box-shadow: inset 0 0 0 1px var(--k-red); color: var(--k-red-deep); }
.hg-res { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 24px 16px; text-align: center; }
.hg-res__big { font-size: 34px; font-weight: 700; }
.hg-res__t { font-size: 15px; font-weight: 600; color: var(--k-ink); }
.hg-res__m { font-size: 13px; line-height: 1.6; color: var(--k-ink2); }
.hg-res__acts { justify-content: center; }
.hg-copy{display:block;margin:10px 0 16px;line-height:1.8;color:var(--k-ink2);font-size:14px}
.hg-progress{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px;color:var(--k-muted)}
.hg-progress__track{flex:1;height:5px;border-radius:4px;background:var(--k-line);overflow:hidden}
.hg-progress__track>view{height:100%;background:var(--k-green)}
</style>
