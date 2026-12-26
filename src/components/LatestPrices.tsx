import { today } from '../core/dates';
import { itemLabel, placeLabel } from '../core/names';
import { isCurrent, latest, unitPrice } from '../core/prices';
import { useT } from '../i18n';
import { ageText } from '../i18n/units';
import { useCatalog, useStore } from '../store/local';
import { usePerUnit } from './Bought';
import { Money } from './Money';
import { useShownPrices } from './PriceRow';

/** One current price for each item. Before anyone has posted, it asks for the first one instead. */
export function LatestPrices({ limit, onPick }: { limit?: number; onPick: (itemId: string) => void }) {
  const t = useT();
  const lang = useStore(s => s.lang);
  const c = useCatalog();
  const perUnit = usePerUnit();
  const day = today();
  const current = useShownPrices().filter(p => isCurrent(p, c.items.find(i => i.id === p.itemId)!.type, day));
  const rows = latest(current).slice(0, limit);
  return (
    <>
      <h2>{t('latestPrices')}</h2>
      {rows.length === 0 ? <p>{t('beFirst', { market: c.market.name })}</p> : (
        <ul className="plain rows">
          {rows.map(p => (
            <li key={p.itemId}>
              <button type="button" className="row" onClick={() => onPick(p.itemId)}>
                <span>
                  <strong>{itemLabel(c, lang, p.itemId, p.kindId)}</strong>
                  <span className="small">{placeLabel(c.places, p.placeId)}, {ageText(t, p, day)}</span>
                </span>
                <strong className="tag"><Money>{perUnit(unitPrice(p), p.unit)}</Money></strong>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
