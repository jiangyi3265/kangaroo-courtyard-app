<template>
  <view>
    <view class="k-mask" @click="emit('close')" @touchmove.stop.prevent />
    <view class="k-sheet city-sheet">
      <view class="k-sheet__handle" />
      <view class="city-head">
        <text>选择城市</text>
        <view class="city-close" role="button" aria-label="关闭" hover-class="k-press-s" @click="emit('close')"><k-icon name="x" :size="20" color="ink2" /></view>
      </view>
      <view class="city-search">
        <k-icon name="search" :size="16" color="muted" />
        <input v-model="keyword" class="city-input" maxlength="30" confirm-type="search" placeholder="搜索城市或拼音" />
        <view v-if="keyword" class="city-close" role="button" aria-label="清空搜索" hover-class="k-press-s" @click="keyword = ''"><k-icon name="x" :size="16" color="muted" /></view>
      </view>
      <scroll-view class="city-list" scroll-y>
        <view v-if="!keyword.trim()" class="city-row" :class="{ on: !city }" hover-class="k-press" role="button" @click="emit('choose', '')">
          <text>全部城市</text><k-icon v-if="!city" name="check" :size="18" color="red" />
        </view>
        <text v-if="state === 'loading'" class="city-state">正在读取城市…</text>
        <view v-else-if="state === 'failed'" class="city-state" role="button" hover-class="k-press" @click="load">城市列表读取失败，点这里重试</view>
        <text v-else-if="!options.length" class="city-state">{{ keyword.trim() ? '没有找到匹配的城市' : '这个类型暂时没有在招城市' }}</text>
        <view v-for="item in options" :key="item.name" class="city-row" :class="{ on: city === item.name }" role="button" hover-class="k-press" @click="emit('choose', item.name)">
          <text>{{ item.name }}</text><k-icon v-if="city === item.name" name="check" :size="18" color="red" />
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { pickerEntries, searchPickerEntries } from '@/common/city-picker-model.js'
import { loadJobCities, loadJobCityDirectory } from '../job-city-source.js'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' } })
const props = defineProps({ city: String, type: String })
const emit = defineEmits(['choose', 'close'])
const keyword = ref('')
const state = ref('loading')
const entries = ref([])
const options = computed(() => searchPickerEntries(entries.value, keyword.value, true))

async function load() {
  state.value = 'loading'
  try {
    const [cities, directory] = await Promise.all([loadJobCities(props.type), loadJobCityDirectory().catch(() => ({}))])
    entries.value = pickerEntries(directory, cities)
    state.value = 'ready'
  } catch {
    state.value = 'failed'
  }
}
load()
</script>

<style scoped>
.city-sheet { box-sizing: border-box; }
.city-head, .city-row { display: flex; align-items: center; justify-content: space-between; }
.city-head { font-size: 16px; font-weight: 600; color: var(--k-ink); }
.city-close { width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; }
.city-search { display: flex; gap: 8px; align-items: center; margin: 8px 0; padding-left: 12px; background: var(--k-page); border-radius: 20px; }
.city-input { flex: 1; min-width: 0; height: 38px; font-size: 14px; }
.city-list { height: 42vh; }
.city-row { min-height: 44px; border-bottom: 1px solid var(--k-line); padding: 0 8px; font-size: 14px; color: var(--k-ink); }
.city-row.on { font-weight: 600; color: var(--k-red-deep); }
.city-state { display: block; text-align: center; padding: 20px 0; font-size: 13px; color: var(--k-muted); }
</style>
