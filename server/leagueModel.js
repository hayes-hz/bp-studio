/**
 * 联赛数据模型：赛事 → 阶段 → 战队 → 赛程
 */
import { randomCode } from './auth.js'
import { ROLE_ORDER } from './roomModel.js'

export const STAGE_TYPES = {
  group: { label: '循环赛', short: '常规赛' },
  knockout: { label: '淘汰赛', short: '季后赛' },
  final: { label: '决赛', short: '总决赛' }
}

export function emptyTeam(name = '', shortName = '') {
  return {
    id: 'tm_' + randomCode(10),
    name,
    shortName: shortName || name.slice(0, 2),
    logo: '',
    coach: '',
    players: ROLE_ORDER.map((role) => ({
      role,
      name: '',
      realName: '',
      desc: '',
      spell: role === '打野' ? 80104 : 80115,
      fmvpSkins: []
    }))
  }
}

export function emptyMatch(stageId, round = 1, index = 0) {
  return {
    id: 'mt_' + randomCode(10),
    stageId,
    round,
    index,
    leftId: '',
    rightId: '',
    boFormat: 3,
    scheduledAt: null,
    roomId: '',
    scoreLeft: 0,
    scoreRight: 0,
    status: 'pending',
    note: ''
  }
}

export function createLeague(payload = {}, ownerId = null) {
  return {
    id: 'lg_' + randomCode(12),
    ownerId,
    name: payload.name || 'XX市大学生电竞联赛',
    shortName: payload.shortName || 'XX市电竞联赛',
    season: payload.season || String(new Date().getFullYear()),
    city: payload.city || 'XX市',
    organizer: payload.organizer || '',
    logo: '',
    primary: '#c8a961',
    accent: '#e8d19a',
    stages: [
      { id: 'st_group', name: '常规赛', type: 'group', boFormat: 3 },
      { id: 'st_playoff', name: '季后赛', type: 'knockout', boFormat: 5 },
      { id: 'st_final', name: '总决赛', type: 'final', boFormat: 7 }
    ],
    teams: [],
    matches: [],
    createdAt: Date.now(),
    updatedAt: Date.now()
  }
}

/** 一键生成示例联赛：8 支战队 + 单循环赛程 */
const DEMO_TEAMS = [
  { name: '翔安战队', short: '翔安', players: ['教主', '谷野', '霜华', '伟宸', '柳阳'] },
  { name: '海沧战队', short: '海沧', players: ['白怜', '雪愿', '康康', '白小纯', '徐胜奇'] },
  { name: '思明战队', short: '思明', players: ['夜航', '青锋', '南舟', '木木', '小满'] },
  { name: '湖里战队', short: '湖里', players: ['孤城', '千山', '阿澈', '望舒', '冬至'] },
  { name: '集美战队', short: '集美', players: ['长风', '不器', '子墨', '清明', '谷雨'] },
  { name: '同安战队', short: '同安', players: ['白露', '寒江', '拾光', '洛河', '南风'] },
  { name: '翔鹭战队', short: '翔鹭', players: ['惊蛰', '北冥', '云归', '秋分', '长离'] },
  { name: '白鹭战队', short: '白鹭', players: ['星河', '折扇', '空山', '半夏', '沉舟'] }
]

export function buildDemoLeague(ownerId = null) {
  const league = createLeague({
    name: 'XX市大学生电竞联赛',
    shortName: 'XX市电竞联赛',
    season: String(new Date().getFullYear()),
    city: 'XX市',
    organizer: 'XX市大学生电子竞技协会'
  }, ownerId)

  league.teams = DEMO_TEAMS.map((t) => {
    const team = emptyTeam(t.name, t.short)
    team.players = team.players.map((p, i) => ({ ...p, name: t.players[i] || '' }))
    return team
  })
  league.matches = generateRoundRobin(league, 'st_group', 3)
  return league
}

/**
 * 单循环赛程（圆桌轮转法）
 */
export function generateRoundRobin(league, stageId, boFormat = 3) {
  const ids = league.teams.map(t => t.id)
  if (ids.length < 2) return []
  const list = ids.slice()
  if (list.length % 2 === 1) list.push('') // 轮空
  const n = list.length
  const rounds = n - 1
  const half = n / 2
  const out = []
  let index = 0

  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < half; i++) {
      const a = list[i]
      const b = list[n - 1 - i]
      if (!a || !b) continue
      const match = emptyMatch(stageId, r + 1, index++)
      // 交替主客，避免同一队总在同一侧
      match.leftId = r % 2 === 0 ? a : b
      match.rightId = r % 2 === 0 ? b : a
      match.boFormat = boFormat
      out.push(match)
    }
    // 固定第一个，其余顺时针轮转
    list.splice(1, 0, list.pop())
  }
  return out
}

/** 生成淘汰赛对阵（按现有队伍顺序） */
export function generateBracket(league, stageId, boFormat = 5) {
  const ids = league.teams.map(t => t.id)
  const out = []
  let round = 1
  let pool = ids.slice()
  let index = 0
  while (pool.length >= 2) {
    for (let i = 0; i + 1 < pool.length; i += 2) {
      const m = emptyMatch(stageId, round, index++)
      m.leftId = pool[i]
      m.rightId = pool[i + 1]
      m.boFormat = boFormat
      out.push(m)
    }
    pool = pool.filter((_, i) => i % 2 === 0)
    round += 1
    if (pool.length === 1) break
  }
  return out
}

/** 联赛积分榜 */
export function standings(league) {
  const rows = new Map()
  for (const t of league.teams) {
    rows.set(t.id, {
      teamId: t.id,
      name: t.name,
      shortName: t.shortName,
      logo: t.logo,
      played: 0, win: 0, loss: 0, gw: 0, gl: 0, diff: 0, points: 0
    })
  }
  for (const m of league.matches) {
    if (m.status !== 'done' || !m.leftId || !m.rightId) continue
    const l = rows.get(m.leftId)
    const r = rows.get(m.rightId)
    if (!l || !r) continue
    l.played += 1
    r.played += 1
    l.gw += m.scoreLeft
    l.gl += m.scoreRight
    r.gw += m.scoreRight
    r.gl += m.scoreLeft
    if (m.scoreLeft > m.scoreRight) {
      l.win += 1
      l.points += 1
      r.loss += 1
    } else if (m.scoreRight > m.scoreLeft) {
      r.win += 1
      r.points += 1
      l.loss += 1
    }
  }
  const list = [...rows.values()]
  for (const row of list) row.diff = row.gw - row.gl
  list.sort((a, b) => b.points - a.points || b.diff - a.diff || b.win - a.win || a.name.localeCompare(b.name))
  list.forEach((row, i) => { row.rank = i + 1 })
  return list
}

/** 对外视图 */
export function publicLeague(league, { teams = true, matches = true } = {}) {
  if (!league) return null
  return {
    id: league.id,
    name: league.name,
    shortName: league.shortName,
    season: league.season,
    city: league.city,
    organizer: league.organizer,
    logo: league.logo,
    primary: league.primary,
    accent: league.accent,
    stages: league.stages,
    teams: teams ? league.teams : [],
    matches: matches ? league.matches : [],
    standings: standings(league),
    createdAt: league.createdAt,
    updatedAt: league.updatedAt
  }
}
