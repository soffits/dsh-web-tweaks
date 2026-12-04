import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Config } from './src/config.js'
import { createHandler, PREFIX } from './src/http.js'
import { clientBuild, createReportLog, stateDir } from './src/report.js'
import { composeStyle } from './src/style.js'

export const name = 'dsh-custom-css'
export const inject = ['webServer', 'connection']
export { Config }

const short = (...parts) => createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 12)

export function apply(ctx, config, { dir = stateDir(), now = () => new Date() } = {}) {
  const client = readFileSync(fileURLToPath(new URL('./client.js', import.meta.url)), 'utf8')
  const build = clientBuild(client)
  const revision = short(build, JSON.stringify(config))
  const style = composeStyle(config, { build, revision })
  const log = config.report ? createReportLog({ dir }) : undefined
  const keep = line => log.append({ at: now().toISOString(), ...line })
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    handler: createHandler({
      connection: ctx.connection,
      style: () => style,
      revision: () => revision,
      report: log && (reading => keep({ current: reading.client === build && reading.revision === revision, ...reading })),
      served: log && (request => keep({ event: 'stylesheet', ...request })),
      refused: ({ status, method, path }) => ctx.logger?.warn(`custom-css: refused ${method} ${path} with ${status}`),
    }),
  }), 'custom-css: routes')
}
