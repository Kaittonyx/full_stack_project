import { Crown, Gem, Medal, Star } from "lucide-react";
import type { LucideIcon } from "lucide-react";

// Значок уровня лояльности. Цвет задаётся классом tier-<id> в ui.css.
const icons: Record<string, LucideIcon> = {
  bronze: Medal,
  silver: Star,
  gold: Crown,
  platinum: Gem,
};

// size="icon" — только значок без названия (для шапки сайта)
export default function TierBadge({
  tier,
  size = "sm",
}: {
  tier: { id: string; name: string };
  size?: "sm" | "lg" | "icon";
}) {
  const Icon = icons[tier.id] ?? Medal;
  if (size === "icon") {
    return (
      <span className={`tier-badge tier-${tier.id} tier-badge-icon`} aria-label={`Уровень ${tier.name}`}>
        <Icon size={17} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className={`tier-badge tier-${tier.id} tier-badge-${size}`}>
      <Icon size={size === "lg" ? 18 : 13} aria-hidden="true" />
      {tier.name}
    </span>
  );
}
