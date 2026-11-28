/** A progress flag or a clarification envelope alone is not a participant's C2 context. */
export function hasC2Answers(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  return Object.entries(raw).some(([key, value]) => /^[1-8]$/.test(key) &&
    (Array.isArray(value) ? value : [value]).some(v => typeof v === 'string' && v.trim().length > 0))
}
