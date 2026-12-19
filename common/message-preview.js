import { go } from './screen.js'

// 离店待办要直接定位到确认区，其余通知交给当前页面的消息卡片。
export function showMessagePreview(message) {
  const route = String(message?.route || '')
  if (/[?&]focus=workEnd(?:&|$)/.test(route)) {
    go(route)
    return null
  }
  const title = String(message?.title || '').trim() || '消息详情'
  const lines = String(message?.content || '').trim().split(/\r?\n/)
  // 部分旧通知正文第一行重复标题。只移除完整重复行，保留其余内容和段落。
  while (lines.length && (!lines[0].trim() || lines[0].trim() === title)) lines.shift()
  return {
    title, route, time: message?.time || '', source: message?.source || '',
    content: lines.join('\n').trim()
  }
}
