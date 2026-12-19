// The page harness removes imports. Evaluate the actual selection logic in its
// page context so watches and message requests share the same Vue state.
import fs from 'node:fs'
import vm from 'node:vm'
import { babelParse } from '@vue/compiler-sfc'
import { watch } from 'vue'

const source = fs.readFileSync(new URL('../common/message-selection.js', import.meta.url), 'utf8')
const declaration = babelParse(source, { sourceType: 'module' }).program.body
  .find(n => n.type === 'ExportNamedDeclaration' && n.declaration?.id?.name === 'useMessageSelection').declaration
const selection = new vm.Script(source.slice(declaration.start, declaration.end), { filename: 'common/message-selection.js' })

export function installMessageSelection(context) {
  context.watch = watch
  selection.runInContext(context)
}
