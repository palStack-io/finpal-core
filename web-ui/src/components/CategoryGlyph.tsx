/**
 * A category's icon, drawn as a line icon (house design standard 2026-11-16: no emoji in our UI).
 *
 * *** SINCE WAVE 0 (2026-11-20) THE SERVER SENDS A KEY. *** `icon_key` (premium #169) names the lucide icon, so it is
 * read first (`ICON_BY_KEY`). The emoji table below is the fallback for an older server, which sends only `icon`.
 *
 * The stored value stays what it has always been: an emoji in `Category.icon`, seeded by
 * `src/data/default_categories.py` and chosen in the category picker. Changing the data would need a migration on
 * every self-hosted install for no gain, so the mapping happens here, at render time. Every emoji the seeder and the
 * picker can produce has an entry; an emoji a user typed themselves is their data and is shown as typed.
 */
import type { LucideIcon } from 'lucide-react';
import {
  Accessibility, Armchair, Baby, Banknote, Bike, Bone, Book, BookOpen, Brush, Building2, Bus, CalendarDays, Car,
  CarTaxiFront, ChartLine, CircleHelp, Clapperboard, Coffee, Coins, CreditCard, Crown, Droplet, Dumbbell, Eye,
  FileText, Film, Flame, Folder, Footprints, Fuel, Gamepad2, Gift, Globe, GraduationCap, Hamburger, HandHeart,
  HandHelping, Handshake, Heart, HeartPulse, Hospital, Hotel, House, IdCard, Landmark, Laptop, LifeBuoy, MapPin,
  Megaphone, Milk, Mountain, Music, Package, Palette, PawPrint, PenLine, PersonStanding, Phone, PiggyBank, Pill,
  Plane, Plus, Puzzle, Receipt, Repeat, Route, School, Scissors, Shield, Shirt, ShoppingBag, ShoppingCart,
  Smartphone, Smile, Sofa, Sparkles, SquareParking, Stethoscope, Store, Tag, Ticket, TreePalm, TrendingUp,
  TriangleAlert, Trophy, Tv, Umbrella, Users, Utensils, UtensilsCrossed, Volleyball, Wallet, Wifi, Wine, Wrench,
  Zap, Briefcase,
} from 'lucide-react';
import { categoryIcon } from '../utils/categoryIcon';
import { ICON_BY_KEY } from '../utils/categoryIconKeys';

const strip = (s: string) => s.replace(/️/g, '').trim();

const MAP: Record<string, LucideIcon> = {
  '🛡': Shield, '🏠': House, '🏡': House, '🚗': Car, '💻': Laptop, '🧾': Receipt, '🎁': Gift, '🏢': Building2,
  '🔧': Wrench, '🍽': Utensils, '✂': Scissors, '✈': Plane, '💼': Briefcase, '📈': TrendingUp, '🪙': Coins,
  '👥': Users, '📺': Tv, '🎨': Palette, '🛒': ShoppingCart, '📦': Package, '🛍': ShoppingBag, '💓': HeartPulse,
  '💆': Sparkles, '🎮': Gamepad2, '🎓': GraduationCap, '🐾': PawPrint, '🤲': HandHeart, '💳': CreditCard,
  '❤': Heart, '🏛': Landmark, '💵': Banknote, '🏪': Store, '💹': ChartLine, '💰': Wallet, '➕': Plus, '⚡': Zap,
  '💧': Droplet, '🔥': Flame, '📡': Wifi, '📞': Phone, '🛋': Sofa, '⛽': Fuel, '🚌': Bus, '🚕': CarTaxiFront,
  '🛣': Route, '🪪': IdCard, '🍔': Hamburger, '☕': Coffee, '🍷': Wine, '🏍': Bike, '👕': Shirt, '👟': Footprints,
  '📚': BookOpen, '🌍': Globe, '🖊': PenLine, '👨‍': Stethoscope, '⚕': Stethoscope, '🦷': Smile, '💊': Pill,
  '🏋': Dumbbell, '💪': Dumbbell, '🏃': PersonStanding, '🏀': Volleyball, '⚽': Volleyball, '👁': Eye,
  '🎬': Clapperboard, '🎥': Film, '🎵': Music, '🎟': Ticket, '♟': Crown, '🔄': Repeat, '📅': CalendarDays,
  '💄': Brush, '🧼': Droplet, '✨': Sparkles, '🏫': School, '📖': Book, '🧑‍🏫': GraduationCap, '🏨': Hotel,
  '🥾': Mountain, '🦴': Bone, '🩺': Stethoscope, '👶': Baby, '🧒': Baby, '🍼': Milk, '🧩': Puzzle, '📄': FileText,
  '🐷': PiggyBank, '🛟': LifeBuoy, '🏖': TreePalm, '♿': Accessibility, '📍': MapPin, '🤝': Handshake,
  '🙏': HandHelping, '📣': Megaphone, '👔': Shirt, '⚠': TriangleAlert, '❓': CircleHelp, '🏥': Hospital,
  '🅿': SquareParking, '📱': Smartphone, '🪑': Armchair, '🏆': Trophy, '🍽️': UtensilsCrossed, '📁': Folder,
  '🏷': Tag, '☂': Umbrella,
};

/** The line icon for a category: its `icon_key` first, then the stored icon (a key, or an emoji from an older
 *  server); null when it is a person's own emoji we have no icon for. */
/** Own keys only: an icon is text a person can type, and a plain-object lookup would find Object.prototype's
 *  functions ("constructor", "toString") and try to draw one as an icon. */
const own = (table: Record<string, LucideIcon>, key: string): LucideIcon | null =>
  (Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null);

export function categoryLucide(icon: string | null | undefined, iconKey?: string | null): LucideIcon | null {
  const byKey = (iconKey && own(ICON_BY_KEY, iconKey)) || (icon && own(ICON_BY_KEY, icon.trim()));
  if (byKey) return byKey;
  const value = strip(categoryIcon(icon));
  return own(MAP, value) ?? own(MAP, value.replace(/‍.*$/, '')) ?? null;
}

export function CategoryGlyph({ icon, iconKey, size = 16, color }: {
  icon: string | null | undefined; iconKey?: string | null; size?: number; color?: string;
}) {
  const Icon = categoryLucide(icon, iconKey);
  if (Icon) return <Icon size={size} strokeWidth={1.75} color={color} aria-hidden="true" style={{ flexShrink: 0, verticalAlign: '-0.15em' }} />;
  return <span aria-hidden="true">{categoryIcon(icon)}</span>;
}
