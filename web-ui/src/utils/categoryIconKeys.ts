/**
 * Category icon KEYS to line icons (Wave 0, 2026-11-20). The server stores a key per category (`categories.icon`,
 * premium #169; the one table is `src/models/category_icons.py`) and sends it as `icon_key`; each key is the
 * kebab-case name of the lucide icon drawn for it, so this map is the only client half. `categoryIconKeys.test.ts`
 * reads the server table and fails when a key has no icon here.
 *
 * Explicit imports, not lucide's whole `icons` object, so the bundle carries these icons only.
 */
import type { LucideIcon } from 'lucide-react';
import {
  Accessibility, Baby, Banknote, Bike, Bitcoin, Bone, Book, BookOpen, Briefcase, Brush, Building2, Bus, CalendarDays,
  Camera, Car, CarTaxiFront, Cat, ChartColumn, ChartLine, CircleHelp, Clapperboard, Coffee, Coins, CreditCard, Crown,
  Dog, Droplet, Dumbbell, Eye, FileText, Film, Flame, Folder, Footprints, Fuel, Gamepad2, Gift, Globe, GraduationCap,
  Hamburger, HandHeart, HandHelping, Handshake, Heart, HeartPulse, Hospital, Hotel, House, IdCard, Landmark, Laptop,
  Leaf, LifeBuoy, Luggage, Mail, Mailbox, MapPin, Megaphone, Milk, Monitor, Mountain, Music, NotebookPen, Package,
  Palette, PawPrint, PenLine, Pencil, PersonStanding, Phone, PiggyBank, Pill, Plane, Play, Plus, Printer, Puzzle,
  Receipt, Repeat, Route, Scale, School, Scissors, Shield, Shirt, ShoppingBag, ShoppingBasket, ShoppingCart,
  Smartphone, Smile, Sofa, Sparkles, Sprout, SquareParking, Stethoscope, Store, Tag, Ticket, TrainFront,
  TreeDeciduous, TreePalm, TrendingUp, TriangleAlert, Tv, Undo2, Users, Utensils, Volleyball, Wallet, Watch, Waves,
  Wifi, Wine, Wrench, Zap,
} from 'lucide-react';

export const ICON_BY_KEY: Record<string, LucideIcon> = {
  'accessibility': Accessibility, 'baby': Baby, 'banknote': Banknote, 'bike': Bike, 'bitcoin': Bitcoin, 'bone': Bone,
  'book': Book, 'book-open': BookOpen, 'briefcase': Briefcase, 'brush': Brush, 'building-2': Building2, 'bus': Bus,
  'calendar-days': CalendarDays, 'camera': Camera, 'car': Car, 'car-taxi-front': CarTaxiFront, 'cat': Cat,
  'chart-column': ChartColumn, 'chart-line': ChartLine, 'circle-help': CircleHelp, 'clapperboard': Clapperboard,
  'coffee': Coffee, 'coins': Coins, 'credit-card': CreditCard, 'crown': Crown, 'dog': Dog, 'droplet': Droplet,
  'dumbbell': Dumbbell, 'eye': Eye, 'file-text': FileText, 'film': Film, 'flame': Flame, 'folder': Folder,
  'footprints': Footprints, 'fuel': Fuel, 'gamepad-2': Gamepad2, 'gift': Gift, 'globe': Globe,
  'graduation-cap': GraduationCap, 'hamburger': Hamburger, 'hand-heart': HandHeart, 'hand-helping': HandHelping,
  'handshake': Handshake, 'heart': Heart, 'heart-pulse': HeartPulse, 'hospital': Hospital, 'hotel': Hotel,
  'house': House, 'id-card': IdCard, 'landmark': Landmark, 'laptop': Laptop, 'leaf': Leaf, 'life-buoy': LifeBuoy,
  'luggage': Luggage, 'mail': Mail, 'mailbox': Mailbox, 'map-pin': MapPin, 'megaphone': Megaphone, 'milk': Milk,
  'monitor': Monitor, 'mountain': Mountain, 'music': Music, 'notebook-pen': NotebookPen, 'package': Package,
  'palette': Palette, 'paw-print': PawPrint, 'pen-line': PenLine, 'pencil': Pencil,
  'person-standing': PersonStanding, 'phone': Phone, 'piggy-bank': PiggyBank, 'pill': Pill, 'plane': Plane,
  'play': Play, 'plus': Plus, 'printer': Printer, 'puzzle': Puzzle, 'receipt': Receipt, 'repeat': Repeat,
  'route': Route, 'scale': Scale, 'school': School, 'scissors': Scissors, 'shield': Shield, 'shirt': Shirt,
  'shopping-bag': ShoppingBag, 'shopping-basket': ShoppingBasket, 'shopping-cart': ShoppingCart,
  'smartphone': Smartphone, 'smile': Smile, 'sofa': Sofa, 'sparkles': Sparkles, 'sprout': Sprout,
  'square-parking': SquareParking, 'stethoscope': Stethoscope, 'store': Store, 'tag': Tag, 'ticket': Ticket,
  'train-front': TrainFront, 'tree-deciduous': TreeDeciduous, 'tree-palm': TreePalm, 'trending-up': TrendingUp,
  'triangle-alert': TriangleAlert, 'tv': Tv, 'undo-2': Undo2, 'users': Users, 'utensils': Utensils,
  'volleyball': Volleyball, 'wallet': Wallet, 'watch': Watch, 'waves': Waves, 'wifi': Wifi, 'wine': Wine,
  'wrench': Wrench, 'zap': Zap,
};
