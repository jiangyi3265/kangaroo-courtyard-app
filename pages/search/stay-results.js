const PAGE_SIZE = 10

// 城市字典可能有同名区县或全称。只使用本省且有上架房源的城市，不把空交集当成全国。
const cityKey = s => String(s || '').trim().replace(/市$/, '').replace(/^伊犁(?:哈萨克自治)?州$/, '伊犁')

function listedCities(cities, listed) {
  const wanted = new Set(cities.map(cityKey).filter(Boolean))
  const matches = new Map()
  for (const entry of listed) {
    const city = String(entry.city || '').trim()
    if (wanted.has(cityKey(city)) && !matches.has(city)) {
      matches.set(city, { city, count: Number(entry.count) || 1 })
    }
  }
  return [...matches.values()]
}

// 每页最多 4 个请求。先查各城市的第一页，再按上架数量给仍有房源的城市翻页。
function provincePage(catalog, page, detailed) {
  const size = detailed ? 4 : 2
  let remaining = page - 1
  let pageNum = 1
  let active = catalog
  while (active.length && remaining >= Math.ceil(active.length / size)) {
    remaining -= Math.ceil(active.length / size)
    active = detailed ? [] : active.filter(c => c.count > pageNum * PAGE_SIZE)
    pageNum++
  }
  // 分批以城市为单位，当前轮最后一批不跨到下一轮。
  const offset = remaining * size
  const batch = active.slice(offset, offset + size)
  const hasMore = offset + size < active.length || (!detailed && active.some(c => c.count > pageNum * PAGE_SIZE))
  return { batch, pageNum, hasMore }
}

// 展示卡的跳转只来自服务端核价结果。列表的 available 仅表示房态，不能据此判断能否在线支付。
function validRoom(row) {
  if (!row?.stayId || !row.roomTypeId) return false
  const route = row.bookingChannel === 'direct_service' ? 'booking-chat' : row.bookingChannel === 'online' ? 'pay' : ''
  const params = ['stayId', 'roomTypeId', 'checkIn', 'checkOut', 'guests']
  return !!route && params.every(k => row[k] != null) &&
    row.bookingUrl === '/pages/stays/' + route + '?' + params.map(k => k + '=' + encodeURIComponent(row[k])).join('&')
}

function detailOnly(row) {
  const { roomTypeId, bookingUrl, bookingChannel, ...detail } = row
  return detail
}

async function fetchCity(query, pageNum, detailed, apiStayList, apiSearchRooms) {
  const errors = []
  const request = async fetch => {
    try {
      return await fetch()
    } catch (err) {
      if ([401, 403, 422, 423, 429].includes(Number(err?.code))) throw err
      errors.push(err)
      return null
    }
  }
  const [quotes, list] = await Promise.all([
    request(() => apiSearchRooms({ ...query })),
    detailed ? null : request(() => apiStayList({ city: query.city, keyword: query.keyword, pageNum, pageSize: PAGE_SIZE }))
  ])
  if (!quotes && !list) return { failure: errors[0] }
  const rooms = (quotes?.data || []).filter(validRoom)
  if (detailed) return { rows: rooms, total: rooms.length }
  const data = list?.data
  const stores = data?.rows || []
  const more = data?.hasMore ?? (Number(data?.total) > pageNum * PAGE_SIZE)
  // 分页以门店为准，房型查询本身不分页，不能每次追加都重复插入同一批推荐。
  const best = new Map()
  for (const room of rooms) {
    const key = String(room.stayId)
    if (!best.has(key)) best.set(key, room)
  }
  if (!list && pageNum > 1) return { failure: errors[0] }
  const rows = stores.map(s => best.get(String(s.stayId)) || detailOnly(s))
  // 房型搜索还可匹配房型介绍，单页时把门店关键词未命中的有效房型补到后面。
  if (pageNum === 1 && !more) rows.push(...best.values())
  return { rows, total: Number(data?.total) || stores.length, hasMore: more, partial: !!errors.length }
}

export async function searchStays({ query, cities, page = 1, dateError, detailed, apiStayList, apiSearchRooms, apiStayCities }) {
  if (dateError) throw new Error(dateError)
  let batch = [{ city: query.city }], pageNum = page, hasMore = false, total = 0
  if (Array.isArray(cities)) {
    const catalog = cities.length ? listedCities(cities, (await apiStayCities()).data || []) : []
    if (!detailed && !query.keyword) total = catalog.reduce((n, c) => n + c.count, 0)
    const selected = provincePage(catalog, page, detailed)
    batch = selected.batch
    pageNum = selected.pageNum
    hasMore = selected.hasMore
  } else if (detailed && page > 1) batch = []
  const results = await Promise.all(batch.map(({ city }) =>
    fetchCity({ ...query, city }, pageNum, detailed, apiStayList, apiSearchRooms)))
  if (results.length && results.every(r => r.failure)) throw results[0].failure
  const unique = new Map()
  for (const result of results) {
    for (const row of result.rows || []) {
      const id = detailed ? row.roomTypeId : row.stayId
      if (id && !unique.has(String(id))) unique.set(String(id), row)
    }
  }
  const rows = [...unique.values()]
  if (!Array.isArray(cities)) {
    hasMore = !!results[0]?.hasMore
    total = results[0]?.total || 0
  }
  const output = { rows, hasMore, total: Math.max(total, rows.length) }
  if (results.some(r => r.failure || r.partial)) output.partial = true
  return output
}
