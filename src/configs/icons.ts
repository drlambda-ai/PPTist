import { nanoid } from 'nanoid'
import type { PPTShapeElement } from '@/types/slides'

export type VectorIconKey =
  | 'business'
  | 'chart'
  | 'trending'
  | 'target'
  | 'trophy'
  | 'briefcase'
  | 'globe'
  | 'users'
  | 'shield'
  | 'lock'
  | 'bolt'
  | 'rocket'
  | 'clock'
  | 'calendar'
  | 'check'
  | 'star'
  | 'lightbulb'
  | 'layers'
  | 'cpu'
  | 'database'
  | 'heart'
  | 'dna'
  | 'book'
  | 'graduation'
  | 'scale'
  | 'dollar'
  | 'compass'
  | 'filter'
  | 'arrow-right'
  | 'check-circle'
  | 'quote'
  | 'sparkles'
  | 'building'
  | 'mail'
  | 'link'
  | 'map-pin'
  | 'bar-chart'
  | 'pie-chart'
  | 'sliders'
  | 'workflow'

export interface VectorIconDef {
  key: VectorIconKey
  label: string
  category: 'business' | 'analytics' | 'product' | 'people' | 'science' | 'communication'
  viewBox: [number, number]
  path: string
}

export interface BuildIconShapeOptions {
  id?: string
  left: number
  top: number
  size: number
  fill: string
  outlineColor?: string
  outlineWidth?: number
  opacity?: number
}

const VB: [number, number] = [24, 24]

export const VECTOR_ICON_LIST: VectorIconDef[] = [
  {
    key: 'business',
    label: 'Business',
    category: 'business',
    viewBox: VB,
    path: 'M 3 21 L 3 19 L 21 19 L 21 21 Z M 5 17 L 5 7 L 11 7 L 11 17 Z M 13 17 L 13 3 L 19 3 L 19 17 Z M 7 9 L 7 11 L 9 11 L 9 9 Z M 7 13 L 7 15 L 9 15 L 9 13 Z M 15 6 L 15 8 L 17 8 L 17 6 Z M 15 10 L 15 12 L 17 12 L 17 10 Z',
  },
  {
    key: 'chart',
    label: 'Chart',
    category: 'analytics',
    viewBox: VB,
    path: 'M 3 3 L 5 3 L 5 19 L 21 19 L 21 21 L 3 21 Z M 7 14 L 11 9 L 15 12 L 19 6 L 21 7.4 L 15.5 15.2 L 11.4 12.1 L 8.6 15.6 Z',
  },
  {
    key: 'trending',
    label: 'Trending Up',
    category: 'analytics',
    viewBox: VB,
    path: 'M 14 5 L 22 5 L 22 13 L 19.5 13 L 19.5 9.2 L 13.2 15.5 L 9.4 11.7 L 3.8 17.3 L 2 15.5 L 9.4 8.1 L 13.2 11.9 L 17.7 7.5 L 14 7.5 Z',
  },
  {
    key: 'target',
    label: 'Target',
    category: 'business',
    viewBox: VB,
    path: 'M 12 2 A 10 10 0 1 1 12 22 A 10 10 0 1 1 12 2 Z M 12 4.5 A 7.5 7.5 0 1 0 12 19.5 A 7.5 7.5 0 1 0 12 4.5 Z M 12 7 A 5 5 0 1 1 12 17 A 5 5 0 1 1 12 7 Z M 12 9.2 A 2.8 2.8 0 1 0 12 14.8 A 2.8 2.8 0 1 0 12 9.2 Z M 12 10.5 A 1.5 1.5 0 1 1 12 13.5 A 1.5 1.5 0 1 1 12 10.5 Z',
  },
  {
    key: 'trophy',
    label: 'Trophy',
    category: 'business',
    viewBox: VB,
    path: 'M 6 3 L 18 3 L 18 5 L 21 5 L 21 9 Q 21 13 16.5 13.5 Q 15 15.5 13.2 16 L 13.2 18.5 L 17 18.5 L 17 21 L 7 21 L 7 18.5 L 10.8 18.5 L 10.8 16 Q 9 15.5 7.5 13.5 Q 3 13 3 9 L 3 5 L 6 5 Z M 5 7 L 5 9 Q 5 11 7 11.2 L 7 7 Z M 17 7 L 17 11.2 Q 19 11 19 9 L 19 7 Z',
  },
  {
    key: 'briefcase',
    label: 'Briefcase',
    category: 'business',
    viewBox: VB,
    path: 'M 9 3 L 15 3 Q 16.5 3 16.5 4.5 L 16.5 7 L 20 7 Q 22 7 22 9 L 22 19 Q 22 21 20 21 L 4 21 Q 2 21 2 19 L 2 9 Q 2 7 4 7 L 7.5 7 L 7.5 4.5 Q 7.5 3 9 3 Z M 9.5 5 L 9.5 7 L 14.5 7 L 14.5 5 Z M 10 12 L 10 14 L 14 14 L 14 12 Z',
  },
  {
    key: 'globe',
    label: 'Globe',
    category: 'communication',
    viewBox: VB,
    path: 'M 12 2 A 10 10 0 1 1 12 22 A 10 10 0 1 1 12 2 Z M 12 4.2 A 7.8 7.8 0 1 0 12 19.8 A 7.8 7.8 0 1 0 12 4.2 Z M 3.5 11 L 20.5 11 L 20.5 13 L 3.5 13 Z M 11 3.5 L 13 3.5 L 13 20.5 L 11 20.5 Z M 12 4 Q 7.5 8 7.5 12 Q 7.5 16 12 20 L 10.2 20 Q 5.8 16 5.8 12 Q 5.8 8 10.2 4 Z M 13.8 4 Q 18.2 8 18.2 12 Q 18.2 16 13.8 20 L 12 20 Q 16.5 16 16.5 12 Q 16.5 8 12 4 Z',
  },
  {
    key: 'users',
    label: 'Users',
    category: 'people',
    viewBox: VB,
    path: 'M 9 5 A 3.5 3.5 0 1 1 9 12 A 3.5 3.5 0 1 1 9 5 Z M 16.5 6.5 A 2.8 2.8 0 1 1 16.5 12.1 A 2.8 2.8 0 1 1 16.5 6.5 Z M 2 20 Q 2 14.5 9 14.5 Q 16 14.5 16 20 Z M 16.8 14.6 Q 22 15 22 20 L 17.6 20 Q 17.6 16.5 15.4 14.9 Q 16.1 14.6 16.8 14.6 Z',
  },
  {
    key: 'shield',
    label: 'Shield',
    category: 'product',
    viewBox: VB,
    path: 'M 12 2 L 20.5 5.5 L 20.5 11.5 Q 20.5 17.8 12 22 Q 3.5 17.8 3.5 11.5 L 3.5 5.5 Z',
  },
  {
    key: 'lock',
    label: 'Lock',
    category: 'product',
    viewBox: VB,
    path: 'M 7 10 L 7 7.5 A 5 5 0 0 1 17 7.5 L 17 10 L 19 10 Q 20.5 10 20.5 11.5 L 20.5 20 Q 20.5 21.5 19 21.5 L 5 21.5 Q 3.5 21.5 3.5 20 L 3.5 11.5 Q 3.5 10 5 10 Z M 9.2 10 L 14.8 10 L 14.8 7.5 A 2.8 2.8 0 0 0 9.2 7.5 Z M 12 13.8 A 1.6 1.6 0 1 0 12 17 A 1.6 1.6 0 1 0 12 13.8 Z',
  },
  {
    key: 'bolt',
    label: 'Lightning Bolt',
    category: 'product',
    viewBox: VB,
    path: 'M 13.5 2 L 4 13.5 L 11 13.5 L 9.5 22 L 20 10.5 L 13 10.5 Z',
  },
  {
    key: 'rocket',
    label: 'Rocket',
    category: 'product',
    viewBox: VB,
    path: 'M 15.5 2 Q 20.5 2.5 21.5 3.5 Q 22 8.5 16.5 14 L 14 16.5 L 13.5 20.5 L 10.5 17.5 L 6.5 13.5 L 3.5 10.5 L 7.5 10 L 10 7.5 Q 12.5 3 15.5 2 Z M 15.5 6.5 A 1.8 1.8 0 1 0 15.5 10.1 A 1.8 1.8 0 1 0 15.5 6.5 Z M 5 15.5 L 8.5 19 L 4 20.5 Z',
  },
  {
    key: 'clock',
    label: 'Clock',
    category: 'business',
    viewBox: VB,
    path: 'M 12 2 A 10 10 0 1 1 12 22 A 10 10 0 1 1 12 2 Z M 12 4.4 A 7.6 7.6 0 1 0 12 19.6 A 7.6 7.6 0 1 0 12 4.4 Z M 11 6.5 L 13 6.5 L 13 11.4 L 16.8 13.6 L 15.8 15.3 L 11 12.5 Z',
  },
  {
    key: 'calendar',
    label: 'Calendar',
    category: 'business',
    viewBox: VB,
    path: 'M 6 2 L 8.2 2 L 8.2 4.5 L 15.8 4.5 L 15.8 2 L 18 2 L 18 4.5 L 20 4.5 Q 21.5 4.5 21.5 6 L 21.5 20 Q 21.5 21.5 20 21.5 L 4 21.5 Q 2.5 21.5 2.5 20 L 2.5 6 Q 2.5 4.5 4 4.5 L 6 4.5 Z M 5 9.5 L 5 19 L 19 19 L 19 9.5 Z M 7.5 11.5 L 10 11.5 L 10 14 L 7.5 14 Z M 12 11.5 L 14.5 11.5 L 14.5 14 L 12 14 Z',
  },
  {
    key: 'check',
    label: 'Check',
    category: 'communication',
    viewBox: VB,
    path: 'M 9.2 19.2 L 2.8 12.8 L 4.8 10.8 L 9.2 15.2 L 19.2 5.2 L 21.2 7.2 Z',
  },
  {
    key: 'star',
    label: 'Star',
    category: 'business',
    viewBox: VB,
    path: 'M 12 2 L 15.1 8.3 L 22 9.3 L 17 14.1 L 18.2 21 L 12 17.7 L 5.8 21 L 7 14.1 L 2 9.3 L 8.9 8.3 Z',
  },
  {
    key: 'lightbulb',
    label: 'Lightbulb',
    category: 'product',
    viewBox: VB,
    path: 'M 12 2 A 6.8 6.8 0 0 1 16.8 13.6 Q 15.6 14.8 15.4 16.5 L 8.6 16.5 Q 8.4 14.8 7.2 13.6 A 6.8 6.8 0 0 1 12 2 Z M 8.8 18 L 15.2 18 L 15.2 19.8 L 8.8 19.8 Z M 9.8 20.8 L 14.2 20.8 L 13.6 22.2 L 10.4 22.2 Z',
  },
  {
    key: 'layers',
    label: 'Layers',
    category: 'product',
    viewBox: VB,
    path: 'M 12 2.5 L 22 8 L 12 13.5 L 2 8 Z M 2 12 L 4.4 10.7 L 12 14.9 L 19.6 10.7 L 22 12 L 12 17.5 Z M 2 16 L 4.4 14.7 L 12 18.9 L 19.6 14.7 L 22 16 L 12 21.5 Z',
  },
  {
    key: 'cpu',
    label: 'CPU',
    category: 'product',
    viewBox: VB,
    path: 'M 7 6 L 17 6 Q 18 6 18 7 L 18 17 Q 18 18 17 18 L 7 18 Q 6 18 6 17 L 6 7 Q 6 6 7 6 Z M 9 9 L 9 15 L 15 15 L 15 9 Z M 8.5 2 L 10.5 2 L 10.5 5 L 8.5 5 Z M 13.5 2 L 15.5 2 L 15.5 5 L 13.5 5 Z M 8.5 19 L 10.5 19 L 10.5 22 L 8.5 22 Z M 13.5 19 L 15.5 19 L 15.5 22 L 13.5 22 Z M 2 8.5 L 5 8.5 L 5 10.5 L 2 10.5 Z M 2 13.5 L 5 13.5 L 5 15.5 L 2 15.5 Z M 19 8.5 L 22 8.5 L 22 10.5 L 19 10.5 Z M 19 13.5 L 22 13.5 L 22 15.5 L 19 15.5 Z',
  },
  {
    key: 'database',
    label: 'Database',
    category: 'product',
    viewBox: VB,
    path: 'M 12 2.5 A 8.5 3.2 0 1 1 12 8.9 A 8.5 3.2 0 1 1 12 2.5 Z M 3.5 8.2 Q 12 11.4 20.5 8.2 L 20.5 12.8 Q 12 16 3.5 12.8 Z M 3.5 14.4 Q 12 17.6 20.5 14.4 L 20.5 18.8 Q 12 22 3.5 18.8 Z',
  },
  {
    key: 'heart',
    label: 'Heart',
    category: 'science',
    viewBox: VB,
    path: 'M 12 21 C 12 21 2.5 15.2 2.5 8.8 C 2.5 5.4 5.2 3 8.2 3 C 10 3 11.3 4 12 5.2 C 12.7 4 14 3 15.8 3 C 18.8 3 21.5 5.4 21.5 8.8 C 21.5 15.2 12 21 12 21 Z',
  },
  {
    key: 'dna',
    label: 'DNA',
    category: 'science',
    viewBox: VB,
    path: 'M 6 2 L 8.4 2 C 8.4 6.5 15.6 8.5 15.6 12 C 15.6 15.5 8.4 17.5 8.4 22 L 6 22 C 6 16.5 13.2 14.5 13.2 12 C 13.2 9.5 6 7.5 6 2 Z M 15.6 2 L 18 2 C 18 7.5 10.8 9.5 10.8 12 C 10.8 14.5 18 16.5 18 22 L 15.6 22 C 15.6 17.5 8.4 15.5 8.4 12 C 8.4 8.5 15.6 6.5 15.6 2 Z M 7.5 4.2 L 16.5 4.2 L 16.5 5.8 L 7.5 5.8 Z M 7.5 18.2 L 16.5 18.2 L 16.5 19.8 L 7.5 19.8 Z',
  },
  {
    key: 'book',
    label: 'Book',
    category: 'science',
    viewBox: VB,
    path: 'M 2.5 5 Q 7.5 3.5 11.2 5.8 L 11.2 19.6 Q 7.5 17.6 2.5 19 Z M 21.5 5 Q 16.5 3.5 12.8 5.8 L 12.8 19.6 Q 16.5 17.6 21.5 19 Z',
  },
  {
    key: 'graduation',
    label: 'Graduation',
    category: 'science',
    viewBox: VB,
    path: 'M 12 3 L 23 8.5 L 12 14 L 1 8.5 Z M 5.5 12.4 L 12 15.7 L 18.5 12.4 L 18.5 17.2 Q 12 21 5.5 17.2 Z M 20.5 10.5 L 22.3 10.5 L 22.3 17 L 20.5 17 Z',
  },
  {
    key: 'scale',
    label: 'Balance Scale',
    category: 'business',
    viewBox: VB,
    path: 'M 11 3 L 13 3 L 13 5.5 L 20 5.5 L 20 7.5 L 13 7.5 L 13 18.5 L 17.5 18.5 L 17.5 20.5 L 6.5 20.5 L 6.5 18.5 L 11 18.5 L 11 7.5 L 4 7.5 L 4 5.5 L 11 5.5 Z M 5.5 8.5 L 8.5 14 L 2.5 14 Z M 2.5 14.8 L 8.5 14.8 Q 5.5 17.5 2.5 14.8 Z M 18.5 8.5 L 21.5 14 L 15.5 14 Z M 15.5 14.8 L 21.5 14.8 Q 18.5 17.5 15.5 14.8 Z',
  },
  {
    key: 'dollar',
    label: 'Dollar',
    category: 'business',
    viewBox: VB,
    path: 'M 11 2 L 13 2 L 13 4.2 Q 17 4.6 17.5 8.2 L 15 8.2 Q 14.6 6.4 12.2 6.4 Q 9.4 6.4 9.4 8.2 Q 9.4 9.7 12.5 10.4 Q 18 11.5 18 15.4 Q 18 19 13 19.7 L 13 22 L 11 22 L 11 19.7 Q 6.4 19.1 6 15.2 L 8.6 15.2 Q 9 17.4 12 17.4 Q 15.2 17.4 15.2 15.5 Q 15.2 13.8 11.8 13 Q 6.6 11.9 6.6 8.3 Q 6.6 4.8 11 4.2 Z',
  },
  {
    key: 'compass',
    label: 'Compass',
    category: 'business',
    viewBox: VB,
    path: 'M 12 2 A 10 10 0 1 1 12 22 A 10 10 0 1 1 12 2 Z M 12 4.4 A 7.6 7.6 0 1 0 12 19.6 A 7.6 7.6 0 1 0 12 4.4 Z M 16.6 7.4 L 14 14 L 7.4 16.6 L 10 10 Z M 12 10.8 A 1.2 1.2 0 1 0 12 13.2 A 1.2 1.2 0 1 0 12 10.8 Z',
  },
  {
    key: 'filter',
    label: 'Filter Funnel',
    category: 'analytics',
    viewBox: VB,
    path: 'M 2.5 4 L 21.5 4 L 14.4 12.5 L 14.4 20.5 L 9.6 18.2 L 9.6 12.5 Z',
  },
  {
    key: 'arrow-right',
    label: 'Arrow Right',
    category: 'communication',
    viewBox: VB,
    path: 'M 3 10.5 L 15.4 10.5 L 11.2 6.3 L 13 4.5 L 20.5 12 L 13 19.5 L 11.2 17.7 L 15.4 13.5 L 3 13.5 Z',
  },
  {
    key: 'check-circle',
    label: 'Check Circle',
    category: 'communication',
    viewBox: VB,
    path: 'M 12 2 A 10 10 0 1 1 12 22 A 10 10 0 1 1 12 2 Z M 10.4 16.5 L 17.4 9.5 L 15.8 7.9 L 10.4 13.3 L 8.2 11.1 L 6.6 12.7 Z',
  },
  {
    key: 'quote',
    label: 'Quote',
    category: 'communication',
    viewBox: VB,
    path: 'M 3 7 L 10.5 7 L 10.5 14 Q 10.5 18 6 19.5 L 4.8 17.2 Q 7.4 16.2 7.6 14 L 3 14 Z M 13.5 7 L 21 7 L 21 14 Q 21 18 16.5 19.5 L 15.3 17.2 Q 17.9 16.2 18.1 14 L 13.5 14 Z',
  },
  {
    key: 'sparkles',
    label: 'Sparkles',
    category: 'product',
    viewBox: VB,
    path: 'M 10 2 L 12.2 7.8 L 18 10 L 12.2 12.2 L 10 18 L 7.8 12.2 L 2 10 L 7.8 7.8 Z M 18.5 13.5 L 19.6 16.4 L 22.5 17.5 L 19.6 18.6 L 18.5 21.5 L 17.4 18.6 L 14.5 17.5 L 17.4 16.4 Z',
  },
  {
    key: 'building',
    label: 'Building',
    category: 'business',
    viewBox: VB,
    path: 'M 4 21 L 4 3 L 20 3 L 20 21 L 14 21 L 14 16.5 L 10 16.5 L 10 21 Z M 7.5 6 L 7.5 8.5 L 10.5 8.5 L 10.5 6 Z M 13.5 6 L 13.5 8.5 L 16.5 8.5 L 16.5 6 Z M 7.5 11 L 7.5 13.5 L 10.5 13.5 L 10.5 11 Z M 13.5 11 L 13.5 13.5 L 16.5 13.5 L 16.5 11 Z',
  },
  {
    key: 'mail',
    label: 'Mail',
    category: 'communication',
    viewBox: VB,
    path: 'M 3.5 5 L 20.5 5 Q 22 5 22 6.5 L 22 17.5 Q 22 19 20.5 19 L 3.5 19 Q 2 19 2 17.5 L 2 6.5 Q 2 5 3.5 5 Z M 4.2 7.4 L 4.2 9.6 L 12 14.8 L 19.8 9.6 L 19.8 7.4 L 12 12.6 Z',
  },
  {
    key: 'link',
    label: 'Link',
    category: 'communication',
    viewBox: VB,
    path: 'M 10.5 16.5 L 8.2 18.8 A 3.8 3.8 0 0 1 2.8 13.4 L 7.4 8.8 A 3.8 3.8 0 0 1 13.8 10 L 12.2 11.6 A 1.6 1.6 0 0 0 9 10.4 L 4.4 15 A 1.6 1.6 0 0 0 6.6 17.2 L 8.9 14.9 Z M 13.5 7.5 L 15.8 5.2 A 3.8 3.8 0 0 1 21.2 10.6 L 16.6 15.2 A 3.8 3.8 0 0 1 10.2 14 L 11.8 12.4 A 1.6 1.6 0 0 0 15 13.6 L 19.6 9 A 1.6 1.6 0 0 0 17.4 6.8 L 15.1 9.1 Z',
  },
  {
    key: 'map-pin',
    label: 'Map Pin',
    category: 'communication',
    viewBox: VB,
    path: 'M 12 2 A 7.2 7.2 0 0 1 19.2 9.2 C 19.2 14.4 12 22 12 22 C 12 22 4.8 14.4 4.8 9.2 A 7.2 7.2 0 0 1 12 2 Z M 12 6.4 A 2.8 2.8 0 1 0 12 12 A 2.8 2.8 0 1 0 12 6.4 Z',
  },
  {
    key: 'bar-chart',
    label: 'Bar Chart',
    category: 'analytics',
    viewBox: VB,
    path: 'M 3 13 L 7.5 13 L 7.5 21 L 3 21 Z M 9.75 8 L 14.25 8 L 14.25 21 L 9.75 21 Z M 16.5 3 L 21 3 L 21 21 L 16.5 21 Z',
  },
  {
    key: 'pie-chart',
    label: 'Pie Chart',
    category: 'analytics',
    viewBox: VB,
    path: 'M 11 3 L 11 13 L 21 13 A 9.5 9.5 0 1 1 11 3 Z M 13.2 2 A 9 9 0 0 1 22 10.8 L 13.2 10.8 Z',
  },
  {
    key: 'sliders',
    label: 'Sliders',
    category: 'product',
    viewBox: VB,
    path: 'M 3 6 L 7 6 L 7 4.2 L 10.5 4.2 L 10.5 9.8 L 7 9.8 L 7 8 L 3 8 Z M 12 6 L 21 6 L 21 8 L 12 8 Z M 3 11 L 13.5 11 L 13.5 9.2 L 17 9.2 L 17 14.8 L 13.5 14.8 L 13.5 13 L 3 13 Z M 18.5 11 L 21 11 L 21 13 L 18.5 13 Z M 3 16 L 8.5 16 L 8.5 14.2 L 12 14.2 L 12 19.8 L 8.5 19.8 L 8.5 18 L 3 18 Z M 13.5 16 L 21 16 L 21 18 L 13.5 18 Z',
  },
  {
    key: 'workflow',
    label: 'Workflow',
    category: 'product',
    viewBox: VB,
    path: 'M 2.5 4 L 9.5 4 L 9.5 10 L 2.5 10 Z M 14.5 4 L 21.5 4 L 21.5 10 L 14.5 10 Z M 8.5 14 L 15.5 14 L 15.5 20 L 8.5 20 Z M 9.5 6.2 L 14.5 6.2 L 14.5 7.8 L 9.5 7.8 Z M 11.2 10 L 12.8 10 L 12.8 14 L 11.2 14 Z',
  },
]

export const VECTOR_ICONS: Record<VectorIconKey, VectorIconDef> = Object.fromEntries(
  VECTOR_ICON_LIST.map(icon => [icon.key, icon]),
) as Record<VectorIconKey, VectorIconDef>

export function buildIconShape(
  iconKey: string,
  opts: BuildIconShapeOptions,
): PPTShapeElement {
  const normalizedKey = String(iconKey || '').trim().toLowerCase() as VectorIconKey
  const def = VECTOR_ICONS[normalizedKey] || VECTOR_ICONS.sparkles
  return {
    type: 'shape',
    id: opts.id || `ico-${nanoid(8)}`,
    left: opts.left,
    top: opts.top,
    width: opts.size,
    height: opts.size,
    rotate: 0,
    viewBox: [def.viewBox[0], def.viewBox[1]],
    path: def.path,
    fill: opts.fill,
    fixedRatio: true,
    ...(opts.outlineColor
      ? {
          outline: {
            width: opts.outlineWidth ?? 1.5,
            style: 'solid',
            color: opts.outlineColor,
          },
        }
      : {}),
    ...(opts.opacity !== undefined ? { opacity: opts.opacity } : {}),
  }
}
