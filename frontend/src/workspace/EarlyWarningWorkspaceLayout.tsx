import {
  DashboardOutlined,
  InsightsOutlined,
  MenuBookOutlined,
  WarningAmberOutlined,
} from '@mui/icons-material';
import {
  PlatformWorkspaceLayout,
  type PlatformWorkspaceNavigationItem,
} from '@designer-common/mui-theme';
import { EarlyWarningHeaderActions } from './EarlyWarningHeaderActions';
import { useLocation, useMatch } from 'react-router-dom';
import { PlatformWorkspaceNavigationTree } from '@designer-common/components/PlatformNavigationTree';
import { cockpitConfigurationNavigation } from '@designer-common/federation/earlyWarningNavigation';

const NAVIGATION_ITEMS = [
  { icon: <DashboardOutlined />, label: 'IOC管理', to: '/early-warning', end: true },
  { icon: <WarningAmberOutlined />, label: '隐患管理', to: '/early-warning/hazards' },
  { icon: <InsightsOutlined />, label: '隐患分析', to: '/early-warning/hazard-analysis' },
  { icon: <MenuBookOutlined />, label: '知识库', to: '/early-warning/knowledge-base' },
] satisfies PlatformWorkspaceNavigationItem[];

export default function EarlyWarningWorkspaceLayout() {
  const { pathname, search } = useLocation();
  const configuring = useMatch('/early-warning/screens/:screenId/opc-bindings');
  return (
    <PlatformWorkspaceLayout
      title="Early Warning"
      hideNavigationWhenHosted
      headerBrandHome="/early-warning"
      headerLabels={{
        platformHome: '工艺过程智能预警系统',
        navigation: '打开导航',
      }}
      headerActions={<EarlyWarningHeaderActions />}
      navigationItems={NAVIGATION_ITEMS}
      navigationContent={configuring ? () => (
        <PlatformWorkspaceNavigationTree items={[
          {
            kind: 'branch', id: 'early-warning-workspace', label: '工艺过程智能预警系统',
            children: NAVIGATION_ITEMS.map((item) => ({ ...item, kind: 'leaf', id: item.to })),
          },
          cockpitConfigurationNavigation(pathname, search),
        ]} />
      ) : undefined}
    />
  );
}
