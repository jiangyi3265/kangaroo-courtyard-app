import { cnMinute, scheduleTime } from './buddy-schedule.js'

export const IDEA_GROUPS = 10
// 按时段建立活动样本。季节、地区类型、近期同城活动主题作为特征，用余弦距离取近邻。
// 样本均为编辑草稿，不读取其他人的活动正文、报名、聊天或定位。
const samples=[
  [
    ['小型聚会','春夏秋冬','','离谱道歉大会','抽一张物品卡，替闹钟或行李箱写封道歉信。一本正经念完，大家选出最值得原谅的物品。',true],
    ['讲座沙龙','春夏秋冬','','外星人第一次逛地球','选把伞或一只杯子，假装没见过人类用品。给它编一套外星用法，其他人扮地球人来纠错。'],
    ['生活体验','春夏秋冬','','徒手搓出一场暴风雨','搓手当风、指尖敲桌当雨，跟着指挥的手势变换强弱。最后合奏一场从小雨到放晴的天气秀。'],
    ['小型聚会','春夏秋冬','','给冰箱里的菜开年会','每人认领一种食材，用三句话汇报这一年的冰箱生活。最后票选最会摸鱼的菜和最佳搭档。',true],
    ['小型聚会','春夏秋冬','','假装拍过一部大片','先抽片名，再分导演、主演和道具师。临场接受提问，接住队友编的剧情，最后拼出整部电影。',true],
    ['手作课程','春夏秋冬','','给坏心情办个退休仪式','把一个小烦恼画成卡通怪兽，给它写退休证。自愿展示，互相给怪兽安排一个好笑的新爱好。'],
    ['讲座沙龙','春夏秋冬','','冷笑话气象台','把一条冷笑话改成当地天气预报，轮流播报。大家用手势报体感温度，选出今晚最冷的一条。'],
    ['生活体验','春夏秋冬','','禁词旅行社','各抽一座城市，再抽三个不能说的关键词。限时一分钟带团讲解，看哪位导游能让大家猜对目的地。'],
    ['讲座沙龙','冬秋','','蒙面选书会','用纸包住封面，只写一句推荐。凭直觉选一本，猜完书名再揭晓。'],
    ['小型聚会','春夏秋冬','','你演我猜旅行版','把旅途里的糗事写成小纸条，抽到哪张演哪张。全程不能说话，看谁最先猜中。'],
    ['生活体验','春夏秋','','猜歌猜到哪一站','各放一首旅行歌，大家抢猜它让你想起哪座城。最后拼一份公路歌单。'],
    ['小型聚会','冬','', '相册里混进了一张假故事','带三张风景照，两张讲真事，一张现编。大家举手猜，揭晓后讲讲照片的来历。'],
    ['手作课程','冬秋','', '把票根拼成电影海报','各带几张旧票根，拼一张旅行电影海报。让旁边的人给电影起名。'],
    ['讲座沙龙','春夏','沿海', '听海猜地方','各带一段海边录音，闭眼猜是渔港、沙滩还是礁石。再聊聊录音那天的故事。'],
    ['生活体验','春夏秋冬','', '方言配音小剧场','抽一句旅行常用语，用家乡话演出来。其他人负责翻译，最后一起配一段迷你短剧。']
  ],
  [
    ['手作课程','春夏秋冬','','给街角的树开时装周','在公园挑一棵树，用纸笔给它设计一身旅行装。把画举到树旁对齐，轮流解说自己设计的奇妙功能。'],
    ['小型聚会','春夏秋冬','','废话运动会解说席','把翻书、系鞋带这些小动作当决赛。两人一组，一个慢动作表演，一个激情解说，轮换后评最佳搭档。',true],
    ['生活体验','春夏秋冬','','帮路边的长椅写简历','在广场选件公共设施，编出它的工作经历和绝活。开一场模拟面试，看谁能拿到城市吉祥物的职位。',true],
    ['手作课程','春夏秋冬','','十分钟造一座纸城','每人用一张纸折一栋奇怪建筑。拼成一座城市后，抽签当导游，带大家逛最离谱的景点。'],
    ['小型聚会','春夏秋冬','','表情包失物招领处','每人画一个表情，折起来随机抽。根据抽到的表情编一段失物启事，让大家帮忙猜丢了什么。'],
    ['生活体验','春夏秋冬','','地球游客观察报告','选一个不起眼的街边物件，像讲动物世界那样介绍它的习性。只观察物件，大家猜它的真名。'],
    ['手作课程','春夏秋冬','','画一张没用的藏宝图','把公园里三处普通风景编成奇幻地名。两队互换手绘谜图，在开放步道上找齐线索后对答案。'],
    ['讲座沙龙','春夏秋冬','','给鸽子设计一日游','各队替一只挑剔的鸽子规划城市路线。轮流介绍三个停靠点，再由其他队扮鸽子给出旅行点评。',true],
    ['户外活动','春秋','','给老街拍一部无声电影','两人一队，拍下三个街角细节。回到集合点，把它们串成一分钟的故事。'],
    ['生活体验','春夏秋冬','','城市找色大赛','公园集合，每队抽一个颜色。半小时找齐五样同色景物，拼一张城市色卡。'],
    ['手作课程','春夏秋','','公园里的一分钟画家','选棵树，一分钟画一张。每次换一只手，最后一起评选最有性格的树。'],
    ['户外活动','春夏秋冬','沿海', '海边步道找三种蓝','沿开放步道找三种不同的蓝，给每种蓝取个新名字。只走护栏内，遇大风改期。'],
    ['生活体验','冬','', '早餐侦探社','在广场碰头，每人用三个词描述家乡早餐。一路找同款，最后拼一张早餐地图。'],
    ['小型聚会','春夏秋冬','', '地名真假挑战','每人挑条老街，准备一个真实来历和一个脑洞故事。大家猜完再一起查证。'],
    ['讲座沙龙','冬夏','', '三张照片讲完一次迷路','每人用三张风景照讲一次走错路的经历。听众帮忙给故事取个喜剧片名。']
  ],
  [
    ['手作课程','春夏秋冬','','盲画接龙长出八条腿','把纸折成三段，轮流画头、身体和腿。画完折起只露两根接线，一起展开，给新物种取名。',true],
    ['小型聚会','春夏秋冬','','月球人才招聘会','轮流扮演月亮抛光师、星星点灯员，展示一个奇怪的特长。其他人扮演月球居民，给每位嘉宾写句推荐词。',true],
    ['生活体验','春夏秋冬','','传话传成了外星语','第一位用画表达一句话，下一位看图写字，再传给下一个人画。最后摊开整排纸，看看意思跑了多远。'],
    ['小型聚会','春夏秋冬','','只准说问句的小剧场','抽到机场、菜场或太空站，搭档轮流只用问句演戏。有人说出陈述句就换搭档，看哪组接得最久。',true],
    ['手作课程','春夏秋冬','','给城市设计怪味冰淇淋','抽两张地标卡，在纸上设计一款城市口味的冰淇淋。画出包装、起名，互相猜猜原料是哪两个地标。'],
    ['讲座沙龙','春夏秋冬','','一本正经乱编词典','把两种不相关的东西拼成一个新词。每队编释义、造例句，一起选出最想立刻收录的词。'],
    ['生活体验','春夏秋冬','','五秒钟定格一部电影','抽一张片名卡，用五秒摆出电影海报的定格动作。其他队猜片名，猜不出就加一句神秘台词。'],
    ['小型聚会','春夏秋冬','','一分钟奇葩颁奖礼','各写一个稀奇的奖项，比如最佳赖床导演。抽到奖的人即兴说获奖感言，最后一起挑出最妙的感谢词。'],
    ['手作课程','春夏秋冬','','寄给下一站的陌生人','画一张本地小地图，标上你最爱的角落。随机交换，猜猜对方藏了什么好地方。'],
    ['生活体验','春夏秋冬','','旧物变身发布会','带一件闲置小物，和搭档发明三种奇怪用法。最后用三十秒把新发明介绍给大家。'],
    ['户外活动','春秋','','只看地图猜地名','把熟悉的街区画在纸上，不标地名。互换地图，看看谁能靠细节认出这条街。'],
    ['手作课程','冬','', '窗花盲盒交换局','在活动室折好彩纸，用安全剪刀剪两刀就传给下一位。一起展开，看看最后剪出了什么。'],
    ['小型聚会','冬春','', '热茶里的故事接龙','各自带杯热茶，每人抽一个地名，轮流用一分钟把故事接下去。'],
    ['讲座沙龙','春夏秋冬','沿海', '给海边默片配音','带一段自己拍的海景短片。关掉原声，两人一组现场配音，比比谁的台词更妙。'],
    ['户外活动','夏','', '树荫下找小怪兽','沿公园步道找像小动物的树影。拍下来画上眼睛，给小怪兽们办个图鉴展。']
  ]
]
function nearSlots(i,month,themes,city,seed) {
  const season='冬冬春春春夏夏夏秋秋秋冬'[month-1]
  const coast=/^(青岛|烟台|威海|日照|大连|秦皇岛|天津|厦门|三亚|海口|深圳|珠海|汕头|泉州|福州|平潭|北海|舟山|宁波|湛江|连云港)市?$/.test(city)
  const q=[1,1,coast?1.6:0,...themes.map((_,n)=>2/(n+1))]
  const norm=v=>Math.sqrt(v.reduce((s,x)=>s+x*x,0))
  const ranked=samples[i].map(([category,seasons,region,title,intro,featured],n)=>{
    const v=[1,seasons.includes(season)?1/Math.sqrt(seasons.length):0,region?1:0,...themes.map(x=>x===category?2:0)]
    const score=q.reduce((s,x,k)=>s+x*v[k],0)/(norm(q)*Math.max(norm(v),0.001))
    return {title,intro,score,featured,region,tie:(seed+n)%samples[i].length,valid:seasons.includes(season)&&(!region||coast)}
  }).filter(x=>x.valid).sort((a,b)=>b.score-a.score||a.tie-b.tie)
  // 没有近期兴趣时，每个时段轮换一个精选玩法打头，沿海特色活动仍优先。
  if(!themes.length&&!ranked[0].region){
    const picks=ranked.filter(item=>item.featured)
    const pick=picks[(seed+i)%picks.length]
    if(pick)ranked.unshift(...ranked.splice(ranked.indexOf(pick),1))
  }
  return ranked
}
// 每个时段都有十个以上不受地区、季节限制的玩法。先排好整套，切组不重复抽签。
export function ideaGroups(now=Date.now(),themes=[],city=''){
  const base=scheduleTime(cnMinute(now).slice(0,10),'00:00')
  const dow=new Date(base+8*3600000).getUTCDay()
  const sat=2+(11-dow)%7
  const slots=[[1,19],[sat,10],[sat+1,15]].map(([days,hour],i)=>{
    const start=base+(days*24+hour)*3600000
    const time=cnMinute(start)
    const ranked=nearSlots(i,Number(time.slice(5,7)),themes,city,Math.floor(base/86400000))
    return ranked.slice(0,IDEA_GROUPS).map(({title,intro})=>({
      title,intro,when:['明天','周六','周日'][i]+' · '+time.slice(5),startTime:time,
      endTime:cnMinute(start+90*60000),deadline:cnMinute(start-3600000)
    }))
  })
  return Array.from({length:IDEA_GROUPS},(_,n)=>slots.map(slot=>slot[n]))
}

// 仅接收标题和玩法，沿用已校验的北京时间。与其他组或同组重复时保持整组原样。
export function recommendedRows(groups,batch,generated){
  if(!Array.isArray(generated)||generated.length!==3)return null
  const clean=s=>s.replace(/[^一-龥a-z0-9]/gi,'').toLowerCase()
  const titles=new Set(),intros=new Set()
  function unique({title,intro}){
    const a=clean(title),b=clean(intro)
    if(!a||!b||titles.has(a)||intros.has(b))return false
    titles.add(a);intros.add(b)
    return true
  }
  groups.forEach((group,i)=>{if(i!==batch)group.forEach(unique)})
  const rows=[]
  for(const item of generated){
    if(typeof item?.title!=='string'||typeof item.intro!=='string')return null
    const title=item.title.trim(),intro=item.intro.trim()
    if(title.length<4||title.length>18||intro.length<12||intro.length>64||!unique({title,intro}))return null
    if(/酒局|拼酒|蹦极|攀岩|夜爬|野泳|潜水|探险|飙车|天台|废墟|私宅|高空|赌博|押金|微信|二维码|https?:|[<>@]/i.test(title+intro))return null
    rows.push({...groups[batch][rows.length],title,intro,model:true})
  }
  return rows
}

export function ideaRows(batch,generated,now=Date.now(),themes=[],city=''){
  const groups=ideaGroups(now,themes,city), index=batch%IDEA_GROUPS
  return recommendedRows(groups,index,generated)||groups[index]
}
