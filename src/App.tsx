import React, { useState, useRef } from 'react'
import { Visualization } from './components/Visualization'
import { MarketFilters, MarketSearch, MarketSummary, MarketTabs, MoveBalance, ToolMenu } from './components/MarketControls'
import { FlowPanel } from './components/FlowPanel'
import { CoinPriceChart } from './components/CoinPriceChart'
import { TabLoading } from './components/TabLoading'
import { Provenance } from './components/Provenance'
import { TabLedger, type HexBridge } from './components/TabLedger'
import { usePrices, getCoinHistory, formatCompactPrice, coinSourceLink, ECOSYSTEM_TABS, formatAge, type TokenPrice } from './lib/prices'
import { shareCoinCard, downloadCoinCard, copyCoinCard, buildMultiCard, copyMultiCoinCard, downloadMultiCoinCard, shareMultiCoinCard, buildBattlefieldCard, copyBattlefieldCard, downloadBattlefieldCard, shareBattlefieldCard, type CardPeriod } from './lib/shareCard'
import {
  Zap, Pause, Play, Gauge, Search, RefreshCw, Download, Copy, Heart,
  X, Coins, Star, Layers, ArrowUpRight, Check, Bell, BellRing, Tv, Share2, Swords, Menu, Settings2,
  ChevronDown, ChevronUp, SlidersHorizontal, Droplet, Mountain, Flame, MousePointer2, Table2,
} from 'lucide-react'
import { isPushSupported, getPushSubscription, enablePushAlerts, disablePushAlerts, syncPushPrefs } from './lib/push'

// =====================================================
// Known PulseChain token identifiers (used for the "PulseChain" filter)
// Includes the user's curated list + common ecosystem tokens
const PULSECHAIN_IDS = new Set([
  'pulsechain', 'hex-pulsechain', 'pulsex', 'pulsex-incentive-token', 'pcock',
  'provex', 'ptgc', 'most', 'zerø', 'prvx', 'phex', 'plsx', 'inc',
  // 'hex' and 'ehex' deliberately absent: this set is probed by id AND by
  // symbol, and the Ethereum HEX matches both, so either one would badge it
  // PulseChain on a tab where the whole point of showing it is that it is not.
  // The PulseChain HEX is unaffected — its id 'hex-pulsechain' is on the line
  // above and also matches the `id.includes('pulse')` test.
  'pls', 'phex-pulsechain',
  // User's specific curated list
  'dai-on-pulsechain', 'wrapped-pulse-wpls', 'the-grays-currency',
  'pulsechain-peacock', 'most-wanted-2', 'liquid-loans-usdl', 'upx',
  'zerotrust', 'vouch', 'emit-2', 'pulsechain-tiger', 'hex-dollar-coin',
  'icosa', 'vouch-staked-pls', 'scada', 'pulsechain-bridged-hex-pulsechain',
  'liquid-loans', 'just-a-pulse-guy', 'top-hat-2', 'wrapped-bitcoin-pulsechain',
  'unity-3', 'coin-mafia', 't-i-m-e-dividendimpls-finance', 'teddy-bear', 'doubt'
])

// Special featured planet shown ONLY in the PulseChain tab.
// Uses the original logo from whalesonpulse.com and links out to the whales leaderboard.
// Rendered larger than other planets with special radiant visuals (per user request).
const WHALES_ON_PULSE: TokenPrice = {
  id: 'whales-on-pulse',
  symbol: 'WOP',
  name: 'Whales on Pulse',
  image: '/wop.png',
  current_price: 0,
  price_change_percentage_24h: 0,
  market_cap: 0,
  total_volume: 0,
}

// Partner / community links. One source of truth so desktop nav and mobile chips
// can never drift apart again.
const EXTERNAL_LINKS = [
  {
    label: 'ProveX',
    href: 'https://app.provex.com',
    img: 'https://app.provex.com/provex.webp',
  },
  {
    label: 'LibertySwap',
    href: 'https://libertyswap.finance',
    img: 'https://libertyswap.finance/logo.svg',
  },
  {
    label: 'iNFO DUST',
    href: 'https://t.me/iNFO_DUST',
    img: 'https://upload.wikimedia.org/wikipedia/commons/8/82/Telegram_logo.svg',
  },
  {
    label: 'SimpleX',
    href: 'https://smp16.simplex.im/c#k7z6aPXx-XHUGQE85X8R3fixZ7HITSmqC_eKlYsX9Y4',
    img: 'https://upload.wikimedia.org/wikipedia/en/8/81/SimpleX_Logo.png',
  },
] as const

const DONATION_ADDRESS = '0x80e5717d17c4c678fb5ad82059c6d5636eef79f9'

// Keep the touch list when a narrow phone rotates to landscape.
const MOBILE_QUERY = '(max-width: 767px), (pointer: coarse) and (max-width: 960px) and (max-height: 500px)'

// Named views: one click sets a meaningful size+label combination instead of
// asking the user to assemble it from two abstract controls.
type SizeMetricOption = 'market_cap' | 'volume' | 'price' | 'change_24h' | 'liquidity' | 'ath'
type TopLabelOption = 'price' | 'change_24h'

const VIEWS: Array<{
  key: string
  label: string
  size: SizeMetricOption
  top: TopLabelOption
  hint: string
  icon: typeof Flame
}> = [
  { key: 'movers', icon: Flame, label: 'Movers', size: 'change_24h', top: 'price', hint: 'Planet size follows the 24h move — the default pulse of the market' },
  { key: 'market', icon: Coins, label: 'Market', size: 'market_cap', top: 'price', hint: 'Planet size follows market cap — the classic weight map' },
  { key: 'liquidity', icon: Droplet, label: 'Liquidity', size: 'liquidity', top: 'price', hint: 'Planet size follows DEX pool depth — the honest metric for galaxy tokens' },
  { key: 'ath', icon: Mountain, label: 'ATH', size: 'ath', top: 'price', hint: 'Planet size follows distance from the all-time high — peaks vs graveyard' },
]

export default function App() {
  const { tokens, sections, isLoading, error, freshness, asOf, stale } = usePrices()
  const waitingForCoins = isLoading && tokens.length === 0

  // What the header may claim about the numbers on screen. STORED is a build
  // saved on this device, shown with its age so a two-hour-old price is never
  // mistaken for a live one; PARTIAL is the top 500 fresh from the feed while
  // the chain tabs are still being built and checked; CACHED is the previous
  // cycle after a failed refresh. LIVE is claimed only when a complete build
  // from this session is on screen and the last refresh succeeded.
  const feed = (() => {
    if (freshness === 'stored') {
      const age = formatAge(asOf)
      return {
        label: age ? `STORED · ${age}` : 'STORED',
        tone: 'amber' as const,
        title: `Saved on this device ${age || 'earlier'} ago. Refreshing from the feed now.`,
      }
    }
    if (freshness === 'partial') {
      return {
        label: 'PARTIAL',
        tone: 'cyan' as const,
        title: 'The top 500 are fresh from the feed; the chain tabs are still being built and checked.',
      }
    }
    if (error || stale) {
      const age = formatAge(asOf)
      return {
        label: age ? `CACHED · ${age}` : 'CACHED',
        tone: 'amber' as const,
        title: 'The last refresh failed, showing the previous values',
      }
    }
    return { label: 'LIVE', tone: 'emerald' as const, title: 'Refreshed from the feed' }
  })()
  const feedPill = {
    box:
      feed.tone === 'amber'
        ? 'bg-amber-500/10 border-amber-500/25'
        : feed.tone === 'cyan'
          ? 'bg-cyan-500/10 border-cyan-500/25'
          : 'bg-emerald-500/10 border-emerald-500/25',
    dot: feed.tone === 'amber' ? 'bg-amber-400' : feed.tone === 'cyan' ? 'bg-cyan-400' : 'live-dot bg-emerald-400',
    text: feed.tone === 'amber' ? 'text-amber-400' : feed.tone === 'cyan' ? 'text-[#67f6ff]' : 'text-emerald-400',
  }
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // View state persists so every visit resumes where the user left off
  const [sizeMetric, setSizeMetric] = useState<SizeMetricOption>(() => {
    try {
      const saved = localStorage.getItem('cryptodust_size_metric')
      if (saved && ['market_cap', 'volume', 'price', 'change_24h', 'liquidity', 'ath'].includes(saved)) {
        return saved as SizeMetricOption
      }
    } catch { /* ignore */ }
    return 'change_24h'
  })
  const [topLabel, setTopLabel] = useState<TopLabelOption>(() => {
    try {
      const saved = localStorage.getItem('cryptodust_top_label')
      if (saved === 'price' || saved === 'change_24h') return saved
    } catch { /* ignore */ }
    return 'price'
  })

  React.useEffect(() => {
    try {
      localStorage.setItem('cryptodust_size_metric', sizeMetric)
      localStorage.setItem('cryptodust_top_label', topLabel)
    } catch { /* ignore */ }
  }, [sizeMetric, topLabel])

  // Which named view (if any) matches the current combination
  const activeView = VIEWS.find(v => v.size === sizeMetric && v.top === topLabel)?.key ?? 'custom'
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches)

  // PWA Install prompt - only for mobile, minimal non-intrusive addition
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)

  React.useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY)
    const checkMobile = () => setIsMobile(media.matches)
    checkMobile()
    media.addEventListener('change', checkMobile)
    return () => media.removeEventListener('change', checkMobile)
  }, [])

  // PWA install prompt listener - careful, only used for mobile install button
  React.useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  // Refs used by keyboard handler (see below) so we never have stale closures
  // and we avoid "used before declaration" errors.
  const currentPageTokensRef = useRef<TokenPrice[]>([])
  const selectedIdRef = useRef<string | null>(null)

  const [activePreset, setActivePreset] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(0)
  const [searchTerm, setSearchTerm] = useState('')
  const [highlightUntil, setHighlightUntil] = useState(0)
  // The highlight expires even when there is no intervening feed refresh.
  React.useEffect(() => {
    if (!highlightUntil) return
    const timer = window.setTimeout(() => setHighlightUntil(0), Math.max(0, highlightUntil - Date.now()))
    return () => window.clearTimeout(timer)
  }, [highlightUntil])
  const [physicsPaused, setPhysicsPaused] = useState(false)
  const [performanceMode, setPerformanceMode] = useState(() => {
    try {
      return localStorage.getItem('cryptodust_performance_mode') === '1'
    } catch {
      return false
    }
  })
  const [isMarketOpen, setIsMarketOpen] = useState(false)
  const [pagesPanelExpanded, setPagesPanelExpanded] = useState(true)
  const [showRampModal, setShowRampModal] = useState(false)
  const [showDonateModal, setShowDonateModal] = useState(false)

  // Small transient "done" confirmations instead of the old alert()/innerText hacks
  const [copiedAddress, setCopiedAddress] = useState(false)
  const [copiedCanvas, setCopiedCanvas] = useState(false)

  const searchRef = useRef<HTMLInputElement | null>(null)
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('cryptodust_favorites') || '[]')
    } catch {
      return []
    }
  })

  // Holdings for favorites (desktop only feature) - amount user holds per coin
  const [holdings, setHoldings] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem('cryptodust_holdings') || '{}')
    } catch {
      return {}
    }
  })

  const updateHolding = (id: string, amount: number) => {
    const newHoldings = { ...holdings }
    if (amount > 0) {
      newHoldings[id] = amount
    } else {
      delete newHoldings[id]
    }
    setHoldings(newHoldings)
    localStorage.setItem('cryptodust_holdings', JSON.stringify(newHoldings))
  }

  // ---- Web Push price alerts (like CoinGecko's, but from CryptoDUST) ----
  const [pushEnabled, setPushEnabled] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const pushSupported = React.useMemo(() => isPushSupported(), [])

  React.useEffect(() => {
    if (!pushSupported) return
    getPushSubscription().then(sub => setPushEnabled(!!sub))
  }, [pushSupported])

  const togglePushAlerts = async () => {
    if (pushBusy || !pushSupported) return
    setPushBusy(true)
    try {
      if (pushEnabled) {
        await disablePushAlerts()
        setPushEnabled(false)
      } else {
        const result = await enablePushAlerts({ threshold: 10, favorites })
        if (result === 'ok') {
          setPushEnabled(true)
          if (favorites.length === 0) {
            alert('Alerts are on! Star (★) some coins: you get notified when a favorite moves more than 10% in 24h.')
          }
        } else if (result === 'denied') {
          alert('Notifications are blocked for this site. Allow them in your browser settings and try again.')
        } else {
          alert('Could not enable alerts. Please try again in a moment.')
        }
      }
    } finally {
      setPushBusy(false)
    }
  }

  // Card timeframe: the community posts monthly recaps too
  const [cardPeriod, setCardPeriod] = useState<CardPeriod>(() => {
    try {
      const saved = localStorage.getItem('cryptodust_card_period')
      if (saved === '24h' || saved === '30d') return saved
    } catch { /* ignore */ }
    return '24h'
  })
  const pickCardPeriod = (period: CardPeriod) => {
    setCardPeriod(period)
    try { localStorage.setItem('cryptodust_card_period', period) } catch { /* ignore */ }
  }

  // ---- Multi-coin "Market Snapshot" card (up to 5 coins) ----
  const [showMultiCard, setShowMultiCard] = useState(false)
  const [multiSel, setMultiSel] = useState<string[]>([])
  const [multiSearch, setMultiSearch] = useState('')
  const [multiPreview, setMultiPreview] = useState<string | null>(null)
  // 'coins' is the classic snapshot; 'war' renders the Battlefield promo card.
  // The war toggle only shows on desktop — Battlefield itself is desktop-only.
  const [multiMode, setMultiMode] = useState<'coins' | 'war'>('coins')

  const openMultiCard = () => {
    // Prefill with the user's favorites — usually exactly what they want to post
    if (multiSel.length === 0 && favorites.length > 0) setMultiSel(favorites.slice(0, 5))
    setShowMultiCard(true)
  }

  const multiSelCoins = React.useMemo(
    () => multiSel.map(id => tokens.find(t => t.id === id)).filter(Boolean) as TokenPrice[],
    [multiSel, tokens]
  )

  React.useEffect(() => {
    if (!showMultiCard || (multiMode === 'coins' && multiSelCoins.length === 0)) {
      setMultiPreview(null)
      return
    }
    let cancelled = false
    const build = multiMode === 'war'
      ? buildBattlefieldCard(tokens, cardPeriod)
      : buildMultiCard(multiSelCoins, cardPeriod)
    build.then(c => {
      if (!cancelled) setMultiPreview(c.toDataURL('image/png'))
    })
    return () => { cancelled = true }
  }, [showMultiCard, multiSelCoins, cardPeriod, multiMode, tokens])

  // Share-to-composer hint ("card copied, paste it") — clears itself
  const [shareHint, setShareHint] = useState<string | null>(null)
  const copyCard = async () => {
    if (!selectedCoin) return
    const ok = await copyCoinCard(await withHistory(selectedCoin), cardPeriod)
    setShareHint(ok
      ? 'Card copied! Paste it anywhere (Ctrl+V)'
      : 'Copy failed, use the download button instead')
    window.setTimeout(() => setShareHint(null), 5000)
  }

  // Deep link from a notification click: /?coin=<id> selects that planet
  React.useEffect(() => {
    const coin = new URLSearchParams(window.location.search).get('coin')
    if (coin) setSelectedId(coin)
  }, [])

  // ---- OBS overlay mode (?overlay=1) — chrome-free, transparent planets for streamers.
  // Optional: &page=0..5 picks the tab, &metric=change_24h|market_cap|volume|price|liquidity|ath.
  const overlayMode = React.useMemo(
    () => new URLSearchParams(window.location.search).get('overlay') === '1',
    []
  )

  React.useEffect(() => {
    if (!overlayMode) return
    const params = new URLSearchParams(window.location.search)
    const page = parseInt(params.get('page') || '', 10)
    if (Number.isFinite(page) && page >= 0 && page <= 9) setCurrentPage(page) // clamped to real pages later
    const metric = params.get('metric')
    if (metric && ['change_24h', 'market_cap', 'volume', 'price', 'liquidity', 'ath'].includes(metric)) {
      setSizeMetric(metric as any)
    }
    // Transparent page so OBS "Browser Source" composites only the planets.
    // #root carries the dark background from index.css and must clear too.
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'
    const root = document.getElementById('root')
    if (root) root.style.background = 'transparent'
  }, [overlayMode])

  // ---- TV / Ambient mode: fullscreen, chrome hidden, pages auto-cycle ----
  const [tvMode, setTvMode] = useState(false)

  const enterTvMode = () => {
    setTvMode(true)
    document.documentElement.requestFullscreen?.().catch(() => { /* fullscreen optional */ })
  }
  const exitTvMode = () => {
    setTvMode(false)
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { /* ignore */ })
  }

  React.useEffect(() => {
    if (!tvMode) return
    // Leaving browser fullscreen (Esc) also leaves TV mode
    const onFsChange = () => { if (!document.fullscreenElement) setTvMode(false) }
    document.addEventListener('fullscreenchange', onFsChange)

    // Ambient rotation: next page every 45s, with a movers highlight each time
    const cycle = setInterval(() => {
      setCurrentPage(p => (p + 1) % Math.max(1, totalPages))
      setHighlightUntil(Date.now() + 20000)
    }, 45000)

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      clearInterval(cycle)
    }
    // deps: totalPages is declared later in the component (TDZ in the deps
    // array); the interval closure reads it lazily, which is safe — by the
    // time TV mode is entered the sections have loaded.
  }, [tvMode])

  // Very careful PWA install handler - only triggers if browser offers it
  const handleInstallClick = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') {
      // User installed the app
    }
    setDeferredPrompt(null)
  }

  const selectedCoin = selectedId
    ? (tokens.find(t => t.id === selectedId) || (selectedId === 'whales-on-pulse' ? WHALES_ON_PULSE : null))
    : null
  const isWhales = selectedId === 'whales-on-pulse'

  /**
   * The coin as the share card should see it: the card draws the same seven-day
   * line as the panel, so the history is fetched at the moment a card is built.
   * Deliberately NOT React state — holding it in App meant every arriving line
   * re-rendered the whole page, and on the phone that landed mid-animation as
   * the sheet slid up. The chart component owns its own state instead.
   */
  const withHistory = async (coin: TokenPrice) => ({
    ...coin,
    history7d: coin.dexOnly ? undefined : (await getCoinHistory(coin.id)) ?? undefined,
  })

  // The visualization canvas is transparent (the space backdrop is CSS behind it),
  // so exports must composite it onto the dark background or the PNG comes out
  // see-through in image viewers and chat apps.
  const compositeCanvas = (): HTMLCanvasElement | null => {
    const src = document.querySelector('canvas') as HTMLCanvasElement | null
    if (!src) return null
    const out = document.createElement('canvas')
    out.width = src.width
    out.height = src.height
    const ctx = out.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#0a0a12'
    ctx.fillRect(0, 0, out.width, out.height)
    ctx.drawImage(src, 0, 0)

    // The order-flow ring travels with the picture; the panel that explains it
    // does not. Somebody who receives this PNG in a Telegram group sees a
    // green/red arc around each planet and no way to know it is a count of
    // trades in one pool rather than a share of dollar volume, so the caption
    // goes into the export itself.
    if (currentPageTokens.some(t => t.flow?.h24)) {
      const pad = Math.round(out.width * 0.013)
      const size = Math.max(11, Math.round(out.width * 0.0105))
      ctx.font = `${size}px Inter, system-ui, sans-serif`
      ctx.textAlign = 'right'
      ctx.textBaseline = 'bottom'
      ctx.fillStyle = 'rgba(156,163,175,0.75)'
      ctx.fillText('Ring: buy/sell trade count, deepest pool', out.width - pad, out.height - pad)
    }

    return out
  }

  // Simple filter logic + search + pagination (~500 top + ~98 Pulse coins for the PulseChain tab)
  // Search + preset filtering. IMPORTANT: this must run on a PAGE SLICE, never
  // on the full list before slicing — section boundaries (PulseChain/Base/...)
  // are absolute offsets into the unfiltered array, so filtering first shifted
  // every index and the galaxy tabs showed coins from other chains.
  const applyMarketFilters = React.useCallback((list: TokenPrice[]) => {
    let result = [...list]

    if (searchTerm) {
      const term = searchTerm.toLowerCase()
      result = result.filter(t =>
        t.symbol.toLowerCase().includes(term) ||
        t.name.toLowerCase().includes(term)
      )
    }

    if (activePreset === 'gainers') {
      result = result.filter(t => (t.price_change_percentage_24h || 0) > 5)
    } else if (activePreset === 'losers') {
      result = result.filter(t => (t.price_change_percentage_24h || 0) < -5)
    } else if (activePreset === 'volume') {
      result = result.sort((a, b) => (b.total_volume || 0) - (a.total_volume || 0))
    } else if (activePreset === 'favorites') {
      result = result.filter(t => favorites.includes(t.id))
    }

    return result
  }, [activePreset, searchTerm, favorites])

  // Global filtered view — feeds the stats band and result counters only,
  // never the page slicing.
  const filteredTokens = React.useMemo(
    () => applyMarketFilters(tokens),
    [tokens, applyMarketFilters]
  )

  // Portfolio value: live USD total for favorited coins where user has entered holdings
  const portfolioValue = React.useMemo(() => {
    if (!tokens.length) return 0
    return favorites.reduce((total, id) => {
      const amount = holdings[id] || 0
      if (amount <= 0) return total
      const coin = tokens.find(t => t.id === id)
      if (!coin) return total
      return total + amount * (coin.current_price || 0)
    }, 0)
  }, [favorites, holdings, tokens])

  // Global market stats.
  // BTC dominance used to be the hardcoded string "~52%". It is now derived from the
  // data we already have (top ~600 coins cover the large majority of total cap), so the
  // number moves with the market instead of lying.
  const marketStats = React.useMemo(() => {
    let cap = 0
    let vol = 0
    let btcCap = 0
    for (const t of tokens) {
      cap += t.market_cap || 0
      vol += t.total_volume || 0
      if (t.id === 'bitcoin') btcCap = t.market_cap || 0
    }
    return {
      cap,
      vol,
      dominance: cap > 0 && btcCap > 0 ? (btcCap / cap) * 100 : null,
    }
  }, [tokens])

  // Smart formatter for market cap and volume (handles K / M / B)
  function formatMarketValue(value: number | null | undefined): string {
    if (!value || value <= 0) return '';

    if (value >= 1_000_000_000) {
      return `$${(value / 1_000_000_000).toFixed(2)}B`;
    } else if (value >= 1_000_000) {
      return `$${(value / 1_000_000).toFixed(2)}M`;
    } else if (value >= 1_000) {
      return `$${(value / 1_000).toFixed(2)}K`;
    } else {
      return `$${Math.round(value).toLocaleString()}`;
    }
  }

  // Compact valuation for list rows. Falls back through market cap -> FDV -> liquidity
  // and returns the label with it, so a PulseChain token never silently shows an FDV
  // where the row above it shows a real market cap.
  function valuationFor(coin: TokenPrice): { label: string; value: string; tone: string } {
    if ((coin.market_cap ?? 0) > 0) {
      return { label: 'MCap', value: formatMarketValue(coin.market_cap), tone: 'text-[#6b7280]' }
    }
    if ((coin.fdv ?? 0) > 0) {
      return { label: 'FDV', value: formatMarketValue(coin.fdv), tone: 'text-amber-400/70' }
    }
    if ((coin.liquidity ?? 0) > 0) {
      return { label: 'Liq', value: formatMarketValue(coin.liquidity), tone: 'text-[#67f6ff]/70' }
    }
    return { label: '', value: '', tone: 'text-[#6b7280]' }
  }

  // Price formatter that shows enough decimals for very small coins
  // Subscript-zeros notation everywhere ($0.0₅885 instead of $0.00000885 walls
  // or unreadable exponentials) — the same convention CoinGecko/DexScreener use.
  const formatPrice = formatCompactPrice

  const handleSelect = (id: string | null) => {
    if (id === null) {
      setSelectedId(null)
    } else {
      setSelectedId(id === selectedId ? null : id)
    }
  }

  const toggleFavorite = (id: string) => {
    let newFavs: string[]
    const wasFavorited = favorites.includes(id)
    if (wasFavorited) {
      newFavs = favorites.filter(f => f !== id)
      // clean up holding data when unfavoriting (desktop feature)
      const newHoldings = { ...holdings }
      delete newHoldings[id]
      setHoldings(newHoldings)
      localStorage.setItem('cryptodust_holdings', JSON.stringify(newHoldings))
    } else {
      newFavs = [...favorites, id]
    }
    setFavorites(newFavs)
    localStorage.setItem('cryptodust_favorites', JSON.stringify(newFavs))
    // Keep the price-alert watchlist in sync (no-op unless push is enabled)
    syncPushPrefs({ threshold: 10, favorites: newFavs })
  }

  const highlightBigMovers = () => {
    setHighlightUntil(Date.now() + 45000) // 45 seconds like old version
    // Give a little kick to big movers for visual effect
    // (the kick is handled inside Visualization)
  }

  // Five 100-coin pages followed by the ecosystem tabs.
  const PAGE_SIZE = 100
  const MAIN_PAGES = 5 // 0–500, in pages of 100

  // Pages = five top-500 slices + one galaxy tab per ecosystem section
  // (PulseChain, Base, Solana, ... — whatever prices.ts delivered).
  const pageDefs = React.useMemo(() => {
    const defs: Array<{ label: string; start: number; end: number; key?: string; pending?: boolean }> = []
    for (let i = 0; i < MAIN_PAGES; i++) {
      const start = i * PAGE_SIZE
      defs.push({ label: `${start + 1}–${start + PAGE_SIZE}`, start, end: start + PAGE_SIZE })
    }
    // Every chain tab is drawn from the first paint, whether its coins have
    // arrived or not. Deriving the strip from `sections` alone meant three tabs
    // appearing ten seconds after the rest of the page and the row growing under
    // the reader's hand. A tab with no section yet is marked pending: it is
    // still selectable, and selecting it shows what is being waited on.
    for (const tab of ECOSYSTEM_TABS) {
      const s = sections.find(x => x.key === tab.key)
      if (s) defs.push({ label: s.label, start: s.start, end: s.end, key: s.key })
      else defs.push({ label: tab.label, start: 0, end: 0, key: tab.key, pending: true })
    }
    // Anything the build delivered that this list did not anticipate still gets
    // a tab, so a new ecosystem cannot go missing by being forgotten here.
    for (const s of sections) {
      if (!ECOSYSTEM_TABS.some(t => t.key === s.key)) {
        defs.push({ label: s.label, start: s.start, end: s.end, key: s.key })
      }
    }
    return defs
  }, [sections])

  const totalPages = pageDefs.length
  const safePage = Math.min(currentPage, totalPages - 1)
  const activePageDef = pageDefs[safePage]
  // Favorites and search look across EVERYTHING — the user shouldn't have to
  // guess which tab a starred or searched coin lives on. Other presets filter
  // within the current page slice (boundaries are absolute offsets into the
  // unfiltered list, so slicing always happens before filtering).
  const isGlobalScope = activePreset === 'favorites' || searchTerm.trim().length > 0
  const currentPageTokens = React.useMemo(
    () => applyMarketFilters(
      isGlobalScope ? tokens : tokens.slice(activePageDef.start, activePageDef.end)
    ),
    [tokens, activePageDef, applyMarketFilters, isGlobalScope]
  )

  /**
   * This tab has not been built yet AND there is nothing to put in it.
   *
   * The second half matters: search and favourites look across the whole list,
   * so they can legitimately fill a tab whose own section has not arrived, and
   * a loader drawn over real results would be a lie about what is on screen.
   */
  const showTabLoader = !!activePageDef?.pending && currentPageTokens.length === 0

  // The active chain tab's ledger, and — on PulseChain only — the number the
  // HEX community argues about, with each side's source named: pHEX is a pool
  // reading, eHEX is CoinGecko's figure (its Uniswap pool is read for depth and
  // flow, never adopted as its price). Shown only when both rows are present.
  const activeSection = activePageDef?.key ? sections.find(s => s.key === activePageDef.key) : undefined
  const hexBridge = React.useMemo<HexBridge | undefined>(() => {
    if (activePageDef?.key !== 'pulsechain') return undefined
    const p = tokens.find(t => t.id === 'hex-pulsechain')
    const e = tokens.find(t => t.id === 'hex')
    if (!p || !e || !(p.current_price > 0) || !(e.current_price > 0)) return undefined
    return {
      ratio: p.current_price / e.current_price,
      pSource: p.poolChecked ? (p.dexSource || 'pool') : 'CoinGecko',
      eSource: e.poolChecked ? (e.dexSource || 'pool') : 'CoinGecko',
    }
  }, [tokens, activePageDef?.key])

  // No planet scale boosts (as requested).
  const baseScale = isMobile ? 0.45 : 1
  const planetScale = baseScale

  // A long chain ledger can wrap below the tabs on a tablet. Reserve the
  // actual strip height for the planets and the selected coin panel.
  const pagesRef = useRef<HTMLDivElement>(null)
  const [stripHeight, setStripHeight] = useState(46)
  React.useLayoutEffect(() => {
    const strip = pagesRef.current
    if (!strip || !pagesPanelExpanded || tvMode) return
    const measure = () => setStripHeight(strip.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(strip)
    return () => observer.disconnect()
  }, [isMobile, pagesPanelExpanded, tvMode])
  const desktopTopOffset = isMobile || tvMode ? 0 : pagesPanelExpanded ? stripHeight : 7

  // Helper to determine blockchain for a coin.
  // Uses existing PULSECHAIN_IDS + static map for common chains.
  // No additional API calls as requested.
  const getBlockchain = (coin: TokenPrice) => {
    const id = coin.id.toLowerCase();
    const symbol = coin.symbol.toLowerCase();
    const name = coin.name.toLowerCase();

    if (
      PULSECHAIN_IDS.has(id) ||
      PULSECHAIN_IDS.has(symbol) ||
      id.includes('pulse') ||
      symbol.includes('pulse') ||
      name.includes('pulse')
    ) {
      return 'PulseChain';
    }

    // Static mapping for major blockchains (top coins mostly)
    const chainMap: Record<string, string> = {
      'bitcoin': 'Bitcoin',
      'ethereum': 'Ethereum',
      'solana': 'Solana',
      'binancecoin': 'BNB Chain',
      'ripple': 'XRP Ledger',
      'cardano': 'Cardano',
      'dogecoin': 'Dogecoin',
      'avalanche-2': 'Avalanche',
      'tron': 'Tron',
      'the-open-network': 'TON',
      'polkadot': 'Polkadot',
      'chainlink': 'Ethereum',
      'polygon-ecosystem-token': 'Polygon',
    };

    return chainMap[id] || 'Ethereum'; // fallback for most ERC-20 and other tokens
  };

  // Keep refs up to date so the keyboard handler (below) always sees fresh data
  currentPageTokensRef.current = currentPageTokens
  selectedIdRef.current = selectedId

  // =====================================================
  // DESKTOP KEYBOARD SHORTCUTS (Visual & UX Polish #4)
  // ESC: clear selection | Space: pause/resume | Arrows: cycle planets
  // H: highlight big movers | F: toggle favorites filter
  // Uses refs to avoid "used before declaration" and stale closure problems.
  // =====================================================
  React.useEffect(() => {
    if (isMobile) return // desktop only

    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null
      const tag = active?.tagName?.toLowerCase()
      const typing = tag === 'input' || tag === 'textarea' || active?.isContentEditable

      // ⌘K / Ctrl+K focuses search — works even while typing elsewhere.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }

      // Escape blurs the search field first, then clears the selection.
      if (typing) {
        if (e.key === 'Escape') (active as HTMLInputElement)?.blur()
        return
      }

      // Leave keyboard activation and navigation of native controls intact.
      if (tag === 'select' || (e.key === ' ' && (tag === 'button' || tag === 'summary'))) return
      const key = e.key.toLowerCase()
      const tokens = currentPageTokensRef.current
      const currentSel = selectedIdRef.current

      if (key === 'escape') {
        e.preventDefault()
        setSelectedId(null)
      } else if (key === ' ' || key === 'spacebar') {
        e.preventDefault()
        setPhysicsPaused(p => !p)
      } else if (key === 'h') {
        e.preventDefault()
        highlightBigMovers()
      } else if (key === 'f') {
        e.preventDefault()
        setActivePreset(curr => curr === 'favorites' ? null : 'favorites')
        setCurrentPage(0)
      } else if (key === 'arrowright' || key === 'arrowleft') {
        e.preventDefault()
        if (!tokens.length) return
        const idx = currentSel ? tokens.findIndex(t => t.id === currentSel) : -1
        let nextIdx: number
        if (key === 'arrowright') {
          nextIdx = idx < 0 ? 0 : (idx + 1) % tokens.length
        } else {
          nextIdx = idx < 0 ? tokens.length - 1 : (idx - 1 + tokens.length) % tokens.length
        }
        const next = tokens[nextIdx]
        if (next) setSelectedId(next.id)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isMobile]) // minimal deps — live values come from refs

  // OBS overlay: nothing but planets on a transparent page. Streamers add
  // https://www.cryptodust.xyz/?overlay=1&page=5 as an OBS Browser Source.
  if (overlayMode) {
    return (
      <div className="h-[100dvh] w-screen overflow-hidden" style={{ background: 'transparent' }}>
        <Visualization
          tokens={currentPageTokens}
          selectedId={null}
          onSelect={() => { /* non-interactive on stream */ }}
          favorites={[]}
          highlightUntil={highlightUntil}
          sizeMetric={sizeMetric}
          topLabel={topLabel}
          paused={false}
          planetScale={1}
          isMobile={false}
          topOffset={0}
          performanceMode={false}
          marketTableOpen={false}
          overlay
        />
      </div>
    )
  }

  const searchMarket = (value: string) => {
    setSearchTerm(value)
    setCurrentPage(0)
  }
  const highlighting = highlightUntil > Date.now()
  const highlightButton = (
    <button
      className="action-button highlight-button"
      onClick={highlightBigMovers}
      title="Highlight big movers for 45s (H)"
      aria-label="Highlight big movers"
      aria-pressed={highlighting}
    >
      <Zap size={17} /><span>{highlighting ? 'Highlighting' : 'Big movers'}</span>
    </button>
  )
  const marketSummary = <MarketSummary stats={marketStats} matching={filteredTokens.length} total={tokens.length} />
  const portfolio = portfolioValue > 0 && (
    <div className="portfolio-total" title="Total value of your holdings in Favorites">
      <span>Portfolio</span>
      <strong>${portfolioValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
    </div>
  )

  return (
    <div className={`app-shell relative h-[100dvh] w-screen text-white overflow-hidden flex flex-col ${tvMode ? 'tv-on' : ''}`}>   {/* 100dvh is much better on mobile than h-screen */}
      {/* Space backdrop — nebula tints + two twinkling star layers. Fixed and
          composited, so it costs nothing on scroll; the transparent canvas lets
          the planets float over it. Shared by desktop and mobile. */}
      <div className="app-backdrop" aria-hidden="true" />
      <header className="app-header">
        <div className="brand-group">
          <div className="brand" aria-label="CryptoDUST market visualizer">
            <span className="brand-orbit" aria-hidden />
            <span>Crypto<span className="wordmark-dust">DUST</span></span>
          </div>
          <span className={`feed-status ${feedPill.box} ${feedPill.text}`} title={feed.title} role="status">
            <span className={feedPill.dot} />
            {feed.label}
          </span>
        </div>

        {!isMobile && <MarketSearch inputRef={searchRef} value={searchTerm} onSearch={searchMarket} />}

        <div className="header-actions">
          {!isMobile && (
            <>
              {highlightButton}
              <a className="action-button battlefield" href="/battlefield" target="_blank" rel="noopener" title="PulseChain Battlefield" aria-label="PulseChain Battlefield">
                <Swords size={17} /><span>Battlefield</span>
              </a>
              <span className="toolbar-divider" />
              <button className="icon-button" title="Refresh market data" aria-label="Refresh market data" onClick={() => window.location.reload()}>
                <RefreshCw size={17} />
              </button>
            </>
          )}
          {pushSupported && (
            <button
              onClick={togglePushAlerts}
              disabled={pushBusy}
              aria-pressed={pushEnabled}
              className="icon-button"
              title={pushEnabled
                ? 'Price alerts on: favorites notify at ±10% / 24h. Click to disable.'
                : 'Enable price alerts for your favorite coins (±10% / 24h)'}
              aria-label="Toggle price alerts"
            >
              {pushEnabled ? <BellRing size={18} /> : <Bell size={18} />}
            </button>
          )}
          {!isMobile && (
            <>
              <button className="icon-button" title="Create a multi-coin card" aria-label="Create a multi-coin card" onClick={openMultiCard}>
                <Layers size={18} />
              </button>
              <button className="action-button donate" title="Support the project with ETH" aria-label="Donate" onClick={() => setShowDonateModal(true)}>
                <Heart size={16} /><span>Donate</span>
              </button>
            </>
          )}
          <ToolMenu label="More tools and community links" className="more-menu" closeOnSelect trigger={<Menu size={20} />}>
            {isMobile && (
              <>
                {deferredPrompt && <button onClick={handleInstallClick}><Download />Install CryptoDUST</button>}
                <button onClick={() => window.location.reload()}><RefreshCw />Refresh market data</button>
                <button onClick={openMultiCard}><Layers />Create a multi-coin card</button>
                <button onClick={() => setShowDonateModal(true)}><Heart />Donate</button>
                <button onClick={() => setSelectedId('whales-on-pulse')}><img src="/wop.png" alt="" />Whales on Pulse</button>
              </>
            )}
            <div className="popover-title">Community</div>
            {EXTERNAL_LINKS.map(link => (
              <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">
                <img src={link.img} alt="" />{link.label}<ArrowUpRight className="ml-auto opacity-60" />
              </a>
            ))}
          </ToolMenu>
        </div>
      </header>

      {!isMobile && marketSummary}

      {/* The toolbar and page strip collapse together while keeping the main actions available. */}
      {!isMobile && pagesPanelExpanded && (
        <div className="view-toolbar tv-hide">
          <div className="view-options" role="group" aria-label="Planet view">
            {VIEWS.map(({ key, label, size, top, hint, icon: Icon }) => (
              <button
                key={key}
                onClick={() => { setSizeMetric(size); setTopLabel(top) }}
                title={hint}
                aria-label={label}
                aria-pressed={activeView === key}
              >
                <Icon size={15} /><span>{label}</span>
              </button>
            ))}
            <ToolMenu
              label="Custom planet view"
              className={activeView === 'custom' ? 'custom-view active' : 'custom-view'}
              trigger={<><SlidersHorizontal size={14} /><span>Custom</span><ChevronDown size={13} /></>}
            >
              <div className="popover-title">Planet size</div>
              <div className="option-grid">
                {(['change_24h', 'market_cap', 'volume', 'price', 'liquidity', 'ath'] as const).map(metric => (
                  <button key={metric} onClick={() => setSizeMetric(metric)} aria-pressed={sizeMetric === metric}>
                    {metric === 'change_24h' ? '24h %' : metric === 'market_cap' ? 'Market cap' : metric === 'ath' ? 'ATH' : metric.charAt(0).toUpperCase() + metric.slice(1)}
                  </button>
                ))}
              </div>
              <div className="popover-title">Top label</div>
              <div className="option-grid">
                {(['price', 'change_24h'] as const).map(label => (
                  <button key={label} onClick={() => setTopLabel(label)} aria-pressed={topLabel === label}>
                    {label === 'price' ? 'Price' : '24h %'}
                  </button>
                ))}
              </div>
            </ToolMenu>
          </div>

          <span className="toolbar-divider" />
          <MarketFilters active={activePreset} onChange={key => setActivePreset(activePreset === key ? null : key)} />
          <div className="view-actions">
            <button
              className="action-button whales"
              onClick={() => setSelectedId('whales-on-pulse')}
              aria-label="Whales on Pulse"
              title="Whales on Pulse — whale & dry powder leaderboard"
            >
              <img src="/wop.png" alt="" /><span>Whales on Pulse</span>
            </button>
            <ToolMenu label="Settings" className={performanceMode || physicsPaused ? 'settings active' : 'settings'} trigger={<Settings2 size={18} />}>
              <button onClick={() => setPhysicsPaused(!physicsPaused)} aria-pressed={physicsPaused}>
                {physicsPaused ? <Play /> : <Pause />}
                {physicsPaused ? 'Resume physics' : 'Pause physics'}
                <kbd className="kbd ml-auto">Space</kbd>
              </button>
              <button
                onClick={() => {
                  setPerformanceMode(prev => {
                    const next = !prev
                    try { localStorage.setItem('cryptodust_performance_mode', next ? '1' : '0') } catch { /* ignore */ }
                    return next
                  })
                }}
                aria-pressed={performanceMode}
              >
                <Gauge />
                {performanceMode ? 'Performance mode on' : 'Performance mode'}
              </button>
            </ToolMenu>
          </div>
        </div>
      )}

      {/* Main Area */}
      {/* Transparent, not bg-black — the space backdrop lives behind this area */}
      <div className="flex-1 relative overflow-hidden">
        {/* TV mode chrome: watermark + exit, floating over the planets */}
        {tvMode && (
          <>
            <div className="absolute bottom-4 left-4 z-[46] flex items-center gap-2 opacity-60 pointer-events-none select-none">
              <img src="/cryptodust-logo.png" alt="" className="w-6 h-6 object-contain" />
              <span className="text-sm font-semibold tracking-tight">Crypto<span className="wordmark-dust">DUST</span></span>
            </div>
            <button
              onClick={exitTvMode}
              className="absolute top-4 right-4 z-[46] flex items-center gap-1.5 px-3 h-8 rounded-xl bg-black/40 border border-white/15 text-white/60 hover:text-white text-xs backdrop-blur-md transition-colors"
              title="Exit TV mode"
            >
              <X className="w-3.5 h-3.5" /> Exit
            </button>
          </>
        )}
        {/* Desktop: Visualization with bubbles */}
        {!isMobile && (
          <Visualization 
            tokens={currentPageTokens} 
            selectedId={selectedId} 
            onSelect={handleSelect}
            favorites={favorites}
            highlightUntil={highlightUntil}
            sizeMetric={sizeMetric}
            topLabel={topLabel}
            paused={physicsPaused}
            planetScale={planetScale}
            isMobile={isMobile}
            topOffset={desktopTopOffset}
            performanceMode={performanceMode}
            marketTableOpen={isMarketOpen}
            emptyMessage={
              showTabLoader
                ? null // the TabLoading below is the explanation
                : waitingForCoins
                  ? 'Loading coins from CoinGecko…'
                  : 'No coins match the current filters'
            }
          />
        )}
        {/* Sits over the empty galaxy, under the tabs panel at z-45 so the
            reader can still move to another tab while this one is building. */}
        {!isMobile && showTabLoader && <TabLoading label={activePageDef.label} />}

        {!isMobile && (
          <div ref={pagesRef} className={`desktop-pages tv-hide ${pagesPanelExpanded ? '' : 'collapsed'}`}>
            {pagesPanelExpanded && (
              <>
                <MarketTabs pages={pageDefs} current={safePage} onChange={setCurrentPage} global={isGlobalScope} />
                {isGlobalScope ? (
                  <span className="scope-label">All pages · {currentPageTokens.length} results</span>
                ) : (
                  <TabLedger section={activeSection} bridge={hexBridge} className="desktop-ledger custom-scrollbar" />
                )}
              </>
            )}
            <button
              onClick={() => setPagesPanelExpanded(value => !value)}
              className="collapse-toolbar"
              title={pagesPanelExpanded ? 'Hide the toolbar for more planet space' : 'Show the toolbar'}
              aria-label={pagesPanelExpanded ? 'Hide the toolbar' : 'Show the toolbar'}
              aria-expanded={pagesPanelExpanded}
            >
              {pagesPanelExpanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
            </button>
          </div>
        )}

        {isMobile && (
          <div className="mobile-market custom-scrollbar">
            {marketSummary}
            <div className="mobile-search">
              <MarketSearch value={searchTerm} onSearch={searchMarket} />
              {highlightButton}
            </div>
            <MarketTabs pages={pageDefs} current={safePage} onChange={setCurrentPage} global={isGlobalScope} mobile />
            <MarketFilters active={activePreset} onChange={setActivePreset} />

            {portfolio}
            {isGlobalScope ? (
              <div className="scope-label">{currentPageTokens.length} results across all pages</div>
            ) : (
              <TabLedger section={activeSection} bridge={hexBridge} className="mobile-ledger flex-wrap gap-y-1" />
            )}

            <div className="coin-list">
              <div className="coin-columns" aria-hidden>
                <span>#</span><span>Coin</span><span>Price</span><span>24h</span>
              </div>
              {currentPageTokens.map((coin, index) => {
                const change = coin.price_change_percentage_24h || 0
                const rising = change >= 0
                const highlight = highlightUntil > Date.now() && Math.abs(change) > 6
                const valuation = valuationFor(coin)
                const favorite = favorites.includes(coin.id)
                return (
                  <button
                    key={coin.id}
                    className={`coin-row ${rising ? 'rising' : 'falling'} ${highlight ? 'highlight' : ''} ${change > 60 ? 'extreme' : ''}`}
                    onClick={() => handleSelect(coin.id)}
                    aria-expanded={selectedId === coin.id}
                  >
                    <span className="coin-rank">{(isGlobalScope ? 0 : activePageDef.start) + index + 1}</span>
                    <span className="coin-identity">
                      {coin.image ? (
                        <img src={coin.image} alt="" loading="lazy" />
                      ) : (
                        <span className="coin-placeholder">{coin.symbol.slice(0, 1)}</span>
                      )}
                      <span className="min-w-0">
                        <span className="flex items-center gap-1">
                          <strong className="truncate">{coin.symbol}</strong>
                          {favorite && <Star aria-label="Favorite" size={12} fill="currentColor" className="text-amber-400 shrink-0" />}
                        </span>
                        <small className="block truncate">{coin.name}</small>
                      </span>
                    </span>
                    <span className="coin-price">
                      <strong>{formatPrice(coin.current_price)}</strong>
                      <small data-valuation={valuation.label}>{valuation.label} {valuation.value}</small>
                    </span>
                    <span className="coin-change">
                      {change > 0 ? '+' : ''}{change.toFixed(1)}%
                    </span>
                  </button>
                )
              })}
            </div>
            {showTabLoader && <TabLoading label={activePageDef.label} compact />}
            {currentPageTokens.length === 0 && !waitingForCoins && !showTabLoader && (
              <div className="text-center py-10 px-6 text-sm text-slate-400">
                {activePreset === 'favorites' && favorites.length === 0 ? 'Star a coin to see it here' : 'No coins match your filters'}
                <button
                  onClick={() => { searchMarket(''); setActivePreset(null) }}
                  className="block mx-auto py-3 text-[#67f6ff]"
                >
                  Reset filters
                </button>
              </div>
            )}
          </div>
        )}

        {/* Mobile Bottom Sheet — Keep identification and close controls reachable while long coin details scroll. */}
        {isMobile && selectedCoin && (
          <section
            key={selectedCoin.id}
            aria-label={`${selectedCoin.name} details`}
            className="sheet-in fixed inset-x-0 bottom-0 z-[70] overflow-y-auto overscroll-contain scroll-pt-20 rounded-t-3xl border-t border-white/15 bg-[#0d111d] px-4 shadow-[0_-16px_50px_rgba(0,0,0,0.55)]"
            style={{
              maxHeight: 'calc(100dvh - env(safe-area-inset-top) - 16px)',
              paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
              paddingLeft: 'max(16px, env(safe-area-inset-left))',
              paddingRight: 'max(16px, env(safe-area-inset-right))',
            }}
          >
            <div className="sticky top-0 z-10 -mx-4 mb-4 border-b border-white/10 bg-[#0d111d] px-4 pt-2 pb-3">
              <div aria-hidden="true" className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-white/20" />
              <div className="flex items-center gap-2">
                {selectedCoin.image && (
                  <div className={`planet-logo mr-1 h-10 w-10 ${(selectedCoin.price_change_percentage_24h || 0) >= 0 ? 'up' : 'down'}`}>
                    <img src={selectedCoin.image} alt="" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-semibold leading-tight tracking-tight">{selectedCoin.symbol}</div>
                  <div className="truncate text-[13px] text-[#99a6bd]">{selectedCoin.name}</div>
                </div>
                {!isWhales && (
                  <button
                    onClick={() => toggleFavorite(selectedCoin.id)}
                    aria-pressed={favorites.includes(selectedCoin.id)}
                    className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-[#c3cede] active:bg-white/10 aria-pressed:border-amber-400/25 aria-pressed:bg-amber-400/10 aria-pressed:text-amber-300"
                  >
                    <Star className="h-[18px] w-[18px]" fill={favorites.includes(selectedCoin.id) ? 'currentColor' : 'none'} aria-hidden="true" />
                    <span className="sr-only min-[400px]:not-sr-only">{favorites.includes(selectedCoin.id) ? 'Favorited' : 'Favorite'}</span>
                  </button>
                )}
                <button
                  onClick={() => setSelectedId(null)}
                  aria-label="Close"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/85 active:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {!isWhales && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[28px] font-bold tabular-nums tracking-[-1px] leading-tight">
                  {formatPrice(selectedCoin.current_price)}
                </div>
                <span
                  className={`rounded-[10px] border px-2.5 py-1 text-[13px] font-semibold tabular-nums ${
                    (selectedCoin.price_change_percentage_24h || 0) >= 0
                      ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300'
                      : 'border-red-400/20 bg-red-400/10 text-red-300'
                  }`}
                >
                  {(selectedCoin.price_change_percentage_24h || 0) >= 0 ? '\u25b2' : '\u25bc'} {Math.abs(selectedCoin.price_change_percentage_24h || 0).toFixed(2)}%
                  <span className="ml-1.5 text-[10px] font-medium">24H</span>
                </span>
              </div>
            )}

            {/* Card publishing row — its own line so it never crowds the coin name */}
            {!isWhales && (
              <div className="mb-4 flex items-center gap-1.5">
                <span className="sr-only mr-0.5 text-[10px] font-semibold tracking-widest text-[#99a6bd] min-[380px]:not-sr-only">CARD</span>
                <div className="flex shrink-0 rounded-xl bg-white/5 ring-1 ring-inset ring-white/10">
                  {(['24h', '30d'] as CardPeriod[]).map(pd => (
                    <button
                      key={pd}
                      onClick={() => pickCardPeriod(pd)}
                      aria-pressed={cardPeriod === pd}
                      className={`h-11 w-11 rounded-xl text-[11px] font-semibold ${cardPeriod === pd ? 'bg-[#67f6ff] text-[#0d111d]' : 'text-[#c3cede]'}`}
                    >
                      {pd === '24h' ? '24H' : '30D'}
                    </button>
                  ))}
                </div>
                <button
                  onClick={async () => shareCoinCard(await withHistory(selectedCoin), cardPeriod)}
                  aria-label="Share this coin"
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#67f6ff]/25 bg-[#67f6ff]/10 text-xs font-semibold text-[#67f6ff] active:bg-[#67f6ff]/20"
                >
                  <Share2 className="w-4 h-4" /> Share
                </button>
                <button
                  onClick={copyCard}
                  aria-label="Copy the card image"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/85 active:bg-white/10"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  onClick={async () => downloadCoinCard(await withHistory(selectedCoin), cardPeriod)}
                  aria-label="Download the card"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/85 active:bg-white/10"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            )}

            {!isWhales && favorites.includes(selectedCoin.id) && (
              <div className="mb-4 grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs">
                <label htmlFor="mobile-holdings" className="text-[#99a6bd]">My holdings</label>
                <input
                  id="mobile-holdings"
                  inputMode="decimal"
                  type="number"
                  step="any"
                  min="0"
                  placeholder="0"
                  className="h-11 min-w-0 rounded-lg border border-white/15 bg-black/30 px-2 text-right text-base tabular-nums focus:border-[#67f6ff] focus:outline-none"
                  value={holdings[selectedCoin.id] || ''}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value)
                    updateHolding(selectedCoin.id, isFinite(val) ? val : 0)
                  }}
                />
                <span className="max-w-[5rem] truncate text-[#99a6bd]">{selectedCoin.symbol}</span>
                {holdings[selectedCoin.id] > 0 && selectedCoin.current_price && (
                  <span className="col-span-3 text-right font-semibold tabular-nums text-emerald-400">
                    ${(holdings[selectedCoin.id] * selectedCoin.current_price).toFixed(2)}
                  </span>
                )}
              </div>
            )}

            {!isWhales && (
              <>
                {/* Momentum chips — same language as desktop */}
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {([['1H', selectedCoin.price_change_percentage_1h], ['24H', selectedCoin.price_change_percentage_24h], ['7D', selectedCoin.price_change_percentage_7d], ['30D', selectedCoin.price_change_percentage_30d], ['1Y', selectedCoin.price_change_percentage_1y]] as Array<[string, number | undefined]>)
                    .filter(([, v]) => v !== undefined && v !== null)
                    .map(([label, v]) => {
                      const val = v as number
                      const hot = Math.abs(val) >= 10
                      return (
                        <div key={label} className={`flex-auto rounded-[10px] border border-white/10 px-1 py-2 text-center ${hot ? (val >= 0 ? 'bg-emerald-400/10' : 'bg-red-400/10') : 'bg-white/[0.04]'}`}>
                          <div className="mb-0.5 text-[10px] font-medium tracking-wide text-[#99a6bd]">{label}</div>
                          <div className={`text-[11px] font-semibold tabular-nums min-[375px]:text-xs ${val >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {val >= 0 ? '+' : ''}{Math.abs(val) >= 100 ? Math.round(val) : val.toFixed(1)}%
                          </div>
                        </div>
                      )
                    })}
                </div>

                {/* Today's low-high position */}
                {(selectedCoin.high_24h ?? 0) > (selectedCoin.low_24h ?? 0) && (selectedCoin.low_24h ?? 0) > 0 && (
                  <div className="mb-4">
                    <div className="mb-2 text-[10px] font-medium tracking-widest text-[#99a6bd]">24H RANGE</div>
                    <div className="meter-bar range">
                      <div
                        className="meter-dot"
                        style={{ left: `${Math.min(98, Math.max(2, ((selectedCoin.current_price - (selectedCoin.low_24h as number)) / ((selectedCoin.high_24h as number) - (selectedCoin.low_24h as number))) * 100))}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-[#99a6bd] mt-2 tabular-nums">
                      <span>L {formatPrice(selectedCoin.low_24h)}</span>
                      <span>H {formatPrice(selectedCoin.high_24h)}</span>
                    </div>
                  </div>
                )}

                {/* Everything below was desktop-only until now. The phone sheet
                    was reading the same coin from the same data and showing less
                    of it, which is backwards: the phone is where people actually
                    look a coin up. */}
                {(selectedCoin.ath ?? 0) > 0 && (
                  <div className="mb-4">
                    <div className="flex justify-between mb-2 text-[10px] font-medium tracking-widest text-[#99a6bd]">
                      <span>FROM ATH</span>
                      <span className="tabular-nums">{(selectedCoin.ath_change_percentage ?? 0).toFixed(1)}%</span>
                    </div>
                    <div className="meter-bar track">
                      <div className="meter-fill" style={{ width: `${Math.min(100, Math.max(2, (selectedCoin.current_price / (selectedCoin.ath as number)) * 100))}%` }} />
                    </div>
                    <div className="flex justify-between text-[11px] text-[#99a6bd] mt-2 tabular-nums">
                      <span>{formatPrice(selectedCoin.ath)} peak</span>
                      <span>{selectedCoin.ath_date ? new Date(selectedCoin.ath_date).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : ''}</span>
                    </div>
                  </div>
                )}
                <CoinPriceChart
                  coin={selectedCoin}
                  height={52}
                  wrapperClass="mb-4 pt-3 border-t border-white/[0.07]"
                />
              </>
            )}

            {/* Stats Grid (hidden for Whales on Pulse) — mirrors the desktop Details
                panel: real market cap when a source has one, honestly-labelled FDV
                when only a fully diluted figure exists, DEX liquidity when known. */}
            {!isWhales && (
              <div className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px] tabular-nums">
                {(selectedCoin.market_cap ?? 0) > 0 ? (
                  <div className="flex flex-col gap-1 border-b border-white/10 pb-2">
                    <span className="text-[#99a6bd]">Market Cap</span>
                    <span className="text-sm font-semibold">{formatMarketValue(selectedCoin.market_cap)}</span>
                  </div>
                ) : (selectedCoin.fdv ?? 0) > 0 ? (
                  <div className="flex flex-col gap-1 border-b border-amber-500/20 pb-2">
                    <span className="text-amber-400/80">FDV</span>
                    <span className="text-sm font-semibold">{formatMarketValue(selectedCoin.fdv)}</span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1 border-b border-white/10 pb-2">
                    <span className="text-[#99a6bd]">Market Cap</span>
                    <span className="font-medium text-[#99a6bd]"></span>
                  </div>
                )}
                <div className="flex flex-col gap-1 border-b border-white/10 pb-2">
                  <span className="text-[#99a6bd]">24h Volume</span>
                  <span className="text-sm font-semibold">{formatMarketValue(selectedCoin.total_volume)}</span>
                </div>
                {(selectedCoin.liquidity ?? 0) > 0 && (
                  <div className="col-span-2 flex flex-wrap justify-between gap-1 border-b border-cyan-500/20 pb-2">
                    <span className="text-[#67f6ff]/80">DEX Liquidity</span>
                    <span className="text-sm font-semibold">
                      {formatMarketValue(selectedCoin.liquidity)}
                      <span className="ml-1.5 text-[9px] text-[#99a6bd] uppercase">{selectedCoin.dexSource || 'dex'}</span>
                    </span>
                  </div>
                )}
                {selectedCoin.price_change_percentage_1h !== undefined && (
                  <div className="col-span-2 flex justify-between border-b border-white/10 pb-2">
                    <span className="text-[#99a6bd]">1h Change</span>
                    <span className={`font-medium ${ (selectedCoin.price_change_percentage_1h || 0) >= 0 ? 'text-emerald-400' : 'text-red-400' }`}>
                      {(selectedCoin.price_change_percentage_1h || 0) > 0 ? '+' : ''}{(selectedCoin.price_change_percentage_1h || 0).toFixed(2)}%
                    </span>
                  </div>
                )}
                <Provenance coin={selectedCoin} compact />
                <FlowPanel
                  compact
                  flow={selectedCoin.flow}
                  change24h={selectedCoin.price_change_percentage_24h}
                  dexSource={selectedCoin.flowSource}
                  poolShare={selectedCoin.flowPoolShare}
                />
              </div>
            )}

            {isWhales && (
              <div className="text-sm text-[#99a6bd] mb-4">Featured PulseChain whale + dry powder tracker.</div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col gap-2">
              {/* Whales link ONLY for the "Whales on Pulse" planet details (never for regular planets, even on PulseChain tab).
                  The entry itself is only injected when the PulseChain tab is active. */}
              {(isWhales && selectedCoin && selectedCoin.id === 'whales-on-pulse') ? (
                <a
                  href="https://whalesonpulse.com/?sort=change&dir=desc&chain=all"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full rounded-xl bg-[#67f6ff] px-2 py-3 text-center text-sm font-semibold text-[#0d111d] active:bg-cyan-300"
                >
                  🌊 Open Whales on Pulse Leaderboard →
                </a>
              ) : (
                <div className="grid grid-cols-1 gap-2 min-[365px]:grid-cols-2">
                  <button
                    onClick={() => setShowRampModal(true)}
                    className="min-h-11 rounded-xl bg-emerald-400 px-1 py-2.5 text-[13px] font-semibold text-[#0d111d] active:bg-emerald-300"
                  >
                    Buy with RampNow
                  </button>
                  <button
                    onClick={() => {
                      const url = 'https://exchange.mercuryo.io/';
                      window.open(url, '_blank');
                    }}
                    className="min-h-11 rounded-xl bg-blue-600 px-1 py-2.5 text-[13px] font-semibold text-white active:bg-blue-500"
                  >
                    Buy with Mercuryo
                  </button>
                </div>
              )}
              <button
                onClick={() => setSelectedId(null)}
                className="min-h-11 w-full rounded-xl border border-white/10 bg-white/5 text-sm font-medium active:bg-white/10"
              >
                Close
              </button>
            </div>
          </section>
        )}

        {/* Details Panel - Opens automatically when you select a planet.
            Hidden on mobile to not block the visualization. */}
        {!isMobile && selectedCoin && (
          <div
            className={`${(selectedCoin.price_change_percentage_24h || 0) >= 0 ? 'panel-up' : 'panel-down'} pop-in absolute right-4 z-50 w-[336px] overflow-y-auto overflow-x-hidden coin-panel custom-scrollbar hidden md:block backdrop-blur-2xl`}
            style={{ top: desktopTopOffset + 12, maxHeight: `calc(100% - ${desktopTopOffset + 24}px)` }}
          >
            <div
              className="relative px-5 pt-4 pb-4 border-b border-white/[0.07] overflow-hidden"
              style={{ background: `radial-gradient(340px 160px at 80% -30%, ${(selectedCoin.price_change_percentage_24h || 0) >= 0 ? 'rgba(74,222,128,0.15)' : 'rgba(248,113,113,0.13)'}, transparent 70%)` }}
            >
              <div className="hero-stars" />
              <div className="relative flex items-center gap-3">
                {selectedCoin.image && (
                  <div className={`planet-logo w-[52px] h-[52px] ${(selectedCoin.price_change_percentage_24h || 0) >= 0 ? 'up' : 'down'}`}>
                    <img src={selectedCoin.image} alt="" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-xl tracking-tight truncate" title={selectedCoin.symbol}>{selectedCoin.symbol}</span>
                    {/* Skip the chain badge when it just repeats the coin name (BTC → "Bitcoin") */}
                    {!isWhales && getBlockchain(selectedCoin).toLowerCase() !== selectedCoin.name.toLowerCase() && (
                      <span className="shrink-0 text-[9px] px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/10 text-[#9ca3af] font-medium">
                        {getBlockchain(selectedCoin)}
                      </span>
                    )}
                  </div>
                  <div className="text-[13px] text-[#9ca3af] truncate">{selectedCoin.name}</div>
                </div>

                {!isWhales && (
                  <button
                    onClick={() => toggleFavorite(selectedCoin.id)}
                    className="text-2xl leading-none transition-transform hover:scale-110 active:scale-90 flex-shrink-0"
                    title={favorites.includes(selectedCoin.id) ? 'Remove from favorites' : 'Add to favorites'}
                  >
                    {favorites.includes(selectedCoin.id) ? <span className="text-amber-400">★</span> : <span className="text-white/35">☆</span>}
                  </button>
                )}
                <button
                  onClick={() => setSelectedId(null)}
                  aria-label="Close details"
                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-[#6b7280] hover:text-white transition-colors flex-shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {!isWhales && (
                <div className="relative flex items-end justify-between gap-2 mt-3.5">
                  <div className="font-extrabold tabular-nums text-[30px] tracking-[-1px] leading-none truncate">
                    {formatPrice(selectedCoin.current_price)}
                  </div>
                  <span
                    className={`text-[13px] font-bold tabular-nums px-2.5 py-1 rounded-[10px] flex-shrink-0 text-[#04131a] ${
                      (selectedCoin.price_change_percentage_24h || 0) >= 0
                        ? 'bg-gradient-to-br from-emerald-400 to-emerald-500 shadow-[0_3px_12px_-3px_rgba(74,222,128,0.7)]'
                        : 'bg-gradient-to-br from-red-400 to-red-500 shadow-[0_3px_12px_-3px_rgba(248,113,113,0.7)]'
                    }`}
                  >
                    {(selectedCoin.price_change_percentage_24h || 0) >= 0 ? '\u25b2' : '\u25bc'} {Math.abs(selectedCoin.price_change_percentage_24h || 0).toFixed(2)}%
                  </span>
                </div>
              )}

              {!isWhales && (
                <div className="relative flex items-center gap-1.5 mt-3">
                  <span className="text-[9px] tracking-[1.2px] text-[#6b7280] font-semibold mr-1">CARD</span>
                  <div className="flex rounded-lg overflow-hidden border border-white/15 flex-shrink-0" title="Card timeframe: 24 hours or 30 days">
                    {(['24h', '30d'] as CardPeriod[]).map(pd => (
                      <button
                        key={pd}
                        onClick={() => pickCardPeriod(pd)}
                        className={`px-2 h-7 text-[9px] font-bold ${cardPeriod === pd ? 'bg-[#67f6ff] text-black' : 'bg-white/[0.05] text-white/60 hover:text-white'}`}
                      >
                        {pd === '24h' ? '24H' : '30D'}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={copyCard}
                    aria-label="Copy the card image"
                    title="Copy the card image, then paste it into any post (Ctrl+V)"
                    className="h-7 px-2.5 flex items-center gap-1.5 rounded-lg bg-white/[0.06] border border-white/15 text-white/85 hover:bg-white/15 transition-colors text-[10px] font-semibold"
                  >
                    <Copy className="w-3 h-3" /> Copy
                  </button>
                  <button
                    onClick={async () => downloadCoinCard(await withHistory(selectedCoin), cardPeriod)}
                    aria-label="Download the card as PNG"
                    title="Download the card as a PNG image"
                    className="h-7 px-2.5 flex items-center gap-1.5 rounded-lg bg-[#67f6ff]/10 border border-[#67f6ff]/25 text-[#67f6ff] hover:bg-[#67f6ff]/20 transition-colors text-[10px] font-semibold"
                  >
                    <Download className="w-3 h-3" /> PNG
                  </button>
                </div>
              )}
            </div>

            <div className="p-5">
              {/* Holdings for this favorite. Amounts feed the live portfolio total in the filter bar. */}
              {favorites.includes(selectedCoin.id) && (
                <div className="mb-4 flex items-center gap-2 text-xs px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
                  <span className="text-white/50 flex-shrink-0">Holdings</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="flex-1 min-w-0 bg-black/40 border border-white/15 rounded-lg px-2 py-1 text-right text-sm tabular-nums focus:outline-none focus:border-[#67f6ff]"
                    value={holdings[selectedCoin.id] || ''}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value)
                      updateHolding(selectedCoin.id, isFinite(val) ? val : 0)
                    }}
                    placeholder="0"
                  />
                  <span className="text-white/60 flex-shrink-0">{selectedCoin.symbol}</span>
                  {holdings[selectedCoin.id] > 0 && selectedCoin.current_price && (
                    <span className="text-emerald-400 text-[11px] font-semibold tabular-nums flex-shrink-0">
                      ${(holdings[selectedCoin.id] * selectedCoin.current_price).toFixed(2)}
                    </span>
                  )}
                </div>
              )}

              <div className="space-y-3 text-sm">
                {!isWhales && (
                  <>
                    {/* Momentum: every horizon we already fetch, finally visible */}
                    <div className="flex gap-1.5">
                      {([['1H', selectedCoin.price_change_percentage_1h], ['24H', selectedCoin.price_change_percentage_24h], ['7D', selectedCoin.price_change_percentage_7d], ['30D', selectedCoin.price_change_percentage_30d], ['1Y', selectedCoin.price_change_percentage_1y]] as Array<[string, number | undefined]>)
                        .filter(([, v]) => v !== undefined && v !== null)
                        .map(([label, v]) => {
                          const val = v as number
                          const hot = Math.abs(val) >= 10
                          return (
                            <div key={label} className={`mo-chip ${hot ? (val >= 0 ? 'hot-up' : 'hot-down') : ''}`}>
                              <div className="mo-t">{label}</div>
                              <div className={`mo-v ${val >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                {val >= 0 ? '+' : ''}{Math.abs(val) >= 100 ? Math.round(val) : val.toFixed(1)}%
                              </div>
                            </div>
                          )
                        })}
                    </div>

                    {/* Where the price sits inside today's low-high range */}
                    {(selectedCoin.high_24h ?? 0) > (selectedCoin.low_24h ?? 0) && (selectedCoin.low_24h ?? 0) > 0 && (
                      <div className="pt-1">
                        <div className="text-[9px] text-[#6b7280] tracking-[0.8px] mb-1.5">24H RANGE</div>
                        <div className="meter-bar range">
                          <div
                            className="meter-dot"
                            style={{ left: `${Math.min(98, Math.max(2, ((selectedCoin.current_price - (selectedCoin.low_24h as number)) / ((selectedCoin.high_24h as number) - (selectedCoin.low_24h as number))) * 100))}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] text-[#9ca3af] mt-1.5 tabular-nums">
                          <span>L {formatPrice(selectedCoin.low_24h)}</span>
                          <span>H {formatPrice(selectedCoin.high_24h)}</span>
                        </div>
                      </div>
                    )}

                    {/* Distance from the all-time high */}
                    {(selectedCoin.ath ?? 0) > 0 && (
                      <div className="pt-1">
                        <div className="flex justify-between text-[9px] text-[#6b7280] tracking-[0.8px] mb-1.5">
                          <span>FROM ATH</span>
                          <span className="tabular-nums">{(selectedCoin.ath_change_percentage ?? 0).toFixed(1)}%</span>
                        </div>
                        <div className="meter-bar track">
                          <div className="meter-fill" style={{ width: `${Math.min(100, Math.max(2, (selectedCoin.current_price / (selectedCoin.ath as number)) * 100))}%` }} />
                        </div>
                        <div className="flex justify-between text-[10px] text-[#9ca3af] mt-1.5 tabular-nums">
                          <span>{formatPrice(selectedCoin.ath)} peak</span>
                          <span>{selectedCoin.ath_date ? new Date(selectedCoin.ath_date).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : ''}</span>
                        </div>
                      </div>
                    )}
                    <CoinPriceChart coin={selectedCoin} width={288} height={56} />

                    {/* Market cap when it is a real circulating figure. For most PulseChain
                        tokens no source has circulating supply, so DexScreener's fully
                        diluted value is shown under its own name instead of being passed
                        off as a market cap. */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {(selectedCoin.market_cap ?? 0) > 0 ? (
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-2">
                          <div className="text-[9px] text-[#6b7280] tracking-[0.8px] mb-0.5">MARKET CAP</div>
                          <div className="font-semibold tabular-nums text-[13px]">
                            {formatMarketValue(selectedCoin.market_cap)}
                          </div>
                        </div>
                      ) : (selectedCoin.fdv ?? 0) > 0 ? (
                        <div
                          className="rounded-xl bg-amber-500/[0.06] border border-amber-500/20 px-3 py-2"
                          title="Fully diluted valuation (total supply × price). No source publishes a circulating supply for this token, so this is not a market cap."
                        >
                          <div className="text-[9px] text-amber-400/80 tracking-[0.8px] mb-0.5">FDV</div>
                          <div className="font-semibold tabular-nums text-[13px]">
                            {formatMarketValue(selectedCoin.fdv)}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-2">
                          <div className="text-[9px] text-[#6b7280] tracking-[0.8px] mb-0.5">MARKET CAP</div>
                          <div className="font-semibold tabular-nums text-[13px] text-[#6b7280]"></div>
                        </div>
                      )}

                      <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-2">
                        <div className="text-[9px] text-[#6b7280] tracking-[0.8px] mb-0.5">24H VOLUME</div>
                        <div className="font-semibold tabular-nums text-[13px]">
                          {formatMarketValue(selectedCoin.total_volume)}
                        </div>
                      </div>

                      {(selectedCoin.liquidity ?? 0) > 0 && (
                        <div
                          className="col-span-2 rounded-xl bg-cyan-500/[0.05] border border-cyan-500/20 px-3 py-2 flex items-center justify-between"
                          title={`Total USD liquidity in the deepest pool${selectedCoin.dexSource ? ` on ${selectedCoin.dexSource}` : ''}`}
                        >
                          <div>
                            <div className="text-[9px] text-[#67f6ff]/80 tracking-[0.8px] mb-0.5">DEX LIQUIDITY</div>
                            <div className="font-semibold tabular-nums text-[13px]">
                              {formatMarketValue(selectedCoin.liquidity)}
                            </div>
                          </div>
                          <span className="text-[9px] text-[#6b7280] uppercase tracking-wide">
                            {selectedCoin.dexSource || 'dexscreener'}
                          </span>
                        </div>
                      )}

                      <Provenance coin={selectedCoin} />
                      <FlowPanel
                        flow={selectedCoin.flow}
                        change24h={selectedCoin.price_change_percentage_24h}
                        dexSource={selectedCoin.flowSource}
                        poolShare={selectedCoin.flowPoolShare}
                      />
                    </div>

                    <a
                      href={coinSourceLink(selectedCoin).url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-1 text-[11px] text-[#67f6ff]/80 hover:text-[#67f6ff] transition-colors"
                    >
                      {coinSourceLink(selectedCoin).label}
                      <ArrowUpRight className="w-3 h-3" />
                    </a>
                  </>
                )}

                {isWhales && (
                  <div className="text-sm text-[#9ca3af] py-1 border-t border-white/10">
                    Featured PulseChain ecosystem link. Track the biggest dry powder holders and whale movements.
                  </div>
                )}

                {activePageDef.key === 'pulsechain' && !isWhales && (selectedCoin.market_cap ?? 0) <= 0 && (
                  <div className="text-[10px] text-violet-400/60 pt-1">
                    No source publishes circulating supply for this token, so FDV (total supply × price) is shown instead.
                  </div>
                )}
              </div>

              {/* Buy Buttons - Desktop only (hidden for the special Whales on Pulse planet) */}
              <div className="mt-4 pt-4 border-t border-white/10 space-y-3">
                {/* Whales on Pulse link button ONLY appears in the "Whales on Pulse" planet's details.
                    Regular planets (even in PulseChain tab) always get the normal Ramp/Mercuryo buttons.
                    The entry only exists when activePreset === 'pulsechain'. */}
                {(isWhales && selectedCoin && selectedCoin.id === 'whales-on-pulse') ? (
                  <a
                    href="https://whalesonpulse.com/?sort=change&dir=desc&chain=all"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-cyan-300 hover:from-sky-300 hover:to-cyan-200 text-black font-semibold text-sm text-center active:scale-[0.985] transition-all shadow-[0_0_18px_rgba(103,232,249,0.35)]"
                  >
                    🌊 View Whales Leaderboard on WhalesOnPulse →
                  </a>
                ) : (
                  <>
                    <button
                      onClick={() => setShowRampModal(true)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black font-semibold text-sm transition-all active:scale-[0.985]"
                    >
                      <span>Buy with RampNow</span>
                      <span className="text-xs opacity-75">→</span>
                    </button>

                    <button
                      onClick={() => {
                        const url = 'https://exchange.mercuryo.io/';
                        window.open(url, '_blank');
                      }}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-400 hover:to-indigo-400 text-white font-semibold text-sm transition-all active:scale-[0.985]"
                    >
                      <span>Buy with Mercuryo</span>
                      <span className="text-xs opacity-75">→</span>
                    </button>

                    <p className="text-[10px] text-center text-[#6b7280]">
                      Card • Bank • Apple Pay • Low fees
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-black/40 border-t border-[#25252f] text-[10px] text-[#6b7280]">
              Click the star to favorite • Drag the planet to fling it
              <span className="mx-2 text-amber-500/60">•</span>
              <button 
                onClick={() => setShowDonateModal(true)} 
                className="text-amber-400 hover:text-amber-300 underline-offset-2 hover:underline transition-colors"
              >
                Support the project
              </button>
            </div>
          </div>
        )}
      </div>

      <footer className="market-footer tv-hide">
        <button
          className="table-toggle"
          onClick={() => setIsMarketOpen(!isMarketOpen)}
          aria-expanded={isMarketOpen}
          aria-controls={isMarketOpen ? 'market-table-drawer' : undefined}
        >
          <Table2 size={17} />
          Market table
          <span>{currentPageTokens.length}</span>
          <ChevronUp size={15} />
        </button>
        <MoveBalance coins={currentPageTokens} />

        {!isMobile && (
          <>
            {portfolio || (
              <div className="shortcut-strip">
                <MousePointer2 size={13} />Drag to fling
                <kbd className="kbd">← →</kbd> Select
                <kbd className="kbd">H</kbd> Highlight
                <kbd className="kbd">F</kbd> Favorites
                <kbd className="kbd">Esc</kbd> Deselect
              </div>
            )}
            <div className="canvas-actions">
              <button
                onClick={() => setPhysicsPaused(!physicsPaused)}
                className="pause-button"
                aria-pressed={physicsPaused}
                title="Pause or resume the physics simulation (Space)"
              >
                {physicsPaused ? <Play size={15} /> : <Pause size={15} />}
                {physicsPaused ? 'Resume' : 'Pause'}
                <kbd className="kbd">Space</kbd>
              </button>
              <span className="toolbar-divider" />
              <button
                onClick={enterTvMode}
                className="icon-button"
                title="TV mode — fullscreen ambient view, pages rotate every 45s (Esc to exit)"
                aria-label="Enter TV mode"
              >
                <Tv size={17} />
              </button>
              <button
                onClick={() => {
                  const canvas = compositeCanvas()
                  if (canvas) {
                    const link = document.createElement('a')
                    link.download = `cryptodust-${new Date().toISOString().slice(0, 10)}.png`
                    link.href = canvas.toDataURL('image/png')
                    link.click()
                  }
                }}
                className="icon-button"
                title="Download the visualization as PNG"
                disabled={!currentPageTokens.length}
                aria-label="Download the visualization as PNG"
              >
                <Download size={17} />
              </button>
              <button
                onClick={() => {
                  const canvas = compositeCanvas()
                  if (!canvas) return
                  canvas.toBlob(async (blob) => {
                    if (!blob) return
                    try {
                      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
                      setCopiedCanvas(true)
                      setTimeout(() => setCopiedCanvas(false), 1800)
                    } catch {
                      /* clipboard blocked — the download button above still works */
                    }
                  })
                }}
                className="icon-button"
                title="Copy the visualization to clipboard"
                disabled={!currentPageTokens.length}
                aria-label="Copy the visualization to clipboard"
              >
                {copiedCanvas ? <Check size={17} className="text-emerald-400" /> : <Copy size={17} />}
              </button>
            </div>
          </>
        )}
      </footer>

      {/* Slide-up Market Drawer */}
      {isMarketOpen && (
        <section
          id="market-table-drawer"
          aria-labelledby="market-table-title"
          className="market-drawer fixed bottom-0 inset-x-0 z-[60] flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 py-2.5 border-b border-white/10 shrink-0">
            <div className="min-w-0">
              <h2 id="market-table-title" className="font-semibold tracking-tight">Market table</h2>
              <div className="text-[11px] text-[#99a6bd] tabular-nums" role="status">
                {isGlobalScope
                  ? activePreset === 'favorites' ? 'All favorites' : 'All markets'
                  : activePageDef.key ? activePageDef.label : `Ranks ${activePageDef.label}`}
                {' · '}{showTabLoader ? 'Loading' : `${currentPageTokens.length} of ${filteredTokens.length} shown`}
              </div>
            </div>

            <div className="flex items-center gap-x-3">
              {selectedCoin && (
                <div className="hidden sm:flex items-center gap-x-2 text-sm pl-3 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-[#67f6ff] font-medium max-w-32 truncate">{selectedCoin.symbol}</span>
                  <span className={(selectedCoin.price_change_percentage_24h || 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                    {(selectedCoin.price_change_percentage_24h || 0) > 0 ? '+' : ''}{(selectedCoin.price_change_percentage_24h || 0).toFixed(1)}%
                  </span>
                  <button
                    onClick={() => toggleFavorite(selectedCoin.id)}
                    className="market-star"
                    aria-label={`Favorite ${selectedCoin.name}`}
                    aria-pressed={favorites.includes(selectedCoin.id)}
                  >
                    <Star size={17} />
                  </button>
                </div>
              )}

              <button
                onClick={() => setIsMarketOpen(false)}
                aria-label="Close market table"
                className="flex items-center gap-2 px-3 h-10 text-xs font-medium rounded-xl border border-white/10 hover:bg-white/10 text-white/80 hover:text-white transition-colors"
              >
                <span className="hidden sm:inline">Close</span>
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Keep the search visible while the filters and rows scroll together. */}
          {isMobile && (
            <div className="relative my-2">
              <input
                type="text"
                placeholder="Search table…"
                aria-label="Search table"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value)
                  setCurrentPage(0)
                }}
                className="w-full bg-black/20 border border-white/10 rounded-xl px-10 h-11 text-base placeholder:text-[#99a6bd] focus:outline-none focus:border-[#67f6ff]"
              />
              <Search className="absolute left-3.5 top-3.5 w-4 h-4 text-[#99a6bd] pointer-events-none" />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear table search"
                  className="absolute top-0 right-0 grid place-items-center w-11 h-11 text-[#99a6bd]"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-auto overscroll-contain text-sm custom-scrollbar">
            <div className={isMobile ? 'grid grid-cols-4 gap-1 mb-2' : 'hidden'}>
              {[
                { label: 'Big Movers', key: null }, // reuse highlight
                { label: 'Gainers', key: 'gainers' },
                { label: 'PulseChain', key: 'page:pulsechain' },
                { label: 'Favorites', key: 'favorites' },
              ].map((f, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    if (f.key === null) {
                      highlightBigMovers()
                    } else if (f.key === 'page:pulsechain') {
                      const idx = pageDefs.findIndex(d => d.key === 'pulsechain')
                      if (idx >= 0) { setActivePreset(null); setCurrentPage(idx) }
                    } else {
                      setActivePreset(f.key)
                      setCurrentPage(0)
                    }
                    setIsMarketOpen(false) // close after selection on mobile
                  }}
                  className="text-[10px] min-[360px]:text-[11px] font-medium min-h-10 rounded-[10px] border bg-white/5 border-white/10 text-white/90 active:bg-white/10"
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Page tabs inside drawer */}
            <div className="market-pages" role="group" aria-label="Market pages">
              {pageDefs.map((def, index) => (
                <button
                  key={def.key || def.label}
                  onClick={() => setCurrentPage(index)}
                  aria-current={safePage === index && !isGlobalScope ? 'page' : undefined}
                  title={def.pending ? `${def.label} is still being built` : undefined}
                  className={`${def.key ? 'market-chain' : ''} ${def.pending && safePage !== index ? 'tab-pending' : ''}`}
                >
                  {def.label}
                </button>
              ))}
            </div>

            <table className="w-full text-xs market-table" aria-labelledby="market-table-title">
              <thead>
                <tr>
                  <th className="text-left md:w-12">#</th>
                  <th className="text-left">Coin</th>
                  <th className="text-right md:w-32">Price</th>
                  <th className="text-right md:w-24">24h</th>
                  <th className="text-right hidden lg:table-cell lg:w-[18%]">Volume</th>
                  <th className="text-right hidden md:table-cell md:w-[20%]">Valuation</th>
                  <th className="text-center w-10" aria-label="Favorite" />
                </tr>
              </thead>
              <tbody>
                {currentPageTokens.map((coin, idx) => {
                  const chain = getBlockchain(coin);
                  const isPulseChain = chain === 'PulseChain';
                  const change = coin.price_change_percentage_24h || 0;
                  const val = valuationFor(coin);
                  const source = coinSourceLink(coin);

                  return (
                    <tr
                      key={coin.id}
                      onClick={() => handleSelect(coin.id)}
                      className={`market-row cursor-pointer ${selectedId === coin.id ? 'selected' : ''}`}
                    >
                      <td className="text-[10px] tabular-nums text-[#99a6bd]">
                        {(isGlobalScope ? 0 : activePageDef.start) + idx + 1}
                      </td>

                      {/* Symbol + name stacked, with the chain badge and the outbound link
                          pushed out of the way instead of all four crammed onto one line. */}
                      <td>
                        <div className="flex items-center">
                          <button
                            className="flex items-center gap-1.5 md:gap-2.5 min-w-0 flex-1 text-left min-h-11"
                            aria-label={`Select ${coin.name} (${coin.symbol})`}
                            aria-pressed={selectedId === coin.id}
                          >
                            {coin.image ? (
                              <img src={coin.image} alt="" loading="lazy" className="w-6 h-6 rounded-full flex-shrink-0 ring-1 ring-white/10" />
                            ) : (
                              <span className="w-6 h-6 rounded-full flex-shrink-0 bg-white/5 ring-1 ring-white/10" />
                            )}
                            <span className="min-w-0">
                              <span className="flex flex-col items-start sm:flex-row sm:items-center gap-x-1.5">
                                <span className="font-semibold text-white/95 truncate max-w-full">{coin.symbol}</span>
                                {/* Skipped when it just repeats the coin name, e.g. BTC / "Bitcoin" / "Bitcoin" */}
                                {chain.toLowerCase() !== coin.name.toLowerCase() && (
                                  <span className={`text-[9px] max-w-full truncate sm:px-1.5 sm:py-px rounded font-medium ${isPulseChain ? 'sm:bg-violet-500/20 text-violet-300' : 'sm:bg-white/[0.07] text-[#99a6bd]'}`}>
                                    {chain}
                                  </span>
                                )}
                              </span>
                              <span className="block text-[10px] text-[#99a6bd] truncate max-w-[180px]">{coin.name}</span>
                            </span>
                          </button>
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="grid place-items-center shrink-0 w-7 min-[380px]:w-9 h-11 text-[#99a6bd] hover:text-[#67f6ff] transition-colors"
                            title={source.label}
                            aria-label={`${coin.name} · ${source.label}`}
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </td>

                      <td className="text-right font-semibold tabular-nums text-white/90">
                        {formatPrice(coin.current_price)}
                      </td>

                      <td className="text-right">
                        <span className={`inline-block px-1 sm:px-1.5 py-1 rounded-md text-[11px] font-semibold tabular-nums ${
                          change >= 0 ? 'text-emerald-400 bg-emerald-500/10' : 'text-red-400 bg-red-500/10'
                        }`}>
                          {change > 0 ? '+' : ''}{change.toFixed(1)}%
                        </span>
                      </td>

                      <td className="text-right hidden lg:table-cell text-[#9ca3af] tabular-nums">
                        {formatMarketValue(coin.total_volume)}
                      </td>

                      <td className={`text-right hidden md:table-cell tabular-nums ${val.label === 'MCap' ? 'text-[#99a6bd]' : val.tone}`}>
                        {val.label && <span className="mr-1 text-[9px] opacity-70">{val.label}</span>}
                        {val.value}
                      </td>
                      <td className="text-center">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleFavorite(coin.id)
                          }}
                          className="market-star"
                          aria-label={`Favorite ${coin.name}`}
                          aria-pressed={favorites.includes(coin.id)}
                        >
                          <Star size={17} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {showTabLoader && <TabLoading label={activePageDef.label} compact />}
            {currentPageTokens.length === 0 && !showTabLoader && (
              <div className="text-center py-8 text-[#99a6bd]">
                {waitingForCoins ? 'Loading coins…' : 'No coins match the current filters.'}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between md:justify-center text-[11px] text-[#99a6bd] border-t border-white/10 shrink-0 md:py-2.5">
            {isMobile ? (
              <>
                <span>Tap a coin for details</span>
                <button
                  onClick={() => alert('Privacy Policy: We do not store personal data. Prices are fetched from CoinGecko.')}
                  className="min-h-10 underline underline-offset-2 active:text-white"
                >
                  Privacy Policy
                </button>
              </>
            ) : 'Click a row to select its planet on the map'}
          </div>
        </section>
      )}

      {/* Error toast — was `absolute` inside a non-positioned flex root, so it anchored
          unpredictably. `fixed` puts it where it's meant to be. */}
      {error && (
        <div className="fade-in fixed bottom-16 left-1/2 -translate-x-1/2 z-[75] flex items-center gap-2 bg-red-500/12 backdrop-blur-md border border-red-500/30 text-red-300 text-xs px-4 py-2 rounded-2xl shadow-lg">
          <span className="w-1.5 h-1.5 rounded-full bg-red-400 flex-shrink-0" />
          Price feed issue: showing cached values
        </div>
      )}

      {waitingForCoins && (
        <div className="boot-screen fixed inset-0 z-[90] flex flex-col items-center justify-center gap-6">
          {/* The rings are absolutely positioned against this, so it has to hug
              the logo rather than stretch across the column. */}
          <div className="boot-planet relative flex items-center justify-center w-14 h-14">
            <span className="boot-ring" />
            <span className="boot-ring boot-ring--outer" />
            <img
              src="/cryptodust-logo.png"
              alt=""
              className="relative w-14 h-14 object-contain drop-shadow-[0_0_18px_rgba(251,191,36,0.4)]"
            />
          </div>
          <div className="flex items-baseline gap-1">
            <span className="font-semibold tracking-[-1px] text-[22px]">Crypto</span>
            <span className="font-semibold tracking-[-1px] text-[22px] text-orange-400">DUST</span>
          </div>
          <div className="boot-bar w-36 h-0.5 rounded-full bg-white/10" />
          <div className="text-[11px] text-[#6b7280] tracking-wide">Loading market data…</div>
        </div>
      )}

      {/* Multi-coin snapshot card builder */}
      {showMultiCard && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setShowMultiCard(false)}
        >
          <div
            className="panel-accent w-full max-w-lg rounded-3xl overflow-hidden max-h-[92dvh] overflow-y-auto custom-scrollbar"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-3.5 min-[380px]:px-5 pt-5 pb-4">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <div className="text-xs text-[#99a6bd]">{multiMode === 'war' ? 'Battlefield card' : 'Market snapshot'}</div>
                  <div className="text-base min-[440px]:text-xl font-semibold tracking-tight">
                    {multiMode === 'war' ? 'The Grand War, live' : 'Pick up to 5 coins'}
                  </div>
                </div>
                <div className="flex shrink-0 rounded-xl overflow-hidden border border-white/15 ml-auto">
                  {(['24h', '30d'] as CardPeriod[]).map(pd => (
                    <button
                      key={pd}
                      onClick={() => pickCardPeriod(pd)}
                      className={`px-2 sm:px-3 h-10 text-[11px] font-bold ${cardPeriod === pd ? 'bg-[#67f6ff] text-black' : 'bg-white/[0.05] text-white/60 hover:text-white'}`}
                    >
                      {pd === '24h' ? '24H' : '30D'}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setShowMultiCard(false)}
                  aria-label="Close"
                  className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-white/70"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* card type: coins snapshot or Battlefield war report (desktop only) */}
              <div className={`${isMobile ? 'hidden' : 'flex'} rounded-xl overflow-hidden border border-white/15 mb-3 w-fit`}>
                <button
                  onClick={() => setMultiMode('coins')}
                  className={`px-4 h-8 text-[11px] font-bold ${multiMode === 'coins' ? 'bg-[#67f6ff] text-black' : 'bg-white/[0.05] text-white/60 hover:text-white'}`}
                >
                  COINS
                </button>
                <button
                  onClick={() => setMultiMode('war')}
                  className={`px-4 h-8 text-[11px] font-bold flex items-center gap-1.5 ${multiMode === 'war' ? 'bg-[#f87171] text-black' : 'bg-white/[0.05] text-white/60 hover:text-white'}`}
                >
                  <Swords className="w-3.5 h-3.5" /> BATTLEFIELD
                </button>
              </div>

              {/* selected chips */}
              <div className={`flex flex-wrap gap-1.5 mb-3 min-h-[34px] ${multiMode === 'war' ? 'hidden' : ''}`}>
                {multiSelCoins.map(c => (
                  <button
                    key={c.id}
                    onClick={() => setMultiSel(sel => sel.filter(id => id !== c.id))}
                    className="flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-xl bg-[#67f6ff]/10 border border-[#67f6ff]/30 text-[13px]"
                    title="Remove"
                  >
                    {c.image && <img src={c.image} alt="" className="w-5 h-5 rounded-full" />}
                    <span className="font-semibold">{c.symbol}</span>
                    <X className="w-3 h-3 text-white/50" />
                  </button>
                ))}
                {multiSelCoins.length === 0 && (
                  <span className="text-xs text-[#6b7280] py-1.5">Search below or star some favorites first</span>
                )}
              </div>

              {/* search + results */}
              {multiMode === 'coins' && multiSel.length < 5 && (
                <div className="mb-3">
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Search coins to add..."
                      aria-label="Search coins to add"
                      value={multiSearch}
                      onChange={e => setMultiSearch(e.target.value)}
                      className="w-full bg-[#0b0b12] border border-[#25252f] rounded-xl pl-9 pr-3 py-2 text-base md:text-sm focus:outline-none focus:border-[#67f6ff]"
                    />
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#6b7280]" />
                  </div>
                  {multiSearch.trim() && (
                    <div className="mt-1.5 rounded-xl border border-white/10 bg-black/30 divide-y divide-white/5 overflow-hidden">
                      {tokens
                        .filter(t => !multiSel.includes(t.id))
                        .filter(t => {
                          const q = multiSearch.toLowerCase()
                          return t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q)
                        })
                        .slice(0, 6)
                        .map(t => (
                          <button
                            key={t.id}
                            onClick={() => { setMultiSel(sel => [...sel, t.id].slice(0, 5)); setMultiSearch('') }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-white/5 active:bg-white/10"
                          >
                            {t.image && <img src={t.image} alt="" className="w-6 h-6 rounded-full" />}
                            <span className="font-semibold text-sm">{t.symbol}</span>
                            <span className="text-xs text-[#6b7280] truncate flex-1">{t.name}</span>
                            <span className={`text-xs font-semibold tabular-nums ${(t.price_change_percentage_24h || 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                              {(t.price_change_percentage_24h || 0) >= 0 ? '+' : ''}{(t.price_change_percentage_24h || 0).toFixed(1)}%
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* live preview */}
              {multiPreview ? (
                <img src={multiPreview} alt="Card preview" className="w-full rounded-xl border border-white/10 mb-4" />
              ) : (
                <div className="h-32 rounded-xl border border-dashed border-white/15 flex items-center justify-center text-xs text-[#6b7280] mb-4">
                  {multiMode === 'coins' && multiSelCoins.length === 0 ? 'The card preview appears here' : 'Rendering preview…'}
                </div>
              )}

              {/* actions */}
              <div className="flex gap-2 max-[380px]:[&>button]:text-xs max-[380px]:[&>button]:gap-1">
                <button
                  onClick={async () => {
                    const ok = multiMode === 'war'
                      ? await copyBattlefieldCard(tokens, cardPeriod)
                      : await copyMultiCoinCard(multiSelCoins, cardPeriod)
                    setShareHint(ok ? 'Card copied! Paste it anywhere' : 'Copy failed, use download instead')
                    window.setTimeout(() => setShareHint(null), 5000)
                  }}
                  disabled={multiMode === 'coins' && multiSelCoins.length === 0}
                  className="flex-1 h-10 rounded-xl bg-white/[0.06] border border-white/15 text-sm font-semibold disabled:opacity-40 hover:bg-white/10 flex items-center justify-center gap-2"
                >
                  <Copy className="w-4 h-4" /> Copy
                </button>
                <button
                  onClick={() => multiMode === 'war'
                    ? downloadBattlefieldCard(tokens, cardPeriod)
                    : downloadMultiCoinCard(multiSelCoins, cardPeriod)}
                  disabled={multiMode === 'coins' && multiSelCoins.length === 0}
                  className="flex-1 h-10 rounded-xl bg-white/[0.06] border border-white/15 text-sm font-semibold disabled:opacity-40 hover:bg-white/10 flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" /> Download
                </button>
                <button
                  onClick={() => multiMode === 'war'
                    ? shareBattlefieldCard(tokens, cardPeriod)
                    : shareMultiCoinCard(multiSelCoins, cardPeriod)}
                  disabled={multiMode === 'coins' && multiSelCoins.length === 0}
                  className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#67f6ff] to-[#38bdf8] text-[#04131a] text-sm font-bold disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  <Share2 className="w-4 h-4" /> Share
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Share hint toast — "card copied, paste it into the composer" */}
      {shareHint && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[95] px-4 py-2.5 rounded-2xl bg-[#111119] border border-[#67f6ff]/30 text-sm text-white shadow-[0_8px_30px_-8px_rgba(0,0,0,0.8)] fade-in flex items-center gap-2 whitespace-nowrap">
          <Check className="w-4 h-4 text-[#67f6ff] flex-shrink-0" />
          {shareHint}
        </div>
      )}

      {/* RampNow Buy Modal - Correctly placed inside root container */}
      {showRampModal && selectedCoin && (
        <div 
          className="fade-in fixed inset-0 z-[80] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowRampModal(false)}
        >
          <div
            className="panel-accent pop-in w-full max-w-md rounded-3xl max-h-[92dvh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-6 pt-6 pb-4">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div className="text-sm text-[#6b7280]">Buy instantly via</div>
                  <div className="text-2xl font-semibold tracking-tight">RampNow</div>
                </div>
                <button 
                  onClick={() => setShowRampModal(false)}
                  className="text-2xl text-[#6b7280] hover:text-white leading-none"
                >
                  ×
                </button>
              </div>

              <div className="flex items-center gap-3 mb-5">
                {selectedCoin.image && (
                  <img src={selectedCoin.image} alt="" className="w-11 h-11 rounded-full ring-1 ring-white/10" />
                )}
                <div>
                  <div className="font-semibold text-lg">{selectedCoin.symbol}</div>
                  <div className="text-sm text-[#9ca3af]">{selectedCoin.name}</div>
                </div>
              </div>

              <div className="bg-[#0a0a12] rounded-2xl p-4 mb-5">
                <div className="flex justify-between text-sm">
                  <span className="text-[#6b7280]">Current Price</span>
                  <span className="font-semibold tabular-nums">
                    {formatPrice(selectedCoin.current_price)}
                  </span>
                </div>
              </div>

              <button
                onClick={() => {
                  // The ticker the source publishes, not the one we display.
                  // RampNow has never heard of "eHEX"; sending our own label
                  // would hand it a currency code that resolves to nothing.
                  const ticker = selectedCoin.sourceSymbol ?? selectedCoin.symbol;
                  const url = `https://app.rampnow.io/order/quote?dstCurrency=${ticker}`;
                  window.open(url, '_blank');
                  setShowRampModal(false);
                }}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-black font-semibold text-base active:scale-[0.985] transition-all"
              >
                Continue to RampNow →
              </button>

              <p className="text-center text-[11px] text-[#6b7280] mt-3">
                Card • Bank Transfer • Apple Pay • Google Pay
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Donate Modal - Ethereum support for the project */}
      {showDonateModal && (
        <div 
          className="fade-in fixed inset-0 z-[80] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowDonateModal(false)}
        >
          <div
            className="panel-accent pop-in w-full max-w-md rounded-3xl max-h-[92dvh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-6 pt-6 pb-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div className="text-sm text-[#6b7280]">Support the project</div>
                  <div className="text-2xl font-semibold tracking-tight">Donate ETH</div>
                </div>
                <button 
                  onClick={() => setShowDonateModal(false)}
                  className="text-2xl text-[#6b7280] hover:text-white leading-none"
                >
                  ×
                </button>
              </div>

              <p className="text-sm text-[#9ca3af] mb-5">
                Your support helps me maintain and improve CryptoDUST. Thank you!
              </p>

              <div className="bg-[#0a0a12] rounded-2xl p-4 mb-4 border border-white/10">
                <div className="text-xs text-[#6b7280] mb-1.5">Ethereum Address</div>
                <div className="font-mono text-sm break-all text-white tracking-tight select-all">
                  {DONATION_ADDRESS}
                </div>
              </div>

              {/* Was mutating the button's innerText directly (fights React) and fell back
                  to alert(). Now it's plain state. */}
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(DONATION_ADDRESS)
                    setCopiedAddress(true)
                    setTimeout(() => setCopiedAddress(false), 2000)
                  } catch {
                    /* clipboard blocked — the address above is selectable */
                  }
                }}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-yellow-500 text-black font-semibold text-base active:scale-[0.985] transition-all flex items-center justify-center gap-2"
              >
                {copiedAddress ? <><Check className="w-4 h-4" /> Copied!</> : 'Copy Ethereum Address'}
              </button>

              <p className="text-center text-[11px] text-[#6b7280] mt-3">
                Any amount is appreciated ❤️
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
