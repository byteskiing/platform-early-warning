import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Box, Button, CircularProgress } from '@mui/material';
import { ArrowBackOutlined } from '@mui/icons-material';
import { DataSourceUserMenu } from '../components/DataSourceUserMenu';
import { compositeDataProvider } from '../providers/compositeDataProvider';
import { useScreenRuntime } from '../providers/screenRuntime';
import { useEarlyWarningStore } from '../stores/earlyWarningStore';
import { listScreenTemplates } from '../screens/registry';
import { isMockMode, isStandaloneMock } from '../providers/runtimeConfig';
import { startPlatformSignIn } from '../providers/platformSession';
import { shellScreenListUrl, resolveScreenRoute, switchedScreenUrl } from '../workspace/screenNavigation';

const CockpitScreen = lazy(() => import('../screens/coal-to-olefins/CoalToOlefinsScreen'));

/**
 * The single cockpit entry: demo, hybrid and site mode all render the
 * user-designed full screen through the same runtime layer. The demo session
 * receives the mock runtime; a real session receives the resolved platform
 * configuration and shows per-point availability.
 */
export default function ScreenViewerPage() {
  const { screenId = 'coal-to-olefins' } = useParams<{ screenId: string }>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const listSearch = params.get('list') ?? '';
  const switchSource = (templateKey: string) => {
    const target = switchedScreenUrl(new URL(window.location.href), templateKey);
    if (target) window.location.assign(target);
    else {
      const list = new URLSearchParams(listSearch);
      list.delete('source');
      window.location.assign(shellScreenListUrl(list));
    }
  };
  const handleBack = useCallback(() => {
    if (isStandaloneMock) navigate('/early-warning');
    else window.location.replace(shellScreenListUrl(new URLSearchParams(listSearch)));
  }, [listSearch, navigate]);
  const [signInFailed, setSignInFailed] = useState(false);

  const screens = useEarlyWarningStore((state) => state.screens);
  const matchedScreen = resolveScreenRoute(screens, screenId, isMockMode && params.has('realScreen'));
  const [settledSegment, setSettledSegment] = useState<string | null>(null);
  const listSettled = Boolean(matchedScreen) || settledSegment === screenId;

  useEffect(() => {
    if (matchedScreen) return;
    const request = new AbortController();
    void compositeDataProvider.listScreens(request.signal)
      .catch(() => undefined)
      .finally(() => {
        if (!request.signal.aborted) setSettledSegment(screenId);
      });
    return () => request.abort();
  }, [screenId, matchedScreen]);

  const template = listScreenTemplates().find((item) => item.templateKey === screenId);
  // Hold the runtime call until the screen list settles so a template-key route
  // never requests a cockpit for the raw segment and flashes a 404 state.
  const pendingScreen = !matchedScreen && !listSettled;
  const screen = matchedScreen ?? {
    id: screenId,
    name: template?.label ?? screenId,
    templateKey: template?.templateKey,
  };
  const runtime = useScreenRuntime(pendingScreen ? null : screen);

  if (pendingScreen || runtime.status === 'loading') {
    return <div className="ew-route-state ew-cockpit-host"><CircularProgress size={28} aria-label="正在加载驾驶舱配置" /></div>;
  }
  if (runtime.status === 'unavailable') {
    return (
      <div className="ew-route-state ew-cockpit-host" role="status">
        {!isStandaloneMock && <DataSourceUserMenu onSwitchSource={() => switchSource('coal-to-olefins')} />}
        <h1>{runtime.error ?? '无法读取驾驶舱运行配置'}</h1>
        {runtime.signInRequired && (
          <Button onClick={() => void startPlatformSignIn().catch(() => setSignInFailed(true))}>
            {signInFailed ? '重试平台登录' : '连接平台会话'}
          </Button>
        )}
        <Button startIcon={<ArrowBackOutlined />} onClick={handleBack}>返回驾驶舱列表</Button>
      </div>
    );
  }

  return (
    <Box
      className="ew-cockpit-host"
      sx={{
        width: '100%',
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        bgcolor: '#061421',
        color: '#f3f7fa',
      }}
    >
      <Suspense
        fallback={
          <Box
            sx={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor: '#061421',
              color: '#32c8ed',
            }}
          >
            <CircularProgress size={32} color="inherit" />
          </Box>
        }
      >
        <CockpitScreen
          screenId={runtime.runtime?.screenId ?? screenId}
          screenName={'name' in screen ? screen.name : undefined}
          runtime={runtime}
          onBack={handleBack}
          onSwitchSource={isStandaloneMock ? undefined : () => switchSource(screen.templateKey ?? 'coal-to-olefins')}
        />
      </Suspense>
    </Box>
  );
}
