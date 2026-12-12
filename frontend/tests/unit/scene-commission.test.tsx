import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ScreenSceneConfiguration } from '@/pages/ScreenSceneConfiguration';
import { optionalParametersOf } from '@/pages/SceneCommissionDialog';
import type { SceneType } from '@/providers/generated/early-warning-api-client';

const gasifierType: SceneType = {
  typeNumber: 101, sceneTypeKey: 'gasifier', name: '气化炉', kind: 'equipment', parentTypes: ['gasification-unit'],
  parameters: [
    { parameterKey: 'GASIFIER_TEMP', name: '气化炉温度', required: true, unit: '°C' },
    { parameterKey: 'OXYGEN_COAL_RATIO', name: '氧煤比', required: false, unit: 'Nm³/m³' },
    { parameterKey: 'CARBON_CONVERSION', name: '碳转化率', required: false, unit: '%' },
  ],
};

describe('optionalParametersOf', () => {
  it('keeps only the non-required parameters of a scene type', () => {
    expect(optionalParametersOf(gasifierType).map((parameter) => parameter.parameterKey))
      .toEqual(['OXYGEN_COAL_RATIO', 'CARBON_CONVERSION']);
  });

  it('is empty for a missing type or a type without parameters', () => {
    expect(optionalParametersOf(undefined)).toEqual([]);
    expect(optionalParametersOf({ sceneTypeKey: 'lock-hopper', parameters: [] })).toEqual([]);
  });
});

describe('scene commission entry', () => {
  function renderPlanned() {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    client.setQueryData(['early-warning-scene-configuration', 'site'], {
      draft: {
        draftId: 'draft',
        bindings: {
          scenes: [{ sceneKey: 'S0019', assetId: 286, parameterTemplateId: 2 }],
          plan: {
            templateKey: 'coal-to-olefins', templateRevision: 'rev',
            instances: [{
              sceneInstanceId: 'id-19', sceneNumber: 19, sceneKey: 'S0019', sceneTypeKey: 'gasifier',
              displayName: '水煤浆气化炉', sortOrder: 8, inService: true, optionalParameters: [],
            }],
          },
        },
      },
      options: {
        scenes: ['S0019'],
        directory: [{
          sceneKey: 'S0019', sceneNumber: 19, numberLabel: 'S0019', sceneTypeKey: 'gasifier',
          typeNumber: 101, displayName: '水煤浆气化炉', sceneInstanceId: 'id-19', inService: true,
        }],
        assets: [{ id: 286, name: '气化炉', path: 'GASIFIER-01', assetNodeTypeCode: 'equipment' }],
        templates: [{ id: 2, name: '气化炉运行参数', targetAssetNodeTypeCode: 'equipment' }],
      },
    });
    return renderToStaticMarkup(<QueryClientProvider client={client}>
      <ScreenSceneConfiguration screenId="site" requirements={[]} onPublished={() => undefined}
        onShowAllScenes={() => undefined} onViewPoints={() => undefined} />
    </QueryClientProvider>);
  }

  it('offers the commission dialog for a planned instance', () => {
    const html = renderPlanned();
    expect(html).toContain('投用与参数');
    expect(html).toContain('S0019');
  });
});