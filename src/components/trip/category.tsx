import {
  BedDouble,
  Coffee,
  Landmark,
  type LucideIcon,
  MapPin,
  Martini,
  ShoppingBag,
  Ticket,
  TrainFront,
  UtensilsCrossed,
} from "lucide-react";

import type { ActivityCategory } from "@/lib/trips/types";

// Tone classes map to the category tokens in src/styles/tokens.css (light and dark).
export const CATEGORY: Record<ActivityCategory, { label: string; icon: LucideIcon; tone: string }> = {
  sight: { label: "Sight", icon: Landmark, tone: "bg-cat-sight-soft text-cat-sight" },
  food: { label: "Food", icon: UtensilsCrossed, tone: "bg-cat-food-soft text-cat-food" },
  activity: { label: "Activity", icon: Ticket, tone: "bg-cat-activity-soft text-cat-activity" },
  shopping: { label: "Shopping", icon: ShoppingBag, tone: "bg-cat-shopping-soft text-cat-shopping" },
  nightlife: { label: "Night", icon: Martini, tone: "bg-cat-nightlife-soft text-cat-nightlife" },
  transport: { label: "Transit", icon: TrainFront, tone: "bg-cat-transport-soft text-cat-transport" },
  lodging: { label: "Stay", icon: BedDouble, tone: "bg-cat-lodging-soft text-cat-lodging" },
  rest: { label: "Break", icon: Coffee, tone: "bg-cat-rest-soft text-cat-rest" },
  other: { label: "Stop", icon: MapPin, tone: "bg-cat-other-soft text-cat-other" },
};
