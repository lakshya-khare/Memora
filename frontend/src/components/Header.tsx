import React from 'react'
import { motion } from 'framer-motion'
import { Search, FolderSync, Settings } from 'lucide-react'
import { applePressScale } from '../lib/springs'
import type { SystemStatus } from '../lib/types'

interface HeaderProps {
  status: SystemStatus | null
  onOpenSearch: () => void
  onOpenSettings: () => void
  onNavigateHome?: () => void
}

export const Header: React.FC<HeaderProps> = ({
  status,
  onOpenSearch,
  onOpenSettings,
  onNavigateHome,
}) => {
  return (
    <header className="sticky top-0 z-40 w-full apple-glass-nav px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
      {/* Brand */}
      <button
        type="button"
        onClick={onNavigateHome}
        className="flex items-center gap-2.5 cursor-pointer hover:opacity-85 transition-opacity shrink-0"
      >
        <span className="sf-title-3 tracking-tighter text-white font-bold select-none">
          MEMORA
        </span>
      </button>

      {/* Middle: Live Processing Progress Bar OR Watcher Status Pulse */}
      <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/10 text-xs">
        {status?.progress?.active ? (
          <div className="flex flex-col gap-1 min-w-[240px] max-w-[340px]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
                </span>
                <span className="text-white font-medium truncate">
                  {status.progress.stage}
                </span>
              </div>
              <span className="text-blue-300 font-mono text-[11px] font-semibold shrink-0">
                {status.progress.percent}%
                {status.progress.total > 0 ? ` (${status.progress.current}/${status.progress.total})` : ''}
              </span>
            </div>
            <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
              <motion.div
                className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${status.progress.percent}%` }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
              />
            </div>
          </div>
        ) : status?.is_watching ? (
          <>
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-neutral-300 font-medium truncate max-w-[220px]">
              {status.watched_folder ? PathBasename(status.watched_folder) : 'In Sync'}
            </span>
            <span className="text-neutral-500 text-[11px]">
              · {status.total_assets.toLocaleString()} items ({status.total_size_gb} GB)
            </span>
          </>
        ) : (
          <button onClick={onOpenSettings} className="flex items-center gap-1.5 text-amber-400 hover:underline">
            <FolderSync className="w-3.5 h-3.5" />
            <span>Select Folder in Settings</span>
          </button>
        )}
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-2 shrink-0">
        <motion.button
          onClick={onOpenSearch}
          whileTap={applePressScale}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-neutral-300 text-xs transition-colors border border-white/10"
        >
          <Search className="w-3.5 h-3.5 text-neutral-400" />
          <span className="hidden sm:inline">Search</span>
          <kbd className="hidden sm:inline px-1.5 py-0.5 text-[10px] bg-black/40 rounded border border-white/10 font-mono text-neutral-400">
            /
          </kbd>
        </motion.button>

        <motion.button
          onClick={onOpenSettings}
          whileTap={applePressScale}
          className="p-2 rounded-full bg-white/5 hover:bg-white/15 text-neutral-400 hover:text-white transition-colors border border-white/10"
          title="Settings"
        >
          <Settings className="w-4 h-4" />
        </motion.button>
      </div>
    </header>
  )
}

function PathBasename(fullPath: string): string {
  const parts = fullPath.replace(/\\/g, '/').split('/')
  return parts[parts.length - 1] || fullPath
}
