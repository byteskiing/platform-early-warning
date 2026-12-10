import type { MouseEvent } from 'react';
import { Box, ButtonBase, IconButton, Stack, Tooltip } from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  MoreVertOutlined,
  OpenInNewOutlined,
  OpenInNewRounded,
  TuneOutlined,
} from '@mui/icons-material';
import {
  PlatformStatusIndicator,
  PlatformText,
  PlatformTitle,
} from '@designer-common/mui-theme';
import factoryOverview from '../../assets/factory-overview.webp';
import type { ScreenSummaryDto } from '../contracts/data-source.contract';

export interface ScreenCardProps {
  screen: ScreenSummaryDto;
  isMock: boolean;
  statusLabel: string;
  onOpen: (screen: ScreenSummaryDto) => void;
  onConfigureBindings?: (screen: ScreenSummaryDto) => void;
  onMenuOpen?: (event: MouseEvent<HTMLElement>, screen: ScreenSummaryDto) => void;
}

export function ScreenCard({
  screen,
  isMock,
  statusLabel,
  onOpen,
  onConfigureBindings,
  onMenuOpen,
}: ScreenCardProps) {
  const isActive = screen.status === 'active';

  return (
    <Box
      data-testid={`screen-card-${screen.id}`}
      sx={({ palette, platform, transitions }) => {
        const isDark = palette.mode === 'dark';
        const brandMain = platform.brand.primary.main;
        return {
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          height: '100%',
          overflow: 'hidden',
          borderRadius: `${platform.shape.card}px`,
          border: `1px solid ${platform.border.default}`,
          backgroundColor: platform.surface.panel,
          boxShadow: platform.shadows.sm,
          transition: transitions.create(['border-color', 'box-shadow', 'transform', 'background-color'], {
            duration: transitions.duration.shorter,
          }),
          '@media (hover: hover)': {
            '&:hover': {
              transform: 'translateY(-1px)',
              borderColor: alpha(brandMain, isDark ? 0.55 : 0.38),
              backgroundColor: platform.surface.panelRaised,
              boxShadow: `0 6px 16px -4px ${alpha(brandMain, isDark ? 0.24 : 0.1)}, ${platform.shadows.sm}`,
              '& .ew-card-open-icon': {
                color: brandMain,
                transform: 'translate(2px, -2px)',
              },
            },
          },
          '&:focus-within': {
            borderColor: alpha(brandMain, isDark ? 0.55 : 0.38),
            '& .ew-card-open-icon': {
              color: brandMain,
            },
          },
          '@media (prefers-reduced-motion: reduce)': {
            transition: 'none',
            '&:hover': { transform: 'none' },
            '&:hover .ew-card-open-icon': { transform: 'none' },
          },
        };
      }}
    >
      <ButtonBase
        onClick={() => onOpen(screen)}
        disableRipple
        sx={({ platform }) => ({
          flex: 1,
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          justifyContent: 'flex-start',
          textAlign: 'start',
          '&:focus-visible': {
            outline: `2px solid ${platform.brand.primary.main}`,
            outlineOffset: -2,
          },
        })}
      >
        <Box
          sx={({ platform }) => ({
            position: 'relative',
            width: '100%',
            backgroundColor: platform.surface.panelSubtle,
            borderBottom: `1px solid ${platform.border.subtle}`,
            overflow: 'hidden',
          })}
        >
          <Box
            component="img"
            src={factoryOverview}
            width={1920}
            height={914}
            alt=""
            sx={{
              display: 'block',
              width: '100%',
              height: 'auto',
              aspectRatio: '1920 / 914',
              objectFit: 'cover',
            }}
          />
          <Box
            sx={({ palette, platform }) => ({
              position: 'absolute',
              top: 10,
              left: 10,
              display: 'inline-flex',
              borderRadius: `${platform.shape.control}px`,
              backgroundColor: alpha(platform.surface.panel, palette.mode === 'dark' ? 0.88 : 0.94),
              border: `1px solid ${platform.border.default}`,
            })}
          >
            <PlatformStatusIndicator
              status={isActive ? 'success' : 'neutral'}
              variant="soft-badge"
              size="small"
              pulse={isActive}
              label={statusLabel}
            />
          </Box>
        </Box>

        <Stack spacing={0.5} sx={{ width: '100%', p: 2, flex: 1 }}>
          {isMock && screen.plantName ? (
            <PlatformText
              level="helper"
              component="p"
              sx={({ platform }) => ({
                m: 0,
                color: platform.brand.primary.main,
                overflowWrap: 'anywhere',
              })}
            >
              {screen.plantName}
            </PlatformText>
          ) : null}
          <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0 }}>
            <PlatformTitle
              level="sm"
              component="h2"
              sx={{ color: 'text.primary', minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}
            >
              {screen.name}
            </PlatformTitle>
            <OpenInNewRounded
              aria-hidden="true"
              className="ew-card-open-icon"
              sx={({ platform, transitions }) => ({
                color: platform.text.muted,
                fontSize: 16,
                flexShrink: 0,
                transition: transitions.create(['color', 'transform'], {
                  duration: transitions.duration.shorter,
                }),
              })}
            />
          </Stack>
          <PlatformText
            level="compact"
            component="p"
            color="text.secondary"
            sx={{ m: 0, overflowWrap: 'anywhere' }}
          >
            {screen.description}
          </PlatformText>
        </Stack>
      </ButtonBase>

      <Box
        sx={({ platform }) => ({
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          px: 2,
          py: 1,
          borderTop: `1px solid ${platform.border.subtle}`,
        })}
      >
        <PlatformText level="helper" component="span" color="text.secondary" noWrap>
          {isMock
            ? `${screen.zoneCount} 工艺区 · ${screen.unitCount} 核心单元`
            : `根资产 ${screen.rootAssetId ?? '—'}`}
        </PlatformText>
        <Stack direction="row" alignItems="center" spacing={0.25} sx={{ flexShrink: 0 }}>
          <Tooltip title="打开驾驶舱">
            <IconButton
              size="small"
              onClick={() => onOpen(screen)}
              aria-label="打开驾驶舱"
            >
              <OpenInNewOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
          {onConfigureBindings ? (
            <Tooltip title="驾驶舱数据配置">
              <IconButton
                size="small"
                onClick={() => onConfigureBindings(screen)}
                aria-label={`驾驶舱数据配置 · ${screen.name}`}
              >
                <TuneOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
          ) : null}
          {onMenuOpen ? (
            <Tooltip title="更多操作">
              <IconButton
                size="small"
                onClick={(event) => onMenuOpen(event, screen)}
                aria-label={`操作 ${screen.name}`}
              >
                <MoreVertOutlined fontSize="small" />
              </IconButton>
            </Tooltip>
          ) : null}
        </Stack>
      </Box>
    </Box>
  );
}
