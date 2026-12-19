// 「待申请保险」名单里的续保行（服务端 renew=true，daysLeft 按上一张保单止保日算）：
// 默认只看待申请。续保单独分栏，已过期的算超时，全部还要包含已投保的人。
// 跑的是 insurance.vue 真实的 script setup（接口一律挂起不返回），只看名单怎么分栏、怎么写，不涉及 HTTP / 数据库。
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

function load() {
  const parsed = compiler.parse(fs.readFileSync(path.join(APP, 'pages/staff/insurance.vue'), 'utf8'), { filename: 'insurance.vue' })
  assert.equal(parsed.errors.length, 0)
  const source = parsed.descriptor.scriptSetup.content
  const ast = compiler.babelParse(source, { sourceType: 'module' })
  const body = ast.program.body.filter(n => n.type !== 'ImportDeclaration').map(n => source.slice(n.start, n.end)).join('\n')
  const sandbox = { console, Date, Math, Promise, JSON, setTimeout, clearTimeout }
  // 其余导入（接口、弹窗等）一律给一个永远不返回的函数：这里不点任何按钮
  for (const n of ast.program.body.filter(n => n.type === 'ImportDeclaration')) for (const s of n.specifiers) sandbox[s.local.name] = () => new Promise(() => {})
  Object.assign(sandbox, {
    ref: vue.ref, computed: vue.computed, watch: vue.watch, useScreen: () => vue.ref(1), onShow() {}, onHide() {}, onUnload() {},
    experience: vue.reactive({ account: null, mode: 'user' }), staffStores: vue.computed(() => []), currentStaffStore: vue.computed(() => null),
    hasStaffAccess: vue.computed(() => false), getToken: () => '', getSessionRevision: () => 0, currentStaffStoreId: () => null,
    serverTs: s => Date.parse(String(s).replace(' ', 'T') + '+08:00')
  })
  vm.createContext(sandbox)
  const scope = vue.effectScope()
  scope.run(() => vm.runInContext(body, sandbox, { filename: 'insurance.vue:script-setup' }))
  return { run: code => vm.runInContext(code, sandbox), stop: () => scope.stop() }
}

test('默认待申请只显示新录用，待过期按到期日显示，全部包含已投保，切换后不带入旧勾选', (t) => {
  const h = load()
  t.after(h.stop)
  h.run(`tb.value = { counts: { all: 4, within7: 1, overdue: 1 }, rows: [
    { appId: 1, name: '新录用', arrivalDate: '2026-10-20', daysLeft: 3, renew: false },
    { appId: 2, name: '快到期', arrivalDate: '2026-09-01', lastEnd: '2026-10-16', daysLeft: 3, renew: true },
    { appId: 3, name: '今天到期', arrivalDate: '2026-09-01', lastEnd: '2026-10-13', daysLeft: 0, renew: true },
    { appId: 4, name: '已过期', arrivalDate: '2026-09-01', lastEnd: '2026-10-10', daysLeft: -3, renew: true }
  ], covered: [{ appId:5, name:'已投保' }] }`)
  const view = () => JSON.parse(JSON.stringify(h.run('pending.value')))
  const read = expression => JSON.parse(JSON.stringify(h.run(expression)))
  assert.equal(h.run('tab.value'), 'new')
  assert.deepEqual(read('insuranceTabs.value'), [
    {key:'new',label:'待申请',count:1},
    {key:'renew',label:'待过期',count:3},
    {key:'all',label:'全部',count:5}
  ])
  assert.deepEqual(view().map(p => p.appId), [1], '7 日内新录用的出现在待申请')
  assert.deepEqual(read('covered.value'), [])
  h.run("selected.value = [1]; changeInsuranceTab('renew')")
  assert.deepEqual(read('selected.value'), [])
  assert.deepEqual(view().map(p => p.appId), [2,3,4])
  assert.deepEqual(view().filter(p => p.late).map(p => p.appId), [4], '保单已过期的算超时')
  assert.deepEqual(read('covered.value'), [])
  h.run("selected.value = [2]; changeInsuranceTab('all')")
  assert.deepEqual(read('selected.value'), [])
  assert.deepEqual(read('covered.value.map(p=>p.appId)'), [5])
  const all = view()
  assert.deepEqual(all.map(p => p.appId), [1, 2, 3, 4])
  assert.equal(all[0].date, '到岗时间　2026-10-20')
  assert.deepEqual(all.slice(1).map(p => [p.date, p.left, p.late]), [
    ['保单到期　2026-10-16', '3 天后到期', false],
    ['保单到期　2026-10-13', '今天到期', false],
    ['保单到期　2026-10-10', '已过期 3 天', true]
  ])
  h.run("changeInsuranceTab('new')")
  assert.deepEqual(view().map(p => p.appId), [1])
  assert.deepEqual(read('covered.value'), [])
})
