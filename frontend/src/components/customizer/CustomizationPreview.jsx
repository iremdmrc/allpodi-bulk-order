import { useRef, useState } from "react";
import GarmentMockup from "./GarmentMockup";
import { printPlacements } from "../../data/mockData";
import { isLight } from "../../utils/color";
import { logoBoxFor, wrapRotation } from "../../utils/logoPosition";
import styles from "./CustomizationPreview.module.css";

function ZoneMark({ zone, logo, emptyLabel, altLabel, hideEmpty }) {
  if (!zone) return null;
  if (!logo && hideEmpty) return null;

  return (
    <span
      className={`${styles.zone} ${logo ? styles.zoneFilled : ""}`}
      style={{
        left: `${zone.cx}%`,
        top: `${zone.cy}%`,
        width: `${zone.w}%`,
        height: `${zone.h}%`,
      }}
    >
      {logo ? (
        <img className={styles.logo} src={logo.url} alt={altLabel} />
      ) : (
        <span className={styles.zoneLabel}>{emptyLabel}</span>
      )}
    </span>
  );
}

// Turning snaps to upright, sideways and upside-down when within this many degrees.
const ROTATE_SNAP_DEGREES = 3;
// Upside-down is +180, so a turn that lands just past it reads 180, not -180.
const ROTATE_SNAP_POINTS = [-90, 0, 90, 180];

function snapRotation(value) {
  // Compare around the circle, so 179 and -181 both count as near 180.
  const near = ROTATE_SNAP_POINTS.find(
    (point) => Math.abs(wrapRotation(value - point)) <= ROTATE_SNAP_DEGREES,
  );
  return near ?? value;
}

/** Pointer angle around a centre: 0 is straight up, positive is clockwise (as CSS rotate). */
function angleAround(centre, clientX, clientY) {
  return (Math.atan2(clientX - centre.x, centre.y - clientY) * 180) / Math.PI;
}

/**
 * Round handle just outside the logo's top edge (its bottom edge when the logo
 * sits at the top of the photo). Dragging it turns the artwork around its
 * centre. The turn is measured from where the handle was grabbed, so the logo
 * does not jump to the pointer.
 */
function RotateHandle({ box, onRotate }) {
  const drag = useRef(null);
  const top = box.cy - box.h / 2;
  const above = top > 8;
  const edge = above ? top : box.cy + box.h / 2;

  const handlePointerDown = (event) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const frame = event.currentTarget.parentElement.getBoundingClientRect();
    const centre = {
      x: frame.left + (frame.width * box.cx) / 100,
      y: frame.top + (frame.height * box.cy) / 100,
    };
    drag.current = {
      centre,
      startAngle: angleAround(centre, event.clientX, event.clientY),
      startRotation: box.rotation,
    };
  };

  const handlePointerMove = (event) => {
    const current = drag.current;
    if (!current) return;
    const turned = angleAround(current.centre, event.clientX, event.clientY) - current.startAngle;
    onRotate(snapRotation(Math.round(wrapRotation(current.startRotation + turned))));
  };

  const endDrag = (event) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <span
      className={styles.rotateHandle}
      style={{ left: `${box.cx}%`, top: `calc(${edge}% ${above ? "-" : "+"} 16px)` }}
      title="Drag to turn the logo"
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <svg viewBox="0 0 24 24">
        <path d="M20 12a8 8 0 1 1-2.34-5.66" />
        <path d="M20 4v5h-5" />
      </svg>
    </span>
  );
}

/**
 * Artwork the shopper drags over the product photo. Moving it reports the new
 * centre and size as a position relative to the zone (see utils/logoPosition).
 */
function DraggableLogo({ zone, position, logo, alt, onMove }) {
  const drag = useRef(null);
  const box = logoBoxFor(zone, position);

  const handlePointerDown = (event) => {
    // Only the primary button drags, so a right-click does not move the logo.
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      frame: event.currentTarget.parentElement.getBoundingClientRect(),
      box,
    };
  };

  const handlePointerMove = (event) => {
    const current = drag.current;
    if (!current || !current.frame.width || !current.frame.height) return;
    const dx = ((event.clientX - current.startX) / current.frame.width) * 100;
    const dy = ((event.clientY - current.startY) / current.frame.height) * 100;
    const next = logoBoxFor(zone, {
      cx: current.box.cx + dx,
      cy: current.box.cy + dy,
      scale: current.box.scale,
      rotation: current.box.rotation,
    });
    onMove({ cx: next.cx, cy: next.cy, scale: next.scale, rotation: next.rotation });
  };

  const endDrag = (event) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <span
      className={`${styles.zone} ${styles.zoneFilled} ${styles.draggable}`}
      style={{ left: `${box.cx}%`, top: `${box.cy}%`, width: `${box.w}%`, height: `${box.h}%` }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <img
        className={styles.logo}
        src={logo.url}
        alt={alt}
        draggable={false}
        style={{ transform: `rotate(${box.rotation}deg)` }}
      />
    </span>
  );
}

/**
 * Three stacked layers sharing one coordinate space:
 *
 *   1. mockup layer      — product photo, or GarmentMockup SVG as fallback
 *   2. print-zone layer  — the active zone for this side
 *   3. logo layer        — artwork contained inside the active zone
 */
export default function CustomizationPreview({
  product,
  colorHex,
  colorLabel,
  placementKey,
  logo,
  emptyLabel = "Logo",
  photo = null,
  zone: zoneOverride = null,
  zones: zonesOverride = null,
  hideEmptyZone = false,
  view: viewOverride = null,
  blankMessage = null,
  priority = false,
  extraMarks = null,
  logoPosition = null,
  onLogoMove = null,
  onPhotoError = null,
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const view = viewOverride || printPlacements[placementKey]?.view || "front";
  const pale = isLight(colorHex);
  const zone = zoneOverride || product.zones?.[placementKey];
  const label = printPlacements[placementKey]?.label || "";
  const usePhoto = Boolean(photo?.src) && !photoFailed;
  const zoneList = zonesOverride || (zone ? [zone] : []);
  const altLabel = `Artwork previewed on the ${label.toLowerCase()}`;
  // A single zone can be dragged, on a product photo or on the drawn garment.
  // Team/model overlays (zonesOverride) stay fixed.
  const interactive = Boolean(onLogoMove && logo && zone && !zonesOverride);

  const handleBox = interactive ? logoBoxFor(zone, logoPosition) : null;

  const overlay = (
    <>
      {interactive ? (
        <>
          <ZoneMark zone={zone} logo={null} emptyLabel="" altLabel={altLabel} hideEmpty={false} />
          <DraggableLogo
            zone={zone}
            position={logoPosition}
            logo={logo}
            alt={altLabel}
            onMove={onLogoMove}
          />
          <RotateHandle
            box={handleBox}
            onRotate={(rotation) =>
              onLogoMove({ cx: handleBox.cx, cy: handleBox.cy, scale: handleBox.scale, rotation })
            }
          />
        </>
      ) : (
        zoneList.map((item, index) => (
          <ZoneMark
            key={`${item.cx}-${item.cy}-${index}`}
            zone={item}
            logo={logo}
            emptyLabel={emptyLabel}
            altLabel={altLabel}
            hideEmpty={hideEmptyZone}
          />
        ))
      )}
      {extraMarks?.map((mark) => (
        <ZoneMark
          key={`extra-${mark.key}`}
          zone={mark.zone}
          logo={mark.logo}
          emptyLabel=""
          altLabel={`Artwork previewed on the ${mark.label.toLowerCase()}`}
          hideEmpty
        />
      ))}
      {!zoneList.length && blankMessage ? (
        <span className={styles.blankNote}>{blankMessage}</span>
      ) : null}
    </>
  );

  if (usePhoto) {
    return (
      <div className={`${styles.stage} ${styles.photoStage}`}>
        <div className={styles.photoFrame}>
          <img
            className={styles.photo}
            src={photo.src}
            alt={photo.alt || `${colorLabel} ${product.name}, ${view} view`}
            onError={() => {
              setPhotoFailed(true);
              // The fallback drawing has no photo coordinates, so a saved drag position
              // would not match what is shown. Let the owner clear it.
              onPhotoError?.();
            }}
            fetchPriority={priority ? "high" : "low"}
            decoding="async"
          />
          <div className={styles.photoOverlay}>{overlay}</div>
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.stage} ${pale ? styles.paleProduct : ""}`}>
      <GarmentMockup
        mockup={product.mockup}
        color={colorHex}
        view={view}
        label={`${colorLabel} ${product.name}, ${view} view`}
      >
        {overlay}
      </GarmentMockup>
    </div>
  );
}
