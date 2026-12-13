/**
 * 接口封装
 */
const TOKEN_KEY = 'bpstudio.token'

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || '' } catch { return '' }
}
export function setToken(t) {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t)
    else localStorage.removeItem(TOKEN_KEY)
  } catch { /* ignore */ }
}

async function request(method, url, body) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const res = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  let data = null
  const text = await res.text()
  if (text) {
    try { data = JSON.parse(text) } catch { data = { message: text } }
  }
  if (!res.ok) {
    const err = new Error((data && data.message) || `请求失败 (${res.status})`)
    err.status = res.status
    err.code = data && data.error
    throw err
  }
  return data
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body === undefined ? {} : body),
  patch: (url, body) => request('PATCH', url, body),
  del: (url) => request('DELETE', url),

  // 账号
  register: (payload) => request('POST', '/api/auth/register', payload),
  login: (payload) => request('POST', '/api/auth/login', payload),
  me: () => request('GET', '/api/auth/me'),

  // 房间
  plans: () => request('GET', '/api/plans'),
  rooms: () => request('GET', '/api/rooms'),  createRoom: (payload) => request('POST', '/api/rooms', payload),
  updateRoom: (id, payload) => request('PATCH', `/api/rooms/${id}`, payload),
  deleteRoom: (id) => request('DELETE', `/api/rooms/${id}`),
  resetSeries: (id) => request('POST', `/api/rooms/${id}/reset-series`),

  // 导播
  roomByCode: (code) => request('GET', `/api/rooms/code/${code}/console`),
  pushState: (code, payload) => request('POST', `/api/rooms/code/${code}/state`, payload),

  // 联赛
  leagues: () => request('GET', '/api/leagues'),
  createLeague: (payload) => request('POST', '/api/leagues', payload),
  league: (id) => request('GET', `/api/leagues/${id}`),
  updateLeague: (id, payload) => request('PATCH', `/api/leagues/${id}`, payload),
  deleteLeague: (id) => request('DELETE', `/api/leagues/${id}`),
  addTeam: (id, payload) => request('POST', `/api/leagues/${id}/teams`, payload),
  updateTeam: (id, tid, payload) => request('PATCH', `/api/leagues/${id}/teams/${tid}`, payload),
  deleteTeam: (id, tid) => request('DELETE', `/api/leagues/${id}/teams/${tid}`),
  genSchedule: (id, payload) => request('POST', `/api/leagues/${id}/schedule`, payload),
  addMatch: (id, payload) => request('POST', `/api/leagues/${id}/matches`, payload),
  updateMatch: (id, mid, payload) => request('PATCH', `/api/leagues/${id}/matches/${mid}`, payload),
  deleteMatch: (id, mid) => request('DELETE', `/api/leagues/${id}/matches/${mid}`),
  matchRoom: (id, mid) => request('POST', `/api/leagues/${id}/matches/${mid}/room`, {}),

  // 授权
  license: () => request('GET', '/api/license'),
  activateLicense: (key) => request('POST', '/api/license/activate', { key }),

  // 管理员
  adminStats: () => request('GET', '/api/admin/stats'),
  adminUsers: (q) => request('GET', '/api/admin/users' + (q ? `?q=${encodeURIComponent(q)}` : '')),
  adminCreateUser: (payload) => request('POST', '/api/admin/users', payload),
  adminUpdateUser: (id, payload) => request('PATCH', `/api/admin/users/${id}`, payload),
  adminDeleteUser: (id) => request('DELETE', `/api/admin/users/${id}`),
  adminRooms: () => request('GET', '/api/admin/rooms'),
  adminLeagues: () => request('GET', '/api/admin/leagues'),
  adminLicenses: () => request('GET', '/api/admin/licenses'),
  adminGrantLicense: (id, payload) => request('POST', `/api/admin/licenses/${id}`, payload),
  adminRevokeLicense: (id) => request('POST', `/api/admin/licenses/${id}`, { action: 'revoke' })
}

/** 连接房间 WebSocket，返回一个可关闭的句柄 */
export function connectRoom(code, onMessage) {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const url = `${proto}//${location.host}/ws/room/${code}`
  let ws = null
  let closed = false
  let retry = 0
  let timer = null
  let pingTimer = null

  function open() {
    if (closed) return
    ws = new WebSocket(url)
    ws.onopen = () => {
      retry = 0
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping' }))
      }, 20000)
    }
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data)
        onMessage(msg)
      } catch { /* ignore */ }
    }
    ws.onclose = () => {
      clearInterval(pingTimer)
      if (closed) return
      retry += 1
      const delay = Math.min(8000, 800 * retry)
      timer = setTimeout(open, delay)
    }
    ws.onerror = () => { try { ws.close() } catch { /* ignore */ } }
  }
  open()

  return {
    close() {
      closed = true
      clearTimeout(timer)
      clearInterval(pingTimer)
      try { ws && ws.close() } catch { /* ignore */ }
    },
    get state() { return ws ? ws.readyState : 3 }
  }
}
