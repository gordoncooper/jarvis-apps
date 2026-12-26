import type { Adventure } from '../game/types'
import dragon from './dragon'
import duchess from './duchess'
import house from './house'

/** In the order they stand on the shelf. The first is the one to start with. */
export const adventures: Record<string, Adventure> = { dragon, house, duchess }
