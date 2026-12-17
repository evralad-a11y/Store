import { Star } from 'lucide-react';

interface StarRatingProps {
  value: number;
  interactive?: boolean;
  onChange?: (score: number) => void;
  size?: 'sm' | 'md';
}

export function StarRating({
  value,
  interactive = false,
  onChange,
  size = 'sm',
}: StarRatingProps) {
  const iconClass = size === 'md' ? 'w-5 h-5' : 'w-4 h-4';

  if (!interactive) {
    return (
      <div className="inline-flex items-center gap-0.5" aria-label={`Note de ${value.toFixed(1)} sur 5`}>
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= Math.round(value);
          return (
            <Star
              key={star}
              className={`${iconClass} ${
                filled
                  ? 'fill-amber-400 text-amber-400'
                  : 'text-slate-300 dark:text-slate-700'
              }`}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1" role="group" aria-label="Sélectionner une note de 1 à 5 étoiles">
      {[1, 2, 3, 4, 5].map((star) => {
        const active = star <= value;
        return (
          <button
            key={star}
            type="button"
            onClick={() => onChange?.(star)}
            aria-label={`Donner ${star} étoile${star > 1 ? 's' : ''}`}
            aria-pressed={active}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <Star
              className={`${iconClass} transition-colors ${
                active
                  ? 'fill-amber-400 text-amber-400'
                  : 'text-slate-300 dark:text-slate-600 hover:text-amber-300'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}
