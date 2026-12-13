/**
 * 授权码（License Key）签发与校验
 *
 * Key 结构：`BP2-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXX`
 *   payload 10 字节：ver(1) tier(1) seats(1) expiresAtSec(4, BE) serial(3)
 *   sig      8 字节：HMAC-SHA256(payload) 截断前 8 字节
 *   编码：RFC 4648 Base32（A-Z2-7），18 字节 → 29 字符，按 5 位分组
 *
 * 安全边界（必读）：
 *   本实现为**对称签名**，签发与校验共用 `BP_LICENSE_SECRET`。
 *   这意味着拿到服务端源码与密钥的人可以自行签发 Key。
 *   若需要真正的防伪，应把校验搬到受控的激活服务器，本机只保留短期票据。
 *   详见 DEPLOY.md「授权体系」一节。
 */
import crypto from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const KEY_PREFIX = 'BP2'
const VERSION = 2
const PAYLOAD_LEN = 10
const SIG_LEN = 8

const DEFAULT_SECRET = 'bp-studio-license-v2-change-me-in-production'

export function licenseSecret() {
  return process.env.BP_LICENSE_SECRET || DEFAULT_SECRET
}

/** 是否仍在使用源码内置的默认密钥（用于启动告警） */
export const usingDefaultSecret = () => !process.env.BP_LICENSE_SECRET

/* ------------------------------ 套餐 ------------------------------ */

export const TIERS = {
  free: { code: 1, label: '免费版', seats: 1, rooms: 1 },
  pro: { code: 2, label: '专业版', seats: 5, rooms: 5 },
  team: { code: 3, label: '团队版', seats: 20, rooms: 20 },
  ent: { code: 4, label: '赛事定制版', seats: 100, rooms: 100 }
}

const CODE_TO_TIER = { 1: 'free', 2: 'pro', 3: 'team', 4: 'ent' }

export const TRIAL_DAYS = 14

/* ------------------------------ Base32 ------------------------------ */

function base32Encode(buf) {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of buf) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const out = []
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch)
    if (idx < 0) return null
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

/* ------------------------------ 签名 ------------------------------ */

function signPayload(payload) {
  return crypto.createHmac('sha256', licenseSecret()).update(payload).digest().subarray(0, SIG_LEN)
}

function buildPayload({ tier, seats, expiresAt, serial }) {
  const meta = TIERS[tier]
  if (!meta) throw new Error(`未知套餐：${tier}`)
  const buf = Buffer.alloc(PAYLOAD_LEN)
  buf[0] = VERSION
  buf[1] = meta.code
  buf[2] = Math.max(1, Math.min(255, Number(seats) || meta.seats))
  buf.writeUInt32BE(Math.floor(Number(expiresAt) / 1000), 3)
  buf[7] = serial[0]
  buf[8] = serial[1]
  buf[9] = serial[2]
  return buf
}

function formatKey(raw) {
  const text = base32Encode(raw)
  const groups = []
  for (let i = 0; i < text.length; i += 5) groups.push(text.slice(i, i + 5))
  return `${KEY_PREFIX}-${groups.join('-')}`
}

/* ------------------------------ 签发 ------------------------------ */

/**
 * 签发一枚授权码
 * @param {object} opts
 * @param {'pro'|'team'|'ent'} opts.tier 套餐
 * @param {number} [opts.days] 有效天数（与 expiresAt 二选一）
 * @param {number} [opts.expiresAt] 到期时间戳（毫秒）
 * @param {number} [opts.seats] 席位数（房间上限），默认取套餐值
 * @returns {{key:string, tier:string, seats:number, expiresAt:number, serial:string}}
 */
export function issueKey({ tier = 'pro', days, expiresAt, seats } = {}) {
  const meta = TIERS[tier]
  if (!meta) throw new Error(`未知套餐：${tier}`)
  const exp = Number(expiresAt) || Date.now() + (Number(days) || 30) * 86400000
  const serial = crypto.randomBytes(3)
  const payload = buildPayload({ tier, seats: seats || meta.seats, expiresAt: exp, serial })
  const raw = Buffer.concat([payload, signPayload(payload)])
  return {
    key: formatKey(raw),
    tier,
    seats: payload[2],
    expiresAt: exp,
    serial: serial.toString('hex')
  }
}

/* ------------------------------ 校验 ------------------------------ */

/**
 * 校验授权码
 * @param {string} input 用户输入的 Key
 * @returns {{ok:true, tier, tierLabel, seats, expiresAt, serial, expired:boolean, daysLeft:number}
 *          | {ok:false, error:string}}
 */
export function parseKey(input) {
  const text = String(input || '')
    .toUpperCase()
    .replace(/[\s\u3000]/g, '')
    .replace(/[－—–]/g, '-')
  if (!text) return { ok: false, error: '请填写授权码' }
  if (!text.startsWith(KEY_PREFIX)) {
    return { ok: false, error: `授权码格式不正确，应以 ${KEY_PREFIX} 开头` }
  }

  const body = text.slice(KEY_PREFIX.length).replace(/-/g, '')
  const raw = base32Decode(body)
  if (!raw || raw.length !== PAYLOAD_LEN + SIG_LEN) {
    return { ok: false, error: '授权码长度不正确，请检查是否漏字符' }
  }

  // 拒绝非规范编码：Base32 每 8 字节对齐后末尾有填充位，
  // 不做这一步的话改动最后一个字符仍能通过校验，容易被误判为「可篡改」
  const canonical = base32Encode(raw)
  if (canonical !== body) {
    return { ok: false, error: '授权码校验失败（字符不合法），请确认来源' }
  }

  const payload = raw.subarray(0, PAYLOAD_LEN)
  const sig = raw.subarray(PAYLOAD_LEN)

  const expect = signPayload(payload)
  if (sig.length !== expect.length || !crypto.timingSafeEqual(sig, expect)) {
    return { ok: false, error: '授权码校验失败（签名不匹配），请确认来源' }
  }

  if (payload[0] !== VERSION) {
    return { ok: false, error: `授权码版本不支持（v${payload[0]}）` }
  }

  const tier = CODE_TO_TIER[payload[1]]
  if (!tier) return { ok: false, error: '授权码套餐标识无效' }

  const expiresAt = payload.readUInt32BE(3) * 1000
  const serial = payload.subarray(7, 10).toString('hex')
  const now = Date.now()

  return {
    ok: true,
    tier,
    tierLabel: TIERS[tier].label,
    seats: payload[2],
    expiresAt,
    serial,
    expired: expiresAt <= now,
    daysLeft: Math.max(0, Math.ceil((expiresAt - now) / 86400000))
  }
}

/** 归一化用户输入（去掉空格与常见全角字符干扰） */
export function normalizeKey(input) {
  return String(input || '')
    .replace(/[\s\u3000]/g, '')
    .replace(/[－—–]/g, '-')
    .toUpperCase()
}

/* ------------------------------ 账号授权状态 ------------------------------ */

/**
 * 计算某个账号当前生效的授权状态
 * 优先级：管理员 > 有效授权码 > 试用期 > 免费版
 */
export function licenseState(user, now = Date.now()) {
  const free = {
    tier: 'free',
    tierLabel: TIERS.free.label,
    seats: TIERS.free.seats,
    rooms: TIERS.free.rooms,
    active: false,
    source: 'free',
    expiresAt: null,
    daysLeft: 0,
    trial: false,
    expired: false
  }
  if (!user) return free

  if (user.role === 'admin') {
    return {
      tier: 'ent',
      tierLabel: '管理员',
      seats: TIERS.ent.seats,
      rooms: 9999,
      active: true,
      source: 'admin',
      expiresAt: null,
      daysLeft: null,
      trial: false,
      expired: false
    }
  }

  const lic = user.license
  if (lic && lic.expiresAt > now) {
    const tier = TIERS[lic.tier] ? lic.tier : 'pro'
    return {
      tier,
      tierLabel: TIERS[tier].label,
      seats: Number(lic.seats) || TIERS[tier].seats,
      rooms: Number(lic.seats) || TIERS[tier].rooms,
      active: true,
      source: 'license',
      expiresAt: lic.expiresAt,
      daysLeft: Math.ceil((lic.expiresAt - now) / 86400000),
      trial: false,
      expired: false,
      serial: lic.serial || null
    }
  }

  const trialEnd = Number(user.trialEndsAt) || 0
  if (trialEnd > now) {
    return {
      tier: 'pro',
      tierLabel: '专业版 · 试用',
      seats: TIERS.pro.seats,
      rooms: TIERS.pro.rooms,
      active: true,
      source: 'trial',
      expiresAt: trialEnd,
      daysLeft: Math.ceil((trialEnd - now) / 86400000),
      trial: true,
      expired: false
    }
  }

  return { ...free, expired: trialEnd > 0, trialEnd }
}
