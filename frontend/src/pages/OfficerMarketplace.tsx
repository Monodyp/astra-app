import React, { useId, useState } from 'react';
import { ChevronDown, ImagePlus, Trash2, Upload } from 'lucide-react';
import { PageHeading } from '../components/portal/PageHeading.js';
import { Panel } from '../components/portal/Panel.js';
import { Modal } from '../components/portal/Modal.js';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/portal/StatusViews.js';
import {
  primaryButton,
  secondaryButton,
} from '../components/portal/buttons.js';
import {
  PERK_CATEGORY_LABELS,
  portalData,
  type ManagedPerk,
  type PerkCategory,
  type PerkUpsertInput,
} from '../data/index.js';
import { MerchantBadge } from '../features/rewards/MerchantBadge.js';
import { errorMessage } from '../lib/format.js';
import { isSafePerkImageUrl, readPerkImageFile } from '../lib/perkImage.js';
import { useResource } from '../lib/useResource.js';

const loadManagedPerks = () => portalData.listManagedPerks();
const CATEGORY_ORDER = Object.keys(PERK_CATEGORY_LABELS) as PerkCategory[];

const fieldClass =
  'w-full border border-astra-white/15 bg-black/50 px-4 text-base text-astra-white md:text-sm placeholder:text-astra-gray/70 focus:border-astra-primary-light focus:outline-none disabled:opacity-60';

const dangerOutlineButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-red-400/50 px-5 py-2 text-sm font-bold text-red-200 transition-colors hover:bg-red-950/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300 disabled:opacity-50';

type StatusFilter = 'all' | 'active' | 'inactive';

interface PerkFormState {
  name: string;
  partner: string;
  cost: string;
  category: PerkCategory;
  unlimitedStock: boolean;
  stock: string;
  claimLimit: string;
  validityDays: string;
  eyebrow: string;
  headline: string;
  subline: string;
  bannerLabel: string;
  description: string;
  instructions: string;
  imageUrl: string;
  availableFrom: string;
  availableUntil: string;
  isActive: boolean;
  featured: boolean;
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function initialFormState(perk?: ManagedPerk | null): PerkFormState {
  if (!perk) {
    return {
      name: '',
      partner: '',
      cost: '100',
      category: 'discount',
      unlimitedStock: true,
      stock: '25',
      claimLimit: '1',
      validityDays: '30',
      eyebrow: '',
      headline: '',
      subline: '',
      bannerLabel: '',
      description: '',
      instructions: '',
      imageUrl: '',
      availableFrom: '',
      availableUntil: '',
      isActive: true,
      featured: false,
    };
  }
  return {
    name: perk.name,
    partner: perk.partner,
    cost: String(perk.cost),
    category: perk.category,
    unlimitedStock: perk.stock === null,
    stock: perk.stock === null ? '0' : String(perk.stock),
    claimLimit: String(perk.claimLimit),
    validityDays: String(perk.validityDays),
    eyebrow: perk.eyebrow,
    headline: perk.headline,
    subline: perk.subline,
    bannerLabel: perk.bannerLabel,
    description: perk.description,
    instructions: perk.instructions,
    imageUrl: perk.imageUrl ?? '',
    availableFrom: toDateInputValue(perk.availableFrom),
    availableUntil: toDateInputValue(perk.availableUntil),
    isActive: perk.isActive,
    featured: perk.featured,
  };
}

function validateAndBuildPayload(
  form: PerkFormState
): { ok: true; payload: PerkUpsertInput } | { ok: false; error: string } {
  const name = form.name.trim();
  const partner = form.partner.trim();
  if (!name) return { ok: false, error: 'Enter a perk name.' };
  if (!partner) return { ok: false, error: 'Enter a partner name.' };

  const cost = Number(form.cost);
  if (!Number.isInteger(cost) || cost < 1 || cost > 100_000) {
    return { ok: false, error: 'Price must be a whole number from 1 to 100,000 PTS.' };
  }

  let stock: number | null = null;
  if (!form.unlimitedStock) {
    const parsedStock = Number(form.stock);
    if (!Number.isInteger(parsedStock) || parsedStock < 0 || parsedStock > 100_000) {
      return { ok: false, error: 'Stock must be a whole number of 0 or more.' };
    }
    stock = parsedStock;
  }

  const claimLimit = Number(form.claimLimit);
  if (!Number.isInteger(claimLimit) || claimLimit < 1 || claimLimit > 100) {
    return { ok: false, error: 'Claim limit must be a whole number from 1 to 100.' };
  }

  const validityDays = Number(form.validityDays);
  if (!Number.isInteger(validityDays) || validityDays < 1 || validityDays > 3650) {
    return { ok: false, error: 'Validity days must be a whole number from 1 to 3650.' };
  }

  const trimmedImage = form.imageUrl.trim();
  if (trimmedImage && !isSafePerkImageUrl(trimmedImage)) {
    return {
      ok: false,
      error: 'Image must be a valid HTTP(S) URL or an uploaded PNG/JPG/WebP/GIF image.',
    };
  }

  if (form.availableFrom && form.availableUntil && form.availableUntil < form.availableFrom) {
    return { ok: false, error: 'Available until date must be on or after the start date.' };
  }

  return {
    ok: true,
    payload: {
      name,
      partner,
      cost,
      category: form.category,
      stock,
      claimLimit,
      validityDays,
      eyebrow: form.eyebrow.trim() || partner,
      headline: form.headline.trim() || name,
      subline: form.subline.trim(),
      bannerLabel: form.bannerLabel.trim() || partner.toUpperCase(),
      description: form.description.trim(),
      instructions: form.instructions.trim(),
      imageUrl: trimmedImage || null,
      availableFrom: form.availableFrom ? `${form.availableFrom}T00:00:00.000Z` : null,
      availableUntil: form.availableUntil ? `${form.availableUntil}T23:59:59.999Z` : null,
      isActive: form.isActive,
      featured: form.featured,
    },
  };
}

function toUpsertFromManaged(perk: ManagedPerk, overrides: Partial<PerkUpsertInput> = {}): PerkUpsertInput {
  return {
    name: perk.name,
    partner: perk.partner,
    category: perk.category,
    eyebrow: perk.eyebrow,
    headline: perk.headline,
    subline: perk.subline,
    description: perk.description,
    bannerLabel: perk.bannerLabel,
    cost: perk.cost,
    stock: perk.stock,
    claimLimit: perk.claimLimit,
    validityDays: perk.validityDays,
    featured: perk.featured,
    isActive: perk.isActive,
    instructions: perk.instructions,
    imageUrl: perk.imageUrl,
    availableFrom: perk.availableFrom,
    availableUntil: perk.availableUntil,
    ...overrides,
  };
}

const PerkFormModal: React.FC<{
  editing: ManagedPerk | null;
  saving: boolean;
  onSave: (payload: PerkUpsertInput) => void;
  onClose: () => void;
  serverError: string | null;
}> = ({ editing, saving, onSave, onClose, serverError }) => {
  const [form, setForm] = useState<PerkFormState>(() => initialFormState(editing));
  const [validationError, setValidationError] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);

  const nameId = useId();
  const partnerId = useId();
  const costId = useId();
  const categoryId = useId();
  const unlimitedId = useId();
  const stockId = useId();
  const claimLimitId = useId();
  const validityId = useId();
  const imageUrlId = useId();
  const imageFileId = useId();
  const headlineId = useId();
  const sublineId = useId();
  const eyebrowId = useId();
  const bannerLabelId = useId();
  const descriptionId = useId();
  const instructionsId = useId();
  const fromId = useId();
  const untilId = useId();
  const activeId = useId();
  const featuredId = useId();

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImageBusy(true);
    setValidationError(null);
    try {
      const dataUrl = await readPerkImageFile(file);
      setForm((prev) => ({ ...prev, imageUrl: dataUrl }));
    } catch (caught) {
      setValidationError(errorMessage(caught));
    } finally {
      setImageBusy(false);
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateAndBuildPayload(form);
    if (!result.ok) {
      setValidationError(result.error);
      return;
    }
    setValidationError(null);
    onSave(result.payload);
  }

  const displayedError = validationError ?? serverError;
  const previewSrc =
    form.imageUrl.trim() && isSafePerkImageUrl(form.imageUrl) ? form.imageUrl.trim() : null;

  return (
    <Modal
      label={editing ? 'Edit perk' : 'Add new perk'}
      onClose={onClose}
      busy={saving || imageBusy}
      className="max-w-2xl"
    >
      <div className="border-b border-astra-primary-dark/60 pb-3">
        <p className="text-[10px] font-bold uppercase tracking-wide text-astra-primary-light">
          Marketplace Item
        </p>
        <h2 className="mt-1 text-xl font-bold">
          {editing ? `Edit “${editing.name}”` : 'Add New Perk'}
        </h2>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={nameId} className="block text-sm font-bold">
              Perk Name
            </label>
            <input
              id={nameId}
              value={form.name}
              disabled={saving}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. ASTRA Official Hoodie"
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>
          <div>
            <label htmlFor={partnerId} className="block text-sm font-bold">
              Partner Name
            </label>
            <input
              id={partnerId}
              value={form.partner}
              disabled={saving}
              onChange={(e) => setForm({ ...form, partner: e.target.value })}
              placeholder="e.g. Campus Cafe"
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={costId} className="block text-sm font-bold">
              Price (PTS)
            </label>
            <div className="relative mt-2">
              <input
                id={costId}
                type="number"
                inputMode="numeric"
                min={1}
                max={100000}
                step={1}
                value={form.cost}
                disabled={saving}
                onChange={(e) => setForm({ ...form, cost: e.target.value })}
                className={`${fieldClass} h-11 pr-14`}
              />
              <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-[10px] font-medium text-astra-primary-light">
                PTS
              </span>
            </div>
          </div>

          <div>
            <label htmlFor={categoryId} className="block text-sm font-bold">
              Category
            </label>
            <div className="relative mt-2">
              <select
                id={categoryId}
                value={form.category}
                disabled={saving}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as PerkCategory })
                }
                className={`${fieldClass} h-11 appearance-none pr-10`}
              >
                {CATEGORY_ORDER.map((category) => (
                  <option key={category} value={category}>
                    {PERK_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-astra-primary-light"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={stockId} className="block text-sm font-bold">
                Stock
              </label>
              <label
                htmlFor={unlimitedId}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-astra-gray"
              >
                <input
                  id={unlimitedId}
                  type="checkbox"
                  checked={form.unlimitedStock}
                  disabled={saving}
                  onChange={(e) =>
                    setForm({ ...form, unlimitedStock: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#00b1ed]"
                />
                Unlimited
              </label>
            </div>
            <input
              id={stockId}
              type="number"
              inputMode="numeric"
              min={0}
              max={100000}
              step={1}
              value={form.unlimitedStock ? '' : form.stock}
              placeholder={form.unlimitedStock ? 'Unlimited' : '0'}
              disabled={saving || form.unlimitedStock}
              onChange={(e) => setForm({ ...form, stock: e.target.value })}
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>

          <div>
            <label htmlFor={claimLimitId} className="block text-sm font-bold">
              Claim Limit
            </label>
            <input
              id={claimLimitId}
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              step={1}
              value={form.claimLimit}
              disabled={saving}
              onChange={(e) => setForm({ ...form, claimLimit: e.target.value })}
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>

          <div>
            <label htmlFor={validityId} className="block text-sm font-bold">
              Validity (days)
            </label>
            <input
              id={validityId}
              type="number"
              inputMode="numeric"
              min={1}
              max={3650}
              step={1}
              value={form.validityDays}
              disabled={saving}
              onChange={(e) => setForm({ ...form, validityDays: e.target.value })}
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>
        </div>

        <fieldset className="space-y-3 border border-astra-primary-dark/80 bg-black/30 p-4">
          <legend className="px-1 text-sm font-bold">Perk Image</legend>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <label htmlFor={imageUrlId} className="block text-xs text-astra-gray">
                Image URL (or upload a file)
              </label>
              <input
                id={imageUrlId}
                type="url"
                value={form.imageUrl}
                disabled={saving || imageBusy}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                placeholder="https://example.com/perk-image.png"
                className={`${fieldClass} mt-1.5 h-11`}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <label
                htmlFor={imageFileId}
                className={`${secondaryButton} cursor-pointer px-4`}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {imageBusy ? 'Processing…' : 'Upload Image'}
              </label>
              <input
                id={imageFileId}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                disabled={saving || imageBusy}
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
              {form.imageUrl && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, imageUrl: '' })}
                  disabled={saving || imageBusy}
                  className={dangerOutlineButton}
                >
                  Remove Image
                </button>
              )}
            </div>
          </div>

          {previewSrc ? (
            <div className="overflow-hidden border border-astra-primary-dark/80 bg-[#0c2633]/50">
              <img
                src={previewSrc}
                alt={form.name.trim() || 'Perk preview'}
                className="aspect-[16/9] max-h-48 w-full object-cover"
              />
            </div>
          ) : (
            <p className="flex items-center gap-2 text-xs text-astra-gray">
              <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              Optional. PNG, JPG, WebP, or GIF up to 5 MB (compressed automatically).
            </p>
          )}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={headlineId} className="block text-sm font-bold">
              Card Headline
            </label>
            <input
              id={headlineId}
              value={form.headline}
              disabled={saving}
              onChange={(e) => setForm({ ...form, headline: e.target.value })}
              placeholder="Defaults to perk name"
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>
          <div>
            <label htmlFor={sublineId} className="block text-sm font-bold">
              Card Subline
            </label>
            <input
              id={sublineId}
              value={form.subline}
              disabled={saving}
              onChange={(e) => setForm({ ...form, subline: e.target.value })}
              placeholder="Short promo subtitle"
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>
          <div>
            <label htmlFor={eyebrowId} className="block text-sm font-bold">
              Eyebrow Label
            </label>
            <input
              id={eyebrowId}
              value={form.eyebrow}
              disabled={saving}
              onChange={(e) => setForm({ ...form, eyebrow: e.target.value })}
              placeholder="Defaults to partner name"
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>
          <div>
            <label htmlFor={bannerLabelId} className="block text-sm font-bold">
              Banner Label
            </label>
            <input
              id={bannerLabelId}
              value={form.bannerLabel}
              disabled={saving}
              onChange={(e) => setForm({ ...form, bannerLabel: e.target.value })}
              placeholder="e.g. 10% OFF"
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>
        </div>

        <div>
          <label htmlFor={descriptionId} className="block text-sm font-bold">
            Description
          </label>
          <textarea
            id={descriptionId}
            rows={2}
            value={form.description}
            disabled={saving}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Brief description shown on the marketplace card"
            className={`${fieldClass} mt-2 py-2.5`}
          />
        </div>

        <div>
          <label htmlFor={instructionsId} className="block text-sm font-bold">
            Redemption Instructions / Terms
          </label>
          <textarea
            id={instructionsId}
            rows={3}
            value={form.instructions}
            disabled={saving}
            onChange={(e) => setForm({ ...form, instructions: e.target.value })}
            placeholder="One instruction per line (shown on claimed vouchers)"
            className={`${fieldClass} mt-2 py-2.5`}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={fromId} className="block text-sm font-bold">
              Available From (optional)
            </label>
            <input
              id={fromId}
              type="date"
              value={form.availableFrom}
              disabled={saving}
              onChange={(e) => setForm({ ...form, availableFrom: e.target.value })}
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>
          <div>
            <label htmlFor={untilId} className="block text-sm font-bold">
              Available Until (optional)
            </label>
            <input
              id={untilId}
              type="date"
              value={form.availableUntil}
              disabled={saving}
              onChange={(e) => setForm({ ...form, availableUntil: e.target.value })}
              className={`${fieldClass} mt-2 h-11`}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 border-t border-astra-white/10 pt-4">
          <label
            htmlFor={activeId}
            className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold"
          >
            <input
              id={activeId}
              type="checkbox"
              checked={form.isActive}
              disabled={saving}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="h-4 w-4 accent-[#00b1ed]"
            />
            Active (visible in marketplace)
          </label>
          <label
            htmlFor={featuredId}
            className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold"
          >
            <input
              id={featuredId}
              type="checkbox"
              checked={form.featured}
              disabled={saving}
              onChange={(e) => setForm({ ...form, featured: e.target.checked })}
              className="h-4 w-4 accent-[#00b1ed]"
            />
            Featured perk
          </label>
        </div>

        {displayedError && (
          <p
            role="alert"
            className="border border-red-400/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
          >
            {displayedError}
          </p>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="submit"
            className={primaryButton}
            disabled={saving || imageBusy}
          >
            {saving
              ? 'Saving…'
              : editing
                ? 'Save Changes'
                : 'Create Perk'}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
};

export const OfficerMarketplace: React.FC = () => {
  const perksResource = useResource(loadManagedPerks);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PerkCategory>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedPerk | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleting, setDeleting] = useState<ManagedPerk | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null);

  if (perksResource.status === 'loading') {
    return <LoadingState label="Loading marketplace inventory" />;
  }
  if (perksResource.status === 'error') {
    return (
      <ErrorState
        message={errorMessage(perksResource.error)}
        onRetry={perksResource.reload}
      />
    );
  }

  const perks = perksResource.data;
  const activeCount = perks.filter((p) => p.isActive).length;
  const unavailableCount = perks.filter(
    (p) => !p.isActive || (p.stock !== null && p.stock <= 0)
  ).length;

  const needle = search.trim().toLowerCase();
  const filtered = perks.filter((perk) => {
    if (categoryFilter !== 'all' && perk.category !== categoryFilter) return false;
    if (statusFilter === 'active' && !perk.isActive) return false;
    if (statusFilter === 'inactive' && perk.isActive) return false;
    if (!needle) return true;
    return (
      perk.name.toLowerCase().includes(needle) ||
      perk.partner.toLowerCase().includes(needle)
    );
  });

  function openCreate() {
    setEditing(null);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(perk: ManagedPerk) {
    setEditing(perk);
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSave(payload: PerkUpsertInput) {
    setSaving(true);
    setFormError(null);
    setFeedback(null);
    try {
      if (editing) {
        const updated = await portalData.updatePerk(editing.id, payload);
        perksResource.setData(
          perks.map((item) => (item.id === editing.id ? updated : item))
        );
        setFeedback({ kind: 'ok', message: `Updated “${updated.name}”.` });
      } else {
        const created = await portalData.createPerk(payload);
        perksResource.setData([created, ...perks]);
        setFeedback({ kind: 'ok', message: `Created “${created.name}”.` });
      }
      setFormOpen(false);
      setEditing(null);
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(perk: ManagedPerk) {
    setBusyId(perk.id);
    setFeedback(null);
    try {
      const updated = await portalData.updatePerk(
        perk.id,
        toUpsertFromManaged(perk, { isActive: !perk.isActive })
      );
      perksResource.setData(
        perks.map((item) => (item.id === perk.id ? updated : item))
      );
      setFeedback({
        kind: 'ok',
        message: `${updated.name} is now ${updated.isActive ? 'active' : 'inactive'}.`,
      });
    } catch (caught) {
      setFeedback({ kind: 'err', message: errorMessage(caught) });
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setFeedback(null);
    try {
      await portalData.deletePerk(deleting.id);
      perksResource.setData(perks.filter((item) => item.id !== deleting.id));
      setFeedback({ kind: 'ok', message: `Deleted “${deleting.name}”.` });
      setDeleting(null);
    } catch (caught) {
      setFeedback({ kind: 'err', message: errorMessage(caught) });
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeading
        eyebrow="06 / Officer Console"
        title="Manage Perks"
        description="Create, edit, publish, or remove perk items in the member marketplace."
        aside={
          <button type="button" className={primaryButton} onClick={openCreate}>
            Add New Perk
          </button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="border border-astra-primary-dark bg-black/40 px-5 py-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-astra-gray">
            Total Perks
          </p>
          <p className="mt-1 text-2xl font-bold">{perks.length}</p>
        </div>
        <div className="border border-astra-primary-dark bg-black/40 px-5 py-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-astra-gray">
            Active in Marketplace
          </p>
          <p className="mt-1 text-2xl font-bold text-astra-primary-light">
            {activeCount}
          </p>
        </div>
        <div className="border border-astra-primary-dark bg-black/40 px-5 py-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-astra-gray">
            Inactive or Sold Out
          </p>
          <p className="mt-1 text-2xl font-bold">{unavailableCount}</p>
        </div>
      </div>

      {feedback && (
        <p
          role={feedback.kind === 'ok' ? 'status' : 'alert'}
          className={
            feedback.kind === 'ok'
              ? 'border border-[#4ade80]/40 bg-[#123524]/60 px-5 py-3 text-sm'
              : 'border border-red-400/40 bg-red-950/30 px-5 py-3 text-sm text-red-200'
          }
        >
          {feedback.message}
        </p>
      )}

      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <input
          type="search"
          aria-label="Search perks"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search perks by name or partner…"
          className={`${fieldClass} h-11 md:max-w-sm`}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Status filter">
          {(['all', 'active', 'inactive'] as StatusFilter[]).map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={statusFilter === status}
              onClick={() => setStatusFilter(status)}
              className={`min-h-11 border px-4 text-xs font-bold uppercase tracking-wide transition-colors ${
                statusFilter === status
                  ? 'border-astra-primary-light bg-[#0f2a3a] text-astra-primary-light'
                  : 'border-astra-primary-dark bg-black/40 text-astra-gray hover:text-astra-white'
              }`}
            >
              {status === 'all' ? 'All Statuses' : status}
            </button>
          ))}
        </div>
      </div>

      <div
        role="group"
        aria-label="Perk categories"
        className="flex gap-1 overflow-x-auto border-b border-astra-primary-dark [scrollbar-width:none]"
      >
        {(['all', ...CATEGORY_ORDER] as Array<'all' | PerkCategory>).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={categoryFilter === item}
            onClick={() => setCategoryFilter(item)}
            className={`min-h-11 shrink-0 border-b-2 px-3 text-sm font-bold transition-colors ${
              categoryFilter === item
                ? 'border-astra-primary-light text-astra-primary-light'
                : 'border-transparent text-astra-gray hover:text-astra-white'
            }`}
          >
            {item === 'all' ? 'All Perks' : PERK_CATEGORY_LABELS[item]}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No perks match your filters"
          message="Try clearing your search or create a new perk item."
        >
          <button type="button" className={primaryButton} onClick={openCreate}>
            Add New Perk
          </button>
        </EmptyState>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((perk) => (
            <Panel key={perk.id} as="article" className="flex flex-col gap-4 p-6">
              <div className="flex items-start justify-between gap-2">
                <MerchantBadge name={perk.partner} />
                <div className="flex flex-wrap justify-end gap-1.5">
                  <span
                    className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase ${
                      perk.isActive
                        ? 'bg-[#0f2a3a] text-astra-primary-light'
                        : 'bg-astra-white/10 text-astra-gray'
                    }`}
                  >
                    {perk.isActive ? 'Active' : 'Inactive'}
                  </span>
                  {perk.featured && (
                    <span className="rounded-full border border-astra-primary-dark px-3 py-1 text-[10px] font-bold uppercase text-astra-primary-light">
                      Featured
                    </span>
                  )}
                </div>
              </div>

              {perk.imageUrl && (
                <div className="overflow-hidden border border-astra-primary-dark/80 bg-[#0c2633]/60">
                  <img
                    src={perk.imageUrl}
                    alt={perk.name}
                    className="aspect-[16/9] w-full object-cover"
                  />
                </div>
              )}

              <div className="border border-astra-primary-dark/80 bg-[#0c2633]/60 px-4 py-4">
                <p className="text-lg font-bold">{perk.headline}</p>
                {perk.subline && (
                  <p className="mt-1 text-xs text-astra-gray">{perk.subline}</p>
                )}
              </div>

              <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wide">
                  <span className="text-astra-primary-light">{perk.eyebrow}</span>
                  <span className="text-astra-gray">
                    {PERK_CATEGORY_LABELS[perk.category]}
                  </span>
                </div>
                <h2 className="break-words text-base font-bold">{perk.name}</h2>
                {perk.description && (
                  <p className="text-sm text-astra-white/80">{perk.description}</p>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-3 border-t border-astra-white/10 pt-3 text-xs">
                <div>
                  <dt className="text-astra-gray">Price</dt>
                  <dd className="font-bold">{perk.cost} PTS</dd>
                </div>
                <div>
                  <dt className="text-astra-gray">Stock</dt>
                  <dd className="font-bold">
                    {perk.stock === null
                      ? 'Unlimited'
                      : perk.stock > 0
                        ? `${perk.stock} remaining`
                        : 'Out of stock'}
                  </dd>
                </div>
                <div>
                  <dt className="text-astra-gray">Claim limit</dt>
                  <dd className="font-bold">{perk.claimLimit} / member</dd>
                </div>
                <div>
                  <dt className="text-astra-gray">Validity</dt>
                  <dd className="font-bold">{perk.validityDays} days</dd>
                </div>
              </dl>

              <div className="flex flex-wrap gap-2 border-t border-astra-white/10 pt-4">
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={() => openEdit(perk)}
                  disabled={busyId === perk.id}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className={secondaryButton}
                  onClick={() => void handleToggleActive(perk)}
                  disabled={busyId === perk.id}
                >
                  {perk.isActive ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  type="button"
                  className={dangerOutlineButton}
                  aria-label={`Delete ${perk.name}`}
                  onClick={() => setDeleting(perk)}
                  disabled={busyId === perk.id}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete
                </button>
              </div>
            </Panel>
          ))}
        </div>
      )}

      {formOpen && (
        <PerkFormModal
          key={editing?.id ?? 'new'}
          editing={editing}
          saving={saving}
          serverError={formError}
          onSave={(payload) => void handleSave(payload)}
          onClose={() => {
            if (!saving) {
              setFormOpen(false);
              setEditing(null);
            }
          }}
        />
      )}

      {deleting && (
        <Modal
          label="Delete this perk?"
          onClose={() => {
            if (!deleteBusy) setDeleting(null);
          }}
          busy={deleteBusy}
          className="max-w-md"
        >
          <h2 className="text-lg font-bold">Delete this perk?</h2>
          <p className="text-sm text-astra-white/90">
            Remove <span className="font-bold">{deleting.name}</span> from the
            marketplace. Existing member vouchers already claimed will remain valid.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              className={dangerOutlineButton}
              disabled={deleteBusy}
              onClick={() => void handleConfirmDelete()}
            >
              {deleteBusy ? 'Deleting…' : 'Delete Perk'}
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={deleteBusy}
              onClick={() => setDeleting(null)}
            >
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};
