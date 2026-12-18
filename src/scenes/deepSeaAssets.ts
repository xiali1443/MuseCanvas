/** Internal v0.2 technical-preview asset bindings. Reversible pending final user
 * selection of the deep-sea fantasy concept. The subject-free canyon backdrop is reusable across possible living subjects;
 * existing isolated original whale body remains temporary, NOT an animated full concept. */
export const DEEP_SEA_ART={
 status:'provisional' as const,
 variant:'canyon' as const,
 environment:new URL('../../experiments/renderer/provisional-whale/canyon-environment.webp',import.meta.url).href,
 whale:new URL('../../experiments/renderer/provisional-whale/whale-isolated.png',import.meta.url).href,
}
