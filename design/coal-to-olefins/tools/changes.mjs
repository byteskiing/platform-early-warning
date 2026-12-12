import ExcelJS from 'exceljs'
import { isDeepStrictEqual as equal } from 'node:util'
import { check, digest, fields, id, keys, rows, schema } from './model.mjs'

function decode(cell, spec) {
  const v = cell.value
  if (spec.type === 'array') return v == null ? [] : String(v).split(',').map(s => s.trim())
  if (spec.type === 'boolean' && ['是','否'].includes(v)) return v === '是'
  if (v !== null && !['number','string','boolean'].includes(typeof v))
    throw Error(cell.address + ' 只可填写常量')
  return v
}
export async function fromExcel(path, base) {
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(path)
  const data = {}
  if (book.worksheets.length !== schema.required.length) throw Error('工作表数量不符')
  for (const table of schema.required) {
    const {title, properties} = fields(table)
    const sheet = book.getWorksheet(title)
    if (!sheet || (base && (sheet.getCell('A1').value !== '基线 r' + base.cockpit.revision ||
        sheet.getCell('B1').value !== digest(base)))) throw Error(title + ' 缺失或基线已变，请重新比较')
    const entries = Object.entries(properties)
    for (const [j,[key,spec]] of entries.entries()) {
      if (sheet.getCell(2,j+1).value !== key || sheet.getCell(3,j+1).value !== spec.title)
        throw Error(title + ' 列定义不符 ' + key)
    }
    const list = []
    sheet.eachRow((row, n) => {
      if (n <= 3) return
      if (row.values.some((v,j) => j > entries.length && v != null))
        throw Error(title + ' 第 ' + n + ' 行多出列')
      list.push(Object.fromEntries(entries.map(([k, spec], j) => [k, decode(row.getCell(j+1), spec)])))
    })
    if (table === 'cockpit' && list.length !== 1) throw Error('驾驶舱定义必须恰好一行')
    data[table] = table === 'cockpit' ? list[0] : list
  }
  check(data)
  return data
}

export async function refresh(template, path, data) {
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(template)
  for (const k of schema.required) {
    const {title,properties} = fields(k)
    const sheet = book.getWorksheet(title)
    sheet.getCell('A1').value = '基线 r' + data.cockpit.revision
    sheet.getCell('B1').value = digest(data)
    const list = rows(data,k)
    const table = sheet.getTables()[0]
    const old = sheet.rowCount - 3
    const values = list.map(row => Object.keys(properties).map(key => {
      const v = row[key]
      return Array.isArray(v) ? v.join(',') || null : typeof v === 'boolean' ? (v ? '是' : '否') : v
    }))
    if (table) sheet.removeTable(table.name)
    for (let j = list.length; j < old; j++) sheet.getRow(j+4).values = []
    if (values.length) sheet.addTable({
      name: table?.name ?? 'Design_' + k, ref:'A3', headerRow:true, totalsRow:false,
      style:{theme:'TableStyleLight1', showRowStripes:false},
      columns:Object.values(properties).map(p => ({name:p.title, filterButton:true})),
      rows:values
    })
    for (let j = 0; j < list.length; j++) {
      const row = sheet.getRow(j+4)
      if (j >= old) row.height = 43
      row.eachCell(cell => { cell.alignment = {...cell.alignment, wrapText:true} })
    }
  }
  await book.xlsx.writeFile(path)
  if (!equal(await fromExcel(path,data),data)) throw Error('工作簿回读不一致')
}

export function diff(base, candidate) {
  const changes = []
  for (const table of schema.required) {
    const original = new Map(rows(base,table).map(row => [id(table,row),row]))
    for (const row of rows(candidate,table)) {
      const key = id(table,row), old = original.get(key)
      original.delete(key)
      for (const field of old ? Object.keys(row) : ['*']) {
        const before = old ? old[field] : null, after = old ? row[field] : row
        if (!equal(before,after)) changes.push({table,key,field,before,after,reason:'',source:''})
      }
    }
    if (original.size) throw Error(table + ' 有删除或改键，请单独审查 ' + [...original.keys()].join(','))
  }
  return {revision:base.cockpit.revision, baseline:digest(base), changes}
}

export function propose(base, proposal) {
  if (proposal.revision !== base.cockpit.revision || proposal.baseline !== digest(base))
    throw Error('基线已变，请重新比较')
  if (base.cockpit.status !== '草稿') throw Error('请先由负责人开启新草稿')
  if (!Array.isArray(proposal.changes)) throw Error('缺少 changes 数组')
  const candidate = structuredClone(base)
  const seen = new Set()
  for (const {table,key,field,before,after,source,reason} of proposal.changes) {
    const path = [table,key,field].join('/')
    if (typeof source !== 'string' || !source.trim() || typeof reason !== 'string' || !reason.trim())
      throw Error(path + ' 缺少依据或理由')
    if (!schema.required.includes(table) || seen.has(path)) throw Error(path + ' 表名无效或重复建议')
    seen.add(path)
    const row = rows(base,table).find(r => id(table,r) === key)
    if (field === '*' && !row && table !== 'cockpit' && before === null && id(table,after) === key) {
      candidate[table].push(after)
      continue
    }
    if (!row || !Object.hasOwn(row,field) || keys[table].includes(field) || !equal(row[field],before) ||
        ['revision','status','existingScene','designNumber','typeNumber','parameterNumber','templateNumber'].includes(field))
      throw Error(path + ' 原值冲突或禁止改动身份和审查信息')
    rows(candidate,table).find(r => id(table,r) === key)[field] = after
  }
  if (!equal(base,candidate)) candidate.cockpit.revision++
  check(candidate)
  return candidate
}
