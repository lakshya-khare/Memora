import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { Heart, Calendar, X, CheckSquare, Play, Film } from 'lucide-react'
import type { Asset } from '../lib/types'
import { AssetTile } from '../components/AssetTile'
import { BatchActionBar } from '../components/BatchActionBar'
import { applePressScale } from '../lib/springs'

interface PhotosViewProps {
  assets: Asset[]
  onSelectAsset: (asset: Asset) => void
  onToggleFavoriteFilter?: (favOnly: boolean) => void
  isFavoriteFilterActive?: boolean
  filterLabel?: string
  onClearFilter?: () => void
  onStartSlideshow?: (assets: Asset[], title?: string) => void
  onRefresh?: () => void
}

export const PhotosView: React.FC<PhotosViewProps> = ({
  assets,
  onSelectAsset,
  onToggleFavoriteFilter,
  isFavoriteFilterActive = false,
  filterLabel,
  onClearFilter,
  onStartSlideshow,
  onRefresh,
}) => {
  const [cols, setCols] = useState<4 | 6 | 8>(6)
  const [videoOnly, setVideoOnly] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  if (assets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-6">
        <div className="w-16 h-16 rounded-2xl bg-white/5 flex items-center justify-center mb-4 text-neutral-500">
          <Calendar className="w-8 h-8" />
        </div>
        <h3 className="sf-title-3 text-white mb-1">No Photos Found</h3>
        <p className="sf-footnote text-neutral-400">
          {isFavoriteFilterActive
            ? 'No photos have been marked as favorites yet.'
            : 'Add photos to your library folder in Settings to see them here.'}
        </p>
      </div>
    )
  }

  const visibleAssets = videoOnly ? assets.filter((a) => a.media_type === 'video') : assets

  // Group assets by Year & Month
  const groups: { [key: string]: Asset[] } = {}
  for (const a of visibleAssets) {
    let key = 'Earlier Moments'
    if (a.taken_at) {
      const dt = new Date(a.taken_at)
      key = dt.toLocaleDateString(undefined, { year: 'numeric', month: 'long' })
    }
    if (!groups[key]) groups[key] = []
    groups[key].push(a)
  }

  return (
    <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-4 pb-36 flex flex-col gap-8">
      {/* View Options Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3 flex-wrap">
          <div>
            <h1 className="sf-large-title text-white">Recents</h1>
            <span className="sf-caption-1 text-neutral-400">
              {visibleAssets.length.toLocaleString()} items
            </span>
          </div>
          {filterLabel && onClearFilter && (
            <motion.button
              whileTap={applePressScale}
              onClick={onClearFilter}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 text-xs font-semibold hover:bg-blue-500/30 transition-colors"
            >
              <span>{filterLabel}</span>
              <X className="w-3.5 h-3.5" />
            </motion.button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onStartSlideshow && (
            <motion.button
              whileTap={applePressScale}
              onClick={() => onStartSlideshow(visibleAssets.slice(0, 50), filterLabel || (videoOnly ? 'Videos' : 'Recents'))}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/15 text-neutral-200 border border-white/10 text-xs font-medium transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Slideshow</span>
            </motion.button>
          )}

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

          {onToggleFavoriteFilter && (
            <motion.button
              whileTap={applePressScale}
              onClick={() => onToggleFavoriteFilter(!isFavoriteFilterActive)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                isFavoriteFilterActive
                  ? 'bg-rose-500/20 text-rose-400 border-rose-500/30'
                  : 'bg-white/5 text-neutral-400 hover:text-white border-white/10'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isFavoriteFilterActive ? 'fill-current' : ''}`} />
              <span>Favorites</span>
            </motion.button>
          )}

          <motion.button
            whileTap={applePressScale}
            onClick={() => setVideoOnly((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              videoOnly
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/35'
                : 'bg-white/5 text-neutral-400 hover:text-white border-white/10'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Videos</span>
          </motion.button>

          <div className="flex items-center p-0.5 rounded-full bg-white/5 border border-white/10">
            <button
              onClick={() => setCols(4)}
              className={`px-2.5 py-1 rounded-full text-xs transition-colors ${
                cols === 4 ? 'bg-white/15 text-white font-medium shadow-sm' : 'text-neutral-400'
              }`}
            >
              Comfortable
            </button>
            <button
              onClick={() => setCols(6)}
              className={`px-2.5 py-1 rounded-full text-xs transition-colors ${
                cols === 6 ? 'bg-white/15 text-white font-medium shadow-sm' : 'text-neutral-400'
              }`}
            >
              Compact
            </button>
            <button
              onClick={() => setCols(8)}
              className={`px-2.5 py-1 rounded-full text-xs transition-colors ${
                cols === 8 ? 'bg-white/15 text-white font-medium shadow-sm' : 'text-neutral-400'
              }`}
            >
              Dense
            </button>
          </div>
        </div>
      </div>

      {/* Timeline Month Groups */}
      <div className="flex flex-col gap-10">
        {Object.entries(groups).map(([groupTitle, groupAssets]) => (
          <div key={groupTitle} className="flex flex-col gap-4">
            <div className="sticky top-3 z-20 py-2 apple-glass-nav rounded-2xl px-4 inline-flex items-center gap-2 w-max border border-white/10 shadow-lg">
              <Calendar className="w-4 h-4 text-blue-400" />
              <span className="sf-headline text-white font-semibold">{groupTitle}</span>
              <span className="sf-caption-1 text-neutral-400">· {groupAssets.length}</span>
            </div>

            <div
              className={`grid gap-3 ${
                cols === 4
                  ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'
                  : cols === 6
                    ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-6'
                    : 'grid-cols-4 sm:grid-cols-6 md:grid-cols-8'
              }`}
            >
              {groupAssets.map((asset) => (
                <AssetTile
                  key={asset.id}
                  asset={asset}
                  selectable={selectMode}
                  selected={selectedIds.includes(asset.id)}
                  onToggleSelect={() => toggleId(asset.id)}
                  onClick={() => onSelectAsset(asset)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <BatchActionBar
        selectedIds={selectedIds}
        onClearSelection={() => {
          setSelectedIds([])
          setSelectMode(false)
        }}
        onCompleted={() => onRefresh?.()}
      />
    </div>
  )
}
