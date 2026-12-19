// node --test 袋鼠旅游2/scripts/pet-hop-smooth.test.mjs
// 12-16 晚加：跳跃图集按播放顺序量「顺不顺」。12-16 发布的图去掉了重影，但有重影的格是拿旁边的图顶的，
// 于是出现停顿（同一姿势连着好几格）、来回抖（往回退一格再往前）、突变（腿从站着一格变成腾空），原来的检查都没量这些。
// 量法：相邻两格按页面逐帧补间的同一算法对齐（着地的格子以脚底为支点压扁、歪斜，腾空的平移），再看剪影边缘挪了多远（占一格画面高的百分比）。
// 只读本地图片和 hop.js / looks.js，不连服务器。
// 12-16 夜：新画的图放进 hop60 文件夹（hop39 还原成线上旧图，给旧版小程序用），这里跟着量 hop60；标准没动。
import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../', import.meta.url))
const SETS = [
  ['成年', 'adult', 'home', 'h5/toon/hop60/home-grid'], ['成年背包', 'adult', 'pack', 'h5/toon/hop60/pack-grid'],
  ['少年', 'teen', 'home', 'h5/toon/teen-blue/hop60/home-grid'], ['少年背包', 'teen', 'pack', 'h5/toon/teen-blue/hop60/pack-grid'],
  ['宝宝', 'baby', 'home', 'h5/toon/baby/hop60/home-grid']
]
// 一格 1/60 秒。手脚尾巴尖一格最多挪一格画面高的 10%（手机上约 10 个点）；同一姿势最多连着 3 格（50 毫秒）；整只的平均颜色一格最多差 6 级。
const LIMIT = { move: 10, hold: 3, color: 6 }
let browser, result
before(async () => {
  browser = await chromium.launch()
  const load = f => import('data:text/javascript;base64,' + readFileSync(path.join(root, 'pages/pet', f)).toString('base64'))
  const { hopAtlas } = await load('hop.js'), { hops } = await load('looks.js')
  const atlases = { adult: hopAtlas, teen: hops.teen.atlas, baby: hops.baby.atlas }
  const page = await browser.newPage()
  result = []
  for (const [name, age, set, file] of SETS) {
    const { clip, eyes, maps, ground } = atlases[age]
    const r = await page.evaluate(async ({ src, clip, eyes, maps, ground }) => {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })
      const W = 328, H = 399, cv = document.createElement('canvas'); cv.width = W; cv.height = H
      const x2d = cv.getContext('2d', { willReadFrequently: true })
      const X = x => 4 + (x - clip[0]) * 320 / clip[2], Y = y => 4 + (y - clip[1]) * 391 / clip[3], foot = Y(99.04)
      // 第 i 格画成「眼睛落在第 to 格眼睛处」的样子
      const draw = (i, to) => {
        const [x0, y0] = [X(eyes[i][0]), Y(eyes[i][1])], [x1, y1] = [X(eyes[to][0]), Y(eyes[to][1])]
        x2d.setTransform(1, 0, 0, 1, 0, 0); x2d.clearRect(0, 0, W, H)
        if (i !== to) {
          if (ground[i] === '1') { const s = (y1 - foot) / (y0 - foot), t = (x1 - x0) / (y0 - foot); x2d.setTransform(1, 0, t, s, -t * foot, foot - s * foot) }
          else x2d.setTransform(1, 0, 0, 1, x1 - x0, y1 - y0)
        }
        x2d.drawImage(img, (i % 9) * W, (i / 9 | 0) * H, W, H, 0, 0, W, H)
        const d = x2d.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H), c = [0, 0, 0]; let n = 0
        for (let k = 0; k < m.length; k++) { if (d[k * 4 + 3] >= 128) m[k] = 1; if (d[k * 4 + 3] > 200) { n++; for (let j = 0; j < 3; j++) c[j] += d[k * 4 + j] } }
        return { m, color: c.map(v => v / n) }
      }
      const dist = m => {            // 到剪影的距离（3-4 倒角近似）
        const d = new Float32Array(W * H).fill(1e6)
        for (let k = 0; k < d.length; k++) if (m[k]) d[k] = 0
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; let v = d[k]
          if (x) v = Math.min(v, d[k - 1] + 1); if (y) { v = Math.min(v, d[k - W] + 1); if (x) v = Math.min(v, d[k - W - 1] + 1.4142); if (x < W - 1) v = Math.min(v, d[k - W + 1] + 1.4142) } d[k] = v }
        for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const k = y * W + x; let v = d[k]
          if (x < W - 1) v = Math.min(v, d[k + 1] + 1); if (y < H - 1) { v = Math.min(v, d[k + W] + 1); if (x < W - 1) v = Math.min(v, d[k + W + 1] + 1.4142); if (x) v = Math.min(v, d[k + W - 1] + 1.4142) } d[k] = v }
        return d
      }
      const reach = (a, b) => {      // 两张剪影边缘互相找最近处，取最远的 0.5%
        let worst = 0
        for (const [p, q] of [[a, b], [b, a]]) {
          const d = dist(q), v = []
          for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const k = y * W + x; if (p[k] && !(p[k - 1] && p[k + 1] && p[k - W] && p[k + W])) v.push(d[k]) }
          v.sort((m, n) => n - m); const n = Math.max(1, v.length / 200 | 0)
          worst = Math.max(worst, v.slice(0, n).reduce((m, x) => m + x, 0) / n)
        }
        return worst / 391 * 100
      }
      const own = eyes.map((_, i) => draw(i, i)), memo = {}
      const gap = (i, j) => memo[i + '>' + j] ??= reach(draw(i, j).m, own[j].m)
      const out = {}
      for (const mode of ['normal', 'high']) {
        const q = maps[mode], step = q.slice(1).map((j, k) => gap(q[k], j))
        const back = []
        for (let k = 0; k + 2 < q.length; k++) if (Math.min(step[k], step[k + 1]) > 2 && gap(q[k], q[k + 2]) < .5 * Math.min(step[k], step[k + 1])) back.push(q.slice(k, k + 3))
        let run = 1, hold = 1, holdAt = null
        step.forEach((v, k) => { run = v < .35 ? run + 1 : 1; if (run > hold) { hold = run; holdAt = q.slice(k + 2 - run, k + 2) } })
        const color = q.slice(1).map((j, k) => Math.max(...own[j].color.map((v, n) => Math.abs(v - own[q[k]].color[n]))))
        out[mode] = { step: step.map((v, k) => [q[k], q[k + 1], +v.toFixed(1)]), back, hold, holdAt, color: color.map((v, k) => [q[k], q[k + 1], +v.toFixed(1)]) }
      }
      return out
    }, { src: 'data:image/webp;base64,' + readFileSync(path.join(root, 'pages/pet/static', file + '.webp')).toString('base64'), clip, eyes: eyes[set], maps, ground })
    result.push([name, r])
  }
  await page.close()
})
after(async () => { await browser?.close() })
const each = fn => result.flatMap(([name, r]) => ['normal', 'high'].flatMap(mode => { const bad = fn(r[mode]); return bad ? [name + (mode === 'high' ? ' 大跳' : ' 普通跳') + '：' + JSON.stringify(bad)] : [] }))

test('跳跃每换一格，手脚尾巴不突然挪一大截', () => {
  assert.deepEqual(each(r => { const bad = r.step.filter(v => v[2] > LIMIT.move); return bad.length && bad }), [])
})
test('跳跃中姿势不往回退一格再往前（来回抖）', () => {
  assert.deepEqual(each(r => r.back.length && r.back), [])
})
test('跳跃中同一个姿势不连着停好几格', () => {
  assert.deepEqual(each(r => r.hold > LIMIT.hold && r.holdAt), [])
})
test('跳跃中颜色不一格深一格浅', () => {
  assert.deepEqual(each(r => { const bad = r.color.filter(v => v[2] > LIMIT.color); return bad.length && bad }), [])
})
