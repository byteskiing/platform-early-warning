import { Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, FormControlLabel, FormLabel, Radio, RadioGroup } from '@mui/material';
import { useState, useEffect } from 'react';
import { isMockMode } from '../providers/runtimeConfig';

export function DataSourceSettingsDialog({ open, onClose, onSelect, onAppearance }: {
  open: boolean;
  onClose: () => void;
  onAppearance?: () => void;
  onSelect: (mock: boolean) => void;
}) {
  const [mode, setMode] = useState(isMockMode ? 'mock' : 'real');
  useEffect(() => { if (open) setMode(isMockMode ? 'mock' : 'real'); }, [open]);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>设置</DialogTitle>
      <DialogContent>
        <FormControl>
          <FormLabel id="early-warning-source-label">数据源</FormLabel>
          <RadioGroup aria-labelledby="early-warning-source-label" value={mode} onChange={(event) => setMode(event.target.value)}>
            <FormControlLabel value="real" control={<Radio />} label="真实数据" />
            <FormControlLabel value="mock" control={<Radio />} label="模拟数据" />
          </RadioGroup>
        </FormControl>
      </DialogContent>
      <DialogActions>
        {onAppearance && <Button onClick={onAppearance}>外观设置</Button>}
        <Button onClick={onClose}>取消</Button>
        <Button variant="contained" onClick={() => mode === (isMockMode ? 'mock' : 'real') ? onClose() : onSelect(mode === 'mock')}>应用</Button>
      </DialogActions>
    </Dialog>
  );
}
