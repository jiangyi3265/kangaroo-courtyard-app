<template>
  <view class="k-page guide" :class="$userSurface">
    <k-topbar title="全国攻略" back />
    <view v-if="!communityEnabled" class="hint">{{ featureState.loaded ? '攻略暂未开放' : '正在准备攻略…' }}</view>
    <view v-else class="guide-body">
      <view class="guide-hero" @click="openPicker">
        <image class="hero-art" mode="scaleToFill" src="/pages/stays/static/guide-lake.jpg" />
        <view class="hero-copy">
          <text v-if="city && !picking" class="eyebrow">{{ city.province }}</text>
          <text class="destination">{{ city && !picking ? city.label : '下一站，去哪儿？' }}</text>
          <text v-if="picking" class="hero-sub">选座城市，安排几天好时光</text>
          <view v-else class="change-city">切换城市 <k-icon name="chevron-down" :size="14" color="ink" /></view>
        </view>
      </view>
      <view v-if="picking">
        <view v-if="loading" class="hint">正在打开城市列表…</view>
        <view v-else-if="!directory.cities.length" class="hint">
          城市列表没加载出来
          <text class="action" @click="loadCities">重新加载</text>
        </view>
        <template v-else>
          <view class="place-search">
            <k-icon name="search" :size="17" color="muted" />
            <input v-model="search" class="place-input" placeholder="搜省份、城市或拼音" maxlength="32" />
            <view v-if="search" class="clear" @click="search = ''"><k-icon name="x" :size="17" color="muted" /></view>
            <text v-if="city" class="action" @click="closePicker">取消</text>
          </view>
          <view v-if="!query && directory.hot.length" class="hot-row">
            <view v-for="item in directory.hot" :key="item.key" class="hot-city" hover-class="k-press" @click="selectCity(item)">{{ item.label }}</view>
          </view>
          <view class="directory">
            <view class="picker-head">
              <text v-if="!query" class="province-head">省份</text>
              <text>{{ query ? '搜索结果' : province + ' · 城市与目的地' }}</text>
            </view>
            <view class="columns">
              <scroll-view v-if="!query" scroll-y class="province-list" :scroll-into-view="provinceAnchor">
                <view v-for="(p,i) in directory.provinces" :id="'province-' + i" :key="p" class="province" :class="{ chosen: province === p }" @click="province = p">{{ p }}</view>
              </scroll-view>
              <scroll-view :key="province + query" scroll-y class="city-list">
                <view v-for="item in choices" :key="item.key" class="city" hover-class="k-press" @click="selectCity(item)">
                  <text class="city-label">{{ item.label }}</text>
                  <text v-if="query" class="small">{{ item.province }}</text>
                  <k-icon name="chevron-right" :size="15" color="muted" />
                </view>
                <view v-if="!choices.length" class="hint">没找到，换个城市名试试</view>
              </scroll-view>
            </view>
          </view>
        </template>
        <view class="nation" @click="go(R.community + '?tab=guide&all=1')">看看全国旅居日常 <k-icon name="chevron-right" color="muted" :size="14" /></view>
      </view>

      <template v-else-if="city">
        <view class="sheet ideas">
          <view class="idea-tabs">
            <view v-for="tab in ideaTabs" :key="tab.type" class="idea-tab" :class="{ current: category === tab.type }" @click="changeTab(tab.type)">{{ tab.label }}</view>
            <text v-if="ideas.length" class="credit">AI 整理</text>
            <text v-else-if="options.length" class="credit">基础攻略</text>
          </view>
          <text v-if="byCruise" class="disclaimer">{{ cruiseNote }}</text>
          <view v-if="waiting && !options.length" class="hint">正在整理{{ city.label }}的去处和美食…</view>
          <view v-else-if="!options.length" class="hint">
            暂时没找到推荐，可以先排行程
            <text class="action" @click="loadIdeas">再试一次</text>
          </view>
          <view v-for="(row,i) in shownIdeas" :key="row.key" class="idea">
            <text class="index">{{ i + 1 }}</text>
            <view class="detail-text">
              <text class="name">{{ row.name }}</text>
              <text v-if="row.tip" class="caption">{{ row.tip }}</text>
            </view>
            <view class="pin" :class="{ saved: placed[row.key] }" :aria-label="placed[row.key] ? '调整行程' : '加入行程'" @click="selectItem(row)">
              <text v-if="placed[row.key]">第{{ placed[row.key] }}天</text>
              <k-icon v-else name="plus" color="ink" :size="17" />
            </view>
          </view>
          <view v-if="options.length > 3" class="more" @click="expanded = !expanded">{{ expanded ? '收起' : '查看全部 ' + options.length + ' 条' }} <k-icon :name="expanded ? 'chevron-up' : 'chevron-down'" :size="14" color="muted" /></view>
          <text v-if="waiting && options.length" class="note">正在补充智能推荐…</text>
          <view v-else-if="!byCruise && options.length && !ideas.length" class="more" @click="loadIdeas">再试一次智能推荐</view>
          <text v-if="options.length" class="disclaimer">推荐仅供参考，出发前请核实开放时间和交通。</text>
        </view>

        <view id="planner" class="sheet planner">
          <view class="line">
            <text class="heading">行程安排</text>
            <text v-if="generated" class="action" @click="copyRoute">复制行程</text>
          </view>
          <view class="controls">
            <view v-for="counter in counters" :key="counter.unit" class="stepper">
              <view class="step" :class="{ muted: counter.value <= counter.min }" :aria-label="'减少' + counter.unit" @click="step(counter,-1)">−</view>
              <text>{{ counter.value }} {{ counter.unit }}</text>
              <view class="step" :class="{ muted: counter.value >= counter.max }" :aria-label="'增加' + counter.unit" @click="step(counter,1)">＋</view>
            </view>
          </view>
          <view v-if="!generated" class="generate" hover-class="k-press" @click="generate">生成 {{ days }} 天 {{ nights }} 夜路线</view>
          <template v-else>
            <text class="summary">{{ byCruise ? cruiseNote : waiting ? '推荐整理好后会自动补入行程' : ideas.length ? '按天安排的参考路线，可在推荐中点加号调整。' : availableIdeas.length ? '基础行程示例，可点加号指定游玩日期。' : '基础行程示例，暂时没有具体地点推荐。' }}</text>
            <view class="day-tabs">
              <view v-for="d in schedule" :key="d.day" class="day-tab" :class="{ active: activeDay === d.day }" @click="activeDay = d.day">{{ activeDay === d.day ? '第' + d.day + '天' : d.day }}</view>
            </view>
            <view v-if="active" class="day-card">
              <view v-for="(slot,index) in active.slots" :key="index" class="stop">
                <text class="time">{{ slot.time }}</text>
                <view class="track"><view class="dot" /></view>
                <view class="stop-copy" @click="openSlot(slot)">
                  <text :class="{ linked: slot.item && slot.item.id }">{{ slot.text }}</text>
                  <text v-if="slot.item && slot.item.id" class="small">{{ slot.item.type === 'stay' ? '查看房源，尚未预订 ›' : '查看旅居原帖 ›' }}</text>
                </view>
                <text v-if="slot.pinned" class="adjust" @click="selectItem(slot.item)">调整</text>
              </view>
            </view>
          </template>
        </view>

        <view class="sheet local">
          <view class="line"><text class="heading">{{ city.label }}的旅居日常</text><text class="action" @click="loadReferences">刷新</text></view>
          <view v-for="section in sections" :key="section.type" class="collection">
            <text class="collection-title">{{ section.label }}</text>
            <text v-if="referenceBusy && !section.items.length" class="note">正在查找…</text>
            <text v-else-if="section.failed" class="note">加载失败，请点刷新重试</text>
            <text v-else-if="!section.items.length" class="note">暂无同城{{ section.label }}</text>
            <view v-for="row in section.items" :key="row.key" class="local-row">
              <view class="local-detail" @click="openReference(row)">
                <image v-if="row.image" :src="absUrl(row.image)" class="photo" mode="aspectFill" />
                <view class="detail-text">
                  <text class="name ref-name">{{ row.name }}</text>
                  <text class="caption">{{ row.tip }} 详情 ›</text>
                </view>
              </view>
              <view class="add-ref" @click="selectItem(row)">{{ placed[row.key] ? '第' + placed[row.key] + '天 · 调整' : '加入行程' }}</view>
            </view>
            <view v-if="section.more" class="more" @click="loadReferences(true,section.type)">查看更多{{ section.label }}</view>
          </view>
        </view>
      </template>
    </view>
    <view v-if="pending && !picking" class="overlay" @click="pending = null">
      <view class="day-picker" @click.stop>
        <view class="line"><text class="heading">想把它放在哪天？</text><text class="action" @click="pending = null">取消</text></view>
        <text class="selection">{{ pending.name }}</text>
        <view class="day-choices">
          <view v-for="d in schedule" :key="d.day" class="day-option" :class="{ active: placed[pending.key] === d.day }" @click="placeItem(d.day)">第 {{ d.day }} 天</view>
        </view>
        <text v-if="pending.type === 'stay'" class="caption">仅作住宿备选，不会下单或扣款。选在最后一晚之后会同步增加住宿晚数。</text>
        <view v-if="placed[pending.key]" class="remove" @click="removeItem">{{ pending.id ? '从行程移除' : '恢复自动安排' }}</view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref, watch, onUnmounted, nextTick } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { apiCities, apiFeed, apiStayList } from '@/common/api.js'
import { get } from '@/common/request.js'
import { ensureSession, experience, getSessionRevision } from '@/common/experience.js'
import { communityEnabled, featureState, stayBookingEnabled, refreshFeatures } from '@/common/features.js'
import { absUrl } from '@/common/upload.js'
import { go, toast } from '@/common/screen.js'
import R from '@/common/routes.js'
import { guideDirectory, guideIdeas, dailyPlan, localReferences, starterIdeas } from './city-planner.js'

const directory = ref(guideDirectory({}))
const loading = ref(false)
const picking = ref(true)
const province = ref('')
const provinceAnchor = ref('')
const search = ref('')
const city = ref(null)
const query = computed(() => search.value.trim().toLowerCase())
const choices = computed(() => directory.value.cities.filter(c => query.value
  ? c.search.includes(query.value) : c.province === province.value))
const ideaTabs = [{ type:'highlights', label:'小众去处' }, { type:'foods', label:'当地美食' }]
const category = ref('highlights')
const expanded = ref(false)
const ideas = ref([])
const waiting = ref(false)
const byCruise = computed(() => city.value?.name === '三沙')
const cruiseNote = '三沙西沙游请通过正规航线报名，天数和登岛安排以具体航次及海况为准。'
const availableIdeas = computed(() => {
  const base = starterIdeas(city.value)
  if (!ideas.value.length) return base
  // 智能推荐晚到时，用户从基础攻略挑选的地点也要保留。
  return ideas.value.concat(base.filter(b => !ideas.value.some(i => i.key === b.key)
    && (!ideas.value.some(i => i.type === b.type) || placed.value[b.key] || pending.value?.key === b.key)))
})
const options = computed(() => availableIdeas.value.filter(i => i.type === category.value))
const shownIdeas = computed(() => expanded.value ? options.value : options.value.slice(0,3))
const changeTab = type => { category.value = type; expanded.value = false }

const days = ref(3)
const nights = ref(2)
const generated = ref(false)
const activeDay = ref(1)
const pins = ref([])
const pending = ref(null)
const counters = computed(() => [
  { unit:'天', min:1, max:7, value:days.value },
  { unit:'夜', min:0, max:days.value, value:nights.value }
])
const placed = computed(() => {
  const index = {}
  for (const pin of pins.value) index[pin.key] = pin.day
  return index
})
const blankSection = (type,label) => ({ type,label,items:[],page:0,more:false,failed:false })
const posts = ref(blankSection('post','旅居分享'))
const stays = ref(blankSection('stay','住宿'))
const sections = computed(() => stayBookingEnabled.value ? [posts.value,stays.value] : [posts.value])
const references = computed(() => sections.value.flatMap(section => section.items))
const schedule = computed(() => dailyPlan(days.value,nights.value,availableIdeas.value,references.value,pins.value,byCruise.value))
const active = computed(() => schedule.value[activeDay.value-1])
const referenceBusy = ref(false)
let directorySeq = 0, ideasSeq = 0, referenceSeq = 0
let ready = false, disposed = false
const scope = () => String(experience.account?.id || '') + '/' + getSessionRevision()
let owner = scope()

async function loadCities() {
  if (!communityEnabled.value || loading.value) return
  const seq = ++directorySeq
  loading.value = true
  try {
    const data = (await apiCities()).data
    if (seq !== directorySeq) return
    directory.value = guideDirectory(data)
    province.value = directory.value.hot[0]?.province || directory.value.provinces[0] || ''
    alignProvince()
  } catch (e) {
    if (seq === directorySeq) directory.value = guideDirectory({})
  } finally {
    if (seq === directorySeq) loading.value = false
  }
}
function alignProvince() {
  const index = directory.value.provinces.indexOf(province.value)
  provinceAnchor.value = index < 0 ? '' : 'province-' + index
}
function openPicker() {
  if (picking.value) return
  province.value = city.value.province
  alignProvince()
  search.value = ''
  picking.value = true
}
function closePicker() { picking.value = false; search.value = '' }
function resetPlan() {
  pins.value = []
  activeDay.value = 1
  pending.value = null
  generated.value = false
}
function selectCity(item) {
  if (!communityEnabled.value) return
  closePicker()
  uni.pageScrollTo({scrollTop:0,duration:0})
  if (city.value?.key === item.key) return
  city.value = item
  changeTab('highlights')
  resetPlan()
  ideas.value = []
  posts.value = blankSection('post','旅居分享')
  stays.value = blankSection('stay','住宿')
  loadIdeas()
  loadReferences()
}
async function loadIdeas() {
  if (!city.value || !communityEnabled.value) return
  const seq = ++ideasSeq
  const {name,rawProvince:province} = city.value
  if (byCruise.value) { waiting.value = false; return }
  waiting.value = true
  try {
    const result = await get('/app/community/city-guide',{city:name,province},{auth:false,retry:false,timeout:13500})
    if (seq !== ideasSeq) return
    ideas.value = guideIdeas(result.data,city.value)
  } catch (e) {
    if (seq === ideasSeq) ideas.value = []
  } finally {
    if (seq === ideasSeq) waiting.value = false
  }
}

async function loadReferences(more = false, target = '') {
  if (!city.value || !communityEnabled.value || (more === true && referenceBusy.value)) return
  const seq = ++referenceSeq, identity = scope()
  const selected = city.value
  const current = () => seq === referenceSeq && identity === scope() && !disposed
  referenceBusy.value = true
  const targets = sections.value.filter(section => !target || section.type === target)
  await Promise.all(targets.map(async section => {
    const start = more === true ? section.page+1 : 1
    // 刷新时已加入行程的内容可能来自后续页。保留相同的查询深度，成功后再替换。
    const end = more === true || !section.items.some(item => placed.value[item.key]) ? start : Math.max(start,section.page)
    const post = section.type === 'post'
    section.failed = false
    try {
      const merged = new Map()
      if (start > 1) for (const item of section.items) merged.set(item.key,item)
      for (let page = start; page <= end; page++) {
        const place = {city:selected.name,guideProvince:selected.rawProvince}
        const response = post ? await apiFeed({...place,kind:'daily',sort:'new',page})
          : await apiStayList({...place,pageNum:page,pageSize:6})
        if (!current()) return
        const data = response.data
        if (!Array.isArray(data?.rows)) throw new Error('缺少列表')
        for (const item of localReferences(data.rows,selected,section.type)) merged.set(item.key,item)
        if (!data.hasMore || page === end) {
          section.items = Array.from(merged.values())
          section.more = !!data.hasMore
          section.page = page
          break
        }
      }
    } catch (e) {
      if (current()) section.failed = true
    }
  }))
  if (!current()) return
  referenceBusy.value = false
  if (more !== true) {
    const valid = new Set([...availableIdeas.value,...references.value].map(item => item.key))
    pins.value = pins.value.filter(pin => valid.has(pin.key))
    if (pending.value && !valid.has(pending.value.key)) pending.value = null
  }
}

function syncAccount() {
  if (owner === scope()) return
  owner = scope()
  referenceSeq++
  posts.value = blankSection('post','旅居分享')
  stays.value = blankSection('stay','住宿')
  resetPlan()
  if (ready && city.value) loadReferences()
}
watch(() => experience.account?.id, syncAccount, {flush:'sync'})
watch(stayBookingEnabled, enabled => {
  if (!enabled) {
    stays.value = blankSection('stay','住宿')
    pins.value = pins.value.filter(pin => !pin.key.startsWith('stay/'))
    if (pending.value?.type === 'stay') pending.value = null
  }
  if (ready && city.value) loadReferences()
})
watch(communityEnabled, enabled => {
  if (enabled && ready) loadCities()
  if (enabled) return
  directorySeq++; ideasSeq++; referenceSeq++
  picking.value = true
  city.value = null
  loading.value = waiting.value = referenceBusy.value = false
  resetPlan()
})
onLoad(async () => {
  await Promise.all([ensureSession().catch(() => null),refreshFeatures().catch(() => null)])
  if (disposed) return
  owner = scope()
  ready = true
  await loadCities()
})
onShow(syncAccount)
onUnmounted(() => { disposed = true; directorySeq++; ideasSeq++; referenceSeq++ })

function step(counter,delta) {
  const next = counter.value + delta
  if (next < counter.min || next > counter.max) return
  if (counter.unit === '天') {
    const standard = nights.value === days.value - 1
    days.value = next
    nights.value = standard ? next - 1 : Math.min(nights.value,next)
    activeDay.value = Math.min(activeDay.value,next)
    if (pins.value.some(pin => pin.day > next)) {
      pins.value = pins.value.map(pin => ({ ...pin,day:Math.min(pin.day,next) }))
      toast('超出天数的安排已移到最后一天')
    }
  } else nights.value = next
  if (pins.value.some(pin => pin.key.startsWith('stay/') && pin.day > nights.value)) {
    pins.value = nights.value
      ? pins.value.map(pin => pin.key.startsWith('stay/') ? { ...pin, day:Math.min(pin.day,nights.value) } : pin)
      : pins.value.filter(pin => !pin.key.startsWith('stay/'))
    toast(nights.value ? '超出晚数的住宿备选已移到最后一晚' : '不住店的行程已移除住宿备选')
  }
}
function generate() {
  generated.value = true
  activeDay.value = 1
}
function selectItem(item) { pending.value = item }
function removeItem() {
  pins.value = pins.value.filter(p => p.key !== pending.value.key)
  pending.value = null
}
function placeItem(day) {
  const item = pending.value
  if (!item || !communityEnabled.value || day < 1 || day > days.value) return
  if (item.type === 'stay' && !stayBookingEnabled.value) return
  if (item.type === 'stay') nights.value = Math.max(nights.value,day)
  removeItem()
  pins.value.push({ key:item.key,day })
  activeDay.value = day
  generated.value = true
  nextTick(() => uni.pageScrollTo({ selector:'#planner', offsetTop:-100, duration:240 }))
}
function openReference(item) {
  if (!communityEnabled.value || !item?.id) return
  if (item.type === 'post') go(R.community + '?postId=' + item.id)
  if (item.type === 'stay' && stayBookingEnabled.value) go(R.stayDetail + '?stayId=' + item.id)
}
function openSlot(slot) { if (slot.item?.id) openReference(slot.item) }
function copyRoute() {
  const lines = [city.value.label + ' · ' + days.value + ' 天 ' + nights.value + ' 夜']
  if (byCruise.value) lines.push(cruiseNote)
  for (const day of schedule.value) {
    lines.push('第' + day.day + '天')
    for (const slot of day.slots) lines.push(slot.time + ' · ' + slot.text)
  }
  lines.push('仅作行程参考，住宿需单独预订。')
  uni.setClipboardData({data:lines.join('\n'),fail:() => toast('复制失败，请重试')})
}
</script>

<style scoped>
.guide { color:#342e25; background:#f8f6ef; --pine:#256256; --muted:#786f61; --line:#eee9df; }
.guide-body { padding:10px 15px calc(32px + env(safe-area-inset-bottom)); }
.guide-hero { position:relative; display:flex; align-items:center; overflow:hidden; height:34vw; min-height:110px; max-height:230px; border-radius:17px; background:#fce7be; }
.hero-art { position:absolute; inset:0; height:100%; width:100%; }
.hero-copy { position:relative; display:flex; flex-direction:column; align-items:flex-start; gap:6px; padding:0 0 0 16px; max-width:63%; }
.destination { color:#393323; font-size:clamp(20px,5.65vw,30px); line-height:1.25; font-weight:700; font-family:STSong,SimSun,serif; }
.eyebrow,.hero-sub { color:#584733; font-size:12px; }
.change-city { display:flex; align-items:center; gap:4px; border-radius:7px; padding:5px 9px; background:rgba(255,253,243,.87); color:#4f432e; font-size:12px; }
.place-search,.line,.idea-tabs,.city,.stepper,.day-choices,.day-tabs,.controls,.local-detail,.local-row,.idea,.nation,.more,.hot-row { display:flex; align-items:center; }
.line,.controls,.stepper { justify-content:space-between; }
.line .action { flex-shrink:0; white-space:nowrap; margin-left:8px; }
.place-search { gap:9px; margin-top:14px; border:1px solid #ebe7db; background:#fff; padding:0 13px; height:44px; border-radius:12px; }
.place-input { min-width:0; flex:1; font-size:14px; height:100%; }
.clear { padding:8px; }
.hot-row { margin:12px 0; flex-wrap:wrap; gap:7px; }
.hot-city { background:#e6eee7; color:#215d50; font-size:13px; padding:7px 11px; border-radius:8px; }
@media (max-width:355px) {
  .hot-city { box-sizing:border-box; width:calc((100% - 14px) / 3); padding:7px 2px; text-align:center; }
  .destination { font-size:18px; }
}
.directory,.sheet { background:#fff; border-radius:16px; overflow:hidden; margin-top:13px; }
.picker-head { display:flex; align-items:center; font-size:12px; color:var(--muted); min-height:39px; line-height:1.45; border-bottom:1px solid var(--line); }
.picker-head text { padding-left:17px; box-sizing:border-box; }
.province-head,.province-list { width:36%; flex-shrink:0; }
.columns { display:flex; height:clamp(290px,46vh,540px); }
.province-list { height:100%; background:#f2eee5; }
.city-list { flex:1; min-width:0; height:100%; }
.province,.city { min-height:46px; padding:11px 17px; line-height:1.5; box-sizing:border-box; font-size:15px; }
.province { position:relative; font-size:14px; color:#706552; }
.province.chosen { color:var(--pine); font-weight:600; background:white; }
.province.chosen::before { content:''; position:absolute; left:0; top:13px; width:3px; height:20px; background:var(--pine); border-radius:0 4px 4px 0; }
.city { gap:8px; border-bottom:1px solid #f4f0ea; }
.city-label { flex:1; }
.nation,.more { justify-content:center; gap:4px; color:var(--muted); font-size:13px; min-height:40px; }
.nation { margin-top:9px; }
.hint { text-align:center; font-size:14px; line-height:1.7; color:var(--muted); padding:25px 8px; }
.hint .action { display:block; padding-top:8px; }
.sheet { padding:16px; }
.heading,.idea-tab { font-size:17px; font-weight:650; line-height:1.45; }
.idea-tabs { gap:20px; border-bottom:1px solid var(--line); }
.idea-tab { padding-bottom:11px; position:relative; font-weight:500; font-size:15px; color:var(--muted); }
.idea-tab.current { color:var(--pine); font-weight:700; }
.current::after { content:''; position:absolute; height:3px; left:16%; right:16%; bottom:-1px; border-radius:4px; background:var(--pine); }
.credit { font-size:11px; color:#917048; padding-bottom:11px; margin-left:auto; }
.idea,.local-row { gap:11px; padding:13px 0; }
.idea + .idea,.local-row + .local-row { border-top:1px solid var(--line); }
.index { align-self:flex-start; font-size:14px; line-height:22px; color:#ad6934; font-weight:700; font-variant-numeric:tabular-nums; }
.detail-text,.local-detail { flex:1; min-width:0; }
.name,.caption,.note,.disclaimer,.summary,.small,.selection { display:block; }
.name { font-size:15px; font-weight:600; line-height:1.5; }
.caption,.note,.small,.summary,.selection,.disclaimer { color:var(--muted); font-size:13px; line-height:1.55; margin-top:3px; overflow-wrap:anywhere; }
.small { font-size:12px; }
.disclaimer { font-size:11px; color:#8b8173; }
.pin { display:flex; justify-content:center; align-items:center; min-width:34px; color:var(--pine); height:34px; border-radius:50%; background:#f4f2eb; }
.pin.saved { border-radius:8px; padding:0 6px; font-size:12px; background:#e8f2e9; }
.controls { gap:12px; margin-top:15px; }
.stepper { flex:1; border-radius:11px; background:#f6f4ee; font-size:15px; font-weight:600; }
.step { text-align:center; width:36px; line-height:42px; font-weight:500; font-size:18px; color:var(--pine); }
.muted { color:#b9b5a8; }
.generate { background:var(--pine); color:#fff; border-radius:12px; text-align:center; line-height:46px; margin-top:14px; font-weight:600; font-size:15px; }
.day-tabs { margin:13px 0 17px; gap:5px; }
.day-tab { flex:1; line-height:33px; font-size:13px; text-align:center; border-radius:9px; background:#f6f4ee; }
.day-tab.active { flex:1.75; }
.day-tab.active,.day-option.active { color:#fff; background:var(--pine); }
.summary { margin-top:12px; font-size:12px; }
.stop { display:flex; align-items:flex-start; font-size:14px; line-height:22px; }
.stop-copy { flex:1; padding-bottom:16px; overflow-wrap:anywhere; }
.time { font-size:12px; color:var(--muted); }
.track { position:relative; align-self:stretch; width:1px; margin:0 16px; }
.track::before { content:''; position:absolute; top:11px; left:0; bottom:-11px; width:100%; background:#dfd8c6; }
.dot { position:absolute; top:8px; left:-3px; width:7px; height:7px; border-radius:50%; background:#ba7441; }
.stop:last-child .track::before { display:none; }
.stop:last-child .stop-copy { padding-bottom:0; }
.linked,.action,.adjust { color:var(--pine); font-weight:550; }
.action,.adjust { font-size:13px; }
.adjust { margin-left:10px; }
.collection-title { display:block; color:#8b572f; font-weight:550; font-size:14px; margin-top:16px; }
.local-detail { gap:10px; }
.photo { width:44px; height:48px; border-radius:9px; flex-shrink:0; }
.ref-name { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; word-break:break-all; overflow:hidden; font-size:14px; }
.add-ref { padding:8px; border-radius:8px; background:#e9f1eb; font-size:12px; color:var(--pine); }
.overlay { position:fixed; z-index:90; top:0; left:0; right:0; bottom:0; display:flex; align-items:flex-end; background:rgba(39,35,26,.35); }
.day-picker { width:100%; padding:21px 20px calc(26px + env(safe-area-inset-bottom)); background:#fffdfa; border-radius:22px 22px 0 0; }
.selection { margin-top:8px; color:#755436; }
.day-choices { flex-wrap:wrap; gap:10px; padding:17px 0; }
.day-option { background:#f3efe4; font-size:14px; line-height:43px; width:calc(25% - 8px); text-align:center; border-radius:10px; }
.remove { margin-top:12px; font-size:14px; color:#a04f3d; line-height:42px; text-align:center; }
</style>
