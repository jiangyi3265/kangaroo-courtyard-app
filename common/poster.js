// 岗位分享海报：在本机离屏画布上绘制（不依赖模板里的 <canvas>），H5 直接下载，微信小程序存入相册。
//
// 暂不含小程序码：生成小程序码要调用微信服务端接口（需要 AppSecret），接入后再把二维码画进右下角。
// 海报上写明分享码，用户在小程序里打开岗位时带着分享码即可归因。

const W = 750
const H = 1060

function wrap(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const chars = Array.from(String(text || ''))
  let line = ''
  let lines = 0
  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i]
    if (ctx.measureText(test).width > maxWidth && line) {
      lines++
      if (lines === maxLines) {
        const last = Array.from(line)
        while (last.length && ctx.measureText(last.join('') + '…').width > maxWidth) last.pop()
        ctx.fillText(last.join('') + '…', x, y)
        return
      }
      ctx.fillText(line, x, y)
      line = chars[i]
      y += lineHeight
    } else {
      line = test
    }
  }
  if (line) ctx.fillText(line, x, y)
}

function drawCover(ctx, img, dx, dy, dw, dh) {
  // aspectFill：按比例裁掉多出来的部分
  const iw = img.width || dw
  const ih = img.height || dh
  const scale = Math.max(dw / iw, dh / ih)
  const sw = dw / scale
  const sh = dh / scale
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, dx, dy, dw, dh)
}

// 颜色跟 styles/theme.scss 走（画布读不到 CSS 变量）：奶白底 --k-bg、标题 --k-ink、摘要 --k-muted、底部条 --k-red（暖棕）
function paint(ctx, img, { title, summary, code, kind }) {
  ctx.fillStyle = '#FCF9F3'
  ctx.fillRect(0, 0, W, H)
  if (img) drawCover(ctx, img, 0, 0, W, 560)
  ctx.fillStyle = '#3A322B'
  ctx.font = 'bold 44px sans-serif'
  wrap(ctx, title, 48, 650, W - 96, 58, 2)
  ctx.fillStyle = '#6F6A65'
  ctx.font = '28px sans-serif'
  wrap(ctx, summary, 48, 790, W - 96, 40, 2)
  ctx.fillStyle = '#9A6B3F'
  ctx.fillRect(48, 890, W - 96, 116)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = 'bold 30px sans-serif'
  ctx.fillText('微信搜索「袋鼠全球青年」小程序报名', 80, 940)
  ctx.font = '26px sans-serif'
  // 员工分享带分享码用于归因；用户自己分享的海报没有分享码，只写岗位编号
  ctx.fillText(code ? '分享码 ' + code : kind === 'activity' ? '在活动页搜索活动名称，查看详情并报名' : '在小程序里搜索岗位名称即可报名', 80, 984)
}

// 寻伴海报由岗位分包提供画法，员工、活动海报继续使用默认版式。
function render(ctx, img, opts) {
  if (!opts.renderer) return paint(ctx, img, opts)
  if (!img) throw new Error('封面读取失败，请重新打开岗位后重试')
  opts.renderer(ctx, img, opts, { width: W, height: H, drawCover, wrap })
}

/** 生成并保存海报。成功 resolve，失败 reject（Error.message 可直接提示给用户） */
export async function savePosterImage(opts) {
  // #ifdef H5
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const img = await new Promise((resolve) => {
    const i = new Image()
    i.crossOrigin = 'anonymous'
    i.onload = () => resolve(i)
    i.onerror = () => resolve(null)
    i.src = opts.cover
  })
  render(ctx, img, opts)
  const a = document.createElement('a')
  a.href = canvas.toDataURL('image/png')
  a.download = (opts.kind === 'activity' ? 'kangaroo-activity-' : 'kangaroo-job-') + (opts.code || 'poster') + '.png'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  return true
  // #endif
  // #ifdef MP-WEIXIN
  let board
  try {
    // 优先使用页面真实的 2D 画布，避免部分手机无法导出离屏画布。
    if (opts.canvasId && wx.createSelectorQuery) {
      board=await new Promise(resolve=>{
        wx.createSelectorQuery().select('#'+opts.canvasId).fields({node:true}).exec(rows=>resolve(rows?.[0]?.node))
      })
    }
    if(!board) board=wx.createOffscreenCanvas({type:'2d',width:W,height:H})
    board.width=W
    board.height=H
  } catch { throw new Error('画布初始化失败，请更新微信后重试') }
  const image=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('封面加载超时，请检查网络后重试')),15000)
    function load(src) {
      const picture=board.createImage()
      picture.onload=()=>{clearTimeout(timer);resolve(picture)}
      picture.onerror=()=>{clearTimeout(timer);reject(new Error('封面读取失败，请重新打开岗位后重试'))}
      picture.src=src
    }
    if(!opts.cover) { clearTimeout(timer);resolve(null);return }
    if(/^https?:/.test(opts.cover) && wx.getImageInfo) wx.getImageInfo({src:opts.cover,success:r=>load(r.path),fail:()=>load(opts.cover)})
    else load(opts.cover)
  })
  try {render(board.getContext('2d'),image,opts)}
  catch { throw new Error('海报绘制失败，请重新打开页面后重试') }
  let customFile
  const path=await new Promise((resolve,reject)=>{
    function fallback() {
      try {
        const data=board.toDataURL('image/png').split(',')[1]
        if(!data) throw new Error()
        customFile=wx.env.USER_DATA_PATH+'/poster-'+Date.now()+'.png'
        wx.getFileSystemManager().writeFileSync(customFile,data,'base64')
        resolve(customFile)
      } catch {reject(new Error('海报导出失败，请检查剩余空间后重试'))}
    }
    try { wx.canvasToTempFilePath({canvas:board,fileType:'png',success:r=>r.tempFilePath?resolve(r.tempFilePath):fallback(),fail:fallback}) }
    catch {fallback()}
  })
  try {
    await new Promise((resolve,reject)=>{
      uni.saveImageToPhotosAlbum({filePath:path,success:resolve,fail:e=>{
        const reason = e?.errMsg || ''
        if (/cancel/i.test(reason)) {
          reject(Object.assign(new Error('已取消保存'), {code: 'ALBUM_CANCELLED'}))
        } else if (/system (?:permission|auth)|system deny|system denied|permission denied by system|系统权限/i.test(reason)) {
          reject(new Error('请在手机系统设置中允许微信添加照片后再试。'))
        } else if (/auth deny|auth denied|auth fail|authorize.*den(?:y|ied)|scope\.writePhotosAlbum/i.test(reason)) {
          const denied=new Error('请在微信设置里允许保存到相册，然后再试。')
          denied.code='ALBUM_DENIED'
          reject(denied)
        } else reject(new Error('未能写入相册，请检查手机相册权限和剩余空间。'))
      }})
    })
  } finally {
    if(customFile) { try {wx.getFileSystemManager().unlinkSync(customFile)} catch {} }
  }
  return true
  // #endif
  // eslint-disable-next-line no-unreachable
  throw new Error('当前平台暂不支持生成海报')
}
