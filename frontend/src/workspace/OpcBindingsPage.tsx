import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Button, IconButton, Tooltip } from '@mui/material';
import { OpenInNewOutlined, RefreshOutlined } from '@mui/icons-material';
import {
  PlatformWorkspaceDetailHeader, PlatformWorkspacePanels, platformMuiPatterns,
} from '@designer-common/mui-theme';
import { screenRequestError } from '../providers/platformScreens';
import { screenPath } from '../workspace/screenNavigation';
import { ConfigurationProvider, useConfiguration } from './configuration/ConfigurationContext';
import { cockpitConfigurationLabels } from '@designer-common/federation/earlyWarningNavigation';
import { defaultConfigTab, parseConfigTab } from './configuration/configurationModel';
import { rememberedScene, rememberScene } from './configuration/sceneMemory';
import { DiscardDialog } from './configuration/SceneInstanceDrawer';
import { ScenesTab } from './configuration/ScenesTab';
import { PointsTab } from './configuration/PointsTab';
import { PublishTab } from './configuration/PublishTab';
import { VersionsTab } from './configuration/VersionsTab';

export interface ScreenBindingsProps {
  screenId: string;
  /** Shell-hosted embeds inject the shell's authenticated fetch; standalone callers keep the EW session. */
  request?: typeof fetch;
  screenName?: string;
  /** Full-page cockpit URL rendered as a secondary header action in embedded mode. */
  cockpitHref?: string;
  /** When set, the page is embedded in the shell-hosted directory and 返回 exits to the directory. */
  onBack?: () => void;
}

export default function OpcBindingsPage() {
  const { screenId = '' } = useParams<{ screenId: string }>();
  return <ScreenBindings key={screenId} screenId={screenId} />;
}

export function ScreenBindings(props: ScreenBindingsProps) {
  return (
    <ConfigurationProvider screenId={props.screenId} request={props.request}>
      <ConfigurationPage {...props} />
    </ConfigurationProvider>
  );
}

function ConfigurationPage({ screenId, screenName, cockpitHref, onBack }: ScreenBindingsProps) {
  const { status, activeVersion, configuration, versionsQuery, sceneTypesQuery, refreshAll, updateParams } = useConfiguration();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const requested = parseConfigTab(params.get('tab'));
  const tab = requested ?? defaultConfigTab(status);
  const [dirty, setDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  function requestAction(action: () => void) {
    if (dirty) setPendingAction(() => action);
    else action();
  }

  // The workspace navigation is rendered outside the configuration route in both hosts.
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('[data-platform-workspace-navigation] a[href]') : null;
      if (!link || link.target === '_blank' || link.origin !== window.location.origin) return;
      event.preventDefault();
      if (link.getAttribute('aria-current') !== 'page') {
        setPendingAction(() => () => navigate(link.pathname + link.search + link.hash));
      }
    };
    // Same-document history traversal bypasses both link clicks and beforeunload.
    const guardHistory = (event: NavigateEvent) => {
      if (event.navigationType !== 'traverse' || !event.destination.sameDocument || !event.cancelable) return;
      const key = event.destination.key;
      event.preventDefault();
      setPendingAction(() => () => {
        window.navigation.removeEventListener('navigate', guardHistory);
        window.navigation.traverseTo(key);
      });
    };
    document.addEventListener('click', guard, true);
    window.navigation?.addEventListener('navigate', guardHistory);
    return () => {
      document.removeEventListener('click', guard, true);
      window.navigation?.removeEventListener('navigate', guardHistory);
    };
  }, [dirty, navigate]);

  // A screen with unpublished work opens on its instances; an in-sync screen opens on its points.
  useEffect(() => {
    if (!requested && status !== 'loading') updateParams((next) => next.set('tab', tab), { replace: true });
  }, [requested, status, tab, updateParams]);

  // The workspace navigation clears page state between tabs. The last explicit
  // scene selection bridges the two tabs that own a middle scene tree, the way
  // the Equipment asset tree remembers its selection across its views.
  const sceneParam = params.get('scene');
  useEffect(() => {
    if (sceneParam) { rememberScene(screenId, sceneParam); return; }
    if (tab !== 'scenes' && tab !== 'points') return;
    const remembered = rememberedScene(screenId);
    if (remembered) updateParams((next) => next.set('scene', remembered), { replace: true });
  }, [screenId, tab, sceneParam, updateParams]);

  function leave() {
    if (onBack) {
      onBack();
      return;
    }
    const list = params.get('list');
    navigate({ pathname: screenPath(screenId), search: list ? `?${new URLSearchParams({ list })}` : '' });
  }

  const draftLabel = status === 'loading' ? ''
    : status === 'unpublished' ? '未发布'
      : `生效版 v${activeVersion?.version}${status === 'pending' ? '，草稿待发布' : ''}`;
  const subtitle = [screenName, draftLabel].filter(Boolean).join(' · ');

  return (
    <>
      <PlatformWorkspacePanels
        header={(
          <PlatformWorkspaceDetailHeader
            title={cockpitConfigurationLabels[tab]}
            subtitle={subtitle || undefined}
            onBack={() => requestAction(leave)}
            backIconOnly
            backLabel={onBack ? '返回' : '返回驾驶舱'}
            actions={(
              <>
                <Tooltip title="刷新">
                  <span>
                    <IconButton
                      size="small" aria-label="刷新" disabled={configuration.isFetching}
                      onClick={() => void refreshAll()} sx={platformMuiPatterns.button.toolbarIcon}
                    >
                      <RefreshOutlined fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                {cockpitHref && (
                  <Button size="small" component="a" href={cockpitHref} startIcon={<OpenInNewOutlined fontSize="small" />}>
                    打开驾驶舱
                  </Button>
                )}
              </>
            )}
          />
        )}
      >
        {configuration.isError && (
          <Alert severity="error" action={<Button color="inherit" onClick={() => void configuration.refetch()}>重试</Button>}>
            {screenRequestError(configuration.error, '无法读取驾驶舱配置')}
          </Alert>
        )}
        {versionsQuery.isError && (
          <Alert severity="error" action={<Button color="inherit" onClick={() => void versionsQuery.refetch()}>重试</Button>}>
            {screenRequestError(versionsQuery.error, '无法读取版本列表')}
          </Alert>
        )}
        {sceneTypesQuery.isError && (
          <Alert severity="error" action={<Button color="inherit" onClick={() => void sceneTypesQuery.refetch()}>重试</Button>}>
            {screenRequestError(sceneTypesQuery.error, '无法读取场景类型')}
          </Alert>
        )}
        {tab === 'scenes' && <ScenesTab onDirtyChange={setDirty} requestAction={requestAction} />}
        {tab === 'points' && <PointsTab />}
        {tab === 'publish' && <PublishTab />}
        {tab === 'versions' && <VersionsTab />}
      </PlatformWorkspacePanels>
      <DiscardDialog
        open={Boolean(pendingAction)}
        onStay={() => setPendingAction(null)}
        onDiscard={() => {
          setPendingAction(null);
          setDirty(false);
          pendingAction?.();
        }}
      />
    </>
  );
}
