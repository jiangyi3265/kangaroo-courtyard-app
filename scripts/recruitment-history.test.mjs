import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { computed, reactive, ref } from 'vue'

const page = name => parse(readFileSync(new URL('../pages/' + name + '.vue', import.meta.url), 'utf8')).descriptor
const script = name => page(name).scriptSetup.content.replace(/^import .*$/gm, '')
const runPage = (source, stubs) => {
  const ctx = vm.createContext({ ref, computed, ...stubs })
  vm.runInContext(source, ctx)
  return code => vm.runInContext(code, ctx)
}

test('履约、代发和我的页面模板可编译', () => {
  for (const name of ['jobs/assisted', 'jobs/progress', 'jobs/interview', 'jobs/contract', 'jobs/itinerary', 'profile/index']) {
    const d = page(name)
    const { bindings } = compileScript(d, { id: name })
    const { errors } = compileTemplate({ id: name, source: d.template.content, filename: name, compilerOptions: { bindingMetadata: bindings } })
    assert.deepEqual(errors, [], name)
  }
})

test('招聘关闭隐藏代发入口，保留收入和旧记录，重新开放仍需原账号有代发记录', async () => {
  const recruitmentEnabled = ref(false), experience = reactive({ account: { hasAssistedJobs: true } })
  const R = { resume: '/resume', merchant: '/merchant', orders: '/orders', myIncome: '/income', jobDetail: '/detail' }
  const mine = script('profile/index')
  const groups = runPage(mine.slice(mine.indexOf('const withArt ='), mine.indexOf('const open = (cellItem)')), {
    recruitmentEnabled, experience, R, communityEnabled: ref(false), wishEnabled: ref(false), openMyPosts() {}, openAi() {}
  })
  const labels = () => groups('groups.value.flatMap(group=>group.items.map(item=>item.label))')
  assert.equal(labels().includes('门店代发招募'), false)
  assert.ok(labels().includes('我的收入'))
  let show
  const routes = []
  const run = runPage(script('jobs/assisted'), {
    recruitmentEnabled, R, onShow: fn => { show = fn }, ensureSession: async () => {},
    get: async url => { assert.equal(url, '/app/application/assisted-jobs'); return { data: [{ status: 'published', jobId: 18 }] } },
    go: url => routes.push(url)
  })
  await show()
  assert.equal(run('rows.value.length'), 1)
  assert.match(page('jobs/assisted').template.content, /v-if="recruitmentEnabled && r.status==='published'"/)
  run('detail(rows.value[0])')
  assert.deepEqual(routes, [])
  recruitmentEnabled.value = true
  assert.ok(labels().includes('门店代发招募'))
  run('detail(rows.value[0])')
  assert.deepEqual(routes, ['/detail?jobId=18'])
  experience.account.hasAssistedJobs = false
  assert.equal(labels().includes('门店代发招募'), false)
})

test('已约面试继续正常取报名信息，招聘关闭后不请求岗位，迟到的岗位信息也不会替换报名记录', async () => {
  const recruitmentEnabled = ref(false), requests = []
  const run = runPage(script('jobs/interview'), {
    recruitmentEnabled, experience: { account: {id:5} }, useScreen: () => ref(1), serverTs: () => 0,
    onShareAppMessage() {}, onShow() {}, onHide() {}, onUnmounted() {},
    apiApplicationDetail: async appId => ({ data: { appId, jobId: 18, jobTitle:'我的历史岗位', storeName:'报名门店', status:'interview_booked' } }),
    apiJobDetail: jobId => new Promise(resolve => requests.push({ jobId, resolve }))
  })
  await run('appId.value=42; loadDetail()')
  assert.equal(run('loadState.value'), 'ready')
  assert.equal(run('jobTitle.value'), '我的历史岗位')
  assert.equal(run('jobAddress.value'), '报名门店')
  assert.equal(requests.length, 0)
  recruitmentEnabled.value = true
  const pending = run('loadJob()')
  assert.equal(requests[0].jobId, 18)
  recruitmentEnabled.value = false
  requests[0].resolve({data:{title:'已关闭的岗位'}})
  await pending
  assert.equal(run('jobTitle.value'), '我的历史岗位')
})
