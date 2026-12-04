import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const REPORT_FILE = 'reports.jsonl'
export const OLD_REPORT_FILE = 'reports.old.jsonl'
export const REPORT_LIMIT = 512 * 1024
export const REPORT_MAX_BYTES = 8 * 1024

export function stateDir(env = process.env) {
  return join(env.DSH_HOME || join(homedir(), '.dsh'), 'custom-css')
}

export function fnv1a(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function clientBuild(source) {
  let factory
  new Function('window', source)({ __ModuleLoader__: { load: (module) => { factory = module.factory } } })
  return fnv1a(factory.toString())
}

export function createReportLog({ dir, limit = REPORT_LIMIT }) {
  const file = join(dir, REPORT_FILE)
  const size = () => { try { return statSync(file).size } catch { return 0 } }
  return {
    file,
    append(report) {
      const line = `${JSON.stringify(report)}\n`
      mkdirSync(dir, { recursive: true })
      if (size() + Buffer.byteLength(line) > limit) renameSync(file, join(dir, OLD_REPORT_FILE))
      appendFileSync(file, line, { mode: 0o600 })
    },
  }
}
