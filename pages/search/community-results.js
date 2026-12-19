// 省份只请求一次当前列表，用城市字典过滤，避免向每个城市分别发请求。
const cityKey = name => String(name || '').trim().replace(/市$/, '')
  .replace(/(?:哈萨克)?自治州$/, '').replace(/^伊犁州$/, '伊犁')

export async function searchCommunity({ kind, keyword, city, cities, page = 1,
  apiFeed, apiActivities, apiBuddies, communityEnabled = true }) {
  const empty = { rows: [], hasMore: false, total: 0 }
  const activities = kind === 'activities', buddy = kind === 'buddy'
  if (!activities && (!communityEnabled || (!buddy && kind !== 'posts'))) return empty
  if ((activities || buddy) && page > 1) return empty
  const province = Array.isArray(cities)
  const places = province ? cities : city ? [city] : null
  const allowed = places && new Set(places.map(cityKey).filter(Boolean))
  if (allowed && !allowed.size) return empty
  const term = String(keyword || '').trim()
  const params = {}
  if (!province && city) params.city = city
  let source, hasMore = false, partial = false
  if (activities) {
    // /app/activities 只接受城市、来源和分类，结果按天分组，最多 100 条。
    const { data } = await apiActivities(params)
    source = (data.groups || []).flatMap(group => group.items || [])
    partial = source.length >= 100
  } else {
    if (term) params.keyword = term
    if (!buddy) params.page = page
    const { data } = await (buddy ? apiBuddies(params) : apiFeed(params))
    source = data.rows || []
    hasMore = !buddy && !!data.hasMore
    partial = buddy && source.length >= 50
  }
  const words = term.toLowerCase().split(/\s+/).filter(Boolean)
  const seen = new Set(), rows = []
  for (const item of source) {
    const id = activities ? item.activityId : item.postId
    if (!id || seen.has(id) || (allowed && !allowed.has(cityKey(item.city)))) continue
    if (activities) {
      if (!communityEnabled && item.source === 'user') continue
      const text = [item.title, item.place, item.kind, item.city].join(' ').toLowerCase()
      if (!words.every(word => text.includes(word))) continue
    } else if (!buddy && item.kind === 'buddy') continue
    seen.add(id)
    rows.push({ ...item, cover: item.cover || item.img || item.images?.[0] || '' })
  }
  return { rows, hasMore, total: rows.length, partial }
}
