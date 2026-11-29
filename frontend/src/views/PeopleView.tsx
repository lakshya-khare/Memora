import React, { useState, useEffect, useCallback } from 'react'
import { motion } from 'framer-motion'
import { Users, Edit3, Check, X, ArrowLeft, UserPlus, MoreHorizontal, UserMinus, Trash2, Play } from 'lucide-react'
import type { Person, Asset } from '../lib/types'
import {
  fetchPeople,
  renamePerson,
  mergePerson,
  deletePerson,
  removeAssetFromPerson,
  getFaceThumbnailUrl,
  fetchPhotos,
} from '../lib/api'
import { AssetTile } from '../components/AssetTile'
import { applePressScale, appleSpring } from '../lib/springs'

interface PeopleViewProps {
  onSelectAsset: (asset: Asset, list?: Asset[]) => void
  onStartSlideshow?: (assets: Asset[], title?: string) => void
  initialPerson?: { id: string; name: string } | null
  onClearInitialPerson?: () => void
}

const isAutoName = (name: string) => /^Person\s+\d+$/i.test(name.trim())

export const PeopleView: React.FC<PeopleViewProps> = ({
  onSelectAsset,
  onStartSlideshow,
  initialPerson,
  onClearInitialPerson,
}) => {
  const [people, setPeople] = useState<Person[]>([])
  const [showAddMore, setShowAddMore] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [selectedPerson, setSelectedPerson] = useState<Person | null>(null)
  const [personAssets, setPersonAssets] = useState<Asset[]>([])
  const [isLoadingAssets, setIsLoadingAssets] = useState(false)
  const [menuAssetId, setMenuAssetId] = useState<string | null>(null)

  const openPersonAlbum = useCallback(async (person: Person) => {
    setSelectedPerson(person)
    setIsLoadingAssets(true)
    try {
      const res = await fetchPhotos({ person_id: person.id, limit: 1000 })
      setPersonAssets(res.assets)
    } catch (e) {
      console.error(e)
    } finally {
      setIsLoadingAssets(false)
    }
  }, [])

  const loadPeople = useCallback(async () => {
    try {
      const res = await fetchPeople(true)
      setPeople(res.people)
      setSelectedPerson((curr) => (curr ? res.people.find((p) => p.id === curr.id) ?? curr : null))
      if (initialPerson) {
        const match = res.people.find((p) => p.id === initialPerson.id)
        openPersonAlbum(match ?? { id: initialPerson.id, name: initialPerson.name, kind: 'person' })
        onClearInitialPerson?.()
      }
    } catch (e) {
      console.error(e)
    }
  }, [initialPerson, openPersonAlbum, onClearInitialPerson])

  useEffect(() => {
    loadPeople()
  }, [loadPeople])

  const handleBackFromAlbum = () => {
    setSelectedPerson(null)
    setPersonAssets([])
  }

  const handleStartRename = (person: Person, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setEditingId(person.id)
    setEditName(isAutoName(person.name) ? '' : person.name)
  }

  const handleCancelRename = (e?: React.SyntheticEvent) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    setEditingId(null)
    setEditName('')
  }

  const handleSaveRename = async (personId: string, e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const trimmed = editName.trim()
    if (!trimmed) return

    try {
      // If typed name already matches an existing named person, merge cleanly into them
      const existingMatch = people.find(
        (p) => p.id !== personId && !isAutoName(p.name) && p.name.trim().toLowerCase() === trimmed.toLowerCase()
      )
      if (existingMatch) {
        await mergePerson(personId, existingMatch.id)
      } else {
        await renamePerson(personId, trimmed)
      }
      setEditingId(null)
      setEditName('')
      await loadPeople()
    } catch (err) {
      console.error(err)
    }
  }

  const handleMergeIntoExisting = async (sourceId: string, targetId: string) => {
    if (!targetId) return
    try {
      await mergePerson(sourceId, targetId)
      setEditingId(null)
      setEditName('')
      await loadPeople()
    } catch (err) {
      console.error(err)
    }
  }

  const handleRemoveFromPerson = async (assetId: string) => {
    if (!selectedPerson) return
    setMenuAssetId(null)
    try {
      await removeAssetFromPerson(selectedPerson.id, assetId)
      setPersonAssets((prev) => prev.filter((a) => a.id !== assetId))
      await loadPeople()
    } catch (err) {
      console.error(err)
    }
  }

  const handleDeletePerson = async (personId: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      await deletePerson(personId)
      setPeople((prev) => prev.filter((p) => p.id !== personId))
    } catch (err) {
      console.error(err)
    }
  }

  const namedPeople = people.filter((p) => !isAutoName(p.name))
  const unnamedPeople = people.filter((p) => isAutoName(p.name))

  // 1. IN-PAGE PERSON ALBUM VIEW
  if (selectedPerson) {
    const isEditing = editingId === selectedPerson.id

    return (
      <div
        onClick={() => {
          if (menuAssetId) setMenuAssetId(null)
        }}
        className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 pb-32 flex flex-col gap-6"
      >
        <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 apple-glass-nav flex items-center justify-between gap-4">
          <motion.button
            onClick={handleBackFromAlbum}
            whileTap={applePressScale}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-medium text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{showAddMore ? 'Back to Add More' : 'Back to People'}</span>
          </motion.button>

          {onStartSlideshow && personAssets.length > 0 && (
            <motion.button
              whileTap={applePressScale}
              onClick={() => onStartSlideshow(personAssets, selectedPerson.name)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Slideshow</span>
            </motion.button>
          )}
        </div>

        <div className="apple-glass-card rounded-3xl p-5 sm:p-6 border border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full p-0.5 bg-gradient-to-tr from-blue-500 via-indigo-500 to-purple-500 shrink-0 overflow-hidden">
              <div className="w-full h-full rounded-full bg-neutral-900 overflow-hidden flex items-center justify-center">
                {selectedPerson.cover_face_id ? (
                  <img
                    src={getFaceThumbnailUrl(selectedPerson.cover_face_id)}
                    alt={selectedPerson.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Users className="w-7 h-7 text-neutral-500" />
                )}
              </div>
            </div>

            <div>
              {isEditing ? (
                <form
                  onSubmit={(e) => handleSaveRename(selectedPerson.id, e)}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') handleCancelRename()
                    }}
                    placeholder="Enter name..."
                    autoFocus
                    className="px-3 py-1.5 rounded-xl bg-black/70 border border-blue-500 text-sm text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelRename}
                    className="p-1.5 rounded-xl bg-white/10 text-neutral-300 hover:bg-white/20"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <h1 className="sf-title-1 text-white">{selectedPerson.name}</h1>
                  <button
                    type="button"
                    onClick={(e) => handleStartRename(selectedPerson, e)}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
                    title="Rename person"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              )}
              <p className="sf-footnote text-neutral-400 mt-0.5">
                {personAssets.length} {personAssets.length === 1 ? 'item' : 'items'}
              </p>
            </div>
          </div>
        </div>

        {isLoadingAssets ? (
          <div className="p-12 text-center text-neutral-400 sf-footnote">Loading photos…</div>
        ) : personAssets.length === 0 ? (
          <div className="p-12 apple-glass-card rounded-3xl text-center text-neutral-400 sf-footnote">
            No photos found for this person.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {personAssets.map((asset) => (
              <AssetTile
                key={asset.id}
                asset={asset}
                favTopLeft
                onClick={() => {
                  setMenuAssetId(null)
                  onSelectAsset(asset, personAssets)
                }}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setMenuAssetId(menuAssetId === asset.id ? null : asset.id)
                  }}
                  className="absolute top-2 right-2 p-1.5 rounded-full bg-black/65 hover:bg-black/90 text-white border border-white/15 opacity-80 group-hover:opacity-100 transition-opacity z-10"
                  title="Options"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>

                {menuAssetId === asset.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-10 right-2 z-20 rounded-xl bg-neutral-900/95 border border-white/15 shadow-2xl p-1 min-w-[165px]"
                  >
                    <button
                      type="button"
                      onClick={() => handleRemoveFromPerson(asset.id)}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-rose-400 hover:bg-rose-500/15 transition-colors text-left font-medium"
                    >
                      <UserMinus className="w-3.5 h-3.5 shrink-0" />
                      <span>Not this person</span>
                    </button>
                  </div>
                )}
              </AssetTile>
            ))}
          </div>
        )}
      </div>
    )
  }

  // 2. ADD MORE (UNNAMED FACES) VIEW
  if (showAddMore) {
    return (
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 pb-32 flex flex-col gap-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
          <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 apple-glass-nav flex items-center gap-4">
            <motion.button
              onClick={() => {
                setShowAddMore(false)
                setEditingId(null)
              }}
              whileTap={applePressScale}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-medium text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to People</span>
            </motion.button>
            <div>
              <h1 className="sf-title-1 text-white">Add More People</h1>
              <p className="sf-footnote text-neutral-400">
                Name any face below to add them to your main People screen ({unnamedPeople.length} remaining).
              </p>
            </div>
          </div>
          </div>
        </div>

        {unnamedPeople.length === 0 ? (
          <div className="p-16 apple-glass-card rounded-3xl text-center flex flex-col items-center max-w-md mx-auto">
            <Users className="w-10 h-10 text-emerald-400 mb-3" />
            <h3 className="sf-title-3 text-white mb-1">All Caught Up</h3>
            <p className="sf-footnote text-neutral-400">
              Every detected face cluster has already been named.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
            {unnamedPeople.map((person) => {
              const isEditing = editingId === person.id

              return (
                <motion.div
                  key={person.id}
                  whileHover={isEditing ? undefined : { y: -4 }}
                  transition={appleSpring}
                  onClick={() => {
                    if (!isEditing) openPersonAlbum(person)
                  }}
                  className={`apple-glass-card rounded-3xl p-5 flex flex-col items-center gap-3 group border transition-all shadow-lg ${
                    isEditing ? 'border-blue-500/60 ring-1 ring-blue-500/30' : 'border-white/10 cursor-pointer hover:border-white/25'
                  }`}
                >
                  <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full p-1 bg-white/10 shadow-xl overflow-hidden shrink-0">
                    <div className="w-full h-full rounded-full bg-neutral-900 overflow-hidden flex items-center justify-center">
                      {person.cover_face_id ? (
                        <img
                          src={getFaceThumbnailUrl(person.cover_face_id)}
                          alt={person.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <Users className="w-10 h-10 text-neutral-500" />
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <form
                      onSubmit={(e) => handleSaveRename(person.id, e)}
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="flex flex-col gap-2 w-full"
                    >
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') handleCancelRename()
                        }}
                        autoFocus
                        placeholder="Type name..."
                        className="w-full px-2.5 py-1.5 rounded-xl bg-black/70 border border-blue-500 text-xs text-white text-center focus:outline-none"
                      />
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="submit"
                          className="flex-1 py-1 rounded-lg bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600 flex items-center justify-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelRename}
                          className="p-1.5 rounded-lg bg-white/10 text-neutral-300 hover:bg-white/20"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {namedPeople.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) handleMergeIntoExisting(person.id, e.target.value)
                          }}
                          className="w-full px-2 py-1.5 rounded-xl bg-white/5 border border-white/15 text-[11px] text-neutral-200 focus:outline-none focus:border-blue-500"
                        >
                          <option value="" disabled>
                            Or add to existing…
                          </option>
                          {namedPeople.map((np) => (
                            <option key={np.id} value={np.id} className="bg-neutral-900 text-white">
                              {np.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </form>
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 w-full">
                      <span className="sf-caption-1 text-neutral-400">
                        {person.face_count || 1} {(person.face_count || 1) === 1 ? 'photo' : 'photos'}
                      </span>
                      <div className="flex items-center gap-1.5 w-full">
                        <button
                          type="button"
                          onClick={(e) => handleStartRename(person, e)}
                          onPointerDown={(e) => e.stopPropagation()}
                          className="flex-1 py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-blue-500 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Name</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeletePerson(person.id, e)}
                          onPointerDown={(e) => e.stopPropagation()}
                          className="p-1.5 rounded-xl bg-white/5 hover:bg-rose-500/25 text-neutral-400 hover:text-rose-400 border border-white/10 transition-colors shrink-0"
                          title="Delete unwanted face"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  // 3. MAIN PEOPLE SCREEN (NAMED PEOPLE + "ADD MORE" BUTTON)
  return (
    <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 pb-32 flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="sf-large-title text-white">People & Pets</h1>
          <p className="sf-body text-neutral-400 mt-1">
            {namedPeople.length > 0
              ? 'Select a person to view their photos, or add more from detected faces.'
              : 'Click Add More to name faces and pin them here.'}
          </p>
        </div>

        <motion.button
          onClick={() => setShowAddMore(true)}
          whileTap={applePressScale}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-black font-semibold text-sm hover:bg-neutral-200 transition-colors shadow-lg"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add More{unnamedPeople.length > 0 ? ` (${unnamedPeople.length})` : ''}</span>
        </motion.button>
      </div>

      {namedPeople.length === 0 ? (
        <div className="p-16 apple-glass-card rounded-3xl text-center flex flex-col items-center max-w-md mx-auto gap-4">
          <div className="w-16 h-16 rounded-2xl bg-white/10 flex items-center justify-center text-blue-400">
            <UserPlus className="w-8 h-8" />
          </div>
          <div>
            <h3 className="sf-title-3 text-white mb-1">No Named People Yet</h3>
            <p className="sf-footnote text-neutral-400">
              {unnamedPeople.length > 0
                ? `${unnamedPeople.length} faces are ready to be named. Click Add More to select and name them.`
                : 'Select your photo folder in Settings to detect faces.'}
            </p>
          </div>
          {unnamedPeople.length > 0 && (
            <motion.button
              onClick={() => setShowAddMore(true)}
              whileTap={applePressScale}
              className="px-6 py-2.5 rounded-full bg-blue-500 hover:bg-blue-600 text-white text-sm font-semibold transition-colors"
            >
              Add More Faces
            </motion.button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
          {namedPeople.map((person) => {
            const isEditing = editingId === person.id

            return (
              <motion.div
                key={person.id}
                whileHover={isEditing ? undefined : { y: -4 }}
                transition={appleSpring}
                onClick={() => {
                  if (!isEditing) openPersonAlbum(person)
                }}
                className={`apple-glass-card rounded-3xl p-5 flex flex-col items-center gap-3 group border border-white/10 transition-all shadow-lg ${
                  isEditing ? 'border-blue-500/60 ring-1 ring-blue-500/30' : 'cursor-pointer hover:border-white/25'
                }`}
              >
                <motion.div
                  whileTap={isEditing ? undefined : applePressScale}
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-full p-1 bg-gradient-to-tr from-blue-500 via-indigo-500 to-purple-500 shadow-xl overflow-hidden shrink-0"
                >
                  <div className="w-full h-full rounded-full bg-neutral-900 overflow-hidden flex items-center justify-center">
                    {person.cover_face_id ? (
                      <img
                        src={getFaceThumbnailUrl(person.cover_face_id)}
                        alt={person.name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <Users className="w-10 h-10 text-neutral-500" />
                    )}
                  </div>
                </motion.div>

                {isEditing ? (
                  <form
                    onSubmit={(e) => handleSaveRename(person.id, e)}
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="flex flex-col gap-2 w-full"
                  >
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') handleCancelRename()
                      }}
                      autoFocus
                      placeholder="Enter name..."
                      className="w-full px-2.5 py-1.5 rounded-xl bg-black/70 border border-blue-500 text-xs text-white text-center focus:outline-none"
                    />
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="submit"
                        className="flex-1 py-1 rounded-lg bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600 flex items-center justify-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelRename}
                        className="p-1.5 rounded-lg bg-white/10 text-neutral-300 hover:bg-white/20"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col items-center gap-0.5 w-full">
                    <div className="flex items-center justify-center gap-1 w-full">
                      <span className="sf-headline text-white font-semibold truncate group-hover:text-blue-400 transition-colors">
                        {person.name}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleStartRename(person, e)}
                        onPointerDown={(e) => e.stopPropagation()}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                        title="Rename person"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="sf-caption-1 text-neutral-500">
                      {person.face_count || 1} {(person.face_count || 1) === 1 ? 'photo' : 'photos'}
                    </span>
                  </div>
                )}
              </motion.div>
            )
          })}

          {/* Inline Add More Card */}
          <motion.button
            onClick={() => setShowAddMore(true)}
            whileHover={{ y: -4 }}
            whileTap={applePressScale}
            transition={appleSpring}
            className="apple-glass-card rounded-3xl p-5 flex flex-col items-center justify-center gap-3 border border-dashed border-white/20 hover:border-white/40 transition-all min-h-[210px] text-neutral-300 hover:text-white"
          >
            <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center">
              <UserPlus className="w-7 h-7" />
            </div>
            <div className="text-center">
              <div className="sf-headline font-semibold">Add More</div>
              <div className="sf-caption-1 text-neutral-500">
                {unnamedPeople.length} unnamed
              </div>
            </div>
          </motion.button>
        </div>
      )}
    </div>
  )
}
