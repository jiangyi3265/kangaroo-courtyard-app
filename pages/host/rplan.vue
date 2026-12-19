<template>
  <!-- 12-06 主人：大区经理「可以排区域活动」。大区经理给本区城市排活动（哪座城、哪天、办什么），交给当地主理人；
       主理人「我来办」后照常在员工端发活动（发起人是他自己，场次算他的），再回来关联；大区经理还能审核本区当地主理人发起的活动、看本区活动日历。
       第五批原话「被客服或大区驳回活动」——驳回的活动对方能申诉。?mine=1 是当地主理人看「大区排给我的活动」 -->
  <view class="k-page staff-surface hp">
    <k-topbar :title="mine ? '大区排的活动' : '排区域活动'" back />
    <view v-if="!mine" class="h-tabs">
      <view class="h-tab" :class="{ on: tab === 'plan' }" @click="setTab('plan')">排期</view>
      <view class="h-tab" :class="{ on: tab === 'audit' }" @click="setTab('audit')">待审活动<text v-if="auditRows.length"> {{ auditRows.length }}</text></view>
      <view class="h-tab" :class="{ on: tab === 'cal' }" @click="setTab('cal')">活动日历</view>
    </view>
    <view class="k-body h-body">
      <view v-if="error" class="h-state"><text>{{ error }}</text><button @click="load">重新加载</button></view>
      <view v-else-if="loading && !loaded" class="h-state">正在读取…</view>
      <template v-else-if="loaded">
        <!-- 排期（大区经理） / 排给我的（主理人） -->
        <template v-if="mine || tab === 'plan'">
          <view v-if="!mine" class="hp-new" hover-class="k-press" @click="openForm"><k-icon name="calendar-plus" :size="18" color="red" /><text>给本区排一场活动</text></view>
          <view v-if="mine" class="h-tip"><k-icon name="info" :size="14" color="ochre" /><text>大区经理排给你（或你所在城市）的活动。接下后请在员工端「活动」里自己发起这场活动，发完回来点「关联活动」，场次和质量分都算你的。</text></view>
          <view v-if="!plans.length" class="h-state">{{ mine ? '现在没有排给你的活动' : '还没有排过活动' }}</view>
          <view v-for="r in plans" :key="r.rplanId" :id="'hf-' + r.rplanId" class="h-card" :class="{ 'hp-hl': String(r.rplanId) === String(focusId) }">
            <view class="h-card__head">
              <text class="h-card__title">{{ r.title }}</text>
              <text class="h-chip" :class="'h-chip--' + rplanTone(r)">{{ r.expired && (r.status === 'open' || r.status === 'accepted') ? '已过期' : rplanStateText(r) }}</text>
            </view>
            <text class="h-meta">{{ r.city }} · {{ r.startDate }}<text v-if="r.expectPeople"> · 预计 {{ r.expectPeople }} 人</text></text>
            <text class="h-meta">{{ whoText(r) }}</text>
            <text v-if="r.intro" class="hp-text">{{ r.intro }}</text>
            <view v-if="r.activity" class="hp-act" hover-class="k-press" @click="openActivity(r.activity.activityId, r.activity.status)">
              <text class="hp-act__t">{{ r.activity.title }}</text>
              <text class="hp-act__m">{{ r.activity.statusLabel || activityStateText(r.activity.status) }}<text v-if="r.activity.capacity"> · 报名 {{ r.activity.signed || 0 }}/{{ r.activity.capacity }}</text></text>
            </view>
            <text v-if="r.declineNote" class="hp-sub">婉拒原因：{{ r.declineNote }}</text>
            <text v-if="r.cancelNote" class="hp-sub">取消原因：{{ r.cancelNote }}</text>
            <view v-if="r.canAccept || r.canDecline || r.canLink || r.canCancel" class="h-acts">
              <button v-if="r.canCancel" class="h-btn" :disabled="busy" @click="cancel(r)">取消排期</button>
              <button v-if="r.canDecline" class="h-btn" :disabled="busy" @click="decline(r)">婉拒</button>
              <button v-if="r.canLink && !r.activity" class="h-btn" :disabled="busy" @click="createActivity">去发活动</button>
              <button v-if="r.canLink" class="h-btn h-btn--main" :disabled="busy" @click="link(r)">{{ r.activity ? '换一场' : '关联活动' }}</button>
              <button v-if="r.canAccept" class="h-btn h-btn--main" :disabled="busy" @click="accept(r)">我来办</button>
            </view>
          </view>
        </template>

        <!-- 待审活动 -->
        <template v-else-if="tab === 'audit'">
          <view class="h-tip"><k-icon name="info" :size="14" color="ochre" /><text>本区城市鼠发起、等审核的活动。总部和大区经理也能审，谁先审算谁；驳回要写原因，对方能申诉。</text></view>
          <view v-if="!auditRows.length" class="h-state">本区现在没有等审核的活动</view>
          <view v-for="a in auditRows" :key="a.activityId" class="h-card">
            <view class="h-card__head">
              <text class="h-card__title">{{ a.title }}</text>
              <text v-if="a.venueType === 'special'" class="h-chip h-chip--warn">特殊场地</text>
            </view>
            <text class="h-meta">{{ a.city }} · {{ mdTime(a.startTime) }} · 发起人 {{ a.organizerName || '—' }}</text>
            <text class="h-meta"><text v-if="a.place">{{ a.place }} · </text>名额 {{ a.capacity || '不限' }}<text v-if="a.feeFen != null"> · {{ Number(a.feeFen) > 0 ? money(a.feeFen) : '免费' }}</text></text>
            <image v-if="a.cover" class="hp-cover" :src="absUrl(a.cover)" mode="aspectFill" @click="preview([a.cover], 0)" />
            <text v-if="a.intro" class="hp-text hp-text--clip">{{ a.intro }}</text>
            <view v-if="a.canAudit" class="h-acts">
              <button class="h-btn" :disabled="busy" @click="reject(a)">驳回</button>
              <button class="h-btn h-btn--main" :disabled="busy" @click="approve(a)">通过</button>
            </view>
            <text v-else class="hp-sub">这场是你自己发起或改过的，交总部审核</text>
          </view>
        </template>

        <!-- 活动日历 -->
        <template v-else>
          <view class="hp-month">
            <text class="hp-month__b" @click="shiftMonth(-1)">‹ 上个月</text>
            <text class="hp-month__t">{{ monthText(month) }}</text>
            <text class="hp-month__b" @click="shiftMonth(1)">下个月 ›</text>
          </view>
          <view v-if="!calDays.length" class="h-state">这个月本区还没有活动</view>
          <view v-for="g in calDays" :key="g.day" class="hp-day">
            <text class="hp-day__t">{{ md(g.day) }} {{ weekOf(g.day) }}</text>
            <view v-for="a in g.list" :key="a.activityId" class="hp-cal" hover-class="k-press" @click="openActivity(a.activityId, a.status)">
              <text class="hp-cal__time">{{ String(a.startTime || '').slice(11, 16) }}</text>
              <view class="hp-cal__main">
                <text class="hp-cal__t">{{ a.title }}</text>
                <text class="hp-cal__m">{{ a.city }} · {{ a.organizerName || '—' }}<text v-if="a.capacity"> · {{ a.signed || 0 }}/{{ a.capacity }} 人</text></text>
              </view>
              <text v-if="a.rplanId" class="h-chip h-chip--good">排期</text>
              <text class="h-chip">{{ a.statusLabel || activityStateText(a.status) }}</text>
            </view>
          </view>
        </template>
      </template>
    </view>

    <!-- 新建排期 -->
    <view v-if="form" class="hp-mask" @click="closeForm">
      <view class="hp-sheet" @click.stop="noop">
        <text class="hp-sheet__t">给本区排一场活动</text>
        <text class="hp-k">哪座城</text>
        <view class="hp-ops"><text v-for="c in cities" :key="c" class="hp-op" :class="{ on: form.city === c }" @click="setCity(c)">{{ c }}</text></view>
        <text class="hp-k">活动名称</text>
        <input v-model="form.title" class="hp-in" :maxlength="RPLAN_TITLE_MAX" placeholder="比如：周末海边净滩 + 篝火" placeholder-class="k-placeholder" />
        <view class="hp-line" @click="pickDate">
          <text class="hp-line__k">哪天办</text><text class="hp-line__v">{{ form.startDate || '选日期' }}</text><k-icon name="chevron-right" :size="12" color="muted" />
        </view>
        <view class="hp-line">
          <text class="hp-line__k">预计人数</text>
          <input v-model="form.expectPeople" class="hp-line__in" type="number" :maxlength="4" placeholder="选填" placeholder-class="k-placeholder" />
        </view>
        <view class="hp-line" @click="pickHost">
          <text class="hp-line__k">交给谁</text><text class="hp-line__v">{{ form.targetName || '本城城市鼠谁都可以接' }}</text><k-icon name="chevron-right" :size="12" color="muted" />
        </view>
        <text class="hp-k">要怎么办（城市鼠会看到）</text>
        <textarea v-model="form.intro" class="hp-area" :maxlength="500" placeholder="主题、玩法、需要什么场地和物料、注意事项" :show-confirm-bar="false" />
        <view class="h-acts">
          <button class="h-btn" :disabled="busy" @click="closeForm">取消</button>
          <button class="h-btn h-btn--main" :disabled="busy" @click="submitForm">发布排期</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { ensureSession } from '@/common/experience.js'
import { absUrl } from '@/common/upload.js'
import { confirm, prompt, sheet, askYmd } from '@/common/ui.js'
import { apiRegion, apiRplan, apiAddRplan, apiRplanAct, apiRegionActivities, apiAuditActivity, rplanStateText, rplanTone, activityStateText, RPLAN_TITLE_MAX,
  money, md, monthText, mdTime, todayYmd, rmDenyText, denyText, askTrain, scrollToCard, arr } from './api.js'

// 和员工工作台「创办活动」同一个入口（pages/staff/request-view.js 的 ACTIVITY_CREATE_PAGE）；跨分包不能 import，这里写一份
const ACTIVITY_CREATE = '/pages/staff/activities?s=2&create=1'
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const mine = ref(false)
const tab = ref('plan')
const focusId = ref('')
const d = ref({})
const auditRows = ref([])
const calRows = ref([])
const month = ref(todayYmd().slice(0, 7))
const region = ref({})
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const busy = ref(false)
const form = ref(null)
let seq = 0

const noop = () => {}
const toast = (title) => uni.showToast({ title, icon: 'none' })
const plans = computed(() => arr(d.value.rows))
const linkable = computed(() => arr(d.value.activities))
const cities = computed(() => arr(region.value.cities))
const hostsOf = (c) => arr(region.value.hosts).filter(h => h.city === c)
const calDays = computed(() => {
  const map = {}
  const order = []
  calRows.value.forEach((a) => {
    const day = String(a.startTime || '').slice(0, 10)
    if (!day) return
    if (!map[day]) { map[day] = []; order.push(day) }
    map[day].push(a)
  })
  return order.sort().map(day => ({ day, list: map[day].sort((x, y) => String(x.startTime).localeCompare(String(y.startTime))) }))
})
const preview = (list, i) => { const urls = arr(list).map(absUrl); uni.previewImage({ urls, current: urls[i] }) }
function weekOf(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd)
  return m ? WEEK[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] : ''
}
function whoText(r) {
  if (mine.value) return (r.rmName ? r.rmName + ' 排的' : '大区经理排的') + (r.targetUserId ? '，指定给你' : '，本城城市鼠都可以接')
  if (r.acceptName) return '由 ' + r.acceptName + ' 来办'
  return r.targetName ? '指定给 ' + r.targetName : '本城城市鼠谁都可以接'
}

async function load() {
  const my = ++seq
  loading.value = true
  error.value = ''
  try {
    await ensureSession()
    if (mine.value || tab.value === 'plan') {
      const r = (await apiRplan(mine.value ? 'mine' : 'region')) || {}
      if (my !== seq) return
      d.value = r
      focusOnce()
    } else if (tab.value === 'audit') {
      const r = (await apiRegionActivities({ status: 'pending' })) || {}
      if (my !== seq) return
      auditRows.value = arr(r.rows)
    } else {
      const r = (await apiRegionActivities({ month: month.value })) || {}
      if (my !== seq) return
      calRows.value = arr(r.rows)
    }
    loaded.value = true
  } catch (e) {
    if (my === seq) error.value = mine.value ? denyText(e, '读取失败，请重试') : rmDenyText(e, '读取失败，请重试')
  } finally {
    if (my === seq) loading.value = false
  }
}
// 从消息点进来：滚到那一条；找不到就说一声。只做一次
let focused = false
function focusOnce() {
  if (!focusId.value || focused) return
  focused = true
  if (plans.value.some(r => String(r.rplanId) === String(focusId.value))) nextTick(() => scrollToCard(focusId.value))
  else toast('没找到这条排期，可能已经取消了')
}
async function loadRegion() {
  try {
    region.value = (await apiRegion()) || {}
    const p = await apiRegionActivities({ status: 'pending' })
    if (tab.value !== 'audit') auditRows.value = arr(p && p.rows)
  } catch (e) { /* 只影响新建排期的城市、人选和角标 */ }
}
function setTab(t) { tab.value = t; load() }
function shiftMonth(n) {
  const m = /^(\d{4})-(\d{2})$/.exec(month.value)
  const t = new Date(Date.UTC(+m[1], +m[2] - 1 + n, 1))
  month.value = t.toISOString().slice(0, 7)
  load()
}
// 用户端活动页只认报名中 / 暂停 / 截止的活动；结束了的别人点进去是「活动已结束」，这里直接说
const OPENABLE = ['open', 'paused', 'closed']
function openActivity(id, status) {
  if (!id) return
  if (!OPENABLE.includes(status)) { toast(status === 'pending' ? '还在审核，审核通过后才能打开' : status === 'ended' ? '活动已经结束了' : '这场活动现在打不开'); return }
  uni.navigateTo({ url: '/pages/community/activity?id=' + id })
}
const createActivity = () => uni.navigateTo({ url: ACTIVITY_CREATE })

async function run(fn, okText) {
  if (busy.value) return
  busy.value = true
  try {
    await fn()
    await load()
    if (okText) toast(okText)
  } catch (e) {
    if (askTrain(e)) return
    toast((e && e.message) || '操作失败，请重试')
    if (e && e.code === 409) load()
  } finally {
    busy.value = false
  }
}
async function accept(r) {
  if (!(await confirm('接下这场活动？', '接下后请在 ' + r.startDate + ' 前后办起来：先在员工端「活动」里发起，再回来关联。'))) return
  run(() => apiRplanAct(r.rplanId, 'accept'), '已接下')
}
async function decline(r) {
  const note = await prompt('婉拒的原因', { placeholder: '比如：那几天没有合适的场地' })
  if (note === null) return
  if (!note) return toast('请写一下原因')
  run(() => apiRplanAct(r.rplanId, 'decline', { note: note.slice(0, 200) }), '已婉拒，大区经理会收到')
}
async function link(r) {
  // 大区经理自己也是本城主理人、接下了排期：可关联的活动只在「我的」那边读，跳过去办
  if (!mine.value) { uni.navigateTo({ url: '/pages/host/rplan?mine=1&id=' + r.rplanId }); return }
  const list = linkable.value.filter(a => !a.city || a.city === r.city)
  if (!list.length) {
    if (await confirm('还没有可以关联的活动', '只能关联你在' + r.city + '发起的、没被别的排期关联的活动。现在去发起一个？')) createActivity()
    return
  }
  const i = await sheet(list.map(a => `${a.title || '活动'}${a.startTime ? ' · ' + String(a.startTime).slice(5, 16) : ''}`))
  if (i < 0 || !list[i]) return
  run(() => apiRplanAct(r.rplanId, 'link', { activityId: list[i].activityId }), r.activity ? '已换成这场' : '已关联，大区经理会收到')
}
async function cancel(r) {
  const note = await prompt('取消的原因', { placeholder: '会告诉接了这场的城市鼠' })
  if (note === null) return
  if (!note) return toast('请写一下原因')
  run(() => apiRplanAct(r.rplanId, 'cancel', { note: note.slice(0, 200) }), '已取消')
}
async function approve(a) {
  if (!(await confirm('通过这场活动？', '通过后马上在小程序上线、开始报名。'))) return
  run(() => apiAuditActivity(a.activityId, true, ''), '已通过')
}
async function reject(a) {
  const reason = await prompt('驳回原因', { placeholder: '发起人会看到，改好可以再提交' })
  if (reason === null) return
  if (!reason) return toast('请写驳回原因')
  run(() => apiAuditActivity(a.activityId, false, reason.slice(0, 200)), '已驳回')
}

function openForm() {
  if (!cities.value.length) { toast('还没有设置管辖城市，请找总部填'); return }
  form.value = { city: cities.value.length === 1 ? cities.value[0] : '', title: '', startDate: '', expectPeople: '', targetUserId: null, targetName: '', intro: '' }
}
function setCity(c) {
  const f = form.value
  if (!f || f.city === c) return
  f.city = c
  f.targetUserId = null
  f.targetName = ''
}
async function pickDate() {
  const f = form.value
  if (!f) return
  const v = await askYmd('哪天办', { value: f.startDate || todayYmd(), min: todayYmd() })
  if (v && f === form.value) f.startDate = v
}
async function pickHost() {
  const f = form.value
  if (!f) return
  if (!f.city) { toast('先选哪座城'); return }
  const list = hostsOf(f.city)
  if (!list.length) { toast(f.city + '还没有城市鼠，谁都可以接'); return }
  const i = await sheet(['本城城市鼠谁都可以接'].concat(list.map(h => h.name || '城市鼠')))
  if (i < 0 || f !== form.value) return
  f.targetUserId = i === 0 ? null : list[i - 1].userId
  f.targetName = i === 0 ? '' : (list[i - 1].name || '城市鼠')
}
function closeForm() {
  if (busy.value) return
  form.value = null
}
async function submitForm() {
  const f = form.value
  if (!f || busy.value) return
  if (!f.city) { toast('选一下哪座城'); return }
  const title = f.title.trim()
  if (!title) { toast('写一下活动名称'); return }
  if (!f.startDate) { toast('选一下哪天办'); return }
  const people = String(f.expectPeople || '').trim()
  if (people && !/^\d{1,4}$/.test(people)) { toast('预计人数填数字'); return }
  busy.value = true
  try {
    await apiAddRplan({ city: f.city, title, intro: f.intro.trim(), startDate: f.startDate, expectPeople: people ? Number(people) : 0, targetUserId: f.targetUserId || undefined })
    if (f === form.value) form.value = null
    toast(f.targetName ? '已发给 ' + f.targetName : '已发给' + f.city + '的城市鼠')
    load()
  } catch (e) {
    toast((e && e.message) || '提交失败，请重试')
  } finally {
    busy.value = false
  }
}

onLoad((q) => {
  mine.value = !!(q && q.mine === '1')
  if (q && ['plan', 'audit', 'cal'].includes(q.tab)) tab.value = q.tab
  if (q && q.id) focusId.value = q.id
  if (!mine.value) loadRegion()
})
onShow(load)
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh() })
</script>

<style scoped lang="scss">
@import './host.scss';
.hp-new { display: flex; align-items: center; justify-content: center; gap: 6px; height: 44px; margin-bottom: 8px; border: 1px dashed var(--k-red-line); border-radius: 12px; background: var(--k-paper); font-size: 14px; color: var(--k-red-deep); }
.hp-hl { box-shadow: inset 0 0 0 1px var(--k-red-line); }
.hp-text { display: block; margin-top: 8px; font-size: 13px; line-height: 1.6; color: var(--k-ink); white-space: pre-wrap; word-break: break-all; }
.hp-text--clip { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; }
.hp-sub { display: block; margin-top: 6px; font-size: 12px; line-height: 1.6; color: var(--k-muted); }
.hp-act { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--k-green-soft); }
.hp-act__t { display: block; font-size: 13px; font-weight: 600; color: var(--k-ink); }
.hp-act__m { display: block; margin-top: 2px; font-size: 12px; color: var(--k-ink2); }
.hp-cover { width: 100%; height: 140px; margin-top: 8px; border-radius: 8px; background: var(--k-page); }
.hp-month { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; padding: 8px 12px; border-radius: 12px; background: var(--k-paper); }
.hp-month__b { font-size: 13px; color: var(--k-red-deep); }
.hp-month__t { font-size: 15px; font-weight: 600; color: var(--k-ink); }
.hp-day { margin-bottom: 8px; padding: 10px 12px; border-radius: 12px; background: var(--k-paper); }
.hp-day__t { display: block; font-size: 13px; font-weight: 600; color: var(--k-ink2); }
.hp-cal { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--k-page); }
.hp-cal:last-child { border-bottom: 0; }
.hp-cal__time { flex-shrink: 0; width: 40px; font-size: 13px; font-weight: 600; color: var(--k-ink); }
.hp-cal__main { flex: 1; min-width: 0; }
.hp-cal__t { display: block; font-size: 14px; color: var(--k-ink); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.hp-cal__m { display: block; margin-top: 2px; font-size: 12px; color: var(--k-muted); }
.hp-mask { position: fixed; left: 0; right: 0; top: 0; bottom: 0; z-index: 50; display: flex; align-items: flex-end; background: rgba(0, 0, 0, .4); }
.hp-sheet { width: 100%; max-height: 88vh; padding: 16px 16px calc(16px + env(safe-area-inset-bottom)); border-radius: 16px 16px 0 0; background: var(--k-paper); box-sizing: border-box; overflow-y: auto; }
.hp-sheet__t { display: block; font-size: 16px; font-weight: 700; color: var(--k-ink); }
.hp-k { display: block; margin-top: 14px; font-size: 13px; font-weight: 600; color: var(--k-ink); }
.hp-ops { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.hp-op { height: 30px; padding: 0 12px; border-radius: 15px; background: var(--k-page); font-size: 13px; line-height: 30px; color: var(--k-ink2); }
.hp-op.on { background: var(--k-red-soft, #F6EBDD); color: var(--k-red-deep); box-shadow: inset 0 0 0 1px var(--k-red-line); font-weight: 600; }
.hp-in { height: 38px; margin-top: 8px; padding: 0 10px; border-radius: 8px; background: var(--k-page); font-size: 14px; }
.hp-line { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: var(--k-page); }
.hp-line__k { flex-shrink: 0; font-size: 13px; color: var(--k-ink2); }
.hp-line__v { flex: 1; font-size: 14px; color: var(--k-ink); text-align: right; }
.hp-line__in { flex: 1; height: 24px; font-size: 14px; text-align: right; }
.hp-area { width: 100%; height: 100px; margin-top: 8px; padding: 10px; border-radius: 10px; background: var(--k-page); font-size: 14px; line-height: 1.6; box-sizing: border-box; }
</style>
