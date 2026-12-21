// Optional wake-word gating utility for hands-free voice sessions.
// Recognizes a configurable wake phrase (default "hey meebit") plus a short
// follow-up window right after the Meebit finishes speaking.

const DEFAULT_WAKE_PHRASES = [
  'hey meebit',
  'hi meebit',
  'ok meebit',
  'okay meebit',
  'yo meebit',
  'hello meebit',
  'meebit'
]

const FUZZY_WAKE_RE = /^(?:hey|hi|ok|okay|yo|hello)\s+(?:meebit|meebits|me bit|mi bit)\b[\s,.:;!?-]*/i
const DIRECT_WAKE_RE = /^(?:meebit|meebits)\b[\s,.:;!?-]+/i
const INLINE_HEY_RE = /\b(?:hey|hi|ok|okay|yo|hello)\s+(?:meebit|meebits)\b[\s,.:;!?-]*/i

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function normalizeWakeWord(phrase) {
  const clean = String(phrase || 'hey meebit').trim().toLowerCase().replace(/\s+/g, ' ')
  return clean || 'hey meebit'
}

/**
 * Evaluate a transcribed utterance against a wake phrase.
 * @param {string} rawText - Transcribed text from speech recognition
 * @param {object} opts
 * @param {string} [opts.wakeWord='hey meebit'] - Primary wake phrase
 * @param {boolean} [opts.inFollowUp=false] - Whether we are inside the post-reply follow-up window
 * @returns {{ matched: boolean, reason: 'wake'|'followup'|'ignored', text: string, original: string }}
 */
export function matchWakeWord(rawText, { wakeWord = 'hey meebit', inFollowUp = false } = {}) {
  const original = String(rawText || '').trim()
  if (!original) return { matched: false, reason: 'ignored', text: '', original }

  const custom = normalizeWakeWord(wakeWord)
  const isDefault = DEFAULT_WAKE_PHRASES.includes(custom)

  const customRe = new RegExp(`\\b${escapeRegex(custom)}\\b[\\s,.:;!?-]*`, 'i')
  const customMatch = original.match(customRe)
  if (customMatch) {
    const stripped = (original.slice(0, customMatch.index) + ' ' + original.slice(customMatch.index + customMatch[0].length))
      .replace(/\s+/g, ' ')
      .trim()
    return {
      matched: true,
      reason: 'wake',
      text: stripped || original,
      original
    }
  }

  if (isDefault) {
    for (const re of [FUZZY_WAKE_RE, DIRECT_WAKE_RE, INLINE_HEY_RE]) {
      const m = original.match(re)
      if (m) {
        const stripped = (original.slice(0, m.index) + ' ' + original.slice(m.index + m[0].length))
          .replace(/\s+/g, ' ')
          .trim()
        return {
          matched: true,
          reason: 'wake',
          text: stripped || original,
          original
        }
      }
    }
  }

  if (inFollowUp) {
    return { matched: true, reason: 'followup', text: original, original }
  }

  return { matched: false, reason: 'ignored', text: '', original }
}
