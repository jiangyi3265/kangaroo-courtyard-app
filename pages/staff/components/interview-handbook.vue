<template>
  <view class="manual">
    <view class="manual-tabs">
      <button v-for="(name, i) in sections" :key="name" class="manual-tab t-M-interview-guide-tab" :class="{chosen: selected === i}" :aria-pressed="selected === i" @click="select(i)">{{ name }}</button>
    </view>
    <text class="manual-desc">{{ description }}</text>
    <view v-for="(part,i) in parts" :key="part.key" class="chapter">
      <button class="chapter-toggle t-M-interview-guide-open" :aria-expanded="opened === part.key" @click="toggle(part.key)">
        <text class="chapter-no">{{ i + 1 }}</text>
        <text class="chapter-name">{{ title(part.title) }}</text>
        <text v-if="selected === 0" class="chapter-count">{{ part.lines.length }} 问</text>
        <k-icon :name="opened === part.key ? 'chevron-up' : 'chevron-down'" :size="14" color="muted" />
      </button>
      <view v-if="opened === part.key" class="chapter-detail">
        <text v-if="hint(part.title)" class="chapter-hint">{{ hint(part.title) }}</text>
        <view v-for="(line,n) in part.lines" :key="line" class="chapter-line">
          <text v-if="part.key !== 'share'" class="chapter-index">{{ n + 1 }}.</text>
          <text selectable class="chapter-content">{{ line }}</text>
        </view>
        <view v-for="row in part.rows" :key="row[1]" class="chapter-row">
          <text class="chapter-lead">{{ row[0] }}</text>
          <view v-for="(cell,k) in row" :key="k">
            <text v-if="k > 0" selectable>{{ part.labels[k] }} · {{ cell }}</text>
          </view>
        </view>
        <button v-if="part.key === 'share'" class="manual-copy t-M-interview-guide-copy" @click="copyMessage"><k-icon name="copy" :size="14" color="red" />复制给义工</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { copy } from '@/common/ui.js'
import handbook from '../interview-handbook.json'

const sections = ['提问 41 题', '拍摄指南', '追问技巧']
const selected = ref(0)
const opened = ref('')
const parts = computed(() => [handbook.topics, handbook.planning, handbook.coaching][selected.value])
const description = computed(() => [
  handbook.interview[2],
  handbook.intro.join('\n\n'),
  '聊到对方在意的事，就顺着多问一句。'
][selected.value])
const title = value => value.replace(/^(?:[一二三四五六七]、|6\.\d\s*)/, '').split('（')[0].trim()
const hint = value => value.match(/（(.+)）/)?.[1] || ''
function select(i) {
  if (i !== selected.value) { selected.value = i; opened.value = '' }
}
function toggle(key) { opened.value = opened.value === key ? '' : key }
async function copyMessage() {
  const message = handbook.planning.find(x => x.key === 'share').lines[0]
  if (!await copy(message, '已复制，可发给义工')) uni.showToast({ title: '请长按上方文字复制', icon: 'none' })
}
</script>

<style scoped>
.manual { color:var(--k-ink); }
.manual-tabs { display:flex; margin:12px 0; padding:3px; background:var(--k-fill); border-radius:10px; }
.manual button { margin:0; padding:0; border:none; border-radius:0; background:transparent; font-size:14px; font-weight:500; line-height:1.5; color:inherit; }
.manual button::after { border:none; }
.manual .manual-tab { flex:1; min-width:0; min-height:38px; color:var(--k-ink2); font-size:13px; }
.manual .chosen { background:var(--k-paper); color:var(--k-red-deep); border-radius:8px; box-shadow:0 1px 4px rgba(85,58,31,.1); font-weight:600; }
.manual-desc,.chapter-hint { display:block; margin-bottom:10px; color:var(--k-ink2); font-size:13px; line-height:1.7; white-space:pre-line; }
.chapter { border-top:1px solid var(--k-line); }
.manual .chapter-toggle { display:flex; width:100%; align-items:center; gap:9px; min-height:48px; text-align:left; }
.chapter-no { font-variant-numeric:tabular-nums; color:var(--k-red-deep); font-size:12px; text-align:center; width:22px; line-height:22px; background:var(--k-red-soft,#faf0e1); border-radius:7px; }
.chapter-name,.chapter-content { flex:1; min-width:0; }
.chapter-count { font-size:12px; color:var(--k-ink2); }
.chapter-detail { padding:0 4px 8px; font-size:14px; line-height:1.7; }
.chapter-line { display:flex; gap:8px; margin-bottom:10px; }
.chapter-index { color:var(--k-red-deep); min-width:16px; text-align:right; }
.chapter-row { display:block; padding:9px 0; }
.chapter-lead { display:block; font-weight:600; margin-bottom:3px; color:var(--k-red-deep); }
.manual .manual-copy { display:flex; align-items:center; justify-content:center; gap:6px; background:#faf1e6; color:var(--k-red-deep); min-height:40px; border-radius:10px; }
</style>
