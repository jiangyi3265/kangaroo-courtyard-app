// 2026-12-05 主人：换工主理人成长体系·第三、四批（小程序这边）。node --test，不需要构建、不发请求。
// 守住这几件事：
//   ① 新分包 pages/host（员工分包只剩约 5KB）：成长中心、服务分、内容链接、本周战报、晋升进度、收益与工资单、活动落地 7 页
//   ② 接口路径和参数按 .dev/host-growth-20261204/方案-第三四批.md；新接口只写在 pages/host/api.js，不进主包，不跨分包 import
//   ③ 员工工作台只加一行「我的成长」，数字来自 /app/staff/host/summary，老服务器没接口时不显示数字
//   ④ 内容链接：没粘链接、播放量乱填先在手机上拦；重复提交说清楚；未完成说缺什么
//   ⑤ 收益页：底薪没拿满说清为什么；落地分成比例百分数 / 万分比都认；晋升只有条件够、没有待审申请、看自己时才能申请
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
const PAGES = ['index', 'score', 'content', 'weekly', 'growth', 'income', 'landing']

function runSetup(rel, stubs) {
  const d = compiler.parse(src(rel), { filename: rel }).descriptor
  const source = d.scriptSetup.content
  const ast = compiler.babelParse(source, { sourceType: 'module' })
  const body = ast.program.body.filter(n => n.type !== 'ImportDeclaration').map(n => source.slice(n.start, n.end)).join('\n')
  const sandbox = { console, setTimeout, clearTimeout, String, Number, Array, JSON, Math, Object }
  for (const n of ast.program.body.filter(n => n.type === 'ImportDeclaration')) for (const s of n.specifiers) sandbox[s.local.name] = () => new Promise(() => {})
  Object.assign(sandbox, { ref: vue.ref, computed: vue.computed, watch: vue.watch, onLoad() {}, onShow() {}, onPullDownRefresh() {} }, stubs)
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

// common/ui.js 的 yuan 原样拿来（api.js 的 money 用它）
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

test('① pages.json：pages/host 分包 7 页，都是自定义顶栏、能下拉刷新；文件都在', () => {
  const pages = JSON.parse(src('pages.json'))
  const pack = pages.subPackages.find(p => p.root === 'pages/host')
  assert.ok(pack, '有 pages/host 分包')
  // 12-06 第五批在这个分包后面又加了 guide、appeal（见 host-growth-5-20261206.test.mjs），这里只看前四批的 7 页
  assert.deepEqual(pack.pages.map(p => p.path).filter(p => PAGES.includes(p)), PAGES)
  for (const p of pack.pages.filter(p => PAGES.includes(p.path))) {
    assert.equal(p.style.navigationStyle, 'custom', p.path)
    assert.equal(p.style.enablePullDownRefresh, true, p.path)
    assert.ok(fs.existsSync(path.join(APP, 'pages/host', p.path + '.vue')), p.path)
  }
  // 员工分包不加页
  const staff = pages.subPackages.find(p => p.root === 'pages/staff')
  assert.ok(!staff.pages.some(p => /host|score|growth|income|landing/.test(p.path) && !/store-/.test(p.path)), '员工分包没加新页')
})

test('② 接口路径和参数按方案（userId、week、month 没有就不带）', async () => {
  calls.length = 0
  await API.apiSummary()
  await API.apiScore(); await API.apiScore(12, '2026-12-05')
  await API.apiContent(''); await API.apiContent('2026-11-30')
  await API.apiAddContent({ text: 'x https://v.douyin.com/abc', hasLocation: true, plays: null })
  await API.apiContentPlays(7, 1200); await API.apiDeleteContent(7)
  await API.apiWeekly(); await API.apiWeekly('2026-11-30', 12)
  await API.apiGrowth(); await API.apiApplyPromotion({ plan: '计划', targetCity: '大理' }); await API.apiWithdrawPromotion(3)
  await API.apiIncome(); await API.apiIncome('2026-11', 12)
  await API.apiLanding('open'); await API.apiAcceptLanding(4); await API.apiDeclineLanding(4, '没场地'); await API.apiLinkLanding(4, 88)
  const P = '/app/staff/host/'
  assert.deepEqual(calls, [
    ['GET', P + 'summary', {}],
    ['GET', P + 'score', {}], ['GET', P + 'score', { userId: 12, date: '2026-12-05' }],
    ['GET', P + 'content', {}], ['GET', P + 'content', { week: '2026-11-30' }],
    ['POST', P + 'content', { text: 'x https://v.douyin.com/abc', hasLocation: true, plays: null }],
    ['POST', P + 'content/7/plays', { plays: 1200 }], ['POST', P + 'content/7/delete', {}],
    ['GET', P + 'weekly', {}], ['GET', P + 'weekly', { week: '2026-11-30', userId: 12 }],
    ['GET', P + 'growth', {}], ['POST', P + 'growth/apply', { plan: '计划', targetCity: '大理' }], ['POST', P + 'growth/apply/3/withdraw', {}],
    ['GET', P + 'income', {}], ['GET', P + 'income', { month: '2026-11', userId: 12 }],
    ['GET', P + 'landing', { status: 'open' }], ['POST', P + 'landing/4/accept', {}],
    ['POST', P + 'landing/4/decline', { reason: '没场地' }], ['POST', P + 'landing/4/link', { activityId: 88 }]
  ])
  // 员工分包只多一个汇总函数
  const staffCalls = []
  const S = runModule('pages/staff/host-api.js', { get: async (u, q) => { staffCalls.push([u, plain(q || {})]); return { data: 1 } }, post: async () => ({}) })
  assert.equal(await S.apiHostSummary(), 1)
  assert.deepEqual(staffCalls, [['/app/staff/host/summary', {}]])
})

test('② 新接口不进主包；pages/host 不 import 员工分包（跨分包引用会被拆进主包或报错）；工作台图标主题不当成用户页', async () => {
  for (const f of ['common/api.js', 'common/request.js', 'common/experience.js', 'main.js']) assert.doesNotMatch(src(f), /\/app\/staff\/host|pages\/host/, f)
  for (const p of PAGES) assert.doesNotMatch(src(`pages/host/${p}.vue`), /from '\.\.\/staff\/|from '@\/pages\/staff\//, p)
  assert.doesNotMatch(src('pages/host/api.js'), /\.\.\/staff\//)
  const scope = runModule('common/user-icons/scope.js', { inject: () => null })
  assert.equal(scope.isUserIconPage('pages/host/score'), false)
  assert.equal(scope.isUserIconPage('/pages/host/index?lead=1'), false)
  assert.equal(scope.isUserIconPage('pages/home/index'), true)
  // 活动落地「去发起活动」和工作台「创办活动」是同一个入口
  const rv = src('pages/staff/request-view.js')
  const page = /ACTIVITY_CREATE_PAGE = '([^']+)'/.exec(rv)[1]
  assert.match(src('pages/host/landing.vue'), new RegExp(`const ACTIVITY_CREATE = '${page.replace(/[?]/g, '\\?')}'`))
})

test('③ 城市鼠首页看服务分，业务页看预估收益，大区经理看排行。未取到分数不沿用旧值', async (t) => {
  const idx = src('pages/staff/index.vue')
  assert.match(idx, /<MouseScoreStar :score="mouseScore" :failed="mouseScoreFailed"[^\n]*go\('\/pages\/host\/score'\)/)
  assert.match(src('pages/staff/components/k-city-work.vue'), /go\('\/pages\/host\/weekly'\)[^\n]*城市鼠排行/)
  assert.match(src('pages/staff/components/k-staff-pending.vue'), /v-if="hostRole"[^\n]*\/pages\/host\/score[^\n]*\/pages\/host\/weekly/)
  assert.match(src('pages/staff/business.vue'), /v-if="isMouse"[^\n]*go\('\/pages\/host\/income'\)/)
  const fn = idx.slice(idx.indexOf('async function loadHostCounts'), idx.indexOf('\n}\n', idx.indexOf('async function loadHostCounts')) + 2)
  let revision = 0, next = async () => ({total:82.4}), count = 0
  const box = { isMouse: vue.ref(true), mouseScore: vue.ref(null), mouseScoreFailed: vue.ref(false), storeId:vue.ref(7),
    getSessionRevision:()=>revision, currentStaffStore:vue.ref({city:'大理'}), apiMouseScore:()=>{count++;return next()} }
  vm.createContext(box); vm.runInContext('let scoreRequest=0;'+fn+';this.f=loadHostCounts', box)
  const star = runSetup('pages/staff/components/mouse-score-star.vue', {
    defineProps: () => ({get score(){return box.mouseScore.value}}), defineEmits: () => () => {}
  })
  t.after(star.stop)
  await box.f()
  assert.equal(star.run('total.value'), '82.4')
  for(const [total, label] of [[79.96,'80'],[79.6,'79.6'],[0,'0'],[null,'—']]) {
    next=async()=>({total}); await box.f(); assert.equal(star.run('total.value'),label)
  }
  next=async()=>{throw Error('暂不可用')}; await box.f()
  assert.equal(box.mouseScoreFailed.value,true); assert.equal(star.run('total.value'),'—')
  next=async()=>{revision++; return {total:99}}; await box.f()
  assert.equal(box.mouseScoreFailed.value,false); assert.equal(star.run('total.value'),'—')
  box.isMouse.value=false; await box.f(); assert.equal(count,7)
})

test('小工具：钱、分数、档的颜色、平台、内容状态、播放量、日期', () => {
  assert.equal(API.money(153050), '¥1530.5'); assert.equal(API.money(-300), '-¥3'); assert.equal(API.money(null), '¥0')
  assert.equal(API.scoreText(82), '82'); assert.equal(API.scoreText(82.36), '82.4'); assert.equal(API.scoreText(null), '—'); assert.equal(API.scoreText(0), '0')
  assert.deepEqual(['A', 'B', 'C', 'D', ''].map(API.tierTone), ['good', 'warn', 'bad', 'bad', 'none'])
  assert.equal(API.levelName(2), '金牌城市鼠'); assert.equal(API.levelName(9), '城市鼠'); assert.equal(API.levelName(1, '自定义'), '自定义')
  assert.equal(API.platformText({ platform: 'xiaohongshu' }), '小红书'); assert.equal(API.platformText({ platform: 'x', platformLabel: 'B站' }), 'B站')
  assert.equal(API.platformText({ platform: 'weixin' }), '视频号') // 后端给 weixin
  assert.equal(API.activityStateText('open'), '报名中'); assert.equal(API.activityStateText('ended'), '已结束'); assert.equal(API.activityStateText('weird'), '') // 认不出的不露英文
  assert.deepEqual(plain(API.contentChip({ status: 'invalid', complete: true })), { text: '无效', tone: 'bad' })
  assert.deepEqual(plain(API.contentChip({ status: 'ok', complete: false })), { text: '未完成', tone: 'warn' })
  assert.equal(API.missingText({ hasTopic: false, hasMention: false }), '缺话题、@官方')
  assert.equal(API.missingText({ hasTopic: true, hasMention: false }), '缺@官方')
  assert.equal(API.missingText({ missingText: '缺话题' }), '缺话题')
  assert.equal(API.missingText({ missingText: '话题、@官方' }), '缺话题、@官方', '服务端给的不带「缺」')
  assert.equal(API.hasLink('看看 https://v.douyin.com/iABC/ 复制'), true); assert.equal(API.hasLink('#袋鼠旅游 @袋鼠旅游'), false)
  assert.equal(API.parsePlays(''), null); assert.equal(API.parsePlays('1,200'), 1200); assert.equal(API.parsePlays(' 35 '), 35)
  assert.ok(Number.isNaN(API.parsePlays('1.5'))); assert.ok(Number.isNaN(API.parsePlays('-3'))); assert.ok(Number.isNaN(API.parsePlays('一千')))
  assert.equal(API.md('2026-12-07'), '12月7日'); assert.equal(API.monthText('2026-11'), '2026 年 11 月')
  assert.equal(API.denyText({ code: 403, message: '仅换工主理人可用' }, 'x'), '这里是城市鼠的成长中心，你当前的身份看不到')
  assert.equal(API.denyText({ code: 500, message: '服务忙' }, 'x'), '服务忙')
})

test('④ 每周三份内容，分平台补交，待核验或重复不冒充达标，切换账号和周次隔离草稿', async (t) => {
  const toasts = [], posts = [], storage = new Map()
  const experience = vue.reactive({account:{id:7}})
  const weeks = ['2026-11-30','2026-11-23']
  let done = 0, rows = [], fail = false
  const page = runSetup('pages/host/content.vue', {
    ...helpers(), experience,
    uni: { showToast: o=>toasts.push(o.title), setStorageSync:(key,v)=>storage.set(key,plain(v)), getStorageSync:key=>storage.get(key) },
    ensureSession: async () => null, apiContent: async w=>({ rows:plain(rows), week:{start:w||weeks[0],done}, weeks }),
    apiAddContent: async b=>{
      if(fail) throw Object.assign(new Error('这条链接已经提交过'),{code:409})
      posts.push(plain(b))
      const row={...b,contentId:posts.length,status:'ok',complete:b.platform!=='weixin'}
      rows.push(row); return row
    }
  })
  t.after(page.stop)
  const run=page.run, send=()=>run('submit(1)')
  await run('load()')
  await send()
  assert.deepEqual(toasts.splice(0),['请先粘贴分享链接'])
  run("saveDraft(1,'douyin','分享文字')")
  await send()
  assert.match(toasts.pop(),/抖音完整分享链接/);assert.equal(posts.length,0)
  run("saveDraft(1,'douyin','  https://v.douyin.com/a/  ')")
  await send()
  assert.deepEqual(posts,[{workNo:1,platform:'douyin',week:weeks[0],text:'https://v.douyin.com/a/'}])
  assert.equal(run("drafts.value[1].douyin"),'')
  assert.equal(run('completedLinks(1)'),1)
  run("saveDraft(1,'xiaohongshu','https://xhslink.com/b')")
  fail = true; await send()
  assert.equal(toasts.pop(),'这条链接已经提交过')
  assert.equal(run('drafts.value[1].xiaohongshu'),'https://xhslink.com/b')
  fail = false
  run("saveDraft(1,'weixin','https://weixin.qq.com/video')")
  await send()
  assert.equal(run('completedLinks(1)'),3)
  assert.equal(run('publishedWorks.value'),0,'三个链接齐了但还没全部达标')
  done=1;await run('load()')
  assert.equal(run('publishedWorks.value'),1)
  run("saveDraft(2,'douyin','自己的草稿')")
  run("week.value='2026-11-23'")
  const oldWeek=run('load()')
  assert.equal(run('editable.value'),false)
  await oldWeek
  assert.equal(run('editable.value'),false)
  await run('submit(2)');assert.equal(posts.length,3)
  run("week.value=''");await run('load()')
  assert.equal(run('drafts.value[2].douyin'),'自己的草稿')
  experience.account.id=8
  assert.equal(run('editable.value'),false)
  assert.deepEqual(plain(run('drafts.value')), {})
  rows=[];await run('load()')
  assert.equal(run('drafts.value[2]'),undefined)
  assert.deepEqual(plain(run('receipts.value')), {})
  assert.match(page.template,/v-if="editable && completedLinks\(work\)<3"/)
  assert.match(page.template,/袋鼠青年义工旅行/)
})

test('⑤ 收益页：底薪没拿满说清为什么；大区经理和够底线不说', () => {
  const page = runSetup('pages/host/income.vue', { ...helpers() })
  const hint = (v) => { page.sandbox.__v = v; return page.run('d.value = __v; baseHint.value') }
  assert.equal(hint({ estimate: true, level: 1, storeCount: 20, storeFloor: 30, storeHalf: 15 }), '有效店 20 家，到了 15 家、还没到本城底线 30 家，底薪发一半；再签 10 家就能拿全额。')
  assert.equal(hint({ level: 1, storeCount: 20, storeFloor: 30, storeHalf: 15 }), '有效店 20 家，到了 15 家、还没到本城底线 30 家，底薪发一半。', '已结算的月份不劝再签')
  assert.equal(hint({ level: 3, storeCount: 40, storeFloor: 60, storeHalf: 30 }), '有效店 40 家，到了 30 家、还没到两城合计底线 60 家，底薪发一半。')
  assert.equal(hint({ level: 1, storeCount: 0, storeFloor: 30, storeHalf: 0 }), '有效店 0 家，到了 0 家、还没到本城底线 30 家，底薪发一半。', '半数线设 0 时和服务端一样发一半')
  const note = (v) => { page.sandbox.__v = v; return page.run('d.value = __v; statusNote.value') }
  assert.equal(note({ status: 'void', payableFen: 100 }), '这份工资单已作废，不会发放')
  assert.equal(note({ status: 'confirmed', payableFen: 0 }), '总部已确认，这个月没有入账')
  assert.equal(note({ status: 'confirmed', payableFen: 5 }), '总部已确认，已进钱包')
  assert.equal(note({ status: 'draft' }), '等总部确认，确认后进钱包')
  assert.equal(hint({ level: 1, storeCount: 3, storeFloor: 30, storeHalf: 15 }), '有效店 3 家，不到 15 家，这个月没有底薪；本城底线是 30 家。')
  assert.equal(hint({ level: 2, storeCount: 31, storeFloor: 30, storeHalf: 15 }), '')
  assert.equal(hint({ level: 4, storeCount: 0, storeFloor: 30, storeHalf: 15 }), '')
  page.run('d.value = { tier: { deductRate: 10 } }'); assert.equal(page.run('deductPct.value'), '10%')
  page.run('d.value = { tier: { deductRate: 15 } }'); assert.equal(page.run('deductPct.value'), '15%')
  // 后端 lines 里带 red / adjust，下面已单独成行，明细列表不能重复
  page.run("d.value = { lines: [{ key: 'base', amountFen: 1 }, { key: 'red', amountFen: 2 }, { key: 'adjust', amountFen: 0 }, { key: 'swap', amountFen: 3 }] }")
  assert.equal(page.run("lines.value.map((l) => l.key).join(',')"), 'base,swap')
  page.stop()
})

test('⑤ 保留周边城市申领，不开放晋升，年度达标本人仅可申请邻市，待审、只读、重复点击和切换账号不重复提交', async (t) => {
  const toasts=[],applied=[],withdrawn=[]
  let revision=0, accepted=true
  const page=runSetup('pages/host/growth.vue',{
    ...helpers(),uni:{showToast:o=>toasts.push(o.title)},getSessionRevision:()=>revision,
    surroundingMap:()=>({neighbors:[{name:'丽江'}]}),
    confirm:async()=>accepted,ensureSession:async()=>null,apiGrowth:async()=>({homeCity:'大理',ready:true}),
    apiApplyPromotion:async b=>applied.push(plain(b)),apiWithdrawPromotion:async id=>withdrawn.push(id)
  })
  t.after(page.stop)
  const run = page.run
  assert.doesNotMatch(page.template,/晋升|调薪|降级/)
  assert.match(page.template,/申领周边城市/)
  run("d.value={ready:false};chooseCity('丽江')")
  assert.equal(run('city.value'),'')
  await run('apply()')
  run("d.value={ready:true,homeCity:'大理'};chooseCity('大理')")
  await run('apply()');assert.equal(toasts.at(-1),'请填写周边城市')
  run("chooseCity('丽江');d.value.application={applyId:9,status:'pending'}")
  await run('apply()')
  run("userId.value='5'");await run('withdraw()')
  assert.deepEqual(withdrawn,[])
  run('d.value.application=null');await run('apply()')
  run("userId.value='';plan.value='  补充说明  '")
  accepted=false; await run('apply()')
  accepted=true; const pending=run('apply()');revision++;await pending
  assert.deepEqual(applied,[])
  await Promise.all([run('apply()'),run('apply()')])
  assert.deepEqual(applied,[{plan:'补充说明',targetCity:'丽江'}])
  assert.equal(run('city.value + plan.value'),'')
  run("d.value.application={applyId:9,status:'pending'}")
  await Promise.all([run('withdraw()'),run('withdraw()')])
  assert.deepEqual(withdrawn,[9])
})

test('活动落地：分成比例百分数和万分比都认；城市负责人点排行才弹菜单；服务分红线写「整份记 0」', async () => {
  const land = runSetup('pages/host/landing.vue', { ...helpers() })
  assert.equal(land.run('rateText(80)'), '8 成'); assert.equal(land.run('rateText(8000)'), '8 成'); assert.equal(land.run('rateText(75)'), '75%'); assert.equal(land.run('rateText(null)'), '—'); assert.equal(land.run('rateText(0)'), '不分成')
  // 已接下的单：关联了活动也能退回、能换一场；读取失败时旧卡片不留着
  assert.match(land.template, /v-if="r\.canAccept \|\| \(r\.mine && r\.status === 'accepted'\)"[^\n]*不接了/)
  assert.match(land.template, /v-if="r\.mine && r\.status === 'accepted'"[^\n]*换一场关联/)
  assert.match(land.template, /<template v-if="!error">\s*<view v-for="r in regional"[^\n]*\n\s*<view v-for="r in rows"/)
  land.stop()
  const opened = [], tips = []
  const week = runSetup('pages/host/weekly.vue', { ...helpers(), sheet: async () => 0, uni: { navigateTo: (o) => opened.push(o.url), showToast:o=>tips.push(o.title) } })
  await week.run('openHost({ userId: 7 })'); assert.deepEqual(opened, [], '服务端没给 canView 不跳')
  assert.deepEqual(tips,['仅可查看这位城市鼠的排名数据'])
  week.run('week.value = "2026-11-30"')
  await week.run('openHost({ userId: 7, canView: true })'); assert.deepEqual(opened.splice(0), ['/pages/host/weekly?userId=7&week=2026-11-30'], '第一项看他这周的战报')
  week.sandbox.sheet = async () => 1
  await week.run('openHost({ userId: 7, canView: true })'); assert.deepEqual(opened.splice(0), ['/pages/host/score?userId=7'])
  week.run('d.value = { userId: 7, board: [{ userId: 7, city: "杭州", name: "同名" }, { userId: 8, city: "杭州", name: "同名" }, { userId: 9, city: "大理", canView: true }] }')
  assert.equal(week.run('groups.value.length'),1,'服务端按统一名次返回，前端不按城市重新排名')
  assert.deepEqual(plain(week.run('groups.value[0].rows.map(it=>it.userId)')), [7,8,9], '保留后台次序与同名不同人')
  assert.equal(week.run('subjectId.value'), '7'); assert.equal(week.run('anyViewable.value'), true)
  week.stop()
  const score = runSetup('pages/host/score.vue', { ...helpers() })
  assert.equal(score.run('deductPts({ kind: "redline_fake", points: 0 })'), '整份记 0')
  assert.equal(score.run('deductPts({ kind: "proxy_sign", points: 3 })'), '-3')
  assert.equal(score.run('deductPts({ kind: "late_report", points: -1 })'), '-1')
  assert.equal(score.run('itemMeta({ key: "deal", target: 0.5, sample: 4 })'), '目标 50%')
  assert.equal(score.run('itemMeta({ key: "plays", target: 1000, sample: 3 })'), '目标 1000 次 · 按 3 条的平均')
  assert.equal(score.run('itemMeta({ key: "violations", target: 0, sample: 2 })'), '')
  score.stop()
})

test('每页都有顶栏返回，用 host.scss 一套样子；页面里没有写死的线上地址', () => {
  for (const p of PAGES) {
    const s = src(`pages/host/${p}.vue`)
    assert.match(s, /<k-topbar [^>]*back/, p)
    assert.match(s, /@import '\.\/host\.scss';/, p)
    assert.doesNotMatch(s, /https?:\/\/[a-z]/i, p)
  }
})
