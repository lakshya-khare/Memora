import React, { useState, useEffect } from 'react'
import { MapPin, Compass, ArrowLeft } from 'lucide-react'
import { motion } from 'framer-motion'
import type { PlacesData, Asset, Album } from '../lib/types'
import { fetchPlaces, fetchPhotos, getThumbnailUrl } from '../lib/api'
import { AssetTile } from '../components/AssetTile'
import { applePressScale, appleSpring } from '../lib/springs'

interface PlacesViewProps {
  onSelectAsset: (asset: Asset, list?: Asset[]) => void
  embedded?: boolean
}

export const PlacesView: React.FC<PlacesViewProps> = ({ onSelectAsset, embedded = false }) => {
  const [data, setData] = useState<PlacesData | null>(null)
  const [selectedPlace, setSelectedPlace] = useState<Album | null>(null)
  const [placeAssets, setPlaceAssets] = useState<Asset[]>([])

  useEffect(() => {
    fetchPlaces()
      .then(setData)
      .catch((e) => console.error(e))
  }, [])

  const openPlace = async (place: Album) => {
    setSelectedPlace(place)
    try {
      const res = await fetchPhotos({ album_id: place.id, limit: 500 })
      setPlaceAssets(res.assets)
    } catch (e) {
      console.error(e)
    }
  }

  if (selectedPlace) {
    return (
      <div
        className={
          embedded
            ? 'flex flex-col gap-5'
            : 'w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 pb-32 flex flex-col gap-6'
        }
      >
        <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 apple-glass-nav">
          <motion.button
            onClick={() => {
              setSelectedPlace(null)
              setPlaceAssets([])
            }}
            whileTap={applePressScale}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-medium text-white w-max"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Places</span>
          </motion.button>
        </div>

        <div>
          <h1 className="sf-large-title text-white">{selectedPlace.title}</h1>
          <p className="sf-footnote text-neutral-400 mt-1">{placeAssets.length} items</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {placeAssets.map((asset) => (
            <AssetTile key={asset.id} asset={asset} onClick={() => onSelectAsset(asset, placeAssets)} />
          ))}
        </div>
      </div>
    )
  }

  const geotagged = data?.geotagged || []
  const tripPlaces = data?.trip_places || []

  // Equirectangular projection for offline world map pins
  const project = (lat: number, lon: number) => ({
    x: ((lon + 180) / 360) * 100,
    y: ((90 - lat) / 180) * 100,
  })

  return (
    <div
      className={
        embedded
          ? 'flex flex-col gap-5'
          : 'w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 pb-32 flex flex-col gap-8'
      }
    >
      <div>
        {embedded ? (
          <>
            <h2 className="sf-title-2 text-white">Places</h2>
            <p className="sf-footnote text-neutral-400">
              Explore geotagged coordinates and trip locations across your library
            </p>
          </>
        ) : (
          <>
            <h1 className="sf-large-title text-white">Places</h1>
            <p className="sf-body text-neutral-400 mt-1">
              Explore geotagged coordinates and trip locations across your library.
            </p>
          </>
        )}
      </div>

      {/* Offline Interactive World Pin Canvas */}
      <div className="apple-glass-card rounded-3xl border border-white/10 p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Compass className="w-4 h-4 text-blue-400" />
            <span>GPS Coordinate Map</span>
          </div>
          <span className="text-xs font-mono text-neutral-400">
            {geotagged.length} geotagged {geotagged.length === 1 ? 'photo' : 'photos'}
          </span>
        </div>

        <div className="relative w-full aspect-[2.2/1] min-h-[220px] rounded-2xl bg-neutral-950 border border-white/10 overflow-hidden">
          {/* Subtle Latitude/Longitude Grid */}
          <svg viewBox="0 0 100 50" className="w-full h-full opacity-25">
            {[10, 20, 30, 40].map((y) => (
              <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#52525b" strokeWidth="0.15" />
            ))}
            {[20, 40, 60, 80].map((x) => (
              <line key={x} x1={x} y1="0" x2={x} y2="50" stroke="#52525b" strokeWidth="0.15" />
            ))}
          </svg>

          {geotagged.length === 0 ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
              <MapPin className="w-8 h-8 text-neutral-600 mb-2" />
              <p className="sf-footnote text-neutral-400">
                No EXIF GPS coordinates found in the current library. Trip & folder locations are shown below.
              </p>
            </div>
          ) : (
            geotagged.slice(0, 200).map((item) => {
              const pos = project(item.lat, item.lon)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    onSelectAsset({
                      id: item.id,
                      content_hash: item.id,
                      mime_type: 'image/jpeg',
                      media_type: 'photo',
                      width: 0,
                      height: 0,
                      taken_at: item.taken_at || '',
                      path: item.path,
                      is_favorite: 0,
                      status: 'READY',
                      lat: item.lat,
                      lon: item.lon,
                    })
                  }
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 border-white shadow-lg overflow-hidden hover:scale-125 transition-transform z-10"
                  title={`${item.lat.toFixed(2)}, ${item.lon.toFixed(2)}`}
                >
                  <img src={getThumbnailUrl(item.id, 'small')} alt="" className="w-full h-full object-cover" />
                </button>
              )
            })
          )}
        </div>
      </div>

      {/* Trip & Folder Locations */}
      {tripPlaces.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="sf-title-2 text-white">Trips & Locations</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {tripPlaces.map((place) => (
              <motion.div
                key={place.id}
                whileHover={{ y: -4 }}
                whileTap={applePressScale}
                transition={appleSpring}
                onClick={() => openPlace(place)}
                className="apple-glass-card rounded-3xl overflow-hidden cursor-pointer border border-white/10 hover:border-white/25 transition-all group"
              >
                <div className="relative aspect-[16/10] bg-neutral-900 overflow-hidden">
                  {place.cover_asset_id && (
                    <img
                      src={getThumbnailUrl(place.cover_asset_id, 'large')}
                      alt={place.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between">
                    <span className="sf-headline text-white truncate">{place.title}</span>
                    <span className="text-xs font-mono text-neutral-300">{place.photo_count}</span>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
