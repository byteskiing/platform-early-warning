import { Suspense, lazy, useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Box, Button, CircularProgress } from '@mui/material';
import { ArrowBackOutlined } from '@mui/icons-material';
import { compositeDataProvider } from '../providers/compositeDataProvider';
import { platformScreens, screenRequestError } from '../providers/platformScreens';
import { useEarlyWarningStore } from '../stores/earlyWarningStore';
import { resolveScreenComponent } from '../screens/registry';

const PlatformCockpit = lazy(() => import('../screens/coal-to-olefins/PlatformCockpit'));

export default function ScreenViewerPage() {
  const { screenId = 'coal-to-olefins' } = useParams<{ screenId: string }>();
  const navigate = useNavigate();
  const source = useEarlyWarningStore((state) => state.dataMode.opc);
  const handleBack = useCallback(() => navigate('/early-warning'), [navigate]);

  return source === 'real'
    ? <PlatformViewer key={screenId} screenId={screenId} onBack={handleBack} />
    : <MockViewer screenId={screenId} onBack={handleBack} />;
}

function PlatformViewer({ screenId, onBack }: { screenId: string; onBack: () => void }) {
  const runtime = useQuery({
    queryKey: ['early-warning-runtime', screenId],
    queryFn: ({ signal }) => platformScreens().runtimeConfig(screenId, signal),
    gcTime: 0,
    retry: false,
  });

  if (runtime.isPending) {
    return <div className="ew-route-state"><CircularProgress size={28} aria-label="正在加载驾驶舱配置" /></div>;
  }
  if (runtime.isError || runtime.data.screen?.templateKey !== 'coal-to-olefins') {
    return (
      <div className="ew-route-state" role="status">
        <h1>{runtime.isError ? screenRequestError(runtime.error, '无法读取驾驶舱配置') : '未找到对应的驾驶舱模板'}</h1>
        <Button startIcon={<ArrowBackOutlined />} onClick={onBack}>返回驾驶舱列表</Button>
      </div>
    );
  }

  return <PlatformCockpit screenId={screenId} runtime={runtime.data} onBack={onBack} />;
}

function MockViewer({ screenId, onBack }: { screenId: string; onBack: () => void }) {
  const screens = useEarlyWarningStore((state) => state.screens);
  const matchedScreen = screens.find((item) => item.id === screenId);

  useEffect(() => {
    if (matchedScreen) return;
    const request = new AbortController();
    void compositeDataProvider.listScreens(request.signal).catch(() => undefined);
    return () => request.abort();
  }, [screenId, matchedScreen]);

  const ScreenComponent = resolveScreenComponent(screenId, matchedScreen?.templateKey);

  if (!ScreenComponent) {
    return (
      <div className="ew-route-state">
        <h1>未找到对应的预警驾驶舱</h1>
        <Button variant="outlined" startIcon={<ArrowBackOutlined />} onClick={onBack}>
          返回驾驶舱列表
        </Button>
      </div>
    );
  }

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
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
        <ScreenComponent
          screenId={screenId}
          screenName={matchedScreen?.name}
          onBack={onBack}
        />
      </Suspense>
    </Box>
  );
}
