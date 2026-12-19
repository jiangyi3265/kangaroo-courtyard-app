// 仅用于用户端「切换城市」。其他表单仍使用原始区县目录，员工授权也不走此映射。
const normal = text => String(text || '').trim().toLowerCase().replace(/\s+/g, '')
function isCity(row) {
  if (row.level && row.level !== 'city') return false
  // 字典对部分省直管县也标 city；地区和特别行政区仍按城市级展示。
  const label = row.fullName || row.name
  return !/[县区]$/.test(label) || /(地区|特别行政区)$/.test(label)
}

export function buildSwitchDirectory(rows) {
  const all = [], cities = new Map(), codes = new Map(), aliases = new Map()
  for (const row of rows) {
    if (!isCity(row)) continue
    const name = row.cityName || row.name
    if (cities.has(name)) continue
    const city = { ...row, name, fullName: row.fullName || row.name }
    all.push(city)
    for (const key of [row.name, city.fullName, name]) cities.set(key, city)
    if (row.adcode) codes.set(String(row.adcode), city)
  }

  // 历史可能存了「鼓楼区」等重名区县，不能凭先后顺序猜所属市。定位优先按行政区划码查找。
  for (const row of rows) {
    if (isCity(row)) continue
    const city = cities.get(row.parentName) || cities.get(row.cityName)
    if (!city) continue
    if (row.adcode) codes.set(String(row.adcode), city)
    for (const key of [row.name, row.fullName]) {
      if (key) aliases.set(key, aliases.has(key) && aliases.get(key) !== city ? null : city)
    }
    // 输入县名、别名或拼音也可找到所属市，但区县本身永远不是选项。
    city.searchAliases = [city.searchAliases, row.fullName, row.name, row.pinyin, row.searchAliases].filter(Boolean).join(',')
  }
  const resolve = (name, adcode) => codes.get(String(adcode)) || cities.get(name) || aliases.get(name)
  function exact(keyword) {
    const query = normal(keyword)
    if (!query) return []
    const city = cities.get(query)
    if (city) return [city]
    return all.filter(row => normal(row.pinyin) === query || normal(row.searchAliases).split(',').includes(query))
  }
  return { all, resolve, exact }
}
