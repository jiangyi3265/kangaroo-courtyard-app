import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  companionKey, careDay, startVisit, rememberFeeling, rememberAction,
  feelingChoices, feelingAnswer, spokenFeeling, welcomeLine, touchLine, welcomeQueue
} from '../pages/pet/companion-voice.js'

const now = Date.parse('2026-12-17T19:22:00+08:00')
const pet = {name:'小小袋', userId:1050, bond:0, fullness:80, moodValue:95, hour:17}
const roundTrip = value => JSON.parse(JSON.stringify(value))
const enter = (owner, memory) => welcomeQueue(owner, memory, now, memory.visits + Number(String(owner.userId).slice(-3)))

test('连续重新进屋时先说的句子也轮换，亲密度为零时不会一直说同一句', () => {
  for (const scene of [{},{hour:3},{weather:'rainbow'},{weather:'rain'},{weather:'snow'},{bond:65},{moodValue:0,fullness:5}]) {
    let memory = null
    const first = []
    for (let i=0;i<32;i++) {
      memory = startVisit(roundTrip(memory),now)
      const queue = enter({...pet,...scene},memory)
      assert.deepEqual(queue.map(x=>x.key).sort(),['bond','fullness','mood','scene'])
      assert.ok(queue.every(({pose,text}) => pose && text))
      first.push(queue[0].text)
    }
    for (let i=0;i+16<=first.length;i++) assert.equal(new Set(first.slice(i,i+16)).size,16)
  }
})

for (const {key,label} of feelingChoices) {
  test(label+' 连续选择、交替选择并退出重进，前二十种回复不重复', () => {
    let memory = startVisit(null,now)
    const answers = []
    const other = feelingChoices.find(item => item.key !== key).key
    for (let i=0;i<41;i++) {
      if (i%3 === 1) memory = rememberFeeling(memory,other,now)
      if (i%3 === 2) memory = startVisit(roundTrip(memory),now)
      memory = rememberFeeling(memory,key,now)
      const reply = feelingAnswer(memory)
      assert.ok(reply.length>15 && reply.length<65)
      assert.notEqual(reply.slice(0,8),answers.at(-1)?.slice(0,8))
      answers.push(reply)
    }
    for (let i=0;i+20<=answers.length;i++) assert.equal(new Set(answers.slice(i,i+20)).size,20)
  })
}

test('跟进心情一次，保留第二天的问候，两天后清除心情记忆', () => {
  const m = rememberFeeling(startVisit(null,now),'hurt',now)
  const again = startVisit(roundTrip(m),now)
  assert.equal(enter(pet,again)[0].text,welcomeLine(again,now))
  assert.match(enter(pet,again)[0].text,/委屈|难受/)
  const greetings = []
  let memory = again
  for (let i=0;i<16;i++) {
    memory = startVisit(roundTrip(rememberFeeling(memory,'hurt',now)),now)
    greetings.push(enter(pet,memory)[0].text)
  }
  assert.equal(new Set(greetings).size,16)
  const tomorrow = now+86400000
  memory = startVisit(roundTrip(memory),tomorrow)
  assert.equal(spokenFeeling(memory,tomorrow),'yesterday')
  assert.match(welcomeQueue(pet,memory,tomorrow,memory.visits)[0].text,/昨天/)
  const later = startVisit(roundTrip(memory),tomorrow+86400000)
  assert.equal(later.feeling,null)
  assert.deepEqual(later.turns,{})
})

test('切换账号、从旧版读取记录、输入错误的记录时各自独立', () => {
  const storage = new Map()
  const stale = {visits:1,day:careDay(now),feeling:{key:'quiet',day:careDay(now),turn:2}}
  storage.set(companionKey(1050),roundTrip(stale))
  const resume = user => startVisit(storage.get(companionKey(user)),now)
  const first = resume(1050), other = resume(2050)
  assert.notEqual(companionKey(1050),companionKey(2050))
  assert.equal(companionKey(''),'')
  assert.equal(other.feeling,null)
  assert.equal(rememberFeeling(other,'quiet',now).feeling.turn,0)
  assert.equal(rememberFeeling(first,'quiet',now).feeling.turn,3)
  assert.equal(rememberFeeling(first,'__proto__',now),first)
  assert.equal(startVisit({...stale,feeling:{...stale.feeling,turn:-1}},now).feeling,null)
})

test('点袋鼠时不重复当前话，旅行时不说家里的话', () => {
  const memory = startVisit(rememberAction(startVisit(null,now),'feed',now),now)
  assert.match(enter(pet,memory)[0].text,/苹果/)
  for (const owner of [pet,{...pet,trip:{city:'平潭'}}]) {
    const queue = enter(owner,memory)
    let last = queue[0].text
    if (owner.trip) { assert.equal(queue.length,1); assert.match(last,/平潭/) }
    for(let turn=1;turn<65;turn++){
      const text = touchLine(owner,memory,now,turn,last)
      assert.notEqual(text,last)
      if (owner.trip) assert.match(text,/平潭/)
      last = text
    }
  }
})
