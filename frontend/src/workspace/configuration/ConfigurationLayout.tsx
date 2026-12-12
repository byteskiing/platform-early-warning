import Box from '@mui/material/Box';
import type { SystemStyleObject } from '@mui/system';
import type { Theme } from '@mui/material/styles';
import type { ReactNode } from 'react';
import {
  PLATFORM_GRID_HEADER_HEIGHT, PLATFORM_GRID_ROW_HEIGHT, PlatformText, PlatformTitle, PlatformWorkspacePaneHeader,
} from '@designer-common/mui-theme';

/** One skin for every configuration table: platform header tokens, hover and the shared row rhythm. */
export const configurationTableSx = (theme: Theme): SystemStyleObject<Theme> => ({
  '& thead th': {
    height: PLATFORM_GRID_HEADER_HEIGHT,
    backgroundColor: theme.platform.surface.toolbar,
    color: theme.platform.text.secondary,
    fontSize: theme.platform.typography.tableHeader.fontSize,
    fontWeight: theme.platform.typography.tableHeader.fontWeight,
    lineHeight: theme.platform.typography.tableHeader.lineHeight,
    letterSpacing: theme.platform.typography.tableHeader.letterSpacing,
    textTransform: 'none',
    whiteSpace: 'nowrap',
    borderBottom: `1px solid ${theme.platform.border.default}`,
  },
  '& tbody tr:hover': { backgroundColor: theme.platform.state.hover },
  '& tbody tr.Mui-selected': { backgroundColor: theme.platform.state.selected },
  '& tbody tr.Mui-selected:hover': { backgroundColor: theme.platform.state.selectedHover },
  '& tbody td, & tbody th': {
    height: PLATFORM_GRID_ROW_HEIGHT,
    borderBottom: `1px solid ${theme.platform.border.subtle}`,
  },
  '& tbody tr:last-child td, & tbody tr:last-child th': { borderBottom: 0 },
});

export const configurationTabsSx = (theme: Theme): SystemStyleObject<Theme> => ({
  minHeight: theme.platform.density.appHeaderHeight,
  px: 1.5,
  borderBottom: `1px solid ${theme.platform.border.default}`,
  backgroundColor: theme.platform.surface.panel,
  '& .MuiTabs-indicator': { backgroundColor: theme.platform.brand.primary.main },
  '& .MuiTab-root': {
    minHeight: theme.platform.density.appHeaderHeight,
    color: theme.platform.text.secondary,
    fontSize: theme.platform.typography.bodyMd.fontSize,
    fontWeight: theme.platform.typography.navigation.fontWeight,
    textTransform: 'none',
  },
  '& .MuiTab-root.Mui-selected': { color: theme.platform.text.primary },
});

export const configurationSecondaryTextSx = (theme: Theme): SystemStyleObject<Theme> => ({
  color: theme.platform.text.secondary,
});

export const configurationStackSx: SystemStyleObject<Theme> = { minWidth: 0, maxWidth: 1280 };

/** The working body of a configuration tab. Toolbars stay fixed; the table scrolls inside it. */
export function ConfigurationBody({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {children}
    </Box>
  );
}

/** A section title inside a scrolling tab body, on the subtle band reserved for banded headings. */
export function ConfigurationSection({ title, actions, children }: {
  title: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Box>
      <PlatformWorkspacePaneHeader sx={(theme: Theme) => ({
        px: 1.5, minHeight: PLATFORM_GRID_HEADER_HEIGHT, py: 0.5, backgroundColor: theme.platform.surface.panelSubtle,
      })}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <PlatformTitle level="sm" component="h3" sx={{ flex: 1, minWidth: 0 }}>{title}</PlatformTitle>
          {actions}
        </Box>
      </PlatformWorkspacePaneHeader>
      {children}
    </Box>
  );
}

export function ConfigurationEmpty({ children }: { children: ReactNode }) {
  return (
    <Box role="status" sx={{ py: 5, textAlign: 'center' }}>
      <PlatformText level="compact" sx={configurationSecondaryTextSx}>{children}</PlatformText>
    </Box>
  );
}
