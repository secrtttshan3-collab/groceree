import { RIDE_COST, WALK_M } from '../config';
import type { Catalog, LatLng, Line, Place, Price, ShoppingList } from '../types';
import { metres } from './geo';
import { resolver } from './names';
import { canCount, isCurrent, unitPrice } from './prices';
import { toBase, unitType } from './units';

export interface TripLine { lineId: string; price: Price; cost: number }
export interface TripStop { stopId: string; at: LatLng; lines: TripLine[] } // stopId is 'market' or a shop's place id
export interface Trip { size: 'one' | 'two' | 'cheapest'; stops: TripStop[]; total: number; missing: string[]; saves: number | null; metres: number | null }
export interface TripPlan { trips: Trip[]; noPrice: string[] } // missing never repeats a noPrice line

const MARKET = 'market';
const TRY_ALL_ORDERS_UP_TO = 6;

/** A place to go, with its best offer for each line it can supply. */
interface Stop { id: string; at: LatLng; offers: Map<string, TripLine> }
interface Draft { stops: TripStop[]; total: number; missing: string[] }

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byOffer = (a: TripLine, b: TripLine) =>
  a.cost - b.cost || byId(b.price.date, a.price.date) || byId(a.price.placeId, b.price.placeId);
const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** What each current price would make each line cost, and where. */
function findOffers(lines: Line[], prices: Price[], c: Catalog, today: string): { place: Place; offer: TripLine }[] {
  const items = new Map(c.items.map(i => [i.id, i]));
  const places = new Map(c.places.map(p => [p.id, p]));
  const [itemOf, kindOf, placeOf] = [resolver(c.items), resolver(c.kinds), resolver(c.places)];
  const wanted = lines.map(l => ({ ...l, itemId: itemOf(l.itemId), kindId: l.kindId && kindOf(l.kindId) }));
  const usable = prices
    .map(p => ({ ...p, itemId: itemOf(p.itemId), kindId: p.kindId && kindOf(p.kindId), placeId: placeOf(p.placeId) }))
    .filter(p => places.get(p.placeId)?.hidden === false);
  return usable.flatMap(price => {
    const item = items.get(price.itemId);
    if (!item || !isCurrent(price, item.type, today)) return [];
    return wanted.flatMap(l => {
      if (l.itemId !== price.itemId || (l.kindId && l.kindId !== price.kindId) || unitType(l.unit) !== unitType(price.unit)) return [];
      const { amount } = toBase(l.wanted, l.unit);
      if (!canCount(price, amount, usable, item.type, today)) return [];
      return [{ place: places.get(price.placeId)!, offer: { lineId: l.id, price, cost: Math.round(unitPrice(price) * amount) } }];
    });
  });
}

function keepBest(best: Map<string, TripLine>, offer: TripLine): void {
  const old = best.get(offer.lineId);
  if (!old || byOffer(offer, old) < 0) best.set(offer.lineId, offer);
}

/** Every stop that can supply something, in id order. */
function findStops(lines: Line[], prices: Price[], c: Catalog, today: string): Stop[] {
  const stops = new Map<string, Stop>();
  for (const { place, offer } of findOffers(lines, prices, c, today)) {
    const id = place.type === 'stall' ? MARKET : place.id;
    const { lat, lng } = place.type === 'stall' ? c.market : place;
    if (lat === null || lng === null) continue;
    const stop = stops.get(id) ?? { id, at: { lat, lng }, offers: new Map() };
    keepBest(stop.offers, offer);
    stops.set(id, stop);
  }
  return [...stops.values()].sort((a, b) => byId(a.id, b.id));
}

/** What each line should cost at the place it is to be bought, by the line's id. A line with no place or no price there is left out. */
export function expectedCosts(lines: Line[], prices: Price[], c: Catalog, today: string): Map<string, TripLine> {
  const placeOf = resolver(c.places);
  const at = new Map(lines.map(l => [l.id, l.placeId && placeOf(l.placeId)]));
  const best = new Map<string, TripLine>();
  for (const { place, offer } of findOffers(lines, prices, c, today)) if (at.get(offer.lineId) === place.id) keepBest(best, offer);
  return best;
}

/** The lowest price for each line anywhere, by the line's id. A line nobody has a price for is left out. */
export function lowestCosts(lines: Line[], prices: Price[], c: Catalog, today: string): Map<string, TripLine> {
  const best = new Map<string, TripLine>();
  for (const { offer } of findOffers(lines, prices, c, today)) keepBest(best, offer);
  return best;
}

function draft(lineIds: string[], stopFor: (lineId: string) => Stop | undefined): Draft {
  const stops = new Map<string, TripStop>();
  const missing: string[] = [];
  let total = 0;
  for (const lineId of lineIds) {
    const stop = stopFor(lineId);
    if (!stop) { missing.push(lineId); continue; }
    const offer = stop.offers.get(lineId)!;
    total += offer.cost;
    const used = stops.get(stop.id) ?? { stopId: stop.id, at: stop.at, lines: [] };
    used.lines.push(offer);
    stops.set(stop.id, used);
  }
  return { stops: [...stops.values()], total, missing };
}

const cheapestOf = (stops: Stop[]) => (lineId: string): Stop | undefined =>
  stops.filter(s => s.offers.has(lineId)).sort((a, b) => byOffer(a.offers.get(lineId)!, b.offers.get(lineId)!))[0];

/** Every line at its lowest cost, using few stops where costs tie. */
function cheapest(lineIds: string[], stops: Stop[]): Draft {
  let open = lineIds.map(id => {
    const low = Math.min(...stops.map(s => s.offers.get(id)?.cost ?? Infinity));
    return { id, tied: stops.filter(s => s.offers.get(id)?.cost === low) };
  });
  const chosen = new Map<string, Stop>();
  const use = (stop: Stop) => {
    open.filter(l => l.tied.includes(stop)).forEach(l => chosen.set(l.id, stop));
    open = open.filter(l => !l.tied.includes(stop));
  };
  new Set(open.filter(l => l.tied.length === 1).map(l => l.tied[0])).forEach(use);
  while (open.length) {
    const serves = (s: Stop) => open.filter(l => l.tied.includes(s)).length;
    use([...stops].sort((a, b) => serves(b) - serves(a))[0]);
  }
  return draft(lineIds, id => chosen.get(id));
}

const pathLength = (points: LatLng[]) => points.slice(1).reduce((sum, p, i) => sum + metres(points[i], p), 0);

const ride = (metres: number) => metres > WALK_M ? RIDE_COST : 0;

const orders = <T>(all: T[]): T[][] =>
  all.length < 2 ? [all] : all.flatMap((x, i) => orders(all.filter((_, j) => j !== i)).map(rest => [x, ...rest]));

function route(stops: TripStop[], from: LatLng | null): { stops: TripStop[]; metres: number | null } {
  const length = (order: TripStop[]) => pathLength([...(from ? [from] : []), ...order.map(s => s.at)]);
  // The market leads, so it comes first when either direction is as short.
  const left = [...stops].sort((a, b) => Number(b.stopId === MARKET) - Number(a.stopId === MARKET));
  let best: TripStop[] = [];
  if (left.length <= TRY_ALL_ORDERS_UP_TO) {
    let shortest = Infinity;
    for (const order of orders(left)) {
      const l = length(order);
      if (l < shortest) { shortest = l; best = order; }
    }
  } else {
    let here = from ?? left[0].at;
    while (left.length) {
      const away = left.map(s => metres(here, s.at));
      const [next] = left.splice(away.indexOf(Math.min(...away)), 1);
      best.push(next);
      here = next.at;
    }
  }
  return { stops: best, metres: from || best.length > 1 ? length(best) : null };
}

/** Stall by stall, in the order of the market's sections, so nobody has to walk back to one. */
function inWalkingOrder(s: TripStop, c: Catalog): TripStop {
  const places = new Map(c.places.map(p => [p.id, p]));
  const section = (p: Place) => { const i = c.market.sections.indexOf(p.section ?? ''); return i < 0 ? Infinity : i; };
  const byStall = (a: Place, b: Place) =>
    (section(a) === section(b) ? 0 : section(a) - section(b)) || a.label.localeCompare(b.label, undefined, { numeric: true }) || byId(a.id, b.id);
  return { ...s, lines: [...s.lines].sort((a, b) => byStall(places.get(a.price.placeId)!, places.get(b.price.placeId)!)) };
}

/** `c` must also hold the shopper's own new items, kinds and places: prices for unknown ids are ignored. */
export function planTrips(lines: Line[], prices: Price[], c: Catalog, today: string, from: LatLng | null): TripPlan {
  const stops = findStops(lines, prices, c, today);
  const isPriced = (id: string) => stops.some(s => s.offers.has(id));
  const noPrice = lines.map(l => l.id).filter(id => !isPriced(id));
  const lineIds = lines.map(l => l.id).filter(isPriced);
  if (!lineIds.length) return { trips: [], noPrice };

  // Sorting is stable and stops are in id order, so full ties fall to the lower id.
  const best = (options: { d: Draft; far: number }[]): Draft | undefined =>
    options.sort((a, b) => a.d.missing.length - b.d.missing.length || a.d.total + ride(a.far) - b.d.total - ride(b.far) || a.far - b.far)[0]?.d;

  const one = best(stops.map(s => ({ d: draft(lineIds, cheapestOf([s])), far: from ? metres(from, s.at) : 0 })))!;
  const pairs = stops.flatMap((a, i) => stops.slice(i + 1).map(b => ({ d: draft(lineIds, cheapestOf([a, b])), far: metres(a.at, b.at) })));
  // A pair that finds more than One, or costs less for the same lines even with the ride, always uses both its stops.
  const two = best(pairs.filter(({ d }) => d.missing.length < one.missing.length))
    ?? best(pairs.filter(({ d, far }) => sameLines(d.missing, one.missing) && d.total + ride(far) < one.total));
  const withRides = (d: Draft) => route(d.stops, from).stops.reduce((sum, s, i, way) => sum + (i ? ride(metres(way[i - 1].at, s.at)) : 0), d.total);
  /** Leaves out a stop while the ride there costs more than it saves. */
  const worthwhile = (d: Draft, open: Stop[]): Draft => {
    for (const { stopId } of d.stops) {
      const rest = open.filter(s => s.id !== stopId);
      if (!lineIds.every(id => rest.some(s => s.offers.has(id)))) continue;
      const other = cheapest(lineIds, rest);
      if (withRides(other) < withRides(d)) return worthwhile(other, rest);
    }
    return d;
  };
  const all = worthwhile(cheapest(lineIds, stops), stops);

  const shown: [Trip['size'], Draft][] = [['one', one]];
  if (two) shown.push(['two', two]);
  // It misses nothing, so only an option that misses nothing either can make it pointless.
  if (!shown.some(([, d]) => !d.missing.length && (d.total === all.total || withRides(d) <= withRides(all)))) shown.push(['cheapest', all]);
  return {
    noPrice,
    trips: shown.map(([size, d]) => {
      const { stops: way, metres } = route(d.stops, from);
      return {
        size, total: d.total, missing: d.missing, stops: way.map(s => inWalkingOrder(s, c)), metres,
        saves: size !== 'one' && sameLines(d.missing, one.missing) ? one.total - d.total : null,
      };
    }),
  };
}

/** Fills in where to buy each line and puts lines in stop order. Lines not in the trip go last, with no place. A line already bought keeps its place. */
export function applyTrip(l: ShoppingList, t: Trip): ShoppingList {
  const planned = t.stops.flatMap(s => s.lines);
  const position = (id: string) => { const i = planned.findIndex(p => p.lineId === id); return i < 0 ? planned.length : i; };
  return {
    ...l,
    lines: l.lines
      .map(x => x.ticked || x.paid !== null ? x : { ...x, placeId: planned[position(x.id)]?.price.placeId ?? null })
      .sort((a, b) => position(a.id) - position(b.id)),
  };
}
