import { useQuery } from '@tanstack/react-query';
import { platformFetch } from './platformSession';
import { getGatewayUrl } from './runtimeConfig';

interface VisibilityResult {
  roleAllowed?: boolean;
  visible?: boolean;
}

interface VisibilityResponse {
  validUntilUtc?: string;
  results?: VisibilityResult[];
}

export interface EarlyWarningSystemStatusAccess {
  allowed: boolean;
  validUntil: number;
}

export async function readEarlyWarningSystemStatusAccess(
  request: typeof fetch = platformFetch,
  signal?: AbortSignal,
): Promise<EarlyWarningSystemStatusAccess> {
  const url = `${getGatewayUrl().replace(/\/$/, '')}/api/v1/authorization/visibility`;
  const response = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      checks: [{ application: 'early-warning', resource: 'system', action: 'engineering' }],
    }),
    signal,
  });
  if (!response.ok) {
    throw new Error(`Authorization visibility request failed (${response.status})`);
  }
  const payload = (await response.json()) as VisibilityResponse;
  const deadline = payload.validUntilUtc ? Date.parse(payload.validUntilUtc) : NaN;
  const validUntil = Number.isFinite(deadline) ? deadline : Date.now() + 30_000;
  const decision = payload.results?.[0];
  const allowed = validUntil > Date.now() && (decision?.roleAllowed === true || decision?.visible === true);
  return { allowed, validUntil };
}

export function useEarlyWarningSystemStatusAccess(request?: typeof fetch) {
  const query = useQuery({
    queryKey: ['early-warning', 'system-status-access', Boolean(request)],
    queryFn: ({ signal }) => readEarlyWarningSystemStatusAccess(request, signal),
    staleTime: (q) => Math.max(0, (q.state.data?.validUntil ?? 0) - q.state.dataUpdatedAt),
    refetchInterval: (q) =>
      q.state.error ? 15_000 : Math.max(1_000, (q.state.data?.validUntil ?? 0) - Date.now()),
    retry: false,
  });

  const allowed = query.data?.allowed === true && query.data.validUntil > Date.now();
  return {
    allowed,
    pending: query.isPending,
    error: query.isError ? query.error : null,
  };
}
