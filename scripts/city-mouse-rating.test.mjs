import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const page = path => readFileSync(new URL('../pages/' + path, import.meta.url), 'utf8')
const card = page('jobs/components/city-coordinator.vue')
const review = page('profile/review.vue')
const computed = fn => ({ get value() { return fn() } })

test('城市鼠名片显示本人星级，没有星级时不默认满分，官方客服不展示星级', () => {
  const code = card.slice(card.indexOf('const hasMouse ='),card.indexOf('const contactName ='))
  const render = Function('props','computed',code + 'return hasMouse.value ? rating.value || "暂无评分" : null')
  assert.match(card,/v-if="hasMouse" class="coordinator__rating"/)
  assert.match(card,/rating \|\| '暂无评分'/)
  for (const rating of [undefined,null,0,-1,6,'bad']) assert.equal(render({contact:{kind:'manager',rating}},computed),'暂无评分')
  assert.equal(render({contact:{kind:'manager',rating:'4.5'}},computed),'4.5 分')
  assert.equal(render({contact:{kind:'manager',rating:5}},computed),'5.0 分')
  assert.equal(render({contact:{kind:'service',rating:4}},computed),null)
})

test('换工评价对同一城市鼠仅打一次分，其他身份、未选星级不写入', () => {
  const code = review.slice(review.indexOf('const hostStars ='),review.indexOf('function resetQuestions'))
  const send = review.slice(review.indexOf('    if (host.value) { payload.hostStars'),review.indexOf('    const res = await apiWriteReview'))
  const submit = Function('target','computed','ref','hostScore','mouseScore',code+
    'const payload={}; hostStars.value=hostScore; mouseStars.value=mouseScore;\n'+send+'\nreturn payload')
  const vote = (bizType,id,n) => submit({value:{bizType,host:{userId:3},cityMouse:{userId:id}}},computed,value=>({value}),4,n)
  assert.equal(vote('application',3,0).cityMouseStars,4)
  assert.equal(vote('application',7,0).cityMouseStars,undefined)
  assert.equal(vote('application',7,2).cityMouseStars,2)
  assert.equal(vote('application',7,2).cityMouseId,7)
  assert.equal(vote('stay_order',3,0).cityMouseStars,undefined)
})
