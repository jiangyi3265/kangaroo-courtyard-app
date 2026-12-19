import {entryGreetings} from './care-voice.js'

// 只记主人亲自选的那句话。小窝的天气和旅行目的地都属于袋鼠。
export const feelingChoices = [
  {key:'tired', label:'今天有点累'}, {key:'hurt', label:'心里有点委屈'},
  {key:'glad', label:'有件开心事'}, {key:'hungry', label:'还没顾上吃饭'},
  {key:'quiet', label:'想安静坐会儿'}
]

const voices = {
  tired: {
    answer: ['包给我背吧，我的主人。','哎呀，今天辛苦你啦。','嗯，我听见你说累了。','过来，让小袋鼠抱一下。','歇会儿吧，我的主人。'],
    next: ['我把凳子拉近点，你靠着，歇到想起来为止。','把手搁在我脑袋上，我给你托一会儿。','尾巴借你当靠垫，鞋带可以晚点解。','我来守着门，今晚连加油的话都先不说。'],
    later: ['你刚才说累，我还记着呢。座垫被我坐得暖暖的，挪一半给你。这会儿缓过来一点了吗，我的主人？','我的主人，你回来啦。刚才那句「有点累」我可没忘。要不要还坐原来那个位置？我去把杯子端过来。'],
    tomorrow: ['我的主人，昨天你说累，我今天见到你，第一件想问的就是后来歇着了吗？要是还没缓过来，我的小板凳今天也借你。','昨天你把那句「好累」交给我了。今早我把靠枕拍松了一点。我的主人，今天是什么滋味，咱们今天再慢慢说。'],
    meal: '你说今天累了，我就想到热汤泡饭，舀起来软乎乎的。我的主人，咱们坐稳了再吃，碗可以慢慢见底。',
    sleep: '我的主人说累了。那我把小闹钟往远处挪挪，枕头最凉快的那面翻给你。剩下的话等睡醒再说。'
  },
  hurt: {
    answer: ['哎，靠我近一点。','我的主人，受委屈了呀。','来，我把门轻轻带上。','给你一只软软的爪子。','小袋鼠站在你这边。'],
    next: ['没来得及说完的话，在我这儿可以慢慢讲。','不想笑就不笑，想皱鼻子我也陪你。','两只耳朵都空着呢，讲得乱也没事。','你不用急着替谁解释，我先陪你坐一坐。'],
    later: ['刚才你说心里委屈，我还记得。我给你的杯子续了一点温水。我的主人，想接着讲也好，想换件事说也好。','我的主人，我把旁边的小凳留着了。先前那件让你难受的事，讲到哪儿都行，我没有催你翻篇。'],
    tomorrow: ['昨天你说有点委屈，我没忘。我的主人，今天那口气松动一点了吗？要是还堵着，靠过来，我还是昨天那只肯听的小袋鼠。','我的主人，昨天的事今天还可以讲，心情哪会看着日历就变好呀。你坐，我把两只耳朵都转向你。'],
    meal: '心里搁着事，吃饭有时也不香。我的主人，我陪你从一小口开始；要是只想捧一会儿热碗，那也挺舒服。',
    sleep: '我的主人，今晚先把那句不舒服的话放在枕头外边。想说我就听，困了咱就睡，明早不用向谁交答案。'
  },
  glad: {
    answer: ['真的呀？我耳朵都竖起来了！','哇，尾巴忍不住摇起来啦！','快说快说，我坐好啦。','我的主人，分我一点开心吧！','嘿，我先给你鼓个掌！'],
    next: ['哪一小段最得意？我想听你再讲一遍。','小到路上碰见一朵漂亮的花，也值得咱俩乐半天。','我想把这件事装进口袋，明天再掏出来笑一次。','你笑起来眉毛都弯啦，我也跟着弯一弯。'],
    later: ['我的主人，刚才那件开心事，我想到你特地来告诉我，就又高兴了一遍。要是还想讲，来，我给你捧场。','我还在回味你刚才的好心情呢。我的主人，我把小桌擦亮了，够咱俩敲着桌边再庆祝一回。'],
    tomorrow: ['我的主人，昨天你带着一件开心事来找我，我今天想起来还翘了下尾巴。今天有什么滋味，也可以照原样带来。','昨天你那句「有件开心事」，我还记得。我的主人，哪天想把这段好日子拿出来再晒晒，我陪你再乐一次。'],
    meal: '好消息也得配口好吃的呀。我的主人，你先夹盘里最中意的那块，我们边嚼边慢慢庆祝。',
    sleep: '我的主人，把今天那件高兴事再想一小遍吧。我听着你讲，讲着讲着睡着也好，那可是个挺甜的梦。'
  },
  hungry: {
    answer: ['哎呀，还没吃上饭呀？','我的主人，先顾顾小肚子。','咕噜，我好像听到饭铃了。','咱们把吃饭排在头一件吧。','开饭时间，袋鼠来报到！'],
    next: ['我给你占个座，热包子和汤面你想先吃哪个？','手边有好吃的就安心吃，我等你慢慢嚼。','把我装进口袋，去找一口你最爱吃的吧。','要是还得等一阵，我就陪你想想下一顿。'],
    later: ['刚才你说还没吃上饭。我的主人，后来有空坐下吃点东西了吗？吃上了就给你拍拍爪，还在等我就陪你等。','我的主人，上回说到你还没顾上吃饭。我的小耳朵惦记的是后来那一口，热不热，合不合你的胃口？'],
    tomorrow: ['我的主人，昨天你说忙得还没吃饭，后来那顿吃得可还好？我最喜欢听你说，有一样菜真合自己的胃口。','想起你昨天没顾上吃的那顿，我今天最想陪你挑一样爱吃的。我的主人，咱们从你喜欢的那一口说起。'],
    meal: '你刚才还说没顾上吃呢，就先惦记我的饭碗啦。我的主人，给自己那份也留好，我们两张嘴，都值得吃顿热饭。',
    sleep: '我的主人，刚才惦记的那顿饭后来吃上了吗？如果胃里已经暖了，就把脚也塞进被窝，我替你把床边的小灯拧暗。'
  },
  quiet: {
    answer: ['好，咱们安静坐一会儿。','嗯，我把脚步放轻啦。','那我就靠着你坐。','好呀，先不说话。','我把小凳子挪过来啦。'],
    next: ['窗台上有两块太阳，咱俩一人一块。','我把尾巴收好，给你多腾点地方。','杯子我轻轻放，等你想聊的时候再聊。','你慢慢看窗外，我在旁边剥橘子。'],
    later: ['我的主人，你先前说想静静，我记着。椅子还在原处，想接着坐就坐。这回我带了条搭膝盖的小毯子。','刚才咱们坐着没说话，我很喜欢那一会儿。我的主人，这里还有半张凳子，来去都由你。'],
    tomorrow: ['我的主人，昨天那一小段安静，我今天想起来还觉得很舒服。今天想热闹些，还是想照昨天那样靠窗坐，都随你。','昨天你想静静，我就把小凳并排摆了。今天没舍得搬开。我的主人，来，坐窗边还是坐我旁边？'],
    meal: '我的主人，咱们安安静静吃顿饭。我把碗放轻些，你慢慢嚼，我在桌子这头陪着。',
    sleep: '那就不多讲啦，我的主人。我把小毯子往你那边推一推，让屋里只剩下两道轻轻的呼吸声。'
  }
}
const moments = {
  feed:['你喂我的那片苹果还脆生生的。我的主人，刚才顾着我的小肚子，你自己有没有坐下来好好吃一口？','刚才接苹果的是我，现在轮到我惦记你的饭碗了。我的主人，今天吃到什么合口的东西了吗？'],
  coffee:['先前你给我的那杯热饮，我是两只爪子捧着喝的。我的主人，你手边那杯还热不热？坐下来陪我一会儿吧。','杯底还留着刚才那点香气呢。我的主人，忙了半天，你也值得把自己的杯子捧在手里，趁热喝。'],
  eat:['刚才你把做好的菜递给我，我一口一口都吃得很香。我的主人，下一筷子夹你最喜欢的，咱们谁也不落下。','我的主人，刚才尝到你给我的菜，我就在想，今天有没有人也给你留一口最好吃的？我想当那一个。'],
  tuck:['刚才是你替我掖的被角，我都记得。我的主人，轮到你困的时候，脚下那一角也要盖住。','你刚才把我安顿得那样舒服，我躺着就想，我的主人也该有一个软软的枕头，能安心把脑袋搁下。']
}
const reunions = ['我的主人，见到你真好。小凳一直在窗边，你什么时候路过都可以坐。先跟我说说，今天这一趟走得累不累？','看，是我的主人回来了。我把桌上的零碎往旁边推推，给你的胳膊腾个地方。咱们就从今天这一刻说起。','我的主人，你来得刚好，我正剥橘子呢。先伸手接一瓣。上次见面到今天，中间的事想从哪儿讲都行。']
const travelNotes = [
  '我在{city}找了块能坐下歇脚的台阶，第一个想到我的主人。今天要是走累了，你也给自己找个座吧。咱俩隔得远，歇一会儿这件事倒能一起做。',
  '我的主人，我在{city}摊开地图，边角刚好能写一行字。我想写的就一句：今天有没有好好吃饭？风景等回家再慢慢讲给你听。',
  '从{city}给你捎句话，我的主人。行囊里还空着一个角，我打算留给路上最好笑的事，回去坐在你脚边，头一个讲给你听。',
  '我的主人，我在{city}挑明信片呢。正面挑好看的，背面我想留着问你：今天有没有哪一会儿，能把手上的事放下，舒舒服服坐一坐？'
]
const has = (bank, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(bank, key)
const choose = (lines, turn) => lines[turn % lines.length]
export const careDay = time => Math.floor((time + 8 * 3600000) / 86400000)
export const companionKey = id => /^[1-9]\d*$/.test(String(id)) ? 'kangaroo:pet-companion:' + id : ''
export function spokenFeeling(memory, now) {
  const f = memory?.feeling
  if (!f || !has(voices, f.key)) return ''
  const age = careDay(now) - f.day
  return age === 0 ? 'later' : age === 1 ? 'yesterday' : ''
}
const validTurn = n => Number.isSafeInteger(n) && n >= 0 && n < Number.MAX_SAFE_INTEGER
export function startVisit(saved, now) {
  const day = careDay(now)
  const visits = validTurn(saved?.visits) ? saved.visits : 0
  const feeling = spokenFeeling(saved,now) && validTurn(saved.feeling.turn) ? saved.feeling : null
  // 只记各选项下次轮到第几句，旧版只有最近一次的序号。心情记忆仍在隔天后失效。
  const turns = {}
  if (feeling) {
    for (const {key} of feelingChoices) if (validTurn(saved.turns?.[key])) turns[key] = saved.turns[key]
    turns[feeling.key] = feeling.turn
  }
  return {
    day, visits: visits + 1, gap: Number.isInteger(saved?.day) ? day - saved.day : 0,
    feeling, turns, followUp: saved?.changed === true || (!!feeling && !saved.turns),
    moment: saved?.moment?.day === day && has(moments, saved.moment.key) ? saved.moment : null
  }
}
export function rememberFeeling(memory, key, now) {
  if (!memory || !has(voices,key)) return memory
  const last = memory.turns?.[key]
  const day = careDay(now)
  const turn = validTurn(last) ? last + 1 : memory.visits - 1
  const changed = memory.changed || memory.feeling?.key !== key || memory.feeling?.day !== day
  return {...memory, changed, turns:{...memory.turns,[key]:turn}, feeling:{key,day,turn}}
}
export function rememberAction(memory, key, now) {
  if (!memory || !has(moments,key)) return memory
  const day = careDay(now)
  const changed = memory.changed || memory.moment?.key !== key || memory.moment?.day !== day
  return {...memory, changed, moment:{key,day}}
}
export function feelingAnswer(memory) {
  const {key,turn} = memory.feeling
  const {answer,next} = voices[key]
  // 五个开头配四个下句，连续二十次既不撞整句，也不会连续看到同一个开头。
  return choose(answer,turn) + choose(next,turn)
}
export function welcomeLine(memory, now, turn = memory?.visits || 0) {
  const when = spokenFeeling(memory, now)
  if (when) return choose(voices[memory.feeling.key][when === 'yesterday' ? 'tomorrow' : 'later'], turn)
  if (memory?.moment?.day === careDay(now)) return choose(moments[memory.moment.key],turn)
  return memory?.gap >= 2 ? choose(reunions, turn) : ''
}
// 让亲密度、时段天气、饱腹和心情轮流开场。轮完一圈再挪一句，避免四句一组时总取回同一条。
export function welcomeQueue(pet, memory, now, turn = memory.visits) {
  const visit = memory.visits - 1
  const queue = entryGreetings(pet, turn - visit + Math.floor(visit/4) + visit%4, 0)
  if (pet.trip) {
    queue[0].text = travelLine(pet.trip.city, turn)
    return queue
  }
  if (queue[0].band !== 0) queue.unshift(...queue.splice(1,1))
  queue.push(...queue.splice(0,visit % queue.length))
  // 第一次回来跟进新心情，或第二天再问候。反复开关页面不一直追问同件事。
  const remembered = (memory.followUp || memory.gap > 0) && welcomeLine(memory,now)
  if (remembered) queue.unshift({pose:queue[0].pose,text:remembered})
  return queue
}
export function touchLine(pet, memory, now, turn, previous) {
  if (pet.trip) {
    const line = travelLine(pet.trip.city,turn)
    return line === previous ? travelLine(pet.trip.city,turn+1) : line
  }
  const remembered = turn % 5 === 0 && welcomeLine(memory,now,turn)
  if (remembered && remembered !== previous) return remembered
  const queue = welcomeQueue(pet,{visits:turn+1},now,turn)
  return queue.find(line => line.text !== previous).text
}
export function feelingScene(scene, memory, now) {
  if (spokenFeeling(memory, now) !== 'later') return ''
  const group = scene === 'night' ? 'sleep' : scene
  return group === 'meal' || group === 'sleep' ? voices[memory.feeling.key][group] : ''
}
export function travelLine(city, turn) {
  return choose(travelNotes, turn).replace('{city}', () => String(city || '路上').trim() || '路上')
}
const deskNotes = [
  '我的主人，掀开桌上的小纸片就好，上头只写一件事。今天哪怕是匆匆吃的一顿饭，我也希望里面有一口是你爱吃的。等你闲下来，再慢慢告诉我是什么味道。',
  '我的主人，我刚把窗边的凳子擦得干干净净。你要是刚好路过，就把包往脚边一搁。事情讲不讲都行，我想让你先坐得舒服。',
  '我的主人，橘子剥开了，我把最鼓的那瓣放在小碟子上。你有什么开心事想讲两回，我就听两回。也可以先吃橘子，甜的要紧。',
  '我的主人，我把水杯的把儿朝外摆了，你一伸手就能够着。今天在外面替多少人操过心呀？到我这张桌边，轮到你被人惦记一小会儿。',
  '我的主人，今天若是话讲多了，到了小窝就歇歇嗓子。我的尾巴靠着你的鞋尖，咱们并排坐着，这也算好好见过一面了。',
  '我的主人，我给这张纸留了好大一块空白。你可以用来想一件喜欢的小事，也可以什么都不想。城市里不是每一小块地方都要写满才好。',
  '我的主人，要是今天累得连鞋带都想等会儿再解，就先等会儿。软凳放好了，我去把门轻轻带上，给你留个舒舒服服喘气的空当。',
  '我的主人，写这张小纸片时我正把碗筷摆好。谁来问你忙完没有，我都想先插一句：让我的主人先吃饭吧，坐下慢慢吃的那种。'
]
export function deskNote(userId, now) {
  const offset=Number(String(userId || 0).slice(-4)) || 0
  return choose(deskNotes,careDay(now)+offset)
}
export const readingTime = text => Math.max(7500, Math.min(18000, 1800 + [...text].length * 230))
