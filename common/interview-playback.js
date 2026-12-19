// 采访示范独立于课程计时。读视频真实时长，不按上传素材的限时截断。
export function sampleStamp(seconds) {
  const n = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return [Math.floor(n / 60), n % 60].map(v => String(v).padStart(2, '0')).join(':')
}
export function seekSample(position, duration) {
  if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) return 0
  return Math.max(0, Math.min(position, 1000)) / 1000 * duration
}
export function sampleClock(previous, { type, detail }) {
  const duration = Number(detail?.duration)
  const currentTime = Number(detail?.currentTime)
  if (type === 'error') uni.showToast({ title: '采访模板暂时无法播放，请稍后再试', icon: 'none' })
  return {
    playing: type === 'play' || (previous.playing && !['pause', 'ended', 'error'].includes(type)),
    fullscreen: type === 'fullscreenchange' ? !!detail?.fullScreen : previous.fullscreen,
    expanded: type === 'fullscreenchange' ? !!detail?.fullScreen : type !== 'error' && !!previous.expanded,
    duration: duration > 0 && Number.isFinite(duration) ? duration : previous.duration,
    currentTime: currentTime >= 0 && Number.isFinite(currentTime) ? currentTime : previous.currentTime
  }
}
export function controlSample(ctx, action, clock) {
  if (action === 'play' && ctx?.play) return ctx.play()
  if (action === 'pause' && ctx?.pause) return ctx.pause()
  if (action === 'fullscreen') {
    // 部分微信环境不响应原生全屏。原位置保留占位，同一播放器铺满页面，退出后继续播放。
    clock.value = { ...clock.value, expanded: !clock.value.expanded }
    if (clock.value.expanded && ctx?.requestFullScreen) return ctx.requestFullScreen({ direction: 0 })
    if (clock.value.fullscreen) return ctx?.exitFullScreen?.()
    return
  } else if (Number.isFinite(action) && ctx?.seek) return ctx.seek(action)
  uni.showToast({title:'请先点视频播放，再试一次',icon:'none'})
}
