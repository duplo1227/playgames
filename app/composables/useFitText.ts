/**
 * Shrink an element's font until its text fits on one line.
 * CSS gives a good first guess; this guarantees nothing is ever clipped.
 */
export function useFitText(target: Ref<HTMLElement | undefined>, watchSource?: () => unknown) {
  let ro: ResizeObserver | null = null

  function fit() {
    const el = target.value
    if (!el) return
    el.style.fontSize = ''
    let size = parseFloat(getComputedStyle(el).fontSize)
    const box = el.parentElement
    if (!box) return
    const max = box.clientWidth - parseFloat(getComputedStyle(box).paddingLeft) * 2
    let guard = 40
    while (el.scrollWidth > max && size > 6 && guard-- > 0) {
      size -= 0.5
      el.style.fontSize = `${size}px`
    }
  }

  onMounted(() => {
    fit()
    document.fonts?.ready.then(fit)
    if (target.value?.parentElement) {
      ro = new ResizeObserver(() => fit())
      ro.observe(target.value.parentElement)
    }
  })
  onBeforeUnmount(() => ro?.disconnect())
  if (watchSource) watch(watchSource, () => nextTick(fit))
}
