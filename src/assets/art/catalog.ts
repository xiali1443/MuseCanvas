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
  revision: number
  label: '静态概念'
  /** User-selected provisional art; does not imply renderer or final art approval. */
  provisional?: boolean
  /** Art direction approval is independent from dynamic scene availability. */
  approved?: boolean
  /** Historical metadata remains resolvable by ID but is not a final template choice. */
  history?: 'legacy-preview' | 'abandoned-concept'
  alt: string
}>

export const CONCEPT_THUMBNAILS: Readonly<Record<TemplateId, ConceptThumbnail>> = Object.freeze({
  'deep-sea': {
    id: 'deep-sea', title: '深海来信 · 早期原型', subtitle: 'Letters from the Deep · Legacy',
    url: new URL('../../../design/template-concepts/v3/01-deep-canyon-B.webp', import.meta.url).href,
    revision: 3, label: '静态概念', provisional: true, history: 'legacy-preview',
    alt: '深海巨鲸游过宏大水下峡谷与古老几何石拱、光柱和发光海洋生物的暂定静态概念图'
  },
  'luminous-reef': {
    id: 'luminous-reef', title: '夜海生灵', subtitle: 'Luminous Reef',
    url: new URL('../../../design/template-concepts/v6/01-ocean-luminous-life-refined.webp', import.meta.url).href,
    revision: 6, label: '静态概念', approved: true,
    alt: '蓝金夜海中一只魟鱼、两个透明月亮水母和一队小鱼，少量珊瑚海葵的已定稿原创插画概念'
  },
  'afterglow-highway': {
    id: 'afterglow-highway', title: '日落公路', subtitle: 'Afterglow Highway',
    url: new URL('../../../design/template-concepts/v2/02-afterglow-highway-v2.webp', import.meta.url).href,
    revision: 2, label: '静态概念', approved: true,
    alt: '落日照亮远方公路、道路标记和稀疏电线杆的静态概念图'
  },
  'bloom-within': {
    id: 'bloom-within', title: '花的独白', subtitle: 'Bloom Within',
    url: new URL('../../../design/template-concepts/03-bloom-within.webp', import.meta.url).href,
    revision: 1, label: '静态概念', approved: true,
    alt: '层叠柔粉花瓣在静谧暗色背景中透光的静态概念图'
  },
  'shattered-orbit': {
    id: 'shattered-orbit', title: '破碎星辰 · 历史探索', subtitle: 'Shattered Orbit · Archive',
    url: new URL('../../../design/template-concepts/v2/04-shattered-orbit-v2.webp', import.meta.url).href,
    revision: 2, label: '静态概念', history: 'abandoned-concept',
    alt: '横跨宇宙画幅的宏大行星、星环与碎片的静态概念图'
  },
  'two-moons': {
    id: 'two-moons', title: '双月星穹', subtitle: 'Under Two Moons',
    url: new URL('../../../design/template-concepts/v10/04-under-two-moons.webp', import.meta.url).href,
    revision: 10, label: '静态概念', approved: true,
    alt: '写实浩瀚银河横跨异星地平线，两颗完整月亮与微小的人物剪影，已定稿原创静态概念'
  },
  'starry-reverie': {
    id: 'starry-reverie', title: '流动的星夜', subtitle: 'Starry Reverie',
    url: new URL('../../../design/template-concepts/v11/05-starry-reverie-lake-D.png', import.meta.url).href,
    revision: 11, label: '静态概念', approved: true,
    alt: '浩瀚深蓝厚涂天幕与金色新月，左柏树、远湖村教堂、三艘帆船和大面积蓝金湖面倒影的已定稿原创油画风概念'
  },
  'digital-echo': {
    id: 'digital-echo', title: '数字回声 · 历史探索', subtitle: 'Digital Echo · Archive',
    url: new URL('../../../design/template-concepts/v2/05-digital-echo-v2.webp', import.meta.url).href,
    revision: 2, label: '静态概念', history: 'abandoned-concept',
    alt: '由程序化立体曲面、回声点阵和声音几何组成的技术探索截帧'
  },
  'vinyl-memories': {
    id: 'vinyl-memories', title: '黑胶时代', subtitle: 'Vinyl Memories',
    url: new URL('../../../design/template-concepts/06-vinyl-memories.webp', import.meta.url).href,
    revision: 1, label: '静态概念', approved: true,
    alt: '暖色木桌上的黑胶唱片和金属唱针静态概念图'
  }
})

/** Exactly the six creative directions currently offered.
 * Deep Sea remains explicitly accessible as a legacy technical preview;
 * Shattered Orbit and Digital Echo are archived, not a choice and never implicitly playable. */
export const FINAL_CONCEPT_IDS = Object.freeze([
  'luminous-reef', 'afterglow-highway', 'bloom-within',
  'two-moons', 'starry-reverie', 'vinyl-memories'
] as const satisfies readonly TemplateId[])
export const CONCEPT_THUMBNAIL_LIST = Object.freeze(FINAL_CONCEPT_IDS.map(id => CONCEPT_THUMBNAILS[id]))
export const HISTORICAL_CONCEPT_THUMBNAILS = Object.freeze([
  CONCEPT_THUMBNAILS['deep-sea'], CONCEPT_THUMBNAILS['shattered-orbit'], CONCEPT_THUMBNAILS['digital-echo']
])
