import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import {
  memorySeedPerks,
  resetPerkRepository,
  seedPerks,
} from '../repositories/perkRepository.js';

const officerHeader = JSON.stringify({
  uid: 'officer-uid-1',
  srCode: '23-90003',
  role: 'officer',
});

const memberHeader = JSON.stringify({
  uid: 'member-uid-1',
  srCode: '24-90001',
  role: 'member',
});

const validPerkPayload = {
  title: 'ASTRA Hoodie',
  partnerName: 'ASTRA Merch',
  pointsCost: 250,
  stock: 15,
  validityDays: 45,
  instructions: 'Present voucher at the ASTRA booth.',
  isActive: true,
  category: 'merch',
  eyebrow: 'Limited Drop',
  headline: 'ASTRA Hoodie',
  subline: 'Official AY 2026-2027 edition',
  description: 'Heavyweight cotton hoodie for active members.',
  bannerLabel: 'MERCH DROP',
  claimLimit: 1,
  featured: true,
  imageUrl: 'https://cdn.example.com/perks/hoodie.png',
};

describe('Officer Perks Management API', () => {
  beforeEach(() => {
    resetPerkRepository();
    seedPerks(memorySeedPerks);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const listRes = await request(app).get('/perks/manage');
    expect(listRes.status).toBe(401);

    const createRes = await request(app).post('/perks').send(validPerkPayload);
    expect(createRes.status).toBe(401);
  });

  it('rejects non-officer members with 403', async () => {
    const listRes = await request(app)
      .get('/perks/manage')
      .set('x-test-user', memberHeader);
    expect(listRes.status).toBe(403);

    const createRes = await request(app)
      .post('/perks')
      .set('x-test-user', memberHeader)
      .send(validPerkPayload);
    expect(createRes.status).toBe(403);

    const updateRes = await request(app)
      .put('/perks/cold-brew')
      .set('x-test-user', memberHeader)
      .send(validPerkPayload);
    expect(updateRes.status).toBe(403);

    const deleteRes = await request(app)
      .delete('/perks/cold-brew')
      .set('x-test-user', memberHeader);
    expect(deleteRes.status).toBe(403);
  });

  it('creates a perk with HTTPS or base64 imageUrl and exposes it in manage and member listings', async () => {
    const createRes = await request(app)
      .post('/perks')
      .set('x-test-user', officerHeader)
      .send(validPerkPayload);

    expect(createRes.status).toBe(201);
    expect(createRes.body.perk).toMatchObject({
      title: 'ASTRA Hoodie',
      partnerName: 'ASTRA Merch',
      pointsCost: 250,
      imageUrl: 'https://cdn.example.com/perks/hoodie.png',
      featured: true,
    });
    expect(createRes.body.perk.id).toBeTruthy();

    const dataUriRes = await request(app)
      .post('/perks')
      .set('x-test-user', officerHeader)
      .send({
        ...validPerkPayload,
        title: 'ASTRA Sticker',
        imageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
      });
    expect(dataUriRes.status).toBe(201);

    const manageRes = await request(app)
      .get('/perks/manage')
      .set('x-test-user', officerHeader);
    expect(manageRes.status).toBe(200);
    expect(manageRes.body.perks.some((p: { title: string }) => p.title === 'ASTRA Hoodie')).toBe(true);

    const publicRes = await request(app)
      .get('/perks')
      .set('x-test-user', memberHeader);
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.perks.some((p: { title: string }) => p.title === 'ASTRA Hoodie')).toBe(true);
  });

  it('rejects unsafe imageUrl schemes and invalid price/stock values', async () => {
    const xssRes = await request(app)
      .post('/perks')
      .set('x-test-user', officerHeader)
      .send({ ...validPerkPayload, imageUrl: 'javascript:alert(1)' });
    expect(xssRes.status).toBe(400);

    const svgRes = await request(app)
      .post('/perks')
      .set('x-test-user', officerHeader)
      .send({ ...validPerkPayload, imageUrl: 'data:image/svg+xml;base64,PHN2Zz4=' });
    expect(svgRes.status).toBe(400);

    const priceRes = await request(app)
      .post('/perks')
      .set('x-test-user', officerHeader)
      .send({ ...validPerkPayload, pointsCost: 0 });
    expect(priceRes.status).toBe(400);
  });

  it('updates a perk and hides deactivated perks from GET /perks while keeping them in GET /perks/manage', async () => {
    const updateRes = await request(app)
      .put('/perks/cold-brew')
      .set('x-test-user', officerHeader)
      .send({
        ...validPerkPayload,
        title: 'Iced Cold Brew',
        pointsCost: 300,
        isActive: false,
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.perk).toMatchObject({
      id: 'cold-brew',
      title: 'Iced Cold Brew',
      pointsCost: 300,
      isActive: false,
    });

    const manageRes = await request(app)
      .get('/perks/manage')
      .set('x-test-user', officerHeader);
    expect(
      manageRes.body.perks.find((p: { id: string }) => p.id === 'cold-brew')
    ).toBeTruthy();

    const publicRes = await request(app)
      .get('/perks')
      .set('x-test-user', memberHeader);
    expect(
      publicRes.body.perks.find((p: { id: string }) => p.id === 'cold-brew')
    ).toBeUndefined();

    const missingRes = await request(app)
      .put('/perks/does-not-exist')
      .set('x-test-user', officerHeader)
      .send(validPerkPayload);
    expect(missingRes.status).toBe(404);
  });

  it('deletes a perk and returns 404 when already deleted', async () => {
    const delRes = await request(app)
      .delete('/perks/pastry')
      .set('x-test-user', officerHeader);
    expect(delRes.status).toBe(200);
    expect(delRes.body).toEqual({ deleted: true, id: 'pastry' });

    const repeatRes = await request(app)
      .delete('/perks/pastry')
      .set('x-test-user', officerHeader);
    expect(repeatRes.status).toBe(404);
  });
});
