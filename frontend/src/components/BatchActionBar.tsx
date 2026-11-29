import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Heart, FolderPlus, Trash2, X, FolderMinus } from 'lucide-react'
import type { Album } from '../lib/types'
import { fetchAlbums, createAlbum, addAssetsToAlbum, batchAssetsAction, removeAssetsFromAlbum } from '../lib/api'
import { appleSpring, applePressScale } from '../lib/springs'

interface BatchActionBarProps {
  selectedIds: string[]
  albumId?: string
  onClearSelection: () => void
  onCompleted: () => void
}

export const BatchActionBar: React.FC<BatchActionBarProps> = ({
  selectedIds,
  albumId,
  onClearSelection,
  onCompleted,
}) => {
  const [albums, setAlbums] = useState<Album[]>([])
  const [showAlbumMenu, setShowAlbumMenu] = useState(false)
  const [newAlbumName, setNewAlbumName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (showAlbumMenu) {
      fetchAlbums()
        .then((res) => setAlbums(res.albums))
        .catch(() => {})
    }
  }, [showAlbumMenu])

  if (selectedIds.length === 0) return null

  const runBatch = async (action: 'favorite' | 'unfavorite' | 'delete') => {
    if (busy) return
    if (action === 'delete' && !window.confirm(`Remove ${selectedIds.length} items from Memora index? (Originals on disk stay safe)`)) {
      return
    }
    setBusy(true)
    try {
      await batchAssetsAction(action, selectedIds)
      onClearSelection()
      onCompleted()
    } finally {
      setBusy(false)
    }
  }

  const handleAddToAlbum = async (targetAlbumId: string) => {
    setBusy(true)
    try {
      await addAssetsToAlbum(targetAlbumId, selectedIds)
      setShowAlbumMenu(false)
      onClearSelection()
      onCompleted()
    } finally {
      setBusy(false)
    }
  }

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newAlbumName.trim()) return
    setBusy(true)
    try {
      await createAlbum(newAlbumName.trim(), selectedIds)
      setNewAlbumName('')
      setShowAlbumMenu(false)
      onClearSelection()
      onCompleted()
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveFromAlbum = async () => {
    if (!albumId) return
    setBusy(true)
    try {
      await removeAssetsFromAlbum(albumId, selectedIds)
      onClearSelection()
      onCompleted()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed bottom-24 inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
      <motion.div
        initial={{ y: 30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={appleSpring}
        className="pointer-events-auto relative apple-glass-dock rounded-full px-4 py-2.5 flex flex-wrap items-center gap-2 shadow-2xl border border-white/15"
      >
        <span className="px-2.5 py-1 rounded-full bg-blue-500 text-white text-xs font-bold font-mono">
          {selectedIds.length}
        </span>

        <motion.button
          whileTap={applePressScale}
          disabled={busy}
          onClick={() => runBatch('favorite')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors"
        >
          <Heart className="w-3.5 h-3.5 text-rose-400" />
          <span>Favorite</span>
        </motion.button>

        <div className="relative">
          <motion.button
            whileTap={applePressScale}
            disabled={busy}
            onClick={() => setShowAlbumMenu(!showAlbumMenu)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5 text-blue-400" />
            <span>Add to Album</span>
          </motion.button>

          {showAlbumMenu && (
            <div className="absolute bottom-12 left-0 w-64 rounded-2xl bg-neutral-900/95 border border-white/15 shadow-2xl p-3 flex flex-col gap-2 z-50">
              <form onSubmit={handleCreateAndAdd} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newAlbumName}
                  onChange={(e) => setNewAlbumName(e.target.value)}
                  placeholder="New album name..."
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-xl bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600"
                >
                  Create
                </button>
              </form>
              <div className="max-h-40 overflow-y-auto no-scrollbar flex flex-col gap-1 border-t border-white/10 pt-2">
                {albums.map((alb) => (
                  <button
                    key={alb.id}
                    type="button"
                    onClick={() => handleAddToAlbum(alb.id)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-neutral-200 hover:bg-white/10 truncate"
                  >
                    {alb.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {albumId && (
          <motion.button
            whileTap={applePressScale}
            disabled={busy}
            onClick={handleRemoveFromAlbum}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 text-xs font-medium text-amber-300 transition-colors"
          >
            <FolderMinus className="w-3.5 h-3.5" />
            <span>Remove from Album</span>
          </motion.button>
        )}

        <motion.button
          whileTap={applePressScale}
          disabled={busy}
          onClick={() => runBatch('delete')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-xs font-medium text-rose-400 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Delete</span>
        </motion.button>

        <button
          type="button"
          onClick={onClearSelection}
          className="p-1.5 rounded-full bg-white/5 hover:bg-white/15 text-neutral-400 hover:text-white"
          title="Clear selection"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </motion.div>
    </div>
  )
}
