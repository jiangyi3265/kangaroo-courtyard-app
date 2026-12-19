import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { advanceRead, readingClock, AGREEMENT_READ_SECONDS } from '../common/agreement-progress.js'
import { readPercent, nextRead } from '../pages/jobs/contract-read.js'
const require=createRequire(import.meta.url), vue=require('vue'), compiler=require('@vue/compiler-sfc')
const root=new URL('../',import.meta.url)
function setup(file, overrides={}, props={}) {
  const {descriptor,errors}=compiler.parse(fs.readFileSync(new URL(file,root),'utf8'));assert.deepEqual(errors,[])
  const keep=[], lines=descriptor.scriptSetup.content.split('\n').filter(line=>{
    const m=/^\s*\/\/\s*#(ifdef|ifndef|endif)\b\s*([\w-]*)/.exec(line)
    if(m){if(m[1]==='endif')keep.pop();else keep.push(m[1]==='ifdef'?m[2]==='MP-WEIXIN':m[2]!=='MP-WEIXIN');return false}return keep.every(Boolean)
  }), source=lines.join('\n'), ast=compiler.babelParse(source,{sourceType:'module'})
  const events=[], hooks={}, reactiveProps=vue.reactive(props), sandbox={console,setTimeout,clearTimeout,URL,JSON,Date,Math,Promise,String,Number,Boolean}
  for(const n of ast.program.body.filter(n=>n.type==='ImportDeclaration')) for(const s of n.specifiers)sandbox[s.local.name]=()=>{}
  Object.assign(sandbox,{...vue,defineProps:()=>reactiveProps,defineEmits:()=>(...args)=>events.push(args),defineExpose:()=>{},
    getCurrentInstance:()=>({proxy:{}}),onMounted:fn=>hooks.mounted=fn,onBeforeUnmount:fn=>hooks.unmounted=fn,onUnmounted:fn=>hooks.unmounted=fn,
    onLoad:fn=>hooks.load=fn,onUnload:fn=>hooks.unload=fn,onShow:()=>{},useScreen:()=>vue.ref(1),getCurrentPages:()=>[],
    experience:{account:null},R:{legal:'/legal'},advanceRead,readingClock,AGREEMENT_READ_SECONDS,errText:e=>e.message,toast:()=>{},...overrides})
  vm.createContext(sandbox);const scope=vue.effectScope()
  scope.run(()=>vm.runInContext(ast.program.body.filter(n=>n.type!=='ImportDeclaration').map(n=>source.slice(n.start,n.end)).join('\n'),sandbox))
  return {events,hooks,props:reactiveProps,run:code=>vm.runInContext(code,sandbox),stop(){hooks.unmounted?.();hooks.unload?.();scope.stop()}}
}
test('倒计时最后一次刷新前切走，返回后仍能解锁', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 })
  let seconds
  const clock = readingClock(n => { seconds = n })
  clock.start()
  t.mock.timers.tick(4200)
  assert.equal(seconds, 1)
  t.mock.timers.setTime(5100)
  clock.pause()
  t.mock.timers.tick(10000)
  clock.start()
  assert.equal(seconds, 0)
  clock.reset()
  assert.equal(seconds, AGREEMENT_READ_SECONDS)
})
test('互助规则页底部采用正文的实际倒计时，滚到底才可确认', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 })
  const file = 'pages/wish/rules.vue'
  const markup = compiler.parse(fs.readFileSync(new URL(file,root),'utf8')).descriptor.template.content
  const page = setup(file)
  const handlers = Object.fromEntries([...markup.matchAll(/@(read|remaining)="([^"]+)"/g)].map(([,name,body]) => [name,body]))
  const rows = [{top:900,bottom:1200,height:300},{height:730}]
  const query = { in(){return this}, select(){return this}, boundingClientRect(){return this}, exec(fn){fn(rows)} }
  const reader = setup('components/k-agreement-reader/k-agreement-reader.vue', {
    // 模板会自动解包 ref，脚本沙箱中的同一赋值需要写入 .value。
    defineEmits: () => (event,value) => page.run(handlers[event].replace(' = $event', '.value = ' + JSON.stringify(value))),
    uni: { createSelectorQuery:()=>query, getWindowInfo:()=>({windowHeight:800}) }
  })
  t.after(() => { reader.stop(); page.stop() })
  reader.run('measure()')
  t.mock.timers.tick(6000)
  assert.equal(page.run('remaining.value'), 5)
  rows[0] = {top:0,bottom:300,height:300}
  reader.run('measure()')
  t.mock.timers.tick(2000)
  assert.equal(page.run('remaining.value'), 3)
  t.mock.timers.tick(3000)
  assert.equal(page.run('canConfirm.value'), false)
  reader.run('scrollTop = 430; measure()')
  assert.equal(page.run('canConfirm.value'), true)
})
test('从正文顶部开始并读到底；无效几何、仅打开末尾不计为完成',()=>{
 let s={started:false};assert.equal(advanceRead(s,1200,400,1600).done,false)
 s=advanceRead(s,0,400,1600);assert.equal(s.done,false)
 s=advanceRead(s,600,400,1600);assert.equal(s.done,false)
 assert.equal(advanceRead(s,1200,400,1600).done,true)
 for(const args of [[0,0,10],[0,10,0],[-1,10,20],[NaN,10,20]])assert.equal(advanceRead(s,...args),s)
 assert.equal(advanceRead({started:false},0,400,300).done,true)
})
test('阅读器只计屏幕内正文；换版本重新锁定，销毁后异步测量不放行',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout']});
 let rows=[{top:900,bottom:1300,height:400},{height:1600}], callback
 const query={in(){return this},select(){return this},boundingClientRect(){return this},exec(fn){callback=fn;fn(rows)}}
 const h=setup('components/k-agreement-reader/k-agreement-reader.vue',{uni:{createSelectorQuery:()=>query,getWindowInfo:()=>({windowHeight:844}),createIntersectionObserver:()=>{throw Error()}}},{contentKey:'v1',text:'full'});t.after(h.stop)
 h.run('measure()');assert.equal(h.run('complete.value'),false)
 rows=[{top:100,bottom:500,height:400},{height:1600}];h.run('measure();scrollTop=1200;measure()');assert.equal(h.run('complete.value'),false)
 t.mock.timers.tick(4999);assert.equal(h.run('complete.value'),false)
 t.mock.timers.tick(250);assert.equal(h.run('complete.value'),true)
 h.props.contentKey='v2';assert.equal(h.run('complete.value'),false);assert.equal(h.events.at(-1)[1],false)
 await vue.nextTick();h.run('scrollTop=1200;measure()');assert.equal(h.run('complete.value'),false)
 h.stop();callback(rows);assert.equal(h.run('complete.value'),false)
})
test('原生容器回报到底时，最后一次像素测量有偏差也能确认，隐藏和旧版本事件不算', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout']})
  const rows = [{top:100,bottom:500,height:400},{height:1600}]
  const query = {in(){return this},select(){return this},boundingClientRect(){return this},exec(fn){fn(rows)}}
  const reader = setup('components/k-agreement-reader/k-agreement-reader.vue', {
    uni:{createSelectorQuery:()=>query,getWindowInfo:()=>({windowHeight:800})}
  }, {contentKey:'v1'})
  t.after(reader.stop)
  reader.run('measure(); scrollTop = 1170; measure()')
  t.mock.timers.tick(5200)
  assert.equal(reader.run('complete.value'),false)
  rows[0] = {top:500,bottom:900,height:400}
  reader.run('nativeBottom({currentTarget:{dataset:{version:generation.value}}})')
  rows[0] = {top:100,bottom:500,height:400}
  reader.run('measure()')
  assert.equal(reader.run('complete.value'),false)
  reader.run('nativeBottom({currentTarget:{dataset:{version:generation.value}}})')
  assert.equal(reader.run('complete.value'),true)
  const oldVersion = reader.run('generation.value')
  reader.props.contentKey = 'v2'
  await vue.nextTick()
  reader.run('measure(); scrollTop = 1170')
  t.mock.timers.tick(5200)
  reader.run('nativeBottom({currentTarget:{dataset:{version:' + oldVersion + '}}})')
  assert.equal(reader.run('complete.value'),false)
  reader.run('scroll({currentTarget:{dataset:{version:'+oldVersion+'}},detail:{scrollTop:1200}})')
  t.mock.timers.tick(100)
  assert.equal(reader.run('complete.value'),false)
  reader.run('scroll({currentTarget:{dataset:{version:generation.value}},detail:{scrollTop:1200}})')
  t.mock.timers.tick(100)
  assert.equal(reader.run('complete.value'),true)
})
test('正文末行进入视口后，迟到的滚动距离不会卡住已读确认', t => {
  t.mock.timers.enable({apis:['Date','setTimeout']})
  const rows=[{top:100,bottom:500,height:400},{top:100,bottom:1700,height:1600}]
  const query={in(){return this},select(){return this},boundingClientRect(){return this},exec(fn){fn(rows)}}
  const reader=setup('components/k-agreement-reader/k-agreement-reader.vue',{
    uni:{createSelectorQuery:()=>query,getWindowInfo:()=>({windowHeight:800})}
  })
  t.after(reader.stop)
  reader.run('measure()');t.mock.timers.tick(5200)
  rows[0]={top:550,bottom:950,height:400};rows[1]={top:-650,bottom:950,height:1600}
  reader.run('scrollTop=1160;nativeBottom({currentTarget:{dataset:{version:generation.value}}})')
  assert.equal(reader.run('complete.value'),false)
  rows[0]={top:100,bottom:500,height:400};rows[1]={top:-1100,bottom:500,height:1600}
  reader.run('measure()')
  assert.equal(reader.run('complete.value'),true)
})
test('订房短须知全部可见时不必滚动底部空白，末行被遮挡仍需继续阅读', t => {
  t.mock.timers.enable({apis:['Date','setTimeout']})
  const rects={'.ar-scroll':{top:512,bottom:560,height:48},'.ar-body':{top:512,bottom:570,height:58},
    '.ar-text':{top:528,bottom:554,height:26}}
  const query=()=>{const selectors=[];return {
    in(){return this},select(name){selectors.push(name);return this},boundingClientRect(){return this},
    exec(fn){fn(selectors.map(name=>rects[name]))}
  }}
  const reader=setup('components/k-agreement-reader/k-agreement-reader.vue',{
    uni:{createSelectorQuery:query,getWindowInfo:()=>({windowHeight:844})}
  },{text:'本人办理入住。'})
  t.after(reader.stop)
  reader.run('measure()');t.mock.timers.tick(4500)
  assert.equal(reader.run('complete.value'),false)
  t.mock.timers.tick(600)
  assert.equal(reader.run('complete.value'),true)
  rects['.ar-text']={top:528,bottom:640,height:112}
  rects['.ar-body']={top:512,bottom:656,height:144}
  reader.props.text='正文分多行，最后一行尚未进入视口。'
  reader.run('measure()');t.mock.timers.tick(5200)
  assert.equal(reader.run('complete.value'),false)
})
test('换工进入确认信息时主动弹未确认须知，关闭可重看，必须阅读并主动同意才保存', async t=>{
  const reads=[], writes=[]
  const h=setup('pages/jobs/components/departure-notice.vue',{
    get:async url=>{reads.push(url);return {data:{html:'行前须知',version:'2',accepted:false}}},
    post:async (url,payload)=>{writes.push([url,payload.version]);return {data:{accepted:true}}}
  },{appId:12,autoPrompt:false})
  t.after(h.stop)
  assert.equal(reads.length,0)
  h.props.autoPrompt=true
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(reads,['/app/application/12/departure-notice'])
  assert.equal(h.run('visible.value'),true)
  await h.run('accept()')
  h.run('close()')
  assert.equal(h.run('visible.value'),false)
  await h.run('open()')
  h.run('markRead(true)')
  await h.run('accept()')
  assert.equal(writes.length,0)
  await h.run('agreed.value = true;accept()')
  assert.deepEqual(writes,[['/app/application/12/departure-notice/accept','2']])
  assert.equal(h.run('visible.value'),false)
})
test('直接进入已通过的换工时已确认版本不重复弹，切换到未确认的报名仍会弹',async t=>{
  const h=setup('pages/jobs/components/departure-notice.vue',{
    get:async url=>({data:{html:'行前须知',version:'1',accepted:url==='/app/application/12/departure-notice'}})
  },{appId:12,autoPrompt:true})
  t.after(h.stop)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(h.run('doc.value.accepted'),true)
  assert.equal(h.run('visible.value'),false)
  h.props.appId=13
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(h.run('visible.value'),true)
  h.props.autoPrompt=false
  await vue.nextTick()
  assert.equal(h.run('visible.value'),false)
})
for(const [file,id] of [['pages/staff/components/merchant-agreement.vue',{storeId:12,type:'stay'}],['pages/jobs/components/departure-notice.vue',{appId:12}]]) {
 test(file+'：换门店或报名后，旧协议的加载不能把面板重新弹出来', async t => {
   let receive
   const experience=vue.reactive({account:{id:1},mode:'staff'})
   const h=setup(file,{experience,get:()=>new Promise(resolve=>{receive=resolve})},{...id})
   t.after(h.stop)
   const submitted=h.run('confirm()')
   if ('storeId' in id) h.props.storeId=13
   else h.props.appId=13
   await vue.nextTick()
   receive({data:{html:'旧协议',version:'1',accepted:true}})
   assert.equal(await submitted,false)
   assert.equal(h.run('visible.value'),false)
   assert.equal(h.run('doc.value'),null)
   const opening=h.run('open()')
   receive({data:{html:'当前协议',version:'2',accepted:false}})
   await opening
   experience.account={id:1,nickname:'资料已更新'}
   assert.equal(h.run('visible.value'),true)
   experience.account={id:2}
   assert.equal(h.run('visible.value'),false)
   assert.equal(h.run('doc.value'),null)
 })
 if ('storeId' in id) {
   test('商家合作协议正文加载后立即可勾选；必须主动同意当前生效的协议',async t=>{
     let writes=0
     const h=setup(file,{post:async()=>{writes++;return {data:{accepted:true}}}},id);t.after(h.stop)
     h.run("agreed.value=true");await h.run('accept()');assert.equal(writes,0)
     h.run("doc.value={html:'全文',version:'v1',draft:true}");await h.run('accept()');assert.equal(writes,0)
     h.run("doc.value.draft=false;agreed.value=false");await h.run('accept()');assert.equal(writes,0)
     h.run('agreed.value=true');await h.run('accept()');assert.equal(writes,1)
   })
 } else {
   test(file+'：直接调用确认也不能绕过阅读，读完且勾选后才提交',async t=>{
     let writes=0;const h=setup(file,{post:async()=>{writes++;return{data:{accepted:true}}}},id);t.after(h.stop)
     h.run("doc.value={html:'全文',version:'v1'};agreed.value=true");await h.run('accept()');assert.equal(writes,0)
     h.run('markRead(true);agreed.value=true');await h.run('accept()');assert.equal(writes,1)
     h.run('markRead(false)');assert.equal(h.run('agreed.value'),false)
   })
 }
}
test('登录协议仅在有效正文加载且用户点击后返回当前版本，无需计时、滚动或重复点击',async t=>{
 let resolve,back=0;const events=[]
 const h=setup('pages/auth/legal.vue',{apiLegal:()=>new Promise(r=>{resolve=r}),uni:{navigateBack(){back++}},
    getCurrentPages:()=>[{route:'pages/auth/login'},{route:'pages/auth/legal'}],
    getCurrentInstance:()=>({proxy:{getOpenerEventChannel:()=>({emit:(...args)=>events.push(args)})}})})
 t.after(h.stop)
 const first=h.run('load()')
 h.run('finishRead()');assert.equal(back,0)
 resolve({data:{configured:true,version:'v1',html:'  '}});await first
 h.run('finishRead()');assert.equal(back,0)
 const second=h.run('load()')
 resolve({data:{configured:true,version:'v2',html:'<p>协议全文</p>'}});await second
 assert.equal(events.length,0)
 h.run('finishRead();finishRead()');assert.equal(back,1)
 assert.deepEqual(JSON.parse(JSON.stringify(events)),[['read',{key:'privacy',version:'v2'}]])
})
test('独立打开登录协议时没有可用的事件通道，已读按钮仍能离开页面', t => {
  for (const depth of [1, 2]) {
    const destinations = []
    const h = setup('pages/auth/legal.vue', {
      getCurrentInstance: () => ({ proxy: { getOpenerEventChannel: () => ({}) } }),
      getCurrentPages: () => Array.from({ length: depth }, () => ({})),
      uni: {
        navigateBack: () => destinations.push('back'),
        reLaunch: ({ url }) => destinations.push(url)
      }
    })
    t.after(h.stop)
    h.run("doc.value = { configured: true, version: 'v2' }; finishRead(); finishRead()")
    assert.deepEqual(destinations, [depth === 1 ? '/pages/home/index' : 'back'])
  }
})
const chooseLogin = (page, accept = true) => page.run("onLoginChoice({detail:{value:" + (accept ? "['agree']" : "[]") + "}})")
test('登录：默认不勾选，查看协议、勾选后取消均不登录；勾选后还须点登录，手机号不联动',async t=>{
 const calls=[],nav=[],versions={termsVersion:'1111111111111111',privacyVersion:'2222222222222222'}
 const h=setup('pages/auth/login.vue',{uni:{navigateTo:o=>nav.push(o)},loadLegalVersions:async()=>versions,loginAccount:async opts=>calls.push(opts)})
 t.after(h.stop)
 await h.run('startAccountLogin()')
 await h.run('loadLegal()')
 h.run("openLegal('terms');openLegal('privacy')")
 assert.deepEqual(nav.map(n=>n.url),['/legal?key=terms','/legal?key=privacy'])
 nav[0].events.read({key:'terms',version:versions.termsVersion})
 nav[1].events.read({key:'privacy',version:versions.privacyVersion})
 assert.equal(h.run('legalRead.value'),true)
 assert.equal(h.run('loginAgreed.value'),false)
 await h.run('startAccountLogin()')
 chooseLogin(h)
 assert.equal(h.run('loginAgreed.value'),true)
 chooseLogin(h,false)
 await h.run('startAccountLogin()')
 chooseLogin(h)
 assert.equal(calls.length,0)
 assert.equal(h.run('agreed2.value'),false)
 await h.run('Promise.all([startAccountLogin(),startAccountLogin()])')
 assert.equal(calls.length,1)
 assert.equal(calls[0].agreed,true)
 assert.deepEqual({...calls[0].versions},versions)
 assert.equal(h.run('agreed2.value'),false)
 const top=fs.readFileSync(new URL('pages/auth/login.vue',root),'utf8').split('<!-- 2 登录信息确认')[0]
 assert.match(top,/微信快捷登录/)
 assert.match(top,/不同意，先逛逛/)
 assert.match(top,/<checkbox-group @change="onLoginChoice">[\s\S]*?<checkbox value="agree" :checked="loginAgreed"/)
 assert.match(top,/<\/checkbox-group>[\s\S]*?@click.stop="openLegal\('terms'\)"[\s\S]*?@click.stop="openLegal\('privacy'\)"/)
 assert.doesNotMatch(top,/登录即|同意并|getPhoneNumber/)
})
test('登录：协议加载失败、先逛逛和离开登录页不提交同意，换版后需重新点击',async t=>{
 const calls=[],dest=[],next={termsVersion:'1111111111111111',privacyVersion:'2222222222222222'}
 let fail=true
 const h=setup('pages/auth/login.vue',{logout:()=>{},relaunch:a=>dest.push(a),R:{home:'/home'},
  loadLegalVersions:async()=>{if(fail)throw Error('断网');return {...next}},
  loginAccount:async ({versions})=>{calls.push(versions.termsVersion);next.termsVersion='3333333333333333';throw Object.assign(Error('版本更新'),{code:409})}})
 t.after(h.stop)
 await h.run('loadLegal()');await h.run('startAccountLogin()');h.run('skip()')
 assert.deepEqual(dest,['/home']);assert.deepEqual(calls,[])
 fail=false;await h.run('loadLegal()');chooseLogin(h);await h.run('startAccountLogin()')
 assert.deepEqual(calls,['1111111111111111'])
 assert.equal(h.run('legalVersions.value.termsVersion'),next.termsVersion)
 assert.equal(h.run('loginAgreed.value'),false)
 await h.run('startAccountLogin()');assert.equal(calls.length,1)
 chooseLogin(h);h.hooks.unload();await h.run('startAccountLogin()');assert.equal(calls.length,1)
})
test('员工登录：仅明确点员工入口才提交协议，不增加未授权账号的权限',async t=>{
 const calls=[],nav=[]
 const h=setup('pages/auth/login.vue',{R:{identity:'/identity'},experience:{account:{id:12}},relaunch:p=>nav.push(p),
  hasStaffAccess:vue.ref(false),loginAccount:async ({agreed})=>calls.push(agreed),
  loadLegalVersions:async()=>({termsVersion:'1111111111111111',privacyVersion:'2222222222222222'})})
 t.after(h.stop)
 await h.run('loadLegal()');await h.run('startStaffLogin()');assert.deepEqual(calls,[])
 await h.run('employeeEntry.value=true;startStaffLogin()')
 assert.deepEqual(calls,[])
 chooseLogin(h);await h.run('startStaffLogin()')
 assert.deepEqual(calls,[true])
 assert.deepEqual(nav,[]);assert.equal(h.run('memberNo.value'),12)
})
test('网页登录不预勾选，手动授权后保留已有的员工工作台跳转',async t=>{
 const calls=[],nav=[]
 const h=setup('pages/auth/login.vue',{hasStaffAccess:vue.ref(true),switchMode:m=>'/'+m,relaunch:p=>nav.push(p),
  loginAccount:async ({agreed})=>calls.push(agreed),loadLegalVersions:async()=>({termsVersion:'1111111111111111',privacyVersion:'2222222222222222'})})
 t.after(h.stop)
 await h.run('loadLegal()');await h.run('devLoginAvailable.value=true;startWebLogin()')
 assert.deepEqual(calls,[])
 chooseLogin(h);await h.run('startWebLogin()')
 assert.deepEqual(calls,[true]);assert.deepEqual(nav,['/staff'])
})
test('员工链接只有明确勾选并登记成功后才切工作台，登记冲突不跳转',async t=>{
 const nav=[]
 let conflict=true
 const h=setup('pages/auth/login.vue',{hasStaffAccess:vue.ref(true),switchMode:m=>'/'+m,relaunch:p=>nav.push(p),
  loginAccount:async()=>{if(conflict) throw Object.assign(Error('协议已更新'),{code:409})},
  loadLegalVersions:async()=>({termsVersion:'1111111111111111',privacyVersion:'2222222222222222'})})
 t.after(h.stop)
 await h.run('employeeEntry.value=true;loadLegal()');chooseLogin(h)
 await h.run('startStaffLogin()')
 assert.deepEqual(nav,[]);assert.equal(h.run('loginAgreed.value'),false)
 conflict=false;await h.run('startStaffLogin()');assert.deepEqual(nav,[])
 chooseLogin(h);await h.run('startStaffLogin()');assert.deepEqual(nav,['/staff'])
})
test('已登录用户恢复会话不追加同意记录，完善资料返回不进入手机号授权', async t=>{
 const nav=[],calls=[]
 const h=setup('pages/auth/login.vue',{experience:{account:{id:8}},ensureSession:async()=>{},
  R:{home:'/home'},relaunch:p=>nav.push(p),hasStaffAccess:vue.ref(false),
  loginAccount:()=>calls.push('login'),post:()=>calls.push('consent')})
 t.after(h.stop)
 await h.run('enterIfSignedIn()')
 assert.deepEqual(nav,['/home']);assert.equal(h.run('loginAgreed.value'),false)
 h.run('offerProfile()');assert.equal(h.run('s.value'),5)
 h.run('onBack()')
 assert.deepEqual(nav,['/home','/home']);assert.deepEqual(calls,[])
})
test('阅读页返回了更新版本时清空登录同意，不携带旧版选择',async t=>{
 const nav=[],versions={termsVersion:'1111111111111111',privacyVersion:'2222222222222222'}
 const h=setup('pages/auth/login.vue',{uni:{navigateTo:o=>nav.push(o)},loadLegalVersions:async()=>({...versions})})
 t.after(h.stop)
 await h.run('loadLegal()');chooseLogin(h)
 h.run("openLegal('terms')");versions.termsVersion='3333333333333333'
 await nav[0].events.read({key:'terms',version:versions.termsVersion})
 assert.equal(h.run('loginAgreed.value'),false)
 assert.equal(h.run('legalVersions.value.termsVersion'),versions.termsVersion)
})
test('手机号绑定：两份当前版本均读完才能勾选；旧版本和只读一份无效',async t=>{
 const nav=[],toasts=[],h=setup('pages/auth/login.vue',{uni:{navigateTo:o=>nav.push(o)},toast:m=>toasts.push(m),loadLegalVersions:async()=>({termsVersion:'terms-v1',privacyVersion:'privacy-v1'})});t.after(h.stop)
 h.run("s.value=4;legalReady.value=true;legalVersions.value={termsVersion:'terms-v1',privacyVersion:'privacy-v1'};toggleAgreement()");assert.equal(h.run('agreed2.value'),false)
 h.run("openLegal('terms')");await nav.pop().events.read({key:'terms',version:'old'});assert.equal(h.run('legalRead.value'),false)
 h.run("openLegal('terms')");nav.pop().events.read({key:'terms',version:'terms-v1'});h.run('toggleAgreement()');assert.equal(h.run('agreed2.value'),false)
 h.run("openLegal('privacy')");nav.pop().events.read({key:'privacy',version:'privacy-v1'});assert.equal(h.run('legalRead.value'),true)
 h.run('toggleAgreement()');assert.equal(h.run('agreed2.value'),true)
 h.run("legalVersions.value.termsVersion='terms-v2'");assert.equal(h.run('requireLegal()'),false)
})
test('社区须知：返回或正文改版不会提交确认',async t=>{
 let writes=0,release;const h=setup('pages/community/consent.vue',{getToken:()=> 'test',apiCommunityRules:()=>new Promise(r=>release=r),apiCommunityConsent:async()=>{writes++},getCurrentInstance:()=>({proxy:{getOpenerEventChannel:()=>({emit(){}})}})});t.after(h.stop)
 h.run("session='test';doc.value={content:'旧正文'};agreed.value=true");await h.run('accept()');assert.equal(writes,0)
 h.run('markRead(true);agreed.value=true');let pending=h.run('accept()');release({data:{content:'新正文'}});await pending;assert.equal(writes,0);assert.equal(h.run('readComplete.value'),false)
 h.run('markRead(true);agreed.value=true');pending=h.run('accept()');h.hooks.unload();release({data:{content:'新正文'}});await pending;assert.equal(writes,0)
})
test('旧责任书读完后内容更新会清空阅读和勾选',async t=>{
 const h=setup('pages/jobs/contract.vue',{onPageScroll:()=>{},todayCn:()=> '2026-11-15'});t.after(h.stop)
 h.run("c.value={hash:'v1',terms:[{desc:'旧'}]};readMax.value=100;agreed.value=true;c.value={hash:'v2',terms:[{desc:'新'}]}")
 assert.equal(h.run('readPct.value'),0);assert.equal(h.run('agreed.value'),false)
})
test('责任书不可见时暂停计时，旧版本迟到的测量不会更新新条款', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 })
  const pending = []
  const query = { in() { return this }, select() { return this }, boundingClientRect(fn) { pending.push(fn); return this }, exec() {} }
  const h = setup('pages/jobs/contract.vue', { readPercent, nextRead, onPageScroll() {},
    uni: { createSelectorQuery: () => query, getWindowInfo: () => ({windowHeight: 800}) }
  })
  t.after(h.stop)
  const doc = version => h.run("c.value = { terms: [{desc:'条款'}], hash:'" + version + "' }")
  const measure = async rect => { const read = h.run('measureRead()'); pending.pop()(rect); return read }
  doc('v1')
  await measure({ top: 100, height: 1400 })
  await measure({ top: 900, height: 1400 })
  t.mock.timers.tick(6000)
  assert.equal(h.run('remaining.value'), AGREEMENT_READ_SECONDS)
  const late = h.run('measureRead()'), oldCallback = pending.pop()
  doc('v2')
  oldCallback({ top: 50, height: 100 })
  await late
  assert.equal(h.run('readPct.value'), 0)
  await measure({ top: 30, height: 600 })
  t.mock.timers.tick(5000)
  assert.equal(h.run('canSignRead.value'), true)
})
test('微信签署勾选行只接受启用后的主动勾选与取消', t => {
  const h=setup('pages/jobs/components/reading-consent.vue',{},{
    checked:false,disabled:true,label:'阅读并同意'
  })
  t.after(h.stop)
  h.run("change({detail:{value:['agree']}})")
  assert.deepEqual(h.events,[])
  h.props.disabled=false
  assert.deepEqual(h.events,[])
  h.run("change({detail:{value:['agree']}})")
  h.props.checked=true
  h.run('change({detail:{value:[]}})')
  assert.deepEqual(h.events,[['change',true],['change',false]])
})
test('签署页预取已确认的须知，重开只看记录，继续签署时重新核对版本且不重复提交', async t => {
  const file = 'pages/jobs/components/departure-notice.vue'
  const markup = compiler.parse(fs.readFileSync(new URL(file,root),'utf8')).descriptor.template.content
  assert.match(markup,/v-if="doc.accepted && !doc.draft"[\s\S]*?<k-agreement-reader v-else-if="!doc.draft"/)
  let reads=0, writes=0
  const data={accepted:true,version:1,html:'原文',records:[{id:13}]}
  const h=setup(file,{get:async()=>{reads++;return {data}},post:async()=>{writes++}},{appId:7,showStatus:true})
  t.after(h.stop)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(h.run('doc.value.accepted'),true)
  assert.equal(h.run('visible.value'),false)
  await h.run('open()')
  assert.equal(h.run('doc.value.records[0].id'),13)
  await h.run('markRead(true); agreed.value=true; accept()')
  assert.equal(writes,0)
  h.run('close()')
  assert.equal(await h.run('confirm()'),true)
  assert.equal(reads,3)
  assert.equal(h.run('visible.value'),false)
  data.accepted=false; data.version=2
  const confirmation=h.run('confirm()')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(h.run('visible.value'),true)
  assert.equal(h.run('readComplete.value || agreed.value'),false)
  h.run('close()')
  assert.equal(await confirmation,false)
  assert.equal(writes,0)
})
test('切换报名后，先前的须知确认记录不能覆盖新报名', async t => {
  const requests=[]
  const h=setup('pages/jobs/components/departure-notice.vue',{
    get:()=>new Promise(resolve=>requests.push(resolve))
  },{appId:1,showStatus:true})
  t.after(h.stop)
  h.props.appId=2
  await vue.nextTick()
  requests[1]({data:{version:2,html:'新报名',accepted:false}})
  requests[0]({data:{version:1,html:'旧报名',accepted:true}})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(h.run('doc.value.html'),'新报名')
  assert.equal(h.run('doc.value.accepted'),false)
})
test('门店资料补齐后自动恢复预览，保留草稿，给店家的说明不含个人信息',async t=>{
  const defaults={name:'报名人甲',phone:'13900000000',storeName:'示例青旅',storeAddress:' ',storeContact:'店长',storePhone:'13800000000'}
  const copies=[]
  const h=setup('pages/jobs/components/tripartite-sign.vue',{
    uni:{setClipboardData:({data})=>copies.push(data)}
  },{appId:7,doc:{status:'store_confirmed',defaults}})
  t.after(h.stop)
  h.run("Object.assign(form,{idNo:'证件内容',health:'无',consistent:'yes',familyInformed:true,privacyAgreed:true});copyAddressHelp()")
  assert.equal(copies.length,1)
  assert.match(copies[0],/示例青旅.*商家工作台.*招募岗位.*补填地址.*详细地址.*刷新门店资料/)
  assert.doesNotMatch(copies[0],/电脑后台/)
  assert.doesNotMatch(copies[0],/证件内容|报名人甲|13900000000|13800000000/)
  h.props.doc={status:'store_confirmed',defaults:{...defaults,storeAddress:'门店新址'}}
  await vue.nextTick()
  assert.equal(h.run('storeBlocker.value'),'')
  assert.match(h.run('refreshMessage.value'),/资料已齐/)
  assert.equal(h.run("form.idNo==='证件内容' && form.familyInformed && form.privacyAgreed"),true)
  assert.equal(h.run('preview.value'),null)
  h.run('copyAddressHelp()')
  assert.equal(copies.length,1)
  h.props.doc={status:'terminated',defaults}
  await vue.nextTick()
  assert.equal(h.run('refreshMessage.value'),'')
})

test('复制补填说明只包含当前缺失项，不向门店复制个人资料',async t=>{
  const defaults={name:'报名人甲',phone:'13900000000',storeName:'示例青旅',storeAddress:'原地址',storePhone:'13800000000'}
  const copies=[]
  const h=setup('pages/jobs/components/tripartite-sign.vue',{
    uni:{setClipboardData:({data})=>copies.push(data)}
  },{appId:7,doc:{status:'store_confirmed',defaults}})
  t.after(h.stop)
  h.run('copyAddressHelp()')
  assert.match(copies[0],/示例青旅.*管理员.*店家联系人.*刷新门店资料/)
  assert.doesNotMatch(copies[0],/地址|报名人甲|13900000000|13800000000/)
  h.props.doc={status:'store_confirmed',defaults:{...defaults,storeAddress:'',storePhone:''}}
  await vue.nextTick()
  h.run('copyAddressHelp()')
  assert.match(copies[1],/补填地址.*店家联系人、店家联系电话/)
})

test('缺门店资料时短时自动复查，失败不打断，切走暂停，补齐后停止',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout']})
  let count=0
  const notices=[]
  const h=setup('pages/jobs/contract.vue',{
    onPageScroll(){}, todayCn:()=> '2026-12-13', toast:m=>notices.push(m),
    apiContract:async id=>{
      count++
      if(count===1) throw new Error('网络暂不可用')
      return {data:{arrival:{},status:'store_confirmed',tripartite:{status:'store_confirmed',defaults:{storeAddress:'详细地址'+id}}}}
    }
  })
  t.after(h.stop)
  h.run("appId.value=7;s.value=2;contractVisible.value=true;storeHint.value='缺地址'")
  await vue.nextTick()
  t.mock.timers.tick(14999)
  assert.equal(count,0)
  t.mock.timers.tick(1)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(count,1)
  assert.deepEqual(notices,[])
  h.run('contractVisible.value=false')
  await vue.nextTick()
  t.mock.timers.tick(300000)
  assert.equal(count,1)
  h.run('contractVisible.value=true')
  await vue.nextTick()
  t.mock.timers.tick(15000)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(h.run('c.value.tripartite.defaults.storeAddress'),'详细地址7')
  h.run("storeHint.value=''")
  await vue.nextTick()
  t.mock.timers.tick(300000)
  assert.equal(count,2)
})

test('手动刷新优先，过期的复查结果不会覆盖新地址或切换后的报名',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout']})
  const pending=[]
  const h=setup('pages/jobs/contract.vue',{
    onPageScroll(){},todayCn:()=> '2026-12-13',apiContract:()=>new Promise(resolve=>pending.push(resolve))
  })
  t.after(h.stop)
  const response=storeAddress=>({data:{arrival:{},status:'store_confirmed',tripartite:{status:'store_confirmed',defaults:{storeAddress}}}})
  h.run("appId.value=8;s.value=2;contractVisible.value=true;storeHint.value='缺地址'")
  await vue.nextTick()
  t.mock.timers.tick(15000)
  assert.equal(pending.length,1)
  const manual=h.run('load()')
  pending[1](response('新地址'))
  await manual
  pending[0](response(''))
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(h.run('c.value.tripartite.defaults.storeAddress'),'新地址')
  t.mock.timers.tick(30000)
  assert.equal(pending.length,3)
  h.run('appId.value=9')
  pending[2](response('旧报名地址'))
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(h.run('c.value.tripartite'),undefined)
  t.mock.timers.tick(500000)
  assert.equal(pending.length,3)
})

test('签署页只在缺资料时有限次复查，不轮询其他步骤',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout']})
  let count=0
  const h=setup('pages/jobs/contract.vue',{
    onPageScroll(){},todayCn:()=> '2026-12-13',
    apiContract:async()=>{count++;return {data:{arrival:{},tripartite:{status:'store_confirmed',defaults:{}}}}}
  })
  t.after(h.stop)
  h.run("appId.value=9;contractVisible.value=true;s.value=2")
  await vue.nextTick()
  t.mock.timers.tick(300000)
  assert.equal(count,0)
  h.run("storeHint.value='缺地址'")
  await vue.nextTick()
  for(let i=0;i<6;i++){t.mock.timers.tick(300000);await new Promise(resolve=>setImmediate(resolve))}
  assert.equal(count,4)
  h.run("s.value=3;storeHint.value='缺资料'")
  await vue.nextTick()
  t.mock.timers.tick(300000)
  assert.equal(count,4)
})

test('门店缺地址时明确说明，刷新防重入，补齐前后保留本人填写的内容', async t => {
  const defaults={name:'甲',storeName:'测试店',storeAddress:'  ',storeContact:'店长',storePhone:'10000000000'}
  let count=0,resolveReload
  const h=setup('pages/jobs/components/tripartite-sign.vue',{},{
    appId:7,doc:{status:'store_confirmed',defaults},
    reload:()=>new Promise(resolve=>{count++;resolveReload=resolve})
  })
  t.after(h.stop)
  assert.match(h.run('storeBlocker.value'),/还缺店家地址/)
  assert.match(h.run('storeBlocker.value'),/岗位工作地点不会自动填入协议.*门店详细地址/)
  assert.equal(h.run('canCall.value'),true)
  assert.ok(h.events.some(([name,hint])=>name==='storeHint'&&hint.includes('店家地址')))
  h.run("Object.assign(form,{idNo:'ID',health:'无',familyInformed:true,consistent:'yes',privacyAgreed:true})")
  const pending=h.run('refresh()')
  await h.run('refresh()')
  assert.equal(count,1)
  resolveReload(h.props.doc)
  await pending
  assert.match(h.run('refreshMessage.value'),/尚未补齐/)
  const next=h.run('refresh()')
  h.props.doc={...h.props.doc,defaults:{...defaults,storeAddress:'新地址'}}
  resolveReload(h.props.doc)
  await next
  assert.equal(h.run('storeBlocker.value'),'')
  assert.match(h.run('refreshMessage.value'),/资料已齐/)
  assert.equal(h.run('form.idNo'), 'ID')
  assert.equal(h.run("form.familyInformed && form.privacyAgreed && form.consistent === 'yes'"),true)
  h.props.doc.defaults.storePhone=''
  assert.equal(h.run('canCall.value'),false)
  assert.equal(h.run('refreshMessage.value'),'')
  assert.match(h.run('storeBlocker.value'),/店家联系电话/)
  assert.doesNotMatch(h.run('storeBlocker.value'),/地址|工作地点/)
  const stale=h.run('refresh()')
  h.props.appId=8
  resolveReload(h.props.doc)
  await stale
  assert.equal(h.run('form.idNo'),'')
  assert.equal(h.run('refreshMessage.value'),'')
  assert.equal(h.run('refreshing.value'),false)
})
test('三方协议：预览未读不得签署；版本或报名改变后原预览失效',async t=>{
 let writes=0;const h=setup('pages/jobs/components/tripartite-sign.vue',{post:async()=>{writes++;return{data:{record:{status:'pending'}}}}},{appId:1,doc:{version:'v1',body:'全文'}});t.after(h.stop)
 h.run("preview.value={hash:'h',text:'全文'};agree.value=true");await h.run('submit()');assert.equal(writes,0)
 h.run('onPreviewRead(true);agree.value=true');h.props.appId=2;assert.equal(h.run('preview.value'),null);assert.equal(h.run('previewRead.value'),false);assert.equal(h.run('agree.value'),false)
 h.run("preview.value={hash:'h2',text:'全文'};onPreviewRead(true);agree.value=true");await h.run('submit()');assert.equal(writes,1)
})
for (const alias of ['旅行小袋鼠','Sunny','旅人A','']) test(`三方协议：报名称呼 ${alias} 不带入证件姓名，门店修改后需重新预览`,async t=>{
  const calls=[]
  const defaults={name:alias,englishDisplayName:alias==='Sunny',phone:'13800000000',storeName:'测试店',storeAddress:'测试路',storeContact:'店长',storePhone:'13900000000'}
  const h=setup('pages/jobs/components/tripartite-sign.vue',{
    post:async(url,b)=>{calls.push({url,b});return {data:{hash:'预览摘要',text:'测试预览'}}}
  },{appId:6,doc:{status:'store_confirmed',defaults}})
  t.after(h.stop)
  assert.equal(h.run('form.name'),'')
  h.run("Object.assign(form,{name:'Sunny',idNo:' 1234 567x ',health:'无',emergencyPhone:'13500000000',emergencyName:'联系人',familyInformed:true,privacyAgreed:true,consistent:'yes'})")
  await h.run('makePreview()')
  assert.match(h.run('error.value'),/中文姓名/)
  assert.equal(calls.length,0)
  h.run("form.name=' 测试 • 姓名 '")
  await h.run('makePreview()')
  assert.equal(calls[0].b.name,'测试·姓名')
  assert.equal(calls[0].b.idNo,'1234567X')
  assert.equal(calls[0].b.englishDisplayName,undefined)
  h.props.doc.defaults.storeAddress='更新后的地址'
  assert.equal(h.run('preview.value'),null)
  assert.equal(h.run('form.name'),' 测试 • 姓名 ')
  assert.equal(h.run('agree.value'),false)
})
test('三方协议：门店资料只读，补全后可预览，只提交甲方填写的内容', async t => {
  const file = 'pages/jobs/components/tripartite-sign.vue'
  const markup = compiler.parse(fs.readFileSync(new URL(file,root),'utf8')).descriptor.template.content
  const merchant = markup.slice(markup.indexOf('乙方：本次报名店家'),markup.indexOf('视频沟通内容核对'))
  assert.match(merchant,/storeInfo\[f\.key\]/)
  assert.doesNotMatch(merchant,/<input|<textarea|v-model/)
  let posted
  const h = setup(file,{post:async (url,body) => { posted=body;return {data:{hash:'test',text:'三方协议正文'}} }},{
    appId:1, doc:{status:'store_confirmed',defaults:{name:'甲方',phone:'13800000000',storeName:'小院',storeAddress:'一号路',storePhone:'13900000000'}}
  })
  t.after(h.stop)
  h.run("Object.assign(form,{name:'甲方',idNo:'test',emergencyName:'联系人',emergencyPhone:'13700000000',health:'无',familyInformed:true,privacyAgreed:true,consistent:'yes'})")
  await h.run('makePreview()')
  assert.equal(posted,undefined)
  assert.match(h.run('error.value'),/店家/)
  h.props.doc.defaults.storeContact='店长'
  await h.run('makePreview()')
  assert.equal(h.run('storeInfo.value.storeContact'),'店长')
  assert.equal(h.run('preview.value.text'),'三方协议正文')
  assert.equal(posted.name,'甲方')
  assert.deepEqual(Object.keys(posted).filter(k=>k.startsWith('store')),[])
})
test('三方协议：门店改资料后不显示迟到的旧预览；离开签约页后不能继续提交', async t => {
  let resolvePreview, resolveNotice
  const writes=[]
  const h=setup('pages/jobs/components/tripartite-sign.vue',{
    post:(url,body)=>{writes.push(url);return new Promise(resolve=>{resolvePreview=resolve})}
  },{
    appId:33,beforeSign:()=>new Promise(resolve=>{resolveNotice=resolve}),
    doc:{version:'v1',body:'条款',status:'store_confirmed',defaults:{name:'甲',phone:'13800000000',storeName:'店',storeAddress:'地址',storeContact:'原联系人',storePhone:'13900000000'}}
  })
  t.after(h.stop)
  h.run("Object.assign(form,{name:'甲方',idNo:'id',health:'无',emergencyPhone:'13500000000',emergencyName:'紧急联系人',familyInformed:true,privacyAgreed:true,consistent:'yes'})")
  const preview=h.run('makePreview()')
  h.props.doc.defaults.storeContact='新联系人'
  resolvePreview({data:{hash:'旧摘要',text:'旧联系人'}})
  await preview
  assert.equal(h.run('preview.value'),null)
  assert.equal(h.run('form.emergencyName'),'紧急联系人')
  h.run("preview.value={hash:'新摘要'};onPreviewRead(true);agree.value=true")
  const signing=h.run('submit()')
  h.hooks.unmounted?.()
  resolveNotice(true)
  await Promise.resolve()
  assert.equal(writes.length,1)
  await signing
})
test('三方协议：切换账号或签约页退到后台时，旧历史正文不会回填',async t=>{
  let hide, receive
  const experience=vue.reactive({account:{id:7}})
  const h=setup('pages/jobs/components/tripartite-sign.vue',{
    experience, onHide:callback=>{hide=callback}, get:()=>new Promise(resolve=>{receive=resolve})
  },{appId:1,doc:{defaults:{name:'原用户',phone:'13800000000'}}})
  t.after(h.stop)
  h.run("form.health='原用户健康告知';historyText.value='第一版'")
  const reading=h.run('readHistory(2)')
  assert.equal(h.run('historyText.value'),'')
  hide()
  receive({data:{contentMasked:'第二版'}})
  await reading
  assert.equal(h.run('historyText.value'),'')
  const next=h.run('readHistory(3)')
  experience.account={id:8}
  receive({data:{contentMasked:'第三版'}})
  await next
  assert.equal(h.run('historyText.value'),'')
  assert.equal(h.run('form.health'),'')
  assert.equal(h.run('form.name'),'')
})
test('店家核对：正文到齐后立即可操作，签署需姓名与勾选，退回需理由',async t=>{
 let writes=0;const h=setup('pages/staff/components/volunteer-contract.vue',{post:async()=>{writes++;return{data:{}}}},{appId:1});t.after(h.stop)
 h.run("doc.value={status:'store_confirmed',record:{contractId:1,status:'pending',contentHash:'v1'}};reason.value='需补全'")
 await h.run("decide('reject')");assert.equal(writes,0)
 h.run("doc.value.record.contentMasked='本次协议';reason.value=''")
 await h.run("decide('reject')");assert.equal(writes,0)
 h.run("name.value='店长'");await h.run("decide('confirm')");assert.equal(writes,0)
 h.run("agree.value=true;name.value=''");await h.run("decide('confirm')");assert.equal(writes,0)
 h.run("name.value='店长'");await h.run("decide('confirm')");assert.equal(writes,1)
})
test('店家核对新一版协议时清空旧签名和退回理由，同一版本刷新可保留草稿',async t=>{
  let record={contractId:11,contentHash:'v1',status:'pending'}
  const h=setup('pages/staff/components/volunteer-contract.vue',{get:async()=>({data:{record}})},{appId:1})
  t.after(h.stop)
  await h.run('open()')
  h.run("name.value='店长';reason.value='第一版的差异';agree.value=true")
  await h.run('load()')
  assert.equal(h.run('reason.value'),'第一版的差异')
  record={contractId:12,contentHash:'v2',status:'pending'}
  await h.run('load()')
  assert.equal(h.run('reason.value'),'')
  assert.equal(h.run('name.value'),'')
  assert.equal(h.run('agree.value'),false)
})
test('切换店家身份后旧协议不能回到页面',async t=>{
  const identity=vue.ref({storeId:1,roleCode:'keeper'})
  let receive
  const h=setup('pages/staff/components/volunteer-contract.vue',{
    currentStaffStore:identity,staffGrantKey:grant=>grant.storeId,get:()=>new Promise(resolve=>{receive=resolve})
  },{appId:1})
  t.after(h.stop)
  const pending=h.run('open()')
  identity.value={storeId:2,roleCode:'keeper'}
  receive({data:{record:{contractId:1,contentMasked:'原门店协议'}}})
  await pending
  assert.equal(h.run('doc.value'),null)
  assert.equal(h.run('opened.value'),false)
})
test('换账号后，原经办人签署的回执不会覆盖新账号的协议',async t=>{
  const experience=vue.reactive({account:{id:1},mode:'staff'})
  let receive
  const h=setup('pages/staff/components/volunteer-contract.vue',{
    experience,post:()=>new Promise(resolve=>{receive=resolve})
  },{appId:1})
  t.after(h.stop)
  h.run("doc.value={status:'store_confirmed',record:{contractId:1,contentHash:'v1',contentMasked:'本次协议',status:'pending'}};name.value='原经办人';agree.value=true")
  const saving=h.run("decide('confirm')")
  experience.account={id:2}
  receive({data:{record:{contractId:1,status:'confirmed'}}})
  await saving
  assert.equal(h.run('doc.value'),null)
  assert.equal(h.run('name.value'),'')
  assert.equal(h.events.length,0)
})
test('预订：直接调用支付不能绕过须知，新报价清除同意状态',async t=>{
 let writes=0;const h=setup('pages/stays/pay.vue',{apiStayCreateOrder:async()=>{writes++},todayCn:()=> '2026-11-15'});t.after(h.stop)
 h.run("q.value={bookable:true,agreement:{title:'预订须知'}};quoteLoading.value=false;quotedKey.value=JSON.stringify(quoteParams());agreed.value=true")
 assert.equal(h.run('quoteReady.value'),true);await h.run('toPay()');assert.equal(writes,0);assert.equal(h.run('submitting.value'),false)
 h.run('onNoticeRead(true);agreed.value=true;onNoticeRead(false)');assert.equal(h.run('agreed.value'),false)
})

test('行前安全须知在换工确认信息步骤自动弹出，不展示独立卡片，签署和到店共用一次核验', () => {
 const read = file => fs.readFileSync(new URL(file,root),'utf8')
 const progress=read('pages/jobs/progress.vue'), notice=read('pages/jobs/components/departure-notice.vue')
 assert.match(progress,/jobType === 'volunteer'" :app-id="appId" :auto-prompt="detail.status === 'submitted'"/)
 assert.doesNotMatch(notice,/ma__entry|已确认，无需重复阅读/)
 assert.match(notice,/<k-agreement-reader [^>]+:read-seconds="3"/)
 assert.equal(read('pages/jobs/contract.vue').match(/<departure-notice /g).length,1)
})
test('仅行前须知三秒，离开页面不计时，三秒后仍须读到底，不代勾选',t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:0})
 const h=setup('components/k-agreement-reader/k-agreement-reader.vue', {}, {readSeconds:3})
 t.after(h.stop)
 assert.equal(h.run('remaining.value'),3)
 h.run('clock.start()');t.mock.timers.tick(2000);h.run('clock.pause()');t.mock.timers.tick(7000)
 assert.equal(h.run('remaining.value'),1)
 h.run('clock.start()');t.mock.timers.tick(1000)
 assert.equal(h.run('remaining.value'),0)
 assert.equal(h.run('complete.value'),false)
 h.run('reachedEnd=true; checkComplete()')
 assert.equal(h.run('complete.value'),true)
 h.run('clock.reset()');assert.equal(h.run('remaining.value'),3)
 assert.equal(AGREEMENT_READ_SECONDS,5)
})
