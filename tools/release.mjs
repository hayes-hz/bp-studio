#!/usr/bin/env node
/**
 * 打包发布产物
 *
 * 用 git archive 从 HEAD 导出干净副本（自动遵守 .gitignore，不含本地数据），
 * 生成 dist/bp-studio-v<版本>.zip，并输出 SHA-256 供发布说明使用。
 *
 * 用法：node tools/release.mjs
 */
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const tag = `v${pkg.version}`
const outDir = path.join(ROOT, 'dist')
const outFile = path.join(outDir, `bp-studio-${tag}.zip`)

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
}

const dirty = git(['status', '--porcelain']).trim()
if (dirty) {
  console.warn('[release] 工作区有未提交改动，打包内容以最后一次提交为准：')
  for (const line of dirty.split('\n').slice(0, 10)) console.warn('  ' + line)
  console.warn('')
}

try {
  git(['rev-parse', '--verify', 'HEAD'])
} catch {
  console.error('[release] 当前仓库还没有任何提交，先 git add / git commit')
  process.exit(1)
}

fs.mkdirSync(outDir, { recursive: true })
if (fs.existsSync(outFile)) fs.rmSync(outFile)

git(['archive', '--format=zip', `--prefix=bp-studio-${tag}/`, '-o', outFile, 'HEAD'])

const buf = fs.readFileSync(outFile)
const sha = crypto.createHash('sha256').update(buf).digest('hex')
const kb = (buf.length / 1024).toFixed(1)

console.log(`[release] 产物：${path.relative(ROOT, outFile)}`)
console.log(`[release] 版本：${tag}`)
console.log(`[release] 大小：${kb} KB`)
console.log(`[release] SHA-256：${sha}`)
console.log('')
console.log('发布命令：')
console.log(`  gh release create ${tag} "${path.relative(ROOT, outFile)}" --title "${tag}" --notes-file RELEASE_NOTES.md`)
