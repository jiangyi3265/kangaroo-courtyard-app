import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { allowsRefill, createRefillPolicy, createSubscriptionController, createVisitSubscriptions } from '../common/subscription-core.js'

const require = createRequire(import.meta.url)
const vue = require('vue')
const { parse } = require('@vue/compiler-sfc')
const source = await readFile(new URL('../pages/profile/subscriptions.vue', import.meta.url), 'utf8')
const body = parse(source).descriptor.scriptSetup.content.replace(/^import [^']*? from '[^']+'\s*$/gm, '')
const settle = async () => { await new Promise(r => setImmediate(r)); await vue.nextTick() }
function fixture({ templates = ['a', 'b'], agent = false, target = '', full = [], settings = {}, agentQuota = 0, replyLimit, firstMessage=false } = {}) {
  const experience = vue.reactive({account:{id:17}})
  const scope = () => String(experience.account?.id || '')
  const pref = vue.shallowRef({}), state = vue.shallowRef({})
  const cache = new Map(), wx = { mainSwitch:true, itemSettings:settings }
  const refill = createRefillPolicy({ account:scope, read:id=>cache.get(id), write:(id,p)=>cache.set(id,p),
    settings:async()=>wx, changed:p=>{pref.value=p} })
  const prompts = [], saved = [], dialogs = [], hooks = {}, quotas = {}, special = {}, actions = []
  let seq = 0, fail = false
  for (const t of templates) quotas[t] = full.includes(t) ? 5 : 0
  const care = '/app/care/reminders', reply = '/app/care/reply-reminders/' + target
  special[care] = agentQuota
  special[reply] = 0
  const prepare = async () => ({ enabled:true, ticket:'normal-' + (++seq), expiresIn:600,
    rows:templates.map((id,i)=>({templateId:id, title:'类别'+i, bizKey:'key'+i, quota:quotas[id]})) })
  const request = options => {prompts.push(options)}
  const accept = async data => {
    saved.push(data)
    if(fail){fail=false;throw Error('offline')}
    let accepted = 0
    for(const [key,value] of Object.entries(data.results)) if(value==='accept'){quotas[key]++;accepted++}
    return {...await prepare(), accepted}
  }
  const controller = createVisitSubscriptions({scope,surface:scope,prepare,accept,request,refill,
    changed:s=>{state.value=s},readCursor:()=>'',writeCursor:()=>{}})
  const post = async (path,data) => {
    const addr = path.slice(0,path.lastIndexOf('/'))
    assert.ok(addr===care || addr==='/app/care/reply-reminders/' + target)
    special[addr] ??= 0
    const limit = addr===care?5:replyLimit
    actions.push({path,data})
    const accepted = Number(data.results?.b === 'accept')
    if (path.endsWith('/accept')) special[addr]+=accepted
    if (path.endsWith('/stop')) special[addr]=0
    const quota = special[addr]
    return {data:{enabled:true,quota,limit,firstMessage:addr!==care&&firstMessage,accepted,ticket:quota < (limit||1) ? 'special-' + (++seq) : '',expiresIn:600,
      rows:[{templateId:'b',title:'客服',bizKey:'care',quota}]}}
  }
  const api = { ...vue, experience, subscriptionScope:scope, state, pref, controller, refill,
    currentReplyTarget:()=>target, ensureSession:async()=>{}, createSubscriptionController, allowsRefill,
    get:async path=>{assert.equal(path,'/app/care/access');if(agent==='offline')throw Error('offline');return {data:{general:agent,booking:false}}},
    post, apiSubscribeRevoke:async key=>{quotas[templates[Number(key.slice(3))]]=0},
    onShow:fn=>{hooks.show=fn},onBeforeUnmount:fn=>{hooks.dispose=fn},
    uni:{requestSubscribeMessage:request, showModal:o=>dialogs.push(o)} }
  const panel = vm.runInNewContext(body + '\n;({buttonText,subscribe,rows,stop,resume,toggle,saveAgain,pending,retry,busy,error,available})', api)
  return { ...panel, wx, cache, experience, hooks, prompts, saved, controller, refill, state, pref, quotas, dialogs, actions, care, reply, special,
    setAgent:value=>{agent=value}, setTarget:value=>{target=value},
    offline:()=>{fail=true}, answer:async values=>{prompts.at(-1).success(values);await settle()},
    open:async()=>{await hooks.show();await settle()},
    revisit:async()=>{controller.endVisit();await controller.warm();await settle()} }
}
test('客服回复遵循返回的上限，旧服务上限 1 条，未创建的会话不在订阅页申请',async()=>{
  for(const [replyLimit,firstMessage,max] of [[5,false,5],[undefined,false,1],[5,true,0]]){
    const p=fixture({templates:[],target:'general',firstMessage,replyLimit})
    await p.open()
    for(let i=0;i<max;i++){p.subscribe();await p.answer({b:'accept'})}
    p.subscribe()
    assert.equal(p.prompts.length,max)
    assert.equal(p.special[p.reply],max)
  }
})
test('合并相同模板，超过三组要再次点击，跳过已满，弹窗和回调防重',async()=>{
  const p=fixture({templates:['a','a','b','c','d','e','f'],full:['f']})
  await p.open()
  assert.equal(p.rows.value.length,6)
  assert.equal(p.prompts.length,0)
  assert.equal(p.pending.value,5)
  p.subscribe();p.subscribe()
  assert.equal(p.prompts.length,1)
  assert.deepEqual(p.prompts[0].tmplIds,['a','b','c'])
  await p.answer({a:'accept',b:'reject',c:'ban',d:'accept'})
  await p.answer({a:'accept'})
  assert.equal(p.saved.length,1)
  assert.equal(p.pending.value,2)
  assert.equal(p.buttonText.value,'继续订阅')
  p.subscribe()
  assert.deepEqual(p.prompts.at(-1).tmplIds,['d','e'])
  await p.answer({d:'accept',e:'filter'})
  assert.deepEqual(p.quotas,{a:1,b:0,c:0,d:1,e:0,f:5})
  assert.equal(p.pending.value,1)
  assert.equal(p.state.value.separate,true)
  p.subscribe()
  assert.deepEqual(p.prompts.at(-1).tmplIds,['e'])
  await p.answer({e:'filter'})
  assert.equal(p.pending.value,0)
  assert.equal(p.controller.ask(),false)
})
test('点击订阅未保持选择、记住拒绝、关闭微信总开关、用户停用，均不自动申请',async()=>{
  const p=fixture({templates:['a','b','c'],settings:{b:'reject',c:'accept'}})
  await p.open();p.subscribe();await p.answer({a:'accept',b:'reject',c:'filter'})
  await p.revisit();assert.equal(p.controller.ask(),false)
  p.wx.itemSettings.a='accept';p.wx.mainSwitch=false
  await p.revisit();assert.equal(p.controller.ask(),false)
  p.wx.mainSwitch=true
  p.toggle({detail:{value:false}})
  await p.revisit();assert.equal(p.controller.ask(),false)
  p.toggle({detail:{value:true}});await settle()
  assert.equal(p.controller.ask(),true)
  assert.deepEqual(p.prompts.at(-1).tmplIds,['a'])
  await p.answer({a:'accept'})
  assert.equal(p.controller.ask(),false)
  assert.equal(p.quotas.a,2)
})
test('补充用新回执，余额到 5 停止，微信设置本身不增加余额',async()=>{
  const p=fixture({settings:{a:'accept',b:'accept'}})
  await p.open()
  assert.equal(p.controller.ask(),false)
  p.subscribe();await p.answer({a:'accept',b:'reject'})
  for(let i=0;i<4;i++) {
    await p.revisit()
    assert.equal(p.quotas.a,1+i)
    assert.equal(p.controller.ask(),true)
    assert.deepEqual(p.prompts.at(-1).tmplIds,['a'])
    await p.answer({a:'accept'})
  }
  await p.revisit()
  assert.equal(p.controller.ask(),false)
  assert.equal(new Set(p.saved.map(d=>d.ticket)).size,5)
  assert.deepEqual(p.quotas,{a:5,b:0})
})
test('客服接待、住客咨询与聊天共用模板时，一次允许只计入一处',async()=>{
  const p=fixture({agent:true,target:'booking-18',settings:{a:'accept',b:'accept'}})
  await p.open()
  assert.equal(p.rows.value.length,4)
  p.subscribe();await p.answer({a:'accept',b:'accept'})
  assert.equal(p.quotas.b,1);assert.equal(p.special[p.care],0);assert.equal(p.special[p.reply],0)
  assert.equal(p.buttonText.value,'订阅客服新咨询')
  p.subscribe();await p.answer({b:'accept'})
  assert.equal(p.special[p.care],1);assert.equal(p.special[p.reply],0)
  assert.equal(p.buttonText.value,'订阅最近的订房回复')
  p.subscribe();await p.answer({b:'accept'})
  assert.equal(p.special[p.reply],1);assert.equal(p.quotas.b,1)
  const auth=p.actions.filter(a=>a.path.endsWith('/accept'))
  assert.equal(auth.length,2)
  assert.notEqual(auth[0].data.ticket,auth[1].data.ticket)
  assert.equal(p.pending.value,0)
})
test('在统一页关闭客服提醒后保持停用，不改变个人聊天和其他会话',async()=>{
  const p=fixture({agent:true,target:'general',settings:{b:'accept'}})
  await p.open();p.subscribe();await p.answer({a:'accept',b:'accept'})
  p.subscribe();await p.answer({b:'accept'})
  p.stop(p.rows.value.find(item=>item.key==='care'))
  await p.dialogs[0].success({confirm:true})
  await p.revisit()
  assert.equal(p.refill.can('b','care'),false)
  assert.equal(p.refill.can('b','reply:general'),true)
  assert.equal(p.quotas.b,1)
  assert.equal(p.special[p.care],0)
})
test('断网只重试保存，同一授权不重复；切账号不沿用自动补充和旧回调',async()=>{
  const p=fixture({settings:{a:'accept',b:'accept'}})
  await p.open();p.offline();p.subscribe();await p.answer({a:'accept'})
  assert.equal(p.retry.value,true)
  assert.equal(p.refill.can('a'),false)
  await p.saveAgain();await settle()
  assert.equal(p.prompts.length,1);assert.deepEqual(p.saved[0],p.saved[1])
  assert.equal(p.refill.can('a'),true)
  await p.revisit();p.controller.ask()
  p.experience.account.id=22;await settle();await p.answer({a:'accept'})
  assert.equal(p.saved.length,2)
  assert.equal(p.refill.can('a'),false)
  assert.equal(p.controller.ask(),false)
})
test('读取微信设置失败或返回陈旧信息时，跳过补充',async()=>{
  let done, uid='a', cache={}
  const policy=createRefillPolicy({account:()=>uid,read:id=>cache[id],write:(id,v)=>{cache[id]=v},
    changed(){},settings:()=>new Promise(r=>{done=r})})
  const old=policy.record(['x'],{x:'accept'},'',true)
  const late=done
  uid='b'
  const other=policy.record(['x'],{x:'accept'},'',true)
  done(undefined);await other
  late({mainSwitch:true,itemSettings:{x:'accept'}});await old
  assert.equal(policy.can('x'),false)
})

test('手动关闭一个模板后，给其他提醒补充时不应再次提交刚关闭的模板',async()=>{
  const p=fixture({settings:{a:'accept',b:'accept'}})
  await p.open();p.subscribe();await p.answer({a:'accept',b:'accept'})
  p.stop(p.rows.value.find(r=>r.id==='a'))
  await p.dialogs[0].success({confirm:true})
  p.subscribe()
  assert.deepEqual(p.prompts.at(-1).tmplIds,['b'])
  await p.answer({b:'accept'})
  assert.equal(p.refill.can('a'),false)
  assert.equal(p.quotas.a,0)
  await p.revisit()
  p.resume(p.rows.value.find(r=>r.id==='a'))
  assert.deepEqual(p.prompts.at(-1).tmplIds,['a'])
  await p.answer({a:'accept'})
  assert.equal(p.refill.can('a'),true)
  assert.equal(p.quotas.a,1)
})

test('接待身份无法重新核实时，不沿用上次的客服订阅，个人提醒仍可申请',async()=>{
  const p=fixture({agent:true})
  await p.open()
  assert.ok(p.rows.value.some(row=>row.key==='care'))
  p.setAgent('offline');await p.open()
  assert.equal(p.rows.value.some(row=>row.key==='care'),false)
  p.subscribe();assert.deepEqual(p.prompts[0].tmplIds,['a','b'])
})

test('返回订阅页时只显示当前打开的咨询，不残留上一家店',async()=>{
  const p=fixture({target:'booking-18'})
  await p.open();p.setTarget('general');await p.open()
  assert.deepEqual(Array.from(p.rows.value.filter(r=>r.purpose),r=>r.key),['reply:general'])
  p.subscribe();await p.answer({a:'accept',b:'accept'})
  p.subscribe();await p.answer({b:'accept'})
  assert.equal(p.actions.find(a=>a.path.endsWith('/accept')).path,'/app/care/reply-reminders/general/accept')
  assert.equal(p.special[p.reply],0)
})
