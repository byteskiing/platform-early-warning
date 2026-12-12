import type {
  BindingImportPreview, PointBindingInput, PointRequirements, PointTagChoice,
} from '../../providers/generated/early-warning-api-client';
import { platformFetch } from '../../providers/platformSession';
import { platformBindings } from '../../providers/platformScreens';
import { getGatewayUrl } from '../../providers/runtimeConfig';
import { pointScopePath, type PointScope } from './configurationModel';

export interface PointBindingAccess {
  requirements(signal?: AbortSignal): Promise<PointRequirements>;
  tags(referenceKey: string, query: string | undefined, signal?: AbortSignal): Promise<PointTagChoice[]>;
  previewPoint(input: PointBindingInput, signal?: AbortSignal): Promise<BindingImportPreview>;
  templateUrl(referenceKeys?: readonly string[]): string;
  preview(file: File): Promise<BindingImportPreview>;
}

/**
 * Point access for one scope. Draft points are addressed by the draft id, so a
 * published screen can bind the next batch before it is live; the live version
 * is read without one. Applying a staged batch is shared by both scopes.
 *
 * Access is built while the draft may still be loading, so creating it never
 * fails; a draft call without a draft id is rejected when it is made.
 */
export function pointBindings(
  screenId: string,
  scope: PointScope,
  draftId: string | undefined,
  request: typeof fetch = platformFetch,
): PointBindingAccess {
  const client = platformBindings(request);
  const current = () => {
    if (!draftId) throw new Error('未找到驾驶舱场景草稿');
    return draftId;
  };
  const templateUrl = (referenceKeys?: readonly string[]) => {
    const query = new URLSearchParams();
    for (const key of referenceKeys ?? []) if (key) query.append('referenceKey', key);
    const suffix = query.toString();
    return getGatewayUrl() + pointScopePath(screenId, scope, scope === 'draft' ? current() : draftId, `/template${suffix ? `?${suffix}` : ''}`);
  };
  if (scope === 'draft') {
    return {
      requirements: (signal) => client.draftRequirements(screenId, current(), signal),
      tags: (referenceKey, query, signal) => client.draftPointTags(screenId, current(), referenceKey, query, signal),
      previewPoint: (input, signal) => client.previewDraftPoint(screenId, current(), input, signal),
      templateUrl,
      preview: (file) => client.previewDraft(screenId, current(), { data: file, fileName: file.name }),
    };
  }
  return {
    requirements: (signal) => client.requirements(screenId, signal),
    tags: (referenceKey, query, signal) => client.tags(screenId, referenceKey, query, signal),
    previewPoint: (input, signal) => client.previewPoint(screenId, input, signal),
    templateUrl,
    preview: (file) => client.preview(screenId, { data: file, fileName: file.name }),
  };
}

/** Raw binary download of the OPC import workbook; the typed client would read it as text. */
export function downloadPointTemplate(url: string, request: typeof fetch = platformFetch, signal?: AbortSignal): Promise<Response> {
  return request(url, { signal });
}
