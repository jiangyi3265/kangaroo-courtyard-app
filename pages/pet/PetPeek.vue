<template>
  <view class="pet-peek" :class="{ 'is-purring': hearts, 'is-held': pressing }">
    <button class="pet-peek__button t-M-pet-PetPeek-L3" hover-class="none" aria-label="回家看旅行袋鼠，长按摸摸头" @click="openPetHome" @longpress.stop="touch.pat" @touchstart="touch.start" @touchmove="touch.move" @touchend="touch.end" @touchcancel="touch.end" @mousedown="mouseStart" @mouseup="touch.end" @mouseleave="touch.end" @contextmenu.prevent>
      <!-- #ifdef MP-WEIXIN -->
      <image class="pet-peek__roo" :src="roomImage('pet-peek.webp')" mode="aspectFit" webp aria-hidden="true" />
      <view class="original-hop peek-frames"><image webp class="original-hop__sheet" :src="roomImage('room-items/hop/adult.webp')" mode="scaleToFill" aria-hidden="true"/></view>
      <!-- #endif -->
      <!-- #ifndef MP-WEIXIN -->
      <image class="pet-peek__roo" src="/pages/pet/static/pet-peek.webp" mode="aspectFit" webp aria-hidden="true" />
      <view class="original-hop peek-frames"><image webp class="original-hop__sheet" src="/pages/pet/static/room-items/hop/adult.webp" mode="scaleToFill" aria-hidden="true"/></view>
      <!-- #endif -->
      <pet-hearts v-if="hearts" />
    </button>
    <view class="pet-peek__note"><text>主人，我一直在你身边陪着～</text></view>
  </view>
</template>

<script setup>
// #ifdef MP-WEIXIN
import { roomImage } from './local-art.js'
// #endif
import { onUnmounted } from 'vue'
import { ensureSession, experience } from '@/common/experience.js'
import { go } from '@/common/screen.js'
import PetHearts from './PetHearts.vue'
import { useHeadPat } from './head-pat.js'

const touch = useHeadPat()
const { hearts, pressing } = touch
const mouseStart = touch.mouseStart
let active = true
onUnmounted(() => { active = false })
let openingPet = false
async function openPetHome() {
  if (touch.consume() || openingPet) return
  openingPet = true
  try {
    await ensureSession()
    if (!active) return
    if (experience.account) return go('/pages/pet/index')
    return go('/pages/auth/login?entry=pet')
  } finally {
    openingPet = false
  }
}
</script>

<style src="./original-hop.css" scoped></style>
<style lang="scss" scoped>
@use '../../styles/pet-edge' as edge;

.pet-peek {
  @include edge.anchor;
  display: flex; align-items: center; max-width: 100%;
}
.pet-peek__button {
  position: relative; flex: 0 0 54px; width: 54px; height: 64px; margin: 0; padding: 0;
  overflow: visible; border: 0; border-radius: 0; background: transparent; pointer-events: auto;
  animation: pet-peek-step 13s ease-in-out infinite;
}
.pet-peek__button::after { border: 0; }
.is-held .pet-peek__button,.is-held .pet-peek__roo,.is-held .pet-peek__note { animation-play-state:paused; }
.is-purring .pet-peek__button { animation:none; transform:translateX(0); }
.is-purring .pet-peek__roo { animation:none; transform:rotate(2deg); }
.pet-peek__button:focus-visible { outline: 2px solid #956435; outline-offset: -2px; }
.pet-peek__roo {
  position: absolute; bottom: -1px; left: -5px; width: 58px; height: 64px;
  transform-origin: 22% 82%; pointer-events: none; animation: pet-peek-look 13s ease-in-out infinite;
}
.pet-peek__note {
  position: relative; margin: -12px 12px 0 4px; padding: 6px 11px;
  border: 1px solid #e3c9a4; border-radius: 14px 14px 14px 4px; background: #fff8ea;
  color: #63442c; font-size: 13px; line-height: 19px; box-shadow: 0 2px 7px rgba(94, 59, 27, .13);
  pointer-events: none; animation: pet-peek-words 13s ease-in-out infinite;
}
@keyframes pet-peek-step {
  0%, 3%, 38%, 100% { transform: translateX(-45px); }
  8% { transform: translateX(-7px); }
  11% { transform: translateX(-13px); }
  16%, 31% { transform: translateX(0); }
}
@keyframes pet-peek-look {
  0%, 3%, 38%, 100% { transform: rotate(8deg); }
  9% { transform: rotate(8deg); }
  13% { transform: rotate(4deg); }
  20%, 25% { transform: rotate(6deg); }
  31% { transform: rotate(2deg); }
}
@keyframes pet-peek-words {
  0%, 7%, 37%, 100% { opacity: 0; transform: translateX(-5px); }
  12%, 32% { opacity: 1; transform: translateX(0); }
}
@media (prefers-reduced-motion: reduce) {
  .pet-peek__button, .pet-peek__roo, .pet-peek__note { animation: none; }
  .pet-peek__roo { transform: rotate(2deg); }
}
/* 前 0.64 秒按原版插帧蹦出，随后换成同只袋鼠的挥手动作。 */
.peek-frames{visibility:hidden;animation:peek-hop-window 13s steps(1,end) infinite}
.peek-frames .original-hop__sheet{animation:peek-original-frames 13s steps(1,end) infinite}
@keyframes peek-original-frames{
4.00000%{transform:translate(0.00000%,0.00000%)}
4.12623%{transform:translate(-11.11111%,0.00000%)}
4.25247%{transform:translate(-22.22222%,0.00000%)}
4.37870%{transform:translate(-33.33333%,0.00000%)}
4.50493%{transform:translate(-44.44444%,0.00000%)}
4.63116%{transform:translate(-55.55556%,0.00000%)}
4.75740%{transform:translate(-66.66667%,0.00000%)}
4.88363%{transform:translate(-77.77778%,0.00000%)}
5.00986%{transform:translate(-88.88889%,0.00000%)}
5.13609%{transform:translate(0.00000%,-16.66667%)}
5.26233%{transform:translate(-11.11111%,-16.66667%)}
5.38856%{transform:translate(-22.22222%,-16.66667%)}
5.51479%{transform:translate(-33.33333%,-16.66667%)}
5.64103%{transform:translate(-44.44444%,-16.66667%)}
5.76726%{transform:translate(-55.55556%,-16.66667%)}
5.89349%{transform:translate(-66.66667%,-16.66667%)}
6.01972%{transform:translate(-77.77778%,-16.66667%)}
6.14596%{transform:translate(-88.88889%,-16.66667%)}
6.27219%{transform:translate(0.00000%,-33.33333%)}
6.39842%{transform:translate(-11.11111%,-33.33333%)}
6.52465%{transform:translate(-22.22222%,-33.33333%)}
6.65089%{transform:translate(-33.33333%,-33.33333%)}
6.77712%{transform:translate(-44.44444%,-33.33333%)}
6.90335%{transform:translate(-55.55556%,-33.33333%)}
7.02959%{transform:translate(-66.66667%,-33.33333%)}
7.15582%{transform:translate(-77.77778%,-33.33333%)}
7.28205%{transform:translate(-88.88889%,-33.33333%)}
7.40828%{transform:translate(0.00000%,-50.00000%)}
7.53452%{transform:translate(-11.11111%,-50.00000%)}
7.66075%{transform:translate(-22.22222%,-50.00000%)}
7.78698%{transform:translate(-33.33333%,-50.00000%)}
7.91322%{transform:translate(-44.44444%,-50.00000%)}
8.03945%{transform:translate(-55.55556%,-50.00000%)}
8.16568%{transform:translate(-66.66667%,-50.00000%)}
8.29191%{transform:translate(-77.77778%,-50.00000%)}
8.41815%{transform:translate(-88.88889%,-50.00000%)}
8.54438%{transform:translate(0.00000%,-66.66667%)}
8.67061%{transform:translate(-11.11111%,-66.66667%)}
8.79684%{transform:translate(-22.22222%,-66.66667%)}
8.92308%{transform:translate(0.00000%,0.00000%)}}

@keyframes peek-hop-window{0%,8.9231%,100%{visibility:hidden}4%{visibility:visible}}
.pet-peek__roo{animation:pet-peek-look 13s ease-in-out infinite,peek-standing 13s steps(1,end) infinite}
@keyframes peek-standing{0%,8.9231%,100%{visibility:visible}4%{visibility:hidden}}
.is-held .peek-frames,.is-held .peek-frames .original-hop__sheet{animation-play-state:paused}
.is-purring .peek-frames{display:none}.is-purring .pet-peek__roo{visibility:visible}
@media(prefers-reduced-motion:reduce){.peek-frames{display:none}.pet-peek__roo{animation:none}}
</style>
