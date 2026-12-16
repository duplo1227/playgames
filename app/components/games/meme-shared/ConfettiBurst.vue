<script setup lang="ts">
/** Lightweight canvas confetti. Does nothing with prefers-reduced-motion. */
const canvas = ref<HTMLCanvasElement>()
let raf = 0

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const el = canvas.value!
  const ctx = el.getContext('2d')!
  const dpr = window.devicePixelRatio || 1
  const resize = () => {
    el.width = el.clientWidth * dpr
    el.height = el.clientHeight * dpr
  }
  resize()
  const colors = ['#ff4f7b', '#ff8a3d', '#ffb020', '#2f74e0', '#2f9e6e', '#7c5cff']
  const pieces = Array.from({ length: 160 }, () => ({
    x: el.width / 2 + (Math.random() - 0.5) * el.width * 0.3,
    y: el.height * 0.35,
    vx: (Math.random() - 0.5) * 14 * dpr,
    vy: (-Math.random() * 14 - 4) * dpr,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    w: (6 + Math.random() * 6) * dpr,
    h: (8 + Math.random() * 8) * dpr,
    c: colors[Math.floor(Math.random() * colors.length)]!,
  }))
  const start = performance.now()
  const frame = (t: number) => {
    ctx.clearRect(0, 0, el.width, el.height)
    for (const p of pieces) {
      p.vy += 0.35 * dpr
      p.vx *= 0.99
      p.x += p.vx
      p.y += p.vy
      p.r += p.vr
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.r)
      ctx.fillStyle = p.c
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
      ctx.restore()
    }
    if (t - start < 4500) raf = requestAnimationFrame(frame)
    else ctx.clearRect(0, 0, el.width, el.height)
  }
  raf = requestAnimationFrame(frame)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <canvas ref="canvas" class="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
</template>
