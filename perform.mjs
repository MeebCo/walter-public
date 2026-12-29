/**
 * Completion-receipt helper for Walter's HTTP 202 /act -> /observe stage API.
 * Prevents streaming LLM agents and framework adapters (LiveKit, Pipecat, etc.)
 * from mistaking "accepted" (HTTP 202) for "finished acting/speaking".
 */

export class StageActionError extends Error {
  constructor(message, {code, requestId = null, state = null} = {}) {
    super(message)
    this.name = 'StageActionError'
    this.code = code
    this.requestId = requestId
    this.state = state
  }
}

const DEFAULT_WAIT_OUTCOMES = Object.freeze(['completed', 'armed'])

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Submit a stage plan to `POST /act` and optionally wait until `/observe` reports
 * the matching request ID reached a terminal outcome.
 */
export async function perform(
  plan,
  {
    baseUrl = 'http://127.0.0.1:8799',
    fetchImpl = fetch,
    waitFor = DEFAULT_WAIT_OUTCOMES,
    timeoutMs = 12000,
    pollMs = 100,
    sleepImpl = sleep,
    nowImpl = Date.now,
  } = {}
) {
  const origin = baseUrl.replace(/\/+$/, '')
  const actRes = await fetchImpl(`${origin}/act`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(plan),
  })
  const accepted = await actRes.json().catch(() => ({}))
  if (!actRes.ok) {
    throw new StageActionError(
      accepted.error || `Stage /act returned HTTP ${actRes.status}.`,
      {code: `http_${actRes.status}`}
    )
  }

  const requestId = accepted.id ?? accepted.request ?? accepted.requestId ?? null
  if (!requestId || waitFor === false || waitFor === 'accepted') {
    return {
      status: 'accepted',
      requestId,
      accepted,
      gestureOutcome: 'unknown',
      speechOutcome: plan?.line ? 'unknown' : 'none',
    }
  }

  const targets = new Set(Array.isArray(waitFor) ? waitFor : [waitFor])
  const deadline = nowImpl() + timeoutMs
  let seenOurRequest = false

  while (true) {
    const obsRes = await fetchImpl(`${origin}/observe`, {method: 'GET'})
    const obs = await obsRes.json().catch(() => ({}))
    if (!obsRes.ok) {
      throw new StageActionError(
        obs.error || `Stage /observe returned HTTP ${obsRes.status}.`,
        {code: `observe_http_${obsRes.status}`, requestId}
      )
    }

    const state = obs.state || {}
    const currentId = state.request ?? state.requestId ?? null
    const outcome = state.outcome || null

    if (currentId === requestId) {
      seenOurRequest = true
      if (targets.has(outcome)) {
        return {
          status: outcome,
          requestId,
          state,
          gestureOutcome: outcome,
          speechOutcome: state.speechOutcome || (plan?.line ? outcome : 'none'),
        }
      }
      if (outcome === 'failed' || outcome === 'stopped') {
        throw new StageActionError(
          `Stage action ${requestId} ended with outcome "${outcome}".`,
          {code: outcome, requestId, state}
        )
      }
    } else if (seenOurRequest && currentId !== null && currentId !== requestId) {
      throw new StageActionError(
        `Stage action ${requestId} was replaced by ${currentId}.`,
        {code: 'replaced', requestId, state}
      )
    }

    if (nowImpl() >= deadline) {
      throw new StageActionError(
        `Timed out waiting for stage action ${requestId} after ${timeoutMs}ms.`,
        {code: 'timeout', requestId, state}
      )
    }
    await sleepImpl(pollMs)
  }
}
