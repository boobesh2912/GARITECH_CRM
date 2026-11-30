/** Tiny dependency-free confetti burst. Respects "reduce motion". */
const COLORS = ['#f6c026', '#0b1b3f', '#34508f', '#10b981', '#ef4444', '#8b5cf6', '#ffffff']

export function celebrate(count = 48) {
  if (typeof document === 'undefined') return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:80'
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span')
    const size = 6 + Math.random() * 7
    const dx = (Math.random() - 0.5) * 70
    piece.className = 'confetti-piece'
    piece.style.cssText = `position:absolute;top:-12px;left:${Math.random() * 100}%;width:${size}px;height:${size * 0.5}px;background:${COLORS[i % COLORS.length]};` +
      `border-radius:2px;--dx:${dx}vw;--rot:${Math.random() * 900 - 450}deg;animation-duration:${1.4 + Math.random() * 1.3}s;animation-delay:${Math.random() * 0.25}s`
    layer.appendChild(piece)
  }
  document.body.appendChild(layer)
  setTimeout(() => layer.remove(), 3200)
}
