// 招聘区 10-13 第二轮复查的回归（node --test，不需要构建、不发请求）：
//   · 报名页、同行页自己问「去登录」时，要在任何 await 之前给错误标上 e.loginHandled，request.js 就不再叠一个通用登录框
//     （两个框接连弹，后一个顶掉前一个；同行页的 await modal 永远不回来，「这家店缺人了提醒我」会一直锁着点不动）；
//   · 岗位详情不能报名时，标题旁的灰色胶囊先按服务端给的原因说：线上任务过了截止时间又恰好暂停 / 满员时写「已过截止时间」，
//     和红色提示条说同一件事；服务端说名额已满时写「名额已满」；
//   · 报名详情读简历失败时，重试说明指向这一屏真有的按钮（「刷新到店信息」在经历记录下方，脱敏简历屏没有这个按钮）；
//   · 这几个后端文件原本是 CRLF 换行，不能整文件转成 LF（round 1 曾把 AppStaffExtController.java 整个转掉）。
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import { remainingHeadcount } from '../pages/jobs/store-page.js'
import * as applyFlow from '../pages/jobs/apply-flow.js'
import * as multiApply from '../pages/jobs/multi-apply.js'
import * as cityModel from '../common/city-picker-model.js'
import { coordinatorCity } from '../pages/jobs/city-coordinator.js'
import { parseTencentMeeting } from '../common/meeting.js'

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const JAVA = path.resolve(APP, '../RuoYi-Vue/ruoyi-kangaroo/src/main/java/com/ruoyi/kangaroo')
const require = createRequire(path.join(APP, 'package.json'))
const compiler = require('@vue/compiler-sfc'), vue = require('vue')
const src = (rel) => fs.readFileSync(path.join(APP, rel), 'utf8').replace(/\r\n/g, '\n')

/** 在沙箱里跑页面的 script setup：导入一律先给永远不返回的函数，再用 stubs 覆盖用得到的那几个 */
function runSetup(rel, stubs) {
  const d = compiler.parse(src(rel), { filename: rel }).descriptor
  const source = d.scriptSetup.content
  const ast = compiler.babelParse(source, { sourceType: 'module' })
  const body = ast.program.body.filter(n => n.type !== 'ImportDeclaration').map(n => source.slice(n.start, n.end)).join('\n')
  const sandbox = { console }
  for (const n of ast.program.body.filter(n => n.type === 'ImportDeclaration')) for (const s of n.specifiers) sandbox[s.local.name] = () => new Promise(() => {})
  Object.assign(sandbox, {
    remainingHeadcount,
    ref: vue.ref, computed: vue.computed, watch: vue.watch, reactive: vue.reactive,
    onShow() {}, onHide() {}, onUnload() {}, onUnmounted() {}
  }, stubs)
  vm.createContext(sandbox)
  const scope = vue.effectScope()
  scope.run(() => vm.runInContext(body, sandbox, { filename: rel + ':script-setup' }))
  return { run: code => vm.runInContext(code, sandbox), stop: () => scope.stop() }
}

test('义工改期后，先前发起的会议刷新不能把旧会议号显示回来', async t => {
  const requests = []
  const h = runSetup('pages/jobs/interview.vue', {
    useScreen: () => vue.ref(1), experience: {account:{id:18}}, toast() {}, serverTs: () => 0,
    setInterval: () => 1, clearInterval() {},
    apiApplicationDetail: () => new Promise(resolve => requests.push(resolve)),
    apiRescheduleInterview: async () => ({code:200})
  })
  t.after(h.stop)
  const booked = meetingInfo => ({status:'interview_booked',interview:{meetingInfo}})
  h.run("appId.value=5; detail.value={status:'interview_booked',interview:{meetingInfo:'旧会'}}; slots.value=[{slotId:7}]; slotPick.value=7")
  const pendingRefresh = h.run('refreshMeetingInfo(true)')
  const changing = h.run('confirmReschedule()')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(requests.length,2)
  requests[1]({data:booked('新会')})
  await changing
  requests[0]({data:booked('旧会')})
  await pendingRefresh
  assert.equal(h.run('detail.value.interview.meetingInfo'),'新会')
  assert.equal(h.run('meetingRefreshing.value'),false)
})

test('候场返回核对失败时旧号不可进入或复制，重试成功只打开新号', async t => {
  const joins = [], pending = []
  let hide, show
  const h = runSetup('pages/jobs/interview.vue', {
    useScreen: () => vue.ref(1), experience: {account:{id:18}}, toast() {},
    onShow: fn => { show = fn }, onHide: fn => { hide = fn },
    parseTencentMeeting, openTencentMeeting: m => joins.push(m.code),
    apiApplicationDetail: () => new Promise((resolve, reject) => pending.push({resolve, reject}))
  })
  t.after(h.stop)
  h.run("appId.value=5; loadState.value='ready'; detail.value={status:'interview_booked',interview:{meetingInfo:'腾讯会议号：900000001'}}")
  hide()
  const returned = show()
  h.run('joinMeeting(); copyCode()')
  pending[0].reject(new Error('断网'))
  await returned
  h.run('joinMeeting(); copyCode()')
  assert.equal(h.run('meetingInfo.value'), '')
  assert.deepEqual(joins, [])
  assert.match(h.run('lobbyHint.value'), /刷新失败/)
  const retry = h.run('refreshMeetingInfo(true)')
  pending[1].resolve({data:{status:'interview_booked',interview:{meetingInfo:'腾讯会议号：900000002'}}})
  await retry
  h.run('joinMeeting()')
  assert.deepEqual(joins, ['900000002'])
})

test('首次候场取数被切后台打断，回来遇到断网后结束加载，忽略先前响应', async t => {
  const pending = []
  let hide, show
  const h = runSetup('pages/jobs/interview.vue', {
    useScreen: () => vue.ref(1), experience: {account:{id:18}}, toast() {},
    onShow: fn => { show = fn }, onHide: fn => { hide = fn },
    apiApplicationDetail: () => new Promise((resolve, reject) => pending.push({resolve, reject}))
  })
  t.after(h.stop)
  const first = h.run('appId.value=5; loadDetail()')
  hide()
  const returned = show()
  pending[1].reject(new Error('断网'))
  await returned
  pending[0].resolve({data:{status:'interview_booked', interview:{meetingInfo:'腾讯会议号：900000001'}}})
  await first
  assert.equal(h.run('meetingRefreshing.value'), false)
  assert.equal(h.run('loadState.value'), 'failed')
  assert.match(h.run('lobbyHint.value'), /刷新失败/)
  assert.equal(h.run('detail.value'), null)
})

function interviewNotificationFixture() {
  let pageLoad, unload
  const currentStore = 11, requests = [], detailRequests = []
  const h = runSetup('pages/staff/interviews.vue', {
    useScreen: (_, options) => { pageLoad = options.onLoad; return vue.ref(1) },
    onUnload: callback => { unload = callback }, getSessionRevision: () => 1, getToken: () => 'demo',
    experience: {account: {id: 7}, mode: 'staff'}, ensureSession: async () => {},
    hasStaffAccess: vue.ref(true), currentStaffStoreId: () => currentStore,
    staffStores: vue.ref([{storeId: currentStore, roleCode:'staff'}, {storeId: 22, roleCode:'manager'}]),
    apiStaffInterviews: async query => { requests.push(query.storeId); throw new Error('日程暂不可用') },
    apiStaffInterviewDetail: id => new Promise(resolve => detailRequests.push({id, resolve})),
    uni: {getNetworkType: o => o.success({networkType:'none'}), getSetting: () => {}},
    navigator: {}, toast: () => {}
  })
  return {...h, open: pageLoad, leave: () => unload(), requests, detailRequests}
}

const flushPage = () => new Promise(resolve => setImmediate(resolve))

test('报名人从续期提醒打开自己的报名；在岗优先显示续期，结束后的旧提醒仍定位到原报名', async t => {
  let onEntry
  const requests = []
  const application = { appId: 41, jobType: 'volunteer', status: 'onboarded' }
  const page = runSetup('pages/jobs/interview.vue', {
    useScreen: (_, options) => { onEntry = options.onLoad; return vue.ref(1) },
    apiApplicationDetail: async id => { requests.push(id); return { data: { ...application } } },
    experience: { account: { id: 18 } }, serverTs: () => 0, toast: assert.fail
  })
  t.after(page.stop)
  const preview = vm.runInNewContext(src('common/message-preview.js')
    .replace(/^import .*$/gm, '').replace('export function', 'function') + '\n({showMessagePreview, go})', {
    go: route => {
      const url = new URL(route, 'https://example.invalid')
      assert.equal(url.pathname, '/pages/jobs/interview')
      onEntry(Object.fromEntries(url.searchParams))
    }
  })
  const inbox = runSetup('pages/notice/inbox.vue', {
    experience: { mode: 'user', account: { id: 18 } }, ...preview
  })
  t.after(inbox.stop)
  const openNotification = () => inbox.run("open({id:93,read:true,title:'请确认换工续期',route:'/pages/jobs/interview?appId=41&focus=renewal'}); openPreviewDetail()")
  openNotification()
  await flushPage()
  assert.deepEqual(requests, ['41'])
  assert.equal(page.run('s.value'), 4)
  assert.equal(page.run('renewalFirst.value && focusRenewal.value'), true)
  onEntry({ appId: '41' })
  await flushPage()
  assert.equal(page.run('renewalFirst.value && !focusRenewal.value'), true)
  application.status = 'completed'
  openNotification()
  await flushPage()
  assert.equal(page.run("renewalFirst.value && status.value === 'completed'"), true)
  application.jobType = 'parttime'
  openNotification()
  await flushPage()
  assert.equal(page.run('renewalFirst.value'), false)
})

test('从面试通知打开报名门店，日程故障时仍能打开指定面试；退出后重进只显示新消息', async (t) => {
  const preview = vm.runInNewContext(src('common/message-preview.js')
    .replace(/^import .*$/gm, '').replace('export function', 'function') + '\n({showMessagePreview, go})', {
    go: route => openInterview(Object.fromEntries(new URL(route, 'https://example.invalid').searchParams))
  })
  const inbox = runSetup('pages/notice/inbox.vue', {
    experience: {mode:'staff', account:{id:7}}, ...preview
  })
  t.after(inbox.stop)
  const first = interviewNotificationFixture()
  let openInterview = first.open
  t.after(first.stop)
  inbox.run("open({id:1,read:true,title:'面试安排',route:'/pages/staff/interviews?id=93&storeId=22'}); openPreviewDetail()")
  await flushPage()
  assert.deepEqual(first.requests,[22])
  assert.deepEqual(first.detailRequests.map(r => r.id),[93])
  first.leave()
  const next = interviewNotificationFixture()
  t.after(next.stop)
  openInterview = next.open
  inbox.run("open({id:2,read:true,title:'面试安排',route:'/pages/staff/interviews?id=94&storeId=22'}); openPreviewDetail()")
  await flushPage()
  next.detailRequests[0].resolve({data:{interviewId:94,storeId:22}})
  first.detailRequests[0].resolve({data:{interviewId:93,storeId:22}})
  await flushPage()
  assert.equal(next.run('s.value'),2)
  assert.equal(next.run('d.value.interviewId'),94)
  assert.equal(first.run('d.value.interviewId'),undefined)
  const denied = interviewNotificationFixture()
  t.after(denied.stop)
  denied.open({id:'93',storeId:'33'})
  await flushPage()
  assert.deepEqual(denied.detailRequests,[])
})

test('日程连开两名候选人，只展示最后所选面试', async (t) => {
  const h = interviewNotificationFixture()
  t.after(h.stop)
  const first = h.run('openDetail({interviewId: 93})')
  const last = h.run('openDetail({interviewId: 94})')
  h.detailRequests[1].resolve({data:{interviewId:94,storeId:22}})
  await last
  h.detailRequests[0].resolve({data:{interviewId:93,storeId:22}})
  await first
  assert.equal(h.run('d.value.interviewId'),94)
})

test('切换账号后迟到的简历不会覆盖新账号；线上投递回包不会写入新账号草稿', async (t) => {
  const experience = vue.reactive({account: {id: 1, nickname: '甲', phone: '13900000001'}})
  const resumes = [], writes = [], submitted = []
  const h = runSetup('pages/jobs/apply.vue', {
    ...applyFlow, experience, ensureSession: async () => {}, todayCn: () => '2026-11-20',
    loadApplicationDraft: () => ({jobId: 11, note: '草稿' + experience.account.id}),
    apiResume: () => new Promise(resolve => resumes.push(resolve)),
    apiSubmitApplication: body => new Promise(resolve => submitted.push({body, resolve})),
    visitSubscriptions: {warm() {}}, saveApplicationDraft: d => writes.push(d),
    bindShareAfterApply() {}, toast() {}, uni: {pageScrollTo() {}}
  })
  t.after(h.stop)
  h.run("jobId.value=11; job.value={jobType:'volunteer'}; jobType.value='volunteer'; jobReady.value=true")
  const earlier = h.run('loadResume()')
  experience.account = {id: 2, nickname: '乙', phone: '13900000002'}
  resumes[1]({data: {name: '乙的简历'}})
  await Promise.resolve()
  resumes[0]({data: {name: '甲的简历'}})
  await earlier
  assert.equal(h.run('resume.value.name'), '乙的简历')
  h.run("jobType.value='online'; job.value={jobType:'online'}; loadResume(); note.value='乙的补充说明'")
  const completion = h.run('submit()')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(submitted[0].body.name, '乙')
  experience.account = {id: 3, nickname: '丙', phone: '13900000003'}
  assert.equal(h.run('contactName.value'), '丙')
  assert.equal(h.run('contactPhone.value'), '13900000003')
  assert.equal(h.run('note.value'), '草稿3')
  submitted[0].resolve({data: {appId: 333}})
  await completion
  assert.equal(h.run('saved.value'), false)
  assert.equal(h.run('appId.value'), null)
  assert.deepEqual(writes, [])
})

test('一键多投切换地区、切换类型、加载下一页时均保留原岗条件，投递前确认', async t => {
  const requests = [], sent = []
  const job = { jobType: 'volunteer', city: '平潭县', roomType: 'double', restMode: '4-1' }
  const h = runSetup('pages/jobs/components/multi-apply.vue', {
    ...multiApply, coordinatorCity, experience: {}, defineOptions() {}, defineEmits: () => () => {},
    defineProps: () => ({ job, jobId: 4, gender: '女', days: 30, arrival: '2027-01-02', submitTick: 0 }),
    apiMyApplications: async () => ({ data: [{ jobId: 2 }] }),
    apiJobList: async query => {
      requests.push(query)
      const rows = Array.from({ length: 12 }, (_, i) => ({ ...job, status: 'published', jobId: 12 * (query.pageNum - 1) + i + 1 }))
      rows[0].restMode = '5-2'
      rows[2].roomType = 'triple'
      rows[4].roomType = ''
      rows[5].roomType = 'single'
      return { rows, hasMore: query.pageNum === 1 }
    },
    absUrl: x => x, todayCn: () => '2026-12-13', toast() {}, bindShareAfterApply() {},
    apiSubmitApplication: async body => { sent.push(body); return { data: {appId: 10} } }
  })
  t.after(h.stop)
  await flushPage()
  assert.deepEqual([...h.run('cards.value.map(row => row.jobId)')], [6,7,8,9,10])
  assert.equal(h.run('cards.value[0].conditions'), '单人间 · 做四休一')
  h.run("toggle(cards.value[0]); cityOpen.value = true; pickCity('厦门')")
  await flushPage()
  assert.equal(h.run('cityOpen.value'), false)
  h.run("pickType('parttime')")
  await flushPage()
  await h.run('more()')
  h.run("pickCity('')")
  await flushPage()
  assert.deepEqual(requests.map(q => [q.cities, q.type, q.pageNum]), [
    ['平潭', 'volunteer', 1], ['厦门', 'volunteer', 1], ['厦门', 'parttime', 1], ['厦门', 'parttime', 2], [undefined, 'parttime', 1]
  ])
  assert.ok(requests.every(q => q.roomTypes === 'single,double' && q.restModes === '1-2,1-1,2-1,3-1,4-1' && q.gender === 'F'))
  h.run('submit()')
  assert.equal(sent.length, 0)
  await h.run('send()')
  assert.deepEqual(sent.map(row => row.jobId), [6])
})

test('一键多投进度入口缺条件时先取详情，失败不展示未筛选岗位', async t => {
  const requests = []
  let failed = true
  const h = runSetup('pages/jobs/components/multi-apply.vue', {
    ...multiApply, coordinatorCity, experience: {}, defineOptions() {}, defineEmits: () => () => {},
    defineProps: () => ({ job: { jobType: 'fulltime' }, jobId: 4 }), apiMyApplications: async () => ({ data: [] }),
    apiJobDetail: async () => failed ? {} : {data: { roomType: 'quad', restMode: '1-2' }},
    apiJobList: async query => { requests.push(query); return { rows: [] } }
  })
  t.after(h.stop)
  await flushPage()
  assert.equal(h.run('listState.value'), 'failed')
  assert.equal(requests.length, 0)
  failed = false
  await h.run('load()')
  assert.equal(requests[0].roomTypes, 'single,double,triple,quad')
  assert.equal(requests[0].restModes, '1-2')
})

test('一键多投城市弹层保留业务城市，支持拼音搜索与重试', async t => {
  let failed = true
  const h = runSetup('pages/jobs/components/multi-apply-city.vue', {
    ...cityModel, defineOptions() {}, defineEmits: () => () => {}, defineProps: () => ({ type: 'volunteer' }),
    loadJobCities: async () => { if (failed) throw Error('offline'); return [{name: '厦门'}, {name: '平潭'}] },
    loadJobCityDirectory: async () => ({all: [{name:'厦门', pinyin:'xiamen'}, {name:'平潭', pinyin:'pingtan'}, {name:'厦门镇'}]})
  })
  t.after(h.stop)
  await flushPage()
  assert.equal(h.run('state.value'), 'failed')
  failed = false
  await h.run('load()')
  assert.equal(h.run('options.value.length'), 2)
  h.run("keyword.value = 'xiamen'")
  assert.deepEqual([...h.run('options.value.map(item => item.name)')], ['厦门'])
})

test('多店投递中切换账号，已发的一笔结束后停止后续投递，旧报名也不会绑定到新账号', async (t) => {
  const experience = vue.reactive({account: {id: 1}}), sent = [], shares = []
  let finish
  const h = runSetup('pages/jobs/components/multi-apply.vue', {
    ...multiApply, experience, defineOptions() {}, defineProps: () => ({job:{}, jobId:4, submitTick:0}), defineEmits: () => () => {},
    apiSubmitApplication: body => { sent.push(body.jobId); return new Promise(resolve => { finish = resolve }) },
    bindShareAfterApply: (...args) => shares.push(args)
  })
  t.after(h.stop)
  const batch = h.run("runRows([makeRow({jobId:11}, {arrival:'2026-11-25',days:30}), makeRow({jobId:12}, {arrival:'2026-11-25',days:30})])")
  assert.deepEqual(sent, [11])
  experience.account = {id: 2}
  finish({data:{appId:401}})
  await batch
  assert.deepEqual(sent, [11])
  assert.deepEqual(shares, [])
})

test('报名页、同行页的 401 分支在弹自己的「去登录」之前同步标上 loginHandled', () => {
  for (const [rel, call] of [['pages/jobs/apply.vue', 'askLogin('], ['pages/jobs/team.vue', 'await modal(']]) {
    const s = src(rel)
    const at = s.indexOf('code === 401')
    assert.ok(at > 0, rel + ' 没有 401 分支')
    assert.equal(s.indexOf('code === 401', at + 1), -1, rel + ' 有多个 401 分支，请逐个检查')
    const end = s.indexOf(call, at)
    assert.ok(end > at, rel + ' 的 401 分支里没有 ' + call)
    const seg = s.slice(at, end).replace(/\/\/.*$/gm, '')   // 只看代码，不看注释
    assert.match(seg, /e\.loginHandled = true/, rel + '：401 时要标上 loginHandled')
    assert.doesNotMatch(seg, /\bawait\b/, rel + '：标记要在任何 await 之前（request.js 在下一轮宏任务里看这个标记）')
  }
})

test('岗位详情：胶囊短说法先跟服务端原因走，和红色提示条一致', (t) => {
  const h = runSetup('pages/jobs/detail.vue', { useScreen: () => vue.ref(1), experience: vue.reactive({ account: null }), absUrl: x => x })
  t.after(h.stop)
  const chip = (d) => {
    h.run('detail.value = ' + JSON.stringify(d))
    return JSON.parse(h.run('JSON.stringify([blockedShort.value, applyBlockedText.value])'))
  }
  const DEADLINE = '这个任务已过截止时间，不再接单'
  // 过了截止时间又满员：服务端原因是截止时间，胶囊不能写「名额已满」
  assert.deepEqual(chip({ jobType: 'online', status: 'published', acceptsApplication: false, applyClosedReason: DEADLINE, headcount: 3, hiredCount: 3 }), ['已过截止时间', DEADLINE])
  // 暂停中又过了截止时间：服务端原因同样是截止时间
  assert.deepEqual(chip({ jobType: 'online', status: 'paused', acceptsApplication: false, applyClosedReason: DEADLINE, headcount: 3, hiredCount: 1 }), ['已过截止时间', DEADLINE])
  // 服务端说名额已满（线上任务按进行中的接单人数算），胶囊也写名额已满
  assert.equal(chip({ jobType: 'online', status: 'published', acceptsApplication: false, applyClosedReason: '这个任务的名额已满，暂不接受报名', headcount: 3, hiredCount: 2 })[0], '名额已满')
  // 原来的几种照旧
  assert.equal(chip({ jobType: 'volunteer', status: 'paused', acceptsApplication: false, applyClosedReason: '该岗位暂停招聘中，暂不接受报名', headcount: 5, hiredCount: 2 })[0], '已暂停招聘')
  assert.equal(chip({ jobType: 'volunteer', status: 'published', acceptsApplication: true, headcount: 4, hiredCount: 4 })[0], '名额已满')
  assert.equal(chip({ jobType: 'volunteer', status: 'published', acceptsApplication: true, headcount: 5, hiredCount: 2 })[0], '')
})

test('员工从通知冷启动进入指定报名，切换身份后丢弃原报名和迟到的详情', async t => {
  const experience = vue.reactive({ account: null, mode: 'user' })
  // 这次打开前恢复过会话但网络失败，因此全局 restored 可以已经为 true。
  const loginState = vue.reactive({ restoring: true, restored: true })
  const grant = vue.ref(null)
  const pending = []
  let onLoad, onMounted, finishLogin
  const session = new Promise(resolve => { finishLogin = resolve })
  const h = runSetup('pages/staff/applications.vue', {
    experience, session: loginState, currentStaffStore: grant, staffStores: vue.computed(() => grant.value ? [grant.value] : []),
    hasStaffAccess: vue.computed(() => !!grant.value), staffCan: () => true,
    useScreen(_, hooks) { onLoad = hooks.onLoad; return vue.ref(1) },
    onMounted(fn) { onMounted = fn }, ensureSession: () => session, loadStaffPerms: async () => {},
    apiJobList: async () => ({ rows: [] }), apiStaffApplications: async () => ({ rows: [], total: 0 }),
    apiStaffApplicationDetail: appId => new Promise(resolve => pending.push({ appId, resolve })),
    releaseArrivalImages() {}
  })
  t.after(h.stop)
  onLoad({ storeId: '101', appId: '741' })
  const mounted = onMounted()
  experience.account = { id: 17 }
  grant.value = { storeId: 101, roleCode: 'manager' }
  experience.mode = 'staff'
  loginState.restoring = false
  loginState.restored = true
  finishLogin()
  await mounted
  assert.equal(pending.length, 1)
  assert.equal(pending[0].appId, 741)
  assert.equal(h.run('s.value'), 2)
  pending.shift().resolve({ data: { appId: 741, jobType: 'volunteer', status: 'onboarded' } })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.run('detail.value?.appId'), 741)

  for (const switchIdentity of [
    () => { grant.value = { storeId: 102, roleCode: 'manager' } },
    () => { experience.account = { id: 18 } },
    () => { experience.mode = 'user' },
    () => { experience.account = { id: 19 } },
    () => { experience.mode = 'staff' }
  ]) {
    const previous = h.run('openDetail({ appId: 741 })')
    assert.equal(pending.length, 1)
    switchIdentity()
    assert.equal(h.run('s.value'), 1)
    assert.equal(h.run('detail.value'), null)
    pending.shift().resolve({ data: { appId: 741, status: 'onboarded' } })
    await previous
    assert.equal(h.run('detail.value'), null)
  }
})

test('报名详情读简历失败时，重试说明指向这一屏真有的按钮', () => {
  const s = src('pages/staff/applications.vue')
  assert.doesNotMatch(s, /可点上方「刷新到店信息」/)
  assert.match(s, /s\.value === 2 \? '简历读取失败，可点下方「刷新到店信息」重新读取' : '简历读取失败，请回到报名详情点「刷新到店信息」重新读取'/)
  // 第 2 屏里「刷新到店信息」确实在经历记录下方
  const screen2 = /<template v-else-if="s === 2">[\s\S]*?<\/template>\n\n/.exec(s)[0]
  assert.ok(screen2.indexOf('经历记录') < screen2.indexOf('label="刷新到店信息"'))
})

test('招聘区原本是 CRLF 的后端文件仍是 CRLF', () => {
  for (const rel of ['controller/app/AppStaffExtController.java', 'ext/staff/KgTalentService.java', 'ext/staff/KgResumeShareService.java', 'ext/user/KgResumeService.java']) {
    const b = fs.readFileSync(path.join(JAVA, rel))
    let lf = 0, crlf = 0
    for (let i = 0; i < b.length; i++) if (b[i] === 10) { lf++; if (i > 0 && b[i - 1] === 13) crlf++ }
    assert.ok(lf > 0 && crlf === lf, `${rel}: ${crlf}/${lf} 行是 CRLF`)
  }
})

test('一键多投在空列表主动降低住宿和排班，恢复时移除不合条件的勾选，保留城市和性别', async t => {
  const notices=[], submitted=[], requests=[], job={jobType:'volunteer',city:'平潭',roomType:'single',restMode:'1-2'}
  const h=runSetup('pages/jobs/components/multi-apply.vue',{
    ...multiApply,coordinatorCity,experience:{},defineOptions(){},defineEmits:()=>()=>{},absUrl:x=>x,
    toast:msg=>notices.push([msg,h.run('picks.value.length')]),
    apiSubmitApplication:args=>submitted.push(args),
    defineProps:()=>({job,jobId:9,gender:'女',submitTick:0}),
    apiMyApplications:async()=>({data:[{jobId:3}]}),
    apiJobList:async params=>{
      requests.push(params)
      return {rows:[1,2,3,9].map(jobId=>({...job,jobId,roomType:jobId===2?'triple':'double',restMode:'2-1',status:'published'}))}
    }
  })
  t.after(h.stop)
  await flushPage()
  assert.equal(h.run('cards.value.length'),0)
  assert.equal(h.run('adjustable.value'),true)
  await h.run("setLimit('roomType','double')")
  assert.equal(h.run('cards.value.length'),0)
  await h.run("setLimit('restMode','2-1')")
  assert.equal(requests.at(-1).roomTypes,'single,double')
  assert.equal(requests.at(-1).restModes,'1-2,1-1,2-1')
  assert.deepEqual([...h.run('cards.value.map(item=>item.jobId)')],[1])
  h.run('toggle(cards.value[0])')
  await h.run("setLimit('roomType','')")
  assert.equal(requests.at(-1).roomTypes,undefined)
  assert.equal(h.run('cards.value.length'),2)
  assert.equal(h.run('picks.value.length'),1)
  // 放宽条件时保留勾选且不发提示，收紧条件只去掉不再符合的三人间。
  assert.deepEqual(notices,[])
  h.run('toggle(cards.value.find(item=>item.jobId===2))')
  assert.equal(h.run('picks.value.length'),2)
  await h.run("setLimit('roomType','double')")
  assert.deepEqual([...h.run('picks.value.map(row=>row.jobId)')],[1])
  assert.deepEqual(notices,[['已取消不符合当前要求的勾选',1]])
  await h.run('resetLimits()')
  assert.deepEqual(notices,[['已取消不符合当前要求的勾选',1],['已取消不符合当前要求的勾选',0]])
  assert.deepEqual(submitted,[])
  assert.equal(h.run('picks.value.length'),0)
  assert.equal(h.run('relaxed.value'),false)
  assert.equal(requests.at(-1).restModes,'1-2')
  assert.equal(requests.at(-1).roomTypes,'single')
  assert.ok(requests.every(q=>q.cities==='平潭' && q.gender==='F' && q.pageNum===1))
  assert.equal(job.roomType,'single')
  assert.equal(job.restMode,'1-2')
})

test('一键多投未填条件时也能展开两项，切换选项不提交、不改变原岗位', async t => {
  const job = { jobType: 'volunteer', city: '平潭', roomType: null, restMode: '' }
  const requests = []
  const h = runSetup('pages/jobs/components/multi-apply.vue', {
    ...multiApply, coordinatorCity, experience: {}, defineOptions() {}, defineEmits: () => () => {},
    defineProps: () => ({ job, jobId: 9, gender: '女', submitTick: 0 }),
    apiMyApplications: async () => ({data: []}),
    apiSubmitApplication: () => assert.fail('尚未确认，不可投递'),
    apiJobList: async q => { requests.push(q); return { rows: [] } }
  })
  t.after(h.stop)
  await flushPage()
  assert.deepEqual([...h.run('limitFields.value.map(field => field.label)')], ['不限','不限'])
  h.run("toggleLimit('roomType')")
  assert.deepEqual([...h.run('editingField.value.options.map(opt => opt.code)')], ['single','double','triple','quad',''])
  await h.run("setLimit('roomType','double')")
  assert.equal(h.run('editingField.value'), undefined)
  h.run("toggleLimit('restMode')")
  assert.equal(h.run('editingField.value.options.length'), 8)
  await h.run("setLimit('restMode','4-1')")
  assert.equal(requests.at(-1).roomTypes, 'single,double')
  assert.equal(requests.at(-1).restModes, '1-2,1-1,2-1,3-1,4-1')
  await h.run('resetLimits()')
  assert.equal(requests.at(-1).roomTypes, undefined)
  assert.equal(requests.at(-1).restModes, undefined)
  assert.equal(job.roomType, null)
  assert.equal(job.restMode, '')
})

test('审核进度重新打开一键多投，原条件读取失败重试前不降为不限', async t => {
  const job = { jobType:'volunteer', city:'长沙' }
  let reads = 0
  const requests = []
  const h = runSetup('pages/jobs/components/multi-apply.vue', {
    ...multiApply, coordinatorCity, experience: {}, defineOptions() {}, defineEmits: () => () => {},
    defineProps: () => ({job, jobId: 9, submitTick: 0}),
    apiMyApplications: async () => ({data: []}),
    apiJobDetail: async () => ({data: ++reads === 1 ? {} : {roomType: 'multi', restMode: '2-1'}}),
    apiJobList: async q => { requests.push(q); return {rows: []} }
  })
  t.after(h.stop)
  await flushPage()
  assert.equal(h.run('listState.value'), 'failed')
  assert.equal(requests.length, 0)
  await h.run('load()')
  assert.equal(requests[0].roomTypes, 'multi')
  assert.equal(requests[0].restModes, '1-2,1-1,2-1')
  h.run("toggleLimit('roomType')")
  assert.deepEqual([...h.run('editingField.value.options.map(opt => opt.text)')], ['多人间', '不限'])
  await h.run("setLimit('roomType','')")
  assert.equal(requests.at(-1).roomTypes, undefined)
  assert.equal(requests.at(-1).restModes, '1-2,1-1,2-1')
})

test('线下岗位详情使用公开名片，无城市鼠时不拿同城其他工作人员或大区经理代替', async t => {
  let count=0
  const props=vue.reactive({contact:{kind:'manager',name:'朵朵',avatar:'a.jpg',rating:4.5}})
  const path='pages/jobs/components/city-coordinator.vue'
  const h=runSetup(path,{
    defineOptions(){}, defineProps:()=>props, absUrl:x=>'https://test.example/'+x,
    apiCityCoordinator:async()=>{count++;return {data:{name:'其他人'}}}
  })
  t.after(h.stop)
  const {renderToString}=require('vue/server-renderer')
  const render=vue.compile(compiler.parse(src(path)).descriptor.template.content,{isCustomElement:()=>true})
  const card=()=>renderToString(vue.h({render,setup:()=>h.run('({contact:props.contact,hasMouse,rating,contactName,avatarError,absUrl})')}))
  assert.equal(h.run('contactName.value'),'城市鼠——朵朵')
  const html=await card()
  assert.match(html,/城市鼠——朵朵/)
  assert.match(html,/src="https:\/\/test.example\/a.jpg"/)
  assert.match(html,/4\.5 分/)
  h.run('avatarError.value=true')
  props.contact={kind:'manager',name:'小雨',avatar:'b.jpg'}
  await vue.nextTick()
  assert.equal(h.run('avatarError.value'),false)
  assert.equal(h.run('contactName.value'),'城市鼠——小雨')
  assert.match(await card(),/暂无评分/)
  for (const contact of [{kind:'city_lead',name:'大区经理'}, {kind:'service'},undefined]) {
    props.contact=contact
    assert.equal(h.run('contactName.value'),'袋鼠官方客服')
    const fallback=await card()
    assert.match(fallback,/袋鼠官方客服/)
    assert.doesNotMatch(fallback,/城市鼠——|大区经理|coordinator__rating/)
  }
  assert.equal(count,0)
  const tpl=src('pages/jobs/detail.vue')
  assert.ok(tpl.indexOf('class="sp-stats__row"') < tpl.indexOf('class="sp-card sp-location"'))
  assert.match(tpl, /:contact="detail.jobCoordinator"/)
})
