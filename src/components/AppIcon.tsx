import { useState } from 'react';
import {
  Camera,
  CloudSun,
  Compass,
  FileText,
  Gamepad2,
  Music,
  Shield,
  Users,
} from 'lucide-react';
import type { AppCategory, IconTheme } from '../types/app';

interface AppIconProps {
  name: string;
  iconUrl?: string;
  iconTheme: IconTheme;
  category: AppCategory;
  size?: 'sm' | 'md' | 'lg';
}

const THEME_STYLES: Record<IconTheme, string> = {
  emerald: 'from-emerald-700 to-teal-900 text-emerald-100',
  cobalt: 'from-blue-600 to-indigo-800 text-blue-50',
  amber: 'from-amber-600 to-orange-800 text-amber-50',
  slate: 'from-slate-700 to-slate-900 text-slate-100',
  indigo: 'from-indigo-600 to-slate-900 text-indigo-100',
  rose: 'from-rose-600 to-red-900 text-rose-50',
};

const SIZE_CLASSES = {
  sm: 'w-11 h-11 rounded-xl',
  md: 'w-16 h-16 rounded-2xl',
  lg: 'w-20 h-20 rounded-2xl',
};

function CategoryVector({ category, className }: { category: AppCategory; className: string }) {
  switch (category) {
    case 'Jeux':
      return <Gamepad2 className={className} />;
    case 'Productivité':
      return <FileText className={className} />;
    case 'Musique & Audio':
      return <Music className={className} />;
    case 'Sécurité':
      return <Shield className={className} />;
    case 'Utilitaires':
      return <CloudSun className={className} />;
    case 'Réseaux Sociaux':
      return <Users className={className} />;
    case 'Photographie':
      return <Camera className={className} />;
    default:
      return <Compass className={className} />;
  }
}

export function AppIcon({
  name,
  iconUrl,
  iconTheme,
  category,
  size = 'md',
}: AppIconProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeClass = SIZE_CLASSES[size];
  const iconDim = size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-9 h-9' : 'w-7 h-7';

  if (iconUrl && !imgFailed) {
    return (
      <div
        className={`${sizeClass} shrink-0 overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800`}
      >
        <img
          src={iconUrl}
          alt={`Icône de ${name}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} shrink-0 bg-gradient-to-br ${THEME_STYLES[iconTheme] ?? THEME_STYLES.cobalt} border border-black/10 dark:border-white/10 flex items-center justify-center relative overflow-hidden`}
      aria-hidden="true"
    >
      <div className="absolute inset-0 opacity-15 bg-[radial-gradient(circle_at_top_left,white,transparent_60%)]" />
      <CategoryVector category={category} className={`${iconDim} relative z-10`} />
    </div>
  );
}
