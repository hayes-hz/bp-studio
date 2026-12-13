/**
 * 极简 JSON 持久化存储
 * 单文件 db.json，进程内只读一次、写回时串行落盘，避免并发写坏文件
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// BP_DATA_DIR 可把数据目录指向别处（测试与多实例部署用）
const DATA_DIR = process.env.BP_DATA_DIR
  ? path.resolve(process.env.BP_DATA_DIR)
  : path.join(__dirname, 'data')
const DB_FILE = path.join(DATA_DIR, 'db.json')

const EMPTY = { users: [], rooms: [], meta: { createdAt: Date.now() } }

let db = null
let writeChain = Promise.resolve()

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
}

export function load() {
  if (db) return db
  ensureDir()
  if (fs.existsSync(DB_FILE)) {
    try {
      db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
      db.users ||= []
      db.rooms ||= []
      db.meta ||= { createdAt: Date.now() }
    } catch (e) {
      // 文件损坏时备份并重建，绝不静默丢数据
      const bak = DB_FILE + '.broken-' + Date.now()
      try { fs.copyFileSync(DB_FILE, bak) } catch { /* ignore */ }
      console.error('[store] db.json 解析失败，已备份到', bak, e.message)
      db = JSON.parse(JSON.stringify(EMPTY))
    }
  } else {
    db = JSON.parse(JSON.stringify(EMPTY))
    flush()
  }
  return db
}

export function flush() {
  const snapshot = JSON.stringify(db, null, 2)
  writeChain = writeChain.then(async () => {
    ensureDir()
    const tmp = DB_FILE + '.tmp'
    await fs.promises.writeFile(tmp, snapshot, 'utf8')
    await fs.promises.rename(tmp, DB_FILE)
  }).catch(err => console.error('[store] 落盘失败', err))
  return writeChain
}

export const dbFile = DB_FILE
