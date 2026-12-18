import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Stack } from '@mui/material';
import { PlatformText } from '@designer-common/mui-theme';
import { platformFetch } from '../providers/platformSession';
import { getGatewayUrl } from '../providers/runtimeConfig';

interface LocatedScreenAsset {
  screenId: string;
  screenName?: string;
  sceneKey?: string | null;
  assetId: number;
}

export default function LocateAssetPage({
  request = platformFetch,
}: {
  request?: typeof fetch;
}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const assetIdParam = searchParams.get('assetId') ?? '';
  const hazardIdParam = searchParams.get('hazardId') ?? '';
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const parsedAssetId = Number(assetIdParam);
    if (!assetIdParam || !Number.isInteger(parsedAssetId) || parsedAssetId <= 0) {
      setError('缺少有效的设备资产编号，无法定位对应的预警驾驶舱。');
      return;
    }

    const controller = new AbortController();
    setError(null);
    const baseUrl = getGatewayUrl().replace(/\/$/, '');
    const endpoint = `${baseUrl}/api/v1/early-warning/screens/locate?assetId=${encodeURIComponent(String(parsedAssetId))}`;

    void (async () => {
      try {
        const response = await request(endpoint, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setError(
            response.status === 404
              ? '未找到包含该资产或当前用户有权限访问的已发布驾驶舱。'
              : `定位驾驶舱失败（${response.status}）。`,
          );
          return;
        }
        const located = (await response.json()) as LocatedScreenAsset;
        if (controller.signal.aborted) return;
        if (!located?.screenId) {
          setError('定位结果缺少驾驶舱标识。');
          return;
        }
        const query = new URLSearchParams();
        query.set('assetId', String(located.assetId ?? parsedAssetId));
        if (located.sceneKey) query.set('sceneKey', located.sceneKey);
        if (hazardIdParam) query.set('hazardId', hazardIdParam);
        navigate(`/early-warning/screens/${encodeURIComponent(located.screenId)}?${query.toString()}`, {
          replace: true,
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error && err.message ? err.message : '定位预警驾驶舱时发生网络异常。');
        }
      }
    })();

    return () => controller.abort();
  }, [assetIdParam, hazardIdParam, navigate, request]);

  if (error) {
    return (
      <Box className="ew-route-state" sx={{ p: 3 }}>
        <Stack spacing={2} alignItems="center" sx={{ maxWidth: 480 }}>
          <Alert severity="warning" sx={{ width: '100%' }}>
            {error}
          </Alert>
          <Button variant="outlined" onClick={() => navigate('/early-warning', { replace: true })}>
            返回预警驾驶舱列表
          </Button>
        </Stack>
      </Box>
    );
  }

  return (
    <Box className="ew-route-state">
      <Stack spacing={1.5} alignItems="center">
        <CircularProgress size={28} aria-label="正在定位预警驾驶舱" />
        <PlatformText level="helper" color="text.secondary">正在定位关联的预警驾驶舱…</PlatformText>
      </Stack>
    </Box>
  );
}
