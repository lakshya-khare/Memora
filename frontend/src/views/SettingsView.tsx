import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import {
  FolderSync,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sparkles,
  Users,
  Search,
  Cpu,
  HardDrive,
  Trash2,
  Sun,
  Moon,
  Palette,
} from 'lucide-react'
import type { SystemStatus, SettingsResponse, AppSettings } from '../lib/types'
import {
  setLibraryFolder,
  triggerReindex,
  fetchSettings,
  updateSettings,
  triggerRecluster,
  resetLibraryIndex,
  factoryReset,
  installAiModels,
} from '../lib/api'
import { applePressScale } from '../lib/springs'

interface SettingsViewProps {
  status: SystemStatus | null
  onRefreshStatus: () => void
}

const ToggleSwitch: React.FC<{ checked: boolean; onChange: (val: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
      checked ? 'bg-emerald-500' : 'bg-white/15'
    }`}
  >
    <span
      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
)

export const SettingsView: React.FC<SettingsViewProps> = ({ status, onRefreshStatus }) => {
  const [folderInput, setFolderInput] = useState(status?.watched_folder || '')
  const [isSaving, setIsSaving] = useState(false)
  const [isReindexing, setIsReindexing] = useState(false)
  const [isReclustering, setIsReclustering] = useState(false)
  const [confirmAction, setConfirmAction] = useState<'reset' | 'factory' | null>(null)
  const [settingsData, setSettingsData] = useState<SettingsResponse | null>(null)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('memora_theme') === 'light' ? 'light' : 'dark'
  )

  const handleThemeChange = (next: 'dark' | 'light') => {
    setTheme(next)
    localStorage.setItem('memora_theme', next)
    document.documentElement.setAttribute('data-theme', next)
  }

  const loadSettings = async () => {
    try {
      const res = await fetchSettings()
      setSettingsData(res)
    } catch (e) {
      console.error(e)
    }
  }

  useEffect(() => {
    loadSettings()
  }, [])

  useEffect(() => {
    setFolderInput(status?.watched_folder || '')
  }, [status?.watched_folder])

  const handleSettingChange = async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    if (!settingsData) return
    const optimistic = { ...settingsData, settings: { ...settingsData.settings, [key]: value } }
    setSettingsData(optimistic)
    try {
      const res = await updateSettings({ [key]: value })
      setSettingsData((prev) => (prev ? { ...prev, settings: res.settings } : prev))
      onRefreshStatus()
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to save setting' })
      loadSettings()
    }
  }

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!folderInput.trim()) return

    setIsSaving(true)
    setMessage(null)

    try {
      const res = await setLibraryFolder(folderInput.trim())
      setMessage({ type: 'success', text: res.message })
      onRefreshStatus()
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to watch directory' })
    } finally {
      setIsSaving(false)
    }
  }

  const handleForceReindex = async () => {
    setIsReindexing(true)
    try {
      const res = await triggerReindex()
      setMessage({ type: 'success', text: res.message })
      setTimeout(onRefreshStatus, 1000)
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to trigger scan' })
    } finally {
      setIsReindexing(false)
    }
  }

  const handleRecluster = async () => {
    setIsReclustering(true)
    try {
      const res = await triggerRecluster()
      setMessage({ type: 'success', text: res.message })
      setTimeout(onRefreshStatus, 1500)
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to re-cluster faces' })
    } finally {
      setIsReclustering(false)
    }
  }

  const handleResetIndex = async () => {
    try {
      const res = await resetLibraryIndex()
      setConfirmAction(null)
      setMessage({ type: 'success', text: res.message })
      onRefreshStatus()
      loadSettings()
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to reset index' })
    }
  }

  const handleFactoryReset = async () => {
    try {
      const res = await factoryReset()
      setConfirmAction(null)
      setFolderInput('')
      setMessage({ type: 'success', text: res.message })
      onRefreshStatus()
      loadSettings()
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to factory reset' })
    }
  }

  const s = settingsData?.settings

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-32 flex flex-col gap-7">
      <div>
        <h1 className="sf-large-title text-white">Settings</h1>
        <p className="sf-body text-neutral-400 mt-1">
          Manage appearance, library import, AI search & face recognition, and system storage.
        </p>
      </div>

      {/* Quick Category Jump Bar */}
      <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 apple-glass-nav flex flex-wrap items-center gap-2">
        {[
          { id: 'settings-ui', label: 'UI Settings' },
          { id: 'settings-import', label: 'Import Settings' },
          { id: 'settings-ai', label: 'AI & Search Settings' },
          { id: 'settings-system', label: 'System Settings' },
        ].map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => document.getElementById(cat.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white transition-colors"
          >
            {cat.label}
          </button>
        ))}
      </div>

      {message && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className={`flex items-center gap-2 p-4 rounded-2xl border text-xs font-medium ${
            message.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
              : 'bg-rose-500/10 text-rose-300 border-rose-500/20'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </motion.div>
      )}

      {/* 1. UI SETTINGS */}
      <div id="settings-ui" className="scroll-mt-32 flex flex-col gap-3">
        <span className="sf-caption-2 uppercase tracking-widest text-neutral-400 px-1">UI Settings</span>
        <section className="apple-glass-card rounded-3xl p-7 border border-white/10 flex flex-col gap-5 shadow-xl">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h2 className="sf-title-3 text-white">Appearance</h2>
              <p className="sf-footnote text-neutral-400 mt-0.5">
                Switch between OLED Dark and Apple Light interface modes.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-white/10">
            <div>
              <div className="sf-subheadline text-white font-medium">Theme Mode</div>
              <div className="sf-caption-1 text-neutral-400">
                Lightbox and Slideshow stay dark for accurate photo viewing
              </div>
            </div>
            <div className="flex items-center p-1 rounded-full bg-white/5 border border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => handleThemeChange('dark')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs transition-colors ${
                  theme === 'dark'
                    ? 'bg-neutral-800 text-white font-semibold shadow-sm'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => handleThemeChange('light')}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs transition-colors ${
                  theme === 'light'
                    ? 'bg-white text-black font-semibold shadow-sm border border-black/10'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* 2. IMPORT SETTINGS */}
      <div id="settings-import" className="scroll-mt-32 flex flex-col gap-3">
        <span className="sf-caption-2 uppercase tracking-widest text-neutral-400 px-1">Import Settings</span>
        <section className="apple-glass-card rounded-3xl p-7 border border-white/10 flex flex-col gap-6 shadow-xl">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
            <FolderSync className="w-5 h-5" />
          </div>
          <div>
            <h2 className="sf-title-3 text-white">Library & Folder Sync</h2>
            <p className="sf-footnote text-neutral-400 mt-0.5">
              MEMORA watches your parent folder recursively. Unchanged files are skipped automatically on startup.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveFolder} className="flex flex-col gap-2">
          <label className="sf-caption-1 text-neutral-300 font-medium">Watched Folder Path</label>
          <div className="flex items-center gap-3">
            <input
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="e.g. D:\Photos or C:\Users\Username\Pictures"
              className="flex-1 px-4 py-3 rounded-2xl bg-black/50 border border-white/15 text-white font-mono text-sm focus:outline-none focus:border-blue-500 transition-colors shadow-inner"
            />
            <motion.button
              type="submit"
              disabled={isSaving}
              whileTap={applePressScale}
              className="px-6 py-3 rounded-2xl bg-white text-black font-semibold text-sm hover:bg-neutral-200 transition-colors shadow-lg disabled:opacity-50 shrink-0"
            >
              {isSaving ? 'Connecting…' : 'Set Folder'}
            </motion.button>
          </div>
        </form>

        {/* Live AI Pipeline Progress Bar */}
        {status?.progress?.active && (
          <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/25 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white font-semibold">{status.progress.stage}</span>
              <span className="text-blue-300 font-mono font-semibold">
                {status.progress.percent}%
                {status.progress.total > 0 ? ` (${status.progress.current} / ${status.progress.total})` : ''}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-black/40 overflow-hidden">
              <motion.div
                className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${status.progress.percent}%` }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
              />
            </div>
            {status.progress.detail && (
              <span className="text-[11px] text-neutral-400 font-mono truncate">
                Processing: {status.progress.detail}
              </span>
            )}
          </div>
        )}

        {/* Sync Toggles */}
        {s && (
          <div className="divide-y divide-white/10 border-t border-white/10 pt-2">
            <div className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="sf-subheadline text-white font-medium">Auto-Cluster Subfolders as Trips</div>
                <div className="sf-caption-1 text-neutral-400">
                  Create smart albums automatically from folder names (e.g. Goa 2017)
                </div>
              </div>
              <ToggleSwitch
                checked={s.auto_albums}
                onChange={(val) => handleSettingChange('auto_albums', val)}
              />
            </div>
          </div>
        )}
      </section>
      </div>

      {/* 3. AI & SEARCH SETTINGS */}
      {s && (
        <div id="settings-ai" className="scroll-mt-32 flex flex-col gap-3">
          <span className="sf-caption-2 uppercase tracking-widest text-neutral-400 px-1">AI & Search Settings</span>
          <section className="apple-glass-card rounded-3xl p-7 border border-white/10 flex flex-col gap-5 shadow-xl">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="sf-title-3 text-white">People & Face Recognition</h2>
              <p className="sf-footnote text-neutral-400 mt-0.5">
                Adjust how strictly faces are grouped into people.
              </p>
            </div>
          </div>

          <div className="divide-y divide-white/10">
            <div className="py-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="sf-subheadline text-white font-medium">Identity Match Sensitivity</div>
                  <div className="sf-caption-1 text-neutral-400">
                    Lower merges more photos per person; higher separates lookalikes strictly
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-white/10 font-mono text-xs text-blue-300 font-semibold">
                  {s.face_threshold.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.32}
                max={0.56}
                step={0.02}
                value={s.face_threshold}
                onChange={(e) => handleSettingChange('face_threshold', parseFloat(e.target.value))}
                className="w-full accent-blue-500 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-neutral-500">
                <span>Loose (0.32)</span>
                <span>Balanced (0.42)</span>
                <span>Strict (0.56)</span>
              </div>
            </div>

            <div className="py-4 flex items-center justify-between gap-4">
              <div>
                <div className="sf-subheadline text-white font-medium">Hide Single-Photo Crowd Faces</div>
                <div className="sf-caption-1 text-neutral-400">
                  Only show people appearing in 2 or more photos in People & Pets
                </div>
              </div>
              <ToggleSwitch
                checked={s.hide_singleton_faces}
                onChange={(val) => handleSettingChange('hide_singleton_faces', val)}
              />
            </div>

            <div className="pt-4 flex items-center justify-between gap-4">
              <div>
                <div className="sf-subheadline text-white font-medium">Re-Cluster Existing Faces</div>
                <div className="sf-caption-1 text-neutral-400">
                  Apply the sensitivity slider above across all detected faces immediately
                </div>
              </div>
              <motion.button
                onClick={handleRecluster}
                disabled={isReclustering}
                whileTap={applePressScale}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/15 transition-colors shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isReclustering ? 'animate-spin' : ''}`} />
                <span>{isReclustering ? 'Clustering…' : 'Re-Cluster People'}</span>
              </motion.button>
            </div>
          </div>
        </section>

        <section className="apple-glass-card rounded-3xl p-7 border border-white/10 flex flex-col gap-5 shadow-xl">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
              <Search className="w-5 h-5" />
            </div>
            <div>
              <h2 className="sf-title-3 text-white">Search & Performance</h2>
              <p className="sf-footnote text-neutral-400 mt-0.5">
                Tune natural-language search precision and local hardware acceleration.
              </p>
            </div>
          </div>

          <div className="divide-y divide-white/10">
            <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="sf-subheadline text-white font-medium">Search Precision Mode</div>
                <div className="sf-caption-1 text-neutral-400">
                  Controls how tightly semantic search filters out unrelated photos
                </div>
              </div>
              <div className="flex items-center p-1 rounded-full bg-black/50 border border-white/10 shrink-0">
                {(['strict', 'balanced', 'broad'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => handleSettingChange('search_precision', mode)}
                    className={`px-3.5 py-1.5 rounded-full text-xs capitalize transition-colors ${
                      s.search_precision === mode
                        ? 'bg-white text-black font-semibold shadow-sm'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Cpu className="w-4 h-4 text-emerald-400" />
                <div>
                  <div className="sf-subheadline text-white font-medium">Active Compute Provider</div>
                  <div className="sf-caption-1 text-neutral-400">
                    Automatically selects NVIDIA CUDA / DirectML GPU when present, or multi-core CPU
                  </div>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-xs font-semibold shrink-0">
                {settingsData?.hardware.active_provider === 'CUDAExecutionProvider'
                  ? 'NVIDIA GPU (CUDA)'
                  : settingsData?.hardware.active_provider === 'DmlExecutionProvider'
                    ? 'GPU (DirectML)'
                    : 'CPU (Multi-Core)'}
              </span>
            </div>

            <div className="pt-4 flex items-center justify-between gap-4">
              <div>
                <div className="sf-subheadline text-white font-medium">Local AI Models (SigLIP + InsightFace)</div>
                <div className="sf-caption-1 text-neutral-400">
                  Required for semantic search and face recognition (~958 MB total, downloaded once)
                </div>
              </div>
              {settingsData?.hardware.ai_ready ? (
                <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold shrink-0">
                  Installed & Ready
                </span>
              ) : (
                <motion.button
                  onClick={async () => {
                    try {
                      const res = await installAiModels()
                      setMessage({ type: 'success', text: res.message })
                    } catch (err: any) {
                      setMessage({ type: 'error', text: err.message || 'Model download failed' })
                    }
                  }}
                  whileTap={applePressScale}
                  className="px-4 py-2 rounded-full bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold transition-colors shrink-0"
                >
                  Download AI Models
                </motion.button>
              )}
            </div>

            <div className="pt-4 flex items-center justify-between gap-4">
              <div>
                <div className="sf-subheadline text-white font-medium">Strictly Offline Processing</div>
                <div className="sf-caption-1 text-neutral-400">
                  Keep 100% offline. Turn off to allow optional internet features like GPS place lookup for Smart Albums.
                </div>
              </div>
              <ToggleSwitch
                checked={s.strictly_offline ?? true}
                onChange={(val) => handleSettingChange('strictly_offline', val)}
              />
            </div>
          </div>
        </section>
        </div>
      )}

      {/* 4. SYSTEM SETTINGS */}
      <div id="settings-system" className="scroll-mt-32 flex flex-col gap-3">
        <span className="sf-caption-2 uppercase tracking-widest text-neutral-400 px-1">System Settings</span>
        <section className="apple-glass-card rounded-3xl p-7 border border-white/10 flex flex-col gap-5 shadow-xl">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h2 className="sf-title-3 text-white">Storage & Library Maintenance</h2>
            <p className="sf-footnote text-neutral-400 mt-0.5">
              Thumbnails and neural indexes are cached locally in AppData. Original photos are never modified.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
            <span className="text-neutral-500 block mb-1">Indexed Media</span>
            <span className="text-white font-semibold font-mono">
              {status?.total_assets.toLocaleString() || 0} ({status?.total_size_gb || 0} GB)
            </span>
          </div>
          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
            <span className="text-neutral-500 block mb-1">Thumbnails Cache</span>
            <span className="text-white font-semibold font-mono">
              {settingsData?.cache.thumbnails_mb ?? 0} MB
            </span>
          </div>
          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
            <span className="text-neutral-500 block mb-1">Face Crops Cache</span>
            <span className="text-white font-semibold font-mono">
              {settingsData?.cache.faces_mb ?? 0} MB
            </span>
          </div>
          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
            <span className="text-neutral-500 block mb-1">SQLite Index DB</span>
            <span className="text-white font-semibold font-mono">
              {settingsData?.cache.db_mb ?? 0} MB
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          {status?.watched_folder && (
            <motion.button
              onClick={handleForceReindex}
              disabled={isReindexing}
              whileTap={applePressScale}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/15 transition-colors"
            >
              <Sparkles className={`w-3.5 h-3.5 text-amber-400 ${isReindexing ? 'animate-spin' : ''}`} />
              <span>{isReindexing ? 'Scanning…' : 'Force Full Re-Index'}</span>
            </motion.button>
          )}

          {!confirmAction ? (
            <div className="flex flex-wrap items-center gap-2">
              <motion.button
                onClick={() => setConfirmAction('reset')}
                whileTap={applePressScale}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-semibold border border-amber-500/25 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Index Only</span>
              </motion.button>

              <motion.button
                onClick={() => setConfirmAction('factory')}
                whileTap={applePressScale}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-semibold border border-rose-500/30 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Factory Reset (Kill DB)</span>
              </motion.button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-rose-300">
                {confirmAction === 'factory'
                  ? 'Wipe DB, settings, watched folder & all caches? (Originals safe)'
                  : 'Clear DB index? (Originals safe)'}
              </span>
              <button
                onClick={confirmAction === 'factory' ? handleFactoryReset : handleResetIndex}
                className="px-3.5 py-1.5 rounded-full bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600"
              >
                {confirmAction === 'factory' ? 'Confirm Factory Reset' : 'Confirm Clear'}
              </button>
              <button
                onClick={() => setConfirmAction(null)}
                className="px-3 py-1.5 rounded-full bg-white/10 text-neutral-300 text-xs hover:bg-white/15"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 5. PRIVACY GUARANTEE */}
      <section className="apple-glass-card rounded-3xl p-6 border border-white/10 flex items-start gap-4 shadow-xl">
        <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h3 className="sf-headline text-white">Private & Offline</h3>
          <p className="sf-caption-1 text-neutral-400">
            Your photos, people, and search index stay strictly on your computer with zero cloud upload.
          </p>
        </div>
      </section>
      </div>
    </div>
  )
}
