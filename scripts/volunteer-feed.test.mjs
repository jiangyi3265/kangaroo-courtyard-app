import {test} from 'node:test'
import assert from 'node:assert/strict'
import {jobFeedGroups} from '../pages/jobs/job-feed.js'
import {remainingHeadcount} from '../pages/jobs/store-page.js'

const card = (id,reservedCount,headcount=1) => ({
  id,full:remainingHeadcount({jobType:'volunteer',reservedCount,hiredCount:0,headcount})===0
})
const tiles = (cards,type='volunteer') => jobFeedGroups(cards,type,item=>item.id===2 ? 420 : 200)
const ids = group => group.cols.map(col=>col.map(item=>item.id))

test('换工两列先排完可报岗位，再单独排满员岗位；追加数据和释放名额可重新分组',()=>{
  const input=[card(1,1),card(2,0),card(3,0),card(4,2)]
  const a=tiles(input)
  assert.deepEqual(a.map(ids),[[[2,3]],[[1,4]]])
  const b=tiles(input.concat(card(5,0),card(6,0)))
  assert.deepEqual(b.map(ids),[[[2,3,5,6]],[[1,4]]])
  assert.deepEqual(tiles([card(1,0),...input.slice(1)]).map(ids),[[[1,2,3]],[[4]]])
  assert.deepEqual(input.map(item=>item.id),[1,2,3,4])
})
test('没有岗位、全满、未设限、只剩一个岗位均不留空组，兼职和线上保持原布局',()=>{
  assert.deepEqual(tiles([]),[])
  assert.deepEqual(tiles([card(1,1)]).map(g=>g.key),['full'])
  assert.deepEqual(tiles([card(2,2,null)]).map(g=>g.key),['normal'])
  const cards=[card(1,1),card(2,0)]
  assert.deepEqual(tiles(cards,'parttime').map(ids),[[[1],[2]]])
  assert.deepEqual(tiles(cards,'online').map(ids),[[[1,2]]])
})
