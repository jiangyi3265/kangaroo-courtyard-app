import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8')
const template=await read('components/k-care-reminder/k-care-reminder.vue')
const code=template.split('<script setup>')[1].split('</script>')[0].replace(/^import .+$/gm,'')
const core=await read('common/subscription-core.js')
const {createSubscriptionController,createRefillPolicy}=await import('data:text/javascript;base64,'+Buffer.from(core).toString('base64'))
const flush=async()=>{for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r))}
function fixture({active=true,fail=false,quota=0,remembered=false,groupCodes=false,expandCities=false,policy,pref}={}){
 const props={active,groupCodes,expandCities},experience={account:{id:42}},events={},calls=[],dialogs=[],confirm=[]
 let tickets=0,saved=false
 const url=groupCodes?'/app/care/region-reminders':'/app/care/reminders'
 const id=groupCodes?'task':'chat'
 const payload=()=>({enabled:true,general:true,booking:true,quota,limit:5,
   ...(groupCodes?{today:'2026-12-24',cities:[{cityId:24,name:'青岛',expiry:'2026-12-24'}]}:{}),
   rows:[{templateId:id,bizKey:groupCodes?'region_group_due':'care_inbox',quota}]})
 const ref=v=>({value:v})
 const api={
   defineExpose:methods=>Object.assign(events,methods),
   refillState:pref||ref({enabled:true,remembered:remembered?{chat:'accept'}:{}}),
   setTimeout:cb=>{events.timeout=cb;return 1},clearTimeout:()=>events.timeout=null,
   refill:policy||{can:(id,key)=>remembered && id==='chat' && key==='care',record:()=>{},pause:()=>{remembered=false}},
   defineProps:()=>props,ref,shallowRef:ref,computed:f=>({get value(){return f()}}),experience,
   getSessionRevision:()=>0,createSubscriptionController,watch:(fn,cb)=>{events.show=cb;cb()},
   onBeforeUnmount:fn=>events.dispose=fn,clearInterval:()=>events.timer=null,setInterval:fn=>{events.timer=fn;return 1},
   uni:{requestSubscribeMessage:o=>dialogs.push(o),showModal:o=>confirm.push(o)},
   get:async path=>{assert.equal(path,url);return {data:payload()}},
   post:async(path,body)=>{
     calls.push({path,body})
     if(path.endsWith('/prepare'))return {data:{...payload(),ticket:'ticket-'+(++tickets),expiresIn:600}}
     if(path.endsWith('/stop')){quota=0;return {data:payload()}}
     assert.equal(path,url+'/accept')
     if(fail){fail=false;throw new Error('offline')}
     const accepted=+(body.results[id]==='accept')
     if(accepted)quota++
     saved=true
     return {data:{...payload(),accepted}}
   }
 }
 const view=vm.runInNewContext(code+'\n;({action,subscribe,stop,skip,s,hint,quota,full,cities,expanded,loaded})',api)
 return {...view,events,calls,dialogs,confirm,props,experience,saved:()=>saved,consume:()=>quota--}
}
test('工作台只在主动操作时首次询问，跳过或拒绝后返回工作台不重弹，微信记住才自动补',async()=>{
  for(const choice of ['skip','reject','accept','remember']){
    let cache
    const pref={}
    function visit(){
      const policy=createRefillPolicy({account:()=>42,read:()=>cache,write:(_,v)=>cache=v,changed:p=>pref.value=p,
        settings:async()=>({mainSwitch:true,itemSettings:choice==='remember'&&cache?{chat:'accept'}:{}})})
      return fixture({policy,pref})
    }
    const a=visit();await flush()
    await a.events.timer();assert.equal(a.dialogs.length,0)
    assert.match(a.hint.value,/总是保持以上选择/)
    if(choice==='skip')a.skip()
    a.events.topUp()
    if(choice==='skip')assert.equal(a.dialogs.length,0)
    else{
      assert.equal(a.dialogs.length,1)
      a.dialogs[0].success({chat:choice==='reject'?'reject':'accept'});await flush()
    }
    a.events.dispose()
    const b=visit();await flush()
    b.events.topUp()
    assert.equal(b.dialogs.length,choice==='remember'?1:0)
  }
})
test('工作台手动同意后只为新咨询补充，不能给住客或群码补充',async()=>{
  let prefs
  const policy=createRefillPolicy({account:()=>42,read:()=>prefs,write:(_,v)=>{prefs=v},changed(){},
    settings:async()=>({mainSwitch:true,itemSettings:{chat:'accept'}})})
  const a=fixture({policy});await flush();a.subscribe();a.dialogs[0].success({chat:'accept'});await flush()
  assert.deepEqual(prefs.selected,['care/chat'])
  assert.equal(policy.can('chat','reply:general'),false)
  a.consume();await a.events.timer();await flush();a.events.topUp()
  assert.equal(a.dialogs.length,2)
  const b=fixture({policy,groupCodes:true});await flush()
  b.events.topUp();assert.equal(b.dialogs.length,0)
})
test('inactive user never requests preparation or consent',async()=>{
 const a=fixture({active:false});await flush();a.subscribe();assert.equal(a.calls.length,0);assert.equal(a.dialogs.length,0)
})
test('客服可见勾选说明，微信拒绝、系统关闭、超时后不再自动请求',async()=>{
 const fresh=fixture();await flush()
 assert.match(fresh.hint.value,/总是保持以上选择/)
 for(const reason of ['reject','off','timeout']){
   const a=fixture({remembered:true});await flush()
   assert.match(a.hint.value,/点开咨询或回复/)
   a.events.topUp()
   if(reason==='off')a.dialogs[0].fail({errCode:20004})
   else if(reason==='timeout')a.events.timeout()
   else a.dialogs[0].success({chat:'reject'})
   await flush()
   a.events.topUp();assert.equal(a.dialogs.length,1)
   a.dialogs[0].success({chat:'accept'});await flush()
   assert.equal(a.quota.value,0)
 }
})
test('客服在主动打开及每次回复时按记住的选择补一次，订满暂停，消耗后恢复，关闭后不再补',async()=>{
 const off=fixture();await flush();off.events.topUp();assert.equal(off.dialogs.length,0)
 const a=fixture({remembered:true});await flush()
 await a.events.timer();assert.equal(a.dialogs.length,0)
 a.events.topUp();a.events.topUp();assert.equal(a.dialogs.length,1)
 a.dialogs[0].success({chat:'accept'});await flush();assert.equal(a.quota.value,1)
 for(let i=1;i<5;i++){
   a.events.topUp();assert.equal(a.dialogs.length,i+1)
   a.dialogs[i].success({chat:'accept'});await flush()
 }
 a.events.topUp();assert.equal(a.dialogs.length,5)
 a.consume();await a.events.show([true,42,19],[true,42,18]);await flush()
 a.events.topUp();assert.equal(a.dialogs.length,6)
 assert.equal(new Set(a.calls.filter(c=>c.path.endsWith('/accept')).map(c=>c.body.ticket)).size,5)
 const b=fixture({quota:1,remembered:true});await flush()
 b.stop();await b.confirm[0].success({confirm:true});b.events.topUp();assert.equal(b.dialogs.length,0)
})
test('manual tap asks only for chat and is single-flight, consumes a single receipt',async()=>{
 const a=fixture();await flush();assert.equal(a.dialogs.length,0)
 a.subscribe();a.subscribe();assert.equal(a.dialogs.length,1);assert.equal(a.dialogs[0].tmplIds.join(','),'chat')
 a.dialogs[0].success({chat:'accept',other:'accept'});await flush()
 assert.equal(a.quota.value,1);assert.equal(JSON.stringify(a.calls[1].body),'{"ticket":"ticket-1","results":{"chat":"accept"}}')
 assert.equal(a.action.value,'再订 1 条')
 a.consume();await a.events.timer();assert.equal(a.action.value,'订阅 1 条')
})
test('denial and system notification disabled are not displayed as saved consent',async()=>{
 const a=fixture();await flush();a.subscribe();a.dialogs[0].success({chat:'reject'});await flush()
 assert.equal(a.quota.value,0);assert.match(a.hint.value,/没有新增授权/)
 a.subscribe();a.dialogs[1].fail({errCode:20004});await flush();assert.match(a.hint.value,/设置/)
})
test('switching accounts discards the previous dialog',async()=>{
 const a=fixture();await flush();a.subscribe();a.experience.account.id=55;a.events.show()
 a.dialogs[0].success({chat:'accept'});await flush();assert.equal(a.saved(),false)
})
test('resuming after WeChat UI keeps the response, and failed saves retry without prompting again',async()=>{
 const a=fixture({fail:true});await flush();a.subscribe();a.props.active=false;a.events.show()
 a.dialogs[0].success({chat:'accept'});await flush();a.props.active=true;a.events.show()
 assert.equal(a.action.value,'重试保存');a.subscribe();await flush();assert.equal(a.quota.value,1)
 assert.equal(a.dialogs.length,1);assert.equal(a.calls[1].body.ticket,a.calls[2].body.ticket)
})
test('full quota and opt-out confirmation',async()=>{
 const a=fixture({quota:5});await flush();a.subscribe();assert.equal(a.dialogs.length,0);assert.equal(a.full.value,true)
 a.stop();await a.confirm[0].success({confirm:false});assert.equal(a.quota.value,5)
 a.stop();await a.confirm[1].success({confirm:true});assert.equal(a.quota.value,0);assert.match(a.hint.value,/已关闭/)
 a.events.dispose();assert.equal(a.events.timer,null)
})

test('群码提醒只走独立授权，打开通知或查看咨询不会消耗次数',async()=>{
 const a=fixture({groupCodes:true,expandCities:true,remembered:true})
 await flush()
 assert.equal(a.calls[0].path,'/app/care/region-reminders/prepare')
 assert.equal(a.expanded.value,true)
 assert.equal(a.cities.value[0].name,'青岛')
 assert.equal(a.dialogs.length,0)
 a.events.topUp()
 assert.equal(a.dialogs.length,0)
 a.subscribe();a.subscribe()
 assert.equal(a.dialogs.length,1)
 assert.deepEqual(Array.from(a.dialogs[0].tmplIds),['task'])
 a.dialogs[0].success({task:'accept',chat:'accept'})
 await flush()
 assert.equal(a.quota.value,1)
 assert.equal(a.calls[1].path,'/app/care/region-reminders/accept')
 assert.deepEqual(Object.keys(a.calls[1].body.results),['task'])
 a.stop();await a.confirm[0].success({confirm:true});await flush()
 assert.equal(a.quota.value,0)
 assert.ok(a.calls.some(x=>x.path==='/app/care/region-reminders/stop'))
 assert.ok(a.calls.every(x=>x.path.startsWith('/app/care/region-reminders/')))
})
test('群码名单不展示给仅有订房权限的客服，通知落地展开',async()=>{
 const desk=await read('pages/notice/care-desk.vue')
 assert.ok(desk.includes("tabs.value.some(t=>t.key==='general')"))
 assert.ok(desk.includes('v-if="canManageGroups" :group-codes="true"'))
 assert.ok(desk.includes("openGroups.value=q?.panel==='groups'"))
 const a=fixture({groupCodes:true})
 await flush()
 a.subscribe()
 a.dialogs[0].success({task:'reject'})
 await flush()
 assert.equal(a.quota.value,0)
 assert.equal(a.cities.value[0].name,'青岛')
 a.events.dispose()
 assert.equal(a.cities.value.length,0)
})
