import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {parse,babelParse,compileTemplate} from '@vue/compiler-sfc'
import * as vue from 'vue'
import {careParts,careStickers} from '../common/care-stickers.js'

const general='pages/notice/care-chat',booking='pages/stays/booking-chat',desk='pages/notice/care-desk'
const read=name=>readFileSync(new URL('../'+name+'.vue',import.meta.url),'utf8')
function run(name,extras,actions){
  const code=parse(read(name)).descriptor.scriptSetup.content
  const nodes=babelParse(code,{sourceType:'module'}).program.body
  const env={}
  for(const n of nodes.filter(n=>n.type==='ImportDeclaration'))for(const i of n.specifiers)env[i.local.name]=()=>{}
  Object.assign(env,vue,{experience:{account:{id:5}},setInterval:()=>0,clearInterval:()=>{},setTimeout,clearTimeout,
    refreshUnread:async()=>{},uni:{showToast(){}},R:{},...extras})
  return vm.runInNewContext(nodes.filter(n=>n.type!=='ImportDeclaration').map(n=>code.slice(n.start,n.end)).join('\n')+'\n'+actions,env)
}

test('普通咨询、订房和工作台模板可编译，两个会话都显示自己的微信订阅',()=>{
  for(const name of [general,booking,desk,...['rating','body','stickers'].map(k=>'components/k-care-'+k+'/k-care-'+k)]){
    const {descriptor,errors}=parse(read(name))
    assert.deepEqual(errors,[])
    const result=compileTemplate({source:descriptor.template.content,filename:name+'.vue',id:'care'})
    assert.deepEqual(result.errors,[])
  }
  for(const page of [general,booking]){
    const s=read(page)
    assert.match(s,/<k-reply-reminder [^>]*:active="[^"]*ready[^"]*!login" :last-id="rows.length/)
    assert.doesNotMatch(s,/<k-reply-reminder [^>]*:active="[^"]*rows.length/)
    assert.doesNotMatch(s,/<k-reply-reminder [^>]*silent/)
    assert.match(s,/<k-care-rating v-if="[^"]*m.rateable/)
    assert.match(s,/<k-care-stickers /)
    assert.match(s,/<k-care-body /)
    assert.doesNotMatch(s,/评价这条回复|意见反馈|emojis=/)
  }
  assert.match(read(general),/open-type="contact"/)
  assert.match(read(general),/不参加袋鼠内评分/)
})
test('两分包均含三十张不同袋鼠贴纸，旧版与未知标记保留原文，混排顺序不变',()=>{
  for(const channel of ['notice','stays']){
    const all=careStickers(channel)
    assert.equal(all.length,30)
    assert.equal(new Set(all.map(s=>s.token)).size,30)
    const hashes=new Set()
    for(const s of all){
      assert.ok(s.image.startsWith('/static/h5/care-stickers/'))
      const bytes=readFileSync(new URL('..'+s.image,import.meta.url))
      hashes.add(createHash('sha256').update(bytes).digest('hex'))
      assert.equal(careParts(s.token,channel)[0].sticker.image,s.image)
    }
    assert.equal(hashes.size,30)
    const mixed='[袋鼠·你好]欢迎\n[袋鼠·在线][袋鼠·未知][袋鼠·再见]😊'
    const parts=careParts(mixed,channel)
    assert.equal(parts.map(p=>p.text).join(''),mixed)
    assert.deepEqual(parts.filter(p=>p.sticker).map(p=>p.sticker.label),['你好','在线','再见'])
  }
})
for(const page of [general,booking]){
  const setup=page===general?'visible=true;owner=5;ready.value=true;path="/app/care/mine";':'visible=true;owner=5;stayId=9;available.value=true;ready.value=true;'
  test(page+' 用户首次点发送才请求微信，首条回执跟随对应会话，失败不算成功',async()=>{
    const target=page===general?'/app/care/mine':'/app/stay/9/booking-chat'
    for(const ok of [true,false]){
      const received=[]
      const a=run(page,{post:async p=>{
        received.push(p)
        if(!ok)throw new Error('离线')
        return {data:{rows:[{msgId:1,senderRole:'user',content:'你好'}],available:true}}
      }},setup+'({draft,send,reminder:'+(page===general?'guestReminder':'replyReminder')+'})')
      a.reminder.value={topUp(){received.push('tap');return sent=>received.push(sent)}}
      await a.send()
      assert.deepEqual(received,[])
      a.draft.value='你好'
      await Promise.all([a.send(),a.send()])
      assert.deepEqual(received,['tap',target,ok])
      assert.equal(a.draft.value,ok?'':'你好')
    }
  })
  test(page+' 评分仅出现一次，转接后保留旧评分，未确认的旧响应不覆盖评分',async()=>{
    const calls=[]
    const api=run(page,{post:async (path,body)=>{calls.push({path,body})}},setup+
      '({render:'+(page===general?'apply':'render')+',rows,submitRating})')
    const messages=[1,2,3].map(msgId=>({msgId,content:'[袋鼠·谢谢]',senderRole:'agent',rateable:+(msgId===1),alias:'小满',recalled:'0'}))
    await api.render({rows:messages},false,0)
    assert.deepEqual(Array.from(api.rows.value.filter(m=>m.rateable),r=>r.msgId),[1])
    if(page===general)assert.equal(api.rows.value[0].label,'袋鼠·小满为您回复')
    await api.submitRating(api.rows.value[1],4)
    await api.submitRating(api.rows.value[0],0)
    assert.equal(calls.length,0)
    await Promise.all([api.submitRating(api.rows.value[0],5),api.submitRating(api.rows.value[0],1)])
    assert.equal(calls.length,1)
    assert.equal(calls[0].path,page===general?'/app/care/mine/1/rating/5':'/app/stay/9/booking-chat/rating')
    if(page===booking)assert.equal(JSON.stringify(calls[0].body),'{"msgId":1,"stars":5}')
    await api.render({rows:messages},false,0)
    assert.equal(api.rows.value[0].stars,5)
    await api.submitRating(api.rows.value[0],1)
    assert.equal(calls.length,1)
    const switched=[...messages.map(m=>({...m,stars:5})),{msgId:4,content:'[袋鼠·你好]',senderRole:'agent',alias:'米粒',rateable:1}]
    await api.render({rows:switched},false,0)
    assert.deepEqual(Array.from(api.rows.value.filter(m=>m.rateable),r=>[r.msgId,r.alias,r.stars]),[[1,'小满',5],[4,'米粒',null]])
    await api.render({rows:[...switched,{...switched.at(-1),msgId:5}],recalledIds:[4]},false,0)
    assert.equal(api.rows.value[3].recalled,true)
    assert.equal(api.rows.value[4].rateable,true)
    assert.doesNotMatch(api.rows.value[3].content,/你好/)
  })
  test(page+' 插入表情不自动发送，保留草稿并遵守字数和账号隔离',()=>{
    const account={id:5}
    const a=run(page,{experience:{account}},setup+'({draft,add:'+(page===general?'appendText':'addSticker')+'})')
    const token='[袋鼠·抱抱]'
    a.draft.value='你好'
    a.add(token)
    assert.equal(a.draft.value,'你好'+token)
    a.draft.value='哈'.repeat(499)
    a.add(token)
    assert.equal(a.draft.value.length,499)
    a.draft.value='草稿'
    account.id=9;a.add(token)
    assert.equal(a.draft.value,'草稿')
  })
}
for(const channel of ['general','booking']){
  const path='/app/care/rooms/'+channel+'/13'
  test(channel+' 客服从列表进入当前会话、点每次回复各尝试补一次，连点发送不重复',async()=>{
    const events=[]
    const reminder={topUp(){events.push('tap')}}
    const a=run(desk,{go:url=>events.push(url)},'owner=5;active=true;channel.value="'+channel+'";rows.value=[{convId:13}];({openRoom,reminder})')
    a.reminder.value=reminder
    a.openRoom({convId:72})
    a.openRoom({convId:13})
    assert.deepEqual(events,['tap','/pages/notice/care-chat?channel='+channel+'&id=13'])
    let open
    const b=run(general,{onLoad:f=>open=f,post:async url=>{
      events.push(url)
      return {data:{rows:[{msgId:events.length,senderRole:'agent',content:'收到'}]}}
    }},'visible=true;owner=5;ready.value=true;rows.value=[{msgId:1}];({send,agentReminder,draft})')
    open({id:'13',channel})
    b.agentReminder.value=reminder
    for(const text of ['收到','稍等']){
      b.draft.value=text
      await Promise.all([b.send(),b.send()])
    }
    assert.deepEqual(events.slice(2),['tap',path,'tap',path])
  })
  function room(extra){
    return run(general,extra,'visible=true;owner=5;agent.value=true;ready.value=true;path="'+path+'";draft.value="未发送";rows.value=[{msgId:2}];({showTransfer,options,transfer,rows,draft,ready,load,forwarding})')
  }
  test(channel+' 只允许按授权名单转接，取消不清草稿，成功清除记录并退出',async()=>{
    let accept=false,exited=0
    const sent=[]
    const a=room({get:async p=>{assert.equal(p,path+'/agents');return {data:[{memberNo:12,alias:'小米'}]}},
      post:async (url,data)=>sent.push([url,data.memberNo]),back:()=>++exited,confirm:async()=>accept})
    await a.showTransfer()
    await a.transfer(a.options.value[0])
    assert.equal(a.draft.value,'未发送')
    accept=true
    await a.transfer({memberNo:19})
    assert.equal(sent.length,0)
    await Promise.all([a.transfer(a.options.value[0]),a.transfer(a.options.value[0])])
    assert.deepEqual(sent,[[path+'/transfer',12]])
    assert.equal(exited,1)
    assert.equal(a.ready.value,false)
    assert.equal(a.rows.value.length,0)
    assert.equal(a.draft.value,'')
  })
  test(channel+' 转接前账号切换不写入，接待权限变更后清理旧内容和弹层',async()=>{
    let sent=0
    const account={id:5}
    const a=room({experience:{account},get:async()=>({data:[{memberNo:16}]}),
      confirm:async()=>{account.id=9;return true},post:async()=>sent++})
    await a.showTransfer();await a.transfer(a.options.value[0])
    assert.equal(sent,0)
    const b=room({get:async()=>{throw {code:403}}})
    await b.showTransfer()
    assert.equal(b.rows.value.length,0);assert.equal(b.draft.value,'');assert.equal(b.forwarding.value,false)
  })
}
test('工作台没有消息时手动切换或刷新可以补充，自动加载、轮询、无权切换不能触发',async()=>{
  let attempts=0
  const d=run(desk,{ensureSession:async()=>{},get:async path=>({data:path.endsWith('/access')?{general:true,booking:true}:{rows:[]}})},
    '({start,load,switchTab,refreshDesk,reminder,ready})')
  d.reminder.value={topUp(){attempts++}}
  await d.start()
  await d.load(1)
  assert.equal(d.ready.value,true)
  d.switchTab('other');d.switchTab('general')
  assert.equal(attempts,0)
  d.switchTab('booking')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(attempts,1)
  await d.refreshDesk()
  assert.equal(attempts,2)
})
test('客服可设置及清空自己的艺名，拒绝非法输入，不传授权字段',async()=>{
  const sent=[]
  const a=run(desk,{post:async (url,body)=>sent.push([url,JSON.stringify(body)])},
    'owner=5;active=true;tabs.value=[{key:"booking"}];({editAlias,saveAlias,alias,newAlias})')
  a.editAlias();a.newAlias.value='🐰';await a.saveAlias()
  assert.equal(sent.length,0)
  a.newAlias.value=' 小满 ';await a.saveAlias()
  assert.equal(a.alias.value,'小满')
  a.editAlias();a.newAlias.value='';await a.saveAlias()
  assert.equal(a.alias.value,'')
  assert.deepEqual(sent,[['/app/care/alias','{"alias":"小满"}'],['/app/care/alias','{"alias":""}']])
})
