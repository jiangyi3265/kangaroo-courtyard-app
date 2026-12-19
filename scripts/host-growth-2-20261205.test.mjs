// 2026-12-05 主人：换工主理人成长体系·第二批（小程序这边）。node --test，不需要构建、不发请求。
// 守住这几件事：
//   ① 门店维护：换工主理人看名下每家店的状态（活跃 / 预警 / 失联 / 沉默 / 新签）、多少天没招募、分润怎么发；城市负责人看全城、多「待签」「摘牌」两格、能按主理人筛
//   ② 新店入驻跟进：认领后可直接审核，拉群、客服接管另行记录；城市负责人能改派；消息点进来展开那一张
//   ③ 工作台：换工主理人和看日报的城市负责人有两个新入口和角标；城市工作台只给全部权限的城市负责人
//   · 新接口写在 staff 分包的 host-api.js，不进 common/（主包只剩十来 KB）
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(path.join(APP, 'package.json'))
const compiler = require('@vue/compiler-sfc'), vue = require('vue')
const src = (rel) => fs.readFileSync(path.join(APP, rel), 'utf8').replace(/\r\n/g, '\n')
const plain = (v) => JSON.parse(JSON.stringify(v))

function runSetup(rel, stubs) {
  const d = compiler.parse(src(rel), { filename: rel }).descriptor
  const source = d.scriptSetup.content
  const ast = compiler.babelParse(source, { sourceType: 'module' })
  const body = ast.program.body.filter(n => n.type !== 'ImportDeclaration').map(n => source.slice(n.start, n.end)).join('\n')
  const sandbox = { console, setTimeout, clearTimeout, String, Number, Array, JSON }
  for (const n of ast.program.body.filter(n => n.type === 'ImportDeclaration')) for (const s of n.specifiers) sandbox[s.local.name] = () => new Promise(() => {})
  Object.assign(sandbox, { ref: vue.ref, computed: vue.computed, watch: vue.watch, reactive: vue.reactive, onLoad() {}, onShow() {}, onPullDownRefresh() {} }, stubs)
  vm.createContext(sandbox)
  const scope = vue.effectScope()
  scope.run(() => vm.runInContext(body, sandbox, { filename: rel + ':script-setup' }))
  return { run: code => vm.runInContext(code, sandbox), stop: () => scope.stop(), template: d.template.content, sandbox }
}

function runModule(rel, stubs) {
  const source = src(rel)
  const ast = compiler.babelParse(source, { sourceType: 'module' })
  const names = [], parts = []
  for (const n of ast.program.body) {
    if (n.type === 'ImportDeclaration') continue
    if (n.type === 'ExportNamedDeclaration' && n.declaration) {
      const decl = n.declaration
      if (decl.id) names.push(decl.id.name)
      else for (const v of decl.declarations || []) names.push(v.id.name)
      parts.push(source.slice(decl.start, decl.end))
    } else parts.push(source.slice(n.start, n.end))
  }
  const sandbox = { console, ...stubs }
  vm.createContext(sandbox)
  vm.runInContext(parts.join('\n') + `\n;this.__x = { ${names.join(', ')} }`, sandbox, { filename: rel })
  return sandbox.__x
}

const calls = []
const API = runModule('pages/staff/host-api.js', {
  get: async (url, q) => { calls.push(['GET', url, plain(q || {})]); return { code: 200, data: { url } } },
  post: async (url, b) => { calls.push(['POST', url, plain(b || {})]); return { code: 200, data: null } }
})
const helpers = () => ({ CARE_STATES: API.CARE_STATES, careChip: API.careChip, payoutText: API.payoutText, idleText: API.idleText,
  ONBOARD_STEPS: API.ONBOARD_STEPS, onboardStepIndex: API.onboardStepIndex, LOCAL_PRICE_MAX: API.LOCAL_PRICE_MAX })

test('接口路径和参数按方案：门店维护带主理人筛选（0 = 没设负责人），入驻跟进的认领 / 拉群 / 低价', async () => {
  calls.length = 0
  await API.apiStoreCare(); await API.apiStoreCare(0); await API.apiStoreCare(12)
  await API.apiStoreOnboard('open'); await API.apiOnboardClaim(5); await API.apiOnboardClaim(5, 9)
  await API.apiOnboardGroup(5, true); await API.apiOnboardGroup(5, 0); await API.apiOnboardPrice(5, '128 元/晚')
  assert.deepEqual(calls, [
    ['GET', '/app/staff/store-care', {}], ['GET', '/app/staff/store-care', { hostUserId: 0 }], ['GET', '/app/staff/store-care', { hostUserId: 12 }],
    ['GET', '/app/staff/store-onboard', { status: 'open' }], ['POST', '/app/staff/store-onboard/5/claim', {}], ['POST', '/app/staff/store-onboard/5/claim', { userId: 9 }],
    ['POST', '/app/staff/store-onboard/5/group', { joined: true }], ['POST', '/app/staff/store-onboard/5/group', { joined: false }],
    ['POST', '/app/staff/store-onboard/5/price', { localPrice: '128 元/晚' }]
  ])
})

test('维护状态文字：分润按状态、多少天没招募、新签和摘牌各有说法', () => {
  assert.deepEqual(plain(API.careChip('lost')), { text: '失联', tone: 'alert' })
  assert.deepEqual(plain(API.careChip('weird', '别的')), { text: '别的', tone: 'none' })
  assert.equal(API.payoutText({ state: 'warning' }), '发半')
  assert.equal(API.payoutText({ state: 'silent' }), '转走')
  assert.equal(API.payoutText({ state: 'lost', payoutLabel: '暂停' }), '暂停')
  assert.equal(API.payoutText({ state: 'delisted' }), '', '摘牌不显示分润')
  assert.equal(API.idleText({ state: 'active', idleDays: 0 }), '今天有招募')
  assert.equal(API.idleText({ state: 'lost', idleDays: 63, lastRecruitTime: '2026-10-03 12:00:00' }), '63 天没招募 · 从 2026-10-03 起算')
  assert.match(API.idleText({ state: 'signed', idleDays: 3, lastRecruitTime: '2026-12-02 00:00:00' }), /新签约，2026-12-02 签约以来还没招募/)
  assert.equal(API.idleText({ state: 'delisted', idleDays: 200 }), '已摘牌')
})

test('入驻进度：按服务端 step 走；暂不合作不画进度；没给 step 时按记录推', () => {
  const at = (r) => API.onboardStepIndex(r)
  assert.equal(at({ step: 'claim' }), 0); assert.equal(at({ step: 'takeover' }), 2); assert.equal(at({ step: 'done' }), 4)
  assert.equal(at({ step: 'rejected' }), -1); assert.equal(at({ applyStatus: 'rejected', step: 'claim' }), -1)
  assert.equal(at({ claimUserId: 3 }), 1); assert.equal(at({ claimUserId: 3, groupTime: 'x' }), 2)
  assert.equal(at({ claimUserId: 3, groupTime: 'x', takeoverTime: 'y' }), 3); assert.equal(at({ applyStatus: 'settled', storeId: 8 }), 4)
})

test('① 门店维护（城市鼠）：只跟进预警、失联、沉默三类门店；点格子筛列表，再点取消', async () => {
  const resp = { role: 'manager', summary: { signed: 1, active: 2, warning: 1, lost: 1, silent: 0 }, hosts: [], rules: { warnDays: 30, lostDays: 60, silentDays: 90 },
    rows: [{ storeId: 1, state: 'lost', idleDays: 63 }, { storeId: 2, state: 'active', idleDays: 2 }, { storeId: 3, state: 'warning', idleDays: 40 }], computedTime: '2026-12-05 08:30:00' }
  const asked = []
  const h = runSetup('pages/staff/store-care.vue', { ...helpers(), apiStoreCare: async (u) => { asked.push(u); return resp }, errText: (e, d) => d })
  await h.run('load()')
  assert.deepEqual(asked, [null], '主理人不带筛选')
  assert.equal(h.run('isCity.value'), false)
  assert.deepEqual(plain(h.run('tiles.value.map(t => t.key + t.count)')), ['warning1', 'lost1', 'silent0'])
  assert.deepEqual(plain(h.run('shown.value.map(r => r.storeId)')), [1, 3])
  assert.match(h.run('ruleLines.value.join("")'), /满 30 天没有招募算预警，满 60 天算失联，满 90 天算沉默/)
  assert.match(h.template, /分润为预览，实际发放以总部确认的账单为准/)
  h.run("rulesByCity.value = {大理:rules.value, 丽江:{warnDays:7,lostDays:21,silentDays:45}}")
  assert.deepEqual(plain(h.run('ruleLines.value')), ['大理 · 满 30 天没有招募算预警，满 60 天算失联，满 90 天算沉默。', '丽江 · 满 7 天没有招募算预警，满 21 天算失联，满 45 天算沉默。'])
  assert.match(h.template, /分润预览：\{\{ payoutOf\(r\) \}\}/)
  h.run("pickTile(tiles.value.find(t => t.key === 'lost'))")
  assert.deepEqual(plain(h.run('shown.value.map(r => r.storeId)')), [1])
  h.run("pickTile(tiles.value.find(t => t.key === 'lost'))")
  assert.equal(h.run('shown.value.length'), 2, '再点一次回到全部待联系门店')
  assert.match(h.template, /v-if="isCity && hosts\.length"/, '主理人筛选只给城市负责人')
  h.stop()
})

test('① 门店维护（城市负责人）：7 格含待签、摘牌；按主理人筛带 hostUserId（没设负责人 = 0）；点「待签」去入驻跟进', async () => {
  const asked = [], nav = []
  const resp = { role: 'city_lead', summary: { pending: 2, active: 4, delisted: 1 }, hosts: [{ userId: 7, name: '阿明' }], rules: {}, rows: [] }
  const h = runSetup('pages/staff/store-care.vue', { ...helpers(), apiStoreCare: async (u) => { asked.push(u); return resp }, errText: (e, d) => d,
    uni: { navigateTo: (o) => nav.push(o.url), stopPullDownRefresh() {} } })
  await h.run('load()')
  assert.deepEqual(plain(h.run('tiles.value.map(t => t.key)')), ['pending', 'signed', 'active', 'warning', 'lost', 'silent', 'delisted'])
  assert.deepEqual(plain(h.run('hostOptions.value.map(o => o.name)')), ['全部', '没设负责人', '阿明'])
  await h.run('pickHost({ detail: { value: 1 } })')
  await h.run('pickHost({ detail: { value: 2 } })')
  assert.deepEqual(asked, [null, 0, 7])
  h.run("pickTile(tiles.value[0])")
  assert.deepEqual(nav, ['/pages/staff/store-onboard'])
  assert.equal(h.run('filter.value'), '', '待签不是列表筛选')
  h.stop()
})

test('① 门店维护：慢的旧请求不覆盖新结果；读失败给重试', async () => {
  let release
  const slow = new Promise(r => { release = r })
  let n = 0
  const h = runSetup('pages/staff/store-care.vue', { ...helpers(), errText: (e, d) => d,
    apiStoreCare: async () => (++n === 1 ? slow : { role: 'manager', rows: [{ storeId: 9, state: 'active' }], summary: {} }) })
  const first = h.run('load()'); await h.run('load()')
  release({ role: 'manager', rows: [{ storeId: 1, state: 'lost' }], summary: {} }); await first
  assert.deepEqual(plain(h.run('rows.value.map(r => r.storeId)')), [9])
  const h2 = runSetup('pages/staff/store-care.vue', { ...helpers(), errText: (e, d) => d, apiStoreCare: async () => { throw new Error('x') } })
  await h2.run('load()')
  assert.equal(h2.run('error.value'), '读取失败，请重试')
  assert.match(h2.template, /<button @click="load">重新加载<\/button>/)
  h.stop(); h2.stop()
})

const ROWS = () => ([
  { applyId: 1, storeName: '海边小院', step: 'claim', claimUserId: null, canClaim: true, phone: '138****1234' },
  { applyId: 2, storeName: '山里民宿', step: 'group', claimUserId: 5, mine: true, phone: '13800001111' },
  { applyId: 3, storeName: '老街咖啡', step: 'takeover', claimUserId: 6, mine: false, claimName: '阿明', groupTime: '2026-12-05 10:00:00', phone: '139****2222' },
  { applyId: 4, storeName: '暂不合作店', step: 'rejected', applyStatus: 'rejected' }
])

test('② 入驻跟进（换工主理人）：没认领的只看尾号、不能拨打；认领先确认再提交再刷新；别人跟进的不能改', async () => {
  const sent = [], toasts = []
  const h = runSetup('pages/staff/store-onboard.vue', { ...helpers(), errText: (e, d) => (e && e.message) || d, toast: m => toasts.push(m),
    confirm: async () => true, prompt: async () => null,
    apiStoreOnboard: async () => ({ role: 'manager', rows: ROWS(), managers: [], todoCount: 2 }),
    apiOnboardClaim: async (id, u) => { sent.push(['claim', id, u]) }, apiOnboardGroup: async (id, j) => { sent.push(['group', id, j]) } })
  await h.run('load()')
  assert.equal(h.run('isCity.value'), false)
  assert.equal(h.run('todoCount.value'), 2)
  const r = (i) => `rows.value[${i}]`
  assert.equal(h.run(`fullPhone(${r(0)})`), false, '尾号不能拨')
  assert.equal(h.run(`fullPhone(${r(1)})`), true)
  assert.equal(h.run(`canPrice(${r(0)})`), false); assert.equal(h.run(`canGroup(${r(0)})`), false, '没认领的先「我来跟进」')
  assert.equal(h.run(`canPrice(${r(1)})`), true); assert.equal(h.run(`canGroup(${r(1)})`), true)
  assert.equal(h.run(`canPrice(${r(2)}) || canGroup(${r(2)}) || canUngroup(${r(2)})`), false, '别人跟进的不能拉群、改低价')
  assert.equal(h.run(`canPrice(${r(3)}) || canGroup(${r(3)}) || canReassign(${r(3)})`), false, '暂不合作的什么都不能做')
  assert.equal(h.run(`leadHint(${r(0)})`), false, '主理人不显示城市负责人的提示')
  assert.equal(h.run(`whoText(${r(2)})`), '跟进人：阿明'); assert.equal(h.run(`whoText(${r(1)})`), '跟进人：我')
  await h.run(`claim(${r(0)})`)
  await h.run(`setGroup(${r(1)}, true)`)
  assert.deepEqual(sent, [['claim', 1, undefined], ['group', 2, true]])
  assert.deepEqual(toasts, ['已认领', '已记录拉群'])
  h.stop()
})

test('② 入驻跟进：已有人跟进（409）说原因并按最新刷新；取消确认不提交', async () => {
  let loads = 0, sent = 0, ok = false
  const toasts = []
  const h = runSetup('pages/staff/store-onboard.vue', { ...helpers(), errText: (e, d) => (e && e.message) || d, toast: m => toasts.push(m), prompt: async () => null,
    confirm: async () => ok, apiStoreOnboard: async () => { loads++; return { role: 'manager', rows: ROWS(), managers: [], todoCount: 1 } },
    apiOnboardClaim: async () => { sent++; throw new Error('已有人跟进') } })
  await h.run('load()')
  await h.run('claim(rows.value[0])')
  assert.equal(sent, 0, '取消确认不提交')
  ok = true
  await h.run('claim(rows.value[0])')
  assert.equal(sent, 1); assert.deepEqual(toasts, ['已有人跟进']); assert.equal(loads, 2, '失败后也按服务端最新刷新')
  h.stop()
})

test('② 当地低价：超过 200 字带原文再问一次，不悄悄截掉；没改不提交', async () => {
  const answers = ['价'.repeat(201), '淡季标间 128 元/晚']
  const titles = [], sent = []
  const h = runSetup('pages/staff/store-onboard.vue', { ...helpers(), errText: (e, d) => d, toast() {}, confirm: async () => true,
    prompt: async (t, o) => { titles.push([t, o.value.length]); return answers.shift() ?? null },
    apiStoreOnboard: async () => ({ role: 'manager', rows: ROWS(), managers: [] }), apiOnboardPrice: async (id, v) => { sent.push([id, v]) } })
  await h.run('load()')
  await h.run('editPrice(rows.value[1])')
  assert.deepEqual(titles, [['当地低价', 0], ['最多 200 字（现在 201 字）', 201]])
  assert.deepEqual(sent, [[2, '淡季标间 128 元/晚']])
  answers.push('')
  await h.run('editPrice(rows.value[0])')
  assert.equal(sent.length, 1, '原来就是空、还填空：不提交')
  h.stop()
})

test('② 城市负责人：只列本城候选（多于 6 人用整屏名单）；没认领的不能自己跟进、提示先改派；按每条申请判断能不能管', async () => {
  const tabs = [], sent = [], picked = []
  const managers = Array.from({ length: 8 }, (_, i) => ({ userId: 10 + i, name: '主理人' + i, city: '厦门' })).concat([{ userId: 99, name: '外城', city: '大理' }])
  const rows = () => ROWS().map(r => ({ ...r, city: '厦门', lead: true, canClaim: false })).concat([{ applyId: 5, step: 'group', city: '大理', claimUserId: 8, lead: false, mine: false }])
  const h = runSetup('pages/staff/store-onboard.vue', { ...helpers(), errText: (e, d) => d, toast() {}, confirm: async () => true, prompt: async () => null,
    apiStoreOnboard: async (t) => { tabs.push(t); return { role: 'city_lead', rows: rows(), managers } },
    apiOnboardClaim: async (id, u) => { sent.push([id, u]) },
    pickPaged: async (labels, title) => { picked.push([labels.length, title, labels[0]]); return 1 },
    uni: { stopPullDownRefresh() {} } })
  await h.run('load()')
  assert.equal(h.run('isCity.value'), true)
  const r = (i) => `rows.value[${i}]`
  assert.equal(h.run(`canReassign(${r(0)})`), true)
  assert.equal(h.run(`leadHint(${r(0)})`), true, '没认领的：提示先改派（服务端 canClaim=false）')
  assert.equal(h.run(`canGroup(${r(0)})`), false, '城市负责人不能直接标拉群（会把自己记成跟进人）')
  assert.equal(h.run(`canPrice(${r(0)})`), true, '城市负责人可以先记当地低价')
  assert.equal(h.run(`canPrice(${r(2)}) && canUngroup(${r(2)}) && !canGroup(${r(2)})`), true, '帮别人跟进的店填价、撤销误点的拉群')
  assert.equal(h.run(`canReassign(${r(4)}) || canPrice(${r(4)}) || canGroup(${r(4)})`), false, '不是自己当城市负责人的城市：不能管')
  await h.run(`reassign(${r(2)})`)
  assert.deepEqual(picked, [[8, '改派给', '主理人0']], '只列申请所在城市的 8 人，全给（整屏名单）')
  assert.deepEqual(sent, [[3, 11]])
  assert.match(h.template, /v-if="stepIndex\(r\) === 0 && r\.canClaim && !r\.selfApplied"/)
  assert.match(h.template, /v-else-if="canGroup\(r\)"/)
  assert.match(h.template, /v-if="leadHint\(r\)"[^\n]*改派/)
  h.stop()
})

test('② 已办完的（含上线前已入驻的老申请）：只能补当地低价，不能认领、改派、拉群', async () => {
  const h = runSetup('pages/staff/store-onboard.vue', { ...helpers(), errText: (e, d) => d, toast() {}, confirm: async () => true, prompt: async () => null,
    apiStoreOnboard: async () => ({ role: 'city_lead', rows: [{ applyId: 7, step: 'done', city: '厦门', lead: true, canClaim: false, groupTime: 'x', takeoverTime: 'y' }], managers: [{ userId: 1, city: '厦门' }] }) })
  await h.run('load()')
  const r = 'rows.value[0]'
  assert.equal(h.run(`canPrice(${r})`), true)
  assert.equal(h.run(`canReassign(${r}) || canGroup(${r}) || canUngroup(${r}) || leadHint(${r})`), false)
  assert.equal(h.run(`whoText(${r})`), '已入驻，没有记跟进人')
  // 老申请的拉群、接管时间是迁移补的：不当真实时间显示
  assert.match(h.template, /<view v-if="r\.history"[^\n]*没有记录拉群和接管时间/)
  assert.match(h.template, /<template v-else>\s*<view v-if="r\.groupTime"/)
  h.stop()
})

test('② 新城市只有城市负责人、还没有换工主理人：提示联系总部开通，不让点不存在的「改派」', async () => {
  const h = runSetup('pages/staff/store-onboard.vue', { ...helpers(), errText: (e, d) => d, toast() {}, confirm: async () => true, prompt: async () => null,
    apiStoreOnboard: async () => ({ role: 'city_lead', rows: [{ applyId: 8, step: 'claim', city: '大理', lead: true, canClaim: false }], managers: [{ userId: 1, city: '厦门' }] }) })
  await h.run('load()')
  const r = 'rows.value[0]'
  assert.equal(h.run(`canReassign(${r})`), false)
  assert.equal(h.run(`leadHint(${r})`), true)
  assert.equal(h.run(`candidates(${r}).length`), 0)
  assert.match(h.template, /candidates\(r\)\.length \? '[^']*改派[^']*' : '[^']*联系总部开通主理人授权'/)
  h.stop()
})

test('② 消息点进来：待跟进没有就去「全部」找一次并滚过去；之后切回「待跟进」不再被拉走；都找不到说一声', async () => {
  const tabs = [], scrolls = [], toasts = []
  let onLoadCb
  const mk = (extra) => runSetup('pages/staff/store-onboard.vue', { ...helpers(), errText: (e, d) => d, toast: m => toasts.push(m), confirm: async () => true, prompt: async () => null,
    onLoad: (fn) => { onLoadCb = fn }, nextTick: (f) => f(),
    apiStoreOnboard: async (t) => { tabs.push(t); return { role: 'manager', rows: t === 'all' ? ROWS().concat([{ applyId: 9, step: 'done' }]) : ROWS(), managers: [] } },
    uni: { pageScrollTo: (o) => scrolls.push(o.selector), stopPullDownRefresh() {} }, ...extra })
  const h = mk()
  onLoadCb({ id: '9' })
  await h.run('load()')
  assert.deepEqual(tabs, ['open', 'all']); assert.equal(h.run('open[9]'), true)
  await new Promise(r => setTimeout(r, 100))
  assert.deepEqual(scrolls, ['#so-9'])
  await h.run("switchTab('open')")
  assert.deepEqual(tabs, ['open', 'all', 'open'], '切回待跟进就停在待跟进')
  h.stop()
  tabs.length = 0
  const h2 = mk()
  onLoadCb({ id: '404' })
  await h2.run('load()')
  assert.deepEqual(tabs, ['open', 'all'])
  assert.match(toasts[0], /看不到了/)
  h2.stop()
})

test('已开店但未登记客服接管，继续跟进、提示已开通，不允许重复审核', async () => {
  const h = runSetup('pages/staff/store-onboard.vue', {
    ...helpers(), apiStoreOnboard: async () => ({ rows: [
      { applyId: 21, applyStatus: 'settled', groupTime: '20:08', step: 'takeover', mine: true, canReview: true },
      { applyId: 19, applyStatus: 'new', groupTime: '20:01', step: 'takeover', mine: true, canReview: true }
    ] })
  })
  await h.run('load()')
  assert.match(h.run('followUpHint(rows.value[0])'), /门店已开通.*客服接管尚未登记/)
  assert.equal(h.run('followUpHint(rows.value[1])'), '')
  assert.equal(h.run('canReview(rows.value[0])'), false)
  assert.equal(h.run("followUpHint({applyStatus:'settled', history:true})"), '')
  assert.equal(h.run("followUpHint({applyStatus:'settled', groupTime:'1', takeoverTime:'2'})"), '')
  await h.run("switchTab('review')")
  assert.deepEqual(plain(h.run('visibleRows.value.map(r => r.applyId)')), [19])
  h.stop()
})

test('入驻补充只在确认通过时提交实际改动与原因，原手机号和账号不作为编辑项上传', async () => {
  calls.length=0
  const row={applyId:42,storeName:'小院',city:'厦门',contactName:'测试',phone:'13800000001',mine:true,canReview:true,applyStatus:'new'}
  const h=runSetup('pages/staff/store-onboard.vue',{
    ...helpers(),toast(){},confirm:async()=>true,apiStoreOnboard:async()=>({rows:[row]}),
    apiOnboardReview:API.apiOnboardReview
  })
  await h.run('load()')
  h.run("toggleEdit(rows.value[0]);draft.value.address='东路1号'")
  await h.run('review(rows.value[0],true)')
  assert.deepEqual(calls,[])
  h.run("editReason.value='已核实'")
  await h.run('review(rows.value[0],true)')
  assert.equal(calls.length,1)
  assert.equal(calls[0][1],'/app/staff/store-onboard/42/review')
  assert.deepEqual(plain(calls[0][2].changes),{address:'东路1号'})
  assert.equal(calls[0][2].reason,'已核实')
  h.stop()
})

test('② 入驻审核入口只列可认领或本人可审的申请，认领后看资料，确认一次开店一次', async () => {
  calls.length = 0
  let route, approve = false
  const row = { applyId: 8, city: '北京', storeName: '测试旅店', applyStatus: 'new', step: 'claim', canClaim: true }
  const h = runSetup('pages/staff/store-onboard.vue', {
    ...helpers(), onLoad(fn) { route = fn }, toast() {}, confirm: async () => approve,
    apiStoreOnboard: async status => {
      assert.equal(status, 'open')
      return { rows: [{ ...row }, { ...row, applyId: 9, mine: false, canClaim: false },
        { ...row, applyId: 10, selfApplied: true }, { ...row, applyId: 11, applyStatus: 'settled' }] }
    },
    apiOnboardClaim: async id => {
      assert.equal(id, 8)
      Object.assign(row, { canClaim: false, mine: true, canReview: true, claimUserId: 15, step: 'group' })
    },
    apiOnboardReview: async (...args) => { await API.apiOnboardReview(...args); row.applyStatus = 'settled' }
  })
  route({ review: '1' })
  await h.run('load()')
  assert.equal(h.run('tab.value'), 'review')
  assert.deepEqual(plain(h.run('visibleRows.value.map(r => r.applyId)')), [8])
  await h.run('review(rows.value[0],true)')
  approve = true
  await h.run('claim(rows.value[0])')
  assert.equal(h.run('open[8] && canReview(rows.value[0])'), true)
  approve = false
  await h.run('review(rows.value[0],true)')
  assert.deepEqual(calls, [])
  approve = true
  await h.run('Promise.all([review(rows.value[0],true),review(rows.value[0],true)])')
  assert.deepEqual(calls, [['POST','/app/staff/store-onboard/8/review',{ decision:'approve', reason:'' }]])
  assert.equal(h.run('visibleRows.value.length'), 0)
  assert.match(h.template, /通过并开店/)
  assert.match(h.template, /不通过/)
  h.stop()
})

test('② 未通过必须填写原因，审核过程中重新加载或改派后不能继续提交', async () => {
  calls.length = 0
  let note, refresh, fail
  const toastLog = []
  const h = runSetup('pages/staff/store-onboard.vue', {
    ...helpers(), toast: m => toastLog.push(m), prompt: async () => note, errText: e => e.message,
    confirm: async () => { if (refresh) await h.run('load()'); return true },
    apiStoreOnboard: async () => {
      if (fail) throw Error('读取失败')
      return { rows: [{ applyId: 9, applyStatus: 'contacted', mine: !refresh, canReview: !refresh }] }
    },
    apiOnboardReview: API.apiOnboardReview
  })
  await h.run('load()')
  for (note of [null, '  ', '字'.repeat(201)]) await h.run('review(rows.value[0],false)')
  assert.equal(toastLog.length, 2)
  note = '  缺少门店介绍  '
  refresh = true
  await h.run('review(rows.value[0],false)')
  await h.run('review(rows.value[0],true)')
  assert.deepEqual(calls, [])
  refresh = false
  await h.run('load()')
  await h.run('review(rows.value[0],false)')
  assert.deepEqual(calls, [['POST','/app/staff/store-onboard/9/review',{ decision:'reject', reason:'缺少门店介绍' }]])
  fail = true
  await h.run('load()')
  assert.equal(h.run('visibleRows.value.length'), 0)
  h.stop()
})

test('③ 维护门店和入驻跟进在城市鼠业务页展示，大区工作台只给全部权限，页面登记在 staff 分包', () => {
  const business = src('pages/staff/business.vue'), city = src('pages/staff/components/k-city-work.vue')
  assert.match(business, /<view v-if="isMouse"[^\n]*store-onboard\?review=1[\s\S]*?门店入驻审核/)
  assert.match(business, /<template v-if="isMouse">\s*<view v-for="group in mouseGroups"/)
  assert.match(business, /name: '维护门店'[^\n]*careCount.value[^\n]*\/pages\/staff\/store-care'/)
  assert.match(business, /name: '入驻跟进'[^\n]*onboardCount.value[^\n]*\/pages\/staff\/store-onboard'/)
  assert.match(business, /onShow\(\(\) => loadScreen\(s.value\)\)/)
  assert.match(city, /<template v-if="cityLeadFull">\s*<view[^\n]*store-care[^\n]*careAlert[^\n]*\n[^\n]*store-onboard[^\n]*onboardTodo/)
  assert.match(city, /cityLeadFull\.value \? apiStoreCare\(\)/)
  const pages = JSON.parse(src('pages.json').replace(/\/\/.*$/mg, ''))
  const staff = (pages.subPackages || pages.subpackages).find(p => p.root === 'pages/staff')
  for (const p of ['store-care', 'store-onboard']) assert.ok(staff.pages.some(x => x.path === p), p)
  // 主包不加东西：新接口只在 staff 分包
  for (const f of ['common/api.js', 'common/request.js', 'common/experience.js']) assert.doesNotMatch(src(f), /store-care|store-onboard/, f)
})

test('③ 新城市还没门店 / 当前切在别的身份：换工主理人、城市负责人也能进这两页（点入驻提醒不被送回工作台）；筹备工作台有入口', () => {
  const main = src('main.js'), pend = src('pages/staff/components/k-staff-pending.vue')
  assert.match(main, /const hostPage = \['pages\/staff\/store-care', 'pages\/staff\/store-onboard'\]\.includes\(route\) && [^\n]*\['manager', 'city_lead'\]\.includes\(g\.roleCode\)/)
  assert.match(main, /const managerTask = \([^\n]*\) \|\| hostPage\n/)
  assert.ok(main.indexOf('const managerTask') < main.indexOf('pendingStaffRoute(route, grant)'), '放在「门店开通后才能用」的拦截前面')
  assert.match(pend, /v-if="hostRole"[^\n]*go\('\/pages\/staff\/store-onboard'\)/)
  assert.match(pend, /const hostRole = computed\(\(\) => \['manager', 'city_lead'\]\.includes\(grant\.value\?\.roleCode\)\)/)
  assert.match(pend, /\nonShow\(\(\) => \{ if \(hostRole\.value\) apiStoreOnboard\('open'\)/, '每次回到工作台都重取角标（不是只在挂载时取一次）')
})

test('③ 城市鼠业务页角标含预警、失联、沉默，跟进取 todoCount。读取失败和无待办分开显示', async (t) => {
  let fail = false, zero = false, reads = 0
  const grant = vue.ref({ roleCode: 'manager', storeId: 7 })
  const h = runSetup('pages/staff/business.vue', {
    R:{}, currentStaffStore: grant, currentStaffStoreId: () => 7, pendingStaffScope: () => false,
    useScreen: () => vue.ref(1), experience: {account:{id:5}}, currentAlsoService:vue.ref(false),
    apiStaffHub: async () => ({data:{storeId:7,role:grant.value.roleCode}}), getSessionRevision: () => 1,
    apiHostSummary: async () => ({isHost:true, estimateFen:153050}),
    apiStoreCare: async () => { reads++; if(fail) throw new Error('404'); return { summary:zero?{}:{lost:2,silent:1,warning:5,active:8} } },
    apiStoreOnboard: async status => { if(status!=='open' || fail) throw new Error('404'); return { todoCount: zero?0:3 } }
  })
  t.after(h.stop)
  const reload = async () => { await h.run('loadHub()'); return plain(h.run('mouseGroups.value[0].entries.slice(2).map(t => t.count)')) }
  assert.deepEqual(await reload(), [8, 3])
  assert.equal(h.run('estimate.value'), '¥ 1530.50')
  fail = true
  assert.deepEqual(await reload(), [null, null])
  fail = false; zero = true
  assert.deepEqual(await reload(), [0, 0])
  grant.value = {roleCode:'keeper',storeId:7}
  assert.deepEqual(await reload(), [null, null])
  assert.equal(reads,3,'门店身份不会请求城市鼠的维护数')
})
