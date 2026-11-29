import React, { useState } from 'react'
import { Heart, Film, Check, Play } from 'lucide-react'
import type { Asset } from '../lib/types'
import { getThumbnailUrl } from '../lib/api'

interface AssetTileProps {
  asset: Asset
  onClick: () => void
  caption?: string
  favTopLeft?: boolean
  selectable?: boolean
  selected?: boolean
  onToggleSelect?: () => void
  children?: React.ReactNode
}

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return 'VIDEO'
  const total = Math.round(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export const AssetTile: React.FC<AssetTileProps> = ({
  asset,
  onClick,
  caption,
  favTopLeft = false,
  selectable = false,
  selected = false,
  onToggleSelect,
  children,
}) => {
  const [thumbFailed, setThumbFailed] = useState(false)
  const isVideo = asset.media_type === 'video'
  const isGif =
    !isVideo &&
    (asset.mime_type?.toLowerCase() === 'image/gif' ||
      asset.path?.toLowerCase().endsWith('.gif'))

  const handleClick = () => {
    if (selectable && onToggleSelect) {
      onToggleSelect()
    } else {
      onClick()
    }
  }

  return (
    <div
      onClick={handleClick}
      className={`relative aspect-square rounded-2xl overflow-hidden bg-neutral-900 border cursor-pointer group shadow-md transition-all duration-150 ${
        selected
          ? 'border-blue-500 ring-2 ring-blue-500/60 scale-[0.97]'
          : 'border-white/10 hover:scale-[1.02] active:scale-[0.97]'
      }`}
    >
      {thumbFailed ? (
        <div className="w-full h-full flex items-center justify-center bg-neutral-900 text-neutral-500">
          <Film className="w-8 h-8" />
        </div>
      ) : (
        <img
          src={getThumbnailUrl(asset.id, 'small')}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setThumbFailed(true)}
          className={`w-full h-full object-cover transition-transform duration-200 ${
            selected ? 'opacity-80' : 'group-hover:scale-105'
          }`}
        />
      )}

      {selectable && (
        <div
          className={`absolute top-2 left-2 z-20 w-6 h-6 rounded-full border flex items-center justify-center transition-colors ${
            selected
              ? 'bg-blue-500 border-blue-400 text-white'
              : 'bg-black/50 border-white/40 text-transparent'
          }`}
        >
          <Check className="w-3.5 h-3.5" />
        </div>
      )}

      {Boolean(asset.is_favorite) && !selectable && (
        <div
          className={`absolute top-2 ${favTopLeft ? 'left-2' : 'right-2'} p-1.5 rounded-full bg-black/60 text-rose-500 border border-white/15`}
        >
          <Heart className="w-3 h-3 fill-current" />
        </div>
      )}

      {isVideo && (
        <div
          className={`absolute ${caption ? 'bottom-8' : 'bottom-2'} right-2 z-10 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-medium tabular-nums border border-white/15 shadow-sm`}
        >
          <Play className="w-2.5 h-2.5 fill-current" />
          <span>{formatDuration(asset.duration)}</span>
        </div>
      )}

      {isGif && (
        <div
          className={`absolute ${caption ? 'bottom-8' : 'bottom-2'} right-2 z-10 px-1.5 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-semibold tracking-wider border border-white/15 shadow-sm`}
        >
          GIF
        </div>
      )}

      {caption && (
        <div className="absolute bottom-2 left-2 right-2 px-2 py-1 rounded bg-black/70 text-[10px] text-neutral-200 truncate">
          {caption}
        </div>
      )}

      {children}
    </div>
  )
}
