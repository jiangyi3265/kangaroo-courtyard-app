// 2026-12-06 主人：换工主理人成长体系·第五批（小程序这边）。node --test，不需要构建、不发请求。
// 守住这几件事：
//   ① 新页都在 pages/host 分包（员工分包只剩约 2.8KB）：新兵向导 / 回炉培训 guide、申诉 appeal
//   ② 接口路径和参数按 .dev/host-growth-20261204/方案-第五批.md；只写在 pages/host/api.js
//   ③ 看视频：没看完的不能往后拖（拖过头拉回看到的地方）、每 10 秒和播完报进度；全部看完才能开始测验
//   ④ 测验：每题都答了才能交卷；交卷给分数和答错题号；没过能马上重考
//   ⑤ 申诉：理由必填、最多 3 张图；从别的页带 type+id 过来直接打开那一条；倒计时
//   ⑥ 工作台只保留培训固定入口，进入和换账号时不强弹。未通过培训时在接单环节拦截。
//   ⑦ 活动落地：成本没填写「待总部填成本」，填了显示成本、净利、分成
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
  navigateBack: () => log.push(['back']),
  reLaunch: (o) => log.push(['relaunch', o.url]),
  createVideoContext: () => ({ seek: (t) => log.push(['seek', t]) }),
  previewImage: () => {},
  stopPullDownRefresh: () => {}
})

test('① pages/host 分包加 guide、appeal 两页，员工分包不加页', () => {
  const pages = JSON.parse(src('pages.json'))
  const pack = pages.subPackages.find(p => p.root === 'pages/host')
  const names = pack.pages.map(p => p.path)
  assert.deepEqual(names.slice(names.indexOf('guide'), names.indexOf('guide') + 2), ['guide', 'appeal']) // 第六批又在后面加了页
  for (const n of ['guide', 'appeal']) {
    assert.equal(pack.pages.find(p => p.path === n).style.navigationStyle, 'custom')
    assert.ok(fs.existsSync(path.join(APP, 'pages/host', n + '.vue')), n)
  }
  // 测验页不要下拉刷新（答题时手一拉就把进度刷没了）
  assert.notEqual(pack.pages.find(p => p.path === 'guide').style.enablePullDownRefresh, true)
  const staff = pages.subPackages.find(p => p.root === 'pages/staff')
  assert.ok(!staff.pages.some(p => /guide|appeal|train|penalty/.test(p.path)))
  // 新页不跨分包 import
  for (const n of ['guide', 'appeal']) assert.doesNotMatch(src(`pages/host/${n}.vue`), /from '\.\.\/staff\/|from '@\/pages\/staff\//)
})

test('② 新接口路径和参数按方案', async () => {
  calls.length = 0
  await API.apiTrain('recruit'); await API.apiTrain('retrain')
  await API.apiTrainProgress(5, { sec: 30, duration: 300, ended: false })
  await API.apiQuizStart('recruit'); await API.apiQuizSubmit(9, [0, 2, 1])
  await API.apiAppeal(); await API.apiAppeal('region')
  await API.apiAddAppeal({ type: 'violation', targetId: 3, reason: '没代签', images: ['/profile/a.jpg'] })
  await API.apiWithdrawAppeal(7)
  const P = '/app/staff/host/'
  assert.deepEqual(calls, [
    ['GET', P + 'train', { course: 'recruit' }], ['GET', P + 'train', { course: 'retrain' }],
    ['POST', P + 'train/video/5/progress', { sec: 30, duration: 300, ended: false }],
    ['POST', P + 'train/quiz/start', { course: 'recruit' }], ['POST', P + 'train/quiz/9/submit', { answers: [0, 2, 1] }],
    ['GET', P + 'appeal', {}], ['GET', P + 'appeal', { scope: 'region' }],
    ['POST', P + 'appeal', { type: 'violation', targetId: 3, reason: '没代签', images: ['/profile/a.jpg'] }],
    ['POST', P + 'appeal/7/withdraw', {}]
  ])
})

test('② 小工具：剩余时间、接单拦截、状态文字', () => {
  const h = helpers()
  assert.equal(h.leftText(0), '已到期')
  assert.equal(h.leftText(25 * 60), '还剩 25 分钟')
  assert.equal(h.leftText(30), '还剩 1 分钟')
  assert.equal(h.leftText(3 * 3600 + 5 * 60), '还剩 3 小时 5 分钟')
  assert.equal(h.leftText(26 * 3600), '还剩 1 天 2 小时')
  assert.equal(h.leftText(48 * 3600), '还剩 2 天')
  assert.equal(h.needTrainOf({ code: 409, data: { code: 409, data: { needTrain: 'recruit' } } }), 'recruit')
  assert.equal(h.needTrainOf({ code: 409, data: { code: 409, data: { needTrain: 'x' } } }), '')
  assert.equal(h.needTrainOf(new Error('x')), '')
  assert.equal(h.courseKey('retrain'), 'retrain')
  assert.equal(h.courseKey('anything'), 'recruit')
  assert.equal(h.appealStateText({ status: 'auto' }), '超时，按申诉成功')
  assert.equal(h.appealStateText({ status: 'pending', statusLabel: '待处理' }), '待处理')
  assert.equal(h.appealTone('auto'), 'good')
  assert.equal(h.appealTypeText({ type: 'activity' }), '活动被驳回')
  assert.equal(h.penaltyName({ level: 2 }), '二级警戒 · 冻结提现')
})

function guide(train, extra = {}) {
  const log = []
  const box = runSetup('pages/host/guide.vue', {
    uni: uniStub(log), ensureSession: async () => {}, absUrl: (u) => u,
    apiTrain: async () => plain(train),
    apiTrainProgress: async (id, b) => { log.push(['progress', id, b]); return extra.progress ? extra.progress(id, b) : { watched: false, maxSec: b.sec, canQuiz: false } },
    apiQuizStart: async (c) => { log.push(['start', c]); return extra.start ? extra.start() : { attemptId: 11, questions: [{ no: 1, stem: '一', options: ['a', 'b'] }, { no: 2, stem: '二', options: ['a', 'b', 'c'] }] } },
    apiQuizSubmit: async (id, a) => { log.push(['submit', id, plain(a)]); return extra.submit ? extra.submit() : { score: 1, total: 2, passCount: 2, passed: false, wrongNos: [2] } },
    ...helpers()
  })
  return { box, log }
}
const TRAIN = { course: 'recruit', enabled: true, required: true, passed: false, quizCount: 2, passCount: 2, canQuiz: false,
  videos: [{ videoId: 1, title: '平台规则', url: '/v1.mp4', durationSec: 300, maxSec: 300, watched: true }, { videoId: 2, title: '四大红线', url: '/v2.mp4', durationSec: 200, maxSec: 40, watched: false }] }

test('③ 视频：先放第一个没看完的；没看完的往后拖被拉回；每 10 秒报一次；播完带 ended', async () => {
  const { box, log } = guide(TRAIN)
  await box.run('load()'); await tick()
  assert.equal(box.run('cur.value.videoId'), 2, '先放没看完的那个')
  // 模板：没看完时不显示进度条、不能手势拖
  assert.match(box.template, /:show-progress="!!cur\.watched"/)
  assert.match(box.template, /:enable-progress-gesture="!!cur\.watched"/)
  box.run('onTime({ detail: { currentTime: 120, duration: 200 } })') // 从 40 秒跳到 120 秒
  assert.deepEqual(log.filter(x => x[0] === 'seek'), [['seek', 40]])
  assert.ok(log.some(x => x[0] === 'toast' && /不能快进/.test(x[1])))
  box.run('onTime({ detail: { currentTime: 42, duration: 200 } })')
  assert.equal(log.filter(x => x[0] === 'progress').length, 0, '没到 10 秒不报')
  // 正常播放：每次只往前走一点（真机约每 250 毫秒一次）；比看到的最远处多 10 秒才报
  for (let t = 43; t <= 49; t++) box.run(`onTime({ detail: { currentTime: ${t}, duration: 200 } })`)
  assert.equal(log.filter(x => x[0] === 'progress').length, 0)
  box.run('onTime({ detail: { currentTime: 50.4, duration: 200 } })')
  await tick()
  assert.deepEqual(plain(log.filter(x => x[0] === 'progress').at(-1)), ['progress', 2, { sec: 50, duration: 200, ended: false }])
  box.run('onEnded()'); await tick()
  assert.deepEqual(plain(log.filter(x => x[0] === 'progress').at(-1)), ['progress', 2, { sec: 200, duration: 200, ended: true }])
  box.stop()
})

test('③ 服务端说看完了：标已看完、可以开始测验；已看完的随便拖', async () => {
  const { box, log } = guide(TRAIN, { progress: (id, b) => ({ watched: !!b.ended, maxSec: b.sec, canQuiz: !!b.ended }) })
  await box.run('load()'); await tick()
  box.run('onEnded()'); await tick(); await tick()
  assert.equal(box.run('cur.value.watched'), true)
  assert.equal(box.run('d.value.canQuiz'), true)
  assert.ok(log.some(x => x[0] === 'toast' && x[1] === '这个视频看完了'))
  const seeks = log.filter(x => x[0] === 'seek').length
  box.run('onTime({ detail: { currentTime: 10, duration: 200 } })')
  box.run('pickVideo(0)')
  box.run('onTime({ detail: { currentTime: 250, duration: 300 } })')
  assert.equal(log.filter(x => x[0] === 'seek').length, seeks, '看完的不拉回')
  box.stop()
})

test('④ 测验：每题都答才能交；交卷后给分数和答错题号；没过能马上重考', async () => {
  const { box, log } = guide({ ...TRAIN, canQuiz: true })
  await box.run('load()'); await tick()
  await box.run('startQuiz()')
  assert.equal(box.run('stage.value'), 'quiz')
  assert.deepEqual(plain(box.run('answers.value')), [-1, -1])
  box.run('idx.value = 1'); box.run('pick(2)')
  box.run('submit()')
  assert.ok(log.some(x => x[0] === 'toast' && x[1] === '还有 1 题没答'))
  assert.equal(box.run('idx.value'), 0, '跳到第一道没答的')
  assert.ok(!log.some(x => x[0] === 'submit'))
  box.run('pick(1)')
  box.run('submit()'); await tick(); await tick()
  assert.deepEqual(log.find(x => x[0] === 'submit'), ['submit', 11, [1, 2]])
  assert.equal(box.run('stage.value'), 'result')
  assert.equal(box.run('result.value.passed'), false)
  assert.equal(box.run('wrongText.value'), '答错的是第 2 题')
  // 模板：没过有「再考一次」
  assert.match(box.template, /v-if="!result\.passed" class="h-btn h-btn--main"[^>]*@click="startQuiz">再考一次/)
  box.stop()
})

test('④ 视频没看完时开始测验的按钮是灰的；课程没开放说清楚', async () => {
  const t = src('pages/host/guide.vue')
  assert.match(t, /:disabled="!d\.canQuiz \|\| busy" @click="startQuiz"/)
  const { box } = guide({ ...TRAIN, enabled: false })
  await box.run('load()'); await tick()
  assert.equal(box.run('title.value'), '通关秘籍（规则与话术）')
  assert.equal(box.run('closedText.value'), '总部正在准备三段培训视频。课程开放后，学完并答对全部十题即可正式接单。')
  box.stop()
})

function appeal(data, extra = {}) {
  const log = []
  const box = runSetup('pages/host/appeal.vue', {
    uni: uniStub(log), ensureSession: async () => {}, absUrl: (u) => u,
    apiAppeal: async (scope) => plain(scope === 'region' ? { rows: [] } : data),
    apiAddAppeal: async (b) => { log.push(['add', plain(b)]); if (extra.add) return extra.add(b); return { appealId: 1 } },
    apiWithdrawAppeal: async (id) => { log.push(['withdraw', id]) },
    uploadTo: async () => ({ data: { url: '/profile/x.jpg' } }), chooseImages: async () => ['a', 'b', 'c', 'd'],
    confirm: async () => { log.push(['confirm']); return true },
    ...helpers()
  })
  return { box, log }
}
const APPEALS = { rules: { hours: 48, windowDays: 7 },
  appealable: [{ type: 'violation', typeLabel: '扣分', targetId: 3, title: '代签 -3 分', detail: '总部登记', happenTime: '2026-12-05', lastDay: '2026-12-12' }],
  rows: [{ appealId: 9, type: 'activity', targetTitle: '海边徒步', reason: '理由', status: 'pending', leftSec: 3600 * 47, createTime: '2026-12-06 10:00' }] }

test('⑤ 申诉：理由必填；最多 3 张图；提交带 type、targetId；成功切到「我的申诉」', async () => {
  const { box, log } = appeal(APPEALS)
  await box.run('load()'); await tick()
  assert.match(box.run('rulesText.value'), /7 天内可以申诉/)
  assert.match(box.run('rulesText.value'), /48 小时没人处理按申诉成功/)
  assert.match(box.run('rulesText.value'), /不会自动上线/)
  box.run('openForm(appealable.value[0])')
  await box.run('submit()')
  assert.ok(log.some(x => x[0] === 'toast' && x[1] === '请写申诉理由'))
  assert.ok(!log.some(x => x[0] === 'add'))
  await box.run('addImages()')
  assert.equal(box.run('form.value.images.length'), 3)
  box.run("form.value.reason = '  当时店家自己签的  '")
  await box.run('submit()'); await tick()
  assert.deepEqual(log.find(x => x[0] === 'add'), ['add', { type: 'violation', targetId: 3, reason: '当时店家自己签的', images: ['/profile/x.jpg', '/profile/x.jpg', '/profile/x.jpg'] }])
  assert.equal(box.run('form.value'), null)
  assert.equal(box.run('tab.value'), 'mine')
  assert.match(box.run('leftOf(rows.value[0])'), /^还剩 1 天 23 小时$/)
  box.stop()
})

test('⑤ 从别的页带 type + id：能申诉的直接打开；已申诉过的切到「我的申诉」', async () => {
  const { box } = appeal(APPEALS)
  box.run("want = { type: 'violation', id: '3' }")
  await box.run('load()'); await tick()
  assert.equal(box.run('form.value.targetId'), 3)
  box.stop()
  const b2 = appeal({ ...APPEALS, rows: [{ ...APPEALS.rows[0], type: 'violation', targetId: 4 }] })
  b2.box.run("want = { type: 'violation', id: '4' }")
  await b2.box.run('load()'); await tick()
  assert.equal(b2.box.run('form.value'), null)
  assert.equal(b2.box.run('tab.value'), 'mine')
  assert.ok(b2.log.some(x => x[0] === 'toast' && x[1] === '这一条已经申诉过了'))
  b2.box.stop()
})

test('⑥ 城市鼠限定的通关秘籍只有一张卡片，放在快捷入口上方，点击直达培训', () => {
  const idx = compiler.parse(src('pages/staff/index.vue')).descriptor
  const cards = []
  function visit(node, parents = []) {
    if (node.props?.some(p => p.name === 'class' && p.value?.content.split(/\s+/).includes('mouse-guide'))) cards.push({ node, parents })
    for (const child of node.children || []) visit(child, [...parents, node])
  }
  visit(idx.template.ast)
  assert.equal(cards.length, 1)
  const { node, parents } = cards[0]
  assert.equal(parents.at(-1).props.find(p => p.name === 'if').exp.content, 'isMouse')
  assert.match(idx.scriptSetup.content, /const isMouse = computed\(\(\) => currentStaffStore\.value\?\.roleCode === 'manager'\)/)
  assert.ok(node.loc.source.includes('通关秘籍（规则与话术）'))
  assert.ok(node.loc.end.offset < src('pages/staff/index.vue').indexOf('>快捷入口<'))
  const click = node.props.find(p => p.name === 'on' && p.arg.content === 'click').exp.content
  assert.match(idx.scriptSetup.content, /import \{ goFromWorkbench as go \} from '@\/common\/visit-subscriptions\.js'/)
  const log = []
  const uni = uniStub(log)
  const { go } = runModule('common/screen.js', { uni, recruitmentEnabled: vue.ref(true) })
  const { goFromWorkbench } = runModule('common/visit-subscriptions.js', {
    go, uni, experience: { mode: 'staff' }, currentStaffStore: vue.ref({ roleCode: 'manager' }),
    shallowRef: vue.shallowRef, ...runModule('common/subscription-core.js', {})
  })
  vm.runInNewContext(click, { go: goFromWorkbench })
  assert.deepEqual(log, [['nav', '/pages/host/guide']])
  assert.equal(API.courseKey(undefined), 'recruit')
})

test('⑥ 城市鼠首次进入、再次进入、换账号均不弹培训也不自动跳转，只有主动点击才进入通关秘籍', async () => {
  const log = [], requests = []
  const uni = uniStub(log)
  const experience = vue.reactive({ mode: 'staff', account: { id: 1 } })
  const currentStaffStore = vue.ref(null)
  const { pendingStaffScope } = runModule('common/staff-scope.js', {})
  const screen = runModule('common/screen.js', { uni, ref: vue.ref, onLoad() {}, recruitmentEnabled: vue.ref(true) })
  const { goFromWorkbench } = runModule('common/visit-subscriptions.js', {
    go: screen.go, uni, experience, currentStaffStore,
    shallowRef: vue.shallowRef, ...runModule('common/subscription-core.js', {})
  })
  // 在无网时执行真实的 onShow、换账号监听和点击处理器。除待办失败提示，不得额外弹窗或跳转。
  const get = url => {
    requests.push([experience.account.id, url])
    throw new Error('网络中断')
  }
  const { apiMouseScore } = runModule('pages/staff/host-api.js', { get })
  const { apiWorkbenchTodos } = runModule('common/api.js', { get })
  let show
  const page = runSetup('pages/staff/index.vue', {
    get, apiMouseScore, apiWorkbenchTodos, uni, experience, currentStaffStore, pendingStaffScope,
    onShow: fn => { show = fn }, ensureSession: async () => {}, nextTick: vue.nextTick,
    getSessionRevision: () => experience.account.id, getMessageScopeKey: () => experience.account.id,
    useScreen: screen.useScreen, toast: screen.toast, go: goFromWorkbench, hasStaffAccess: vue.ref(true),
    onlineStaff: vue.ref(false), merchantStaff: vue.ref(false), merchantService: vue.ref(false), cityLead: vue.ref(false)
  })
  assert.doesNotMatch(compiler.parse(src('pages/staff/index.vue')).descriptor.scriptSetup.content, /askTrain\(|apiHostSummary\(|\/pages\/host\/guide|新兵向导|通关秘籍/)
  const click = /class="mouse-guide [^"]*"[^>]*@click="([^"]+)"/.exec(page.template)[1]
  const stages = [
    { id: 1, cityId: 9, storeId: null, stage: '城市筹备' },
    { id: 2, cityId: 8, storeId: 18, stage: '已有授权门店' },
    { id: 1, cityId: 9, storeId: null, stage: '换回原账号' }
  ]
  for (const { id, cityId, storeId, stage } of stages) {
    experience.account.id = id
    currentStaffStore.value = { identityKey: 'mouse-' + id, roleCode: 'manager', cityId, storeId, active: true }
    await vue.nextTick()
    for (const visit of ['首次进入', '再次进入']) {
      const before = requests.length
      await show()
      assert.equal(page.run('isMouse.value'), true)
      assert.equal(page.run('pendingScope.value'), storeId === null)
      assert.equal(page.run('mouseScoreFailed.value'), true)
      assert.deepEqual(requests.slice(before).filter(x => x[1] === '/app/staff/host/score'), [[id, '/app/staff/host/score']])
      assert.deepEqual(log.splice(0), storeId ? [['toast', '网络中断']] : [], stage + visit)
      page.run(click)
      assert.deepEqual(log.splice(0), [['nav', '/pages/host/guide']], stage + visit + '主动点击')
    }
  }
  page.stop()
})

test('⑥ 活动接单前仍须通过培训，未结业和回炉中都要拦截，确认或取消各自只处理一次', async () => {
  const java = name => src('../RuoYi-Vue/ruoyi-kangaroo/src/main/java/com/ruoyi/kangaroo/host/' + name + '.java')
  const accept = java('HostLanding').split('if ("accept".equals(action)) {')[1].split('} else if')[0]
  assert.match(accept, /HostTrain\.requireOrder\(db,\s*uid\);[\s\S]*db\.update\([\s\S]*status='accepted'/)
  const train = java('HostTrain')
  assert.match(train, /course_key='recruit' and passed_time is not null[^;]*==\s*null\)\s*return new Required\("recruit",/)
  assert.match(train, /Required needed = requirement\(db, uid, true\);\s*if \(needed != null\) throw needed;/)
  assert.match(java('HostOrderAdvice'), /@ExceptionHandler\(HostTrain\.Required\.class\)[\s\S]*?error\(409, e\.getMessage\(\)\);[\s\S]*?p\("needTrain", e\.course\)/)
  for (const course of ['recruit', 'retrain']) for (const proceed of [true, false]) {
    const log = [], posts = []
    const title = course === 'recruit' ? '通关秘籍（规则与话术）' : '回炉培训'
    const reason = course === 'recruit' ? '请先完成通关秘籍，三个视频学完并答对全部 10 题才能接单' : '回炉重造中：看完《回炉培训》并考试通过才能接单'
    assert.ok(train.includes('new Required("' + course + '", "' + reason + '")'))
    const uni = {
      ...uniStub(log),
      showModal(o) {
        log.push(['modal', o.title, o.content, o.confirmText])
        const confirmed = o.title === '接下这个活动？' || proceed
        o.success({ confirm: confirmed, cancel: !confirmed })
      }
    }
    const { confirm } = runModule('common/ui.js', { uni })
    const { askTrain, apiAcceptLanding } = runModule('pages/host/api.js', {
      uni, yuan: UI.yuan,
      post: async (url, body) => {
        posts.push([url, plain(body)])
        throw Object.assign(new Error(reason), { code: 409, data: { code: 409, data: { needTrain: course } } })
      }
    })
    const page = runSetup('pages/host/landing.vue', { uni, confirm, askTrain, apiAcceptLanding })
    assert.match(page.template, /v-if="r\.canAccept"[^>]+:disabled="busy"[^>]+@click="accept\(r\)"/)
    page.run("d.value = { rows: [{ landingId: 72, canAccept: true, status: 'open' }] }")
    await page.run('accept(rows.value[0])')
    await vue.nextTick()
    assert.deepEqual(posts, [['/app/staff/host/landing/72/accept', {}]])
    assert.equal(page.run('busy.value'), false)
    assert.equal(page.run('rows.value[0].status'), 'open')
    assert.equal(page.run('seq'), 0, '培训拦截不能触发接单成功后的刷新')
    assert.equal(log[0][1], '接下这个活动？')
    assert.deepEqual(log.slice(1), [['modal', title, reason, '去完成'], ...(proceed ? [['nav', '/pages/host/guide?course=' + course]] : [])])
    assert.ok(log[1][3].length <= 4)
    page.stop()
  }
})

test('⑦ 活动落地：没填成本写「待总部填成本」，填了显示成本、净利、分成；第五批前已结算的写「按旧规则已结算」；说明改成净利分成', () => {
  const t = src('pages/host/landing.vue')
  assert.match(t, /v-if="r\.legacySettled" class="h-row__v">按旧规则已结算/)
  assert.match(t, /v-else-if="r\.costFen != null" class="h-row__v">\{\{ money\(r\.costFen\) \}\} \/ \{\{ money\(r\.netFen\)/)
  assert.match(t, /v-else-if="r\.pendingCost" class="h-row__v warn">待总部填成本/)
  assert.match(t, /净利分成/)
  assert.doesNotMatch(t, /实收报名费按每单写的分成比例进你的工资单/)
})

test('旧入口的处罚、指导与申诉。未按区域授权时，等级和待办数量不能打开区域入口', async () => {
  const log = []
  const active = vue.ref({ roleCode: 'manager', active: true })
  const uni = { ...uniStub(log), redirectTo: o => log.push(['redirect', o.url]) }
  const box = runSetup('pages/host/index.vue', { uni, currentStaffStore: active, ensureSession: async () => {}, ...helpers() })
  await box.run('load()')
  assert.deepEqual(log, [['redirect', '/pages/staff/business']])
  assert.equal(box.run('loaded.value'), false)
  // 保留旧页组件的原有输入，并复验同一账号从无区域授权到有区域授权的区别。
  box.run("d.value = { isHost: true, level: 4, appealPending: 1, appealRegion: 2, train: { course: 'retrain', required: true }, penalties: [{ penId: 1, level: 1, text: '接单已冻结' }, { penId: 2, level: 2, text: '提现已冻结', until: '2027-01-05' }] }")
  assert.equal(box.run('trainNeed.value'), 'retrain')
  assert.ok(!plain(box.run('entries.value')).some(e => ['region', 'rm'].includes(e.key)))
  box.run('d.value.region = { complaintEscalated: 1 }')
  const keys = plain(box.run('entries.value')).map(e => e.key)
  assert.ok(keys.includes('appeal') && keys.includes('region') && keys.includes('guide'))
  assert.equal(plain(box.run('entries.value')).find(e => e.key === 'region').page, 'appeal?region=1&tab=region')
  box.run('onPen(penalties.value[1])'); box.run('onPen(penalties.value[0])')
  assert.deepEqual(log.filter(x => x[0] === 'nav'), [['nav', '/pages/host/guide?course=retrain']])
  assert.match(src('pages/host/score.vue'), /goAppeal\('violation', x\.targetId\)/)
  for (const source of ['service', 'adjust']) assert.ok(src('pages/host/income.vue').includes("submitAppeal('" + source + "')"))
  box.stop()
})

test('同账号选大区经理后，旧入口不混入城市鼠收益、培训和处罚；门店打开旧链接回到自己的业务', async () => {
  const log = []
  const active = vue.ref({ active: true, roleCode: 'city_lead', scopeLevel: 'province', province: '福建' })
  const uni = { ...uniStub(log), redirectTo: o => log.push(['redirect', o.url]) }
  const box = runSetup('pages/host/index.vue', { uni, currentStaffStore: active, ensureSession: async () => {}, ...helpers() })
  box.run("d.value = { isHost: true, isCityLead: true, region: { complaintEscalated: 2 }, appealRegion: 2, train: { course: 'recruit', required: true }, penalties: [{ level: 1, text: '接单已冻结' }] }")
  const area = plain(box.run('entries.value'))
  assert.deepEqual(area.map(e => e.key), ['rm', 'weekly', 'region'])
  assert.equal(area[0].page, 'region')
  assert.equal(area[0].badge, '2 个申请终裁')
  assert.equal(area[2].page, 'appeal?region=1&tab=region')
  assert.equal(box.run('trainNeed.value'), '')
  assert.deepEqual(plain(box.run('penalties.value')), [])
  assert.doesNotMatch(box.template, /v-if="d\.isHost" class="hi-hero"/)
  for (const roleCode of ['merchant', 'keeper', 'merchant_service']) {
    active.value = { roleCode, active: true }
    await box.run('load()')
    assert.deepEqual(log.pop(), ['redirect', '/pages/staff/business'])
    assert.equal(box.run('loaded.value'), false)
  }
  box.stop()
})

test('⑤ 撤回申诉：先问一句，撤回后刷新再提示', async () => {
  const { box, log } = appeal(APPEALS)
  await box.run('load()'); await tick()
  await box.run('withdraw(rows.value[0])')
  assert.deepEqual(log.filter(x => ['confirm', 'withdraw'].includes(x[0])).map(x => x.join(':')), ['confirm', 'withdraw:9'])
  assert.equal(log.filter(x => x[0] === 'toast').at(-1)[1], '已撤回')
  box.stop()
})

test('活动接单受限时明确说明原因，确认进入通关秘籍或回炉培训，其他错误保留原提示', async () => {
  const log = []
  const uni = uniStub(log)
  const A = runModule('pages/host/api.js', { yuan: UI.yuan, get: async () => ({}), post: async () => ({}), uni })
  const e409 = Object.assign(new Error('先完成新兵向导：看完视频、测验答对 16 题才能接单'), { code: 409, data: { code: 409, data: { needTrain: 'recruit' } } })
  assert.equal(A.askTrain(e409), true)
  assert.deepEqual(log, [['modal', '通关秘籍（规则与话术）', '先完成新兵向导：看完视频、测验答对 16 题才能接单'], ['nav', '/pages/host/guide?course=recruit']])
  const modern = '请先完成通关秘籍，三个视频学完并答对全部 10 题才能接单'
  assert.equal(A.askTrain({ ...e409, message: modern }), true)
  assert.deepEqual(log.slice(2), [['modal', '通关秘籍（规则与话术）', modern], ['nav', '/pages/host/guide?course=recruit']])
  const retrain = { code: 409, data: { code: 409, data: { needTrain: 'retrain' } }, message: '请先完成回炉培训' }
  assert.equal(A.askTrain(retrain), true)
  assert.deepEqual(log.slice(4), [['modal', '回炉培训', retrain.message], ['nav', '/pages/host/guide?course=retrain']])
  uni.showModal = o => { assert.equal(o.confirmText, '去完成'); o.success({ confirm: false, cancel: true }) }
  assert.equal(A.askTrain(e409), true)
  assert.equal(log.length, 6)
  assert.equal(A.askTrain(Object.assign(new Error('x'), { code: 409, data: { code: 409, data: null } })), false)
  assert.match(src('pages/host/landing.vue'), /catch \(e\) \{\n    if \(askTrain\(e\)\) return/)
})

test('④ 连点选项、选完马上点「下一题」：不会跳过题、题号不越界', async () => {
  const { box } = guide({ ...TRAIN, canQuiz: true }, { start: () => ({ attemptId: 12, questions: [1, 2, 3, 4].map(n => ({ no: n, stem: 'q' + n, options: ['a', 'b'] })) }) })
  await box.run('load()'); await tick()
  await box.run('startQuiz()')
  box.run('pick(0)'); box.run('pick(1)')            // 同一题连点两下
  await new Promise(r => setTimeout(r, 300))
  assert.equal(box.run('idx.value'), 1)
  box.run('pick(0)'); box.run('move(1)')             // 选完马上点下一题
  await new Promise(r => setTimeout(r, 300))
  assert.equal(box.run('idx.value'), 2)
  box.run('jump(3)'); box.run('pick(1)')             // 最后一题选完不自动跳
  await new Promise(r => setTimeout(r, 300))
  assert.equal(box.run('idx.value'), 3)
  box.stop()
})

test('③ 正在报进度时播完、接着切到别的视频：补报的「看完」记在原来那个视频上；没报上去的重新读取时补报', async () => {
  let release
  const calls = []
  let fail = false
  const { box } = guide(TRAIN, {
    progress: (id, b) => {
      calls.push([id, plain(b)])
      if (fail) { fail = false; return Promise.reject(Object.assign(new Error('网络'), { code: -1 })) }
      return calls.length === 1 ? new Promise(r => { release = () => r({ watched: false, maxSec: b.sec, canQuiz: false }) }) : { watched: !!b.ended, maxSec: b.sec, canQuiz: false }
    }
  })
  await box.run('load()'); await tick()
  for (let t = 41; t <= 50; t++) box.run(`onTime({ detail: { currentTime: ${t}, duration: 200 } })`)   // 第一次报，卡着没回
  box.run('onEnded()')                                    // 视频 2 播完（排队）
  box.run('pickVideo(0)')                                 // 切到视频 1
  release(); await tick(); await tick(); await tick()
  assert.deepEqual(calls.map(c => [c[0], c[1].ended]), [[2, false], [2, true]])
  assert.equal(calls[1][1].sec, 200)
  box.stop()
  // 网络断了：这次没报上，留着；重新读取页面时补报同样的进度
  const tries = []
  let down = true
  const g = guide(TRAIN, { progress: (id, b) => { tries.push([id, plain(b)]); if (down) { down = false; return Promise.reject(Object.assign(new Error('网络'), { code: -1 })) } return { watched: false, maxSec: b.sec, canQuiz: false } } })
  await g.box.run('load()'); await tick()
  for (let t = 41; t <= 50; t++) g.box.run(`onTime({ detail: { currentTime: ${t}, duration: 200 } })`)
  await tick(); await tick()
  assert.equal(tries.length, 1)
  await g.box.run('load()'); await tick(); await tick()
  assert.equal(tries.length, 2, '重新读取时补报')
  assert.deepEqual(tries[1], [2, { sec: 50, duration: 200, ended: false }])
  g.box.stop()
})

test('⑤ 本区申诉读取失败：写明没读出来，不说「本区还没有人申诉」；提交中不能关表单、不能删图', async () => {
  const log = []
  let resolveAdd
  const box = runSetup('pages/host/appeal.vue', {
    uni: uniStub(log), ensureSession: async () => {}, absUrl: (u) => u,
    apiAppeal: async (scope) => { if (scope === 'region') throw Object.assign(new Error('网络'), { code: -1 }); return plain(APPEALS) },
    apiAddAppeal: () => new Promise(r => { resolveAdd = r }), apiWithdrawAppeal: async () => {},
    uploadTo: async () => ({ data: { url: '/profile/x.jpg' } }), chooseImages: async () => ['a'], confirm: async () => true,
    ...helpers()
  })
  box.run("region.value = true")
  await box.run('load()'); await tick(); await tick()
  assert.ok(box.run('regionError.value'), '读不出来要写明')
  assert.match(src('pages/host/appeal.vue'), /denyText\(e, '本区申诉没读出来，下拉刷新重试'\)/)
  assert.match(box.template, /v-if="tab === 'region' && regionError"/)
  box.run('openForm(appealable.value[0])')
  await box.run('addImages()')
  box.run("form.value.reason = '理由'")
  const p = box.run('submit()')
  box.run('closeForm()'); box.run('removeImg(0)')
  assert.notEqual(box.run('form.value'), null)
  assert.equal(box.run('form.value.images.length'), 1)
  resolveAdd({ appealId: 1 }); await p
  assert.equal(box.run('form.value'), null)
  box.stop()
})

test('服务分页：扣分明细每条带「申诉这条」（看别人时没有），带上类型和编号', () => {
  const t = src('pages/host/score.vue')
  assert.match(t, /v-if="!other && x\.targetId != null"[^>]*><text class="h-link" @click="goAppeal\('violation', x\.targetId\)">申诉这条/)
  assert.match(t, /encodeURIComponent\(String\(id\)\)/)
})
