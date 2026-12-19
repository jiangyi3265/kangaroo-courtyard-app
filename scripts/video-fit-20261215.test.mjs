import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import { fullDirection, landscapeTurn } from '../pages/stays/stays-media.js'

const require = createRequire(import.meta.url)
const vue = require('vue')
const { parse, compileScript, compileTemplate } = require('@vue/compiler-sfc')
const stay = 'pages/stays/stay-video-player.vue'
const job = 'pages/jobs/components/job-video-player.vue'
const volunteers = 'pages/jobs/components/volunteer-interviews.vue'
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const source = file => parse(read(file), { filename: file }).descriptor
const script = file => source(file).scriptSetup.content
  .replace(/\/\/ #ifdef H5[\s\S]*?\/\/ #endif/g, '')
  .replace(/^import .*$/gm, '')

function player(t, file, opts = {}) {
  const props = vue.reactive({ src: '/sample.mp4', inline: true, ...opts })
  const requests = [], events = [], timers = new Set(), disposals = [], rates = [], toasts = []
  const context = {
    requestFullScreen: opts => requests.push(opts.direction),
    playbackRate: rate => rates.push(rate),
    stop: () => requests.push('stop')
  }
  const sandbox = {
    ...vue, fullDirection, landscapeTurn, absUrl: v => v, defineProps: () => props, defineOptions() {},
    defineEmits: () => e => events.push(e), getCurrentInstance: () => ({ uid: 12, proxy: {} }),
    onBeforeUnmount: fn => disposals.push(fn), setTimeout: fn => { timers.add(fn); return fn },
    clearTimeout: fn => timers.delete(fn),
    uni: { getSystemInfoSync: () => ({}), createVideoContext: () => context, showToast: opts => toasts.push(opts.title) }
  }
  const scope = vue.effectScope()
  vm.createContext(sandbox)
  scope.run(() => vm.runInContext(script(file), sandbox))
  const run = command => vm.runInContext(command, sandbox)
  const dispose = () => { disposals.forEach(fn => fn()); scope.stop() }
  t.after(dispose)
  return { run, props, timers, requests, events, rates, toasts, dispose }
}

test('店家和过往义工采访用卡片播放，裁切放大按钮只留给独立视频层', () => {
  const detail = read('pages/stays/detail.vue')
  assert.match(detail, /playVideo\(introVideo, INTRO_TITLE\)/)
  assert.match(detail, /playVideo\(r\.video,/)
  assert.match(read('pages/jobs/detail.vue'), /<job-video-player v-if="playing\.url" inline/)
  assert.match(read('pages/jobs/components/parttime-detail.vue'), /<job-video-player v-if="m\.playing\?\.url" inline/)
  assert.match(read(volunteers), /<job-video-player inline preview :src="item.video"/)
  assert.match(read('pages/jobs/components/job-media-grid.vue'), /<job-video-player v-if="playing" :src="video"/)
  assert.match(source(job).template.content, /<cover-view v-if="started && !inline" class="svp__fit"/)
  assert.match(source(job).template.content, /:direction="direction == null \? 90 : direction"/)
  for (const file of [job, stay, volunteers]) {
    const d = source(file)
    compileScript(d, { id: 'video' })
    assert.deepEqual(compileTemplate({ source: d.template.content, filename: file, id: 'video' }).errors, [])
    if (file === volunteers) continue
    assert.match(d.template.content, /<video[^>]*:object-fit="filled \? 'cover' : 'contain'"[^>]*>[\s\S]*?<cover-view[^>]*@click\.stop="toggleFit">\{\{ filled \? '完整画面' : '最大化' \}\}/)
    assert.match(d.template.content, /show-fullscreen-btn/)
  }
})

for (const [title, file] of [['小院与房型', stay], ['住宿环境和宠物的独立视频层', job]]) {
  test(title + '横屏全屏、最大化和恢复不重新播放，退出一次即关闭', async t => {
    const p = player(t, file, { inline: false })
    p.run('onMeta({detail:{width:1920,height:1080}})')
    await vue.nextTick()
    p.run('onFull({detail:{fullScreen:true}})')
    assert.equal(p.run('filled.value'), false)
    p.run('toggleFit()')
    assert.equal(p.run('filled.value'), true)
    assert.equal(p.run('fullSrc.value'), '/sample.mp4')
    if (file === job) {
      p.run('changeRate()')
      assert.deepEqual(p.rates, [1.25])
    }
    p.run('toggleFit()')
    assert.equal(p.run('filled.value'), false)
    assert.deepEqual(p.requests, [90])
    p.run('onFull({detail:{fullScreen:false}}); onFull({detail:{fullScreen:false}})')
    assert.deepEqual(p.requests, [90, 'stop'])
    assert.deepEqual(p.events, ['close'])
  })
  test(title + '竖拍保持竖屏，切换素材还原完整画面，卸载后不再启动全屏', async t => {
    const p = player(t, file, { inline: false })
    p.run('onMeta({detail:{width:720,height:1280}})')
    await vue.nextTick()
    assert.deepEqual(p.requests, [0])
    p.run('toggleFit()')
    p.props.src = '/next.mp4'
    await vue.nextTick()
    assert.equal(p.run('filled.value'), false)
    p.run('onMeta({detail:{width:1920,height:1080}})')
    p.dispose()
    await vue.nextTick()
    assert.deepEqual(p.requests, [0])
    assert.equal(p.timers.size, 0)
  })
}

for (const [title, preview] of [['岗位详情门店采访', false], ['过往义工采访', true]]) {
  for (const [kind,width,height] of [['横拍',1280,720],['竖拍',720,1280],['方形',720,720]]) {
    test(title + kind + '默认行内播放，手动横屏不裁切，返回保留同一播放器和倍速', async t => {
      const p = player(t, job, { preview })
      assert.equal(p.run('started.value'), !preview)
      assert.equal(p.run('direction.value'), 90)
      p.run('onMeta({detail:{width:'+width+',height:'+height+'}}); onPlay(); onPlay()')
      await vue.nextTick()
      assert.deepEqual(p.requests, [])
      assert.equal(p.timers.size, 0)
      assert.equal(p.run('direction.value'), 90)
      p.run('onFull({detail:{fullScreen:true}}); changeRate()')
      assert.equal(p.run('filled.value'), false)
      p.run('onFull({detail:{fullScreen:false}}); onFull({detail:{fullScreen:false}}); onPlay()')
      await vue.nextTick()
      assert.deepEqual(p.requests, [])
      assert.deepEqual(p.events, [])
      assert.equal(p.run('started.value && !filled.value'), true)
      assert.equal(p.run('direction.value'), 90)
      assert.equal(p.run('fullSrc.value'), '/sample.mp4')
      assert.equal(p.run('rate.value'), 1.25)
      assert.deepEqual(p.rates, [1.25])
    })
  }
}

test('采访没有宽高、宽高迟到或更换竖屏视频，都不会定时强制全屏', async t => {
  const p = player(t, job)
  p.run('onPlay(); onMeta({detail:{}})')
  for (const fire of [...p.timers]) fire()
  await vue.nextTick()
  assert.equal(p.timers.size, 0)
  assert.deepEqual(p.requests, [])
  p.run('changeRate()')
  p.props.src = '/vertical.mp4'
  await vue.nextTick()
  p.run('onPlay(); onMeta({detail:{width:720,height:1280}})')
  await vue.nextTick()
  assert.equal(p.run('direction.value'), 90)
  assert.equal(p.run('filled.value'), false)
  assert.equal(p.run('rate.value'), 1)
  assert.equal(p.timers.size, 0)
  assert.deepEqual(p.requests, [])
})

test('岗位详情采访加载失败时只提示一次并恢复封面，点击可再试', async t => {
  const p = player(t, job)
  p.run('onError(); onError()')
  assert.deepEqual(p.requests, ['stop'])
  assert.deepEqual(p.events, ['close'])
  assert.equal(p.toasts.length, 1)
  const retry = player(t, job)
  retry.run('onMeta({detail:{width:1280,height:720}}); onPlay()')
  await vue.nextTick()
  assert.equal(retry.run('started.value'), true)
  assert.deepEqual(retry.requests, [])
})

test('没有有效地址时不显示义工采访，也不发起全屏请求', async t => {
  const p = player(t, job, { src: '' })
  p.run('onMeta({detail:{width:1280,height:720}})')
  await vue.nextTick()
  assert.deepEqual(p.requests, [])
  assert.equal(p.timers.size, 0)
  const count = vm.runInNewContext(script(volunteers) + '\n;videos.value.length', {
    computed: vue.computed, defineProps: () => ({ items: [null, {}, {video:'   '}] })
  })
  assert.equal(count, 0)
})
