// node --test --test-concurrency=1 袋鼠旅游2/scripts/pet-hop-turn.test.mjs
// 12-16 晚加，查两件以前没查的事（小窝 PetLoft、小农场 PetHabitat 各查一遍，三个年龄）：
// ① 站着 ↔ 跳，画面要连得上。以前是站着的图一刀换成跳跃图，坐着的宝宝一下变成蹲着侧身，看着"跳"了一下；现在中间有过渡图。
// ② 戴的帽子、围巾、花，跳的时候不能不见，也不能离开身子（以前一起跳就没了，落地又冒出来）。
// 量法：动画和计时器都由脚本按 1/60 秒一格往前拨，每一格截一张真实画面来量，不靠真实时间，不等待。
// 只挂载组件，图片读本地 static，不连服务器、不用账号。改代码之前（.dev/pet-smooth-20261216/before2）两件都不过。
import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const vue = createRequire(require.resolve('@dcloudio/vite-plugin-uni'))('@vitejs/plugin-vue')
const shots = process.env.TURN_SHOTS   // 要看截图时给个文件夹
// 一格 1/60 秒，剪影边缘最多挪一格画面高的 10%（和 pet-hop-smooth 同一个标准）。戴的东西：离眼睛的距离和站着时差不过方框的 12%，相邻两格之间相对眼睛挪不过 7%。
const LIMIT = { move: 10, drift: 12, jerk: 7 }
const LOOKS = '{hat:true,scarf:true,flower:true}'
const uni = `
  Math.random = () => .99   // 眨眼、自己找事做都往后推，别混进来
  window.wx = { vibrateShort(){} }
  window.uni = {
    showToast(){}, vibrateShort(){}, getStorageSync(){ return '' },
    onWindowResize: fn => addEventListener('resize',fn), offWindowResize: fn => removeEventListener('resize',fn),
    createSelectorQuery() { return {
      in() { return this }, select(css) { this.el = document.querySelector(css); return this },
      boundingClientRect(fn) { this.next = fn; return this },
      exec(fn) { const r=this.el?.getBoundingClientRect(); this.next?.(r); fn?.([r]) }
    }}
  }`
const PLACES = {
  小窝: {
    entry: `import {createApp,h,reactive} from 'vue';import Pet from '/pages/pet/PetLoft.vue';import '/pages/pet/room.css';${uni}
      const s=reactive({active:true,phase:5,pose:'',poseKey:0,asleep:false,away:false,speech:'',pet:{name:'栗栗',looks:${LOOKS}}})
      window.setAge=n=>{s.phase=[1,3,5][n]};window.put=o=>Object.assign(s,o)
      createApp({render(){return h(Pet,{...s})}}).component('k-icon',{render:()=>null}).mount('#app')`,
    stand: ['.portrait.on'], frames: ['.original-hop__sheet.hd'], wear: ['.wear-hat', '.wear-scarf', '.wear-flower'],
    layer: '.actor', box: '.figure', busy: /\b(air|hopping|sliding)\b/, ready: () => document.querySelector('.original-hop__sheet.hd.ready') && !document.querySelector('.turn-sheet:not([src])'),
    css: '', app: 'class="pet-screen in-loft"'
  },
  小农场: {
    entry: `import {createApp,h,reactive} from 'vue';import Pet from '/pages/pet/PetHabitat.vue';import {look} from '/pages/pet/catalog.js';${uni}
      const s=reactive({scene:'farm',pet:{name:'栗栗',looks:${LOOKS}},taps:3,fullness:70,mood:80,stage:2,motion:'',pose:'idle',active:true})
      window.setAge=n=>{look.value=n;s.stage=n};window.put=o=>Object.assign(s,o)
      createApp({render(){return h(Pet,{...s})}}).component('k-icon',{render:()=>null}).mount('#app')`,
    stand: ['.pose.on'], frames: ['.hop-frames'], wear: ['.straw-hat', '.neckerchief', '.blossom'],
    layer: '.hop-layer', box: '.pet-body', busy: /\b(run|settle|charge|unch)\b/, ready: () => document.querySelector('.hop-layer.ready') && document.querySelector('.pose.on'),
    css: '.whole{object-fit:contain}', app: 'style="position:relative;width:390px;height:760px"'
  }
}
let browser, lab
const built = {}
before(async () => {
  for (const [name, p] of Object.entries(PLACES)) {
    const { output } = await build({
      root, configFile: false, envFile: false, publicDir: false, logLevel: 'error', resolve: { alias: { '@': root } }, css: { postcss: { plugins: [] } },
      plugins: [{
        name: 'pet-h5', enforce: 'pre',
        resolveId(id) { if (id === 'turn-test') return '\0turn-test' },
        load(id) { if (id === '\0turn-test') return p.entry },
        transform(code, id) {
          if (id.replace(/\\/g, '/').endsWith('/pages/pet/catalog.js')) return code.replace(/\/\/ #ifdef MP-WEIXIN\r?\n[\s\S]*?\/\/ #endif/g, '')
          if (!id.endsWith('.vue')) return
          return code.replace(/<(\/?)(view|text|image)\b/g, (_, end, tag) => '<' + end + ({ view: 'div', text: 'span', image: 'img' }[tag])).replace(/\.machine image/g, '.machine img')
        }
      }, vue({ template: { transformAssetUrls: false } })],
      build: { write: false, cssCodeSplit: false, rollupOptions: { input: 'turn-test', output: { format: 'iife' } } }
    })
    built[name] = { js: output.find(o => o.type === 'chunk').code, css: output.find(o => o.fileName.endsWith('.css')).source }
  }
  browser = await chromium.launch()
  lab = await browser.newPage()
  await lab.evaluate(() => {
    window.read = async png => {
      const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode()
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0)
      return { W: i.width, H: i.height, d: x.getImageData(0, 0, i.width, i.height).data }
    }
    const dist = (m, W, H) => {
      const d = new Float32Array(W * H).fill(1e6), q = Math.SQRT2
      for (let k = 0; k < d.length; k++) if (m[k]) d[k] = 0
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; let v = d[k]
        if (x) v = Math.min(v, d[k - 1] + 1); if (y) { v = Math.min(v, d[k - W] + 1); if (x) v = Math.min(v, d[k - W - 1] + q); if (x < W - 1) v = Math.min(v, d[k - W + 1] + q) } d[k] = v }
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const k = y * W + x; let v = d[k]
        if (x < W - 1) v = Math.min(v, d[k + 1] + 1); if (y < H - 1) { v = Math.min(v, d[k + W] + 1); if (x < W - 1) v = Math.min(v, d[k + W + 1] + q); if (x) v = Math.min(v, d[k + W - 1] + q) } d[k] = v }
      return d
    }
    // 两张剪影的边缘互相找最近处，取最远的 0.5%，单位是像素
    window.reach = (a, b) => {
      const { W, H } = a, [p, q] = [a, b].map(i => { const m = new Uint8Array(W * H); for (let k = 0; k < m.length; k++) m[k] = i.d[k * 4 + 3] >= 128 ? 1 : 0; return m })
      let worst = 0
      for (const [m, n] of [[p, q], [q, p]]) {
        const d = dist(n, W, H), v = []
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const k = y * W + x; if (m[k] && !(m[k - 1] && m[k + 1] && m[k - W] && m[k + W])) v.push(d[k]) }
        if (!v.length) return 1e6
        v.sort((i, j) => j - i); const c = Math.max(1, v.length / 200 | 0); worst = Math.max(worst, v.slice(0, c).reduce((i, j) => i + j, 0) / c)
      }
      return worst
    }
    // 两眼中点（像素）：青绿眼珠 + 黑瞳孔，只看身子上半截；里面要有黑瞳孔才算（少年脖子上的绿领巾伸直了会进到上半截）
    window.eyes = ({ W, H, d }) => {
      const m = new Uint8Array(W * H); let y0 = H, y1 = 0
      for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 200) { const y = i / W | 0; if (y < y0) y0 = y; if (y > y1) y1 = y }
      const end = Math.round(y0 + (y1 - y0) * .44) * W
      for (let i = y0 * W; i < end; i++) {
        if (d[i * 4 + 3] <= 200) continue
        const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255, mx = Math.max(r, g, b), dd = mx - Math.min(r, g, b) + 1e-6
        let h = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h = (h < 0 ? h + 6 : h) * 60
        m[i] = mx < .2 ? 3 : h > 100 && h < 170 && dd / (mx + 1e-6) > .4 && mx > .15 && mx < .75 ? 1 : 0
      }
      const comps = []
      for (let i = y0 * W; i < end; i++) {
        if (!(m[i] & 1)) continue
        let n = 0, sx = 0, sy = 0, dark = m[i] >> 1; const stack = [i]; m[i] = 4
        while (stack.length) { const j = stack.pop(), jx = j % W; n++; sx += jx; sy += (j - jx) / W
          for (const q of [j - 1, j + 1, j - W, j + W]) if (q >= 0 && q < end && m[q] & 1 && Math.abs(q % W - jx) <= 1) { dark += m[q] >> 1; m[q] = 4; stack.push(q) } }
        if (n > 60 && dark > n * .12) comps.push({ n, x: sx / n, y: sy / n })
      }
      const two = comps.sort((a, b) => b.n - a.n).slice(0, 2)
      return two.length < 2 ? null : [(two[0].x + two[1].x) / 2, (two[0].y + two[1].y) / 2]
    }
  })
})
after(async () => { await browser?.close() })

// hold：服务器上的跳跃图、过渡图先不给，等脚本放行（模拟第一次打开、网慢；只拦图片）
async function open(t, name, hold) {
  const place = PLACES[name], page = await browser.newPage({ viewport: { width: 390, height: name === '小窝' ? 844 : 760 }, deviceScaleFactor: name === '小窝' ? 6 : 4, hasTouch: true, isMobile: name === '小窝' })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  t.after(async () => { await page.close(); assert.deepEqual(errors, []) })
  await page.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url())
    if (hold && pathname.includes('/hop60/')) await hold
    assert.equal(origin, 'https://turn.invalid'); assert.match(pathname, /^\/pages\/pet\/static\/[\w./-]+\.(jpg|png|webp|mp3)$/)
    return route.fulfill({ body: readFileSync(path.join(root, pathname)), contentType: { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp3: 'audio/mpeg' }[pathname.split('.').pop()] })
  })
  await page.setContent('<base href="https://turn.invalid"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{-webkit-tap-highlight-color:transparent}body{margin:0}img{display:block}.portrait{object-fit:contain}' + place.css + '</style><div id="app" ' + place.app + '></div>')
  await page.addStyleTag({ content: built[name].css })
  // 计时器：刚打开时照常走；manual() 之后一直归脚本拨，不再切回去（切回去会让放完的落地动画重放）
  await page.addScriptTag({ content: `{const st=window.setTimeout.bind(window),ct=window.clearTimeout.bind(window),q=new Map();let now=0,id=1e9,auto=true
    window.setTimeout=(f,d=0,...a)=>{if(auto)return st(f,d,...a);q.set(++id,[now+(d||0),()=>f(...a)]);return id}
    window.clearTimeout=i=>{q.delete(i);ct(i)}
    const clock=new Map(),hold=()=>{for(const a of document.getAnimations())if(!clock.has(a)){a.pause();a.currentTime=0;clock.set(a,0)}}
    const frame=()=>new Promise(r=>requestAnimationFrame(()=>r()))
    window.manual=()=>{auto=false;hold()}
    // 往前拨一格：动画先走，到点的动画发结束事件，到点的计时器执行，等画面更新，新出来的动画从 0 开始
    window.step=async ms=>{now+=ms
      for(const a of document.getAnimations()){if(!clock.has(a))continue;const t=clock.get(a)+ms,end=a.effect.getComputedTiming().endTime;clock.set(a,t);a.currentTime=Math.min(t,end)
        if(t>=end&&a.animationName&&!a.told){a.told=true;a.effect.target.dispatchEvent(new AnimationEvent('animationend',{bubbles:true,animationName:a.animationName}))}}
      for(const[i,[t,f]]of[...q].sort((a,b)=>a[1][0]-b[1][0]))if(t<=now&&q.has(i)){q.delete(i);f();await Promise.resolve()}
      await frame();hold()}}` })
  await page.addScriptTag({ content: built[name].js })
  await page.evaluate(p => {
    window.shown = el => { let o = 1; for (let e = el; e && e.id !== 'app'; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') return 0; o *= Number(s.opacity) } return Math.round(o * 100) / 100 }
    const look = list => list.map(s => document.querySelector(s)).map(el => el ? shown(el) : 0)[0]
    window.see = () => {
      const b = document.querySelector(p.box).getBoundingClientRect()
      return {
        cls: document.querySelector(p.layer).className, face: document.querySelector(p.box).closest('.flipped,.leftward') ? -1 : 1, stand: look(p.stand), pic: (document.querySelector(p.stand).getAttribute('src') || '').split('/').pop(), turn: look(['.turn-sheet']), frames: look(p.frames), box: [b.x, b.y, b.width, b.height], size: document.querySelector(p.box).offsetWidth,
        wear: p.wear.map(s => { const el = document.querySelector(s), r = el?.getBoundingClientRect(); return el ? { on: shown(el), x: r.x + r.width / 2, y: r.y + r.height / 2 } : { on: 0 } })
      }
    }
  }, { box: place.box, layer: place.layer, stand: place.stand, frames: place.frames, wear: place.wear })
  return page
}
// 只留袋鼠（透明底），别的用滤镜变透明：不碰产品自己的 opacity、visibility，也不挡点击。戴的东西不画进来（位置另外量）。
const petCss = p => 'html,body{background:transparent!important}[data-off],.particle,.pet-hearts,' + p.wear.join(',') + '{filter:opacity(0)!important}[data-around]{background:transparent!important}'
// 从站着开始拨到重新站好，返回每一格的样子；pics 决定哪些格截图
async function walk(page, place, go, name) {
  const style = await page.addStyleTag({ content: petCss(place) })
  await page.evaluate(box => {
    const keep = document.querySelector(box)
    for (const el of document.querySelectorAll('#app, #app *')) { if (el.contains(keep) && el !== keep) el.dataset.around = ''; else if (!keep.contains(el)) el.dataset.off = '' }
  }, place.box)
  const rows = []
  const look = async () => {
    const r = await page.evaluate(() => see()), n = r.size, [x, y, w, h] = r.box
    // 走到屏幕边上时按屏幕裁掉（截图工具也只给屏幕里的部分，不自己裁，比例会算错）
    const left = Math.max(0, Math.round(x + w / 2 - n)), top = Math.round(y + h - n * 1.5)
    r.clip = { x: left, y: top, width: Math.min(390, Math.round(x + w / 2 + n)) - left, height: Math.round(n * 1.7) }
    r.png = (await page.screenshot({ clip: r.clip, omitBackground: true })).toString('base64')
    if (shots) { mkdirSync(path.join(shots, name), { recursive: true }); writeFileSync(path.join(shots, name, String(rows.length).padStart(3, '0') + '.png'), Buffer.from(r.png, 'base64')) }
    rows.push(r); return r
  }
  await look()
  await go()
  let moved = false, still = 0
  for (let i = 0; i < 240 && still < 14; i++) {
    await page.evaluate(() => step(1000 / 60))
    const r = await look(), busy = place.busy.test(r.cls)
    moved ||= busy; still = moved && !busy ? still + 1 : 0
  }
  assert.ok(moved, name + ' 没有跳起来'); assert.ok(still >= 14, name + ' 一直没停下来')
  await style.evaluate(el => el.remove())
  return rows
}
async function measure(rows) {
  return lab.evaluate(async rows => {
    let last = null, lastRow = null; const out = []
    for (const r of rows) {
      const pic = await read(r.png), e = eyes(pic), k = pic.W / r.clip.width
      // 只比换图前后（两格里至少有一格是站姿或过渡图）：空中本来就挪得快，跳跃图自己每格顺不顺由 pet-hop-smooth 管
      // 往回走要转身，转身是整张图左右翻过来（原来就这样，藏在离地那一下），那一格也不比
      const still = r.ground || lastRow?.ground, same = still && lastRow && r.clip.x === lastRow.clip.x && r.clip.y === lastRow.clip.y && r.face === lastRow.face
      const move = last && same && last.W === pic.W && last.H === pic.H ? Math.round(1000 * reach(last, pic) / k / r.size) / 10 : null
      const eye = e && [r.clip.x + e[0] / k, r.clip.y + e[1] / k]
      // 戴的东西中心下面是不是袋鼠（围巾、花要贴在身上）
      const on = r.wear.map(w => { if (!w.on) return false; const x = Math.round((w.x - r.clip.x) * k), y = Math.round((w.y - r.clip.y) * k); return pic.d[(y * pic.W + x) * 4 + 3] >= 128 })
      out.push({ move, eye, on }); last = pic; lastRow = r
    }
    return out
  }, rows.map(({ png, clip, size, wear, face, stand, turn }) => ({ png, clip, size, wear, face, ground: stand > .5 || turn > .5 })))
}

async function judge(name, kind, rows, cell) {
  const m = await measure(rows), bad = [], who = name + ' ' + kind
  rows.forEach((r, i) => {
    const up = [r.stand, r.turn, r.frames].map(v => v > .98 ? 1 : v < .02 ? 0 : .5)
    if (up.reduce((a, b) => a + b, 0) !== 1 || up.includes(.5)) bad.push(who + ' 第 ' + i + ' 格露出来的不是正好一张：站 ' + r.stand + ' 过渡 ' + r.turn + ' 跳 ' + r.frames)
  })
  const cuts = []
  m.forEach((v, i) => { v.move = v.move && +(v.move * 100 / cell).toFixed(1); if (v.move > LIMIT.move) cuts.push([i, v.move]) })
  if (cuts.length) bad.push(who + ' 画面一格挪太多 [格, 占一格画面高 %]：' + JSON.stringify(cuts))
  const items = ['帽子', '围巾', '花']
  const rel = (i, k) => { const e = m[i].eye, w = rows[i].wear[k]; return e && w.on && [100 * rows[i].face * (w.x - e[0]) / rows[i].size, 100 * (w.y - e[1]) / rows[i].size] }
  items.forEach((item, k) => {
    const gone = rows.flatMap((r, i) => r.wear[k].on > .98 ? [] : [i])
    if (gone.length) { bad.push(who + ' ' + item + '不见了，有 ' + gone.length + ' 格（从第 ' + gone[0] + ' 格起）'); return }
    const home = rel(0, k); assert.ok(home, who + ' 站着时没找到眼睛')
    const far = [], jerk = [], off = []
    let before = home
    rows.forEach((r, i) => {
      const p = rel(i, k); if (!p) return
      const d = Math.abs(Math.hypot(...p) - Math.hypot(...home)); if (d > LIMIT.drift) far.push([i, +d.toFixed(1)])
      const j = Math.hypot(p[0] - before[0], p[1] - before[1]); if (j > LIMIT.jerk) jerk.push([i, +j.toFixed(1)])
      if (k && !m[i].on[k]) off.push(i)
      if (!k && p[1] > -8) off.push(i)   // 帽子总在眼睛上面
      before = p
    })
    if (far.length) bad.push(who + ' ' + item + '离眼睛太远或太近 [格, 差方框 %]：' + JSON.stringify(far))
    if (jerk.length) bad.push(who + ' ' + item + '相对眼睛突然挪了一下 [格, 方框 %]：' + JSON.stringify(jerk))
    if (off.length) bad.push(who + ' ' + item + '没在身上的格：' + JSON.stringify(off))
  })
  assert.ok(m.filter(v => v.eye).length > rows.length * .9, who + ' 很多格没找到眼睛')
  return { bad, worst: Math.max(...m.map(v => v.move || 0)), turns: rows.filter(r => r.turn > .98).length, n: rows.length }
}
// 最后一个数：跳跃图一格画面高是方框的百分之多少（和 pet-loft-jump 里的裁切窗口同一组数）
const AGES = [['成年', 2, 110.555556], ['少年', 1, 121.611112], ['宝宝', 0, 147.038889]]
// 一格一格往前拨，直到条件成立（图片下载是真的异步，所以每格之间会让出去）
async function until(page, what, fn, arg) {
  for (let i = 0; i < 900; i++) { if (await page.evaluate(fn, arg)) return; await page.evaluate(() => step(1000 / 60)) }
  assert.fail('等不到：' + what)
}
async function ready(page, place, age) {
  await page.evaluate(() => manual())
  await page.evaluate(n => setAge(n), age)
  await page.evaluate(() => step(1000 / 60))
  await until(page, '跳跃图准备好', place.ready)
  // 该年龄用到的图都下载好（过渡图也是）
  await until(page, '图片下载好', () => [...document.querySelectorAll('.turn-sheet,.original-hop__sheet.hd,.atlas-sheet,.portrait.on')].every(i => !i.src || i.complete && i.naturalWidth > 0))
  // 站定半秒
  await until(page, '站定', ([s, b]) => { const busy = new RegExp(b).test(document.querySelector(s).className); window.calm = busy ? 0 : (window.calm || 0) + 1; return window.calm > 30 }, [place.layer, place.busy.source])
  await page.evaluate(() => { window.calm = 0 })
}

test('小窝：站着 ↔ 跳画面连得上，帽子、围巾、花一直戴在身上（小跳、连跳、蓄力大跳、上楼下楼）', async t => {
  const place = PLACES.小窝, page = await open(t, '小窝'), bad = []
  for (const [who, age, cell] of AGES) {
    await ready(page, place, age)
    const r = await page.locator('.loft').boundingBox(), tap = (x, y) => () => page.touchscreen.tap(r.x + x * r.width, r.y + y * r.height)
    const hug = async () => {
      const a = await page.locator('.actor').boundingBox(), at = { x: a.x + a.width / 2, y: a.y + a.height * .55 }, touch = await page.context().newCDPSession(page)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
      for (let i = 0; i < 50; i++) await page.evaluate(() => step(1000 / 60))
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    for (const [kind, go] of [['小跳', tap(.44, .9)], ['连跳', tap(.69, .92)], ['上楼', tap(.75, .41)], ['下楼', tap(.53, .86)], ['蓄力大跳', hug]]) {
      const rows = await walk(page, place, go, 'loft-' + age + '-' + kind), got = await judge('小窝' + who, kind, rows, cell)
      // 落地站好以后就一直站着，不再闪一下别的图（摸头时在笑，松手跳完曾经又躺下笑半秒）
      const last = rows.findLastIndex(r => r.stand < .5), seen = [...new Set(rows.slice(last + 1).map(r => r.pic))]
      if (seen.join() !== 'idle.webp') bad.push('小窝' + who + ' ' + kind + ' 落地后换过图：' + seen)
      bad.push(...got.bad); t.diagnostic(who + ' ' + kind + '：' + got.n + ' 格，过渡图露了 ' + got.turns + ' 格，换图前后一格最多挪 ' + got.worst + '%')
    }
  }
  assert.deepEqual(bad, [])
})
test('小农场：站着 ↔ 跳画面连得上，帽子、围巾、花一直戴在身上（点空草地走过去）', async t => {
  const place = PLACES.小农场, page = await open(t, '小农场'), bad = []
  for (const [who, age, cell] of AGES) {
    await ready(page, place, age)
    const f = await page.locator('.field').boundingBox()
    for (const x of [.22, .78]) {
      // 点靠下的空草地：上面一大片是 12 块菜地，点菜地是看菜，不走路
      const got = await judge('小农场' + who, x < .5 ? '往左走' : '往右走', await walk(page, place, () => page.mouse.click(f.x + f.width * x, f.y + f.height * .86), 'farm-' + age + '-' + x), cell)
      bad.push(...got.bad); t.diagnostic(who + (x < .5 ? ' 往左' : ' 往右') + '：' + got.n + ' 格，过渡图露了 ' + got.turns + ' 格，换图前后一格最多挪 ' + got.worst + '%')
    }
  }
  assert.deepEqual(bad, [])
})
// 12-17 加：戴的东西只在站姿、过渡图、跳跃图上对得准；躺着笑、睡觉、趴着滑滑梯的图上要收起来（第二轮改完曾经一直飘在旁边）
test('跳过以后，躺着笑、睡觉、滑滑梯时不露帽子、围巾、花，站好了再戴回来', async t => {
  const bad = []
  for (const [name, idle, scenes] of [
    ['小窝', 'idle.webp', [
      ['躺着笑', 'giggle.webp', async p => { const a = await p.locator('.actor').boundingBox(), x = a.x + a.width / 2, y = a.y + a.height * .4, c = await p.context().newCDPSession(p)
        await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 24 }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }, null],
      ['睡觉', 'sleepy.webp', p => p.evaluate(() => put({ asleep: true })), p => p.evaluate(() => put({ asleep: false }))],
      ['滑滑梯', 'stretch.webp', p => p.locator('.slide').dispatchEvent('click'), null]
    ]]
  ]) {
    const place = PLACES[name], page = await open(t, name)
    for (const [who, age] of AGES) {
      await ready(page, place, age)
      for (const [what, pic, go, back] of scenes) {
        const r = await page.locator('.loft').boundingBox()
        await page.touchscreen.tap(r.x + .5 * r.width, r.y + .9 * r.height)   // 先跳一下再落地
        await until(page, '跳起来', () => /\bhopping\b/.test(document.querySelector('.actor').className))
        await until(page, '站定', b => { window.calm = new RegExp(b).test(document.querySelector('.actor').className) ? 0 : (window.calm || 0) + 1; return window.calm > 20 }, place.busy.source)
        await page.evaluate(() => { window.calm = 0 })
        await go(page)
        let seen = 0, shown = 0, worst = null
        for (let i = 0; i < 260; i++) {
          await page.evaluate(() => step(1000 / 60))
          const s = await page.evaluate(() => see())
          if (s.pic !== pic || s.stand < .5) continue   // 只看这张图露着的时候
          seen++; if (s.wear.some(w => w.on > .02)) { shown++; worst ??= i }
        }
        if (!seen) bad.push(name + who + ' 没看到「' + what + '」'); if (shown) bad.push(name + who + ' ' + what + '时戴的东西露着 ' + shown + '/' + seen + ' 格')
        t.diagnostic(who + ' ' + what + '：露了 ' + seen + ' 格，戴的东西露着 ' + shown + ' 格')
        if (back) await back(page)
        await until(page, '站好', ([p, b]) => { const s = see(); window.calm = s.pic === p && s.stand > .5 && !new RegExp(b).test(s.cls) ? (window.calm || 0) + 1 : 0; return window.calm > 20 }, [idle, place.busy.source])
        const end = await page.evaluate(() => { window.calm = 0; return see() })
        if (end.wear.some(w => w.on < .98)) bad.push(name + who + ' ' + what + '以后没戴回来')
      }
    }
  }
  assert.deepEqual(bad, [])
})
// 12-17 加：第一次打开、网慢时，跳跃图常常在袋鼠蹦完问候那一下之后才到。图到的那一刻不能自己抽一下；空中到了也等这一跳跳完。
test('跳跃图晚到：到的那一刻不抽动、空中不半路换图，下一跳才用上', async t => {
  const bad = []
  for (const when of ['站着时到', '空中到', '连跳中间到']) {
    let give; const page = await open(t, '小窝', new Promise(r => { give = r }))
    await page.waitForFunction(() => /\blanded\b/.test(document.querySelector('.actor').className))   // 图一直不来，等够时间也会先蹦一下问候；等它落地
    await page.evaluate(() => manual())
    const r = await page.locator('.loft').boundingBox(), tap = (x, y) => page.touchscreen.tap(r.x + x * r.width, r.y + y * r.height)
    const rows = []
    const look = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => step(1000 / 60)); rows.push(await page.evaluate(() => { const s = see(), q = e => getComputedStyle(document.querySelector(e)).transform; return { cls: s.cls, stand: s.stand, turn: s.turn, frames: s.frames, bend: q('.stand'), wear: ['hat', 'scarf', 'flower'].map(k => q('.wear-' + k)).join() } })) } }
    const arrive = async () => { give(); await page.waitForFunction(() => document.querySelector('.original-hop__sheet.hd.ready')) }
    await look(3); const calm = rows[2].bend + rows[2].wear
    if (when === '站着时到') {
      await arrive(); rows.length = 0; await look(30)
      if (rows.some(s => s.stand !== 1 || s.turn || s.frames)) bad.push(when + '：站着的图让开过')
      if (rows.some(s => s.bend + s.wear !== calm)) bad.push(when + '：站着的袋鼠或戴的东西动了一下')
    } else {
      await tap(when === '空中到' ? .56 : .2, .92); if (when === '空中到') await look(22); else await look(30)
      await arrive(); rows.length = 0; await look(when === '空中到' ? 40 : 6)   // 一跳 640 毫秒是 38 格：第 30 格到，再看 6 格还在第一跳里
      const same = rows.filter(s => /\bair\b/.test(s.cls))
      if (!same.length) bad.push(when + '：没有在空中'); if (same.some(s => s.stand !== 1 || s.turn || s.frames)) bad.push(when + '：这一跳半路换了图')
      if (when === '空中到') { const down = rows.filter(s => !/\bair\b/.test(s.cls)); if (down.some(s => s.stand !== 1 || s.turn || s.frames)) bad.push(when + '：落地时闪了一下跳跃图') }
      else { rows.length = 0; await look(45); if (!rows.some(s => s.frames > .98)) bad.push(when + '：第二跳还没用上跳跃图') }
    }
    await until(page, '站定', () => { window.calm = /\b(air|hopping)\b/.test(document.querySelector('.actor').className) ? 0 : (window.calm || 0) + 1; return window.calm > 20 }); await page.evaluate(() => { window.calm = 0 })
    rows.length = 0; await tap(.45, .9); await look(40)
    if (!rows.some(s => s.turn > .98) || !rows.some(s => s.frames > .98)) bad.push(when + '：下一跳没用上过渡图和跳跃图')
    if (rows.some(s => s.stand + s.turn + s.frames !== 1)) bad.push(when + '：下一跳露出来的不是正好一张')
  }
  assert.deepEqual(bad, [])
})
// 12-17 加：在微信模拟器里量到，图哪怕下载过也要晚 0.3 秒才说好了，进门那一跳要等它，第一跳就是顺的；一直不来也不能不跳。
test('进门第一跳：等跳跃图到了才跳，等的时候好好站着；图一直不来，2 秒后照样蹦一下', async t => {
  const bad = []
  for (const late of [18, 0]) {   // 18 格 = 0.3 秒后到；0 = 一直不来
    let give; const page = await open(t, '小窝', new Promise(r => { give = r }))
    await page.evaluate(() => manual())
    await page.evaluate(() => put({ pose: 'wave' }))
    const rows = [], look = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => step(1000 / 60)); rows.push(await page.evaluate(() => ({ ...see(), bend: getComputedStyle(document.querySelector('.figure')).transform }))) } }
    if (late) {
      await look(late)
      if (rows.some(s => /\b(air|hopping)\b/.test(s.cls))) bad.push('图没到就先跳了')
      if (rows.slice(1).some(s => s.stand !== 1 || s.pic !== 'idle.webp' || s.bend !== 'none')) bad.push('等图的时候没有好好站着')
      give(); await page.waitForFunction(() => document.querySelector('.original-hop__sheet.hd.ready')); rows.length = 0; await look(60)
      const up = rows.filter(s => /\bair\b/.test(s.cls))
      if (!up.length) bad.push('图到了没有跳')
      if (!up.some(s => s.turn > .98) || !up.some(s => s.frames > .98)) bad.push('第一跳没用上过渡图和跳跃图')
      if (rows.some(s => s.stand + s.turn + s.frames !== 1)) bad.push('第一跳露出来的不是正好一张')
    } else {
      await look(125); if (!rows.some(s => /\bhopping\b/.test(s.cls))) bad.push('图一直不来，2 秒后没有照样蹦一下'); give()
    }
  }
  assert.deepEqual(bad, [])
})
// 头顶那撮绒毛本来就半透明：站着的原画 toon/baby/idle.webp 按格子大小缩小后，离实心身子 2 像素以外就有 148 个点（少年 73、成年 22），所以这里查 6 像素以外的。
test('过渡图每一格干净：没有拖出来的半透明残影，没用的格子是空的，图也不超过 400 KB', async () => {
  const bad = []
  for (const [name, dir] of [['成年', ''], ['少年', 'teen-blue/'], ['宝宝', 'baby/']]) {
    const file = readFileSync(path.join(root, 'pages/pet/static/h5/toon/' + dir + 'hop60/turn.webp'))
    if (file.length > 400 * 1024) bad.push(name + ' 过渡图 ' + (file.length / 1024 | 0) + ' KB')
    const r = await lab.evaluate(async src => {
      const i = new Image(); i.src = src; await i.decode()
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0)
      const out = []
      for (let k = 0; k < 18; k++) {
        const d = x.getImageData(k % 9 * 328, (k / 9 | 0) * 399, 328, 399).data, a = (X, Y) => d[(Y * 328 + X) * 4 + 3]
        let solid = 0, loose = 0
        for (let Y = 0; Y < 399; Y++) for (let X = 0; X < 328; X++) {
          const v = a(X, Y); if (v >= 250) { solid++; continue } if (v <= 15) continue
          let near = false
          for (let dy = -6; dy <= 6 && !near; dy++) for (let dx = -6; dx <= 6; dx++) if (Y + dy >= 0 && Y + dy < 399 && X + dx >= 0 && X + dx < 328 && a(X + dx, Y + dy) >= 250) { near = true; break }
          if (!near) loose++
        }
        out.push([solid, loose])
      }
      return { size: [i.width, i.height], out }
    }, 'data:image/webp;base64,' + file.toString('base64'))
    if (r.size.join() !== [9 * 328, 2 * 399].join()) bad.push(name + ' 尺寸 ' + r.size)
    r.out.forEach(([solid, loose], k) => {
      const used = k < 6 || k >= 9
      if (used && solid < 20000) bad.push(name + ' 第 ' + k + ' 格身子只有 ' + solid + ' 像素')
      if (!used && solid + loose) bad.push(name + ' 第 ' + k + ' 格应该是空的')
      if (loose > 30) bad.push(name + ' 第 ' + k + ' 格残影 ' + loose + ' 像素')
    })
  }
  assert.deepEqual(bad, [])
})
test('过渡图、戴的东西的动画，小窝和小农场一字不差', () => {
  const [habitat, loft] = ['PetHabitat.vue', 'loft-hop.css'].map(f => readFileSync(path.join(root, 'pages/pet', f), 'utf8').replace(/\r\n/g, '\n'))
  const block = (src, name) => {
    const i = src.indexOf('@keyframes ' + name + '{'); assert.ok(i >= 0, name)
    let d = 0, j = i; for (; ; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break }
    return src.slice(i, j + 1)
  }
  for (const name of ['stand-back', 'turn-off', 'turn-gone', 'turn-up', 'turn-down', 'wear-land', 'wear-normal', 'wear-high']) assert.equal(block(loft, name), block(habitat, name), name)
})
