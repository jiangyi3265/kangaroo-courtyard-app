<template>
  <view class="atlas">
    <view class="tools">
      <view class="label"><k-icon name="map-pin" :size="17" color="red"/><text>{{ center?'附近 10 公里':locating?'正在定位…':(region||city)+'活动地图' }}</text></view>
      <button v-if="center || locating" class="locate" @click="$emit('whole')">看我城市</button>
      <button v-else class="locate" @click="$emit('nearby')">看我附近</button>
    </view>
    <!-- #ifdef MP-WEIXIN -->
    <view v-if="locating && !center" class="atlas-map waiting">正在找附近的活动…</view>
    <map v-else-if="focus" :key="center?'nearby':city" class="atlas-map" :latitude="focus.latitude" :longitude="focus.longitude" :markers="markers"
      :include-points="points" :show-location="!!center" :scale="scale" :enable-scroll="true"
      :enable-zoom="true" :enable-rotate="false" @markertap="select" @callouttap="select"/>
    <view v-else class="choose-area" role="button" hover-class="k-press" @click="$emit('city')">
      <k-icon name="map-pin" :size="22" color="red" /><text>选一座城市看活动地图 ›</text>
    </view>
    <!-- #endif -->
    <view v-if="current" class="event">
      <view class="body" role="button" hover-class="k-press" @click="$emit('open',current)">
        <view class="row"><text class="name">{{ current.title }}</text><text class="distance" v-if="current.distance">{{ current.distance }}</text></view>
        <text class="meta">{{ current.when }} · {{ current.place }}{{ current.full?' · 已满员':'' }}</text>
      </view>
      <button v-if="events.length>1" class="next" @click="next">下一场 {{ index+1 }}/{{events.length}}</button>
      <button v-else class="next" @click="$emit('open',current)">查看详情 ›</button>
    </view>
    <text v-else-if="!locating && !notice && !error && (busy || center || (loaded && groups.length && !failed))" class="hint">{{ busy?'正在查找附近活动…':center?'附近 10 公里暂无可报名的集合点':'活动暂未标注集合点，详情见下方' }}</text>
    <text v-if="notice || error" class="hint note">{{ notice || error }}</text>
  </view>
</template>
<script setup>
import {computed,ref,watch,onUnmounted} from 'vue'
import {post} from '@/common/request.js'
import {mapEvents,nearbyQuery} from '../activity-nearby.js'
import {activityCityFrame,frameCorners} from '../activity-city-point.js'
const props=defineProps({groups:Array,city:String,region:String,keyword:String,source:String,loaded:Boolean,failed:Boolean,
  bounds:Array,center:Object,locating:Boolean,notice:String,refresh:Number})
defineEmits(['open','city','whole','nearby'])
const remote=ref([]),busy=ref(false),error=ref(''),selected=ref(0)
let seq=0
onUnmounted(()=>{seq++})
watch([()=>props.center,()=>props.source,()=>props.refresh],async ([point,source])=>{
  const token=++seq
  busy.value=!!point
  remote.value=[]
  error.value=''
  selected.value=0
  if(!point)return
  try{
    const {data}=await post('/app/activities/nearby',nearbyQuery(point,source),{auth:false})
    if(token===seq)remote.value=Array.isArray(data)?data:[]
  }catch{
    if(token===seq)error.value='附近活动暂时加载失败，目前仅筛选已加载的活动。'
  }finally{if(token===seq)busy.value=false}
},{immediate:true})
watch([()=>props.city,()=>props.keyword],()=>{selected.value=0})
const events=computed(()=>{
  const listed=(props.groups||[]).reduce((r,g)=>r.concat(g.items),[])
  return mapEvents(props.center?[...remote.value,...listed]:listed,props.center,props.keyword,props.source)
})
const index=computed(()=>Math.max(0,events.value.findIndex(x=>x.activityId===selected.value)))
const current=computed(()=>events.value[index.value]||null)
const frame=computed(()=>activityCityFrame(props.city,props.bounds))
const focus=computed(()=>props.center || (props.region && current.value) || frame.value?.focus || current.value || null)
const scale=computed(()=>props.center?10:frame.value?8:11)
const points=computed(()=>{
  if(props.center)return frameCorners(props.center,10)
  // 省内推荐和全国列表不把不同城市强行挤在一张地图上。
  if(props.region || !frame.value)return []
  return frame.value.corners.concat(events.value.map(({latitude,longitude})=>({latitude,longitude})))
})
const markers=computed(()=>events.value.map((x,i)=>{
  const chosen=i===index.value
  return {id:i+1,latitude:x.latitude,longitude:x.longitude,iconPath:'/static/media/map-marker.png',
    width:chosen?28:20,height:chosen?34:25,zIndex:chosen?20:2,
    callout:{content:x.title.slice(0,13),display:chosen?'ALWAYS':'BYCLICK',color:'#573522',bgColor:'#fffaf1',padding:6,borderRadius:8,fontSize:12}}
}))
function select(e){
  const item=events.value[Number(e.detail?.markerId??e.markerId)-1]
  if(item)selected.value=item.activityId
}
function next(){selected.value=events.value[(index.value+1)%events.value.length].activityId}
</script>
<style scoped>
.atlas{border-radius:16px;background:var(--k-paper);overflow:hidden;color:var(--k-ink);box-shadow:0 3px 12px rgba(91,61,30,.045)}
.tools,.label,.event,.row{display:flex;align-items:center;gap:7px}
.tools,.event{justify-content:space-between;padding:8px 12px}
.label,.name{font-size:15px;font-weight:650;min-width:0}
.label text,.name,.meta{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.locate,.next{margin:0;font-size:12px;line-height:34px;font-weight:550;color:var(--k-red-deep);background:var(--k-red-soft);padding:0 12px;border-radius:18px;flex:none}
.locate::after,.next::after{border:0}
.atlas-map{display:block;width:100%;height:34vh;height:clamp(108px,calc(100vh - 440px - var(--k-safe-bottom)),38vh)}
.waiting{display:flex;align-items:center;justify-content:center;background:var(--k-fill);font-size:13px;color:var(--k-muted)}
.choose-area{display:flex;align-items:center;justify-content:center;gap:8px;min-height:17vh;color:var(--k-red-deep);font-size:14px;background:var(--k-fill)}
.body{min-width:0;flex:1;padding:2px 0}
.distance{flex:none;color:#935b2c;font-size:12px}
.meta,.hint{font-size:12px;line-height:1.6;color:#796d65;margin-top:4px}
.hint{display:block;padding:10px 13px;margin:0}
.note{color:var(--k-red-deep)}
@media(max-height:620px){.atlas-map{height:20vh}.tools,.event{padding:5px 10px}}
</style>
