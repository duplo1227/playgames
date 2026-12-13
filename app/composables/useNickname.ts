import { NAME_MAX, NAME_MIN } from '#shared/types/hub'

const KEY = 'pg:nickname'

export function useNickname() {
  const saved = () => (import.meta.client ? (localStorage.getItem(KEY) ?? '') : '')
  const save = (name: string) => {
    if (import.meta.client) localStorage.setItem(KEY, name.trim())
  }
  const validate = (raw: string): string | null => {
    const n = raw.replace(/\s+/g, ' ').trim()
    if (n.length < NAME_MIN) return `Минимум ${NAME_MIN} символа`
    if (n.length > NAME_MAX) return `Максимум ${NAME_MAX} символов`
    return null
  }
  return { saved, save, validate }
}
