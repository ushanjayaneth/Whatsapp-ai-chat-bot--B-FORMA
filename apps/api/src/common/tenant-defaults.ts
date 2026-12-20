import type { Tx } from '../prisma/prisma.service';

export const MOCK_CONNECTION_NAME = 'Mock AI (simulated)';

/**
 * What every new business starts with. Call inside `withTenant(tenantId, …)`.
 * A simulated AI connection is assigned to the sales agent so the product works end to end before any real API key
 * is added. It is clearly labelled in the UI; replace it in Settings → AI.
 *
 * `tenantId` is passed (and used in every where/create) even though row level security would scope these queries: a
 * superuser connection, such as the single user of the in-process test database, bypasses RLS, and a lookup that relied
 * on it would find another business's rows.
 */
export async function provisionTenantDefaults(tx: Tx, tenantId: string): Promise<void> {
  const existing = await tx.aiProvider.findFirst({ where: { tenantId, name: MOCK_CONNECTION_NAME }, select: { id: true } });
  const providerId =
    existing?.id ??
    (await tx.aiProvider.create({ data: { tenantId, provider: 'MOCK', name: MOCK_CONNECTION_NAME, defaultModel: 'mock-sales-agent-1' }, select: { id: true } })).id;
  const assigned = await tx.aiModuleAssignment.findFirst({ where: { tenantId, module: 'SALES_AGENT' }, select: { id: true } });
  if (!assigned) await tx.aiModuleAssignment.create({ data: { tenantId, module: 'SALES_AGENT', providerId } });
}
