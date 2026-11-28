import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  ImagePlus,
  Minus,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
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
import { errorMessage } from '../lib/format.js';
import { isSafePerkImageUrl, readPerkImageFile } from '../lib/perkImage.js';
import { useResource } from '../lib/useResource.js';

const loadManagedPerks = () => portalData.listManagedPerks();
const CATEGORY_ORDER = Object.keys(PERK_CATEGORY_LABELS) as PerkCategory[];

const fieldClass =
  'w-full border border-astra-white/15 bg-black/50 px-3.5 text-base text-astra-white md:text-sm placeholder:text-astra-gray/70 focus:border-astra-primary-light focus:outline-none disabled:opacity-60';

const dangerOutlineButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-red-400/50 px-4 py-1.5 text-xs font-bold text-red-200 transition-colors hover:bg-red-950/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300 disabled:opacity-50';

const compactSecondaryButton =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-astra-primary-light/70 px-4 py-1.5 text-xs font-bold text-astra-primary-light transition-colors hover:bg-astra-primary-light/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-astra-white disabled:opacity-50';

const AstraCheckbox: React.FC<{
  id?: string;
  checked: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  onChange: (checked: boolean) => void;
}> = ({ id, checked, disabled, ariaLabel, onChange }) => (
  <span className="relative inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center">
    <input
      id={id}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.checked)}
      className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
    />
    <span
      aria-hidden="true"
      className={`pointer-events-none flex h-[18px] w-[18px] items-center justify-center border transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-astra-primary-light peer-disabled:opacity-50 ${
        checked
          ? 'border-astra-primary-light bg-astra-primary-light text-astra-black shadow-[0_0_10px_rgba(0,177,237,0.35)]'
          : 'border-astra-primary-dark bg-black/70 text-transparent hover:border-astra-primary-light/70'
      }`}
    >
      <Check className="h-3.5 w-3.5" strokeWidth={3} />
    </span>
  </span>
);

const NumberStepperInput: React.FC<{
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  disabled?: boolean;
  heightClass?: string;
  onChange: (next: string) => void;
}> = ({
  id,
  label,
  value,
  placeholder,
  min,
  max,
  step = 1,
  suffix,
  disabled = false,
  heightClass = 'h-11',
  onChange,
}) => {
  const numeric = Number(value);
  const current = Number.isFinite(numeric) && value !== '' ? numeric : min;

  const adjust = (delta: number) => {
    const next = Math.min(max, Math.max(min, current + delta));
    onChange(String(next));
  };

  return (
    <div
      className={`flex ${heightClass} items-stretch border border-astra-white/15 bg-black/50 transition-colors focus-within:border-astra-primary-light ${
        disabled ? 'opacity-60' : ''
      }`}
    >
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={step}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="astra-no-spinner min-w-0 flex-1 bg-transparent px-2.5 text-base text-astra-white placeholder:text-astra-gray/70 focus:outline-none md:text-sm"
      />
      {suffix && (
        <span className="flex shrink-0 items-center pr-1.5 text-[10px] font-bold uppercase tracking-wide text-astra-primary-light">
          {suffix}
        </span>
      )}
      <div className="flex shrink-0 border-l border-astra-white/15">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          disabled={disabled || current <= min}
          onClick={() => adjust(-step)}
          className="flex w-8 items-center justify-center text-astra-gray transition-colors hover:bg-astra-primary-dark/40 hover:text-astra-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-astra-primary-light disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={`Increase ${label}`}
          disabled={disabled || current >= max}
          onClick={() => adjust(step)}
          className="flex w-8 items-center justify-center border-l border-astra-white/15 text-astra-gray transition-colors hover:bg-astra-primary-dark/40 hover:text-astra-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-astra-primary-light disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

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

function toUpsertFromManaged(
  perk: ManagedPerk,
  overrides: Partial<PerkUpsertInput> = {}
): PerkUpsertInput {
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

const PerkItemMenu: React.FC<{
  perk: ManagedPerk;
  open: boolean;
  disabled: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
}> = ({
  perk,
  open,
  disabled,
  onToggleOpen,
  onClose,
  onEdit,
  onToggleActive,
  onDelete,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={`Actions for ${perk.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={onToggleOpen}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-transparent text-astra-gray transition-colors hover:border-astra-primary-dark hover:bg-astra-white/5 hover:text-astra-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-astra-primary-light disabled:opacity-50"
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={`${perk.name} options`}
          className="absolute right-0 top-full z-30 mt-1 w-44 border border-astra-primary-dark bg-[#070c12] py-1 shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onEdit();
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-bold text-astra-white transition-colors hover:bg-astra-primary-dark/40"
          >
            <Pencil className="h-3.5 w-3.5 text-astra-primary-light" aria-hidden="true" />
            Edit perk
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onToggleActive();
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-bold text-astra-white transition-colors hover:bg-astra-primary-dark/40"
          >
            {perk.isActive ? (
              <EyeOff className="h-3.5 w-3.5 text-astra-gray" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5 text-astra-primary-light" aria-hidden="true" />
            )}
            {perk.isActive ? 'Deactivate' : 'Activate'}
          </button>
          <div className="my-1 border-t border-astra-white/10" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onDelete();
            }}
            className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-bold text-red-300 transition-colors hover:bg-red-950/50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete perk
          </button>
        </div>
      )}
    </div>
  );
};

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
      className="max-w-xl"
    >
      <div className="border-b border-astra-primary-dark/60 pb-3">
        <p className="text-[10px] font-bold uppercase tracking-wide text-astra-primary-light">
          Marketplace Item
        </p>
        <h2 className="mt-1 text-xl font-bold">
          {editing ? `Edit “${editing.name}”` : 'Add New Perk'}
        </h2>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
              className={`${fieldClass} mt-1.5 h-11`}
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
              className={`${fieldClass} mt-1.5 h-11`}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[1.25fr_1fr_1fr]">
          <div>
            <label htmlFor={costId} className="block text-sm font-bold">
              Price (PTS)
            </label>
            <div className="mt-1.5">
              <NumberStepperInput
                id={costId}
                label="Price (PTS)"
                min={1}
                max={100000}
                step={10}
                suffix="PTS"
                value={form.cost}
                disabled={saving}
                onChange={(cost) => setForm({ ...form, cost })}
              />
            </div>
          </div>

          <div>
            <label htmlFor={categoryId} className="block text-sm font-bold">
              Category
            </label>
            <div className="relative mt-1.5">
              <select
                id={categoryId}
                value={form.category}
                disabled={saving}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as PerkCategory })
                }
                className={`${fieldClass} h-11 cursor-pointer appearance-none border-astra-primary-dark/80 bg-[#070c12] pr-9 transition-colors hover:border-astra-primary-light`}
              >
                {CATEGORY_ORDER.map((category) => (
                  <option
                    key={category}
                    value={category}
                    className="bg-[#0b1118] text-astra-white"
                  >
                    {PERK_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-astra-primary-light"
                aria-hidden="true"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={stockId} className="block text-sm font-bold">
                Stock
              </label>
              <label
                htmlFor={unlimitedId}
                className="inline-flex cursor-pointer items-center gap-2 text-xs text-astra-gray hover:text-astra-white"
              >
                <AstraCheckbox
                  id={unlimitedId}
                  checked={form.unlimitedStock}
                  disabled={saving}
                  onChange={(checked) =>
                    setForm({ ...form, unlimitedStock: checked })
                  }
                />
                Unlimited
              </label>
            </div>
            <div className="mt-1.5">
              <NumberStepperInput
                id={stockId}
                label="Stock"
                min={0}
                max={100000}
                value={form.unlimitedStock ? '' : form.stock}
                placeholder={form.unlimitedStock ? '∞' : '0'}
                disabled={saving || form.unlimitedStock}
                onChange={(stock) => setForm({ ...form, stock })}
              />
            </div>
          </div>
        </div>

        <fieldset className="space-y-3 border border-astra-primary-dark/70 bg-black/30 p-3.5">
          <legend className="px-1 text-xs font-bold uppercase tracking-wide text-astra-gray">
            Perk Image
          </legend>
          <div className="grid gap-2.5 sm:grid-cols-[1fr_auto] sm:items-end">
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
                className={`${fieldClass} mt-1 h-10`}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <label
                htmlFor={imageFileId}
                className={`${compactSecondaryButton} cursor-pointer`}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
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
                  Remove
                </button>
              )}
            </div>
          </div>

          {previewSrc ? (
            <div className="overflow-hidden border border-astra-primary-dark/70 bg-[#0c2633]/50">
              <img
                src={previewSrc}
                alt={form.name.trim() || 'Perk preview'}
                className="aspect-[16/9] max-h-40 w-full object-cover"
              />
            </div>
          ) : (
            <p className="flex items-center gap-2 text-xs text-astra-gray">
              <ImagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Optional. PNG, JPG, WebP, or GIF up to 5 MB.
            </p>
          )}
        </fieldset>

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
            className={`${fieldClass} mt-1.5 py-2`}
          />
        </div>

        <div>
          <label htmlFor={instructionsId} className="block text-sm font-bold">
            Redemption Instructions / Terms
          </label>
          <textarea
            id={instructionsId}
            rows={2}
            value={form.instructions}
            disabled={saving}
            onChange={(e) => setForm({ ...form, instructions: e.target.value })}
            placeholder="One instruction per line (shown on claimed vouchers)"
            className={`${fieldClass} mt-1.5 py-2`}
          />
        </div>

        <details className="border border-astra-white/10 bg-black/25 px-3.5 py-2.5">
          <summary className="cursor-pointer select-none text-xs font-bold uppercase tracking-wide text-astra-primary-light">
            Card Copy, Limits &amp; Schedule (Optional)
          </summary>
          <div className="mt-3 space-y-3 border-t border-astra-white/10 pt-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={claimLimitId} className="block text-xs font-bold">
                  Claim Limit per Member
                </label>
                <div className="mt-1">
                  <NumberStepperInput
                    id={claimLimitId}
                    label="Claim Limit per Member"
                    min={1}
                    max={100}
                    heightClass="h-10"
                    value={form.claimLimit}
                    disabled={saving}
                    onChange={(claimLimit) => setForm({ ...form, claimLimit })}
                  />
                </div>
              </div>
              <div>
                <label htmlFor={validityId} className="block text-xs font-bold">
                  Voucher Validity (days)
                </label>
                <div className="mt-1">
                  <NumberStepperInput
                    id={validityId}
                    label="Voucher Validity (days)"
                    min={1}
                    max={3650}
                    heightClass="h-10"
                    value={form.validityDays}
                    disabled={saving}
                    onChange={(validityDays) => setForm({ ...form, validityDays })}
                  />
                </div>
              </div>
              <div>
                <label htmlFor={headlineId} className="block text-xs font-bold">
                  Card Headline
                </label>
                <input
                  id={headlineId}
                  value={form.headline}
                  disabled={saving}
                  onChange={(e) => setForm({ ...form, headline: e.target.value })}
                  placeholder="Defaults to perk name"
                  className={`${fieldClass} mt-1 h-10`}
                />
              </div>
              <div>
                <label htmlFor={sublineId} className="block text-xs font-bold">
                  Card Subline
                </label>
                <input
                  id={sublineId}
                  value={form.subline}
                  disabled={saving}
                  onChange={(e) => setForm({ ...form, subline: e.target.value })}
                  placeholder="Short promo subtitle"
                  className={`${fieldClass} mt-1 h-10`}
                />
              </div>
              <div>
                <label htmlFor={eyebrowId} className="block text-xs font-bold">
                  Eyebrow Label
                </label>
                <input
                  id={eyebrowId}
                  value={form.eyebrow}
                  disabled={saving}
                  onChange={(e) => setForm({ ...form, eyebrow: e.target.value })}
                  placeholder="Defaults to partner name"
                  className={`${fieldClass} mt-1 h-10`}
                />
              </div>
              <div>
                <label htmlFor={bannerLabelId} className="block text-xs font-bold">
                  Banner Label
                </label>
                <input
                  id={bannerLabelId}
                  value={form.bannerLabel}
                  disabled={saving}
                  onChange={(e) => setForm({ ...form, bannerLabel: e.target.value })}
                  placeholder="e.g. 10% OFF"
                  className={`${fieldClass} mt-1 h-10`}
                />
              </div>
              <div>
                <label htmlFor={fromId} className="block text-xs font-bold">
                  Available From
                </label>
                <input
                  id={fromId}
                  type="date"
                  value={form.availableFrom}
                  disabled={saving}
                  onChange={(e) => setForm({ ...form, availableFrom: e.target.value })}
                  className={`${fieldClass} mt-1 h-10`}
                />
              </div>
              <div>
                <label htmlFor={untilId} className="block text-xs font-bold">
                  Available Until
                </label>
                <input
                  id={untilId}
                  type="date"
                  value={form.availableUntil}
                  disabled={saving}
                  onChange={(e) => setForm({ ...form, availableUntil: e.target.value })}
                  className={`${fieldClass} mt-1 h-10`}
                />
              </div>
            </div>
          </div>
        </details>

        <div className="flex flex-wrap gap-6 pt-1">
          <label
            htmlFor={activeId}
            className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-bold"
          >
            <AstraCheckbox
              id={activeId}
              checked={form.isActive}
              disabled={saving}
              onChange={(checked) => setForm({ ...form, isActive: checked })}
            />
            Active (visible in marketplace)
          </label>
          <label
            htmlFor={featuredId}
            className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-bold"
          >
            <AstraCheckbox
              id={featuredId}
              checked={form.featured}
              disabled={saving}
              onChange={(checked) => setForm({ ...form, featured: checked })}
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

        <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            className={secondaryButton}
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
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

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedPerk | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTargets, setDeleteTargets] = useState<ManagedPerk[]>([]);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [bulkBusy, setBulkBusy] = useState(false);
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

  const existingIds = new Set(perks.map((p) => p.id));
  const selectedPerks = perks.filter((p) => selectedIds.has(p.id) && existingIds.has(p.id));
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((p) => selectedIds.has(p.id));

  function toggleSelect(perkId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(perkId)) next.delete(perkId);
      else next.add(perkId);
      return next;
    });
  }

  function toggleSelectAllFiltered() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filtered.forEach((p) => next.delete(p.id));
      } else {
        filtered.forEach((p) => next.add(p.id));
      }
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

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

  async function handleBulkSetActive(isActive: boolean) {
    if (selectedPerks.length === 0) return;
    setBulkBusy(true);
    setFeedback(null);
    try {
      const updatedList = await Promise.all(
        selectedPerks.map((perk) =>
          portalData.updatePerk(perk.id, toUpsertFromManaged(perk, { isActive }))
        )
      );
      const updatedById = new Map(updatedList.map((item) => [item.id, item]));
      perksResource.setData(
        perks.map((item) => updatedById.get(item.id) ?? item)
      );
      setFeedback({
        kind: 'ok',
        message: `${isActive ? 'Activated' : 'Deactivated'} ${updatedList.length} ${
          updatedList.length === 1 ? 'perk' : 'perks'
        }.`,
      });
      clearSelection();
    } catch (caught) {
      setFeedback({ kind: 'err', message: errorMessage(caught) });
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (deleteTargets.length === 0) return;
    setDeleteBusy(true);
    setFeedback(null);
    try {
      const removedIds = new Set(deleteTargets.map((item) => item.id));
      await Promise.all(deleteTargets.map((item) => portalData.deletePerk(item.id)));
      perksResource.setData(perks.filter((item) => !removedIds.has(item.id)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        removedIds.forEach((id) => next.delete(id));
        return next;
      });
      setFeedback({
        kind: 'ok',
        message:
          deleteTargets.length === 1
            ? `Deleted “${deleteTargets[0].name}”.`
            : `Deleted ${deleteTargets.length} perks.`,
      });
      setDeleteTargets([]);
    } catch (caught) {
      setFeedback({ kind: 'err', message: errorMessage(caught) });
    } finally {
      setDeleteBusy(false);
    }
  }

  const deleteModalTitle =
    deleteTargets.length > 1
      ? `Delete ${deleteTargets.length} perks?`
      : 'Delete this perk?';

  return (
    <div className="space-y-5">
      <PageHeading
        eyebrow="06 / Officer Console"
        title="Manage Perks"
        description={`${perks.length} total · ${activeCount} active in marketplace`}
        aside={
          <button type="button" className={primaryButton} onClick={openCreate}>
            Add New Perk
          </button>
        }
      />

      {feedback && (
        <p
          role={feedback.kind === 'ok' ? 'status' : 'alert'}
          className={
            feedback.kind === 'ok'
              ? 'border border-[#4ade80]/40 bg-[#123524]/60 px-4 py-3 text-sm'
              : 'border border-red-400/40 bg-red-950/30 px-4 py-3 text-sm text-red-200'
          }
        >
          {feedback.message}
        </p>
      )}

      {/* Single compact toolbar */}
      <div className="flex flex-col gap-3 border-b border-astra-primary-dark/60 pb-4 md:flex-row md:items-center">
        <input
          type="search"
          aria-label="Search perks"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search perks or partners…"
          className={`${fieldClass} h-10 md:max-w-xs`}
        />

        <div className="flex flex-wrap items-center gap-2 md:ml-auto">
          <div className="relative">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | PerkCategory)
              }
              className={`${fieldClass} h-10 w-auto cursor-pointer appearance-none border-astra-primary-dark/80 bg-[#070c12] pr-9 transition-colors hover:border-astra-primary-light`}
            >
              <option value="all" className="bg-[#0b1118] text-astra-white">
                All Categories
              </option>
              {CATEGORY_ORDER.map((category) => (
                <option
                  key={category}
                  value={category}
                  className="bg-[#0b1118] text-astra-white"
                >
                  {PERK_CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-astra-primary-light"
              aria-hidden="true"
            />
          </div>

          <div className="relative">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className={`${fieldClass} h-10 w-auto cursor-pointer appearance-none border-astra-primary-dark/80 bg-[#070c12] pr-9 transition-colors hover:border-astra-primary-light`}
            >
              <option value="all" className="bg-[#0b1118] text-astra-white">
                All Statuses
              </option>
              <option value="active" className="bg-[#0b1118] text-astra-white">
                Active
              </option>
              <option value="inactive" className="bg-[#0b1118] text-astra-white">
                Inactive
              </option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-astra-primary-light"
              aria-hidden="true"
            />
          </div>

          {filtered.length > 0 && (
            <label className="inline-flex h-10 cursor-pointer items-center gap-2.5 border border-astra-primary-dark/80 bg-black/50 px-3.5 text-xs font-bold text-astra-gray transition-colors hover:border-astra-primary-light hover:text-astra-white">
              <AstraCheckbox
                checked={allFilteredSelected}
                onChange={toggleSelectAllFiltered}
              />
              Select all
            </label>
          )}
        </div>
      </div>

      {/* Contextual bulk action bar */}
      {selectedPerks.length > 0 && (
        <div
          role="region"
          aria-label="Bulk perk actions"
          className="flex flex-wrap items-center justify-between gap-3 border border-astra-primary-light/60 bg-[#0f2a3a]/80 px-4 py-3"
        >
          <div className="flex items-center gap-3 text-sm">
            <span className="font-bold text-astra-white">
              {selectedPerks.length} selected
            </span>
            <button
              type="button"
              onClick={clearSelection}
              disabled={bulkBusy}
              className="text-xs text-astra-gray underline underline-offset-2 hover:text-astra-white"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={compactSecondaryButton}
              disabled={bulkBusy}
              onClick={() => void handleBulkSetActive(true)}
            >
              Activate selected
            </button>
            <button
              type="button"
              className={compactSecondaryButton}
              disabled={bulkBusy}
              onClick={() => void handleBulkSetActive(false)}
            >
              Deactivate selected
            </button>
            <button
              type="button"
              className={dangerOutlineButton}
              disabled={bulkBusy}
              onClick={() => setDeleteTargets(selectedPerks)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete selected ({selectedPerks.length})
            </button>
          </div>
        </div>
      )}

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
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((perk) => {
            const selected = selectedIds.has(perk.id);
            return (
              <Panel
                key={perk.id}
                as="article"
                className={`flex flex-col gap-3 p-5 transition-colors ${
                  selected
                    ? 'border-astra-primary-light ring-1 ring-astra-primary-light/50'
                    : ''
                }`}
              >
                {/* Top row: selection checkbox + status + triple-dot menu */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <AstraCheckbox
                      ariaLabel={`Select ${perk.name}`}
                      checked={selected}
                      disabled={bulkBusy}
                      onChange={() => toggleSelect(perk.id)}
                    />
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        perk.isActive
                          ? 'bg-[#0f2a3a] text-astra-primary-light'
                          : 'bg-astra-white/10 text-astra-gray'
                      }`}
                    >
                      {perk.isActive ? 'Active' : 'Inactive'}
                    </span>
                    {perk.featured && (
                      <span className="rounded-full bg-[#0f2a3a] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-astra-primary-light">
                        Featured
                      </span>
                    )}
                  </div>

                  <PerkItemMenu
                    perk={perk}
                    open={openMenuId === perk.id}
                    disabled={busyId === perk.id || bulkBusy}
                    onToggleOpen={() =>
                      setOpenMenuId((current) =>
                        current === perk.id ? null : perk.id
                      )
                    }
                    onClose={() => setOpenMenuId(null)}
                    onEdit={() => openEdit(perk)}
                    onToggleActive={() => void handleToggleActive(perk)}
                    onDelete={() => setDeleteTargets([perk])}
                  />
                </div>

                {perk.imageUrl && (
                  <div className="overflow-hidden border border-astra-primary-dark/70 bg-[#0c2633]/50">
                    <img
                      src={perk.imageUrl}
                      alt={perk.name}
                      className="aspect-[16/9] w-full object-cover"
                    />
                  </div>
                )}

                <div className="flex-1 space-y-1.5">
                  <h2 className="break-words text-base font-bold leading-snug">
                    {perk.name}
                  </h2>
                  <p className="text-xs text-astra-gray">
                    {perk.partner} · {PERK_CATEGORY_LABELS[perk.category]}
                  </p>
                  {perk.description && (
                    <p className="line-clamp-2 pt-1 text-sm text-astra-white/75">
                      {perk.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-astra-white/10 pt-3 text-sm">
                  <span className="font-bold text-astra-white">
                    {perk.cost} PTS
                  </span>
                  <span className="text-xs text-astra-gray">
                    {perk.stock === null
                      ? 'Unlimited stock'
                      : perk.stock > 0
                        ? `${perk.stock} left`
                        : 'Out of stock'}
                  </span>
                </div>
              </Panel>
            );
          })}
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

      {deleteTargets.length > 0 && (
        <Modal
          label={deleteModalTitle}
          onClose={() => {
            if (!deleteBusy) setDeleteTargets([]);
          }}
          busy={deleteBusy}
          className="max-w-md"
        >
          <h2 className="text-lg font-bold">{deleteModalTitle}</h2>
          <p className="text-sm text-astra-white/90">
            {deleteTargets.length === 1 ? (
              <>
                Remove <span className="font-bold">{deleteTargets[0].name}</span> from
                the marketplace.
              </>
            ) : (
              <>
                Remove <span className="font-bold">{deleteTargets.length} selected perks</span>{' '}
                from the marketplace.
              </>
            )}{' '}
            Existing member vouchers already claimed will remain valid.
          </p>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              className={secondaryButton}
              disabled={deleteBusy}
              onClick={() => setDeleteTargets([])}
            >
              Cancel
            </button>
            <button
              type="button"
              className={dangerOutlineButton}
              disabled={deleteBusy}
              onClick={() => void handleConfirmDelete()}
            >
              {deleteBusy
                ? 'Deleting…'
                : deleteTargets.length > 1
                  ? `Delete ${deleteTargets.length} Perks`
                  : 'Delete Perk'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};
