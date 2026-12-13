/**
 * 零依赖 WebSocket 服务端（RFC 6455 精简实现）
 * 只支持：文本帧、分片续帧、ping/pong、close
 */
import crypto from 'node:crypto'
import { EventEmitter } from 'node:events'

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

export class WSConnection extends EventEmitter {
  constructor(socket, head) {
    super()
    this.socket = socket
    this.buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0)
    this.closed = false
    this.isAlive = true
    this.fragments = []
    socket.on('data', (chunk) => {
      this.buf = Buffer.concat([this.buf, chunk])
      this._parse()
    })
    socket.on('error', () => this._destroy())
    socket.on('close', () => this._destroy())
    if (this.buf.length) this._parse()
  }

  _destroy() {
    if (this.closed) return
    this.closed = true
    this.emit('close')
    try { this.socket.destroy() } catch { /* ignore */ }
  }

  _parse() {
    while (!this.closed) {
      const b = this.buf
      if (b.length < 2) return
      const fin = (b[0] & 0x80) !== 0
      const opcode = b[0] & 0x0f
      const masked = (b[1] & 0x80) !== 0
      let len = b[1] & 0x7f
      let off = 2
      if (len === 126) {
        if (b.length < 4) return
        len = b.readUInt16BE(2)
        off = 4
      } else if (len === 127) {
        if (b.length < 10) return
        len = Number(b.readBigUInt64BE(2))
        off = 10
      }
      const maskLen = masked ? 4 : 0
      if (b.length < off + maskLen + len) return
      const mask = masked ? b.subarray(off, off + 4) : null
      off += maskLen
      const payload = Buffer.from(b.subarray(off, off + len))
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]
      this.buf = b.subarray(off + len)

      if (opcode === 0x8) { this.close(); return }
      if (opcode === 0x9) { this._sendFrame(payload, 0xa); continue }
      if (opcode === 0xa) { this.isAlive = true; this.emit('pong'); continue }
      if (opcode === 0x1 || opcode === 0x0) {
        this.fragments.push(payload)
        if (!fin) continue
        const full = Buffer.concat(this.fragments)
        this.fragments = []
        if (full.length > 4 * 1024 * 1024) { this.close(1009); return }
        this.emit('message', full.toString('utf8'))
      }
    }
  }

  _sendFrame(payload, opcode = 0x1) {
    if (this.closed || this.socket.destroyed) return
    const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload))
    const len = data.length
    let header
    if (len < 126) {
      header = Buffer.alloc(2)
      header[1] = len
    } else if (len < 65536) {
      header = Buffer.alloc(4)
      header[1] = 126
      header.writeUInt16BE(len, 2)
    } else {
      header = Buffer.alloc(10)
      header[1] = 127
      header.writeBigUInt64BE(BigInt(len), 2)
    }
    header[0] = 0x80 | opcode
    try { this.socket.write(Buffer.concat([header, data])) } catch { this._destroy() }
  }

  send(payload) {
    this._sendFrame(typeof payload === 'string' ? payload : JSON.stringify(payload), 0x1)
  }

  ping() { this._sendFrame(Buffer.alloc(0), 0x9) }

  close(code = 1000) {
    if (this.closed) return
    const buf = Buffer.alloc(2)
    buf.writeUInt16BE(code, 0)
    this._sendFrame(buf, 0x8)
    this._destroy()
  }
}

/**
 * 把 WebSocket 能力挂到已有 http.Server 上
 * @param {import('node:http').Server} server
 * @param {(conn: WSConnection, url: URL, req) => boolean} onUpgrade 返回 true 表示已接管
 */
export function attachWebSocket(server, onUpgrade) {
  server.on('upgrade', (req, socket, head) => {
    const key = req.headers['sec-websocket-key']
    if (!key) { socket.destroy(); return }
    let url
    try { url = new URL(req.url, 'http://localhost') } catch { socket.destroy(); return }

    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64')
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    )
    socket.setNoDelay(true)
    const conn = new WSConnection(socket, head)
    const handled = onUpgrade(conn, url, req)
    if (!handled) conn.close(1008)
  })
}
