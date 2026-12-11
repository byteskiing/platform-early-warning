import type { MouseEvent } from 'react';
import { Box, ButtonBase, IconButton, Stack, Tooltip } from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  ArrowForwardRounded,
  MoreVertOutlined,
  TuneOutlined,
} from '@mui/icons-material';
import {
  PlatformStatusIndicator,
  PlatformTitle,
} from '@designer-common/mui-theme';
import factoryOverview from '../../assets/coal-to-olefins-factory-cover.webp';
import type { ScreenSummaryDto } from '../contracts/data-source.contract';

export interface ScreenCardProps {
  screen: ScreenSummaryDto;
  statusLabel: string;
  onOpen: (screen: ScreenSummaryDto) => void;
  onConfigureBindings?: (screen: ScreenSummaryDto) => void;
  onMenuOpen?: (event: MouseEvent<HTMLElement>, screen: ScreenSummaryDto) => void;
}

export function ScreenCard({
  screen,
  statusLabel,
  onOpen,
  onConfigureBindings,
  onMenuOpen,
}: ScreenCardProps) {
  const isActive = screen.status === 'active';

  return (
    <Box
      component="article"
      data-testid={`screen-card-${screen.id}`}
      sx={({ palette, platform, transitions }) => {
        const isDark = palette.mode === 'dark';
        const brandMain = platform.brand.primary.main;
        return {
          position: 'relative',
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
                transform: 'translateX(2px)',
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
      <Box
        sx={({ platform }) => ({
          position: 'relative',
          backgroundColor: platform.surface.panelSubtle,
          borderBottom: `1px solid ${platform.border.subtle}`,
        })}
      >
        <Box
          component="img"
          src={factoryOverview}
          width={1008}
          height={574}
          alt=""
          sx={{ display: 'block', width: '100%', height: 'auto' }}
        />
        <PlatformStatusIndicator
          status={isActive ? 'success' : 'neutral'}
          variant="soft-badge"
          label={statusLabel}
          sx={({ palette, platform }) => ({
            position: 'absolute',
            top: 10,
            left: 10,
            backgroundColor: alpha(platform.surface.panel, palette.mode === 'dark' ? 0.88 : 0.94),
            border: `1px solid ${platform.border.default}`,
          })}
        />
      </Box>

      <Stack direction="row" alignItems="center" spacing={0.75} sx={{ flex: 1, px: 2, py: 1.5 }}>
        <ButtonBase
          onClick={() => onOpen(screen)}
          aria-label={`打开驾驶舱 · ${screen.name}`}
          disableRipple
          sx={({ platform }) => ({
            position: 'static',
            flex: 1,
            minWidth: 0,
            justifyContent: 'space-between',
            gap: 0.75,
            textAlign: 'start',
            '&::after': {
              content: '""',
              position: 'absolute',
              inset: 0,
              borderRadius: `${platform.shape.card}px`,
            },
            '&:focus-visible::after': {
              outline: `2px solid ${platform.brand.primary.main}`,
              outlineOffset: -2,
              '@media (forced-colors: active)': { outlineColor: 'Highlight' },
            },
          })}
        >
          <PlatformTitle level="sm" component="span" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            {screen.name}
          </PlatformTitle>
          <ArrowForwardRounded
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
        </ButtonBase>
        <Stack
          direction="row"
          alignItems="center"
          spacing={0.25}
          sx={{ flexShrink: 0, '& .MuiIconButton-root': { position: 'relative', zIndex: 1 } }}
        >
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
      </Stack>
    </Box>
  );
}
