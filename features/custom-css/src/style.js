export const OVERFLOW_FIX = `html {
  overflow: hidden;
  overscroll-behavior: none;
}
body {
  position: relative;
  overflow: clip;
  overscroll-behavior: none;
}
`

export const SIDEBAR_HANDLE_FIX = `[class*="_handle"][data-side="sidebar"] {
  clip-path: inset(0 0 0 2px);
}
`

const SIDES = ['top', 'right', 'bottom', 'left']
const shell = (side) => `var(--edge-shell-${side})`

export const EDGE_TO_EDGE = `:root {
${SIDES.map(side => `  --edge-inset-${side}: env(safe-area-inset-${side}, 0px);`).join('\n')}
${SIDES.map(side => `  --edge-shell-${side}: var(--edge-inset-${side});`).join('\n')}
}
body {
  margin: ${SIDES.map(shell).join(' ')};
  height: calc(100% - ${shell('top')} - ${shell('bottom')});
  transform: translate(0);
}
body > [style*="top:"][style*="left:"] {
  margin-top: calc(-1 * ${shell('top')});
  margin-left: calc(-1 * ${shell('left')});
}
`

export const RECOVERIES = ['meta', 'style', 'scroll', 'reload', 'cover']

export function clientSettings({ edgeToEdge = false, probe = false, report = false, recover = [] }, { build, revision }) {
  const flags = { edge: edgeToEdge, probe, report }
  return `:root {
  --dsh-custom-css-build: "${build}";
  --dsh-custom-css-revision: "${revision}";
${Object.entries(flags).filter(([, on]) => on).map(([name]) => `  --dsh-custom-css-${name}: 1;`).join('\n')}
  --dsh-custom-css-recover: ${recover.length > 0 ? recover.join(' ') : 'none'};
}
`.replace(/\n\n/g, '\n')
}

export function composeStyle(config, identity = { build: '', revision: '' }) {
  const { fixOverflow, fixSidebarHandle = false, edgeToEdge = false, css } = config
  const parts = [`/* dsh-custom-css: settings for the browser half */\n${clientSettings(config, identity)}`]
  if (fixOverflow) parts.push(`/* dsh-custom-css: overflow fix */\n${OVERFLOW_FIX}`)
  if (fixSidebarHandle) parts.push(`/* dsh-custom-css: sidebar handle fix */\n${SIDEBAR_HANDLE_FIX}`)
  if (edgeToEdge) parts.push(`/* dsh-custom-css: edge to edge */\n${EDGE_TO_EDGE}`)
  if (css.trim() !== '') parts.push(`/* dsh-custom-css: your css */\n${css.trim()}\n`)
  return parts.join('\n')
}
