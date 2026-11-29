import React from 'react'
import { motion } from 'framer-motion'
import { Home, Image as ImageIcon, Users, FolderArchive, Settings, Search } from 'lucide-react'
import { appleSpring, applePressScale } from '../lib/springs'

export type TabId = 'home' | 'photos' | 'people' | 'albums' | 'settings' | 'search'

interface DockProps {
  activeTab: TabId
  onSelectTab: (tab: TabId) => void
  totalAssets?: number
}

const DOCK_ITEMS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'photos', label: 'Recents', icon: ImageIcon },
  { id: 'people', label: 'People', icon: Users },
  { id: 'albums', label: 'Albums', icon: FolderArchive },
  { id: 'settings', label: 'Settings', icon: Settings },
]

export const Dock: React.FC<DockProps> = ({ activeTab, onSelectTab }) => {
  return (
    <div className="fixed bottom-6 inset-x-0 z-50 flex justify-center pointer-events-none">
      <motion.nav
        className="pointer-events-auto apple-glass-dock rounded-full px-3 py-2 flex items-center gap-1.5 shadow-2xl"
        initial={{ y: 50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={appleSpring}
      >
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = activeTab === item.id

          return (
            <motion.button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              whileTap={applePressScale}
              className={`relative px-4 py-2 rounded-full flex items-center gap-2 text-sm font-medium transition-colors duration-150 ${
                isActive ? 'text-white' : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="apple-dock-active-indicator"
                  className="absolute inset-0 bg-white/15 rounded-full border border-white/20 shadow-inner"
                  transition={appleSpring}
                />
              )}
              <Icon className="w-4 h-4 relative z-10 shrink-0" />
              <span className="hidden sm:inline relative z-10 sf-subheadline text-xs tracking-tight">{item.label}</span>
            </motion.button>
          )
        })}

        <div className="w-[1px] h-4 bg-white/15 mx-1" />

        {/* Quick Search Button */}
        <motion.button
          onClick={() => onSelectTab('search')}
          whileTap={applePressScale}
          className={`p-2 rounded-full transition-colors ${
            activeTab === 'search' ? 'text-white bg-white/15' : 'text-neutral-400 hover:text-neutral-200'
          }`}
          title="Search ( / )"
        >
          <Search className="w-4 h-4" />
        </motion.button>
      </motion.nav>
    </div>
  )
}
