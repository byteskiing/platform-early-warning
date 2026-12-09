import { Suspense, useCallback, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Box, Button, CircularProgress } from '@mui/material';
import { ArrowBackOutlined } from '@mui/icons-material';
import { compositeDataProvider } from '../providers/compositeDataProvider';
import { useEarlyWarningStore } from '../stores/earlyWarningStore';
import { resolveScreenComponent } from '../screens/registry';

export default function ScreenViewerPage() {
  const { screenId = 'coal-to-olefins' } = useParams<{ screenId: string }>();
  const navigate = useNavigate();
  const screens = useEarlyWarningStore((state) => state.screens);
  const matchedScreen = screens.find((item) => item.id === screenId);

  useEffect(() => {
    if (!matchedScreen) {
      void compositeDataProvider.listScreens().catch(() => undefined);
    }
  }, [screenId, matchedScreen]);

  const ScreenComponent = resolveScreenComponent(screenId, matchedScreen?.templateKey);

  const handleBack = useCallback(() => {
    navigate('/early-warning');
  }, [navigate]);

  if (!ScreenComponent) {
    return (
      <div className="ew-route-state">
        <h1>未找到对应的预警驾驶舱</h1>
        <Button variant="outlined" startIcon={<ArrowBackOutlined />} onClick={handleBack}>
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
          onBack={handleBack}
        />
      </Suspense>
    </Box>
  );
}
