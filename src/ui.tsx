import { useEffect, useRef, type ReactNode } from 'react'

export type IconName =
  | 'grid' | 'records' | 'settings' | 'refresh' | 'logout' | 'search'
  | 'chevron' | 'arrow' | 'box' | 'camera' | 'laptop' | 'audio'
  | 'light' | 'tablet' | 'calendar' | 'clock' | 'bell' | 'members'
  | 'audit' | 'plus' | 'check' | 'info' | 'close' | 'devices'

const paths: Record<IconName, ReactNode> = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  records: <><path d="M9 5h10M9 12h10M9 19h10"/><path d="m3.5 5 1 1 2-2M3.5 12l1 1 2-2M3.5 19l1 1 2-2"/></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></>,
  refresh: <><path d="M20 7v5h-5"/><path d="M18.2 16a8 8 0 1 1 .8-9l1 5"/></>,
  logout: <><path d="M10 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h5M14 8l4 4-4 4M18 12H9"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  chevron: <path d="m9 6 6 6-6 6"/>,
  arrow: <><path d="M5 12h14M14 7l5 5-5 5"/></>,
  box: <><path d="m4 7 8-4 8 4-8 4-8-4Z"/><path d="M4 7v10l8 4 8-4V7M12 11v10"/></>,
  camera: <><path d="M8 6 9.5 3h5L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3Z"/><circle cx="12" cy="13" r="4"/></>,
  laptop: <><rect x="4" y="4" width="16" height="12" rx="2"/><path d="m2 20 2-4h16l2 4H2Z"/></>,
  audio: <><rect x="8" y="3" width="8" height="13" rx="4"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M8 22h8"/></>,
  light: <><path d="M9 18h6M10 22h4"/><path d="M8.5 15.5a7 7 0 1 1 7 0c-.9.7-1 1.5-1 2.5h-5c0-1-.1-1.8-1-2.5Z"/></>,
  tablet: <><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M10 18h4"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 8h18c0-1-3-1-3-8ZM10 21h4"/></>,
  members: <><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a7 7 0 0 1 14 0v2M17 4a4 4 0 0 1 0 8M18 15a6 6 0 0 1 4 6"/></>,
  audit: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  check: <path d="m5 12 4 4L19 6"/>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  devices: <><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></>,
}

export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}

export function BrandMark() {
  return (
    <svg className="brand-symbol" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path d="M20 5a15 15 0 0 1 13.6 8.7" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/>
      <path d="M35 20a15 15 0 0 1-8.7 13.6" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity=".72"/>
      <path d="M20 35A15 15 0 0 1 6.4 26.3" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity=".45"/>
      <path d="M5 20a15 15 0 0 1 8.7-13.6" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity=".9"/>
      <circle cx="20" cy="20" r="5" fill="currentColor"/>
    </svg>
  )
}

export function DeviceGlyph({ device }: { device: { name: string; category: string } }) {
  const text = `${device.category} ${device.name}`.toLowerCase()
  let icon: IconName = 'box'
  if (/相机|微单|影像|云台|camera|索尼|大疆/.test(text)) icon = 'camera'
  else if (/电脑|macbook|laptop/.test(text)) icon = 'laptop'
  else if (/音频|麦克风|罗德|audio/.test(text)) icon = 'audio'
  else if (/灯光|补光|投影|light/.test(text)) icon = 'light'
  else if (/平板|ipad|tablet/.test(text)) icon = 'tablet'
  return <Icon name={icon} size={24} />
}

interface ModalProps {
  titleId: string
  onClose: () => void
  children: ReactNode
}

export function Modal({ titleId, onClose, children }: ModalProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const card = cardRef.current
    const focusable = () => Array.from(card?.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, input, select, [href], [tabindex="0"]') ?? [])
    ;(card?.querySelector<HTMLElement>('textarea, input') ?? focusable()[0] ?? card)?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const elements = focusable()
      if (elements.length === 0) return
      const first = elements[0]
      const last = elements[elements.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus()
    }
  }, [])

  return (
    <div className="dialog-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeRef.current() }}>
      <div className="dialog-card" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={cardRef} tabIndex={-1}>
        <button className="dialog-close" type="button" onClick={() => closeRef.current()} aria-label="关闭对话框"><Icon name="close" /></button>
        {children}
      </div>
    </div>
  )
}
