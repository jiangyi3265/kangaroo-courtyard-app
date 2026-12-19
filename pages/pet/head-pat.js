import { ref, onUnmounted } from 'vue'

function pulse() {
  // #ifdef MP-WEIXIN
  if (typeof wx.vibrateShort === 'function') wx.vibrateShort({ type: 'light', fail() {} })
  // #endif
  // #ifdef H5
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(20)
  // #endif
}

export function useHeadPat(onPat) {
  const hearts = ref(false), pressing = ref(false)
  let held = false, armed = false, holdTimer, purrTimer, heartTimer, startX, startY, lastTouch = 0
  function pat() {
    if (!armed || held) return
    held = true
    clearTimeout(holdTimer)
    clearTimeout(purrTimer)
    clearTimeout(heartTimer)
    hearts.value = true
    pulse()
    purrTimer = setTimeout(pulse, 115)
    heartTimer = setTimeout(() => { hearts.value = false }, 1250)
    if (onPat) onPat()
  }
  function start(event) {
    if (event.touches) lastTouch = Date.now()
    const point = event.touches?.[0] || event
    startX = point.clientX
    startY = point.clientY
    held = false
    armed = true
    pressing.value = true
    clearTimeout(holdTimer)
    // #ifdef H5
    holdTimer = setTimeout(pat, 500)
    // #endif
  }
  function mouseStart(event) {
    if (!event.sourceCapabilities?.firesTouchEvents && Date.now() - lastTouch > 800) start(event)
  }
  function end() { armed = false; pressing.value = false; clearTimeout(holdTimer) }
  function move(event) {
    const point = event.touches?.[0] || event
    if (Math.abs(point.clientX - startX) > 10 || Math.abs(point.clientY - startY) > 10) end()
  }
  function consume() {
    const wasHeld = held
    held = false
    return wasHeld
  }
  function reset() {
    end()
    held = false
    clearTimeout(purrTimer)
    clearTimeout(heartTimer)
    hearts.value = false
  }
  onUnmounted(reset)
  return { hearts, pressing, start, mouseStart, move, end, pat, consume, reset }
}
