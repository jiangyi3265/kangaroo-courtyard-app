import fs from 'node:fs'
import vm from 'node:vm'
import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, babelParse, compileTemplate } from '@vue/compiler-sfc'
import { ref, computed, reactive } from 'vue'
import { workIdentity } from '../pages/staff/work-identity.js'

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8')
function setup(file, stubs = {}) {
  const descriptor = parse(read(file)).descriptor
  const source = descriptor.scriptSetup.content
  const nodes = babelParse(source, { sourceType: 'module' }).program.body
  const sandbox = { defineProps: () => ({}), defineEmits: () => () => {}, console, setTimeout, clearTimeout }
  for (const node of nodes.filter(n => n.type === 'ImportDeclaration')) for (const spec of node.specifiers) sandbox[spec.local.name] = () => {}
  Object.assign(sandbox, { ref, computed, reactive, workIdentity, useScreen: () => ref(1) }, stubs)
  vm.createContext(sandbox)
  vm.runInContext(nodes.filter(n => n.type !== 'ImportDeclaration').map(n => source.slice(n.start, n.end)).join('\n'), sandbox)
  return { run: source => vm.runInContext(source, sandbox), descriptor }
}

test('本市授权门店支持单店查看，排除异地、商家身份和跨店招聘，不发起切换', async () => {
  let enter
  const desk = ref({ roleCode: 'manager', storeId: 1, storeIds: [1, 2, 3], cityId: 10 })
  const calls = []
  const h = setup('pages/staff/business.vue', {
    useScreen: () => ref(2), onLoad: fn => { enter = fn },
    currentStaffStore: desk, staffStores: ref([]), currentStaffStoreId: () => desk.value.storeId,
    getSessionRevision: () => 1, staffGrantKey: g => g.storeId,
    apiStaffStoreInfo: async id => {
      calls.push(id)
      return { data: { stores: [
        { storeId: '1', storeName: '测试店', role: 'manager', city: '北京', address: '北京市' },
        { storeId: 2, role: 'merchant', city: '北京' },
        { storeId: 3, role: 'manager', sharedRecruitment: true },
        { storeId: 4, role: 'manager', city: '长沙' }
      ] } }
    },
    apiStaffSwitchStore: () => assert.fail('只读查看不切换门店'),
    selectStaffStore: () => assert.fail('只读查看不切换身份')
  })
  enter({ s: '2', directory: '1' })
  await h.run('loadStores()')
  assert.deepEqual(calls, [1])
  assert.deepEqual(JSON.parse(h.run('JSON.stringify(directoryRows.value)')), [
    { storeId: '1', storeName: '测试店', location: '北京 · 暂未填写详细地址' }
  ])
  h.run("storeData.value.stores[0].address = '北京市示例街一号'")
  assert.equal(h.run('directoryRows.value[0].location'), '北京市示例街一号')
  desk.value = { roleCode: 'manager', storeId: 4, storeIds: [4] }
  assert.equal(h.run('directoryRows.value[0].storeId'), 4)
  desk.value = { roleCode: 'merchant', storeId: 1 }
  assert.equal(h.run('directoryRows.value.length'), 0)
  assert.match(read('pages/staff/index.vue'), /查看授权门店和地址.*directory=1/)
  assert.match(read('pages/staff/applications.vue'), /applicationGrant\.value\?\.roleCode === 'manager'.*directory=1/)
})

test('门店详情加载失败可重试，迟到响应不覆盖新结果', async () => {
  let release
  const h = setup('pages/staff/business.vue', {
    useScreen: () => ref(2), staffStores: ref([]), staffGrantKey: g => g.storeId, currentStaffStoreId: () => 1,
    currentStaffStore: ref({ roleCode: 'manager', storeId: 1 }), getSessionRevision: () => 1,
    errText: e => e.message, apiStaffStoreInfo: async () => { throw new Error('请重试') }
  })
  h.run('directoryRequested.value = true')
  await h.run('loadStores()')
  assert.equal(h.run('directoryError.value'), '请重试')
  const waiting = new Promise(resolve => { release = resolve })
  const next = h.run('(fn) => { apiStaffStoreInfo = fn; return loadStores() }')
  const pending = next(() => waiting)
  await next(async () => ({ data: { stores: [{ storeId: 1, role: 'manager', storeName: '新结果', city: '北京', address: '示例街一号' }] } }))
  release({ data: { stores: [] } })
  await pending
  assert.equal(h.run('directoryRows.value[0].location'), '北京 · 示例街一号')
  assert.equal(h.run('directoryError.value'), '')
  assert.equal(h.run('storesLoading.value'), false)
})

test('代发时编号不存在或不属于本店均提示核对，编辑后消除提示，旧请求不覆盖新输入', async () => {
  let rejectCode
  const h = setup('pages/staff/assisted-store.vue', {
    defineExpose() {}, defineProps: () => ({ storeId: 4 }),
    post: () => new Promise((resolve, reject) => { rejectCode = reject })
  })
  for (const [error, hint] of [['未找到这位小程序用户', /复制会员编号/], ['用户码与这家门店的商家账号不一致', /与本店商家不符/]]) {
    const pending = h.run("code.value='149';bind()")
    rejectCode(new Error(error))
    await pending
    assert.match(h.run('codeError.value'), hint)
    assert.throws(() => h.run('payload()'), /绑定/)
    h.run('invalidate()')
    assert.equal(h.run('codeError.value'), '')
  }
  const stale = h.run('bind()')
  h.run("code.value='150';invalidate()")
  rejectCode(new Error('未找到这位小程序用户'))
  await stale
  assert.equal(h.run('codeError.value'), '')
})

test('代发页对照本店编号即时提醒，恰好同号时仍以商家核实结果为准', async () => {
  let submitted
  const h = setup('pages/staff/assisted-store.vue', {
    defineExpose() {}, defineProps: () => ({ storeId: 149 }),
    post: async (url, body) => { submitted = body.memberCode; return { data: { account: { userId: 149 }, profile: {} } } }
  })
  assert.match(h.descriptor.template.content, /门店编号 {{ storeId }}/)
  assert.equal(h.run("code.value='149';matchesStoreNumber()"), true)
  assert.equal(h.run("code.value='150';matchesStoreNumber()"), false)
  await h.run("code.value='149';bind()")
  assert.equal(submitted, '149')
  assert.equal(h.run('payload().memberCode'), '149')
})

test('商家在「我的」复制自己当前账号的用户码，城市鼠代发页给出索取说明', () => {
  const codes = []
  const h = setup('pages/profile/index.vue', {
    experience: reactive({ account: { id: 101 }, mode: 'staff' }), hasStaffAccess: ref(true),
    merchantStaff: ref(true), uni: { setClipboardData: o => codes.push(o.data) }, R: {}
  })
  h.run('me.value = {memberNo: 99}; copyMemberNo(); experience.account = {id: 102}; copyMemberNo()')
  assert.deepEqual(codes, ['101', '102'])
  assert.match(h.descriptor.template.content, /v-if="merchantStaff && account.id"[\s\S]*?小程序用户码 {{ account.id }}/)
  assert.match(read('pages/staff/assisted-store.vue'), /小程序用户码就是会员编号/)
})

test('工作台显示本人姓名，门店和城市只显示为授权范围', () => {
  assert.deepEqual(workIdentity({ nickname: ' 商家小杨 ' }, { storeName: '平潭小院', roleCode: 'merchant' }), { name: '商家小杨', scope: '平潭小院', role: '合作商家' })
  assert.equal(workIdentity(null, { storeName: '平潭小院' }).name, '姓名待完善')
  assert.equal(workIdentity({ nickname: '小林' }, { city: '玉林', roleCode: 'city_lead' }).scope, '玉林')
})

test('商家切换账号后，首页姓名随真实账号更新', () => {
  const experience = reactive({ account: { nickname: '小杨' } })
  const currentStaffStore = ref({ storeId: 1, storeName: '平潭小院', roleCode: 'merchant' })
  const h = setup('pages/staff/components/k-merchant-work.vue', { experience, currentStaffStore, staffStores: ref([currentStaffStore.value]), R: {} })
  assert.equal(h.run('identity.value.name'), '小杨')
  experience.account = { nickname: '小林' }
  assert.equal(h.run('identity.value.name'), '小林')
  assert.equal(h.run('identity.value.scope'), '平潭小院')
})

test('空门店城市负责人不请求门店API，切换后清除旧门店数字', async () => {
  let requests = 0
  const h = setup('pages/staff/components/k-city-work.vue', {
    experience: { account: { nickname: '小林' } }, currentStaffStore: ref({ cityId: 1, city: '玉林', roleCode: 'city_lead' }),
    staffStores: ref([]), ensureSession: async () => {}, getSessionRevision: () => 1,
    get: async () => { requests++; return { data: {} } }, apiStaffHub: async () => { requests++; return { data: {} } }, R: {}
  })
  h.run('recent.value = [{ requestId: 1 }]; overview.value = { arriving: 5 }; switched.value = true; summary.value = { storeCount: 5 }')
  await h.run('load()')
  assert.equal(requests, 0)
  assert.equal(h.run('city.value'), '玉林')
  assert.equal(h.run('recent.value.length'), 0)
  assert.equal(h.run('overview.value'), null)
  assert.equal(h.run('switched.value'), false)
  assert.equal(h.run('summary.value'), null)
})

test('行程横排入口分别发布、加载同行候选、加载我的公开行程', async () => {
  const nav = [], sheets = [], calls = []
  const h = setup('pages/community/trip.vue', {
    R: { chat: '/pages/messages/chat' }, go: route => nav.push(route),
    apiMatches: async () => { calls.push('matches'); return { data: { people: [], needPlan: false } } },
    apiMyPlans: async () => { calls.push('mine'); return { data: [{ planId: 9, city: '平潭', startDate: '2026-11-09', endDate: '2026-11-19', status: 'online' }] } },
    sheet: async labels => { sheets.push(labels); return -1 }
  })
  h.run('publishPlan()')
  assert.equal(nav[0], '/pages/messages/chat?view=trip-publish')
  await h.run('openMatches()')
  assert.equal(h.run('s.value'), 3)
  await h.run('myPlans()')
  assert.deepEqual(calls, ['matches', 'mine'])
  assert.equal(sheets.length, 1)
  assert.match(sheets[0][0], /平潭/)
})

test('改动页面模板可编译', () => {
  for (const file of ['pages/community/trip.vue', 'pages/staff/business.vue', ...['merchant', 'city', 'service', 'online'].map(role => `pages/staff/components/k-${role}-work.vue`)]) {
    const parsed = parse(read(file))
    assert.deepEqual(parsed.errors, [], file)
    assert.deepEqual(compileTemplate({ source: parsed.descriptor.template.content, filename: file, id: 'trip-identity' }).errors, [], file)
  }
})

test('业务页切入无门店城市身份不把城市编号发送给门店API', async () => {
  const calls = [], cityGrant = { cityId: 35, city: '玉林', roleCode: 'city_lead', active: true, fullAccess: true }
  const grant = ref({ storeId: 7, roleCode: 'keeper' })
  const h = setup('pages/staff/business.vue', {
    R: { staff: '/pages/staff/index' }, staffStores: ref([cityGrant]), currentStaffStore: grant,
    staffGrantKey: g => g?.storeId ?? (g?.cityId != null ? 'city:' + g.cityId : g), currentStaffStoreId: () => grant.value.storeId,
    getSessionRevision: () => 1, refreshAccount: async () => calls.push('refresh'), selectStaffStore: async g => calls.push(g.city),
    apiStaffSwitchStore: async () => calls.push('BAD_API'), apiStaffStoreInfo: async () => calls.push('BAD_INFO'),
    relaunch: route => calls.push(route)
  })
  assert.equal(h.run('storeList.value.length'), 0, '门店身份不混入城市授权')
  h.run('preview(storeList.value[0])')
  assert.equal(h.run('viewId.value'), null)
  grant.value = cityGrant
  await h.run('loadStores()')
  assert.deepEqual(calls, [])
  assert.equal(h.run('storeList.value.length'), 1)
  h.run('preview(storeList.value[0])')
  assert.equal(h.run('viewId.value'), 'city:35')
  await h.run('loadStores()')
  await h.run('switchStore()')
  assert.deepEqual(calls, ['refresh', '玉林', '/pages/staff/index'])
})

test('门店切换按授权分组，同角色也区分跨店招聘，城市和当前门店各计一次', async () => {
  const grants = ref([{ storeId: 1, roleCode: 'manager' }, { storeId: 2, roleCode: 'manager', sharedRecruitment: true }, { cityId: 9, city: '福州' }])
  const calls = []
  const h = setup('pages/staff/business.vue', {
    staffStores: grants, currentStaffStoreId: () => 1, getSessionRevision: () => 1,
    staffGrantKey: g => g.storeId ?? 'city:' + g.cityId,
    apiStaffSwitchStore: async id => calls.push('switch:' + id),
    selectStaffStore: async id => calls.push('select:' + id),
    relaunch: url => calls.push(url), R: { staffApplications: '/applications' }
  })
  h.run("storeData.value = { stores: [{storeId:'1', current:true}, {storeId:'2'}, {storeId:3, sharedRecruitment:true}] }")
  const groups = () => JSON.parse(h.run('JSON.stringify(storeGroups.value.map(g => [g.key, g.rows.map(x => x.key)]))'))
  assert.deepEqual(groups(), [['managed', ['1']], ['city', ['city:9']], ['shared', ['2', 3]]])
  assert.equal(h.run('sharedOpen.value'), false)
  h.run("viewId.value = '2'")
  await h.run('switchStore()')
  assert.deepEqual(calls, ['switch:2', 'select:2', '/applications?storeId=2'])
  h.run('storeData.value.stores[1].sharedRecruitment = false; storeData.value.stores.pop()')
  assert.deepEqual(groups(), [['managed', ['1', '2']], ['city', ['city:9']]])
})
