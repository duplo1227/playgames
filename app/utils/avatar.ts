export const AVATAR_COLORS = [
  '#ff6a3d', '#2f9e6e', '#7c5cff', '#e2a400', '#e0457b',
  '#1f8fd6', '#a0642c', '#0aa5a5', '#9b4dca', '#5c7a1e',
]

export const avatarColor = (i: number) => AVATAR_COLORS[i % AVATAR_COLORS.length]!

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? '?'
  const second = parts.length > 1 ? parts[1]![0]! : (parts[0]?.[1] ?? '')
  return (first + second).toUpperCase()
}
