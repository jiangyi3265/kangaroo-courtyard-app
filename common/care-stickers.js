import { localArtwork } from './pet-art.js'

// 微信使用当前分包内的原图，网页直接读同一套源文件。消息只存可读标记。
const labels = [
  '你好','开心','点赞','谢谢','疑问','抱抱','捂脸','爱心','好的','送花',
  '酷','抱歉','害羞','大哭','惊讶','尴尬','生气','晚安','加油','喝茶',
  '查一下','在线','稍等','记下了','出发','拍照','地图','气球','庆祝','再见'
]

const prefix='/static/h5/care-stickers/'
const catalogs={}
function catalog(images) {
  const resolve=localArtwork(prefix,images)
  return labels.map((label,index)=>{
    const name=String(index+1).padStart(2,'0')+'.webp'
    let url
    return { label,token:'[袋鼠·'+label+']',get image(){ return url || (url=resolve(name)) } }
  })
}
const fallback=catalog({})
const tokenIndex = new Map(fallback.map((item,i)=>[item.token,i]))

export function bindCareArt(channel,images){
  catalogs[channel]=catalog(images)
  return catalogs[channel][0].image
}

export function careStickers(channel) {
  return catalogs[channel] || fallback
}

// 只解析本地登记的标记，普通文字、网址和未知标记保持原样。
export function careParts(content,channel) {
  const stickers=careStickers(channel)
  return String(content||'').split(/(\[袋鼠·[^\[\]\s]{1,8}\])/u).filter(Boolean)
    .map(text=>({text,sticker:stickers[tokenIndex.get(text)]}))
}
