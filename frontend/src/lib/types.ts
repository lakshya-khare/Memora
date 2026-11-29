export interface Face {
  id: string
  asset_id: string
  box_json: string
  confidence: number
  person_id?: string
  person_name?: string
}

export interface Person {
  id: string
  name: string
  kind: string
  cover_face_id?: string
  face_count?: number
}

export interface Album {
  id: string
  type: string
  title: string
  subtitle?: string
  cover_asset_id?: string
  photo_count?: number
  auto?: number
}

export interface Asset {
  id: string
  content_hash: string
  mime_type: string
  media_type: 'photo' | 'video'
  width: number
  height: number
  duration?: number
  taken_at: string
  year?: number
  month?: number
  day?: number
  camera_make?: string
  camera_model?: string
  iso?: number
  focal_length?: number
  f_number?: number
  exposure_time?: string
  lat?: number
  lon?: number
  path: string
  is_favorite: number
  status: string
  ai_caption?: string
  ai_category?: string
  ai_tags?: string[]
  similarity_score?: number
  faces?: Face[]
}

export interface ProgressState {
  active: boolean
  stage: string
  current: number
  total: number
  percent: number
  detail?: string
}

export interface AppSettings {
  auto_albums: boolean
  face_threshold: number
  hide_singleton_faces: boolean
  search_precision: 'strict' | 'balanced' | 'broad'
  strictly_offline: boolean
}

export interface SettingsResponse {
  settings: AppSettings
  hardware: {
    providers: string[]
    active_provider: string
    ai_ready: boolean
  }
  cache: {
    thumbnails_mb: number
    faces_mb: number
    db_mb: number
  }
}

export interface SystemStatus {
  status: string
  watched_folder: string | null
  is_watching: boolean
  total_assets: number
  ai_indexed_count?: number
  people_count?: number
  ai_ready?: boolean
  total_size_mb: number
  total_size_gb: number
  progress?: ProgressState
}

export interface HomeFeed {
  hero: {
    id: string
    title: string
    subtitle: string
    asset: Asset
  } | null
  recent_days: {
    date: string
    label: string
    count: number
    thumbnails: string[]
    lead_asset_id: string
  }[]
  people: Person[]
  albums: Album[]
  categories?: {
    name: string
    count: number
  }[]
  on_this_day?: Asset[]
  total_assets: number
}

export interface PlacesData {
  geotagged: {
    id: string
    lat: number
    lon: number
    place_name?: string
    taken_at?: string
    ai_caption?: string
    path: string
  }[]
  trip_places: Album[]
}
