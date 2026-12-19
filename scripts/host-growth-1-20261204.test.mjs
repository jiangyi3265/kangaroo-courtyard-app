// 2026-12-04 主人：换工主理人成长体系·第一批（小程序这边）。node --test，不需要构建、不发请求。
// 守住这几件事：
//   ① 采访：换工主理人在员工端「店铺采访上传」提交，视频按 kind=interview 分段上传（5 分钟、300MB 以内）；店铺页没有已审核的采访就不显示采访那一块
//   ② 投诉：岗位详情不再展示投诉按钮，历史投诉页和员工处理流程仍可用。
//   ③ 写评价：岗位评价的待评价项带 host 时，要给当地主理人打 1–5 星，随评价一起提交 hostStars / hostComment
//   ④ 活动场地：换工主理人 / 城市负责人办活动只能选名下的店（带出地址、联系人、专属价），或报备特殊场地；其他身份照旧
//   · 新接口都写在分包自己的 js 里，不进 common/api.js（主包只剩十来 KB）；用户看得到的字里不写内部岗位名
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(path.join(APP, 'package.json'))
const compiler = require('@vue/compiler-sfc'), vue = require('vue')
const FORM = await import(pathToFileURL(path.join(APP, 'common/activity-form.js')).href)
const SP = await import(pathToFileURL(path.join(APP, 'pages/jobs/store-page.js')).href)
const src = (rel) => fs.readFileSync(path.join(APP, rel), 'utf8').replace(/\r\n/g, '\n')
const plain = (v) => JSON.parse(JSON.stringify(v))
const flush = () => new Promise(resolve => setImmediate(resolve))

/** 页面的 script setup 放进沙箱跑：导入先给永远不返回的函数，再用 stubs 覆盖用到的 */
function runSetup(rel, stubs) {
  const d = compiler.parse(src(rel), { filename: rel }).descriptor
  const source = d.scriptSetup.content
  const ast = compiler.babelParse(source, { sourceType: 'module' })
  const body = ast.program.body.filter(n => n.type !== 'ImportDeclaration').map(n => source.slice(n.start, n.end)).join('\n')
  const sandbox = { console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {} }
  for (const n of ast.program.body.filter(n => n.type === 'ImportDeclaration')) for (const s of n.specifiers) sandbox[s.local.name] = () => new Promise(() => {})
  Object.assign(sandbox, { ref: vue.ref, computed: vue.computed, watch: vue.watch, reactive: vue.reactive, onLoad() {}, onShow() {}, onHide() {}, onUnload() {}, onUnmounted() {}, onPullDownRefresh() {}, defineExpose() {} }, stubs)
  vm.createContext(sandbox)
  const scope = vue.effectScope()
  scope.run(() => vm.runInContext(body, sandbox, { filename: rel + ':script-setup' }))
  return { run: code => vm.runInContext(code, sandbox), stop: () => scope.stop(), template: d.template.content }
}

/** 普通 js 模块（去掉 import、export 关键字）放进沙箱跑，拿出导出的名字 */
function runModule(rel, stubs) {
  const source = src(rel)
  const ast = compiler.babelParse(source, { sourceType: 'module' })
  const names = []
  const parts = []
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

// ---------------------------------------------------------------- 通用
test('新页面登记在分包里；新接口不进 common/api.js；用户看得到的字里不写内部岗位名', () => {
  const pages = JSON.parse(src('pages.json').replace(/^\s*\/\/.*$/mg, ''))
  const sub = (root) => pages.subPackages.find(p => p.root === root).pages.map(p => p.path)
  assert.ok(sub('pages/staff').includes('store-interview'))
  assert.ok(sub('pages/staff').includes('complaints'))
  assert.ok(sub('pages/jobs').includes('complaint'))
  assert.ok(!pages.pages.some(p => /complaint|store-interview/.test(p.path)), '不进主包')
  const api = src('common/api.js')
  assert.doesNotMatch(api, /store-interviews|\/complaints|activity-venues/)
  for (const rel of ['pages/jobs/complaint.vue', 'pages/profile/review.vue']) {
    const d = compiler.parse(src(rel)).descriptor
    const shown = d.template.content.replace(/<!--[\s\S]*?-->/g, '') + d.scriptSetup.content.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n')
    assert.doesNotMatch(shown, /换工主理人|城市负责人|小院主理人/, rel)
  }
})

// ---------------------------------------------------------------- ① 采访
test('① 采访：视频检查 5 分钟 / 300MB / mp4 mov；上传按 kind=interview；接口只取 data；状态胶囊', async () => {
  const calls = []
  const m = runModule('pages/staff/host-api.js', {
    get: (url, params) => { calls.push(['get', url, params]); return Promise.resolve({ code: 200, data: { url, params } }) },
    post: (url, body) => { calls.push(['post', url, body]); return Promise.resolve({ code: 200, data: { ok: true } }) },
    VIDEO_EXTS: ['mp4', 'mov'], extOf: (n) => String(n).split('.').pop().toLowerCase(),
    pickVideo: async () => null, uploadVideoParts: async () => ({}), uploadThumb: async () => ''
  })
  const ok = { path: 'a.mp4', name: 'a.mp4', size: 10 * 1024 * 1024, duration: 120 }
  assert.equal(m.interviewVideoProblem(ok), '')
  assert.match(m.interviewVideoProblem({ ...ok, size: 301 * 1024 * 1024 }), /300MB/)
  assert.match(m.interviewVideoProblem({ ...ok, duration: 300.2 }), /5 分钟/, '和服务端一样，超过 300 秒就不行')
  assert.match(m.interviewVideoProblem({ ...ok, name: 'a.avi', path: 'a.avi' }), /mp4/)
  assert.match(m.interviewVideoProblem({ ...ok, size: 0 }), /空/)
  assert.match(m.interviewVideoProblem({ ...ok, duration: 0 }), /没读到视频时长/, '时长 0 服务端登记会拒，先说清楚')
  assert.match(m.interviewVideoProblem({ ...ok, duration: undefined }), /没读到视频时长/)
  assert.match(m.interviewVideoProblem(null), /没有选到/)

  let uploaded = null
  const r = await m.chooseAndUploadInterview(() => {}, {
    pick: async () => ({ ...ok, duration: 179.6, thumb: 't.jpg' }),
    upload: async (v) => { uploaded = v; return { url: '/profile/video/i.mp4' } },
    thumb: async (t) => '/profile/upload/' + t
  })
  assert.equal(uploaded.kind, 'interview', '服务端按 kind=interview 放宽到 5 分钟')
  assert.deepEqual(plain(r), { url: '/profile/video/i.mp4', cover: '/profile/upload/t.jpg', seconds: 180 })
  assert.equal(await m.chooseAndUploadInterview(() => {}, { pick: async () => null }), null, '取消不报错')
  const short = await m.chooseAndUploadInterview(() => {}, { pick: async () => ({ ...ok, duration: 0.4 }), upload: async () => ({ url: '/v.mp4' }), thumb: async () => '' })
  assert.equal(short.seconds, 1, '和服务端一样向上取整，0.4 秒不能变成 0')
  await assert.rejects(m.chooseAndUploadInterview(() => {}, { pick: async () => ({ ...ok, duration: 400 }) }), /5 分钟/)

  assert.deepEqual(plain(await m.apiInterviewStores()), { url: '/app/staff/store-interviews' })
  await m.apiWithdrawInterview(8)
  await m.apiComplaintProgress(3, { note: 'x', resolved: true })
  assert.deepEqual(calls.slice(1).map(c => c[1]), ['/app/staff/store-interviews/8/withdraw', '/app/staff/complaints/3/progress'])

  assert.equal(m.interviewChip({ latest: { status: 'pending' } }).text, '审核中')
  assert.equal(m.interviewChip({ latest: { status: 'rejected' } }).text, '被驳回')
  assert.equal(m.interviewChip({ hasInterview: true, latest: { status: 'approved' } }).text, '已展示')
  assert.equal(m.interviewChip({ hasInterview: false, latest: null }).text, '未上传')
})

test('① 采访页：奖励按每家店、按服务端算好的领奖资格显示；同事传的在审核时没有撤回钮', () => {
  const t = compiler.parse(src('pages/staff/store-interview.vue')).descriptor.template.content
  assert.match(t, /v-if="rewardDue\(s\) && rewardOf\(s\) > 0"/)
  assert.match(t, /s\.latest\.status === 'pending' && s\.latest\.canWithdraw/)
  assert.match(t, /同事传的采访正在审核/)
  assert.doesNotMatch(t, /自动发 \{\{ reward \}\} 元/)
  assert.doesNotMatch(t, /每家店只奖一次/, '「每店只奖一次」后台能关，页面不写死')
  const h = runSetup('pages/staff/store-interview.vue', {})
  assert.equal(h.run('rewardDue({ rewardDue: true, hasInterview: true })'), true, '开关关了，已展示的店再通过也发')
  assert.equal(h.run('rewardDue({ rewardDue: false, hasInterview: false })'), false, '领过的店不写金额')
  assert.equal(h.run('rewardDue({ hasInterview: false })'), true, '老服务器没这个字段，按没展示过估')
  assert.equal(h.run('rewardDue({ hasInterview: true })'), false)
  h.stop()
})

function interviewSession() {
  const currentStaffStore = vue.ref({ storeId: 5, roleCode: 'manager', active: true })
  return {
    currentStaffStore, getMessageScopeKey: () => 'manager:' + currentStaffStore.value.storeId,
    pendingStaffScope: grant => grant.storeId == null, ensureSession: async () => currentStaffStore.value
  }
}

test('① 采访页：说明弹窗点「取消」不提交；留空点确定照常提交；超过 100 字带原文再问', async () => {
  const sent = [], toasts = [], answers = []
  const session = interviewSession()
  const h = runSetup('pages/staff/store-interview.vue', {
    ...session,
    chooseAndUploadInterview: async () => ({ url: '/profile/video/i.mp4', cover: '', seconds: 60 }),
    apiSubmitInterview: async (b) => { sent.push(plain(b)) }, apiInterviewStores: async () => ({ stores: [] }),
    prompt: async (title, o) => { answers.push([title, o.value]); return answers.queue.shift() },
    toast: m => toasts.push(m), errText: (e, d) => d, uni: { showModal() {} }
  })
  await h.run('load()')
  answers.queue = [null]
  await h.run('upload({ storeId: 5 })')
  assert.equal(sent.length, 0, '取消就不提交')
  assert.match(toasts.at(-1), /已取消/)
  answers.queue = ['']
  await h.run('upload({ storeId: 5 })')
  assert.deepEqual(sent, [{ storeId: 5, video: '/profile/video/i.mp4', cover: '', seconds: 60, note: '' }])
  answers.length = 0
  answers.queue = ['长'.repeat(101), '短一点']
  await h.run('upload({ storeId: 5 })')
  assert.equal(sent.at(-1).note, '短一点')
  assert.match(answers[1][0], /最多 100 字（现在 101 字）/)
  assert.equal(answers[1][1], '长'.repeat(101), '带着原文再问，不悄悄截掉')
  answers.queue = ['已切换']
  const upload = h.run('upload({ storeId: 5 })')
  session.currentStaffStore.value = { storeId: 8, roleCode: 'manager', active: true }
  await h.run('load()')
  await upload
  assert.equal(sent.length, 2, '切换身份不能提交之前的门店')
  assert.match(toasts.at(-1), /身份已变化/)
  h.stop()
})

test('① 店铺页：没有已审核的采访就不显示采访那一块（换宿、兼职全职两种版式）', () => {
  assert.match(src('pages/jobs/detail.vue'), /<view v-if="interview" class="sp-video"/)
  assert.doesNotMatch(src('pages/jobs/detail.vue'), /v-if="isVolunteer \|\| interview"/)
  const pt = src('pages/jobs/components/parttime-detail.vue')
  assert.match(pt, /<view v-if="m\.interview \|\| filmSlots\.length" class="pt-film">/)
  assert.doesNotMatch(compiler.parse(pt).descriptor.template.content, /pt-film__empty/, '没有采访时不再画「采访待补充」占位')
})

// ---------------------------------------------------------------- ② 投诉
test('② 保障行保留平台协助和营业执照，调解链接需显式开启，不展示店铺投诉', () => {
  const rows = SP.assuranceRows({ insured: true, licenseImage: 'license.jpg', complain: true })
  assert.deepEqual(plain(rows.find(r => r.key === 'help')), { key: 'help', k: '平台协助', v: '服务期间遇到问题，可联系袋鼠平台协调处理' })
  assert.equal(rows.find(r => r.key === 'license').link, '查看营业执照')
  assert.equal(SP.assuranceRows({ mediation: true }).find(r => r.key === 'help').link, '评价与调解')
  assert.doesNotMatch(src('pages/jobs/detail.vue'), /投诉这家店|\/pages\/jobs\/complaint/)
  assert.match(src('pages/jobs/components/parttime-detail.vue'), /:aria-label="row\.link" hover-class="k-press" @click="emit\('assurance', row\)"/)
})

test('② 用户投诉页：先选类别、经过 1–500 字、电话选填（手机座机都行，和服务端同一条）；提交到这家店的投诉接口', async () => {
  const posts = [], toasts = [], modals = []
  const h = runSetup('pages/jobs/complaint.vue', {
    experience: { account: { id: 1 } }, ensureSession: async () => {},
    get: async () => ({ data: [] }), post: async (url, body) => { posts.push([url, plain(body)]); return { data: { complaintId: 1 } } },
    toast: m => toasts.push(m), modal: async (t) => { modals.push(t); return { confirm: true } }, errText: (e, d) => (e && e.message) || d, go() {}, R: { login: '/pages/auth/login' }
  })
  h.run('storeId.value = 9')
  await h.run('submit()'); assert.match(toasts.at(-1), /选一下/)
  h.run("category.value = '收费问题'; content.value = '   '")
  await h.run('submit()'); assert.match(toasts.at(-1), /说说经过/)
  h.run("content.value = '乱收费'; contact.value = '12'")
  await h.run('submit()'); assert.match(toasts.at(-1), /格式不对/)
  h.run("contact.value = '0592-1234567'; pics.value = [{ url: '/profile/upload/a.jpg', img: 'x' }]")
  await h.run('submit()')
  assert.deepEqual(posts, [['/app/stores/9/complaints', { category: '收费问题', content: '乱收费', images: ['/profile/upload/a.jpg'], contact: '0592-1234567' }]])
  assert.equal(modals[0], '投诉已提交')
  assert.equal(h.run('content.value'), '', '提交后清空表单')
  assert.doesNotMatch(h.template, /小时内会有人联系你|用你登录的手机号/, '回复时限按城市规则，以每条的截止时间为准；不留电话就没法回拨')
  assert.match(h.template, /最晚 \{\{ String\(m\.dueTime\)/)
  h.stop()
})

test('② 用户投诉页：登录恢复完才读「我提交过的」；读失败留着原来的列表、给重试', async () => {
  let fail = false, gets = 0
  const hooks = {}
  const h = runSetup('pages/jobs/complaint.vue', {
    experience: { account: { id: 1 } }, ensureSession: async () => {},
    onLoad: (fn) => { hooks.load = fn }, onShow: (fn) => { hooks.show = fn },
    get: async () => { gets++; if (fail) throw new Error('x'); return { data: [{ complaintId: 1, status: 'new', dueTime: '2026-12-06 10:00:00' }] } }
  })
  hooks.show()
  assert.equal(gets, 0, '第一次 onShow 可能比登录恢复早，先不读')
  await hooks.load({ storeId: '9' }); await flush()
  assert.equal(gets, 1)
  assert.equal(h.run('mine.value.length'), 1)
  fail = true
  hooks.show(); await flush()
  assert.equal(h.run('mineError.value'), true)
  assert.equal(h.run('mine.value.length'), 1, '读失败不清空')
  h.stop()
})

test('② 员工端投诉处理：写进展 / 标记解决都要写一句；取消不提交', async () => {
  const sent = [], toasts = []
  let answer = null
  const h = runSetup('pages/staff/complaints.vue', {
    apiStaffComplaints: async (st) => ({ rows: [{ complaintId: 4, status: 'new', overdue: true }], openCount: 1, overdueCount: 1 }),
    apiComplaintProgress: async (id, body) => { sent.push([id, plain(body)]) },
    COMPLAINT_STATUS: { new: { text: '待处理', tone: 'pending' } },
    prompt: async () => answer, confirm: async () => true, toast: m => toasts.push(m), errText: (e, d) => d, absUrl: x => x
  })
  await h.run('load()')
  assert.equal(h.run('openCount.value'), 1)
  assert.equal(h.run('overdueCount.value'), 1)
  await h.run('progress(rows.value[0], false)')
  assert.equal(sent.length, 0, '取消不提交')
  answer = '   '
  await h.run('progress(rows.value[0], true)')
  assert.equal(sent.length, 0); assert.match(toasts.at(-1), /写一句/)
  answer = '已电话联系，店家退还 30 元'
  await h.run('progress(rows.value[0], true)')
  assert.deepEqual(sent, [[4, { note: '已电话联系，店家退还 30 元', resolved: true }]])
  answer = '记'.repeat(400)
  await h.run('progress(rows.value[0], false)')
  assert.equal(sent.at(-1)[1].note.length, 400, '500 字以内原样提交，不截成 300')
  h.stop()
})

test('② 员工端投诉：服务端给的 0 就是 0；回复过的历史超时只标「曾超时」，不再催', async () => {
  let resp = { rows: [{ complaintId: 4, status: 'handling', overdue: true, dueTime: '2026-12-04 10:00:00' }], openCount: 1, overdueCount: 0 }
  const h = runSetup('pages/staff/complaints.vue', {
    apiStaffComplaints: async () => resp, COMPLAINT_STATUS: {}, prompt: async () => null, confirm: async () => true, toast() {}, errText: (e, d) => d, absUrl: x => x
  })
  await h.run('load()')
  assert.equal(h.run('overdueCount.value'), 0, '已经回复过的不算「超时没回复」')
  assert.match(h.template, /c\.status === 'new' \? '已超时' : '曾超时'/)
  assert.match(h.template, /v-if="c\.dueTime && c\.status === 'new'"/)
  h.run("tab.value = 'all'")
  resp = { rows: [{ complaintId: 4, status: 'resolved' }], openCount: 0, overdueCount: 0 }
  await h.run('load()')
  assert.equal(h.run('openCount.value'), 0, '「全部」页签也按服务端的 0 清掉角标')
  let asked = 0
  const h2 = runSetup('pages/staff/complaints.vue', {
    apiStaffComplaints: async () => resp, apiComplaintProgress: async () => {}, COMPLAINT_STATUS: {}, confirm: async () => true, toast() {}, errText: (e, d) => d, absUrl: x => x,
    prompt: async (title, o) => { asked++; return asked === 1 ? '字'.repeat(501) : (asked === 2 ? (globalThis.__second = [title, o.value], null) : null) }
  })
  await h2.run('progress({ complaintId: 4, status: \'new\' }, false)')
  assert.match(globalThis.__second[0], /最多 500 字（现在 501 字）/)
  assert.equal(globalThis.__second[1].length, 501, '超了带原文再问一次')
  h.stop(); h2.stop()
})

// ---------------------------------------------------------------- ③ 给当地主理人打分
test('③ 写评价：岗位评价带 host 时必须给当地主理人打分，随评价提交 hostStars / hostComment；没有 host 不带', async () => {
  const submitted = [], toasts = []
  const h = runSetup('pages/profile/review.vue', {
    useScreen: () => vue.ref(1), apiWriteReview: async b => { submitted.push(plain(b)); return { data: {} } }, toast: m => toasts.push(m), replace() {}, setTimeout() {}
  })
  h.run("target.value = { bizType: 'application', bizId: 12, host: { userId: 7, name: '阿东', avatar: '' } }; resetQuestions('application')")
  assert.equal(h.run('!!host.value'), true)
  h.run("questions.value.forEach(q => { q.stars = 5 })")
  await h.run('submitReview()')
  assert.equal(submitted.length, 0); assert.equal(toasts.at(-1), '给当地主理人打个分吧')
  h.run("setHostStar(4); hostComment.value = ' 很负责 '")
  await h.run('submitReview()')
  assert.equal(submitted[0].hostStars, 4)
  assert.equal(submitted[0].hostComment, '很负责')
  assert.deepEqual(submitted[0].dims, [5, 5, 5, 5])
  // 换一笔订单要清掉上一笔的主理人打分
  h.run("resetQuestions('application')")
  assert.equal(h.run('hostStars.value'), 0)
  // 住宿评价、没有负责人的岗位都不带
  h.run("submitting.value = false; target.value = { bizType: 'application', bizId: 13 }; resetQuestions('application'); questions.value.forEach(q => { q.stars = 3 })")
  await h.run('submitReview()')
  assert.equal('hostStars' in submitted[1], false)
  h.run("submitting.value = false; target.value = { bizType: 'stay_order', bizId: 3, host: { userId: 7 } }; resetQuestions('stay_order'); questions.value.forEach(q => { q.stars = 3 })")
  assert.equal(h.run('host.value'), null, '只有换工（application）评价才给主理人打分')
  await h.run('submitReview()')
  assert.equal('hostStars' in submitted[2], false)
  h.stop()
})

// ---------------------------------------------------------------- ④ 活动场地
const VENUES = { stores: [
  { storeId: 5, storeName: '海边小店', address: '平潭县海坛路 1 号', latitude: 25.5, longitude: 119.7, contactName: '阿珍', contactPhone: '13800000001', exclusivePrice: '义工价每人 50 元', opType: 'direct' },
  { storeId: 6, storeName: '山里民宿', address: '', latitude: null, longitude: null, contactName: '', contactPhone: '', exclusivePrice: '', opType: 'partner' }
], specialRule: '户外/非固定场地活动计入活动指标，但不算合作店活动。' }
// more(s, log)：再加 / 覆盖几个桩（第十轮用它拿到页面的 onLoad）
function activities(roleCode, venuesApi, more) {
  const log = { created: [], toasts: [], scrolls: [], alerts: [] }
  const s = vue.ref(1)
  const h = runSetup('pages/staff/activities.vue', {
    useScreen: () => s, ensureSession: async () => {}, hasStaffAccess: { value: true }, currentStaffStoreId: () => 5, currentStaffStore: { value: { storeId: 5, storeName: '海边小店', roleCode } }, merchantStaff: { value: false },
    shiftDate: () => '2026-12-08', todayCn: () => '2026-12-04', staffCan: () => true, toast: m => log.toasts.push(m), back() {}, go() {}, errText: (e, d) => d, absUrl: x => x, pad2: x => String(x).padStart(2, '0'), confirm: async () => true,
    alert: async (t) => log.alerts.push(t), pickPaged: async () => 1, scrollToField: x => log.scrolls.push(x), lockPageScroll() {}, modal: async () => ({ confirm: true }),
    apiActivityVenues: venuesApi, offerDraft: async () => {},
    apiStaffCreateActivity: async (storeId, p) => { log.created.push([storeId, plain(p)]); return { data: { activityId: 77, message: '已提交' } } },
    apiStaffActivities: async () => ({ data: { rows: [], counts: {} } }),
    uni: { getSystemInfoSync: () => ({ windowWidth: 375 }), getStorageSync: () => globalThis.__draft || '', setStorageSync() {}, removeStorageSync() { globalThis.__draft = '' } },
    ...FORM,
    ...(more ? more(s, log) : {})
  })
  return { ...h, log, s }
}

test('④ 换工主理人办活动：默认选当前这家店，带出地址、联系人、专属价；提交带 venueType=store + 门店编号', async () => {
  const h = activities('manager', async () => VENUES)
  await h.run('newActivity()'); await flush()
  assert.equal(h.run('venueOn.value'), true)
  assert.equal(h.run('venueType.value'), 'store')
  assert.equal(h.run('venueStoreId.value'), 5)
  assert.equal(h.run('place.value'), '海边小店')
  assert.deepEqual(plain(h.run('meet.value')), { latitude: 25.5, longitude: 119.7 })
  assert.equal(h.run('venueStore.value.exclusivePrice'), '义工价每人 50 元')
  h.run("title.value = '海边捡贝壳'")
  await h.run('submit()')
  const p = h.log.created[0][1]
  assert.equal(p.venueType, 'store'); assert.equal(p.venueStoreId, 5)
  assert.equal('specialRoute' in p, false)
  // 下拉换一家
  await h.run('pickVenueStore()')
  assert.equal(h.run('venueStoreId.value'), 6)
  assert.equal(h.run('place.value'), '山里民宿')
  assert.equal(h.run('meet.value'), null, '门店没标坐标就不带集合点')
  h.stop()
})

test('④ 收费说明跟着选的店走：直营店在线付，别的店到场付；修改时换了店按新店说，没换照原来的', async () => {
  const h = activities('manager', async () => VENUES)
  await h.run('newActivity()'); await flush()
  h.run("feeKind.value = 'paid'")
  assert.equal(h.run('feeHint.value'), '报名时在线付款', '直营店')
  h.run('venueStoreId.value = 6')
  assert.equal(h.run('feeHint.value'), '报名的人到场付给门店，平台不代收')
  h.stop()
  const e = activities('manager', async () => VENUES)
  e.run("d.value = { activityId: 51, storeId: 5, venueType: 'store', venueStoreId: 5, title: '收费课', place: '海边小店', startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00', capacity: 20, feeFen: 8800, feeMode: 'online', count: 0 }")
  await e.run('editActivity()'); await flush()
  assert.equal(e.run('feeHint.value'), '报名时在线付款')
  await e.run('pickVenueStore()')
  assert.equal(e.run('feeHint.value'), '报名的人到场付给门店，平台不代收', '换到非直营店，服务端改成到场付')
  e.stop()
})

test('④ 特殊场地报备：地点 + 路线 + 风险预案都要填，人数按招募人数；提交带 venueType=special', async () => {
  const h = activities('city_lead', async () => VENUES)
  await h.run('newActivity()'); await flush()
  h.run("title.value = '江边徒步'; setVenueType('special')")
  assert.equal(h.run('place.value'), '', '换到特殊场地清掉门店地点')
  assert.equal(h.run('meet.value'), null)
  await h.run('submit()')
  assert.equal(h.log.created.length, 0); assert.match(h.log.toasts.at(-1), /活动地点/)
  h.run("place.value = '闽江公园北门'")
  await h.run('submit()')
  assert.equal(h.log.created.length, 0); assert.match(h.log.toasts.at(-1), /路线和风险预案/)
  assert.equal(h.log.scrolls.at(-1), '#af-special')
  h.run("specialRoute.value = '北门集合，沿江走到三县洲大桥'; specialRisk.value = '下雨改期；两名工作人员押队'; people.value = '15'")
  await h.run('submit()')
  const p = h.log.created[0][1]
  assert.deepEqual([p.venueType, p.specialRoute, p.specialPeople, p.specialRisk], ['special', '北门集合，沿江走到三县洲大桥', 15, '下雨改期；两名工作人员押队'])
  assert.equal('venueStoreId' in p, false)
  h.stop()
})

test('④ 名下没有店：默认特殊场地；选合作店时提示改用报备', async () => {
  const h = activities('manager', async () => ({ stores: [] }))
  await h.run('newActivity()'); await flush()
  assert.equal(h.run('venueType.value'), 'special')
  h.run("setVenueType('store'); title.value = 'x'")
  await h.run('submit()')
  assert.match(h.log.toasts.at(-1), /特殊场地报备/)
  await h.run('pickVenueStore()')
  assert.equal(h.log.alerts.at(-1), '名下还没有可选的店')
  h.stop()
})

test('④ 店家、小院主理人照旧：不调场地接口、不带 venueType；老服务器没有场地接口也照旧', async () => {
  let called = 0
  const keeper = activities('keeper', async () => { called++; return VENUES })
  await keeper.run('newActivity()'); await flush()
  assert.equal(called, 0)
  assert.equal(keeper.run('venueOn.value'), false)
  assert.equal(keeper.run('place.value'), '海边小店', '默认地点还是本店名')
  keeper.run("title.value = '手作'")
  await keeper.run('submit()')
  assert.equal('venueType' in keeper.log.created[0][1], false)
  keeper.stop()
  // 老服务器没有这个接口：Spring 回 404（JSON 里 status: 404，没有业务 code）
  const old = activities('manager', async () => { throw Object.assign(new Error('请求失败'), { code: undefined, data: { status: 404 } }) })
  await old.run('newActivity()'); await flush()
  assert.equal(old.run('venueOn.value'), false)
  assert.equal(old.run('venueFail.value'), false)
  old.run("title.value = '手作'")
  await old.run('submit()')
  assert.equal('venueType' in old.log.created[0][1], false)
  old.stop()
})

test('④ 场地接口临时出错（503、断网）：不退回旧表单，提交拦住，点「重试」读到后照常选店', async () => {
  let down = true
  const h = activities('manager', async () => { if (down) throw Object.assign(new Error('服务暂时不可用'), { code: 503 }); return VENUES })
  await h.run('newActivity()'); await flush()
  assert.equal(h.run('venueOn.value'), false)
  assert.equal(h.run('venueFail.value'), true)
  assert.match(h.template, /v-else-if="venueLoading \|\| venueFail" id="af-place"[^>]*@click="retryVenues"/)
  h.run("title.value = '手作'")
  await h.run('submit()')
  assert.equal(h.log.created.length, 0, '不能按旧表单建出不带场地的活动')
  assert.match(h.log.toasts.at(-1), /没读到/)
  await h.run('retryVenues()')
  assert.match(h.log.toasts.at(-1), /还是没读到/)
  down = false
  await h.run('retryVenues()')
  assert.equal(h.run('venueOn.value'), true)
  assert.equal(h.run('venueType.value'), 'store')
  assert.equal(h.run('venueStoreId.value'), 5)
  await h.run('submit()')
  assert.equal(h.log.created[0][1].venueType, 'store')
  h.stop()
  // 读取中也不能提交
  const slow = activities('manager', () => new Promise(() => {}))
  slow.run('newActivity()'); await flush()
  assert.equal(slow.run('venueLoading.value'), true)
  assert.equal(slow.run('formErrors().place'), '可选的合作店还在读取，请稍等')
  slow.stop()
})

test('④ 修改旧活动（没有场地类型）：没人报名要补选场地；已有人报名地点锁着，照常改别的', async () => {
  const h = activities('manager', async () => VENUES)
  h.run("d.value = { activityId: 31, title: '旧活动', place: '朋友开的店', startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00', capacity: 20, feeFen: 0, count: 0 }")
  await h.run('editActivity()'); await flush()
  assert.equal(h.run('s.value'), 2)
  assert.equal(h.run('venueLegacy.value'), false)
  assert.equal(h.run('venueType.value'), '')
  assert.equal(h.run('formErrors().place'), '请选择活动场地：合作店或特殊场地报备')
  await h.run('submit()')
  assert.equal(h.log.created.length, 0)
  assert.equal(h.log.scrolls.at(-1), '#af-place')
  h.stop()
  const booked = activities('manager', async () => VENUES)
  booked.run("d.value = { activityId: 32, title: '旧活动', place: '朋友开的店', startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00', capacity: 20, feeFen: 0, count: 3 }")
  await booked.run('editActivity()'); await flush()
  assert.equal(booked.run('venueLegacy.value'), true)
  assert.equal(booked.run('place.value'), '朋友开的店')
  assert.deepEqual(plain(booked.run('formErrors()')), {})
  booked.stop()
  // 已经选过合作店、有人报名：不能换店（服务端也拦），别的照常改
  const store = activities('manager', async () => VENUES)
  store.run("d.value = { activityId: 33, storeId: 5, venueType: 'store', venueStoreId: 5, title: '合作店活动', place: '海边小店', startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00', capacity: 20, feeFen: 0, count: 2 }")
  await store.run('editActivity()'); await flush()
  assert.equal(store.run('venueBooked.value'), true)
  assert.equal(store.run('venueLegacy.value'), false)
  await store.run('pickVenueStore()')
  assert.equal(store.run('venueStoreId.value'), 5, '有人报名不能换店')
  assert.match(store.log.toasts.at(-1), /不能再换/)
  store.run("setVenueType('special')")
  assert.equal(store.run('venueType.value'), 'store')
  assert.match(store.template, /<view v-if="!venueBooked" class="fc-seg fc-seg--2">/)
  store.stop()
})

test('④ 特殊场地报备的活动是草稿：详情只给状态说明；场地核准后一键「提交发布」', async () => {
  const edited = []
  const h = activities('manager', async () => VENUES)
  h.run("apiStaffEditActivity = async (id, p) => { globalThis.__edited = [id, JSON.parse(JSON.stringify(p))]; return { data: { activityId: id, status: 'pending', message: '已提交平台审核' } } }")
  h.run("d.value = { activityId: 40, status: 'draft', venueType: 'special', venueStatus: 'pending', title: '江边徒步', place: '闽江公园北门', specialRoute: '北门集合', specialRisk: '下雨改期', startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00', capacity: 15, feeFen: 0, count: 0 }")
  assert.equal(h.run('underReview.value'), true, '草稿不出成员、签到这些格子')
  assert.match(h.run('reviewTip.value'), /等总部核准/)
  assert.equal(h.run('venueApproved.value'), false)
  h.run("d.value = { ...d.value, venueStatus: 'rejected', venueNote: '路线太长' }")
  assert.match(h.run('reviewTip.value'), /没有核准：路线太长/)
  h.run("d.value = { ...d.value, venueStatus: 'approved', venueNote: '' }")
  assert.equal(h.run('venueApproved.value'), true)
  h.run("apiStaffActivity = async (id) => ({ data: { ...d.value } })")
  h.s.value = 4
  await h.run('submitApproved()'); await flush()
  const [id, p] = h.run('globalThis.__edited')
  assert.equal(id, 40)
  assert.deepEqual([p.venueType, p.place, p.specialRoute, p.specialRisk, p.specialPeople, p.capacity], ['special', '闽江公园北门', '北门集合', '下雨改期', 15, 15])
  assert.equal(h.run('s.value'), 4)
  h.stop()
})

test('④ 一键「提交发布」：先重新读详情；本机还有这场的草稿就只打开修改页，不把草稿直接发出去', async () => {
  const h = activities('manager', async () => VENUES)
  h.run("globalThis.__edited = null; apiStaffEditActivity = async (id, p) => { globalThis.__edited = [id, p]; return { data: { activityId: id } } }")
  const base = "{ activityId: 41, status: 'draft', venueType: 'special', venueStatus: 'approved', title: '江边徒步', place: '闽江公园北门', specialRoute: '路线 A', specialRisk: '预案 A', startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00', capacity: 15, feeFen: 0, count: 0 }"
  h.run(`d.value = ${base}`)
  h.s.value = 4 // 「提交发布」按钮在详情页上
  // 服务端那边已经不是「已核准」了（比如又被改回待核准）：不提交
  h.run(`apiStaffActivity = async () => ({ data: { ...${base}, venueStatus: 'pending' } })`)
  await h.run('submitApproved()'); await flush()
  assert.equal(h.run('globalThis.__edited'), null)
  assert.match(h.log.toasts.at(-1), /场地状态有变化/)
  // 本机存着这场的修改草稿（路线 B）：停在修改页让人选
  h.run(`apiStaffActivity = async () => ({ data: ${base} })`)
  globalThis.__draft = { editId: 41, title: '草稿标题', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '别处', venueType: 'special', specialRoute: '路线 B', specialRisk: '预案 B' }
  await h.run('submitApproved()'); await flush()
  assert.equal(h.run('globalThis.__edited'), null, '恢复的草稿不能被立刻发出去')
  assert.equal(h.run('s.value'), 2)
  assert.equal(h.run('editId.value'), 41)
  globalThis.__draft = ''
  h.stop()
})

test('④ 一键「提交发布」场地读得慢：读完之前停在详情页不摆表单，读完用服务端的内容提交，不会把改到一半的字发出去', async () => {
  let release
  const gate = new Promise(r => { release = r })
  const h = activities('manager', () => gate)
  h.run("globalThis.__edited = null; apiStaffEditActivity = async (id, p) => { globalThis.__edited = [id, JSON.parse(JSON.stringify(p))]; return { data: { activityId: id } } }")
  const base = "{ activityId: 42, status: 'draft', venueType: 'special', venueStatus: 'approved', title: '江边徒步', place: '闽江公园北门', specialRoute: '路线 A', specialRisk: '预案 A', startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00', capacity: 15, specialPeople: 15, feeFen: 0, count: 0 }"
  h.run(`d.value = ${base}; apiStaffActivity = async () => ({ data: ${base} })`)
  h.s.value = 4
  const pending = h.run('submitApproved()'); await flush()
  assert.equal(h.s.value, 4, '场地还在读：表单不出来，员工没地方改字')
  assert.equal(h.run('globalThis.__edited'), null)
  release(VENUES)
  await pending; await flush()
  const [id, p] = h.run('globalThis.__edited')
  assert.equal(id, 42)
  assert.deepEqual([p.title, p.venueType, p.specialRoute, p.specialPeople], ['江边徒步', 'special', '路线 A', 15])
  // 读的时候员工离开了详情页：不提交
  const h2 = activities('manager', async () => VENUES)
  h2.run("globalThis.__edited = null; apiStaffEditActivity = async (id, p) => { globalThis.__edited = [id, p]; return { data: { activityId: id } } }")
  h2.run(`d.value = ${base}; apiStaffActivity = async () => ({ data: ${base} })`)
  h2.s.value = 4
  const p2 = h2.run('submitApproved()')
  h2.s.value = 1
  await p2; await flush()
  assert.equal(h2.run('globalThis.__edited'), null)
  // 场地没读到：不提交、停在详情页
  const h3 = activities('manager', async () => { throw Object.assign(new Error('忙'), { code: 503 }) })
  h3.run("globalThis.__edited = null; apiStaffEditActivity = async (id, p) => { globalThis.__edited = [id, p]; return { data: { activityId: id } } }")
  h3.run(`d.value = ${base}; apiStaffActivity = async () => ({ data: ${base} })`)
  h3.s.value = 4
  await h3.run('submitApproved()'); await flush()
  assert.equal(h3.run('globalThis.__edited'), null)
  assert.equal(h3.s.value, 4)
  assert.match(h3.log.toasts.at(-1), /没读到/)
  h.stop(); h2.stop(); h3.stop()
})

test('④ 已有人报名：恢复草稿不带入草稿里的另一家店、地点；特殊场地的招募人数（= 报备人数）锁住', async () => {
  const draft = (over) => ({ editId: 0, title: '草稿标题', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '山里民宿', people: '16', venueType: 'store', venueStoreId: 6, meet: null, ...over })
  const h = activities('manager', async () => VENUES)
  h.run("d.value = { activityId: 34, storeId: 5, venueType: 'store', venueStoreId: 5, title: '合作店活动', place: '海边小店', meetLat: 25.5, meetLng: 119.7, startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00', capacity: 20, feeFen: 0, count: 2 }")
  // 草稿记着它是从 20 人、标题「合作店活动」那一版改的（第十八轮起：没记的老草稿名额和现在不一样时用现在的，见 ⑱；
  // 第十九轮起标题、时间、费用等也一样，见 ⑲）
  globalThis.__draft = draft({ editId: 34, locBase: { capacity: 20, title: '合作店活动' } })
  await h.run('editActivity()'); await flush()
  assert.equal(h.run('title.value'), '草稿标题', '标题这些照常恢复')
  assert.equal(h.run('venueStoreId.value'), 5, '有人报名：不用草稿里的另一家店')
  assert.equal(h.run('place.value'), '海边小店')
  assert.deepEqual(plain(h.run('meet.value')), { latitude: 25.5, longitude: 119.7 })
  assert.equal(h.run('people.value'), '16', '合作店的招募人数照常能改')
  globalThis.__draft = ''
  h.stop()
  const sp = activities('manager', async () => VENUES)
  sp.run("d.value = { activityId: 35, venueType: 'special', venueStatus: 'approved', status: 'open', title: '江边徒步', place: '闽江公园北门', specialRoute: '路线 A', specialRisk: '预案 A', specialPeople: 15, startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00', capacity: 15, feeFen: 0, count: 3 }")
  globalThis.__draft = draft({ editId: 35, venueType: 'special', venueStoreId: 0, place: '别处', specialRoute: '路线 B', specialRisk: '预案 B' })
  await sp.run('editActivity()'); await flush()
  assert.equal(sp.run('peopleLocked.value'), true)
  assert.equal(sp.run('people.value'), '15', '报备人数不跟草稿变')
  assert.equal(sp.run('place.value'), '闽江公园北门')
  assert.equal(sp.run('specialRoute.value'), '路线 A')
  assert.match(sp.template, /<input v-model="people" :disabled="peopleLocked"/)
  // 就算输入框的值被改了（脚本、旧草稿），提交的还是报备时的人数
  sp.run("people.value = '16'; apiStaffEditActivity = async (id, p) => { globalThis.__sp = JSON.parse(JSON.stringify(p)); return { data: { activityId: id } } }")
  await sp.run('submit()')
  assert.deepEqual([sp.run('globalThis.__sp.capacity'), sp.run('globalThis.__sp.specialPeople')], [15, 15])
  globalThis.__draft = ''
  sp.stop()
})

// ---------------------------------------------------------------- 日报、工作台入口
test('日报保留店铺投诉数据；城市鼠业务合并纠纷调解，采访与辖区入口按身份显示', () => {
  const ops = src('pages/staff/operations.vue')
  assert.match(ops, /<view v-if="report\.auto\?\.complaints" class="paper">/)
  for (const k of ['newToday', 'resolvedToday', 'overdue']) assert.ok(ops.includes('report.auto.complaints.' + k), k)
  const idx = src('pages/staff/index.vue')
  assert.doesNotMatch(idx, /\/pages\/staff\/(?:complaints|store-interview)|\/pages\/governance\/mediation/)
  const business = src('pages/staff/business.vue')
  assert.match(business, /const isMouse = computed\(\(\) => storeRole\.value === 'manager'\)/)
  assert.match(business, /<template v-if="isMouse">\s*<view v-for="group in mouseGroups"[^]*?v-for="entry in group.entries"[^>]*@click="go\(entry.to\)"/)
  const definition = business.slice(business.indexOf('const mouseGroups ='), business.indexOf('const isKeeper =', business.indexOf('const mouseGroups =')))
  const pendingScope = vue.ref(false)
  const groups = vm.runInNewContext(definition + '\nmouseGroups', {
    computed: vue.computed, pendingScope, careCount: vue.ref(0), onboardCount: vue.ref(0), mouseSummary: vue.ref({})
  })
  const actions = () => plain(groups.value).flatMap(group => group.entries)
  const targets = (name) => actions().filter(item => item.name === name).map(item => item.to)
  assert.deepEqual(targets('纠纷调解'), ['/pages/governance/mediation?mode=support'])
  assert.deepEqual(targets('义工采访上传'), ['/pages/staff/store-interview'])
  assert.ok(!actions().some(item => item.name === '店铺投诉' || item.to === '/pages/staff/complaints'))
  pendingScope.value = true
  assert.deepEqual(targets('纠纷调解'), [])
  assert.deepEqual(targets('义工采访上传'), ['/pages/staff/store-interview'])
  const city = src('pages/staff/components/k-city-work.vue')
  assert.match(city, /辖区纠纷调解/)
  assert.match(city, /go\('\/pages\/governance\/mediation\?mode=city'\)/)
  const full = Array.from(city.matchAll(/<template v-if="cityLeadFull">([\s\S]*?)<\/template>/g), match => match[1]).join('\n')
  for (const target of ['/pages/staff/complaints', '/pages/staff/store-interview']) {
    const link = "go('" + target + "')"
    assert.equal(city.split(link).length - 1, 1, '只能出现一个入口 ' + target)
    assert.ok(full.includes(link), '没有全部权限的大区经理不显示该入口 ' + target)
  }
  assert.match(full, /店铺投诉/)
  assert.match(full, /义工采访上传/)
})

// ---------------------------------------------------------------- 第五轮（Codex 12-04 第五轮复查的 4 条，同一组输入）
const R5 = { activityId: 42, title: '活动A', status: 'draft', venueStatus: 'approved', venueType: 'special', place: '北门', specialRoute: '路线A', specialRisk: '预案A', capacity: 15, specialPeople: '15', startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00' }

test('⑤ 一键「提交发布」：读 A 的详情时员工已经打开了 B——不切回 A、不替 A 提交；同一份详情上重复点只算最后一次', async () => {
  const h = activities('manager', async () => VENUES)
  h.run(`d.value = ${JSON.stringify(R5)}; s.value = 4; globalThis.puts = [];
    apiStaffActivity = id => id === 42 ? new Promise(r => globalThis.release = r) : Promise.resolve({ data: { activityId: 43, title: '活动B' } });
    apiStaffEditActivity = async (id, p) => { puts.push([id, p.title]); return { data: { activityId: id } } }`)
  const pending = h.run('submitApproved()')
  h.run('onBack()')
  await h.run('openDetail(43)')
  h.run(`release({ data: ${JSON.stringify(R5)} })`)
  await pending; await flush()
  assert.equal(h.run('d.value.activityId'), 43, '页面留在 B')
  assert.equal(h.run('s.value'), 4)
  assert.equal(h.run('JSON.stringify(puts)'), '[]', '没有替 A 提交')
  // 同一份详情上连点两次：第一次的请求作废，只按第二次提交一回
  const h2 = activities('manager', async () => VENUES)
  h2.run(`d.value = ${JSON.stringify(R5)}; s.value = 4; globalThis.puts = []; globalThis.gates = [];
    apiStaffActivity = id => new Promise(r => gates.push(r));
    apiStaffEditActivity = async (id, p) => { puts.push([id, p.title]); return { data: { activityId: id } } }`)
  const p1 = h2.run('submitApproved()')
  const p2 = h2.run('submitApproved()')
  h2.run(`gates[1]({ data: ${JSON.stringify(R5)} })`)
  await p2; await flush()
  h2.run(`gates[0]({ data: ${JSON.stringify(R5)} })`)
  await p1; await flush()
  assert.equal(h2.run('JSON.stringify(puts)'), '[[42,"活动A"]]')
  h.stop(); h2.stop()
})

test('⑤ 已报名的特殊场地：人数一进修改页就锁住（场地还在读也锁），店家、小院主理人改也一样，发的都是报备的 15', async () => {
  let release
  const h = activities('manager', () => new Promise(r => { release = r }))
  h.run(`d.value = ${JSON.stringify({ ...R5, count: 3, status: 'open' })}; s.value = 4;
    apiStaffEditActivity = async (id, p) => { globalThis.sent = p; return { data: { activityId: id } } }`)
  const edit = h.run('editActivity()')
  assert.equal(h.run('s.value'), 2)
  assert.equal(h.run('peopleLocked.value'), true, '场地还在读：人数已经锁住')
  release(VENUES)
  await edit; await flush()
  assert.equal(h.run('people.value'), '15')
  await h.run('submit()'); await flush()
  assert.equal(h.run('sent.capacity'), 15)
  h.stop()
  for (const role of ['merchant', 'keeper']) {
    const m = activities(role, async () => VENUES)
    m.run(`d.value = ${JSON.stringify({ ...R5, count: 2, status: 'open' })};
      apiStaffEditActivity = async (id, p) => { globalThis.sent = p; return { data: { activityId: id } } }`)
    await m.run('editActivity()'); await flush()
    assert.equal(m.run('peopleLocked.value'), true, role + '：人数锁住')
    assert.equal(m.run('placeLocked.value'), true, role + '：地点锁住')
    await m.run('pickLegacyPlace()')
    assert.match(m.log.toasts.at(-1), /地点不能再改/)
    await m.run('submit()'); await flush()
    assert.equal(m.run('sent.capacity'), 15)
    assert.equal(m.run("'venueType' in sent"), false)
    m.stop()
  }
  // 店家改合作店活动：地点跟着门店走（服务端不按表单改），也锁住、不让以为改上了
  const st = activities('merchant', async () => VENUES)
  st.run(`d.value = ${JSON.stringify({ ...R5, count: 0, status: 'open', venueType: 'store', venueStoreId: 5, place: '海边小店' })}`)
  await st.run('editActivity()'); await flush()
  assert.equal(st.run('placeLocked.value'), true)
  assert.equal(st.run('peopleLocked.value'), false, '合作店的招募人数照常能改')
  await st.run('pickLegacyPlace()')
  assert.match(st.log.toasts.at(-1), /跟着门店走/)
  assert.match(st.template, /@click="pickLegacyPlace"/)
  st.stop()
})

test('⑤ 已报名的合作店活动，原店已不在可选列表：照原样保留这家店，只改标题能保存', async () => {
  const h = activities('manager', async () => ({ stores: [VENUES.stores[1]] }))
  h.run(`d.value = ${JSON.stringify({ ...R5, count: 2, status: 'open', venueType: 'store', venueStoreId: 5, organizerName: '海边小店', place: '海边小店' })};
    globalThis.sent = [];
    apiStaffEditActivity = async (id, p) => { sent.push(p); return { data: { activityId: id } } }`)
  await h.run('editActivity()'); await flush()
  assert.equal(h.run('venueKept.value'), true)
  h.run("title.value = '只改标题'")
  await h.run('submit()'); await flush()
  const sent = h.run('sent')
  assert.equal(sent.length, 1)
  assert.deepEqual([sent[0].title, sent[0].venueType, sent[0].venueStoreId], ['只改标题', 'store', 5])
  assert.match(h.template, /v-else-if="venueKept"/)
  h.stop()
  // 没人报名的：原店不在列表就要重新选（服务端也要重新核验）
  const u = activities('manager', async () => ({ stores: [VENUES.stores[1]] }))
  u.run(`d.value = ${JSON.stringify({ ...R5, count: 0, status: 'open', venueType: 'store', venueStoreId: 5 })}; globalThis.sent = 0;
    apiStaffEditActivity = async () => { sent++; return { data: {} } }`)
  await u.run('editActivity()'); await flush()
  assert.equal(u.run('venueKept.value'), false)
  await u.run('submit()'); await flush()
  assert.equal(u.run('sent'), 0)
  assert.match(u.log.toasts.at(-1), /请选择合作店/)
  u.stop()
})

// ---------------------------------------------------------------- 第六轮（Codex 12-04 第六轮复查的 2 条 + 1 条建议，同一组输入）
const R6A = { ...R5, title: '活动 A' }
const r6 = (venues, more) => {
  const h = activities('manager', venues || (async () => VENUES), more)
  h.run(`globalThis.puts = []; globalThis.dr6 = null;
    uni.getStorageSync = () => dr6 || ''; uni.removeStorageSync = () => { dr6 = null };
    apiStaffActivity = async id => ({ data: id === 42 ? { ...${JSON.stringify(R6A)} } : { ...${JSON.stringify(R6A)}, activityId: 43, title: '活动 B' } });
    apiStaffEditActivity = async (id, p) => { puts.push([id, p.title]); return { data: { ...${JSON.stringify(R6A)}, activityId: id } } };
    uni.setStorageSync = (_, v) => { dr6 = JSON.parse(JSON.stringify(v)) }`)
  return h
}

test('⑥ 点了「提交发布」马上返回（通知直达的详情返回来源页 / 回列表）、或离开页面：还没发出去的提交作废', async () => {
  const h = r6()
  await h.run('openDetail(42)')
  h.run('landing = 4; apiStaffActivity = () => new Promise(r => globalThis.release = r)')
  const pending = h.run('submitApproved()')
  h.run('onBack()')
  h.run(`release({ data: ${JSON.stringify(R6A)} })`)
  await pending; await flush()
  assert.equal(h.run('puts.length'), 0, '返回来源页后不再提交')
  h.stop()
  // 离开页面（系统返回、切到别的页）同样作废：onHide / onUnload 都让一键提交失效
  const src = fs.readFileSync(new URL('../pages/staff/activities.vue', import.meta.url), 'utf8')
  assert.match(src, /onHide\(\(\) => \{ approvedSeq\+\+; hideSeq\+\+ \}\)/)
  assert.match(src, /onUnload\(\(\) => \{ approvedSeq\+\+; hideSeq\+\+ \}\)/)
})

test('⑥ A 的保存还没回来：改 B 先拦下并说清楚；员工去新建、存了新草稿——A 回来后不删这份草稿、不把页面切回 A；还在原表上的照常跳详情、清自己的草稿', async () => {
  const h = r6()
  await h.run('openDetail(42)')
  h.run('apiStaffEditActivity = (id, p) => { puts.push([id, p.title]); return new Promise(r => globalThis.release = r) }')
  const pending = h.run('submitApproved()'); await flush()
  assert.equal(h.run('JSON.stringify(puts)'), '[[42,"活动 A"]]')
  h.run('onBack(); onBack()')
  await h.run('openDetail(43)')
  // A 还在保存：B 的「修改活动」「提交发布」都先拦下、说清楚没提交（第七轮）
  await h.run('editActivity()'); await flush()
  assert.equal(h.run('s.value'), 4)
  assert.match(h.log.toasts.at(-1), /还没完成/)
  await h.run('submitApproved()'); await flush()
  assert.match(h.log.toasts.at(-1), /这次没有提交/)
  // 新建一场、存草稿
  await h.run('newActivity()'); await flush()
  await h.run("title.value = '新活动写了一半'; saveDraft()"); await flush()
  assert.equal(h.run('dr6.editId'), null)
  h.run(`release({ data: { ...${JSON.stringify(R6A)}, status: 'open' } })`)
  await pending; await flush()
  assert.equal(h.run('s.value'), 2, '还在新建页')
  assert.equal(h.run('editId.value'), null)
  assert.equal(h.run('title.value'), '新活动写了一半')
  assert.equal(h.run('dr6 && dr6.title'), '新活动写了一半', '新建的草稿还在')
  assert.equal(h.run('JSON.stringify(puts)'), '[[42,"活动 A"]]', '只发了 A 一次')
  h.stop()
  // 对照：一直停在 A 的修改页，保存回来照常清掉 A 的草稿、跳到详情
  const k = r6()
  await k.run('openDetail(42)')
  await k.run('editActivity()'); await flush()
  await k.run("title.value = 'A 改好了'; saveDraft()"); await flush()
  assert.equal(k.run('dr6.editId'), 42)
  await k.run('submit()'); await flush()
  assert.equal(k.run('s.value'), 4)
  assert.equal(k.run('dr6'), null, '保存成功清掉这份草稿')
  // 保存途中这场又存了新草稿（内容变了）：留着
  await k.run('editActivity()'); await flush()
  k.run('apiStaffEditActivity = (id, p) => { puts.push([id, p.title]); return new Promise(r => globalThis.release = r) }')
  const p2 = k.run('submit()'); await flush()
  await k.run("title.value = '又改了一句'; saveDraft()"); await flush()
  k.run(`release({ data: ${JSON.stringify(R6A)} })`)
  await p2; await flush()
  assert.equal(k.run('dr6 && dr6.title'), '又改了一句')
  k.stop()
})

test('⑥ 旧的场地读取晚回来（出错或成功）不改当前这张表：A 作废的一键提交 503 晚到，B 照常能保存', async () => {
  let rejectOld, calls = 0
  const h = r6(() => ++calls === 1 ? new Promise((_, rej) => { rejectOld = rej }) : Promise.resolve(VENUES))
  await h.run('openDetail(42)')
  const pending = h.run('submitApproved()'); await flush()
  h.run('onBack()')
  await h.run('openDetail(43)')
  await h.run('editActivity()'); await flush()
  assert.equal(h.run('venueOn.value && !venueFail.value && editId.value === 43'), true)
  rejectOld({ code: 503 })
  await pending; await flush()
  assert.equal(h.run('venueOn.value && !venueFail.value && !venueLoading.value'), true, 'B 不受影响')
  await h.run('submit()'); await flush()
  assert.equal(h.run('JSON.stringify(puts)'), '[[43,"活动 B"]]')
  h.stop()
})

// ---------------------------------------------------------------- 第七轮（Codex 12-04 第七轮复查的 4 条 + 封面建议，同一组输入）
test('⑦ 保存还没回来就回到同一场的详情：回来后详情换成保存后的内容，再改介绍不会把标题改回去', async () => {
  const h = r6()
  await h.run('openDetail(42)')
  await h.run('editActivity()'); await flush()
  h.run(`apiStaffEditActivity = (id, p) => { puts.push([id, p.title, p.intro]); return new Promise(r => globalThis.release = () => r({ data: { ...${JSON.stringify(R6A)}, title: p.title, intro: p.intro } })) }`)
  h.run("title.value = '新标题'")
  const p1 = h.run('submit()'); await flush()
  h.run('onBack()')
  assert.equal(h.run('s.value'), 4)
  h.run('release()'); await p1; await flush()
  assert.equal(h.run('d.value.title'), '新标题', '详情换成保存后的内容')
  h.run(`apiStaffEditActivity = async (id, p) => { puts.push([id, p.title, p.intro]); return { data: { ...${JSON.stringify(R6A)}, title: p.title, intro: p.intro } } }`)
  await h.run('editActivity()'); await flush()
  h.run("intro.value = '补一段介绍'")
  await h.run('submit()'); await flush()
  assert.deepEqual(plain(h.run('puts.at(-1)')), [42, '新标题', '补一段介绍'])
  h.stop()
})

test('⑦ 新建：上一场的场地内容先清掉；场地还在读时不让存草稿（读完先问要不要恢复已有的草稿）', async () => {
  let release
  const h = r6(() => new Promise(r => { release = () => r(VENUES) }))
  h.run("specialRoute.value = '步行'; specialRisk.value = '雨天取消'; venueType.value = 'special'")
  const p = h.run('newActivity()')
  assert.deepEqual([h.run('specialRoute.value'), h.run('specialRisk.value'), h.run('venueType.value')], ['', '', ''])
  assert.equal(h.run('venueLoading.value'), true)
  assert.equal(h.run('venueOn.value'), false, '读的时候显示「读取中」，不摆上一次的店')
  h.run("dr6 = { editId: null, title: '已写完的活动', intro: '完整行程' }")
  await h.run("title.value = '半成品'; saveDraft()")
  assert.match(h.log.toasts.at(-1), /还在读取/)
  assert.equal(h.run('dr6.title'), '已写完的活动', '原来的草稿没被盖掉')
  release(); await p; await flush()
  h.stop()
})

test('⑦ 列表先点 A 再点 B：A 的详情晚回来不换掉 B；封面上传晚回来不放进别的活动的表', async () => {
  const h = r6()
  h.run(`globalThis.gates = {}; apiStaffActivity = id => new Promise(r => { gates[id] = () => r({ data: { ...${JSON.stringify(R6A)}, activityId: id, title: id === 42 ? '活动 A' : '活动 B' } }) })`)
  const a = h.run('openDetail(42)'); const b = h.run('openDetail(43)')
  h.run('gates[43]()'); await b; await flush()
  h.run('gates[42]()'); await a; await flush()
  assert.equal(h.run('d.value.activityId'), 43)
  h.stop()
  const c = r6()
  c.run(`chooseImage = async () => 'a.jpg'; uploadTo = () => new Promise(r => globalThis.upDone = () => r({ data: { url: '/img/a.jpg' } }))`)
  await c.run('openDetail(42)')
  await c.run('editActivity()'); await flush()
  const up = c.run('pickCover()'); await flush()
  c.run('onBack(); onBack()')
  await c.run('openDetail(43)')
  await c.run('editActivity()'); await flush()
  c.run('upDone()'); await up; await flush()
  assert.equal(c.run('cover.value'), '', 'A 的图没进 B 的表')
  c.stop()
})

// ---------------------------------------------------------------- ⑧ 第八轮：请求回来时按「点的时候那一场、那一屏」核对
const R8 = { ...R6A, status: 'open', venueStatus: '', count: 2 }
const r8 = (venues) => {
  const h = r6(venues)
  h.run(`globalThis.acts = []; globalThis.gates = {};
    apiStaffActivity = id => new Promise(r => { (gates[id] = gates[id] || []).push(() => r({ data: { ...${JSON.stringify(R8)}, activityId: id, title: id === 42 ? '活动 A' : '活动 B' } })) });
    globalThis.open = id => { const q = gates[id] || []; gates[id] = []; q.forEach(f => f()) };
    apiStaffActivityAction = async (id, op) => { acts.push([id, op]); return { msg: '已' + op } };
    apiStaffActivityBroadcast = async (id, text) => { acts.push([id, 'broadcast']); return { msg: '已发送' } };`)
  return h
}
const opened = async (h, id, screen) => { const p = h.run(`openDetail(${id}${screen ? ', ' + screen : ''})`); h.run(`open(${id})`); await p; await flush() }
const OLD_DRAFT = "{ editId: null, title: '山顶看日出', place: '东峰观景台', meet: { latitude: 25, longitude: 118 }, start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' } }"

test('⑧ 恢复没记场地的新建草稿（老草稿）：地点、地图位置照留，不替人选店；选特殊场地保留地点，选合作店才换门店地址', async () => {
  const h = r6()
  h.run('dr6 = ' + OLD_DRAFT)
  await h.run('newActivity()'); await flush()
  assert.deepEqual(plain(h.run('[venueType.value, venueStoreId.value, place.value, meet.value]')), ['', 0, '东峰观景台', { latitude: 25, longitude: 118 }])
  assert.equal(h.run('draftPlaceKept.value'), true)
  assert.match(h.template, /v-else-if="!venueType && draftPlaceKept" class="fc-note">草稿里的地点/)
  await h.run('submit()')
  assert.equal(h.log.created.length, 0, '没选场地不能按默认门店提交')
  assert.match(h.log.toasts.at(-1), /请选择活动场地/)
  h.run("setVenueType('special')")
  assert.deepEqual(plain(h.run('[place.value, meet.value]')), ['东峰观景台', { latitude: 25, longitude: 118 }], '还没选过场地，换到特殊场地不清地点')
  h.run("setVenueType('store')")
  await h.run('pickVenueStore()')
  assert.equal(h.run('place.value'), '山里民宿', '选了店才换成门店')
  h.run("setVenueType('special')")
  assert.equal(h.run('place.value'), '', '从合作店换到特殊场地照旧清掉门店地点')
  h.stop()
  // 第一次读场地 503，恢复后点重试：名下没有店就是特殊场地，地点留着；新开一张表标记清掉
  let n = 0
  const g = r6(async () => { if (++n === 1) throw Object.assign(new Error('忙'), { code: 503 }); return { stores: [] } })
  g.run('dr6 = ' + OLD_DRAFT)
  await g.run('newActivity()'); await flush()
  assert.equal(g.run('venueFail.value'), true)
  assert.equal(g.run('place.value'), '东峰观景台')
  await g.run('retryVenues()')
  assert.deepEqual(plain(g.run('[venueType.value, place.value, meet.value]')), ['special', '东峰观景台', { latitude: 25, longitude: 118 }])
  g.run('dr6 = null'); await g.run('newActivity()'); await flush()
  assert.equal(g.run('draftPlaceKept.value'), false)
  g.stop()
})

test('⑧ 详情晚回来：员工已经返回、换了屏或新开了表，就不再跳过去；后台刷新不打断员工点开的别的活动', async () => {
  // 列表点 A，读的时候点了「创建活动」开始写：A 晚回来不关掉新表
  const h = r8()
  const a = h.run('openDetail(42)')
  await h.run('newActivity()'); await flush()
  h.run("title.value = '手头的新活动'; open(42)"); await a; await flush()
  assert.deepEqual(plain(h.run('[s.value, title.value]')), [2, '手头的新活动'])
  h.stop()
  // 报名数据里选 B，B 还没回来就点返回到 A 的详情：B 晚回来不切过去，「结束活动」照旧落在 A 上
  const b = r8()
  b.run("pickPaged = async () => 1; apiStaffActivities = async () => ({ data: { rows: [{ activityId: 42, title: '活动 A' }, { activityId: 43, title: '活动 B' }], counts: {} } }); apiStaffActivityData = async id => ({ data: { title: id === 42 ? '活动 A' : '活动 B' } })")
  await opened(b, 42, 3)
  await b.run('pickActivity()'); await flush()
  b.run('onBack()')
  assert.deepEqual(plain(b.run('[s.value, d.value.activityId]')), [4, 42])
  b.run('open(43)'); await flush()
  assert.deepEqual(plain(b.run('[s.value, d.value.activityId]')), [4, 42], 'B 晚回来不切屏')
  await b.run('endActivity()'); await flush()
  assert.deepEqual(plain(b.run('acts')), [[42, 'end']])
  // 暂停 A 之后的后台刷新：员工已经回列表点开 B，刷新先回来也不取消 B
  b.run('open(42); acts.length = 0'); await flush()
  await b.run('togglePause()'); await flush()
  b.run('onBack()'); await flush()
  assert.equal(b.run('s.value'), 1)
  const pB = b.run('openDetail(43)')
  b.run('open(42)'); await flush()
  assert.equal(b.run('s.value'), 1, 'A 的刷新回来时页面已不是 A，不换')
  b.run('open(43)'); await pB; await flush()
  assert.deepEqual(plain(b.run('[s.value, d.value.activityId, acts]')), [4, 43, [[42, 'pause']]])
  b.stop()
})

test('⑧ 活动操作绑定点按钮时那一场：确认时详情换了就不执行；上一个操作没完成先说清楚，不悄悄丢掉', async () => {
  const h = r8()
  await opened(h, 42)
  h.run('confirm = () => new Promise(r => globalThis.answer = r)')
  const end = h.run('endActivity()')
  h.run("d.value = { ...d.value, activityId: 43, title: '活动 B' }; answer(true)")
  await end; await flush()
  assert.equal(h.run('acts.length'), 0)
  assert.match(h.log.toasts.at(-1), /活动已经换了，这次没有执行/)
  h.run("confirm = async () => true; sheet = async () => 0; prompt = async () => '集合提醒'")
  await opened(h, 42)
  h.run("apiStaffActivityBroadcast = (id) => { acts.push([id, 'broadcast']); return new Promise(r => globalThis.sent = () => r({ msg: '已发送' })) }")
  const bc = h.run('broadcast()'); await flush()
  await h.run('togglePause()')
  assert.equal(h.log.toasts.at(-1), '上一个操作还没完成，请稍后再点')
  await h.run('checkinMenu()')
  assert.equal(h.log.toasts.at(-1), '上一个操作还没完成，请稍后再点')
  h.run('sent()'); await bc; await flush()
  assert.deepEqual(plain(h.run('acts')), [[42, 'broadcast']])
  // 确认框打开期间别的操作开始了：确认后 once 明确说这次没执行
  const src = fs.readFileSync(new URL('../pages/staff/activities.vue', import.meta.url), 'utf8')
  assert.match(src, /const once = async \(fn\) => \{\r?\n  if \(busy\) return toast\(BUSY_SKIP\)/)
  h.stop()
})

test('⑧ 报名数据和列表只认最后一次读取；报名数据的标题取当前详情；换一场先清掉上一场的数字', async () => {
  const h = r8()
  h.run("globalThis.statGates = []; globalThis.nreq = 0; apiStaffActivityData = id => { const n = ++nreq; return new Promise(r => statGates.push(() => r({ data: { title: id === 42 ? '活动 A' : '活动 B', n, stats: [{ label: '浏览', value: String(id) }] } }))) }")
  await opened(h, 42, 3)
  h.run('statGates.shift()()'); await flush()
  assert.equal(h.run('stat.value.n'), 1)
  await opened(h, 43, 3)
  assert.equal(h.run('stat.value.stats.length'), 0, '换了一场，B 读到之前不摆 A 的数字')
  h.run('loadData()'); await flush()
  assert.equal(h.run('statGates.length'), 2)
  h.run('statGates[1]()'); await flush()
  h.run('statGates[0]()'); await flush()
  assert.deepEqual(plain(h.run('[stat.value.n, stat.value.title]')), [3, '活动 B'], '同一场先发的那次晚回来不算')
  assert.match(h.template, /<text class="k-ellipsis">\{\{ d\.title \|\| stat\.title \}\}<\/text>/)
  h.stop()
  const l = r8()
  l.run("globalThis.lists = {}; apiStaffActivities = ({ keyword }) => new Promise(r => { lists[keyword] = () => r({ data: { rows: [{ activityId: keyword === 'A' ? 42 : 43 }], counts: {} } }) })")
  const la = l.run("kw.value = 'A'; loadList()"); const lb = l.run("kw.value = 'B'; loadList()")
  l.run('lists.B()'); await lb; l.run('lists.A()'); await la; await flush()
  assert.equal(l.run('data.value.rows[0].activityId'), 43)
  l.stop()
})

test('⑧ 保存之前发出的同一场详情读取晚回来：用保存后的内容；已报名合作店的门店卡按本场约定的地址', async () => {
  const h = r8()
  await opened(h, 42)
  await h.run('editActivity()'); await flush()
  h.run(`apiStaffEditActivity = (id, p) => { puts.push([id, p.title, p.intro]); return new Promise(r => globalThis.saved = () => r({ data: { ...${JSON.stringify(R8)}, activityId: id, title: p.title, intro: p.intro } })) }`)
  const sv = h.run("title.value = '活动 A 新标题'; submit()"); await flush()
  h.run('onBack(); onBack()'); await flush()
  const rd = h.run('openDetail(42)')
  h.run('saved()'); await sv; await flush()
  h.run('open(42)'); await rd; await flush()
  assert.deepEqual(plain(h.run('[s.value, d.value.title]')), [4, '活动 A 新标题'], '旧快照不盖保存后的标题')
  h.stop()
  const v = r6(async () => ({ stores: [{ ...VENUES.stores[0], address: '新址 88 号' }] }))
  v.run(`apiStaffActivity = async () => ({ data: { ...${JSON.stringify(R6A)}, status: 'open', venueStatus: '', venueType: 'store', venueStoreId: 5, storeId: 5, place: '旧址 12 号', count: 2 } })`)
  await v.run('openDetail(42)')
  await v.run('editActivity()'); await flush()
  assert.equal(v.run('venueBooked.value'), true)
  assert.equal(v.run('place.value'), '旧址 12 号')
  assert.match(v.template, /<text class="venue-card__k">地址<\/text><text class="venue-card__v">\{\{ venueBooked \? \(place \|\| '门店还没填地址'\) : \(venueStore\.address/)
  assert.match(v.template, /v-if="venueBooked && venueStore\.address && venueStore\.address !== place"[^>]*><text class="venue-card__k">门店现址<\/text>/)
  v.stop()
})

// ---------------------------------------------------------------- ⑨ 第九轮：同一场的读取排先后；修改途中有人报名；返回作废还在路上的打开
const R9 = { activityId: 42, title: '活动 A', status: 'open', venueStatus: '', venueType: 'store', venueStoreId: 5, storeId: 5, place: '海坛路1号',
  capacity: 15, count: 0, checkedIn: 0, feeFen: 0, startTime: '2026-12-10 09:00:00', endTime: '2026-12-10 12:00:00' }
const r9 = (venues, more) => {
  const h = r6(venues, more)
  h.run(`globalThis.row = { ...${JSON.stringify(R9)} }; globalThis.held = []; globalThis.hold = false; globalThis.reads = 0;
    apiStaffActivity = async id => { reads++; const data = { ...row, activityId: id, title: id === 42 ? row.title : '活动 B' }; return hold ? new Promise(r => held.push(() => r({ data }))) : { data } };
    apiStaffEditActivity = async (id, p) => { Object.assign(row, { title: p.title }); return { data: { ...row } } };
    apiStaffActivityCheckin = async () => { row.checkedIn++; return { msg: '签到成功' } };
    apiStaffActivityAction = async () => ({ msg: '好了' });
    sheet = async () => 0; prompt = async () => '123456'; confirm = async () => true`)
  return h
}

test('⑨ 同一场的刷新乱序回来只认后发出的；保存回执和读取交叉时再读一次，不丢保存后新增的报名', async () => {
  const h = r9()
  await h.run('openDetail(42)')
  h.run('hold = true')
  await h.run('checkinMenu()'); await h.run('checkinMenu()')
  assert.equal(h.run('held.length'), 2)
  h.run('held[1]()'); await flush()
  assert.equal(h.run('d.value.checkedIn'), 2)
  h.run('held[0]()'); await flush()
  assert.equal(h.run('d.value.checkedIn'), 2, '先发的刷新晚到不把人数改回 1')
  // 回执先到、读取后到：读取发出时保存还没落地，说不准新旧 —— 再读一次，以那次为准
  h.run('hold = false; held.length = 0')
  await h.run('editActivity()'); await flush()
  h.run("apiStaffEditActivity = (id, p) => { Object.assign(row, { title: p.title }); const data = { ...row }; return new Promise(r => globalThis.deliver = () => r({ data })) }")
  const sv = h.run("title.value = '新标题'; submit()"); await flush()
  h.run('onBack(); onBack(); row.count = 3; hold = true')
  const rd = h.run('openDetail(42)')
  h.run('hold = false; deliver()'); await sv; await flush()
  assert.deepEqual(plain(h.run('[d.value.title, d.value.count]')), ['新标题', 0], '回执是保存那一刻的')
  h.run('held[0]()'); await rd; await flush()
  assert.deepEqual(plain(h.run('[s.value, d.value.title, d.value.count]')), [4, '新标题', 3])
  // 读取先到、回执后到：回执换上后再读一次
  h.run('held.length = 0'); await h.run('editActivity()'); await flush()
  const sv2 = h.run("title.value = '第三个标题'; submit()"); await flush()
  h.run('onBack(); onBack(); row.count = 4')
  await h.run('openDetail(42)')
  assert.deepEqual(plain(h.run('[d.value.title, d.value.count]')), ['第三个标题', 4])
  const before = h.run('reads')
  h.run('deliver()'); await sv2; await flush()
  assert.equal(h.run('reads'), before + 1, '回执晚于更新的读取：再读一次')
  assert.deepEqual(plain(h.run('[d.value.title, d.value.count]')), ['第三个标题', 4])
  h.stop()
})

test('⑨ 修改途中有人报名：场地、地点换回本场约定的店，标题等改动留着，说清楚；提交带原店', async () => {
  const h = r9()
  await h.run('openDetail(42)')
  // 恢复报名之后马上有人报名：操作后的刷新读到 1 人，但它晚到
  h.run("hold = true; apiStaffActivityAction = async () => { row.count = 1; return { msg: '已恢复报名' } }")
  await h.run('togglePause()')
  h.run('hold = false')
  await h.run('editActivity()'); await flush()
  await h.run('pickVenueStore()')
  assert.deepEqual(plain(h.run('[venueStoreId.value, place.value]')), [6, '山里民宿'])
  h.run("title.value = '员工改的标题'; held[0]()"); await flush()
  assert.deepEqual(plain(h.run('[s.value, venueBooked.value, venueStoreId.value, place.value, title.value]')), [2, true, 5, '海坛路1号', '员工改的标题'])
  assert.match(h.log.toasts.at(-1), /刚有人报名了，场地和地点已换回本场原来的约定/)
  h.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row, title: p.title } } }')
  await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.venueStoreId, sent.title]')), [5, '员工改的标题'])
  h.stop()
})

test('⑨ 点了返回，还在路上的「打开」作废；通知直达读的时候员工已经去了别处，不把那一屏当直达屏；一键提交不怕同一场的刷新', async () => {
  const h = r9()
  h.run("apiStaffActivities = async () => ({ data: { rows: [{ activityId: 42, title: '活动 A' }, { activityId: 43, title: '活动 B' }], counts: {} } }); apiStaffActivityData = async id => ({ data: { title: id === 42 ? '活动 A' : '活动 B' } })")
  await h.run('openDetail(42, 3)')
  h.run('hold = true')
  await h.run('pickActivity()')
  h.run('hold = false; onBack()')
  h.run('actions.value[5].run()'); await flush()
  h.run('held[0]()'); await flush()
  assert.deepEqual(plain(h.run('[s.value, d.value.activityId]')), [3, 42], '选 B 之后返回又进 A 的看板，B 晚到不切')
  // openDetail 的结果：员工去了别处 = stale；打不开 = fail；正常 = ok
  h.run('hold = true; held.length = 0; s.value = 4')
  const p = h.run('openDetail(42)')
  h.run('onBack()'); h.run('held[0]()')
  assert.equal(await p, 'stale')
  h.run('hold = false; apiStaffActivity = async () => { throw new Error("x") }')
  assert.equal(await h.run('s.value = 1; openDetail(42)'), 'fail')
  const src = fs.readFileSync(new URL('../pages/staff/activities.vue', import.meta.url), 'utf8')
  assert.match(src, /const r = await openDetail\(Number\(q\.id\), s\.value === 3 \? 3 : 4\)\r?\n      if \(r === 'ok'\) \{ landing = s\.value; return \}[\s\S]{0,120}\r?\n      if \(r === 'stale'\) return/)
  h.stop()
  // 已核准的特殊场地：点「提交发布」时同一场的后台刷新换上了一份新内容，照样提交一次
  const a = r6()
  a.run(`globalThis.gate = []; apiStaffActivity = () => new Promise(r => gate.push(() => r({ data: { ...${JSON.stringify(R5)} } })))`)
  const o = a.run('openDetail(42)'); a.run('gate.shift()()'); await o; await flush()
  const rf = a.run('refreshDetail(42)')
  const pub = a.run('submitApproved()')
  a.run('gate.shift()()'); await rf; await flush()
  a.run('gate.shift()()'); await pub; await flush()
  assert.equal(a.run('puts.length'), 1, a.log.toasts.join(' / '))
  a.stop()
})

test('⑨ 采访页、投诉页只认最后一次读取；评价页带上页面上打分的主理人（没有主理人带 0）', async () => {
  let show, release, store = { storeId: 5, latest: null }, reads = 0
  const iv = runSetup('pages/staff/store-interview.vue', {
    ...interviewSession(),
    onShow: fn => { show = fn }, interviewChip: () => ({}), toast() {}, prompt: async () => '',
    apiInterviewStores: async () => { const data = { stores: [{ ...store }] }; if (++reads === 2) return new Promise(r => { release = () => r(data) }); return data },
    chooseAndUploadInterview: async () => { show(); return { url: '/v.mp4', seconds: 20 } },
    apiSubmitInterview: async () => { store = { ...store, latest: { subId: 7, status: 'pending' } } }
  })
  await show()
  await iv.run('upload(stores.value[0])')
  release(); await flush()
  assert.equal(iv.run('stores.value[0].latest && stores.value[0].latest.status'), 'pending', '选视频时发出的旧读取晚到不盖掉待审核')
  iv.stop()
  let enter, first, created = false
  const cp = runSetup('pages/jobs/complaint.vue', {
    onLoad: fn => { enter = fn }, experience: { account: { id: 9 } }, ensureSession: async () => {},
    get: async () => (created ? { data: [{ complaintId: 41 }] } : new Promise(r => { first = () => r({ data: [] }) })),
    post: async () => { created = true }, modal: async () => ({ confirm: true }), toast() {}
  })
  await enter({ storeId: '5' })
  await cp.run("category.value = '其他'; content.value = '乱收费'; submit()")
  first(); await flush()
  assert.equal(cp.run('mine.value[0] && mine.value[0].complaintId'), 41, '进页时的空列表晚到不抹掉新投诉')
  cp.stop()
  const sent = []
  const rv = runSetup('pages/profile/review.vue', {
    useScreen: () => vue.ref(1), apiWriteReview: async b => { sent.push(plain(b)); return { data: {} } }, toast() {}, replace() {}, setTimeout() {}
  })
  rv.run("target.value = { bizType: 'application', bizId: 12, host: { userId: 7, name: '阿东' } }; resetQuestions('application'); questions.value.forEach(q => { q.stars = 5 }); setHostStar(2)")
  await rv.run('submitReview()')
  rv.run("submitting.value = false; target.value = { bizType: 'application', bizId: 13 }; resetQuestions('application'); questions.value.forEach(q => { q.stars = 4 })")
  await rv.run('submitReview()')
  rv.run("submitting.value = false; target.value = { bizType: 'stay_order', bizId: 3 }; resetQuestions('stay_order'); questions.value.forEach(q => { q.stars = 4 })")
  await rv.run('submitReview()')
  assert.deepEqual(sent.map(b => b.hostUserId), [7, 0, undefined])
  rv.stop()
})

// ---------------------------------------------------------------- ⑩ 第十轮：保存后重开不拿旧内容；选择框开着时有人报名；直达时登录中返回；投诉页店名和提示
test('⑩ 保存后先看了别的活动、再打开刚保存的那场：读取和保存回执交叉时先再读一次，不摆出保存前的旧标题', async () => {
  const h = r9()
  await h.run('openDetail(42)')
  await h.run('editActivity()'); await flush()
  // 回执回来之前服务器还没写进去：这期间发出的读取拿到的是旧标题
  h.run("apiStaffEditActivity = (id, p) => new Promise(r => { globalThis.deliver = () => { Object.assign(row, { title: p.title }); r({ data: { ...row } }) } })")
  const sv = h.run("title.value = '新标题'; submit()"); await flush()
  h.run('onBack(); onBack()')
  await h.run('openDetail(43)')
  assert.equal(h.run('d.value.title'), '活动 B')
  h.run('onBack(); hold = true')
  const rd = h.run('openDetail(42)')
  h.run('deliver()'); await sv; await flush()
  h.run('held[0]()'); await flush()
  assert.notDeepEqual(plain(h.run('[s.value, d.value.title]')), [4, '活动 A'], '不先摆出保存前的旧标题')
  h.run('held[1]()'); await rd; await flush()
  assert.deepEqual(plain(h.run('[s.value, d.value.activityId, d.value.title]')), [4, 42, '新标题'])
  // 接着只改介绍：标题还是保存后的
  h.run('hold = false; globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row, ...p } } }')
  await h.run('editActivity()'); await flush()
  await h.run('submit()')
  assert.equal(h.run('sent && sent.title'), '新标题')
  h.stop()
})

test('⑩ 选店菜单、地图选点、改地点文字的框还开着时有人报名：回来的选择不写进表，场地地点按约定，并说清楚', async () => {
  // 换工主理人：选店菜单开着
  const h = r9()
  await h.run('openDetail(42)')
  await h.run('editActivity()'); await flush()
  h.run('globalThis.pick = null; pickPaged = () => new Promise(r => { pick = r })')
  const pv = h.run('pickVenueStore()'); await flush()
  h.run('row.count = 1'); await h.run('refreshDetail(42)'); await flush()
  h.run('pick(1)'); await pv; await flush()
  assert.deepEqual(plain(h.run('[venueBooked.value, venueStoreId.value, place.value]')), [true, 5, '海坛路1号'])
  assert.match(h.log.toasts.at(-1), /刚有人报名了，场地不能再换/)
  h.stop()
  // 特殊场地：地图开着
  const m = r9()
  m.run("Object.assign(row, { venueType: 'special', venueStoreId: 0, place: '北门', meetLat: 25, meetLng: 119, specialRoute: '路线', specialRisk: '预案', specialPeople: '15' })")
  await m.run('openDetail(42)')
  await m.run('editActivity()'); await flush()
  m.run('globalThis.loc = null; uni.chooseLocation = o => { loc = o }')
  const pm = m.run('pickSpecialPlace()'); await flush()
  assert.ok(m.run('!!loc'), '地图已打开')
  m.run('row.count = 1'); await m.run('refreshDetail(42)'); await flush()
  m.run("loc.success({ latitude: 26, longitude: 120, name: '新地点', address: '别处' })"); await pm; await flush()
  assert.deepEqual(plain(m.run('[place.value, meet.value]')), ['北门', { latitude: 25, longitude: 119 }])
  assert.match(m.log.toasts.at(-1), /刚有人报名了，地点不能再改/)
  m.stop()
  // 小院主理人改旧活动（没有场地类型）：改地点文字的框开着
  const k = r9()
  k.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '老地方' })")
  await k.run('openDetail(42)')
  await k.run('editActivity()'); await flush()
  k.run('globalThis.typed = null; sheet = async () => 1; prompt = () => new Promise(r => { typed = r })')
  const pk = k.run('pickPlace()'); await flush()
  k.run('row.count = 1'); await k.run('refreshDetail(42)'); await flush()
  k.run("typed('新地方')"); await pk; await flush()
  assert.equal(k.run('place.value'), '老地方')
  assert.match(k.log.toasts.at(-1), /刚有人报名了，地点不能再改/)
  k.stop()
})

test('⑩ 场地读取失败（503）时有人报名：场地按约定换回；重试读到后还是约定的店，保存带原店', async () => {
  let down = true
  const h = r9(async () => { if (down) throw Object.assign(new Error('忙'), { code: 503 }); return VENUES })
  await h.run('openDetail(42)')
  await h.run('editActivity()'); await flush()
  assert.equal(h.run('venueFail.value'), true)
  h.run("venueStoreId.value = 6; place.value = '山里民宿'") // 恢复的草稿里是另一家店
  h.run('row.count = 1'); await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[venueStoreId.value, place.value]')), [5, '海坛路1号'])
  down = false
  await h.run('retryVenues()'); await flush()
  assert.deepEqual(plain(h.run('[venueBooked.value, venueStoreId.value]')), [true, 5])
  h.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row, title: p.title } } }')
  await h.run('submit()')
  assert.equal(h.run('sent && sent.venueStoreId'), 5)
  h.stop()
})

test('⑩ 通知直达：登录还在恢复时员工点了返回，恢复完留在列表，不再打开那一场', async () => {
  let hooks
  const h = activities('manager', async () => VENUES, (s) => ({ useScreen: (_, x) => { hooks = x; return s } }))
  h.run('globalThis.reads = 0; apiStaffActivity = async id => { reads++; return { data: { activityId: id, title: "A" } } }; globalThis.sess = null; ensureSession = () => new Promise(r => { sess = r })')
  h.s.value = 4
  const ld = hooks.onLoad({ id: '42', s: '4' })
  h.run('onBack()')
  assert.equal(h.s.value, 1)
  h.run('sess()'); await ld; await flush()
  assert.deepEqual([h.s.value, h.run('reads')], [1, 0])
  h.stop()
})

test('⑩ 投诉页：店名按端只解一次（H5 带 % 的店名照常显示、照常读记录）；店里没有当地主理人时成功框不说「主理人已收到」', async () => {
  let enter, said
  const cp = runSetup('pages/jobs/complaint.vue', {
    onLoad: fn => { enter = fn }, experience: { account: { id: 9 } }, ensureSession: async () => {}, decodeQuery: q => q || {},
    get: async () => ({ data: [{ complaintId: 41 }] }), post: async () => ({ data: { complaintId: 42, hostAssigned: false } }),
    modal: async (t, c) => { said = c; return { confirm: true } }, toast() {}
  })
  await enter({ storeId: '5', name: '100%海边小店' }); await flush()
  assert.deepEqual(plain(cp.run('[storeName.value, mine.value[0] && mine.value[0].complaintId]')), ['100%海边小店', 41])
  await cp.run("category.value = '其他'; content.value = '乱收费'; submit()")
  assert.match(said, /袋鼠总部已收到，会安排当地负责人跟进/)
  assert.doesNotMatch(said, /主理人/)
  cp.stop()
  assert.match(src('pages/jobs/complaint.vue'), /const qq = decodeQuery\(q\)/)
})

// ---------------------------------------------------------------- ⑪ 第十一轮：回执不盖掉已显示的新报名、补读回来再开表；已报名旧活动补标地图位置；发布入口返回；看板选场作废
test('⑪ 保存回执晚到：页面上已显示的新报名不被回执盖回 0；补读回来前不开修改表，开表后场地锁着', async () => {
  const h = r9()
  await h.run('openDetail(42)')
  await h.run('editActivity()'); await flush()
  // 保存已经落地，回执晚到（回执是保存那一刻的：0 人）
  h.run("apiStaffEditActivity = (id, p) => { Object.assign(row, { title: p.title }); const data = { ...row }; return new Promise(r => { globalThis.deliver = () => r({ data }) }) }")
  const sv = h.run("title.value = '新标题'; submit()"); await flush()
  h.run('onBack(); onBack(); row.count = 1')
  await h.run('openDetail(42)')
  assert.deepEqual(plain(h.run('[s.value, d.value.title, d.value.count]')), [4, '新标题', 1])
  h.run('hold = true')
  h.run('deliver()'); await sv; await flush()
  assert.equal(h.run('d.value.count'), 1, '回执不把已显示的 1 人盖回 0')
  h.run('globalThis.vc = 0; const v0 = apiActivityVenues; apiActivityVenues = async () => { vc++; return v0() }')
  const ed = h.run('editActivity()'); await flush()
  assert.equal(h.run('s.value'), 4, '补读回来前不开表')
  assert.match(h.log.toasts.at(-1), /正在核对这场活动的最新内容/)
  await h.run('editActivity()') // 等的时候再点：只提示，不重复开表
  h.run('held[0]()'); await ed; await flush()
  assert.deepEqual(plain(h.run('[s.value, venueBooked.value, venueStoreId.value, title.value, vc]')), [2, true, 5, '新标题', 1])
  h.stop()
})

test('⑪ 已有人报名的旧活动原来没标地图位置：地点文字锁着，可以补标地图位置；原来标过的不能换点', async () => {
  const k = r9()
  k.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: null, meetLng: null, count: 2 })")
  await k.run('openDetail(42)')
  await k.run('editActivity()'); await flush()
  assert.equal(k.run('meetAddable.value'), true)
  k.run("globalThis.mapCalls = 0; uni.chooseLocation = o => { mapCalls++; o.success({ name: '别的地方', address: '别处', latitude: 25.51, longitude: 119.79 }) }")
  await k.run('pickLegacyPlace()'); await flush()
  assert.deepEqual(plain(k.run('[mapCalls, place.value, meet.value]')), [1, '海坛路1号', { latitude: 25.51, longitude: 119.79 }])
  k.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row } } }')
  await k.run('submit()')
  assert.deepEqual(plain(k.run('sent && [sent.place, sent.meetLat, sent.meetLng]')), ['海坛路1号', 25.51, 119.79])
  k.stop()
  // 原来标过：不能换点，只提示
  const m = r9()
  m.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: 25.5, meetLng: 119.7, count: 2 })")
  await m.run('openDetail(42)'); await m.run('editActivity()'); await flush()
  m.run('globalThis.mapCalls = 0; uni.chooseLocation = () => { mapCalls++ }')
  await m.run('pickLegacyPlace()')
  assert.equal(m.run('mapCalls'), 0)
  assert.match(m.log.toasts.at(-1), /有人报名了，地点不能再改/)
  m.stop()
  // 换工主理人（场地模式）：已报名的旧活动，场地一栏下多一行「地图位置」可以补标
  const g = r9()
  g.run("Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: null, meetLng: null, count: 2 })")
  await g.run('openDetail(42)'); await g.run('editActivity()'); await flush()
  assert.deepEqual(plain(g.run('[venueLegacy.value, meetAddable.value]')), [true, true])
  assert.match(g.template, /<view v-if="venueLegacy && meetAddable" class="fc-row" hover-class="k-press" @click="addMeetPoint">/)
  g.run("uni.chooseLocation = o => o.success({ name: 'x', latitude: 25.52, longitude: 119.8 })")
  await g.run('addMeetPoint()'); await flush()
  assert.deepEqual(plain(g.run('[place.value, meet.value]')), ['海坛路1号', { latitude: 25.52, longitude: 119.8 }])
  g.stop()
})

test('⑪ 工作台「发布」入口：登录还在恢复时点了返回，恢复完留在列表；看板选场等列表时离开看板，回来不弹菜单、不跳走', async () => {
  let hooks
  const h = activities('manager', async () => VENUES, (s) => ({ useScreen: (_, x) => { hooks = x; return s } }))
  h.run('globalThis.sess = null; ensureSession = () => new Promise(r => { sess = r })')
  h.s.value = 2
  const ld = hooks.onLoad({ create: '1', s: '2' })
  h.run('onBack()')
  assert.equal(h.s.value, 1)
  h.run('sess()'); await ld; await flush()
  assert.equal(h.s.value, 1)
  h.stop()
  const b = r9()
  b.run("globalThis.listGate = null; globalThis.menus = 0; apiStaffActivities = () => new Promise(r => { listGate = () => r({ data: { rows: [{ activityId: 42, title: '活动 A' }, { activityId: 43, title: '活动 B' }], counts: {} } }) }); pickPaged = async () => { menus++; return 1 }")
  await b.run('openDetail(42, 3)')
  const pa = b.run('pickActivity()'); await flush()
  b.run('onBack()')
  await b.run('editActivity()'); await flush()
  b.run("intro.value = '写到一半的介绍'")
  b.run('listGate()'); await pa; await flush()
  assert.deepEqual(plain(b.run('[menus, s.value, d.value.activityId, intro.value]')), [0, 2, 42, '写到一半的介绍'])
  b.stop()
  // 投诉页顶部说明不再许诺「当地主理人」一定收到（没有主理人的店由城市负责人和总部跟进）
  assert.doesNotMatch(src('pages/jobs/complaint.vue'), /投诉会同时发给这家店的当地主理人/)
})

// ---------------------------------------------------------------- ⑫ 第十二轮：补读失败后再点「修改」先重读；等待只管那一场、进别的页面作废；补标的点存草稿后能恢复
test('⑫ 补读失败：这一场还没核实，再点「修改」先重读，读到了才开表，不带回保存前的旧标题；读不到只提示不开表', async () => {
  const h = r9()
  await h.run('openDetail(42)')
  await h.run('editActivity()'); await flush()
  // PUT 还没落地时返回列表重开：详情读到旧标题
  h.run("apiStaffEditActivity = (id, p) => new Promise(r => { globalThis.deliver = () => { Object.assign(row, { title: p.title }); r({ data: { ...row } }) } })")
  const sv = h.run("title.value = '新标题'; submit()"); await flush()
  h.run('onBack(); onBack()')
  await h.run('openDetail(42)')
  assert.equal(h.run('d.value.title'), '活动 A')
  // 保存落地、回执到了；补读遇到网络错误
  h.run('globalThis.down = true; globalThis.a0 = apiStaffActivity; apiStaffActivity = async id => { if (down) throw new Error("断网"); return a0(id) }')
  h.run('deliver()'); await sv; await flush()
  assert.equal(h.run('unsure'), 42)
  await h.run('editActivity()'); await flush()
  assert.equal(h.run('s.value'), 4, '读不到：不开表')
  assert.match(h.log.toasts.at(-1), /活动刷新失败，请稍后再点「修改活动」/)
  h.run('down = false')
  await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[s.value, title.value, unsure]')), [2, '新标题', 0])
  h.run("globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row, ...p } } }; intro.value = '只改介绍'")
  await h.run('submit()')
  assert.equal(h.run('sent && sent.title'), '新标题')
  h.stop()
})

test('⑫ A 还在核对时打开 B：B 照常能改，A 读回来不换表；等 A 的时候进了成员管理（页面被盖住），A 读回来也不在底下开表', async () => {
  const h = r9()
  await h.run('openDetail(42)')
  h.run('hold = true; settle(42)')
  const ea = h.run('editActivity()'); await flush()
  assert.equal(h.run('s.value'), 4)
  h.run('hold = false; onBack()')
  await h.run('openDetail(43)')
  await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[s.value, editId.value]')), [2, 43], '别的场照常开')
  h.run('held[0]()'); await ea; await flush()
  assert.deepEqual(plain(h.run('[s.value, editId.value]')), [2, 43], 'A 读回来不换表')
  h.stop()
  const m = r9(undefined, (s, log) => ({ onHide: fn => (log.hide = log.hide || []).push(fn) }))
  await m.run('openDetail(42)')
  m.run('hold = true; settle(42)')
  const em = m.run('editActivity()'); await flush()
  m.log.hide.forEach(f => f())
  m.run('held[0]()'); await em; await flush()
  assert.equal(m.run('s.value'), 4, '进了成员管理：A 读回来不在底下开表')
  m.stop()
})

test('⑫ 已报名旧活动补标的地图位置存进草稿：恢复草稿后照样提交；期间服务端已有坐标就以服务端为准', async () => {
  for (const role of ['keeper', 'manager']) {
    const h = r9()
    h.run(`currentStaffStore.value.roleCode = '${role}'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: null, meetLng: null, count: 2 })`)
    await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
    h.run("uni.chooseLocation = o => o.success({ name: 'x', latitude: 25.51, longitude: 119.79 })")
    await h.run('addMeetPoint()'); await flush()
    h.run("intro.value = '草稿里的介绍'")
    await h.run('saveDraft()'); await flush()
    assert.deepEqual(plain(h.run('dr6 && dr6.meet')), { latitude: 25.51, longitude: 119.79 }, role)
    h.run('onBack()')
    await h.run('editActivity()'); await flush()
    assert.deepEqual(plain(h.run('[place.value, meet.value, intro.value]')), ['海坛路1号', { latitude: 25.51, longitude: 119.79 }, '草稿里的介绍'], role)
    h.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row } } }')
    await h.run('submit()')
    assert.deepEqual(plain(h.run('sent && [sent.place, sent.meetLat, sent.meetLng]')), ['海坛路1号', 25.51, 119.79], role)
    h.stop()
  }
  // 存草稿之后服务端已经有了坐标：恢复草稿时用服务端的
  const k = r9()
  k.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: null, meetLng: null, count: 2 })")
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  k.run("uni.chooseLocation = o => o.success({ name: 'x', latitude: 25.51, longitude: 119.79 })")
  await k.run('addMeetPoint()'); await flush()
  await k.run('saveDraft()'); await flush()
  k.run('onBack(); onBack(); row.meetLat = 25.6; row.meetLng = 119.6')
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  assert.deepEqual(plain(k.run('meet.value')), { latitude: 25.6, longitude: 119.6 })
  k.stop()
})

// ---------------------------------------------------------------- ⑬ 第十三轮：草稿只恢复「补标」的点；回前台再点「修改」按这次点击算；修改途中服务端有了正式点就换上
test('⑬ 没人报名时试选了同名的合作店、存了草稿，之后有人报名：恢复草稿不带进那家店的坐标；补标的点照样恢复', async () => {
  const h = r9()
  h.run("Object.assign(row, { venueType: '', venueStoreId: 0, place: '海边小店', meetLat: null, meetLng: null, count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run('pickPaged = async () => 0')
  await h.run("setVenueType('store'); pickVenueStore()"); await flush()
  assert.deepEqual(plain(h.run('[venueStoreId.value, place.value, meet.value]')), [5, '海边小店', { latitude: 25.5, longitude: 119.7 }])
  h.run("intro.value = '草稿里的介绍'")
  await h.run('saveDraft()'); await flush()
  h.run('onBack(); onBack(); row.count = 1')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[venueLegacy.value, place.value, meet.value, intro.value]')), [true, '海边小店', null, '草稿里的介绍'])
  h.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row } } }')
  await h.run('submit()')
  assert.deepEqual(plain(h.run("sent && [sent.place, 'meetLat' in sent, 'meetLng' in sent, sent.intro]")), ['海边小店', false, false, '草稿里的介绍'], '不带地图位置（服务端保持没有点）')
  h.stop()
})

test('⑬ 等核对时切到后台、回来又点了一次「修改」：读回来按这次点击开表', async () => {
  const h = r9(undefined, (s, log) => ({ onHide: fn => (log.hide = log.hide || []).push(fn) }))
  await h.run('openDetail(42)')
  h.run('hold = true; settle(42)')
  const e1 = h.run('editActivity()'); await flush()
  h.log.hide.forEach(f => f())
  const e2 = h.run('editActivity()'); await flush()
  assert.equal(h.run('s.value'), 4)
  assert.equal(h.run('reads'), 2, '只读了一次（打开一次 + 核对一次），没有再发')
  h.run('held[0]()'); await Promise.all([e1, e2]); await flush()
  assert.deepEqual(plain(h.run('[s.value, editId.value]')), [2, 42])
  h.stop()
})

test('⑬ 修改已报名的旧活动时别人刚标好了地图位置：表上换成正式的点并说清楚，正在写的介绍留着，保存照常', async () => {
  for (const restore of [false, true]) {
    const h = r9()
    h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: null, meetLng: null, count: 2 })")
    await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
    h.run("uni.chooseLocation = o => o.success({ name: 'x', latitude: 25.51, longitude: 119.79 })")
    await h.run('addMeetPoint()'); await flush()
    if (restore) { await h.run('saveDraft()'); h.run('onBack()'); await h.run('editActivity()'); await flush() }
    assert.deepEqual(plain(h.run('meet.value')), { latitude: 25.51, longitude: 119.79 })
    h.run("intro.value = '正在写的介绍'; row.meetLat = 25.6; row.meetLng = 119.6")
    await h.run('refreshDetail(42)'); await flush()
    assert.deepEqual(plain(h.run('[s.value, meet.value, intro.value, meetAddable.value]')), [2, { latitude: 25.6, longitude: 119.6 }, '正在写的介绍', false], 'restore=' + restore)
    assert.match(h.log.toasts.at(-1), /刚标好了地图位置/)
    h.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row } } }')
    await h.run('submit()')
    assert.deepEqual(plain(h.run('sent && [sent.meetLat, sent.meetLng, sent.intro]')), [25.6, 119.6, '正在写的介绍'], 'restore=' + restore)
    h.stop()
  }
})

// ---------------------------------------------------------------- ⑭ 第十四轮：补标来源跟着草稿走；正式点被清除表上跟着去掉；后台按打开时那一版办事、删了店的投诉采访能办完
test('⑭ 补标的点存草稿后报名清零、只改介绍再存，又有人报名：恢复草稿照样带上补标的点', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: null, meetLng: null, count: 2 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("uni.chooseLocation = o => o.success({ name: 'x', latitude: 25.51, longitude: 119.79 })")
  await h.run('addMeetPoint()'); await flush()
  await h.run('saveDraft()'); await flush()
  h.run('onBack(); onBack(); row.count = 0')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('meet.value')), { latitude: 25.51, longitude: 119.79 })
  h.run("intro.value = '只改了介绍'")
  await h.run('saveDraft()'); await flush()
  assert.equal(h.run('dr6.meetAdded'), true, '恢复出来的补标点再存草稿，来源照样记着')
  h.run('onBack(); onBack(); row.count = 1')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[meet.value, intro.value]')), [{ latitude: 25.51, longitude: 119.79 }, '只改了介绍'])
  h.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row } } }')
  await h.run('submit()')
  assert.deepEqual(plain(h.run('sent && [sent.place, sent.meetLat, sent.meetLng, sent.intro]')), ['海坛路1号', 25.51, 119.79, '只改了介绍'])
  h.stop()
})

test('⑭ 修改已报名旧活动时正式的点刚被别处清除：表上跟着去掉并说清楚，只改介绍不把旧点写回去；说不清来源的草稿点不带上并提示', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: 25.5, meetLng: 119.7, count: 2 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('meet.value')), { latitude: 25.5, longitude: 119.7 })
  h.run("intro.value = '正在写的介绍'; row.meetLat = null; row.meetLng = null")
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[s.value, meet.value, intro.value, meetAddable.value]')), [2, null, '正在写的介绍', true])
  assert.match(h.log.toasts.at(-1), /刚被清除了/)
  h.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row } } }')
  await h.run('submit()')
  assert.deepEqual(plain(h.run("sent && ['meetLat' in sent, 'meetLng' in sent, sent.intro]")), [false, false, '正在写的介绍'])
  h.stop()
  // 草稿里有点、却没记来源（老草稿）：不带上，并告诉员工需要的话重新补标
  const k = r9()
  k.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: null, meetLng: null, count: 2 })")
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  k.run("uni.chooseLocation = o => o.success({ name: 'x', latitude: 25.51, longitude: 119.79 })")
  await k.run('addMeetPoint()'); await flush()
  await k.run('saveDraft()'); await flush()
  k.run('delete dr6.meetAdded; onBack()')
  await k.run('editActivity()'); await flush()
  assert.equal(k.run('meet.value'), null)
  assert.match(k.log.toasts.at(-1), /没有带上，需要的话请重新补标/)
  k.stop()
})

const HOST_ADMIN = '../RuoYi-Vue3/src/views/kangaroo/host/'
const storeRoute = () => ({ query: {} })
test('⑭ 总部后台：审核带上看到的那一版、资源登记带上这一行的合作店、门店只按改过的项保存；报备被改过就关掉旧弹窗刷新', async () => {
  const sent = []
  let loads = 0
  const conflict = Object.assign(new Error('发起人刚改过这份报备，请刷新后重新查看再审核'), { isBusinessError: true })
  let reject = false
  const audit = runSetup(HOST_ADMIN + 'HostAudit.vue', { defineProps: () => ({ section: 'venues' }), ElMessage: { success() {} },
    handleHost: async (section, id, body) => { sent.push([section, id, plain(body)]); if (reject) throw conflict } })
  audit.run('list.value = { load: async () => { globalThis.__loads = (globalThis.__loads || 0) + 1 } }')
  audit.run("show({ activityId: 42, title: '活动', venueStatus: 'pending', place: '东门', specialRoute: '东门路线', specialPeople: '15', specialRisk: '原地避雨', meetLat: 25.51, meetLng: null }); note.value = '依据东门路线'")
  await audit.run('decide(true)')
  assert.deepEqual(sent.at(-1), ['venues', 42, { pass: true, note: '依据东门路线', seen: { place: '东门', specialRoute: '东门路线', specialPeople: '15', specialRisk: '原地避雨', meetLat: 25.51, meetLng: null } }])
  reject = true
  audit.run("show({ activityId: 42, title: '活动', venueStatus: 'pending', place: '东门', specialRoute: '东门路线', specialPeople: '15', specialRisk: '原地避雨' }); note.value = '依据东门路线'")
  await audit.run('decide(false)')
  assert.equal(audit.run('open.value'), false, '报备被改过：关掉旧弹窗、刷新列表')
  assert.equal(audit.run('globalThis.__loads'), 2)
  audit.stop()
  // 采访审核照旧不带 seen
  const iv = runSetup(HOST_ADMIN + 'HostAudit.vue', { defineProps: () => ({ section: 'interviews' }), ElMessage: { success() {} },
    handleHost: async (section, id, body) => { sent.push([section, id, plain(body)]) } })
  iv.run("list.value = { load: async () => {} }; show({ subId: 91, status: 'pending' }); note.value = '不清楚'")
  await iv.run('decide(false)')
  assert.deepEqual(sent.at(-1), ['interviews', 91, { pass: false, note: '不清楚' }])
  iv.stop()
  const res = runSetup(HOST_ADMIN + 'resources.vue', { handleHost: async (section, id, body) => { sent.push([section, id, plain(body)]) } })
  res.run('list.value = { load: async () => {} }')
  await res.run("change({ activityId: 42, storeId: 5, storeName: '五号店' }, 'douyin', true)")
  assert.deepEqual(sent.at(-1), ['resources', 42, { resource: 'douyin', enabled: true, storeId: 5 }])
  res.stop()
  const store = runSetup(HOST_ADMIN + 'stores.vue', { useRoute: storeRoute, ElMessage: { success() {} }, managers: async () => ({ data: [] }),
    saveStore: async (id, body) => { sent.push(['stores', id, plain(body)]) } })
  store.run('list.value = { load: async () => {} }')
  assert.equal(store.run('tab.value'), 'stores')
  await store.run("edit({ storeId: 5, storeName: '五号店', city: '平潭', hostUserId: null, hostName: '', signedTime: '2026-12-01 00:00:00', exclusivePrice: '每人50元', contactName: '陈姐', contactPhone: '138' })")
  await store.run("form.value.contactName = '张姐'; save()")
  assert.deepEqual(sent.at(-1), ['stores', 5, { hostUserId: null, signedTime: '2026-12-01', exclusivePrice: '每人50元', contactName: '张姐',
    seen: { hostUserId: null, signedTime: '2026-12-01', exclusivePrice: '每人50元', contactName: '陈姐' } }])
  store.stop()
})

test('⑭ 总部后台投诉：先打开详情再读可转交的人；门店已删除不读、不给转交，照样能补充说明、关闭', async () => {
  let calls = 0
  const c = runSetup(HOST_ADMIN + 'complaints.vue', { managers: () => { calls++; return new Promise(() => {}) }, handleHost: async () => {}, ElMessage: { success() {} } })
  c.run("show({ complaintId: 81, storeId: 5, storeName: '五号店', category: '其他', status: 'new', storeDelFlag: '0' })")
  assert.deepEqual(plain(c.run('[open.value, gone(row.value)]')), [true, false], '可转交的人还没读回来也先打开')
  assert.equal(calls, 1)
  c.run("show({ complaintId: 82, storeId: 6, storeName: '六号店', category: '其他', status: 'new', storeDelFlag: '2' })")
  assert.deepEqual(plain(c.run('[open.value, gone(row.value), people.value.length]')), [true, true, 0])
  assert.equal(calls, 1, '门店已删除：不读可转交的人')
  assert.match(c.template, /<el-option v-if="!gone\(row\)" label="转交负责人" value="assign" \/>/)
  c.stop()
})

// ---------------------------------------------------------------- ⑮ 第十五轮：补标的点认地点；有人报名又清零再报名，补的点留着；表上的点员工没动过就跟着服务端；后台只关自己那张表
test('⑮ 补标的点只算给当时那个地点：地点文字变了，存草稿就不再记「补标」', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: null, meetLng: null, count: 2 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("uni.chooseLocation = o => o.success({ name: 'x', latitude: 25.51, longitude: 119.79 })")
  await h.run('addMeetPoint()'); await flush()
  await h.run('saveDraft()'); await flush()
  assert.equal(h.run('dr6.meetAdded'), true)
  h.run("place.value = '西门'")
  await h.run('saveDraft()'); await flush()
  assert.equal(h.run('dr6.meetAdded'), false, '给东门补的点不能变成西门的')
  h.stop()
})

test('⑮ 补标后报名清零、又有人报名：地点没变，补的点留在表上，保存照常带上', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: null, meetLng: null, count: 2 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("uni.chooseLocation = o => o.success({ name: 'x', latitude: 25.51, longitude: 119.79 })")
  await h.run('addMeetPoint()'); await flush()
  h.run('row.count = 0'); await h.run('refreshDetail(42)'); await flush()
  h.run('row.count = 1'); await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[s.value, place.value, meet.value]')), [2, '海坛路1号', { latitude: 25.51, longitude: 119.79 }])
  h.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row } } }')
  await h.run('submit()')
  assert.deepEqual(plain(h.run('sent && [sent.place, sent.meetLat, sent.meetLng]')), ['海坛路1号', 25.51, 119.79])
  h.stop()
})

test('⑮ 没人报名的旧活动：表上的点员工没动过，服务端清掉或改了就跟着走并说清楚；员工自己选过的点留着', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '海坛路1号', meetLat: 25.5, meetLng: 119.7, count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('meet.value')), { latitude: 25.5, longitude: 119.7 })
  h.run("intro.value = '正在写的介绍'; row.meetLat = null; row.meetLng = null")
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[s.value, meet.value, intro.value]')), [2, null, '正在写的介绍'])
  assert.match(h.log.toasts.at(-1), /刚被清除了/)
  h.run('row.meetLat = 25.6; row.meetLng = 119.6')
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('meet.value')), { latitude: 25.6, longitude: 119.6 })
  assert.match(h.log.toasts.at(-1), /刚被改过/)
  h.run("uni.chooseLocation = o => o.success({ name: '东门', address: '', latitude: 25.7, longitude: 119.8 })")
  await h.run('pickMeetPoint()'); await flush()
  h.run('row.meetLat = 25.65; row.meetLng = 119.65')
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('meet.value')), { latitude: 25.7, longitude: 119.8 }, '员工自己选的点不被换掉')
  h.stop()
})

test('⑮ 总部后台：先点的店候选人晚回来不改后来打开的表；上一单保存、审核晚回来不关新打开的；「请刷新」（含 500）关掉自己那张、刷新列表', async () => {
  const waits = {}
  const later = key => new Promise((res, rej) => { waits[key] = { res, rej } })
  const store = runSetup(HOST_ADMIN + 'stores.vue', { useRoute: storeRoute, ElMessage: { success() {} }, managers: id => later('m' + id), saveStore: id => later('s' + id) })
  assert.equal(store.run('tab.value'), 'stores')
  store.run('globalThis.__loads = 0; list.value = { load: async () => { globalThis.__loads++ } }')
  const A = "{ storeId: 5, storeName: '五号店', hostUserId: null, signedTime: null, exclusivePrice: '', contactName: '陈姐' }"
  const B = "{ storeId: 6, storeName: '六号店', hostUserId: 9, signedTime: null, exclusivePrice: '', contactName: '李哥' }"
  const ea = store.run(`edit(${A})`), eb = store.run(`edit(${B})`)
  waits.m6.res({ data: [{ userId: 9 }] }); await eb
  waits.m5.res({ data: [{ userId: 7 }] }); await ea
  assert.deepEqual(plain(store.run('[open.value, form.value.storeId, people.value]')), [true, 6, [{ userId: 9 }]], '先点的五号店候选人晚回来，不改六号店的表')
  const sv = store.run('save()')
  const e2 = store.run(`edit(${A})`); waits.m5.res({ data: [] }); await e2
  waits.s6.res(); await sv; await flush()
  assert.deepEqual(plain(store.run('[open.value, form.value.storeId, globalThis.__loads]')), [true, 5, 1], '六号店保存晚回来：不关五号店的表，列表照常刷新')
  const s5 = store.run('save()'); waits.s5.rej(new Error('「店负责人」刚被别人改过，请刷新后再改')); await s5
  assert.deepEqual(plain(store.run('[open.value, globalThis.__loads]')), [false, 2])
  store.stop()

  const asks = []
  const audit = runSetup(HOST_ADMIN + 'HostAudit.vue', { defineProps: () => ({ section: 'venues' }), ElMessage: { success() {} },
    handleHost: () => new Promise((res, rej) => asks.push({ res, rej })) })
  audit.run('globalThis.__loads = 0; list.value = { load: async () => { globalThis.__loads++ } }')
  audit.run("show({ activityId: 42, venueStatus: 'pending', place: '东门' })")
  const d1 = audit.run('decide(true)')
  audit.run("show({ activityId: 43, venueStatus: 'pending', place: '西门' })")
  asks[0].res(); await d1
  assert.deepEqual(plain(audit.run('[open.value, row.value.activityId]')), [true, 43], '上一单审核晚回来不关这一单')
  // 别人已经审完：服务端回 500「场地状态已变化，请刷新」（后台请求封装里 500 不带 isBusinessError）
  const d2 = audit.run('decide(false)'); asks[1].rej(new Error('场地状态已变化，请刷新')); await d2
  assert.deepEqual(plain(audit.run('[open.value, globalThis.__loads]')), [false, 2])
  audit.stop()
})

// ---------------------------------------------------------------- ⑯ 第十六轮：场地、地点、地图位置员工没动过就整组跟着服务端（只看员工有没有操作）；草稿也记着；后台只关自己那张表
const sentOf = (h) => h.run('globalThis.sent = null; apiStaffEditActivity = async (id, p) => { sent = p; return { data: { ...row } } }')
test('⑯ 没动过地点：刷新读到地名和地图位置一起改了，表上一起换成新的；只改介绍保存，发的是新地名配新点', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: 25.51, meetLng: 119.79, count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '只改介绍'; Object.assign(row, { place: '西门', meetLat: 25.52, meetLng: 119.8 })")
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[place.value, meet.value, intro.value]')), ['西门', { latitude: 25.52, longitude: 119.8 }, '只改介绍'])
  assert.match(h.log.toasts.at(-1), /场地或地点刚被改过/)
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('sent && [sent.place, sent.meetLat, sent.meetLng, sent.intro]')), ['西门', 25.52, 119.8, '只改介绍'])
  h.stop()
})

test('⑯ 员工在地图上重新确认了同一个点（只是改了名字）：算动过，晚到的刷新不换掉', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: 25.51, meetLng: 119.79, count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("uni.chooseLocation = o => o.success({ name: '东门二楼', address: '', latitude: 25.51, longitude: 119.79 })")
  await h.run('pickPlace()'); await flush()
  h.run('Object.assign(row, { meetLat: 25.55, meetLng: 119.84 })')
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[place.value, meet.value]')), ['东门二楼', { latitude: 25.51, longitude: 119.79 }])
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('sent && [sent.place, sent.meetLat, sent.meetLng]')), ['东门二楼', 25.51, 119.79])
  h.stop()
})

test('⑯ 特殊场地没人报名：刷新读到正式点已清除（报备重新待审），只改介绍保存不把旧点写回去', async () => {
  const h = r9()
  h.run("Object.assign(row, { venueType: 'special', venueStoreId: 0, storeId: 0, place: '东门', specialRoute: '东门路线', specialRisk: '原地避雨', specialPeople: '15', meetLat: 25.51, meetLng: 119.79, count: 0, status: 'draft', venueStatus: 'approved' })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[venueType.value, meet.value]')), ['special', { latitude: 25.51, longitude: 119.79 }])
  h.run("intro.value = '只改介绍'; Object.assign(row, { meetLat: null, meetLng: null, venueStatus: 'pending', specialRoute: '新路线' })")
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[meet.value, specialRoute.value, intro.value]')), [null, '新路线', '只改介绍'], '没动过的路线也跟着服务端')
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run("sent && ['meetLat' in sent, sent.specialRoute, sent.intro]")), [false, '新路线', '只改介绍'])
  h.stop()
})

test('⑯ 只改介绍存的草稿：之后正式点被清除，恢复草稿只带回介绍，不复活旧点；老草稿地点和现在不一样先问员工', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: 25.51, meetLng: 119.79, count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '草稿里的介绍'")
  await h.run('saveDraft()'); await flush()
  assert.deepEqual(plain(h.run('[dr6.locTouched, dr6.locBase.place]')), [false, '东门'])
  h.run('onBack(); onBack(); row.meetLat = null; row.meetLng = null')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[place.value, meet.value, intro.value]')), ['东门', null, '草稿里的介绍'])
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run("sent && ['meetLat' in sent, sent.intro]")), [false, '草稿里的介绍'])
  h.stop()
  // 老草稿（没记动没动过）：地点和现在不一样就问；选「用现在的」留服务端的，选「用草稿里的」用草稿的
  for (const useDraft of [false, true]) {
    const k = r9()
    k.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '西门', meetLat: null, meetLng: null, count: 0 })")
    k.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', meet: { latitude: 25.51, longitude: 119.79 }, intro: '老草稿' };
      globalThis.asked = []; modal = async (t) => { asked.push(t); return t === '草稿里的地点和现在不一样' ? (${useDraft} ? { confirm: true } : { cancel: true }) : { confirm: true } }`)
    await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
    assert.deepEqual(plain(k.run('asked')), ['恢复草稿', '草稿里的地点和现在不一样'])
    assert.deepEqual(plain(k.run('[place.value, meet.value, intro.value]')), useDraft ? ['东门', { latitude: 25.51, longitude: 119.79 }, '老草稿'] : ['西门', null, '老草稿'])
    k.stop()
  }
})

test('⑯ 总部后台：投诉、规则只关自己那张；迟到的城市列表不换掉后来打开的规则；删了店的投诉能撤回转交；报备显示地图位置', async () => {
  const waits = {}
  const later = key => new Promise((res, rej) => { waits[key] = { res, rej } })
  const sent = []
  const c = runSetup(HOST_ADMIN + 'complaints.vue', { managers: () => new Promise(() => {}), ElMessage: { success() {} },
    handleHost: (section, id, body) => { sent.push([id, plain(body)]); return later('c' + id) } })
  c.run('globalThis.__loads = 0; list.value = { load: async () => { globalThis.__loads++ } }')
  c.run("show({ complaintId: 81, storeId: 5, storeName: '五号店', status: 'new', storeDelFlag: '0', handlerId: 7 }); note.value = '已联系'")
  const s81 = c.run('save()')
  c.run("show({ complaintId: 82, storeId: 6, storeName: '六号店', status: 'new', storeDelFlag: '2', handlerId: null, assigneeId: 14 }); note.value = '回电说明'")
  waits.c81.res(); await s81
  assert.deepEqual(plain(c.run('[open.value, row.value.complaintId, note.value, globalThis.__loads]')), [true, 82, '回电说明', 1])
  assert.match(c.template, /v-if="gone\(row\) && row\.assigneeId!=null" label="撤回转交（交回门店负责人）" value="unassign"/)
  c.run("action.value = 'unassign'"); const s82 = c.run('save()'); waits.c82.res(); await s82
  assert.deepEqual(sent.at(-1), [82, { action: 'assign', note: '回电说明', hostUserId: null }])
  assert.equal(c.run('open.value'), false)
  c.stop()

  const rules = runSetup(HOST_ADMIN + 'rules.vue', { ElMessage: { success() {} }, ElMessageBox: {}, cities: () => later('cities'), saveRule: (city, key) => later('r' + key), removeRule: async () => {} })
  rules.run('list.value = { load: async () => {} }')
  const e1 = rules.run("edit({ ruleKey: 'complaint.response_hours', label: '投诉响应时限', unit: '小时', ruleValue: '24', cityId: 0 }, true)")
  rules.run("edit({ ruleKey: 'interview.reward', label: '采访奖励', unit: '元', ruleValue: '10', cityId: 0 }, false); form.value.ruleValue = 15")
  waits.cities.res({ data: [{ cityId: 1, name: '平潭' }] }); await e1
  assert.deepEqual(plain(rules.run('[open.value, form.value.ruleKey, form.value.ruleValue]')), [true, 'interview.reward', 15], '迟到的城市列表不换掉后来打开的规则')
  const sv = rules.run('save()')
  rules.run("edit({ ruleKey: 'complaint.daily_limit', label: '每人每天投诉', unit: '条', ruleValue: '3', cityId: 0 }, false); form.value.ruleValue = 5")
  waits['rinterview.reward'].res(); await sv
  assert.deepEqual(plain(rules.run('[open.value, form.value.ruleKey, form.value.ruleValue]')), [true, 'complaint.daily_limit', 5], '上一张的保存结果不关这一张')
  rules.stop()

  const audit = runSetup(HOST_ADMIN + 'HostAudit.vue', { defineProps: () => ({ section: 'venues' }), ElMessage: { success() {} }, handleHost: async () => {} })
  assert.equal(audit.run("pointText({ meetLat: 25.51, meetLng: '119.79' })"), '25.510000, 119.790000')
  assert.equal(audit.run('pointText({ meetLat: null, meetLng: null })'), '未标')
  assert.match(audit.template, /label="地图位置">\{\{ pointText\(row\) \}\}/)
  audit.stop()
})

// ---------------------------------------------------------------- ⑰ 第十七轮：修改带上 seen（表是从哪一版带出来的），服务端只存这次真改了的、两边改得不一样先问；老草稿、补标、名额的边角
test('⑰ 只改介绍保存带上表打开时那一版（seen）；名额没改就跟着刷新，改过的留着、别人也改了先提示', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: 25.51, meetLng: 119.79, count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '只改介绍'")
  sentOf(h); await h.run('submit()')
  // 第十八轮起 seen 带全表上每一项（介绍是带出来的那一版，不是这次改的）
  assert.deepEqual(plain(h.run('sent.seen')), { venueType: '', venueStoreId: 0, place: '东门', meetLat: 25.51, meetLng: 119.79, specialRoute: '', specialRisk: '', capacity: 15,
    category: '其他', title: '活动 A', cover: '', productKind: 'activity', startTime: '2026-12-10 09:00', endTime: '2026-12-10 12:00', feeKind: 'free', feeYuan: '0',
    intro: '', safetyNote: '', deadline: '' })
  h.stop()
  for (const mine of ['', '18']) {
    const k = r9()
    k.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', count: 0 })")
    await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
    if (mine) k.run(`people.value = '${mine}'`)
    k.run('row.capacity = 22'); await k.run('refreshDetail(42)'); await flush()
    assert.equal(k.run('people.value'), mine || '22')
    assert.match(k.log.toasts.at(-1), mine ? /名额刚被别人改过/ : /名额刚被改成 22 人/)
    sentOf(k); await k.run('submit()')
    assert.deepEqual(plain(k.run('[sent.capacity, sent.seen.capacity]')), mine ? [18, 15] : [22, 22])
    k.stop()
  }
})

test('⑰ 员工改了地点、别人也改成了别处：刷新不换掉员工的并提示；保存被拦（409）后读回最新的、弹窗说清楚，再点保存按员工改的', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: null, meetLng: null, count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("prompt = async () => '北门'"); await h.run('editPlaceText()')
  h.run("row.place = '西门'"); await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[place.value, locBase.place]')), ['北门', '东门'], '核对的那一版不前移，保存时服务端才发现得了')
  assert.match(h.log.toasts.at(-1), /地点刚被别人改过.*保存时会请你确认/)
  h.run(`globalThis.sent = []; apiStaffEditActivity = async (id, p) => { sent.push(p); if (sent.length === 1) throw Object.assign(new Error('这场活动的地点刚被别人改成「西门」，和你这次改的不一样。'), { code: 409 }); return { data: { ...row, place: p.place } } }`)
  await h.run('submit()'); await flush()
  assert.equal(h.log.alerts.at(-1), '别人刚改过这场活动')
  assert.deepEqual(plain(h.run('[s.value, place.value, locBase.place]')), [2, '北门', '西门'], '还在表上、留着员工改的；看过了，按最新那一版核对')
  await h.run('submit()'); await flush()
  assert.deepEqual(plain(h.run('sent.map(p => [p.place, p.seen.place])')), [['北门', '东门'], ['北门', '西门']])
  h.stop()
})

test('⑰ 老草稿：只换了合作店也先问并写清两家店；只记了地点文字的，用草稿地点时去掉现在的点；选「用现在的」不带草稿里的路线、预案', async () => {
  // 只换了合作店（同名、都没标点）：问，写清是哪家店；用草稿里的 → 换成草稿的店
  const h = r9()
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '山里民宿', meetLat: null, meetLng: null, count: 0 })")
  h.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '山里民宿', meet: null, venueType: 'store', venueStoreId: 6, specialRoute: '', specialRisk: '' };
    globalThis.asked = []; modal = async (t, body) => { asked.push([t, body]); return { confirm: true } }`)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('asked.map(a => a[0])')), ['恢复草稿', '草稿里的地点和现在不一样'])
  assert.match(h.run('asked[1][1]'), /合作店：山里民宿.*合作店：海边小店，平潭县海坛路 1 号/)
  assert.equal(h.run('venueStoreId.value'), 6)
  h.stop()
  // 只记了地点文字（没有地图位置这一项）：用草稿里的西门，现在东门的点不能配给西门
  const k = r9()
  k.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: 25.51, meetLng: 119.79, count: 0 })")
  k.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '西门' }; modal = async () => ({ confirm: true })`)
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  assert.deepEqual(plain(k.run('[place.value, meet.value]')), ['西门', null])
  assert.match(k.log.toasts.at(-1), /没记地图位置，原来的地图位置已去掉/)
  sentOf(k); await k.run('submit()')
  assert.deepEqual(plain(k.run('[sent.place, sent.meetLat, sent.meetLng]')), ['西门', null, null])
  k.stop()
  // 特殊场地选「用现在的」：路线、预案是配草稿那个地点的，也留现在的
  const m = r9()
  m.run("Object.assign(row, { venueType: 'special', venueStoreId: 0, storeId: 0, place: '东门', specialRoute: '东门小路', specialRisk: '东门避雨', specialPeople: '15', meetLat: null, meetLng: null, count: 0, status: 'draft', venueStatus: 'approved' })")
  m.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '西门', meet: null, venueType: 'special', venueStoreId: 0, specialRoute: '西门小路', specialRisk: '西门避雨' };
    modal = async (t) => (t === '恢复草稿' ? { confirm: true } : { cancel: true })`)
  await m.run('openDetail(42)'); await m.run('editActivity()'); await flush()
  assert.deepEqual(plain(m.run('[place.value, specialRoute.value, specialRisk.value]')), ['东门', '东门小路', '东门避雨'])
  m.stop()
})

test('⑰ 老草稿问地点时有人报名：选了「用草稿里的」也按本场约定并说清楚；补标时地点被刷新成别处，选回来的点不用上', async () => {
  const h = r9()
  h.run("Object.assign(row, { venueType: 'special', venueStoreId: 0, storeId: 0, place: '东门', specialRoute: '东门小路', specialRisk: '东门避雨', specialPeople: '15', meetLat: null, meetLng: null, count: 0, status: 'draft', venueStatus: 'approved' })")
  h.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '西门', meet: null, venueType: 'special', venueStoreId: 0, specialRoute: '西门小路', specialRisk: '东门避雨' };
    modal = (t) => (t === '恢复草稿' ? Promise.resolve({ confirm: true }) : new Promise(r => { globalThis.choose = r }))`)
  await h.run('openDetail(42)')
  const opening = h.run('editActivity()'); await flush()
  h.run('row.count = 1'); await h.run('refreshDetail(42)'); await flush()
  h.run('choose({ confirm: true })'); await opening; await flush()
  assert.deepEqual(plain(h.run('[place.value, specialRoute.value]')), ['东门', '东门小路'])
  assert.match(h.log.toasts.at(-1), /刚有人报名了.*草稿里的地点没有用上/)
  h.stop()
  // 已报名旧活动补标：地图开着的时候地点被刷新成西门，选回来的东门的点不记到西门上
  const k = r9()
  k.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: null, meetLng: null, count: 1 })")
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  k.run('uni.chooseLocation = o => { globalThis.picked = o.success }; sheet = async () => 0')
  const choosing = k.run('addMeetPoint()'); await flush()
  k.run("row.place = '西门'"); await k.run('refreshDetail(42)'); await flush()
  k.run('picked({ latitude: 25.51, longitude: 119.79 })'); await choosing; await flush()
  assert.equal(k.log.alerts.at(-1), '地点刚被改过')
  assert.deepEqual(plain(k.run('[place.value, meet.value]')), ['西门', null])
  k.stop()
})

test('⑰ 已报名旧活动补标的点被正式点取代后，不再算员工动过：报名清零后别处换了地点，只改介绍发的是新地点和新点', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: null, meetLng: null, count: 1 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run('uni.chooseLocation = o => o.success({ latitude: 25.5, longitude: 119.78 })')
  await h.run('addMeetPoint()'); await flush()
  assert.equal(h.run('locTouched'), true)
  h.run('Object.assign(row, { meetLat: 25.51, meetLng: 119.79 })'); await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[meet.value, locTouched]')), [{ latitude: 25.51, longitude: 119.79 }, false])
  h.run("Object.assign(row, { count: 0, place: '西门', meetLat: 26, meetLng: 119 })"); await h.run('refreshDetail(42)'); await flush()
  h.run("intro.value = '只改介绍'"); sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.place, sent.meetLat, sent.meetLng, sent.seen.place]')), ['西门', 26, 119, '西门'])
  h.stop()
})

// ---------------------------------------------------------------- ⑱ 第十八轮（Codex 12-04 第十八轮：表上每一项都按「带出来的那一版」核对）
test('⑱ 只改介绍：别人刚改的标题、时间、费用、安全说明刷新后跟上；保存发的、seen 带的都是最新那一版', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: 25.51, meetLng: 119.79, count: 0, safetyNote: '原来的安全说明', intro: '原来的介绍' })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '只改介绍'; Object.assign(row, { title: '新的集合安排', safetyNote: '新的雨天安排', startTime: '2026-12-11 09:00:00', endTime: '2026-12-11 12:00:00', feeKind: 'paid', feeFen: 5000 })")
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[title.value, intro.value, start.value, feeKind.value, fee.value]')), ['新的集合安排', '只改介绍', { date: '2026-12-11', time: '09:00' }, 'paid', '50'])
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.title, sent.safetyNote, sent.startTime, sent.feeKind, sent.feeYuan, sent.intro]')), ['新的集合安排', '新的雨天安排', '2026-12-11 09:00', 'paid', '50', '只改介绍'])
  assert.deepEqual(plain(h.run('[sent.seen.title, sent.seen.safetyNote, sent.seen.startTime, sent.seen.intro]')), ['新的集合安排', '新的雨天安排', '2026-12-11 09:00', '原来的介绍'])
  h.stop()
})

test('⑱ 两边都改了标题、名额：保存被拦后按读回来的那一版一起列出来，表上留着员工的；再点保存按员工的', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("title.value = '员工的标题'; people.value = '18'; globalThis.said = []; alert = async (t, m) => { said.push([t, m]) }")
  h.run(`globalThis.sent = []; apiStaffEditActivity = async (id, p) => { sent.push(JSON.parse(JSON.stringify(p)));
    if (sent.length === 1) { Object.assign(row, { title: '别人的标题', capacity: 22 }); throw Object.assign(new Error('这场活动刚被别人改过：标题改成了「别人的标题」。'), { code: 409 }) }
    return { data: { ...row, title: p.title, capacity: p.capacity } } }`)
  await h.run('submit()'); await flush()
  assert.equal(h.run('said.length'), 1)
  assert.equal(h.run('said[0][0]'), '别人刚改过这场活动')
  assert.match(h.run('said[0][1]'), /标题改成了「别人的标题」/)
  assert.match(h.run('said[0][1]'), /名额改成了 22 人/, '名额那一项服务端那句话里没有，按读回来的一版也列上')
  assert.deepEqual(plain(h.run('[s.value, title.value, people.value]')), [2, '员工的标题', '18'])
  await h.run('submit()'); await flush()
  assert.deepEqual(plain(h.run('sent.map(p => [p.title, p.capacity, p.seen.title, p.seen.capacity])')), [['员工的标题', 18, '活动 A', 15], ['员工的标题', 18, '别人的标题', 22]])
  h.stop()
})

test('⑱ 修改的老草稿没记名额是从哪一版带出来的：和现在不一样就用现在的并说清楚；新草稿改过名额照常恢复', async () => {
  const base = "currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: null, meetLng: null, count: 0, capacity: 22 })"
  const dr = (more) => `dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', meet: null, people: '16'${more} }`
  const h = r9()
  h.run(base); h.run(dr(''))
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.equal(h.run('people.value'), '22')
  assert.match(h.log.toasts.at(-1), /草稿里的名额（16 人）和现在（22 人）不一样.*用的是现在的/)
  h.stop()
  const k = r9()
  k.run(base); k.run(dr(", locBase: { capacity: 15 }"))
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  assert.equal(k.run('people.value'), '16', '草稿里改过（15 → 16）：恢复，保存时按 15 那一版核对')
  sentOf(k); await k.run('submit()')
  assert.deepEqual(plain(k.run('[sent.capacity, sent.seen.capacity]')), [16, 15])
  k.stop()
})

test('⑱ 别人把合作店换成了已核准的特殊场地：员工只改介绍，刷新整套跟上（路线、预案一起），保存发的是特殊场地', async () => {
  const h = r9()
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[venueType.value, venueStoreId.value]')), ['store', 5])
  h.run("intro.value = '只改介绍'; Object.assign(row, { venueType: 'special', venueStoreId: 0, place: '江边', specialRoute: '江边小路', specialRisk: '江边避雨', specialPeople: '15', venueStatus: 'approved', status: 'draft', meetLat: 25.6, meetLng: 119.7 })")
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[venueType.value, place.value, specialRoute.value, specialRisk.value, intro.value]')), ['special', '江边', '江边小路', '江边避雨', '只改介绍'])
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.venueType, sent.place, sent.specialRoute, sent.specialRisk, sent.meetLat, sent.seen.venueType, sent.seen.specialRoute]')), ['special', '江边', '江边小路', '江边避雨', 25.6, 'special', '江边小路'])
  h.stop()
  // 员工自己也从合作店换成了特殊场地（北门、自己的路线、预案），别人换的是江边：两套场地方案不一样——刷新整套留员工的、说清楚，
  // 「带出来的那一版」不前移（保存时服务端会先问）；不能把员工的北门配上别人江边的路线、预案
  const k = r9()
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  k.run("setVenueType('special'); uni.chooseLocation = o => o.success({ name: '北门', address: '', latitude: 25.52, longitude: 119.8 })")
  await k.run('pickSpecialPlace()'); await flush()
  k.run("specialRoute.value = '北门小路'; specialRisk.value = '北门避雨'")
  k.run("Object.assign(row, { venueType: 'special', venueStoreId: 0, place: '江边', specialRoute: '江边小路', specialRisk: '江边避雨', specialPeople: '15', venueStatus: 'approved', status: 'draft', meetLat: 25.6, meetLng: 119.7 })")
  await k.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(k.run('[venueType.value, place.value, specialRoute.value, specialRisk.value, meet.value]')), ['special', '北门', '北门小路', '北门避雨', { latitude: 25.52, longitude: 119.8 }])
  assert.match(k.log.toasts.at(-1), /场地/)
  sentOf(k); await k.run('submit()')
  assert.deepEqual(plain(k.run('[sent.venueType, sent.place, sent.specialRoute, sent.specialRisk, sent.seen.venueType, sent.seen.venueStoreId, sent.seen.specialRoute]')), ['special', '北门', '北门小路', '北门避雨', 'store', 5, ''])
  k.stop()
})

test('⑱ 特殊场地在地图上选点时被别人换成了合作店：选回来的位置不用上，说清楚', async () => {
  const h = r9()
  h.run("Object.assign(row, { venueType: 'special', venueStoreId: 0, storeId: 0, place: '东门', specialRoute: '东门小路', specialRisk: '东门避雨', specialPeople: '15', meetLat: null, meetLng: null, count: 0, status: 'draft', venueStatus: 'approved' })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run('uni.chooseLocation = o => { globalThis.picked = o.success }')
  const choosing = h.run('pickMeetPoint()'); await flush()
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '海坛路1号', specialRoute: null, specialRisk: null, specialPeople: null, venueStatus: '' })")
  await h.run('refreshDetail(42)'); await flush()
  h.run("picked({ name: '东门二楼', address: '', latitude: 25.51, longitude: 119.79 })"); await choosing; await flush()
  assert.equal(h.log.alerts.at(-1), '场地刚被改过')
  assert.deepEqual(plain(h.run('[venueType.value, venueStoreId.value, meet.value]')), ['store', 5, null])
  assert.notEqual(h.run('place.value'), '东门二楼')
  h.stop()
})

test('⑱ 保存被拦（409）时员工已经去看别的活动：不弹框打断，只提示那次没保存', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("title.value = '员工的标题'; apiStaffEditActivity = () => new Promise((_, no) => { globalThis.reject409 = () => no(Object.assign(new Error('这场活动刚被别人改过：标题改成了「别人的标题」。'), { code: 409 })) })")
  const saving = h.run('submit()'); await flush()
  h.run('onBack(); onBack()'); await h.run('openDetail(43)')
  h.run('reject409()'); await saving; await flush()
  assert.deepEqual(plain(h.run('[s.value, d.value.activityId]')), [4, 43])
  assert.equal(h.log.alerts.length, 0)
  assert.match(h.log.toasts.at(-1), /刚才那次修改没有保存/)
  h.stop()
})

// ---------------------------------------------------------------- ⑲ 第十九轮：结束时间空着、金额写法、截止时间、老草稿、地图选点、409 弹窗、店家地点、刚有人报名、跨场地草稿、坐标进位
const KEEPER19 = "currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: null, meetLng: null, count: 0 })"

test('⑲ 结束时间空着的老活动：表上先显示成开始时间，补录结束时间保存时 seen 带空的（服务端不当成两边都改了）', async () => {
  const h = r9()
  h.run(KEEPER19); h.run('row.endTime = null')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('end.value')), { date: '2026-12-10', time: '09:00' })
  h.run("end.value = { date: '2026-12-10', time: '15:00' }")
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.endTime, sent.seen.endTime, sent.seen.startTime]')), ['2026-12-10 15:00', '', '2026-12-10 09:00'])
  h.stop()
})

test('⑲ 金额写法不同（12 和 12.00）算同一个价：别人刚改成 15 元，刷新跟上，不把 12 写回去', async () => {
  const h = r9()
  h.run(KEEPER19); h.run('row.feeFen = 1200')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[feeKind.value, fee.value]')), ['paid', '12'])
  h.run("fee.value = '12.00'; intro.value = '只改介绍'; row.feeFen = 1500")
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[fee.value, intro.value]')), ['15', '只改介绍'])
  assert.match(h.log.toasts.at(-1), /费用刚被改过/)
  h.stop()
})

test('⑲ 没改开始时间：库里同一分钟内早于开始的报名截止不误问、不清掉', async () => {
  const h = r9()
  h.run(KEEPER19); h.run("Object.assign(row, { startTime: '2026-12-10 09:00:30', deadline: '2026-12-10 09:00:00' })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '只改介绍'; globalThis.asked = []; confirm = async (t) => { asked.push(t); return true }")
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[asked, sent && sent.deadline]')), [[], '2026-12-10 09:00'])
  h.stop()
})

test('⑲ 开始提前到报名截止之前、确认框开着时员工离开了这张表：旧表不再提交', async () => {
  const h = r9()
  h.run(KEEPER19); h.run("row.deadline = '2026-12-09 20:00:00'")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("start.value = { date: '2026-12-09', time: '19:00' }; globalThis.asked = []; confirm = async (t) => { asked.push(t); s.value = 4; return true }")
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[asked, sent]')), [['报名截止时间'], null])
  h.stop()
})

test('⑲ 修改的老草稿没记标题、费用是从哪一版带出来的：和现在不一样就用现在的并说清楚；介绍照常恢复', async () => {
  const h = r9()
  h.run(KEEPER19); h.run("Object.assign(row, { title: '别人的新标题', feeFen: 9000 })")
  h.run("dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', meet: null, people: '15', fee: '12', intro: '草稿里的介绍' }")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[title.value, feeKind.value, fee.value, intro.value]')), ['别人的新标题', 'paid', '90', '草稿里的介绍'])
  assert.match(h.log.toasts.at(-1), /草稿里的标题、费用和现在不一样.*用的是现在的/)
  h.stop()
})

test('⑲ 地图开着的时候别人改了地点（同一类场地）：选回来的点用员工的，保存时按打开地图时那一版核对（服务端会先问）', async () => {
  const h = r9()
  h.run(KEEPER19)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run('uni.chooseLocation = o => { globalThis.picked = o.success }')
  const choosing = h.run('pickMeetPoint()'); await flush()
  h.run("row.place = '西门'"); await h.run('refreshDetail(42)'); await flush()
  assert.equal(h.run('place.value'), '西门')
  h.run("picked({ name: '东门二楼', address: '', latitude: 25.51, longitude: 119.79 })"); await choosing; await flush()
  assert.match(h.log.toasts.at(-1), /地点刚被别人改成「西门」/)
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.place, sent.seen.place, sent.seen.locPicked]')), ['东门二楼', '东门', true])
  h.stop()
})

test('⑲ 保存被拦后弹窗没显示出来：「带出来的那一版」不前移，再点保存服务端会再问；显示了才前移', async () => {
  const h = r9()
  h.run(KEEPER19)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("title.value = '员工的标题'; alert = async () => ({ confirm: false })")
  h.run(`globalThis.sent = []; apiStaffEditActivity = async (id, p) => { sent.push(JSON.parse(JSON.stringify(p))); Object.assign(row, { title: '别人的标题' });
    throw Object.assign(new Error('这场活动刚被别人改过：标题改成了「别人的标题」。'), { code: 409 }) }`)
  await h.run('submit()'); await flush()
  assert.deepEqual(plain(h.run('[s.value, title.value, locBase.title]')), [2, '员工的标题', '活动 A'])
  assert.equal(h.log.toasts.filter(t => /刚被别人改过|刚被改过/.test(t)).length, 0, '读回时不另弹小提示，只有那个弹窗')
  h.run('alert = async () => {}')
  await h.run('submit()'); await flush()
  assert.deepEqual(plain(h.run('[title.value, locBase.title, sent[1].seen.title]')), ['员工的标题', '别人的标题', '活动 A'])
  h.stop()
})

test('⑲ 小院主理人改了地点、别人同时换成了合作店：地点跟着门店走，表上换成门店的，说清楚员工改的没用上', async () => {
  const h = r9()
  h.run(KEEPER19)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("prompt = async () => '北门'"); await h.run('editPlaceText()')
  assert.equal(h.run('place.value'), '北门')
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '海坛路1号', meetLat: 25.5, meetLng: 119.7 })")
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[place.value, meet.value]')), ['海坛路1号', { latitude: 25.5, longitude: 119.7 }])
  assert.match(h.log.toasts.at(-1), /地点跟着门店走.*北门.*没有用上/)
  h.stop()
})

test('⑲ 只改介绍时刚有人报名：场地按约定换回，别人刚改的标题、费用也跟上', async () => {
  const h = r9()
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '只改介绍'; Object.assign(row, { title: '别人的标题', feeFen: 3000, count: 1 })")
  await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[title.value, feeKind.value, fee.value, intro.value]')), ['别人的标题', 'paid', '30', '只改介绍'])
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.title, sent.feeYuan, sent.seen.title, sent.seen.feeYuan]')), ['别人的标题', '30', '别人的标题', '30'])
  h.stop()
})

test('⑲ 新草稿把合作店改成了特殊场地、别人又换了另一家店：两套都写出来问，选哪套整套用哪套（路线、预案一起）', async () => {
  for (const useDraft of [true, false]) {
    const h = r9()
    h.run("Object.assign(row, { venueType: 'store', venueStoreId: 6, place: '山里民宿', count: 0 })")
    h.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', meet: null, people: '15',
      venueType: 'special', venueStoreId: 0, specialRoute: '草稿路线', specialRisk: '草稿预案', locTouched: true,
      locBase: { venueType: 'store', venueStoreId: 5, place: '海坛路1号', meet: null, specialRoute: '', specialRisk: '', capacity: 15, title: '活动 A' } };
      globalThis.asked = []; modal = async (t) => { asked.push(t); return t === '草稿里的场地和现在不一样' ? (${useDraft} ? { confirm: true } : { cancel: true }) : { confirm: true } }`)
    await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
    assert.deepEqual(plain(h.run('asked')), ['恢复草稿', '草稿里的场地和现在不一样'])
    assert.deepEqual(plain(h.run('[venueType.value, venueStoreId.value, place.value, specialRoute.value, specialRisk.value]')),
      useDraft ? ['special', 0, '东门', '草稿路线', '草稿预案'] : ['store', 6, '山里民宿', '', ''])
    h.stop()
  }
})

test('⑲ 坐标按十进制四舍五入到 6 位（和服务端 HALF_UP 一样），极小的数也不出错', async () => {
  const h = r9()
  assert.deepEqual(plain(h.run('[six(26.0000005), six(119.1234565), six(25.51), six(-0.0000004), six(-0.0000006), six(0.0000005)]')),
    ['26.000001', '119.123457', '25.510000', '0.000000', '-0.000001', '0.000001'])
  assert.equal(h.run('sameMeet({ latitude: 26.0000005, longitude: 119 }, { latitude: 26.000001, longitude: 119 })'), true)
  h.stop()
})

// ---------------------------------------------------------------- ⑳ 第二十轮：截止等于开始、已报名的空结束、AA 长说明、弹窗按钮字数、选择框期间换店、名单 503、被舍弃的地名、旧弹窗删草稿、恢复提示、科学计数法
const DRAFT_FAIL20 = '没能显示选择框，草稿还在；请返回后重新点「修改活动」再恢复'

test('⑳ 别人把报名截止设成和开始同一刻、员工没改开始：刷新不当成冲突，只改介绍保存不问、截止原样带上', async () => {
  const h = r9()
  h.run(KEEPER19); h.run("row.deadline = '2026-12-09 20:00:00'")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '只改介绍'; row.deadline = '2026-12-10 09:00:00'")
  await h.run('refreshDetail(42)'); await flush()
  assert.equal(h.log.toasts.filter(t => /报名截止/.test(t)).length, 0, String(h.log.toasts))
  h.run('globalThis.asked = []; confirm = async (t) => { asked.push(t); return true }')
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[asked, sent && sent.deadline, sent && sent.seen.deadline]')), [[], '2026-12-10 09:00', '2026-12-10 09:00'])
  h.stop()
})

test('⑳ 已有人报名、结束时间空着的老活动：没动结束时间只改介绍照常保存，结束照旧空着；自己补了结束时间照常核对', async () => {
  const h = r9()
  h.run(KEEPER19); h.run('Object.assign(row, { endTime: null, count: 1 })')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '只改介绍'")
  assert.equal(h.run('formErrors().time'), undefined)
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent && sent.endTime, sent && sent.seen.endTime, sent && sent.intro]')), ['', '', '只改介绍'])
  h.stop()
  const k = r9()
  k.run(KEEPER19); k.run('Object.assign(row, { endTime: null, count: 1 })')
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  k.run("end.value = { date: '2026-12-10', time: '08:00' }")
  sentOf(k); await k.run('submit()')
  assert.equal(k.run('sent'), null)
  assert.match(k.log.toasts.at(-1), /结束时间要晚于开始时间/)
  k.stop()
})

test('⑳ AA 老说明超过 40 字：删到恰好 40 字发 40 字（seen 带全文，服务端认得出是员工删的）；没动说明只改人均发全文，第 40 字是空格也一样', async () => {
  const long = '甲'.repeat(40) + '，雨天全退'
  const h = r9()
  h.run(KEEPER19); h.run(`Object.assign(row, { feeKind: 'aa', feeFen: 0, aaFen: 1505, feeIncludes: ${JSON.stringify(long)} })`)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[feeKind.value, aaFee.value, aaNote.value]')), ['aa', '15.05', long])
  h.run(`aaNote.value = ${JSON.stringify('甲'.repeat(40))}`)
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.feeIncludes, sent.seen.feeIncludes]')), ['甲'.repeat(40), long])
  h.stop()
  for (const note of [long, '甲'.repeat(39) + ' ' + '雨天退费']) {
    const k = r9()
    k.run(KEEPER19); k.run(`Object.assign(row, { feeKind: 'aa', feeFen: 0, aaFen: 1505, feeIncludes: ${JSON.stringify(note)} })`)
    await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
    k.run("aaFee.value = '18'")
    sentOf(k); await k.run('submit()')
    assert.deepEqual(plain(k.run('[sent.aaYuan, sent.feeIncludes, sent.seen.feeIncludes, sent.seen.aaYuan]')), ['18', note, note, '15.05'])
    k.stop()
  }
})

test('⑳ 弹窗按钮最多 4 个字（小程序超了弹不出来）；跨场地、老草稿的选择框没显示出来：不替员工选，表上用现在的，草稿留着', async () => {
  const h = r9()
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 6, place: '山里民宿', count: 0 })")
  h.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', meet: null, people: '15',
    venueType: 'special', venueStoreId: 0, specialRoute: '草稿路线', specialRisk: '草稿预案', locTouched: true,
    locBase: { venueType: 'store', venueStoreId: 5, place: '海坛路1号', meet: null, specialRoute: '', specialRisk: '', capacity: 15, title: '活动 A' } };
    globalThis.opts = []; modal = async (t, b, o) => { opts.push([t, o]); return t === '恢复草稿' ? { confirm: true } : { confirm: false } }`)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('opts.map(x => x[0])')), ['恢复草稿', '草稿里的场地和现在不一样'])
  assert.equal(h.log.toasts.at(-1), DRAFT_FAIL20)
  assert.deepEqual(plain(h.run('[venueType.value, venueStoreId.value, place.value, specialRoute.value]')), ['store', 6, '山里民宿', ''])
  assert.deepEqual(plain(h.run('[dr6 && dr6.venueType, dr6 && dr6.specialRoute]')), ['special', '草稿路线'])
  // 地图打不开时的选择框
  h.run("uni.chooseLocation = o => o.fail({ errMsg: 'chooseLocation:fail system error' })")
  await h.run('pickMeetPoint()'); await flush()
  for (const [t, o] of plain(h.run('opts'))) {
    assert.ok(o && String(o.confirmText || '').length <= 4 && String(o.cancelText || '').length <= 4, `${t}：${JSON.stringify(o)}`)
  }
  assert.ok(plain(h.run('opts')).length >= 3)
  h.stop()
  // 修改的老草稿（没记 locTouched）：问地点的框没显示出来，地点留着现在的，草稿留着
  const k = r9()
  k.run(KEEPER19)
  k.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '西门', meet: null, people: '15' };
    globalThis.opts = []; modal = async (t, b, o) => { opts.push([t, o]); return t === '恢复草稿' ? { confirm: true } : { confirm: false } }`)
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  assert.deepEqual(plain(k.run('opts.map(x => x[0])')), ['恢复草稿', '草稿里的地点和现在不一样'])
  for (const [t, o] of plain(k.run('opts'))) assert.ok(String(o.confirmText).length <= 4 && String(o.cancelText).length <= 4, `${t}：${JSON.stringify(o)}`)
  assert.equal(k.log.toasts.at(-1), DRAFT_FAIL20)
  assert.deepEqual(plain(k.run('[place.value, dr6 && dr6.place]')), ['东门', '西门'])
  k.stop()
})

test('⑳ 跨场地选择框开着时又换了一家店：选「用草稿的」按框里给员工看的那一版核对（seen 带框里的店，服务端会先问）', async () => {
  const h = r9()
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '海坛路1号', count: 0 })")
  h.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', meet: null, people: '15',
    venueType: 'special', venueStoreId: 0, specialRoute: '草稿路线', specialRisk: '草稿预案', locTouched: true,
    locBase: { venueType: 'store', venueStoreId: 4, place: '老店', meet: null, specialRoute: '', specialRisk: '', capacity: 15, title: '活动 A' } };
    modal = (t) => (t === '恢复草稿' ? Promise.resolve({ confirm: true }) : new Promise(r => { globalThis.choose = r }))`)
  await h.run('openDetail(42)')
  const opening = h.run('editActivity()'); await flush()
  assert.equal(typeof h.run('globalThis.choose'), 'function')
  h.run("Object.assign(row, { venueStoreId: 6, place: '山里民宿' })"); await h.run('refreshDetail(42)'); await flush()
  h.run('choose({ confirm: true })'); await opening; await flush()
  assert.deepEqual(plain(h.run('[venueType.value, place.value, specialRoute.value]')), ['special', '东门', '草稿路线'])
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.venueType, sent.specialRoute, sent.seen.venueType, sent.seen.venueStoreId]')), ['special', '草稿路线', 'store', 5])
  h.stop()
})

test('⑳ 合作店名单读取失败（503）时恢复跨场地草稿：照样两套都问；选了草稿的，重试读到名单后保存交付特殊场地和草稿路线', async () => {
  let down = true
  const h = r9(async () => { if (down) throw Object.assign(new Error('忙'), { code: 503 }); return VENUES })
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '海坛路1号', count: 0 })")
  h.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', meet: null, people: '15',
    venueType: 'special', venueStoreId: 0, specialRoute: '草稿路线', specialRisk: '东门避雨', locTouched: false,
    locBase: { venueType: 'special', venueStoreId: 0, place: '东门', meet: null, specialRoute: '旧路线', specialRisk: '东门避雨', capacity: 15, title: '活动 A' } };
    globalThis.asked = []; modal = async (t) => { asked.push(t); return { confirm: true } }`)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.equal(h.run('venueFail.value'), true)
  assert.deepEqual(plain(h.run('asked')), ['恢复草稿', '草稿里的场地和现在不一样'])
  down = false
  await h.run('retryVenues()'); await flush()
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent && sent.venueType, sent && sent.place, sent && sent.specialRoute, sent && sent.seen.venueType, sent && sent.seen.venueStoreId]')),
    ['special', '东门', '草稿路线', 'store', 5])
  h.stop()
})

test('⑳ 小院主理人改的地点被合作店接管、保存被拦的弹窗没显示出来：下次点保存先说清楚（不直接保存），看过再点才保存', async () => {
  const h = r9()
  h.run(KEEPER19)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("prompt = async () => '北门'"); await h.run('editPlaceText()')
  h.run(`globalThis.said = []; alert = async (t, b) => { said.push([t, b]); return { confirm: false } };
    globalThis.sent = []; apiStaffEditActivity = async (id, p) => { sent.push(JSON.parse(JSON.stringify(p)));
      if (sent.length === 1) { Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '海坛路1号', meetLat: 25.5, meetLng: 119.7 }); throw Object.assign(new Error('这场活动刚被别人改过：场地换成了合作店。'), { code: 409 }) }
      return { data: { ...row } } }`)
  await h.run('submit()'); await flush()
  assert.deepEqual(plain(h.run('[sent.length, place.value]')), [1, '海坛路1号'])
  h.run('alert = async (t, b) => { said.push([t, b]) }')
  await h.run('submit()'); await flush()
  assert.equal(h.run('sent.length'), 1, '先说清楚，不直接保存')
  const [t, b] = plain(h.run('said.at(-1)'))
  assert.equal(t, '你改的地点没有用上')
  assert.match(b, /北门/)
  await h.run('submit()'); await flush()
  assert.deepEqual(plain(h.run('[sent.length, sent[1].place]')), [2, '海坛路1号'])
  h.stop()
})

test('⑳ 恢复草稿的框开着时员工又给别的活动存了草稿：旧框点「丢弃」不删那份新草稿；草稿没变时照常丢弃', async () => {
  const h = r9()
  h.run(`dr6 = { editId: 42, title: '42 的草稿', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '海坛路1号', people: '15' };
    modal = () => new Promise(r => { globalThis.choose = r })`)
  await h.run('openDetail(42)')
  const opening = h.run('editActivity()'); await flush()
  h.run("dr6 = { editId: 43, title: '43的新草稿', start: { date: '2026-12-11', time: '09:00' }, end: { date: '2026-12-11', time: '12:00' }, place: '海坛路1号', people: '15' }")
  h.run('choose({ cancel: true })'); await opening; await flush()
  assert.equal(h.run('dr6 && dr6.title'), '43的新草稿')
  h.stop()
  const k = r9()
  k.run(`dr6 = { editId: 42, title: '42 的草稿', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '海坛路1号', people: '15' };
    modal = async () => ({ cancel: true })`)
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  assert.equal(k.run('dr6'), null)
  assert.equal(k.log.toasts.at(-1), '已丢弃草稿')
  k.stop()
})

test('⑳ 老草稿好几项和现在不一样（标题用了现在的、地图位置去掉了）：都说清楚，不只说第一条', async () => {
  const h = r9()
  h.run(KEEPER19); h.run("Object.assign(row, { title: '别人的新标题', meetLat: 25.5, meetLng: 119.7 })")
  h.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '北门', people: '15', intro: '草稿介绍' };
    modal = async () => ({ confirm: true }); globalThis.said = []; alert = async (t, b) => { said.push([t, b]) }`)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.deepEqual(plain(h.run('[title.value, place.value, meet.value, intro.value]')), ['别人的新标题', '北门', null, '草稿介绍'])
  const last = h.log.toasts.at(-1)
  assert.match(last, /地图位置/)
  assert.match(last, /标题/)
  const [t, b] = plain(h.run('said.at(-1)'))
  assert.equal(t, '已恢复草稿')
  assert.match(b, /地图位置.*；.*标题/)
  h.stop()
})

test('⑳ 科学计数法的极小坐标按字面一次舍入（4.9999999e-7 是 0，不先进成 5e-7 再进一位）', async () => {
  const h = r9()
  assert.deepEqual(plain(h.run('[six(4.9999999e-7), six(-4.9999999e-7), six(5e-7), six(-5e-7), six(1.23456785e-5), six(9.9999995e-7)]')),
    ['0.000000', '0.000000', '0.000001', '-0.000001', '0.000012', '0.000001'])
  h.stop()
})

// ---------------------------------------------------------------- ㉑ 第二十一轮：没处理的草稿、不设结束时间、已报名锁时间、AA 冲突后的全文、老草稿地点框、地点提示只清自己的、同分钟时段、覆盖草稿的确认晚回、锁住时的恢复提示
const pick21 = (h, which, hour) => h.run(`setWhen('${which}', { detail: { value: [when.value.dates.indexOf('2026-12-10'), ${hour}, 0] } })`)
const CROSS21 = `dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', meet: null, people: '15',
  venueType: 'special', venueStoreId: 0, specialRoute: '草稿路线', specialRisk: '草稿预案', locTouched: true,
  locBase: { venueType: 'store', venueStoreId: 5, place: '海坛路1号', meet: null, specialRoute: '', specialRisk: '', capacity: 15, title: '活动 A' } };
  modal = async (t) => (t === '恢复草稿' ? { confirm: true } : { confirm: false })`

test('㉑ 草稿的选择框没显示出来：直接保存活动，草稿照样留着并说清楚；点「保存草稿」先问要不要覆盖，不同意就不动', async () => {
  const h = r9()
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 6, place: '山里民宿', count: 0 })"); h.run(CROSS21)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '只改介绍'")
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent && sent.intro, dr6 && dr6.venueType, dr6 && dr6.specialRoute]')), ['只改介绍', 'special', '草稿路线'])
  assert.match(h.log.toasts.at(-1), /本机那份没恢复的草稿还留着/)
  h.stop()
  const k = r9()
  k.run("Object.assign(row, { venueType: 'store', venueStoreId: 6, place: '山里民宿', count: 0 })"); k.run(CROSS21)
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  k.run('globalThis.asked = []; confirm = async (t, b) => { asked.push(b); return false }')
  await k.run('saveDraft()')
  assert.match(k.run('asked[0]'), /还没恢复/)
  assert.deepEqual(plain(k.run('[dr6.venueType, dr6.specialRoute]')), ['special', '草稿路线'])
  k.run('confirm = async () => true'); await k.run('saveDraft()')
  assert.deepEqual(plain(k.run('[dr6.venueType, dr6.venueStoreId]')), ['store', 6])
  k.stop()
})

test('㉑ 结束时间空着的老活动：补录后在滚轮上选回和开始一样的时间、或点「改回不设」，都照旧空着；改了开始后明确选的结束时间照存', async () => {
  const h = r9()
  h.run(KEEPER19); h.run('row.endTime = null')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.equal(h.run('endOpen()'), true)
  pick21(h, 'end', 12)
  assert.deepEqual(plain(h.run('[endOpen(), end.value]')), [false, { date: '2026-12-10', time: '12:00' }])
  pick21(h, 'end', 9)
  assert.equal(h.run('endOpen()'), true)
  assert.match(h.log.toasts.at(-1), /已改回不设结束时间/)
  pick21(h, 'end', 15); h.run('unsetEnd()')
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.endTime, sent.seen.endTime]')), ['', ''])
  h.stop()
  const k = r9()
  k.run(KEEPER19); k.run('row.endTime = null')
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  pick21(k, 'start', 8)
  assert.deepEqual(plain(k.run('[endOpen(), end.value]')), [true, { date: '2026-12-10', time: '08:00' }])
  pick21(k, 'end', 10); pick21(k, 'end', 9)
  sentOf(k); await k.run('submit()')
  assert.deepEqual(plain(k.run('[sent.startTime, sent.endTime]')), ['2026-12-10 08:00', '2026-12-10 09:00'])
  k.stop()
})

test('㉑ 已有人报名：开始、结束时间选了也不改，说清楚；只改介绍照常保存，结束照旧空着', async () => {
  const h = r9()
  h.run(KEEPER19); h.run('Object.assign(row, { endTime: null, count: 1 })')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  pick21(h, 'end', 12)
  assert.match(h.log.toasts.at(-1), /已经有人报名，开始、结束时间不能再改/)
  pick21(h, 'start', 8)
  assert.deepEqual(plain(h.run('[start.value, endOpen()]')), [{ date: '2026-12-10', time: '09:00' }, true])
  h.run("intro.value = '只改介绍'")
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.startTime, sent.endTime, sent.intro]')), ['2026-12-10 09:00', '', '只改介绍'])
  h.stop()
})

test('㉑ AA 长说明：员工只改人均、别人改了说明，确认用自己的再保存，说明发的是表上的全文（不截成 40 字）', async () => {
  const long = '甲'.repeat(40) + '原条款'
  const h = r9()
  h.run(KEEPER19); h.run(`Object.assign(row, { feeKind: 'aa', feeFen: 0, aaFen: 1505, feeIncludes: ${JSON.stringify(long)} })`)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("aaFee.value = '18'; alert = async () => {}")
  h.run(`globalThis.sent = []; apiStaffEditActivity = async (id, p) => { sent.push(JSON.parse(JSON.stringify(p)));
    if (sent.length === 1) { row.feeIncludes = '乙方的新条款'; throw Object.assign(new Error('这场活动刚被别人改过：费用改成了 AA制。'), { code: 409 }) }
    return { data: { ...row } } }`)
  await h.run('submit()'); await flush()
  assert.equal(h.run('aaNote.value'), long)
  await h.run('submit()'); await flush()
  assert.deepEqual(plain(h.run('[sent.length, sent[1].feeIncludes, sent[1].aaYuan, sent[1].seen.feeIncludes]')), [2, long, '18', '乙方的新条款'])
  h.stop()
})

test('㉑ 老草稿（没记那一版）的地点框开着时又换了店：选「用草稿的」按框里给员工看的那一版核对（seen 带框里的店）', async () => {
  const h = r9()
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '海坛路1号', count: 0 })")
  h.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', meet: null, people: '15',
    venueType: 'special', venueStoreId: 0, specialRoute: '草稿路线', specialRisk: '草稿预案' };
    modal = (t) => (t === '恢复草稿' ? Promise.resolve({ confirm: true }) : new Promise(r => { globalThis.choose = r }))`)
  await h.run('openDetail(42)')
  const opening = h.run('editActivity()'); await flush()
  assert.equal(typeof h.run('globalThis.choose'), 'function')
  h.run("Object.assign(row, { venueStoreId: 6, place: '山里民宿' })"); await h.run('refreshDetail(42)'); await flush()
  h.run('choose({ confirm: true })'); await opening; await flush()
  assert.deepEqual(plain(h.run('[venueType.value, place.value, specialRoute.value]')), ['special', '东门', '草稿路线'])
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent.venueType, sent.seen.venueType, sent.seen.venueStoreId]')), ['special', 'store', 5])
  h.stop()
})

test('㉑ 「地点没有用上」的说明框晚回来：只清那张表上列出的那几条，另一场刚记下的说明留着，保存前照样先说', async () => {
  const h = r9()
  h.run(KEEPER19)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("prompt = async () => '北门'"); await h.run('editPlaceText()')
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '海坛路1号', meetLat: 25.5, meetLng: 119.7 })")
  await h.run('refreshDetail(42)'); await flush()
  h.run('globalThis.said = []; alert = (t, b) => { said.push([t, b]); return new Promise(r => { globalThis.tell = r }) }')
  const pending = h.run('submit()'); await flush()
  assert.match(plain(h.run('said[0][1]')), /北门/)
  h.run('onBack(); onBack()')
  h.run("Object.assign(row, { venueType: '', venueStoreId: 0, place: '东门', meetLat: null, meetLng: null })")
  await h.run('openDetail(43)'); await h.run('editActivity()'); await flush()
  h.run("prompt = async () => '南门'"); await h.run('editPlaceText()')
  h.run("Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '海坛路1号', meetLat: 25.5, meetLng: 119.7 })")
  await h.run('refreshDetail(43)'); await flush()
  h.run('tell()'); await pending; await flush()
  h.run('alert = async (t, b) => { said.push([t, b]) }')
  sentOf(h); await h.run('submit()'); await flush()
  assert.equal(h.run('sent'), null, '43 先说清楚，不直接保存')
  const [t, b] = plain(h.run('said.at(-1)'))
  assert.equal(t, '你改的地点没有用上')
  assert.match(b, /南门/)
  h.stop()
})

test('㉑ 同一分钟内的有效时段（09:00:05–09:00:55）：表上显示成两个 09:00，没动时间只改介绍照常保存', async () => {
  const h = r9()
  h.run(KEEPER19); h.run("Object.assign(row, { startTime: '2026-12-10 09:00:05', endTime: '2026-12-10 09:00:55', count: 1 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '只改介绍'")
  assert.equal(h.run('formErrors().time'), undefined)
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent && sent.startTime, sent && sent.endTime, sent && sent.intro]')), ['2026-12-10 09:00', '2026-12-10 09:00', '只改介绍'])
  h.stop()
})

test('㉑ 「覆盖草稿」的确认框晚回来、期间本机草稿已经换成别的：不按旧的确认覆盖，说清楚请再点一次', async () => {
  const h = r9()
  h.run("dr6 = { editId: 42, title: '42 的草稿', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '海坛路1号', people: '15' }")
  await h.run('openDetail(43)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '43甲'; confirm = () => new Promise(r => { globalThis.answer = r })")
  const saving = h.run('saveDraft()'); await flush()
  h.run("dr6 = { editId: 43, title: '43乙', start: { date: '2026-12-11', time: '09:00' }, end: { date: '2026-12-11', time: '12:00' }, place: '海坛路1号', people: '15' }")
  h.run('answer(true)'); await saving; await flush()
  assert.equal(h.run('dr6.title'), '43乙')
  assert.match(h.log.toasts.at(-1), /本机草稿刚有变化/)
  h.stop()
})

test('㉑ 恢复草稿前地点就锁着（合作店活动，小院主理人不能改地点）：草稿里的地点没用上也说清楚', async () => {
  const h = r9()
  h.run("currentStaffStore.value.roleCode = 'keeper'; Object.assign(row, { venueType: 'store', venueStoreId: 5, place: '海坛路1号', count: 0 })")
  h.run(`dr6 = { editId: 42, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '西门', meet: null, people: '15', locTouched: true,
    locBase: { venueType: '', venueStoreId: 0, place: '东门', meet: null, specialRoute: '', specialRisk: '', capacity: 15, title: '活动 A' } }; modal = async () => ({ confirm: true })`)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.equal(h.run('place.value'), '海坛路1号')
  assert.match(h.log.toasts.at(-1), /地点跟着门店走，草稿里的地点没有用上/)
  h.stop()
})

// ---------------------------------------------------------------- ㉒ 第二十二轮：第一个恢复框也会失败、草稿只清自己恢复或存的那份、回详情后旧确认作废、刚报名时时间换回约定、同一分钟内的空结束、老草稿的空结束、开始选回原分钟、只改路线的提示
const DRAFT22 = (editId, more) => `dr6 = { editId: ${editId}, title: '活动 A', start: { date: '2026-12-10', time: '09:00' }, end: { date: '2026-12-10', time: '12:00' }, place: '东门', people: '15', ${more} }`

test('㉒ 第一个「恢复草稿」框没显示出来（修改、新建都一样）：点「保存草稿」先问，不同意不动；直接保存活动也不删草稿', async () => {
  for (const create of [false, true]) {
    const h = r9()
    h.run(KEEPER19)
    h.run(DRAFT22(create ? 'null' : '42', "intro: '草稿里唯一的文案'") + '; modal = async () => ({ confirm: false })')
    if (create) await h.run('newActivity()')
    else { await h.run('openDetail(42)'); await h.run('editActivity()') }
    await flush()
    assert.match(String(h.log.toasts.at(-1)), create ? /重新点「创建活动」再恢复/ : /重新点「修改活动」再恢复/)
    h.run("title.value = '另一份表'; globalThis.asked = []; confirm = async (t, b) => { asked.push(b); return false }")
    await h.run('saveDraft()')
    assert.match(String(h.run('asked[0]')), /还没恢复/)
    assert.equal(h.run('dr6.intro'), '草稿里唯一的文案')
    if (!create) sentOf(h)
    await h.run('submit()'); await flush()
    if (create) assert.equal(h.log.created.length, 1)
    else assert.equal(h.run('sent && sent.title'), '另一份表')
    assert.equal(h.run('dr6 && dr6.intro'), '草稿里唯一的文案', create ? '新建' : '修改')
    h.stop()
  }
})

test('㉒ 本机草稿是别的页面另存的（这张表没恢复过它）：点「保存草稿」先问，保存活动成功也不删；自己恢复的照常清', async () => {
  const h = r9()
  h.run(KEEPER19)
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run(DRAFT22(42, "intro: '另一页的新草稿'"))
  h.run("intro.value = '当前正式介绍'; globalThis.asked = []; confirm = async (t, b) => { asked.push(b); return false }")
  await h.run('saveDraft()')
  assert.match(String(h.run('asked[0]')), /这张表没有恢复过它/)
  assert.equal(h.run('dr6.intro'), '另一页的新草稿')
  sentOf(h); await h.run('submit()'); await flush()
  assert.equal(h.run('sent && sent.intro'), '当前正式介绍')
  assert.equal(h.run('dr6 && dr6.intro'), '另一页的新草稿')
  h.stop()
  const k = r9()
  k.run(KEEPER19); k.run(DRAFT22(42, "intro: '我的草稿'"))
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  assert.equal(k.run('intro.value'), '我的草稿')
  k.run('globalThis.asked = []; confirm = async (t, b) => { asked.push(b); return true }')
  await k.run('saveDraft()')
  assert.equal(k.run('asked.length'), 0, '自己恢复的那份，存草稿不用问')
  sentOf(k); await k.run('submit()'); await flush()
  assert.equal(k.run('dr6'), null)
  k.stop()
})

test('㉒ 「保存草稿」的确认框开着时点了返回：确认晚回来也不写草稿，说清楚', async () => {
  const h = r9()
  h.run(KEEPER19); h.run(DRAFT22(43, "title: '另一场的草稿'"))
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("intro.value = '42 的改动'; confirm = () => new Promise(r => { globalThis.answer = r })")
  const saving = h.run('saveDraft()'); await flush()
  h.run('onBack(); answer(true)'); await saving; await flush()
  assert.equal(h.run('s.value'), 4)
  assert.equal(h.run('dr6.title'), '另一场的草稿')
  assert.match(h.log.toasts.at(-1), /已离开修改页/)
  h.stop()
})

test('㉒ 改过结束时间后刚有人报名：时间换回本场原来的约定并说清楚，只改介绍能保存；已报名再恢复草稿，草稿里的时间不用、介绍照用', async () => {
  const h = r9()
  h.run(KEEPER19); h.run('row.endTime = null')
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  pick21(h, 'end', 12)
  h.run('row.count = 1'); await h.run('refreshDetail(42)'); await flush()
  assert.deepEqual(plain(h.run('[start.value.time, endOpen()]')), ['09:00', true])
  assert.match(h.log.toasts.at(-1), /场地、地点和时间已换回本场原来的约定/)
  h.run("intro.value = '集合通知'"); sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent && sent.startTime, sent && sent.endTime, sent && sent.seen.endTime, sent && sent.intro]')), ['2026-12-10 09:00', '', '', '集合通知'])
  h.stop()
  const k = r9()
  k.run(KEEPER19); k.run('row.endTime = null')
  await k.run('openDetail(42)'); await k.run('editActivity()'); await flush()
  pick21(k, 'end', 12); k.run("intro.value = '补充介绍'"); await k.run('saveDraft()')
  k.run('onBack(); row.count = 1'); await k.run('refreshDetail(42)'); await k.run('editActivity()'); await flush()
  assert.deepEqual(plain(k.run('[endOpen(), intro.value]')), [true, '补充介绍'])
  assert.match(k.log.toasts.at(-1), /草稿里的时间没有用上/)
  sentOf(k); await k.run('submit()')
  assert.deepEqual(plain(k.run('[sent && sent.endTime, sent && sent.intro]')), ['', '补充介绍'])
  k.stop()
})

test('㉒ 同一分钟内：别人把空着的结束设成 09:00:55、或把 09:00:55 清空，刷新后只改介绍按别人的新版保存', async () => {
  for (const wasNull of [true, false]) {
    const h = r9()
    h.run(KEEPER19); h.run(`Object.assign(row, { startTime: '2026-12-10 09:00:05', endTime: ${wasNull ? 'null' : "'2026-12-10 09:00:55'"} })`)
    await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
    h.run(`row.endTime = ${wasNull ? "'2026-12-10 09:00:55'" : 'null'}`); await h.run('refreshDetail(42)'); await flush()
    assert.equal(h.run('endOpen()'), !wasNull)
    h.run("intro.value = '只改介绍'"); sentOf(h); await h.run('submit()')
    assert.deepEqual(plain(h.run('[sent && sent.endTime, sent && sent.seen.endTime]')), wasNull ? ['2026-12-10 09:00', '2026-12-10 09:00'] : ['', ''], wasNull ? '空变有' : '有变空')
    h.stop()
  }
})

test('㉒ 结束时间空着的活动、老草稿没记「不设结束时间」（结束和开始一样）：恢复后照旧空着，直接能保存', async () => {
  const h = r9()
  h.run(KEEPER19); h.run('row.endTime = null')
  h.run(DRAFT22(42, "intro: '历史草稿'") + "; dr6.end = { date: '2026-12-10', time: '09:00' }")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  assert.equal(h.run('endOpen()'), true)
  sentOf(h); await h.run('submit()')
  assert.deepEqual(plain(h.run('[sent && sent.endTime, sent && sent.intro]')), ['', '历史草稿'])
  h.stop()
})

test('㉒ 同一分钟内的有效时段：开始滚轮选回原来的 09:00（或先改再选回），结束不被推后三小时', async () => {
  for (const moveBack of [false, true]) {
    const h = r9()
    h.run(KEEPER19); h.run("Object.assign(row, { startTime: '2026-12-10 09:00:05', endTime: '2026-12-10 09:00:55' })")
    await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
    if (moveBack) pick21(h, 'start', 8)
    pick21(h, 'start', 9)
    assert.equal(h.run('end.value.time'), '09:00')
    h.run("intro.value = '仍按原时间'"); sentOf(h); await h.run('submit()')
    assert.deepEqual(plain(h.run('[sent && sent.startTime, sent && sent.endTime]')), ['2026-12-10 09:00', '2026-12-10 09:00'], moveBack ? '先改再选回' : '直接选回')
    h.stop()
  }
})

test('㉒ 已报名的特殊场地、草稿里只改了路线：路线按本场的约定，也说清楚草稿里改的路线没用上', async () => {
  const h = r9()
  h.run("Object.assign(row, { venueType: 'special', venueStoreId: 0, venueStatus: 'approved', place: '东门', specialRoute: '东门入场', specialRisk: '大雨取消', specialPeople: '15', count: 0 })")
  await h.run('openDetail(42)'); await h.run('editActivity()'); await flush()
  h.run("specialRoute.value = '走北门'"); await h.run('saveDraft()')
  assert.equal(h.run('dr6.locTouched'), false)
  h.run('onBack(); row.count = 1'); await h.run('refreshDetail(42)'); await h.run('editActivity()'); await flush()
  assert.equal(h.run('specialRoute.value'), '东门入场')
  assert.match(h.log.toasts.at(-1), /草稿里改的路线没有用上/)
  h.stop()
})

// ---------------------------------------------------------------- ㉓ 第二十三轮：老草稿的同分钟时段、滚轮选回原时段、读草稿出错不覆盖、截止确认前记下草稿、提示写对入口、回读出错时的归属、删除出错的提示
const SPAN23 = "Object.assign(row, { startTime: '2026-12-10 09:00:05', endTime: '2026-12-10 09:00:55' })"
const BASE23 = (more) => `{ venueType: '', venueStoreId: 0, place: '东门', meet: null, specialRoute: '', specialRisk: '', capacity: 15, title: '活动 A'${more} }`
const open23 = async (h, create) => {
  if (create) await h.run('newActivity()')
  else { await h.run('openDetail(42)'); await h.run('editActivity()') }
  await flush()
}

test('㉓ 老草稿（没记「不设结束时间」）起止显示成同一分钟、正式时段是 09:00:05–09:00:55：那一版记着「有结束」或没记，都留着结束、只恢复介绍；记着「不设」的照旧不设', async () => {
  const cases = [
    ['那一版明记有结束', SPAN23, BASE23(", start: '2026-12-10 09:00', end: '2026-12-10 09:00', endNull: false, spanOk: true"), false],
    ['那一版没记有没有结束', SPAN23, BASE23(''), false],
    ['那一版明记不设', 'row.endTime = null', BASE23(", start: '2026-12-10 09:00', end: '2026-12-10 09:00', endNull: true, spanOk: false"), true]
  ]
  for (const [label, setup, base, unset] of cases) {
    const h = r9()
    h.run(KEEPER19); h.run(setup)
    h.run(DRAFT22(42, `intro: '老草稿介绍', locBase: ${base}`) + "; dr6.end = { date: '2026-12-10', time: '09:00' }")
    await open23(h, false)
    assert.deepEqual(plain(h.run('[endOpen(), intro.value]')), [unset, '老草稿介绍'], label)
    sentOf(h); await h.run('submit()')
    assert.deepEqual(plain(h.run('[sent && sent.endTime, sent && sent.intro]')), [unset ? '' : '2026-12-10 09:00', '老草稿介绍'], label)
    h.stop()
  }
})

test('㉓ 同一分钟内的有效时段：改了结束（或先改开始再改回）以后，结束滚轮选回原来的 09:00 就是改回原时段；开始不在原来那一分钟、新建活动照旧拦', async () => {
  for (const via of ['end', 'start']) {
    const h = r9()
    h.run(KEEPER19); h.run(SPAN23)
    await open23(h, false)
    if (via === 'end') pick21(h, 'end', 11)
    else { pick21(h, 'start', 10); pick21(h, 'start', 9) }
    assert.notEqual(h.run('end.value.time'), '09:00', via)
    const before = h.log.toasts.length
    pick21(h, 'end', 9)
    assert.equal(h.run('end.value.time'), '09:00', via)
    assert.ok(!h.log.toasts.slice(before).some(t => /结束时间要晚于开始时间/.test(t)), via)
    h.run("intro.value = '改回原时段'"); sentOf(h); await h.run('submit()')
    assert.deepEqual(plain(h.run('[sent && sent.startTime, sent && sent.endTime, sent && sent.intro]')), ['2026-12-10 09:00', '2026-12-10 09:00', '改回原时段'], via)
    h.stop()
  }
  const k = r9()
  k.run(KEEPER19); k.run(SPAN23)
  await open23(k, false)
  pick21(k, 'start', 8); pick21(k, 'end', 8)
  assert.match(k.log.toasts.at(-1), /结束时间要晚于开始时间/)
  assert.notEqual(k.run('end.value.time'), '08:00')
  k.stop()
  const n = r9()
  n.run(KEEPER19)
  await open23(n, true)
  pick21(n, 'start', 9); pick21(n, 'end', 9)
  assert.match(n.log.toasts.at(-1), /结束时间要晚于开始时间/)
  n.stop()
})

test('㉓ 「保存草稿」时读本机草稿出错：不当成没有草稿，不覆盖、说清楚；问过要覆盖以后再读出错也不写；恢复正常再点照常保存', async () => {
  const h = r9()
  h.run(KEEPER19); h.run(DRAFT22(43, "title: '另一场的草稿'"))
  await open23(h, false)
  h.run("intro.value = '42 的改动'; globalThis.badRead = 1; globalThis.read0 = uni.getStorageSync; uni.getStorageSync = (k) => { if (badRead > 0) { badRead--; throw new Error('读存储出错') } return read0(k) }")
  h.run('globalThis.asked = []; confirm = async (t, b) => { asked.push(b); return true }')
  await h.run('saveDraft()')
  assert.deepEqual(plain(h.run('[asked.length, dr6.title]')), [0, '另一场的草稿'], '第一次读就出错')
  assert.match(h.log.toasts.at(-1), /没能读到本机草稿，这次没有保存/)
  h.run('confirm = async (t, b) => { asked.push(b); badRead = 1; return true }')
  await h.run('saveDraft()')
  assert.deepEqual(plain(h.run('[asked.length, dr6.title]')), [1, '另一场的草稿'], '问过以后再读出错')
  assert.match(h.log.toasts.at(-1), /没能读到本机草稿，这次没有保存/)
  h.run('confirm = async (t, b) => { asked.push(b); return true }')
  await h.run('saveDraft()')
  assert.deepEqual(plain(h.run('[asked.length, dr6.editId, dr6.intro]')), [2, 42, '42 的改动'])
  h.stop()
})

test('㉓ 改了开始、报名截止的确认框开着：这张表先存的草稿（就是提交的内容）保存成功照常清；框开着时又存的新草稿没提交，留着', async () => {
  for (const saveDuring of [false, true]) {
    const h = r9()
    h.run(KEEPER19); h.run("row.deadline = '2026-12-09 20:00:00'")
    await open23(h, false)
    h.run("start.value = { date: '2026-12-09', time: '19:00' }; intro.value = '甲'")
    await h.run('saveDraft()')
    assert.equal(h.run('dr6.intro'), '甲')
    h.run("confirm = (t) => (t === '报名截止时间' ? new Promise(r => { globalThis.answer = r }) : Promise.resolve(true))")
    sentOf(h)
    const saving = h.run('submit()'); await flush()
    if (saveDuring) { h.run("intro.value = '乙'"); await h.run('saveDraft()') }
    h.run('answer(true)'); await saving; await flush()
    assert.equal(h.run('sent && sent.intro'), '甲')
    assert.equal(h.run('dr6 && dr6.intro'), saveDuring ? '乙' : null, saveDuring ? '框开着时存的乙没提交，留着' : '提交的就是这份，清掉')
    h.stop()
  }
})

test('㉓ 草稿的选择框没显示出来、照样保存了活动：提示里写回哪个入口能恢复——新建写「创建活动」、修改写「修改活动」', async () => {
  for (const create of [true, false]) {
    const h = r9()
    h.run(KEEPER19)
    h.run(DRAFT22(create ? 'null' : '42', "intro: '没恢复的草稿'") + '; modal = async () => ({ confirm: false })')
    await open23(h, create)
    h.run("title.value = '另一份表'")
    if (!create) sentOf(h)
    await h.run('submit()'); await flush()
    if (create) assert.equal(h.log.created.length, 1)
    else assert.equal(h.run('sent && sent.title'), '另一份表')
    assert.ok(h.log.toasts.some(t => /没恢复的草稿还留着/.test(t) && (create ? /重新点「创建活动」恢复/ : /重新点「修改活动」恢复/).test(t)), create ? '新建' : '修改')
    assert.ok(!h.log.toasts.some(t => (create ? /「修改活动」/ : /「创建活动」/).test(t)), create ? '新建' : '修改')
    assert.equal(h.run('dr6 && dr6.intro'), '没恢复的草稿')
    h.stop()
  }
})

test('㉓ 草稿写进去了、紧接着读回来出错：按写进去的那份记成这张表的——再存不用问、保存活动照常清；别处换掉的草稿照样先问', async () => {
  const flaky = (h) => h.run("globalThis.badNext = false; globalThis.read0 = uni.getStorageSync; globalThis.write0 = uni.setStorageSync; uni.setStorageSync = (k, v) => { write0(k, v); badNext = true }; uni.getStorageSync = (k) => { if (badNext) { badNext = false; throw new Error('读存储出错') } return read0(k) }")
  const h = r9()
  h.run(KEEPER19)
  await open23(h, false)
  flaky(h)
  h.run("intro.value = '我的草稿'; globalThis.asked = []; confirm = async (t, b) => { asked.push(b); return false }")
  await h.run('saveDraft()')
  assert.equal(h.run('dr6.intro'), '我的草稿')
  h.run("intro.value = '我的草稿二'")
  await h.run('saveDraft()')
  assert.deepEqual(plain(h.run('[asked.length, dr6.intro]')), [0, '我的草稿二'], '自己刚存的，再存不用问')
  h.run(DRAFT22(42, "intro: '别处存的'"))
  await h.run('saveDraft()')
  assert.deepEqual(plain(h.run('[asked.length, dr6.intro]')), [1, '别处存的'], '别处换掉的照样先问，不同意不动')
  h.stop()
  const k = r9()
  k.run(KEEPER19)
  await open23(k, false)
  flaky(k)
  k.run("intro.value = '要提交的'"); await k.run('saveDraft()')
  sentOf(k); await k.run('submit()'); await flush()
  assert.deepEqual(plain(k.run('[sent && sent.intro, dr6]')), ['要提交的', null])
  k.stop()
})

test('㉓ 选「丢弃草稿」但删除出错：说清楚草稿还在、回哪个入口重来（新建写「创建活动」）；删除正常时照常「已丢弃草稿」', async () => {
  for (const create of [false, true]) {
    const h = r9()
    h.run(KEEPER19)
    h.run(DRAFT22(create ? 'null' : '42', "intro: '要丢的草稿'") + "; modal = async (t) => (t === '恢复草稿' ? { cancel: true } : { confirm: true }); globalThis.rm0 = uni.removeStorageSync; uni.removeStorageSync = () => { throw new Error('删存储出错') }")
    await open23(h, create)
    assert.equal(h.run('dr6 && dr6.intro'), '要丢的草稿')
    assert.match(String(h.log.toasts.at(-1)), create ? /草稿没能删除，还在本机.*「创建活动」再选丢弃/ : /草稿没能删除，还在本机.*「修改活动」再选丢弃/)
    assert.ok(!h.log.toasts.includes('已丢弃草稿'), create ? '新建' : '修改')
    h.run('uni.removeStorageSync = rm0; onBack()')
    await h.run(create ? 'newActivity()' : 'editActivity()'); await flush()
    assert.equal(h.run('dr6'), null)
    assert.equal(h.log.toasts.at(-1), '已丢弃草稿')
    h.stop()
  }
})
