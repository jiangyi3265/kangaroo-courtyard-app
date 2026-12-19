.source { color: var(--k-red-deep); font-weight: 600; }
<template>
  <view class="ideas">
    <view class="head">
      <view class="toggle" role="button" :aria-expanded="expanded" hover-class="k-press" @click="toggle">
        <k-icon name="sparkles" :size="17" color="red" />
        <text class="title">{{ expanded ? (IDEA_GROUPS * 3 + ' 个灵感') : '不知道玩什么？' }}</text>
        <k-icon v-if="expanded" name="chevron-up" :size="13" color="muted" />
        <text v-else class="action">AI 帮我想 ›</text>
      </view>
      <view v-if="expanded" class="pager">
        <view class="prev" role="button" aria-label="上一组" hover-class="k-press" @click="change(-1)">
          <k-icon name="chevron-left" :size="16" color="red" />
        </view>
        <text class="count" aria-live="polite">{{ batch+1 }}/{{ IDEA_GROUPS }} 组</text>
        <view class="again" role="button" hover-class="k-press" @click="change(1)">换一组 ›</view>
      </view>
    </view>
    <view v-if="expanded" class="list" @touchstart="lock">
      <view v-for="(item,i) in rows" :key="item.title" class="item">
        <view class="line">
          <view class="preview" role="button" :aria-expanded="opened===i" hover-class="k-press" @click="preview(i)">
            <view class="when"><text>{{ item.when.slice(0,2) }}</text><text>{{ item.startTime.slice(11) }}</text></view>
            <view class="summary">
              <view class="topic"><text :class="{'cut':opened!==i}">{{ item.title }}</text><k-icon :name="opened===i?'chevron-up':'chevron-down'" :size="13" color="muted" /></view>
              <text v-if="opened!==i" class="intro cut">{{ item.intro }}</text>
            </view>
          </view>
          <view class="use" role="button" :aria-label="'填入'+item.title" hover-class="k-press" @click.stop="choose(item)">填入</view>
        </view>
        <view v-if="opened===i" class="details" @click="preview(i)">
          <text class="body"><text v-if="item.model" class="source">AI 推荐 · </text>{{ item.intro }}</text>
          <view class="date"><text>活动时间</text><text>{{ item.startTime }} – {{ item.endTime.slice(11) }}</text></view>
          <view class="date"><text>报名截止</text><text>{{ item.deadline }}</text></view>
        </view>
      </view>
    </view>
  </view>
</template>
<script setup>
import {ref,onMounted,onUnmounted,watch} from 'vue'
import {post} from '@/common/request.js'
import {experience} from '@/common/experience.js'
import {IDEA_GROUPS,ideaGroups,recommendedRows} from '../activity-ideas.js'
const props=defineProps({city:String,auto:Boolean})
const emit=defineEmits(['choose'])
const expanded=ref(false),batch=ref(0),rows=ref([]),opened=ref(-1)
let serial=0,groups=[],day=-1
const requested=new Set()
// 用户已经在看或点某一条时，迟到的推荐不能替换眼前的内容。
function lock(){serial++}
function preview(i){lock();opened.value=opened.value===i?-1:i}
function choose(item){emit('choose',item);close()}
function close(){lock();expanded.value=false;opened.value=-1;rows.value=[]}
watch(()=>[props.city,experience.account?.id],()=>{close();batch.value=0;day=-1})
onUnmounted(lock)
onMounted(()=>{if(props.auto)generate(0)})
function toggle(){if(expanded.value)close();else generate(batch.value)}
function change(step){generate((batch.value+step+IDEA_GROUPS)%IDEA_GROUPS)}
async function generate(n){
  const now=Date.now(),today=Math.floor((now+8*3600000)/86400000)
  if(today!==day){
    day=today;requested.clear()
    groups=ideaGroups(now,[],props.city)
  }
  const seq=++serial
  expanded.value=true;batch.value=n;opened.value=-1;rows.value=groups[n]
  // 旧服务只支持前三组。先显示完整本地候选，每组最多请求一次，翻页无需等待。
  if(!experience.account?.id||n>=3||requested.has(n))return
  const first=requested.size===0
  requested.add(n)
  try{
    const {data}=await post('/app/activities/ideas',{city:props.city,batch:n},{timeout:20000})
    if(seq!==serial)return
    // 翻过页就不再改变其他组的顺序，保证来回查看时内容稳定。
    if(first&&Array.isArray(data?.themes)&&data.themes.length)groups=ideaGroups(now,data.themes.slice(0,3),props.city)
    const result=data?.source==='model'&&recommendedRows(groups,n,data.rows)
    if(result)groups[n]=result
    rows.value=groups[n]
  }catch{/* 无网时继续浏览本地的十组玩法。 */}
}
</script>
<style scoped>
.ideas { background: var(--k-red-soft); color: var(--k-red-deep); padding: 0 14px; border-radius: 15px; margin-bottom: 10px; }
.head, .toggle, .pager, .prev, .line, .preview, .topic, .date { display: flex; align-items: center; }
.toggle { flex: 1; min-height: 46px; gap: 5px; }
.title, .topic { font-size: 15px; font-weight: 600; }
.action, .again { line-height: 46px; margin-left: auto; font-size: 14px; }
.prev { width: 34px; height: 44px; justify-content: center; }
.count { font-size: 12px; color: var(--k-muted); font-variant-numeric: tabular-nums; }
.again { padding-left: 12px; font-weight: 600; }
.item { border-top: 1px solid var(--k-line2); }
.preview { min-width: 0; flex: 1; padding: 10px 6px 10px 0; gap: 10px; }
.when { display: flex; flex-direction: column; text-align: center; font-size: 12px; line-height: 18px; min-width: 38px; font-variant-numeric: tabular-nums; }
.summary { min-width: 0; flex: 1; }
.topic { gap: 3px; line-height: 22px; color: var(--k-ink); }
.topic > text { min-width: 0; overflow-wrap: anywhere; text-wrap: balance; }
.cut { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.intro { font-size: 12px; line-height: 18px; color: var(--k-muted); }
.use { font-size: 13px; font-weight: 600; line-height: 36px; padding: 0 10px; background: var(--k-paper); border-radius: 18px; }
.details { padding: 10px 12px; margin-bottom: 12px; border-radius: 10px; background: var(--k-paper); color: var(--k-ink2); }
.body { display: block; margin-bottom: 7px; font-size: 14px; line-height: 22px; white-space: pre-line; overflow-wrap: anywhere; }
.date { gap: 8px; font-size: 12px; line-height: 20px; font-variant-numeric: tabular-nums; flex-wrap: wrap; }
.date > text:first-child { color: var(--k-muted); }
@media (max-width: 359px) {
  .ideas { padding: 0 10px; }
  .again { padding-left: 8px; }
  .preview { gap: 6px; }
}
</style>
