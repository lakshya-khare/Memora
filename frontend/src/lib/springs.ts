import type { TargetAndTransition } from 'framer-motion'

// Apple WWDC 2018 Fluid Interface Spring Parameters
export const appleSpring = {
  type: "spring" as const,
  damping: 28,      // dampingRatio ~ 0.82
  stiffness: 300,   // response ~ 0.35s
  mass: 1,
}

export const appleModalSpring = {
  type: "spring" as const,
  damping: 26,      // dampingRatio ~ 0.78
  stiffness: 260,   // response ~ 0.40s
  mass: 1,
}

export const applePressScale: TargetAndTransition = {
  scale: 0.975,
  transition: { duration: 0.08, ease: 'easeOut' },
}
