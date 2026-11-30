/** The Gari Tech logo mark (vector, traced from the owner's artwork). */
export function LogoMark({ className = 'size-8', title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 224 224" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <circle cx="112" cy="112" r="112" fill="#1d3557" />
      <path fill="#fff" d="M56 74H113V55L122 40L130 55V91H74V145H130V163H56Z M98 112H163V177H145V130H98Z" />
    </svg>
  )
}
