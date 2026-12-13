// src/components/DishVisual.tsx
import { useState } from 'react';
import { Clock, Flame, Sparkles, UtensilsCrossed, Wine } from 'lucide-react';
import type { Dish } from '../shared/types';

interface DishVisualProps {
  dish: Dish;
  className?: string;
  aspectClass?: string;
}

const COURSE_CARD_STYLES: Record<Dish['category'], { bgClass: string; courseLabel: string }> = {
  entrees: {
    bgClass:
      'bg-[radial-gradient(circle_at_22%_18%,rgba(56,189,248,0.14),transparent_58%),linear-gradient(150deg,#122038_0%,#0B1120_100%)]',
    courseLabel: 'Entrée',
  },
  plats: {
    bgClass:
      'bg-[radial-gradient(circle_at_22%_18%,rgba(212,175,55,0.16),transparent_58%),linear-gradient(150deg,#162138_0%,#0B1120_100%)]',
    courseLabel: 'Plat Principal',
  },
  desserts: {
    bgClass:
      'bg-[radial-gradient(circle_at_80%_20%,rgba(244,180,120,0.16),transparent_58%),linear-gradient(150deg,#181D33_0%,#0B1120_100%)]',
    courseLabel: 'Pâtisserie',
  },
  drinks: {
    bgClass:
      'bg-[radial-gradient(circle_at_80%_20%,rgba(212,175,55,0.16),transparent_55%),linear-gradient(145deg,#10192D_0%,#0B1120_100%)]',
    courseLabel: 'Cellar & Bar',
  },
};

export function DishVisual({
  dish,
  className = '',
  aspectClass = 'aspect-[4/3]',
}: DishVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (dish.imageUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#0F172A] ${aspectClass} ${className}`}>
        <img
          src={dish.imageUrl}
          alt={dish.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1120]/70 via-transparent to-transparent" />
      </div>
    );
  }

  const isDrink = dish.category === 'drinks';
  const isDessert = dish.category === 'desserts';
  const styleMeta = COURSE_CARD_STYLES[dish.category];

  return (
    <div
      className={`relative overflow-hidden flex flex-col justify-between p-5 border-b border-white/[0.06] ${styleMeta.bgClass} ${aspectClass} ${className}`}
    >
      <div className="flex items-center justify-between text-[#D4AF37]/85">
        <span className="text-xs font-medium tracking-wide text-[#D4AF37]">
          {dish.accentNote ?? styleMeta.courseLabel}
        </span>
        {isDrink ? (
          <Wine className="h-5 w-5 opacity-80" aria-hidden="true" />
        ) : isDessert ? (
          <Sparkles className="h-5 w-5 opacity-80" aria-hidden="true" />
        ) : dish.spice_level > 0 ? (
          <Flame className="h-5 w-5 text-amber-400/90" aria-hidden="true" />
        ) : (
          <UtensilsCrossed className="h-5 w-5 opacity-75" aria-hidden="true" />
        )}
      </div>

      <div className="space-y-2">
        <div className="h-px w-10 bg-[#D4AF37]/45" aria-hidden="true" />
        <p className="font-display text-2xl font-semibold leading-tight text-[#F8FAFC]">
          {dish.name}
        </p>
        <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
          <span className="line-clamp-1">{dish.ingredients.slice(0, 3).join(' · ')}</span>
          <span className="inline-flex shrink-0 items-center gap-1 font-mono-tabular text-[#CBD5E1]">
            <Clock className="h-3 w-3 text-[#D4AF37]/80" aria-hidden="true" />
            {dish.prep_time}
          </span>
        </div>
      </div>
    </div>
  );
}
