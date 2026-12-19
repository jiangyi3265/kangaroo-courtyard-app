// 同一份内容网络重试时沿用提交编号，服务端按编号去重。反馈不附带用户资料。
export function feedbackRequest(value, previous) {
  const question = String(value ?? '').trim()
  if (!question || question.length > 1000) throw new Error('请填写 1 到 1000 字的意见或建议')
  if (previous?.question === question) return previous
  const id = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  return { id, question }
}
