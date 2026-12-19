import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

// 员工渠道码（客户问题 #269 / #273）：链接 ?ec=码 或扫员工小程序码（scene=ec%3D码）进来时记在本机，登录后交给服务端一次
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false } })
const invite = await server.ssrLoadModule('/common/invite.js')
const request = await server.ssrLoadModule('/common/request.js')
await server.close()

const EC = 'kangaroo:staff-ec'
function runtime() {
  const storage = new Map()
  const requests = []
  globalThis.uni = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
    request: options => requests.push(options)
  }
  request.setToken(null)
  return { storage, requests }
}
const flush = () => new Promise(resolve => setImmediate(resolve))
const channelRequests = requests => requests.filter(r => /\/app\/me\/staff-channel$/.test(r.url))

test('a channel code is remembered from ?ec= (link) or from the mini-program code scene (scan); other scenes are ignored', async () => {
  const { storage } = runtime()
  await invite.noteInviter({ query: { scene: 'a_3f' } })
  assert.equal(storage.get(EC), undefined, '活动码的 scene 不当渠道码')
  await invite.noteInviter({ query: { ec: 'AB0O1Q' } })
  assert.equal(storage.get(EC), undefined, '0 / O / 1 不在字符表里')
  await invite.noteInviter({ query: { ec: ' k7m2pq ' } })
  assert.equal(storage.get(EC).code, 'K7M2PQ')
  assert.equal(storage.get(EC).via, 'link')
  await invite.noteInviter({ query: { scene: encodeURIComponent('ec=MN4PQR') } })
  assert.equal(storage.get(EC).code, 'MN4PQR')
  assert.equal(storage.get(EC).via, 'scan')
  assert.equal(storage.get(EC).done, false)
})

test('a guest sends nothing; after login one request carries code and via; an explicit answer is not asked again', async () => {
  const { storage, requests } = runtime()
  await invite.noteInviter({ query: { scene: 'ec%3DMN4PQR' } })
  assert.equal(requests.length, 0, '没登录不发')
  request.setToken('token-1')
  invite.bindPendingInviter()
  invite.bindPendingInviter()
  await flush()
  const sent = channelRequests(requests)
  assert.equal(sent.length, 1, '同时触发只发一次')
  assert.equal(sent[0].method, 'POST')
  assert.deepEqual(sent[0].data, { code: 'MN4PQR', via: 'scan' })
  sent[0].success({ data: { code: 200, data: { bound: false, reason: 'not_new' } } })
  await flush()
  assert.equal(storage.get(EC).done, true)
  await invite.noteInviter({ query: { scene: 'ec%3DMN4PQR' } }, () => null)
  invite.bindPendingInviter()
  await flush()
  assert.equal(channelRequests(requests).length, 1, '切回前台还带着同一个码：不再问')
})

test('network failures and server errors keep the code for later; a 4xx refusal is final', async () => {
  const { storage, requests } = runtime()
  request.setToken('token-2')
  await invite.noteInviter({ query: { ec: 'K7M2PQ' } }, () => null)
  await flush()
  channelRequests(requests)[0].fail({ errMsg: 'request:fail timeout' })
  await flush()
  assert.equal(storage.get(EC).done, false, '没网留着')
  invite.bindPendingInviter()
  await flush()
  channelRequests(requests)[1].success({ statusCode: 200, data: { code: 500, msg: '服务器出错' } })
  await flush()
  assert.equal(storage.get(EC).done, false, '服务器出错留着')
  invite.bindPendingInviter()
  await flush()
  channelRequests(requests)[2].success({ statusCode: 200, data: { code: 400, msg: '账号不可用' } })
  await flush()
  assert.equal(storage.get(EC).done, true, '业务拒绝算答复过')
})

test('a friend invite and a staff channel code in the same link are both handed over', async () => {
  const { requests } = runtime()
  request.setToken('token-3')
  const done = invite.noteInviter({ query: { inviter: 'ABCDEF', ec: 'K7M2PQ' } }, () => null)
  await flush()
  const inviterReq = requests.filter(r => /\/app\/me\/inviter$/.test(r.url))
  assert.equal(inviterReq.length, 1)
  assert.equal(channelRequests(requests).length, 1)
  inviterReq[0].success({ data: { code: 200, data: { bound: true } } })
  channelRequests(requests)[0].success({ data: { code: 200, data: { bound: true, reason: 'ok' } } })
  assert.equal(await done, true)
})

test('the rating page is registered in the profile subpackage and the version is bumped', () => {
  const pages = JSON.parse(readFileSync(new URL('../pages.json', import.meta.url), 'utf8'))
  const profile = pages.subPackages.find(p => p.root === 'pages/profile')
  assert.ok(profile.pages.some(p => p.path === 'support-rate'))
  const page = readFileSync(new URL('../pages/profile/support-rate.vue', import.meta.url), 'utf8')
  assert.match(page, /\/app\/support\/rating\//)
  assert.match(page, /至少选一个标签/)
  const config = readFileSync(new URL('../common/config.js', import.meta.url), 'utf8')
  const version = /^export const APP_VERSION = '(\d{4}\.\d{2}\.\d{2})\.(\d+)'/m.exec(config)
  assert.ok(version, '日期版本号和当日流水号必须完整')
  assert.ok(version[1] >= '2026.11.28' && Number(version[2]) >= 1, '不能回退到客服评价功能上线前')
})
