import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { FolderArchive, MapPin, ArrowLeft, Plus, Edit3, Trash2, Check, X, CheckSquare, Play, Sparkles } from 'lucide-react'
import type { Album, Asset } from '../lib/types'
import {
  fetchAlbums,
  createAlbum,
  renameAlbum,
  deleteAlbum,
  discoverSmartAlbums,
  fetchPhotos,
  getThumbnailUrl,
} from '../lib/api'
import { AssetTile } from '../components/AssetTile'
import { BatchActionBar } from '../components/BatchActionBar'
import { applePressScale, appleSpring } from '../lib/springs'

interface AlbumsViewProps {
  onSelectAsset: (asset: Asset, list?: Asset[]) => void
  onStartSlideshow?: (assets: Asset[], title?: string) => void
  onRefresh?: () => void
}

export const AlbumsView: React.FC<AlbumsViewProps> = ({
  onSelectAsset,
  onStartSlideshow,
  onRefresh,
}) => {
  const [albums, setAlbums] = useState<Album[]>([])
  const [selectedAlbum, setSelectedAlbum] = useState<Album | null>(null)
  const [albumAssets, setAlbumAssets] = useState<Asset[]>([])
  const [isLoadingAssets, setIsLoadingAssets] = useState(false)

  // Custom album creation & rename state
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameText, setRenameText] = useState('')

  // Multi-select inside album
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [discovering, setDiscovering] = useState(false)
  const [discoverMsg, setDiscoverMsg] = useState<string | null>(null)

  const loadAlbums = async () => {
    try {
      const res = await fetchAlbums()
      setAlbums(res.albums)
      if (selectedAlbum) {
        const updated = res.albums.find((a) => a.id === selectedAlbum.id)
        if (updated) setSelectedAlbum(updated)
      }
    } catch (err) {
      console.error(err)
    }
  }

  useEffect(() => {
    loadAlbums()
  }, [])

  const openAlbum = async (album: Album) => {
    setSelectedAlbum(album)
    setRenaming(false)
    setSelectMode(false)
    setSelectedIds([])
    setIsLoadingAssets(true)
    try {
      const res = await fetchPhotos({ album_id: album.id, limit: 500 })
      setAlbumAssets(res.assets)
    } catch (e) {
      console.error(e)
    } finally {
      setIsLoadingAssets(false)
    }
  }

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) return
    try {
      await createAlbum(newTitle.trim())
      setNewTitle('')
      setCreating(false)
      await loadAlbums()
      onRefresh?.()
    } catch (err) {
      console.error(err)
    }
  }

  const handleRenameAlbum = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAlbum || !renameText.trim()) return
    try {
      await renameAlbum(selectedAlbum.id, renameText.trim())
      setRenaming(false)
      await loadAlbums()
      onRefresh?.()
    } catch (err) {
      console.error(err)
    }
  }

  const handleDeleteAlbum = async () => {
    if (!selectedAlbum) return
    if (!window.confirm(`Delete album "${selectedAlbum.title}"? Your photos will remain in Library.`)) return
    try {
      await deleteAlbum(selectedAlbum.id)
      setSelectedAlbum(null)
      setAlbumAssets([])
      await loadAlbums()
      onRefresh?.()
    } catch (err) {
      console.error(err)
    }
  }

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  // IN-PAGE ALBUM DETAIL VIEW
  if (selectedAlbum) {
    return (
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 pb-36 flex flex-col gap-6">
        <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 apple-glass-nav flex flex-wrap items-center justify-between gap-4">
          <motion.button
            onClick={() => {
              setSelectedAlbum(null)
              setAlbumAssets([])
              setSelectMode(false)
              setSelectedIds([])
            }}
            whileTap={applePressScale}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-medium text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Albums</span>
          </motion.button>

          <div className="flex flex-wrap items-center gap-2">
            {onStartSlideshow && albumAssets.length > 0 && (
              <motion.button
                whileTap={applePressScale}
                onClick={() => onStartSlideshow(albumAssets, selectedAlbum.title)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition-colors"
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
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium border transition-colors ${
                selectMode
                  ? 'bg-blue-500/20 text-blue-300 border-blue-500/35'
                  : 'bg-white/10 text-white hover:bg-white/15 border-white/15'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>{selectMode ? 'Done' : 'Select'}</span>
            </motion.button>

            <motion.button
              whileTap={applePressScale}
              onClick={handleDeleteAlbum}
              className="p-2 rounded-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/25 transition-colors"
              title="Delete Album"
            >
              <Trash2 className="w-4 h-4" />
            </motion.button>
          </div>
        </div>

        <div>
          {renaming ? (
            <form onSubmit={handleRenameAlbum} className="flex items-center gap-2 max-w-md">
              <input
                type="text"
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                autoFocus
                className="flex-1 px-3.5 py-2 rounded-xl bg-black/60 border border-blue-500 text-base text-white focus:outline-none"
              />
              <button
                type="submit"
                className="p-2 rounded-xl bg-blue-500 text-white hover:bg-blue-600"
              >
                <Check className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRenaming(false)}
                className="p-2 rounded-xl bg-white/10 text-neutral-300 hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2.5">
              <h1 className="sf-large-title text-white">{selectedAlbum.title}</h1>
              <button
                type="button"
                onClick={() => {
                  setRenameText(selectedAlbum.title)
                  setRenaming(true)
                }}
                className="p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
                title="Rename album"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            </div>
          )}
          <p className="sf-footnote text-neutral-400 mt-1">
            {albumAssets.length} {albumAssets.length === 1 ? 'item' : 'items'}
          </p>
        </div>

        {isLoadingAssets ? (
          <div className="p-12 text-center text-neutral-400 sf-footnote">Loading album…</div>
        ) : albumAssets.length === 0 ? (
          <div className="p-12 apple-glass-card rounded-3xl text-center text-neutral-400 sf-footnote">
            No items in this album yet. Use Select in Photos to add items here.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {albumAssets.map((asset) => (
              <AssetTile
                key={asset.id}
                asset={asset}
                selectable={selectMode}
                selected={selectedIds.includes(asset.id)}
                onToggleSelect={() => toggleId(asset.id)}
                onClick={() => onSelectAsset(asset, albumAssets)}
              />
            ))}
          </div>
        )}

        <BatchActionBar
          selectedIds={selectedIds}
          albumId={selectedAlbum.id}
          onClearSelection={() => {
            setSelectedIds([])
            setSelectMode(false)
          }}
          onCompleted={() => {
            openAlbum(selectedAlbum)
            loadAlbums()
            onRefresh?.()
          }}
        />
      </div>
    )
  }

  // ALBUMS GRID VIEW
  return (
    <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 pb-32 flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="sf-large-title text-white">Trips & Albums</h1>
          <p className="sf-body text-neutral-400 mt-1">
            Custom albums and folders automatically organized from your library.
          </p>
        </div>

        {!creating ? (
          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              onClick={async () => {
                setDiscovering(true)
                setDiscoverMsg(null)
                try {
                  const res = await discoverSmartAlbums()
                  setDiscoverMsg(
                    res.created > 0
                      ? `Created ${res.created} smart album${res.created === 1 ? '' : 's'} from uncategorized media.`
                      : 'All uncategorized events are already organized.'
                  )
                  await loadAlbums()
                  onRefresh?.()
                } catch (err) {
                  console.error(err)
                } finally {
                  setDiscovering(false)
                }
              }}
              disabled={discovering}
              whileTap={applePressScale}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs transition-colors"
            >
              <Sparkles className={`w-3.5 h-3.5 text-amber-400 ${discovering ? 'animate-spin' : ''}`} />
              <span>{discovering ? 'Discovering…' : 'Discover Smart Albums'}</span>
            </motion.button>
            <motion.button
              onClick={() => setCreating(true)}
              whileTap={applePressScale}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-black font-semibold text-sm hover:bg-neutral-200 transition-colors shadow-lg"
            >
              <Plus className="w-4 h-4" />
              <span>New Album</span>
            </motion.button>
          </div>
        ) : (
          <form onSubmit={handleCreateAlbum} className="flex items-center gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Album title..."
              autoFocus
              className="px-4 py-2 rounded-full bg-black/60 border border-blue-500 text-sm text-white focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="p-2 rounded-full bg-white/10 text-neutral-300 hover:bg-white/20"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>

      {discoverMsg && (
        <div className="px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs font-medium flex items-center justify-between">
          <span>{discoverMsg}</span>
          <button type="button" onClick={() => setDiscoverMsg(null)} className="text-amber-200 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {albums.length === 0 ? (
        <div className="p-16 apple-glass-card rounded-3xl text-center flex flex-col items-center max-w-md mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-white/10 flex items-center justify-center text-rose-400 mb-4">
            <FolderArchive className="w-8 h-8" />
          </div>
          <h3 className="sf-title-3 text-white mb-2">No Albums Yet</h3>
          <p className="sf-footnote text-neutral-400">
            Create a new album above or add subfolders in your watched library folder.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {albums.map((album) => (
            <motion.div
              key={album.id}
              whileHover={{ y: -4 }}
              whileTap={applePressScale}
              transition={appleSpring}
              onClick={() => openAlbum(album)}
              className="apple-glass-card rounded-3xl overflow-hidden cursor-pointer group border border-white/10 hover:border-white/25 transition-all shadow-xl"
            >
              <div className="relative aspect-[16/10] w-full bg-neutral-900 overflow-hidden">
                {album.cover_asset_id ? (
                  <img
                    src={getThumbnailUrl(album.cover_asset_id, 'large')}
                    alt={album.title}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-neutral-700">
                    <FolderArchive className="w-12 h-12" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />

                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 text-[11px] font-semibold text-rose-400 border border-white/15 flex items-center gap-1.5">
                  <MapPin className="w-3 h-3" />
                  <span className="uppercase tracking-wider">{album.type === 'custom' ? 'Album' : 'Trip'}</span>
                </div>
              </div>

              <div className="p-5 flex flex-col gap-1">
                <h3 className="sf-headline text-white font-bold group-hover:text-blue-400 transition-colors">
                  {album.title}
                </h3>
                <div className="flex items-center justify-between text-xs text-neutral-400 mt-1">
                  <span>{album.subtitle || 'Album'}</span>
                  <span className="font-mono text-neutral-300 font-medium">
                    {album.photo_count || 0} {(album.photo_count || 0) === 1 ? 'photo' : 'photos'}
                  </span>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  )
}
