import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8')
const template=await read('components/k-reply-reminder/k-reply-reminder.vue')
const code=template.split('<script setup>')[1].split('</script>')[0].replace(/^import .+$/gm,'')
const core=await read('common/subscription-core.js')
const {createSubscriptionController,createRefillPolicy,allowsRefill}=await import('data:text/javascript;base64,'+Buffer.from(core).toString('base64'))
const flush=async()=>{for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r))}
function fixture({active=true,target="general",fail=false,quota=0,remembered=false,lastIssue='',settings,store={},firstMessage=false,limit=1}={}){
 const props={active,target},experience={account:{id:42}},events={},calls=[],dialogs=[],confirm=[]
 let tickets=0,saved=false
 const payload=()=>({enabled:true,firstMessage,quota,limit,lastIssue,rows:[{templateId:'chat',bizKey:'care_reply',quota}]})
 const ref=v=>({value:v})
 const refillState=ref({enabled:true,selected:[],remembered:{},paused:[]})
 const policy=createRefillPolicy({account:()=>experience.account.id,read:id=>store[id],
   write:(id,v)=>{store[id]=v},settings:async()=>settings,changed:s=>{refillState.value=s}})
 if(settings)policy.refresh()
 const api={
   refillState,allowsRefill,
   setTimeout:(cb,ms)=>{events.timeout=cb;events.ms=ms;return 1},clearTimeout:()=>events.timeout=null,
   wx:{openSetting:opts=>{events.settings=opts}},
   defineExpose:methods=>Object.assign(events,methods),
   noteReplyTarget:target=>{events.room=target},
   refill:settings?policy:{can:(id,key)=>remembered && id==='chat' && key==='reply:'+target,record:()=>{},pause:()=>{remembered=false}},
   defineProps:()=>props,ref,shallowRef:ref,computed:f=>({get value(){return f()}}),experience,
   getSessionRevision:()=>0,createSubscriptionController,watch:(fn,cb)=>{events.show=cb;cb()},
   onBeforeUnmount:fn=>events.dispose=fn,clearInterval:()=>events.timer=null,setInterval:fn=>{events.timer=fn;return 1},
   uni:{requestSubscribeMessage:o=>dialogs.push(o),showModal:o=>confirm.push(o)},
   get:async path=>{assert.equal(path,'/app/care/reminders');return {data:payload()}},
   post:async(path,body)=>{
     assert.ok(path.startsWith('/app/care/reply-reminders/'+props.target+'/')); calls.push({path,body})
     if(path.endsWith('/prepare'))return {data:{...payload(),ticket:quota>=limit?'':'ticket-'+(++tickets),expiresIn:600}}
     if(path.endsWith('/stop')){quota=0;return {data:payload()}}
     assert.equal(path,'/app/care/reply-reminders/'+props.target+'/accept')
     if(fail){fail=false;throw new Error('offline')}
     const accepted=+(body.results.chat==='accept')
     if(accepted)quota++
     saved=true
     return {data:{...payload(),accepted}}
   }
 }
 const view=vm.runInNewContext(code+'\n;({act,label,hint,state,subscribed,lastIssue,quota,showSettings,openSettings})',api)
 return {...view,events,calls,dialogs,confirm,props,experience,policy,saved:()=>saved,consume:()=>quota--,created:()=>{firstMessage=false;props.lastId=1}}
}
for(const target of ['general','booking-16']) {
 test(target+' 首次正常发送只询问一次，换会话、跳过、拒绝和微信未记住都不重弹',async()=>{
   for(const answer of ['skip','reject','accept','cancel']){
     const store={},settings={mainSwitch:true,itemSettings:{}}
     const a=fixture({target,settings,firstMessage:true,store});await flush()
     assert.equal(a.dialogs.length,0)
     assert.equal(a.label.value,'跳过提醒')
     assert.match(a.hint.value,/总是保持以上选择/)
     if(answer==='skip')a.act()
     const sent=a.events.topUp()
     assert.equal(a.dialogs.length,answer==='skip'?0:1)
     if(answer!=='skip'){
       a.created();sent(true)
       if(answer==='cancel')a.dialogs[0].fail({errCode:-1})
       else a.dialogs[0].success({chat:answer})
       await flush()
       if(answer==='accept'){a.consume();await a.events.timer();await flush()}
       a.events.topUp()
       assert.equal(a.dialogs.length,1)
     }
     const b=fixture({target:'booking-87',settings,firstMessage:true,store});await flush()
     b.events.topUp()
     assert.equal(b.dialogs.length,0)
   }
 })
 test(target+' 每次发送最多补一条，剩余 1 到 4 次仍能补，满 5 次暂停并可随时取消',async()=>{
   const settings={mainSwitch:true,itemSettings:{chat:'accept'}}
   const a=fixture({target,settings,firstMessage:true,limit:5});await flush()
   assert.equal(a.label.value,'跳过提醒')
   for(let i=0;i<5;i++){
     const sent=a.events.topUp();a.events.topUp()
     assert.equal(a.dialogs.length,i+1)
     if(!i){a.created();sent(true)}
     a.dialogs[i].success({chat:'accept'});await flush()
     assert.equal(a.quota.value,i+1)
     assert.equal(a.label.value,'取消提醒')
   }
   a.events.topUp()
   assert.equal(a.dialogs.length,5)
   a.consume();await a.events.timer();await flush()
   a.events.topUp()
   assert.equal(a.dialogs.length,6)
   a.dialogs[5].success({chat:'accept'});await flush()
   const accepts=a.calls.filter(c=>c.path.endsWith('/accept'))
   assert.equal(new Set(accepts.map(c=>c.body.ticket)).size,6)
   a.act();await a.confirm[0].success({confirm:true});a.events.topUp()
   assert.equal(a.quota.value,0)
   assert.equal(a.dialogs.length,6)
 })
 test(target+' 首次发送前可选订阅，点发送才申请，先获授权或先建会话均只保存一次',async()=>{
   for(const authFirst of [true,false]){
     const a=fixture({target,firstMessage:true});await flush()
     assert.equal(a.label.value,'发送时订阅')
     assert.equal(a.events.room,undefined)
     a.events.topUp();assert.equal(a.dialogs.length,0)
     a.act();assert.equal(a.label.value,'取消补充');assert.equal(a.dialogs.length,0)
     const finish=a.events.topUp()
     assert.equal(a.dialogs.length,1)
     const grant=()=>a.dialogs[0].success({chat:'accept'})
     if(authFirst)grant()
     await flush()
     assert.equal(a.saved(),false)
     a.created();finish(true)
     if(!authFirst)grant()
     await flush()
     assert.equal(a.events.room,target)
     assert.equal(a.quota.value,1)
     assert.equal(a.calls.filter(c=>c.path.endsWith('/accept')).length,1)
     a.consume()
     a.events.show([true,target,42,2],[true,target,42,1]);await flush()
     assert.equal(a.quota.value,0)
     assert.equal(a.dialogs.length,1)
   }
 })
 test(target+' 已记住客服回复偏好时为新会话单独申请，关闭/拒绝/跳过后仅有接待端授权均不触发',async()=>{
   const prior=target==='general'?'reply:booking-16':'reply:general'
   const settings={mainSwitch:true,itemSettings:{chat:'accept'}}
   for(const [selected,paused,can] of [[[prior+'/chat'],[],true],[['care/chat'],[],false],[[prior+'/chat'],[prior],false],[[prior+'/chat'],['reply:'+target],false]]){
     const a=fixture({target,settings,firstMessage:true,store:{42:{selected,paused,prompted:['guest']}}})
     await flush()
     assert.equal(a.dialogs.length,0)
     const sent=a.events.topUp()
     assert.equal(a.dialogs.length,+can)
     if(!can)continue
     a.dialogs[0].success({chat:'accept'});a.created();sent(true);await flush()
     assert.equal(a.quota.value,1)
     assert.equal(a.calls[1].path,'/app/care/reply-reminders/'+target+'/accept')
   }
 })
 test(target+' 首次发送失败或授权期间切换账号、切换门店，绝不写入其他咨询',async()=>{
   for(const action of ['failed','user','room']){
     const a=fixture({target,firstMessage:true,remembered:true});await flush()
     const sent=a.events.topUp()
     a.dialogs[0].success({chat:'accept'})
     if(action==='user')a.experience.account.id=16
     if(action==='room')a.props.target='booking-38'
     sent(action!=='failed');await flush()
     assert.equal(a.saved(),false)
     if(action==='failed')assert.match(a.hint.value,/未确认/)
   }
 })
}
for(const target of ['general','booking-16']) test(target+' 聊天内首次单独允许，用完后仅点击发送才补回一次',async()=>{
 const settings={mainSwitch:true,itemSettings:{chat:'accept'}},store={}
 const a=fixture({target,settings,store});await flush()
 assert.equal(a.dialogs.length,0)
 a.events.topUp();a.dialogs[0].success({chat:'accept'});await flush()
 assert.equal(a.quota.value,1)
 assert.deepEqual(store[42].selected,['reply:'+target+'/chat'])
 for(const key of ['care','reply:booking-22',''])assert.equal(a.policy.can('chat',key),false)
 a.events.topUp();assert.equal(a.dialogs.length,1)
 a.consume();a.events.timer();await flush()
 assert.equal(a.quota.value,0);assert.match(a.hint.value,/发送/);assert.equal(a.dialogs.length,1)
 a.events.dispose()
 const b=fixture({target,settings,store});await flush()
 assert.equal(b.dialogs.length,0)
 b.events.topUp();b.events.topUp();assert.equal(b.dialogs.length,1)
 b.dialogs[0].success({chat:'accept'});await flush()
 assert.equal(b.quota.value,1)
 b.act();await b.confirm[0].success({confirm:true});b.events.topUp()
 assert.equal(b.dialogs.length,1);assert.equal(b.quota.value,0)
})
test('微信未记住、设置拒绝、总开关关闭、本机暂停或切换账号都不补充',async()=>{
 for(const settings of [{mainSwitch:true},{mainSwitch:true,itemSettings:{chat:'reject'}},{mainSwitch:false,itemSettings:{chat:'accept'}},{mainSwitch:true,itemSettings:{chat:'accept'},off:true}]){
  const a=fixture({settings,store:{42:{prompted:['guest']},7:{prompted:['guest']}}});await flush();a.act();a.dialogs[0].success({chat:'accept'});await flush()
  if(settings.off)await a.policy.toggle(false)
  a.consume();a.events.timer();await flush()
  a.events.topUp();assert.equal(a.dialogs.length,1)
  a.experience.account.id=7;a.events.show();await flush();a.events.topUp();assert.equal(a.dialogs.length,1)
 }
})
test('无回调可重新订阅，迟到的旧授权不写入，离开清理计时器',async()=>{
 const a=fixture();await flush();a.act()
 assert.equal(a.label.value,'授权中');assert.equal(a.events.ms,45000)
 a.events.timeout();await flush();assert.match(a.hint.value,/未返回/);assert.equal(a.label.value,'订阅 1 次')
 a.act();a.dialogs[0].success({chat:'accept'});await flush();assert.equal(a.saved(),false)
 a.dialogs[1].success({chat:'accept'});await flush()
 assert.equal(a.quota.value,1);assert.equal(a.events.timeout,null)
 const b=fixture();await flush();b.act();b.events.dispose();assert.equal(b.events.timeout,null)
})
test('关闭或拒绝后可查看微信设置，设置返回不增加次数，手动允许后生效',async()=>{
 for(const reason of ['reject','off','ban']){
  const settings={mainSwitch:true,itemSettings:{chat:'reject'}}
  const a=fixture({settings});await flush();a.act()
  if(reason==='off')a.dialogs[0].fail({errCode:20004})
  else a.dialogs[0].success({chat:reason})
  await flush();assert.equal(a.showSettings.value,true)
  a.openSettings();assert.equal(a.events.settings.withSubscriptions,true)
  settings.itemSettings.chat='accept';a.events.settings.success();await flush()
  assert.equal(a.quota.value,0);assert.equal(a.dialogs.length,1)
  a.act();a.dialogs[1].success({chat:'accept'});await flush()
  assert.equal(a.quota.value,1);assert.equal(a.showSettings.value,false)
 }
})
test('no automatic subscription on load, visibility changes, or empty chat',async()=>{
 const a=fixture({active:false});await flush();a.act();assert.equal(a.calls.length,0)
 a.props.active=true;a.events.show();await flush()
 assert.equal(a.label.value,'订阅 1 次')
 a.props.active=false;a.events.show();a.act()
 assert.equal(a.dialogs.length,0);assert.equal(a.calls.length,1)
 const b=fixture({target:''});await flush();b.act();assert.equal(b.calls.length,0)
})
for(const target of ['general','booking-16'])test(target+' 使用时按会话补充，主动取消后保持关闭',async()=>{
 const a=fixture({target,remembered:true});await flush()
 assert.equal(a.events.room,target);assert.equal(a.dialogs.length,0)
 a.events.topUp();a.events.topUp();assert.equal(a.dialogs.length,1)
 a.dialogs[0].success({chat:'accept'});await flush()
 assert.equal(a.subscribed.value,true)
 a.events.topUp();assert.equal(a.dialogs.length,1)
 a.act();await a.confirm[0].success({confirm:true})
 a.events.topUp();assert.equal(a.dialogs.length,1)
 const off=fixture({target});await flush();off.events.topUp();assert.equal(off.dialogs.length,0)
 const b=fixture({target,remembered:true});await flush();b.props.target='booking-37'
 b.events.topUp();assert.equal(b.dialogs.length,0)
})
for (const target of ['general','booking-16']) test(target+' one click, single request, cancel or keep only this conversation',async()=>{
 const a=fixture({target});await flush()
 assert.equal(a.dialogs.length,0)
 a.act();a.act();assert.equal(a.dialogs.length,1)
 a.dialogs[0].success({chat:'accept',other:'accept'});await flush()
 assert.equal(JSON.stringify(a.calls[1].body),'{"ticket":"ticket-1","results":{"chat":"accept"}}')
 assert.equal(a.calls[1].path,'/app/care/reply-reminders/'+target+'/accept')
 assert.equal(a.subscribed.value,true);assert.equal(a.label.value,'取消提醒')
 a.act();await a.confirm[0].success({confirm:false});assert.equal(a.subscribed.value,true)
 a.act();await a.confirm[1].success({confirm:true})
 assert.equal(a.label.value,'订阅 1 次')
 assert.equal(a.dialogs.length,1);assert.equal(a.calls.filter(c=>c.path.endsWith('/stop')).length,1)
})
test('decline, filtered template and disabled notifications do not show an active grant',async()=>{
 for(const result of ['reject','filter','off']){
  const a=fixture();await flush();a.act()
  if(result==='off')a.dialogs[0].fail({errCode:20004})
  else a.dialogs[0].success({chat:result})
  await flush();assert.equal(a.subscribed.value,false)
  assert.match(a.hint.value,/未订阅|暂未开放|开启订阅/)
 }
})
test('no delayed accept or cancel on a different account or a different room',async()=>{
 for(const change of [a=>a.props.target='booking-82',a=>a.experience.account.id=7]){
  const a=fixture();await flush();a.act();change(a);a.events.show()
  a.dialogs[0].success({chat:'accept'});await flush();assert.equal(a.saved(),false)
  const b=fixture({quota:1});await flush();b.act();change(b);b.events.show()
  await b.confirm[0].success({confirm:true});assert.equal(b.calls.some(c=>c.path.endsWith('/stop')),false)
 }
})
test('retry saves the original receipt without a second WeChat dialog',async()=>{
 const a=fixture({fail:true});await flush();a.act();a.dialogs[0].success({chat:'accept'});await flush()
 assert.equal(a.label.value,'重试保存');await a.act();await flush()
 assert.equal(a.subscribed.value,true);assert.equal(a.dialogs.length,1)
 assert.equal(a.calls[1].body.ticket,a.calls[2].body.ticket)
})
test('dispose prevents a late grant and clears the refresh timer',async()=>{
 const a=fixture();await flush();a.act();a.events.dispose()
 a.dialogs[0].success({chat:'accept'});await flush()
 assert.equal(a.saved(),false);assert.equal(a.events.timer,null)
})
for(const target of ['general','booking-16'])test(target+' 本次会话剩余次数、耗尽和最近发送异常',async()=>{
 const a=fixture({target,quota:1});await flush()
 assert.equal(a.quota.value,1)
 a.consume();await a.events.timer();await flush()
 assert.equal(a.quota.value,0);assert.equal(a.label.value,'订阅 1 次')
 assert.equal(a.dialogs.length,0)
 const b=fixture({target,lastIssue:'微信未允许上次提醒，请检查订阅设置后重新订阅'})
 await flush();assert.match(b.lastIssue.value,/微信未允许/)
 assert.equal(b.dialogs.length,0)
 b.events.dispose();assert.equal(b.lastIssue.value,'')
})
