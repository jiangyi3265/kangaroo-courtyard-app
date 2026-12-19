import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import { computed, ref, reactive } from 'vue'
import { recruitmentEnabled, recruitmentPage, featureState, stayBookingEnabled } from '../common/features.js'

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
const setup = name => parse(read(name + '.vue')).descriptor.scriptSetup.content
const run = (script, extra = {}) => vm.runInNewContext(script.replace(/^import .*$/gm, ''), {
  computed, ref, recruitmentEnabled, recruitmentPage, stayBookingEnabled, ...extra
})
afterEach(() => Object.assign(featureState, { recruitmentEnabled: false, stayBookingEnabled: false }))

test('消息预览随开关隐藏投递及招聘工作台详情，保留历史履约和普通商家入口', () => {
  const message = reactive({ route: '' })
  const can = run(setup('components/k-message-preview/k-message-preview') + '\ncanOpenDetail', {
    defineProps: () => ({ message }), defineEmits() {}
  })
  assert.equal(can.value, false)
  for (const route of ['/pages/jobs/detail?id=2', 'pages/jobs/apply', '/pages/staff/intake?s=1&kind=jobs&storeId=9', '/pages/staff/online-jobs']) {
    message.route = route
    assert.equal(can.value, false)
    featureState.recruitmentEnabled = true
    assert.equal(can.value, true)
    featureState.recruitmentEnabled = false
    assert.equal(can.value, false)
  }
  for (const route of ['/pages/jobs/progress?id=2', '/pages/staff/intake?kind=local', '/pages/staff/online-jobs?appId=15']) {
    message.route = route
    assert.equal(can.value, true)
  }
})

test('旅行袋鼠旧线索只在对应业务开放时能点，无目标不可点', () => {
  const can = run(read('pages/pet/lead-access.js').replace('export function', 'function') + '\ncanOpenLead')
  const job = { targetId: 9, kind: 'job' }, stay = { ...job, kind: 'stay' }
  assert.equal(can(job), false)
  assert.equal(can(stay), false)
  featureState.recruitmentEnabled = true
  assert.equal(can(job), true)
  assert.equal(can({ kind: 'job' }), false)
  assert.equal(can(stay), false)
  featureState.stayBookingEnabled = true
  featureState.recruitmentEnabled = false
  assert.equal(can(stay), true)
  assert.equal(can(job), false)
  assert.equal(can({ ...job, kind: 'activity' }), true)
})

test('已打开的商家审核页在关闭后丢弃迟到数据，后续翻页不再请求岗位', async () => {
  const code = setup('pages/staff/intake').match(/const list = useRequestList\([\s\S]+?\n\}\)/)[0]
  const calls = [], jobsMode = ref(true)
  const load = run(code + '\nlist', {
    jobsMode, useRequestList: fetch => fetch, MERCHANT_JOBS_API: 'jobs', INTAKE_API: 'other',
    status: ref('pending'), storeParams: () => ({}), kind: ref('local'),
    get: async path => { calls.push(path); return { data: { rows: [1] } } }
  })
  featureState.recruitmentEnabled = true
  assert.deepEqual((await load(1)).rows, [1])
  const pending = load(2)
  featureState.recruitmentEnabled = false
  assert.equal((await pending).rows, undefined)
  assert.equal((await load(3)).rows, undefined)
  jobsMode.value = false
  assert.deepEqual((await load(1)).rows, [1])
  assert.deepEqual(calls, ['jobs', 'jobs', 'other'])
})

test('发布成功和我的发布的旧岗位卡片随开关隐藏，其他关联保留', () => {
  const success = setup('pages/community/published').match(/const savedLink = [^\n]+\nconst link = [^\n]+/)[0]
  const { savedLink, link } = run(success + '\n;({ savedLink, link })')
  const linkOf = run(setup('pages/community/mine').match(/const linkOf = .+/)[0] + '\nlinkOf', { linkView: x => x })
  savedLink.value = { type: 'job', id: 3 }
  for (const enabled of [false, true, false]) {
    featureState.recruitmentEnabled = enabled
    assert.equal(!!link.value, enabled)
    assert.equal(!!linkOf({ link: savedLink.value }), enabled)
  }
  savedLink.value = { type: 'activity', id: 8 }
  assert.equal(link.value.id, 8)
  assert.equal(linkOf({ link: savedLink.value }).id, 8)
})
