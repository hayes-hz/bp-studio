/**
 * BP Studio 后端（零依赖：仅 Node 内置模块）
 * HTTP REST + WebSocket 房间广播 + 静态托管
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { load, flush, dbFile } from './store.js'
import { hashPassword, verifyPassword, signToken, verifyToken, randomCode } from './auth.js'
import {
  PLAN_LIST,
  createRoom,
  createDemoRoom,
  publicRoom,
  DEFAULT_CONFIG,
  DEFAULT_DISPLAY,
  DEFAULT_THEME,
  ROLE_ORDER
} from './roomModel.js'
import { attachWebSocket } from './ws.js'
import { seedAdmins, INITIAL_PASSWORD_FILE } from './adminSeed.js'
import {
  createLeague, buildDemoLeague, publicLeague, emptyTeam, emptyMatch,
  generateRoundRobin, generateBracket
} from './leagueModel.js'
import {
  TIERS, TRIAL_DAYS, licenseState, issueKey, parseKey, normalizeKey, usingDefaultSecret
} from './license.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const PUBLIC_DIR = path.join(ROOT, 'public')
const PORT = Number(process.env.PORT || 9381)

/**
 * 内容安全策略
 * 前端使用 Vue 浏览器版（运行时编译模板），因此 script-src 需要 'unsafe-eval'；
 * 仍能挡住外域脚本注入。若素材走自有 CDN，需在此追加域名，或用 BP_CSP 覆盖，
 * 设 BP_CSP=off 可完全关闭。
 */
const CSP = process.env.BP_CSP === 'off' ? '' : (process.env.BP_CSP || [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'"
].join('; '))

const db = load()
if (!db.leagues) db.leagues = []
if (!db.licenseKeys) db.licenseKeys = []

// 管理员账号：只补缺失，不覆盖已有密码
const seededAdmins = seedAdmins(db)
if (seededAdmins.length) {
  flush()
  console.log('[bp-studio] 已创建管理员账号（随机初始密码）：')
  for (const a of seededAdmins) console.log(`  ${a.username} / ${a.password}   (${a.title})`)
  console.log(`[bp-studio] 初始密码已写入：${INITIAL_PASSWORD_FILE}`)
  console.log('[bp-studio] 首次登录后请立即修改密码，并删除该文件。')
}

/* ============================ 工具 ============================ */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8'
}

function sendJSON(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  })
  res.end(body)
}

function readBody(req, limit = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > limit) { reject(new Error('请求体过大')); req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve(null)
      const raw = Buffer.concat(chunks).toString('utf8')
      try { resolve(JSON.parse(raw)) } catch { resolve(null) }
    })
    req.on('error', reject)
  })
}

function currentUser(ctx) {
  const header = String(ctx.req.headers.authorization || '')
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : ''
  const token = bearer || String(ctx.query.get('token') || '')
  const payload = verifyToken(token)
  if (!payload) return null
  return db.users.find(u => u.id === payload.uid) || null
}

class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code)
    this.status = status
    this.code = code
  }
}

function publicUser(user) {
  if (!user) return null
  const lic = licenseState(user)
  return {
    id: user.id,
    username: user.username,
    teamName: user.teamName,
    title: user.title || '',
    role: user.role === 'admin' ? 'admin' : 'user',
    tier: lic.tier,
    disabled: !!user.disabled,
    mustChange: !!user.mustChange,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt || null,
    loginCount: user.loginCount || 0,
    expiresAt: lic.expiresAt,
    license: lic
  }
}

const isAdmin = (user) => !!user && user.role === 'admin'

function requireAdmin(ctx) {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  if (!isAdmin(ctx.user)) throw new HttpError(403, 'admin-only', '该操作仅限管理员')
  return ctx.user
}

/** 房间上限由授权状态决定（管理员不限） */
const roomLimit = (user) => licenseState(user).rooms

/* ============================ 广播 ============================ */

/** @type {Map<string, Set<import('./ws.js').WSConnection>>} */
const subs = new Map()

function broadcast(code, payload) {
  const set = subs.get(code)
  if (!set) return
  const data = JSON.stringify(payload)
  for (const conn of set) conn.send(data)
}

function pushRoom(room) {
  broadcast(room.code, { type: 'state', room: publicRoom(room), ts: Date.now() })
}

/* ============================ 路由 ============================ */

const routes = []
function route(method, pattern, handler) {
  const keys = []
  const regex = new RegExp('^' + pattern.replace(/:([A-Za-z0-9_]+)/g, (_, k) => {
    keys.push(k)
    return '([^/]+)'
  }) + '$')
  routes.push({ method, regex, keys, handler })
}

/* ---- 账号 ---- */

route('POST', '/api/auth/register', async (ctx) => {
  const { username, password, teamName } = ctx.body || {}
  const name = String(username || '').trim()
  if (name.length < 2) throw new HttpError(400, 'bad-username', '用户名至少 2 个字符')
  if (String(password || '').length < 4) throw new HttpError(400, 'bad-password', '密码至少 4 位')
  if (db.users.some(u => u.username.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, 'user-exists', '该用户名已被注册')
  }
  const user = {
    id: 'u_' + randomCode(10),
    username: name,
    teamName: String(teamName || '').trim() || name,
    password: hashPassword(password),
    role: 'user',
    createdAt: Date.now(),
    lastLoginAt: Date.now(),
    loginCount: 1,
    trialEndsAt: Date.now() + TRIAL_DAYS * 86400000,
    license: null
  }
  db.users.push(user)
  db.rooms.push(createDemoRoom(user.id))
  flush()
  return { token: signToken({ uid: user.id }), user: publicUser(user) }
})

route('POST', '/api/auth/login', async (ctx) => {
  const { username, password, teamName } = ctx.body || {}
  const name = String(username || '').trim()
  const user = db.users.find(u => u.username.toLowerCase() === name.toLowerCase())
  if (!user || !verifyPassword(password, user.password)) {
    throw new HttpError(401, 'bad-credentials', '用户名或密码不正确')
  }
  if (user.disabled) throw new HttpError(403, 'disabled', '账号已停用')
  user.lastLoginAt = Date.now()
  user.loginCount = (user.loginCount || 0) + 1
  if (teamName && String(teamName).trim()) user.teamName = String(teamName).trim()
  flush()
  return { token: signToken({ uid: user.id }), user: publicUser(user) }
})

route('GET', '/api/auth/me', async (ctx) => {
  const user = ctx.user
  if (!user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  return { user: publicUser(user), rooms: db.rooms.filter(r => r.ownerId === user.id).map(publicRoom) }
})

route('GET', '/api/plans', async () => PLAN_LIST)

/* ---- 授权 ---- */

const PLAN_CARDS = Object.entries(TIERS).map(([code, m]) => ({
  code,
  tier: code,
  label: m.label,
  seats: m.seats,
  rooms: m.rooms
}))

route('GET', '/api/license', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  return {
    license: licenseState(ctx.user),
    trialDays: TRIAL_DAYS,
    tiers: PLAN_CARDS
  }
})

route('POST', '/api/license/activate', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const key = normalizeKey((ctx.body || {}).key)
  const parsed = parseKey(key)
  if (!parsed.ok) throw new HttpError(400, 'bad-license', parsed.error)
  if (parsed.expired) throw new HttpError(400, 'license-expired', '该授权码已过期，请更换新码')

  db.licenseKeys = db.licenseKeys || []
  const bound = db.licenseKeys.find(k => k.key === key)
  if (bound && bound.userId !== ctx.user.id) {
    throw new HttpError(409, 'license-used', '该授权码已绑定其他账号，无法重复使用')
  }
  if (bound) throw new HttpError(409, 'license-activated', '该授权码已激活过，有效期已计入本账号')

  const now = Date.now()
  const cur = ctx.user.license
  const span = Math.max(0, parsed.expiresAt - now)
  // 续期起点：已有授权从其到期时间接续；仅剩试用期的，从试用结束日接续，不吞掉剩余试用
  const trialEnd = Number(ctx.user.trialEndsAt) || 0
  const start = cur && cur.expiresAt > now ? cur.expiresAt : Math.max(now, trialEnd)
  const expiresAt = start + span

  ctx.user.license = {
    key,
    tier: parsed.tier,
    seats: parsed.seats,
    serial: parsed.serial,
    activatedAt: now,
    expiresAt
  }
  ctx.user.tier = parsed.tier
  ctx.user.expiresAt = expiresAt

  db.licenseKeys.push({
    key,
    userId: ctx.user.id,
    tier: parsed.tier,
    seats: parsed.seats,
    serial: parsed.serial,
    activatedAt: now,
    expiresAt
  })
  flush()
  return {
    license: licenseState(ctx.user),
    user: publicUser(ctx.user),
    addedDays: Math.round(span / 86400000)
  }
})

route('GET', '/api/admin/licenses', async (ctx) => {
  requireAdmin(ctx)
  const now = Date.now()
  const rows = db.users.map(u => ({
    id: u.id,
    username: u.username,
    teamName: u.teamName,
    role: u.role === 'admin' ? 'admin' : 'user',
    createdAt: u.createdAt,
    license: licenseState(u, now)
  }))
  const paid = rows.filter(r => r.license.source === 'license')
  const trial = rows.filter(r => r.license.source === 'trial')
  const free = rows.filter(r => r.license.source === 'free')
  return {
    users: rows,
    summary: {
      total: rows.length,
      paid: paid.length,
      trial: trial.length,
      free: free.length,
      expiring: rows.filter(r => r.license.daysLeft !== null && r.license.daysLeft <= 7 && r.license.source !== 'admin').length
    },
    keys: (db.licenseKeys || []).slice(-200).reverse()
  }
})

route('POST', '/api/admin/licenses/:id', async (ctx) => {
  requireAdmin(ctx)
  const user = db.users.find(u => u.id === ctx.params.id)
  if (!user) throw new HttpError(404, 'not-found', '账号不存在')
  const body = ctx.body || {}

  if (body.action === 'revoke') {
    user.license = null
    user.trialEndsAt = 0
    user.tier = 'free'
    user.expiresAt = null
    db.licenseKeys = (db.licenseKeys || []).filter(k => k.userId !== user.id)
    flush()
    return { user: publicUser(user), license: licenseState(user) }
  }

  if (body.action === 'grant') {
    const tier = TIERS[body.tier] ? body.tier : 'pro'
    const days = Math.max(1, Math.min(3650, Number(body.days) || 30))
    const issued = issueKey({ tier, days, seats: Number(body.seats) || undefined })
    const now = Date.now()
    const cur = user.license
    const span = Math.max(0, issued.expiresAt - now)
    const trialEnd = Number(user.trialEndsAt) || 0
    const start = cur && cur.expiresAt > now ? cur.expiresAt : Math.max(now, trialEnd)
    const expiresAt = start + span

    user.license = {
      key: issued.key,
      tier,
      seats: issued.seats,
      serial: issued.serial,
      activatedAt: now,
      expiresAt,
      grantedBy: ctx.user.id
    }
    user.tier = tier
    user.expiresAt = expiresAt
    db.licenseKeys = db.licenseKeys || []
    db.licenseKeys.push({
      key: issued.key,
      userId: user.id,
      tier,
      seats: issued.seats,
      serial: issued.serial,
      activatedAt: now,
      expiresAt,
      grantedBy: ctx.user.id
    })
    flush()
    return { user: publicUser(user), license: licenseState(user), key: issued.key }
  }

  throw new HttpError(400, 'bad-action', '未知操作')
})

/* ---- 房间 ---- */

route('GET', '/api/rooms', async (ctx) => {
  const user = ctx.user
  if (!user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  return {
    rooms: db.rooms.filter(r => r.ownerId === user.id).map(r => ({
      ...publicRoom(r),
      online: (subs.get(r.code)?.size || 0) > 0
    })),
    limit: roomLimit(user)
  }
})

route('POST', '/api/rooms', async (ctx) => {
  const user = ctx.user
  if (!user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const list = db.rooms.filter(r => r.ownerId === user.id)
  if (list.length >= roomLimit(user)) {
    const lic = licenseState(user)
    throw new HttpError(409, 'room-limit',
      `房间数已达当前授权上限（${roomLimit(user)} 个，${lic.tierLabel}），请在「我的授权」激活更高版本后再试。`)
  }
  const room = createRoom(ctx.body || {}, user.id)
  db.rooms.push(room)
  flush()
  return { room: publicRoom(room) }
})

function ownedRoom(ctx) {
  const room = db.rooms.find(r => r.id === ctx.params.id)
  if (!room) throw new HttpError(404, 'not-found', '房间不存在')
  if (room.ownerId !== ctx.user?.id && !isAdmin(ctx.user)) {
    throw new HttpError(403, 'forbidden', '无权操作该房间')
  }
  return room
}

route('PATCH', '/api/rooms/:id', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const room = ownedRoom(ctx)
  applyRoomPatch(room, ctx.body || {})
  flush()
  pushRoom(room)
  return { room: publicRoom(room) }
})

route('DELETE', '/api/rooms/:id', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const room = ownedRoom(ctx)
  if (room.isDemo) throw new HttpError(400, 'demo-locked', '体验房间不能删除')
  db.rooms = db.rooms.filter(r => r.id !== room.id)
  flush()
  return { ok: true }
})

route('POST', '/api/rooms/:id/reset-series', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const room = ownedRoom(ctx)
  resetSeries(room)
  flush()
  pushRoom(room)
  return { room: publicRoom(room) }
})


/* ---- 联赛 ---- */

function ownedLeague(ctx) {
  const league = db.leagues.find(l => l.id === ctx.params.id)
  if (!league) throw new HttpError(404, 'not-found', '联赛不存在')
  if (league.ownerId !== ctx.user?.id && !isAdmin(ctx.user)) {
    throw new HttpError(403, 'forbidden', '无权操作该联赛')
  }
  return league
}

route('GET', '/api/leagues', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const list = db.leagues.filter(l => l.ownerId === ctx.user.id)
  return {
    leagues: list.map(l => {
      const view = publicLeague(l, { teams: false, matches: false })
      view.teamCount = l.teams.length
      view.matchCount = l.matches.length
      view.doneCount = l.matches.filter(m => m.status === 'done').length
      return view
    })
  }
})

route('POST', '/api/leagues', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const body = ctx.body || {}
  const league = body.demo ? buildDemoLeague(ctx.user.id) : createLeague(body, ctx.user.id)
  db.leagues.push(league)
  flush()
  return { league: publicLeague(league) }
})

route('GET', '/api/leagues/:id', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  return { league: publicLeague(ownedLeague(ctx)) }
})

route('PATCH', '/api/leagues/:id', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  const body = ctx.body || {}
  for (const k of ['name', 'shortName', 'season', 'city', 'organizer', 'logo', 'primary', 'accent']) {
    if (typeof body[k] === 'string') league[k] = body[k]
  }
  if (Array.isArray(body.stages)) {
    league.stages = body.stages.map(s => ({
      id: s.id || 'st_' + randomCode(8),
      name: String(s.name || '赛段'),
      type: s.type || 'group',
      boFormat: Number(s.boFormat) || 3
    }))
  }
  league.updatedAt = Date.now()
  flush()
  return { league: publicLeague(league) }
})

route('DELETE', '/api/leagues/:id', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  db.leagues = db.leagues.filter(l => l.id !== league.id)
  flush()
  return { ok: true }
})

/* ---- 战队 ---- */

function normalizeTeamPayload(body, base) {
  const team = base || emptyTeam()
  if (typeof body.name === 'string') team.name = body.name.trim()
  if (typeof body.shortName === 'string') team.shortName = body.shortName.trim()
  if (typeof body.logo === 'string') team.logo = body.logo
  if (typeof body.coach === 'string') team.coach = body.coach
  if (Array.isArray(body.players)) {
    team.players = ROLE_ORDER.map((role, i) => {
      const p = body.players[i] || {}
      const prev = (base?.players || [])[i] || {}
      return {
        role,
        name: String(p.name ?? prev.name ?? ''),
        realName: String(p.realName ?? prev.realName ?? ''),
        desc: String(p.desc ?? prev.desc ?? ''),
        spell: Number(p.spell ?? prev.spell) || (role === '打野' ? 80104 : 80115),
        fmvpSkins: Array.isArray(p.fmvpSkins) ? p.fmvpSkins : (prev.fmvpSkins || [])
      }
    })
  }
  return team
}

route('POST', '/api/leagues/:id/teams', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  if (league.teams.length >= 32) throw new HttpError(400, 'team-limit', '战队数量已达上限（32 支）')
  const team = normalizeTeamPayload(ctx.body || {})
  if (!team.name) throw new HttpError(400, 'bad-name', '请填写战队名称')
  league.teams.push(team)
  league.updatedAt = Date.now()
  flush()
  return { team, league: publicLeague(league) }
})

route('PATCH', '/api/leagues/:id/teams/:tid', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  const idx = league.teams.findIndex(t => t.id === ctx.params.tid)
  if (idx < 0) throw new HttpError(404, 'not-found', '战队不存在')
  league.teams[idx] = normalizeTeamPayload(ctx.body || {}, league.teams[idx])
  league.updatedAt = Date.now()
  flush()
  return { team: league.teams[idx], league: publicLeague(league) }
})

route('DELETE', '/api/leagues/:id/teams/:tid', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  league.teams = league.teams.filter(t => t.id !== ctx.params.tid)
  league.matches = league.matches.filter(m => m.leftId !== ctx.params.tid && m.rightId !== ctx.params.tid)
  league.updatedAt = Date.now()
  flush()
  return { league: publicLeague(league) }
})

/* ---- 赛程 ---- */

route('GET', '/api/leagues/:id/schedule', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  return { league: publicLeague(ownedLeague(ctx)) }
})

route('POST', '/api/leagues/:id/schedule', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  const body = ctx.body || {}
  const stageId = body.stageId || 'st_group'
  const stage = league.stages.find(s => s.id === stageId)
  if (!stage) throw new HttpError(400, 'bad-stage', '赛段不存在')
  const bo = Number(body.boFormat) || stage.boFormat || 3

  // 清掉该赛段旧场次（已建房间的保留提示）
  league.matches = league.matches.filter(m => m.stageId !== stageId || m.roomId)

  const generated = body.type === 'bracket'
    ? generateBracket(league, stageId, bo)
    : generateRoundRobin(league, stageId, bo)
  league.matches.push(...generated)
  league.matches.sort((a, b) => a.stageId.localeCompare(b.stageId) || a.round - b.round || a.index - b.index)
  league.updatedAt = Date.now()
  flush()
  return { league: publicLeague(league), created: generated.length }
})

route('POST', '/api/leagues/:id/matches', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  const body = ctx.body || {}
  const stageId = body.stageId || league.stages[0]?.id || 'st_group'
  const stage = league.stages.find(s => s.id === stageId)
  const m = emptyMatch(stageId, Number(body.round) || 1, league.matches.filter(x => x.stageId === stageId).length)
  m.leftId = body.leftId || ''
  m.rightId = body.rightId || ''
  m.boFormat = Number(body.boFormat) || stage?.boFormat || 3
  m.scheduledAt = body.scheduledAt ? Number(body.scheduledAt) : null
  m.note = String(body.note || '')
  league.matches.push(m)
  league.updatedAt = Date.now()
  flush()
  return { match: m, league: publicLeague(league) }
})

route('PATCH', '/api/leagues/:id/matches/:mid', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  const m = league.matches.find(x => x.id === ctx.params.mid)
  if (!m) throw new HttpError(404, 'not-found', '场次不存在')
  const body = ctx.body || {}
  if (body.leftId !== undefined) m.leftId = String(body.leftId)
  if (body.rightId !== undefined) m.rightId = String(body.rightId)
  if (body.stageId !== undefined) m.stageId = String(body.stageId)
  if (body.round !== undefined) m.round = Number(body.round) || 1
  if (body.boFormat !== undefined) m.boFormat = Number(body.boFormat) || 3
  if (body.scheduledAt !== undefined) m.scheduledAt = body.scheduledAt ? Number(body.scheduledAt) : null
  if (body.note !== undefined) m.note = String(body.note)
  if (body.scoreLeft !== undefined) m.scoreLeft = Math.max(0, Number(body.scoreLeft) || 0)
  if (body.scoreRight !== undefined) m.scoreRight = Math.max(0, Number(body.scoreRight) || 0)
  if (body.status !== undefined) m.status = String(body.status)
  league.updatedAt = Date.now()
  flush()
  return { match: m, league: publicLeague(league) }
})

route('DELETE', '/api/leagues/:id/matches/:mid', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  league.matches = league.matches.filter(x => x.id !== ctx.params.mid)
  league.updatedAt = Date.now()
  flush()
  return { league: publicLeague(league) }
})

/** 从赛程一键建房间 */
route('POST', '/api/leagues/:id/matches/:mid/room', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const league = ownedLeague(ctx)
  const match = league.matches.find(x => x.id === ctx.params.mid)
  if (!match) throw new HttpError(404, 'not-found', '场次不存在')

  if (match.roomId) {
    const exist = db.rooms.find(r => r.id === match.roomId)
    if (exist) return { room: publicRoom(exist), exists: true }
  }

  const left = league.teams.find(t => t.id === match.leftId)
  const right = league.teams.find(t => t.id === match.rightId)
  if (!left || !right) throw new HttpError(400, 'missing-team', '该场次尚未确定双方战队')

  const stage = league.stages.find(s => s.id === match.stageId)
  const roundTag = match.round ? 'R' + match.round : ''
  const room = createRoom({
    name: [league.shortName, stage?.name, roundTag, `${left.shortName} vs ${right.shortName}`].filter(Boolean).join(' '),
    config: { boFormat: match.boFormat || 3 },
    left: { name: left.name, logo: left.logo, players: left.players },
    right: { name: right.name, logo: right.logo, players: right.players }
  }, ctx.user.id)

  room.event = {
    leagueId: league.id,
    leagueName: league.name,
    leagueShort: league.shortName,
    season: league.season,
    city: league.city,
    stageId: match.stageId,
    stageName: stage?.name || '',
    stageType: stage?.type || 'group',
    round: match.round,
    matchId: match.id,
    matchNo: match.index + 1,
    logo: league.logo,
    primary: league.primary
  }
  db.rooms.push(room)
  match.roomId = room.id
  if (match.status === 'pending') match.status = 'live'
  league.updatedAt = Date.now()
  flush()
  return { room: publicRoom(room), league: publicLeague(league) }
})

/* ---- 管理员后台 ---- */

function userStats(u) {
  return {
    ...publicUser(u),
    roomCount: db.rooms.filter(r => r.ownerId === u.id).length,
    leagueCount: db.leagues.filter(l => l.ownerId === u.id).length
  }
}

route('GET', '/api/admin/stats', async (ctx) => {
  requireAdmin(ctx)
  const online = db.rooms.filter(r => (subs.get(r.code)?.size || 0) > 0).length
  const matches = db.leagues.reduce((n, l) => n + (l.matches?.length || 0), 0)
  const done = db.leagues.reduce((n, l) => n + (l.matches || []).filter(m => m.status === 'done').length, 0)
  return {
    users: db.users.length,
    admins: db.users.filter(u => u.role === 'admin').length,
    disabled: db.users.filter(u => u.disabled).length,
    rooms: db.rooms.length,
    online,
    leagues: db.leagues.length,
    matches,
    doneMatches: done
  }
})

route('GET', '/api/admin/users', async (ctx) => {
  requireAdmin(ctx)
  const kw = String(ctx.query.get('q') || '').trim().toLowerCase()
  let list = db.users.map(userStats)
  if (kw) {
    list = list.filter(u =>
      u.username.toLowerCase().includes(kw) || String(u.teamName || '').toLowerCase().includes(kw)
    )
  }
  list.sort((a, b) => {
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1
    return (b.createdAt || 0) - (a.createdAt || 0)
  })
  return { users: list }
})

route('POST', '/api/admin/users', async (ctx) => {
  requireAdmin(ctx)
  const { username, password, teamName, title, role } = ctx.body || {}
  const name = String(username || '').trim()
  if (name.length < 2) throw new HttpError(400, 'bad-username', '用户名至少 2 个字符')
  if (String(password || '').length < 4) throw new HttpError(400, 'bad-password', '密码至少 4 位')
  if (db.users.some(u => String(u.username).toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, 'user-exists', '该用户名已存在')
  }
  const user = {
    id: 'u_' + randomCode(10),
    username: name,
    teamName: String(teamName || '').trim() || name,
    title: String(title || '').trim(),
    role: role === 'admin' ? 'admin' : 'user',
    password: hashPassword(password),
    createdAt: Date.now(),
    lastLoginAt: null,
    loginCount: 0,
    trialEndsAt: Date.now() + TRIAL_DAYS * 86400000,
    license: null
  }
  db.users.push(user)
  flush()
  return { user: userStats(user) }
})

route('PATCH', '/api/admin/users/:id', async (ctx) => {
  const me = requireAdmin(ctx)
  const user = db.users.find(u => u.id === ctx.params.id)
  if (!user) throw new HttpError(404, 'not-found', '账号不存在')
  const body = ctx.body || {}

  if (typeof body.role === 'string') {
    if (user.id === me.id && body.role !== 'admin') {
      throw new HttpError(400, 'self-demote', '不能取消自己的管理员身份')
    }
    user.role = body.role === 'admin' ? 'admin' : 'user'
  }
  if (typeof body.disabled === 'boolean') {
    if (user.id === me.id && body.disabled) throw new HttpError(400, 'self-disable', '不能停用自己的账号')
    user.disabled = body.disabled
  }
  if (typeof body.teamName === 'string' && body.teamName.trim()) user.teamName = body.teamName.trim()
  if (typeof body.title === 'string') user.title = body.title.trim()

  if (typeof body.password === 'string' && body.password) {
    if (body.password.length < 4) throw new HttpError(400, 'bad-password', '密码至少 4 位')
    user.password = hashPassword(body.password)
    user.mustChange = false
  }
  flush()
  return { user: userStats(user) }
})

route('DELETE', '/api/admin/users/:id', async (ctx) => {
  const me = requireAdmin(ctx)
  const user = db.users.find(u => u.id === ctx.params.id)
  if (!user) throw new HttpError(404, 'not-found', '账号不存在')
  if (user.id === me.id) throw new HttpError(400, 'self-delete', '不能删除自己的账号')
  db.users = db.users.filter(u => u.id !== user.id)
  // 连带清理该账号的房间与联赛，避免留下无主数据
  db.rooms = db.rooms.filter(r => r.ownerId !== user.id)
  db.leagues = db.leagues.filter(l => l.ownerId !== user.id)
  flush()
  return { ok: true }
})

route('GET', '/api/admin/rooms', async (ctx) => {
  requireAdmin(ctx)
  const owners = new Map(db.users.map(u => [u.id, u]))
  return {
    rooms: db.rooms.map(r => ({
      id: r.id,
      code: r.code,
      name: r.name,
      isDemo: !!r.isDemo,
      ownerId: r.ownerId,
      ownerName: owners.get(r.ownerId)?.username || '（已注销）',
      bo: r.config?.boFormat,
      scene: r.live?.scene,
      gameIndex: r.live?.gameIndex || 0,
      score: r.score,
      event: r.event || null,
      online: (subs.get(r.code)?.size || 0) > 0,
      updatedAt: r.updatedAt
    }))
  }
})

route('GET', '/api/admin/leagues', async (ctx) => {
  requireAdmin(ctx)
  const owners = new Map(db.users.map(u => [u.id, u]))
  return {
    leagues: db.leagues.map(l => ({
      id: l.id,
      name: l.name,
      shortName: l.shortName,
      season: l.season,
      city: l.city,
      ownerId: l.ownerId,
      ownerName: owners.get(l.ownerId)?.username || '（已注销）',
      teams: l.teams?.length || 0,
      matches: l.matches?.length || 0,
      done: (l.matches || []).filter(m => m.status === 'done').length
    }))
  }
})

/* ---- 公开端（凭 code） ---- */

route('GET', '/api/rooms/code/:code/console', async (ctx) => {
  const room = db.rooms.find(r => r.code === ctx.params.code)
  if (!room) throw new HttpError(404, 'not-found', '直播地址已失效')
  return { room: publicRoom(room) }
})

route('POST', '/api/rooms/code/:code/state', async (ctx) => {
  if (!ctx.user) throw new HttpError(401, 'unauthorized', '登录状态已失效')
  const room = db.rooms.find(r => r.code === ctx.params.code)
  if (!room) throw new HttpError(404, 'not-found', '房间不存在')
  if (room.ownerId !== ctx.user.id && !isAdmin(ctx.user)) {
    throw new HttpError(403, 'forbidden', '无权操作该房间')
  }
  applyRoomPatch(room, ctx.body || {})
  syncMatchScore(room)
  flush()
  pushRoom(room)
  return { ok: true, updatedAt: room.updatedAt }
})

/* ---- 合并逻辑 ---- */

function applyRoomPatch(room, body) {
  if (typeof body.name === 'string' && !room.isDemo) room.name = body.name.trim() || room.name

  if (body.config) {
    const next = { ...DEFAULT_CONFIG, ...room.config, ...body.config }
    const resetNeeded = next.boFormat !== room.config.boFormat || next.banCount !== room.config.banCount
    room.config = next
    if (resetNeeded) resetSeries(room)
  }
  if (body.display) room.display = { ...DEFAULT_DISPLAY, ...room.display, ...body.display }
  if (body.theme) room.theme = { ...DEFAULT_THEME, ...room.theme, ...body.theme }
  if (body.left) room.left = normalizeTeam({ ...room.left, ...body.left })
  if (body.right) room.right = normalizeTeam({ ...room.right, ...body.right })
  if (body.score) room.score = { left: Number(body.score.left) || 0, right: Number(body.score.right) || 0 }
  if (Array.isArray(body.games)) room.games = body.games
  if (body.live) room.live = { ...room.live, ...body.live, updatedAt: Date.now() }
  if (body.music) room.music = { ...room.music, ...body.music }
  room.updatedAt = Date.now()
}

function normalizeTeam(team) {
  const players = Array.isArray(team.players) ? team.players : []
  team.players = players.slice(0, 5).map((p, i) => ({
    role: p.role || ROLE_ORDER[i],
    name: String(p.name || ''),
    realName: String(p.realName || ''),
    desc: String(p.desc || ''),
    spell: Number(p.spell) || 80115,
    fmvpSkins: Array.isArray(p.fmvpSkins) ? p.fmvpSkins.slice(0, 6) : []
  }))
  team.name = String(team.name || '')
  team.logo = String(team.logo || '')
  return team
}

/** 房间比分回写到联赛场次 */
function syncMatchScore(room) {
  if (!room?.event?.matchId) return
  const league = db.leagues.find(l => l.id === room.event.leagueId)
  const match = league?.matches.find(m => m.id === room.event.matchId)
  if (!match) return
  match.scoreLeft = Number(room.score?.left) || 0
  match.scoreRight = Number(room.score?.right) || 0
  const need = Math.ceil((match.boFormat || 3) / 2)
  if (match.scoreLeft >= need || match.scoreRight >= need) match.status = 'done'
  else if (match.scoreLeft + match.scoreRight > 0) match.status = 'live'
  league.updatedAt = Date.now()
}

function resetSeries(room) {
  room.score = { left: 0, right: 0 }
  room.games = [{
    no: 1, blueSide: 'left',
    bans: { left: [], right: [] },
    picks: { left: [], right: [] },
    spells: { left: [], right: [] },
    winner: null, startedAt: null, finishedAt: null
  }]
  room.live = {
    ...room.live,
    gameIndex: 0, phase: 'idle', stepIndex: 0,
    cursor: null, poster: null, result: null, swap: null,
    peak: { active: false, stage: 0 },
    updatedAt: Date.now()
  }
}

/* ============================ 静态资源 ============================ */

function serveStatic(ctx) {
  let pathname
  try { pathname = decodeURIComponent(ctx.url.pathname) } catch { return false }
  if (pathname === '/') pathname = '/index.html'
  const filePath = path.join(PUBLIC_DIR, pathname)
  const resolved = path.resolve(filePath)
  if (!resolved.startsWith(path.resolve(PUBLIC_DIR))) return false
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return false

  const ext = path.extname(resolved).toLowerCase()
  const data = fs.readFileSync(resolved)
  const isHtml = ext === '.html'
  ctx.res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'no-cache'
  })
  ctx.res.end(data)
  return true
}

/* ============================ 服务器 ============================ */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const ctx = {
    req, res, url,
    method: req.method,
    pathname: url.pathname,
    query: url.searchParams,
    params: {},
    body: null,
    user: null,
    headers: req.headers
  }

  // 本地调试允许跨域
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*')
  res.setHeader('Access-Control-Allow-Credentials', 'true')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')

  // 安全响应头
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  res.setHeader('Referrer-Policy', 'same-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  if (CSP) res.setHeader('Content-Security-Policy', CSP)

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }

  if (url.pathname === '/api/health') return sendJSON(res, 200, { ok: true, ts: Date.now() })

  if (url.pathname.startsWith('/api/')) {
    try {
      const match = routes.find(r => r.method === req.method && r.regex.test(url.pathname))
      if (!match) return sendJSON(res, 404, { error: 'no-route', message: '接口不存在' })
      const m = url.pathname.match(match.regex)
      match.keys.forEach((k, i) => { ctx.params[k] = m[i + 1] })
      if (req.method !== 'GET' && req.method !== 'DELETE') {
        ctx.body = await readBody(req)
      }
      ctx.user = currentUser(ctx)
      const data = await match.handler(ctx)
      return sendJSON(res, 200, data)
    } catch (err) {
      if (err instanceof HttpError) {
        return sendJSON(res, err.status, { error: err.code, message: err.message })
      }
      console.error('[api]', err)
      return sendJSON(res, 500, { error: 'server-error', message: err.message || '服务器错误' })
    }
  }

  // 静态文件
  if (serveStatic(ctx)) return

  // SPA fallback（无扩展名路径回到 index.html）
  if (!path.extname(url.pathname)) {
    const indexFile = path.join(PUBLIC_DIR, 'index.html')
    if (fs.existsSync(indexFile)) {
      const data = fs.readFileSync(indexFile)
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
      return res.end(data)
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('404 Not Found')
})

/* ============================ WebSocket ============================ */

attachWebSocket(server, (conn, url) => {
  const m = url.pathname.match(/^\/ws\/room\/([A-Za-z0-9_-]+)$/)
  if (!m) return false
  const code = m[1]
  const room = db.rooms.find(r => r.code === code)
  if (!room) return false

  if (!subs.has(code)) subs.set(code, new Set())
  subs.get(code).add(conn)
  conn.isAlive = true

  conn.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw)
      if (msg.type === 'ping') conn.send({ type: 'pong', ts: Date.now() })
    } catch { /* ignore */ }
  })
  conn.on('close', () => {
    const set = subs.get(code)
    if (!set) return
    set.delete(conn)
    if (set.size === 0) subs.delete(code)
  })

  conn.send({ type: 'state', room: publicRoom(room), ts: Date.now() })
  return true
})

setInterval(() => {
  for (const set of subs.values()) {
    for (const conn of set) {
      if (!conn.isAlive) { conn.close(1001); continue }
      conn.isAlive = false
      conn.ping()
    }
  }
}, 30000).unref()

server.listen(PORT, () => {
  console.log(`[bp-studio] 服务已启动: http://localhost:${PORT}`)
  console.log(`[bp-studio] 数据文件: ${dbFile}`)
  if (usingDefaultSecret()) {
    console.warn('[bp-studio] 警告：授权码使用内置默认密钥。')
    console.warn('           正式对外销售前必须设置 BP_LICENSE_SECRET，并与签发端保持一致。')
  }
})
