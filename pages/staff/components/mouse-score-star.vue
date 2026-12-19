<template>
  <view class="score-star t-M-staff-components-mouse-score-star-L2" role="button" :aria-label="description" hover-class="k-press" @click="emit('click')">
    <view class="score-star__title"><text>服务分</text><text class="score-star__total">{{ total }}</text><k-icon name="chevron-right" :size="12" color="green"/></view>
    <view class="score-star__plot">
      <image class="score-star__image" :src="picture" mode="aspectFit"/>
      <text v-for="(axis, i) in axes" :key="axis.key" class="score-star__axis" :class="'axis-' + i">{{ axis.short }}</text>
    </view>
    <text v-if="!complete" class="score-star__empty">{{ failed ? '暂未读取 · 查看详情' : '六项分数待同步' }}</text>
  </view>
</template>
<script setup>
import { computed } from 'vue'
const props = defineProps({ score: Object, failed: Boolean })
const emit = defineEmits(['click'])
const axes = [
  { key: 'review', short: '满意' }, { key: 'relation', short: '关系' },
  { key: 'retain', short: '留存' }, { key: 'response', short: '响应' },
  { key: 'activity', short: '内容' }, { key: 'comply', short: '合规' }
]
const total = computed(() => props.score?.total == null ? '—' : String(Number(Number(props.score.total).toFixed(1))))
const dims = computed(() => axes.map(axis => props.score?.dims?.find(item => item.key === axis.key)))
const complete = computed(() => dims.value.every(dim => dim && dim.score != null && Number.isFinite(Number(dim.score)) && Number(dim.max) > 0))
const description = computed(() => ['查看服务分明细', total.value, ...dims.value.filter(Boolean).map(dim => dim.label + ' ' + dim.score + '/' + dim.max)].join('，'))
function point(index, radius) {
  const angle = index * Math.PI / 3 - Math.PI / 2
  return [50 + Math.cos(angle) * radius, 50 + Math.sin(angle) * radius].map(v => Number(v.toFixed(2))).join(',')
}
// 六个尖角共用各自的满分刻度，原始分值不同也能比较完成比例。
function star(radii) {
  return radii.flatMap((r, i) => [point(i, r), point(i + 0.5, Math.min(r, radii[(i + 1) % 6]) * 0.58)]).join(' ')
}
const picture = computed(() => {
  const grid = [22, 44].map(r => '<polygon points="' + star(axes.map(() => r)) + '" fill="none" stroke="#cbd5bf" stroke-width="1.5"/>').join('')
  const spokes = axes.map((_, i) => '<path d="M50 50 L' + point(i, 44) + '" stroke="#d4ddcd" stroke-width="1"/>').join('')
  let data = ''
  if (complete.value) {
    const radii = dims.value.map(d => 44 * Math.max(0, Math.min(1, Number(d.score) / Number(d.max))))
    const tips = radii.map((r, i) => {
      const [x, y] = point(i, r).split(',')
      return '<circle cx="' + x + '" cy="' + y + '" r="2.6" fill="#446644"/>'
    }).join('')
    data = '<polygon points="' + star(radii) + '" fill="#a0bb90" fill-opacity=".76" stroke="#53784b" stroke-width="1.7" stroke-linejoin="round"/>' + tips
  }
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' + grid + spokes + data + '</svg>'
  return 'data:image/svg+xml;base64,' + uni.arrayBufferToBase64(Uint8Array.from(svg, c => c.charCodeAt(0)).buffer)
})
</script>
<style scoped>
.score-star{width:136px;flex:none;color:#385538}
.score-star__title{display:flex;align-items:center;justify-content:flex-end;gap:5px;font-size:13px;font-weight:600}
.score-star__total{font-size:20px;font-weight:700;line-height:24px;font-variant-numeric:tabular-nums}
.score-star__plot{position:relative;height:93px;width:128px;margin:2px 0 0 auto}
.score-star__image{position:absolute;left:27px;top:9px;width:74px;height:74px}
.score-star__axis{position:absolute;font-size:10px;line-height:13px;color:#51634c}
.axis-0,.axis-3{left:50%;transform:translateX(-50%)}.axis-0{top:0}.axis-3{bottom:0}
.axis-1,.axis-2{left:calc(50% + 32px)}.axis-4,.axis-5{right:calc(50% + 32px)}
.axis-1,.axis-5{top:22px}.axis-2,.axis-4{bottom:22px}
.score-star__empty{display:block;text-align:right;font-size:10px;color:var(--k-muted)}
</style>
