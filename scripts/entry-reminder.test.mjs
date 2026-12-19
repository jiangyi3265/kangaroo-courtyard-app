import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { createRefillPolicy, createVisitSubscriptions } from '../common/subscription-core.js'

const require = createRequire(import.meta.url)
const vue = require('vue')
const { parse } = require('@vue/compiler-sfc')
const read = name => readFileSync(new URL('../' + name,import.meta.url),'utf8')
const script = parse(read('pages/notice/components/entry-reminder.vue')).descriptor.scriptSetup.content.replace(/^import .*$/gm,'')
const tick = async () => { await new Promise(r=>setImmediate(r)); await vue.nextTick() }
const defaults = [['finance','f'],['community','msg'],['order','o'],['activity','a'],['apply_progress','j'],['work_task','w']]
async function fixture(t, {uid=7, rows=defaults, settings={}, enabled=true, cache=new Map(), mainSwitch=true, slow=false, fail=false}={}) {
  const experience = vue.reactive({mode:'user', account:uid ? {id:uid} : null})
  const id=()=>experience.account?.id
  const scope=()=>id() ? String(id())+experience.mode : ''
  const state=vue.shallowRef({}), pref=vue.shallowRef({})
  const req=[], saved=[], nav=[], notes=[], pending=[]
  const refill=createRefillPolicy({account:id,read:i=>cache.get(i),write:(i,d)=>cache.set(i,d),
    settings:async()=>({mainSwitch,itemSettings:settings}),changed:d=>pref.value=d})
  const controller=createVisitSubscriptions({
    scope,surface:scope,refill, readCursor:()=>'',writeCursor:()=>{},changed:d=>state.value=d,
    prepare:async()=>({enabled,ticket:'one-'+uid,expiresIn:200,rows:rows.map(([bizKey,templateId,quota=0])=>({bizKey,templateId,quota}))}),
    request:o=>req.push(o),accept:async body=>{saved.push(body);if(fail)throw Error('offline');return {accepted:1}}
  })
  const env={...vue, experience,state,pref,subscriptionScope:scope,controller,
    wx:{getSetting:o=>{const done=()=>o.success({subscriptionsSetting:{mainSwitch,itemSettings:settings}}); if(slow)pending.push(done);else done()}},
    uni:{getStorageSync:k=>cache.get(k),setStorageSync:(k,v)=>cache.set(k,v),navigateTo:o=>nav.push(o.url),showToast:o=>notes.push(o.title)}}
  const life=vue.effectScope()
  let dispose
  env.onBeforeUnmount=fn=>dispose=fn
  const page=life.run(()=>vm.runInNewContext(script+'\n;({open,guest,subscribe,close,waiting,labels})',env))
  t.after(()=>{dispose();life.stop()})
  await tick()
  return {...page,controller,cache,state,pref,experience,req,saved,notes,nav,pending,dispose}
}
test('首页提示仅在用户点击时调起微信，按报名面试、活动、订单排序，不捎带客服或其他模板',async t=>{
  const p=await fixture(t)
  assert.equal(p.open.value,true)
  assert.equal(p.labels.value,'报名和面试、活动、订单')
  assert.deepEqual(p.req,[])
  p.subscribe();p.subscribe()
  assert.equal(p.req.length,1);assert.deepEqual([...p.req[0].tmplIds],['j','a','o'])
  p.req[0].success({j:'accept',a:'reject',o:'accept'});await tick()
  assert.equal(p.open.value,false);assert.equal(p.waiting.value,false)
  assert.deepEqual(p.pref.value.selected,['j','o']);assert.deepEqual(p.pref.value.paused,['a'])
  assert.equal(p.saved.length,1)
})
test('游客引导只带去登录，不擅自订阅，回来才显示该账号的真实模板',async t=>{
  const p=await fixture(t,{uid:null})
  assert.equal(p.open.value,true)
  p.subscribe()
  assert.deepEqual(p.nav,['/pages/auth/login']);assert.equal(p.req.length,0)
  p.experience.account={id:8};await tick()
  assert.equal(p.open.value,true);assert.equal(p.guest.value,false)
  assert.equal(p.req.length,0)
})
test('暂不订阅后当日不再弹，不影响另一个账号', async t=>{
  const p=await fixture(t);p.close()
  assert.equal((await fixture(t,{cache:p.cache})).open.value,false)
  assert.equal((await fixture(t,{cache:p.cache,uid:8})).open.value,true)
  assert.equal(p.saved.length,0)
})
test('已有次数、主动关闭、之前拒绝、微信禁用、没有对应模板均不弹',async t=>{
  for(const opts of [{mainSwitch:false},{enabled:false},{rows:[['community','m']]},{rows:defaults.map(([k,id])=>[k,id,1])},
    {settings:{a:'reject',j:'ban',o:'reject'}},{cache:new Map([[7,{closed:['a','o'],paused:['j']} ]])},
    {cache:new Map([[7,{enabled:false}]])}]) {
    const p=await fixture(t,opts)
    assert.equal(p.open.value,false);p.subscribe();assert.equal(p.req.length,0)
  }
})
test('共用模板只申请一次，有余量的项目排除，失败后可在提醒页重试保存',async t=>{
  const p=await fixture(t,{rows:[['activity','x'],['order','o',1],['apply_progress','x']],fail:true})
  assert.equal(p.labels.value,'报名和面试、活动')
  p.subscribe();assert.deepEqual([...p.req[0].tmplIds],['x'])
  p.req[0].success({x:'accept'});await tick()
  assert.equal(p.state.value.retry,true);assert.equal(p.open.value,false)
  assert.match(p.notes[0],/重试/)
})
test('权限回调迟到、账号切换、离开首页均不沿用旧订阅',async t=>{
  const p=await fixture(t,{slow:true})
  p.experience.account={id:8};await tick()
  p.pending[0]();await tick();assert.equal(p.open.value,false)
  p.pending[1]();await tick();assert.equal(p.open.value,true)
  p.experience.account={id:9};p.subscribe();assert.equal(p.req.length,0)
  await tick();p.dispose();p.pending[2]();await tick()
  assert.equal(p.open.value,false)
  assert.equal(p.controller.askEntry(['o'],'7user'),false)
  assert.equal(p.controller.askEntry(['f'],'9user'),false)
})
test('首页等待公告与定位，查看客服回复沿用独立入口',()=>{
  const source=read('pages/home/index.vue')
  assert.match(source,/entryReady && homeVisible.*!noticePopup.show/)
  assert.match(source,/Promise\.all\(\[checkNoticePopup\(\), autoLocateOnce\(\)\]\)/)
  for (const path of ['pages/notice/care-chat.vue','pages/stays/booking-chat.vue']) assert.match(read(path),/<k-reply-reminder/)
})

