/**
 * 选手名单解析（纯函数，无 Vue 依赖，可单独测试）
 *
 * 支持的写法（每行一名选手）：
 *   Fly                     → 只填选手名，按顺序补分路
 *   Fly,彭云飞               → 选手名 + 真实姓名
 *   Fly,彭云飞,对抗路          → 完整三列
 *   Fly,对抗路               → 选手名 + 分路（第二列识别到分路即按分路处理）
 *   1. Fly 彭云飞 对抗路       → 行首序号会被忽略，空格也能分隔
 *   Fly（对抗路）              → 分路写在括号里
 *
 * 分隔符：英文/中文逗号、制表符、竖线、分号、连续空格
 * 以 # 或 // 开头的行视为注释；空行忽略
 * 首行若是表头（含「选手/ID/姓名/分路/role」）自动跳过
 */
export const ROLE_ORDER = ['对抗路', '打野', '中路', '发育路', '游走']

const ALIASES = [
  ['对抗路', ['对抗路', '上单', '边路', '对抗', 'top', 'clash', 'solo']],
  ['打野', ['打野', '野区', 'jug', 'junge', 'jungle', 'jgl']],
  ['中路', ['中路', '中单', 'mid', 'middle', 'mage']],
  ['发育路', ['发育路', '射手', '下路', 'adc', 'farm', 'marksman', 'bot']],
  ['游走', ['游走', '辅助', 'sup', 'support', 'roam', 'roamer', 'roaming']]
]

const ROLE_MAP = new Map()
for (const [role, words] of ALIASES) {
  for (const w of words) ROLE_MAP.set(w, role)
}

/** 把任意写法的分路词转成标准分路名，识别不了返回 null */
export function normalizeRole(token) {
  if (!token) return null
  const t = String(token)
    .replace(/[（）()【】\[\]\s]/g, '')
    .toLowerCase()
  return ROLE_MAP.get(t) || null
}

const HEADER_HINT = /(选手|姓名|真名|分路|位置|队员|id|name|role|player)/i

function splitColumns(line) {
  const normalized = line
    .replace(/^\s*\d+\s*[.、)）]\s*/, '') // 行首序号
    .replace(/[，、]/g, ',')
  let cols
  if (/[,\t|;]/.test(normalized)) {
    cols = normalized.split(/[,\t|;]+/)
  } else if (/\s{2,}/.test(normalized)) {
    cols = normalized.split(/\s{2,}/)
  } else {
    cols = normalized.split(/\s+/)
  }
  return cols.map(c => c.trim()).filter(Boolean)
}

/** 从 "Fly（对抗路）" 这种写法里拆出名称与分路 */
function splitParen(token) {
  const m = String(token).match(/^(.*?)[（(]([^）)]+)[）)]\s*$/)
  if (!m) return { text: token, role: null }
  const role = normalizeRole(m[2])
  return role ? { text: m[1].trim(), role } : { text: token, role: null }
}

/**
 * @param {string} text 原始文本
 * @returns {{ players: Array<{role:string,name:string,realName:string,auto:boolean}>, warnings: string[], filled: number }}
 */
export function parseRoster(text) {
  const warnings = []
  const raw = String(text || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#') && !l.startsWith('//'))

  const entries = []
  raw.forEach((line, index) => {
    // 表头：第一行且含表头词、同时不像真实数据（没有分路词）
    if (index === 0 && HEADER_HINT.test(line) && !ROLE_ORDER.some(r => line.includes(r))) return

    const cols = splitColumns(line)
    if (!cols.length) return

    let name = cols[0]
    let role = null
    const rest = []

    // 名称本身可能带括号分路
    const pn = splitParen(name)
    name = pn.text
    role = pn.role

    for (const col of cols.slice(1)) {
      const asRole = normalizeRole(col)
      if (asRole && !role) { role = asRole; continue }
      const pr = splitParen(col)
      if (pr.role && !role) { role = pr.role; rest.push(pr.text); continue }
      rest.push(col)
    }

    if (!name) return
    entries.push({ name, realName: rest[0] || '', role })
  })

  if (!entries.length) {
    return { players: [], warnings: ['没有解析出任何选手，请检查每行格式'], filled: 0 }
  }

  if (entries.length > ROLE_ORDER.length) {
    warnings.push(`名单有 ${entries.length} 行，只取前 ${ROLE_ORDER.length} 名`)
  }

  const byRole = new Map()
  const pending = []
  for (const e of entries.slice(0, ROLE_ORDER.length)) {
    if (e.role) {
      if (byRole.has(e.role)) warnings.push(`「${e.role}」出现了两次，后一条覆盖前一条`)
      byRole.set(e.role, e)
    } else {
      pending.push(e)
    }
  }

  // 没写分路的，按剩余空位顺序补
  for (const e of pending) {
    const free = ROLE_ORDER.find(r => !byRole.has(r))
    if (!free) break
    byRole.set(free, { ...e, auto: true })
  }

  const players = ROLE_ORDER.map(role => {
    const e = byRole.get(role)
    return e
      ? { role, name: e.name, realName: e.realName || '', auto: !!e.auto }
      : { role, name: '', realName: '', auto: false }
  })

  const empty = players.filter(p => !p.name).map(p => p.role)
  if (empty.length) warnings.push(`未匹配到选手：${empty.join('、')}`)

  return { players, warnings, filled: players.filter(p => p.name).length }
}

/** 弹窗里的示例，点「填入示例」直接可用 */
export const ROSTER_SAMPLE = `Fly,彭云飞,对抗路
小胖,李达亨,打野
青枫,王稳强,中路
一诺,徐必成,发育路
Cat,蒋涛,游走`
