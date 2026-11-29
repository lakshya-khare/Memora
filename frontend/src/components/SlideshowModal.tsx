import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Play, Pause, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Asset } from '../lib/types'
import { getThumbnailUrl, getOriginalUrl } from '../lib/api'

interface SlideshowModalProps {
  assets: Asset[] | null
  title?: string
  onClose: () => void
}

export const SlideshowModal: React.FC<SlideshowModalProps> = ({ assets, title = 'Memories', onClose }) => {
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [intervalSec, setIntervalSec] = useState<3 | 5 | 8>(4 as any)

  useEffect(() => {
    setIndex(0)
    setPlaying(true)
  }, [assets])

  useEffect(() => {
    if (!assets || assets.length === 0 || !playing) return
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % assets.length)
    }, intervalSec * 1000)
    return () => clearInterval(timer)
  }, [assets, playing, intervalSec])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!assets || assets.length === 0) return
      if (e.key === 'Escape') onClose()
      if (e.key === ' ') {
        e.preventDefault()
        setPlaying((p) => !p)
      }
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1) % assets.length)
      if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 + assets.length) % assets.length)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [assets, onClose])

  if (!assets || assets.length === 0) return null
  const current = assets[index] ?? assets[0]

  return (
    <div className="fixed inset-0 z-[110] bg-black flex flex-col justify-between overflow-hidden select-none">
      {/* Top Bar */}
      <div className="relative z-20 flex items-center justify-between px-6 py-5 bg-gradient-to-b from-black/80 to-transparent">
        <div>
          <span className="sf-title-3 text-white">{title}</span>
          <span className="ml-3 text-xs font-mono text-neutral-400">
            {index + 1} / {assets.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 rounded-full bg-white/10 border border-white/15 text-xs">
            {([3, 5, 8] as const).map((sec) => (
              <button
                key={sec}
                onClick={() => setIntervalSec(sec)}
                className={`px-2.5 py-1 rounded-full transition-colors ${
                  intervalSec === sec ? 'bg-white text-black font-semibold' : 'text-neutral-300'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>

          <button
            onClick={() => setPlaying(!playing)}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15"
            title={playing ? 'Pause (Space)' : 'Play (Space)'}
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>

          <button
            onClick={onClose}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15"
            title="Exit Slideshow (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Ken Burns Animated Slide */}
      <div className="absolute inset-0 flex items-center justify-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={{ opacity: 0, scale: 1.0 }}
            animate={{ opacity: 1, scale: 1.05 }}
            exit={{ opacity: 0 }}
            transition={{ opacity: { duration: 0.7 }, scale: { duration: intervalSec, ease: 'linear' } }}
            className="w-full h-full flex items-center justify-center p-6"
          >
            {current.media_type === 'video' ? (
              <video
                src={getOriginalUrl(current.id)}
                autoPlay
                muted
                playsInline
                className="max-h-full max-w-full object-contain rounded-xl shadow-2xl"
              />
            ) : (
              <img
                src={getThumbnailUrl(current.id, 'large')}
                alt=""
                className="max-h-full max-w-full object-contain shadow-2xl"
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Controls & Date Caption */}
      <div className="relative z-20 flex items-center justify-between px-6 py-6 bg-gradient-to-t from-black/85 to-transparent">
        <div>
          <div className="sf-headline text-white">
            {current.taken_at
              ? new Date(current.taken_at).toLocaleDateString(undefined, {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })
              : ''}
          </div>
          {current.ai_caption && (
            <div className="sf-footnote text-neutral-300 mt-0.5">{current.ai_caption}</div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIndex((i) => (i - 1 + assets.length) % assets.length)}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={() => setIndex((i) => (i + 1) % assets.length)}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  )
}
