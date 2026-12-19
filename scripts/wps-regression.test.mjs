import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {salaryPayload,jobBenefits} from '../common/job-salary.js'
import {welfareCard} from '../pages/jobs/store-page.js'
import {editPayload,differences} from '../pages/host/store-change-form.js'
test('换工保留可选满月福利，不带工资和提成，全职兼职照常计薪',()=>{
 const f={jobType:'volunteer',salaryEnabled:true,salary:77,salaryType:'daily',monthRedpacket:true,bonusDesc:'赠门票',commissionEnabled:true,commissionDesc:'5%'}
 const p=salaryPayload(f)
 assert.equal(jobBenefits(f).salaryEnabled,false)
 assert.equal(p.salary,0)
 assert.equal(p.commissionDesc,null)
 assert.equal(p.monthRedpacket,true)
 assert.equal(salaryPayload({...f,monthRedpacket:false}).monthRedpacket,false)
 assert.equal(p.bonusDesc,'赠门票')
 assert.deepEqual(welfareCard({...f,compensationText:'77元'}, {redpacket:true}).items,['做满一个月可能有红包','额外福利：赠门票'])
 for(const jobType of ['parttime','fulltime'])assert.equal(salaryPayload({...f, jobType}).salary,77)
})
test('门店修改包含路线和真实设施，仅发送修改过的字段',()=>{
 const before={travelRail:'出站直行',facilities:'wifi',intro:'不变'}, after={...before,travelRail:'出站左转',facilities:'wifi,ac',hostUserId:99}
 const p=editPayload(false,before,after,'核实路线')
 assert.deepEqual(p.changes,{travelRail:'出站左转',facilities:'wifi,ac'})
 assert.equal(differences({changes:p.changes,previous:p.seen,jobId:0}).length,2)
})
test('保留原生微信客服，普通咨询可打分，订房能插入小程序房源',()=>{
 const chat=readFileSync(new URL('../pages/notice/care-chat.vue',import.meta.url),'utf8')
 assert.match(chat,/open-type="contact"/)
 assert.match(chat,/\/rating\//)
 assert.match(chat,/\/pages\/stays\/detail\?stayId=/)
 assert.match(chat,/\/app\/stay\/list/)
 const inbox=readFileSync(new URL('../pages/messages/index.vue',import.meta.url),'utf8')
 assert.doesNotMatch(inbox,/袋鼠在线客服|联系袋鼠全球青年客服/)
 assert.match(inbox,/客服工作台/)
})

test('换工福利独立提交，审核前后能看清勾选状态',()=>{
 const p=editPayload(true,{monthRedpacket:'1'},{monthRedpacket:'0'},'增加福利')
 assert.deepEqual(p.changes,{monthRedpacket:'0'})
 const [diff]=differences({jobId:'12',changes:p.changes,previous:p.seen})
 assert.equal(diff.before,'未勾选')
 assert.equal(diff.after,'已勾选')
})
import {feedbackRequest} from '../pages/notice/feedback-model.js'
test('反馈不附加用户资料，失败重试保留提交编号，换内容重新生成',()=>{
 assert.throws(()=>feedbackRequest(' \n '))
 assert.throws(()=>feedbackRequest('a'.repeat(1001)))
 assert.equal(feedbackRequest('a'.repeat(1000)).question.length,1000)
 const q=feedbackRequest(' 你好 ')
 assert.deepEqual(Object.keys(q).sort(),['id','question'])
 assert.match(q.id,/^[0-9a-f]{32}$/)
 assert.equal(feedbackRequest('你好',q),q)
 assert.notEqual(feedbackRequest('另一条建议',q).id,q.id)
 const page=readFileSync(new URL('../pages/notice/feedback.vue',import.meta.url),'utf8')
 assert.match(page,/post\('\/app\/care\/question',last,\{auth:false,retry:false\}\)/)
})
