import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import type {
  BindingDraft, BindingVersion, SceneAnchor, SceneBinding, SceneConfigurationOptions, SceneType, SceneTypeCatalog, ScreenBindings,
} from '../../providers/generated/early-warning-api-client';
import { platformBindings } from '../../providers/platformScreens';
import { buildSceneTree, draftStatus, type DraftStatus, type PointScope, type SceneTree } from './configurationModel';
import { pointBindings } from './pointScope';

export const configurationKeys = {
  configuration: (screenId: string) => ['early-warning-scene-configuration', screenId],
  types: (screenId: string) => ['early-warning-scene-types', screenId],
  versions: (screenId: string) => ['early-warning-binding-versions', screenId],
  requirements: (screenId: string) => ['early-warning-binding-requirements', screenId],
  runtime: (screenId: string) => ['early-warning-runtime', screenId],
  published: (screenId: string) => ['early-warning-published-bindings', screenId],
  check: (screenId: string) => ['early-warning-publish-check', screenId],
};

interface ConfigurationData {
  draft: BindingDraft;
  options: SceneConfigurationOptions;
}

export interface ConfigurationContextValue {
  screenId: string;
  request?: typeof fetch;
  /** How the draft relates to the live version. */
  status: DraftStatus;
  configuration: UseQueryResult<ConfigurationData>;
  draftId: string | undefined;
  /** The draft's bindings, which every configuration tab edits. */
  bindings: ScreenBindings | undefined;
  options: SceneConfigurationOptions | undefined;
  planMode: boolean;
  tree: SceneTree;
  scenesByKey: Map<string, SceneBinding>;
  types: SceneType[];
  sceneTypesQuery: UseQueryResult<SceneTypeCatalog>;
  typesByKey: Map<string, SceneType>;
  anchors: SceneAnchor[];
  /** Newest first. */
  versions: BindingVersion[] | undefined;
  versionsQuery: UseQueryResult<BindingVersion[]>;
  activeVersion: BindingVersion | undefined;
  /** Adopts a draft the server just returned and reloads what is derived from it. */
  acceptDraft(saved: BindingDraft): Promise<void>;
  /** Reloads points, runtime and check data after Equipment bindings changed. */
  refreshPoints(): Promise<void>;
  /** Reloads versions, the draft and its points after a publish or a restore. */
  refreshAll(): Promise<void>;
  /** Records that the Equipment catalog was opened, so returning to the page reloads derived data. */
  noteCatalogOpened(): void;
  updateParams(mutate: (next: URLSearchParams) => void, options?: { replace?: boolean }): void;
}

const ConfigurationContext = createContext<ConfigurationContextValue | undefined>(undefined);

export function ConfigurationProvider({ screenId, request, children }: {
  screenId: string;
  request?: typeof fetch;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [, setParams] = useSearchParams();
  const configuration = useQuery({
    queryKey: configurationKeys.configuration(screenId),
    queryFn: async ({ signal }) => {
      const client = platformBindings(request);
      const [draft, options] = await Promise.all([client.draftGET(screenId, signal), client.scenes(screenId, signal)]);
      return { draft, options };
    },
    retry: false,
  });
  const versions = useQuery({
    queryKey: configurationKeys.versions(screenId),
    queryFn: ({ signal }) => platformBindings(request).versions(screenId, signal),
    retry: false,
  });
  const bindings = configuration.data?.draft.bindings;
  const planMode = Boolean(bindings?.plan);
  const sceneTypes = useQuery({
    queryKey: configurationKeys.types(screenId),
    queryFn: ({ signal }) => platformBindings(request).sceneTypes(screenId, signal),
    enabled: planMode,
    retry: false,
    staleTime: Infinity,
  });

  const invalidate = useCallback((keys: string[][]) => Promise.all(
    keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  ).then(() => undefined), [queryClient]);
  const refreshPoints = useCallback(() => invalidate([
    configurationKeys.requirements(screenId), configurationKeys.runtime(screenId), configurationKeys.check(screenId),
  ]), [invalidate, screenId]);
  const acceptDraft = useCallback(async (saved: BindingDraft) => {
    queryClient.setQueryData<ConfigurationData>(configurationKeys.configuration(screenId),
      (current) => current && { ...current, draft: saved });
    await invalidate([configurationKeys.configuration(screenId), configurationKeys.check(screenId)]);
  }, [invalidate, queryClient, screenId]);
  const refreshAll = useCallback(() => invalidate([
    configurationKeys.versions(screenId), configurationKeys.configuration(screenId), configurationKeys.types(screenId),
    configurationKeys.published(screenId), configurationKeys.requirements(screenId), configurationKeys.runtime(screenId),
    configurationKeys.check(screenId),
  ]), [invalidate, screenId]);

  // Templates and Tags are maintained in Equipment. Reload derived data when the operator returns from there.
  const catalogOpened = useRef(false);
  const noteCatalogOpened = useCallback(() => { catalogOpened.current = true; }, []);
  useEffect(() => {
    const refresh = () => {
      if (!catalogOpened.current || document.visibilityState === 'hidden') return;
      catalogOpened.current = false;
      void refreshPoints();
      void invalidate([configurationKeys.configuration(screenId)]);
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [invalidate, refreshPoints, screenId]);

  const updateParams = useCallback((mutate: (next: URLSearchParams) => void, options?: { replace?: boolean }) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      mutate(next);
      return next;
    }, options);
  }, [setParams]);

  const tree = useMemo(() => {
    const options = configuration.data?.options;
    const directory = options?.directory ?? options?.scenes?.map((sceneKey, index) => ({
      sceneKey, sceneNumber: index + 1, numberLabel: sceneKey, inService: true,
    }));
    return buildSceneTree(directory);
  }, [configuration.data?.options]);
  const scenesByKey = useMemo(() => new Map((bindings?.scenes ?? []).map((scene) => [scene.sceneKey ?? '', scene])), [bindings]);
  const types = sceneTypes.data?.types ?? [];
  const typesByKey = useMemo(() => new Map(types.map((type) => [type.sceneTypeKey ?? '', type])), [types]);
  const anchors = sceneTypes.data?.anchors ?? [];

  const value = useMemo<ConfigurationContextValue>(() => ({
    screenId,
    request,
    status: versions.isError ? 'loading' : draftStatus(configuration.data?.draft, versions.data),
    configuration,
    draftId: configuration.data?.draft.draftId,
    bindings,
    options: configuration.data?.options,
    planMode,
    tree,
    scenesByKey,
    types,
    sceneTypesQuery: sceneTypes,
    typesByKey,
    anchors,
    versions: versions.data,
    versionsQuery: versions,
    activeVersion: versions.data?.[0],
    acceptDraft,
    refreshPoints,
    refreshAll,
    noteCatalogOpened,
    updateParams,
  }), [acceptDraft, anchors, bindings, configuration, noteCatalogOpened, planMode, refreshAll, refreshPoints, request,
    sceneTypes, scenesByKey, screenId, tree, types, typesByKey, updateParams, versions]);
  return <ConfigurationContext.Provider value={value}>{children}</ConfigurationContext.Provider>;
}

export function useConfiguration(): ConfigurationContextValue {
  const value = useContext(ConfigurationContext);
  if (!value) throw new Error('useConfiguration must be used inside ConfigurationProvider');
  return value;
}

/** Points of one scope. The draft scope follows the current draft id, so every draft write reloads it. */
export function usePointRequirements(scope: PointScope, enabled = true) {
  const { screenId, request, draftId } = useConfiguration();
  return useQuery({
    queryKey: [...configurationKeys.requirements(screenId), scope, scope === 'draft' ? draftId : 'active'],
    queryFn: ({ signal }) => pointBindings(screenId, scope, draftId, request).requirements(signal),
    enabled: enabled && (scope === 'active' || Boolean(draftId)),
    retry: false,
  });
}
