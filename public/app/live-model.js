/**
 * BP 引擎：步骤序列、可用英雄、分路归位
 * 全部为纯函数，便于在导播台与直播端复用
 */

export const ROLE_ORDER = ['对抗路', '打野', '中路', '发育路', '游走']
export const ROLE_ICON = {
  对抗路: 'top',
  打野: 'jungle',
  中路: 'mid',
  发育路: 'farm',
  游走: 'roam'
}

/** 元流之子五个职业版本（side id） */
const YUANLIU = new Set([581, 582, 583, 584, 585])

export const other = (side) => (side === 'left' ? 'right' : 'left')

/**
 * 生成一局的完整操作序列
 * @returns {{kind:'ban'|'pick', side:'left'|'right', slot:number, round:number}[]}
 */
export function buildSteps(config, blueSide = 'left') {
  const banCount = Math.max(0, Math.min(5, Number(config.banCount) || 0))
  const blue = blueSide
  const red = other(blueSide)

  const pickPattern = [
    ['blue', 0], ['red', 0], ['red', 1], ['blue', 1], ['blue', 2],
    ['red', 2], ['red', 3], ['blue', 3], ['blue', 4], ['red', 4]
  ]
  const picks = pickPattern.map(([s, slot], i) => ({
    kind: 'pick', side: s === 'blue' ? blue : red, slot, round: i < 6 ? 1 : 2
  }))

  const banSeq = (count, firstIsBlue, round) => {
    const out = []
    for (let i = 0; i < count * 2; i++) {
      const isBlue = i % 2 === 0 ? firstIsBlue : !firstIsBlue
      out.push({
        kind: 'ban',
        side: isBlue ? blue : red,
        slot: Math.floor(i / 2),
        round
      })
    }
    return out
  }

  if (banCount === 0) return picks
  if (banCount < 4) return [...banSeq(banCount, true, 1), ...picks]
  return [
    ...banSeq(2, true, 1),
    ...picks.slice(0, 6),
    ...banSeq(banCount - 2, false, 2),
    ...picks.slice(6)
  ]
}

/** 每方禁用位总数 */
export function banCountOf(config) {
  return Math.max(0, Math.min(5, Number(config.banCount) || 0))
}

/** 取当前步骤 */
export function stepAt(config, blueSide, index) {
  const steps = buildSteps(config, blueSide)
  return steps[index] || null
}

export function totalSteps(config) {
  return buildSteps(config, 'left').length
}

/** 该英雄是否属于元流之子组 */
export function isYuanliu(hero) {
  return !!hero && YUANLIU.has(hero.sid)
}

/**
 * 全局 BP：统计某方在之前各局已选用的英雄
 * @param {object} room
 * @param {number} gameIndex 当前局下标
 * @param {'left'|'right'} side
 * @returns {Set<number>} heroId 集合（元流之子按规则可能合并为 sid 集合）
 */
export function usedBefore(room, gameIndex, side) {
  const out = new Set()
  if (!room?.config?.globalBp) return out
  for (let i = 0; i < gameIndex; i++) {
    const g = room.games[i]
    if (!g) continue
    for (const hid of g.picks?.[side] || []) {
      if (hid) out.add(hid)
    }
  }
  return out
}

/**
 * 判断某英雄在全局 BP 下是否已被该方用过
 */
export function blockedByGlobal(room, gameIndex, side, hero, heroMap) {
  if (!room?.config?.globalBp || !hero) return false
  const mode = room.config.globalBpMode || 'role'
  const used = usedBefore(room, gameIndex, side)
  if (!used.size) return false
  if (mode === 'all' && isYuanliu(hero)) {
    for (const hid of used) {
      const h = heroMap.get(hid)
      if (h && isYuanliu(h)) return true
    }
    return false
  }
  if (mode === 'all') {
    // 元流之子合并计算时，非元流英雄仍按自身判断
    for (const hid of used) {
      if (hid === hero.id) return true
    }
    return false
  }
  return used.has(hero.id)
}

/** 当前局的赛制是否为巅峰对决局（最后一局） */
export function isPeakGame(room, gameIndex) {
  if (!room?.config?.peakDuel) return false
  const bo = Number(room.config.boFormat) || 1
  const totalGames = bo
  return gameIndex >= totalGames - 1
}

/** 本场最多几局 */
export function maxGames(room) {
  return Number(room?.config?.boFormat) || 1
}

/** 是否整场结束（比分已到胜场） */
export function seriesWinner(room) {
  const need = Math.ceil(maxGames(room) / 2)
  if ((room.score?.left || 0) >= need) return 'left'
  if ((room.score?.right || 0) >= need) return 'right'
  return null
}

/**
 * 按分路自动归位：把 5 个英雄分配给 5 个位置，尽量匹配选手分路
 * @param {Array<{id:number}>} heroes 已选英雄（可能含 null）
 * @param {string[]} playerRoles 选手分路
 * @param {Map} heroMap
 * @returns {number[]} 归位后的英雄 id 数组（长度 5）
 */
export function autoAssign(heroes, playerRoles, heroMap) {
  const slots = [null, null, null, null, null]
  const used = new Set()
  const heroesList = heroes.filter(Boolean)

  // 第一轮：唯一匹配的优先
  heroesList.forEach((hid) => {
    const h = heroMap.get(hid)
    if (!h) return
    const roles = h.roles || []
    if (roles.length === 1) {
      const idx = playerRoles.indexOf(roles[0])
      if (idx >= 0 && !used.has(idx) && !slots[idx]) {
        slots[idx] = hid
        used.add(idx)
      }
    }
  })
  // 第二轮：多分路英雄
  heroesList.forEach((hid) => {
    if (Object.values(slots).includes(hid)) return
    const h = heroMap.get(hid)
    if (!h) return
    const roles = h.roles || []
    let placed = false
    for (const r of roles) {
      const idx = playerRoles.indexOf(r)
      if (idx >= 0 && !used.has(idx) && !slots[idx]) {
        slots[idx] = hid
        used.add(idx)
        placed = true
        break
      }
    }
    if (!placed) {
      const free = slots.findIndex((s, i) => !s && !used.has(i))
      if (free >= 0) {
        slots[free] = hid
        used.add(free)
      }
    }
  })
  return slots
}

/** 本局已完成的 pick / ban 列表（过滤 null） */
export function filled(arr) {
  return (arr || []).filter(Boolean)
}

/** 生成 BP 规则两行文字 */
export function ruleLines(config) {
  if (!config) return ['', '']
  const n = banCountOf(config)
  const tags = []
  if (config.globalBp) tags.push('全局BP')
  if (config.peakDuel) tags.push('巅峰对决')
  const suffix = tags.length ? `本场开启${tags.join('及')}。` : ''

  const seqText = (count, first) => {
    const base = first ? ['蓝', '红'] : ['红', '蓝']
    return Array.from({ length: count * 2 }, (_, i) => base[i % 2]).join('、')
  }

  if (n === 0) {
    return [
      '本场不设禁用位，双方直接进入选择环节。',
      `选择顺序为蓝方1楼，红方1、2楼，蓝方2、3楼，红方3、4楼，蓝方4、5楼，红方5楼。${suffix}`
    ]
  }
  if (n < 4) {
    return [
      `双方各拥有${n}个禁用位，按${seqText(n, true)}的顺序轮流禁用。`,
      `禁用结束后进入选择环节，顺序为蓝方1楼，红方1、2楼，蓝方2、3楼，红方3、4楼，蓝方4、5楼，红方5楼。${suffix}`
    ]
  }
  return [
    `双方各拥有${n}个禁用位，分两轮。第一轮按${seqText(2, true)}禁用，随后选择蓝方1楼，红方1、2楼，蓝方2、3楼，红方3楼。`,
    `第二轮按${seqText(n - 2, false)}禁用，随后选择红方4楼，蓝方4、5楼，红方5楼。${suffix}`
  ]
}

/** 横条标题 */
export function ruleTitle(room) {
  const t = (room?.config?.ruleTitle || '').trim()
  if (t) return t
  return `BO${Number(room?.config?.boFormat) || 1}`
}
