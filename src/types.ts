export type Lang = 'en' | 'fil' | 'ceb';
export type Names = Partial<Record<Lang, string>>; // at least one is set
export type UnitType = 'kilo' | 'litre' | 'piece' | 'bundle' | 'pile' | 'visit';
export type Unit = 'kg' | 'g' | 'guhit' | 'L' | 'mL' | 'lapad' | 'piece' | 'dozen' | 'bundle' | 'pile' | 'visit';
export type ItemType = 'fresh' | 'packaged' | 'service';
export interface LatLng { lat: number; lng: number }
interface Shared { id: string; mergedInto: string | null; hidden: boolean }
export interface Item extends Shared { names: Names; aliases: string[]; type: ItemType; usualUnit: Unit }
export interface Kind extends Shared { itemId: string; names: Names }
export interface Place extends Shared { type: 'stall' | 'shop'; label: string; section: string | null; lat: number | null; lng: number | null }
/** For languages the item or kind has no name in yet. */
export interface NewName { type: 'item' | 'kind'; id: string; names: Names }
export interface Market extends LatLng { name: string; sections: string[] }
export interface Line { id: string; itemId: string; kindId: string | null; wanted: number; unit: Unit;
  bought: number | null; paid: number | null; placeId: string | null; ticked: boolean } // unit covers wanted and bought
export interface ShoppingList { id: string; date: string; shared: boolean; finished: boolean; lines: Line[]; updatedAt: string; dirty: boolean }
export interface Price { lineId: string; itemId: string; kindId: string | null; placeId: string; amount: number; unit: Unit; paid: number; date: string;
  byStore?: boolean } // posted by the store itself, on that date; otherwise a shopper paid it
export interface PhotoInfo { id: string; date: string } // of a store's photo; date: the day it was added
export interface Catalog { market: Market; items: Item[]; kinds: Kind[]; places: Place[]; prices: Price[];
  photos?: (PhotoInfo & { placeId: string })[] } // of approved stores, one for each place at most; missing on a copy saved before there were photos
/** On this phone. `mine`: taken by the shopper, else the store's. `at`: when it was taken, or the day the store added it. `jpeg`: base64 without the data: prefix. */
export interface Photo { id: string; placeId: string; mine: boolean; at: string; jpeg: string }
export interface AppState { lang: Lang; accountId: string | null; catalog: Catalog | null; catalogAt: string | null;
  lists: ShoppingList[]; newItems: Item[]; newKinds: Kind[]; newPlaces: Place[]; newNames: NewName[]; deletedListIds: string[];
  askToShare: boolean; olderReceiptIds?: string[]; // receipts made before signing in, which askToShare is about
  shopDate?: string; // the day of the first tick, or the date chosen instead; not on the open list, because the server's copy would drop it
  movedIds?: Record<string, string>; // items, kinds and places that turned out to exist: id made here -> id on the server
  reportedIds?: string[]; // lines of prices this person marked as wrong
  heldCount: number } // heldCount: prices kept back by the daily limit
