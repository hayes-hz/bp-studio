/**
 * 本地账号鉴权：scrypt 密码 + HMAC 自签 token（零外部依赖）
 */
import crypto from 'node:crypto'

const SECRET_FILE_KEY = 'bpstudio.local.secret'
const SECRET = process.env.BP_SECRET || crypto.createHash('sha256').update(SECRET_FILE_KEY + '|' + process.cwd()).digest('hex')
const TOKEN_TTL = 1000 * 60 * 60 * 24 * 30 // 30 天

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex')
  return `scrypt$${salt}$${hash}`
}

export function verifyPassword(password, stored) {
  if (!stored) return false
  const [algo, salt, hash] = String(stored).split('$')
  if (algo !== 'scrypt' || !salt || !hash) return false
  const calc = crypto.scryptSync(String(password), salt, 64)
  const target = Buffer.from(hash, 'hex')
  if (target.length !== calc.length) return false
  return crypto.timingSafeEqual(calc, target)
}

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')

export function signToken(payload) {
  const body = { ...payload, iat: Date.now(), exp: Date.now() + TOKEN_TTL }
  const data = b64(body)
  const sig = crypto.createHmac('sha256', SECRET).update(data).digest('base64url')
  return `${data}.${sig}`
}

export function verifyToken(token) {
  if (!token) return null
  const [data, sig] = String(token).split('.')
  if (!data || !sig) return null
  const expect = crypto.createHmac('sha256', SECRET).update(data).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expect)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  let body
  try { body = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) } catch { return null }
  if (!body.exp || body.exp < Date.now()) return null
  return body
}

export function randomCode(len = 10) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  const bytes = crypto.randomBytes(len)
  let out = ''
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length]
  return out
}
