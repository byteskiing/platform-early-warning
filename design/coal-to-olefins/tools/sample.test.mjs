import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { check, load, read } from './model.mjs'
import { diff, fromExcel, propose, refresh } from './changes.mjs'

const base = load('.', '0802')
const workbook = 'worksheets/驾驶舱离线设计表.xlsx'
const sample = read('examples/proposal.json')
const gas = data => data.instances.find(i => i.instanceRef === 'gasification-unit')
const furnace = data => data.instances.find(i => i.instanceRef === 'gasifier')

test('0802 基线、工作簿及炉温复用', async () => {
  assert.deepEqual(await fromExcel(workbook,base),base)
  assert.equal(check(base).length,8)
  assert.equal(base.scenes.length,20)
  assert.equal(base.parameters.length,21)
  assert.equal(base.instances.length,22)
  assert.equal(base.templates.length,11)
  assert.equal(base.requirements.length,26)
  assert.equal(base.requirements.filter(r => r.parameterKey === 'GASIFIER_TEMP').length,3)
  assert.equal(base.instances.flatMap(i => i.selected).length,3)
})

for (const [label, mutate, pattern] of [
  ['重复编号', d => d.parameters[1].parameterNumber = 'P0001', /parameterNumber/],
  ['父引用缺失', d => gas(d).parentRef = 'missing', /parentRef/],
  ['混入设备位号', d => d.scenes[0].name = '全厂R1201', /现场标识/],
  ['混入仪表点', d => d.parameters[0].parameterKey = 'TT701103_AI1', /现场标识/],
  ['不允许额外绑定字段', d => d.parameters[0].tagId = 1, /tagId/],
  ['删除模板项', d => d.templates.shift(), /owner\/parameterKey/],
  ['供浆关系未定义', d => gas(d).targets.push('undefined-supply=slurry-tank'), /targets/],
  ['供浆跨装置', d => {
    d.instances.push({...d.instances[1],instanceRef:'another-plant',existingScene:null,targets:[]})
    d.instances.find(i => i.instanceRef === 'slurry-preparation-unit').parentRef = 'another-plant'
    gas(d).targets.push('slurry-supply=slurry-tank')
  }, /越界/],
  ['同型设备允许重复，单值关系不能选两台', d => {
    d.instances.push({...furnace(d),instanceRef:'another-gasifier',existingScene:null,designation:null})
    check(d)
    gas(d).targets.push('selected-gasifier=another-gasifier')
  }, /单值关系重复/]
]) test(label, () => {
  const data = structuredClone(base)
  mutate(data)
  assert.throws(() => check(data),pattern)
})

test('原值冲突、过期建议与重复回填不覆盖人工修改', async t => {
  const changed = propose(base,sample)
  assert.equal(changed.cockpit.revision,2)
  assert.throws(() => propose(changed,sample),/基线已变/)
  const wrong = structuredClone(sample)
  wrong.changes[0].before = '已人工更改'
  assert.throws(() => propose(base,wrong),/原值冲突/)
  await assert.rejects(fromExcel(workbook,changed),/基线已变/)
  const tmp = mkdtempSync(join(tmpdir(),'ew-design-'))
  t.after(() => rmSync(tmp,{recursive:true,force:true}))
  const path = join(tmp,'review.xlsx')
  await refresh(workbook,path,changed)
  assert.equal(diff(changed,await fromExcel(path,changed)).changes.length,0)
  const simple = {...base, scenes:base.scenes.slice(0,1), parameters:[], templates:[],
    requirements:[], instances:[{...base.instances[0],existingScene:null}]}
  await refresh(workbook,join(tmp,'simple.xlsx'),simple)
})
