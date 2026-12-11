/**
 * The loading state for a page whose layout is known (audit X-06, 2026-11-19): grey blocks where the header, the
 * figures and the rows will be, so the page does not jump from a centred spinner to its content. The breathe comes
 * from the kit (`.mk-skeleton` in motion/motion.css) and stops under Reduce motion. Screen readers hear the page's
 * own "Loading ..." line once, through role="status"; the blocks are hidden from them.
 */
import { pageContainerStyle, pageMaxWidthStyle } from '../styles/layoutStyles'

interface Props {
  /** The page's own loading sentence ("Loading your dashboard..."), read out once. */
  label: string
  /** dashboard: figure tiles and two panels. list: a filter bar and rows. budgets: groups of bars. */
  variant: 'dashboard' | 'list' | 'budgets'
  /** Inside a page that already draws its own container (Transactions keeps its header while rows load). */
  bare?: boolean
}

const block = (width: string | number, height: number, extra?: React.CSSProperties) => (
  <span className="mk-skeleton" style={{ width, height, ...extra }} />
)

const card: React.CSSProperties = {
  background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: 16, padding: 20,
  display: 'flex', flexDirection: 'column', gap: 14,
}

export function PageSkeleton({ label, variant, bare = false }: Props) {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => (
    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      {block(36, 36, { borderRadius: 18, flexShrink: 0 })}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {block(`${55 - (i % 3) * 10}%`, 12)}
        {block(`${30 + (i % 2) * 10}%`, 10)}
      </div>
      {block(72, 14)}
    </div>
  ))
  const body = (
    <div role="status" aria-busy="true" style={{ padding: '24px 0', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {bare ? null : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {block(220, 28)}
            {block('min(320px, 80%)', 14)}
          </div>
        )}
        {variant === 'dashboard' ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
              {[0, 1, 2, 3].map((i) => <div key={i} style={card}>{block('50%', 12)}{block('70%', 24)}</div>)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
              <div style={card}>{block('40%', 14)}{block('100%', 160, { borderRadius: 12 })}</div>
              <div style={card}>{block('40%', 14)}{rows(4)}</div>
            </div>
          </>
        ) : variant === 'list' ? (
          <div style={card}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>{block('min(100%, 360px)', 40)}{block(96, 40)}{block(96, 40)}</div>
            {rows(8)}
          </div>
        ) : (
          [0, 1, 2].map((g) => (
            <div key={g} style={card}>
              {block('30%', 16)}
              {[0, 1, 2].map((i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>{block('35%', 12)}{block(90, 12)}</div>
                  {block('100%', 8, { borderRadius: 4 })}
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  )
  if (bare) return body
  return <div style={pageContainerStyle}><div style={pageMaxWidthStyle}>{body}</div></div>
}
