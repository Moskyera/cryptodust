import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import {
  Activity, BarChart3, Bitcoin, ChartNoAxesColumn, ChevronDown, Coins, Layers,
  Search, Star, TrendingDown, TrendingUp, X,
} from 'lucide-react'
import type { TokenPrice } from '../lib/prices'

// Native disclosure keeps the trigger keyboard accessible. Escape dismisses the
// current popover without also closing the selected coin behind it.
export function ToolMenu({ label, trigger, children, className = '', closeOnSelect = false }: {
  label: string
  trigger: ReactNode
  children: ReactNode
  className?: string
  closeOnSelect?: boolean
}) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const dismiss = (event: Event) => {
      const node = ref.current
      if (node?.open && !node.contains(event.target as Node)) node.open = false
    }
    const escape = (event: KeyboardEvent) => {
      const node = ref.current
      if (event.key !== 'Escape' || !node?.open) return
      event.preventDefault()
      event.stopPropagation()
      node.open = false
      node.querySelector('summary')?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape, true)
    }
  }, [])

  return (
    <details className={`tool-menu ${className}`} ref={ref}>
      <summary aria-label={label} title={label}>{trigger}</summary>
      <div className="popover custom-scrollbar" onClick={e => {
        if (closeOnSelect && (e.target as Element).closest('button, a') && ref.current) {
          ref.current.open = false
        }
      }}>
        {children}
      </div>
    </details>
  )
}

export function MarketSearch({ value, onSearch, inputRef }: {
  value: string
  onSearch: (value: string) => void
  inputRef?: RefObject<HTMLInputElement>
}) {
  const localRef = useRef<HTMLInputElement>(null)
  const ref = inputRef ?? localRef
  return (
    <div className="market-search">
      <Search size={17} aria-hidden />
      <input
        ref={ref}
        type="text"
        inputMode="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="Search coins"
        placeholder="Search coins..."
        value={value}
        onChange={event => onSearch(event.target.value)}
      />
      {value ? (
        <button aria-label="Clear search" onClick={() => { onSearch(''); ref.current?.focus() }}>
          <X size={16} />
        </button>
      ) : (
        <kbd className="kbd">{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
      )}
    </div>
  )
}

export function MarketSummary({ stats, matching, total }: {
  stats: { cap: number; vol: number; dominance: number | null }
  matching: number
  total: number
}) {
  const items = [
    { label: 'Market cap', icon: Coins, value: `$${(stats.cap / 1e12).toFixed(2)}T`, hint: 'Sum of tracked market caps' },
    { label: '24h volume', icon: BarChart3, value: `$${(stats.vol / 1e9).toFixed(1)}B`, hint: 'Traded in the last 24 hours' },
    { label: 'BTC dominance', icon: Bitcoin, value: stats.dominance == null ? '—' : `${stats.dominance.toFixed(1)}%`, hint: 'BTC share of the tracked market cap' },
    { label: 'Coins matched', icon: Layers, value: matching, hint: 'Coins matching the filters and search across all pages', suffix: `/ ${total}` },
  ]
  return (
    <dl className="market-summary tv-hide" aria-label="Market overview">
      {items.map(({ label, icon: Icon, hint, value, suffix }) => (
        <div key={label} title={hint}>
          <dt><span><Icon size={18} aria-hidden /></span>{label}</dt>
          <dd>{total ? value : '—'}{suffix && total > 0 && <small>{suffix}</small>}</dd>
        </div>
      ))}
    </dl>
  )
}

const presets = [
  { label: 'All', key: null, icon: null, hint: 'Clear the filter' },
  { label: 'Gainers', key: 'gainers', icon: TrendingUp, hint: 'Up more than 5% in 24h' },
  { label: 'Losers', key: 'losers', icon: TrendingDown, hint: 'Down more than 5% in 24h' },
  { label: 'Volume', key: 'volume', icon: ChartNoAxesColumn, hint: 'Highest 24h volume first' },
  { label: 'Favorites', key: 'favorites', icon: Star, hint: 'Favorites across all pages (F)' },
]

export function MarketFilters({ active, onChange }: {
  active: string | null
  onChange: (key: string | null) => void
}) {
  return (
    <div className="market-filters" role="group" aria-label="Filter coins">
      {presets.map(({ label, key, icon: Icon, hint }) => (
        <button
          key={label}
          title={hint}
          aria-label={label}
          aria-pressed={active === key}
          onClick={() => onChange(key)}
        >
          {Icon && <Icon size={15} aria-hidden />}
          <span>{label}</span>
        </button>
      ))}
    </div>
  )
}

function ChainIcon({ chain }: { chain: string }) {
  if (chain === 'pulsechain') return <Activity className="chain-pulse" size={16} strokeWidth={2.6} aria-hidden />
  if (chain === 'base') return <span aria-hidden className="chain-base" />
  if (chain === 'bnb') return <span aria-hidden className="chain-bnb" />
  if (chain === 'solana') return <span aria-hidden className="chain-solana" />
  return null
}

type Page = { label: string; key?: string; pending?: boolean }

export function MarketTabs({ pages, current, onChange, global, mobile = false }: {
  pages: Page[]
  current: number
  onChange: (index: number) => void
  global: boolean
  mobile?: boolean
}) {
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const container = rail.current
    if (!container) return
    const active = container.querySelector<HTMLElement>('[aria-current="page"]')
    if (!active) return
    // Keep the selected chain visible without moving the phone's vertical list.
    const tab = active.getBoundingClientRect()
    const bounds = container.getBoundingClientRect()
    if (tab.left < bounds.left) container.scrollLeft += tab.left - bounds.left
    if (tab.right > bounds.right) container.scrollLeft += tab.right - bounds.right
  }, [current, global])

  return (
    <div className="market-tabs hide-scrollbar" aria-label="Market pages" role="group" ref={rail}>
      {mobile && (
        <label className="range-select" aria-current={!global && !pages[current].key ? 'page' : undefined}>
          {pages[current].key || global ? 'Top 500' : pages[current].label}
          <ChevronDown size={13} aria-hidden />
          <select
            aria-label="Top 500 page"
            value={pages[current].key ? '' : current}
            onChange={event => onChange(Number(event.target.value))}
          >
            <option disabled value="">Top 500</option>
            {pages.map((page, index) => !page.key && <option key={index} value={index}>{page.label}</option>)}
          </select>
        </label>
      )}
      {pages.map((page, index) => {
        if (mobile && !page.key) return null
        const selected = !global && current === index
        return (
          <button
            key={page.key ?? index}
            aria-current={selected ? 'page' : undefined}
            onClick={() => onChange(index)}
            className={page.pending && !selected ? 'tab-pending' : undefined}
            title={page.pending ? `${page.label} is still being built` : undefined}
            data-chain={page.key}
          >
            {page.key && <ChainIcon chain={page.key} />}
            {page.label}
          </button>
        )
      })}
    </div>
  )
}

// Only the displayed slice contributes. Flat or unavailable moves get the
// neutral segment, never inflating either the rising or the falling count.
export function MoveBalance({ coins }: { coins: TokenPrice[] }) {
  if (!coins.length) return null
  let up = 0
  let down = 0
  for (const coin of coins) {
    const move = coin.price_change_percentage_24h ?? 0
    if (move > 0) up++
    if (move < 0) down++
  }
  const description = `24h · ${coins.length} displayed · ${up} up · ${down} down · ${coins.length - up - down} flat or unavailable`
  return (
    <div className="move-balance" role="img" aria-label={description} title={description}>
      <span>24h</span>
      <b><TrendingUp size={14} />{up}</b>
      <span className="balance-track">
        <i style={{ flex: up }} /><i style={{ flex: coins.length - up - down }} /><i style={{ flex: down }} />
      </span>
      <b>{down}<TrendingDown size={14} /></b>
    </div>
  )
}
