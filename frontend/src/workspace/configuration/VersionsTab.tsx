import { selectConfigurationPage } from '@designer-common/federation/earlyWarningNavigation';
import { useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow,
} from '@mui/material';
import { PlatformStatusIndicator, PlatformText, platformMuiPatterns } from '@designer-common/mui-theme';
import type { BindingVersion } from '../../providers/generated/early-warning-api-client';
import { platformBindings, screenRequestError } from '../../providers/platformScreens';
import { useConfiguration } from './ConfigurationContext';
import { ConfigurationBody, ConfigurationEmpty, configurationTableSx } from './ConfigurationLayout';

export function VersionsTab() {
  const { screenId, request, draftId, status, activeVersion, versionsQuery: versions, acceptDraft, updateParams } = useConfiguration();
  const [target, setTarget] = useState<{ version: BindingVersion; draftId: string; pending: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Restoring creates a new draft with the old content; it is never published until it passes the check again.
  async function restore() {
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      await acceptDraft(await platformBindings(request).restoreDraft(screenId, target.version.version!, { draftId: target.draftId }));
      setTarget(null);
      updateParams((next) => selectConfigurationPage(next, 'publish'));
    } catch (cause) {
      setError(screenRequestError(cause, '无法恢复为草稿，请重试'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfigurationBody>
      <TableContainer sx={{ flex: 1, minHeight: 120, overflow: 'auto' }}>
        <Table size="small" stickyHeader aria-label="已发布版本" sx={[configurationTableSx, { minWidth: 560 }]}>
          <TableHead>
            <TableRow>
              <TableCell scope="col">版本</TableCell>
              <TableCell scope="col">发布时间</TableCell>
              <TableCell scope="col">发布人</TableCell>
              <TableCell scope="col">状态</TableCell>
              <TableCell scope="col" align="right">操作</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {(versions.data ?? []).map((version) => {
              const live = version.version === activeVersion?.version;
              return (
                <TableRow key={version.version} hover>
                  <TableCell component="th" scope="row">v{version.version}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {version.appliedAt ? new Date(version.appliedAt).toLocaleString('zh-CN') : '—'}
                  </TableCell>
                  <TableCell>{version.appliedBy != null ? `用户 ${version.appliedBy}` : '—'}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {live ? <PlatformStatusIndicator status="success" variant="dot" size="small" label="生效中" /> : '—'}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Button
                      size="small" disabled={!draftId || status === 'loading' || versions.isError || busy || (live && status === 'published')}
                      onClick={() => {
                        if (!draftId) return;
                        setError('');
                        setTarget({ version, draftId, pending: status === 'pending' });
                      }}
                    >
                      恢复为草稿
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {versions.data && !versions.data.length && (
              <TableRow><TableCell colSpan={5}><ConfigurationEmpty>尚未发布过版本</ConfigurationEmpty></TableCell></TableRow>
            )}
            {versions.isError && (
              <TableRow><TableCell colSpan={5}><Alert severity="error">{screenRequestError(versions.error, '无法读取版本列表')}</Alert></TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <Dialog
        open={Boolean(target)} onClose={busy ? undefined : () => setTarget(null)} maxWidth="xs" fullWidth
        aria-labelledby="restore-version-title" sx={platformMuiPatterns.dialog.standard}
      >
        <DialogTitle id="restore-version-title">恢复为草稿</DialogTitle>
        <DialogContent>
          <PlatformText level="body" component="p">
            {`用 v${target?.version.version} 的内容覆盖当前草稿？${
              target?.pending ? '当前未发布的草稿变更将被覆盖。' : ''
            }生效中的画面不变，重新质检后才会发布为新版本；已提交的点位绑定不随版本回退。`}
          </PlatformText>
          {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setTarget(null)}>取消</Button>
          <Button variant="contained" disableElevation disabled={busy} onClick={() => void restore()}>恢复为草稿</Button>
        </DialogActions>
      </Dialog>
    </ConfigurationBody>
  );
}
