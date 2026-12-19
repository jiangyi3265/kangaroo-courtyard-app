import {createHash} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'

// 微信可能过滤散装 WebP。仅在两个需要的分包各写一份原图数据，主包只带按需读取逻辑。
const files=Array.from({length:30},(_,i)=>String(i+1).padStart(2,'0')+'.webp')
const source=(root,name)=>join(root,'static/h5/care-stickers',name)
export function wechatCareArt(){
  return {
    name:'kangaroo:wechat-care-art',enforce:'pre',
    transform(code,id){
      const path=id.split('?')[0].replaceAll('\\','/')
      if(!/\/pages\/(notice|stays)\/care-art\.js$/.test(path))return null
      const marker='/* wx-care-images */{}'
      if(!code.includes(marker))this.error('Missing sticker marker in '+path)
      const table={}
      for(const name of files){
        const file=source(resolve(path,'../../..'),name)
        this.addWatchFile(file)
        const data=readFileSync(file)
        if(!data.length)this.error('Empty sticker '+name)
        table[name]=[createHash('sha256').update(data).digest('hex').slice(0,20),data.toString('base64')]
      }
      return {code:code.replace(marker,()=>JSON.stringify(table)),map:null}
    }
  }
}

export function checkEmbeddedCareArt(output,root){
  const problems=[]
  for(const [folder,page] of [['notice','care-chat.js'],['stays','booking-chat.js']]){
    const dir=join(output,'pages',folder)
    const entry=join(dir,page)
    if(!existsSync(entry))continue
    if(existsSync(join(dir,'static/care-stickers')))problems.push('Duplicate static care stickers in '+folder)
    const path=join(dir,'care-art.js')
    if(!existsSync(path)||!readFileSync(entry,'utf8').includes('./care-art.js')){
      problems.push('Missing care sticker module in '+folder)
      continue
    }
    const js=readFileSync(path,'utf8')
    for(const name of files){
      const file=source(root,name)
      const data=existsSync(file)&&readFileSync(file)
      if(!data?.length||!js.includes(data.toString('base64')))problems.push('Missing embedded care sticker: '+folder+'/'+name)
    }
  }
  return problems
}
