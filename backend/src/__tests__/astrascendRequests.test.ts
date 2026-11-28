import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import {
  resetServiceRequestStore,
  seedServiceRequests,
} from '../services/serviceRequestService.js';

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

describe('ASTRAscend Officer Service Requests API', () => {
  beforeEach(() => {
    resetServiceRequestStore();
    seedServiceRequests([
      {
        id: 'req-older',
        referenceNumber: 'ASC-2026-000001',
        service: 'upshift',
        status: 'pending',
        submissionSource: 'website',
        requester: {
          fullName: 'Maria Santos',
          email: 'maria@example.edu.ph',
          organization: 'CS Society',
          type: 'campus_organization',
        },
        details: {
          learningSupportType: 'workshop',
          topic: 'React Testing Workshop',
          goal: 'Prepare juniors for capstone.',
        },
        submittedAt: '2026-11-20T08:00:00.000Z',
        updatedAt: '2026-11-20T08:00:00.000Z',
      },
      {
        id: 'req-newer',
        referenceNumber: 'ASC-2026-000002',
        service: 'makeform',
        status: 'in_review',
        submissionSource: 'website',
        requester: {
          fullName: 'Paolo Lim',
          email: 'paolo@example.edu.ph',
          type: 'student',
        },
        details: {
          serviceType: 'website',
          title: 'Org Event Portal',
          supportNeeded: 'Frontend + API',
          beneficiaries: '500 students',
        },
        submittedAt: '2026-11-25T10:00:00.000Z',
        updatedAt: '2026-11-25T10:00:00.000Z',
      },
    ]);
  });

  it('rejects unauthenticated and non-officer callers', async () => {
    expect((await request(app).get('/astrascend/requests')).status).toBe(401);
    expect(
      (
        await request(app)
          .patch('/astrascend/requests/req-older/status')
          .send({ status: 'approved' })
      ).status
    ).toBe(401);

    expect(
      (
        await request(app)
          .get('/astrascend/requests')
          .set('x-test-user', memberHeader)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch('/astrascend/requests/req-older/status')
          .set('x-test-user', memberHeader)
          .send({ status: 'approved' })
      ).status
    ).toBe(403);
  });

  it('lists submitted service requests newest-first for officers', async () => {
    const res = await request(app)
      .get('/astrascend/requests')
      .set('x-test-user', officerHeader);

    expect(res.status).toBe(200);
    expect(res.body.requests).toHaveLength(2);
    expect(res.body.requests.map((r: { id: string }) => r.id)).toEqual([
      'req-newer',
      'req-older',
    ]);
  });

  it('updates request status and validates inputs and missing IDs', async () => {
    const invalidRes = await request(app)
      .patch('/astrascend/requests/req-older/status')
      .set('x-test-user', officerHeader)
      .send({ status: 'invalid-status' });
    expect(invalidRes.status).toBe(400);

    const missingRes = await request(app)
      .patch('/astrascend/requests/does-not-exist/status')
      .set('x-test-user', officerHeader)
      .send({ status: 'approved' });
    expect(missingRes.status).toBe(404);

    const okRes = await request(app)
      .patch('/astrascend/requests/req-older/status')
      .set('x-test-user', officerHeader)
      .send({ status: 'approved' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.request.status).toBe('approved');
  });

  it('saves officer notes, assigned lead, archives/restores, and enforces guarded deletion', async () => {
    // Unarchived request cannot be permanently deleted
    const conflictRes = await request(app)
      .delete('/astrascend/requests/req-older')
      .set('x-test-user', officerHeader);
    expect(conflictRes.status).toBe(409);

    // Non-officer cannot update or delete
    expect(
      (
        await request(app)
          .patch('/astrascend/requests/req-older')
          .set('x-test-user', memberHeader)
          .send({ assignedTo: 'Iris' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete('/astrascend/requests/req-older')
          .set('x-test-user', memberHeader)
      ).status
    ).toBe(403);

    // Update notes, assignee, status, and archive
    const patchRes = await request(app)
      .patch('/astrascend/requests/req-older')
      .set('x-test-user', officerHeader)
      .send({
        status: 'in_review',
        assignedTo: 'Officer Santos',
        officerNotes: 'Confirmed projector and speakers with CS Society.',
        archived: true,
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.request.status).toBe('in_review');
    expect(patchRes.body.request.assignedTo).toBe('Officer Santos');
    expect(patchRes.body.request.officerNotes).toBe(
      'Confirmed projector and speakers with CS Society.'
    );
    expect(patchRes.body.request.archivedAt).toBeTruthy();

    // Restore from archive then re-archive and delete permanently
    const restoreRes = await request(app)
      .patch('/astrascend/requests/req-older')
      .set('x-test-user', officerHeader)
      .send({ archived: false });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.request.archivedAt).toBeNull();

    await request(app)
      .patch('/astrascend/requests/req-older')
      .set('x-test-user', officerHeader)
      .send({ archived: true });

    const deleteRes = await request(app)
      .delete('/astrascend/requests/req-older')
      .set('x-test-user', officerHeader);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body).toEqual({ deleted: true, id: 'req-older' });

    const listRes = await request(app)
      .get('/astrascend/requests')
      .set('x-test-user', officerHeader);
    expect(listRes.body.requests.map((r: { id: string }) => r.id)).toEqual(['req-newer']);
  });
});
