/**
 * 管理员账号播种
 *
 * 服务启动时执行：只补建缺失的账号，已存在的不覆盖（不会重置密码）
 * 因此删掉 db.json 后重启，管理员会自动回来。
 *
 * 安全策略：不再使用固定弱口令。
 *   首次创建时生成 12 位随机密码，写入 server/data/初始管理员密码.txt 并打印到控制台；
 *   账号带 mustChange 标记，登录后应立刻在「平台管理 → 账号管理」中改掉并删除该文件。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import crypto from 'node:crypto'
import { hashPassword, randomCode } from './auth.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = process.env.BP_DATA_DIR
  ? path.resolve(process.env.BP_DATA_DIR)
  : path.join(__dirname, 'data')
export const INITIAL_PASSWORD_FILE = path.join(DATA_DIR, '初始管理员密码.txt')

/** 五个管理员岗位 */
export const ADMIN_SEEDS = [
  { username: 'admin01', title: '赛事总监', teamName: '南宁市大学生电竞联赛组委会' },
  { username: 'admin02', title: '导播主管', teamName: '南宁市大学生电竞联赛组委会' },
  { username: 'admin03', title: '裁判长', teamName: '南宁市大学生电竞联赛裁判组' },
  { username: 'admin04', title: '数据统计', teamName: '南宁市大学生电竞联赛数据组' },
  { username: 'admin05', title: '技术运维', teamName: '南宁市大学生电竞联赛技术组' }
]

const PWD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'

function randomPassword(len = 12) {
  const bytes = crypto.randomBytes(len)
  let out = ''
  for (let i = 0; i < len; i++) out += PWD_ALPHABET[bytes[i] % PWD_ALPHABET.length]
  return out
}

/**
 * @param {any} db 数据库对象
 * @returns {Array<{username:string,password:string,title:string}>} 本次新建的账号（含明文密码，仅用于首次提示）
 */
export function seedAdmins(db) {
  if (!Array.isArray(db.users)) db.users = []
  const created = []
  const now = Date.now()
  for (const seed of ADMIN_SEEDS) {
    const exists = db.users.some(u => String(u.username).toLowerCase() === seed.username)
    if (exists) continue
    const password = randomPassword(12)
    db.users.push({
      id: 'u_' + randomCode(10),
      username: seed.username,
      teamName: seed.teamName,
      title: seed.title,
      role: 'admin',
      password: hashPassword(password),
      mustChange: true,
      createdAt: now,
      lastLoginAt: null,
      loginCount: 0,
      trialEndsAt: null,
      license: null
    })
    created.push({ username: seed.username, password, title: seed.title })
  }

  if (created.length) writeInitialPasswordFile(created)
  return created
}

function writeInitialPasswordFile(created) {
  const lines = [
    '# BP Studio 初始管理员账号',
    '# 生成时间：' + new Date().toLocaleString('zh-CN'),
    '# 首次登录后请立刻修改密码，并删除本文件',
    '',
    ...created.map(c => `${c.username}\t${c.password}\t${c.title}`)
  ]
  try {
    fs.mkdirSync(path.dirname(INITIAL_PASSWORD_FILE), { recursive: true })
    fs.writeFileSync(INITIAL_PASSWORD_FILE, lines.join('\n') + '\n', 'utf8')
  } catch (e) {
    console.error('[adminSeed] 写入初始密码文件失败：', e.message)
  }
}
