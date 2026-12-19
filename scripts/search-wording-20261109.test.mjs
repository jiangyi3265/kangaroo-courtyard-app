import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { displayWording } from '../common/display-wording.js'
import { planSearch, searchJobs } from '../pages/search/search-plan.js'
import { searchStays } from '../pages/search/stay-results.js'
import { searchCommunity } from '../pages/search/community-results.js'
const require = createRequire(import.meta.url)
const { parse, babelParse, compileScript, compileTemplate } = require('@vue/compiler-sfc')
const { ref, watch, computed } = require('vue')
const source = fs.readFileSync(new URL('../pages/search/index.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const script = descriptor.scriptSetup.content
const body = babelParse(script, { sourceType: 'module' }).program.body.filter(n => n.type !== 'ImportDeclaration').map(n => script.slice(n.start, n.end)).join('\n')
function searchDeps() {
  return {
    computed, planSearch, searchJobs, searchStays, searchCommunity,
    communityEnabled: ref(false), experience: { allCities: true },
    apiCities: async () => ({ data: { all: [] } }),
    apiJobCities: async () => ({ data: [] }), apiStayCities: async () => ({ data: [] }),
    apiFeed: async () => ({ data: { rows: [] } }), apiBuddies: async () => ({ data: { rows: [] } }),
    apiSearchRooms: async () => ({ data: [] }),
    apiActivities: async () => ({ data: { groups: [] } }),
    apiStayList: async () => ({ data: { rows: [] } }),
    apiSearchIntent: async ({keyword}) => ({ data: { scope: 'jobs', jobKeyword: keyword } })
  }
}
function harness() {
  const gone = []
  const sandbox = { ...searchDeps(), ref, watch, recruitmentEnabled: ref(true), stayBookingEnabled: ref(true), displayWording, onLoad() {}, onReachBottom() {}, onUnload() {}, absUrl: v => v, go: url => gone.push(url), R: { jobDetail: '/pages/jobs/detail', stayDetail: '/pages/stays/detail' } }
  vm.createContext(sandbox); vm.runInContext(body, sandbox)
  return {
    gone,
    show: item => { sandbox.item = item; return vm.runInContext('titleOf(item)', sandbox) },
    open: item => { sandbox.item = item; vm.runInContext('sections.value=[{kind:"jobs",rows:[item]}]; openResult(item)', sandbox) }
  }
}
test('a slow feature refresh preserves submitted and unsent text while groups follow feature switches', async () => {
  let open, finish
  const refresh = new Promise(resolve => { finish = resolve })
  const requests = []
  const sandbox = {
    ...searchDeps(), ref, watch, recruitmentEnabled: ref(true), stayBookingEnabled: ref(true),
    onLoad: fn => { open = fn }, onReachBottom() {}, onUnload() {},
    decodeQuery: query => query, refreshFeatures: () => refresh,
    uni: {hideKeyboard() {}, pageScrollTo() {}},
    apiJobList: async params => { requests.push(['jobs', params.keyword]); return {rows: [], total: 0} },
    apiStayList: async params => { requests.push(['stays', params.keyword]); return {data: {rows: [], total: 0}} }
  }
  vm.createContext(sandbox)
  vm.runInContext(body, sandbox)
  const init = open({keyword: '平潭'})
  await new Promise(resolve => setImmediate(resolve))
  vm.runInContext("keyword.value = '尚在输入'", sandbox)
  finish()
  await init
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(requests, [['jobs', '平潭'], ['stays', '平潭']])
  assert.equal(vm.runInContext('submitted.value', sandbox), '平潭')
  assert.equal(vm.runInContext('keyword.value', sandbox), '尚在输入')
  assert.deepEqual(requests.at(-1), ['stays', '平潭'])
  sandbox.recruitmentEnabled.value = false
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(vm.runInContext('keyword.value', sandbox), '尚在输入')
  assert.equal(vm.runInContext("sections.value.some(s=>s.kind==='jobs')", sandbox), false)
  assert.deepEqual(requests, [['jobs', '平潭'], ['stays', '平潭'], ['stays', '平潭']])
})
test('a failed first search has a retry and shows the count only after a successful response', async () => {
  let open, fails = true
  const sandbox = {
    ...searchDeps(), ref, watch, recruitmentEnabled: ref(true), stayBookingEnabled: ref(true),
    onLoad: fn => { open = fn }, onReachBottom() {}, onUnload() {},
    decodeQuery: query => query, refreshFeatures: async () => {},
    uni: {hideKeyboard() {}, pageScrollTo() {}},
    apiSearchIntent: async () => { if (fails) throw Error('连接失败'); return {data:{scope:'jobs',jobKeyword:'平潭'}} },
    apiJobList: async () => ({rows: [{jobId:4}], total: 1})
  }
  vm.createContext(sandbox)
  vm.runInContext(body, sandbox)
  open({keyword: '平潭'})
  await new Promise(resolve => setImmediate(resolve))
  assert.match(descriptor.template.content, /v-else-if="error"[\s\S]*?@click="load\(\)"/)
  const statuses = () => vm.runInContext("sections.value.map(statusOf).join(' ')", sandbox)
  assert.equal(vm.runInContext('error.value', sandbox), '连接失败')
  assert.equal(statuses(), '')
  fails = false
  await vm.runInContext('load()', sandbox)
  assert.equal(vm.runInContext('error.value', sandbox), '')
  assert.match(statuses(), /已检索到 1 条/)
  assert.match(statuses(), /未检索到/)
})
test('search historical job title updates while raw data and detail route stay unchanged', () => {
  const h = harness(), item = Object.freeze({ jobId: 17, title: '海边直播义工', storeName: '海边民宿' })
  assert.equal(h.show(item), '海边直播换工')
  assert.equal(item.title, '海边直播义工')
  h.open(item); assert.deepEqual(h.gone, ['/pages/jobs/detail?jobId=17'])
})
test('search keeps store identities, stay names, quoted originals and URLs exact', () => {
  const h = harness()
  assert.equal(h.show({ title: '义工之家招募义工', storeName: '义工之家' }), '义工之家招募换工')
  assert.equal(h.show({ storeName: '义工之家' }), '义工之家')
  assert.equal(h.show({ stayName: '义工之家' }), '义工之家')
  assert.equal(h.show({ title: '义工 “义工原文” https://example.test/义工' }), '换工 “义工原文” https://example.test/义工')
})
test('search render uses titleOf for visible text and accessible labels and compiles', () => {
  assert.doesNotMatch(descriptor.template.content, /switchTab|search-tabs/)
  assert.match(descriptor.template.content, /v-for="section in sections"/)
  assert.match(descriptor.template.content, /v-for="item in section.rows.slice\(0, section.limit\)"/)
  assert.match(descriptor.template.content, /@click="more\(section\)"/)
  assert.match(descriptor.template.content, /class="result-title[^>]*>\{\{ titleOf\(item\) \}\}/)
  assert.match(descriptor.template.content, /:aria-label="'查看' \+ titleOf\(item\)"/)
  assert.ok(compileScript(descriptor, { id: 'search-wording' }).content)
  assert.deepEqual(compileTemplate({ id: 'search-wording', filename: 'pages/search/index.vue', source: descriptor.template.content }).errors, [])
})
