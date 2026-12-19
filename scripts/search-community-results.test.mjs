import test from 'node:test'
import assert from 'node:assert/strict'
import { searchCommunity } from '../pages/search/community-results.js'

function fixture(rows) {
  const calls = []
  const api = kind => async params => {
    calls.push([kind, params])
    return { data: kind === 'activities' ? { groups: [{ items: rows.slice(0, 1) }, { items: rows.slice(1) }] }
      : { rows, hasMore: true } }
  }
  return { calls, apiActivities: api('activities'), apiBuddies: api('buddy'), apiFeed: api('posts') }
}

for (const kind of ['activities', 'buddy', 'posts']) {
  test(kind + ' 仅指定城市时不传空关键词，跨市、重复和无编号项不显示', async () => {
    const id = kind === 'activities' ? 'activityId' : 'postId'
    const row = { [id]: 4, city: '青岛市', title: '看日落', ...(kind === 'activities'
      ? { img: 'sun.jpg' } : { kind: kind === 'buddy' ? 'buddy' : 'daily', images: ['sun.jpg'] }) }
    const env = fixture([row, row, { ...row, [id]: 5, city: '济南' }, { city: '青岛' }])
    const res = await searchCommunity({ ...env, kind, city: '青岛', keyword: ' ', cities: null })
    assert.deepEqual(env.calls, [[kind, kind === 'posts' ? { city: '青岛', page: 1 } : { city: '青岛' }]])
    assert.equal(res.total, 1)
    assert.equal(res.rows[0][id], 4)
    assert.equal(res.rows[0].cover, 'sun.jpg')
    assert.equal(res.hasMore, kind === 'posts')
  })
  test(kind + ' 全省不逐市请求，保留自治州全称，排除其他省', async () => {
    const id = kind === 'activities' ? 'activityId' : 'postId'
    const env = fixture(['伊犁', '伊犁哈萨克自治州', '青岛', '乌鲁木齐市'].map((city, i) => ({ city, [id]: i + 1 })))
    const result = await searchCommunity({ ...env, kind, city: '新疆', cities: ['伊犁哈萨克自治州', '乌鲁木齐'] })
    assert.equal(env.calls.length, 1)
    assert.ok(!('city' in env.calls[0][1]))
    assert.deepEqual(result.rows.map(r => r[id]), [1, 2, 4])
    assert.equal((await searchCommunity({ ...env, kind, cities: [] })).total, 0)
    assert.equal(env.calls.length, 1)
  })
}

test('活动按名称、地点检索，关闭社区后隐藏用户自发活动，保留商家活动', async () => {
  const env = fixture(['user', 'merchant', 'yard'].map((source, i) => ({
    activityId: i + 1, source, city: '大理', title: '音乐会', place: i === 2 ? '古城' : '海边'
  })))
  const args = { ...env, city: '大理', communityEnabled: false, keyword: '海边 音乐' }
  for (const kind of ['buddy', 'posts']) assert.equal((await searchCommunity({ ...args, kind })).total, 0)
  const res = await searchCommunity({ ...args, kind: 'activities' })
  assert.deepEqual(res.rows.map(x => x.activityId), [2])
  assert.deepEqual(env.calls, [['activities', { city: '大理' }]])
})

test('搭子按独立列表查，同步的活动仍以帖子编号打开，信息流不重复显示搭子', async () => {
  const buddy = { postId: 6, activityId: 88, kind: 'buddy', timeText: '明天' }
  const env = fixture([buddy])
  const args = { ...env, kind: 'buddy', keyword: '徒步' }
  const result = await searchCommunity(args)
  assert.equal(result.rows[0].postId, 6)
  assert.equal(result.hasMore, false)
  await searchCommunity({ ...args, page: 2 })
  assert.deepEqual(env.calls, [['buddy', { keyword: '徒步' }]])
  const posts = fixture([buddy, { postId: 7, kind: 'diary' }])
  const next = await searchCommunity({ ...posts, kind: 'posts', page: 2, keyword: ' 徒步 ' })
  assert.deepEqual(posts.calls, [['posts', { keyword: '徒步', page: 2 }]])
  assert.deepEqual(next.rows.map(x => x.postId), [7])
  assert.equal(next.hasMore, true)
})

test('达到列表上限标记部分结果，加载失败向上报告', async () => {
  for (const kind of ['activities', 'buddy']) {
    const rows = Array.from({ length: kind === 'buddy' ? 50 : 100 }, (_, i) => ({ postId: i + 1, activityId: i + 1 }))
    assert.equal((await searchCommunity({ ...fixture(rows), kind })).partial, true)
  }
  await assert.rejects(searchCommunity({ kind: 'posts', apiFeed: async () => { throw new Error('断网') } }), /断网/)
})
