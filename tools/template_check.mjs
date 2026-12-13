#!/usr/bin/env node
/**
 * 模板编译自检
 *
 * 前端用 Vue 浏览器版（运行时编译模板），模板语法错误只会在浏览器里炸，
 * node --check 查不出来。本脚本直接调用 vendor 里的编译器把每个视图/组件的
 * template 编一遍，语法问题在 CI 阶段就能拦住。
 *
 * 用法：node tools/template_check.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

/**
 * 浏览器版编译器在属性值里遇到 & 时用 document 解码 HTML 实体，
 * Node 环境没有 document，这里给一个最小可用替身。
 */
globalThis.document = {
  createElement() {
    const el = {
      _v: '',
      children: [],
      set innerHTML(v) {
        this._v = String(v)
          .replace(/<div foo="([\s\S]*)">$/, '$1')
          .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
        this.children = [{ getAttribute: () => this._v }]
      },
      get innerHTML() { return this._v },
      get textContent() { return this._v }
    }
    return el
  }
}

const vue = await import(pathToFileURL(path.join(ROOT, 'public/vendor/vue.js')).href)

/** 从 `template: \`...\`` 中截出模板，处理转义与 ${} 嵌套 */
function extractTemplate(src) {
  const start = src.indexOf('template:')
  if (start < 0) return null
  const tick = src.indexOf('`', start)
  if (tick < 0) return null
  let i = tick + 1
  let depth = 0
  while (i < src.length) {
    const ch = src[i]
    if (ch === '\\') { i += 2; continue }
    if (ch === '$' && src[i + 1] === '{') { depth++; i += 2; continue }
    if (ch === '}' && depth > 0) { depth--; i++; continue }
    if (ch === '`' && depth === 0) return src.slice(tick + 1, i)
    i++
  }
  return null
}

function walk(dir) {
  const out = []
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, name.name)
    if (name.isDirectory()) out.push(...walk(full))
    else if (name.name.endsWith('.js')) out.push(full)
  }
  return out
}

const files = [
  ...walk(path.join(ROOT, 'public/app/views')),
  ...walk(path.join(ROOT, 'public/app/components')),
  path.join(ROOT, 'public/app/App.js'),
  path.join(ROOT, 'public/app/ui.js')
]

let fail = 0
let pass = 0
for (const file of files) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/')
  const tpl = extractTemplate(fs.readFileSync(file, 'utf8'))
  if (tpl === null) continue
  try {
    vue.compile(tpl)
    pass++
  } catch (e) {
    fail++
    console.error(`FAIL ${rel} -> ${e.message.split('\n')[0]}`)
  }
}

console.log(`模板编译：通过 ${pass} 个，失败 ${fail} 个`)
process.exit(fail ? 1 : 0)
