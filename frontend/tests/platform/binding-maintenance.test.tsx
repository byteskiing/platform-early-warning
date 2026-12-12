import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PlatformMuiThemeBoundary } from '@designer-common/mui-theme';
import { PlatformThemeSettingsProvider } from '@designer-common/platform-theme-settings';
import OpcBindingsPage, { ScreenBindings } from '@/workspace/OpcBindingsPage';
import type { BindingImportReceipt, ImportRequirement, PointRequirements } from '@/providers/generated/early-warning-api-client';

const sections = { unit: '单元参数', factory: '全厂总览', details: '设备详情' };
const liveRows: ImportRequirement[] = [
  { referenceKey: 'gasifier', currentTagId: 101, label: '气化炉温度', currentTagName: 'TC101', status: 'bound',
    section: 'unit', usedSections: ['unit', 'details'], sceneKeys: ['R1201'] },
  { referenceKey: 'load', label: '全厂负荷', status: 'unbound', section: 'factory', usedSections: ['factory'], sceneKeys: ['factory'] },
  { referenceKey: 'drive', label: '驱动电流', status: 'tag_inactive', section: 'factory', usedSections: ['factory'] },
  { parameterKey: 'GASIFIER_PRESSURE', status: 'parameter_missing', section: 'unit', sceneKeys: ['R1201'] },
  { parameterKey: 'SCRUBBER_LEVEL', status: 'scene_unbound', section: 'unit', sceneKeys: ['T1301'] },
  { parameterKey: 'SYNGAS_OUTPUT', status: 'scene_unbound', section: 'unit', usedSections: ['unit'], sceneKeys: ['T1301'] },
];
const requirements: PointRequirements = { bindingRevision: 'v1', sections, rows: liveRows };
/** What `GET draft/{draftId}/opc-bindings/requirements` returns once a device is commissioned into the draft. */
const draftRequirements: PointRequirements = {
  bindingRevision: 'v2', sections,
  rows: [...liveRows, {
    referenceKey: 'venturi', label: '文丘里洗涤器差压', status: 'unbound',
    section: 'details', usedSections: ['details'], sceneKeys: ['X1301'],
  }],
};

interface Seed {
  /** The draft differs from the version that is live. */
  pending?: boolean;
  /** The screen has no live version yet. */
  unpublished?: boolean;
  /** Points of the draft scope. */
  draft?: PointRequirements;
  /** Points of the live scope. */
  live?: PointRequirements;
  batch?: BindingImportReceipt;
}

function seed(options: Seed) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(['early-warning-scene-configuration', 'site1'], {
    draft: { draftId: 'draft-9', bindings: { scenes: [] } },
    options: { scenes: [], assets: [], templates: [], directory: [] },
  });
  client.setQueryData(['early-warning-binding-versions', 'site1'], options.unpublished ? [] : [{
    version: 2, appliedBy: 1, appliedAt: '2026-12-12T08:00:00Z', draftId: options.pending ? 'draft-3' : 'draft-9',
  }]);
  client.setQueryData(['early-warning-binding-requirements', 'site1', 'active', 'active'], options.live ?? requirements);
  client.setQueryData(['early-warning-binding-requirements', 'site1', 'draft', 'draft-9'], options.draft ?? requirements);
  if (options.batch) client.setQueryData(['early-warning-binding-batch', 'site1', options.batch.batchId], options.batch);
  return client;
}

function themed(client: QueryClient, children: ReactNode) {
  return (
    <PlatformThemeSettingsProvider enableRemoteSync={false}>
      <PlatformMuiThemeBoundary applyCssBaseline={false}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </PlatformMuiThemeBoundary>
    </PlatformThemeSettingsProvider>
  );
}

function render(search: string, options: Seed = {}) {
  return renderToStaticMarkup(
    themed(seed(options),
      <MemoryRouter initialEntries={['/screens/site1' + search]}>
        <Routes><Route path="/screens/:screenId" element={<OpcBindingsPage />} /></Routes>
      </MemoryRouter>),
  );
}

const points = (search = '', options: Seed = {}) => render('?tab=points' + search, options);

describe('cockpit data configuration', () => {
  it('opens an in-sync screen on its points and names the live version', () => {
    const html = render('');
    expect(html).toContain('aria-label="当前点位绑定"');
    expect(html).toContain('生效版 v2');
    expect(html).toContain('气化炉温度');
  });

  it('opens a screen with unpublished changes on its instances and says so', () => {
    const html = render('', { pending: true, draft: draftRequirements });
    expect(html).toContain('role="tree"');
    expect(html).not.toContain('aria-label="当前点位绑定"');
    expect(html).toContain('草稿有未发布变更');
    expect(html).toContain('草稿待发布');
  });

  it('shows the four tabs in the order the work is done', () => {
    const html = render('');
    const order = ['场景实例', '参数与点位', '质检与发布', '版本'].map((label) => html.indexOf(label));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe('binding maintenance', () => {
  it('filters by Tag state and groups every other problem into issues', () => {
    const pending = points('&status=unbound');
    expect(pending).toContain('全厂负荷');
    expect(pending).not.toContain('驱动电流');
    const issues = points('&status=issue');
    expect(issues).toContain('驱动电流');
    expect(issues).toContain('GASIFIER_PRESSURE');
    expect(issues).toContain('SYNGAS_OUTPUT');
    expect(issues).not.toContain('全厂负荷');
    const bound = points('&status=bound');
    expect(bound).toContain('气化炉温度');
    expect(bound).not.toContain('SYNGAS_OUTPUT');
  });

  it('sends unresolved scenes and missing template keys to the instance instead of a Tag picker', () => {
    const searched = points('&pq=SYNGAS');
    expect(searched).toContain('SYNGAS_OUTPUT');
    expect(searched).toContain('配置实例');
    expect(searched).not.toContain('气化炉温度');
    const missing = points('&pq=GASIFIER_PRESSURE');
    expect(missing).toContain('查看模板');
  });

  it('narrows the list to one scene and combines it with the state', () => {
    const scene = points('&scene=R1201');
    expect(scene).toContain('气化炉温度');
    expect(scene).toContain('GASIFIER_PRESSURE');
    expect(scene).not.toContain('全厂负荷');
    const unbound = points('&scene=factory&status=unbound');
    expect(unbound).toContain('全厂负荷');
    expect(unbound).not.toContain('气化炉温度');
  });

  it('shows the points of an unpublished draft on a published screen, and can still read the live version', () => {
    const draft = points('', { pending: true, draft: draftRequirements });
    expect(draft).toContain('文丘里洗涤器差压');
    expect(draft).toContain('草稿');
    expect(draft).toContain('生效版 v2');
    const live = points('&scope=active', { pending: true, draft: draftRequirements });
    expect(live).not.toContain('文丘里洗涤器差压');
    expect(live).toContain('气化炉温度');
  });

  it('keeps a screen without a live version on its draft', () => {
    const unpublished = points('', { unpublished: true, draft: draftRequirements });
    expect(unpublished).toContain('草稿（未发布）');
    expect(unpublished).toContain('文丘里洗涤器差压');
    expect(points('&scope=active', { unpublished: true, draft: draftRequirements })).toContain('文丘里洗涤器差压');
  });

  it('renders export selection for bindable rows only', () => {
    const html = points();
    expect(html).toContain('全选本页可导出点位');
    expect(html).toContain('选择点位 气化炉温度');
    expect(html).toContain('不可选择 SYNGAS_OUTPUT');
    expect(html).toContain('导出全部点位表（Excel）');
  });

  it('restores the requested page after filtering', () => {
    const rows = Array.from({ length: 24 }, (_, index) => ({
      referenceKey: 'point-' + index, label: '测点 ' + (101 + index), status: 'bound',
    }));
    const html = points('&page=2&pageSize=10', { live: { bindingRevision: 'v3', sections, rows } });
    expect(html).toContain('11–20 / 共 24 项');
    expect(html).toContain('测点 111');
    expect(html).toContain('测点 120');
    expect(html).not.toContain('测点 110');
    expect(html).not.toContain('测点 121');
  });

  it('shows the last valid page when the requested page exceeds the matches', () => {
    const html = points('&scene=R1201&status=bound&page=9');
    expect(html).toContain('1–1 / 共 1 项');
    expect(html).toContain('气化炉温度');
    expect(html).not.toContain('没有匹配的点位');
  });

  it('opens an applied receipt with only the reverse preview action', () => {
    const html = points('&batch=recent', {
      batch: { batchId: 'recent', status: 'applied', rows: [{ parameterKey: 'GASIFIER_TEMP', currentTagName: 'TC101', targetTagName: 'TC102' }] },
    });
    expect(html).toContain('TC102');
    expect(html).toContain('预览回退');
    expect(html).not.toContain('应用绑定');
  });

  it('offers the apply action only for the batch named in the URL while it is still staged', () => {
    const staged = { batchId: 'previous', status: 'previewed' };
    expect(points('&batch=previous', { batch: staged })).toContain('应用绑定');
    expect(points('', { batch: staged })).not.toContain('应用绑定');
    expect(points('&batch=other', { batch: staged })).not.toContain('应用绑定');
    expect(points('&batch=previous', { batch: { ...staged, status: 'expired' } })).not.toContain('应用绑定');
  });

  it('keeps an unknown section query parameter selectable without crashing', () => {
    const html = points('&section=analysis');
    expect(html).toContain('画面分区');
    expect(html).toContain('analysis');
  });

  it('renders the scope tree beside the points table', () => {
    const html = points();
    expect(html).toContain('role="tree"');
    expect(html).toContain('aria-label="场景范围树"');
    expect(html).toContain('全部场景');
  });
});

describe('shell-hosted embedded configuration', () => {
  function renderEmbedded(options: Seed = {}) {
    return renderToStaticMarkup(
      themed(seed(options),
        <MemoryRouter initialEntries={['/early-warning?screen=site1']}>
          <ScreenBindings
            screenId="site1"
            screenName="全厂驾驶舱"
            cockpitHref="https://platform.test/early-warning/screens/site1?list=q%3D"
            onBack={() => undefined}
          />
        </MemoryRouter>),
    );
  }

  it('renders the directory back action, the screen name, its live version and the cockpit handoff', () => {
    const html = renderEmbedded();
    expect(html).toContain('驾驶舱数据配置');
    expect(html).toContain('全厂驾驶舱');
    expect(html).toContain('生效版 v2');
    expect(html).toContain('返回');
    expect(html).not.toContain('返回驾驶舱');
    expect(html).toContain('打开驾驶舱');
    expect(html).toContain('href="https://platform.test/early-warning/screens/site1?list=q%3D"');
  });

  it('keeps the route-mode handoff when no back action is supplied', () => {
    const html = render('?tab=points');
    expect(html).toContain('返回驾驶舱');
    expect(html).not.toContain('打开驾驶舱');
  });
});
