#!/usr/bin/env node
/**
 * 授权码签发工具（仅作者 / 销售方持有）
 *
 * 用法：
 *   node tools/license_keygen.mjs issue --tier pro --days 30
 *   node tools/license_keygen.mjs issue --tier team --days 180 --seats 20 --count 5
 *   node tools/license_keygen.mjs verify BP2-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXX
 *   node tools/license_keygen.mjs plans
 *
 * 密钥：默认与 server/license.js 共用同一套 secret。
 * 生产环境务必先设置 BP_LICENSE_SECRET，再签发与部署，两边必须一致。
 */
import { issueKey, parseKey, normalizeKey, TIERS, licenseSecret, usingDefaultSecret } from '../server/license.js'

const argv = process.argv.slice(2)
const cmd = argv[0]

function arg(name, fallback = null) {
  const i = argv.indexOf('--' + name)
  if (i < 0) return fallback
  const v = argv[i + 1]
  return v && !v.startsWith('--') ? v : true
}

function fmtDate(ts) {
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function warnSecret() {
  if (usingDefaultSecret()) {
    console.warn('[警告] 当前使用源码内置的默认密钥，签发的授权码在正式部署中可能失效。')
    console.warn('       请先设置环境变量 BP_LICENSE_SECRET，签发与部署两端保持一致。\n')
  }
}

function cmdIssue() {
  const tier = String(arg('tier', 'pro')).toLowerCase()
  if (!TIERS[tier]) {
    console.error(`未知套餐：${tier}，可选：${Object.keys(TIERS).join(' / ')}`)
    process.exit(1)
  }
  const days = Number(arg('days', 30))
  const seats = arg('seats') ? Number(arg('seats')) : undefined
  const count = Math.max(1, Math.min(500, Number(arg('count', 1))))

  warnSecret()
  console.log(`套餐：${TIERS[tier].label}　有效期：${days} 天　席位：${seats || TIERS[tier].seats}　数量：${count}\n`)

  const rows = []
  for (let i = 0; i < count; i++) {
    const r = issueKey({ tier, days, seats })
    rows.push(r)
    console.log(`${String(i + 1).padStart(3)}. ${r.key}   到期 ${fmtDate(r.expiresAt)}   序列 ${r.serial}`)
  }

  if (count > 1) {
    console.log('\nCSV：')
    console.log('key,tier,seats,expiresAt,expiresDate,serial')
    for (const r of rows) {
      console.log(`${r.key},${r.tier},${r.seats},${r.expiresAt},${fmtDate(r.expiresAt)},${r.serial}`)
    }
  }
}

function cmdVerify() {
  const key = normalizeKey(argv[1] || '')
  if (!key) {
    console.error('用法：node tools/license_keygen.mjs verify <key>')
    process.exit(1)
  }
  const r = parseKey(key)
  if (!r.ok) {
    console.error('校验失败：' + r.error)
    process.exit(2)
  }
  console.log('校验通过')
  console.log(`  套餐    ${r.tierLabel}（${r.tier}）`)
  console.log(`  席位    ${r.seats}`)
  console.log(`  到期    ${fmtDate(r.expiresAt)}${r.expired ? '（已过期）' : `（剩余 ${r.daysLeft} 天）`}`)
  console.log(`  序列号  ${r.serial}`)
}

function cmdPlans() {
  console.log('套餐一览：')
  for (const [code, meta] of Object.entries(TIERS)) {
    console.log(`  ${code.padEnd(6)} ${meta.label.padEnd(8)} 席位 ${String(meta.seats).padStart(3)}　房间 ${String(meta.rooms).padStart(3)}`)
  }
  console.log(`\n当前密钥：${licenseSecret().slice(0, 8)}…（长度 ${licenseSecret().length}）`)
}

if (cmd === 'issue') cmdIssue()
else if (cmd === 'verify') cmdVerify()
else if (cmd === 'plans') cmdPlans()
else {
  console.log(`BP Studio 授权码工具

  node tools/license_keygen.mjs issue  --tier <pro|team|ent> --days 30 [--seats 5] [--count 1]
  node tools/license_keygen.mjs verify <key>
  node tools/license_keygen.mjs plans
`)
  if (cmd) process.exit(1)
}
