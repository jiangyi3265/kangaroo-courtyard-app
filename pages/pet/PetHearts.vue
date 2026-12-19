<template>
  <view class="pet-hearts" aria-hidden="true"><text class="heart heart-one">♥</text><text class="heart heart-two">♥</text><text class="heart heart-three">♥</text></view>
</template>
<style scoped>
.pet-hearts { position:absolute; left:54%; top:15%; width:26px; height:20px; z-index:4; pointer-events:none; }
.heart { position:absolute; bottom:0; left:0; color:#cf534d; font-size:18px; line-height:1; text-shadow:0 1px #fff5df; animation:pat-float 1s ease-out both; }
.heart-two { left:10px; color:#df856b; font-size:13px; animation-delay:140ms; }
.heart-three { left:-8px; bottom:-2px; font-size:11px; animation-delay:240ms; }
@keyframes pat-float { 0% {opacity:0;transform:translateY(4px) scale(.65)} 20% {opacity:1} 70% {opacity:1} 100% {opacity:0;transform:translateY(-23px) scale(1.06)} }
@media (prefers-reduced-motion:reduce) { .heart {animation:none} }
</style>
