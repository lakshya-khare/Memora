import React from 'react'
import { motion } from 'framer-motion'
import { Play, Sparkles, Users, HardDrive, ArrowRight, Tag, FolderArchive } from 'lucide-react'
import type { HomeFeed, Asset } from '../lib/types'
import { getThumbnailUrl, getFaceThumbnailUrl } from '../lib/api'
import { appleSpring, applePressScale } from '../lib/springs'
import { AssetTile } from '../components/AssetTile'
import { PlacesView } from './PlacesView'

interface HomeViewProps {
  feed: HomeFeed | null
  onSelectAsset: (asset: Asset, list?: Asset[]) => void
  onSelectPerson?: (personId: string, personName: string) => void
  onSelectCategory?: (category: string) => void
  onStartSlideshow?: (assets: Asset[], title?: string) => void
  onNavigateToPhotos: () => void
  onNavigateToPeople?: () => void
  onNavigateToAlbums?: () => void
  onNavigateToSettings: () => void
}

export const HomeView: React.FC<HomeViewProps> = ({
  feed,
  onSelectAsset,
  onSelectPerson,
  onSelectCategory,
  onStartSlideshow,
  onNavigateToPhotos,
  onNavigateToPeople,
  onNavigateToAlbums,
  onNavigateToSettings,
}) => {
  if (!feed || feed.total_assets === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[75vh] px-6 text-center">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={appleSpring}
          className="max-w-md p-8 apple-glass-card rounded-3xl flex flex-col items-center"
        >
          <div className="w-16 h-16 rounded-2xl bg-white/10 flex items-center justify-center mb-6 text-amber-400">
            <Sparkles className="w-8 h-8" />
          </div>
          <h2 className="sf-title-2 text-white mb-2">Welcome to MEMORA</h2>
          <p className="sf-body text-neutral-400 mb-6 text-sm">
            Select your personal photos folder in Settings. MEMORA will continuously watch and index your memories in the background with zero cloud upload.
          </p>
          <motion.button
            onClick={onNavigateToSettings}
            whileTap={applePressScale}
            className="px-6 py-3 rounded-full bg-white text-black font-semibold text-sm hover:bg-neutral-200 transition-colors shadow-lg"
          >
            Configure Library Folder
          </motion.button>
        </motion.div>
      </div>
    )
  }

  const hero = feed.hero

  return (
    <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 pb-36 flex flex-col gap-14">
      {/* 1. THE BILLBOARD HERO MEMORY */}
      {hero && (
        <section className="relative">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={appleSpring}
            className="group relative rounded-3xl overflow-hidden apple-glass-card border border-white/15 cursor-pointer shadow-2xl"
            onClick={() => onSelectAsset(hero.asset)}
          >
            {/* Diffuse Ambient Background Glow */}
            <div
              className="absolute inset-0 bg-cover bg-center opacity-30 blur-3xl scale-125 transition-transform duration-700 group-hover:scale-135"
              style={{ backgroundImage: `url(${getThumbnailUrl(hero.asset.id, 'large')})` }}
            />

            {/* Photo Container (16:9 Aspect Ratio) */}
            <div className="relative aspect-[21/9] md:aspect-[16/7] w-full overflow-hidden bg-black/60">
              <img
                src={getThumbnailUrl(hero.asset.id, 'large')}
                alt=""
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
            </div>

            {/* Hero Editorial Caption */}
            <div className="absolute bottom-0 inset-x-0 p-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="sf-caption-2 uppercase tracking-widest text-amber-400 font-bold px-2 py-0.5 rounded-full bg-amber-400/10 border border-amber-400/20">
                    {hero.title}
                  </span>
                </div>
                <h1 className="sf-large-title text-white tracking-tight drop-shadow-md">
                  {hero.subtitle}
                </h1>
                <p className="sf-footnote text-neutral-300 mt-1 drop-shadow">
                  {hero.asset.camera_make} {hero.asset.camera_model ? `· ${hero.asset.camera_model}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-3">
                {onStartSlideshow && feed.on_this_day && feed.on_this_day.length > 0 && (
                  <motion.button
                    whileTap={applePressScale}
                    onClick={(e) => {
                      e.stopPropagation()
                      onStartSlideshow(feed.on_this_day!, hero.title)
                    }}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-black font-semibold text-sm hover:bg-neutral-200 transition-colors shadow-lg"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Play Memories</span>
                  </motion.button>
                )}
                <motion.button
                  whileTap={applePressScale}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectAsset(hero.asset)
                  }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/15 text-white font-semibold text-sm hover:bg-white/25 transition-colors border border-white/20"
                >
                  <span>Open Photo</span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </section>
      )}

      {/* 2. RECENT DAYS & OUTINGS */}
      {feed.recent_days && feed.recent_days.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="sf-title-2 text-white">Recent Moments</h2>
              <p className="sf-footnote text-neutral-400">Captured in your library</p>
            </div>
            <button
              onClick={onNavigateToPhotos}
              className="flex items-center gap-1 sf-subheadline text-blue-400 hover:text-blue-300 transition-colors"
            >
              <span>See Timeline</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {feed.recent_days.map((day) => (
              <motion.div
                key={day.date}
                whileHover={{ y: -4 }}
                transition={appleSpring}
                onClick={onNavigateToPhotos}
                className="apple-glass-card rounded-3xl p-4 flex flex-col gap-3 cursor-pointer group hover:border-white/25 transition-all"
              >
                {/* 3-Photo Clustered Thumbnail Frame */}
                <div className="grid grid-cols-3 gap-2 aspect-[4/3] rounded-2xl overflow-hidden bg-black/40 p-1">
                  {day.thumbnails.map((thumbId, idx) => (
                    <div
                      key={thumbId}
                      className={`relative rounded-xl overflow-hidden ${
                        idx === 0 ? 'col-span-2 row-span-2' : 'col-span-1'
                      }`}
                    >
                      <img
                        src={getThumbnailUrl(thumbId, 'small')}
                        alt=""
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    </div>
                  ))}
                </div>

                <div>
                  <h3 className="sf-headline text-white group-hover:text-blue-400 transition-colors">
                    {day.label}
                  </h3>
                  <span className="sf-caption-1 text-neutral-400">
                    {day.count} {day.count === 1 ? 'photo' : 'photos'}
                  </span>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* 3. FEATURED MEMORIES / ON THIS DAY */}
      {feed.on_this_day && feed.on_this_day.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="sf-title-2 text-white">Featured Memories</h2>
              <p className="sf-footnote text-neutral-400">On This Day & curated highlights</p>
            </div>
            {onStartSlideshow && (
              <motion.button
                whileTap={applePressScale}
                onClick={() => onStartSlideshow(feed.on_this_day!, 'Featured Memories')}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/15 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play Slideshow</span>
              </motion.button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {feed.on_this_day.slice(0, 12).map((asset) => (
              <AssetTile
                key={asset.id}
                asset={asset}
                onClick={() => onSelectAsset(asset, feed.on_this_day)}
              />
            ))}
          </div>
        </section>
      )}

      {/* 4. PEOPLE & PETS STRIP */}
      {feed.people && feed.people.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="sf-title-2 text-white">People & Pets</h2>
              <p className="sf-footnote text-neutral-400">Recognized in your library</p>
            </div>
            {onNavigateToPeople && (
              <button
                onClick={onNavigateToPeople}
                className="flex items-center gap-1 sf-subheadline text-blue-400 hover:text-blue-300 transition-colors"
              >
                <span>See All</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-6 overflow-x-auto pb-4 no-scrollbar">
            {feed.people.map((person) => (
              <motion.div
                key={person.id}
                whileHover={{ scale: 1.05 }}
                whileTap={applePressScale}
                transition={appleSpring}
                onClick={() => onSelectPerson && onSelectPerson(person.id, person.name)}
                className="flex flex-col items-center gap-2 cursor-pointer shrink-0 group"
              >
                <div className="w-20 h-20 rounded-full p-0.5 bg-gradient-to-tr from-blue-500 to-indigo-500 shadow-lg">
                  <div className="w-full h-full rounded-full bg-neutral-900 overflow-hidden flex items-center justify-center text-neutral-400">
                    {person.cover_face_id ? (
                      <img
                        src={getFaceThumbnailUrl(person.cover_face_id)}
                        alt={person.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <Users className="w-7 h-7" />
                    )}
                  </div>
                </div>
                <span className="sf-subheadline text-white font-medium group-hover:text-blue-400 transition-colors">
                  {person.name}
                </span>
                {person.face_count !== undefined && (
                  <span className="text-[11px] text-neutral-500 -mt-1.5 font-mono">
                    {person.face_count}
                  </span>
                )}
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* 5. PLACES & INTERACTIVE MAP */}
      <section>
        <PlacesView embedded onSelectAsset={onSelectAsset} />
      </section>

      {/* 6. ALBUMS & COLLECTIONS */}
      {feed.albums && feed.albums.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="sf-title-2 text-white">Albums & Collections</h2>
              <p className="sf-footnote text-neutral-400">Curated and custom collections</p>
            </div>
            {onNavigateToAlbums && (
              <button
                onClick={onNavigateToAlbums}
                className="flex items-center gap-1 sf-subheadline text-blue-400 hover:text-blue-300 transition-colors"
              >
                <span>See All</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
            {feed.albums.slice(0, 6).map((album) => (
              <motion.button
                key={album.id}
                whileHover={{ y: -3 }}
                whileTap={applePressScale}
                transition={appleSpring}
                onClick={() => onNavigateToAlbums && onNavigateToAlbums()}
                className="apple-glass-card rounded-2xl overflow-hidden border border-white/10 hover:border-white/25 transition-all text-left group"
              >
                <div className="aspect-square bg-neutral-900 overflow-hidden flex items-center justify-center text-neutral-600">
                  {album.cover_asset_id ? (
                    <img
                      src={getThumbnailUrl(album.cover_asset_id, 'small')}
                      alt={album.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <FolderArchive className="w-8 h-8" />
                  )}
                </div>
                <div className="p-3">
                  <div className="sf-subheadline text-white font-semibold truncate">{album.title}</div>
                  {album.photo_count !== undefined && (
                    <div className="text-xs text-neutral-400 font-mono">{album.photo_count} items</div>
                  )}
                </div>
              </motion.button>
            ))}
          </div>
        </section>
      )}

      {/* 7. CATEGORIES */}
      {feed.categories && feed.categories.length > 0 && (
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="sf-title-2 text-white">Categories</h2>
            <p className="sf-footnote text-neutral-400">Organized by content</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {feed.categories.map((cat) => (
              <motion.button
                key={cat.name}
                whileHover={{ y: -3 }}
                whileTap={applePressScale}
                transition={appleSpring}
                onClick={() => onSelectCategory && onSelectCategory(cat.name)}
                className="apple-glass-card rounded-2xl p-4 flex flex-col items-start gap-2 border border-white/10 hover:border-white/25 transition-all text-left"
              >
                <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-blue-400">
                  <Tag className="w-4 h-4" />
                </div>
                <div>
                  <div className="sf-subheadline text-white font-semibold">{cat.name}</div>
                  <div className="text-xs text-neutral-400 font-mono">{cat.count} items</div>
                </div>
              </motion.button>
            ))}
          </div>
        </section>
      )}

      {/* 4. LIBRARY VITALITY FOOTER */}
      <section className="apple-glass-card rounded-3xl p-6 flex flex-col md:flex-row items-center justify-between gap-4 border border-white/10">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <HardDrive className="w-6 h-6" />
          </div>
          <div>
            <h4 className="sf-headline text-white">Local Library</h4>
            <p className="sf-footnote text-neutral-400">
              {feed.total_assets.toLocaleString()} items synced directly from your folder. Stored privately on your device.
            </p>
          </div>
        </div>

        <motion.button
          onClick={onNavigateToSettings}
          whileTap={applePressScale}
          className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/15 transition-colors shrink-0"
        >
          Manage Library
        </motion.button>
      </section>
    </div>
  )
}
