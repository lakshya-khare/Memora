import type { Asset, SystemStatus, HomeFeed, Person, Album, SettingsResponse, AppSettings, PlacesData } from './types'

const BASE_URL = '/v1'

export async function fetchSystemStatus(): Promise<SystemStatus> {
  const res = await fetch(`${BASE_URL}/status`)
  if (!res.ok) throw new Error('Failed to fetch system status')
  return res.json()
}

export async function setLibraryFolder(folderPath: string): Promise<{ message: string; path: string }> {
  const res = await fetch(`${BASE_URL}/settings/library`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder_path: folderPath }),
  })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.detail || 'Failed to update library folder')
  }
  return res.json()
}

export async function triggerReindex(): Promise<{ message: string }> {
  const res = await fetch(`${BASE_URL}/library/reindex`, { method: 'POST' })
  if (!res.ok) throw new Error('Failed to start re-indexing')
  return res.json()
}

export async function fetchSettings(): Promise<SettingsResponse> {
  const res = await fetch(`${BASE_URL}/settings`)
  if (!res.ok) throw new Error('Failed to fetch settings')
  return res.json()
}

export async function updateSettings(updates: Partial<AppSettings>): Promise<{ settings: AppSettings }> {
  const res = await fetch(`${BASE_URL}/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  })
  if (!res.ok) throw new Error('Failed to save settings')
  return res.json()
}

export async function installAiModels(): Promise<{ status: string; message: string }> {
  const res = await fetch(`${BASE_URL}/system/install-models`, { method: 'POST' })
  if (!res.ok) throw new Error('Failed to start AI model download')
  return res.json()
}

export async function triggerRecluster(): Promise<{ message: string }> {
  const res = await fetch(`${BASE_URL}/people/recluster`, { method: 'POST' })
  if (!res.ok) throw new Error('Failed to start face re-clustering')
  return res.json()
}

export async function resetLibraryIndex(): Promise<{ message: string }> {
  const res = await fetch(`${BASE_URL}/library/reset`, { method: 'POST' })
  if (!res.ok) throw new Error('Failed to reset library index')
  return res.json()
}

export async function factoryReset(): Promise<{ message: string }> {
  const res = await fetch(`${BASE_URL}/library/factory-reset`, { method: 'POST' })
  if (!res.ok) throw new Error('Failed to perform factory reset')
  return res.json()
}

export async function fetchHomeFeed(): Promise<HomeFeed> {
  const res = await fetch(`${BASE_URL}/home`)
  if (!res.ok) throw new Error('Failed to fetch home feed')
  return res.json()
}

export async function fetchPhotos(params?: {
  limit?: number
  offset?: number
  year?: number
  month?: number
  favorite_only?: boolean
  album_id?: string
  person_id?: string
  category?: string
}): Promise<{ count: number; offset: number; assets: Asset[] }> {
  const query = new URLSearchParams()
  if (params?.limit) query.set('limit', String(params.limit))
  if (params?.offset) query.set('offset', String(params.offset))
  if (params?.year) query.set('year', String(params.year))
  if (params?.month) query.set('month', String(params.month))
  if (params?.favorite_only) query.set('favorite_only', 'true')
  if (params?.album_id) query.set('album_id', params.album_id)
  if (params?.person_id) query.set('person_id', params.person_id)
  if (params?.category) query.set('category', params.category)

  const res = await fetch(`${BASE_URL}/photos?${query.toString()}`)
  if (!res.ok) throw new Error('Failed to fetch photos')
  return res.json()
}

export async function fetchAssetDetail(assetId: string): Promise<Asset> {
  const res = await fetch(`${BASE_URL}/assets/${assetId}`)
  if (!res.ok) throw new Error('Failed to fetch asset detail')
  return res.json()
}

export async function fetchPeople(includeAll = false): Promise<{ people: Person[] }> {
  const res = await fetch(`${BASE_URL}/people?include_all=${includeAll ? 'true' : 'false'}`)
  if (!res.ok) throw new Error('Failed to fetch people')
  return res.json()
}

export async function deletePerson(personId: string): Promise<{ deleted: string }> {
  const res = await fetch(`${BASE_URL}/people/${personId}`, { method: 'DELETE' })
  if (!res.ok) throw new Error('Failed to delete face')
  return res.json()
}

export async function renamePerson(personId: string, name: string): Promise<{ id: string; name: string }> {
  const res = await fetch(`${BASE_URL}/people/${personId}/rename`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  if (!res.ok) throw new Error('Failed to rename person')
  return res.json()
}

export async function mergePerson(
  sourcePersonId: string,
  targetPersonId: string
): Promise<{ merged_into: string; name: string }> {
  const res = await fetch(`${BASE_URL}/people/${sourcePersonId}/merge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target_person_id: targetPersonId }),
  })
  if (!res.ok) throw new Error('Failed to merge person')
  return res.json()
}

export async function removeAssetFromPerson(
  personId: string,
  assetId: string
): Promise<{ removed_from: string; asset_id: string }> {
  const res = await fetch(`${BASE_URL}/people/${personId}/remove-asset/${assetId}`, {
    method: 'POST',
  })
  if (!res.ok) throw new Error('Failed to remove photo from person')
  return res.json()
}

export async function fetchAlbums(): Promise<{ albums: Album[] }> {
  const res = await fetch(`${BASE_URL}/albums`)
  if (!res.ok) throw new Error('Failed to fetch albums')
  return res.json()
}

export async function createAlbum(title: string, assetIds?: string[]): Promise<{ id: string; title: string; photo_count: number }> {
  const res = await fetch(`${BASE_URL}/albums`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, asset_ids: assetIds }),
  })
  if (!res.ok) throw new Error('Failed to create album')
  return res.json()
}

export async function renameAlbum(albumId: string, title: string): Promise<{ id: string; title: string }> {
  const res = await fetch(`${BASE_URL}/albums/${albumId}/rename`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  })
  if (!res.ok) throw new Error('Failed to rename album')
  return res.json()
}

export async function deleteAlbum(albumId: string): Promise<{ deleted: string }> {
  const res = await fetch(`${BASE_URL}/albums/${albumId}`, { method: 'DELETE' })
  if (!res.ok) throw new Error('Failed to delete album')
  return res.json()
}

export async function discoverSmartAlbums(): Promise<{ created: number; albums: Album[] }> {
  const res = await fetch(`${BASE_URL}/albums/smart-discover`, { method: 'POST' })
  if (!res.ok) throw new Error('Failed to discover smart albums')
  return res.json()
}

export async function addAssetsToAlbum(albumId: string, assetIds: string[]): Promise<{ added: number }> {
  const res = await fetch(`${BASE_URL}/albums/${albumId}/assets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ asset_ids: assetIds }),
  })
  if (!res.ok) throw new Error('Failed to add photos to album')
  return res.json()
}

export async function removeAssetsFromAlbum(albumId: string, assetIds: string[]): Promise<{ removed: number }> {
  const res = await fetch(`${BASE_URL}/albums/${albumId}/assets/remove`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ asset_ids: assetIds }),
  })
  if (!res.ok) throw new Error('Failed to remove photos from album')
  return res.json()
}

export async function batchAssetsAction(
  action: 'favorite' | 'unfavorite' | 'delete',
  assetIds: string[]
): Promise<{ action: string; count: number }> {
  const res = await fetch(`${BASE_URL}/assets/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, asset_ids: assetIds }),
  })
  if (!res.ok) throw new Error('Batch action failed')
  return res.json()
}

export async function fetchPlaces(): Promise<PlacesData> {
  const res = await fetch(`${BASE_URL}/places`)
  if (!res.ok) throw new Error('Failed to fetch places')
  return res.json()
}

export async function toggleFavorite(assetId: string): Promise<{ id: string; is_favorite: boolean }> {
  const res = await fetch(`${BASE_URL}/assets/${assetId}/favorite`, { method: 'POST' })
  if (!res.ok) throw new Error('Failed to toggle favorite')
  return res.json()
}

export async function searchAssets(
  q: string,
  limit = 60,
  offset = 0
): Promise<{
  query: string
  mode?: string
  results_count: number
  total_matches: number
  has_more: boolean
  assets: Asset[]
}> {
  const res = await fetch(
    `${BASE_URL}/search?q=${encodeURIComponent(q)}&limit=${limit}&offset=${offset}`,
    { method: 'POST' }
  )
  if (!res.ok) throw new Error('Failed to search assets')
  return res.json()
}

export function getThumbnailUrl(assetId: string, size: 'small' | 'large' = 'small'): string {
  return `${BASE_URL}/assets/${assetId}/thumb?size=${size}`
}

export function getFaceThumbnailUrl(faceId: string): string {
  return `${BASE_URL}/faces/${faceId}/thumb`
}

export function getOriginalUrl(assetId: string): string {
  return `${BASE_URL}/assets/${assetId}/original`
}
