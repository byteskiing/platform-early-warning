import { useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, IconButton, Tab, Tabs, Tooltip } from '@mui/material';
import { OpenInNewOutlined, RefreshOutlined } from '@mui/icons-material';
import {
  PlatformWorkspaceDetailHeader, PlatformWorkspacePanels, platformMuiPatterns,
} from '@designer-common/mui-theme';
import { screenRequestError } from '../providers/platformScreens';
import { screenPath } from '../workspace/screenNavigation';
import { ConfigurationProvider, useConfiguration } from './configuration/ConfigurationContext';
import { configurationTabsSx } from './configuration/ConfigurationLayout';
import { CONFIG_TABS, defaultConfigTab, parseConfigTab, type ConfigTab } from './configuration/configurationModel';
import { ScenesTab } from './configuration/ScenesTab';
import { PointsTab } from './configuration/PointsTab';
import { PublishTab } from './configuration/PublishTab';
import { VersionsTab } from './configuration/VersionsTab';

const TAB_LABELS: Record<ConfigTab, string> = {
  scenes: '场景实例', points: '参数与点位', publish: '质检与发布', versions: '版本',
};

/** State that belongs to one tab only and is dropped when the operator moves on. */
const TAB_STATE_PARAMS = ['scene', 'add', 'parent', 'plan', 'pq', 'section', 'status', 'page', 'batch', 'scope'] as const;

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

  // A screen with unpublished work opens on its instances; an in-sync screen opens on its points.
  useEffect(() => {
    if (!requested && status !== 'loading') updateParams((next) => next.set('tab', tab), { replace: true });
  }, [requested, status, tab, updateParams]);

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
    <Box sx={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <PlatformWorkspacePanels
        header={(
          <PlatformWorkspaceDetailHeader
            title="驾驶舱数据配置"
            subtitle={subtitle || undefined}
            onBack={leave}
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
        toolbar={(
          <Box sx={configurationTabsSx}>
            <Tabs
              value={tab} aria-label="配置页签"
              onChange={(_, value: ConfigTab) => updateParams((next) => {
                for (const key of TAB_STATE_PARAMS) next.delete(key);
                next.set('tab', value);
              })}
            >
              {CONFIG_TABS.map((key) => <Tab key={key} value={key} label={TAB_LABELS[key]} />)}
            </Tabs>
          </Box>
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
        {tab === 'scenes' && <ScenesTab />}
        {tab === 'points' && <PointsTab />}
        {tab === 'publish' && <PublishTab />}
        {tab === 'versions' && <VersionsTab />}
      </PlatformWorkspacePanels>
    </Box>
  );
}
