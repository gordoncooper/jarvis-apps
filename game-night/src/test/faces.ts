import type { Face, Tier } from '../src/game/types'
/** Two dice that come out like this. */
export const faceTier = (t: Tier): Face[] => t === 'yes' ? ['star', 'star'] : t === 'but' ? ['star', 'blank'] : ['blank', 'blank']
