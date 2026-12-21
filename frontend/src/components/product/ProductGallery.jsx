import { useState } from "react";
import ProductVisual from "../ui/ProductVisual";
import GarmentMockup from "../customizer/GarmentMockup";
import { MOCKUP_BY_SLUG } from "../../utils/studioMockups";
import styles from "./ProductGallery.module.css";

/**
 * PDP image gallery.
 *
 * `images` is the ordered, de-duplicated set for the selected colour (see
 * utils/galleryColour.js), one thumbnail per image, image-only — asset
 * roles/types stay server-side (ordering, Studio, analytics) and are never
 * rendered as visible labels. The thumbnail rail is hidden when there is only
 * one image.
 *
 * A colour with no photo yet shows the garment drawn in that colour, when the
 * product has a drawing (MOCKUP_BY_SLUG). Otherwise it falls back to the
 * art placeholder tinted with the colour. Either way the colour is never a
 * different colour's photograph.
 */
export default function ProductGallery({ product, colorHex, colorLabel, images }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const hasPhotos = Boolean(images && images.length);
  // The product detail shape keys the catalogue slug as `id` (api/adapters.js).
  const mockup = MOCKUP_BY_SLUG[product.id] || null;

  if (!hasPhotos && mockup) {
    return (
      <div className={styles.gallery}>
        <div className={styles.stage}>
          <GarmentMockup
            mockup={mockup}
            color={colorHex}
            view="front"
            label={`${colorLabel || ""} ${product.name}, front view`.trim()}
          />
        </div>
      </div>
    );
  }

  const gallery = hasPhotos ? images : [{ id: "primary", image: null, alt: null }];
  const safeIndex = activeIndex < gallery.length ? activeIndex : 0;
  const active = gallery[safeIndex];

  return (
    <div className={styles.gallery}>
      <div className={styles.stage}>
        <ProductVisual
          art={product.art}
          color={colorHex}
          src={active.image}
          alt={active.alt || `${product.name} — image ${safeIndex + 1}`}
          ratio="1 / 1"
          scale={1.04}
          priority
        />
      </div>

      {gallery.length > 1 ? (
        <ul className={styles.thumbs} aria-label="Product images">
          {gallery.map((image, index) => {
            const selected = index === safeIndex;
            return (
              <li key={image.id}>
                <button
                  type="button"
                  className={`${styles.thumb} ${selected ? styles.thumbOn : ""}`}
                  onClick={() => setActiveIndex(index)}
                  aria-pressed={selected}
                  aria-label={image.alt || `View product image ${index + 1}`}
                >
                  <ProductVisual
                    art={product.art}
                    color={colorHex}
                    src={image.image}
                    alt=""
                    ratio="1 / 1"
                    scale={0.9}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
