import z from '@deepseek-ai/schemastery'
import * as customCss from './features/custom-css/index.js'
import * as sessionModel from './features/session-model/index.js'
import { FEATURES, featureState } from './src/features.js'
import { createFeaturesHandler, PREFIX } from './src/http.js'

export const name = '@soffits/dsh-web-tweaks'
export const inject = ['webServer', 'connection']

const enabled = description => z.boolean().default(true).description(description)

export const Config = z.object({
  customCss: z.object({
    enabled: enabled(FEATURES.customCss.description),
    ...customCss.Config.dict,
  }).default({}).description('Your own CSS for the whole Web UI, the page-scroll fix and phone layout settings.'),
  sidebarSplit: z.object({ enabled: enabled(FEATURES.sidebarSplit.description) }).default({}),
  fileDownload: z.object({ enabled: enabled(FEATURES.fileDownload.description) }).default({}),
  subagentModel: z.object({ enabled: enabled(FEATURES.subagentModel.description) }).default({}),
  silentReply: z.object({ enabled: enabled(FEATURES.silentReply.description) }).default({}),
  liveHtml: z.object({ enabled: enabled(FEATURES.liveHtml.description) }).default({}),
  sessionModel: z.object({ enabled: enabled(FEATURES.sessionModel.description) }).default({}),
})

export function apply(ctx, config) {
  if (config.customCss.enabled) {
    const { enabled: _, ...settings } = config.customCss
    ctx.plugin(customCss, settings)
  }
  if (config.sessionModel.enabled) ctx.plugin(sessionModel)

  const state = featureState(config)
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    handler: createFeaturesHandler({
      connection: ctx.connection,
      features: () => state,
      refused: ({ status, method, path }) => ctx.logger?.warn(`web-tweaks: refused ${method} ${path} with ${status}`),
    }),
  }), 'web-tweaks: routes')
}
