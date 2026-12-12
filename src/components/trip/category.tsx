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
// Names: `t.trip.categories`.
export const CATEGORY: Record<ActivityCategory, { icon: LucideIcon; tone: string }> = {
  sight: { icon: Landmark, tone: "bg-cat-sight-soft text-cat-sight" },
  food: { icon: UtensilsCrossed, tone: "bg-cat-food-soft text-cat-food" },
  activity: { icon: Ticket, tone: "bg-cat-activity-soft text-cat-activity" },
  shopping: { icon: ShoppingBag, tone: "bg-cat-shopping-soft text-cat-shopping" },
  nightlife: { icon: Martini, tone: "bg-cat-nightlife-soft text-cat-nightlife" },
  transport: { icon: TrainFront, tone: "bg-cat-transport-soft text-cat-transport" },
  lodging: { icon: BedDouble, tone: "bg-cat-lodging-soft text-cat-lodging" },
  rest: { icon: Coffee, tone: "bg-cat-rest-soft text-cat-rest" },
  other: { icon: MapPin, tone: "bg-cat-other-soft text-cat-other" },
};
