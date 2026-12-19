// 微信按聊天文件原名校验，临时路径可能没有扩展名，实际内容还会在服务端检查。
export const chooseResumeDocument = () => new Promise((resolve, reject) => {
  const success = r => {
    const file = r?.tempFiles?.[0]
    const path = file?.path || file?.tempFilePath || r?.tempFilePaths?.[0]
    if (!path) return reject(new Error('没有读取到文件，请重新选择'))
    if (Number(file?.size) > 5 * 1024 * 1024) return reject(new Error('简历不能超过 5MB，请压缩后重试'))
    const name = String(file?.name || '').trim()
    if (/\.doc$/i.test(name)) return reject(new Error('旧版 Word 请先另存为 DOCX 再导入'))
    if (name && !/\.(pdf|docx|txt)$/i.test(name)) return reject(new Error('请选择 DOCX、PDF 或 TXT 文件'))
    resolve(path)
  }
  const fail = e => /cancel/i.test(e?.errMsg || '') ? resolve(null) : reject(new Error('无法选择简历，请检查文件是否可用后重试'))
  // #ifdef MP-WEIXIN
  if (typeof wx === 'undefined' || !wx.chooseMessageFile) return reject(new Error('当前微信不支持选择文件，请更新微信'))
  // 不限制微信文件选择器的后缀大小写，选中后按原名提示旧 DOC 如何转换。
  wx.chooseMessageFile({count:1,type:'file',success,fail})
  // #endif
  // #ifdef H5
  uni.chooseFile({count:1,extension:['.pdf','.docx','.txt'],success,fail})
  // #endif
})
