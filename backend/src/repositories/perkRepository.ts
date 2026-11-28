import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { firebaseAdmin } from '../lib/firebase.js';
import { storedDate } from '../lib/storedDate.js';

export type PerkCategory = 'discount' | 'merch' | 'workshop' | 'food';

export interface Perk {
  id: string;
  partnerName: string;
  title: string;
  pointsCost: number;
  isActive: boolean;
  stock: number | null;
  availableFrom?: Date;
  availableUntil?: Date;
  validityDays: number;
  instructions: string;
  category?: PerkCategory;
  eyebrow?: string;
  headline?: string;
  subline?: string;
  description?: string;
  bannerLabel?: string;
  claimLimit?: number;
  featured?: boolean;
  imageUrl?: string | null;
}

export type CreatePerkInput = Omit<Perk, 'id'>;
export type UpdatePerkInput = Partial<CreatePerkInput>;

export interface PerkRepository {
  listActive(now?: Date): Promise<Perk[]>;
  listAll(): Promise<Perk[]>;
  getById(id: string): Promise<Perk | null>;
  create(input: CreatePerkInput): Promise<Perk>;
  update(id: string, input: UpdatePerkInput): Promise<Perk | null>;
  delete(id: string): Promise<boolean>;
  decrementStock(id: string): Promise<boolean>;
  clear(): void;
}

function optionalStoredDate(value: unknown): Date | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  return storedDate(value);
}

function normalizePerk(perk: Perk): Perk {
  return {
    ...perk,
    availableFrom: optionalStoredDate(perk.availableFrom),
    availableUntil: optionalStoredDate(perk.availableUntil),
    imageUrl: perk.imageUrl ?? null,
  };
}

function toFirestoreData(input: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

export class InMemoryPerkRepository implements PerkRepository {
  private readonly perks = new Map<string, Perk>();

  constructor(seed = false) {
    if (seed) {
      for (const perk of memorySeedPerks) this.perks.set(perk.id, normalizePerk(perk));
    }
  }

  async listActive(now = new Date()): Promise<Perk[]> {
    return [...this.perks.values()].filter((perk) => {
      if (!perk.isActive) return false;
      if (perk.availableFrom && perk.availableFrom > now) return false;
      if (perk.availableUntil && perk.availableUntil < now) return false;
      if (perk.stock === 0) return false;
      return true;
    });
  }

  async listAll(): Promise<Perk[]> {
    return [...this.perks.values()].map(normalizePerk);
  }

  async getById(id: string): Promise<Perk | null> {
    const perk = this.perks.get(id);
    return perk ? normalizePerk(perk) : null;
  }

  async create(input: CreatePerkInput): Promise<Perk> {
    const id = `perk-${randomUUID().slice(0, 8)}`;
    const stored = normalizePerk({ id, ...input });
    this.perks.set(id, stored);
    return normalizePerk(stored);
  }

  async update(id: string, input: UpdatePerkInput): Promise<Perk | null> {
    const existing = this.perks.get(id);
    if (!existing) return null;
    const updated = normalizePerk({ ...existing, ...input, id });
    this.perks.set(id, updated);
    return normalizePerk(updated);
  }

  async delete(id: string): Promise<boolean> {
    return this.perks.delete(id);
  }

  async decrementStock(id: string): Promise<boolean> {
    const perk = this.perks.get(id);
    if (!perk) return false;
    if (perk.stock === null) return true;
    if (perk.stock <= 0) return false;
    perk.stock -= 1;
    return true;
  }

  clear(): void {
    this.perks.clear();
  }

  snapshot(): Perk[] {
    return [...this.perks.values()].map(normalizePerk);
  }

  restore(perks: Perk[]): void {
    this.perks.clear();
    for (const perk of perks) this.perks.set(perk.id, normalizePerk(perk));
  }

  seed(perks: Perk[]): void {
    for (const perk of perks) this.perks.set(perk.id, normalizePerk(perk));
  }
}

export class FirestorePerkRepository implements PerkRepository {
  private readonly collection = firebaseAdmin.firestore().collection('perks');

  async listActive(now = new Date()): Promise<Perk[]> {
    const snapshot = await this.collection
      .where('isActive', '==', true)
      .get();
    return snapshot.docs
      .map((doc) => normalizePerk({ id: doc.id, ...doc.data() } as Perk))
      .filter((perk) => {
        if (perk.availableFrom && perk.availableFrom > now) return false;
        if (perk.availableUntil && perk.availableUntil < now) return false;
        if (perk.stock === 0) return false;
        return true;
      });
  }

  async listAll(): Promise<Perk[]> {
    const snapshot = await this.collection.get();
    return snapshot.docs.map((doc) =>
      normalizePerk({ id: doc.id, ...doc.data() } as Perk)
    );
  }

  async getById(id: string): Promise<Perk | null> {
    const snapshot = await this.collection.doc(id).get();
    if (!snapshot.exists) return null;
    return normalizePerk({ id: snapshot.id, ...snapshot.data() } as Perk);
  }

  async create(input: CreatePerkInput): Promise<Perk> {
    const ref = this.collection.doc();
    const payload = toFirestoreData({
      ...input,
      availableFrom: input.availableFrom ?? null,
      availableUntil: input.availableUntil ?? null,
    });
    await ref.set(payload);
    return normalizePerk({ id: ref.id, ...input });
  }

  async update(id: string, input: UpdatePerkInput): Promise<Perk | null> {
    const ref = this.collection.doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) return null;
    const payload = toFirestoreData({
      ...input,
      ...(Object.prototype.hasOwnProperty.call(input, 'availableFrom')
        ? { availableFrom: input.availableFrom ?? null }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(input, 'availableUntil')
        ? { availableUntil: input.availableUntil ?? null }
        : {}),
    });
    await ref.set(payload, { merge: true });
    const updated = await ref.get();
    return normalizePerk({ id: updated.id, ...updated.data() } as Perk);
  }

  async delete(id: string): Promise<boolean> {
    const ref = this.collection.doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) return false;
    await ref.delete();
    return true;
  }

  async decrementStock(id: string): Promise<boolean> {
    const db = firebaseAdmin.firestore();
    return db.runTransaction(async (tx) => {
      const ref = this.collection.doc(id);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) return false;
      const perk = snapshot.data() as Perk;
      if (perk.stock === null) return true;
      if (perk.stock <= 0) return false;
      tx.update(ref, { stock: perk.stock - 1 });
      return true;
    });
  }

  clear(): void {
    throw new Error('Firestore perk repository cannot be cleared in application code');
  }
}

export const memorySeedPerks: Perk[] = [
  {
    id: 'cold-brew',
    partnerName: 'NexCafe',
    title: 'Free Cold Brew',
    pointsCost: 500,
    isActive: true,
    stock: 10,
    validityDays: 30,
    instructions: 'Present this voucher to a NexCafe partner.',
  },
  {
    id: 'pastry',
    partnerName: 'BeanBrew',
    title: '20% Off Pastry',
    pointsCost: 100,
    isActive: true,
    stock: null,
    validityDays: 14,
    instructions: 'Present this voucher to a BeanBrew partner.',
  },
];

export function createPerkRepository(): PerkRepository {
  if (env.NODE_ENV === 'test' || env.POINTS_LEDGER_STORAGE === 'memory') {
    return new InMemoryPerkRepository(env.NODE_ENV !== 'production');
  }
  return new FirestorePerkRepository();
}

export const perkRepository = createPerkRepository();

export function resetPerkRepository(): void {
  if (perkRepository instanceof InMemoryPerkRepository) {
    perkRepository.clear();
  }
}

export function seedPerks(perks: Perk[]): void {
  if (perkRepository instanceof InMemoryPerkRepository) {
    perkRepository.seed(perks);
  }
}
