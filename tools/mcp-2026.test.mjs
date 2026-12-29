import assert from 'node:assert/strict'
import {test} from 'node:test'
import {handleRpcMessage, LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS} from '../mcp.mjs'
import {perform, StageActionError} from '../perform.mjs'

test('MCP 2026-07-28 server/discover returns supported versions and cache metadata', async () => {
  const res = await handleRpcMessage({jsonrpc: '2.0', id: 1, method: 'server/discover'})
  assert.equal(res.result.protocolVersion, LATEST_PROTOCOL_VERSION)
  assert.deepEqual(res.result.supportedProtocolVersions, [...SUPPORTED_PROTOCOL_VERSIONS])
  assert.equal(res.result._meta.cache.scope, 'public')
  assert.ok(res.result._meta.cache.ttlSeconds > 0)
})

test('initialize negotiates supported version and rejects invented version echo', async () => {
  const legacy = await handleRpcMessage({
    jsonrpc: '2.0', id: 2, method: 'initialize', params: {protocolVersion: '2024-11-05'},
  })
  assert.equal(legacy.result.protocolVersion, '2024-11-05')

  const unknown = await handleRpcMessage({
    jsonrpc: '2.0', id: 3, method: 'initialize', params: {protocolVersion: '1999-01-01'},
  })
  assert.equal(unknown.result.protocolVersion, LATEST_PROTOCOL_VERSION)

  const quiet = await handleRpcMessage({
    jsonrpc: '2.0', id: 4, method: 'initialize', params: {protocolVersion: LATEST_PROTOCOL_VERSION},
  }, {voiceFirst: false})
  assert.match(quiet.result.instructions, /disabled/i)
})

test('tools/list includes cache metadata', async () => {
  const res = await handleRpcMessage({jsonrpc: '2.0', id: 5, method: 'tools/list'})
  assert.equal(res.result.tools.length, 6)
  assert.equal(res.result._meta.cache.ttlSeconds, 300)
})

test('meebit_act rejects 8 non-speak moves paired with line and dynamic port error hint', async () => {
  const rejected = await handleRpcMessage({
    jsonrpc: '2.0',
    id: 6,
    method: 'tools/call',
    params: {
      name: 'meebit_act',
      arguments: {
        moves: ['wave', 'nod', 'wave', 'nod', 'wave', 'nod', 'wave', 'nod'],
        line: 'Should not silently vanish',
      },
    },
  })
  assert.equal(rejected.result.isError, true)
  assert.match(rejected.result.content[0].text, /8 moves/i)

  const err409 = await handleRpcMessage({
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/call',
    params: {name: 'meebit_speak', arguments: {line: 'Hi'}},
  }, {
    baseUrl: 'http://127.0.0.1:8877',
    fetchImpl: async () => ({ok: false, status: 409, json: async () => ({error: 'No viewer'})}),
  })
  assert.equal(err409.result.isError, true)
  assert.match(err409.result.content[0].text, /127\.0\.0\.1:8877/)
})

test('perform() resolves on matching completed receipt and rejects on replaced/failed/timeout', async () => {
  let obsCalls = 0
  const okRes = await perform(
    {moves: ['wave', 'speak'], line: 'Ready.'},
    {
      baseUrl: 'http://127.0.0.1:8877',
      sleepImpl: async () => {},
      fetchImpl: async (url) => {
        if (url.endsWith('/act')) return {ok: true, status: 202, json: async () => ({id: 'req-1'})}
        obsCalls++
        return {
          ok: true,
          status: 200,
          json: async () => ({state: {request: 'req-1', outcome: obsCalls < 2 ? 'acting' : 'completed'}}),
        }
      },
    }
  )
  assert.equal(okRes.status, 'completed')
  assert.equal(okRes.requestId, 'req-1')
  assert.equal(obsCalls, 2)

  let repCalls = 0
  await assert.rejects(
    () => perform({moves: ['wave']}, {
      sleepImpl: async () => {},
      fetchImpl: async (url) => {
        if (url.endsWith('/act')) return {ok: true, status: 202, json: async () => ({id: 'req-2'})}
        repCalls++
        return {
          ok: true,
          status: 200,
          json: async () => ({state: {request: repCalls === 1 ? 'req-2' : 'req-3', outcome: 'acting'}}),
        }
      },
    }),
    (err) => err instanceof StageActionError && err.code === 'replaced'
  )

  await assert.rejects(
    () => perform({moves: ['wave']}, {
      sleepImpl: async () => {},
      fetchImpl: async (url) => {
        if (url.endsWith('/act')) return {ok: true, status: 202, json: async () => ({id: 'req-4'})}
        return {ok: true, status: 200, json: async () => ({state: {request: 'req-4', outcome: 'failed'}})}
      },
    }),
    (err) => err instanceof StageActionError && err.code === 'failed'
  )

  let t = 0
  await assert.rejects(
    () => perform({moves: ['wave']}, {
      timeoutMs: 100,
      sleepImpl: async () => { t += 60 },
      nowImpl: () => t,
      fetchImpl: async (url) => {
        if (url.endsWith('/act')) return {ok: true, status: 202, json: async () => ({id: 'req-5'})}
        return {ok: true, status: 200, json: async () => ({state: {request: 'req-5', outcome: 'acting'}})}
      },
    }),
    (err) => err instanceof StageActionError && err.code === 'timeout'
  )
})
