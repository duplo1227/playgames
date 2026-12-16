import type { PriceItem } from '../../../shared/types/guess-price'
// Bundled into the server only. It holds the prices, so it must never be served from public/.
import manifest from '../../../content/prices-manifest.json'

const ITEMS: readonly PriceItem[] = (manifest.items as unknown as PriceItem[]).filter(
  (i) => typeof i.priceUsd === 'number' && i.priceUsd > 0,
)

/** Items for «Угадай цену» (re-import with npm run prices:import, then rebuild/restart). */
export const getPriceItems = (): readonly PriceItem[] => ITEMS
