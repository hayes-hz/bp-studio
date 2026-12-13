#!/usr/bin/env node
/**
 * 接口验收（零依赖，CI 可直接跑）
 *
 * 起一个临时实例（独立端口 + 临时数据目录），跑完自动销毁，不碰正式数据。
 * 用法：node tools/api_test.mjs
 * 调试：BP_VERBOSE=1 node tools/api_test.mjs   # 打印服务端日志
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 19100 + Math.floor(Math.random() * 400)
const BASE = `http://127.0.0.1:${PORT}`
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-api-test-'))
const SECRET = 'test-secret-for-api-test'
process.env.BP_LICENSE_SECRET = SECRET

const { issueKey } = await import('../server/license.js')

let pass = 0
let fail = 0
function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}${extra ? '  ' + extra : ''}`) }
  else { fail++; console.error(`  FAIL  ${name}${extra ? '  ' + extra : ''}`) }
}

const child = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), BP_DATA_DIR: DATA_DIR, BP_LICENSE_SECRET: SECRET },
  stdio: ['ignore', 'pipe', 'pipe']
})
child.stdout.on('data', (d) => { if (process.env.BP_VERBOSE) process.stdout.write('[srv] ' + d) })
child.stderr.on('data', (d) => { if (process.env.BP_VERBOSE) process.stderr.write('[srv] ' + d) })

async function waitReady(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const r = await fetch(BASE + '/api/health')
      if (r.ok) return true
    } catch { /* 还没起来 */ }
    await new Promise(r => setTimeout(r, 200))
  }
  return false
}

async function call(method, url, body, token) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(BASE + url, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = { raw: text } }
  return { status: res.status, data, headers: res.headers }
}

function cleanup() {
  return new Promise((resolve) => {
    if (child.exitCode !== null) return resolve()
    child.once('exit', resolve)
    child.kill()
    setTimeout(resolve, 3000)
  })
}

let exitCode = 1
try {
  if (!await waitReady()) throw new Error('服务未在 15 秒内就绪')

  console.log('\n[1] 基础与安全响应头')
  const health = await call('GET', '/api/health')
  ok('健康检查 200', health.status === 200 && health.data?.ok === true)
  ok('X-Content-Type-Options', health.headers.get('x-content-type-options') === 'nosniff')
  ok('X-Frame-Options', health.headers.get('x-frame-options') === 'SAMEORIGIN')
  ok('Content-Security-Policy 已下发', !!health.headers.get('content-security-policy'))
  const page = await fetch(BASE + '/')
  const html = await page.text()
  ok('首页可访问', page.status === 200 && html.includes('<div id="app"'))
  const missing = await call('GET', '/api/nope')
  ok('未知接口 404', missing.status === 404)

  console.log('\n[2] 注册与试用')
  const reg = await call('POST', '/api/auth/register', { username: 'ci_user1', password: 'test1234', teamName: 'CI 战队' })
  ok('注册成功', reg.status === 200 && !!reg.data?.token)
  const t1 = reg.data?.token
  ok('新账号处于试用期', reg.data?.user?.license?.source === 'trial', `tier=${reg.data?.user?.license?.tierLabel}`)
  ok('试用期房间上限 5', reg.data?.user?.license?.rooms === 5)
  const lic = await call('GET', '/api/license', undefined, t1)
  ok('授权接口返回试用天数', lic.data?.trialDays === 14)
  ok('授权接口返回套餐表', Array.isArray(lic.data?.tiers) && lic.data.tiers.length === 4)

  console.log('\n[3] 授权码激活')
  const key = issueKey({ tier: 'pro', days: 30 }).key
  const act = await call('POST', '/api/license/activate', { key }, t1)
  ok('激活成功', act.status === 200 && act.data?.license?.source === 'license', `+${act.data?.addedDays} 天`)
  ok('激活后剩余天数 > 30', act.data?.license?.daysLeft >= 30, `daysLeft=${act.data?.license?.daysLeft}`)
  const dup = await call('POST', '/api/license/activate', { key }, t1)
  ok('同账号重复激活被拒', dup.status === 409 && dup.data?.error === 'license-activated')
  const bad = await call('POST', '/api/license/activate', { key: 'BP2-AAAAA-BBBBB-CCCCC-DDDDD-EEEEE-FFFF' }, t1)
  ok('伪造授权码被拒', bad.status === 400 && bad.data?.error === 'bad-license')

  const reg2 = await call('POST', '/api/auth/register', { username: 'ci_user2', password: 'test1234' })
  const t2 = reg2.data?.token
  const stolen = await call('POST', '/api/license/activate', { key }, t2)
  ok('跨账号复用被拒', stolen.status === 409 && stolen.data?.error === 'license-used')

  console.log('\n[4] 房间上限')
  const r1 = await call('POST', '/api/rooms', { name: 'CI 房间 A' }, t2)
  ok('试用期可建房', r1.status === 200 && !!r1.data?.room?.code)
  ok('建房返回 6 位以上房间码', String(r1.data?.room?.code || '').length >= 8, r1.data?.room?.code)

  console.log('\n[5] 管理员与授权后台')
  const pwdFile = path.join(DATA_DIR, '初始管理员密码.txt')
  ok('初始密码文件已生成', fs.existsSync(pwdFile))
  const line = fs.readFileSync(pwdFile, 'utf8').split('\n').find(l => l.startsWith('admin01\t'))
  const [, adminPwd] = line.split('\t')
  ok('初始密码为 12 位随机串', adminPwd?.length === 12, `${adminPwd?.slice(0, 3)}***`)
  const alogin = await call('POST', '/api/auth/login', { username: 'admin01', password: adminPwd })
  ok('管理员登录成功', alogin.status === 200 && !!alogin.data?.token)
  ok('管理员标记需改密码', alogin.data?.user?.mustChange === true)
  const at = alogin.data?.token
  const alist = await call('GET', '/api/admin/licenses', undefined, at)
  ok('授权列表可读', alist.status === 200 && alist.data?.users?.length >= 6)
  ok('授权汇总有付费账号', alist.data?.summary?.paid >= 1, JSON.stringify(alist.data?.summary))
  ok('授权码台账已记录', alist.data?.keys?.length >= 1)

  const u2id = reg2.data?.user?.id
  const grant = await call('POST', `/api/admin/licenses/${u2id}`, { action: 'grant', tier: 'team', days: 90 }, at)
  ok('管理员发放团队版', grant.status === 200 && grant.data?.license?.tier === 'team', `rooms=${grant.data?.license?.rooms}`)
  ok('发放返回授权码', /^BP2-/.test(grant.data?.key || ''))
  const revoke = await call('POST', `/api/admin/licenses/${u2id}`, { action: 'revoke' }, at)
  ok('撤销后回落免费版', revoke.status === 200 && revoke.data?.license?.tier === 'free')
  const blocked = await call('POST', '/api/rooms', { name: 'CI 房间 B' }, t2)
  ok('免费版建房被上限拦截', blocked.status === 409 && blocked.data?.error === 'room-limit')

  console.log('\n[6] 越权防护')
  const noToken = await call('GET', '/api/rooms')
  ok('未登录读房间 401', noToken.status === 401)
  const notAdmin = await call('GET', '/api/admin/licenses', undefined, t1)
  ok('普通账号读授权后台 403', notAdmin.status === 403)
  const selfDelete = await call('DELETE', `/api/admin/users/${alogin.data?.user?.id}`, undefined, at)
  ok('管理员不能删除自己', selfDelete.status === 400 && selfDelete.data?.error === 'self-delete')

  exitCode = fail ? 1 : 0
} catch (e) {
  console.error('\n测试异常：', e.message)
  exitCode = 1
} finally {
  await cleanup()
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }) } catch { /* Windows 可能占用 */ }
  console.log(`\n结果：通过 ${pass}，失败 ${fail}\n`)
  process.exit(exitCode)
}
