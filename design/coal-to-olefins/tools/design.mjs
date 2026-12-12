import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import { check, digest, files, load, read } from './model.mjs'
import { diff, fromExcel, propose, refresh } from './changes.mjs'

const [project, command = 'check', input, output] = process.argv.slice(2)
const template = 'worksheets/驾驶舱离线设计表.xlsx'
const json = value => JSON.stringify(value,null,2) + '\n'
async function save(candidate,proposal) {
  const paths = files(project)
  mkdirSync(output)
  for (const [table,name] of Object.entries(paths)) {
    const file = join(output,name)
    mkdirSync(dirname(file),{recursive:true})
    writeFileSync(file,json(candidate[table]),{flag:'wx'})
  }
  if (proposal) writeFileSync(join(output,'proposal.json'),json(proposal),{flag:'wx'})
  mkdirSync(join(output,'worksheets'))
  await refresh(template,join(output,template),candidate)
  console.log('仅写入候选目录',resolve(output))
}

async function main() {
  if (!project) throw Error('node tools/design.mjs <项目目录名> check|diff|review|export|init')
  if (command === 'init' && input && output) {
    const candidate = await fromExcel(input,null)
    if (candidate.cockpit.status !== '草稿' || candidate.cockpit.revision !== 1 ||
        candidate.instances.some(i => i.existingScene))
      throw Error('新设计须为修订 1 草稿，已有短号留空')
    for (const gap of check(candidate)) console.warn(gap)
    return save(candidate)
  }
  const base = load('.',project)
  const gaps = check(base)
  if (command === 'check') {
    console.log('结构检查通过', base.cockpit.status, 'r' + base.cockpit.revision, digest(base))
    for (const gap of gaps) console.warn(gap)
    if (input) {
      const proposal = diff(base,await fromExcel(input,base))
      if (proposal.changes.length) throw Error('工作簿与 JSON 有差异，请先运行 diff')
      console.log('六张表与 JSON 一致')
    }
  } else if (command === 'diff' && input) {
    console.log(json(diff(base,await fromExcel(input,base))))
  } else if (command === 'review' && input) {
    const proposal = read(input)
    const candidate = propose(base,proposal)
    if (equal(candidate,base)) return console.log('无变化')
    console.log(json(proposal))
    for (const gap of check(candidate)) console.warn(gap)
    if (!output) return console.log('仅预览，未写入')
    await save(candidate, proposal)
  } else if (command === 'export' && input) {
    if (existsSync(input) || !input.endsWith('.xlsx')) throw Error('请选择新的 .xlsx 路径')
    await refresh(template,input,base)
    console.log('已生成并回读',resolve(input))
  } else throw Error('请检查命令及参数，详见 README.md')
}
main().catch(e => { console.error(e.message); process.exitCode = 1 })
