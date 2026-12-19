// 微信端只复用与分包原图一致的文件。文件路径可能在页面切换期间失效。
export function localArtwork(prefix, images) {
  const inline = Object.create(null)
  return function imageFor(name) {
    const row = images[name]
    if (!row) return prefix + name
    if (inline[name]) return inline[name]
    const [hash, data] = row
    // #ifdef MP-WEIXIN
    try {
      const fs = wx.getFileSystemManager()
      const file = wx.env.USER_DATA_PATH + '/roo-art-' + hash + '.webp'
      let current
      try {
        current = fs.readFileSync(file, 'base64')
      } catch (error) {
        // 首次打开、缓存被清理或读取失败时，下面都用分包原图重建。
        current = null
      }
      if (current !== data) fs.writeFileSync(file, data, 'base64')
      return file
    } catch (error) {
      console.warn('旅行袋鼠使用分包原图', name, error.errMsg || error.message)
    }
    // #endif
    inline[name] = 'data:image/webp;base64,' + data
    return inline[name]
  }
}
