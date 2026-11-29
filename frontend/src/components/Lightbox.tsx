import React, { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X,
  Heart,
  Info,
  Camera,
  Calendar,
  HardDrive,
  MapPin,
  Sparkles,
  Users,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
} from 'lucide-react'
import type { Asset } from '../lib/types'
import { getThumbnailUrl, getOriginalUrl, toggleFavorite, fetchAssetDetail, getFaceThumbnailUrl } from '../lib/api'
import { appleModalSpring, applePressScale } from '../lib/springs'

interface LightboxProps {
  asset: Asset | null
  onClose: () => void
  onSelectPerson?: (personId: string, personName?: string) => void
  onFavoriteChanged?: (assetId: string, isFavorite: boolean) => void
  onNext?: () => void
  onPrev?: () => void
}

function formatVideoTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const total = Math.floor(sec)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

const VideoPlayer: React.FC<{ assetId: string }> = ({ assetId }) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [isPlaying, setIsPlaying] = useState(true)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [isMuted, setIsMuted] = useState(false)
  const [isHovered, setIsHovered] = useState(false)

  const togglePlay = useCallback((e?: React.SyntheticEvent) => {
    e?.stopPropagation()
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      v.play().catch(() => {})
      setIsPlaying(true)
    } else {
      v.pause()
      setIsPlaying(false)
    }
  }, [])

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation()
    const v = videoRef.current
    if (!v) return
    v.muted = !v.muted
    setIsMuted(v.muted)
  }

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation()
    const val = parseFloat(e.target.value)
    if (videoRef.current) {
      videoRef.current.currentTime = val
      setCurrentTime(val)
    }
  }

  const handleFullscreen = (e: React.MouseEvent) => {
    e.stopPropagation()
    const el = containerRef.current
    if (!el) return
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      el.requestFullscreen?.().catch(() => {})
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        togglePlay()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay])

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="relative max-h-full max-w-full flex items-center justify-center rounded-2xl overflow-hidden shadow-2xl bg-black cursor-default"
    >
      <video
        ref={videoRef}
        src={getOriginalUrl(assetId)}
        autoPlay
        playsInline
        preload="metadata"
        onClick={togglePlay}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        className="max-h-[82vh] max-w-full object-contain cursor-pointer"
      />

      {/* Centered Liquid Glass Play Indicator when paused */}
      {!isPlaying && (
        <motion.button
          type="button"
          onClick={togglePlay}
          whileTap={applePressScale}
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="absolute inset-0 m-auto w-16 h-16 rounded-full apple-glass-dock border border-white/25 flex items-center justify-center text-white shadow-2xl hover:bg-white/20 transition-colors"
          title="Play (Space)"
        >
          <Play className="w-7 h-7 fill-current ml-0.5" />
        </motion.button>
      )}

      {/* Floating Apple Liquid Glass Control Bar */}
      <div
        className={`absolute bottom-3 inset-x-3 z-20 apple-glass-dock rounded-2xl px-3.5 py-2.5 flex items-center gap-3 transition-opacity duration-200 ${
          !isPlaying || isHovered ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <motion.button
          type="button"
          onClick={togglePlay}
          whileTap={applePressScale}
          className="p-1.5 rounded-full hover:bg-white/15 text-white transition-colors shrink-0"
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
        </motion.button>

        <span className="text-[11px] font-mono tabular-nums text-neutral-300 shrink-0">
          {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
        </span>

        {/* Scrubbable Progress Bar */}
        <div className="relative flex-1 flex items-center h-5">
          <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden">
            <div
              className="h-full bg-white rounded-full transition-[width] duration-75"
              style={{ width: `${progress}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.05}
            value={currentTime}
            onChange={handleSeek}
            aria-label="Seek video"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>

        <motion.button
          type="button"
          onClick={toggleMute}
          whileTap={applePressScale}
          className="p-1.5 rounded-full hover:bg-white/15 text-white transition-colors shrink-0"
          title={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </motion.button>

        <motion.button
          type="button"
          onClick={handleFullscreen}
          whileTap={applePressScale}
          className="p-1.5 rounded-full hover:bg-white/15 text-white transition-colors shrink-0"
          title="Fullscreen"
        >
          <Maximize2 className="w-4 h-4" />
        </motion.button>
      </div>
    </div>
  )
}

export const Lightbox: React.FC<LightboxProps> = ({
  asset,
  onClose,
  onSelectPerson,
  onFavoriteChanged,
  onNext,
  onPrev,
}) => {
  const [showInfo, setShowInfo] = useState(true)
  const [fetchedDetail, setFetchedDetail] = useState<Asset | null>(null)
  const [favOverride, setFavOverride] = useState<{ id: string; val: boolean } | null>(null)

  const detail = asset && fetchedDetail?.id === asset.id ? fetchedDetail : asset
  const isFav =
    asset && favOverride?.id === asset.id
      ? favOverride.val
      : Boolean(detail?.is_favorite)

  useEffect(() => {
    let active = true
    if (asset?.id) {
      fetchAssetDetail(asset.id)
        .then((full) => {
          if (active) setFetchedDetail(full)
        })
        .catch(() => {})
    }
    return () => {
      active = false
    }
  }, [asset?.id])

  const handleToggleFav = useCallback(async () => {
    if (!asset) return
    try {
      const res = await toggleFavorite(asset.id)
      setFavOverride({ id: asset.id, val: res.is_favorite })
      onFavoriteChanged?.(asset.id, res.is_favorite)
    } catch (e) {
      console.error(e)
    }
  }, [asset, onFavoriteChanged])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' && onNext) onNext()
      if (e.key === 'ArrowLeft' && onPrev) onPrev()
      if (e.key === 'f' || e.key === 'F') handleToggleFav()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, onNext, onPrev, handleToggleFav])

  if (!asset) return null

  const megapixels = asset.width && asset.height ? ((asset.width * asset.height) / 1000000).toFixed(1) : null

  // Extract folder name from path as trip/album context
  const folderName = (() => {
    try {
      const parts = asset.path.replace(/\\/g, '/').split('/')
      return parts.length > 2 ? parts[parts.length - 2] : null
    } catch {
      return null
    }
  })()

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[100] flex flex-col md:flex-row bg-black/95 overflow-hidden select-none">
        {/* Unified Top Floating Apple Glass Toolbar */}
        <div className="absolute top-6 inset-x-6 z-40 flex items-center justify-between pointer-events-none">
          {/* Close Button */}
          <motion.button
            onClick={onClose}
            whileTap={applePressScale}
            className="pointer-events-auto p-2.5 rounded-full apple-glass-nav text-white hover:text-neutral-200 transition-colors border border-white/15 shadow-xl"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </motion.button>

          {/* Center Date & Info Pill */}
          <div className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-full apple-glass-nav border border-white/15 text-xs text-neutral-300 font-medium shadow-xl pointer-events-auto">
            <span>
              {asset.taken_at
                ? new Date(asset.taken_at).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : ''}
            </span>
            {folderName && <span className="text-neutral-400">· {folderName}</span>}
            {asset.camera_model && <span className="text-neutral-500">· {asset.camera_model}</span>}
          </div>

          {/* Right Action Icons */}
          <div className="pointer-events-auto flex items-center gap-2">
            <motion.button
              onClick={handleToggleFav}
              whileTap={applePressScale}
              className={`p-2.5 rounded-full apple-glass-nav transition-colors border shadow-xl ${
                isFav
                  ? 'bg-rose-500/20 text-rose-500 border-rose-500/30'
                  : 'text-white hover:text-neutral-200 border-white/15'
              }`}
              title="Favorite (F)"
            >
              <Heart className={`w-5 h-5 ${isFav ? 'fill-current' : ''}`} />
            </motion.button>

            <motion.button
              onClick={() => setShowInfo(!showInfo)}
              whileTap={applePressScale}
              className={`p-2.5 rounded-full apple-glass-nav transition-colors border shadow-xl ${
                showInfo ? 'bg-white/20 text-white border-white/30' : 'text-white hover:text-neutral-200 border-white/15'
              }`}
              title="Inspector"
            >
              <Info className="w-5 h-5" />
            </motion.button>
          </div>
        </div>

        {/* Main Photo Canvas */}
        <div
          onClick={onClose}
          className="relative flex-1 min-w-0 h-full overflow-hidden flex items-center justify-center p-6 md:p-10 pt-20 group cursor-zoom-out"
        >
          {onPrev && (
            <motion.button
              onClick={(e) => {
                e.stopPropagation()
                onPrev()
              }}
              whileTap={applePressScale}
              className="absolute left-5 top-1/2 -translate-y-1/2 z-30 p-3 rounded-full apple-glass-nav border border-white/15 text-white opacity-70 hover:opacity-100 transition-opacity shadow-xl cursor-pointer"
              title="Previous (Left Arrow)"
            >
              <ChevronLeft className="w-5 h-5" />
            </motion.button>
          )}

          {asset.media_type === 'video' ? (
            <VideoPlayer key={asset.id} assetId={asset.id} />
          ) : (
            <img
              key={asset.id}
              src={getThumbnailUrl(asset.id, 'large')}
              alt=""
              decoding="async"
              onClick={(e) => e.stopPropagation()}
              className="max-h-full max-w-full object-contain shadow-2xl cursor-default"
            />
          )}

          {onNext && (
            <motion.button
              onClick={(e) => {
                e.stopPropagation()
                onNext()
              }}
              whileTap={applePressScale}
              className="absolute right-5 top-1/2 -translate-y-1/2 z-30 p-3 rounded-full apple-glass-nav border border-white/15 text-white opacity-70 hover:opacity-100 transition-opacity shadow-xl cursor-pointer"
              title="Next (Right Arrow)"
            >
              <ChevronRight className="w-5 h-5" />
            </motion.button>
          )}
        </div>

        {/* Sliding Liquid Glass Inspector Panel */}
        <AnimatePresence>
          {showInfo && (
            <motion.aside
              initial={{ x: 380, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 380, opacity: 0 }}
              transition={appleModalSpring}
              className="w-full md:w-[340px] shrink-0 h-72 md:h-full apple-glass-card border-t md:border-t-0 md:border-l border-white/15 p-5 md:p-6 flex flex-col gap-5 overflow-y-auto no-scrollbar z-30 md:pt-20"
            >
              <div>
                <h3 className="sf-title-3 text-white">Information</h3>
                <p className="sf-caption-1 text-neutral-400">Captured camera & location metadata</p>
              </div>

              {/* Timestamp Card */}
              <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-white/5 border border-white/10">
                <Calendar className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="sf-subheadline text-white font-medium leading-snug">
                    {asset.taken_at
                      ? new Date(asset.taken_at).toLocaleDateString(undefined, {
                          weekday: 'long',
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })
                      : 'Unknown Date'}
                  </div>
                  <div className="sf-footnote text-neutral-400 mt-0.5">
                    {asset.taken_at ? new Date(asset.taken_at).toLocaleTimeString() : ''}
                  </div>
                </div>
              </div>

              {/* AI Scene Understanding Card */}
              {(detail?.ai_caption || detail?.ai_category) && (
                <div className="flex flex-col gap-2.5 p-4 rounded-2xl bg-white/5 border border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-amber-400 sf-subheadline font-semibold">
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>Scene & Details</span>
                    </div>
                    {detail.ai_category && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/30 text-[10px] font-semibold text-amber-300 uppercase tracking-wider">
                        {detail.ai_category}
                      </span>
                    )}
                  </div>
                  {detail.ai_caption && (
                    <p className="sf-footnote text-neutral-200 leading-relaxed">{detail.ai_caption}</p>
                  )}
                  {detail.ai_tags && detail.ai_tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {detail.ai_tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-neutral-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Detected People in Photo */}
              {detail?.faces && detail.faces.length > 0 && (
                <div className="flex flex-col gap-3 p-4 rounded-2xl bg-white/5 border border-white/10">
                  <div className="flex items-center gap-2 text-blue-400 sf-subheadline font-semibold">
                    <Users className="w-4 h-4 shrink-0" />
                    <span>People ({detail.faces.length})</span>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {detail.faces.map((face) => (
                      <button
                        key={face.id}
                        onClick={() => {
                          if (face.person_id && onSelectPerson) {
                            onSelectPerson(face.person_id, face.person_name)
                          }
                        }}
                        className="flex items-center gap-2 pr-3 pl-1 py-1 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 transition-colors"
                      >
                        <img
                          src={getFaceThumbnailUrl(face.id)}
                          alt={face.person_name || 'Person'}
                          className="w-7 h-7 rounded-full object-cover bg-neutral-800"
                        />
                        <span className="text-xs font-medium text-white">
                          {face.person_name || 'Person'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Location / Folder Context */}
              {folderName && (
                <div className="flex items-center gap-3 p-4 rounded-2xl bg-white/5 border border-white/10">
                  <MapPin className="w-5 h-5 text-rose-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[11px] uppercase tracking-wider text-neutral-500 font-semibold block">
                      Detected Moment / Place
                    </span>
                    <span className="text-white sf-subheadline font-medium capitalize truncate block">
                      {folderName}
                    </span>
                  </div>
                </div>
              )}

              {/* Camera Specs Card */}
              {(asset.camera_make || asset.camera_model || asset.iso || asset.f_number) && (
                <div className="flex flex-col gap-3 p-4 rounded-2xl bg-white/5 border border-white/10">
                  <div className="flex items-center gap-2.5 text-neutral-200 sf-subheadline font-semibold">
                    <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      {asset.camera_make || ''} {asset.camera_model || 'Camera'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-white/10 text-xs">
                    {asset.iso && (
                      <div>
                        <span className="text-neutral-500 block text-[11px] uppercase font-semibold">ISO</span>
                        <span className="text-white font-mono font-medium">{asset.iso}</span>
                      </div>
                    )}
                    {asset.f_number && (
                      <div>
                        <span className="text-neutral-500 block text-[11px] uppercase font-semibold">Aperture</span>
                        <span className="text-white font-mono font-medium">ƒ/{asset.f_number}</span>
                      </div>
                    )}
                    {asset.exposure_time && (
                      <div>
                        <span className="text-neutral-500 block text-[11px] uppercase font-semibold">Shutter</span>
                        <span className="text-white font-mono font-medium">{asset.exposure_time}s</span>
                      </div>
                    )}
                    {asset.focal_length && (
                      <div>
                        <span className="text-neutral-500 block text-[11px] uppercase font-semibold">Focal Length</span>
                        <span className="text-white font-mono font-medium">{asset.focal_length}mm</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* File Specs Card - Fixed Collisions */}
              <div className="flex flex-col gap-3 p-4 rounded-2xl bg-white/5 border border-white/10">
                <div className="flex items-center gap-2.5 text-neutral-200 sf-subheadline font-semibold">
                  <HardDrive className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>File Details</span>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10 text-xs">
                  <div>
                    <span className="text-neutral-500 block text-[11px] uppercase font-semibold">Dimensions</span>
                    <span className="text-white font-mono font-medium leading-tight block">
                      {asset.width} × {asset.height}
                    </span>
                    {megapixels && <span className="text-neutral-400 text-[11px]">({megapixels} MP)</span>}
                  </div>

                  <div>
                    <span className="text-neutral-500 block text-[11px] uppercase font-semibold">Format</span>
                    <span className="text-white font-mono font-medium uppercase block">
                      {asset.mime_type.replace('image/', '')}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 flex flex-col gap-1">
                  <span className="text-neutral-500 text-[11px] uppercase font-semibold">Storage Path</span>
                  <div className="text-[11px] text-neutral-300 break-all font-mono select-text bg-black/60 p-2.5 rounded-xl border border-white/10 leading-relaxed max-h-24 overflow-y-auto no-scrollbar">
                    {asset.path}
                  </div>
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </AnimatePresence>
  )
}
