import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ScreenSceneConfiguration } from '@/pages/ScreenSceneConfiguration';
import { publishedCoverage, uniqueCompleteTemplate } from '@/pages/sceneCoverage';
import type { ImportRequirement, SceneTemplateCoverage } from '@/providers/generated/early-warning-api-client';

const rows: ImportRequirement[] = [
  { sceneKeys: ['R1201'], parameterKey: 'TEMP', assetId: 1, templateId: 2, status: 'bound' },
  { sceneKeys: ['R1201'], parameterKey: 'FLOW', assetId: 1, templateId: 2, status: 'parameter_missing' },
  { sceneKeys: ['factory'], parameterKey: 'LOAD', status: 'scene_unbound' },
];
const coverage: SceneTemplateCoverage = {
  requiredParameterKeys: ['TEMP', 'FLOW'], templates: [
    { templateId: 2, missingParameterKeys: ['FLOW'], boundCount: 1 },
    { templateId: 3, missingParameterKeys: [], boundCount: 0 },
  ],
};

function render(props: { highlightScene?: string; unmappedOnly?: boolean }, inventory = rows) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(['early-warning-scene-configuration', 'site'], {
    draft: { draftId: 'draft', bindings: { scenes: [{ sceneKey: 'R1201', assetId: 1, parameterTemplateId: 2 }] } },
    options: {
      assets: [{ id: 1, name: '实际气化炉', path: 'GASIFIER-01' }],
      scenes: ['R1201', 'factory'], templates: [{ id: 2, name: '试点模板' }, { id: 3, name: '气化炉模板' }],
    },
  });
  client.setQueryData(['early-warning-template-coverage', 'site', 'R1201', 1], coverage);
  return renderToStaticMarkup(<QueryClientProvider client={client}>
    <ScreenSceneConfiguration screenId="site" requirements={inventory} onPublished={() => undefined}
      onShowAllScenes={() => undefined} onViewPoints={() => undefined} {...props} />
  </QueryClientProvider>);
}

describe('scene template coverage', () => {
  it('suggests only a single verified full match for the required scene keys', () => {
    expect(uniqueCompleteTemplate(coverage)).toBe(3);
    const full = { templateId: 4, missingParameterKeys: [] };
    expect(uniqueCompleteTemplate({ ...coverage, templates: [...coverage.templates!, full] })).toBeUndefined();
    expect(uniqueCompleteTemplate({ ...coverage, templates: [...coverage.templates!, { ...full, error: 'unauthorized' }] })).toBeUndefined();
    expect(uniqueCompleteTemplate({ ...coverage, templates: [coverage.templates![0]] })).toBeUndefined();
    expect(uniqueCompleteTemplate({ ...coverage, requiredParameterKeys: [] })).toBeUndefined();
  });

  it('separates covered keys from bound Tags and never reuses counts for another asset or template', () => {
    expect(publishedCoverage(rows.slice(0, 2), 1, 2)).toEqual({ total: 2, covered: 1, missing: ['FLOW'], bound: 1 });
    expect(publishedCoverage(rows.slice(0, 2), 8, 2)).toBeUndefined();
    expect(publishedCoverage(rows.slice(0, 2), 1, 3)).toBeUndefined();
    expect(publishedCoverage([{ ...rows[0], status: 'unauthorized' }], 1, 2)).toBeUndefined();
  });

  it('shows the missing keys and the precise Equipment editor without leaving the mapping', () => {
    const html = render({});
    expect(html).toContain('查看 1 个缺项');
    expect(html).toContain('FLOW');
    expect(html).toContain('parameter-catalog/2/edit');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('更换模板');
    expect(html).toContain('查看点位');
  });

  it('opens just the unresolved scenes from the pending task', () => {
    const html = render({ unmappedOnly: true });
    expect(html).toContain('factory 资产');
    expect(html).toContain('全部场景');
    expect(html).not.toContain('实际气化炉 · GASIFIER-01');
    expect(html).not.toContain('查看 1 个缺项');
  });

  it('opens the requested scene in edit mode with coverage from the candidate response', () => {
    const html = render({ highlightScene: 'R1201' }, []);
    expect(html).toContain('R1201 参数模板');
    expect(html).not.toContain('factory 资产');
    expect(html).toContain('查看 1 个缺项');
    expect(html).toMatch(/<details[^>]*open=""/);
  });
});
