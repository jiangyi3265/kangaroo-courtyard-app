import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as planner from '../pages/stays/city-planner.js'
import { starterPlaces, islandDestinations } from '../pages/stays/guide-starters.js'

const require = createRequire(import.meta.url)
const { parse } = require('@vue/compiler-sfc')
const { computed, ref, watch, nextTick, reactive, effectScope } = require('vue')
const source = readFileSync(new URL('../pages/stays/city-guide.vue', import.meta.url), 'utf8')
const script = parse(source).descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
const settle = () => new Promise(resolve => setImmediate(resolve))
const dali = {province:'云南省', name:'大理', fullName:'大理市', pinyin:'dali', level:'city'}
const qingdao = {province:'山东省', name:'青岛', fullName:'青岛市', pinyin:'qingdao', level:'city'}
const directory = {hot:['大理','大理','不存在'], all:[dali,dali,qingdao,
  {province:'山东省', name:'莱西', level:'county'}, {province:'福建省',name:'平潭',level:'destination'}]}
const response = (city = dali) => ({
  city:city.name, province:city.province, source:'ai',
  highlights:['老街','山脚','公园','古镇'].map(name => ({name, tip:'游玩建议'})),
  foods:[{name:'米线',tip:'美食建议'}]
})
const post = {kind:'daily', status:'online', city:'大理市', postId:18, title:'沿湖骑行'}
const stay = {city:'大理', stayName:'湖边民宿', stayId:30}
const rows = (items, hasMore = false) => ({data:{rows:items,hasMore}})
const later = () => { let resolve; const promise = new Promise(done => { resolve = done }); return {promise,resolve} }

async function page(t, extra = {}) {
  const scope = effectScope(), calls = [], paths = [], clipboard = [], notices = []
  let load, show, unload
  t.after(() => { unload(); scope.stop() })
  const stubs = {
    ...planner, computed, ref, watch, nextTick,
    onLoad:fn => { load = fn }, onShow:fn => { show = fn }, onUnmounted:fn => { unload = fn },
    experience:reactive({account:{id:1}}), getSessionRevision:()=>1,
    communityEnabled:ref(true), stayBookingEnabled:ref(true),
    ensureSession:async()=>true, refreshFeatures:async()=>true,
    apiCities:async()=> { calls.push('cities'); return {data:directory} },
    apiFeed:async params => { calls.push(params); return rows([post]) },
    apiStayList:async params => { calls.push(params); return rows([stay]) },
    get:async (url,params,opts) => {
      calls.push([url,params,opts])
      return {data:response(params.city === '大理' ? dali : qingdao)}
    },
    uni:{pageScrollTo(){}, setClipboardData:({data}) => clipboard.push(data)},
    R:{community:'/feed',stayDetail:'/stay'}, go:url=>paths.push(url), toast:text=>notices.push(text),
    ...extra
  }
  const setup = new Function(...Object.keys(stubs),script + '\nreturn {directory,province,search,choices,selectCity,loadReferences,posts,stays,waiting,ideas,changeTab,shownIdeas,selectItem,removeItem,placeItem,placed,pending,activeDay,counters,step,generate,generated,schedule,active,openSlot,openReference,copyRoute,city,referenceBusy,sections}')
  const state = scope.run(()=>setup(...Object.values(stubs)))
  await load()
  return { ...state, stubs, calls, paths, clipboard, notices, show, unload,
    select:(index=0)=>state.selectCity(state.directory.value.cities[index]) }
}

test('选择省份、拼音搜索、直达热门目的地，仅显示可选城市', async t => {
  const p = await page(t)
  assert.equal(p.directory.value.cities.length,3)
  assert.equal(p.directory.value.hot.length,1)
  assert.equal(p.province.value,'云南省')
  p.province.value = '山东省'
  assert.deepEqual(p.choices.value.map(c=>c.name),['青岛'])
  for (const [query,name] of [['  DaLi ','大理'],['山东','青岛'],['大理市','大理'],['福建','平潭']]) {
    p.search.value = query
    assert.equal(p.choices.value[0].name,name)
  }
  p.search.value = '大理站'
  assert.equal(p.choices.value.length,0)
  assert.deepEqual(p.calls,['cities'])
})

test('推荐仅发送字典省市，校验返回城市和来源，过滤无说明及重复项', async t => {
  const p = await page(t,{experience:reactive({account:null})})
  p.search.value = '这是一个未发送的搜索词'
  p.select()
  await settle()
  assert.deepEqual(p.calls[1],['/app/community/city-guide',{city:'大理',province:'云南省'},{auth:false,retry:false,timeout:13500}])
  assert.deepEqual(p.calls[2],{city:'大理',guideProvince:'云南省',kind:'daily',sort:'new',page:1})
  assert.deepEqual(p.calls[3],{city:'大理',guideProvince:'云南省',pageNum:1,pageSize:6})
  assert.equal(p.shownIdeas.value.length,3)
  p.changeTab('foods')
  assert.equal(p.shownIdeas.value[0].name,'米线')
  for (const patch of [{source:'fallback'},{city:'青岛'},{province:'山东省'}]) {
    assert.deepEqual(planner.guideIdeas({...response(),...patch},dali),[])
  }
  const data = response()
  data.foods.push(data.foods[0],{name:'其它'})
  assert.equal(planner.guideIdeas(data,dali).length,5)
})

test('同城只收公开旅居和带有效编号的房源，兼容城市全称，不混入其他频道', () => {
  const posts = [post,{...post,city:'大理'}, {...post,postId:2,status:'pending'},
    {...post,postId:3,city:'青岛'},{...post,postId:4,kind:'buddy'},{...post,postId:5,city:''}]
  assert.deepEqual(planner.localReferences(posts,dali,'post').map(i=>i.id),['18'])
  assert.deepEqual(planner.localReferences([stay,{...stay,stayId:'n/a'},{...stay,stayId:31,city:'青岛'}],dali,'stay').map(i=>i.id),['30'])
})

test('生成每日路线，保留指定日，不重复景点，点击和复制均不下单', async t => {
  const p = await page(t)
  p.select()
  await settle()
  p.generate()
  assert.deepEqual(p.schedule.value.map(d=>d.overnight),[true,true,false])
  for (const [item,day] of [[p.posts.value.items[0],1],[p.stays.value.items[0],2],[p.ideas.value[0],3]]) {
    p.selectItem(item)
    p.placeItem(day)
    assert.equal(p.activeDay.value,day)
    assert.equal(p.placed.value[item.key],day)
  }
  const slots = p.schedule.value.flatMap(day=>day.slots)
  const keys = slots.filter(s=>s.item).map(s=>s.item.key)
  assert.equal(new Set(keys).size,keys.length)
  assert.deepEqual(p.paths,[])
  slots.forEach(s=>p.openSlot(s))
  assert.deepEqual(p.paths,['/feed?postId=18','/stay?stayId=30'])
  p.copyRoute()
  assert.match(p.clipboard[0],/大理 · 3 天 2 夜.*第1天.*沿湖骑行.*第2天.*湖边民宿.*第3天.*老街.*单独预订/s)
  p.selectItem(p.posts.value.items[0])
  p.placeItem(2)
  assert.equal(p.placed.value['post/18'],2)
  assert.equal(p.schedule.value[0].slots.some(s=>s.item?.key==='post/18'),false)
  p.selectItem(p.posts.value.items[0])
  p.removeItem()
  assert.equal(p.placed.value['post/18'],undefined)
})

test('调整天数和住宿晚数时限制选择范围，住宿不留在无住宿的日期', async t => {
  const p = await page(t)
  p.select()
  await settle()
  const adjust = (i,delta) => p.step(p.counters.value[i],delta)
  for (let n=0;n<10;n++) adjust(0,1)
  assert.equal(p.schedule.value.length,7)
  assert.equal(p.counters.value[1].value,6)
  p.selectItem(p.stays.value.items[0])
  p.placeItem(7)
  assert.equal(p.counters.value[1].value,7)
  adjust(1,-1)
  assert.equal(p.placed.value['stay/30'],6)
  for (let n=0;n<10;n++) adjust(0,-1)
  assert.equal(p.activeDay.value,1)
  assert.equal(p.schedule.value.length,1)
  assert.equal(p.placed.value['stay/30'],undefined)
  assert.equal(p.counters.value[1].value,0)
})

test('切换城市，前一城市晚到的攻略、帖子、住宿不能覆盖当前页', async t => {
  const guide = later(), feed = later(), rooms = later()
  const p = await page(t,{
    get:async (_,params)=>params.city==='大理' ? guide.promise : {data:response(qingdao)},
    apiFeed:async params=>params.city==='大理' ? feed.promise : rows([]),
    apiStayList:async params=>params.city==='大理' ? rooms.promise : rows([])
  })
  p.select()
  p.generate()
  p.select(1)
  await settle()
  assert.equal(p.generated.value,false)
  const before = p.ideas.value
  guide.resolve({data:response()})
  feed.resolve(rows([post]))
  rooms.resolve(rows([stay]))
  await settle()
  assert.equal(p.ideas.value,before)
  assert.equal(p.city.value.name,'青岛')
  assert.equal(p.posts.value.items.length+p.stays.value.items.length,0)
  assert.equal(p.waiting.value || p.referenceBusy.value,false)
})

test('无智能推荐时仅给示例，手动添加旅居后能彻底移除，房源失败不影响帖子', async t => {
  const p = await page(t,{get:async()=>{throw Error('timeout')},apiStayList:async()=>{throw Error('offline')}})
  p.select()
  await settle()
  assert.equal(p.stays.value.failed,true)
  assert.equal(p.ideas.value.length,0)
  const item = p.posts.value.items[0]
  p.selectItem(item)
  p.placeItem(1)
  assert.equal(p.active.value.slots.some(s=>s.item?.id==='18'),true)
  p.selectItem(item)
  p.removeItem()
  const slots = p.schedule.value.flatMap(d=>d.slots)
  assert.equal(slots.some(s=>s.item?.id),false)
  assert.equal(slots.some(s=>s.text==='大理古城'),true)
  assert.equal(slots.some(s=>s.text==='喜洲粑粑'),true)
  assert.match(source,/基础行程示例/)
})

test('旅居翻页、刷新和请求失败保留第二页已选内容，已撤下则移除', async t => {
  let fail = false, visible = true
  const p = await page(t,{apiFeed:async ({page})=>{
    if (page===1) return rows([post],true)
    if (fail) throw Error('offline')
    return rows(visible?[post,{...post,postId:21,title:'第二页分享'}]:[])
  }})
  p.select()
  await settle()
  await p.loadReferences(true,'post')
  assert.equal(p.posts.value.items.length,2)
  p.selectItem(p.posts.value.items[1])
  p.placeItem(2)
  for (const offline of [false,true]) {
    fail = offline
    await p.loadReferences()
    assert.equal(p.posts.value.failed,offline)
    assert.equal(p.placed.value['post/21'],2)
  }
  fail = visible = false
  await p.loadReferences()
  assert.equal(p.placed.value['post/21'],undefined)
})

test('关闭社区不发请求，单独关闭住宿后不查房源也不显示旧的房源', async t => {
  const p = await page(t,{communityEnabled:ref(false),stayBookingEnabled:ref(false)})
  assert.deepEqual(p.calls,[])
  p.stubs.communityEnabled.value = true
  await settle()
  p.select()
  await settle()
  assert.equal(p.sections.value.length,1)
  assert.equal(p.calls.some(c=>c.pageSize),false)
  p.stubs.stayBookingEnabled.value = true
  await settle()
  const room = p.stays.value.items[0]
  p.selectItem(room)
  p.placeItem(1)
  p.selectItem(room)
  p.stubs.stayBookingEnabled.value = false
  await settle()
  p.openReference(room)
  assert.equal(p.pending.value,null)
  assert.deepEqual(p.placed.value,{})
  assert.deepEqual(p.paths,[])
  p.stubs.communityEnabled.value = false
  await settle()
  assert.equal(p.city.value,null)
})

test('账户切换清空已加入的行程，旧请求和页面关闭后的返回均忽略', async t => {
  const delayed = later()
  let request = 0
  const p = await page(t,{apiFeed:async()=>++request===1 ? delayed.promise : rows([])})
  p.select()
  await settle()
  p.selectItem(p.stays.value.items[0])
  p.placeItem(2)
  p.stubs.experience.account = {id:2}
  await settle()
  delayed.resolve(rows([post]))
  await settle()
  assert.equal(p.generated.value,false)
  assert.deepEqual(p.placed.value,{})
  assert.equal(p.posts.value.items.length,0)
  p.select(1)
  p.unload()
  await settle()
  assert.deepEqual(p.ideas.value,[])
})

test('全国攻略所有基础目的地都有可用的去处和美食，自治区分组统一，台湾省下可选城市', () => {
  const fullNames = new Set(islandDestinations.map(([name])=>name))
  const all = Object.entries(starterPlaces).filter(([name])=>!fullNames.has(name))
    .map(([name,[province]])=>({province,name,level:'city'}))
  const d = planner.guideDirectory({all})
  assert.equal(d.provinces.length,34)
  assert.equal(d.cities.length,Object.keys(starterPlaces).length)
  assert.ok(d.cities.length>=396)
  for (const city of d.cities) {
    const ideas = planner.starterIdeas(city)
    assert.deepEqual(ideas.map(i=>i.type),['highlights','highlights','foods'])
    assert.equal(new Set(ideas.map(i=>i.name)).size,3)
    assert.ok(ideas.every(i=>i.name.trim() && !i.name.includes('暂无')))
    const plan = planner.dailyPlan(3,2,ideas,[],[])
    assert.ok(plan[0].slots.some(s=>s.item?.type==='foods'))
    assert.ok(plan[1].slots.some(s=>s.item?.type==='highlights'))
  }
  const urumqi = d.cities.find(c=>c.label==='乌鲁木齐')
  assert.ok(urumqi.name.includes('·'))
  assert.equal(planner.localReferences([{...post,city:'乌鲁木齐'}],urumqi,'post').length,1)
  assert.equal(d.cities.find(c=>c.name==='拉萨').province,'西藏自治区')
  assert.equal(d.cities.find(c=>c.name==='桂林').province,'广西壮族自治区')
  assert.equal(d.cities.find(c=>c.name==='台北').province,'台湾省')
  assert.deepEqual(planner.starterIdeas({name:'大理',province:'山东省'}),[])
})

test('基础攻略先选好日期，智能推荐晚到不会丢失用户已选地点',async t=>{
  const delayed = later()
  const p = await page(t,{get:()=>delayed.promise})
  p.select()
  const pick = p.shownIdeas.value[0]
  p.selectItem(pick)
  p.placeItem(2)
  delayed.resolve({data:response()})
  await settle()
  assert.ok(p.active.value.slots.some(s=>s.item?.name===pick.name && s.pinned))
  await p.loadReferences()
  assert.equal(p.placed.value[pick.key],2)
})

test('三沙基础攻略标明航次限制，复制保留提示，不调用自由行推荐',async t=>{
  const p = await page(t,{apiCities:async()=>({data:{all:[{name:'三沙',level:'city',province:'海南省'}]}})})
  p.select()
  await settle()
  assert.equal(p.calls.some(Array.isArray),false)
  p.generate()
  p.copyRoute()
  assert.match(p.clipboard[0],/具体航次/)
  assert.doesNotMatch(p.clipboard[0],/早市|老街|返程/)
})
