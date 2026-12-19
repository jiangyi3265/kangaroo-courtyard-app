import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {parse,babelParse,compileTemplate,compileScript} from '@vue/compiler-sfc'
import * as vue from 'vue'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const desk='pages/notice/care-chat.vue',guest='pages/stays/booking-chat.vue'
const path='/app/care/rooms/booking/87'
const direct={stayId:12,stayName:'海边小院',operateMode:'direct'}
const rooms=[{roomTypeId:64,typeName:'单人间',bookable:false},{roomTypeId:65,typeName:'海景房',bookable:true}]
const chat={memberNo:802,rows:[{msgId:38,senderRole:'user',content:'请推荐'}]}
const instant=async(url,q)=>{
  if(url==='/app/stay/list')return {data:{rows:[{...direct,stayId:13,operateMode:'managed'},direct,{...direct,stayId:14,operateMode:'partner'}]}}
  if(url==='/app/stay/12/room-types')return {data:rooms}
  if(url===path+'/offer')return {data:{...q,previewKey:'quote1',payFen:12345,payable:true,typeName:rooms[1].typeName,stayName:direct.stayName,basis:'按间计价'}}
  if(url===path)return {data:chat}
  if(url===path+'/agents')return {data:[{memberNo:23}]}
  throw new Error('unexpected GET '+url)
}
function run(file,overrides,actions){
  const {descriptor}=parse(read(file))
  const code=descriptor.scriptSetup.content,nodes=babelParse(code,{sourceType:'module'}).program.body
  const env={}
  for(const n of nodes.filter(n=>n.type==='ImportDeclaration'))for(const i of n.specifiers)env[i.local.name]=()=>{}
  Object.assign(env,vue,{setInterval:()=>0,clearInterval:()=>{},refreshUnread:async()=>{},uni:{showToast(){}},...overrides})
  return vm.runInNewContext(nodes.filter(n=>n.type!=='ImportDeclaration').map(n=>code.slice(n.start,n.end)).join('\n')+'\n'+actions,env)
}
async function deskPage(overrides={},q={id:87,channel:'booking'}){
  const logs=[],writes=[],notices=[],experience={account:{id:44}}
  const ui=read('common/ui.js')
  const shiftDate=vm.runInNewContext(ui.slice(ui.indexOf('export const shiftDate'),ui.indexOf('export const todayCn')).replace('export ','')+'\nshiftDate',{pad2:v=>String(v).padStart(2,'0')})
  let load
  const api=run(desk,{experience,todayCn:()=> '2026-12-25',onLoad:f=>load=f,shiftDate,
    errText:(e,hint)=>e.message||hint,toast:m=>notices.push(m),
    get:async(url,params)=>{logs.push({url,params});return (overrides.get||instant)(url,params)},
    post:async(url,data)=>{
      writes.push({url,data})
      if(overrides.post)return overrides.post(url,data)
      return {data:{...chat,rows:[{msgId:39,senderRole:'agent',offer:{...(await instant(path+'/offer',data)).data}}]}}
    }
  },'visible=true;owner=44;({openPicker,chooseStay,insertStay,options,stay,rooms,checkIn,checkOut,nights,guests,changeDates,draft,quote,previewRoom,sendOffer,picking,pickerHint,rows,load,apply,ready,showTransfer,forwarding,stop,expired,dismiss,agentReminder})')
  load(q)
  await api.apply(chat,false,0)
  return {...api,logs,writes,notices,experience}
}
async function select(page){
  await page.openPicker()
  await page.chooseStay(direct)
  await page.previewRoom(rooms[1])
}
test('订房接待和住客选房卡模板可编译，客服不调用下单或支付',()=>{
  for(const file of [desk,guest]){
    const {descriptor}=parse(read(file))
    assert.deepEqual(compileTemplate({source:descriptor.template.content,filename:file,id:'care'}).errors,[])
    if(file===desk){
      // script setup 同名变量会遮挡原生 picker，导致日期、晚数和人数都不渲染。
      assert.equal(compileScript(descriptor,{id:'care'}).bindings.picker,undefined)
      assert.equal(descriptor.template.content.match(/<picker\b/g).length,3)
    }
  }
  assert.doesNotMatch(read(desk),/requestPayment|stayPay|\/app\/stay\/order/)
})
test('只展示直营房源，发链接填入草稿，非直营、普通咨询和未登录无法选房',async()=>{
  for(const q of [{},{id:87,channel:'general'}]){
    const p=await deskPage({},q)
    await p.openPicker()
    assert.equal(p.logs.length,0)
  }
  const p=await deskPage()
  await p.openPicker()
  assert.equal(p.logs[0].params.operateMode,'direct')
  assert.deepEqual(Array.from(p.options.value,x=>x.stayId),[12])
  p.insertStay({stayId:13})
  assert.equal(p.draft.value,'')
  p.insertStay(direct)
  assert.match(p.draft.value,/\/pages\/stays\/detail\?stayId=12/)
  assert.equal(p.writes.length,0)
  p.experience.account=null
  await p.openPicker()
  assert.equal(p.picking.value,false)
})
test('按北京时间跨年选日期、晚数和人数，不可订房型不核价，确认才发且保留草稿',async()=>{
  const p=await deskPage()
  let attempts=0
  p.agentReminder.value={topUp(){attempts++}}
  p.draft.value='补充说明'
  await p.openPicker()
  await p.chooseStay(direct)
  assert.equal(p.checkOut.value,'2027-01-01')
  for(const [k,value] of [['date','2026-12-26'],['nights','23'],['guests','5']])await p.changeDates(k,{detail:{value}})
  assert.equal(p.nights.value,30)
  assert.equal(p.guests.value,6)
  assert.equal(p.checkOut.value,'2027-01-25')
  await p.previewRoom(rooms[0])
  assert.equal(p.quote.value,null)
  await p.previewRoom(rooms[1])
  const fields={checkIn:'2026-12-26',checkOut:'2027-01-25',guests:6,roomTypeId:65,stayId:12}
  assert.deepEqual({...p.logs.at(-1).params},fields)
  assert.equal(p.quote.value.amount,'123.45')
  assert.equal(p.writes.length,0)
  assert.equal(attempts,0)
  await Promise.all([p.sendOffer(),p.sendOffer()])
  assert.equal(attempts,1)
  assert.equal(p.writes.length,1)
  const {clientId,...body}=p.writes[0].data
  assert.match(clientId,/^[a-z0-9_-]{10,32}$/)
  assert.deepEqual(body,{...fields,kind:'offer',lastId:'38',previewKey:'quote1'})
  assert.equal(p.writes[0].url,path)
  assert.equal(p.picking.value,false)
  assert.equal(p.draft.value,'补充说明')
  assert.match(p.rows.value.at(-1).content,/海景房.*\n.*123\.45/)
})
test('延迟核价遇到改期、转接、切换账号或退出，不再显示或发送旧报价',async()=>{
  for(const action of [p=>p.changeDates('guests',{detail:{value:1}}),p=>p.showTransfer(),p=>{p.experience.account={id:98}},p=>p.stop()]){
    let finish
    const p=await deskPage({get:(u,q)=>u===path+'/offer'?new Promise(resolve=>{finish=()=>resolve(instant(u,q))}):instant(u,q)})
    await p.openPicker()
    await p.chooseStay(direct)
    const request=p.previewRoom(rooms[1])
    await action(p)
    finish();await request
    assert.equal(p.quote.value,null)
    await p.sendOffer()
    assert.equal(p.writes.length,0)
  }
})
test('新消息需要重新核价，库存变化使旧报价失效，失去接待权限清空对话和选房面板',async()=>{
  for(const code of [409,403]){
    const p=await deskPage({post:async()=>{throw {code,message:'已变更'}}})
    await select(p)
    await p.apply({rows:[{msgId:39,senderRole:'user',content:'再等等'}]},false,0)
    assert.equal(p.expired.value,true)
    await p.sendOffer()
    assert.equal(p.writes.length,0)
    await p.previewRoom(rooms[1])
    await p.sendOffer()
    assert.equal(p.writes[0].data.lastId,'39')
    assert.equal(p.quote.value,null)
    if(code===403){
      assert.equal(p.ready.value,false)
      assert.equal(p.rows.value.length,0)
      assert.equal(p.picking.value,false)
    }else assert.equal(p.pickerHint.value,'已变更')
  }
})
test('网络中断重试复用同一发送编号，不能在线付款时预览提示，住客只填咨询',async()=>{
  const p=await deskPage({post:async()=>{throw {code:-1}},get:async(u,q)=>{
    const r=await instant(u,q)
    if(u===path+'/offer')Object.assign(r.data,{payable:false,notice:'暂未开通在线收款'})
    return r
  }})
  await select(p)
  assert.match(p.quote.value.notice,/未开通/)
  await p.sendOffer()
  await p.sendOffer()
  assert.equal(p.writes[0].data.clientId,p.writes[1].data.clientId)
  const nav=[]
  const user=run(guest,{experience:{account:{id:4}},go:url=>nav.push(url),R:{stayPay:'/pay'}},'owner=4;visible=true;available.value=true;({openOffer,draft})')
  const m={msgId:72,senderRole:'agent',offer:{...p.quote.value}}
  user.openOffer(m)
  assert.match(user.draft.value,/海景房/)
  assert.equal(nav.length,0)
  m.offer.payable=true
  user.openOffer(m)
  assert.deepEqual(nav,['/pay?offerMsgId=72&stayId=12&roomTypeId=65&checkIn=2026-12-25&checkOut=2027-01-01&guests=1'])
})
