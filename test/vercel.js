'use strict'

const { spawnSync } = require('child_process')
const test = require('ava').default
const path = require('path')

const vercel = require('../vercel.json')

test('loads with the Node.js options of Vercel', t => {
  const { status, stderr } = spawnSync(
    process.execPath,
    ['-e', "require('./src')"],
    {
      cwd: path.join(__dirname, '..'),
      encoding: 'utf8',
      env: {
        ...process.env,
        ZONE_ID: 'microlink.io,abc123',
        NODE_OPTIONS: `--no-experimental-require-module ${
          vercel.env.NODE_OPTIONS ?? ''
        }`
      }
    }
  )

  t.is(status, 0, stderr)
})
