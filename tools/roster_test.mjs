/**
 * 选手名单解析自测：node tools/roster_test.mjs
 * 只依赖 public/app/roster.js，不需要起服务
 */
import { parseRoster, normalizeRole } from '../public/app/roster.js'

let pass = 0
const fail = []

function check(name, ok, extra = '') {
  if (ok) { pass += 1; console.log('PASS ' + name) }
  else { fail.push(name); console.log('FAIL ' + name + (extra ? '  ' + extra : '')) }
}

function names(r) { return r.players.map(p => p.name).join(',') }
function roles(r) { return r.players.map(p => p.role).join(',') }

// 1. 标准三列
const a = parseRoster('Fly,彭云飞,对抗路\n小胖,李达亨,打野\n青枫,王稳强,中路\n一诺,徐必成,发育路\nCat,蒋涛,游走')
check('三列标准：全部填充', a.filled === 5, names(a))
check('三列标准：顺序正确', roles(a) === '对抗路,打野,中路,发育路,游走', roles(a))
check('三列标准：真名进入 realName', a.players[0].realName === '彭云飞', a.players[0].realName)
check('三列标准：无警告', a.warnings.length === 0, a.warnings.join('/'))

// 2. 只有选手名 → 按顺序补
const b = parseRoster('A\nB\nC\nD\nE')
check('只有名字：顺序填充', names(b) === 'A,B,C,D,E', names(b))
check('只有名字：标记为自动归位', b.players[0].auto === true)

// 3. 名字 + 分路（英文缩写）
const c = parseRoster('Fly,上单\n小胖,jug\n青枫,MID\n一诺,adc\nCat,辅助')
check('英文缩写分路可识别', names(c) === 'Fly,小胖,青枫,一诺,Cat', names(c))
check('英文缩写分路归位正确', roles(c) === '对抗路,打野,中路,发育路,游走', roles(c))

// 4. 中文逗号 + 行首序号
const d = parseRoster('1. Fly，彭云飞，对抗路\n2、小胖，李达亨，打野\n3) 青枫，王稳强，中路\n4. 一诺，徐必成，发育路\n5. Cat，蒋涛，游走')
check('中文逗号 + 序号可解析', d.filled === 5, names(d))
check('序号不会混进选手名', d.players[0].name === 'Fly', d.players[0].name)

// 5. 表头 + 注释
const e = parseRoster('选手名,真实姓名,分路\n# 注释行\n// 另一种注释\nFly,彭云飞,对抗路\n小胖,李达亨,打野')
check('表头被跳过', e.players[0].name === 'Fly', e.players[0].name)
check('注释被跳过', e.filled === 2, names(e))
check('缺位有提示', e.warnings.some(w => w.includes('未匹配')), e.warnings.join('/'))

// 6. 括号写法
const f = parseRoster('Fly（对抗路）\n小胖（打野）\n青枫(中路)\n一诺（射手）\nCat（辅助）')
check('括号内分路可识别', f.filled === 5 && roles(f) === '对抗路,打野,中路,发育路,游走', names(f))
check('括号不会留在名字里', !names(f).includes('（'), names(f))

// 7. 空格分隔
const g = parseRoster('Fly  彭云飞  对抗路\n小胖  李达亨  打野')
check('多空格分隔可解析', g.players[0].name === 'Fly' && g.players[0].realName === '彭云飞', JSON.stringify(g.players[0]))

// 8. 分路乱序
const h = parseRoster('一诺,发育路\nFly,对抗路\nCat,游走')
check('乱序按分路归位', h.players[0].name === 'Fly' && h.players[3].name === '一诺' && h.players[4].name === 'Cat',
  h.players.map(p => p.role + ':' + p.name).join(' '))

// 9. 超员
const i = parseRoster('A\nB\nC\nD\nE\nF\nG')
check('超员只取 5 名', i.filled === 5, names(i))
check('超员有警告', i.warnings.some(w => w.includes('只取前 5')), i.warnings.join('/'))

// 10. 重复分路
const j = parseRoster('Fly,对抗路\n小胖,对抗路\n青枫,中路')
check('重复分路有警告', j.warnings.some(w => w.includes('两次')), j.warnings.join('/'))
check('重复分路后者覆盖', j.players[0].name === '小胖', j.players[0].name)

// 11. 空输入
const k = parseRoster('   \n\n# 只有注释\n')
check('空输入不报错且有提示', k.filled === 0 && k.warnings.length > 0, k.warnings.join('/'))

// 12. 分路词归一
check('normalizeRole: TOP → 对抗路', normalizeRole('TOP') === '对抗路')
check('normalizeRole: Support → 游走', normalizeRole('Support') === '游走')
check('normalizeRole: 乱写 → null', normalizeRole('随便') === null)

// 13. tab 分隔（从 Excel 复制）
const l = parseRoster('Fly\t彭云飞\t对抗路\n小胖\t李达亨\t打野')
check('Excel 制表符分隔可解析', l.players[0].name === 'Fly' && l.players[1].name === '小胖', JSON.stringify(l.players.slice(0, 2)))

console.log()
console.log(`通过 ${pass} / ${pass + fail.length}`)
if (fail.length) {
  console.log('失败项：' + fail.join('、'))
  process.exit(1)
}
