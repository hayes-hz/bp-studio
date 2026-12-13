/**
 * 房间数据模型与默认值
 */
import { randomCode } from './auth.js'

export const PLAN_LIST = [
  { code: 'FREE', tier: 'free', tierLabel: '免费版', days: 0, label: '免费版', priceCents: 0 },
  { code: 'PRO_WEEK', tier: 'pro', tierLabel: '专业版', days: 7, label: '专业版 · 1 周', priceCents: 3900 },
  { code: 'PRO_MONTH', tier: 'pro', tierLabel: '专业版', days: 30, label: '专业版 · 1 个月', priceCents: 10900 },
  { code: 'PRO_QUARTER', tier: 'pro', tierLabel: '专业版', days: 90, label: '专业版 · 3 个月', priceCents: 29900 },
  { code: 'PRO_HALF', tier: 'pro', tierLabel: '专业版', days: 180, label: '专业版 · 半年', priceCents: 48900 }
]

export const DEFAULT_CONFIG = {
  boFormat: 3,
  banCount: 3,
  stepSeconds: 30,
  globalBp: false,
  globalBpMode: 'role',
  peakDuel: false,
  ruleTitle: '',
  ruleLine1: '',
  ruleLine2: '',
  posterDuration: 3000,
  posterShowName: true,
  posterFloat: true
}

export const DEFAULT_DISPLAY = {
  showTeamPanel: true,
  posterMode: 'card',
  linkShowTeamPanel: false,
  greenScreen: false,
  showTicker: true,
  tickerTitle: ''
}

export const DEFAULT_THEME = {
  bgType: 'gradient',
  bgColor: '#faf6ec',
  gradient: {
    angle: 135,
    stops: [
      { pos: 0, color: '#fdfbf5' },
      { pos: 52, color: '#f7f1e3' },
      { pos: 100, color: '#efe7d5' }
    ]
  },
  bgImage: '',
  bgVideo: '',
  overlays: [],
  lineup: {
    cardBg: '#ffffff',
    cardBorder: '#c9a227',
    accent: '#b8860b',
    text: '#1d1913',
    dim: 'rgba(29,25,19,.55)'
  },
  bp: {
    frame: '#c9a227',
    panel: 'rgba(255,253,248,.94)',
    accent: '#b8860b'
  }
}

export const ROLE_ORDER = ['对抗路', '打野', '中路', '发育路', '游走']

function emptyPlayers(names = []) {
  return ROLE_ORDER.map((role, i) => ({
    role,
    name: names[i] || '',
    realName: '',
    desc: '',
    spell: role === '打野' ? 80104 : 80115,
    fmvpSkins: []
  }))
}

export function demoTeams() {
  return {
    left: {
      name: '翔安',
      logo: '',
      players: emptyPlayers(['教主', '谷野', '霜华', '伟宸', '柳阳'])
    },
    right: {
      name: '海沧',
      logo: '',
      players: emptyPlayers(['白怜', '雪愿', '康康', '白小纯', '徐胜奇'])
    }
  }
}

export function emptyLive() {
  return {
    scene: 'countdown',
    gameIndex: 0,
    blueSide: 'left',
    phase: 'idle',
    stepIndex: 0,
    cursor: null,
    poster: null,
    result: null,
    swap: null,
    peak: { active: false, stage: 0 },
    countdown: { running: false, endsAt: null, duration: 10, title: '' },
    music: {
      trackId: null,
      state: 'stopped',
      musicVolume: 0.6,
      voiceVolume: 0.8,
      trigger: 'lineup'
    },
    roundStartedAt: null,
    updatedAt: Date.now()
  }
}

export function emptyGame(no = 1) {
  return {
    no,
    blueSide: 'left',
    bans: { left: [], right: [] },
    picks: { left: [], right: [] },
    spells: { left: [], right: [] },
    winner: null,
    startedAt: null,
    finishedAt: null
  }
}

export function createRoom(payload = {}, ownerId = null) {
  const t = demoTeams()
  const left = payload.left || t.left
  const right = payload.right || t.right
  const config = { ...DEFAULT_CONFIG, ...(payload.config || {}) }
  const games = [emptyGame(1)]
  return {
    id: 'rm_' + randomCode(12),
    code: randomCode(10),
    ownerId,
    name: payload.name || '未命名房间',
    isDemo: !!payload.isDemo,
    event: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    config,
    display: { ...DEFAULT_DISPLAY, ...(payload.display || {}) },
    theme: JSON.parse(JSON.stringify(DEFAULT_THEME)),
    left,
    right,
    score: { left: 0, right: 0 },
    games,
    live: emptyLive(),
    music: { playlist: [] }
  }
}

/** 体验房间：名称与战队固定 */
export function createDemoRoom(ownerId = null) {
  const room = createRoom({ name: '体验房间', isDemo: true }, ownerId)
  room.left.name = '翔安'
  room.right.name = '海沧'
  room.display.showTicker = true
  return room
}

/** 对外输出的公开视图（去掉 owner 私有字段） */
export function publicRoom(room) {
  if (!room) return null
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    isDemo: room.isDemo,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    config: room.config,
    display: room.display,
    theme: room.theme,
    left: room.left,
    right: room.right,
    score: room.score,
    games: room.games,
    live: room.live,
    music: room.music,
    event: room.event || null
  }
}
