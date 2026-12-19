/* 营地袋鼠（3D 试验版）：微信 xr-frame 场景里的袋鼠。
 * 页面（pages/pet3d/index.vue）负责背景、按钮和手势判断（点到哪、拖到哪、按了多久），通过 cmd 属性发指令；
 * 这里负责：加载模型、按名字播放动作、一跳一跳地走位、转身、影子跟随、没人碰时的小动作，并把位置报给页面。
 * 模型里每个动作都从同一个站姿开始、回到同一个站姿结束，所以直接切换不会跳（xr-frame 的 Animator 没有动作混合）。
 */
// 动作时长（秒），按模型 kangaroo.glb 实际量出来的（.dev/camp-kangaroo-3d-20261128/说明.md）。
// 蓄力是三段：charge（0.6 秒蹲下去）→ charge_hold（蹲着抖，循环）→ big_jump（从蹲姿起跳）。turn 是空中原地转一圈，落地还朝原来的方向。
const DUR = { idle: 3.333, blink: 0.267, hop: 0.633, charge: 0.6, charge_hold: 0.333, big_jump: 1.2, happy: 0.6, nod: 0.8, poke: 0.5, turn: 0.7, wave: 1.2, eat: 0.933, sleep: 3, sleep_in: 0.6, sleep_loop: 3, sleep_out: 0.6 }
// 睡觉也是三段：sleep_in（闭眼睡下）→ sleep_loop（一直闭着眼慢呼吸）→ sleep_out（醒来站好）；旧模型只有 sleep 时，播到闭眼就停住
const AIR = [0.27, 0.79]                   // 一跳里脚离地的时段（占整跳的比例，按 hop 动作里 Root 离地的时刻）
const STEP = 0.42                          // 一跳最远挪多远（袋鼠身高约 1）
// 能蹦到的地面：页面按屏幕算好传进来（area.z 前后范围，area.hw 对应两头左右最多多远，area.start 出生点）；没传就用这个
const AREA = { z: [-0.7, 0.5], hw: [0.4, 0.22], start: { x: 0, z: 0.1 } }
const REST_YAW = 0.32                      // 平时稍微侧一点身，比正对镜头好看
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))

Component({
  properties: {
    src: { type: String, value: '' },
    eye: { type: String, value: '0 1.75 3.57' },
    look: { type: String, value: '0 0.42 -0.83' },
    fov: { type: Number, value: 36 },
    clips: { type: Array, value: [] },     // 模型里有的动作名；没给就当全都有
    area: { type: Object, value: null },
    cmd: { type: Object, value: {} }
  },
  data: { model: false },
  observers: {
    cmd(c) {
      if (!c || !c.id || c.id === this.lastCmd) return
      this.lastCmd = c.id
      this.command(c)
    }
  },
  lifetimes: {
    detached() {
      this.dead = true
      this.clearTimers()
      clearTimeout(this.loopTimer)
    }
  },
  methods: {
    area() { const a = this.data.area || this.properties.area; return a && a.z && a.hw ? { ...AREA, ...a } : AREA },
    // 把一个地面点收进能蹦的范围：先限前后，再按那个深度限左右
    fit(x, z) {
      const a = this.area()
      z = clamp(z, Math.min(a.z[0], a.z[1]), Math.max(a.z[0], a.z[1]))
      const t = a.z[1] === a.z[0] ? 0 : (z - a.z[0]) / (a.z[1] - a.z[0])
      const hw = a.hw[0] + (a.hw[1] - a.hw[0]) * t
      return { x: clamp(x, -hw, hw), z }
    },
    emit(name, detail) { if (!this.dead) this.triggerEvent(name, detail || {}) },
    log(...args) { console.log('[pet3d]', ...args) },

    onReady({ detail }) {
      this.scene = detail.value
      this.log('scene ready')
      this.xr = wx.getXrFrameSystem()
      this.timers = []
      this.state = 'loading'
      const start = this.area().start
      this.pos = this.fit(start.x, start.z)
      this.yaw = REST_YAW
      this.yawTo = REST_YAW
      this.hop = null
      this.queue = null
      this.startTicker()
      this.load()
    },

    load() {
      const src = this.data.src || this.properties.src
      if (!src) return this.emit('error', { message: '没有模型地址' })
      this.emit('progress', { stage: 'model' })
      this.scene.assets.loadAsset({ type: 'gltf', assetId: 'roo', src, options: {} })
        .then(() => { this.log('model downloaded'); if (!this.dead) this.setData({ model: true }) })
        .catch(e => { this.log('model failed', e && (e.message || e.errMsg)); this.emit('error', { message: (e && (e.message || e.errMsg)) || String(e) }) })
      // 有的基础库不发 gltf-loaded：模型实例化后在每帧里也会检查一次
      this.waitingGltf = true
    },

    onGltf() { this.attach() },

    attach() {
      if (this.animator || !this.scene) return
      const el = this.scene.getElementById('roo')
      if (!el) return
      const animator = el.getComponent(this.xr.Animator)
      const gltf = el.getComponent(this.xr.GLTF)
      if (!animator || !gltf || !gltf.meshes || !gltf.meshes.length) {
        if (!this.attachLogged) { this.attachLogged = true; this.log('waiting for model', !!animator, !!gltf, gltf && gltf.meshes && gltf.meshes.length) }
        return
      }
      this.waitingGltf = false
      this.animator = animator
      this.gltf = gltf
      this.petT = this.scene.getNodeById('pet')
      this.shadowT = this.scene.getNodeById('shadow')
      const node = name => { const n = gltf.getInternalNodeByName(name); return n && n.getComponent(this.xr.Transform) }
      this.bagT = node('Backpack')
      this.hipsT = node('Hips')
      if (this.bagT) this.bagT.visible = false
      const clips = this.data.clips || this.properties.clips
      this.clips = clips && clips.length ? clips : Object.keys(DUR)
      this.place()
      this.idle()
      this.log('model ready', this.ticker, gltf.meshes.length)
      this.emit('loaded', { clips: this.clips, ticker: this.ticker })
    },

    // ---------- 每帧 ----------
    startTicker() {
      const self = this
      try {
        const Base = this.xr.Component
        class KgTick extends Base { onTick(dt) { self.tick(Math.min(dt, 100) / 1000) } }
        this.scene.addComponent(KgTick)
        this.ticker = 'xr'
      } catch (e) {
        let last = Date.now()
        const loop = () => {
          if (self.dead) return
          const now = Date.now()
          self.tick(Math.min(now - last, 100) / 1000)
          last = now
          self.loopTimer = setTimeout(loop, 16)
        }
        loop()
        this.ticker = 'timer'
      }
    },

    tick(dt) {
      if (this.waitingGltf) this.attach()
      if (!this.petT) return
      const h = this.hop
      if (h) {
        h.t += dt
        const total = h.t / h.dur
        const i = Math.min(h.n - 1, Math.floor(total))
        const f = total >= h.n ? 1 : total - Math.floor(total)
        const a = h.points[i], b = h.points[i + 1]
        const k = easeInOut(clamp((f - AIR[0]) / (AIR[1] - AIR[0]), 0, 1))
        this.pos.x = a.x + (b.x - a.x) * k
        this.pos.z = a.z + (b.z - a.z) * k
        if (total >= h.n) this.endHop()
      }
      // 转身：平滑转到目标朝向
      const d = wrap(this.yawTo - this.yaw)
      this.yaw += d * Math.min(1, dt * 12)
      this.place()
    },

    place() {
      if (!this.petT) return
      this.petT.position.setValue(this.pos.x, 0, this.pos.z)
      this.petT.rotation.setValue(0, this.yaw, 0)
      if (this.shadowT) {
        let s = 1
        if (this.hipsT) {
          const y = this.hipsT.worldPosition.y
          if (this.restHips == null && this.state === 'idle') this.restHips = y
          if (this.restHips != null) s = clamp(1 - (y - this.restHips) * 1.6, 0.5, 1.08)
        }
        this.shadowT.position.setValue(this.pos.x, 0.004, this.pos.z)
        this.shadowT.scale.setValue(s, 1, s)
      }
      const now = Date.now()
      const moved = !this.sent || Math.abs(this.sent.x - this.pos.x) + Math.abs(this.sent.z - this.pos.z) > 0.01
      if (moved && (!this.sentAt || now - this.sentAt > 90)) {
        this.sent = { x: this.pos.x, z: this.pos.z }
        this.sentAt = now
        this.emit('pos', { x: this.pos.x, z: this.pos.z, state: this.state })
      }
    },

    // ---------- 动作 ----------
    has(name) { return !this.clips || this.clips.indexOf(name) >= 0 },
    play(name, loop) {
      if (!this.animator) return 0
      if (!this.has(name)) name = 'idle'
      try { this.animator.stop() } catch (e) { /* 没在播 */ }
      const options = { loop: loop === true ? -1 : (loop || 0), speed: 1 }
      try { this.animator.play(name, options) } catch (e) { name = 'idle'; this.animator.play('idle', { loop: -1, speed: 1 }) }   // 模型里没有这个动作
      this.clip = name
      return DUR[name] || 1
    },
    after(sec, fn) {
      const t = setTimeout(() => {
        this.timers = this.timers.filter(x => x !== t)
        if (!this.dead) fn()
      }, sec * 1000)
      this.timers.push(t)
    },
    clearTimers() { (this.timers || []).forEach(clearTimeout); this.timers = [] },

    idle() {
      if (this.queue) {   // 醒来、做完动作时手指已经点过地面：接着蹦过去
        const q = this.queue
        this.queue = null
        return this.hopTo(q.x, q.z, { single: q.single })
      }
      this.clearTimers()
      this.state = 'idle'
      this.hop = null
      this.play('idle', true)
      // 停稳后慢慢转回稍侧身对着镜头
      this.after(1.4, () => { if (this.state === 'idle') this.faceCamera() })
      this.after(4 + Math.random() * 4, () => this.wander())
      this.emit('state', { state: 'idle' })
    },

    wander() {
      if (this.state !== 'idle') return
      const r = Math.random()
      const a = this.area()
      const z = a.z[0] + (0.15 + Math.random() * 0.7) * (a.z[1] - a.z[0])
      if (r < 0.5) this.hopTo((Math.random() * 2 - 1) * this.fit(9, z).x, z)
      else if (r < 0.7) this.hopInPlace()
      else if (r < 0.85) this.turnAround()
      else this.act('wave')
    },

    faceCamera() { this.yawTo = this.pos.x > 0.1 ? -REST_YAW : REST_YAW },   // 做动作时转过来对着人

    act(name, times) {   // 播 times 遍（循环动作按整遍放，回到站姿再切，不会跳）
      times = times || 1
      this.clearTimers()
      this.hop = null
      this.faceCamera()
      this.state = name
      this.play(name, times - 1)
      this.emit('state', { state: name })
      this.after((DUR[name] || 1) * times, () => this.idle())
    },

    sleep() {
      this.clearTimers()
      this.hop = null
      this.faceCamera()
      this.state = 'sleep'
      this.emit('state', { state: 'sleep' })
      if (this.has('sleep_in') && this.has('sleep_loop')) {
        this.play('sleep_in', 0)
        this.after(DUR.sleep_in, () => this.play('sleep_loop', true))
      } else {
        this.play('sleep', 0)
        this.after(DUR.sleep * 0.3, () => { try { this.animator.pause() } catch (e) { /* 停在闭眼 */ } })
      }
    },

    wake() {
      if (this.state !== 'sleep') return
      this.clearTimers()
      this.state = 'wake'
      if (this.has('sleep_out')) {
        this.play('sleep_out', 0)
        this.after(DUR.sleep_out, () => this.idle())
      } else this.idle()
    },

    hopTo(tx, tz, opt) {
      opt = opt || {}
      const f = this.fit(tx, tz)
      tx = f.x; tz = f.z
      const dx = tx - this.pos.x, dz = tz - this.pos.z
      const dist = Math.hypot(dx, dz)
      if (dist < 0.06) return this.state === 'idle' ? null : this.idle()
      let n = Math.max(1, Math.min(4, Math.round(dist / STEP)))
      if (opt.single) n = 1
      const reach = opt.single ? Math.min(STEP, dist) : dist
      const ex = this.pos.x + dx / dist * reach, ez = this.pos.z + dz / dist * reach
      const points = [{ x: this.pos.x, z: this.pos.z }]
      for (let i = 1; i <= n; i++) points.push({ x: this.pos.x + (ex - this.pos.x) * i / n, z: this.pos.z + (ez - this.pos.z) * i / n })
      this.clearTimers()
      this.state = 'hop'
      this.yawTo = Math.atan2(dx, dz)
      const dur = DUR.hop
      this.hop = { t: 0, n, dur, points }
      this.play('hop', n - 1)
      this.emit('state', { state: 'hop' })
    },

    hopInPlace() {
      this.clearTimers()
      this.state = 'hop'
      this.hop = { t: 0, n: 1, dur: DUR.hop, points: [{ ...this.pos }, { ...this.pos }] }
      this.play('hop', 0)
      this.emit('state', { state: 'hop' })
    },

    turnAround() {   // 原地蹦起来转一圈（动作自己会转，落地朝向不变）
      this.clearTimers()
      this.state = 'hop'
      this.hop = { t: 0, n: 1, dur: DUR.turn, points: [{ ...this.pos }, { ...this.pos }] }
      this.play('turn', 0)
      this.emit('state', { state: 'turn' })
    },

    bigJump() {
      this.clearTimers()
      this.state = 'hop'
      this.hop = null
      this.play('big_jump', 0)
      this.emit('state', { state: 'big_jump' })
      this.after(DUR.big_jump, () => this.idle())
    },

    endHop() {
      this.hop = null
      const next = this.queue
      this.queue = null
      if (next) return this.hopTo(next.x, next.z, { single: next.single })
      this.idle()
    },

    // ---------- 页面发来的指令 ----------
    command(c) {
      if (!this.animator) return
      const busy = this.state === 'hop'
      switch (c.type) {
        case 'go':        // 点地面：蹦过去（睡着时先醒）
          if (this.state === 'sleep') return this.wake()
          if (busy || this.state === 'wake') this.queue = { x: c.x, z: c.z }
          else this.hopTo(c.x, c.z)
          break
        case 'follow':    // 按住地面拖：一下一下追着手指跳
          if (this.state === 'sleep') return this.wake()
          if (busy || this.state === 'wake') this.queue = { x: c.x, z: c.z, single: true }
          else this.hopTo(c.x, c.z, { single: true })
          break
        case 'tap':
          if (this.state === 'sleep') return this.wake()
          if (busy || this.state === 'charge' || this.state === 'wake') return
          if (c.part === 'head') this.act('nod')
          else if (c.part === 'feet') this.hopInPlace()
          else this.act('poke')
          break
        case 'cheer':     // 连点三下：开心地连蹦三下
          if (!busy) this.act('happy', 3)
          break
        case 'charge':    // 按住袋鼠：先蹲下去，再蹲着抖
          if (busy || this.state === 'charge') return
          this.clearTimers()
          this.faceCamera()
          this.state = 'charge'
          this.charged = false
          this.play('charge', 0)
          this.emit('state', { state: 'charge' })
          this.after(DUR.charge, () => {
            this.charged = true
            if (this.released) return this.bigJump()
            this.play('charge_hold', true)
          })
          this.released = false
          break
        case 'release':   // 松手：大跳（还没蹲到底就等蹲到底再跳，免得姿势跳一下）
          if (this.state !== 'charge') return
          this.released = true
          if (this.charged) this.bigJump()
          break
        case 'act':       // 按钮：挥手 / 吃东西 / 开心
          if (busy) return
          if (c.name === 'eat') this.act('eat', 3)
          else this.act(c.name)
          break
        case 'sleep':
          if (!busy && this.state !== 'sleep') this.sleep()
          break
        case 'wake':
          this.wake()
          break
        case 'bag':
          if (this.bagT) this.bagT.visible = !!c.on
          break
      }
    }
  }
})
