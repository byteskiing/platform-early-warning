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

const NAVIGATION_ITEMS: PlatformWorkspaceNavigationItem[] = [
  { icon: <DashboardOutlined />, label: 'IOC管理', to: '/early-warning', end: true },
  { icon: <WarningAmberOutlined />, label: '隐患管理', to: '/early-warning/hazards' },
  { icon: <InsightsOutlined />, label: '隐患分析', to: '/early-warning/hazard-analysis' },
  { icon: <MenuBookOutlined />, label: '知识库', to: '/early-warning/knowledge-base' },
];

export default function EarlyWarningWorkspaceLayout() {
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
    />
  );
}
