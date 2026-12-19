import {computed, getCurrentInstance, onBeforeUnmount, onMounted, ref} from 'vue'

// 坐标为画面百分比，定位点始终是袋鼠脚底。上下层与滑梯沿用 wood-house 原画。
const HOME = {x:53, y:85}
const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
const SIZES = [.079, .083, .087, .091, .101, .11]
const STEP = 22
// 12-13 防穿模：能站的地方按原画量（脚底坐标，见 .dev/pet-loft-20261213/look）。
// 楼上大厅前沿整排是栏杆，站进去身子会和栏杆叠在一起，所以楼上只站卧室：左边让开立柱，右边让开窗帘，脚踩在床、衣柜、浴桶前面。
// 楼下脚底都在沙发、茶几、餐桌前面；滑梯斜着落到左下角，脚底在滑梯脚以上时要站到滑梯右边，以下时可以站在滑梯脚前面。
export const UPSTAIRS = {x:[65.5, 88], y:[40.6, 42.2]}
export const DOWNSTAIRS = {x:[10, 70], y:[82, 94]}
const SLIDE_SIDE = {x:32, y:90.5}
// 滑梯口在楼上栏杆的开口处，出口在楼下左边；滑下来以后自己跳回客厅。
export const MOUTH = {x:37, y:41.4}, FOOT = {x:11.5, y:89.2}
export const RIDE_MS = 1500
// 两跳之间停一下（停在落地蹲下的那一帧），让下一跳的动画能从第一帧重新播，不用重建图片。
const GAP = 40
export function fit(point, upstairs = point.y < 46) {
  if (upstairs) return {x:clamp(point.x, ...UPSTAIRS.x), y:clamp(point.y, ...UPSTAIRS.y)}
  let x = clamp(point.x, ...DOWNSTAIRS.x), y = clamp(point.y, ...DOWNSTAIRS.y)
  if (x < SLIDE_SIDE.x && y < SLIDE_SIDE.y) {
    if (SLIDE_SIDE.x - x <= SLIDE_SIDE.y - y) x = SLIDE_SIDE.x
    else y = SLIDE_SIDE.y
  }
  return {x, y}
}
// 普通跳 39 帧：第 15 帧离地、第 30 帧着地；大跳 54 帧：第 15 帧离地、第 41 帧着地（和大院子同一套图）。
// 上下楼也是大跳，但要多跳一层楼高：放慢到 1.35 秒（帧和起落时刻按比例不变，见 loft-hop.css 的 .far），
// 不然快落地那几帧一帧要挪半个身子，看着一闪而过、拖出重影。
const AIR = {normal:[15/39, 30/39, 640], high:[15/54, 41/54, 900], far:[15/54, 41/54, 1350]}

export function useLoftMotion(props) {
  const instance = getCurrentInstance()
  const bounds = ref({left:0, top:113, width:375, height:530})
  function measure() {
    uni.createSelectorQuery().in(instance.proxy).select('.loft').boundingClientRect(rect => {
      if (rect?.width && rect.height) bounds.value = rect
    }).exec()
  }
  onMounted(() => { measure(); uni.onWindowResize?.(measure) })
  // hopping：跳的动画正在播；air：跳跃图正在显示（连跳之间不收回，免得站姿和跳跃图来回闪）；landed：刚落地，播收回的过渡。
  // fresh：这一跳是从站着起跳的（不是连着跳），戴的东西从站着的位置顺过去。
  const pos = ref(HOME), hopping = ref(false), air = ref(false), landed = ref(false), fresh = ref(true)
  const sliding = ref(false), riding = ref(false)
  const facingLeft = ref(false), high = ref(false), far = ref(false), rising = ref(true)
  const canMove = () => props.active && !props.away && !props.asleep && !props.playing && !props.fun
  let timer, goal, then, pressed = false, lastFinger = -Infinity
  const actorStyle = computed(() => {
    // 旧双层小窝按单层高度的 16%–22% 画六个阶段，触摸区域保留至少 44px。
    const {width,height} = bounds.value
    const size = Math.round(Math.min(height, width * 1.5) * (SIZES[props.phase] || SIZES[3]))
    // 捉迷藏沿用楼上固定藏点，不能让平时的落点覆盖它。
    if (props.fun === 'hide') return {width:'44px',height:'44px','--pet-size':Math.round(size*.72)+'px'}
    const hit = Math.max(44, size) + 'px'
    const [off, on, duration] = AIR[far.value ? 'far' : high.value ? 'high' : 'normal']
    // 只在离地到着地之间移动。同一层里往上跳先快后慢，往下跳先慢后快；上下楼时匀速，起落的弧线交给 .figure 的 lift-high，
    // 两样都先慢后快叠在一起，快落地时一帧要挪半个身子。
    const delay = Math.round(duration * off) + 'ms', move = Math.round(duration * (on - off)) + 'ms'
    const ease = far.value ? ' linear ' : rising.value ? ' ease-out ' : ' ease-in '
    return {
      width:hit, height:hit, left:pos.value.x+'%', top:pos.value.y+'%',
      '--pet-size':size+'px', '--hop-time':duration+'ms',
      transition:hopping.value ? 'left '+move+' linear '+delay+',top '+move+ease+delay : 'none'
    }
  })
  function jump(to, big=false, next=null) {
    clearTimeout(timer)
    const from = pos.value
    if (to.x !== from.x) facingLeft.value = to.x < from.x
    rising.value = to.y <= from.y
    // 上下楼：楼上、楼下的分界和 advance() 一样按 50% 算
    far.value = (to.y < 50) !== (from.y < 50)
    high.value = big || far.value
    pos.value = to
    then = next
    landed.value = false
    fresh.value = !air.value
    air.value = hopping.value = true
    timer = setTimeout(land, AIR[far.value ? 'far' : high.value ? 'high' : 'normal'][2])
  }
  function land() {
    hopping.value = false
    const next = then
    then = null
    if (next) next()
    else if (goal && canMove()) timer = setTimeout(advance, GAP)
    else settle()
  }
  function settle() {
    if (air.value) { air.value = false; landed.value = true }
  }
  function advance() {
    if (!goal) { settle(); return }
    const {x,y} = pos.value
    const dx = goal.x-x, dy = goal.y-y
    const nextFloor = (goal.y < 50) !== (y < 50)
    const steps = nextFloor ? 1 : Math.ceil(Math.abs(dx)/STEP)
    // 中途的落点也要落在能站的地方（比如绕开滑梯）。
    const to = steps > 1 ? fit({x:x+dx/steps, y:y+dy/steps}, y < 50) : goal
    if (steps <= 1) goal = null
    jump(to, nextFloor || !!to.charged)
  }
  function playOriginalHop(big=false) {
    if (!canMove() || sliding.value) return
    if (hopping.value || air.value) {
      // 进门的问候动画未播完就摸它，松手后仍能接着跳。只保留最后一次指令。
      if (!goal) goal = {x:pos.value.x,y:pos.value.y,charged:big}
      return
    }
    jump(pos.value, big)
  }
  function callHere(event) {
    if (!canMove() || sliding.value || event.touches?.length>1) return
    const finger = event.touches?.[0] || event.changedTouches?.[0]
    if (finger) lastFinger = Date.now()
    else if (Date.now() - lastFinger < 650) return
    const pt = finger || event.detail
    const px = pt?.clientX ?? pt?.x ?? event.clientX
    const py = pt?.clientY ?? pt?.y ?? event.clientY
    if (!Number.isFinite(px) || !Number.isFinite(py)) return
    const box = bounds.value
    const x = (px-box.left)/box.width*100, y = (py-box.top)/box.height*100
    // 楼下右下角留给扭蛋机，避免把袋鼠藏在机器后面。
    const target = fit({x, y}, y < 46)
    const busy = hopping.value || air.value
    // 同一次鼠标按下与 click 可能带来相同落点，避免到达后重复原地跳。
    goal = busy && Math.hypot(target.x-pos.value.x,target.y-pos.value.y)<1 ? null : target
    if (!busy) advance()
  }
  function startLead(event) { pressed = true; callHere(event) }
  function follow(event) { if (pressed) callHere(event) }
  function endLead() { pressed = false }
  function stop() {
    clearTimeout(timer)
    // 滑到一半被打断（切到后台、睡觉等）就当已经滑到底，不会回到楼上的滑梯口。
    if (riding.value) pos.value = FOOT
    pressed = false
    goal = then = null
    hopping.value = sliding.value = riding.value = false
    high.value = far.value = facingLeft.value = false
    settle()
  }
  // 玩滑梯：先跳到楼上滑梯口，再顺着滑道滑到楼下出口，最后一跳一跳回到客厅。
  function ride() {
    stop()
    sliding.value = true
    const down = () => {
      settle()
      facingLeft.value = true
      riding.value = true
      timer = setTimeout(() => {
        riding.value = false
        pos.value = FOOT
        facingLeft.value = false
        if (!canMove()) { sliding.value = false; return }
        // 在出口站一下再往回跳；这一下仍算在玩滑梯里
        timer = setTimeout(() => { sliding.value = false; goal = HOME; advance() }, 160)
      }, RIDE_MS)
    }
    if (Math.hypot(pos.value.x-MOUTH.x, pos.value.y-MOUTH.y) < 1) down()
    else jump(MOUTH, true, down)
  }
  onBeforeUnmount(() => { stop(); uni.offWindowResize?.(measure) })
  return {pos,bounds,actorStyle,hopping,air,landed,fresh,sliding,riding,high,far,facingLeft,playOriginalHop,callHere,startLead,follow,endLead,ride,stop}
}
