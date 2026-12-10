import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Stack } from '@mui/material';
import {
  ArrowBackOutlined,
  InsightsOutlined,
  MenuBookOutlined,
  WarningAmberOutlined,
} from '@mui/icons-material';
import {
  PlatformStatusIndicator,
  PlatformText,
  PlatformTitle,
  PlatformWorkspaceDetailBody,
  PlatformWorkspaceDetailHeader,
  PlatformWorkspacePanels,
} from '@designer-common/mui-theme';

export type EarlyWarningSectionKey = 'hazards' | 'hazard-analysis' | 'knowledge-base';

interface SectionMeta {
  title: string;
  description: string;
  icon: ReactNode;
}

const SECTION_META: Record<EarlyWarningSectionKey, SectionMeta> = {
  hazards: {
    title: '隐患管理',
    description: '集中管理工艺过程预警产生的隐患台账、处置闭环与跟踪状态，当前模块正在接入中。',
    icon: <WarningAmberOutlined fontSize="medium" />,
  },
  'hazard-analysis': {
    title: '隐患分析',
    description: '提供隐患统计趋势、关联根因归纳与历史演进分析视图，当前模块正在接入中。',
    icon: <InsightsOutlined fontSize="medium" />,
  },
  'knowledge-base': {
    title: '知识库',
    description: '沉淀工艺异常机理、典型故障处置预案与专家经验规则，当前模块正在接入中。',
    icon: <MenuBookOutlined fontSize="medium" />,
  },
};

export default function EarlyWarningPlaceholderPage({ section }: { section: EarlyWarningSectionKey }) {
  const navigate = useNavigate();
  const meta = SECTION_META[section];

  return (
    <PlatformWorkspacePanels
      header={
        <PlatformWorkspaceDetailHeader
          title={meta.title}
          subtitle="建设中"
          actions={
            <Button
              size="small"
              variant="text"
              startIcon={<ArrowBackOutlined fontSize="small" />}
              onClick={() => navigate('/early-warning')}
            >
              返回 IOC管理
            </Button>
          }
        />
      }
    >
      <PlatformWorkspaceDetailBody
        sx={(theme) => ({
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.platform.surface.page,
        })}
      >
        <Box
          sx={(theme) => ({
            width: '100%',
            maxWidth: 480,
            p: 4,
            borderRadius: `${theme.platform.shape.card}px`,
            border: `1px solid ${theme.platform.border.default}`,
            backgroundColor: theme.platform.surface.panel,
            boxShadow: theme.platform.shadows.sm,
            textAlign: 'center',
          })}
        >
          <Stack spacing={1.5} alignItems="center">
            <Box
              sx={(theme) => ({
                width: 44,
                height: 44,
                borderRadius: `${theme.platform.shape.control}px`,
                backgroundColor: theme.platform.surface.panelSubtle,
                color: theme.platform.brand.primary.main,
                display: 'grid',
                placeItems: 'center',
              })}
            >
              {meta.icon}
            </Box>
            <PlatformStatusIndicator status="neutral" variant="soft-badge" size="small" label="待接入" />
            <PlatformTitle level="md" component="h2" color="text.primary">
              {meta.title}
            </PlatformTitle>
            <PlatformText level="body" color="text.secondary">
              {meta.description}
            </PlatformText>
            <Box sx={{ pt: 0.5 }}>
              <Button
                variant="contained"
                disableElevation
                size="small"
                onClick={() => navigate('/early-warning')}
              >
                返回 IOC管理
              </Button>
            </Box>
          </Stack>
        </Box>
      </PlatformWorkspaceDetailBody>
    </PlatformWorkspacePanels>
  );
}
