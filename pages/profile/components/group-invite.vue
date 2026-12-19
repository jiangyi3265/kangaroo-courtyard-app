<template>
  <view class="tip" :class="'tip--' + column" role="button" aria-label="进入袋鼠群聊，选城市进群">
    <image class="roo" :src="art" mode="aspectFit" />
    <view class="copy">
      <text>点我进群！先钻进你所在城市，有人陪你唠；再提前混进下一站想去城市，到了有自己人接应</text>
      <text class="ending">👉 现在去哪，都有人等你</text>
    </view>
  </view>
</template>

<script setup>
defineProps({ art: { type: String, required: true }, column: { type: Number, required: true } })
</script>

<style scoped>
/* 与入口所在的四等分网格同宽，功能开关改变列次时尖角跟着走。 */
.tip {
  position:relative; padding:8px 11px 8px 7px; box-sizing:border-box;
  display:flex; align-items:center; gap:6px;
  background:linear-gradient(100deg,#fff3d9,#ffe3b6); color:#77441e;
  border-radius:15px; font-size:13px; line-height:18px; box-shadow:0 2px 6px #87530f19;
  transform-origin:50% 100%; animation:invite-pop 4s both;
}
.tip::after { content:''; position:absolute; bottom:-5px; margin-left:-5px; width:11px; height:11px; background:#ffe9c2; transform:rotate(45deg); border-radius:0 0 2px 0; }
.tip--0::after { left:12.5%; background:#fff1d5; }
.tip--1::after { left:37.5%; background:#ffedcc; }
.tip--2::after { left:62.5%; }
.roo { width:39px; height:55px; flex-shrink:0; }
.copy { min-width:0; flex:1; text-align:left; white-space:normal; }
.copy text { display:block; }
.ending { font-weight:600; margin-top:2px; }
@keyframes invite-pop {
  0%,100% { opacity:0; transform:translateY(4px) scale(.94); }
  4%,96% { opacity:1; transform:translateY(0) scale(1); }
}
@media(max-width:359px) {
  .tip { font-size:12px; line-height:17px; }
  .roo { width:32px; height:47px; }
}
@media(prefers-reduced-motion:reduce) { .tip { animation:none; } }
</style>
