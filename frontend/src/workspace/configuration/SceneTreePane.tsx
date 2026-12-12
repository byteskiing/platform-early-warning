import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Box, Tooltip, useTheme } from '@mui/material';
import {
  AccountTreeOutlined, DomainOutlined, FolderOutlined, MemoryOutlined,
} from '@mui/icons-material';
import {
  PlatformText, PlatformTreeNodeRow, resolveStatusTokens, type PlatformStatusTone,
} from '@designer-common/mui-theme';
import type { SceneDirectoryEntry } from '../../providers/generated/early-warning-api-client';
import { sceneDisplayName } from '../../screens/coal-to-olefins/points';
import { ConfigurationEmpty, configurationSecondaryTextSx } from './ConfigurationLayout';
import type { SceneTree } from './configurationModel';

/** Fixed positions may already include their equipment code in the display name. */
export function fixedSceneName(key: string) {
  const name = sceneDisplayName(key);
  return key && name.endsWith(` ${key}`) ? name.slice(0, -key.length - 1) : name;
}

export interface SceneTreeNodeMeta {
  displayName?: string;
  code?: string;
  kind?: string;
  typeName?: string;
  assetText?: string;
  templateText?: string;
  tone?: PlatformStatusTone;
  statusLabel?: string;
  count?: number;
}

function nodeIcon(kind?: string) {
  switch (kind) {
    case 'factory':
      return <DomainOutlined sx={{ fontSize: 16 }} />;
    case 'plant':
      return <AccountTreeOutlined sx={{ fontSize: 16 }} />;
    case 'equipment':
      return <MemoryOutlined sx={{ fontSize: 16 }} />;
    default:
      return <FolderOutlined sx={{ fontSize: 16 }} />;
  }
}

interface VisibleRow {
  key: string;
  depth: number;
  label: string;
  code?: string;
  meta?: SceneTreeNodeMeta;
  expandable: boolean;
  expanded: boolean;
  position: number;
  siblingCount: number;
  isAll?: boolean;
}

export function SceneTreePane({
  tree, selectedKey, onSelect, search, includeAll = false, allLabel = '全部', allCount,
  ariaLabel = '场景实例树', emptyText = '没有匹配的实例', nodeMeta,
}: {
  tree: SceneTree;
  selectedKey: string;
  onSelect: (sceneKey: string) => void;
  search: string;
  includeAll?: boolean;
  allLabel?: string;
  allCount?: number;
  ariaLabel?: string;
  emptyText?: string;
  nodeMeta?: (entry: SceneDirectoryEntry) => SceneTreeNodeMeta;
}) {
  const theme = useTheme();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [activeKey, setActiveKey] = useState<string>(selectedKey);
  const needle = search.trim().toLowerCase();

  useEffect(() => {
    setActiveKey(selectedKey);
    if (!selectedKey) return;
    setCollapsed((current) => {
      if (!current.size) return current;
      const next = new Set(current);
      let changed = false;
      const seen = new Set<string>();
      let parent = tree.byKey.get(selectedKey)?.entry.parentSceneKey ?? undefined;
      while (parent && !seen.has(parent)) {
        seen.add(parent);
        if (next.delete(parent)) changed = true;
        parent = tree.byKey.get(parent)?.entry.parentSceneKey ?? undefined;
      }
      return changed ? next : current;
    });
  }, [selectedKey, tree]);

  const rows = useMemo<VisibleRow[]>(() => {
    const metas = new Map<string, SceneTreeNodeMeta>();
    for (const { entry } of tree.nodes) {
      const key = entry.sceneKey ?? '';
      if (nodeMeta) metas.set(key, nodeMeta(entry));
    }

    let allowedKeys: Set<string> | undefined;
    if (needle) {
      allowedKeys = new Set<string>();
      for (const { entry } of tree.nodes) {
        const key = entry.sceneKey ?? '';
        const meta = metas.get(key);
        const hit = [
          entry.displayName, entry.numberLabel, entry.sceneKey,
          meta?.displayName, meta?.code, meta?.typeName, meta?.assetText, meta?.templateText,
        ].some((value) => value?.toLowerCase().includes(needle));
        if (!hit) continue;
        const seen = new Set<string>();
        let cursor: string | undefined = key;
        while (cursor && !seen.has(cursor)) {
          seen.add(cursor);
          allowedKeys.add(cursor);
          cursor = tree.byKey.get(cursor)?.entry.parentSceneKey ?? undefined;
        }
      }
    }

    const visibleNodes: Array<{ key: string; depth: number; entry: SceneDirectoryEntry; expandable: boolean; expanded: boolean }> = [];
    const hiddenBranches = new Set<string>();
    for (const { entry, depth } of tree.nodes) {
      const key = entry.sceneKey ?? '';
      const parent = entry.parentSceneKey ?? '';
      if (parent && hiddenBranches.has(parent)) {
        hiddenBranches.add(key);
        continue;
      }
      if (allowedKeys && !allowedKeys.has(key)) continue;
      const children = tree.children.get(key) ?? [];
      const hasVisibleChildren = allowedKeys ? children.some((child) => allowedKeys.has(child)) : children.length > 0;
      const isExpanded = Boolean(needle) || !collapsed.has(key);
      if (hasVisibleChildren && !isExpanded) hiddenBranches.add(key);
      visibleNodes.push({
        key,
        depth,
        entry,
        expandable: hasVisibleChildren,
        expanded: isExpanded,
      });
    }

    const siblingTotals = new Map<string, number>();
    if (includeAll) siblingTotals.set('', 1);
    for (const item of visibleNodes) {
      const parent = item.entry.parentSceneKey && tree.byKey.has(item.entry.parentSceneKey)
        ? item.entry.parentSceneKey
        : '';
      siblingTotals.set(parent, (siblingTotals.get(parent) ?? 0) + 1);
    }

    const siblingPositions = new Map<string, number>();
    const result: VisibleRow[] = [];
    if (includeAll) {
      siblingPositions.set('', 1);
      result.push({
        key: '',
        depth: 0,
        label: allLabel,
        expandable: false,
        expanded: false,
        position: 1,
        siblingCount: siblingTotals.get('') ?? 1,
        isAll: true,
        meta: allCount !== undefined ? { count: allCount } : undefined,
      });
    }

    for (const item of visibleNodes) {
      const parent = item.entry.parentSceneKey && tree.byKey.has(item.entry.parentSceneKey)
        ? item.entry.parentSceneKey
        : '';
      const position = (siblingPositions.get(parent) ?? 0) + 1;
      siblingPositions.set(parent, position);
      const meta = metas.get(item.key);
      const label = meta?.displayName || item.entry.displayName || item.key;
      const code = meta?.code ?? item.entry.numberLabel ?? item.key;
      result.push({
        key: item.key,
        depth: item.depth,
        label,
        code,
        meta,
        expandable: item.expandable,
        expanded: item.expanded,
        position,
        siblingCount: siblingTotals.get(parent) ?? 1,
      });
    }

    if (selectedKey && !tree.byKey.has(selectedKey)) {
      result.push({
        key: selectedKey,
        depth: 0,
        label: selectedKey,
        expandable: false,
        expanded: false,
        position: result.length + 1,
        siblingCount: result.length + 1,
      });
    }

    return result;
  }, [allCount, allLabel, collapsed, includeAll, needle, nodeMeta, selectedKey, tree]);

  function toggleExpand(key: string) {
    if (needle) return;
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!rows.length) return;
    const index = Math.max(0, rows.findIndex((item) => item.key === activeKey));
    const current = rows[index];
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = rows[Math.min(rows.length - 1, index + 1)];
      setActiveKey(next.key);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = rows[Math.max(0, index - 1)];
      setActiveKey(prev.key);
    } else if (event.key === 'ArrowRight' && current.expandable && !current.expanded) {
      event.preventDefault();
      toggleExpand(current.key);
    } else if (event.key === 'ArrowLeft' && current.expandable && current.expanded) {
      event.preventDefault();
      toggleExpand(current.key);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(current.key);
    }
  }

  return (
    <Box
      role="tree"
      aria-label={ariaLabel}
      tabIndex={rows.length ? 0 : undefined}
      onKeyDown={handleKeyDown}
      sx={{ flex: 1, minHeight: 0, overflow: 'auto', py: 0.5, outline: 'none' }}
    >
      {rows.length === 0 ? (
        <ConfigurationEmpty>{emptyText}</ConfigurationEmpty>
      ) : (
        rows.map((item) => {
          const tone = item.meta?.tone;
          const dotColor = tone ? resolveStatusTokens(theme.platform, tone).dot : undefined;
          const trailing = item.meta?.count !== undefined ? (
            <PlatformText level="helper" component="span" sx={[configurationSecondaryTextSx, { fontVariantNumeric: 'tabular-nums' }]}>
              {item.meta.count}
            </PlatformText>
          ) : dotColor ? (
            <Tooltip title={item.meta?.statusLabel ?? ''}>
              <Box
                component="span"
                aria-label={item.meta?.statusLabel}
                sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: dotColor, flexShrink: 0 }}
              />
            </Tooltip>
          ) : undefined;

          return (
            <PlatformTreeNodeRow
              key={item.isAll ? '__all__' : item.key}
              depth={item.depth}
              expandable={item.expandable}
              expanded={item.expanded}
              onToggleExpand={item.expandable ? () => toggleExpand(item.key) : undefined}
              expandAriaLabel={item.expandable ? `${item.expanded ? '折叠' : '展开'} ${item.label}` : undefined}
              reserveChevronSlot={!item.isAll}
              icon={item.isAll ? undefined : nodeIcon(item.meta?.kind)}
              selected={selectedKey === item.key}
              treeItem={{ position: item.position, siblingCount: item.siblingCount, active: activeKey === item.key }}
              onClick={() => {
                setActiveKey(item.key);
                onSelect(item.key);
              }}
              trailing={trailing}
            >
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, minWidth: 0, flex: 1, mr: 1 }}>
                <PlatformText level="compact" component="span" noWrap sx={{ minWidth: 0, flexShrink: 1 }}>{item.label}</PlatformText>
                {item.code && item.code !== item.label && (
                  <PlatformText level="helper" component="span" noWrap sx={[configurationSecondaryTextSx, { flexShrink: 0 }]}>
                    {item.code}
                  </PlatformText>
                )}
              </Box>
            </PlatformTreeNodeRow>
          );
        })
      )}
    </Box>
  );
}
