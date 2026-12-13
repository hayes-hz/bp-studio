/**
 * 英雄素材解析层
 *
 * 设计原则：仓库内不打包任何第三方版权素材。
 *   - 默认输出内置占位图（SVG data URI），开箱即用、零外链、可商用分发
 *   - 需要真实头像 / 立绘 / 语音时，把文件放进 public/assets/heroes/ 并填写下方 base
 *
 * 命名约定（与官方编号 sid 对应）：
 *   <sid>.png        头像  例：155.png
 *   <sid>-full.png   立绘  例：155-full.png
 *   <sid>.mp3        语音  例：155.mp3
 *
 * 自定义示例：
 *   ART_CONFIG.avatarBase = '/assets/heroes'
 *   ART_CONFIG.fullBase   = '/assets/heroes'
 *   ART_CONFIG.voiceBase  = '/assets/heroes'
 * 也可指向自有 CDN：'https://your-cdn.example.com/wzry'
 */

export const ART_CONFIG = {
  avatarBase: '',
  fullBase: '',
  voiceBase: '',
  spellBase: '',
  ext: 'png',
  voiceExt: 'mp3'
}

/* ---------------------------- 占位图生成 ---------------------------- */

/** 用名字做稳定哈希，保证同一英雄每次颜色一致 */
function hashHue(text) {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 360
  return h
}

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
  }[c]))
}

/** 取名字首字作为占位标识 */
function initial(name) {
  const s = String(name || '?')
  return esc(s.slice(0, 1))
}

function roleText(hero) {
  const roles = Array.isArray(hero.roles) ? hero.roles : []
  return esc(roles[0] || '')
}

function avatarSvg(hero) {
  const hue = hashHue(hero.name || String(hero.sid))
  const c1 = `hsl(${hue} 42% 32%)`
  const c2 = `hsl(${(hue + 28) % 360} 38% 18%)`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="512" height="512" fill="url(#g)"/>
<g opacity=".12" stroke="#fff" stroke-width="2">
<path d="M0 128h512M0 256h512M0 384h512M128 0v512M256 0v512M384 0v512"/></g>
<text x="256" y="290" font-family="system-ui,-apple-system,'Segoe UI','Microsoft YaHei',sans-serif"
 font-size="230" font-weight="700" fill="#fff" fill-opacity=".92" text-anchor="middle">${initial(hero.name)}</text>
<text x="256" y="392" font-family="system-ui,-apple-system,'Segoe UI','Microsoft YaHei',sans-serif"
 font-size="46" fill="#fff" fill-opacity=".62" text-anchor="middle">${roleText(hero)}</text>
</svg>`
}

function fullSvg(hero) {
  const hue = hashHue(hero.name || String(hero.sid))
  const c1 = `hsl(${hue} 38% 26%)`
  const c2 = `hsl(${(hue + 24) % 360} 34% 10%)`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1200" width="900" height="1200">
<defs><linearGradient id="g" x1="0" y1="0" x2="0.2" y2="1">
<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="900" height="1200" fill="url(#g)"/>
<g opacity=".1" stroke="#fff" stroke-width="2">
<path d="M0 300h900M0 600h900M0 900h900M300 0v1200M600 0v1200"/></g>
<circle cx="450" cy="470" r="240" fill="#fff" fill-opacity=".06"/>
<text x="450" y="560" font-family="system-ui,-apple-system,'Segoe UI','Microsoft YaHei',sans-serif"
 font-size="340" font-weight="700" fill="#fff" fill-opacity=".9" text-anchor="middle">${initial(hero.name)}</text>
<text x="450" y="700" font-family="system-ui,-apple-system,'Segoe UI','Microsoft YaHei',sans-serif"
 font-size="72" fill="#fff" fill-opacity=".7" text-anchor="middle">${esc(hero.name)}</text>
<text x="450" y="790" font-family="system-ui,-apple-system,'Segoe UI','Microsoft YaHei',sans-serif"
 font-size="40" fill="#fff" fill-opacity=".45" text-anchor="middle">${roleText(hero)} · 立绘占位</text>
</svg>`
}

function dataUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/* ---------------------------- 对外接口 ---------------------------- */

export function avatarUrl(hero) {
  if (ART_CONFIG.avatarBase) {
    return `${ART_CONFIG.avatarBase.replace(/\/$/, '')}/${hero.sid}.${ART_CONFIG.ext}`
  }
  return dataUri(avatarSvg(hero))
}

export function fullUrl(hero) {
  if (ART_CONFIG.fullBase) {
    return `${ART_CONFIG.fullBase.replace(/\/$/, '')}/${hero.sid}-full.${ART_CONFIG.ext}`
  }
  return dataUri(fullSvg(hero))
}

export function voiceUrl(hero) {
  if (!ART_CONFIG.voiceBase) return ''
  return `${ART_CONFIG.voiceBase.replace(/\/$/, '')}/${hero.sid}.${ART_CONFIG.voiceExt}`
}

/** 是否使用内置占位素材（用于界面提示） */
export const usingPlaceholderArt = () => !ART_CONFIG.avatarBase

/* ---------------------------- 召唤师技能 ---------------------------- */

function spellSvg(spell) {
  const hue = hashHue(spell.name || String(spell.id))
  const c1 = `hsl(${hue} 46% 34%)`
  const c2 = `hsl(${(hue + 30) % 360} 40% 16%)`
  const label = esc(String(spell.name || '技').slice(0, 2))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="128" height="128" rx="26" fill="url(#g)"/>
<text x="64" y="76" font-family="system-ui,-apple-system,'Segoe UI','Microsoft YaHei',sans-serif"
 font-size="${label.length > 1 ? 44 : 62}" font-weight="700" fill="#fff" fill-opacity=".92" text-anchor="middle">${label}</text>
</svg>`
}

export function spellUrl(spell) {
  if (ART_CONFIG.spellBase) {
    return `${ART_CONFIG.spellBase.replace(/\/$/, '')}/${spell.id}.${ART_CONFIG.ext}`
  }
  return dataUri(spellSvg(spell))
}
