import type { TemplateId } from '../../contracts/types'

/** A thumbnail is an art direction still, not proof a scene is implemented.
 * Do not infer a playable template from this catalog. UI must ask actual renderer capability.
 * Keeping these URLs to design sources means original approved visual references are not
 * duplicated in the workspace; Vite packages the required bytes through static URLs.
 */
export type ConceptThumbnail = Readonly<{
  id: TemplateId
  title: string
  subtitle: string
  url: string
  revision: 1 | 2 | 3 | 4
  label: '静态概念'
  /** User-selected provisional art; does not imply renderer or final art approval. */
  provisional?: boolean
  alt: string
}>

export const CONCEPT_THUMBNAILS: Readonly<Record<TemplateId, ConceptThumbnail>> = Object.freeze({
  'deep-sea': {
    id: 'deep-sea', title: '深海来信', subtitle: 'Letters from the Deep',
    url: new URL('../../../design/template-concepts/v3/01-deep-canyon-B.webp', import.meta.url).href,
    revision: 3, label: '静态概念', provisional: true,
    alt: '深海巨鲸游过宏大水下峡谷与古老几何石拱、光柱和发光海洋生物的暂定静态概念图'
  },
  'afterglow-highway': {
    id: 'afterglow-highway', title: '日落公路', subtitle: 'Afterglow Highway',
    url: new URL('../../../design/template-concepts/v2/02-afterglow-highway-v2.webp', import.meta.url).href,
    revision: 2, label: '静态概念',
    alt: '落日照亮远方公路、道路标记和稀疏电线杆的静态概念图'
  },
  'bloom-within': {
    id: 'bloom-within', title: '花的独白', subtitle: 'Bloom Within',
    url: new URL('../../../design/template-concepts/03-bloom-within.webp', import.meta.url).href,
    revision: 1, label: '静态概念',
    alt: '层叠柔粉花瓣在静谧暗色背景中透光的静态概念图'
  },
  'shattered-orbit': {
    id: 'shattered-orbit', title: '破碎星辰', subtitle: 'Shattered Orbit',
    url: new URL('../../../design/template-concepts/v2/04-shattered-orbit-v2.webp', import.meta.url).href,
    revision: 2, label: '静态概念',
    alt: '横跨宇宙画幅的宏大行星、星环与碎片的静态概念图'
  },
  'digital-echo': {
    id: 'digital-echo', title: '数字回声', subtitle: 'Digital Echo',
    url: new URL('../../../design/template-concepts/v2/05-digital-echo-v2.webp', import.meta.url).href,
    revision: 2, label: '静态概念',
    alt: '由程序化立体曲面、回声点阵和声音几何组成的技术探索截帧'
  },
  'vinyl-memories': {
    id: 'vinyl-memories', title: '黑胶时代', subtitle: 'Vinyl Memories',
    url: new URL('../../../design/template-concepts/06-vinyl-memories.webp', import.meta.url).href,
    revision: 1, label: '静态概念',
    alt: '暖色木桌上的黑胶唱片和金属唱针静态概念图'
  }
})

export const CONCEPT_THUMBNAIL_LIST = Object.freeze(Object.values(CONCEPT_THUMBNAILS))
