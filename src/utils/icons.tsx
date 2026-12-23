import {
  Baby,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  Car,
  Coffee,
  CreditCard,
  Dumbbell,
  Film,
  Fuel,
  Gamepad2,
  Gift,
  HeartPulse,
  Home,
  Laptop,
  Music,
  PawPrint,
  PiggyBank,
  Pill,
  Plane,
  Receipt,
  Scissors,
  Shield,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  TrendingUp,
  Utensils,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  wallet: Wallet,
  utensils: Utensils,
  coffee: Coffee,
  car: Car,
  fuel: Fuel,
  bus: Bus,
  plane: Plane,
  home: Home,
  building: Building2,
  shopping: ShoppingBag,
  shirt: Shirt,
  scissors: Scissors,
  health: HeartPulse,
  pill: Pill,
  dumbbell: Dumbbell,
  utilities: Zap,
  phone: Smartphone,
  laptop: Laptop,
  receipt: Receipt,
  shield: Shield,
  briefcase: Briefcase,
  trending: TrendingUp,
  piggybank: PiggyBank,
  gift: Gift,
  film: Film,
  music: Music,
  gamepad: Gamepad2,
  book: BookOpen,
  baby: Baby,
  paw: PawPrint,
  card: CreditCard,
  sparkles: Sparkles,
};

export const CATEGORY_ICON_KEYS = Object.keys(CATEGORY_ICONS);

export const CATEGORY_COLORS = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#f59e0b', // amber
  '#ef4444', // red
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#84cc16', // lime
  '#f97316', // orange
  '#64748b', // slate
];

export function CategoryIcon({
  icon,
  color,
  size = 18,
}: {
  icon?: string;
  color?: string;
  size?: number;
}) {
  const IconComponent = (icon && CATEGORY_ICONS[icon]) || Wallet;
  return <IconComponent size={size} style={{ color: color || '#10b981' }} />;
}
