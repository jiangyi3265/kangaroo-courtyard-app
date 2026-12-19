// 只接受固定的集数，首页与播放器共用同一个目录。
const media = 'https://daishu.uuok.top/static/handbook/guide-1217-v1/'
export const videos = [
  { id: '01', title: '功能总览、我的与旅行袋鼠' },
  { id: '02', title: '换工旅行全流程' },
  { id: '03', title: '旅居订房' },
  { id: '04', title: '攒局与活动' }
].map(item => ({ ...item, image: media + item.id + '.jpg', src: media + item.id + '.mp4' }))
