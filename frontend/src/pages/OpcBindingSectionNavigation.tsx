import { useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Box, Button, Drawer, IconButton, List, ListItem, ListItemButton, Stack, Typography, useMediaQuery } from '@mui/material';
import { CloseOutlined, ViewSidebarOutlined } from '@mui/icons-material';
import { useTheme } from '@mui/material/styles';

type SectionOption = { key: string; label: string };

export function OpcBindingSectionNavigation({ options }: { options: SectionOption[] }) {
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up('lg'), { defaultMatches: true });

  if (!wide) return <SectionDrawer options={options} />;

  return (
    <Box sx={{ overflow: 'auto', borderRight: 1, borderColor: 'divider' }}>
      <Typography component="h2" variant="subtitle2" sx={{ px: 2, py: 1.5 }}>
        画面分区
      </Typography>
      <SectionLinks options={options} />
    </Box>
  );
}

function SectionDrawer({ options }: { options: SectionOption[] }) {
  const [open, setOpen] = useState(false);
  const [params] = useSearchParams();
  const drawerId = useId();
  const headingId = useId();
  const section = params.get('section') || '';
  const label = options.find(({ key }) => key === section)?.label;
  const close = () => setOpen(false);

  return (
    <>
      <Button
        size="small"
        variant="outlined"
        startIcon={<ViewSidebarOutlined fontSize="small" />}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? drawerId : undefined}
        onClick={() => setOpen(true)}
        sx={{ justifySelf: 'start', mx: 1.5, mt: 1 }}
      >
        画面分区 · {label}
      </Button>
      <Drawer
        open={open}
        onClose={close}
        slotProps={{
          paper: {
            id: drawerId,
            'aria-labelledby': headingId,
            sx: (theme) => ({ width: `min(100%, ${theme.spacing(30)})` }),
          },
        }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: 1 }}>
          <Typography id={headingId} component="h2" variant="subtitle2">画面分区</Typography>
          <IconButton autoFocus size="small" aria-label="关闭分区导航" onClick={close}>
            <CloseOutlined fontSize="small" />
          </IconButton>
        </Stack>
        <SectionLinks options={options} onSelect={close} />
      </Drawer>
    </>
  );
}

function SectionLinks({ options, onSelect }: { options: SectionOption[]; onSelect?: () => void }) {
  const [params] = useSearchParams();
  const section = params.get('section') || '';

  return (
    <Box component="nav" aria-label="画面分区">
      <List disablePadding>
        {options.map(({ key, label }) => {
          const next = new URLSearchParams(params);
          if (key) next.set('section', key);
          else next.delete('section');
          const selected = section === key;
          if (!selected) next.delete('page');

          return (
            <ListItem key={key} disablePadding>
              <ListItemButton
                component={Link}
                to={{ search: next.toString() }}
                selected={selected}
                aria-current={selected ? 'true' : undefined}
                onClick={onSelect}
              >
                <Typography variant="body2" noWrap>{label}</Typography>
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>
    </Box>
  );
}
