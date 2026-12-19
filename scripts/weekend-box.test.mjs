import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { computed, ref } from 'vue'
import { parse } from '@vue/compiler-sfc'
import * as weekend from '../pages/community/weekend-plan.js'

const source = readFileSync(new URL('../pages/community/weekend.vue', import.meta.url), 'utf8')
const script = parse(source).descriptor.scriptSetup.content.replace(/^import .*$/gm, '')

async function load(city, saved) {
  const tips = [], writes = [], calls = []
  let show
  const ctx = vm.createContext({
    ref, computed, ...weekend,
    onLoad: callback => callback({city}), onShow: callback => { show = callback },
    experience: {account:{id:71}}, ensureSession: async () => {},
    apiCities: async()=>({data:{all:[{name:'北京'},{name:'平潭'}]}}),cityEntries:d=>d.all,
    askTime:async()=>'16:25',askYmd:async()=>'2030-01-02',
    uni: {getStorageSync: () => saved, setStorageSync: (...args) => writes.push(args), removeStorageSync: () => {}},
    communityCity: () => '', selectCity: async () => '哈尔滨',
    toast: t => tips.push(t), gated: fn => fn(),
    apiCreateActivity: async data => { calls.push(data); return {data:{activityId:64}} },
    apiActivitySyncCommunity: async id => calls.push(id), replace: path => calls.push(path)
  })
  vm.runInContext(script, ctx)
  await show()
  return {tips, writes, calls, run: code => vm.runInContext(code, ctx)}
}

test('周末盲盒局识别城市名和历史草稿，全部城市、损坏的编码不能充当集合城市', async () => {
  for (const city of ['哈尔滨', encodeURIComponent('哈尔滨'), encodeURIComponent(encodeURIComponent('哈尔滨'))]) {
    assert.equal((await load(city)).run('city.value'), '哈尔滨')
  }
  const draft = await load('上海', {requestId:'r1',plan:{city:encodeURIComponent('丽江'),place:'北门',capacity:2},day:6})
  assert.equal(draft.run('plan.value.city'), '丽江')
  for (const city of ['全部城市', encodeURIComponent('全部城市'), '%E5%']) {
    const h = await load(city)
    h.run('generate()')
    assert.equal(h.tips[0], '先选一座城市')
    assert.equal(h.run('plan.value'), null)
    assert.equal(h.writes.length, 0)
  }
})


test('任意日期、时分、手写活动及奇数名额可修改，先预览后提交并同步', async () => {
  const h=await load('全部城市')
  await h.run('pickCity()')
  h.run('generate()')
  assert.match(h.tips[0], /集合地点/)
  await h.run('chooseDate()')
  await h.run('chooseTime()')
  h.run("place.value='公园东门'; idea.value='看落日，交换旅行书'; capacity.value='7'; generate()")
  assert.equal(h.writes[0][0], 'kangaroo:weekend-box:71')
  assert.equal(h.run('plan.value.startTime'),'2030-01-02 16:25')
  assert.equal(h.run('plan.value.endTime'),'2030-01-02 17:55')
  h.run('editPlan()')
  assert.equal(h.run('plan.value'),null)
  assert.equal(h.run('place.value'),'公园东门')
  assert.equal(h.run('idea.value'),'看落日，交换旅行书')
  assert.equal(h.run('capacity.value'),'7')
  h.run("capacity.value='9';generate()")
  assert.equal(h.calls.length,0)
  await h.run('participate()')
  assert.equal(h.calls[0].city,'哈尔滨')
  assert.equal(h.calls[0].capacity,9)
  assert.equal(h.calls[0].intro,'看落日，交换旅行书')
  assert.equal(h.calls[1],64)
  assert.match(h.calls[2],/activity-mine\?id=64$/)
  assert.doesNotMatch(source,/toggleTag|开盒看看|\[2,4,6\]|喜好预选/)
  assert.match(source,/组局开玩/)
})
test('语音转成的文字能带出六项，修改后再次失焦不覆盖，未确认不发布',async()=>{
  const h=await load('全部城市')
  h.run("summary.value='北京，周三下午三点，在公园东门集合，一起拍照，五个人'; summarize({type:'blur'})")
  assert.equal(h.run('city.value'),'北京')
  assert.equal(h.run('time.value'),'15:00')
  assert.equal(h.run("new Date(date.value).getUTCDay()"),3)
  assert.equal(h.run('place.value'),'公园东门')
  assert.equal(h.run('idea.value'),'拍照')
  assert.equal(h.run('capacity.value'),'5')
  h.run("place.value='新地点';summarize({type:'blur'})")
  assert.equal(h.run('place.value'),'新地点')
  assert.equal(h.calls.length,0)
  const raw='平潭，明天晚上七点半，在海边集合，散步，十二人'
  assert.deepEqual(weekend.parseWeekendSummary(raw,['平潭'],Date.parse('2026-12-31T22:00:00+08:00')),
   {city:'平潭',date:'2027-01-01',time:'19:30',capacity:'12',place:'海边',idea:'散步'})
})
test('没写安排就点「自动填写」要有提示，失焦不打扰，也不改已填内容',async()=>{
  const h=await load('上海')
  h.run("place.value='北门';summarize({type:'blur',detail:{value:''}})")
  assert.equal(h.run('summaryHint.value'),'')
  h.run("summarize({type:'tap'})")
  assert.equal(h.run('summaryHint.value'),'请先说出或输入你的安排')
  assert.equal(h.run('place.value'),'北门')
  assert.equal(h.run('city.value'),'上海')
})
test('连读整点和人数不把名额当分钟，明确的分钟、半点和地点保持正确',()=>{
  const now=Date.parse('2026-12-15T14:00:00+08:00')
  for(const [phrase,time,capacity] of [
    ['上午10点5个人','10:00','5'],['上午十点五个人','10:00','5'],
    ['下午三点十二位','15:00','12'],['上午10时50个名额','10:00','50'],
    ['上午十点五分五个人','10:05','5'],['下午三点半五人','15:30','5'],
    ['10:30 5人','10:30','5']
  ]) {
    const raw='深圳，明天'+phrase+'在深圳湾集合，一起拍照'
    assert.deepEqual(weekend.parseWeekendSummary(raw,['深圳'],now),
      {city:'深圳',date:'2026-12-16',time,capacity,place:'深圳湾',idea:'拍照'},raw)
  }
})
test('不改后台名额规则，日期无效、时间太近、未填活动拦截，允许跨天',()=>{
  const now=Date.parse('2026-12-15T12:00:00+08:00')
  const build=extra=>weekend.customWeekendPlan({date:'2026-12-15',time:'23:55',city:'北京',place:'南门',idea:'一起逛夜市',capacity:'3',...extra},now)
  for(const capacity of ['','1','0','1.5','51','4人','100'])assert.throws(()=>build({capacity}),/名额/)
  for(const capacity of [2,3,17,50])assert.equal(build({capacity}).capacity,capacity)
  assert.throws(()=>build({date:'2027-02-30'}),/时间/)
  assert.throws(()=>build({time:'12:59'}),/时间/)
  assert.throws(()=>build({idea:' '}),/想做/)
  assert.equal(build({}).endTime,'2026-12-16 01:25')
})
