-- Print areas beyond front/back: chest/pocket and both sleeves.
-- ADD VALUE is applied in its own statement; the new values are not used
-- within this migration, so the transaction restriction does not apply.
ALTER TYPE "PlacementView" ADD VALUE 'POCKET';
ALTER TYPE "PlacementView" ADD VALUE 'RIGHT_SLEEVE';
ALTER TYPE "PlacementView" ADD VALUE 'LEFT_SLEEVE';
