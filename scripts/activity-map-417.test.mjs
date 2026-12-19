import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import * as vue from 'vue'
import { parse, babelParse, compileTemplate, compileStyle } from '@vue/compiler-sfc'
import { activityCityFrame, frameCorners } from '../pages/community/activity-city-point.js'
import { mapEvents, meetingPoint, nearbyQuery } from '../pages/community/activity-nearby.js'
const source = name => readFileSync(new URL('../pages/community/' + name + '.vue', import.meta.url), 'utf8')

function atlas(props) {
  const code = parse(source('components/activity-map')).descriptor.scriptSetup.content
  const body = babelParse(code, {sourceType: 'module'}).program.body
    .filter(node => node.type !== 'ImportDeclaration').map(node => code.slice(node.start, node.end)).join('\n')
  return vm.runInNewContext(body + '\n({focus,scale,points,current,next,markers})', {
    ...vue, activityCityFrame, frameCorners, mapEvents, meetingPoint, nearbyQuery,
    defineProps: () => props, defineEmits: () => {}, onUnmounted: () => {}
  })
}

test('空列表按已选择城市展示，不把市中心当作个人位置或活动标记', async () => {
  const props = vue.reactive({city:'大理', groups:[]})
  const view = atlas(props)
  assert.ok(view.focus.value.latitude>25.7)
  assert.ok(view.scale.value < 11)
  assert.ok(view.points.value[0].latitude<=25.422 && view.points.value[1].latitude>=26.074)
  assert.equal(view.current.value, null)
  assert.equal(view.markers.value.length, 0)
  props.city = '青岛市'
  await vue.nextTick()
  assert.ok(Math.abs(view.focus.value.latitude - 36.07) < 0.05)
  props.city = '伊犁'
  assert.equal(view.focus.value.longitude, 81.318)
  props.city = '平潭岛'
  assert.equal(view.focus.value.longitude, 119.791)
  for (const name of ['全部城市', '', '未知地区', 'constructor']) {
    props.city = name
    assert.equal(view.focus.value, null)
  }
})

test('市级地图只有一个集合点也保留全城边界，近距离视野不能影响全城',()=>{
  const props=vue.reactive({city:'大理',bounds:[99.979,25.421,100.439,26.075],groups:[{items:[
    {activityId:70,title:'古城',phase:'open',meetLat:25.695469,meetLng:100.165504}
  ]}]})
  const view=atlas(props)
  assert.equal(view.markers.value.length,1)
  assert.equal(view.points.value.length,3)
  assert.equal(view.points.value[1].latitude,26.075)
  assert.notEqual(view.focus.value.latitude,25.695469)
  assert.equal(view.current.value.activityId,70)
  props.bounds=[NaN,NaN,999,999]
  assert.ok(Number.isFinite(view.focus.value.latitude))
  assert.ok(view.points.value[1].latitude>26)
})

test('全部城市不缩放到全国，切到下一场时能切换中心', () => {
  const items = [{activityId:1,phase:'open',meetLat:25.6,meetLng:100.2},
    {activityId:2,phase:'open',meetLat:36.06,meetLng:120.39}]
  const view = atlas(vue.reactive({city:'全部城市', groups:[{items}]}))
  assert.equal(view.focus.value.longitude,100.2)
  assert.equal(view.points.value.length,0)
  view.next()
  assert.equal(view.focus.value.longitude,120.39)
})

test('列表去掉整个提醒区，按全部筛选，空列表保留清除筛选和灵感入口', () => {
  const list=source('activity').split('<!-- 2 AI推荐区 -->')[0]
  assert.doesNotMatch(list,/为你推荐|微信提醒|activity-tabs|<k-subscribe|empty-ico|新活动提醒/)
  assert.match(list,/v-if="filterOpen"[\s\S]*@click="setTab\(tab\)"[\s\S]*@click="toggleRemind"[\s\S]*订阅本市新活动[\s\S]*v-show="!filterOpen"/)
  assert.match(list,/activity-empty[\s\S]*@click="startIdeas"[\s\S]*@click="resetActivityFilter"/)
})

test('活动列表和地图的模板、样式均能编译', () => {
  for(const name of ['activity','components/activity-map']) {
    const filename = name+'.vue'
    const {descriptor,errors} = parse(source(name),{filename})
    assert.deepEqual(errors,[])
    const id='data-v-test'
    assert.deepEqual(compileTemplate({source:descriptor.template.content,filename,id}).errors,[])
    for (const style of descriptor.styles) {
      assert.deepEqual(compileStyle({source:style.content,preprocessLang:style.lang,filename,id,scoped:true}).errors,[])
    }
  }
})
