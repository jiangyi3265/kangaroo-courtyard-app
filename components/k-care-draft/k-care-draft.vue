<template>
  <view class="draft" :class="{ inline: single }">
    <scroll-view v-if="prefix.length" class="draft-strip" scroll-x :show-scrollbar="false" :scroll-into-view="'sticker-'+(prefix.length-1)">
      <view class="draft-parts">
        <template v-for="(p,i) in prefix" :key="i">
          <button v-if="p.text || editing===i" class="part-text" :class="{selected:editing===i}" :disabled="disabled"
            aria-label="修改这段文字" @click="edit(i)">{{p.text || '编辑中'}}</button>
          <button :id="'sticker-'+i" class="part-face" :disabled="disabled" :aria-label="'删除表情'+p.sticker.label" @click="remove(i)">
            <image v-if="!failed[p.sticker.token]" class="preview" :webp="true" mode="aspectFit" :src="p.sticker.image" @error="failed[p.sticker.token]=true"/>
            <text v-else class="fallback">{{p.sticker.label}}</text>
            <text class="remove">×</text>
          </button>
        </template>
      </view>
    </scroll-view>
    <view class="draft-entry">
      <textarea v-model="text" class="draft-input" :disabled="disabled" :maxlength="remaining" auto-height
        :cursor-spacing="cursorSpacing" :focus="focus" @focus="emit('focus')" @blur="focus=false"
        :placeholder="editing>=0?'修改文字':prefix.length?'继续输入…':placeholder" />
      <button v-if="editing>=0" class="finish" :disabled="disabled" @click="edit(-1)">完成</button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { careParts } from '@/common/care-stickers.js'

defineOptions({options:{virtualHost:true}})
const props=defineProps({modelValue:{type:String,default:''},channel:String,disabled:Boolean,placeholder:String,cursorSpacing:{type:Number,default:22}})
const emit=defineEmits(['update:modelValue','focus'])
const editing=ref(-1),focus=ref(false),failed=ref({})
// 草稿仍由会话保存。仅在显示时拆出「文字 + 贴纸」，不把图像地址写入消息。
const prefix=computed(()=>{
  const items=[]
  let start=0,chunk=''
  for(const {text,sticker} of careParts(props.modelValue,props.channel)){
    if(!sticker){chunk+=text;continue}
    const end=start+chunk.length
    items.push({text:chunk,start,end,sticker})
    start=end+text.length
    chunk=''
  }
  return items
})
const single=computed(()=>prefix.value.length===1 && !prefix.value[0].text && editing.value<0)
const range=computed(()=>{
  const blocks=prefix.value, last=blocks[blocks.length-1]
  return blocks[editing.value] || {start:last?last.end+last.sticker.token.length:0,end:props.modelValue.length}
})
const remaining=computed(()=>500-props.modelValue.length+range.value.end-range.value.start)
function replace(start,end,value){
  if(props.disabled || props.modelValue.length-(end-start)+value.length>500)return
  emit('update:modelValue',props.modelValue.slice(0,start)+value+props.modelValue.slice(end))
}
const text=computed({
  get:()=>props.modelValue.slice(range.value.start,range.value.end),
  set:value=>replace(range.value.start,range.value.end,value)
})
watch(()=>prefix.value.length,()=>{editing.value=-1;focus.value=false})
function edit(i){
  if(props.disabled)return
  editing.value=i
  focus.value=true
}
function remove(i){
  const p=prefix.value[i]
  if(p)replace(p.end,p.end+p.sticker.token.length,'')
}
</script>

<style scoped>
.draft{flex:1;min-width:0;border-radius:13px;background:#f6f4ef;padding:0 10px;box-sizing:border-box}
.draft-strip{width:100%;white-space:nowrap}
.draft-parts,.draft.inline,.draft-entry{display:flex;align-items:center;gap:5px}
.draft-entry{min-width:0;flex:1}
.draft.inline .draft-strip{width:44px;flex:none}
.draft-input{flex:1;width:0;min-width:0;min-height:22px;max-height:120px;line-height:22px;font-size:16px;padding:10px 0;background:transparent;color:#392e26;border:0;resize:none}
.draft button{flex:none;padding:0;margin:0;border:0;background:none;line-height:1.5;font-size:14px;color:#513e30}
.draft button::after{border:none}
.draft .part-text{max-width:110px;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;line-height:36px}
.draft .part-text.selected,.draft .finish{color:#88572f;font-weight:600}
.draft .finish{line-height:36px;font-size:13px}
.draft .part-face{position:relative;width:44px;height:48px;display:flex;align-items:center;justify-content:center}
.preview{width:38px;height:38px}
.fallback{font-size:12px}
.remove{position:absolute;right:0;top:2px;width:15px;line-height:15px;border-radius:50%;background:#7a6450;color:white;font-size:13px}
</style>
