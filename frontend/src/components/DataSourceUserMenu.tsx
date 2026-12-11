import { useState } from 'react';
import { IconButton, Menu, MenuItem } from '@mui/material';
import { UserRound } from 'lucide-react';
import { DataSourceSettingsDialog } from './DataSourceSettingsDialog';

export function DataSourceUserMenu({ onSwitchSource }: { onSwitchSource: () => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  return <>
    <IconButton size="small" aria-label="用户菜单" aria-haspopup="menu" aria-expanded={Boolean(anchor)}
      onClick={(event) => setAnchor(event.currentTarget)} color="inherit">
      <UserRound size={16} />
    </IconButton>
    <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
      <MenuItem onClick={() => { setAnchor(null); setSettingsOpen(true); }}>设置</MenuItem>
    </Menu>
    <DataSourceSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)}
      onSelect={() => { setSettingsOpen(false); onSwitchSource(); }} />
  </>;
}
