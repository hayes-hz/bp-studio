/**
 * 会话与房间状态
 */
import { reactive, computed } from '/vendor/vue.js'
import { api, setToken, getToken } from './api.js'

export const session = reactive({
  user: null,
  rooms: [],
  limit: 0,
  loaded: false,
  loading: false
})

export const isLoggedIn = computed(() => !!session.user)

export async function loadSession() {
  if (!getToken()) {
    session.loaded = true
    return
  }
  session.loading = true
  try {
    const me = await api.me()
    session.user = me.user
    const r = await api.rooms()
    session.rooms = r.rooms
    session.limit = r.limit
  } catch (e) {
    if (e.status === 401) {
      setToken('')
      session.user = null
    }
  } finally {
    session.loading = false
    session.loaded = true
  }
}

export async function login(username, password, teamName) {
  const res = await api.login({ username, password, teamName })
  setToken(res.token)
  session.user = res.user
  await refreshRooms()
  return res.user
}

export async function register(username, password, teamName) {
  const res = await api.register({ username, password, teamName })
  setToken(res.token)
  session.user = res.user
  await refreshRooms()
  return res.user
}

export async function refreshRooms() {
  const r = await api.rooms()
  session.rooms = r.rooms
  session.limit = r.limit
  return r
}

export function logout() {
  setToken('')
  session.user = null
  session.rooms = []
  session.limit = 0
}

export function findRoom(id) {
  return session.rooms.find(r => r.id === id) || null
}
