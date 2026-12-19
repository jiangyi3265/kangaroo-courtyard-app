import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import * as vue from 'vue'
import { parse, babelParse } from '@vue/compiler-sfc'
import { confirmedLocation } from '../common/city-directory.js'
import * as schedule from '../pages/community/activity-schedule.js'
import * as fees from '../common/activity-form.js'

// 执行发布页的实际脚本，模拟微信地图返回、行政区定位及提交回执，不发网络请求。
const code=parse(readFileSync(new URL('../pages/community/activity-mine.vue',import.meta.url),'utf8')).descriptor.scriptSetup.content
const nodes=babelParse(code,{sourceType:'module'}).program.body
const source=nodes.filter(n=>n.type!=='ImportDeclaration').map(n=>code.slice(n.start,n.end)).join('\n')
const point={name:'洱海公园',address:'云南省大理市',latitude:25.6,longitude:100.25}
const found=name=>({data:{found:true,source:'administrative_boundary',name}})
async function form(api={},query={}){
  const env={},hooks={},messages=[],sent=[]
  for(const n of nodes.filter(n=>n.type==='ImportDeclaration')){
    for(const item of n.specifiers)env[item.local.name]=()=>{}
  }
  Object.assign(env,vue,schedule,fees,{
    clearTimeout,setTimeout,confirmedLocation,experience:vue.reactive({account:{id:9}}),
    useScreen:(_,o)=>{hooks.load=o.onLoad;return vue.ref(1)},
    onHide:fn=>hooks.hide=fn,onShow:fn=>hooks.show=fn,onUnload:fn=>hooks.unload=fn,
    toast:msg=>messages.push(msg),fail:e=>{throw e},gated:fn=>fn(),
    uni:{chooseLocation:opts=>opts.success(point)},apiLocateCity:async()=>found('大理'),
    todayCn:()=>'2099-01-01',shiftDate:()=>'2099-01-04',
    currentCity:()=>'厦门',communityCity:()=>'平潭',selectCity:async()=>'青岛',
    apiCommunityStatus:async()=>({data:{phoneVerified:true}}),
    apiCreateActivity:async body=>{sent.push(body);return {data:{activityId:17,status:'pending'}}},
    apiManageActivity:async()=>({data:{activityId:17,status:'pending'}}),...api
  })
  const ctx=vm.createContext(env)
  const run=js=>vm.runInContext(js,ctx)
  run(source)
  await hooks.load({view:'create',...query})
  run("activityTitle.value='咖啡分享会'; intro.value='交换自己喜欢的咖啡故事';syncCommunity.value=false")
  return {run,hooks,messages,sent}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve))

test('普通创建入口明确传入的城市优先，可信集合点校正活动城市并带入发布请求',async()=>{
  const calls=[]
  const h=await form({apiLocateCity:async(...args)=>{calls.push(args);return found('大理')}},{city:encodeURIComponent('杭州')})
  assert.equal(h.run('city.value'),'杭州')
  await h.run('pickMeetPoint()')
  assert.deepEqual(calls,[[point.latitude,point.longitude,undefined,'gcj02']])
  assert.equal(h.run('city.value'),'大理')
  assert.match(h.messages.at(-1),/集合地点.*大理/)
  h.run('toConfirm()')
  assert.equal(h.run('s.value'),3)
  await h.run('agreed.value=true; publish()')
  assert.equal(h.sent.length,1)
  const body=h.sent[0]
  assert.equal(body.city,'大理')
  assert.equal(body.meetLat,point.latitude)
  assert.equal(body.meetLng,point.longitude)
  assert.equal(body.place,'洱海公园（云南省大理市）')
  assert.equal(body.feeKind,'free')
  assert.equal(h.run('m.value.status'),'pending')
})
test('边界不确定、旧接口按距离猜测、查询失败和超时均沿用手动城市，允许继续预览',async()=>{
  for(const apiLocateCity of [
    async()=>({data:{found:false}}),async()=>({data:{found:true,source:'nearest',name:'昆明'}}),
    async()=>{throw Error('离线')},()=>new Promise(()=>{})
  ]){
    const h=await form({apiLocateCity,setTimeout:fn=>setTimeout(fn,1)})
    await h.run('pickCity();')
    await h.run('pickMeetPoint()')
    assert.equal(h.run('city.value'),'青岛')
    assert.match(h.messages.at(-1),/核对活动城市/)
    h.run('toConfirm()')
    assert.equal(h.run('s.value'),3)
  }
})
test('切换城市时清除之前的地图点，定位未完成不能带旧城市抢先发布',async()=>{
  let finish
  const h=await form({apiLocateCity:()=>new Promise(resolve=>{finish=resolve})})
  const pending=h.run('pickMeetPoint()')
  await tick()
  h.run('toConfirm()')
  assert.equal(h.run('s.value'),2)
  await h.run('pickCity()')
  finish(found('大理'))
  await pending
  assert.equal(h.run('city.value'),'青岛')
  assert.equal(h.run('meet.value'),null)
  assert.equal(h.run('place.value'),'')
  assert.equal(h.run('checkingCity.value'),false)
})
test('先选点后重新选择、清除、切账号或离开，晚到的城市结果不覆盖当前草稿',async()=>{
  for(const action of ['pickMeetPoint()','meet.value=null','experience.account.id=11','exit']){
    let finish
    const h=await form({apiLocateCity:()=>finish?found('青岛'):new Promise(resolve=>{finish=resolve})})
    const first=h.run('pickMeetPoint()')
    await tick()
    if(action==='exit')h.hooks.unload()
    else await h.run(action)
    finish(found('大理'))
    await first
    assert.equal(h.run('city.value'),action==='pickMeetPoint()'?'青岛':'平潭')
    assert.equal(h.run('checkingCity.value'),false)
  }
})
test('编辑不自动换城市，已有报名且禁止改安排时保持原来的集合地点',async()=>{
  let calls=0
  const h=await form({apiLocateCity:()=>{calls++;return found('大理')}})
  h.run("m.value={activityId:9,status:'open',hasSignups:true,arrangementEditable:false,city:'平潭',place:'书店'};editActivity()")
  await h.run('pickMeetPoint()')
  await h.run('pickCity()')
  assert.equal(h.run('city.value'),'平潭')
  assert.equal(h.run('place.value'),'书店')
  h.run('m.value.arrangementEditable=true')
  await h.run('pickMeetPoint()')
  assert.equal(h.run('city.value'),'平潭')
  assert.equal(h.run('meet.value.latitude'),point.latitude)
  assert.equal(calls,0)
})
