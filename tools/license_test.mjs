#!/usr/bin/env node
/**
 * 授权码自测：签发 → 校验 → 篡改检测 → 状态计算
 * 用法：node tools/license_test.mjs
 */
process.env.BP_LICENSE_SECRET = process.env.BP_LICENSE_SECRET || 'test-secret-for-ci-only'

const { issueKey, parseKey, licenseState, TIERS, TRIAL_DAYS } = await import('../server/license.js')

let pass = 0
let fail = 0

function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}${extra ? '  ' + extra : ''}`) }
  else { fail++; console.error(`  FAIL  ${name}${extra ? '  ' + extra : ''}`) }
}

console.log('\n[1] 签发与解析')
const issued = issueKey({ tier: 'pro', days: 30 })
const parsed = parseKey(issued.key)
ok('签发后校验通过', parsed.ok === true)
ok('套餐正确', parsed.tier === 'pro', `tier=${parsed.tier}`)
ok('席位默认取套餐值', parsed.seats === TIERS.pro.seats, `seats=${parsed.seats}`)
ok('剩余天数约 30 天', parsed.daysLeft === 30, `daysLeft=${parsed.daysLeft}`)
ok('Key 形如 BP2-XXXXX…', /^BP2(-[A-Z2-7]{5}){5}-[A-Z2-7]{4}$/.test(issued.key), issued.key)
ok('序列号 6 位十六进制', /^[0-9a-f]{6}$/.test(parsed.serial), parsed.serial)

console.log('\n[2] 篡改检测')
const chars = issued.key.split('')
const lastIdx = chars.length - 1
chars[lastIdx] = chars[lastIdx] === 'A' ? 'B' : 'A'
ok('末位字符被改 → 拒绝', parseKey(chars.join('')).ok === false)
const mid = issued.key.split('')
mid[10] = mid[10] === 'A' ? 'B' : 'A'
ok('中段字符被改 → 拒绝', parseKey(mid.join('')).ok === false)
ok('乱码 → 拒绝', parseKey('BP2-AAAAA-BBBBB-CCCCC-DDDDD-EEEEE-FFFF').ok === false)
ok('空值 → 拒绝', parseKey('').ok === false)
ok('缺少前缀 → 拒绝', parseKey('XXXXX-XXXXX').ok === false)

console.log('\n[3] 输入容错')
ok('小写 + 空格 → 通过', parseKey(issued.key.toLowerCase().replace(/-/g, ' ')).ok === true)
ok('去掉连字符 → 通过', parseKey(issued.key.replace(/-/g, '')).ok === true)

console.log('\n[4] 过期与席位')
const expired = issueKey({ tier: 'team', days: -1 })
const p2 = parseKey(expired.key)
ok('过期码仍可解析', p2.ok === true)
ok('过期标记为 true', p2.expired === true)
ok('过期后剩余 0 天', p2.daysLeft === 0)
const custom = parseKey(issueKey({ tier: 'pro', days: 10, seats: 12 }).key)
ok('自定义席位数生效', custom.seats === 12, `seats=${custom.seats}`)

console.log('\n[5] 账号授权状态')
const now = Date.now()
const admin = licenseState({ role: 'admin' }, now)
ok('管理员 → 不限房间', admin.rooms === 9999 && admin.source === 'admin')
const trialUser = licenseState({ role: 'user', trialEndsAt: now + 5 * 86400000 }, now)
ok('试用期 → 专业版', trialUser.tier === 'pro' && trialUser.trial === true, `daysLeft=${trialUser.daysLeft}`)
const expiredUser = licenseState({ role: 'user', trialEndsAt: now - 86400000 }, now)
ok('试用到期 → 免费版 1 房间', expiredUser.tier === 'free' && expiredUser.rooms === 1 && expiredUser.expired === true)
const paid = licenseState({
  role: 'user',
  license: { tier: 'team', seats: 20, expiresAt: now + 60 * 86400000, serial: 'abcdef' }
}, now)
ok('已付费 → 团队版 20 房间', paid.tier === 'team' && paid.rooms === 20 && paid.source === 'license')
const expiredPaid = licenseState({
  role: 'user',
  trialEndsAt: now - 86400000,
  license: { tier: 'team', seats: 20, expiresAt: now - 1000 }
}, now)
ok('付费到期 → 回落免费版', expiredPaid.tier === 'free' && expiredPaid.source === 'free')

console.log('\n[6] 试用天数常量')
ok(`TRIAL_DAYS = ${TRIAL_DAYS}`, TRIAL_DAYS > 0)

console.log(`\n结果：通过 ${pass}，失败 ${fail}\n`)
process.exit(fail ? 1 : 0)
