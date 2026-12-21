import { useState, type ReactNode } from 'react';
import { Phone, MapPin, Instagram, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CustomerTheme, FlowLang } from './theme';

interface HeroHeaderProps {
  businessName: string;
  tagline?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  address?: string | null;
  city?: string | null;
  googlePlaceId?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  instagramUrl?: string | null;
  theme: CustomerTheme;
  language: FlowLang;
  onLanguageChange: (lang: FlowLang) => void;
  /** Dashboard preview: links and buttons look real but go nowhere. */
  previewMode?: boolean;
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91A9.85 9.85 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.23 8.23 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.24-8.24 8.24Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.51.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.13-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.42h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28Z" />
    </svg>
  );
}

function buildMapsUrl(name: string, address?: string | null, city?: string | null, placeId?: string | null) {
  const query = [name, address || city].filter(Boolean).join(', ');
  const base = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  return placeId ? `${base}&query_place_id=${encodeURIComponent(placeId)}` : base;
}

const LANGS: Array<{ code: FlowLang; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिं' },
  { code: 'gu', label: 'ગુ' }
];

export function HeroHeader(props: HeroHeaderProps) {
  const { t } = useTranslation();
  const [logoFailed, setLogoFailed] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  const {
    businessName, tagline, logoUrl, coverImageUrl, address, city, googlePlaceId,
    phone, whatsapp, instagramUrl, theme, language, onLanguageChange, previewMode
  } = props;
  const inert = previewMode ? { onClick: (e: { preventDefault: () => void }) => e.preventDefault() } : {};

  const mapsUrl = buildMapsUrl(businessName, address, city, googlePlaceId);
  const whatsappDigits = (whatsapp || '').replace(/[^\d]/g, '');
  const instagramHref = instagramUrl
    ? instagramUrl.startsWith('http')
      ? instagramUrl
      : `https://instagram.com/${instagramUrl.replace(/^@/, '')}`
    : '';
  const addressLine = [address, address && city && !address.includes(city) ? city : null].filter(Boolean).join(', ') || city || '';

  const actions = [
    phone ? { key: 'call', href: `tel:${phone.replace(/[^\d+]/g, '')}`, label: t('flow.call'), icon: <Phone className="h-4 w-4 @2xl:h-5 @2xl:w-5" />, color: theme.primary } : null,
    whatsappDigits ? { key: 'wa', href: `https://wa.me/${whatsappDigits}`, label: t('flow.whatsapp'), icon: <WhatsAppIcon className="h-4 w-4 @2xl:h-5 @2xl:w-5" />, color: '#16A34A' } : null,
    { key: 'maps', href: mapsUrl, label: t('flow.directions'), icon: <MapPin className="h-4 w-4 @2xl:h-5 @2xl:w-5" />, color: theme.primary },
    instagramHref ? { key: 'ig', href: instagramHref, label: t('flow.instagram'), icon: <Instagram className="h-4 w-4 @2xl:h-5 @2xl:w-5" />, color: '#DB2777' } : null
  ].filter(Boolean) as Array<{ key: string; href: string; label: string; icon: ReactNode; color: string }>;

  const showCover = Boolean(coverImageUrl) && !coverFailed;

  return (
    <header className="relative w-full shrink-0 overflow-hidden pb-[clamp(1.75rem,calc(var(--vh,1dvh)*10_-_2.25rem),4rem)] @2xl:pb-16 @5xl:flex @5xl:w-[42%] @5xl:pb-0">
      {/* Background: owner's cover photo under a brand-tinted veil, or a brand gradient */}
      <div className="absolute inset-0">
        {showCover ? (
          <>
            <img
              src={coverImageUrl!}
              alt=""
              className="h-full w-full object-cover"
              onError={() => setCoverFailed(true)}
            />
            <div className="absolute inset-0" style={{ background: theme.coverOverlay }} />
          </>
        ) : (
          <div className="h-full w-full" style={{ background: theme.heroBackground }} />
        )}
      </div>

      {/* Wide screens: this becomes a full-height brand panel beside the form */}
      <div className="relative z-10 mx-auto w-full max-w-xl @5xl:flex @5xl:flex-col @5xl:justify-center @5xl:px-8">
      {/* Language switcher */}
      <div className="absolute right-2 top-2 @2xl:right-0 @2xl:top-5 z-20 flex items-center rounded-full bg-white/15 backdrop-blur-md border border-white/25 p-0.5 text-[11px] @2xl:text-[13px] font-semibold">
        {LANGS.map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => onLanguageChange(l.code)}
            aria-pressed={language === l.code}
            className={`relative before:absolute before:-inset-y-2 before:inset-x-0 px-2 py-0.5 @2xl:px-3 @2xl:py-1 rounded-full transition-colors cursor-pointer ${
              language === l.code ? 'bg-white text-slate-900 shadow-sm' : 'text-white/90 hover:text-white'
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>

      {/* Identity (compact: the whole flow must fit one phone screen) */}
      <div className="flex flex-col items-center text-center px-4 pt-[clamp(1rem,calc(var(--vh,1dvh)*10_-_3rem),3rem)] @2xl:pt-12">
        {/* Logo tile: object-contain so any logo shape (square, wide, round) shows uncropped */}
        {logoUrl && !logoFailed ? (
          <div className="h-14 min-w-14 max-w-[10rem] @2xl:h-20 @2xl:min-w-20 @2xl:max-w-[15rem] rounded-2xl bg-white p-1.5 @2xl:p-2 shadow-xl ring-4 ring-white/15 flex items-center justify-center">
            <img
              src={logoUrl}
              alt={businessName}
              className="h-full w-auto max-w-full object-contain"
              onError={() => setLogoFailed(true)}
            />
          </div>
        ) : (
          <div
            className="h-14 w-14 @2xl:h-20 @2xl:w-20 rounded-2xl bg-white shadow-xl ring-4 ring-white/15 flex items-center justify-center text-2xl @2xl:text-3xl font-extrabold"
            style={{ color: theme.primary }}
          >
            {(businessName || 'B').charAt(0).toUpperCase()}
          </div>
        )}

        <h1 className="mt-1.5 @2xl:mt-4 text-lg @2xl:text-[32px] font-extrabold tracking-tight text-white drop-shadow-md leading-tight max-w-[22rem] @2xl:max-w-[34rem] line-clamp-1">
          {businessName}
        </h1>
        <p className="text-[12px] @2xl:text-[17px] @2xl:mt-1 font-medium text-white/90 drop-shadow max-w-[22rem] @2xl:max-w-[34rem] line-clamp-1">
          {tagline || t('flow.defaultTagline')}
        </p>

        <div className="mt-2 @2xl:mt-5 flex max-w-full items-center justify-center gap-1.5 @2xl:gap-2">
          {addressLine && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              {...inert}
              className="inline-flex min-w-0 @2xl:max-w-md items-center gap-1 @2xl:gap-1.5 rounded-full border border-white/25 bg-white/10 backdrop-blur-md px-2.5 @2xl:px-4 h-8 @2xl:h-10 text-[11.5px] @2xl:text-[14px] font-semibold text-white hover:bg-white/20 transition-colors"
            >
              <MapPin className="h-3.5 w-3.5 @2xl:h-4 @2xl:w-4 shrink-0 text-white/80" />
              <span className="truncate">{addressLine}</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-80" />
            </a>
          )}
          {actions
            .filter((a) => !(addressLine && a.key === 'maps'))
            .map((a) => (
              <a
                key={a.key}
                href={a.href}
                target={a.key === 'call' ? undefined : '_blank'}
                rel="noopener noreferrer"
                aria-label={a.label}
                title={a.label}
                {...inert}
                className="h-8 w-8 @2xl:h-10 @2xl:w-10 shrink-0 rounded-full bg-white flex items-center justify-center shadow-md hover:scale-105 active:scale-95 transition-transform"
                style={{ color: a.color }}
              >
                {a.icon}
              </a>
            ))}
        </div>
      </div>
      </div>
    </header>
  );
}
