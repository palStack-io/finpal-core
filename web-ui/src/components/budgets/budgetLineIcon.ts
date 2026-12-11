/**
 * Budgets C: one line icon per budget row. The category's STORED icon first (what the person or the seeder chose),
 * then the category's name matched on WHOLE words, then a generic tag.
 *
 * Lucide only (house design standard: no emoji in our UI). The stored `category_icon` is an emoji in the database;
 * `categoryLucide` maps the seeded ones, and a user's own emoji we have no icon for is never drawn here. Whole words
 * because substrings mislead: "car" is inside "Healthcare" and "cards", "pet" inside "carpet".
 */
import type { LucideIcon } from 'lucide-react';
import {
  Briefcase, Car, Clapperboard, Coffee, CreditCard, Dumbbell, Gift, GraduationCap, HeartPulse, House, Landmark,
  PawPrint, PiggyBank, Plane, Receipt, Shield, ShoppingBag, ShoppingCart, Smartphone, Sparkles, Tag, Utensils,
  Wifi, Zap, Baby, Shirt, Wrench, Folder,
} from 'lucide-react';
import { categoryLucide } from '../CategoryGlyph';

/** Whole words (with their usual plurals), first match wins, so the more specific words come first. */
const WORDS: Array<[string[], LucideIcon]> = [
  [['grocery', 'groceries', 'supermarket'], ShoppingCart],
  [['coffee', 'cafe', 'café'], Coffee],
  [['credit card', 'credit cards', 'debt', 'loan', 'loans'], CreditCard],
  [['food', 'dining', 'restaurant', 'restaurants', 'meals', 'takeaway', 'takeout'], Utensils],
  [['rent', 'mortgage', 'housing', 'home', 'house'], House],
  [['electric', 'electricity', 'utilities', 'utility', 'power', 'energy', 'water'], Zap],
  [['internet', 'wifi', 'broadband'], Wifi],
  [['phone', 'mobile'], Smartphone],
  [['transportation', 'transport', 'car', 'cars', 'fuel', 'gas', 'petrol', 'parking', 'transit', 'commute', 'taxi'], Car],
  [['travel', 'flights', 'holiday', 'holidays', 'vacation', 'trip', 'trips'], Plane],
  [['entertainment', 'movies', 'cinema', 'streaming', 'music', 'games'], Clapperboard],
  [['shopping', 'clothes', 'clothing', 'apparel'], ShoppingBag],
  [['health', 'healthcare', 'medical', 'doctor', 'pharmacy', 'dental'], HeartPulse],
  [['gym', 'fitness', 'sport', 'sports'], Dumbbell],
  [['insurance'], Shield],
  [['gifts', 'gift', 'presents', 'donations', 'charity'], Gift],
  [['education', 'school', 'tuition', 'courses', 'books'], GraduationCap],
  [['pet', 'pets', 'vet'], PawPrint],
  [['childcare', 'kids', 'children', 'baby'], Baby],
  [['beauty', 'personal care', 'hair'], Sparkles],
  [['subscriptions', 'subscription', 'bills', 'fees'], Receipt],
  [['savings', 'saving'], PiggyBank],
  [['tax', 'taxes'], Landmark],
  [['repairs', 'maintenance'], Wrench],
  [['work', 'business'], Briefcase],
  [['fashion', 'shoes'], Shirt],
];

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BY_NAME: Array<[RegExp, LucideIcon]> = WORDS.map(([words, icon]) => [
  new RegExp(`(^|[^\\p{L}])(${words.map(escape).join('|')})(?=$|[^\\p{L}])`, 'u'), icon,
]);

export function budgetLineIcon(name: string | null | undefined, storedIcon?: string | null): LucideIcon {
  const stored = categoryLucide(storedIcon);
  // The folder is the "no icon" placeholder (`CATEGORY_ICON_FALLBACK`), not a choice, so the name decides then.
  if (stored && stored !== Folder) return stored;
  const label = (name ?? '').toLowerCase();
  for (const [pattern, icon] of BY_NAME) if (pattern.test(label)) return icon;
  return Tag;
}
