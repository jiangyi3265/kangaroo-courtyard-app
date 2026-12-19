// 11-30 夜「给袋鼠拍照」：照片不存图片，只存拍的那一刻（姿势、袋鼠站的位置、白天晚上、天气）；看的时候用房子全景图 + 动作图拼出来，存到手机时再画到画布上。
// 取景：以袋鼠为中心的竖版 3:4，高是房子高的 46%，袋鼠脚底在照片 86% 高的地方（房子全景宽 = 2 × 高，位置都是全景的百分比）。
import {asset,homeBackdrop} from './catalog.js'
import {canvasOf,loadImage,exportCanvas} from './poster.js'
import {loftPhotoArt} from './loft-art.js'

const H=.46,W=H*.75,FOOT=.86
// 袋鼠身高（占房子高）：宝宝、少年、成年，和 PetHabitat 的 SIZES.room 一致
const SIZES=[.13,.148,.18]
const size=stage=>SIZES[Math.max(0,Math.min(2,stage??1))]
// 12-06 两层小楼里袋鼠放大了（PetHabitat 的 HOUSE_PET），楼下 cam 0、楼上 cam 100 的照片跟着放大
const HOUSE_PET=1.22,petSize=(p,stage)=>size(stage)*(p.cam===0||p.cam===UPPER?HOUSE_PET:1)
// 每层只露出全景的一段（cam 是那层的起点，和 PetHabitat 的 LEVELS 一致），照片也只取这一段，不带进隔壁房间。
// 12-06 两层小楼：楼下 cam 0 取全景 0–64；楼上 cam 100 用拼好的楼上图（走廊 + 卧室浴室，宽 = 1.28 × 高），x 是楼上图里的 0–64。
// 33.5、64 是 11-30 三层小楼时拍的（二楼厨房、三楼卧室），照旧在全景里取；别的数在整张全景里取
const UPPER=100
const ROOMS={0:[0,64],33.5:[36.9,65.9],64:[64,100],[UPPER]:[0,64]}
function span(cam){const r=ROOMS[cam];return r?[r[0]/50,r[1]/50]:[0,2]}
// 背景图和它的宽（按图高算）
function backdrop(p){return p.cam===UPPER?{src:asset(p.night?'game/home2-f1-n':'game/home2-f1'),w:1.28}:{src:asset(p.night?'game/house-night':'game/house'),w:2}}
export function crop(p){
  const [lo,hi]=span(p.cam)
  return {left:Math.max(lo,Math.min(hi-W,p.x/50-W/2)),top:Math.max(0,Math.min(1-H,p.y/100-H*FOOT))}
}
// 页面上拼照片：width 是照片宽（像素）
export function layout(p,stage,width){
  if(p.room==='loft'){
    const height=width/0.75, size=height*[.14,.18,.21,.25,.28,.30][p.phase]
    return {frame:{width:width+'px',height:height+'px'},bg:{src:homeBackdrop,style:{width:'100%',height:'100%'}},
      // 12-13 小屋里是侧身那套袋鼠（按年龄），照片拼的也是它；正面成长照只留在成长墙
      pet:{src:loftPhotoArt(p.phase),style:{width:size+'px',height:size+'px',transform:'translate('+(width*p.x/100-size/2)+'px,'+(height*p.y/100-size)+'px)'}}}
  }
  const u=width/W,c=crop(p),s=petSize(p,stage)*u,b=backdrop(p)
  return {
    frame:{width:width+'px',height:(width/.75).toFixed(1)+'px'},
    bg:{src:b.src,style:{width:(b.w*u).toFixed(1)+'px',height:u.toFixed(1)+'px',transform:'translate('+(-c.left*u).toFixed(1)+'px,'+(-c.top*u).toFixed(1)+'px)'}},
    pet:{src:asset(p.pose),style:{width:s.toFixed(1)+'px',height:s.toFixed(1)+'px',transform:'translate('+((p.x/50-c.left)*u-s/2).toFixed(1)+'px,'+((p.y/100-c.top)*u-s).toFixed(1)+'px)'}}
  }
}
// 取景框在房子里的位置（百分比），拍照时画在屏幕上。楼上（cam 100）房子里用的是虚拟坐标 100–164，先减掉再加回去
export function frameBox(x,y,cam){
  const shift=cam===UPPER?UPPER:0,c=crop({x:x-shift,y,cam})
  return {left:c.left*50+shift,top:c.top*100,width:W*50,height:H*100}
}
const SKY={clear:'晴',rain:'雨',snow:'雪',rainbow:'彩虹'}
export function dateText(at){return new Date(at+8*3600000).toISOString().slice(0,10).replace(/-/g,'.')}
export function caption(p,name){return (name||'小袋鼠')+' · '+dateText(p.at)+(SKY[p.weather]?' · '+SKY[p.weather]:'')}
// 画成一张拍立得（600×860），返回网页的 dataURL 或小程序的临时文件
export async function renderPhoto(p,stage,name){
  const cw=600,ch=860,pw=540,ph=720,canvas=canvasOf(cw,ch),ctx=canvas.getContext('2d')
  ctx.fillStyle='#fffaf0';ctx.fillRect(0,0,cw,ch)
  // 写真是房子图 + 动作图拼的，没有「换一张」可选：读不到图（个别机型画布读不了 webp）就让用户截屏
  const unreadable=()=>{throw new Error('这台手机暂时存不了写真，可以截屏保存')}
  if(p.room==='loft'){
    const room=await loadImage(canvas,homeBackdrop).catch(unreadable)
    const roo=await loadImage(canvas,loftPhotoArt(p.phase)).catch(unreadable)
    ctx.drawImage(room,30,30,pw,ph)
    const h=ph*[.14,.18,.21,.25,.28,.30][p.phase],w=h*roo.width/roo.height
    ctx.drawImage(roo,30+pw*p.x/100-w/2,30+ph*p.y/100-h,w,h)
  }else{
    const c=crop(p),bg=await loadImage(canvas,backdrop(p).src).catch(unreadable)
    const unit=bg.height
    ctx.save();ctx.beginPath();ctx.rect(30,30,pw,ph);ctx.clip()
    ctx.drawImage(bg,c.left*unit,c.top*unit,W*unit,H*unit,30,30,pw,ph)
    const pet=await loadImage(canvas,asset(p.pose)).catch(unreadable),u=ph/H,s=petSize(p,stage)*u
    ctx.drawImage(pet,30+(p.x/50-c.left)*u-s/2,30+(p.y/100-c.top)*u-s,s,s)
    ctx.restore()
  }
  ctx.fillStyle='#6a4a2c';ctx.font='bold 30px sans-serif';ctx.textAlign='center';ctx.fillText(caption(p,name),cw/2,812,560)
  // #ifdef H5
  return canvas.toDataURL('image/png')
  // #endif
  // #ifdef MP-WEIXIN
  return exportCanvas(canvas,{fileType:'jpg',quality:.92},'照片没画好，请重试')
  // #endif
}
