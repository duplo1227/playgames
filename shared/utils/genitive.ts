const FEM_HARD_AFTER = /[гкхжшщч]$/

/**
 * Best-effort genitive of a Russian first name ("от Ани", "от Бориса").
 * Returns null when unsure (non-Cyrillic, several words, digits…),
 * so the caller can use a construction that needs no declension.
 */
export function genitive(name: string): string | null {
  const n = name.trim()
  if (!/^[А-ЯЁ][а-яё]+$/.test(n) || n.length < 2) return null
  const stem = n.slice(0, -1)
  const last = n.slice(-1)
  if (last === 'а') return stem + (FEM_HARD_AFTER.test(stem) ? 'и' : 'ы')
  if (last === 'я') return stem + 'и'
  if (last === 'й' || last === 'ь') return stem + 'я'
  if (/[бвгджзклмнпрстфхцчшщ]$/.test(n)) return n + 'а'
  return null // ends in о/е/и/у/ю/ы — usually indeclinable or unclear
}
