'use strict'

process.env.ZONE_ID = 'microlink.io,abc123'
process.env.X_AUTH_EMAIL = 'hello@example.com'
process.env.X_AUTH_KEY = 'key'

const { once } = require('events')
const test = require('ava').default
const https = require('https')
const http = require('http')

const analytics = require('../src/analytics')

const httpsRequest = https.request

test.afterEach.always(() => {
  https.request = httpsRequest
})

const serveUpstream = async (t, statusCode, payload) => {
  const requests = []
  const targets = []
  const server = http.createServer(async (req, res) => {
    const body = Buffer.concat(await req.toArray()).toString()
    requests.push({
      method: req.method,
      url: req.url,
      headers: req.headers,
      body
    })
    res.statusCode = statusCode
    res.end(JSON.stringify(payload))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.teardown(() => server.close())
  https.request = ({ protocol, hostname, pathname }, { method, headers }) => {
    targets.push(`${protocol}//${hostname}`)
    return http.request({
      host: '127.0.0.1',
      port: server.address().port,
      path: pathname,
      method,
      headers
    })
  }
  return { requests, targets }
}

test.serial('queries the zone and aggregates its days', async t => {
  const sum = { requests: 4, cachedRequests: 1, bytes: 40, cachedBytes: 10 }
  const { requests, targets } = await serveUpstream(t, 200, {
    data: {
      viewer: {
        zone_0: [
          {
            httpRequests1dGroups: [
              { dimensions: { date: '2026-01-02' }, sum },
              { dimensions: { date: '2026-01-01' }, sum }
            ]
          }
        ]
      }
    }
  })

  const { byMonth } = await analytics({ domain: 'microlink.io' })

  t.is(byMonth['2026-01'].reqs, 8)
  t.is(byMonth['2026-01'].uncached_bytes, 60)

  t.deepEqual(targets, ['https://api.cloudflare.com'])
  const [{ method, url, headers, body }] = requests
  t.is(method, 'POST')
  t.is(url, '/client/v4/graphql')
  t.is(headers['x-auth-email'], 'hello@example.com')
  t.is(headers['x-auth-key'], 'key')
  t.true(JSON.parse(body).query.includes('zoneTag: "abc123"'))
})

test.serial('rejects without retrying when the query fails', async t => {
  const { requests } = await serveUpstream(t, 500, {})

  await t.throwsAsync(analytics(), { code: 'ERR_NON_2XX_3XX_RESPONSE' })
  t.is(requests.length, 1)
})
