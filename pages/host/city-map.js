import areas from './city-geography.json'

// 只绘制本城和接壤城市的行政轮廓，固定视野，无街道和区县图层。
export function surroundingMap(home, selected) {
  const current = Object.values(areas).find(area => area.aliases.includes(home))
  if (!current) return null
  const neighbors = current.near.map(code => areas[code])
  const regions = [current, ...neighbors]
  const points = regions.flatMap(region => region.rings.flat())
  const xs = points.map(p => p[0]), ys = points.map(p => p[1])
  const left = Math.min(...xs), top = Math.max(...ys)
  const ratio = Math.cos(current.center[1] * Math.PI / 180)
  const width = Math.max(.01, (Math.max(...xs) - left) * ratio), height = Math.max(.01, top - Math.min(...ys))
  const scale = Math.min(302/width, 186/height)
  const project = ([x,y]) => [(160 + ((x-left)*ratio-width/2)*scale).toFixed(1), (102 + (top-y-height/2)*scale).toFixed(1)]
  const shape = regions.map((region,index) => {
    const d = region.rings.map(ring => 'M' + ring.map(point => project(point).join(',')).join('L') + 'Z').join('')
    const color = index === 0 ? '#709478' : selected === region.name ? '#dfab63' : '#dce7dc'
    return '<path d="'+d+'" fill="'+color+'" stroke="white" stroke-width="1"/>'
  }).join('')
  const labels = regions.map((region,index) => { const [x,y]=project(region.center);return '<circle cx="'+x+'" cy="'+y+'" r="6" fill="white"/><text x="'+x+'" y="'+y+'" dy="3" font-size="8" text-anchor="middle" fill="#304d37">'+(index || '★')+'</text>' }).join('')
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 204">'+shape+labels+'</svg>'
  const bytes = Uint8Array.from(svg.replace('★','&#9733;'), c=>c.charCodeAt(0))
  const encoded = typeof uni.arrayBufferToBase64 === 'function' ? uni.arrayBufferToBase64(bytes.buffer) : btoa(String.fromCharCode(...bytes))
  return {image:'data:image/svg+xml;base64,'+encoded,neighbors}
}
