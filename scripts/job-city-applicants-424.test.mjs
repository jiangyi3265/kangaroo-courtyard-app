import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compile, computed, nextTick, reactive, ref, watch } from 'vue'
import { babelParse, parse } from '@vue/compiler-sfc'

const read = name => readFileSync(new URL('../pages/jobs/' + name, import.meta.url), 'utf8')
const component = parse(read('components/city-companions.vue')).descriptor
const src = component.scriptSetup.content
const setup = babelParse(src, { sourceType: 'module' }).program.body
  .filter(node => node.type !== 'ImportDeclaration')
  .map(node => src.slice(node.start, node.end)).join('\n')
const base = { jobType:'volunteer', status:'review_passed', companionVisible:false, destinationCity:'青岛', cityApplicantCount:9 }
const hint = '可在「我的」进入地区群，找到同行的小伙伴'
const render = compile(component.template.content, { isCustomElement: () => true })
function text(node) {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(text).join('')
  return typeof node?.type === 'string' ? text(node.children) : ''
}
function mount(data = {}) {
  const props = reactive({ detail: { ...base, ...data } })
  const state = vm.runInNewContext(setup + '\n;({visible, summary})', { defineProps: () => props, computed })
  return { props, content: () => text(render({ visible: state.visible.value, summary: state.summary.value, inset:false }, [])) }
}
test('提交后、审核通过和已约视频都只显示全市人数，已加入和未加入一致，零人照常显示', () => {
  const { props, content } = mount()
  for (const status of ['submitted','review_passed','interview_booked']) {
    for (const companionVisible of [false,true]) {
      props.detail = { ...base, status, companionVisible, cityCompanionCount:2 }
      assert.equal(content(), '目前报名去青岛的伙伴9位' + hint)
    }
  }
  props.detail = { ...base, status:'interview_booked', destinationCity:' 平潭 ', cityApplicantCount:0 }
  assert.equal(content(), '目前报名去平潭的伙伴0位' + hint)
  props.detail = null
  assert.equal(content(), '')
})
test('仅在有效换工报名第二、三步显示，其他岗位和功能关闭时隐藏', () => {
  for (const status of ['review_rejected','interview_done','user_confirmed','contract_signed','onboarded','terminated','withdrawn','completed']) {
    assert.equal(mount({ status, companionVisible:true }).content(), '')
  }
  for (const jobType of ['parttime','fulltime','online']) assert.equal(mount({ jobType }).content(), '')
  assert.equal(mount({ companionVisible:null }).content(), '')
})
test('旧后端、缺少城市或错误数值只显示提示，不把自愿同行人数当作报名人数', () => {
  for (const cityApplicantCount of [undefined, null, -1, 1.1, '2', NaN]) {
    assert.equal(mount({ cityApplicantCount, cityCompanionCount:8 }).content(), hint)
  }
  assert.equal(mount({ destinationCity:' ' }).content(), hint)
})
test('报名结果、审核进度和候场页共用只读提示，不能点击或修改同行状态', () => {
  assert.doesNotMatch(component.template.content + src, /<button|<navigator|@click|@tap|退出同行|加入同行|apiJoinTeam|toggle/)
  for (const file of ['apply.vue','progress.vue','interview.vue']) {
    assert.match(read(file), /<city-companions\b/)
    assert.doesNotMatch(read(file), /apiJoinTeam|退出同行|加入同行/)
  }
  assert.doesNotMatch(read('team.vue') + read('progress.vue'), /看看一起去的伙伴|openCompanions|R\.jobCompanions/)
})
test('投递成功才取人数，换账号或报名时丢弃迟到结果，失败不干扰投递', async () => {
  const script = parse(read('apply.vue')).descriptor.scriptSetup.content
  const code = script.slice(script.indexOf('const cityDetail ='), script.indexOf('onShow(() =>'))
  const saved = ref(false), appId = ref(null), jobType = ref('volunteer'), contactRefresh = ref(0)
  const requests = []
  const apiApplicationDetail = id => new Promise((resolve, reject) => requests.push({ id, resolve, reject }))
  const cityDetail = vm.runInNewContext(code + '\n;cityDetail', { ref, watch, saved, appId, jobType, contactRefresh, apiApplicationDetail })
  appId.value = 51
  await nextTick()
  assert.equal(requests.length, 0)
  saved.value = true
  await nextTick()
  assert.equal(requests[0].id, 51)
  saved.value = false
  appId.value = null
  await nextTick()
  requests[0].resolve({ data:{ ...base, appId:51 } })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(cityDetail.value, null)
  saved.value = true
  appId.value = 52
  await nextTick()
  requests[1].resolve({ data:{ ...base, appId:52 } })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(cityDetail.value.cityApplicantCount, 9)
  contactRefresh.value++
  await nextTick()
  requests[2].reject(new Error('offline'))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(cityDetail.value, null)
  assert.equal(saved.value, true)
  jobType.value = 'parttime'
  await nextTick()
  assert.equal(requests.length, 3)
})
