import { DashboardOutlined, SettingsOutlined, WarningAmberOutlined } from '@mui/icons-material';
import type { ModuleNavigationDescriptor } from '@designer-common/components';

export function getEarlyWarningNavigationDescriptor(): ModuleNavigationDescriptor {
  return {
    moduleId: 'early-warning',
    title: '工艺智能预警',
    icon: <WarningAmberOutlined />,
    items: [
      {
        kind: 'leaf',
        id: 'early-warning-screens',
        label: '预警驾驶舱列表',
        to: '/early-warning',
        end: true,
        icon: <DashboardOutlined />,
      },
      {
        kind: 'leaf',
        id: 'early-warning-appearance',
        label: '外观设置',
        to: '/early-warning/settings/appearance',
        icon: <SettingsOutlined />,
      },
    ],
  };
}

export default getEarlyWarningNavigationDescriptor;
