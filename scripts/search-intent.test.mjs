import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { planSearch, searchJobs } from '../pages/search/search-plan.js'
import { searchStays } from '../pages/search/stay-results.js'
import { searchCommunity } from '../pages/search/community-results.js'
import R from '../common/routes.js'
import { displayWording } from '../common/display-wording.js'

const require = createRequire(import.meta.url)
const { parse, babelParse } = require('@vue/compiler-sfc')
const { ref, computed, watch } = require('vue')
const script = parse(fs.readFileSync(new URL('../pages/search/index.vue', import.meta.url),'utf8')).descriptor.scriptSetup.content
const body = babelParse(script,{sourceType:'module'}).program.body.filter(x=>x.type!=='ImportDeclaration').map(x=>script.slice(x.start,x.end)).join('\n')
const flush = () => new Promise(r=>setImmediate(r))
const dates = {city:'青岛',checkIn:'2026-12-21',checkOut:'2026-12-28',guests:'2',roomType:'双床房'}
const cityPlan = {scope:'all', postCity:'青岛', jobKeyword:'青岛', postKeyword:'', defaultDates:true, defaultNights:true,
  roomQuery:{city:'青岛',checkIn:dates.checkIn,checkOut:dates.checkOut}}
const roomPlan = {scope:'stays',postCity:'青岛',roomQuery:dates}
const quotes = q => ['online','direct_service'].map((channel,i)=>({
  stayId:5,roomTypeId:3+i,checkIn:q.checkIn,checkOut:q.checkOut,guests:q.guests,bookingChannel:channel,
  bookingUrl:'/pages/stays/'+(i?'booking-chat':'pay')+'?stayId=5&roomTypeId='+(3+i)+'&checkIn='+q.checkIn+'&checkOut='+q.checkOut+'&guests='+q.guests
}))
function harness(overrides={}) {
  const calls=[],routes=[]
  let open,unload
  const ctx=vm.createContext({
    ref,watch,computed,planSearch,searchJobs,searchStays,searchCommunity,displayWording,
    recruitmentEnabled:ref(true),stayBookingEnabled:ref(true),communityEnabled:ref(true),
    experience:{cities:['大理']},onLoad:fn=>{open=fn},onReachBottom(){},onUnload:fn=>{unload=fn},
    uni:{hideKeyboard(){},pageScrollTo(){}},decodeQuery:q=>q,refreshFeatures:async()=>{},
    go:url=>routes.push(url),R,absUrl:v=>v,todayCn:()=> '2026-12-17',
    shiftDate:(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10),
    apiSearchIntent:async()=>({data:cityPlan}),
    apiJobList:async()=>({rows:[{jobId:1,city:'青岛'}],total:1}),
    apiFeed:async()=>({data:{rows:[{postId:1,city:'青岛',kind:'daily'}],hasMore:false}}),
    apiActivities:async()=>({data:{groups:[{items:[{activityId:1,city:'青岛',source:'merchant'}]}]}}),
    apiBuddies:async()=>({data:{rows:[{postId:2,kind:'buddy',activityId:42,city:'青岛'}]}}),
    apiStayList:async()=>({data:{rows:[{stayId:1,city:'青岛'}],total:1}}),
    apiSearchRooms:async q=>({data:quotes(q)}),
    apiJobCities:async()=>({data:[{name:'青岛'},{name:'大理'}]}),apiStayCities:async()=>({data:[{city:'青岛',count:1},{city:'大理',count:2}]}),
    apiCities:async()=>({data:{all:[{province:'山东省',level:'city',name:'青岛',fullName:'青岛市'},{province:'云南省',level:'city',name:'大理'}]}}),
    ...overrides
  })
  for (const [name,fn] of Object.entries(ctx)) if (name.startsWith('api')) {
    ctx[name]=q=>{calls.push([name,q]);return fn(q)}
  }
  vm.runInContext(body,ctx)
  const run=expr=>vm.runInContext(expr,ctx)
  const sections=()=>run('sections.value')
  return {ctx,calls,routes,run,sections,section:kind=>sections().find(s=>s.kind===kind),
    requests:name=>calls.filter(([api])=>name===api).map(([,q])=>q),
    open:async text=>{open({keyword:text});await flush()},
    search:async text=>{ctx.text=text;await run('keyword.value=text;search()');await flush()},
    more:async section=>{ctx.target=section;await run('more(target)');await flush()},
    unload:()=>unload()}
}
test('城市纵排结果覆盖五类，重号不串，搭子从帖子打开',async()=>{
  const h=harness()
  await h.open('青岛')
  assert.equal(h.requests('apiSearchIntent')[0].currentCity,'大理')
  assert.deepEqual(Array.from(h.sections(),s=>s.kind),['jobs','stays','activities','buddy','posts'])
  const rows=Array.from(h.sections(),s=>s.rows[0])
  assert.equal(new Set(rows.map(r=>r.resultKey)).size,5)
  h.run('sections.value.forEach(s=>openResult(s.rows[0]))')
  assert.equal(h.routes[0],R.jobDetail+'?jobId=1')
  assert.equal(h.routes[1],R.stayDetail+'?stayId=1')
  assert.equal(h.routes[2],R.activity+'?id=1&channel=home')
  assert.equal(h.routes[3],R.community+'?postId=2')
  assert.equal(h.routes[4],R.community+'?postId=1')
  assert.equal(h.requests('apiSearchIntent').length,1)
})
test('搜索山东省按真实业务城市查询，不能把省名当作店名或混入外省',async()=>{
  const h=harness({apiSearchIntent:async()=>({data:{...cityPlan,postCity:'',jobKeyword:'山东省',roomQuery:{...cityPlan.roomQuery,keyword:'山东省'}}})})
  await h.open('山东省')
  assert.equal(h.requests('apiJobList')[0].cities,'青岛')
  assert.equal(h.requests('apiJobList')[0].keyword,'')
  assert.deepEqual(h.requests('apiStayList').map(q=>q.city),['青岛'])
  assert.equal(h.requests('apiStayList')[0].keyword,undefined)
  assert.deepEqual(h.requests('apiSearchRooms').map(q=>q.city),['青岛'])
  assert.ok(h.sections().every(s=>!s.error && s.rows.length))
})
test('关闭的功能不查询，开关变化后清除已关闭的结果',async()=>{
  const h=harness({communityEnabled:ref(false)})
  await h.open('青岛')
  for (const api of ['apiFeed','apiBuddies']) assert.equal(h.requests(api).length,0)
  assert.ok(h.section('jobs')?.rows.length)
  h.ctx.recruitmentEnabled.value=false;await flush()
  assert.equal(h.section('jobs'),undefined)
  assert.ok(h.section('stays')?.rows.length)
  h.ctx.communityEnabled.value=true;await flush()
  assert.ok(h.section('posts')?.rows.length)
  assert.ok(h.section('buddy')?.rows.length)
  h.ctx.stayBookingEnabled.value=false;await flush()
  assert.equal(h.section('stays'),undefined)
})
test('义工、兼职、全职按岗位种类查，关键词与原话分开',async()=>{
  for(const [keyword,jobType] of [['义工','volunteer'],['兼职','parttime'],['全职','fulltime']]){
    const h=harness({apiSearchIntent:async()=>({data:{scope:'jobs',jobType,jobKeyword:''}})})
    await h.open(keyword)
    const [q]=h.requests('apiJobList')
    assert.equal(q.type,jobType)
    assert.equal(q.keyword,'')
    assert.equal(q.smart,2)
    assert.equal(h.run('submitted.value'),keyword)
  }
})
test('我想去平潭做义工，程序和模型识别均保留换工与平潭及排班，不混入定位城市',async()=>{
  for(const [ai,word,expected] of [[false,'平潭做','平潭'],[true,'平潭','平潭'],[false,'平潭做一休二','平潭做一休二']]){
    const h=harness({apiSearchIntent:async()=>({data:{scope:'jobs',jobType:'volunteer',ai,postCity:'平潭',jobKeyword:word}})})
    await h.open(word.includes('休')?'平潭做一休二的义工':'我想去平潭做义工')
    assert.equal(h.sections()[0].kind,'jobs')
    assert.deepEqual({...h.requests('apiJobList')[0]},{pageNum:1,pageSize:10,keyword:expected,type:'volunteer',smart:2})
  }
})
test('搜索帖子保留主题与城市，复用原有分页',async()=>{
  const h=harness({apiSearchIntent:async()=>({data:{scope:'posts',postKeyword:'摄影',postCity:'青岛'}})})
  await h.open('青岛的摄影帖子')
  assert.deepEqual({...h.requests('apiFeed')[0]},{page:1,city:'青岛',keyword:'摄影'})
})
test('房型匹配时显示日期人数，在线与直营分别前往确认页和客服，不自动下单',async()=>{
  const h=harness({apiSearchIntent:async()=>({data:roomPlan})})
  await h.open('青岛下周住双床房，两人')
  assert.deepEqual({...h.requests('apiSearchRooms')[0]},dates)
  assert.equal(h.routes.length,0)
  h.run("sections.value.find(s=>s.kind==='stays').rows.forEach(book)")
  assert.deepEqual(h.routes,[
    '/pages/stays/pay?stayId=5&roomTypeId=3&checkIn=2026-12-21&checkOut=2026-12-28&guests=2',
    '/pages/stays/booking-chat?stayId=5&roomTypeId=4&checkIn=2026-12-21&checkOut=2026-12-28&guests=2'
  ])
  h.ctx.old=h.section('stays').rows[0]
  await h.run("adjustRoom('guests',3)");await flush()
  assert.equal(h.requests('apiSearchRooms').at(-1).guests,'3')
  h.ctx.fresh=h.section('stays').rows[0]
  h.run("book(old);fresh.bookingUrl='https://example.test';book(fresh)")
  assert.equal(h.routes.length,2)
  await h.run("adjustRoom('checkIn','2026-12-23')");await flush()
  assert.equal(h.requests('apiSearchRooms').at(-1).checkOut,'2026-12-30')
  assert.equal(h.requests('apiSearchIntent').length,1)
})
test('没房时订房分组保持空结果，不退回不符合条件的旅居',async()=>{
  const h=harness({apiSearchIntent:async()=>({data:roomPlan}),apiSearchRooms:async()=>({data:[]})})
  await h.open('青岛双床房')
  assert.equal(h.section('stays').rows.length,0)
  assert.equal(h.requests('apiStayList').length,0)
})
test('旧的意图识别不能覆盖最新结果，也不能发起过期查询',async()=>{
  let resolve
  const h=harness({apiSearchIntent:q=>q.keyword==='第一次'?new Promise(r=>{resolve=r}):Promise.resolve({data:cityPlan})})
  await h.open('第一次');await h.search('青岛');resolve({data:{scope:'jobs'}});await flush()
  assert.equal(h.run('submitted.value'),'青岛')
  assert.equal(h.requests('apiJobList').length,1)
  assert.ok(h.section('posts')?.rows.length)
})
test('旧分组延迟完成不会覆盖第二次搜索，清空时无残留',async()=>{
  let resolve,first=true
  const h=harness({apiJobList:async()=>{
    if(first){first=false;return new Promise(r=>{resolve=r})}
    return {rows:[{jobId:2}],total:1}
  }})
  await h.open('第一次');await h.search('青岛')
  resolve({rows:[{jobId:1}],total:1});await flush()
  assert.equal(h.section('jobs').rows[0].jobId,2)
  h.run('clear()')
  assert.equal(h.sections().length,0)
  assert.equal(h.run('submitted.value'),'')
})
test('点示例发起新搜索，旧结果不能再打开，离开页面后不追加过期分组',async()=>{
  let finish
  const h=harness({apiSearchIntent:async q=>q.keyword==='青岛'?{data:cityPlan}:new Promise(r=>{finish=r})})
  await h.open('青岛')
  h.ctx.previous=h.section('jobs').rows[0]
  const pending=h.run("example('海边做一休二的换工')")
  assert.equal(h.run('submitted.value'),'海边做一休二的换工')
  h.run('openResult(previous)')
  assert.deepEqual(h.routes,[])
  h.unload()
  finish({data:{scope:'jobs',jobType:'volunteer',jobKeyword:'海边做一休二'}})
  await pending
  assert.equal(h.requests('apiJobList').length,1)
  assert.equal(h.sections().length,0)
})
test('仅失败的分组显示错误，能独立重试，其他分组保留',async()=>{
  let fail=true
  const h=harness({apiFeed:async()=>{if(fail)throw Error('帖子连接失败');return {data:{rows:[{postId:5,city:'青岛'}]}}}})
  await h.open('青岛')
  assert.ok(h.section('jobs').rows.length)
  assert.match(h.section('posts').error,/帖子连接失败/)
  assert.equal(h.run('error.value'),'')
  fail=false
  await h.more(h.section('posts'))
  assert.equal(h.section('posts').error,'')
  assert.equal(h.section('posts').rows[0].postId,5)
  assert.equal(h.requests('apiJobList').length,1)
  assert.equal(h.requests('apiSearchIntent').length,1)
})
test('同组先展开再翻页，重复点击不并发，追加不重复，不重新查询其他分类',async()=>{
  let finish
  const h=harness({apiJobList:async q=>q.pageNum===1
    ? {rows:Array.from({length:10},(_,i)=>({jobId:i+1})),total:11,hasMore:true}
    : new Promise(r=>{finish=r})})
  await h.open('青岛')
  const group=h.section('jobs')
  assert.ok(group.limit<group.rows.length)
  await h.more(group)
  assert.equal(h.requests('apiJobList').length,1)
  for(let i=0;i<10 && group.limit<group.rows.length;i++)await h.more(group)
  const pending=h.more(group)
  await flush()
  assert.ok(group.busy)
  const duplicate=h.more(group)
  assert.deepEqual(h.requests('apiJobList').map(q=>q.pageNum),[1,2])
  finish({rows:[{jobId:10},{jobId:11}],total:11,hasMore:false})
  await Promise.all([pending,duplicate])
  assert.equal(group.page,2)
  assert.equal(group.rows.length,11)
  assert.equal(group.hasMore,false)
  assert.equal(h.requests('apiFeed').length,1)
  assert.equal(h.requests('apiSearchIntent').length,1)
})
