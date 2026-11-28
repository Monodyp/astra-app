import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  ExternalLink,
  Handshake,
  Mail,
  RefreshCw,
  Rocket,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  portalData,
  type AstrascendService,
  type ServiceRequestItem,
  type ServiceRequestPatch,
  type ServiceRequestStatus,
} from '../../../data/index.js';
import { errorMessage } from '../../../lib/format.js';
import { useResource } from '../../../lib/useResource.js';
import { definitions, serviceCards } from '../forms/services';
import type { FieldDefinition } from '../forms/formModel';
import {
  badge,
  button,
  container,
  focus,
  heading,
  panel,
  section,
} from '../styles/styles';

const consoleInput =
  'block w-full max-w-full rounded-xl border border-ascend-line bg-ascend-input px-4 py-3 text-[16px] text-ascend-ink placeholder:text-ascend-muted placeholder:opacity-100 transition-colors hover:border-ascend-accent focus:border-ascend-accent focus:outline-none focus:ring-1 focus:ring-ascend-accent focus-visible:outline-none disabled:cursor-wait disabled:opacity-[.65]';

const SERVICE_LABELS: Record<AstrascendService, string> = {
  makeform: 'MAKEFORM',
  upshift: 'UPSHIFT',
  linkup: 'LINKUP',
  reign: 'REIGN',
};

const STATUS_LABELS: Record<ServiceRequestStatus, string> = {
  pending: 'Pending',
  in_review: 'In Review',
  approved: 'Approved',
  completed: 'Completed',
  declined: 'Declined',
};

const STATUS_STYLES: Record<ServiceRequestStatus, string> = {
  pending:
    'border-amber-500/40 bg-amber-500/10 text-amber-700 as-dark:text-amber-300',
  in_review:
    'border-sky-500/40 bg-sky-500/10 text-ascend-blue as-dark:text-sky-300',
  approved:
    'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 as-dark:text-emerald-300',
  completed:
    'border-emerald-600/40 bg-emerald-600/15 text-emerald-800 as-dark:text-emerald-200',
  declined:
    'border-rose-500/40 bg-rose-500/10 text-rose-700 as-dark:text-rose-300',
};

const REQUESTER_TYPE_LABELS: Record<string, string> = {
  student: 'Student',
  astra_member: 'ASTRA Member',
  campus_organization: 'Campus Organization',
  college: 'College / Department',
  community_group: 'Community Group',
  external_partner: 'External Partner',
  other: 'Other',
};

const STATUS_ORDER: ServiceRequestStatus[] = [
  'pending',
  'in_review',
  'approved',
  'completed',
  'declined',
];

const SERVICE_META: Record<
  AstrascendService,
  { index: string; icon: typeof Code2 }
> = {
  makeform: { index: '01', icon: Code2 },
  upshift: { index: '02', icon: Rocket },
  linkup: { index: '03', icon: Handshake },
  reign: { index: '04', icon: Trophy },
};

const PRIMARY_FIELD: Record<AstrascendService, string> = {
  makeform: 'serviceType',
  upshift: 'learningSupportType',
  linkup: 'partnershipType',
  reign: 'intent',
};

const QUICK_HIGHLIGHT_FIELDS: Record<
  AstrascendService,
  readonly { field: string; label: string }[]
> = {
  makeform: [
    { field: 'preferredTimeline', label: 'Timeline' },
    { field: 'resourcesBudget', label: 'Budget' },
  ],
  upshift: [
    { field: 'experienceLevel', label: 'Level' },
    { field: 'preferredFormat', label: 'Format' },
    { field: 'preferredSchedule', label: 'Schedule' },
  ],
  linkup: [{ field: 'collaborationPeriod', label: 'Period' }],
  reign: [
    { field: 'teamStatus', label: 'Team' },
    { field: 'registrationDeadline', label: 'Deadline' },
    { field: 'skills', label: 'Skills' },
  ],
};

function hasValue(val: unknown): boolean {
  return val !== null && val !== undefined && String(val).trim() !== '';
}

function formatFieldLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (char) => char.toUpperCase());
}

function formatDetailValue(value: unknown): string {
  if (typeof value === 'string') {
    return value.includes('_') ? value.replace(/_/g, ' ') : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

function resolveFieldValue(
  field: FieldDefinition | undefined,
  value: unknown
): string {
  if (field?.options) {
    const matched = field.options.find(
      (option) => option.value === String(value)
    );
    if (matched) return matched.label;
  }
  if (field?.kind === 'date' && typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(parsed));
    }
  }
  return formatDetailValue(value);
}

function primaryTagFor(item: ServiceRequestItem): string | null {
  const fieldName = PRIMARY_FIELD[item.service];
  const raw = item.details[fieldName];
  if (!hasValue(raw)) return null;
  const field = definitions[item.service].fields.find(
    (entry) => entry.name === fieldName
  );
  return resolveFieldValue(field, raw);
}

function quickHighlightsFor(
  item: ServiceRequestItem
): { label: string; value: string }[] {
  const fields = definitions[item.service].fields;
  const highlights: { label: string; value: string }[] = [];
  for (const spec of QUICK_HIGHLIGHT_FIELDS[item.service]) {
    const raw = item.details[spec.field];
    if (!hasValue(raw)) continue;
    const def = fields.find((entry) => entry.name === spec.field);
    highlights.push({
      label: spec.label,
      value: resolveFieldValue(def, raw),
    });
  }
  return highlights;
}

interface OrderedDetailField {
  key: string;
  label: string;
  kind?: FieldDefinition['kind'];
  fullWidth: boolean;
  rawValue: unknown;
  displayValue: string;
}

function orderedDetailFields(item: ServiceRequestItem): OrderedDetailField[] {
  const formFields = definitions[item.service].fields;
  const seen = new Set<string>();
  const result: OrderedDetailField[] = [];

  for (const field of formFields) {
    const raw = item.details[field.name];
    seen.add(field.name);
    if (!hasValue(raw)) continue;
    result.push({
      key: field.name,
      label: field.label,
      kind: field.kind,
      fullWidth: Boolean(field.fullWidth || field.kind === 'textarea'),
      rawValue: raw,
      displayValue: resolveFieldValue(field, raw),
    });
  }

  for (const [key, raw] of Object.entries(item.details)) {
    if (seen.has(key) || !hasValue(raw)) continue;
    result.push({
      key,
      label: formatFieldLabel(key),
      fullWidth: false,
      rawValue: raw,
      displayValue: formatDetailValue(raw),
    });
  }

  return result;
}

function isSafeHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function summaryTitleFor(item: ServiceRequestItem): string {
  const { details } = item;
  const candidate =
    details.title ??
    details.topic ??
    details.organizationName ??
    details.opportunityName ??
    details.learningSupportType ??
    details.intent;
  if (typeof candidate === 'string' && candidate.trim()) {
    return formatDetailValue(candidate);
  }
  return `${SERVICE_LABELS[item.service]} request`;
}

function formatSubmittedDate(iso: string | null): string {
  if (!iso) return 'Unknown date';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 'Unknown date';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(parsed));
}

const NEXT_WORKFLOW_ACTION: Partial<
  Record<
    ServiceRequestStatus,
    { label: string; nextStatus: ServiceRequestStatus }
  >
> = {
  pending: { label: 'Start Review', nextStatus: 'in_review' },
  in_review: { label: 'Approve Request', nextStatus: 'approved' },
  approved: { label: 'Mark Completed', nextStatus: 'completed' },
};

function buildRequesterEmailDraft(item: ServiceRequestItem): {
  to: string;
  subject: string;
  body: string;
} {
  const title = summaryTitleFor(item);
  const serviceName = SERVICE_LABELS[item.service];
  const subject = `[ASTRAscend - ${item.referenceNumber}] ${title}`;

  let statusParagraph: string;
  switch (item.status) {
    case 'pending':
      statusParagraph = `Thank you for submitting your ${serviceName} request (${item.referenceNumber}) to ASTRA Developers. Our officer team is reviewing your submission and will follow up to confirm scope and next steps.`;
      break;
    case 'in_review':
      statusParagraph = `Your ${serviceName} request (${item.referenceNumber}) is currently in review. We would like to clarify a few details and align on availability - please let us know a good time to connect.`;
      break;
    case 'approved':
      statusParagraph = `Good news - your ${serviceName} request (${item.referenceNumber}) has been approved! We are coordinating next steps and team assignment, and will share our target schedule shortly.`;
      break;
    case 'completed':
      statusParagraph = `Your ${serviceName} request (${item.referenceNumber}) has been marked completed. Thank you for collaborating with ASTRA Developers - let us know if you have any feedback or follow-up items.`;
      break;
    case 'declined':
      statusParagraph = `Thank you for reaching out to ASTRA Developers regarding ${title} (${item.referenceNumber}). After reviewing current team capacity and feasibility, we are unable to move forward with this request at this time.`;
      break;
  }

  const body = `Hi ${item.requester.fullName},\n\n${statusParagraph}\n\nBest regards,\nASTRA Developers`;
  return { to: item.requester.email, subject, body };
}

function buildGmailComposeUrl(item: ServiceRequestItem): string {
  const { to, subject, body } = buildRequesterEmailDraft(item);
  return (
    `https://mail.google.com/mail/?view=cm&fs=1` +
    `&to=${encodeURIComponent(to).replace(/%40/g, '@')}` +
    `&su=${encodeURIComponent(subject)}` +
    `&body=${encodeURIComponent(body)}`
  );
}

export function OfficerRequestsPage() {
  const loadRequests = useCallback(() => portalData.listServiceRequests(), []);
  const requestsResource = useResource(loadRequests);

  const [queueTab, setQueueTab] = useState<'active' | 'archived'>('active');
  const [search, setSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState<'all' | AstrascendService>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ServiceRequestStatus>('all');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<
    Record<string, { assignedTo: string; officerNotes: string }>
  >({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmDeleteId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteId]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  async function applyRequestUpdate(
    item: ServiceRequestItem,
    patch: ServiceRequestPatch,
    successMessage: string
  ) {
    setUpdatingId(item.id);
    setFeedback(null);
    try {
      const updated = await portalData.updateServiceRequest(item.id, patch);
      if (requestsResource.status === 'ready') {
        requestsResource.setData(
          requestsResource.data.map((row) => (row.id === item.id ? updated : row))
        );
      }
      if (patch.assignedTo !== undefined || patch.officerNotes !== undefined) {
        setNoteDrafts((prev) => ({
          ...prev,
          [item.id]: {
            assignedTo: updated.assignedTo ?? '',
            officerNotes: updated.officerNotes ?? '',
          },
        }));
      }
      setFeedback({ kind: 'ok', message: successMessage });
      return true;
    } catch (caught) {
      setFeedback({ kind: 'err', message: errorMessage(caught) });
      return false;
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleStatusChange(item: ServiceRequestItem, nextStatus: ServiceRequestStatus) {
    if (nextStatus === item.status) return;
    await applyRequestUpdate(
      item,
      { status: nextStatus },
      `${item.referenceNumber} updated to ${STATUS_LABELS[nextStatus]}.`
    );
  }

  async function handleArchiveToggle(item: ServiceRequestItem, archived: boolean) {
    const ok = await applyRequestUpdate(
      item,
      { archived },
      archived
        ? `${item.referenceNumber} moved to archive.`
        : `${item.referenceNumber} restored to active queue.`
    );
    if (ok) {
      setExpandedIds((prev) => {
        if (!prev.has(item.id)) return prev;
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  }

  async function handleSaveNotes(item: ServiceRequestItem) {
    const draft = noteDrafts[item.id] ?? {
      assignedTo: item.assignedTo ?? '',
      officerNotes: item.officerNotes ?? '',
    };
    await applyRequestUpdate(
      item,
      {
        assignedTo: draft.assignedTo,
        officerNotes: draft.officerNotes,
      },
      `Saved officer notes for ${item.referenceNumber}.`
    );
  }

  async function handleConfirmDelete(item: ServiceRequestItem) {
    setUpdatingId(item.id);
    setFeedback(null);
    try {
      await portalData.deleteServiceRequest(item.id);
      if (requestsResource.status === 'ready') {
        requestsResource.setData(
          requestsResource.data.filter((row) => row.id !== item.id)
        );
      }
      setExpandedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      setConfirmDeleteId(null);
      setFeedback({
        kind: 'ok',
        message: `${item.referenceNumber} permanently deleted.`,
      });
    } catch (caught) {
      setFeedback({ kind: 'err', message: errorMessage(caught) });
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleCopyText(text: string, key: string) {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Clipboard may be unavailable in restricted contexts; still give feedback
    }
    setCopiedKey(key);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 2000);
  }

  if (requestsResource.status === 'loading') {
    return (
      <section className={`${container} ${section} py-16`}>
        <div className={`${panel} p-8 text-center`}>
          <p role="status" className="text-base font-semibold text-ascend-muted">
            Loading ASTRAscend service requests…
          </p>
        </div>
      </section>
    );
  }

  if (requestsResource.status === 'error') {
    return (
      <section className={`${container} ${section} py-16`}>
        <div role="alert" className={`${panel} space-y-4 p-8`}>
          <span className={badge()}>OFFICER CONSOLE</span>
          <h1 className={`${heading} text-2xl sm:text-3xl`}>
            Could not load ASTRAscend requests
          </h1>
          <p className="text-ascend-muted">{errorMessage(requestsResource.error)}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={button('primary', 'nav')}
              onClick={requestsResource.reload}
            >
              Try again
            </button>
            <Link to="/home" className={button('outline', 'nav')}>
              Back to Portal
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const requests = requestsResource.data;
  const activeRequests = requests.filter((r) => !r.archivedAt);
  const archivedRequests = requests.filter((r) => Boolean(r.archivedAt));
  const scopedRequests = queueTab === 'active' ? activeRequests : archivedRequests;
  const pendingCount = activeRequests.filter((r) => r.status === 'pending').length;
  const inReviewCount = activeRequests.filter((r) => r.status === 'in_review').length;
  const resolvedCount = activeRequests.filter(
    (r) => r.status === 'approved' || r.status === 'completed'
  ).length;
  const hasActiveFilters =
    serviceFilter !== 'all' ||
    statusFilter !== 'all' ||
    search.trim() !== '';
  const needle = search.trim().toLowerCase();
  const deleteTarget = confirmDeleteId
    ? requests.find((item) => item.id === confirmDeleteId) ?? null
    : null;

  const filtered = scopedRequests.filter((item) => {
    if (serviceFilter !== 'all' && item.service !== serviceFilter) return false;
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (!needle) return true;
    const summary = summaryTitleFor(item).toLowerCase();
    return (
      item.referenceNumber.toLowerCase().includes(needle) ||
      item.requester.fullName.toLowerCase().includes(needle) ||
      item.requester.email.toLowerCase().includes(needle) ||
      (item.requester.organization ?? '').toLowerCase().includes(needle) ||
      (item.assignedTo ?? '').toLowerCase().includes(needle) ||
      summary.includes(needle)
    );
  });

  return (
    <div className="bg-ascend-form">
      <section
        className={`${container} ${section} space-y-6 pb-20 pt-10`}
        aria-labelledby="as-officer-heading"
      >
        <div className="flex flex-col gap-5 border-b border-ascend-line pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <span className={badge()}>OFFICER CONSOLE</span>
            <h1
              id="as-officer-heading"
              className={`${heading} text-[clamp(30px,3.6vw,44px)]`}
            >
              ASTRAscend Requests
            </h1>
            <p className="text-[16px] text-ascend-muted">
              {activeRequests.length} active · {pendingCount} pending review
              {archivedRequests.length > 0
                ? ` · ${archivedRequests.length} archived`
                : ''}
            </p>
          </div>

          <div
            aria-label="Request summary counts"
            className="grid grid-cols-2 divide-y divide-ascend-line overflow-hidden rounded-2xl border border-ascend-line bg-ascend-panel sm:inline-grid sm:grid-cols-4 sm:divide-x sm:divide-y-0"
          >
            <div className="px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[.1em] text-ascend-muted">
                TOTAL
              </span>
              <span className="mt-1 block text-lg font-bold tabular-nums text-ascend-ink">
                {activeRequests.length}
              </span>
            </div>
            <div
              className={`px-4 py-3 ${
                pendingCount > 0 ? 'bg-amber-500/[0.06]' : ''
              }`}
            >
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[.1em] text-ascend-muted">
                {pendingCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-amber-500"
                  />
                )}
                PENDING
              </span>
              <span
                className={`mt-1 block text-lg font-bold tabular-nums ${
                  pendingCount > 0
                    ? 'text-amber-700 as-dark:text-amber-300'
                    : 'text-ascend-ink'
                }`}
              >
                {pendingCount}
              </span>
            </div>
            <div className="px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[.1em] text-ascend-muted">
                IN REVIEW
              </span>
              <span className="mt-1 block text-lg font-bold tabular-nums text-ascend-ink">
                {inReviewCount}
              </span>
            </div>
            <div className="px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[.1em] text-ascend-muted">
                RESOLVED
              </span>
              <span className="mt-1 block text-lg font-bold tabular-nums text-ascend-ink">
                {resolvedCount}
              </span>
            </div>
          </div>
        </div>

        {/* 4-Category Control Center Filters */}
        <div
          role="region"
          aria-label="ASTRAscend service channels"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {serviceCards.map((card) => {
            const meta = SERVICE_META[card.service];
            const Icon = meta.icon;
            const channelRequests = scopedRequests.filter(
              (r) => r.service === card.service
            );
            const total = channelRequests.length;
            const pending = channelRequests.filter(
              (r) => r.status === 'pending'
            ).length;
            const active = channelRequests.filter(
              (r) => r.status === 'in_review' || r.status === 'approved'
            ).length;
            const isSelected = serviceFilter === card.service;
            const stateClasses = isSelected
              ? 'border-2 border-ascend-blue bg-ascend-selected shadow-[0_8px_24px_-12px_rgba(37,99,235,0.35)]'
              : 'border border-ascend-line bg-ascend-panel hover:border-ascend-accent hover:bg-ascend-selected';

            return (
              <button
                key={card.service}
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  setServiceFilter((curr) =>
                    curr === card.service ? 'all' : card.service
                  )
                }
                className={`group relative flex flex-col justify-between gap-4 rounded-2xl p-5 text-left transition-all duration-150 ${stateClasses} ${focus}`}
              >
                <div className="flex w-full items-center justify-between gap-3">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-transparent bg-ascend-blue text-white'
                        : 'border-ascend-line bg-ascend-selected text-ascend-accent'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>

                  {pending > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 as-dark:text-amber-300">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-amber-500"
                      />
                      {pending} pending
                    </span>
                  ) : total > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 as-dark:text-emerald-300">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                      />
                      Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ascend-muted">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-ascend-line"
                      />
                      Idle
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <span className="block text-xs font-bold tracking-[.12em] text-ascend-accent">
                    {meta.index} · {card.name}
                  </span>
                  <h2 className="text-lg font-bold tracking-tight text-ascend-ink">
                    {card.title}
                  </h2>
                  <p className="text-xs text-ascend-muted">{card.description}</p>
                </div>

                <div className="flex w-full items-center justify-between gap-2 border-t border-ascend-line pt-3 text-xs">
                  <span className="font-semibold tabular-nums text-ascend-ink">
                    {total} {total === 1 ? 'request' : 'requests'}
                  </span>
                  <span className="text-ascend-muted">
                    {total > 0 ? `${active} active` : 'No requests'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

      {feedback && (
        <p
          role={feedback.kind === 'ok' ? 'status' : 'alert'}
          className={`rounded-2xl border px-5 py-3.5 text-sm font-semibold ${
            feedback.kind === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 as-dark:text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-700 as-dark:text-rose-300'
          }`}
        >
          {feedback.message}
        </p>
      )}

      {/* Simplified Search / Status Bar */}
      <div className={`${panel} grid gap-3 p-4 sm:p-5 md:grid-cols-[1fr_auto_auto] md:items-center`}>
        <input
          type="search"
          aria-label="Search service requests"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search reference, requester, email, or topic..."
          className={consoleInput}
        />

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ServiceRequestStatus)}
          className={`${consoleInput} cursor-pointer md:w-auto`}
        >
          <option value="all">All Statuses</option>
          {STATUS_ORDER.map((st) => (
            <option key={st} value={st}>
              {STATUS_LABELS[st]}
            </option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!hasActiveFilters}
            onClick={() => {
              setSearch('');
              setServiceFilter('all');
              setStatusFilter('all');
            }}
            className={`inline-flex min-h-11 items-center justify-center rounded-full border border-ascend-line bg-transparent px-4 py-2 text-sm font-semibold text-ascend-ink transition-colors hover:bg-ascend-selected hover:text-ascend-accent disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-ascend-ink ${focus}`}
          >
            Clear filters
          </button>
          <button
            type="button"
            onClick={requestsResource.reload}
            className={button('outline', 'nav')}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Dedicated Requests Section */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-bold uppercase tracking-[.12em] text-ascend-muted">
              Requests
            </h2>
            <div
              role="group"
              aria-label="Request queue"
              className="inline-flex rounded-full border border-ascend-line bg-ascend-panel p-1"
            >
              <button
                type="button"
                aria-pressed={queueTab === 'active'}
                onClick={() => setQueueTab('active')}
                className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${focus} ${
                  queueTab === 'active'
                    ? 'bg-ascend-blue text-white'
                    : 'text-ascend-muted hover:text-ascend-ink'
                }`}
              >
                Active ({activeRequests.length})
              </button>
              <button
                type="button"
                aria-pressed={queueTab === 'archived'}
                onClick={() => setQueueTab('archived')}
                className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${focus} ${
                  queueTab === 'archived'
                    ? 'bg-ascend-blue text-white'
                    : 'text-ascend-muted hover:text-ascend-ink'
                }`}
              >
                Archived ({archivedRequests.length})
              </button>
            </div>
          </div>
          <p className="text-xs font-medium text-ascend-muted tabular-nums">
            Showing {filtered.length} of {scopedRequests.length}
            {serviceFilter !== 'all' ? ` · ${SERVICE_LABELS[serviceFilter]}` : ''}
          </p>
        </div>

      {filtered.length === 0 ? (
        <div className={`${panel} p-10 text-center`}>
          <p className="text-lg font-bold">
            {scopedRequests.length === 0
              ? queueTab === 'archived'
                ? 'No archived requests'
                : 'No active requests'
              : 'No matching service requests'}
          </p>
          <p className="mt-1 text-sm text-ascend-muted">
            {scopedRequests.length === 0
              ? queueTab === 'archived'
                ? 'Archived requests will appear here when moved out of the active queue.'
                : 'Submitted requests from ASTRAscend will appear here.'
              : 'Try adjusting your search or filter selections.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const expanded = expandedIds.has(item.id);
            const ServiceIcon = SERVICE_META[item.service].icon;
            const definition = definitions[item.service];
            const primaryTag = primaryTagFor(item);
            const highlights = quickHighlightsFor(item);
            const detailFields = orderedDetailFields(item);
            const nextAction = !item.archivedAt ? NEXT_WORKFLOW_ACTION[item.status] : undefined;
            const draft = noteDrafts[item.id] ?? {
              assignedTo: item.assignedTo ?? '',
              officerNotes: item.officerNotes ?? '',
            };
            const notesDirty =
              draft.assignedTo.trim() !== (item.assignedTo ?? '') ||
              draft.officerNotes.trim() !== (item.officerNotes ?? '');

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-ascend-line bg-ascend-panel p-5 transition-colors hover:border-ascend-accent sm:p-6"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold tracking-wide text-ascend-accent">
                        {item.referenceNumber}
                      </span>
                      <span className="text-ascend-line" aria-hidden="true">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-ascend-line bg-ascend-selected px-2.5 py-0.5 text-xs font-bold tracking-wide text-ascend-accent">
                        <ServiceIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {SERVICE_LABELS[item.service]}
                      </span>
                      {primaryTag && (
                        <>
                          <span className="text-ascend-line" aria-hidden="true">
                            ·
                          </span>
                          <span className="inline-flex items-center rounded-full border border-ascend-line bg-ascend-input px-2.5 py-0.5 text-xs font-semibold text-ascend-ink">
                            {primaryTag}
                          </span>
                        </>
                      )}
                      <span className="text-ascend-line" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLES[item.status]}`}
                      >
                        {STATUS_LABELS[item.status]}
                      </span>
                    </div>

                    <h3 className={`${heading} break-words text-lg text-ascend-ink sm:text-xl`}>
                      {summaryTitleFor(item)}
                    </h3>

                    <div className="space-y-1">
                      <p className="text-sm text-ascend-muted">
                        <span className="font-semibold text-ascend-ink">
                          {item.requester.fullName}
                        </span>{' '}
                        · {item.requester.email}
                        {item.requester.organization ? ` · ${item.requester.organization}` : ''}
                        {' · '}
                        {REQUESTER_TYPE_LABELS[item.requester.type] ?? item.requester.type}
                      </p>
                      <p className="text-xs text-ascend-muted">
                        Submitted {formatSubmittedDate(item.submittedAt)}
                        {item.archivedAt
                          ? ` · Archived ${formatSubmittedDate(item.archivedAt)}`
                          : ''}
                      </p>
                    </div>

                    {(highlights.length > 0 || item.assignedTo) && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {item.assignedTo && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-ascend-accent bg-ascend-selected px-2.5 py-1 text-xs">
                            <span className="text-ascend-muted">Lead:</span>
                            <span className="font-semibold text-ascend-ink">
                              {item.assignedTo}
                            </span>
                          </span>
                        )}
                        {highlights.map((h) => (
                          <span
                            key={h.label}
                            className="inline-flex items-center gap-1 rounded-lg border border-ascend-line bg-ascend-input px-2.5 py-1 text-xs"
                          >
                            <span className="text-ascend-muted">{h.label}:</span>
                            <span className="font-semibold text-ascend-ink">{h.value}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
                    <select
                      aria-label={`Status for ${item.referenceNumber}`}
                      value={item.status}
                      disabled={updatingId === item.id}
                      onChange={(e) =>
                        void handleStatusChange(item, e.target.value as ServiceRequestStatus)
                      }
                      className={`${consoleInput} w-auto cursor-pointer py-2.5 text-sm font-semibold`}
                    >
                      {STATUS_ORDER.map((st) => (
                        <option key={st} value={st}>
                          {STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => toggleExpanded(item.id)}
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border border-ascend-line bg-ascend-input px-4 py-2 text-sm font-bold text-ascend-ink transition-colors hover:bg-ascend-selected hover:text-ascend-accent ${focus}`}
                    >
                      {expanded ? (
                        <>
                          Hide details
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        </>
                      ) : (
                        <>
                          View details
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="mt-5 space-y-6 border-t border-ascend-line pt-5">
                    {/* Officer Workflow & Outreach Bar */}
                    <div className="flex flex-col gap-3 rounded-2xl border border-ascend-line bg-ascend-input p-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="flex flex-wrap items-center gap-2">
                        {nextAction && (
                          <button
                            type="button"
                            disabled={updatingId === item.id}
                            onClick={() =>
                              void handleStatusChange(item, nextAction.nextStatus)
                            }
                            className={button('primary', 'nav')}
                          >
                            {nextAction.label}
                          </button>
                        )}
                        {!item.archivedAt &&
                          (item.status === 'pending' || item.status === 'in_review') && (
                            <button
                              type="button"
                              disabled={updatingId === item.id}
                              onClick={() =>
                                void handleStatusChange(item, 'declined')
                              }
                              className={`inline-flex min-h-11 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-500/20 disabled:cursor-wait disabled:opacity-60 as-dark:text-rose-300 ${focus}`}
                            >
                              Decline
                            </button>
                          )}
                        {item.archivedAt ? (
                          <>
                            <button
                              type="button"
                              disabled={updatingId === item.id}
                              onClick={() => void handleArchiveToggle(item, false)}
                              className={button('outline', 'nav')}
                            >
                              <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                              Restore
                            </button>
                            <button
                              type="button"
                              disabled={updatingId === item.id}
                              onClick={() => setConfirmDeleteId(item.id)}
                              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-500/20 disabled:cursor-wait disabled:opacity-60 as-dark:text-rose-300 ${focus}`}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                              Delete permanently
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={updatingId === item.id}
                            onClick={() => void handleArchiveToggle(item, true)}
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border border-ascend-line bg-transparent px-4 py-2 text-sm font-semibold text-ascend-muted transition-colors hover:bg-ascend-selected hover:text-ascend-ink disabled:cursor-wait disabled:opacity-60 ${focus}`}
                          >
                            <Archive className="h-4 w-4" aria-hidden="true" />
                            Archive
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {item.requester.email && (
                          <a
                            href={buildGmailComposeUrl(item)}
                            target="_blank"
                            rel="noopener"
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border border-ascend-line bg-ascend-panel px-4 py-2 text-sm font-semibold text-ascend-ink transition-colors hover:border-ascend-accent hover:bg-ascend-selected hover:text-ascend-accent ${focus}`}
                          >
                            <Mail className="h-4 w-4" aria-hidden="true" />
                            Email in Gmail
                            <ExternalLink className="h-3.5 w-3.5 text-ascend-muted" aria-hidden="true" />
                          </a>
                        )}
                        {item.requester.email && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText(
                                item.requester.email,
                                `${item.id}:email`
                              )
                            }
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border border-ascend-line bg-transparent px-3.5 py-2 text-xs font-semibold text-ascend-muted transition-colors hover:bg-ascend-selected hover:text-ascend-ink ${focus}`}
                          >
                            {copiedKey === `${item.id}:email` ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                                Copied email
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                Copy email
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(
                              item.referenceNumber,
                              `${item.id}:ref`
                            )
                          }
                          className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border border-ascend-line bg-transparent px-3.5 py-2 text-xs font-semibold text-ascend-muted transition-colors hover:bg-ascend-selected hover:text-ascend-ink ${focus}`}
                        >
                          {copiedKey === `${item.id}:ref` ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                              Copied ref
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              Copy ref
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {detailFields.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex items-baseline gap-2.5">
                          <span className="text-xs font-bold text-ascend-accent">
                            01
                          </span>
                          <h4 className="text-sm font-bold tracking-tight text-ascend-ink">
                            {definition.heading}
                          </h4>
                        </div>
                        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          {detailFields.map((entry) => (
                            <div
                              key={entry.key}
                              className={`min-w-0 space-y-1.5 ${
                                entry.fullWidth ? 'sm:col-span-2' : ''
                              }`}
                            >
                              <dt className="text-xs font-semibold text-ascend-muted">
                                {entry.label}
                              </dt>
                              <dd
                                className={
                                  entry.kind === 'textarea'
                                    ? 'whitespace-pre-wrap break-words rounded-xl border border-ascend-line bg-ascend-input px-4 py-3 text-sm leading-relaxed text-ascend-ink'
                                    : 'break-words rounded-xl border border-ascend-line bg-ascend-input px-4 py-2.5 text-sm font-medium text-ascend-ink'
                                }
                              >
                                {isSafeHttpUrl(entry.rawValue) ? (
                                  <a
                                    href={entry.rawValue}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-ascend-accent underline underline-offset-2"
                                  >
                                    {entry.rawValue}
                                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  </a>
                                ) : (
                                  entry.displayValue
                                )}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}

                    <div className="space-y-3 border-t border-ascend-line pt-4">
                      <div className="flex items-baseline gap-2.5">
                        <span className="text-xs font-bold text-ascend-accent">
                          02
                        </span>
                        <h4 className="text-sm font-bold tracking-tight text-ascend-ink">
                          About you
                        </h4>
                      </div>
                      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="min-w-0 space-y-1">
                          <dt className="text-xs font-semibold text-ascend-muted">
                            Full name
                          </dt>
                          <dd className="break-words rounded-xl border border-ascend-line bg-ascend-input px-3.5 py-2 text-sm font-medium text-ascend-ink">
                            {item.requester.fullName}
                          </dd>
                        </div>
                        <div className="min-w-0 space-y-1">
                          <dt className="text-xs font-semibold text-ascend-muted">
                            Email address
                          </dt>
                          <dd className="break-words rounded-xl border border-ascend-line bg-ascend-input px-3.5 py-2 text-sm font-medium text-ascend-ink">
                            {item.requester.email}
                          </dd>
                        </div>
                        {item.requester.organization && (
                          <div className="min-w-0 space-y-1">
                            <dt className="text-xs font-semibold text-ascend-muted">
                              Organization / college
                            </dt>
                            <dd className="break-words rounded-xl border border-ascend-line bg-ascend-input px-3.5 py-2 text-sm font-medium text-ascend-ink">
                              {item.requester.organization}
                            </dd>
                          </div>
                        )}
                        <div className="min-w-0 space-y-1">
                          <dt className="text-xs font-semibold text-ascend-muted">
                            Requester type
                          </dt>
                          <dd className="break-words rounded-xl border border-ascend-line bg-ascend-input px-3.5 py-2 text-sm font-medium text-ascend-ink">
                            {REQUESTER_TYPE_LABELS[item.requester.type] ??
                              item.requester.type}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Section 03 · Internal Officer Notes */}
                    <div className="space-y-3 border-t border-ascend-line pt-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2.5">
                          <span className="text-xs font-bold text-ascend-accent">
                            03
                          </span>
                          <h4 className="text-sm font-bold tracking-tight text-ascend-ink">
                            Officer notes
                          </h4>
                        </div>
                        <span className="text-xs text-ascend-muted">
                          Internal only — not visible to requester
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label
                            htmlFor={`lead-${item.id}`}
                            className="block text-xs font-semibold text-ascend-muted"
                          >
                            Assigned lead
                          </label>
                          <input
                            id={`lead-${item.id}`}
                            aria-label={`Assigned lead for ${item.referenceNumber}`}
                            type="text"
                            maxLength={120}
                            disabled={updatingId === item.id}
                            value={draft.assignedTo}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [item.id]: {
                                  ...draft,
                                  assignedTo: e.target.value,
                                },
                              }))
                            }
                            placeholder="e.g. Officer Santos"
                            className={`${consoleInput} py-2.5 text-sm`}
                          />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2">
                          <label
                            htmlFor={`notes-${item.id}`}
                            className="block text-xs font-semibold text-ascend-muted"
                          >
                            Internal notes
                          </label>
                          <textarea
                            id={`notes-${item.id}`}
                            aria-label={`Officer notes for ${item.referenceNumber}`}
                            rows={2}
                            maxLength={2000}
                            disabled={updatingId === item.id}
                            value={draft.officerNotes}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [item.id]: {
                                  ...draft,
                                  officerNotes: e.target.value,
                                },
                              }))
                            }
                            placeholder="Feasibility notes, scope decisions, or handoff reminders…"
                            className={`${consoleInput} py-2.5 text-sm`}
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={updatingId === item.id || !notesDirty}
                          onClick={() => void handleSaveNotes(item)}
                          className={`inline-flex min-h-10 items-center justify-center rounded-full border border-ascend-line bg-ascend-selected px-4 py-2 text-sm font-bold text-ascend-accent transition-colors hover:bg-ascend-blue hover:text-white disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-ascend-selected disabled:hover:text-ascend-accent ${focus}`}
                        >
                          Save notes
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      </div>
      </section>

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#070c1d]/75 p-4 backdrop-blur-sm"
          onClick={() => {
            if (updatingId !== deleteTarget.id) setConfirmDeleteId(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-request-heading"
            onClick={(e) => e.stopPropagation()}
            className={`${panel} w-full max-w-md space-y-5 p-6 shadow-2xl`}
          >
            <div className="space-y-2">
              <span className={badge()}>PERMANENT DELETE</span>
              <h2
                id="delete-request-heading"
                className={`${heading} text-xl text-ascend-ink`}
              >
                Delete {deleteTarget.referenceNumber} permanently?
              </h2>
              <p className="text-sm text-ascend-muted">
                This permanently removes{' '}
                <strong className="text-ascend-ink">
                  {summaryTitleFor(deleteTarget)}
                </strong>{' '}
                and its internal officer notes. Use permanent deletion only for spam
                or test submissions.
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                disabled={updatingId === deleteTarget.id}
                onClick={() => setConfirmDeleteId(null)}
                className={button('outline', 'nav')}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingId === deleteTarget.id}
                onClick={() => void handleConfirmDelete(deleteTarget)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full bg-rose-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-rose-700 disabled:cursor-wait disabled:opacity-65 ${focus}`}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Confirm delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
