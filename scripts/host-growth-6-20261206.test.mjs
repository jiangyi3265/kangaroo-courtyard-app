// 2026-12-06 主人：换工主理人成长体系·第六批（小程序这边）——大区经理四项权限：飞检、终裁客诉、提开城方案、排区域活动。node --test，不构建、不发请求。
// 守住这几件事：
//   ① 新页 region / inspect / rule / rplan / cityplan 都在 pages/host 分包（员工分包只剩约 2.5KB，一律不动）；不跨分包 import
//   ② 接口路径和参数按 .dev/host-growth-20261204/方案-第六批.md；只写在 pages/host/api.js
//   ③ 飞检：每项都要选、至少 1 张照片、要选结论；有不合格不能选合格；需整改要写说明；登记扣分要选类型写理由；交整改要照片；复查要选结果
//   ④ 终裁：结论、责任、说明都要；店家责任才有「对店家」措施，主理人责任才能登记扣分
//   ⑤ 排区域活动：新建排期的参数；关联只给同城活动；婉拒、驳回要写原因
//   ⑥ 开城方案：正文至少 20 字、目标填整数、预算最多两位小数；改退回的那份带 planId
//   ⑦ 成长中心：大区经理有「大区工作台」；被飞检要整改、大区排给自己的活动单独露出来
//   ⑧ 用户投诉页：已裁定显示最终裁定；能申请复核裁定（用户看不到「大区经理」四个字）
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
const tick = () => new Promise(r => setTimeout(r, 0))

function runSetup(rel, stubs) {
  const d = compiler.parse(src(rel), { filename: rel }).descriptor
  const source = d.scriptSetup.content
  const ast = compiler.babelParse(source, { sourceType: 'module' })
  const body = ast.program.body.filter(n => n.type !== 'ImportDeclaration').map(n => source.slice(n.start, n.end)).join('\n')
  const sandbox = { console, setTimeout, clearTimeout, setInterval, clearInterval, String, Number, Array, JSON, Math, Object, Date, Promise }
  for (const n of ast.program.body.filter(n => n.type === 'ImportDeclaration')) for (const s of n.specifiers) sandbox[s.local.name] = () => new Promise(() => {})
  Object.assign(sandbox, { ref: vue.ref, computed: vue.computed, watch: vue.watch, getCurrentInstance: () => ({ uid: 1, proxy: {} }),
    onLoad() {}, onShow() {}, onHide() {}, onUnload() {}, onPullDownRefresh() {}, getCurrentPages: () => [{}, {}] }, stubs)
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

const UI = runModule('common/ui.js', { uni: {} })
const calls = []
const API = runModule('pages/host/api.js', {
  yuan: UI.yuan,
  get: async (url, q) => { calls.push(['GET', url, plain(q || {})]); return { code: 200, data: { url } } },
  post: async (url, b) => { calls.push(['POST', url, plain(b || {})]); return { code: 200, data: null } }
})
const helpers = () => {
  const h = {}
  for (const k of Object.keys(API)) if (!k.startsWith('api')) h[k] = API[k]
  return h
}
const uniStub = (log) => ({
  showToast: (o) => log.push(['toast', o.title]),
  showModal: (o) => { log.push(['modal', o.title, o.content]); if (o.success) o.success({ confirm: true }) },
  navigateTo: (o) => log.push(['nav', o.url]),
  previewImage: () => {},
  stopPullDownRefresh: () => {}
})
const NEW = ['region', 'inspect', 'rule', 'rplan', 'cityplan']
const toastOf = (log) => (log.filter(x => x[0] === 'toast').at(-1) || [])[1]

test('① 五个新页在 pages/host 分包，员工分包不加页、不跨分包 import', () => {
  const pages = JSON.parse(src('pages.json'))
  const pack = pages.subPackages.find(p => p.root === 'pages/host')
  const names = pack.pages.map(p => p.path)
  assert.deepEqual(names.slice(-5), NEW)
  for (const n of NEW) {
    assert.equal(pack.pages.find(p => p.path === n).style.navigationStyle, 'custom')
    assert.ok(fs.existsSync(path.join(APP, 'pages/host', n + '.vue')), n)
    const s = src(`pages/host/${n}.vue`)
    assert.doesNotMatch(s, /from '\.\.\/staff\/|from '@\/pages\/staff\//)
    assert.doesNotMatch(s, /@click\.self/, '小程序不认 .self')
  }
  const staff = pages.subPackages.find(p => p.root === 'pages/staff')
  assert.ok(!staff.pages.some(p => /region|inspect|rule|rplan|cityplan/.test(p.path)))
})

test('② 新接口路径和参数按方案', async () => {
  calls.length = 0
  await API.apiRegion()
  await API.apiRegionStores({ city: '厦门', keyword: '', pageNum: 2 })
  await API.apiInspect('region', ''); await API.apiInspect('mine', 'fixing')
  await API.apiAddInspect({ storeId: 3 })
  await API.apiInspectFix(5, { note: 'a', photos: ['/p.jpg'] })
  await API.apiInspectRecheck(5, { pass: true, note: 'b' })
  await API.apiRegionComplaints('escalated', ''); await API.apiRule(8, { ruling: 'upheld' })
  await API.apiRegionActivities({ status: 'pending' }); await API.apiRegionActivities({ month: '2026-12' })
  await API.apiAuditActivity(9, false, '不行')
  await API.apiRplan('mine'); await API.apiAddRplan({ city: '厦门' })
  await API.apiRplanAct(4, 'accept'); await API.apiRplanAct(4, 'link', { activityId: 7 })
  await API.apiCityPlan(); await API.apiSaveCityPlan({ city: '泉州' }); await API.apiWithdrawCityPlan(2)
  const P = '/app/staff/host/'
  assert.deepEqual(calls, [
    ['GET', P + 'region', {}],
    ['GET', P + 'region/stores', { city: '厦门', pageNum: 2 }],
    ['GET', P + 'inspect', { scope: 'region' }], ['GET', P + 'inspect', { scope: 'mine', status: 'fixing' }],
    ['POST', P + 'inspect', { storeId: 3 }],
    ['POST', P + 'inspect/5/fix', { note: 'a', photos: ['/p.jpg'] }],
    ['POST', P + 'inspect/5/recheck', { pass: true, note: 'b' }],
    ['GET', P + 'region/complaints', { status: 'escalated' }], ['POST', P + 'region/complaints/8/rule', { ruling: 'upheld' }],
    ['GET', P + 'region/activities', { status: 'pending' }], ['GET', P + 'region/activities', { month: '2026-12' }],
    ['POST', P + 'region/activities/9/audit', { pass: false, reason: '不行' }],
    ['GET', P + 'rplan', { scope: 'mine' }], ['POST', P + 'rplan', { city: '厦门' }],
    ['POST', P + 'rplan/4/accept', {}], ['POST', P + 'rplan/4/link', { activityId: 7 }],
    ['GET', P + 'cityplan', {}], ['POST', P + 'cityplan', { city: '泉州' }], ['POST', P + 'cityplan/2/withdraw', {}]
  ])
})

test('② 小工具：状态文字、日期', () => {
  const h = helpers()
  assert.equal(h.inspectResultText({ result: 'serious' }), '严重问题')
  assert.equal(h.inspectStateText({ status: 'submitted' }), '已交整改，待复查')
  assert.equal(h.complaintStateText({ status: 'closed', ruling: 'partial' }), '已终裁')
  assert.equal(h.complaintStateText({ status: 'handling' }), '处理中')
  assert.equal(h.rulingText({ ruling: 'rejected' }), '投诉不成立')
  assert.equal(h.rplanStateText({ status: 'linked' }), '已发布活动')
  assert.equal(h.rplanTone({ status: 'open', expired: true }), 'bad')
  assert.equal(h.cityPlanStateText({ status: 'revise' }), '总部退回修改')
  assert.equal(h.addDays('2026-12-30', 7), '2027-01-06')
  assert.equal(h.addDays('2026-03-01', -1), '2026-02-28')
  assert.match(h.todayYmd(), /^\d{4}-\d{2}-\d{2}$/)
  assert.equal(h.mdTime('2026-12-08 14:30:00'), '12月8日 14:30')
  assert.equal(h.rmDenyText({ code: 403, message: '仅大区经理可用' }), '仅大区经理可用')
  assert.match(h.rmDenyText({ code: 403, message: 'Forbidden' }), /大区经理的工作台/)
  assert.equal(h.RM_KINDS.some(k => /redline/.test(k.kind)), false, '大区不能登记红线')
})

function inspectPage(stubs = {}) {
  const log = []
  const box = runSetup('pages/host/inspect.vue', {
    uni: uniStub(log), ensureSession: async () => {}, absUrl: (u) => u,
    confirm: async () => true, askYmd: async () => null, chooseImages: async () => [], uploadTo: async () => ({}),
    apiRegion: async () => ({ cities: ['厦门'] }), apiRegionStores: async () => ({ rows: [], total: 0 }),
    apiInspect: async () => ({ rows: [], fixDays: 7 }),
    apiAddInspect: async (b) => { log.push(['add', plain(b)]) },
    apiInspectFix: async (id, b) => { log.push(['fix', id, plain(b)]) },
    apiInspectRecheck: async (id, b) => { log.push(['recheck', id, plain(b)]) },
    ...helpers(), ...stubs
  })
  return { box, log }
}

test('③ 飞检表：逐项、照片、结论、说明、扣分都要对；提交的参数', async () => {
  const { box, log } = inspectPage()
  await box.run('load()')
  box.run("openForm({ storeId: 3, storeName: '海边小院', city: '厦门', hostName: '阿明', hostUserId: 1584 })")
  assert.equal(box.run('form.value.items.length'), 7)
  await box.run('submitForm()'); assert.match(toastOf(log), /每一项/)
  box.run('form.value.items.forEach(it => setOk(it, true))'); box.run('setOk(form.value.items[2], false)')
  box.run("form.value.items[2].note = '每天干 8 小时'")
  await box.run('submitForm()'); assert.match(toastOf(log), /照片/)
  box.run("form.value.photos.push('/p/1.jpg')")
  await box.run('submitForm()'); assert.match(toastOf(log), /结论/)
  box.run("setResult('pass')"); assert.equal(box.run('form.value.result'), '', '有不合格不能选合格')
  assert.match(toastOf(log), /不能选合格/)
  box.run("setResult('fix')")
  await box.run('submitForm()'); assert.match(toastOf(log), /写清楚/)
  box.run("form.value.finding = '工时超了，要改回 4 小时'; form.value.vio = true")
  await box.run('submitForm()'); assert.match(toastOf(log), /扣分的类型/)
  box.run("form.value.vioKind = 'proxy_sign'")
  await box.run('submitForm()'); assert.match(toastOf(log), /扣分理由/)
  box.run("form.value.vioNote = '代签换工合同'")
  await box.run('submitForm()')
  const add = log.find(x => x[0] === 'add')[1]
  assert.equal(add.storeId, 3); assert.equal(add.result, 'fix'); assert.equal(add.vioKind, 'proxy_sign'); assert.equal(add.redline, false)
  assert.equal(add.items.length, 7)
  assert.deepEqual(add.items[2], { key: 'work', ok: false, note: '每天干 8 小时' })
  assert.deepEqual(add.items[0], { key: 'open', ok: true, note: '' })
  assert.deepEqual(add.photos, ['/p/1.jpg'])
  assert.equal(box.run('form.value'), null); assert.equal(box.run('tab.value'), 'list')
  box.stop()
})

test('③ 合格不带扣分；选回严重问题才能提报红线', async () => {
  const { box, log } = inspectPage()
  box.run("openForm({ storeId: 4, storeName: 'A', city: '厦门', hostUserId: 2 })")
  box.run('form.value.items.forEach(it => setOk(it, true))'); box.run("form.value.photos.push('/p.jpg')")
  box.run("setResult('serious'); form.value.redline = true; form.value.vio = true")
  box.run("setResult('pass')")
  assert.equal(box.run('form.value.redline'), false); assert.equal(box.run('form.value.vio'), false)
  await box.run('submitForm()')
  const add = log.find(x => x[0] === 'add')[1]
  assert.equal(add.result, 'pass'); assert.equal(add.vioKind, ''); assert.equal(add.redline, false)
  // 没负责人的店不显示「登记扣分」
  assert.match(box.template, /v-if="form\.hostUserId" class="hn-line"/)
  box.stop()
})

test('③ 交整改要说明和照片；复查要选结果，不合格可同时扣分', async () => {
  const { box, log } = inspectPage()
  const row = { inspId: 6, storeName: 'A', finding: 'x', hostName: '阿明', vio: null }
  box.run('openFix(' + JSON.stringify(row) + ')')
  await box.run('submitAct()'); assert.match(toastOf(log), /改了什么/)
  box.run("act.value.note = '换了新床垫'")
  await box.run('submitAct()'); assert.match(toastOf(log), /照片/)
  box.run("act.value.photos.push('/f.jpg')")
  await box.run('submitAct()')
  assert.deepEqual(log.find(x => x[0] === 'fix').slice(1), [6, { note: '换了新床垫', photos: ['/f.jpg'] }])
  box.run('openRecheck(' + JSON.stringify(row) + ')')
  box.run("act.value.note = '还是没改'")
  await box.run('submitAct()'); assert.match(toastOf(log), /通过还是不合格/)
  box.run("act.value.pass = false; act.value.vio = true; act.value.vioKind = 'blocked'; act.value.vioNote = '店家拉黑'")
  await box.run('submitAct()')
  assert.deepEqual(log.find(x => x[0] === 'recheck').slice(1), [6, { pass: false, note: '还是没改', vioKind: 'blocked', vioNote: '店家拉黑' }])
  // 通过时不带扣分
  box.run('openRecheck(' + JSON.stringify(row) + ')')
  box.run("act.value.pass = true; act.value.vio = true; act.value.vioKind = 'blocked'; act.value.vioNote = 'x'; act.value.note = '改好了'")
  await box.run('submitAct()')
  assert.deepEqual(log.filter(x => x[0] === 'recheck').at(-1).slice(1), [6, { pass: true, note: '改好了', vioKind: '', vioNote: '' }])
  box.stop()
})

test('④ 终裁：结论、责任、说明必填；措施只跟店家责任，扣分只跟主理人责任', async () => {
  const log = []
  const box = runSetup('pages/host/rule.vue', {
    uni: uniStub(log), ensureSession: async () => {}, absUrl: (u) => u, confirm: async () => true,
    apiRegion: async () => ({ cities: ['厦门', '泉州'], counts: { complaintEscalated: 1 } }),
    apiRegionComplaints: async () => ({ rows: [] }),
    apiRule: async (id, b) => { log.push(['rule', id, plain(b)]) },
    ...helpers()
  })
  const row = { complaintId: 12, storeName: 'A', category: '收费问题', content: '乱收费', hostName: '阿明' }
  box.run('openForm(' + JSON.stringify(row) + ')')
  await box.run('submit()'); assert.match(toastOf(log), /结论/)
  box.run("form.value.ruling = 'upheld'")
  await box.run('submit()'); assert.match(toastOf(log), /谁的责任/)
  box.run("setDuty('store'); form.value.measure = 'delist'")
  await box.run('submit()'); assert.match(toastOf(log), /终裁说明/)
  box.run("form.value.note = '店家多收了 50 元，已退'")
  await box.run('submit()')
  assert.deepEqual(log.find(x => x[0] === 'rule').slice(1), [12, { ruling: 'upheld', note: '店家多收了 50 元，已退', duty: 'store', measure: 'delist', vioKind: '', vioNote: '' }])
  box.run('openForm(' + JSON.stringify(row) + ')')
  box.run("form.value.ruling = 'partial'; setDuty('store'); form.value.measure = 'warn'; setDuty('host')")
  assert.equal(box.run('form.value.measure'), '', '换成主理人责任时清掉店家措施')
  box.run("form.value.vio = true; form.value.note = '主理人没按时回复'")
  await box.run('submit()'); assert.match(toastOf(log), /扣分的类型/)
  box.run("form.value.vioKind = 'late_report'; form.value.vioNote = '超时没回'")
  await box.run('submit()')
  assert.deepEqual(log.filter(x => x[0] === 'rule').at(-1).slice(1), [12, { ruling: 'partial', note: '主理人没按时回复', duty: 'host', measure: '', vioKind: 'late_report', vioNote: '超时没回' }])
  box.run('openForm(' + JSON.stringify(row) + ')')
  box.run("setDuty('host'); form.value.vio = true; setDuty('none')")
  assert.equal(box.run('form.value.vio'), false, '换成无责时清掉扣分')
  box.stop()
})

test('⑤ 排区域活动：新建排期参数；关联只给同城；婉拒、驳回要原因', async () => {
  const log = []
  let promptAnswer = ''
  let sheetPick = 0
  const box = runSetup('pages/host/rplan.vue', {
    uni: uniStub(log), ensureSession: async () => {}, absUrl: (u) => u,
    confirm: async () => true, prompt: async () => promptAnswer, sheet: async (labels) => { log.push(['sheet', plain(labels)]); return sheetPick }, askYmd: async () => '2026-12-20',
    apiRegion: async () => ({ cities: ['厦门', '泉州'], hosts: [{ userId: 7, name: '阿明', city: '厦门' }, { userId: 8, name: '小林', city: '泉州' }] }),
    apiRplan: async () => ({ rows: [], activities: [{ activityId: 31, title: '净滩', city: '厦门', startTime: '2026-12-20 09:00:00' }, { activityId: 32, title: '围炉', city: '泉州', startTime: '2026-12-21 19:00:00' }] }),
    apiAddRplan: async (b) => { log.push(['add', plain(b)]) },
    apiRplanAct: async (id, a, b) => { log.push(['act', id, a, plain(b || {})]) },
    apiRegionActivities: async () => ({ rows: [] }),
    apiAuditActivity: async (id, p, r) => { log.push(['audit', id, p, r]) },
    ...helpers()
  })
  await box.run('loadRegion()'); await box.run('load()')
  box.run('openForm()')
  await box.run('submitForm()'); assert.match(toastOf(log), /哪座城/)
  box.run("setCity('厦门')")
  sheetPick = 1; await box.run('pickHost()')
  assert.deepEqual(log.find(x => x[0] === 'sheet')[1], ['本城城市鼠谁都可以接', '阿明'])
  assert.equal(box.run('form.value.targetUserId'), 7)
  box.run("setCity('泉州')"); assert.equal(box.run('form.value.targetUserId'), null, '换城清掉人选')
  box.run("form.value.title = '  围炉夜话 '"); await box.run('submitForm()'); assert.match(toastOf(log), /哪天/)
  await box.run('pickDate()'); box.run("form.value.expectPeople = 'abc'")
  await box.run('submitForm()'); assert.match(toastOf(log), /数字/)
  box.run("form.value.expectPeople = '20'")
  await box.run('submitForm()')
  assert.deepEqual(log.find(x => x[0] === 'add')[1], { city: '泉州', title: '围炉夜话', intro: '', startDate: '2026-12-20', expectPeople: 20 })
  // 大区视图里点关联：可关联的活动只在「我的」那边读，跳过去
  await box.run("link({ rplanId: 5, city: '厦门', activity: null })")
  assert.deepEqual(log.at(-1), ['nav', '/pages/host/rplan?mine=1&id=5'])
  // 关联（我的）：只列同城的活动
  box.run('mine.value = true')
  sheetPick = 0
  await box.run("link({ rplanId: 5, city: '厦门', activity: null })")
  assert.deepEqual(log.filter(x => x[0] === 'sheet').at(-1)[1], ['净滩 · 12-20 09:00'])
  assert.deepEqual(log.filter(x => x[0] === 'act').at(-1), ['act', 5, 'link', { activityId: 31 }])
  promptAnswer = ''
  await box.run('decline({ rplanId: 5 })'); assert.match(toastOf(log), /原因/)
  promptAnswer = '那周下雨'
  await box.run('decline({ rplanId: 5 })')
  assert.deepEqual(log.filter(x => x[0] === 'act').at(-1), ['act', 5, 'decline', { note: '那周下雨' }])
  promptAnswer = ''
  await box.run('reject({ activityId: 9 })'); assert.match(toastOf(log), /驳回原因/)
  promptAnswer = '场地不安全'
  await box.run('reject({ activityId: 9 })')
  assert.deepEqual(log.find(x => x[0] === 'audit'), ['audit', 9, false, '场地不安全'])
  box.stop()
})

test('⑥ 开城方案：校验和参数；改退回的那份带 planId', async () => {
  const log = []
  const box = runSetup('pages/host/cityplan.vue', {
    uni: uniStub(log), ensureSession: async () => {}, absUrl: (u) => u,
    confirm: async () => true, prompt: async () => null, pickPaged: async () => -1, askYmd: async () => '2027-01-15', chooseImages: async () => [], uploadTo: async () => ({}),
    apiCityPlan: async () => ({ rows: [], cities: ['泉州', '漳州'] }),
    apiSaveCityPlan: async (b) => { log.push(['save', plain(b)]) },
    apiWithdrawCityPlan: async (id) => { log.push(['withdraw', id]) },
    ...helpers()
  })
  await box.run('load()')
  box.run('openForm(null)')
  await box.run('submit()'); assert.match(toastOf(log), /哪座城/)
  box.run("form.value.city = '泉州'"); await box.run('submit()'); assert.match(toastOf(log), /开城日期/)
  await box.run('pickDate()')
  box.run("form.value.targetStores = '3.5'"); await box.run('submit()'); assert.match(toastOf(log), /整数/)
  box.run("form.value.targetStores = '30'; form.value.budgetYuan = '12.345'"); await box.run('submit()'); assert.match(toastOf(log), /两位小数/)
  box.run("form.value.budgetYuan = '5000.5'; form.value.plan = '太短了'"); await box.run('submit()'); assert.match(toastOf(log), /20 字/)
  box.run("form.value.plan = '泉州离厦门一小时，民宿多，先跑西街和蟳埔两片，三个月签满三十家。'")
  await box.run('submit()')
  assert.deepEqual(log.find(x => x[0] === 'save')[1], { city: '泉州', openDate: '2027-01-15', targetStores: 30, targetActivities: 0, targetPeople: 0,
    firstStores: '', leadCandidate: '', team: '', budgetYuan: 5000.5, risk: '', plan: '泉州离厦门一小时，民宿多，先跑西街和蟳埔两片，三个月签满三十家。', images: [] })
  box.run("openForm({ planId: 4, city: '漳州', openDate: '2027-02-01', targetStores: 20, targetActivities: 5, targetPeople: 0, plan: '漳州古城先跑二十家，两个月后看数据再扩大范围。', images: ['/a.jpg'] })")
  assert.equal(box.run('form.value.targetPeople'), '', '0 显示成空')
  await box.run('submit()')
  const again = log.filter(x => x[0] === 'save').at(-1)[1]
  assert.equal(again.planId, 4); assert.equal(again.targetStores, 20); assert.deepEqual(again.images, ['/a.jpg'])
  box.stop()
})

test('⑦ 大区工作台、总部随机抽查整改、大区排的活动', () => {
  const box = runSetup('pages/host/index.vue', { uni: uniStub([]), ensureSession: async () => {}, apiSummary: async () => ({}), ...helpers() })
  box.run("d.value = { isHost: true, level: 4, region: { complaintEscalated: 2 }, inspectTodo: 0, rplanTodo: 0 }")
  let list = plain(box.run('entries.value'))
  assert.equal(list[0].key, 'rm'); assert.equal(list[0].page, 'region'); assert.equal(list[0].badge, '2 个申请终裁')
  assert.match(list[0].meta, /总部随机抽查/)
  box.run("d.value = { isHost: true, level: 1, inspectTodo: 1, rplanTodo: 2 }")
  list = plain(box.run('entries.value'))
  assert.deepEqual(list.slice(0, 2).map(e => e.page), ['rplan?mine=1', 'inspect?mine=1'])
  assert.equal(list[1].title, '总部随机抽查整改')
  assert.ok(!list.some(e => e.key === 'rm'))
  // 没有待办也留着入口（关联过的还能换一场、看飞检结果），放在后面、不带角标
  box.run("d.value = { isHost: true, level: 2 }")
  list = plain(box.run('entries.value'))
  assert.ok(!list.some(e => e.key === 'rm'))
  const fix = list.find(e => e.key === 'fix'), rp = list.find(e => e.key === 'rplan')
  assert.ok(fix && rp && !fix.badge && !rp.badge && fix.title === '总部随机抽查记录')
  assert.ok(list.indexOf(fix) > 3 && list.indexOf(rp) > 3)
  // 4 级但大区授权失效（后端 region 为空）：不放大区工作台
  box.run("d.value = { isHost: true, level: 4, region: null }")
  assert.ok(!plain(box.run('entries.value')).some(e => e.key === 'rm'))
  // 大区经理在原范围内仍能进入门店整改和排行
  box.run("d.value = { isHost: false, isCityLead: true, inspectTodo: 2 }")
  list = plain(box.run('entries.value'))
  assert.equal(list[0].page, 'inspect?mine=1'); assert.equal(list[0].badge, '2 个要整改')
  assert.equal(list[0].title, '总部随机抽查整改')
  assert.equal(list.find(e => e.page === 'weekly').title, '城市鼠排行')
  box.run("d.value = { isHost: false, isCityLead: true, inspectTodo: 0 }")
  assert.ok(!plain(box.run('entries.value')).some(e => e.key === 'fix'))
  assert.doesNotMatch(box.template.replace(/<!--[\s\S]*?-->/g, ''), /换工主理人|飞检/, '页面上统一使用城市鼠和总部随机抽查')
  box.stop()
})

test('⑧ 用户投诉页：已裁定显示最终裁定；申请复核裁定', async () => {
  const posts = [], toasts = []
  let answer = '问题没解决'
  const h = runSetup('pages/jobs/complaint.vue', {
    experience: { account: { id: 1 } }, ensureSession: async () => {},
    get: async () => ({ data: [] }), post: async (url, body) => { posts.push([url, plain(body)]); return { data: null } },
    toast: m => toasts.push(m), modal: async () => ({ confirm: true }), prompt: async () => answer, errText: (e, d) => (e && e.message) || d, go() {}, R: { login: '/pages/auth/login' }
  })
  assert.deepEqual(plain(h.run("statusOf({ status: 'closed', ruling: 'upheld' })")), { text: '已裁定', tone: 'approved' })
  assert.deepEqual(plain(h.run("statusOf({ status: 'resolved' })")), { text: '已解决', tone: 'approved' })
  await h.run('escalate({ complaintId: 5 })')
  assert.deepEqual(posts, [['/app/me/complaints/5/escalate', { note: '问题没解决' }]])
  answer = ''
  await h.run('escalate({ complaintId: 5 })'); assert.match(toasts.at(-1), /哪里不满意/)
  assert.match(h.template, /m\.canEscalate/)
  assert.doesNotMatch(src('pages/jobs/complaint.vue'), /大区经理/, '用户看不懂「大区经理」')
  h.stop()
})

test('⑨ 复查修的：确认框弹着时不重复交；过期开城日期；消息定位；结束的活动不跳', async () => {
  // 飞检：确认框没回来前再点一次，不会再交一份
  const log = []
  let release
  const box = runSetup('pages/host/inspect.vue', {
    uni: uniStub(log), ensureSession: async () => {}, absUrl: (u) => u, uploadTo: async () => ({}), chooseImages: async () => [], askYmd: async () => '',
    confirm: () => new Promise(r => { release = r }),
    apiRegion: async () => ({ cities: [] }), apiRegionStores: async () => ({ rows: [], total: 0 }), apiInspect: async () => ({ rows: [] }),
    apiAddInspect: async (b) => { log.push(['add', plain(b)]) }, apiInspectFix: async () => {}, apiInspectRecheck: async () => {},
    ...helpers()
  })
  box.run("openForm({ storeId: 3, storeName: '海边小院', city: '厦门', hostName: '阿明', hostUserId: 7 })")
  box.run("form.value.items.forEach(it => { it.ok = it.key !== 'room'; it.note = it.ok ? '' : '床单脏' })")
  box.run("form.value.photos.push('/p.jpg'); setResult('fix'); form.value.finding = '房间要换床品'")
  box.run("form.value.vio = true; form.value.vioKind = 'late_report'; form.value.vioNote = '问题拖了两周没报'")
  const first = box.run('submitForm()')
  await tick()
  await box.run('submitForm()')
  release(true); await first
  assert.equal(log.filter(x => x[0] === 'add').length, 1, '只交一次')
  box.stop()

  // 开城：退回修改时原日期已经过了，要重新选
  const log2 = []
  const cp = runSetup('pages/host/cityplan.vue', {
    uni: uniStub(log2), ensureSession: async () => {}, absUrl: (u) => u, confirm: async () => true, pickPaged: async () => -1, askYmd: async () => '',
    chooseImages: async () => [], uploadTo: async () => ({}), apiCityPlan: async () => ({ rows: [], cities: [] }),
    apiSaveCityPlan: async (b) => { log2.push(['save', plain(b)]) }, apiWithdrawCityPlan: async () => {}, ...helpers()
  })
  cp.run("openForm({ planId: 4, city: '漳州', openDate: '2020-01-01', plan: '漳州古城先跑二十家，两个月后看数据再扩大范围。', images: [] })")
  await cp.run('submit()')
  assert.match(toastOf(log2), /已经过了/); assert.ok(!log2.some(x => x[0] === 'save'))
  assert.match(cp.template, /r\.reviewNote \|\| r\.status === 'approved'/, '总部没写说明也显示加没加管辖')
  cp.stop()

  // 终裁：消息里那条已被别人终裁，申请终裁页签里没有 → 切到「全部」再找
  const log3 = [], tabs = []
  const rl = runSetup('pages/host/rule.vue', {
    uni: uniStub(log3), ensureSession: async () => {}, absUrl: (u) => u, confirm: async () => true, nextTick: (fn) => fn(),
    apiRegion: async () => ({ cities: [] }),
    apiRegionComplaints: async (status) => { tabs.push(status); return { rows: status === 'all' ? [{ complaintId: 12, ruling: 'upheld' }] : [] } },
    apiRule: async () => {}, ...helpers(), scrollToCard: (id) => log3.push(['scroll', id])
  })
  rl.run("tab.value = 'escalated'; focusId.value = '12'")
  await rl.run('load()'); await tick(); await tick()
  assert.deepEqual(tabs, ['escalated', 'all']); assert.equal(rl.run('tab.value'), 'all')
  assert.deepEqual(log3.filter(x => x[0] === 'scroll'), [['scroll', '12']])
  rl.stop()

  // 排区域活动：月历里结束了的活动不跳到用户端（别人点进去是「活动已结束」）
  const log4 = []
  const rp = runSetup('pages/host/rplan.vue', {
    uni: uniStub(log4), ensureSession: async () => {}, absUrl: (u) => u, confirm: async () => true, prompt: async () => null, sheet: async () => -1, askYmd: async () => '',
    apiRegion: async () => ({}), apiRplan: async () => ({ rows: [] }), apiAddRplan: async () => {}, apiRplanAct: async () => {},
    apiRegionActivities: async () => ({ rows: [] }), apiAuditActivity: async () => {}, ...helpers()
  })
  rp.run("openActivity(9, 'ended')"); assert.match(toastOf(log4), /结束/)
  rp.run("openActivity(9, 'open')"); assert.deepEqual(log4.at(-1), ['nav', '/pages/community/activity?id=9'])
  assert.match(rp.template, /openActivity\(r\.activity\.activityId, r\.activity\.status\)/)
  rp.stop()

  // 按钮文字不超过 4 个字
  for (const p of NEW) {
    for (const m of src('pages/host/' + p + '.vue').matchAll(/<button[^>]*>([^<{]+)<\/button>/g)) {
      assert.ok(m[1].trim().length <= 4, p + '.vue 按钮「' + m[1].trim() + '」超过 4 个字')
    }
  }
})
