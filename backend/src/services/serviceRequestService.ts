import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { firebaseAdmin } from '../lib/firebase.js';
import { storedDate } from '../lib/storedDate.js';

export type ServiceRequestService = 'makeform' | 'upshift' | 'linkup' | 'reign';
export type ServiceRequestStatus =
  | 'pending'
  | 'in_review'
  | 'approved'
  | 'completed'
  | 'declined';

export interface ServiceRequestRecord {
  id: string;
  referenceNumber: string;
  service: ServiceRequestService;
  status: ServiceRequestStatus;
  submissionSource: string;
  requester: {
    fullName: string;
    email: string;
    organization?: string;
    type: string;
  };
  details: Record<string, unknown>;
  submittedAt: string | null;
  updatedAt: string | null;
  archivedAt: string | null;
  officerNotes?: string;
  assignedTo?: string;
}

export interface ServiceRequestPatch {
  status?: ServiceRequestStatus;
  archived?: boolean;
  officerNotes?: string;
  assignedTo?: string;
}

const VALID_STATUSES = new Set<ServiceRequestStatus>([
  'pending',
  'in_review',
  'approved',
  'completed',
  'declined',
]);

const VALID_SERVICES = new Set<ServiceRequestService>([
  'makeform',
  'upshift',
  'linkup',
  'reign',
]);

const memoryRequests = new Map<string, ServiceRequestRecord>();
let memoryCounter = 0;

function useMemoryStore(): boolean {
  return env.NODE_ENV === 'test' || env.POINTS_LEDGER_STORAGE === 'memory';
}

function toIsoString(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  try {
    return storedDate(value)?.toISOString() ?? null;
  } catch {
    return null;
  }
}

function normalizeRecord(id: string, data: Record<string, unknown>): ServiceRequestRecord {
  const rawService = typeof data.service === 'string' ? data.service : 'makeform';
  const service: ServiceRequestService = VALID_SERVICES.has(rawService as ServiceRequestService)
    ? (rawService as ServiceRequestService)
    : 'makeform';
  const rawStatus = typeof data.status === 'string' ? data.status : 'pending';
  const status: ServiceRequestStatus = VALID_STATUSES.has(rawStatus as ServiceRequestStatus)
    ? (rawStatus as ServiceRequestStatus)
    : 'pending';
  const rawRequester =
    data.requester && typeof data.requester === 'object'
      ? (data.requester as Record<string, unknown>)
      : {};

  return {
    id,
    referenceNumber:
      typeof data.referenceNumber === 'string' && data.referenceNumber.trim()
        ? data.referenceNumber
        : id,
    service,
    status,
    submissionSource:
      typeof data.submissionSource === 'string' ? data.submissionSource : 'website',
    requester: {
      fullName: typeof rawRequester.fullName === 'string' ? rawRequester.fullName : 'Unknown',
      email: typeof rawRequester.email === 'string' ? rawRequester.email : '',
      ...(typeof rawRequester.organization === 'string' && rawRequester.organization.trim()
        ? { organization: rawRequester.organization }
        : {}),
      type: typeof rawRequester.type === 'string' ? rawRequester.type : 'other',
    },
    details:
      data.details && typeof data.details === 'object'
        ? (data.details as Record<string, unknown>)
        : {},
    submittedAt: toIsoString(data.submittedAt),
    updatedAt: toIsoString(data.updatedAt),
    archivedAt: toIsoString(data.archivedAt),
    ...(typeof data.officerNotes === 'string' && data.officerNotes.trim()
      ? { officerNotes: data.officerNotes.trim() }
      : {}),
    ...(typeof data.assignedTo === 'string' && data.assignedTo.trim()
      ? { assignedTo: data.assignedTo.trim() }
      : {}),
  };
}

export async function createServiceRequest(input: Record<string, unknown>) {
  const year = new Date().getFullYear();

  if (useMemoryStore()) {
    memoryCounter += 1;
    const id = randomUUID();
    const referenceNumber = `ASC-${year}-${String(memoryCounter).padStart(6, '0')}`;
    const now = new Date().toISOString();
    const record = normalizeRecord(id, {
      ...input,
      referenceNumber,
      status: 'pending',
      submissionSource: 'website',
      submittedAt: now,
      updatedAt: now,
      archivedAt: null,
    });
    memoryRequests.set(id, record);
    return { id, referenceNumber };
  }

  const db = firebaseAdmin.firestore();
  const { FieldValue } = firebaseAdmin.firestore;
  const counterRef = db.collection('counters').doc(`serviceRequests-${year}`);
  const requestRef = db.collection('serviceRequests').doc();

  const referenceNumber = await db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const next = (snap.exists ? (snap.data()!.value as number) : 0) + 1;
    const ref = `ASC-${year}-${String(next).padStart(6, '0')}`;

    tx.set(counterRef, { value: next });
    tx.set(requestRef, {
      ...input,
      referenceNumber: ref,
      status: 'pending',
      submissionSource: 'website',
      submittedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      archivedAt: null,
    });
    return ref;
  });

  return { id: requestRef.id, referenceNumber };
}

export async function listServiceRequests(): Promise<ServiceRequestRecord[]> {
  let records: ServiceRequestRecord[];

  if (useMemoryStore()) {
    records = [...memoryRequests.values()].map((item) => ({ ...item }));
  } else {
    const db = firebaseAdmin.firestore();
    const snapshot = await db.collection('serviceRequests').get();
    records = snapshot.docs.map((doc) =>
      normalizeRecord(doc.id, doc.data() as Record<string, unknown>)
    );
  }

  return records.sort((a, b) => {
    const aTime = a.submittedAt ? Date.parse(a.submittedAt) : 0;
    const bTime = b.submittedAt ? Date.parse(b.submittedAt) : 0;
    return bTime - aTime;
  });
}

export async function updateServiceRequest(
  id: string,
  patch: ServiceRequestPatch
): Promise<ServiceRequestRecord | null> {
  if (useMemoryStore()) {
    const existing = memoryRequests.get(id);
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    const updated: ServiceRequestRecord = {
      ...existing,
      status: patch.status ?? existing.status,
      archivedAt:
        patch.archived === true
          ? (existing.archivedAt ?? nowIso)
          : patch.archived === false
            ? null
            : existing.archivedAt,
      updatedAt: nowIso,
    };

    if (patch.officerNotes !== undefined) {
      const trimmedNotes = patch.officerNotes.trim();
      if (trimmedNotes) updated.officerNotes = trimmedNotes;
      else delete updated.officerNotes;
    }

    if (patch.assignedTo !== undefined) {
      const trimmedAssignee = patch.assignedTo.trim();
      if (trimmedAssignee) updated.assignedTo = trimmedAssignee;
      else delete updated.assignedTo;
    }

    memoryRequests.set(id, updated);
    return { ...updated };
  }

  const db = firebaseAdmin.firestore();
  const { FieldValue } = firebaseAdmin.firestore;
  const ref = db.collection('serviceRequests').doc(id);
  const snapshot = await ref.get();
  if (!snapshot.exists) return null;

  const existingData = snapshot.data() as Record<string, unknown>;
  const updates: Record<string, unknown> = {
    updatedAt: FieldValue.serverTimestamp(),
  };

  if (patch.status !== undefined) {
    updates.status = patch.status;
  }
  if (patch.archived !== undefined) {
    updates.archivedAt = patch.archived
      ? (toIsoString(existingData.archivedAt) ? existingData.archivedAt : FieldValue.serverTimestamp())
      : null;
  }
  if (patch.officerNotes !== undefined) {
    const trimmedNotes = patch.officerNotes.trim();
    updates.officerNotes = trimmedNotes ? trimmedNotes : FieldValue.delete();
  }
  if (patch.assignedTo !== undefined) {
    const trimmedAssignee = patch.assignedTo.trim();
    updates.assignedTo = trimmedAssignee ? trimmedAssignee : FieldValue.delete();
  }

  await ref.update(updates);
  const updatedSnap = await ref.get();
  return normalizeRecord(updatedSnap.id, updatedSnap.data() as Record<string, unknown>);
}

export async function updateServiceRequestStatus(
  id: string,
  status: ServiceRequestStatus
): Promise<ServiceRequestRecord | null> {
  return updateServiceRequest(id, { status });
}

export async function deleteServiceRequest(
  id: string
): Promise<{ deleted: true } | { error: 'not_found' | 'not_archived' }> {
  if (useMemoryStore()) {
    const existing = memoryRequests.get(id);
    if (!existing) return { error: 'not_found' };
    if (!existing.archivedAt) return { error: 'not_archived' };
    memoryRequests.delete(id);
    return { deleted: true };
  }

  const db = firebaseAdmin.firestore();
  const ref = db.collection('serviceRequests').doc(id);
  const snapshot = await ref.get();
  if (!snapshot.exists) return { error: 'not_found' };

  const normalized = normalizeRecord(snapshot.id, snapshot.data() as Record<string, unknown>);
  if (!normalized.archivedAt) return { error: 'not_archived' };

  await ref.delete();
  return { deleted: true };
}

export function resetServiceRequestStore(): void {
  memoryRequests.clear();
  memoryCounter = 0;
}

export function seedServiceRequests(
  records: (Omit<ServiceRequestRecord, 'archivedAt'> & { archivedAt?: string | null })[]
): void {
  for (const record of records) {
    memoryRequests.set(record.id, {
      ...record,
      archivedAt: record.archivedAt ?? null,
    });
  }
}
