import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import * as form from '../pages/host/store-change-form.js'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const require=createRequire(import.meta.url)
const vue=require('vue')
const page=read('pages/host/store-changes.vue')
const script=require('@vue/compiler-sfc').parse(page).descriptor.scriptSetup.content.replace(/^import .*$/gm,'')
const plain=o=>JSON.parse(JSON.stringify(o))
const pending={changeId:73,jobId:41,targetName:'前台',changes:{title:'接待'},previous:{title:'前台'}}
function setup(role='merchant',{store=11,rows=[],confirm=true}={}) {
  const calls=[],notes=[],life={}
  const account={id:5}
  const board={storeName:'门店甲',jobs:[{jobId:41,title:'前台',jobType:'parttime',status:'published'}],
    pending:rows,history:{rows:[],pageNum:1,hasMore:false},hasReviewer:true}
  const context={...vue,...form,
    onLoad:f=>life.load=f,onShow:f=>life.show=f,onUnload:f=>life.unload=f,onPullDownRefresh:f=>life.pull=f,
    ensureSession:async()=>{},experience:{account},currentStaffStore:vue.ref({roleCode:role,storeId:store}),getSessionRevision:()=>1,
    uni:{pageScrollTo(){},stopPullDownRefresh(){}},toast:x=>notes.push(x),confirm:async()=>confirm,prompt:async()=>'请补充',errText:e=>e.message,
    get:async url=>{
      calls.push(['get',url])
      if(url.endsWith(role))return {data:[{storeId:11,storeName:'门店甲'}]}
      if(url.endsWith('/edit/41'))return {data:{values:{title:'前台'},hasReviewer:true}}
      if(url.endsWith('/edit/0'))return {data:{values:{storeName:'门店甲'},hasReviewer:true}}
      return {data:board}
    },
    post:async (url,body)=>{calls.push(['post',url,plain(body)]);return {data:{state:role==='merchant'?'pending':'direct',hasReviewer:true}}}
  }
  const p=vm.runInNewContext(script+'\n;({reload,board,edit,decide,submit,editor,tab,draft,reason,error,storeId,role,pending})',context)
  const load=async(q={})=>{life.load({role,storeId:store,...q});await p.reload()}
  return {...p,load,calls,life,account,notes,posts:()=>calls.filter(a=>a[0]==='post')}
}
test('店家点我的需求中的已上架岗位，双击只提交一份申请，参数不能改门店和绑定',async()=>{
  const h=setup()
  await h.load({jobId:'41'})
  assert.equal(h.editor.value,true)
  h.draft.value.title='民宿前台'
  h.draft.value.hostUserId=123
  h.reason.value='更正名称'
  await Promise.all([h.submit(),h.submit()])
  assert.deepEqual(h.posts(),[['post','/app/staff/store-changes/merchant/11/edit/41',
    {reason:'更正名称',seen:{title:'前台'},changes:{title:'民宿前台'}}]])
  assert.equal(h.editor.value,false)
})
test('新申请若已有待审则展示原申请，店家能撤回',async()=>{
  const h=setup('merchant',{rows:[pending]})
  await h.load({jobId:41})
  assert.equal(h.tab.value,'pending')
  assert.equal(h.editor.value,false)
  assert.equal(h.pending.value[0].diff[0].after,'接待')
  await h.decide(pending,'withdraw')
  assert.deepEqual(h.posts()[0].slice(1),['/app/staff/store-changes/merchant/11/review/73',{action:'withdraw',reason:''}])
})
test('城市鼠退回要写原因，直接改本店需给出原因，取消确认不提交',async()=>{
  const h=setup('manager',{rows:[pending]})
  await h.load()
  await h.decide(pending,'reject')
  assert.equal(h.posts()[0][2].reason,'请补充')
  await h.edit(0)
  h.draft.value.storeName='新店名'
  await h.submit()
  assert.equal(h.posts().length,1)
  h.reason.value='核实名称'
  await h.submit()
  assert.equal(h.posts()[1][1],'/app/staff/store-changes/manager/11/edit/0')
  const s=setup('manager',{confirm:false})
  await s.load()
  await s.decide(pending,'approve')
  assert.equal(s.posts().length,0)
})
test('跨店链接、角色不匹配、换账号时均不会提交到其他门店',async()=>{
  for(const arg of [{storeId:9},{role:'manager'}]){
    const h=setup()
    await h.load(arg)
    assert.ok(h.error.value)
    assert.equal(h.board.value,null)
  }
  const t=setup()
  await t.load({jobId:41})
  t.account.id=6
  t.draft.value.title='民宿前台';t.reason.value='修正'
  await t.submit()
  assert.equal(t.posts().length,0)
})
test('校验门店、照片和岗位文案，不向接口发送未修改项',()=>{
  assert.throws(()=>form.editPayload(false,{},{contactPhone:'123'},'电话变更'))
  assert.throws(()=>form.editPayload(true,{images:'["a"]'},{images:''},'移除'))
  assert.throws(()=>form.editPayload(true,{title:'旧标题'},{title:'新'.repeat(31)},'名称变更'))
  assert.throws(()=>form.editPayload(false,{storeName:'原'},{storeName:'原'},'无效改动'))
  assert.throws(()=>form.editPayload(false,{},{intro:'介绍'},'  '))
  assert.deepEqual(form.editPayload(false,{storeName:'甲',address:'旧'},{storeName:'甲',address:'新'},'门牌调整').seen,{address:'旧'})
})
test('店家工作台、需求详情、岗位卡片、城市鼠工作台和新页面路由接通',()=>{
  for(const file of ['components/k-merchant-work','merchant-request','jobs','business'])
    assert.ok(read('pages/staff/'+file+'.vue').includes('/pages/host/store-changes?role='),file)
  assert.ok(JSON.parse(read('pages.json')).subPackages.find(p=>p.root==='pages/host').pages.some(p=>p.path==='store-changes'))
})
