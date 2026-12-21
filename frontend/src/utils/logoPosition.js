/**
 * Logo position on the studio's product photo. A position is relative to the
 * placement zone: `cx`/`cy` is the logo centre in percent of the photo, `scale`
 * multiplies the zone's width and height, and `rotation` turns the logo in
 * degrees (negative is anticlockwise, positive clockwise). A missing `cx`/`cy`
 * means the zone centre, a missing `scale` means 1 (the zone's own size), and a
 * missing `rotation` means no turn.
 */
export const LOGO_SCALE_MIN = 0.4;
export const LOGO_SCALE_MAX = 1.6;
// A full turn either way: the shopper can spin the artwork all the way round.
export const LOGO_ROTATION_MAX = 180;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Clamps a rotation to the allowed turn, and treats anything missing as no turn. */
export function normalizeRotation(value) {
  return clamp(Number.isFinite(value) ? value : 0, -LOGO_ROTATION_MAX, LOGO_ROTATION_MAX);
}

/**
 * Brings any angle into -180..180, so turning past the top or bottom keeps
 * going round instead of stopping at the limit.
 */
export function wrapRotation(value) {
  const angle = Number.isFinite(value) ? value : 0;
  const wrapped = ((((angle + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/**
 * Returns the logo box in the zone's coordinate space ({cx, cy, w, h, scale,
 * rotation}; the centre, size and rotation are in percent of the photo and
 * degrees), kept fully inside the photo.
 */
export function logoBoxFor(zone, position) {
  const scale = clamp(Number.isFinite(position?.scale) ? position.scale : 1, LOGO_SCALE_MIN, LOGO_SCALE_MAX);
  const w = clamp(Number(zone.w) * scale, 1, 100);
  const h = clamp(Number(zone.h) * scale, 1, 100);
  const cx = clamp(Number.isFinite(position?.cx) ? position.cx : Number(zone.cx), w / 2, 100 - w / 2);
  const cy = clamp(Number.isFinite(position?.cy) ? position.cy : Number(zone.cy), h / 2, 100 - h / 2);
  return { cx, cy, w, h, scale, rotation: normalizeRotation(position?.rotation) };
}
