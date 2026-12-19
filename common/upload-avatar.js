import { chooseDoc, chooseImage, uploadTo } from './upload.js'

// 仅在用户主动选择相机或相册、且确实被拒绝后引导授权。取消选取时不打扰。
function offerMediaSettings(error) {
  const reason = String(error?.detail?.errMsg || error?.errMsg || error?.message || '')
  if (!/auth.*(?:deny|denied|reject)|permission|authorize|权限|未授权|拒绝访问/i.test(reason)) return false
  // #ifdef MP-WEIXIN
  if (typeof wx !== 'undefined' && wx.showModal && wx.openSetting) {
    wx.showModal({
      title: '无法访问相机或相册',
      content: '请在小程序设置中允许相关权限。若没有对应选项，请在手机设置中允许微信访问相机或照片，然后重新选择。',
      confirmText: '去设置', cancelText: '稍后',
      success: r => { if (r.confirm) wx.openSetting({ fail: () => wx.showToast({ icon: 'none', title: '请手动打开微信设置' }) }) }
    })
    return true
  }
  // #endif
  return false
}

export function pickPersonalMedia(kind, source) {
  const video = kind === 'video'
  const sourceType = source ? [source] : ['album', 'camera']
  const label = source === 'camera' ? '相机' : source === 'album' ? '相册' : video ? '视频' : '图片'
  return new Promise((resolve, reject) => {
    const fail = e => {
      if (/cancel/i.test(e?.errMsg || '') || offerMediaSettings(e)) return resolve(null)
      reject(new Error('无法选择' + label + '，请检查微信权限后重试'))
    }
    const success = result => {
      const file = result?.tempFiles?.[0] || result?.tempFile || result
      const path = file?.tempFilePath || file?.path || result?.tempFilePaths?.[0]
      if (!path) return reject(new Error('未读到所选文件，请重新选择'))
      const max = video ? 200 : 20
      if (Number(file?.size || result?.size) > max * 1024 * 1024) return reject(new Error((video ? '视频' : '图片') + '不能超过 ' + max + 'MB'))
      resolve(path)
    }
    // #ifdef MP-WEIXIN
    if (typeof wx !== 'undefined' && typeof wx.chooseMedia === 'function' && (!wx.canIUse || wx.canIUse('chooseMedia'))) {
      wx.chooseMedia({
        count: 1, mediaType: [video ? 'video' : 'image'], sourceType, sizeType: ['compressed'],
        maxDuration: 60, success, fail
      })
      return
    }
    // #endif
    if (video) uni.chooseVideo({ sourceType, maxDuration: 60, compressed: true, success, fail })
    else uni.chooseImage({ count: 1, sourceType, sizeType: ['compressed'], success, fail })
  })
}

export function pickAvatarImage(source) {
  // #ifdef MP-WEIXIN
  const mode = source === 'camera' ? 'camera' : 'album'
  if (typeof wx === 'undefined') return chooseDoc(mode)
  return pickPersonalMedia('image', mode)
  // #endif
  // #ifndef MP-WEIXIN
  return chooseImage()
  // #endif
}

export function avatarPickerError(event) {
  return /cancel/i.test(event?.detail?.errMsg || '') || offerMediaSettings(event) ? '' : '微信没有返回头像，请重试或使用拍照、相册'
}

/** 微信头像可能是没有图片扩展名的临时文件，按解码器识别的格式命名上传副本。 */
export async function uploadAvatar(path, isCurrent) {
  // #ifdef MP-WEIXIN
  if (!/\.(?:jpe?g|png|webp|gif)$/i.test(path)) {
    const info = await new Promise((resolve, reject) => wx.getImageInfo({
      src: path, success: resolve, fail: () => reject(new Error('读取头像失败，请重新选择'))
    }))
    if (!/^(?:jpe?g|png|webp|gif)$/i.test(info.type)) throw new Error('请选择 JPG、PNG、GIF 或 WebP 图片')
    const fs = wx.getFileSystemManager()
    const copy = wx.env.USER_DATA_PATH + '/avatar-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.' + info.type.toLowerCase()
    await new Promise((resolve, reject) => fs.copyFile({
      srcPath: path, destPath: copy, success: resolve, fail: () => reject(new Error('头像暂存失败，请重试'))
    }))
    try {
      if (!isCurrent()) throw new Error('账号已切换，请重新选择头像')
      return await uploadTo('/app/upload/image', copy)
    } finally {
      fs.unlink({filePath:copy, fail() {}})
    }
  }
  // #endif
  return uploadTo('/app/upload/image', path)
}
