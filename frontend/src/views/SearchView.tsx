import React, { useState, useEffect, useRef, useCallback } from 'react'
import { motion } from 'framer-motion'
import { Search, CheckSquare, X } from 'lucide-react'
import type { Asset } from '../lib/types'
import { searchAssets } from '../lib/api'
import { AssetTile } from '../components/AssetTile'
import { BatchActionBar } from '../components/BatchActionBar'
import { applePressScale } from '../lib/springs'

interface SearchViewProps {
  onSelectAsset: (asset: Asset, list?: Asset[], onLoadMore?: () => Promise<Asset[]>) => void
  onRefresh?: () => void
}

export const SearchView: React.FC<SearchViewProps> = ({ onSelectAsset, onRefresh }) => {
  const [query, setQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [results, setResults] = useState<Asset[]>([])
  const [totalMatches, setTotalMatches] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const searchSeqRef = useRef(0)

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const runSearch = async (qText: string) => {
    const trimmed = qText.trim()
    if (!trimmed) return
    const seq = ++searchSeqRef.current
    setQuery(qText)
    setActiveQuery(trimmed)
    setResults([])
    setHasMore(false)
    setTotalMatches(0)
    setSelectedIds([])
    setIsSearching(true)
    setHasSearched(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
    try {
      const res = await searchAssets(trimmed, 60, 0)
      if (seq !== searchSeqRef.current) return
      setResults(res.assets)
      setTotalMatches(res.total_matches ?? res.assets.length)
      setHasMore(Boolean(res.has_more))
    } catch (err) {
      console.error(err)
    } finally {
      if (seq === searchSeqRef.current) setIsSearching(false)
    }
  }

  const loadMore = useCallback(async (): Promise<Asset[]> => {
    if (!activeQuery || !hasMore || isLoadingMore) return results
    const seq = searchSeqRef.current
    setIsLoadingMore(true)
    try {
      const res = await searchAssets(activeQuery, 30, results.length)
      if (seq !== searchSeqRef.current) return results
      const seen = new Set(results.map((r) => r.id))
      const fresh = res.assets.filter((a) => !seen.has(a.id))
      const combined = [...results, ...fresh]
      setResults(combined)
      setHasMore(Boolean(res.has_more))
      setTotalMatches(res.total_matches ?? combined.length)
      return combined
    } catch (err) {
      console.error(err)
      return results
    } finally {
      if (seq === searchSeqRef.current) setIsLoadingMore(false)
    }
  }, [activeQuery, hasMore, isLoadingMore, results])

  // Infinite scroll observer
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasMore) return
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore()
        }
      },
      { rootMargin: '300px' }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [hasMore, loadMore])

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    await runSearch(query)
  }

  const QUICK_QUERIES = ['Beach & Ocean', 'Group of Friends', 'Celebration', 'Sunset', 'Food', 'Goa']

  return (
    <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 pt-5 pb-32 flex flex-col gap-8">
      {/* Sticky Search Omnibar */}
      <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 pt-3 pb-4 apple-glass-nav flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="sf-title-1 text-white">Search</h1>
          <p className="hidden sm:block sf-caption-1 text-neutral-400">
            Search by scene, people, places, camera, or date.
          </p>
        </div>

        <form onSubmit={handleSearch} className="relative">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Try 'beach sunset', 'group of friends smiling', 'temple', '2017'..."
            autoFocus
            className="w-full px-5 py-3.5 pl-12 pr-32 rounded-2xl apple-glass-card border border-white/20 text-white font-medium text-base focus:outline-none focus:border-blue-500 transition-colors shadow-2xl"
          />
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400" />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
              className="absolute right-24 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-neutral-300 hover:text-white transition-colors"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <motion.button
            type="submit"
            disabled={isSearching}
            whileTap={applePressScale}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 px-4 py-2 rounded-xl bg-white text-black font-semibold text-xs hover:bg-neutral-200 transition-colors disabled:opacity-50"
          >
            {isSearching ? 'Searching…' : 'Search'}
          </motion.button>
        </form>
      </div>

        {/* Quick Chips */}
        <div className="flex flex-wrap gap-2 pt-1">
          {QUICK_QUERIES.map((qChip) => (
            <button
              key={qChip}
              onClick={() => runSearch(qChip)}
              className="px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-neutral-300 transition-colors"
            >
              {qChip}
            </button>
          ))}
        </div>

      {/* Results */}
      {hasSearched && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <span className="sf-subheadline text-neutral-400">
              Showing {results.length} of {totalMatches} {totalMatches === 1 ? 'result' : 'results'} for "{activeQuery}"
            </span>
            {results.length > 0 && (
              <motion.button
                whileTap={applePressScale}
                onClick={() => {
                  setSelectMode(!selectMode)
                  setSelectedIds([])
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  selectMode
                    ? 'bg-blue-500/20 text-blue-300 border-blue-500/35'
                    : 'bg-white/5 text-neutral-300 hover:text-white border-white/10'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{selectMode ? 'Done' : 'Select'}</span>
              </motion.button>
            )}
          </div>

          {results.length === 0 ? (
            <div className="p-12 apple-glass-card rounded-3xl text-center text-neutral-400">
              No memories matched this query. Try a different description or keyword.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {results.map((asset) => (
                  <AssetTile
                    key={asset.id}
                    asset={asset}
                    selectable={selectMode}
                    selected={selectedIds.includes(asset.id)}
                    onToggleSelect={() => toggleId(asset.id)}
                    caption={asset.ai_caption || asset.camera_model}
                    onClick={() => onSelectAsset(asset, results, hasMore ? loadMore : undefined)}
                  />
                ))}
              </div>

              {/* Infinite scroll sentinel & manual load more */}
              {hasMore && (
                <div ref={sentinelRef} className="flex justify-center pt-4">
                  <button
                    type="button"
                    onClick={loadMore}
                    disabled={isLoadingMore}
                    className="px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition-colors"
                  >
                    {isLoadingMore ? 'Loading more…' : 'Load 30 More'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <BatchActionBar
        selectedIds={selectedIds}
        onClearSelection={() => {
          setSelectedIds([])
          setSelectMode(false)
        }}
        onCompleted={() => {
          runSearch(activeQuery)
          onRefresh?.()
        }}
      />
    </div>
  )
}
