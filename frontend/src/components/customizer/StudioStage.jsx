import { useState } from "react";
import CustomizationPreview from "./CustomizationPreview";
import {
  hasPreviewKind,
  resolveLifestyle,
  resolveModelPlacementZone,
  resolvePlacementZone,
  resolveProductPhoto,
  resolveTeamPlacementZones,
  studioGalleryItems,
  studioPlacementLabel,
} from "../../utils/studioAssets";
import { logoBoxFor } from "../../utils/logoPosition";
import styles from "./StudioStage.module.css";

// Margin around the zone and artwork, and the smallest view we show, in photo units.
const ZOOM_MARGIN = 3;
const ZOOM_MIN_EXTENT = 22;

/**
 * Close-up of the print area. It frames the zone and the artwork together, at
 * the photo's own proportions, so the artwork sits where it does on the
 * product in the main preview: moving it moves it here too.
 *
 * Units: the photo is 100 wide and 100 / aspect tall. A point is (x, y) in
 * those units; a percent of the photo is the same as a unit on that axis.
 */
function PlacementZoom({ photo, zone, logo, logoBox, label }) {
  // Matches the 2:3 product photos until the real size loads.
  const [aspect, setAspect] = useState(2 / 3);
  if (!photo?.src || !zone) return null;

  const unitBox = (box) => ({ x: box.cx, y: box.cy / aspect, w: box.w, h: box.h / aspect });
  const zoneBox = unitBox(zone);
  const artBox = logo && logoBox ? unitBox(logoBox) : null;
  const boxes = artBox ? [zoneBox, artBox] : [zoneBox];

  const minX = Math.min(...boxes.map((b) => b.x - b.w / 2)) - ZOOM_MARGIN;
  const maxX = Math.max(...boxes.map((b) => b.x + b.w / 2)) + ZOOM_MARGIN;
  const minY = Math.min(...boxes.map((b) => b.y - b.h / 2)) - ZOOM_MARGIN;
  const maxY = Math.max(...boxes.map((b) => b.y + b.h / 2)) + ZOOM_MARGIN;
  const extent = Math.max(maxX - minX, maxY - minY, ZOOM_MIN_EXTENT);
  const centreX = (minX + maxX) / 2;
  const centreY = (minY + maxY) / 2;

  // A length in photo units, as a percent of the (square) close-up.
  const share = (units) => (units / extent) * 100;
  const markStyle = (box) => ({
    left: `${50 + share(box.x - centreX)}%`,
    top: `${50 + share(box.y - centreY)}%`,
    width: `${share(box.w)}%`,
    height: `${share(box.h)}%`,
  });

  return (
    <figure className={styles.zoom}>
      <div className={styles.zoomClip}>
        <img
          className={styles.zoomPhoto}
          src={photo.src}
          alt=""
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth && naturalHeight) setAspect(naturalWidth / naturalHeight);
          }}
          style={{
            width: `${share(100)}%`,
            height: `${share(100 / aspect)}%`,
            left: `${50 - share(centreX)}%`,
            top: `${50 - share(centreY)}%`,
          }}
        />
        <span className={styles.zoomZone} style={markStyle(zoneBox)}>
          {artBox ? null : <span className={styles.zoomLabel}>Artwork</span>}
        </span>
        {artBox ? (
          <span className={styles.zoomLogo} style={markStyle(artBox)}>
            <img
              src={logo.url}
              alt=""
              style={{ transform: `rotate(${logoBox.rotation}deg)` }}
            />
          </span>
        ) : null}
      </div>
      <figcaption className={styles.zoomCaption}>{label}</figcaption>
    </figure>
  );
}

function ThumbButton({ item, selected, onSelect }) {
  const [broken, setBroken] = useState(false);
  const [brokenBack, setBrokenBack] = useState(false);
  const showPhoto = item.src && !broken;
  const showBack = item.srcBack && !brokenBack;

  return (
    <button
      type="button"
      className={`${styles.thumb} ${selected ? styles.thumbOn : ""}`}
      aria-pressed={selected}
      aria-label={`${item.label} view`}
      onClick={onSelect}
    >
      {item.split ? (
        <span className={styles.thumbSplit}>
          {showPhoto ? (
            <img
              src={item.src}
              alt=""
              loading="lazy"
              onError={() => setBroken(true)}
            />
          ) : (
            <span className={styles.thumbFallback}>F</span>
          )}
          {showBack ? (
            <img
              src={item.srcBack}
              alt=""
              loading="lazy"
              onError={() => setBrokenBack(true)}
            />
          ) : (
            <span className={styles.thumbFallback}>B</span>
          )}
        </span>
      ) : showPhoto ? (
        <img
          className={
            item.previewKind === "model" || item.previewKind === "lifestyle"
              ? styles.thumbLife
              : undefined
          }
          src={item.src}
          alt=""
          loading="lazy"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className={styles.thumbFallback}>{item.label[0]}</span>
      )}
      <span className={styles.thumbLabel}>{item.label}</span>
    </button>
  );
}

function ProductPane({
  preview,
  color,
  colorKey,
  assets,
  side,
  placementKey,
  artwork,
  emptyLabel,
  hideZone = false,
  priority,
  caption,
  extraDesigns = null,
  logoPosition = null,
  onLogoMove = null,
  onPhotoError = null,
}) {
  const photo = resolveProductPhoto(
    assets,
    colorKey,
    side === "back" ? "productBack" : "productFront",
  );
  const zone = resolvePlacementZone({
    assets,
    colorKey,
    side: side === "back" ? "productBack" : "productFront",
    placementKey,
    vectorZones: preview.zones,
    usingPhoto: Boolean(photo?.src),
  });

  // Extra print areas (pocket, sleeves) are drawn on the front photo only,
  // and only when the customer selected that area and uploaded artwork.
  const extraMarks =
    side === "front" && extraDesigns
      ? extraDesigns
          .filter((d) => d.artwork && photo?.extraZones?.[d.placementKey])
          .map((d) => ({ key: d.key, label: d.label, zone: photo.extraZones[d.placementKey], logo: d.artwork }))
      : null;

  return (
    <div className={styles.pane}>
      <CustomizationPreview
        key={`${colorKey}-${photo?.src || "vector"}-${side}`}
        product={preview}
        colorHex={color.hex}
        colorLabel={color.label}
        placementKey={placementKey}
        logo={artwork}
        emptyLabel={emptyLabel}
        photo={photo}
        zone={hideZone ? null : zone}
        view={side}
        priority={priority}
        extraMarks={extraMarks}
        logoPosition={logoPosition}
        onLogoMove={onLogoMove}
        onPhotoError={onPhotoError}
      />
      {caption ? <p className={styles.paneCaption}>{caption}</p> : null}
    </div>
  );
}

export default function StudioStage({
  listing,
  preview,
  assets,
  color,
  colorKey,
  previewKind,
  productView,
  onPreviewKind,
  onProductView,
  frontDesign,
  backDesign,
  supportsBackPrint,
  extraDesigns = null,
}) {
  const gallery = studioGalleryItems(assets, colorKey, {
    hasBack: supportsBackPrint,
  });
  const lifestyle =
    resolveLifestyle(assets, colorKey, "team") ||
    resolveLifestyle(assets, colorKey, "lifestyle");
  const model = resolveLifestyle(assets, colorKey, "model");
  const modelZone = resolveModelPlacementZone(
    assets,
    colorKey,
    frontDesign.placement,
  );
  const teamZones = resolveTeamPlacementZones(
    assets,
    colorKey,
    frontDesign.placement,
  );
  const overlayModel = Boolean(model && modelZone);
  const overlayTeam = Boolean(lifestyle?.type === "team" && teamZones);
  const frontPhoto = resolveProductPhoto(assets, colorKey, "productFront");
  const backPhoto = resolveProductPhoto(assets, colorKey, "productBack");
  const frontZone = resolvePlacementZone({
    assets,
    colorKey,
    side: "productFront",
    placementKey: frontDesign.placement,
    vectorZones: preview.zones,
    usingPhoto: Boolean(frontPhoto?.src),
  });
  const backZone = resolvePlacementZone({
    assets,
    colorKey,
    side: "productBack",
    placementKey: backDesign.placement,
    vectorZones: preview.zones,
    usingPhoto: Boolean(backPhoto?.src),
  });

  const frontLabel = studioPlacementLabel(frontDesign.placement);
  const backLabel = studioPlacementLabel(backDesign.placement);

  const status = (() => {
    if (previewKind === "model") {
      return overlayModel ? `Model · ${frontLabel}` : "Model Preview";
    }
    if (previewKind === "lifestyle") {
      if (lifestyle?.type === "team") {
        return overlayTeam ? `Team · ${frontLabel}` : "Team Preview";
      }
      return "Lifestyle Preview";
    }
    if (productView === "both") return "Front + Back";
    if (productView === "back") {
      return backDesign.enabled ? `Back · ${backLabel}` : "Back";
    }
    return `Front · ${frontLabel}`;
  })();

  const selectedThumb = (() => {
    if (previewKind === "model") return "model";
    if (previewKind === "lifestyle") return lifestyle?.id || "team";
    if (productView === "both") return "both";
    return productView === "back" ? "back" : "front";
  })();

  const lifeBadge =
    previewKind === "lifestyle" && !overlayTeam
      ? lifestyle?.type === "team"
        ? "Team Preview"
        : "Lifestyle Preview"
      : previewKind === "model" && !overlayModel
        ? "Model Preview"
        : null;

  const activeKind =
    previewKind === "model" && hasPreviewKind(assets, colorKey, "model")
      ? "model"
      : previewKind === "lifestyle" && hasPreviewKind(assets, colorKey, "lifestyle")
        ? "lifestyle"
        : "product";

  return (
    <div className={styles.stageWrap}>
      <div
        className={`${styles.previewStage} ${
          activeKind === "product" && productView === "both"
            ? styles.previewBoth
            : activeKind === "lifestyle"
              ? styles.previewWide
              : styles.previewPortrait
        }`}
      >
        {activeKind === "model" && model ? (
          <CustomizationPreview
            key={model.src}
            product={preview}
            colorHex={color.hex}
            colorLabel={color.label}
            placementKey={frontDesign.placement}
            logo={frontDesign.artwork}
            emptyLabel="Artwork"
            photo={{
              src: model.src,
              alt: model.alt,
              aspectRatio: model.aspectRatio,
            }}
            zone={modelZone}
            view="front"
            priority
          />
        ) : activeKind === "lifestyle" && lifestyle && overlayTeam ? (
          <CustomizationPreview
            key={lifestyle.src}
            product={preview}
            colorHex={color.hex}
            colorLabel={color.label}
            placementKey={frontDesign.placement}
            logo={frontDesign.artwork}
            photo={{
              src: lifestyle.src,
              alt: lifestyle.alt,
              aspectRatio: lifestyle.aspectRatio,
            }}
            emptyLabel="Artwork"
            zones={teamZones}
            view="front"
            priority
          />
        ) : activeKind === "lifestyle" && lifestyle ? (
          <img
            className={styles.lifeImage}
            src={lifestyle.src}
            alt={lifestyle.alt}
            loading="lazy"
          />
        ) : productView === "both" ? (
          <div className={styles.bothGrid}>
            <ProductPane
              preview={preview}
              color={color}
              colorKey={colorKey}
              assets={assets}
              side="front"
              placementKey={frontDesign.placement}
              artwork={frontDesign.artwork}
              emptyLabel="Artwork"
              caption="Front"
              extraDesigns={extraDesigns}
              logoPosition={frontDesign.position}
              onLogoMove={frontDesign.onMove}
              onPhotoError={() => frontDesign.onMove(null)}
              priority
            />
            <ProductPane
              preview={preview}
              color={color}
              colorKey={colorKey}
              assets={assets}
              side="back"
              placementKey={backDesign.placement}
              artwork={backDesign.enabled ? backDesign.artwork : null}
              emptyLabel="Artwork"
              caption="Back"
              logoPosition={backDesign.position}
              onLogoMove={backDesign.onMove}
              onPhotoError={() => backDesign.onMove?.(null)}
            />
            <div className={styles.zoomCol}>
              <PlacementZoom
                photo={frontPhoto}
                zone={frontZone}
                logo={frontDesign.artwork}
                logoBox={frontDesign.artwork && frontZone ? logoBoxFor(frontZone, frontDesign.position) : null}
                label={`Front · ${frontLabel}`}
              />
              <PlacementZoom
                photo={backPhoto}
                zone={backZone}
                logo={backDesign.enabled ? backDesign.artwork : null}
                logoBox={backDesign.enabled && backDesign.artwork && backZone ? logoBoxFor(backZone, backDesign.position) : null}
                label={backDesign.enabled ? `Back · ${backLabel}` : "Back"}
              />
            </div>
          </div>
        ) : productView === "back" ? (
          <ProductPane
            preview={preview}
            color={color}
            colorKey={colorKey}
            assets={assets}
            side="back"
            placementKey={backDesign.placement}
            artwork={backDesign.enabled ? backDesign.artwork : null}
            emptyLabel="Artwork"
            hideZone={!backDesign.enabled}
            logoPosition={backDesign.position}
            onLogoMove={backDesign.onMove}
            onPhotoError={() => backDesign.onMove?.(null)}
            priority
          />
        ) : (
          <ProductPane
            preview={preview}
            color={color}
            colorKey={colorKey}
            assets={assets}
            side="front"
            placementKey={frontDesign.placement}
            artwork={frontDesign.artwork}
            emptyLabel="Artwork"
            extraDesigns={extraDesigns}
            logoPosition={frontDesign.position}
            onLogoMove={frontDesign.onMove}
            onPhotoError={() => frontDesign.onMove(null)}
            priority
          />
        )}
        {lifeBadge ? <p className={styles.lifeBadge}>{lifeBadge}</p> : null}
      </div>

      <p className={styles.orientation} aria-live="polite">
        {status}
      </p>
      <p className={styles.disclaimer}>
        Preview is indicative. Final artwork placement will be confirmed before
        production.
      </p>

      <ul className={styles.thumbs} aria-label={`${listing.name} views`}>
        {gallery.map((item) => (
            <li key={`${item.id}-${item.src || "none"}-${item.srcBack || ""}`}>
              <ThumbButton
              item={item}
              selected={item.id === selectedThumb}
              onSelect={() => {
                if (item.previewKind === "product") {
                  onPreviewKind("product");
                  onProductView(item.productView);
                } else {
                  onPreviewKind(item.previewKind);
                }
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
