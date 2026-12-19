import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse,babelParse} from '@vue/compiler-sfc'
import vm from 'node:vm'
import * as vue from 'vue'
import {mapEvents,meetingPoint,nearbyQuery} from '../pages/community/activity-nearby.js'
import {IDEA_GROUPS,ideaGroups,ideaRows,recommendedRows} from '../pages/community/activity-ideas.js'
import {activitySchedule,checkActivitySchedule} from '../pages/community/activity-schedule.js'
const read=name=>readFileSync(new URL('../pages/'+name+'.vue',import.meta.url),'utf8')
function run(name,extras,actions){
  const code=parse(read(name)).descriptor.scriptSetup.content
  const nodes=babelParse(code,{sourceType:'module'}).program.body
  const env={}
  for(const n of nodes.filter(n=>n.type==='ImportDeclaration'))for(const i of n.specifiers)env[i.local.name]=()=>{}
  Object.assign(env,vue,{experience:{account:{id:5}},setInterval:()=>0,clearInterval:()=>{},setTimeout,clearTimeout,uni:{},defineEmits:()=>{},R:{},...extras})
  return vm.runInNewContext(nodes.filter(n=>n.type!=='ImportDeclaration').map(n=>code.slice(n.start,n.end)).join('\n')+'\n'+actions,env)
}
test('only real open points; 10km, source, keywords, no location details in request',()=>{
  const center={latitude:36.061239,longitude:120.387356}
  const item={meetLat:36.08,meetLng:120.38,place:'广场',phase:'open',source:'yard',activityId:1}
  const list=[item,item,{...item,activityId:2,meetLat:36.062},{...item,activityId:3,meetLat:36.3},{...item,phase:'ended',activityId:4},{...item,activityId:5,meetLng:null}]
  assert.deepEqual(mapEvents(list,center,'广场').map(x=>x.activityId),[2,1])
  assert.equal(mapEvents(list,center,'','user').length,0)
  assert.equal(mapEvents(list,center,'读书').length,0)
  assert.equal(mapEvents(list,null).length,3)
  assert.deepEqual(nearbyQuery(center,'yard'),{lat:36.06,lng:120.39,source:'yard'})
  assert.equal(meetingPoint({meetLat:'',meetLng:0}),null)
})
test('map uses the location from the page once, supports nearby results and clears them on city mode',async()=>{
  let request
  const props=vue.reactive({city:'青岛',groups:[],source:'',keyword:'',center:null})
  const x=run('community/components/activity-map',{mapEvents,meetingPoint,nearbyQuery,defineProps:()=>props,onUnmounted:()=>{},
    post:async(path,data)=>{request=data;return {data:[{activityId:8,meetLat:36.07,meetLng:120.39,phase:'open',title:'读书会'}]}}
  },'({current,markers})')
  assert.equal(request,undefined)
  props.center={latitude:36.061,longitude:120.38};await new Promise(r=>setImmediate(r))
  assert.equal(x.current.value.activityId,8);assert.equal(x.markers.value[0].id,1);assert.equal(request.lat,36.06)
  props.center=null;props.city='成都';await vue.nextTick();assert.equal(x.current.value,null)
})
test('all batches and all weekdays yield valid future drafts, never publish',()=>{
  for(let day=0;day<14;day++){
    const now=Date.parse('2026-12-23T23:58:00+08:00')+day*86400000
    const titles=new Set()
    for(let i=0;i<10;i++){
      for(const item of ideaRows(i,null,now)){
        titles.add(item.title)
        assert.ok(item.title.length<=30)
        assert.equal(checkActivitySchedule(activitySchedule(item),{},now).error,undefined)
      }
    }
    assert.equal(titles.size,30)
  }
  assert.doesNotMatch(read('community/activity-mine').split('async function chooseIdea')[1].split('const activityText')[0],/apiCreateActivity/)
})
test('local recommendations match the time of year, city and recent interests without duplicated batches',()=>{
  for(let month=0;month<12;month++){
    const at=Date.UTC(2026,month,6)
    const rows=ideaGroups(at,[],'成都').flat()
    const titles=rows.map(x=>x.title)
    assert.equal(new Set(titles).size,30)
    assert.equal(new Set(rows.map(x=>x.intro)).size,30)
    assert.ok(!titles.includes('海边步道找三种蓝'))
  }
  const at=Date.UTC(2026,11,7)
  assert.equal(ideaRows(0,null,at,['户外活动'],'青岛')[1].title,'海边步道找三种蓝')
  assert.equal(ideaRows(0,null,at,['手作课程'],'成都')[2].title,'窗花盲盒交换局')
})
test('model, offline fallback and stale response after city switch',async()=>{
  const props=vue.reactive({city:'青岛'})
  let done
  const x=run('community/components/activity-ideas',{defineProps:()=>props,onMounted:()=>{},onUnmounted:()=>{},IDEA_GROUPS,ideaGroups,recommendedRows,post:()=>new Promise(r=>{done=r})},'({generate,rows})')
  let pending=x.generate(0);done({data:{source:'model',rows:ideaRows(0,null,Date.now(),[],props.city)}});await pending
  assert.equal(x.rows.value.length,3);assert.equal(x.rows.value.every(item=>item.model),true)
  pending=x.generate(1);done({data:{source:'local',rows:[]}});await pending
  assert.equal(x.rows.value.length,3);assert.equal(x.rows.value.some(item=>item.model),false)
  pending=x.generate(2);props.city='北京';await vue.nextTick();done({data:{source:'model',rows:ideaRows(2)}});await pending
  assert.equal(x.rows.value.length,0)
})
test('ordinary recall hides old link, prompt, same-size updates and delayed stale responses',async()=>{
  const x=run('notice/care-chat',{},'visible=true;owner=5;channel.value="booking";({apply,rows,ratingId})')
  const old={msgId:1,senderRole:'agent',content:'https://example.org',recallSeconds:90}
  await x.apply({rows:[old]},false,0)
  x.ratingId.value=1
  await x.apply({rows:[{...old,recalled:1}],recalledIds:[1]},false,0)
  await x.apply({rows:[old]},false,0)
  assert.equal(x.rows.value[0].links.length,0)
  assert.equal(x.rows.value[0].recalled,true)
  assert.equal(x.ratingId.value,0)
  assert.doesNotMatch(x.rows.value[0].content,/example/)
})
test('guest and staff each have exactly one feedback entry',()=>{
  const s=read('profile/index')
  const [staff,user]=s.split('<!-- 1 我的 -->')
  for(const section of [staff,user])assert.equal(section.match(/go\(R.feedback\)/g)?.length,1)
  assert.doesNotMatch(read('notice/care-chat'),/go\(R\.feedback\)|意见反馈/)
  assert.ok(read('auth/login').includes('go(R.feedback)'))
})

test('我的页反馈紧接旅行袋鼠，游客也能打开，团队和保险入口仍按权限留在宫格下',()=>{
  const page=read('profile/index')
  const cards=page.slice(page.indexOf('<view v-if="signedIn && travelPetEnabled"'),page.indexOf('<!-- 2 个人资料 -->'))
  const render=vue.compile('<view>'+cards,{isCustomElement:()=>true})
  // 用户首页按 flex order 排列，反馈卡必须覆盖普通 mine-links 的底部顺序。
  assert.match(page,/\.mine > \.mine-links\.mine-feedback\s*\{\s*order:\s*2;/)
  for(const [signedIn,travelPetEnabled,teamReportsAllowed,insuranceAccountVisible] of [
    [false,true,false,false],[true,true,false,false],[true,true,true,false],
    [true,false,false,true],[true,true,true,true]
  ]) {
    const paths=[]
    const ctx={signedIn,travelPetEnabled,teamReportsAllowed,insuranceAccountVisible,merchantStaff:false,
      groups:[],petCardArt:'',R:{feedback:'/feedback'},go:path=>paths.push(path)}
    const views=render(ctx,[]).children.filter(v=>v.props?.class)
    const expected=[]
    if(signedIn && travelPetEnabled)expected.push('pet-card')
    expected.push('mine-links mine-feedback')
    if(signedIn)expected.push('card grid-card grid-card--all')
    if(teamReportsAllowed || insuranceAccountVisible)expected.push('mine-links')
    assert.deepEqual(views.map(v=>v.props.class),expected)
    const links=views.filter(v=>v.props.class.startsWith('mine-links'))
    for(const card of links)for(const row of card.children)row.props?.onClick?.()
    assert.deepEqual(paths,['/feedback',...(teamReportsAllowed?['/pages/profile/team-reports']:[]),
      ...(insuranceAccountVisible?['/pages/staff/insurance-account?tab=account']:[])])
  }
})

test('booking guest can open internal stays or copy URLs until recalled; a newer reply remains',async()=>{
  const x=run('stays/booking-chat',{},'visible=true;owner=5;({render,bookingActions,rows})')
  const old={msgId:10,senderRole:'agent',rateable:1,content:'「房源」青岛小院\n/pages/stays/detail?stayId=6\nhttps://example.com'}
  await x.render({rows:[old]},false,0)
  const links=x.bookingActions(x.rows.value[0])
  assert.equal(links[0].id,'6')
  assert.equal(links[1].id,'')
  assert.match(links[1].label,/复制网址/)
  assert.equal(x.bookingActions({...old,senderRole:'user'}).length,0)
  const next={msgId:11,senderRole:'agent',rateable:1,content:'最新答复'}
  await x.render({rows:[next],recalledIds:[10]},false,0)
  assert.equal(x.rows.value.length,2)
  assert.equal(x.bookingActions(x.rows.value[0]).length,0)
  assert.deepEqual(Array.from(x.rows.value.filter(r=>r.rateable),r=>r.msgId),[11])
  assert.equal(x.rows.value[1].content,next.content)
  await x.render({rows:[old,next]},false,0)
  assert.equal(x.rows.value[0].recalled,true)
  assert.doesNotMatch(JSON.stringify(x.rows.value),/example|stayId/)
})
test('agent confirmation sends a channel-scoped recall without clearing an unsent draft',async()=>{
  let dialog,path
  const x=run('notice/care-chat',{uni:{showModal:o=>{dialog=o}},post:async p=>{path=p}},
    'visible=true;owner=5;path="/app/care/rooms/booking/3";agent.value=true;loading.value=true;draft.value="草稿";({recall,rows,draft})')
  const m={msgId:10,content:'发送错了',until:Date.now()+60000}
  x.rows.value=[m]
  x.recall(m);await dialog.success({confirm:false})
  assert.equal(path,undefined)
  x.recall(m);await dialog.success({confirm:true})
  assert.equal(path,'/app/care/rooms/booking/3/recall/10')
  assert.equal(x.draft.value,'草稿')
  assert.equal(x.rows.value[0].recalled,true)
})
