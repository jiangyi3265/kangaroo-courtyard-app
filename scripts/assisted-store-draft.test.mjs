import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { parse, compileScript, compileTemplate, babelParse } from '@vue/compiler-sfc'
import { reactive, ref, watch, effectScope } from 'vue'
import { openVolunteerDraft } from '../pages/staff/job-publish-draft.js'

const filename = 'pages/staff/assisted-store.vue'
const { descriptor } = parse(fs.readFileSync(new URL('../' + filename, import.meta.url), 'utf8'), { filename })
const src = descriptor.scriptSetup.content
const script = babelParse(src, { sourceType: 'module' }).program.body
  .filter(n => n.type !== 'ImportDeclaration').map(n => src.slice(n.start, n.end)).join('\n')
const plain = obj => JSON.parse(JSON.stringify(obj))

function mount(t, { seed, storeId = 149, profile = {}, lookup } = {}) {
  const props = reactive({ storeId, draftSeed: seed })
  const events = [], requests = [], notices = []
  const sandbox = vm.createContext({
    watch, ref, defineProps: () => props, defineExpose: api => Object.assign(sandbox, { api }),
    defineEmits: () => (name, value) => {
      assert.equal(name, 'draft-change')
      events.push(value)
    },
    uni: { showToast: value => notices.push(value.title) },
    post: async (url, body) => {
      requests.push([url, body.memberCode])
      if (lookup) return lookup(body.memberCode)
      return { data: { account: { userId: Number(body.memberCode), nickname: '测试商家' }, profile } }
    }
  })
  const run = code => vm.runInContext(code, sandbox)
  const scope = effectScope()
  scope.run(() => run(script))
  t.after(() => scope.stop())
  return {
    props, events, requests, notices, run,
    input: value => run('changeCode')({detail:{value}}),
    confirm: () => run('bind()'), payload: () => plain(sandbox.api.payload()),
    latest: () => plain(events.at(-1))
  }
}

test('代发子表单声明草稿输入和变动通知，会员编号仍须手动确认', () => {
  const compiled = compileScript(descriptor, { id: 'assisted' })
  const template = compileTemplate({ filename, id: 'assisted', source: descriptor.template.content })
  assert.deepEqual(template.errors, [])
  assert.match(compiled.content, /draftSeed/)
  assert.match(compiled.content, /draft-change/)
  assert.match(descriptor.template.content, /@click="bind"/)
})

test('编号和已改交通、设施可立即取出，其他原始资料、隐私和核对状态不进入草稿', async t => {
  const h = mount(t,{ profile: { travelRail: '旧路线', facilities: ['wifi'], travelAirport: '旧机场', managerName: '原店长' } })
  h.input('9007199254740993123')
  assert.equal(h.latest().memberCode,'9007199254740993123')
  h.input('1262')
  assert.deepEqual(h.latest(), { storeId:'149', memberCode:'1262', changes:{} })
  await h.confirm()
  h.run(`Object.assign(draft.value,{travelRail:'公交车直达',travelCost:'约 20 元',managerName:'店长甲',
    managerAvatar:'头像',licenseImage:'执照',interviewVideo:'视频',interviewNote:'采访',dailyImages:['门店照']})`)
  h.run("toggleFacility('gym')")
  const logged = h.events.at(-1)
  assert.deepEqual(Object.keys(logged.changes).sort(), ['facilities','travelCost','travelRail'])
  assert.doesNotMatch(JSON.stringify(h.events), /旧路线|旧机场|店长甲|原店长|头像|执照|视频|采访|门店照|测试商家|verifiedCode|account/)
  h.run("toggleFacility('gym'); draft.value.travelRail='旧路线'; draft.value.travelCost='联系电话 111 2222 3333'")
  assert.deepEqual(plain(logged.changes.facilities.value), ['wifi','gym'])
  assert.deepEqual(h.latest().changes,{})
  h.input('')
  assert.equal(h.latest(),null)
  assert.throws(h.payload,/绑定/)
})

test('恢复后重新核对才应用草稿，仅恢复来源没有变化的字段，跳过不允许的修改', async t => {
  const first = mount(t,{ profile:{ travelRail:'车站', travelAirport:'机场' } })
  first.input('1262')
  await first.confirm()
  first.run("draft.value.travelRail='坐公交'; draft.value.travelAirport='坐地铁'; toggleFacility('ac')")
  const seed = first.latest()
  seed.changes.licenseImage = { ...seed.changes.facilities, value:'伪造的执照' }
  seed.changes.travelCost = { ...seed.changes.travelRail, value:'1'.repeat(50) }
  const other = mount(t,{ seed,storeId:150 })
  assert.equal(other.run('code.value'),'')
  const next = mount(t,{ seed,profile:{travelRail:'车站', travelAirport:'改为专线',licenseImage:'原执照'} })
  assert.equal(next.run('code.value'),'1262')
  assert.equal(next.requests.length,0)
  assert.equal(next.events.length,0)
  assert.equal(next.run('account.value'),null)
  assert.throws(next.payload,/绑定/)
  await next.confirm()
  assert.deepEqual(next.requests,[['/app/staff/jobs/assisted-store?storeId=149','1262']])
  assert.equal(next.run('draft.value.travelAirport'),'改为专线')
  assert.equal(next.run('draft.value.licenseImage'),'原执照')
  assert.match(next.run('draftHint.value'),/已有更新/)
  assert.deepEqual(next.payload(),{ memberCode:'1262', storeProfile:{travelRail:'坐公交', facilities:['ac']} })
  assert.equal(next.latest().changes.travelAirport,undefined)
  next.input('1263')
  assert.throws(next.payload,/绑定/)
  await next.confirm()
  assert.deepEqual(next.payload(),{ memberCode:'1263',storeProfile:{} })
})

test('核对失败保留待恢复的改动，重试成功才应用，换店后作废迟到的响应', async t => {
  const first = mount(t)
  first.input('1262')
  await first.confirm()
  first.run("draft.value.travelCost='10 元'")
  const seed = first.latest()
  let attempts=0
  const response = {data:{account:{userId:1262},profile:{}}}
  const h=mount(t,{seed, lookup:()=>{ if(!attempts++)throw Error('连接失败');return response }})
  await h.confirm()
  assert.equal(h.events.length,0)
  assert.throws(h.payload,/绑定/)
  await h.confirm()
  assert.equal(h.payload().storeProfile.travelCost,'10 元')
  h.props.storeId=150
  assert.equal(h.run('code.value'),'')
  assert.throws(h.payload,/绑定/)
  let resolve
  const late=mount(t,{seed,lookup:()=>new Promise(r=>{resolve=r})})
  const pending=late.confirm()
  late.props.storeId=151
  resolve(response)
  await pending
  assert.equal(late.events.length,0)
  assert.throws(late.payload,/绑定/)
})

test('主表单和代发草稿按同一份记录恢复，不跨会员、角色及门店，成功后一起移除',async t=>{
  const entries = new Map()
  const storage = {
    getStorageSync: key => entries.get(key),
    setStorageSync: (key,value) => entries.set(key,value),
    removeStorageSync: key => entries.delete(key)
  }
  const form = { jobType:'volunteer', images:[] }
  const open = (user=2,store=149,role='manager') => openVolunteerDraft(storage,user,store,role,form)
  const first = mount(t)
  first.input('1262')
  await first.confirm()
  first.run("draft.value.travelRail='车站步行5分钟'; draft.value.managerName='不应保存的店长'; draft.value.licenseImage='营业执照地址'")
  open().save({form,gen:{title:'前台换工'},assist:first.latest()})
  assert.doesNotMatch([...entries.values()].join(),/不应保存的店长|营业执照地址|测试商家/)
  assert.equal(open(3).initial,null)
  assert.equal(open(2,150).initial,null)
  assert.equal(open(2,149,'merchant').initial,null)
  const restored = open()
  assert.equal(restored.initial.gen.title,'前台换工')
  const h = mount(t,{seed:restored.initial.assist})
  assert.throws(h.payload,/绑定/)
  await h.confirm()
  assert.deepEqual(h.payload(),{memberCode:'1262',storeProfile:{travelRail:'车站步行5分钟'}})
  restored.afterSubmit()()
  assert.equal(open().initial,null)
})
