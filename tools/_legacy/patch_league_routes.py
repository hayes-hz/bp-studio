# -*- coding: utf-8 -*-
"""把联赛路由注入 server/index.js"""
import io
import re

p = "server/index.js"
s = open(p, encoding="utf-8").read()

# 1) import
s = s.replace(
    "import { attachWebSocket } from './ws.js'",
    "import { attachWebSocket } from './ws.js'\n"
    "import {\n"
    "  createLeague, buildDemoLeague, publicLeague, emptyTeam, emptyMatch,\n"
    "  generateRoundRobin, generateBracket\n"
    "} from './leagueModel.js'"
)

# 2) db 初始化
s = s.replace(
    "const db = load()",
    "const db = load()\nif (!db.leagues) db.leagues = []"
)

# 3) 联赛路由，插在公开端之前
league_routes = r'''
/* ---- 联赛 ---- */

function ownedLeague(ctx) {
  const league = db.leagues.find(l => l.id === ctx.params.id)
  if (!league) throw new HttpError(404, 'not-found', '联赛不存在')
  if (league.ownerId !== ctx.user?.id) throw new HttpError(403, 'forbidden', '无权操作该联赛')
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

'''

s = s.replace("/* ---- 公开端（凭 code） ---- */", league_routes + "/* ---- 公开端（凭 code） ---- */")

# 4) 比分回写
s = s.replace(
    "function resetSeries(room) {",
    '''/** 房间比分回写到联赛场次 */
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

function resetSeries(room) {'''
)

# POST /state 与 PATCH /rooms/:id 之后同步
s = s.replace(
    """  applyRoomPatch(room, ctx.body || {})
  flush()
  pushRoom(room)
  return { ok: true, updatedAt: room.updatedAt }""",
    """  applyRoomPatch(room, ctx.body || {})
  syncMatchScore(room)
  flush()
  pushRoom(room)
  return { ok: true, updatedAt: room.updatedAt }"""
)

# 5) ROLE_ORDER 需要导入（roomModel 已导出）
s = s.replace(
    "  ROLE_ORDER\n} from './roomModel.js'",
    "  ROLE_ORDER\n} from './roomModel.js'"
)

open(p, "w", encoding="utf-8").write(s)
print("league routes:", s.count("route('POST', '/api/leagues"), "syncMatchScore:", s.count("syncMatchScore"))
