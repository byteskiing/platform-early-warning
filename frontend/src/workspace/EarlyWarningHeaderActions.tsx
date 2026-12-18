import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar, Button, IconButton, useMediaQuery } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import {
  HelpOutline,
  HomeOutlined,
  LoginOutlined,
} from '@mui/icons-material';
import {
  PlatformNotificationTrigger,
} from '@designer-common/platform-notifications';
import {
  PlatformThemeQuickMenu,
  PlatformUserMenu,
} from '@designer-common/platform-components';
import { earlyWarningNotificationStore } from '../providers/notificationStore';
import {
  getPlatformSessionUser,
  signOutPlatformSession,
  startPlatformSignIn,
  subscribePlatformSession,
  type PlatformSessionUser,
} from '../providers/platformSession';
import { getPlatformHelpUrl, getShellHomeUrl } from '../providers/runtimeConfig';

function getAvatarLetters(name: string): string {
  const [first = '', second = ''] = name.trim().split(/\s+/).filter(Boolean);
  if (!first) return '?';
  if (!second) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
}

export interface EarlyWarningHeaderActionsProps {
  /** Optional initial session user (primarily for SSR / unit tests). */
  initialSessionUser?: PlatformSessionUser | null;
}

export function EarlyWarningHeaderActions({
  initialSessionUser = null,
}: EarlyWarningHeaderActionsProps) {
  const theme = useTheme();
  const navigate = useNavigate();
  const compact = useMediaQuery(`(max-width:${theme.platform.workspace.navigationBreakpoint - 1}px)`);
  const [sessionUser, setSessionUser] = useState<PlatformSessionUser | null>(initialSessionUser);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    let active = true;
    void getPlatformSessionUser().then((user) => {
      if (active) setSessionUser(user);
    });
    const unsubscribe = subscribePlatformSession((user) => {
      if (active) setSessionUser(user);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleSignIn = () => {
    setSigningIn(true);
    void startPlatformSignIn().catch(() => {
      setSigningIn(false);
    });
  };

  const controlButtonSx = {
    width: 32,
    height: 32,
    borderRadius: `${theme.platform.shape.control}px`,
  };

  return (
    <>
      <IconButton
        component="a"
        href={getShellHomeUrl()}
        size="small"
        title="返回平台首页"
        aria-label="返回平台首页"
        sx={controlButtonSx}
      >
        <HomeOutlined fontSize="small" />
      </IconButton>

      {!compact ? (
        <IconButton
          size="small"
          onClick={() => window.open(getPlatformHelpUrl(), '_blank', 'noopener,noreferrer')}
          title="帮助"
          aria-label="帮助"
          sx={controlButtonSx}
        >
          <HelpOutline fontSize="small" />
        </IconButton>
      ) : null}

      <PlatformNotificationTrigger
        targetModule="early-warning"
        variant="header"
        label="预警通知"
        panelTitle="工艺预警通知"
        store={earlyWarningNotificationStore}
        onOpenAll={() => window.location.assign(`${getShellHomeUrl().replace(/\/$/, '')}/notifications`)}
        onSelectNotification={(item) => {
          if (item.actionUrl?.startsWith('/early-warning/')) {
            navigate(item.actionUrl);
            return true;
          }
          return false;
        }}
      />

      <PlatformThemeQuickMenu
        buttonSx={controlButtonSx}
        labels={{ theme: '主题', light: '浅色', dark: '深色', system: '跟随系统' }}
      />

      {sessionUser ? (
        <PlatformUserMenu
          displayName={sessionUser.displayName}
          secondaryLabel={
            sessionUser.username && sessionUser.username !== sessionUser.displayName
              ? sessionUser.username
              : null
          }
          includeThemeOptions
          labels={{
            language: '语言',
            theme: '主题',
            light: '浅色',
            dark: '深色',
            system: '跟随系统',
            settings: '外观设置',
            logout: '退出登录',
          }}
          menuAnchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          menuTransformOrigin={{ vertical: 'top', horizontal: 'right' }}
          onOpenSettings={() => navigate('/early-warning/settings/appearance')}
          onLogout={() => void signOutPlatformSession()}
          renderTrigger={({ onClick }) => (
            <IconButton
              size="small"
              onClick={onClick}
              title={sessionUser.displayName}
              aria-label={`Open user menu for ${sessionUser.displayName}`}
              sx={{ width: 40, height: 40, p: 0 }}
            >
              <Avatar
                sx={{
                  width: 32,
                  height: 32,
                  fontSize: '0.875rem',
                  fontWeight: theme.platform.typography.titleSm.fontWeight,
                  backgroundColor: alpha(
                    theme.platform.brand.primary.main,
                    theme.palette.mode === 'dark' ? 0.34 : 0.2,
                  ),
                  color:
                    theme.palette.mode === 'dark'
                      ? theme.platform.brand.primary.contrastText
                      : theme.platform.brand.primary.main,
                  border: `1px solid ${alpha(
                    theme.palette.mode === 'dark'
                      ? theme.platform.brand.primary.contrastText
                      : theme.platform.brand.primary.main,
                    0.28,
                  )}`,
                  boxSizing: 'border-box',
                }}
              >
                {getAvatarLetters(sessionUser.displayName)}
              </Avatar>
            </IconButton>
          )}
        />
      ) : (
        <Button
          size="small"
          variant="outlined"
          startIcon={<LoginOutlined fontSize="small" />}
          disabled={signingIn}
          onClick={handleSignIn}
          aria-label="登录平台"
          sx={(currentTheme) => {
            const chromeHeader = currentTheme.platform.workspace.chrome?.header;
            return {
              height: 32,
              px: 1.25,
              borderRadius: `${currentTheme.platform.shape.control}px`,
              color: chromeHeader?.text ?? currentTheme.platform.text.primary,
              borderColor: chromeHeader?.mutedText ?? currentTheme.platform.border.strong,
              '&:hover': {
                backgroundColor: chromeHeader?.hover ?? currentTheme.platform.state.hover,
                borderColor: chromeHeader?.text ?? currentTheme.platform.text.primary,
              },
            };
          }}
        >
          登录
        </Button>
      )}
    </>
  );
}
