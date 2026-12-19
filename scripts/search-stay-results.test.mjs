import assert from 'node:assert/strict'
import test from 'node:test'
import { searchStays } from '../pages/search/stay-results.js'

const query = { checkIn: '2026-12-21', checkOut: '2026-12-28', guests: '1' }
const yili = '伊犁哈萨克自治州'
function room(stayId, roomTypeId, direct = false) {
  return {
    ...query, stayId, roomTypeId, bookingChannel: direct ? 'direct_service' : 'online',
    bookingUrl: '/pages/stays/' + (direct ? 'booking-chat' : 'pay') + '?stayId=' + stayId +
      '&roomTypeId=' + roomTypeId + '&checkIn=' + query.checkIn + '&checkOut=' + query.checkOut + '&guests=1'
  }
}
const online = room(1, 101)
const direct = room(2, 102, true)
const listed = (rows, total = rows.length) => ({ data: { rows, total } })
const denied = code => async () => { throw Object.assign(new Error('请求失败'), { code }) }

test('新疆宽泛找住宿按有房城市取交集，包含未开通支付的非直营店，与可订房型按门店去重', async () => {
  const calls = []
  const result = await searchStays({
    query: { ...query, city: '新疆' }, cities: ['乌鲁木齐市', '哈密', yili, yili],
    apiStayCities: async () => ({ data: [{ city: '青岛', count: 4 }, { city: yili, count: 2 }, { city: '乌鲁木齐', count: 1 }] }),
    apiStayList: async q => {
      calls.push(q.city)
      assert.equal(q.keyword, undefined)
      assert.equal(q.checkIn, undefined)
      return q.city === yili ? listed([{ stayId: '1' }, { stayId: 3, available: true, operateMode: 'managed' }]) : listed([{ stayId: 2 }])
    },
    apiSearchRooms: async q => {
      calls.push(q.city)
      assert.equal(q.checkOut, query.checkOut)
      return { data: q.city === yili ? [online, room(1, 111)] : [direct] }
    }
  })
  assert.deepEqual(calls.sort(), [yili, yili, '乌鲁木齐', '乌鲁木齐'].sort())
  assert.deepEqual(result, { rows: [online, { stayId: 3, available: true, operateMode: 'managed' }, direct], total: 3, hasMore: false })
})

test('省内没有上架城市不查全国、无有效省份不发请求，日期错误优先显示', async () => {
  const params = { query, apiStayCities: async () => ({ data: [{ city: '青岛', count: 5 }] }) }
  for (const cities of [[], [yili]]) assert.deepEqual(await searchStays({ ...params, cities }), { rows: [], total: 0, hasMore: false })
  await assert.rejects(searchStays({ query, dateError: '日期无效' }), /日期无效/)
})

test('伊犁简称和全称都沿用房源实际登记的地名，保留一城失败时另一城的结果', async () => {
  const result = await searchStays({
    query, cities: [yili], detailed: true,
    apiStayCities: async () => ({ data: [{ city: '伊犁' }, { city: yili }, { city: '青岛' }] }),
    apiSearchRooms: async ({ city }) => {
      if (city === '伊犁') return { data: [online] }
      throw new Error('房态加载失败')
    }
  })
  assert.deepEqual(result, { rows: [online], total: 1, hasMore: false, partial: true })
})

test('明确日期、人数、床型或预算只展示满足条件的结果，没房不补普通门店', async () => {
  const request = { ...query, city: yili, roomType: '双床房 独卫', keyword: '车站', maxPrice: '200', minPrice: '30' }
  let lists = 0
  const args = {
    detailed: true, query: request, cities: null,
    apiStayList: async () => { lists++; return listed([{ stayId: 1 }]) },
    apiSearchRooms: async q => { assert.deepEqual(q, request); return { data: [online, online, room(1, 103)] } }
  }
  assert.deepEqual((await searchStays(args)).rows, [online, room(1, 103)])
  assert.deepEqual((await searchStays({ ...args, apiSearchRooms: async () => ({ data: [] }) })).rows, [])
  assert.equal(lists, 0)
})

test('列表不能自行提供预订入口，房型缺少真实链接、链接错房或外链时都不能下单', async () => {
  const result = await searchStays({
    query: { ...query, city: '乌鲁木齐' },
    apiStayList: async () => listed([{ stayId: 7, bookingUrl: online.bookingUrl, roomTypeId: 101, bookingChannel: 'online' }]),
    apiSearchRooms: async () => ({ data: [{ ...online, bookingUrl: '' }, { ...online, stayId: 7 }, { ...direct, bookingUrl: 'https://example.test' }] })
  })
  assert.deepEqual(result.rows, [{ stayId: 7 }])
})

test('单城市连续翻页不重复追加首批房型，并保留后页对应的真实预订入口', async () => {
  const args = {
    query: { ...query, city: '乌鲁木齐' },
    apiSearchRooms: async () => ({ data: [online, room(11, 111)] }),
    apiStayList: async q => listed(q.pageNum === 1 ? Array.from({ length: 10 }, (_, i) => ({ stayId: i + 1 })) : [{ stayId: 11 }], 11)
  }
  const a = await searchStays(args), b = await searchStays({ ...args, page: 2 })
  assert.equal(a.hasMore, true)
  assert.equal(a.rows.length, 10)
  assert.equal(a.total, 11)
  assert.deepEqual(b, { rows: [room(11, 111)], total: 11, hasMore: false })
})

test('跨城分批限制并发，城市数量为奇数、单城多页时没有漏店和重复', async () => {
  const cities = [yili, '喀什地区', '乌鲁木齐', '克拉玛依', '哈密']
  const data = cities.map((city, i) => ({ city, count: [21, 3, 14, 1, 2][i] }))
  let pending = 0, peak = 0
  const pause = async () => {
    peak = Math.max(peak, ++pending)
    await new Promise(r => setImmediate(r))
    pending--
  }
  const seen = []
  for (let page = 1; page <= 10; page++) {
    const result = await searchStays({
      query, cities, page, apiStayCities: async () => ({ data }),
      apiSearchRooms: async () => { await pause(); return { data: [] } },
      apiStayList: async ({ city, pageNum, pageSize }) => {
        await pause()
        const index = cities.indexOf(city), total = data[index].count
        const stores = Array.from({ length: total }, (_, i) => ({ stayId: index * 100 + i + 1 }))
        return listed(stores.slice((pageNum - 1) * pageSize, pageNum * pageSize), total)
      }
    })
    seen.push(...result.rows.map(r => r.stayId))
    assert.equal(result.total, 41)
    if (!result.hasMore) break
  }
  assert.equal(seen.length, 41)
  assert.equal(new Set(seen).size, 41)
  assert.ok(peak > 0 && peak <= 4)
})

test('省内前几城无符合条件的房型时仍可继续查询，门店清单不会混入', async () => {
  const cities = ['阿克苏地区', '喀什地区', '乌鲁木齐', '克拉玛依', yili]
  const args = {
    detailed: true, query: { ...query, roomType: '大床房' }, cities,
    apiStayCities: async () => ({ data: cities.map(city => ({ city, count: 1 })) }),
    apiSearchRooms: async q => ({ data: q.city === yili ? [online] : [] })
  }
  assert.deepEqual(await searchStays(args), { rows: [], hasMore: true, total: 0 })
  assert.deepEqual(await searchStays({ ...args, page: 2 }), { rows: [online], hasMore: false, total: 1 })
})

test('网络故障保留成功渠道并标明部分结果，全部失败、无权限、关闭功能、参数错误不当成无房', async () => {
  const args = { query, apiStayList: async () => listed([{ stayId: 22 }]), apiSearchRooms: denied(503) }
  assert.deepEqual(await searchStays(args), { rows: [{ stayId: 22 }], hasMore: false, total: 1, partial: true })
  await assert.rejects(searchStays({ ...args, apiStayList: denied(503) }), { code: 503 })
  for (const code of [401, 403, 422, 423, 429]) {
    await assert.rejects(searchStays({ ...args, apiSearchRooms: denied(code) }), { code })
  }
})
