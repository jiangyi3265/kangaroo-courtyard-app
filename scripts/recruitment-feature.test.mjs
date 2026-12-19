import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import { compile, computed, createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { featureState, refreshFeatures, closedSharePage, recruitmentEnabled, recruitmentPage } from '../common/features.js'

const { descriptor } = parse(readFileSync(new URL('../components/k-feature-gate/k-feature-gate.vue', import.meta.url), 'utf8'))
const render = compile(descriptor.template.content, { isCustomElement: name => !['template', 'slot'].includes(name) })
function gate(feature = 'recruitment', bypass = false) {
  const props = { feature, bypass }
  const script = descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
  const setup = vm.runInNewContext(script + '\n;({props, userIcons, enabled, title, checkingRecruitment, recruitmentFailed, retryRecruitment, home, orders, stayOrders})', {
    defineProps: () => props, computed, useUserIcons: () => false, onMounted() {}, watch() {}, featureState, refreshFeatures
  })
  const component = { setup: () => ({ ...setup, ...props }), render }
  return {
    retry: setup.retryRecruitment,
    html: () => renderToString(createSSRApp({ render: () => h(component, null, () => '原表单') }))
  }
}
const response = data => ({ statusCode: 200, data: { code: 200, data } })
test.beforeEach(() => {
  Object.assign(featureState, { loaded: false, recruitmentEnabled: false, recruitmentStatus: 'loading' })
})
test.afterEach(() => { delete globalThis.uni })

test('招聘入口在读取失败时可以重试，等待核实期间不跳入发布页', async () => {
  const requests = [], notices = [], visits = []
  globalThis.uni = { request: o => requests.push(o), showToast: o => notices.push(o.title), navigateTo: o => visits.push(o.url) }
  const source = readFileSync(new URL('../common/screen.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '')
  const go = vm.runInNewContext(source+'\n;go', { uni, featureState, refreshFeatures, recruitmentEnabled, recruitmentPage })
  const url = '/pages/staff/jobs?s=2&kind=volunteer'
  featureState.recruitmentStatus='failed'
  go(url)
  assert.match(notices.at(-1), /查询招聘服务状态/)
  assert.equal(visits.length,0)
  requests[0].success(response({recruitmentEnabled:false}))
  await refreshFeatures()
  go(url)
  assert.match(notices.at(-1), /暂未开放/)
  assert.equal(visits.length,0)
  const pending=refreshFeatures(true)
  requests[1].success(response({recruitmentEnabled:true}))
  await pending
  go(url)
  assert.deepEqual(visits,[url])
})

test('招聘初次读取、网络失败和重试都不开放，重试成功后恢复原表单', async () => {
  const screen = gate(), calls = []
  globalThis.uni = { request: o => calls.push(o) }
  const initial = refreshFeatures()
  assert.match(await screen.html(), /正在查询招聘服务状态/)
  assert.doesNotMatch(await screen.html(), /原表单|暂未开放/)
  calls[0].fail()
  await initial
  assert.match(await screen.html(), /未能获取招聘服务状态.*重新加载/)
  assert.doesNotMatch(await screen.html(), /原表单|暂未开放/)
  assert.equal(closedSharePage('/pages/staff/jobs?s=2'), true)
  const retry = screen.retry()
  assert.equal(screen.retry(), retry)
  assert.equal(calls.length, 2)
  assert.match(await screen.html(), /正在查询招聘服务状态/)
  calls[1].success(response({ recruitmentEnabled: true }))
  await retry
  assert.match(await screen.html(), /原表单/)
  assert.equal(closedSharePage('/pages/staff/jobs?s=2'), false)
  const poll = refreshFeatures(true)
  assert.match(await screen.html(), /原表单/)
  calls[2].success(response({ recruitmentEnabled: false }))
  await poll
  assert.match(await screen.html(), /求职招聘服务暂未开放/)
  assert.doesNotMatch(await screen.html(), /重新加载|原表单/)
})

test('异常响应保持关闭并提示重试，其他功能提示及历史业务旁路不变', async () => {
  const screen = gate()
  for (const res of [null, {statusCode:503}, {statusCode:200,data:{code:500}}, response({}), response({recruitmentEnabled:'false'})]) {
    globalThis.uni = { request: o => o.success(res) }
    await refreshFeatures(true)
    assert.equal(featureState.recruitmentEnabled, false)
    assert.match(await screen.html(), /未能获取招聘服务状态/)
  }
  assert.match(await gate('wish').html(), /心愿互助暂未开放.*查看历史心愿订单/)
  assert.match(await gate('stay-booking').html(), /旅居住宿预订暂未开放.*查看历史住宿订单/)
  assert.match(await gate('recruitment', true).html(), /原表单/)
})
