// 750 × 1060。邀请语、岗位名各保留两行，长地名和标签不会盖到页脚。
export function drawBuddyPoster(ctx, img, data, { width, height, drawCover, wrap }) {
  const pad = 44
  const available = width - 2 * pad
  ctx.fillStyle = '#FFFBF3'
  ctx.fillRect(0, 0, width, height)
  drawCover(ctx, img, 0, 0, width, 500)

  function line(text, baseline, font, color, lines = 1, spacing = 0) {
    ctx.fillStyle = color
    ctx.font = font
    wrap(ctx, text, pad, baseline, available, spacing, lines)
  }
  const inviteFont = 'bold 32px sans-serif'
  const titleFont = 'bold 44px sans-serif'
  ctx.font = inviteFont
  const extra = ctx.measureText(data.invite).width > available ? 42 : 0
  ctx.font = titleFont
  const titleExtra = ctx.measureText(data.title).width > available ? 58 : 0
  // 根据实际行数把文字居中放在插画和页脚之间。
  const start = 560 + (100 - extra - titleExtra + (data.tags ? 0 : 52)) / 2
  line(data.invite, start, inviteFont, '#99602B', 2, 42)
  line(data.title, start + 77 + extra, titleFont, '#3A322B', 2, 58)
  const metaY = start + 149 + extra + titleExtra
  line(data.meta, metaY, 'bold 30px sans-serif', '#386657')
  if (data.tags) line(data.tags, metaY + 52, '28px sans-serif', '#766B5B')

  ctx.fillStyle = '#F4E9D6'
  ctx.fillRect(0, 920, width, height - 920)
  line('微信搜索「袋鼠全球青年」', 978, 'bold 30px sans-serif', '#644328')
  line(data.id + '   ·   搜索岗位名称查看详情', 1024, '25px sans-serif', '#76634C')
}
