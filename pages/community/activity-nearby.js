export function meetingPoint(item) {
  const latitude=Number(item.meetLat),longitude=Number(item.meetLng)
  return latitude>=3 && latitude<=55 && longitude>=73 && longitude<=136 ? {latitude,longitude} : null
}

export function nearbyQuery(center,source) {
  return {lat:+center.latitude.toFixed(2),lng:+center.longitude.toFixed(2),source:source||''}
}

export function distanceKm(a,b) {
  const d=Math.PI/180
  const h=Math.sin((a.latitude-b.latitude)*d/2)**2 + Math.cos(a.latitude*d)*Math.cos(b.latitude*d)*Math.sin((a.longitude-b.longitude)*d/2)**2
  return 12742*Math.asin(Math.min(1,Math.sqrt(h)))
}

export function mapEvents(rows,center,keyword='',source='') {
  const ids=new Set(),result=[]
  for(const row of rows){
    const point=meetingPoint(row)
    if(!point || !row.activityId || row.phase!=='open' || ids.has(row.activityId))continue
    if(source && source!==row.source)continue
    if(keyword && ![row.title,row.place].join('').includes(keyword))continue
    const km=center?distanceKm(center,point):null
    if(center && km>10)continue
    ids.add(row.activityId)
    const distance=km==null?'':km<1?Math.max(1,Math.round(km*1000))+' 米':km.toFixed(1)+' 公里'
    result.push({...point,activityId:row.activityId,title:row.title,full:!!Number(row.fullFlag||row.full),distance,km,
      when:row.timeText||[row.dateText,row.time].filter(Boolean).join(' '),place:row.meetingPlace||row.place||row.city})
  }
  if(center)result.sort((a,b)=>a.km-b.km)
  return result
}
