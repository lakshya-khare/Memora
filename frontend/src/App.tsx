import { useState, useEffect, useCallback, useRef } from 'react'
import { ArrowUp, ArrowLeft, Play } from 'lucide-react'
import { AssetTile } from './components/AssetTile'
import { Header } from './components/Header'
import { Dock, type TabId } from './components/Dock'
import { Lightbox } from './components/Lightbox'
import { SlideshowModal } from './components/SlideshowModal'
import { HomeView } from './views/HomeView'
import { PhotosView } from './views/PhotosView'
import { PeopleView } from './views/PeopleView'
import { AlbumsView } from './views/AlbumsView'
import { SettingsView } from './views/SettingsView'
import { SearchView } from './views/SearchView'
import type { Asset, SystemStatus, HomeFeed } from './lib/types'
import { fetchSystemStatus, fetchHomeFeed, fetchPhotos } from './lib/api'

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home')
  const [status, setStatus] = useState<SystemStatus | null>(null)
  const [feed, setFeed] = useState<HomeFeed | null>(null)
  const [photos, setPhotos] = useState<Asset[]>([])
  const [favoriteOnly, setFavoriteOnly] = useState(false)
  const [activeAlbumId, setActiveAlbumId] = useState<string | undefined>(undefined)
  const [activePersonId, setActivePersonId] = useState<string | undefined>(undefined)
  const [activeCategory, setActiveCategory] = useState<string | undefined>(undefined)
  const [filterLabel, setFilterLabel] = useState<string | undefined>(undefined)
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null)
  const [lightboxList, setLightboxList] = useState<Asset[] | null>(null)
  const [lightboxLoadMore, setLightboxLoadMore] = useState<(() => Promise<Asset[]>) | null>(null)
  const [initialPerson, setInitialPerson] = useState<{ id: string; name: string } | null>(null)
  const [slideshow, setSlideshow] = useState<{ assets: Asset[]; title?: string } | null>(null)
  const [showScrollTop, setShowScrollTop] = useState(false)
  const [collectionView, setCollectionView] = useState<{
    title: string
    assets: Asset[]
    loading: boolean
  } | null>(null)
  const mainRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const saved = localStorage.getItem('memora_theme')
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.setAttribute('data-theme', saved)
    } else {
      document.documentElement.setAttribute('data-theme', 'dark')
    }
  }, [])

  const startSlideshow = (list: Asset[], title?: string) => {
    if (list.length > 0) setSlideshow({ assets: list, title })
  }

  const openLightbox = (asset: Asset, list?: Asset[], onLoadMore?: () => Promise<Asset[]>) => {
    setSelectedAsset(asset)
    setLightboxList(list || null)
    setLightboxLoadMore(() => onLoadMore || null)
  }

  // 1. Initial Data Fetch
  const loadInitialData = useCallback(async () => {
    try {
      const [s, f, p] = await Promise.all([
        fetchSystemStatus(),
        fetchHomeFeed(),
        fetchPhotos({
          limit: 5000,
          favorite_only: favoriteOnly,
          album_id: activeAlbumId,
          person_id: activePersonId,
          category: activeCategory,
        }),
      ])
      setStatus(s)
      setFeed(f)
      setPhotos(p.assets)
    } catch (err) {
      console.error('[Memora] Error fetching initial state:', err)
    }
  }, [favoriteOnly, activeAlbumId, activePersonId, activeCategory])

  const loadRef = useRef(loadInitialData)
  loadRef.current = loadInitialData

  useEffect(() => {
    loadInitialData()
  }, [loadInitialData])

  // 2. Real-time WebSocket Event Listener
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsUrl = `${protocol}//${window.location.host}/v1/events`
    let ws: WebSocket | null = null
    let closed = false

    const connectWs = () => {
      if (closed) return
      try {
        ws = new WebSocket(wsUrl)
        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data)
            if (data.type === 'PROGRESS' && data.progress) {
              setStatus((prev) => (prev ? { ...prev, progress: data.progress } : prev))
              if (!data.progress.active) {
                loadRef.current()
              }
            } else {
              loadRef.current()
            }
          } catch {
            // ignore malformed ws frame
          }
        }
        ws.onclose = () => {
          if (!closed) setTimeout(connectWs, 3000)
        }
      } catch {
        if (!closed) setTimeout(connectWs, 3000)
      }
    }

    connectWs()
    return () => {
      closed = true
      if (ws) ws.close()
    }
  }, [])

  // 3. Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && activeTab !== 'search') {
        e.preventDefault()
        setActiveTab('search')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeTab])

  const handleSelectPerson = (personId: string, personName?: string) => {
    setSelectedAsset(null)
    setCollectionView(null)
    setInitialPerson({ id: personId, name: personName || 'Person' })
    setActiveTab('people')
  }

  const handleSelectCategory = async (category: string) => {
    setSelectedAsset(null)
    setCollectionView({ title: category, assets: [], loading: true })
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    try {
      const res = await fetchPhotos({ category, limit: 1000 })
      setCollectionView({ title: category, assets: res.assets, loading: false })
    } catch {
      setCollectionView({ title: category, assets: [], loading: false })
    }
  }

  const handleClearFilters = () => {
    setActiveAlbumId(undefined)
    setActivePersonId(undefined)
    setActiveCategory(undefined)
    setFilterLabel(undefined)
  }

  return (
    <div className="h-screen overflow-hidden bg-black text-white flex flex-col selection:bg-blue-500/30 selection:text-white">
      {/* 1:1 Apple Frosted Glass Top Bar */}
      <Header
        status={status}
        onOpenSearch={() => {
          setCollectionView(null)
          setActiveTab('search')
        }}
        onOpenSettings={() => {
          setCollectionView(null)
          setActiveTab('settings')
        }}
        onNavigateHome={() => {
          setCollectionView(null)
          setActiveTab('home')
        }}
      />

      {/* Main Content Area */}
      <main
        ref={mainRef}
        onScroll={(e) => setShowScrollTop(e.currentTarget.scrollTop > 400)}
        className="flex-1 w-full overflow-y-auto no-scrollbar"
      >
        {collectionView ? (
          <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 pb-32 flex flex-col gap-6">
            <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 apple-glass-nav flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setCollectionView(null)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-medium text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              {collectionView.assets.length > 0 && (
                <button
                  type="button"
                  onClick={() => startSlideshow(collectionView.assets, collectionView.title)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Slideshow</span>
                </button>
              )}
            </div>

            <div>
              <h1 className="sf-large-title text-white">{collectionView.title}</h1>
              <p className="sf-footnote text-neutral-400 mt-1">
                {collectionView.loading
                  ? 'Loading collection…'
                  : `${collectionView.assets.length} ${collectionView.assets.length === 1 ? 'item' : 'items'}`}
              </p>
            </div>

            {!collectionView.loading && (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
                {collectionView.assets.map((asset) => (
                  <AssetTile
                    key={asset.id}
                    asset={asset}
                    onClick={() => openLightbox(asset, collectionView.assets)}
                  />
                ))}
              </div>
            )}
          </div>
        ) : activeTab === 'home' && (
          <HomeView
            feed={feed}
            onSelectAsset={(asset, list) => openLightbox(asset, list)}
            onSelectPerson={handleSelectPerson}
            onSelectCategory={handleSelectCategory}
            onStartSlideshow={startSlideshow}
            onNavigateToPhotos={() => {
              handleClearFilters()
              setActiveTab('photos')
            }}
            onNavigateToPeople={() => setActiveTab('people')}
            onNavigateToAlbums={() => setActiveTab('albums')}
            onNavigateToSettings={() => setActiveTab('settings')}
          />
        )}

        {!collectionView && activeTab === 'photos' && (
          <PhotosView
            assets={photos}
            onSelectAsset={(asset) => openLightbox(asset, photos)}
            onToggleFavoriteFilter={(fav) => setFavoriteOnly(fav)}
            isFavoriteFilterActive={favoriteOnly}
            filterLabel={filterLabel}
            onClearFilter={handleClearFilters}
            onStartSlideshow={startSlideshow}
            onRefresh={loadInitialData}
          />
        )}

        {!collectionView && activeTab === 'people' && (
          <PeopleView
            onSelectAsset={(asset, list) => openLightbox(asset, list)}
            onStartSlideshow={startSlideshow}
            initialPerson={initialPerson}
            onClearInitialPerson={() => setInitialPerson(null)}
          />
        )}

        {!collectionView && activeTab === 'albums' && (
          <AlbumsView
            onSelectAsset={(asset, list) => openLightbox(asset, list)}
            onStartSlideshow={startSlideshow}
            onRefresh={loadInitialData}
          />
        )}

        {!collectionView && activeTab === 'search' && (
          <SearchView
            onSelectAsset={(asset, list, onLoadMore) => openLightbox(asset, list, onLoadMore)}
            onRefresh={loadInitialData}
          />
        )}

        {!collectionView && activeTab === 'settings' && (
          <SettingsView
            status={status}
            onRefreshStatus={loadInitialData}
          />
        )}
      </main>

      {/* Floating Back-to-Top Pill when scrolled */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-24 right-6 z-40 p-3 rounded-full apple-glass-dock text-white hover:scale-105 active:scale-95 transition-transform shadow-2xl"
          title="Back to Top"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      )}

      {/* 1:1 Apple Suspended Liquid Glass Dock */}
      <Dock
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setCollectionView(null)
          if (tab === 'photos') handleClearFilters()
          setActiveTab(tab)
          mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      />

      {/* Full-screen Memories Slideshow */}
      {slideshow && (
        <SlideshowModal
          assets={slideshow.assets}
          title={slideshow.title}
          onClose={() => setSlideshow(null)}
        />
      )}

      {/* Full-screen 1:1 Apple Lightbox & Inspector */}
      {selectedAsset && (
        <Lightbox
          asset={selectedAsset}
          onClose={() => setSelectedAsset(null)}
          onSelectPerson={handleSelectPerson}
          onFavoriteChanged={(assetId, isFav) => {
            const favVal = isFav ? 1 : 0
            setPhotos((prev) => prev.map((a) => (a.id === assetId ? { ...a, is_favorite: favVal } : a)))
            setLightboxList((prev) => (prev ? prev.map((a) => (a.id === assetId ? { ...a, is_favorite: favVal } : a)) : prev))
            setSelectedAsset((prev) => (prev && prev.id === assetId ? { ...prev, is_favorite: favVal } : prev))
          }}
          onNext={async () => {
            const list = lightboxList || photos
            const idx = list.findIndex((p) => p.id === selectedAsset.id)
            if (idx >= 0 && idx < list.length - 1) {
              setSelectedAsset(list[idx + 1])
            } else if (idx === list.length - 1 && lightboxLoadMore) {
              const updated = await lightboxLoadMore()
              setLightboxList(updated)
              if (updated.length > list.length) {
                setSelectedAsset(updated[idx + 1])
              }
            }
          }}
          onPrev={() => {
            const list = lightboxList || photos
            const idx = list.findIndex((p) => p.id === selectedAsset.id)
            if (idx > 0) setSelectedAsset(list[idx - 1])
          }}
        />
      )}
    </div>
  )
}
