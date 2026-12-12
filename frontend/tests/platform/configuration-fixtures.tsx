import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlatformMuiThemeBoundary } from '@designer-common/mui-theme';
import { PlatformThemeSettingsProvider } from '@designer-common/platform-theme-settings';
import OpcBindingsPage from '@/workspace/OpcBindingsPage';
import type {
  BindingDraft, BindingVersion, ImportRequirement, SceneCheck, SceneConfigurationOptions, SceneDirectoryEntry,
  SceneTypeCatalog, ScreenBindings,
} from '@/providers/generated/early-warning-api-client';

export const screenId = 'site1';
export const bindingsPath = `/api/v1/early-warning/screens/${screenId}/bindings`;

/** v2 is live and was produced by an earlier draft, so the current draft has unpublished changes. */
export const liveVersion: BindingVersion = {
  version: 2, appliedBy: 1, appliedAt: '2026-12-12T08:00:00Z', draftId: 'draft-3',
};

const entry = (
  sceneKey: string, sceneNumber: number, sceneTypeKey: string, parentSceneKey: string | null,
  extra: Partial<SceneDirectoryEntry> = {},
): SceneDirectoryEntry =>
  ({ sceneKey, sceneNumber, numberLabel: sceneKey, sceneTypeKey, parentSceneKey, inService: true, ...extra });

/** The 0802 gasification plan, in no particular order: two devices are built and only the gasifier is in service. */
export const planDirectory: SceneDirectoryEntry[] = [
  entry('S0015', 15, 'gasification-unit', 'S0012', { displayName: '气化单元' }),
  entry('S0021', 21, 'venturi-scrubber', 'S0015', { displayName: '文丘里洗涤器 A', inService: false }),
  entry('S0011', 11, 'factory', null),
  entry('S0019', 19, 'gasifier', 'S0015', { displayName: '水煤浆气化炉' }),
  entry('S0012', 12, 'gasification-plant', 'S0011', { displayName: '0802 气化装置' }),
  entry('S0022', 22, 'venturi-scrubber', 'S0015', { inService: false }),
];

export const planTypes: SceneTypeCatalog = {
  templateKey: 'coal-to-olefins', revision: 'rev-1', anchors: [],
  types: [
    { typeNumber: 1, sceneTypeKey: 'factory', name: '全厂', kind: 'factory', parentTypes: [], parameters: [] },
    { typeNumber: 100, sceneTypeKey: 'gasification-plant', name: '气化装置', kind: 'plant', parentTypes: ['factory'], parameters: [] },
    { typeNumber: 110, sceneTypeKey: 'gasification-unit', name: '气化单元', kind: 'unit', parentTypes: ['gasification-plant'], parameters: [] },
    { typeNumber: 101, sceneTypeKey: 'gasifier', name: '气化炉', kind: 'equipment', parentTypes: ['gasification-unit'], parameters: [
      { parameterKey: 'GASIFIER_TEMP', name: '气化炉温度', required: true, unit: '°C' },
      { parameterKey: 'OXYGEN_COAL_RATIO', name: '氧煤比', required: false, unit: 'Nm³/m³' },
    ] },
    { typeNumber: 105, sceneTypeKey: 'venturi-scrubber', name: '文丘里洗涤器', kind: 'equipment', parentTypes: ['gasification-unit'], parameters: [
      { parameterKey: 'VENTURI_DP', name: '洗涤器差压', required: true, unit: 'kPa' },
    ] },
  ],
};

export const planOptions: SceneConfigurationOptions = {
  scenes: [],
  assets: [
    { id: 1, parentId: null, path: '全厂', name: '全厂' },
    { id: 285, parentId: 1, path: '0802 装置 / 气化装置', name: '气化装置' },
    { id: 286, parentId: 285, path: '0802 装置 / 气化装置 / 气化炉 A', name: '气化炉 A', assetNodeTypeCode: 'Gasifier' },
    { id: 303, parentId: 285, path: '0802 装置 / 气化装置 / 文丘里洗涤器 A', name: '文丘里洗涤器 A', assetNodeTypeCode: 'Scrubber' },
    { id: 310, parentId: 285, path: '0802 装置 / 气化装置 / 气化炉 B', name: '气化炉 B', assetNodeTypeCode: 'Gasifier' },
    { id: 400, parentId: 285, path: '0802 装置 / 气化装置 / 备用设备', name: '备用设备', assetNodeTypeCode: 'Gasifier' },
  ],
  templates: [{ id: 2, name: '气化炉运行参数', isEnabled: true }, { id: 4, name: '洗涤器运行参数', isEnabled: true }],
  directory: planDirectory,
};

export const planDraft: BindingDraft = {
  draftId: 'draft-9',
  bindings: {
    plan: {
      templateKey: 'coal-to-olefins', templateRevision: 'rev-1', plannedEquipmentAssetIds: [286, 303, 310],
      instances: [
        { sceneKey: 'S0011', sceneInstanceId: 'id-11', sceneNumber: 11, sceneTypeKey: 'factory', sortOrder: 1, inService: true, optionalParameters: [] },
        { sceneKey: 'S0012', sceneInstanceId: 'id-12', sceneNumber: 12, sceneTypeKey: 'gasification-plant', parentInstanceId: 'id-11', displayName: '0802 气化装置', sortOrder: 2, inService: true, optionalParameters: [] },
        { sceneKey: 'S0015', sceneInstanceId: 'id-15', sceneNumber: 15, sceneTypeKey: 'gasification-unit', parentInstanceId: 'id-12', displayName: '气化单元', sortOrder: 1, inService: true, optionalParameters: [] },
        { sceneKey: 'S0019', sceneInstanceId: 'id-19', sceneNumber: 19, sceneTypeKey: 'gasifier', parentInstanceId: 'id-15', displayName: '水煤浆气化炉', sortOrder: 8, inService: true, optionalParameters: ['OXYGEN_COAL_RATIO'] },
        { sceneKey: 'S0021', sceneInstanceId: 'id-21', sceneNumber: 21, sceneTypeKey: 'venturi-scrubber', parentInstanceId: 'id-15', displayName: '文丘里洗涤器 A', sortOrder: 10, inService: false, optionalParameters: [] },
        { sceneKey: 'S0022', sceneInstanceId: 'id-22', sceneNumber: 22, sceneTypeKey: 'venturi-scrubber', parentInstanceId: 'id-15', sortOrder: 11, inService: false, optionalParameters: [] },
      ],
    },
    scenes: [
      { sceneKey: 'S0012', assetId: 285 },
      { sceneKey: 'S0019', assetId: 286, parameterTemplateId: 2 },
      { sceneKey: 'S0021', assetId: 303, parameterTemplateId: 4 },
    ],
  },
};

export const planDraftPoints: ImportRequirement[] = [
  { referenceKey: 'a286-t2-GASIFIER_TEMP', sceneKeys: ['S0019'], assetId: 286, templateId: 2, parameterKey: 'GASIFIER_TEMP', label: '气化炉温度', status: 'bound', section: 'unit' },
  { referenceKey: 'a286-t2-OXYGEN_COAL_RATIO', sceneKeys: ['S0019'], assetId: 286, templateId: 2, parameterKey: 'OXYGEN_COAL_RATIO', label: '氧煤比', status: 'parameter_missing', section: 'unit' },
];

interface Seeded {
  draft?: BindingDraft;
  directory?: SceneDirectoryEntry[] | null;
  scenes?: string[];
  types?: SceneTypeCatalog;
  versions?: BindingVersion[];
  draftPoints?: ImportRequirement[];
  livePoints?: ImportRequirement[];
  /** Result of the draft check. */
  check?: SceneCheck;
  /** Bindings of the live version, for the publish diff. */
  published?: ScreenBindings;
}

/** Preloads every query the page reads so a static render needs no network. */
export function createClient({
  draft = planDraft, directory = planDirectory, scenes = [], types = planTypes, versions = [liveVersion],
  draftPoints = planDraftPoints, livePoints = draftPoints, check, published,
}: Seeded = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(['early-warning-scene-configuration', screenId], { draft, options: { ...planOptions, directory, scenes } });
  client.setQueryData(['early-warning-scene-types', screenId], types);
  client.setQueryData(['early-warning-binding-versions', screenId], versions);
  client.setQueryData(['early-warning-binding-requirements', screenId, 'draft', draft.draftId], {
    bindingRevision: 'draft-rev', sections: { unit: '单元参数' }, rows: draftPoints,
  });
  client.setQueryData(['early-warning-binding-requirements', screenId, 'active', 'active'], {
    bindingRevision: 'live-rev', sections: { unit: '单元参数' }, rows: livePoints,
  });
  if (check) client.setQueryData(['early-warning-publish-check', screenId, draft.draftId], check);
  if (published && versions.length) {
    client.setQueryData(['early-warning-published-bindings', screenId, versions[0].version], {
      version: versions[0], bindings: published,
    });
  }
  return client;
}

export function themed(client: QueryClient, children: ReactNode) {
  return (
    <PlatformThemeSettingsProvider enableRemoteSync={false}>
      <PlatformMuiThemeBoundary applyCssBaseline={false}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </PlatformMuiThemeBoundary>
    </PlatformThemeSettingsProvider>
  );
}

/** Renders the routed configuration page to static markup. */
export function renderConfiguration(search: string, seeded: Seeded = {}) {
  return renderToStaticMarkup(
    themed(createClient(seeded),
      <MemoryRouter initialEntries={[`/screens/${screenId}` + search]}>
        <Routes><Route path="/screens/:screenId" element={<OpcBindingsPage />} /></Routes>
      </MemoryRouter>),
  );
}

/** The tags of `<button>` elements whose text is exactly `text`. */
export function buttonTags(html: string, text: string) {
  return html.match(new RegExp(`<button[^>]*>${text}</button>`, 'g')) ?? [];
}

/** Visible text of a static render: no styles, no markup, no text-node separators. */
export function pageText(html: string) {
  return html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
}
