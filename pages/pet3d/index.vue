<template>
  <view class="camp3d" @touchmove.stop.prevent="noop">
    <image class="room" :src="roomSrc" mode="aspectFill" />
    <!-- #ifdef MP-WEIXIN -->
    <xr-kangaroo v-if="size.w && alive" class="stage" :style="stageStyle" :width="size.rw" :height="size.rh"
      :src="modelSrc" :eye="eyeText" :look="lookText" :fov="CAM.fov" :clips="CLIPS" :area="area" :cmd="cmd"
      @loaded="onLoaded" @error="onError" @progress="onProgress" @pos="onPos" @state="onState" />
    <view class="touch" @touchstart="down" @touchmove="move" @touchend="up" @touchcancel="up" />
    <view v-if="ring" class="ring" :class="ring.kind" :style="{ left: ring.x + 'px', top: ring.y + 'px' }" />
    <view v-if="state === 'charge'" class="charge" :style="chargeStyle" />
    <!-- #endif -->
    <view class="top" :style="{ top: bar.top + 'px', height: bar.height + 'px' }">
      <button class="back" aria-label="返回" @click="back">‹</button>
      <text class="name">营地袋鼠</text><text class="tag">3D 试验版</text>
    </view>
    <view v-if="status !== 'ready'" class="notice">
      <text class="notice-title">{{ status === 'error' ? '袋鼠没能出来' : status === 'web' ? '3D 袋鼠只在微信里能看' : '袋鼠正在出门…' }}</text>
      <text class="notice-text">{{ status === 'error' ? errorText : status === 'web' ? '请在微信小程序「袋鼠旅游」里打开这一页。' : '第一次打开要下载一会儿，之后就快了' }}</text>
      <button v-if="status === 'error' && !noScene" class="retry" @click="retry">再试一次</button>
    </view>
    <text v-else class="tip">{{ tip }}</text>
    <view v-if="status === 'ready'" class="dock">
      <button @click="send({ type: 'act', name: 'wave' })">挥手</button>
      <button @click="send({ type: 'act', name: 'eat' })">吃苹果</button>
      <button @click="toggleBag">{{ bag ? '放下背包' : '背上背包' }}</button>
    </view>
  </view>
</template>

<script setup>
// 营地袋鼠（3D 试验版）：和「旅行袋鼠」的平面逐帧版对照用。3D 画面由 wxcomponents/xr-kangaroo（微信 xr-frame）画，
// 这一层只管背景、按钮和手势：用和 3D 相机一样的参数，把手指位置换算成地面坐标、判断点到了袋鼠的头/身子/脚。
import { computed, ref } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { API_BASE } from '@/common/config.js'

// 相机：地毯中间（脚踩在屏幕约 77% 高处）是 z≈0.1；放远一些，竖屏里左右才有地方蹦。fov 是上下视角（度）
const CAM = { eye: [0, 1.75, 3.57], look: [0, 0.42, -0.83], fov: 36 }
// 能蹦到的地面：脚在屏幕 64%（靠墙）到 85%（按钮上面）之间；左右按这个深度屏幕能看到多宽、再留出半个身子
const FLOOR = { back: 0.64, front: 0.85, start: 0.77, margin: 0.38 }
const MODEL = '/pages/pet3d/static/h5/kangaroo.glb?v=20261129'
// 模型里实际有的动作（换模型时照 .dev/camp-kangaroo-3d-20261128/说明.md 更新）；没有的动作会退回待机。
// 睡觉 11-28 主人说去掉：不列 sleep 系列，组件里的 sleep/wake 也就不会被用到
const CLIPS = ['idle', 'blink', 'hop', 'charge', 'charge_hold', 'big_jump', 'happy', 'nod', 'poke', 'turn', 'wave', 'eat']
const TIPS = ['点地面，它会蹦过去', '按住地面拖一拖，它追着你跳', '按住它别松手，松开就大跳', '点头、点脚、连点三下都不一样']

let base = ''
// #ifdef MP-WEIXIN
base = API_BASE
// #endif
const roomSrc = base + '/pages/pet/static/h5/toon/room.webp'
const modelSrc = ref(base + MODEL)
const eyeText = CAM.eye.join(' '), lookText = CAM.look.join(' ')

const size = ref({ w: 0, h: 0, rw: 0, rh: 0 })
const bar = ref({ top: 26, height: 32 })
const status = ref('loading'), errorText = ref(''), alive = ref(true), noScene = ref(false)
const cmd = ref({ id: 0 }), area = ref(null), state = ref('idle'), pos = ref({ x: 0, z: 0.1 }), bag = ref(false), ring = ref(null), tipIndex = ref(0)
const tip = computed(() => TIPS[tipIndex.value % TIPS.length])
const stageStyle = computed(() => `width:${size.value.w}px;height:${size.value.h}px`)
let serial = 0, tipTimer, ringTimer, holdTimer, g = null, taps = 0, lastTap = 0, followAt = 0, loadTimer, sceneTimer, sceneUp = false, isPC = false

function noop() {}
function send(c) { cmd.value = { ...c, id: ++serial } }
function buzz() { try { uni.vibrateShort({ type: 'light' }) } catch (e) { /* 不支持就算了 */ } }

onLoad(() => {
  // 本机联调时可在存储里放一个模型地址（kangaroo:pet3d-model）；正式使用走服务器上的文件
  try { const local = uni.getStorageSync('kangaroo:pet3d-model'); if (local) modelSrc.value = local } catch (e) { /* 用默认地址 */ }
  const info = uni.getWindowInfo ? uni.getWindowInfo() : uni.getSystemInfoSync()
  const dpr = Math.min(2, info.pixelRatio || 2)
  size.value = { w: info.windowWidth, h: info.windowHeight, rw: Math.round(info.windowWidth * dpr), rh: Math.round(info.windowHeight * dpr) }
  // #ifdef MP-WEIXIN
  try { const r = uni.getMenuButtonBoundingClientRect(); if (r && r.top) bar.value = { top: r.top, height: r.height } } catch (e) { /* 用默认值 */ }
  area.value = floorArea()
  pos.value = { ...area.value.start }
  try { const d = uni.getDeviceInfo ? uni.getDeviceInfo() : uni.getSystemInfoSync(); isPC = /^(mac|windows)$/i.test(d.platform || '') } catch (e) { /* 当手机处理 */ }
  watchLoad('网络有点慢，模型 20 秒还没下载完。')
  // #endif
  // #ifndef MP-WEIXIN
  status.value = 'web'
  // #endif
  tipTimer = setInterval(() => tipIndex.value++, 5200)
})
onUnload(() => { clearInterval(tipTimer); clearTimeout(ringTimer); clearTimeout(holdTimer); clearTimeout(loadTimer); clearTimeout(sceneTimer) })

// 两道等待：3D 画面本身一般 1 秒内就起来（起来后组件发 progress）；电脑版微信、太老的微信起不来，别让人一直等「正在出门」
// 画面起来了模型还没下完，20 秒再提示网络慢
function watchLoad(slowText) {
  sceneUp = false
  clearTimeout(sceneTimer); clearTimeout(loadTimer)
  sceneTimer = setTimeout(() => {
    if (sceneUp || status.value !== 'loading') return
    status.value = 'error'; noScene.value = true
    errorText.value = isPC ? '电脑版微信画不出 3D 袋鼠，请用手机微信打开这一页。' : '这台手机的微信画不出 3D 袋鼠，把微信更新到最新版再试试。'
  }, isPC ? 6000 : 12000)
  loadTimer = setTimeout(() => { if (status.value === 'loading') { status.value = 'error'; errorText.value = slowText } }, 20000)
}

function onProgress() { sceneUp = true; clearTimeout(sceneTimer) }
function onLoaded() { sceneUp = true; clearTimeout(loadTimer); clearTimeout(sceneTimer); status.value = 'ready' }
function onError(e) {
  clearTimeout(loadTimer); clearTimeout(sceneTimer)
  status.value = 'error'
  const msg = (e.detail && e.detail.message) || '原因不明'
  // 文件格式不对（不是网络问题）时别让人去换网络
  errorText.value = /valid|support|parse|gltf/i.test(msg) ? '模型文件打不开，我们会尽快修好（' + msg.slice(0, 80) + '）' : '模型没下载下来（' + msg.slice(0, 80) + '），换个网络再试试。'
}
function onPos(e) { if (e.detail) pos.value = { x: e.detail.x, z: e.detail.z } }
function onState(e) { if (e.detail) state.value = e.detail.state }
function retry() { status.value = 'loading'; errorText.value = ''; noScene.value = false; alive.value = false; setTimeout(() => { alive.value = true }, 60); watchLoad('还是没下载下来。') }
function toggleBag() { bag.value = !bag.value; send({ type: 'bag', on: bag.value }) }
function back() { uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/pet/index' }) }) }

// ---------- 相机换算（和 3D 场景用同一套参数） ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const F = norm(sub(CAM.look, CAM.eye)), R = norm(cross(F, [0, 1, 0])), U = cross(R, F)
const tanHalf = Math.tan(CAM.fov / 2 * Math.PI / 180)
function project(p) {
  const { w, h } = size.value, d = sub(p, CAM.eye), z = dot(d, F), aspect = w / h
  return { x: w / 2 * (1 + dot(d, R) / (z * tanHalf * aspect)), y: h / 2 * (1 - dot(d, U) / (z * tanHalf)) }
}
function ground(sx, sy) {
  const { w, h } = size.value, nx = 2 * sx / w - 1, ny = 1 - 2 * sy / h, aspect = w / h
  const dir = norm([F[0] + (R[0] * nx * aspect + U[0] * ny) * tanHalf, F[1] + (R[1] * nx * aspect + U[1] * ny) * tanHalf, F[2] + (R[2] * nx * aspect + U[2] * ny) * tanHalf])
  if (dir[1] > -0.02) return null                          // 点到了地平线以上
  const t = -CAM.eye[1] / dir[1]
  return { x: CAM.eye[0] + dir[0] * t, z: CAM.eye[2] + dir[2] * t }
}
// 屏幕上脚的高度 → 地面 z；再按那个深度算左右最多能站多远（整个袋鼠都留在屏幕里）
function floorArea() {
  const { w, h } = size.value
  const zAt = fy => { const p = ground(w / 2, fy * h); return p ? p.z : 0 }
  const half = z => dot(sub([0, 0, z], CAM.eye), F) * tanHalf * (w / h) - FLOOR.margin
  const z0 = zAt(FLOOR.back), z1 = zAt(Math.min(FLOOR.front, (h - 118) / h))
  return { z: [z0, z1], hw: [Math.max(0.05, half(z0)), Math.max(0.05, half(z1))], start: { x: 0, z: zAt(FLOOR.start) } }
}
function hitPet(sx, sy) {
  if (status.value !== 'ready') return ''
  const foot = project([pos.value.x, 0, pos.value.z]), top = project([pos.value.x, 1.02, pos.value.z])
  const tall = foot.y - top.y
  if (Math.abs(sx - foot.x) > tall * 0.34 || sy < top.y - tall * 0.04 || sy > foot.y + tall * 0.06) return ''
  const f = (sy - top.y) / tall
  return f < 0.36 ? 'head' : f > 0.8 ? 'feet' : 'body'
}
const chargeStyle = computed(() => { const p = project([pos.value.x, 0, pos.value.z]); return `left:${p.x}px;top:${p.y}px` })
function showRing(x, y, kind) { ring.value = { x, y, kind }; clearTimeout(ringTimer); ringTimer = setTimeout(() => ring.value = null, 520) }

// ---------- 手势 ----------
function down(e) {
  const t = e.touches[0]
  const part = hitPet(t.clientX, t.clientY)
  g = { x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, part, mode: part ? 'pet' : 'ground', moved: false }
  clearTimeout(holdTimer)
  if (part) holdTimer = setTimeout(() => { if (g && g.mode === 'pet' && !g.moved) { g.charging = true; g.chargeAt = Date.now(); send({ type: 'charge' }); buzz() } }, 260)
  else holdTimer = setTimeout(() => { if (g && g.mode === 'ground') { g.follow = true; follow(true) } }, 220)
}
function move(e) {
  if (!g) return
  const t = e.touches[0]
  g.x = t.clientX; g.y = t.clientY
  if (!g.moved && Math.hypot(g.x - g.sx, g.y - g.sy) > 12) g.moved = true
  if (g.mode === 'pet' && g.moved && !g.charging) { clearTimeout(holdTimer); g.mode = 'ground' }   // 从袋鼠身上拖出去，就当拖地面
  if (g.mode === 'ground' && g.moved) { g.follow = true; follow() }
}
function up() {
  if (!g) return
  clearTimeout(holdTimer)
  const cur = g
  g = null
  if (cur.mode === 'pet') {
    if (cur.charging) { send({ type: 'release', held: (Date.now() - cur.chargeAt) / 1000 }); buzz(); return }
    const now = Date.now()
    taps = now - lastTap < 520 ? taps + 1 : 1
    lastTap = now
    if (taps >= 3) { taps = 0; send({ type: 'cheer' }); buzz(); return }
    send({ type: 'tap', part: cur.part })
    return
  }
  const p = ground(cur.x, cur.y)
  if (!p) return
  send({ type: 'go', x: p.x, z: p.z })
  showRing(cur.x, cur.y, 'go')
}
function follow(force) {
  const now = Date.now()
  if (!g || (!force && now - followAt < 110)) return
  followAt = now
  const p = ground(g.x, g.y)
  if (!p) return
  send({ type: 'follow', x: p.x, z: p.z })
  showRing(g.x, g.y, 'drag')
}
</script>

<style scoped>
.camp3d { position: fixed; left: 0; top: 0; right: 0; bottom: 0; overflow: hidden; background: #e9d6b8; }
.room, .stage, .touch { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
.stage { display: block; pointer-events: none; }
.touch { z-index: 2; }
.top { position: absolute; left: 12px; z-index: 5; display: flex; align-items: center; gap: 8px; }
.back { width: 32px; height: 32px; padding: 0; margin: 0; border-radius: 16px; background: rgba(255, 248, 233, 0.92); color: #513b2d; font-size: 24px; line-height: 30px; box-shadow: 0 2px 6px #38241128; }
.back::after, .dock button::after, .retry::after { border: none; }
.name { font-size: 17px; font-weight: 700; color: #4a3424; text-shadow: 0 1px 2px #fff8ecb0; }
.tag { padding: 1px 7px; border-radius: 9px; background: #67452d; color: #fff8ec; font-size: 11px; }
.notice { position: absolute; left: 32px; right: 32px; top: 38%; z-index: 4; padding: 18px; border-radius: 18px; background: rgba(255, 248, 233, 0.94); text-align: center; box-shadow: 0 6px 18px #3824112e; }
.notice-title { display: block; font-size: 16px; font-weight: 700; color: #4a3424; }
.notice-text { display: block; margin-top: 6px; font-size: 13px; line-height: 1.5; color: #6f5a48; }
.retry { margin-top: 12px; height: 36px; line-height: 36px; border-radius: 18px; background: #67452d; color: #fff8ec; font-size: 14px; }
.tip { position: absolute; left: 0; right: 0; bottom: calc(92px + env(safe-area-inset-bottom)); z-index: 3; text-align: center; font-size: 13px; color: #fff8ec; text-shadow: 0 1px 3px #2b1a0dcc; pointer-events: none; }
.dock { position: absolute; left: 12px; right: 12px; bottom: calc(22px + env(safe-area-inset-bottom)); z-index: 4; display: flex; gap: 8px; }
.dock button { flex: 1; height: 44px; margin: 0; padding: 0; border-radius: 22px; background: rgba(255, 245, 228, 0.94); color: #513b2d; font-size: 14px; font-weight: 600; line-height: 44px; box-shadow: 0 2px 6px #38241128; }
.ring { position: absolute; z-index: 3; width: 34px; height: 34px; margin: -17px 0 0 -17px; border: 2px solid #fff8ecd0; border-radius: 50%; pointer-events: none; animation: ring 0.5s ease-out forwards; }
.ring.drag { width: 22px; height: 22px; margin: -11px 0 0 -11px; }
.charge { position: absolute; z-index: 3; width: 120px; height: 40px; margin: -20px 0 0 -60px; border: 3px solid #ffd36bcc; border-radius: 50%; pointer-events: none; animation: charge 0.7s ease-in forwards, shake 0.12s 0.7s linear infinite; }
@keyframes ring { from { transform: scale(0.4); opacity: 1; } to { transform: scale(1.5); opacity: 0; } }
@keyframes charge { from { transform: scale(1.4); opacity: 0.2; } to { transform: scale(0.8); opacity: 1; } }
@keyframes shake { 0%, 100% { transform: scale(0.8) translateX(0); } 50% { transform: scale(0.8) translateX(2px); } }
</style>
