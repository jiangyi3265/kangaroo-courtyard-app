import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { feedbackRequest } from '../pages/notice/feedback-model.js'

const require = createRequire(import.meta.url)
const { ref, computed } = require('vue')
const { parse, babelParse, compileScript, compileTemplate } = require('@vue/compiler-sfc')
const filename = 'feedback.vue'
const source = readFileSync(new URL('../pages/notice/feedback.vue', import.meta.url), 'utf8')
const { descriptor, errors } = parse(source, { filename })
const script = descriptor.scriptSetup.content
const body = babelParse(script, {sourceType:'module'}).program.body
  .filter(node => node.type !== 'ImportDeclaration').map(node => script.slice(node.start, node.end)).join('\n')

function page({ post, uploadTo, uni = {}, timers = { setTimeout, clearTimeout } } = {}) {
  const hooks = {}
  const ctx = vm.createContext({ ref, computed, feedbackRequest, post, uploadTo, uni, ...timers,
    onShow: f => { hooks.show = f }, onHide: f => { hooks.hide = f }, onUnload: f => { hooks.unload = f }
  })
  vm.runInContext(body, ctx)
  return { ...hooks, ...vm.runInContext('({ problem, suggestion, question, canSend, files, send, sent, error, busy, pick, preview, remove })', ctx) }
}

test('意见反馈文案、两个输入框和底部说明，模板可编译', () => {
  assert.deepEqual(errors, [])
  const template = descriptor.template.content
  const { bindings } = compileScript(descriptor, { id:'feedback' })
  const result = compileTemplate({ id:'feedback', filename, source:template, compilerOptions:{ bindingMetadata:bindings } })
  assert.deepEqual(result.errors, [])
  assert.equal(template.match(/<textarea /g).length, 2)
  assert.match(template, /帮袋鼠挑挑刺/)
  assert.match(template, /不用客气也不用留面子。点不动、看不懂、界面觉得丑或者希望加点什么好玩的，全写在这里，每一条袋鼠都会自己看、自己改/)
  assert.match(template, /比如：哪个页面丑，哪句话看着怪，哪个功能不好用或者你觉得这里该加个什么功能？随便写，越具体我越好改～/)
  assert.match(template, /您觉得优化到啥样会喜欢？（选填）/)
  assert.doesNotMatch(template, /哪里可以做得更好|请遮住|无需登录/)
})

test('问题必填，建议选填，纯问题保留 1000 字额度且免登录', async () => {
  const calls = []
  const app = page({ post:async (...args) => calls.push(args) })
  app.problem.value = ' \n '
  app.suggestion.value = '加一个搜索入口'
  assert.equal(app.canSend.value, false)
  await app.send()
  assert.equal(calls.length, 0)
  app.problem.value = '问'.repeat(1000)
  assert.equal(app.canSend.value, false)
  await app.send()
  assert.equal(calls.length, 0)
  app.suggestion.value = '  '
  assert.equal(app.canSend.value, true)
  await app.send()
  assert.equal(calls[0][0], '/app/care/question')
  assert.equal(calls[0][1].question, '问'.repeat(1000))
  assert.deepEqual(Object.keys(calls[0][1]).sort(), ['id','question'])
  assert.equal(calls[0][2].auth, false)
  assert.equal(calls[0][2].retry, false)
  assert.equal(app.sent.value, true)
  assert.equal(app.problem.value + app.suggestion.value, '')
})

test('两栏合并后按实际总字数限制，忙碌和成功时防止重复提交', async () => {
  const calls = []
  const app = page({ post:async (url, data) => calls.push(data) })
  app.problem.value = '搜索有点慢 '
  app.suggestion.value = ' 建议'
  app.suggestion.value += '。'.repeat(1001 - app.question.value.length)
  assert.equal(app.canSend.value, false)
  app.suggestion.value = app.suggestion.value.slice(0,-1)
  assert.equal(app.canSend.value, true)
  await Promise.all([app.send(), app.send()])
  await app.send()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].question.length, 1000)
  assert.match(calls[0].question, /^搜索有点慢\n\n改进建议：建议/)
})

test('附件和两栏文字在网络失败后保留，重试沿用编号和上传结果', async () => {
  const posts = [], uploads = []
  const app = page({
    uploadTo:async (url, path, params) => {
      uploads.push([url,path,params.id])
      return { data:{ key:'media-' + uploads.length } }
    },
    post:async (url, data) => { posts.push({ ...data }); if (posts.length===1) throw new Error('timeout') }
  })
  app.problem.value = ' 找不到入口 '
  app.suggestion.value = ' 放在首页 '
  app.files.value = [{ path:'a.png', video:false }, { path:'b.mp4', video:true }]
  await app.send()
  assert.equal(app.sent.value, false)
  assert.match(app.error.value, /内容已保留/)
  assert.equal(app.problem.value, ' 找不到入口 ')
  assert.equal(app.suggestion.value, ' 放在首页 ')
  assert.equal(app.files.value.length, 2)
  await app.send()
  assert.equal(app.sent.value, true)
  assert.equal(uploads.length, 2)
  assert.equal(uploads[0][0], '/app/care/question/media')
  assert.equal(uploads[0][2], posts[0].id)
  assert.equal(posts[0].media, 'media-1,media-2')
  assert.deepEqual(posts[1], posts[0])
  assert.equal(posts[0].question, '找不到入口\n\n改进建议：放在首页')
})

test('提交失败后修改建议，重新生成反馈编号', async () => {
  const calls = []
  const app = page({ post:async (url, data) => { calls.push(data); if(calls.length === 1) throw new Error('offline') } })
  app.problem.value = '按钮太小'
  await app.send()
  app.suggestion.value = '再宽一点'
  await app.send()
  assert.notEqual(calls[0].id, calls[1].id)
  assert.equal(calls[1].question, '按钮太小\n\n改进建议：再宽一点')
})

// 使用真实页面和通用上传函数，只模拟微信、计时器与提交反馈服务。
const uploadSource = readFileSync(new URL('../common/upload.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export /gm, '')
const tick = () => new Promise(resolve => setImmediate(resolve))
const ok = key => options => options.success({ statusCode: 200, data: JSON.stringify({ code: 200, data: { key } }) })
const http = statusCode => options => options.success({ statusCode, data: '<html>upstream error</html>' })
const api = code => options => options.success({ statusCode: 200, data: JSON.stringify({ code, msg: 'internal/path' }) })
const fail = errMsg => options => options.fail({ errMsg: 'uploadFile:fail ' + errMsg })
function sending(steps, { files = ['a.jpg'], bodyFailure } = {}) {
  const calls = [], posts = [], waits = new Set()
  let reads = 0
  const uni = {
    uploadFile(opts) {
      calls.push(opts)
      const step = steps.shift()
      if (!step) throw Error('unexpected upload')
      step(opts)
    }
  }
  const uploadTo = vm.runInNewContext(uploadSource + '\nuploadTo', {
    API_BASE: 'https://example.invalid', uni, getToken() { reads++; return 'login-mock' }
  })
  const app = page({
    uni, uploadTo,
    post: async (url, data, opts) => { posts.push({ url, data: { ...data }, opts }); if (bodyFailure) throw bodyFailure },
    timers: {
      setTimeout(fn, ms) { assert.equal(ms, 800); waits.add(fn); return fn },
      clearTimeout(fn) { waits.delete(fn) }
    }
  })
  app.problem.value = ' 有问题 '
  app.suggestion.value = ' 修改建议 '
  app.files.value = files.map(path => ({ path, video: path.endsWith('.mp4') }))
  const runTimer = () => {
    assert.equal(waits.size, 1)
    const [fn] = waits
    waits.clear()
    fn()
  }
  return { app, calls, posts, waits, runTimer, reads: () => reads }
}

test('超时或临时服务异常只重试受影响的附件一次，上传和正文都不携带登录信息', async () => {
  for (const transient of [fail('timeout'), fail('network disconnected'), http(408), http(502), http(503), http(504), api(503)]) {
    const h = sending([ok('first'), transient, ok('second'), ok('third')], { files: ['a.jpg', 'b.mp4', 'c.png'] })
    const done = h.app.send()
    await tick()
    await h.app.send()
    assert.equal(h.calls.length, 2)
    h.runTimer()
    await done
    assert.equal(h.app.sent.value, true)
    assert.equal(h.reads(), 0)
    assert.equal(h.posts.length, 1)
    assert.equal(h.posts[0].data.media, 'first,second,third')
    assert.equal(h.posts[0].opts.auth, false)
    assert.equal(h.posts[0].opts.retry, false)
    assert.deepEqual(h.calls.map(c => c.filePath), ['a.jpg','b.mp4','b.mp4','c.png'])
    for (const call of h.calls) {
      assert.equal(call.url, 'https://example.invalid/app/care/question/media')
      assert.equal(call.name, 'file')
      assert.equal(call.formData.id, h.posts[0].data.id)
      assert.equal(call.header['X-App-Token'], undefined)
      assert.equal(call.header['X-App-Upload-Version'], '2')
    }
  }
})

test('自动重试失败后再次点击，跳过成功附件，沿用原文字和提交编号', async () => {
  for (const [failure, message] of [[fail('timeout'), /网络/], [http(503), /附件服务/]]) {
    const h = sending([ok('first'), failure, failure, ok('second')], { files: ['a.jpg', 'b.mp4'] })
    const first = h.app.send()
    await tick()
    h.runTimer()
    await first
    assert.equal(h.waits.size, 0)
    assert.equal(h.calls.length, 3)
    assert.equal(h.posts.length, 0)
    assert.match(h.app.error.value, message)
    assert.equal(h.app.problem.value, ' 有问题 ')
    assert.equal(h.app.suggestion.value, ' 修改建议 ')
    assert.equal(h.app.canSend.value, true)
    await h.app.send()
    assert.equal(h.posts.length, 1)
    assert.equal(h.posts[0].data.media, 'first,second')
    assert.equal(h.posts[0].data.question, '有问题\n\n改进建议：修改建议')
    assert.deepEqual(h.calls.map(c => c.filePath), ['a.jpg','b.mp4','b.mp4','b.mp4'])
    assert.equal(new Set(h.calls.map(c => c.formData.id)).size, 1)
  }
})

test('附件永久错误给出对应处理提示，不自动重试，不泄漏路径，移除损坏项后复用其他附件', async () => {
  for (const [failure, hint] of [
    [fail('no such file internal/path'), /第2个附件已失效.*移除/], [fail('abort'), /取消/],
    [fail('url not in domain list'), /联系平台客服/], [http(413), /第2个附件过大/],
    [api(422), /第2个附件无效.*JPG/], [api(429), /频繁/], [http(429), /频繁/],
    [api(500), /附件服务/], [api(401), /联系平台客服/], [http(403), /联系平台客服/],
    [api(200), /第2个附件未能上传/], [http(200), /第2个附件未能上传/]
  ]) {
    const h = sending([ok('first'), failure], { files: ['a.jpg','b.mp4'] })
    await h.app.send()
    assert.equal(h.calls.length, 2)
    assert.equal(h.waits.size, 0)
    assert.equal(h.posts.length, 0)
    assert.match(h.app.error.value, hint)
    assert.doesNotMatch(h.app.error.value, /internal\/path/)
    h.app.remove(1)
    await h.app.send()
    assert.equal(h.calls.length, 2)
    assert.equal(h.posts[0].data.media, 'first')
    assert.equal(h.posts[0].data.id, h.calls[0].formData.id)
  }
})

test('提交正文超时不自动重试，手动更换附件后不沿用已发出的编号', async () => {
  const h = sending([ok('first'),ok('second'),ok('new')], {
    files: ['a.jpg','b.mp4'], bodyFailure: { code: 503 }
  })
  await h.app.send()
  assert.equal(h.posts.length, 1)
  assert.equal(h.waits.size, 0)
  assert.match(h.app.error.value, /暂时没能确认提交/)
  h.app.remove(1)
  await h.app.send()
  assert.equal(h.posts.length, 2)
  assert.notEqual(h.posts[0].data.id, h.posts[1].data.id)
  assert.equal(h.posts[1].data.media, 'new')
})

test('等候重试时退出或切后台会停止，回到原页也不会自动提交', async () => {
  for (const leave of ['unload', 'hide']) {
    const h = sending([http(503), ok('second')])
    const pending = h.app.send()
    await tick()
    assert.equal(h.waits.size, 1)
    h.app[leave]()
    if (leave === 'hide') h.app.show()
    await pending
    assert.equal(h.waits.size, 0)
    assert.equal(h.calls.length, 1)
    assert.equal(h.posts.length, 0)
    if (leave === 'hide') {
      assert.match(h.app.error.value, /暂停/)
      await h.app.send()
      assert.equal(h.posts.length, 1)
    }
  }
})

test('离页后附件成功或失败均不会继续上传、重试或提交，旧请求不覆盖新提交', async () => {
  for (const reply of [ok('late'), fail('timeout')]) {
    for (const leave of ['unload', 'hide']) {
      let deferred
      const h = sending([o => { deferred = o }, ok('fresh'), ok('next')], { files: ['a.jpg','b.mp4'] })
      const first = h.app.send()
      h.app[leave]()
      if (leave === 'hide') {
        h.app.show()
        await h.app.send()
        assert.equal(h.posts[0].data.media, 'fresh,next')
      }
      reply(deferred)
      await first
      assert.equal(h.waits.size, 0)
      assert.equal(h.calls.length, leave === 'hide' ? 3 : 1)
      assert.equal(h.posts.length, leave === 'hide' ? 1 : 0)
    }
  }
})

test('选图同批出现不可读文件时保留有效项和提示，视频仍限制 60 秒，最多三份', () => {
  let type = 0
  let duration = 61
  const max = 20 * 1024 * 1024
  const app = page({ uni: {
    showActionSheet: ({success}) => success({tapIndex:type}),
    chooseImage: ({success,complete}) => {
      success({ tempFilePaths:['bad.jpg','ok.jpg','ok.jpg','next.jpg'], tempFiles:[0,max,max,max].map(size=>({size})) })
      complete()
    },
    chooseVideo: ({success,complete}) => { success({tempFilePath:'video.mp4',duration,size:max}); complete() }
  } })
  app.pick()
  assert.equal(app.files.value.length, 2)
  assert.match(app.error.value, /无法读取/)
  type = 1
  app.pick()
  assert.match(app.error.value, /60 秒/)
  assert.equal(app.files.value.length, 2)
  duration = 60
  app.pick()
  assert.equal(app.files.value.length, 3)
  assert.equal(app.error.value, '')
})

test('已发送的正文在切后台后收到成功回执，返回页面不会重复发送', async () => {
  let done, posts = 0
  const app = page({ post: () => { posts++; return new Promise(r => { done = r }) } })
  app.problem.value = '反馈'
  const pending = app.send()
  app.hide()
  app.show()
  await app.send()
  done()
  await pending
  assert.equal(posts, 1)
  assert.equal(app.sent.value, true)
})
