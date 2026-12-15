import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Info, QrCode, RotateCcw, Save, ShieldAlert, Smartphone, Store, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { useHierarchy } from '@/context/HierarchyContext';
import { CustomerPagePreview } from '@/pages/customer/components/CustomerPagePreview';
import type { BusinessItem } from './DashboardLayout';
import {
  BusinessProfileFields,
  businessToForm,
  emptyBusinessForm,
  formToPayload,
  formToPreviewData,
  parseChips,
  validateBusinessForm,
  type BusinessFormValues
} from './components/BusinessProfileForm';

/**
 * Dedicated editor for what customers see after scanning the QR:
 * the active business's profile on the left, a live phone preview on the right.
 */
export function CustomerPageSettingsPage() {
  const { activeBusiness, activeBranch, refreshBusinesses } = useOutletContext<{
    activeBusiness: BusinessItem | null;
    activeBranch: { id: string; name?: string } | null;
    refreshBusinesses: () => Promise<void>;
  }>();
  const { roles } = useHierarchy();
  const navigate = useNavigate();

  const [form, setForm] = useState<BusinessFormValues>(() =>
    activeBusiness ? businessToForm(activeBusiness) : emptyBusinessForm()
  );
  const [baseline, setBaseline] = useState<BusinessFormValues>(form);
  const [view, setView] = useState<'form' | 'preview'>('form');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  // Load the selected business; switching business in the header reloads the form.
  // Keyed on id only, so a background refresh never wipes unsaved edits.
  useEffect(() => {
    if (!activeBusiness) return;
    const next = businessToForm(activeBusiness);
    setForm(next);
    setBaseline(next);
    setError(null);
    setSavedAt(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBusiness?.id]);

  const isDirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(baseline), [form, baseline]);

  // Warn before closing / reloading the tab with unsaved changes.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    if (!savedAt) return;
    const t = setTimeout(() => setSavedAt(null), 3000);
    return () => clearTimeout(t);
  }, [savedAt]);

  const chips = useMemo(() => parseChips(activeBusiness?.chipsJson), [activeBusiness?.chipsJson]);

  const updateForm = (patch: Partial<BusinessFormValues>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setSavedAt(null);
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeBusiness) return;
    setError(null);
    const invalid = validateBusinessForm(form);
    if (invalid) {
      setError(invalid);
      setView('form');
      return;
    }
    setIsSaving(true);
    try {
      await apiFetch(`/api/businesses/${activeBusiness.id}`, {
        method: 'PATCH',
        body: JSON.stringify(formToPayload(form))
      });
      setBaseline(form);
      setSavedAt(Date.now());
      await refreshBusinesses();
    } catch (err: any) {
      setError(err?.message || 'Failed to save changes');
    } finally {
      setIsSaving(false);
    }
  };

  if (roles.isExecutive) {
    return (
      <div className="max-w-md mx-auto my-16 p-8 bg-white border border-slate-200 rounded-3xl shadow-xl text-center space-y-4 font-sans">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-black text-slate-900">Restricted Access</h2>
        <p className="text-xs text-slate-500">The customer review page is managed by the business owner.</p>
        <Button onClick={() => navigate('/dashboard')} className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl cursor-pointer">
          Return to Dashboard
        </Button>
      </div>
    );
  }

  if (!activeBusiness) {
    return (
      <div className="max-w-md mx-auto my-16 p-8 bg-white border border-slate-200 rounded-3xl shadow-xl text-center space-y-4 font-sans">
        <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
          <Store className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-black text-slate-900">No business selected</h2>
        <p className="text-xs text-slate-500">Add your business first, then design the page your customers see.</p>
        <Button onClick={() => navigate('/onboarding')} className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl cursor-pointer">
          Set up business
        </Button>
      </div>
    );
  }

  const saveButtons = (
    <div className="flex items-center gap-2">
      {isDirty && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setForm(baseline);
            setError(null);
          }}
          disabled={isSaving}
          className="gap-1.5 text-xs font-bold cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Discard</span>
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        onClick={() => handleSave()}
        disabled={isSaving || !isDirty}
        className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
      >
        {savedAt && !isDirty ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
        <span>{isSaving ? 'Saving…' : savedAt && !isDirty ? 'Saved' : 'Save changes'}</span>
      </Button>
    </div>
  );

  return (
    <div className="space-y-5 font-sans pb-24 lg:pb-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2">
            <Smartphone className="h-6 w-6 text-purple-600" />
            <span>Customer Review Page</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Design what customers see after scanning your QR — changes show in the preview instantly.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isDirty && <span className="hidden sm:inline text-xs font-semibold text-amber-600">Unsaved changes</span>}
          {saveButtons}
        </div>
      </div>

      {activeBranch && (
        <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <span>
            These settings apply to <strong>{activeBusiness.name}</strong> and all its branches. A branch's own address and
            phone (set under Branches) replace the ones here on that branch's QR page.
          </span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Mobile: switch between form and preview */}
      <div className="lg:hidden grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        {(['form', 'preview'] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`rounded-lg py-1.5 text-xs font-bold transition-colors ${
              view === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            {v === 'form' ? 'Edit details' : 'Preview'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSave}
          className={`lg:col-span-7 rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm ${
            view === 'preview' ? 'hidden lg:block' : ''
          }`}
        >
          <BusinessProfileFields values={form} onChange={updateForm} onError={setError} layout="customerPage" />
          <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">{saveButtons}</div>
        </form>

        <aside className={`lg:col-span-5 lg:sticky lg:top-24 lg:self-start space-y-3 ${view === 'form' ? 'hidden lg:block' : ''}`}>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
              <Smartphone className="h-4 w-4 text-purple-600" />
              <span>Live Customer Page Preview</span>
            </span>
            {isDirty && <span className="text-[10px] font-bold uppercase tracking-wide text-amber-600">Not saved yet</span>}
          </div>
          <CustomerPagePreview chips={chips} data={formToPreviewData(form)} />
          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/dashboard/keywords"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Tag className="h-3.5 w-3.5 text-purple-600" />
              <span>Edit "What stood out?" chips</span>
            </Link>
            <Link
              to="/dashboard/qr"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <QrCode className="h-3.5 w-3.5 text-blue-600" />
              <span>QR & Standees</span>
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
