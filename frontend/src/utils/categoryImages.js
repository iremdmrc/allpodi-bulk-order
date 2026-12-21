/**
 * Merges the curated home-page category list (which categories, what order,
 * vector fallback, optional bundled photo) with real backend category data
 * (name, image, alt) by slug.
 *
 * Image priority for each card:
 *   1. the image uploaded to the backend Category (S3-backed),
 *   2. the curated `photo` bundled with the frontend (public/images/...),
 *   3. nothing — the card then shows its vector illustration (`art`).
 *
 * A curated entry whose `targetCategory` isn't found among the fetched leaves
 * (still loading, or briefly stale) keeps its own `id` as the display label.
 */
export function mergeCategoriesWithRealData(curated, realLeaves) {
  const bySlug = new Map(realLeaves.map((c) => [c.slug, c]));
  return curated.map((item) => {
    const real = bySlug.get(item.targetCategory);
    return {
      ...item,
      name: real?.name || item.id,
      image: real?.image?.url || item.photo || null,
      alt: real?.image?.alt || real?.name || item.id,
    };
  });
}
