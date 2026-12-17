export const SITE_LOGO_URL = '/src/assets/images/appstore_pro_logo_1797496041968.jpg';

interface SiteLogoProps {
  size?: 'xs' | 'sm' | 'md';
}

const SIZE_CLASSES: Record<NonNullable<SiteLogoProps['size']>, string> = {
  xs: 'w-6 h-6 rounded-md',
  sm: 'w-7 h-7 sm:w-8 sm:h-8 rounded-lg',
  md: 'w-9 h-9 rounded-xl',
};

export function SiteLogo({ size = 'sm' }: SiteLogoProps) {
  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 bg-[#01875F] shadow-xs ${SIZE_CLASSES[size]}`}
    >
      <img
        src={SITE_LOGO_URL}
        alt="Logo AppStore Pro"
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover scale-[1.82]"
      />
    </span>
  );
}
