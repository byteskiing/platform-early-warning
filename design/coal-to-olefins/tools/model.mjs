import Ajv from 'ajv'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

export const read = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
export const schema = read(new URL('../schemas/design.schema.json', import.meta.url))
const validate = new Ajv({ allErrors: true }).compile(schema)
export const fields = table => (schema.properties[table].items ?? schema.properties[table])
export const rows = (data, table) => [data[table]].flat()
export const keys = {
  cockpit: ['designNumber'], scenes: ['sceneTypeKey'], parameters: ['parameterKey'],
  templates: ['templateKey', 'parameterKey'], requirements: ['useKey'], instances: ['instanceRef']
}
export const id = (table, row) => keys[table].map(k => row[k]).join('/')
export const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16)
export function files(project) {
  if (!/^[a-zA-Z0-9_-]+$/.test(project)) throw Error('项目目录名无效')
  return {
    cockpit: 'cockpit.json', scenes: 'scene-catalog.json', parameters: 'parameter-catalog.json',
    templates: 'parameter-templates.json', requirements: 'scene-requirements.json',
    instances: 'projects/' + project + '/scene-instances.json'
  }
}
export function load(root, project) {
  return Object.fromEntries(Object.entries(files(project)).map(([k, p]) => [k, read(join(root, p))]))
}
export function check(data) {
  if (!validate(data)) throw Error(validate.errors.map(e =>
    e.instancePath + ' ' + e.message + ' ' + JSON.stringify(e.params)).join('\n'))
  const warnings = []
  const index = {}
  const fail = (table, row, field, reason) => {
    throw Error(fields(table).title + ' / ' + id(table, row) + ' / ' + field + ' — ' + reason)
  }
  const { scenes, templates, requirements, instances } = data
  const designations = instances.map(x => x.designation).filter(Boolean)
  const physical = /(?:^|[^a-z0-9])(?:ns=\d+|tag\s*[:#=]?\s*\d+|[a-z]{1,5}[-_]?\d{3,}[a-z]?(?:_\w+)?|[a-z_]+_[a-z]\d+|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})(?![a-z0-9])/i
  for (const table of schema.required) {
    const map = index[table] = new Map()
    for (const row of rows(data, table)) {
      const key = id(table, row)
      if (map.has(key)) fail(table, row, keys[table].join('/'), '行键重复')
      map.set(key, row)
      if (table === 'instances') continue
      for (const [field, value] of Object.entries(row)) {
        if (field.endsWith('Number')) continue
        if (physical.test(String(value)) || designations.some(d => String(value).includes(d)))
          fail(table, row, field, '疑似现场标识，请移到项目资料')
      }
    }
  }
  for (const [table, field] of [['scenes','typeNumber'], ['parameters','parameterNumber'], ['instances','existingScene']]) {
    const seen = new Set()
    for (const row of rows(data, table)) {
      if (row[field] === null) continue
      if (seen.has(row[field])) fail(table, row, field, '编号重复')
      seen.add(row[field])
    }
  }
  const type = key => index.scenes.get(key)
  const parentKind = {plant:'factory', unit:'plant', equipment:'unit'}
  for (const s of scenes) {
    const root = s.kind === 'factory'
    if (root !== (s.cardinality === '1') || root !== !s.parentTypes.length ||
        s.parentTypes.some(p => type(p)?.kind !== parentKind[s.kind]))
      fail('scenes', s, 'parentTypes/cardinality', '层级或基数不合法')
  }
  if (scenes.filter(s => s.kind === 'factory').length !== 1 ||
      instances.filter(i => i.parentRef === null).length !== 1)
    throw Error('02 / 06 必须各有一个全厂根')
  const families = new Map(), numbers = new Map()
  for (const t of templates) {
    if (type(t.sceneTypeKey)?.kind !== 'equipment') fail('templates', t, 'sceneTypeKey', '需要设备类型')
    if (!index.parameters.has(t.parameterKey)) fail('templates', t, 'parameterKey', '参数未定义')
    const family = JSON.stringify([t.sceneTypeKey, t.templateNumber, t.name])
    if ((families.has(t.templateKey) && families.get(t.templateKey) !== family) ||
        (numbers.has(t.templateNumber) && numbers.get(t.templateNumber) !== t.templateKey))
      fail('templates', t, 'templateNumber/templateKey', '同一模板的编号、类型及名称必须一致')
    families.set(t.templateKey, family)
    numbers.set(t.templateNumber, t.templateKey)
  }
  const relations = new Map()
  for (const r of requirements) {
    if (!type(r.consumer) || !type(r.owner)) fail('requirements', r, 'consumer/owner', '场景未定义')
    if (!index.parameters.has(r.parameterKey)) fail('requirements', r, 'parameterKey', '参数未定义')
    if (r.relation === 'self' ? r.scope !== '自身' || r.owner !== r.consumer || r.cardinality !== '单值' : r.scope === '自身')
      fail('requirements', r, 'relation', '自身引用必须为同类型单值')
    const key = r.consumer + '/' + r.relation
    const other = relations.get(key)
    if (other && ['owner','scope','cardinality'].some(k => other[k] !== r[k]))
      fail('requirements', r, 'relation', '同一关系有不同定义')
    relations.set(key, r)
    if (type(r.owner).kind === 'equipment' &&
        !templates.some(t => t.sceneTypeKey === r.owner && t.parameterKey === r.parameterKey))
      fail('requirements', r, 'owner/parameterKey', '设备模板缺少此参数')
  }
  for (const i of instances) {
    const s = type(i.sceneTypeKey)
    const parent = index.instances.get(i.parentRef)
    if (!s || (s.kind === 'factory' ? i.parentRef !== null : !s.parentTypes.includes(parent?.sceneTypeKey)))
      fail('instances', i, 'parentRef', '类型或父引用无效')
    const items = templates.filter(t => t.templateKey === i.templateKey)
    if (i.templateKey && items[0]?.sceneTypeKey !== i.sceneTypeKey)
      fail('instances', i, 'templateKey', '模板不属于此类型')
    const required = requirements.filter(r => r.owner === i.sceneTypeKey)
    if (s.kind === 'equipment' && required.some(r => !items.some(t => t.parameterKey === r.parameterKey)))
      fail('instances', i, 'templateKey', '拟用模板不能覆盖设备需求')
    if (i.selected.some(p => !required.some(r => r.parameterKey === p)))
      fail('instances', i, 'selected', '选用项无对应场景需求')
    if (i.selection === '投用' && required.some(r => r.sceneRequired && !i.selected.includes(r.parameterKey)))
      fail('instances', i, 'selected', '投用缺少场景必需项')
    if (['背景','未投用'].includes(i.selection) && i.selected.length)
      fail('instances', i, 'selected', '未投用对象不能选点')
  }
  // 父类型只允许逐级向上，已排除自环和跨层环。
  const ancestors = i => i ? [i, ...ancestors(index.instances.get(i.parentRef))] : []
  const plant = i => ancestors(i).find(a => type(a.sceneTypeKey).kind === 'plant')
  for (const i of instances) {
    const assigned = new Set()
    for (const link of i.targets) {
      const [role, ref] = link.split('=')
      const r = relations.get(i.sceneTypeKey + '/' + role)
      const target = index.instances.get(ref)
      if (!r || role === 'self' || !target || r.owner !== target.sceneTypeKey || i === target ||
          (r.scope === '后代' ? !ancestors(target).includes(i) : !plant(i) || plant(i) !== plant(target)))
        fail('instances', i, 'targets', '关系未定义、类型不符或越界 ' + link)
      if (r.cardinality === '单值' && assigned.has(role)) fail('instances', i, 'targets', '单值关系重复 ' + role)
      assigned.add(role)
    }
    for (const r of relations.values()) {
      if (r.consumer === i.sceneTypeKey && r.relation !== 'self' && !assigned.has(r.relation))
        warnings.push('06 / ' + i.instanceRef + ' / targets 缺少 ' + r.relation)
    }
  }
  return warnings
}
