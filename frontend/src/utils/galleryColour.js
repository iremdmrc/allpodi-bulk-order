/**
 * The product-page gallery for one colour: that colour's own photos first, then
 * the photos that apply to every colour. An image with no colour (`colorSlug`
 * null) is shared. Other colours' photos are left out.
 */
export function galleryForColour(gallery, colorSlug) {
  const items = Array.isArray(gallery) ? gallery : [];
  const own = items.filter((item) => item.colorSlug && item.colorSlug === colorSlug);
  const shared = items.filter((item) => !item.colorSlug);
  return [...own, ...shared];
}
