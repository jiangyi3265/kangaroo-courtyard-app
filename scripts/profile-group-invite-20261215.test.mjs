// 运行真实页面 setup、生命周期和 Vue 监听器，网络、存储、时钟及页面跳转均在内存模拟。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const vue = require('vue')
const { parse, babelParse } = require('@vue/compiler-sfc')
const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const profile = 'pages/profile/index.vue'
const daySource = read('common/ui.js').match(/export const pad2 = .+|export const todayCn = \(\) => \{[^]*?\n\}/g)
  .join('\n').replaceAll('export ', '')
const tick = () => new Promise(resolve => setImmediate(resolve))
const empty = async () => ({ data: {} })

function setup(t, file, overrides) {
  const code = parse(read(file)).descriptor.scriptSetup.content
  const ast = babelParse(code, { sourceType: 'module' }).program.body
  const sandbox = { console, setTimeout(fn,ms) { const timer=setTimeout(fn,ms);timer.unref();return timer }, clearTimeout }
  const hooks = { onShow: [], onHide: [], onUnload: [], onLoad: [] }
  for (const node of ast.filter(x => x.type === 'ImportDeclaration')) {
    for (const item of node.specifiers) sandbox[item.local.name] = () => {}
  }
  for (const name in hooks) sandbox[name] = fn => hooks[name].push(fn)
  Object.assign(sandbox, vue, { ensureSession: empty }, overrides)
  vm.createContext(sandbox)
  const scope = vue.effectScope()
  const run = text => vm.runInContext(text, sandbox, { filename: file })
  scope.run(() => run(ast.filter(node => node.type !== 'ImportDeclaration')
    .map(node => code.slice(node.start, node.end)).join('\n')))
  t.after(() => scope.stop())
  const trigger = async name => {
    for (const fn of hooks[name]) await fn()
    await tick()
  }
  return { run, trigger }
}

function mine(t, { id = 7, day = '2026-12-15T15:59:59Z', store = new Map(), screen = 1, ...overrides } = {}) {
  const visits = []
  const todayCn = vm.runInNewContext(daySource + '\ntodayCn', {
    Date: class extends Date { static now() { return Date.parse(day) } }
  })
  const groupChatEnabled = vue.ref(true)
  const h = setup(t, profile, {
    todayCn, groupChatEnabled, communityEnabled: vue.ref(true), recruitmentEnabled: vue.ref(true),
    wishEnabled: vue.ref(true), hasStaffAccess: vue.ref(false), currentStaffStore: vue.ref(null),
    noticePopup: vue.reactive({ show: false }), experience: vue.reactive({ account: { id }, mode: 'user' }),
    R: { login: '/login' }, useScreen: () => vue.ref(screen), refreshFeatures: empty,
    get: empty, apiMeProfile: empty, recheckAccount: empty, refreshUnread: empty,
    go: url => visits.push(url), relaunch: url => visits.push(url),
    uni: { getStorageSync: k => store.get(k), setStorageSync: (k,v) => store.set(k,v) },
    ...overrides
  })
  return { ...h, visits, open: () => h.run('groupInviteOpen.value'),
    show: () => h.trigger('onShow'), manual: () => h.run('open(groups.value[1].items.find(item => item.invite))') }
}

test('进入我的无需点击即可展示，当天同账号只自动一次，关闭后仍能手动进入', async t => {
  const store = new Map()
  const a = mine(t, { store })
  assert.equal(a.open(), false)
  await a.show()
  assert.equal(a.open(), true)
  assert.deepEqual(a.visits, [])
  a.run('closeGroupInvite(); enterCamp()')
  assert.deepEqual(a.visits, [])
  const b = mine(t, { store })
  await b.show()
  assert.equal(b.open(), false)
  b.manual()
  assert.equal(b.open(), false)
  b.run('enterCamp(); enterCamp()')
  assert.deepEqual(b.visits, ['/pages/camp/index'])
  await b.trigger('onHide')
  await b.show()
  assert.equal(b.open(), false)
  for (const [opts, expected] of [[{ id: 9 }, true], [{ id: 7 }, false],
    [{ day: '2026-12-15T16:00:00Z' }, true]]) {
    const next = mine(t, { store, ...opts })
    await next.show()
    assert.equal(next.open(), expected)
  }
})

test('#413 群聊气泡原文分两行，常驻入口保持原大小', () => {
  const tip = parse(read('pages/profile/components/group-invite.vue')).descriptor.template.content
  assert.deepEqual(Array.from(tip.matchAll(/<text[^>]*>([^<]*)<\/text>/g), x => x[1]), [
    '点我进群！先钻进你所在城市，有人陪你唠；再提前混进下一站想去城市，到了有自己人接应',
    '👉 现在去哪，都有人等你'
  ])
  assert.doesNotMatch(tip, /greeting|主人，/)
  assert.match(read(profile), /:art="cellItem.art" :size="27"/)
  assert.doesNotMatch(read(profile), /\.camp-entry\s*\{/)
})

test('#413 随入口所在列调整尖角，点击浮层始终进入群聊', async t => {
  for (const [recruit, community, column] of [[true,true,2],[false,true,1],[true,false,1],[false,false,0]]) {
    const h = mine(t, { recruitmentEnabled: vue.ref(recruit), communityEnabled: vue.ref(community) })
    await h.show()
    assert.equal(h.run('groups.value[1].inviteColumn'), column)
    assert.equal(h.run('groups.value.filter(g=>g.inviteColumn>=0).length'), 1)
    h.run('enterCamp()')
    assert.deepEqual(h.visits, ['/pages/camp/index'])
  }
})

test('旧提示当天已读仍能在体验版预览新台词，同一体验版每天只提示一次', async t => {
  const store = new Map()
  const first = mine(t, { store })
  await first.show()
  assert.equal(first.open(), true)
  await first.trigger('onHide')
  const uni = { getStorageSync: key => store.get(key), setStorageSync: (key, value) => store.set(key, value),
    getAccountInfoSync: () => ({ miniProgram: { envVersion: 'trial' } }) }
  for (const expected of [true, false]) {
    const h = mine(t, { uni })
    await h.show()
    assert.equal(h.open(), expected)
    await h.trigger('onHide')
  }
  const regular = mine(t, { store })
  await regular.show()
  assert.equal(regular.open(), false)
})

test('登录、身份、子页面、群聊开关和公告优先，不占用当天提示', async t => {
  const store = new Map()
  for (const overrides of [
    { experience: vue.reactive({ account: null, mode: 'user' }) },
    { experience: vue.reactive({ account: { id: 7 }, mode: 'staff' }) },
    { screen: 2 }, { screen: 3 }, { screen: 4 }, { groupChatEnabled: vue.ref(false) },
    { noticePopup: vue.reactive({ show: true }) }, { recheckAccount: async () => { throw Error('offline') } }
  ]) {
    const h = mine(t, { store, ...overrides })
    await h.show()
    assert.equal(h.open(), false)
    if (overrides.experience?.account === null) assert.deepEqual(h.visits, ['/login?entry=profile'])
    if (overrides.groupChatEnabled) { h.manual(); assert.equal(h.open(), false) }
  }
  assert.equal(store.size, 0)
})

test('轻触或滑动只延后引导，手指松开且停稳后才弹，关闭后仍可从原入口选城市', async t => {
  let resolve, callback
  const gate = new Promise(r => { resolve = r })
  const store = new Map()
  const h = mine(t, { store, refreshFeatures: () => gate,
    setTimeout(fn) { callback = fn; return 1 }, clearTimeout() { callback = null } })
  const visible = h.show()
  await tick()
  h.run('pauseInvite()')
  resolve()
  await visible
  assert.equal(h.open(), false)
  assert.equal(store.size, 0)
  h.run('resumeInvite(); pauseInvite()')
  assert.equal(callback, null)
  h.run('resumeInvite()')
  assert.equal(h.open(), false)
  callback()
  assert.equal(h.open(), true)
  assert.ok(callback)
  callback()
  assert.equal(h.open(), false)
  assert.equal(h.run('canShowGroupInvite.value'), true)
  h.manual()
  h.run('enterCamp()')
  assert.deepEqual(h.visits, ['/pages/camp/index'])
  assert.equal(h.open(), false)
  const page = read(profile)
  assert.match(page, /@touchstart="pauseInvite" @touchend="resumeInvite" @touchcancel="resumeInvite"/)
  const invite = read('pages/profile/components/group-invite.vue')
  assert.match(page, /v-if="groupInviteOpen && groupItem.inviteColumn >= 0" class="camp-anchor"[^]*?class="grid"/)
  assert.doesNotMatch(page, /\.camp-anchor\s*\{[^}]*position:absolute/)
  assert.doesNotMatch(invite, /position:fixed|aria-modal|touchmove.stop/)
  assert.match(invite, /@keyframes invite-pop/)
  assert.match(page, /pet-card__text"><text class="pet-card__title">旅行袋鼠/)
  assert.doesNotMatch(page, /pet-card__speech/)
})

test('停稳前离页不扣次数，回到原页面重新检查。等待期间直接进群不会再弹一次', async t => {
  let callback
  const store = new Map()
  const opts = { store, setTimeout(fn) { callback = fn; return 1 }, clearTimeout() { callback = null } }
  const h = mine(t, opts)
  const visible = h.show()
  h.run('pauseInvite(); resumeInvite()')
  await visible
  await h.trigger('onHide')
  assert.equal(callback, null)
  assert.equal(store.size, 0)
  await h.show()
  assert.equal(h.open(), true)
  const b = mine(t, { ...opts, id: 55 })
  const showing = b.show()
  b.manual()
  b.run('enterCamp()')
  await showing
  assert.deepEqual(b.visits, ['/pages/camp/index'])
  assert.equal(b.open(), false)
  await b.trigger('onHide')
  await b.show()
  assert.equal(b.open(), false)
})

test('读取开关时离开、操作页面、切换账号或打开其他弹窗，不被迟到响应打断', async t => {
  for (const action of ['onHide', 'onUnload', 'cancelAutoInvite()', 'aiOpen.value = true',
    'staffEntering.value = true', 'experience.account = { id: 8 }', 'experience.mode = "staff"',
    's.value = 4; s.value = 1', 'noticePopup.show = true', 'groupChatEnabled.value = false']) {
    let resolve
    const gate = new Promise(r => { resolve = r })
    const store = new Map()
    const h = mine(t, { store, refreshFeatures: () => gate })
    const visible = h.show()
    await tick()
    assert.equal(h.open(), false)
    if (action.startsWith('on')) await h.trigger(action)
    else h.run(action)
    resolve()
    await visible
    await tick()
    assert.equal(h.open(), false, action)
    assert.equal(store.size, 0, action)
  }
})

test('弹窗展示中离开、切换身份或关闭群聊开关时收起，原按钮失效', async t => {
  for (const action of ['onHide', 'onUnload', 'experience.account = null', 'experience.mode = "staff"',
    's.value = 2', 'noticePopup.show = true', 'groupChatEnabled.value = false']) {
    const h = mine(t)
    await h.show()
    assert.equal(h.open(), true)
    if (action.startsWith('on')) await h.trigger(action)
    else h.run(action)
    h.run('enterCamp()')
    assert.equal(h.open(), false, action)
    assert.deepEqual(h.visits, [])
  }
})

test('存储不可用时不反复自动弹，手动入口仍可用', async t => {
  const h = mine(t, { uni: { getStorageSync() { throw Error('denied') }, setStorageSync() { throw Error('full') } } })
  await h.show()
  assert.equal(h.open(), false)
  h.manual()
  assert.equal(h.open(), false)
  assert.deepEqual(h.visits, ['/pages/camp/index'])
})

test('#413 群聊图标出现在可视区才开始计时，4 秒收起，点击入口直接进群页', async t => {
  let seen, later, delay
  const store=new Map()
  const observer={relativeToViewport(){return this},observe(selector,fn){assert.equal(selector,'.camp-entry');seen=fn},disconnect(){}}
  const h=mine(t,{getCurrentInstance:()=>({proxy:{}}),
    uni:{createIntersectionObserver:()=>observer,getStorageSync:k=>store.get(k),setStorageSync:(k,x)=>store.set(k,x)},
    setTimeout(fn,ms){later=fn;delay=ms;return 1},clearTimeout(){later=null}})
  await h.show()
  seen({intersectionRatio:0})
  assert.equal(h.open(),false)
  assert.equal(store.size,0)
  seen({intersectionRatio:1})
  assert.equal(h.open(),true)
  assert.equal(delay,4000)
  assert.match(read('pages/profile/components/group-invite.vue'), /animation:invite-pop 4s both/)
  later()
  assert.equal(h.open(),false)
  h.manual()
  assert.deepEqual(h.visits,['/pages/camp/index'])
})

test('点击小袋鼠可到群聊页，分别选所在城市与下一站并打开对应的入群码', async t => {
  const tpl = read('pages/profile/components/group-invite.vue')
  assert.match(tpl, /点我进群！/)
  assert.match(read(profile), /class="camp-anchor" @click.stop="enterCamp"/)
  const h = mine(t)
  await h.show()
  h.run('enterCamp()')
  assert.deepEqual(h.visits, ['/pages/camp/index'])
  const cities = ['北京', '杭州']
  const group = city => ({ city, state: 'ready', qrUrl: 'test-' + city })
  const camp = setup(t, h.visits[0].slice(1) + '.vue', {
    experience: { account: { id: 7 } }, refreshFeatures: async () => ({ groupChatEnabled: true }),
    locateCity: async () => null, recentDestination: () => ({ city: '', at: 0 }),
    selectCity: async () => cities.shift(),
    apiCampGroups: async ({ current, destination }) => ({ data: { current: group(current), destination: group(destination) } })
  })
  await camp.trigger('onLoad')
  await camp.trigger('onShow')
  for (const [kind, city] of [['current', '北京'], ['destination', '杭州']]) {
    await camp.run("choose('" + kind + "')")
    await tick()
    await camp.run("openGroup('" + kind + "')")
    assert.equal(camp.run('activeReady.value'), true)
    assert.equal(camp.run('activeGroup.value.qrUrl'), 'test-' + city)
    camp.run('closeGroup()')
  }
})

// 营地群码使用真实页面逻辑和模板，模拟账号、选城、服务端和北京时间。
const campFile = 'pages/camp/index.vue'
const renderCamp = vue.compile(parse(read(campFile)).descriptor.template.content, { isCustomElement: tag => tag !== 'template' })
const serverTs = vm.runInNewContext(read('common/ui.js').match(/export const serverTs = [^]*?\n\}/)[0].replace('export ', '') + '\nserverTs')
function groupPage(t, { owner = 8, ...options } = {}) {
  const experience = vue.reactive({ account: owner ? { id: owner } : null })
  const groupChatEnabled = vue.ref(true), requests = [], visits = [], cities = [], alerts = []
  let now = Date.parse('2026-12-17T15:59:59Z'), timer
  const api = {
    reply({ current, destination }) {
      const group = city => ({
        city, name: city + '同城群', state: experience.account ? 'ready' : 'login_required',
        qrUrl: 'QR-' + city + '-' + requests.length, source: 'region',
        regionCity: city === '大理' ? '大理白族自治州' : city, expireDate: '2026-12-17'
      })
      return { data: { current: group(current), destination: group(destination) } }
    }
  }
  const page = setup(t, campFile, {
    experience, groupChatEnabled, refreshFeatures: async () => ({ groupChatEnabled: groupChatEnabled.value }),
    getToken: () => experience.account?.id, getSessionRevision: () => 1,
    locateCity: async () => ({ name: '大理' }), recentDestination: () => ({ city: '长沙', at: 10 }),
    selectCity: async () => cities.shift(), absUrl: s => s, errText: e => e.message, serverTs,
    R: { login: '/pages/auth/login' }, go: url => visits.push(url), uni: { showToast: ({ title }) => alerts.push(title) },
    Date: class extends Date { static now() { return now } },
    setTimeout(fn, delay) { timer = { fn, delay }; return timer },
    clearTimeout(id) { if (id === timer) timer = undefined },
    apiCampGroups: async params => { requests.push(params); return api.reply(params) },
    ...options
  })
  const html = () => {
    const app = vue.createSSRApp({
      render: renderCamp, setup: () => page.run('({ current, cards, locationHint, locating, loading, error, data, destinationManual, activeKind, activeGroup, activeReady, qrLoading, qrError, openGroup, loginForGroup, closeGroup, choose, loadGroups, locate, absUrl, go, openSupport, contactFrom })')
    })
    app.config.globalProperties.$userSurface = 'user-surface'
    return require('vue/server-renderer').renderToString(app)
  }
  return {
    ...page, experience, groupChatEnabled, api, requests, visits, cities, alerts, html,
    async show() { await page.trigger('onLoad'); await page.trigger('onShow') },
    midnight() { assert.equal(timer.delay, 1000); now += 1000; timer.fn() }
  }
}

for (const kind of ['current', 'destination']) {
  test('游客从 ' + kind + ' 登录，返回原城并重新取码，不沿用游客或其他城市的图片', async t => {
    const p = groupPage(t, { owner: null })
    await p.show()
    assert.equal((await p.html()).match(/登录后查看群码/g)?.length, 2)
    assert.doesNotMatch(p.run('JSON.stringify(data.value)'), /QR-/)
    p.cities.push('平潭')
    await p.run("choose('" + kind + "')")
    await tick()
    await p.run("openGroup('" + kind + "')")
    assert.deepEqual(p.visits, ['/pages/auth/login'])
    assert.equal(p.run('activeGroup.value'), null)
    await p.trigger('onHide')
    p.experience.account = { id: 9 }
    await p.trigger('onShow')
    assert.equal(p.run('activeReady.value'), true)
    assert.equal(p.run('activeKind.value'), kind)
    assert.equal(p.requests.at(-1)[kind], '平潭')
    assert.equal(p.run('activeGroup.value.qrUrl'), 'QR-平潭-' + p.requests.length)
    assert.doesNotMatch(p.run('JSON.stringify(data.value)'), /QR-/)
  })
}

test('地区码显示所属城市和有效期，点开获取最新图片，北京时间跨天撤码并提示咨询', async t => {
  const p = groupPage(t)
  await p.show()
  await p.run("openGroup('current')")
  const html = await p.html()
  assert.match(html, /大理白族自治州地区换工群/)
  assert.match(html, /群码有效期至 2026-12-17（北京时间）/)
  assert.doesNotMatch(html, /企业微信群/)
  assert.match(html, /QR-大理-2/)
  p.midnight()
  assert.equal(p.run('activeReady.value'), false)
  assert.equal(p.run('activeGroup.value.qrUrl'), '')
  const expired = await p.html()
  assert.doesNotMatch(expired, /QR-/)
  assert.match(expired, /地区群码已过期，请联系平台客服获取新码/)
  assert.match(expired, /群码已过期，点此咨询/)
})

test('专属码仍可查看，地区码过期或未上传只提示咨询，服务端要求登录时不显示图片', async t => {
  const p = groupPage(t)
  let state = 'expired'
  p.api.reply = () => ({ data: {
    current: { city: '大理', name: '大理同城群', state: 'ready', qrUrl: 'QR-special' },
    destination: { city: '长沙', name: '长沙目的地群', state, qrUrl: 'QR-private', source: 'region', expireDate: '2026-12-17' }
  } })
  await p.show()
  await p.run("openGroup('current')")
  assert.match(await p.html(), /QR-special.+企业微信群/s)
  await p.run("openGroup('destination')")
  assert.match(await p.html(), /地区群码已过期/)
  state = 'unavailable'
  await p.run("openGroup('destination')")
  assert.match(await p.html(), /暂无群码，点此咨询/)
  state = 'login_required'
  await p.run("openGroup('destination')")
  assert.match(await p.html(), /请登录后查看这座城市的群码/)
  assert.doesNotMatch(await p.html(), /QR-/)
})

test('换号、切后台或关闭群聊后清空弹窗，旧请求迟到不会泄露群码', async t => {
  for (const action of ['account', 'hide', 'disable']) {
    const p = groupPage(t)
    await p.show()
    await p.run("openGroup('current')")
    assert.equal(p.run('activeReady.value'), true)
    let resolve
    const blocked = new Promise(r => { resolve = r })
    p.api.reply = () => blocked
    const old = p.run("openGroup('destination')")
    if (action === 'account') p.experience.account = { id: 12 }
    if (action === 'hide') await p.trigger('onHide')
    if (action === 'disable') p.groupChatEnabled.value = false
    assert.equal(p.run('activeGroup.value'), null)
    resolve({ data: { destination: { city: '长沙', state: 'ready', qrUrl: 'QR-private' } } })
    await old
    assert.equal(p.run('activeGroup.value'), null)
    assert.doesNotMatch(await p.html(), /QR-private/)
  }
})

test('城市变化不串码，离开页面后恢复会话也不会重启查询', async t => {
  const p = groupPage(t)
  await p.show()
  p.api.reply = () => ({ data: { destination: { city: '杭州', state: 'ready', qrUrl: 'QR-other' } } })
  await p.run("openGroup('destination')")
  assert.equal(p.run('activeGroup.value'), null)
  assert.deepEqual(p.alerts, ['城市信息已更新，请重新选择'])
  let release
  const h = groupPage(t, { ensureSession: () => new Promise(r => { release = r }) })
  const showing = h.trigger('onShow')
  await h.trigger('onHide')
  release()
  await showing
  assert.equal(h.requests.length, 0)
})
