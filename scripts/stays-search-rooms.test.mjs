import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { ref, nextTick } from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { stayPayEntry } from '../pages/stays/stays-pay-entry.js'

const source = readFileSync(new URL('../pages/stays/booking-chat.vue',import.meta.url),'utf8')
const { descriptor } = parse(source)
const tick = () => new Promise(resolve => setImmediate(resolve))
const noop = () => {}
const query = {stayId:'22',roomTypeId:'221',checkIn:'2026-12-21',checkOut:'2026-12-28',guests:'2'}
const rooms = [{roomTypeId:221,typeName:'海岛双床房',bookable:true}]

async function guest({params={},lookup=async()=>rooms,available=true}={}) {
  const seen=[],sent=[],toasts=[]
  const deps = {
    ref,nextTick,stayPayEntry,todayCn:()=> '2026-12-17',watch:noop,
    experience:{account:{id:123}},ensureSession:async()=>{},refreshUnread:async()=>{},
    onLoad:fn=>fn({...query,...params}),onShow:noop,onHide:noop,onUnload:noop,setInterval:noop,clearInterval:noop,
    get:async (url, q) => {
      if (url.endsWith('room-types')) { seen.push([url,q]); return {data:await lookup()} }
      return {data:{stayName:'小院甲',rows:[],available}}
    },
    post:async (...args)=>sent.push(args),uni:{showToast:({title})=>toasts.push(title)}
  }
  const script = descriptor.scriptSetup.content.replace(/^import .*$/gm,'')
  const ui = new Function(...Object.keys(deps),script+'\nreturn { start,stop,draft,load }')(...Object.values(deps))
  await ui.start()
  await tick()
  return {...ui,seen,sent,toasts}
}

test('直营咨询页脚本和模板通过编译',()=>{
  const script = compileScript(descriptor,{id:'stay-search'})
  const template = compileTemplate({source:descriptor.template.content,filename:'booking-chat.vue',id:'stay-search',compilerOptions:{bindingMetadata:script.bindings}})
  assert.deepEqual(template.errors,[])
})

test('预填只采信当前房源重新查到的房型，不自动发消息，不重复填入',async()=>{
  const page=await guest({params:{typeName:'假的房型',payFen:'1'}})
  assert.deepEqual(page.seen,[['/app/stay/22/room-types',{checkIn:query.checkIn,checkOut:query.checkOut,guests:2}]])
  assert.equal(page.draft.value,'请帮我确认「小院甲」的海岛双床房，2026-12-21 至 2026-12-28，2人。')
  page.draft.value=''
  await page.load()
  assert.equal(page.draft.value,'')
  assert.equal(page.seen.length,1)
  assert.equal(page.sent.length,0)
})

test('无效日期、其他店房型、满房和客服暂停均不填入',async()=>{
  for(const opts of [{params:{checkOut:'2026-12-23'}},{params:{roomTypeId:1234}},{lookup:async()=>[{...rooms[0],bookable:false}]},{available:false}]){
    const page=await guest(opts)
    assert.equal(page.draft.value,'')
    assert.equal(page.sent.length,0)
  }
})

test('查询中已编辑内容或已离开会话，保留用户输入',async()=>{
  for(const editing of [true,false]){
    let send
    const page=await guest({lookup:()=>new Promise(resolve=>{send=resolve})})
    if(editing) page.draft.value='我想问问'
    else page.stop()
    send(rooms)
    await tick()
    assert.equal(page.draft.value,editing?'我想问问':'')
    assert.equal(page.sent.length,0)
  }
})
