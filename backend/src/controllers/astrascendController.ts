import { Request, Response } from 'express';
import { z } from 'zod';
import {
  createServiceRequest,
  deleteServiceRequest,
  listServiceRequests,
  updateServiceRequest,
  updateServiceRequestStatus,
} from '../services/serviceRequestService.js';
import { serviceRequestSchema } from '../lib/serviceRequestSchema.js';

const requestIdSchema = z.string().trim().min(1).max(128);
const statusEnum = z.enum(['pending', 'in_review', 'approved', 'completed', 'declined']);
const statusUpdateSchema = z.object({
  status: statusEnum,
});
const updateServiceRequestSchema = z
  .object({
    status: statusEnum.optional(),
    archived: z.boolean().optional(),
    officerNotes: z.string().max(2000).optional(),
    assignedTo: z.string().max(120).optional(),
  })
  .refine(
    (val) =>
      val.status !== undefined ||
      val.archived !== undefined ||
      val.officerNotes !== undefined ||
      val.assignedTo !== undefined,
    { message: 'At least one update field is required' }
  );

export async function getOpportunitiesStub(
  _req: Request,
  res: Response
): Promise<void> {
  res.status(200).json({ opportunities: [] });
}

export async function submitServiceRequest(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = serviceRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request', issues: parsed.error.issues });
    return;
  }

  try {
    const result = await createServiceRequest(parsed.data);
    res.status(201).json(result);
  } catch (err) {
    console.error('Failed to save request:', err);
    res.status(500).json({ error: 'Failed to save request' });
  }
}

export async function listServiceRequestsHandler(
  _req: Request,
  res: Response
): Promise<void> {
  try {
    const requests = await listServiceRequests();
    res.status(200).json({ requests });
  } catch (err) {
    console.error('[listServiceRequestsHandler] Failed to list requests:', err);
    res.status(500).json({ error: 'Failed to load service requests' });
  }
}

export async function updateServiceRequestStatusHandler(
  req: Request,
  res: Response
): Promise<void> {
  const idParsed = requestIdSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid request ID' });
    return;
  }
  const parsed = statusUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status', details: parsed.error.flatten() });
    return;
  }
  try {
    const updated = await updateServiceRequestStatus(idParsed.data, parsed.data.status);
    if (!updated) {
      res.status(404).json({ error: 'Service request not found' });
      return;
    }
    res.status(200).json({ request: updated });
  } catch (err) {
    console.error('[updateServiceRequestStatusHandler] Failed to update status:', err);
    res.status(500).json({ error: 'Failed to update service request status' });
  }
}

export async function updateServiceRequestHandler(
  req: Request,
  res: Response
): Promise<void> {
  const idParsed = requestIdSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid request ID' });
    return;
  }
  const parsed = updateServiceRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request update', details: parsed.error.flatten() });
    return;
  }
  try {
    const updated = await updateServiceRequest(idParsed.data, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Service request not found' });
      return;
    }
    res.status(200).json({ request: updated });
  } catch (err) {
    console.error('[updateServiceRequestHandler] Failed to update request:', err);
    res.status(500).json({ error: 'Failed to update service request' });
  }
}

export async function deleteServiceRequestHandler(
  req: Request,
  res: Response
): Promise<void> {
  const idParsed = requestIdSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid request ID' });
    return;
  }
  try {
    const result = await deleteServiceRequest(idParsed.data);
    if ('error' in result) {
      if (result.error === 'not_found') {
        res.status(404).json({ error: 'Service request not found' });
        return;
      }
      res.status(409).json({
        error: 'Archive this request before deleting it permanently',
      });
      return;
    }
    res.status(200).json({ deleted: true, id: idParsed.data });
  } catch (err) {
    console.error('[deleteServiceRequestHandler] Failed to delete request:', err);
    res.status(500).json({ error: 'Failed to delete service request' });
  }
}
