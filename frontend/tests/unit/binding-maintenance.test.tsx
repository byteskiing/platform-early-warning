import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import OpcBindingsPage, { ScreenBindings } from '@/pages/OpcBindingsPage';
import type { BindingImportReceipt, PointRequirements } from '@/providers/generated/early-warning-api-client';

const requirements: PointRequirements = {
  bindingRevision: 'v1', sections: { unit: '单元参数', factory: '全厂总览', details: '设备详情' },
  rows: [
    { referenceKey: 'gasifier', currentTagId: 101, label: '气化炉温度', currentTagName: 'TC101', status: 'bound',
      section: 'unit', usedSections: ['unit', 'details'], sceneKeys: ['R1201'] },
    { referenceKey: 'load', label: '全厂负荷', status: 'unbound', section: 'factory', usedSections: ['factory'], sceneKeys: ['factory'] },
    { referenceKey: 'drive', label: '驱动电流', status: 'tag_inactive', section: 'factory', usedSections: ['factory'] },
    { parameterKey: 'GASIFIER_PRESSURE', status: 'parameter_missing', section: 'unit', sceneKeys: ['R1201'] },
    { parameterKey: 'SCRUBBER_LEVEL', status: 'scene_unbound', section: 'unit', sceneKeys: ['T1301'] },
    { parameterKey: 'SYNGAS_OUTPUT', status: 'scene_unbound', section: 'unit', usedSections: ['unit'], sceneKeys: ['T1301'] },
  ],
};

function render(search: string, batch?: BindingImportReceipt, inventory = requirements) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(['early-warning-binding-requirements', 'site1'], inventory);
  if (batch) client.setQueryData(['early-warning-binding-batch', 'site1', batch.batchId], batch);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/screens/site1' + search]}>
        <Routes><Route path="/screens/:screenId" element={<OpcBindingsPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('binding maintenance links', () => {
  it('opens the chosen section with the shared parameter and its current Tag', () => {
    const html = render('?section=details&status=bound&pq=TC101');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('href="/screens/site1?section=unit&amp;status=bound&amp;pq=TC101"');
    expect(html).toContain('href="/screens/site1?status=bound&amp;pq=TC101"');
    expect(html).toContain('气化炉温度');
    expect(html).toContain('TC101');
    expect(html).not.toContain('全厂负荷');
  });
  it('shows shared points once in the full list and describes the unselected export scope', () => {
    const html = render('');
    expect(html.split('scope="row"').filter((row) => row.includes('>气化炉温度</'))).toHaveLength(1);
    expect(html).toContain('导出全部点位表（Excel）');
  });
  it('combines the section and status in shared links', () => {
    const pending = render('?section=factory&status=unbound');
    expect(pending).toContain('全厂负荷');
    expect(pending).not.toContain('驱动电流');
    const issues = render('?section=factory&status=issue');
    expect(issues).toContain('驱动电流');
    expect(issues).not.toContain('全厂负荷');
  });
  it('distinguishes unmapped scenes and missing template keys from actual point issues', () => {
    expect(render('')).toContain('映射 1 个场景（影响 2 项）');
    const missing = render('?status=parameter_missing');
    expect(missing).toContain('GASIFIER_PRESSURE');
    expect(missing).not.toContain('SYNGAS_OUTPUT');
    const unmapped = render('?status=scene_unbound');
    expect(unmapped).toContain('SCRUBBER_LEVEL');
    expect(unmapped).toContain('SYNGAS_OUTPUT');
    expect(unmapped).not.toContain('GASIFIER_PRESSURE');
    const issues = render('?status=issue');
    expect(issues).toContain('驱动电流');
    expect(issues).not.toContain('SYNGAS_OUTPUT');
    expect(issues).not.toContain('GASIFIER_PRESSURE');
  });
  it('shows only parameters used by the selected scene and combines it with status', () => {
    const points = render('?tab=bindings&scene=R1201');
    expect(points).toContain('气化炉温度');
    expect(points).toContain('GASIFIER_PRESSURE');
    expect(points).not.toContain('全厂负荷');
    const pending = render('?tab=bindings&scene=factory&status=unbound');
    expect(pending).toContain('全厂负荷');
    expect(pending).not.toContain('气化炉温度');
    expect(pending).not.toContain('GASIFIER_PRESSURE');
  });
  it('opens an applied receipt with only the reverse preview action', () => {
    const html = render('?batch=recent', { batchId: 'recent', status: 'applied', rows: [
      { parameterKey: 'GASIFIER_TEMP', currentTagName: 'TC101', targetTagName: 'TC102' },
    ] });
    expect(html).toContain('TC102');
    expect(html).toContain('预览回退');
    expect(html).not.toContain('应用绑定');
  });
  it('drops the previous apply action when its batch leaves the URL', () => {
    const previous = { batchId: 'previous', status: 'previewed' };
    expect(render('?batch=previous', previous)).toContain('应用绑定');
    expect(render('', previous)).not.toContain('应用绑定');
    expect(render('?batch=other', previous)).not.toContain('应用绑定');
    expect(render('?batch=previous', { ...previous, status: 'expired' })).not.toContain('应用绑定');
  });
  it('supports bound status filter, search query parameter, and scene configuration action', () => {
    const bound = render('?status=bound');
    expect(bound).toContain('气化炉温度');
    expect(bound).not.toContain('全厂负荷');
    expect(bound).not.toContain('SYNGAS_OUTPUT');

    const searched = render('?pq=SYNGAS');
    expect(searched).toContain('SYNGAS_OUTPUT');
    expect(searched).toContain('映射场景');
    expect(searched).not.toContain('气化炉温度');
  });
  it('renders multi-select checkboxes for bindable rows and disables unconfigured rows', () => {
    const html = render('');
    expect(html).toContain('全选本页可导出点位');
    expect(html).toContain('选择点位 气化炉温度');
    expect(html).toContain('不可选择 SYNGAS_OUTPUT');
  });
  it('restores the requested page after filtering and counts every matching point', () => {
    const rows = Array.from({ length: 24 }, (_, index) => ({
      referenceKey: 'point-' + index, label: '测点 ' + (101 + index), status: 'bound',
      section: index < 12 ? 'unit' : 'factory',
    }));
    const html = render('?section=factory&page=2&pageSize=10', undefined, { ...requirements, rows });
    expect(html).toContain('11–12 / 共 12 项');
    expect(html).toContain('测点 123');
    expect(html).not.toContain('测点 113');
    expect(html).toContain('href="/screens/site1?section=unit&amp;pageSize=10"');
  });
  it('shows the last valid page when the requested page exceeds the available matches', () => {
    const html = render('?scene=R1201&page=9');
    expect(html).toContain('1–2 / 共 2 项');
    expect(html).toContain('气化炉温度');
    expect(html).not.toContain('没有匹配的点位');
  });
});

describe('shell-hosted embedded configuration', () => {
  function renderEmbedded(search: string) {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    client.setQueryData(['early-warning-binding-requirements', 'site1'], requirements);
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/early-warning' + search]}>
          <ScreenBindings
            screenId="site1"
            screenName="全厂驾驶舱"
            cockpitHref="https://platform.test/early-warning/screens/site1?list=q%3D"
            onBack={() => undefined}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it('renders the directory back action, the screen name, and the cockpit handoff', () => {
    const html = renderEmbedded('?screen=site1');
    expect(html).toContain('驾驶舱数据配置 · 全厂驾驶舱');
    expect(html).toContain('>返回<');
    expect(html).toContain('打开驾驶舱');
    expect(html).toContain('href="https://platform.test/early-warning/screens/site1?list=q%3D"');
    expect(html).not.toContain('返回驾驶舱');
  });

  it('keeps the route-mode handoff when no back action is supplied', () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    client.setQueryData(['early-warning-binding-requirements', 'site1'], requirements);
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/early-warning?screen=site1&tab=bindings']}>
          <ScreenBindings screenId="site1" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(html).toContain('驾驶舱数据配置');
    expect(html).toContain('返回驾驶舱');
    expect(html).not.toContain('打开驾驶舱');
  });
});
