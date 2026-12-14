export const PREFIX = '/web-tweaks'
export const FEATURES_PATH = `${PREFIX}/features.json`

const HEADERS = Object.freeze({
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
})
const TEXT = { ...HEADERS, 'content-type': 'text/plain; charset=utf-8' }

export function admit(connection, req, peer) {
  if (peer !== undefined) return { peer }
  if (typeof connection.requestRejection === 'function') return connection.admit(req)
  return { rejection: 401 }
}

export function createFeaturesHandler({ connection, features, refused }) {
  return (req, res, peer) => {
    const url = new URL(req.url ?? '/', 'http://web-tweaks.invalid')
    const refuse = (status, headers, text) => {
      refused?.({ status, method: req.method, path: url.pathname })
      res.writeHead(status, headers).end(text)
    }
    const admission = admit(connection, req, peer)
    if ('rejection' in admission) return refuse(admission.rejection, TEXT, admission.rejection === 401 ? 'Sign in to DSH first.\n' : 'Forbidden.\n')
    if (admission.peer?.principal?.kind !== 'owner') return refuse(403, TEXT, 'Forbidden.\n')
    if (url.pathname !== FEATURES_PATH) return refuse(404, TEXT, 'Not found.\n')
    if (req.method !== 'GET' && req.method !== 'HEAD') return refuse(405, { ...HEADERS, allow: 'GET, HEAD' })
    const body = Buffer.from(JSON.stringify(features()), 'utf8')
    res.writeHead(200, { ...HEADERS, 'content-type': 'application/json; charset=utf-8', 'content-length': body.length })
    res.end(req.method === 'HEAD' ? undefined : body)
  }
}
