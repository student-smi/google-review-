import { useState } from 'react';
import { Search } from 'lucide-react';
import { Input, Label } from '@/components/ui/input';
import { GooglePlacesAutocomplete } from '@/components/google/GooglePlacesAutocomplete';
import { compressImageFile } from '@/lib/utils';
import type { CustomerPagePreviewData } from '@/pages/customer/components/CustomerPagePreview';
import type { BusinessItem } from '@/context/HierarchyContext';

/**
 * Business profile form shared by the Business Manager modal and the
 * Customer Review Page settings page, so both edit exactly the same fields
 * and send exactly the same payload.
 */

export const CATEGORY_OPTIONS = [
  { value: 'restaurants', label: 'Restaurants & Cafes' },
  { value: 'retail', label: 'Retail & Sweets' },
  { value: 'clinics', label: 'Clinics & Healthcare' },
  { value: 'salons', label: 'Salons & Spas' },
  { value: 'services', label: 'Professional Services' },
  { value: 'automotive', label: 'Auto & Repair' },
  { value: 'other', label: 'Other Business' }
];

/** The secondary (accent) colour is not editable yet; every save writes this value. */
export const DEFAULT_ACCENT = '#F59E0B';

export interface BusinessFormValues {
  name: string;
  category: string;
  address: string;
  city: string;
  phone: string;
  contactEmail: string;
  assignedManager: string;
  contactResolutionLine: string;
  status: 'active' | 'inactive' | 'connection_error';
  googleReviewUrl: string;
  googlePlaceId: string | null;
  brandColor: string;
  logoUrl: string;
  coverImageUrl: string;
  tagline: string;
  whatsapp: string;
  instagramUrl: string;
}

export function emptyBusinessForm(): BusinessFormValues {
  return {
    name: '',
    category: 'restaurants',
    address: '',
    city: '',
    phone: '',
    contactEmail: '',
    assignedManager: '',
    contactResolutionLine: '',
    status: 'active',
    googleReviewUrl: '',
    googlePlaceId: null,
    brandColor: '#2563EB',
    logoUrl: '',
    coverImageUrl: '',
    tagline: '',
    whatsapp: '',
    instagramUrl: ''
  };
}

export function businessToForm(biz: BusinessItem): BusinessFormValues {
  return {
    name: biz.name || '',
    category: biz.category || 'restaurants',
    address: biz.address || '',
    city: biz.city || '',
    phone: biz.phone || '',
    contactEmail: biz.contactEmail || '',
    assignedManager: biz.assignedManager || '',
    contactResolutionLine: (biz as { contactResolutionLine?: string }).contactResolutionLine || '',
    status: biz.status || 'active',
    googleReviewUrl: biz.googleReviewUrl || '',
    googlePlaceId: biz.googlePlaceId || null,
    brandColor: biz.brandColor || '#2563EB',
    logoUrl: biz.logoUrl || '',
    coverImageUrl: biz.coverImageUrl || '',
    tagline: biz.tagline || '',
    whatsapp: biz.whatsapp || '',
    instagramUrl: biz.instagramUrl || ''
  };
}

export function isValidGoogleReviewUrl(url: string): boolean {
  const u = url.trim();
  return (
    u.length > 8 &&
    (u.includes('google.com') || u.includes('g.page') || u.includes('maps.app.goo.gl') || u.includes('search.google.com'))
  );
}

/** Returns an error message, or null when the form can be saved. */
export function validateBusinessForm(v: BusinessFormValues): string | null {
  if (!v.name.trim()) return 'Please enter a business name.';
  if (!isValidGoogleReviewUrl(v.googleReviewUrl)) return 'Please enter a valid Google Review or Google Maps link.';
  return null;
}

export function formToPayload(v: BusinessFormValues) {
  return {
    name: v.name.trim(),
    category: v.category,
    address: v.address.trim(),
    city: v.city || v.address.split(',')[0]?.trim() || v.address.trim(),
    phone: v.phone.trim() || undefined,
    contactEmail: v.contactEmail.trim() || undefined,
    assignedManager: v.assignedManager.trim() || undefined,
    contactResolutionLine: v.contactResolutionLine.trim() || undefined,
    status: v.status,
    googlePlaceId: v.googlePlaceId || undefined,
    googleReviewUrl: v.googleReviewUrl.trim(),
    brandColor: v.brandColor,
    brandColorSecondary: DEFAULT_ACCENT,
    logoUrl: v.logoUrl.trim() || undefined,
    // null (not undefined) so clearing a field in edit mode actually removes it
    coverImageUrl: v.coverImageUrl.trim() || null,
    tagline: v.tagline.trim() || null,
    whatsapp: v.whatsapp.replace(/[^\d+]/g, '') || null,
    instagramUrl: v.instagramUrl.trim() || null
  };
}

export function formToPreviewData(v: BusinessFormValues): CustomerPagePreviewData {
  return {
    businessName: v.name.trim() || 'Your Business',
    tagline: v.tagline.trim() || null,
    logoUrl: v.logoUrl.trim() || null,
    coverImageUrl: v.coverImageUrl.trim() || null,
    address: v.address.trim() || null,
    city: v.city || null,
    phone: v.phone.trim() || null,
    whatsapp: v.whatsapp.trim() || null,
    instagramUrl: v.instagramUrl.trim() || null,
    brandColor: v.brandColor,
    brandColorSecondary: DEFAULT_ACCENT
  };
}

/** Chip list stored on a business as JSON; [] when missing or malformed. */
export function parseChips(chipsJson?: string | null): string[] {
  if (!chipsJson) return [];
  try {
    const parsed = JSON.parse(chipsJson);
    return Array.isArray(parsed) ? parsed.filter((c: unknown): c is string => typeof c === 'string') : [];
  } catch {
    return [];
  }
}

interface BusinessProfileFieldsProps {
  values: BusinessFormValues;
  onChange: (patch: Partial<BusinessFormValues>) => void;
  /** Creating a new business: shows the Google Maps auto-fill search. */
  isNew?: boolean;
  onError?: (message: string) => void;
  /**
   * 'full' shows every field. 'customerPage' leads with what customers see
   * and tucks the internal-only fields (email, manager, status) at the end.
   */
  layout?: 'full' | 'customerPage';
}

const selectClass =
  'w-full h-9 rounded-md border border-slate-200 bg-white px-3 py-1 text-xs text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500';

export function BusinessProfileFields({ values: v, onChange, isNew, onError, layout = 'full' }: BusinessProfileFieldsProps) {
  const [isCompressingCover, setIsCompressingCover] = useState(false);

  const placesSearch = isNew && (
    <div className="space-y-1.5 bg-blue-50/50 p-3 rounded-2xl border border-blue-100">
      <Label className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
        <Search className="w-3.5 h-3.5 text-blue-600" />
        <span>Search on Google Maps (Auto-fill details):</span>
      </Label>
      <GooglePlacesAutocomplete
        onSelect={(place) => {
          onChange({
            name: place.name,
            address: place.address,
            ...(place.placeId ? { googlePlaceId: place.placeId } : {}),
            ...(place.googleReviewUrl ? { googleReviewUrl: place.googleReviewUrl } : {})
          });
        }}
      />
    </div>
  );

  const nameAndCategory = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="space-y-1">
        <Label className="text-xs font-bold text-slate-700">Business Name *</Label>
        <Input
          value={v.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder="e.g. Royal Sweets & Bakery"
          required
          className="text-xs h-9"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs font-bold text-slate-700">Industry Category</Label>
        <select value={v.category} onChange={(e) => onChange({ category: e.target.value })} className={selectClass}>
          {CATEGORY_OPTIONS.map((cat) => (
            <option key={cat.value} value={cat.value}>
              {cat.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const reviewLink = (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-bold text-slate-700">Official Google Review Link *</Label>
        <span className="text-[10px] text-slate-400">Maps or g.page link</span>
      </div>
      <Input
        value={v.googleReviewUrl}
        onChange={(e) => onChange({ googleReviewUrl: e.target.value })}
        placeholder="https://g.page/r/.../review or search.google.com/local/writereview..."
        required
        className="text-xs h-9 font-mono"
      />
    </div>
  );

  const addressAndCity = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="space-y-1">
        <Label className="text-xs font-bold text-slate-700">Address</Label>
        <Input
          value={v.address}
          onChange={(e) => onChange({ address: e.target.value })}
          placeholder="Street, Area, Landmark"
          className="text-xs h-9"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs font-bold text-slate-700">City</Label>
        <Input
          value={v.city}
          onChange={(e) => onChange({ city: e.target.value })}
          placeholder="e.g. Ahmedabad, Surat"
          className="text-xs h-9"
        />
      </div>
    </div>
  );

  const phoneInput = (
    <div className="space-y-1">
      <Label className="text-xs font-bold text-slate-700">Contact Phone</Label>
      <Input
        value={v.phone}
        onChange={(e) => onChange({ phone: e.target.value })}
        placeholder="+91 98765 43210"
        className="text-xs h-9"
      />
    </div>
  );

  const emailInput = (
    <div className="space-y-1">
      <Label className="text-xs font-bold text-slate-700">Contact Email</Label>
      <Input
        value={v.contactEmail}
        onChange={(e) => onChange({ contactEmail: e.target.value })}
        placeholder="info@business.com"
        className="text-xs h-9"
      />
    </div>
  );

  const managerAndStatus = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="space-y-1">
        <Label className="text-xs font-bold text-slate-700">Assigned Manager / Executive</Label>
        <Input
          value={v.assignedManager}
          onChange={(e) => onChange({ assignedManager: e.target.value })}
          placeholder="e.g. Rajesh Shah / Store Head"
          className="text-xs h-9"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs font-bold text-slate-700">Connection Status</Label>
        <select
          value={v.status}
          onChange={(e) => onChange({ status: e.target.value as BusinessFormValues['status'] })}
          className={selectClass}
        >
          <option value="active">🟢 Active (Verified & Connected)</option>
          <option value="inactive">🟡 Inactive (Paused)</option>
          <option value="connection_error">🔴 Connection Error (Attention Needed)</option>
        </select>
      </div>
    </div>
  );

  const logo = (
    <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-bold text-slate-800">Company / Business Logo</Label>
        <span className="text-[10px] text-slate-500 font-medium">Shows on Customer Review page & Standees</span>
      </div>
      <div className="flex items-center gap-3">
        {v.logoUrl ? (
          <div className="h-12 w-12 rounded-xl border border-slate-300 bg-white p-1 flex items-center justify-center shrink-0 shadow-xs relative group">
            <img src={v.logoUrl} alt="Logo Preview" className="h-full w-full object-contain rounded-lg" />
            <button
              type="button"
              onClick={() => onChange({ logoUrl: '' })}
              className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-rose-500 text-white rounded-full flex items-center justify-center text-[10px] shadow-sm hover:bg-rose-600 cursor-pointer"
              title="Remove Logo"
            >
              ✕
            </button>
          </div>
        ) : (
          <div className="h-12 w-12 rounded-xl border border-dashed border-slate-300 bg-white flex items-center justify-center text-slate-400 text-[10px] shrink-0 font-medium">
            No Logo
          </div>
        )}
        <div className="flex-1 space-y-1.5">
          <Input
            value={v.logoUrl}
            onChange={(e) => onChange({ logoUrl: e.target.value })}
            placeholder="Image URL or upload from device"
            className="text-xs h-8 font-mono bg-white"
          />
          <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold cursor-pointer border border-indigo-200 transition-colors">
            <span>📁 Choose Logo File (PNG/JPG)</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const reader = new FileReader();
                reader.onload = (ev) => {
                  if (ev.target?.result) onChange({ logoUrl: ev.target.result as string });
                };
                reader.readAsDataURL(file);
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );

  const customerPageBlock = (
    <div className="space-y-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-bold text-slate-800">Customer Review Page</Label>
        <span className="text-[10px] text-slate-500 font-medium">Shown when customers scan your QR</span>
      </div>

      <div className="space-y-1.5">
        <Label className="text-[11px] font-semibold text-slate-700">Cover Photo (shop / interior)</Label>
        {v.coverImageUrl ? (
          <div className="relative h-24 w-full rounded-lg overflow-hidden border border-slate-300 bg-white">
            <img src={v.coverImageUrl} alt="Cover Preview" className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => onChange({ coverImageUrl: '' })}
              className="absolute top-1.5 right-1.5 w-6 h-6 bg-rose-500 text-white rounded-full flex items-center justify-center text-[11px] shadow-sm hover:bg-rose-600 cursor-pointer"
              title="Remove Cover Photo"
            >
              ✕
            </button>
          </div>
        ) : (
          <div className="h-16 w-full rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-slate-400 text-[11px] font-medium">
            No cover photo — brand color gradient will be used
          </div>
        )}
        <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold cursor-pointer border border-indigo-200 transition-colors">
          <span>{isCompressingCover ? 'Optimizing…' : '📁 Choose Cover Photo (JPG/PNG)'}</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setIsCompressingCover(true);
              try {
                onChange({ coverImageUrl: await compressImageFile(file, 1280, 800, 0.72) });
              } catch {
                onError?.('Could not read that image. Please try a different JPG or PNG.');
              } finally {
                setIsCompressingCover(false);
              }
            }}
          />
        </label>
      </div>

      <div className="space-y-1">
        <Label className="text-[11px] font-semibold text-slate-700">Tagline</Label>
        <Input
          value={v.tagline}
          onChange={(e) => onChange({ tagline: e.target.value.slice(0, 80) })}
          placeholder="e.g. Your feedback helps us serve you better!"
          className="text-xs h-8 bg-white"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold text-slate-700">WhatsApp Number</Label>
          <Input
            value={v.whatsapp}
            onChange={(e) => onChange({ whatsapp: e.target.value })}
            placeholder="e.g. 919876543210"
            inputMode="tel"
            className="text-xs h-8 bg-white"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold text-slate-700">Instagram Link</Label>
          <Input
            value={v.instagramUrl}
            onChange={(e) => onChange({ instagramUrl: e.target.value })}
            placeholder="https://instagram.com/yourshop"
            className="text-xs h-8 bg-white"
          />
        </div>
      </div>
      <p className="text-[10px] text-slate-500">
        Call & Maps buttons use the phone number and address. Empty fields are hidden on the customer page.
      </p>
    </div>
  );

  const brandColor = (
    <div className="space-y-1">
      <Label className="text-xs font-bold text-slate-700">Brand Color Accent</Label>
      <div className="flex items-center gap-3">
        <input
          type="color"
          value={v.brandColor}
          onChange={(e) => onChange({ brandColor: e.target.value })}
          className="h-9 w-12 rounded cursor-pointer border border-slate-200"
        />
        <span className="text-xs font-mono text-slate-600">{v.brandColor}</span>
      </div>
    </div>
  );

  if (layout === 'customerPage') {
    return (
      <div className="space-y-4">
        {nameAndCategory}
        {logo}
        {customerPageBlock}
        {brandColor}
        {addressAndCity}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {phoneInput}
          {emailInput}
        </div>
        {reviewLink}
        <details className="rounded-xl border border-slate-200 bg-white p-3 [&_summary]:cursor-pointer">
          <summary className="text-xs font-bold text-slate-700">Internal details (not shown to customers)</summary>
          <div className="mt-3">{managerAndStatus}</div>
        </details>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {placesSearch}
      {nameAndCategory}
      {reviewLink}
      {addressAndCity}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {phoneInput}
        {emailInput}
      </div>
      {managerAndStatus}
      {logo}
      {customerPageBlock}
      {brandColor}
    </div>
  );
}
