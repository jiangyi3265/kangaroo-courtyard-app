import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { ref, computed } from 'vue'
import { parse } from '@vue/compiler-sfc'
import { tripCopyText } from '../pages/jobs/trip-share.js'

const component = parse(fs.readFileSync(new URL('../pages/jobs/components/safety-share.vue', import.meta.url), 'utf8')).descriptor
const code = component.scriptSetup.content.replace(/^import .*$/gm, '')
function setup(href, overrides = {}) {
  let choice = 1, unmount
  const calls = [], routes = [], notices = [], menus = [], shares = [], copied = []
  const data = { online: false, ended: false, safety: { kind: 'manager', name: '测试主理人', appId: 300, contactPhone: '059188881234' }, trip: { name: '旅客', jobId: 55, arrival: '2026-11-20', place: '测试小院' } }
  const deps = {
    ref, computed, watch: () => {}, onUnmounted: fn => { unmount = fn }, defineOptions: () => {},
    defineProps: () => ({ appId: 300, status: 'review_passed', compact: true }), defineEmits: () => (...v) => shares.push(v),
    get: async () => ({ data }), absUrl: x => x, go: x => routes.push(x), toast: x => notices.push(x),
    location: href ? { href } : undefined, copy: text => copied.push(text), prompt: () => {}, sheet: async options => { menus.push(options); return typeof choice === 'function' ? choice() : choice },
    experience: { account: { id: 7 } }, R: { chat: '/pages/community/chat' }, durationLabel: () => '',
    FALLBACK_NAME: '朋友', cleanName: x => x, monthDay: x => x, tripCopyText, tripImageUrl: x => x, tripTitle: () => '',
    uni: { makePhoneCall: options => calls.push(options) }, ...overrides
  }
  const api = new Function(...Object.keys(deps), code + '\nreturn {load,contactPerson,contactParty,contactAction,isService,shareTrip,copyTrip,hasArrivalMouse,openChat,opening,openSupport,state};')(...Object.values(deps))
  return { ...api, data, calls, routes, notices, menus, copied, choose: x => { choice = x }, unmount: () => unmount() }
}

function arrival(overrides = {}) {
  const c = setup(undefined, {
    defineProps: () => ({ appId: 300, arrivalHelp: true, status: 'contract_signed' }),
    ...overrides
  })
  Object.assign(c.data.safety, { designated: true, contactRef: 'current' })
  return c
}

test('到店求助仅打开本次报名指定城市鼠的会话，不弹菜单，不拨门店电话，重复点击只打开一次', async () => {
  const posts = []
  const c = arrival({post: async (url, body) => { posts.push([url,body]); return {data:{convId:86}} }})
  await c.load()
  assert.equal(c.hasArrivalMouse.value, true)
  await Promise.all([c.openChat(),c.openChat()])
  assert.deepEqual(posts, [['/app/chat/open',{type:'volunteer_lead',appId:300,expectedContactRef:'current'}]])
  assert.deepEqual(c.routes, ['/pages/community/chat?convId=86'])
  assert.deepEqual([c.menus,c.calls], [[],[]])
  assert.equal(c.opening.value,false)
})

test('到店求助未指定城市鼠时直接提供平台客服，不能把小院主理人、门店或大区经理当作城市鼠', async () => {
  const help = component.template.content.split('v-else-if="state')[0]
  assert.match(help, /v-else-if="hasArrivalMouse"[^>]*@click="openChat"/)
  assert.match(help, /open-type="contact"[^>]*:session-from="contactFrom"[\s\S]*联系平台客服/)
  assert.match(help, /@click="openSupport"/)
  for (const person of [{kind:'keeper'}, {kind:'store',roleLabel:'大区经理'}, {kind:'service'}, {designated:false}, {appId:301}, {contactRef:''}]) {
    const c = arrival()
    Object.assign(c.data.safety,person)
    await c.load()
    assert.equal(c.hasArrivalMouse.value,false)
    await c.openChat()
    c.openSupport()
    assert.deepEqual(c.routes,['/pages/notice/support'])
    assert.deepEqual(c.calls,[])
  }
})

test('到店求助换人后重新确认，撤销或异常则提供客服，切换报名或离开页面忽略旧请求',async () => {
  for (const action of ['reassigned','removed','offline','leave','switch','missing']) {
    let c = arrival({post: async () => {
      if (action === 'leave') c.unmount()
      if (action === 'switch') await c.load()
      if (action === 'reassigned') c.data.safety.contactRef = 'new'
      if (action === 'removed') c.data.safety = {kind:'service'}
      if (action === 'offline') throw {code:500}
      if (action === 'missing') return {data:{}}
      if (['removed','reassigned'].includes(action)) throw {code:409}
      return {data:{convId:42}}
    }})
    await c.load()
    await c.openChat()
    assert.deepEqual(c.routes,[],action)
    if (action === 'reassigned') {
      assert.equal(c.hasArrivalMouse.value,true)
      assert.match(c.notices[0],/重新|确认/)
    } else if (['removed','offline','missing'].includes(action)) assert.equal(c.hasArrivalMouse.value,false,action)
    else assert.deepEqual(c.notices,[])
  }
})

test('已结束的报名和联系资料加载失败均可联系平台客服，重试恢复正常联系人',async () => {
  let fails = true
  const c = arrival({get:async () => {
    if (fails) throw {code:500}
    return {data:c.data}
  }})
  await c.load()
  assert.equal(c.hasArrivalMouse.value,false)
  assert.equal(c.state.value,'failed')
  fails=false
  c.data.ended=true
  await c.load()
  assert.equal(c.hasArrivalMouse.value,false)
  c.data.ended=false
  await c.load()
  assert.equal(c.hasArrivalMouse.value,true)
})

test('未指定报名联系人时只提示平台客服，分享不带门店电话', async () => {
  const c = setup(); await c.load(); await c.contactPerson()
  assert.equal(c.isService.value, true)
  assert.equal(c.contactParty.value, '平台客服')
  assert.deepEqual(c.routes, [])
  assert.deepEqual(c.calls, [])
  assert.deepEqual(c.menus, [])
  assert.equal(c.shareTrip.value.contactPhone, undefined)
  c.openSupport()
  assert.deepEqual(c.routes, ['/pages/notice/support'])
})

test('H5 复制给亲友：保留部署子路径，清除当前页面查询和原报名参数', async () => {
  const c = setup('https://example.test/travel/h5/index.html?source=test&private=sample#/pages/jobs/apply?appId=300')
  await c.load()
  assert.match(component.template.content, /label="复制行程发给亲友" @click="copyTrip"/)
  c.copyTrip()
  assert.deepEqual(c.copied, [
    '旅客 11月20日 到 测试小院 工作。行程：https://example.test/travel/h5/index.html#/pages/jobs/itinerary?jobId=55&date=2026-11-20&days=&name=' + encodeURIComponent('旅客')
  ])
})

test('点击城市鼠直接进本报名专属对话，不出现拨号菜单', async () => {
  const c = setup()
  c.data.safety.designated = true
  await c.load()
  c.choose(0)
  await c.contactPerson()
  assert.deepEqual(c.menus, [])
  assert.deepEqual(c.calls, [])
  assert.deepEqual(c.routes, ['/pages/community/chat?appId=300&contact=lead'])
})

test('接待人变化后只提示当前报名实际读取到的新联系人，失败或切走时不误报', async () => {
  for (const outcome of ['new', 'service', 'failed', 'unmounted', 'ended', 'changed']) {
    let reads = 0, opened
    const c = setup(undefined, {
      post: async (url, data) => { opened = [url, data]; throw { code: 409 } },
      get: async () => {
        if (++reads === 1) return { data: c.data }
        if (outcome === 'failed') throw { code: 500 }
        if (outcome === 'unmounted') c.unmount()
        if (outcome === 'changed' && reads === 2) await c.load()
        return { data: { ...c.data, ended: outcome === 'ended', safety: { appId:300, designated:true, kind: outcome, name: '新联系人' } } }
      }
    })
    Object.assign(c.data.safety, { designated: true, contactRef: 'before' })
    await c.load()
    c.choose(0)
    await c.contactPerson()
    assert.deepEqual(opened, ['/app/chat/open', { type: 'volunteer_lead', appId: 300, expectedContactRef: 'before' }])
    assert.equal(reads, outcome === 'changed' ? 3 : 2)
    assert.deepEqual(c.routes, [])
    assert.deepEqual(c.notices, outcome === 'new' ? ['报名联系人有变，请重新确认']
      : outcome === 'service' ? ['报名联系人有变，请联系平台客服'] : [], outcome)
  }
})

test('即便接口返回有效门店电话也不拨号，报名不一致时不进入聊天', async () => {
  assert.doesNotMatch(code,/makePhoneCall|contactPhone|电话联系|在线联系商家/)
  const c=setup()
  Object.assign(c.data.safety,{designated:true,appId:301})
  await c.load();await c.contactPerson()
  assert.equal(c.isService.value,true)
  assert.deepEqual(c.routes,[])
  assert.deepEqual(c.calls,[])
})

test('开始在线联系后报名变化或组件退出，取消旧会话跳转', async () => {
  for (const invalidate of [c => c.load(), c => c.unmount()]) {
    let resolve
    const c = setup(undefined,{post:()=>new Promise(r=>{resolve=r})})
    Object.assign(c.data.safety,{designated:true,contactRef:'v1'})
    await c.load()
    const pending=c.contactPerson();await invalidate(c);resolve({data:{convId:47}});await pending
    assert.deepEqual(c.routes, [])
  }
})

test('结束、线上任务、客服回退都不能调用主理人电话', async () => {
  for (const change of [d => { d.ended = true }, d => { d.online = true }, d => { d.safety.kind = 'service' }]) {
    const c = setup(); change(c.data); await c.load(); await c.contactPerson(); assert.equal(c.calls.length, 0)
  }
})

test('城市鼠、大区经理和无人接手时的联系入口', async () => {
  for (const [role, party, cta] of [['城市鼠', '当地城市鼠', '联系城市鼠'], ['大区经理', '大区经理', '联系大区经理'], ['城市负责人', '大区经理', '联系大区经理']]) {
    const c = setup()
    Object.assign(c.data.safety, { designated: true, roleLabel: role })
    await c.load()
    assert.equal(c.contactParty.value, party)
    assert.equal(c.contactAction.value, cta)
    c.choose(-1)
    await c.contactPerson()
    assert.deepEqual(c.menus, [])
    assert.deepEqual(c.routes, ['/pages/community/chat?appId=300&contact=lead'])
  }
  const c = setup()
  c.data.safety = { kind: 'service', roleLabel: '人工客服' }
  await c.load()
  assert.equal(c.isService.value, true)
  assert.match(component.template.content, /有问题找平台客服/)
  assert.match(component.template.content, /v-if="isService" class="ss-act" open-type="contact"/)
})
