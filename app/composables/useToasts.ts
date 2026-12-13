import type { ToastKind } from '#shared/types/hub'

export interface Toast {
  id: number
  text: string
  kind: ToastKind
}

const toasts = ref<Toast[]>([])
let nextId = 1

export function useToasts() {
  function push(text: string, kind: ToastKind = 'info', ttl = 3500) {
    const id = nextId++
    toasts.value = [...toasts.value.slice(-2), { id, text, kind }]
    setTimeout(() => dismiss(id), ttl)
  }
  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }
  return { toasts, push, dismiss }
}
