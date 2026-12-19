// 旅行袋鼠的音效和背景音乐。声音都是自己合成的：.dev/pet-life-20261130/sound/make_sounds.py
// 一个开关管全部声音（音效 + 音乐），存在本机，默认开着。所有出错都静悄悄地忽略。
import { API_BASE } from '@/common/config.js'

const KEY = 'kangaroo:pet-sound'
const DIR = '/pages/pet/static/h5/sound/'
const FX_VOLUME = 0.7
const MUSIC_VOLUME = 0.22
const MIN_GAP = 70 // 同一个音效 70 毫秒内不重新开始

let muted = null
const lastAt = {}

function url(name) {
  let base = ''
  // #ifdef MP-WEIXIN
  base = API_BASE
  // #endif
  return base + DIR + name + '.mp3'
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v))
}

// 各端的实现在下面的条件编译块里填进来
const impl = {
  play() {},
  stopEffects() {},
  startMusic() {},
  stopMusic() {},
  preload() {},
  destroy() {}
}

export function isMuted() {
  if (muted === null) {
    try {
      muted = uni.getStorageSync(KEY) === 'off'
    } catch (e) {
      muted = false
    }
  }
  return muted
}

export function setMuted(v) {
  muted = !!v
  try {
    uni.setStorageSync(KEY, muted ? 'off' : 'on')
  } catch (e) {}
  if (muted) {
    try {
      impl.stopMusic()
      impl.stopEffects()
    } catch (e) {}
  }
  return muted
}

export function toggleMuted() {
  return setMuted(!isMuted())
}

export function play(name, opts) {
  try {
    if (!name || isMuted()) return
    const now = Date.now()
    if (now - (lastAt[name] || 0) < MIN_GAP) return
    lastAt[name] = now
    const o = opts || {}
    const v = Number(o.volume)
    const volume = o.volume == null || !isFinite(v) ? FX_VOLUME : clamp(v, 0, 1)
    const r = Number(o.rate)
    const rate = o.rate == null || !isFinite(r) || r <= 0 ? 1 : clamp(r, 0.5, 2)
    impl.play(name, volume, rate)
  } catch (e) {}
}

export function startMusic() {
  try {
    if (isMuted()) return
    impl.startMusic()
  } catch (e) {}
}

export function stopMusic() {
  try {
    impl.stopMusic()
  } catch (e) {}
}

export function preload(names) {
  try {
    if (isMuted()) return
    const list = Array.isArray(names) ? names : [names]
    list.forEach(name => {
      try {
        if (name) impl.preload(name)
      } catch (e) {}
    })
  } catch (e) {}
}

export function destroyAll() {
  try {
    impl.destroy()
  } catch (e) {}
  for (const k in lastAt) delete lastAt[k]
}

// 微信：不打断用户自己在听的音乐，并且听 iPhone 静音键的
let applyAudioOption = () => {}
// #ifdef MP-WEIXIN
applyAudioOption = () => {
  wx.setInnerAudioOption({ obeyMuteSwitch: true, mixWithOther: true, fail() {} })
}
// #endif

// #ifndef H5
// 小程序：每个音效最多 2 个 InnerAudioContext，用到才建、反复用；总数有上限，超了先回收最久没用的
// 微信同时最多大约 10 个，背景音乐还占 1 个，所以音效最多 8 个
const MAX_CONTEXTS = 8
const pools = {} // name -> [{ ctx, at, rate, used }]；at = 这次开始放的时间，used = 最近一次用到（放或预载）的时间
let total = 0
let optionSet = false
let mpMusic = null

function mpReady() {
  if (optionSet) return
  optionSet = true
  try {
    applyAudioOption()
  } catch (e) {}
}

function mpEvict(keep) {
  let oldest = null
  let oldestName = ''
  for (const n in pools) {
    if (n === keep) continue
    pools[n].forEach(p => {
      if (!oldest || p.used < oldest.used) {
        oldest = p
        oldestName = n
      }
    })
  }
  if (!oldest) return
  pools[oldestName] = pools[oldestName].filter(p => p !== oldest)
  total--
  try {
    oldest.ctx.destroy()
  } catch (e) {}
}

function mpCreate(name) {
  if (total >= MAX_CONTEXTS) mpEvict(name)
  const ctx = uni.createInnerAudioContext()
  ctx.autoplay = false
  ctx.onError(() => {})
  ctx.src = url(name)
  total++
  return { ctx, at: 0, rate: 1, used: Date.now() }
}

// 还在响吗：按文件时长算，时长还不知道就按 1.3 秒算
function mpBusy(p, now) {
  if (!p.at) return false
  const sec = p.ctx.duration > 0 ? p.ctx.duration : 1.3
  return now - p.at < (sec * 1000) / p.rate + 100
}

function mpPlay(name, volume, rate) {
  mpReady()
  const now = Date.now()
  const pool = pools[name] || (pools[name] = [])
  let p = pool.find(x => !mpBusy(x, now))
  let restart = false
  if (!p && pool.length < 2) {
    p = mpCreate(name)
    pool.push(p)
  } else if (!p) {
    p = pool[0].at <= pool[1].at ? pool[0] : pool[1]
    restart = true
  }
  const ctx = p.ctx
  const used = p.at > 0
  p.at = now
  p.used = now
  ctx.volume = volume
  if (rate !== 1 || p.rate !== 1) {
    try {
      ctx.playbackRate = rate
    } catch (e) {}
  }
  p.rate = rate
  if (restart) {
    try {
      ctx.stop()
    } catch (e) {}
  } else if (used) {
    try {
      ctx.seek(0)
    } catch (e) {}
  }
  ctx.play()
}

function mpStopEffects() {
  for (const n in pools) {
    pools[n].forEach(p => {
      try {
        p.ctx.stop()
      } catch (e) {}
    })
  }
}

function mpStartMusic() {
  mpReady()
  if (!mpMusic) {
    mpMusic = uni.createInnerAudioContext()
    mpMusic.onError(() => {})
    mpMusic.loop = true
    mpMusic.volume = MUSIC_VOLUME
    mpMusic.src = url('music')
  }
  mpMusic.play()
}

function mpStopMusic() {
  if (mpMusic) mpMusic.pause()
}

function mpPreload(name) {
  const pool = pools[name] || (pools[name] = [])
  // 已经有了：算它刚用过，别被先回收
  if (pool.length) pool.forEach(p => (p.used = Date.now()))
  else if (total < MAX_CONTEXTS) pool.push(mpCreate(name))
}

function mpDestroy() {
  for (const n in pools) {
    pools[n].forEach(p => {
      try {
        p.ctx.destroy()
      } catch (e) {}
    })
    delete pools[n]
  }
  total = 0
  if (mpMusic) {
    try {
      mpMusic.destroy()
    } catch (e) {}
    mpMusic = null
  }
}

Object.assign(impl, {
  play: mpPlay,
  stopEffects: mpStopEffects,
  startMusic: mpStartMusic,
  stopMusic: mpStopMusic,
  preload: mpPreload,
  destroy: mpDestroy
})
// #endif

// #ifdef H5
// 网页：音效用 Web Audio（解码一次缓存起来，延迟低），不支持就退回 new Audio；音乐用一个 Audio 元素循环。
// 浏览器要用户先点一下才让出声：第一次触摸/点击时唤醒 AudioContext。
const GESTURES = ['touchstart', 'touchend', 'mousedown', 'click', 'keydown']
const RETRY_AFTER = 15000 // 文件下载或解码失败后 15 秒内不再试
let ac = null // AudioContext；false = 浏览器不支持
const bytes = {}
const loading = {}
const decoded = {}
const failedAt = {}
const live = new Set()
let gestured = false
let listening = false
let musicEl = null
let wantMusic = false
let retryMusic = false

function webActivated() {
  try {
    const ua = navigator.userActivation
    return ua ? ua.hasBeenActive : gestured
  } catch (e) {
    return gestured
  }
}

function webCtx(create) {
  if (ac === null && create) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      ac = AC && typeof fetch === 'function' ? new AC() : false
    } catch (e) {
      ac = false
    }
  }
  return ac || null
}

function webResume(c) {
  try {
    const r = c.resume()
    if (r && r.catch) r.catch(() => {})
  } catch (e) {}
}

function webGesture(e) {
  try {
    // 有的浏览器 touchstart 还不算「用户点过」：这里只试着唤醒已有的 AudioContext，建新的、放音乐都等抬手/点击
    if (e && e.type === 'touchstart') {
      if (ac && ac.state !== 'running' && !isMuted()) webResume(ac)
      return
    }
    gestured = true
    if (isMuted()) return
    const c = webCtx(webActivated())
    if (c && c.state !== 'running') {
      webResume(c)
      // 老的 iPhone 要在手势里真的放一个声音才算解锁
      const s = c.createBufferSource()
      s.buffer = c.createBuffer(1, 1, 22050)
      s.connect(c.destination)
      s.start(0)
    }
    if (retryMusic && wantMusic && webActivated()) {
      retryMusic = false
      webMusicPlay(false)
    }
    if ((ac === false || (c && c.state === 'running')) && !retryMusic) webUnlisten()
  } catch (err) {}
}

function webListen() {
  if (listening || typeof document === 'undefined') return
  listening = true
  GESTURES.forEach(t => document.addEventListener(t, webGesture, { capture: true, passive: true }))
}

function webUnlisten() {
  if (!listening) return
  listening = false
  GESTURES.forEach(t => document.removeEventListener(t, webGesture, { capture: true }))
}

function webFailed(name) {
  return failedAt[name] && Date.now() - failedAt[name] < RETRY_AFTER
}

function webBytes(name) {
  if (!bytes[name]) {
    bytes[name] = fetch(url(name)).then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status)
      return r.arrayBuffer()
    })
    bytes[name].catch(() => {
      delete bytes[name]
      failedAt[name] = Date.now()
    })
  }
  return bytes[name]
}

function webDecode(name, c) {
  if (!loading[name]) {
    loading[name] = webBytes(name)
      .then(data => new Promise((ok, no) => {
        const p = c.decodeAudioData(data.slice(0), ok, no)
        if (p && p.catch) p.catch(no)
      }))
      .then(buf => {
        decoded[name] = buf
        delete bytes[name]
        return buf
      })
      .catch(() => {
        delete loading[name]
        failedAt[name] = Date.now()
        return null
      })
  }
  return loading[name]
}

function webStart(c, buf, volume, rate) {
  try {
    const src = c.createBufferSource()
    const gain = c.createGain()
    src.buffer = buf
    if (rate !== 1) src.playbackRate.value = rate
    gain.gain.value = volume
    src.connect(gain)
    gain.connect(c.destination)
    const item = {
      stop() {
        try {
          src.stop()
        } catch (e) {}
      }
    }
    live.add(item)
    src.onended = () => {
      live.delete(item)
      try {
        src.disconnect()
        gain.disconnect()
      } catch (e) {}
    }
    src.start(0)
  } catch (e) {}
}

// 不支持 Web Audio 时的退路
function webElementPlay(name, volume, rate) {
  const a = new Audio(url(name))
  const item = {
    stop() {
      try {
        a.pause()
      } catch (e) {}
      live.delete(item)
    }
  }
  a.volume = volume
  if (rate !== 1) a.playbackRate = rate
  a.onended = a.onerror = () => live.delete(item)
  live.add(item)
  const p = a.play()
  if (p && p.catch) p.catch(() => live.delete(item))
}

function webPlay(name, volume, rate) {
  if (webFailed(name)) return
  const c = webActivated() ? webCtx(true) : null
  if (!c) {
    if (ac === false) webElementPlay(name, volume, rate)
    else if (typeof fetch === 'function') webBytes(name) // 还不让出声：先把文件下好
    return
  }
  if (c.state !== 'running') {
    webResume(c)
    webListen()
  }
  if (decoded[name]) {
    webStart(c, decoded[name], volume, rate)
    return
  }
  const asked = Date.now()
  webDecode(name, c).then(buf => {
    // 解码太久就不补放了，免得声音和动作对不上
    if (buf && !isMuted() && Date.now() - asked < 400) webStart(c, buf, volume, rate)
  })
}

function webStopEffects() {
  live.forEach(item => item.stop())
  live.clear()
}

function webMusicPlay(canRetry) {
  if (!musicEl || !wantMusic || isMuted()) return
  const p = musicEl.play()
  if (p && p.catch) {
    p.catch(() => {
      if (canRetry && wantMusic) {
        retryMusic = true
        webListen()
      }
    })
  }
}

function webStartMusic() {
  wantMusic = true
  if (!musicEl) {
    musicEl = new Audio()
    musicEl.loop = true
    musicEl.preload = 'auto'
    musicEl.volume = MUSIC_VOLUME
    musicEl.src = url('music')
  }
  if (!musicEl.paused) return
  if (!webActivated()) {
    // 用户还没点过页面：等第一次点击再开始
    retryMusic = true
    webListen()
    return
  }
  webMusicPlay(true)
}

function webStopMusic() {
  wantMusic = false
  retryMusic = false
  if (musicEl) musicEl.pause()
}

function webPreload(name) {
  if (webFailed(name) || decoded[name] || typeof fetch !== 'function') return
  const c = webActivated() ? webCtx(true) : null
  if (c) webDecode(name, c)
  else webBytes(name)
}

function webDestroy() {
  webStopEffects()
  webStopMusic()
  if (musicEl) {
    try {
      musicEl.removeAttribute('src')
      musicEl.load()
    } catch (e) {}
    musicEl = null
  }
  webUnlisten()
  // AudioContext 和解码好的声音留着（下次进页面直接用），只是先让它歇着
  if (ac && ac.state === 'running') {
    try {
      const r = ac.suspend()
      if (r && r.catch) r.catch(() => {})
    } catch (e) {}
  }
}

Object.assign(impl, {
  play: webPlay,
  stopEffects: webStopEffects,
  startMusic: webStartMusic,
  stopMusic: webStopMusic,
  preload: webPreload,
  destroy: webDestroy
})
try {
  webListen()
} catch (e) {}
// #endif
