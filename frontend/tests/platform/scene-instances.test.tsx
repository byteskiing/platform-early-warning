import { describe, expect, it } from 'vitest';
import type { BindingDraft, SceneDirectoryEntry } from '@/providers/generated/early-warning-api-client';
import { buttonTags, planDraft, planTypes, renderConfiguration } from './configuration-fixtures';

const treeHtml = (html: string) =>
  html.split('data-platform-workspace-middle')[1]?.split('data-platform-workspace-main')[0] ?? '';

describe('scene instances tab', () => {
  it('lists the plan as a tree and tells groups, unassigned devices and service apart', () => {
    const html = renderConfiguration('');
    const tree = treeHtml(html);
    expect(tree).toContain('role="tree"');
    expect(tree).toContain('aria-label="场景实例"');
    // Parents come right before their children whatever order the directory uses.
    const order = ['S0011', 'S0012', 'S0015', 'S0019', 'S0021', 'S0022'].map((code) => tree.indexOf(code));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const label of ['全厂', '气化炉', '水煤浆气化炉', '分组', '待指定资产', '已投用', '未投用', '气化炉运行参数']) {
      expect(html).toContain(label);
    }
    // A device without a display name falls back to its type name.
    expect(tree).toContain('文丘里洗涤器</span>');
    expect(html).not.toContain('已映射');
  });

  it('shows an unassigned group with selected points as needing an asset', () => {
    const draft = { ...planDraft, bindings: { ...planDraft.bindings!, plan: {
      ...planDraft.bindings!.plan!, instances: planDraft.bindings!.plan!.instances!.map((node) =>
        node.sceneKey === 'S0015' ? { ...node, optionalParameters: ['UNIT_HEALTH'] } : node),
    } } };
    const types = { ...planTypes, types: planTypes.types!.map((type) => type.sceneTypeKey === 'gasification-unit'
      ? { ...type, parameters: [{ parameterKey: 'UNIT_HEALTH', required: false }] } : type) };
    const html = renderConfiguration('', { draft, types });
    const row = (html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []).find((item) => item.includes('S0015'));
    expect(row).toContain('待指定资产');
  });

  it('sums up the devices that are built and in service against the plan', () => {
    expect(renderConfiguration('')).toContain('设备投用 1 / 2 已建，计划 3');
  });

  it('shows parameter coverage and links a missing key to the Equipment catalog', () => {
    const html = renderConfiguration('');
    expect(html).toContain('查看 1 个缺项');
    expect(html).toContain('OXYGEN_COAL_RATIO');
    expect(html).toContain('parameter-catalog/2/edit');
    expect(html).toContain('去设备管理补参数');
    expect(html).toContain('1 / 2');
    expect(html).toContain('1 / 1');
  });

  it('offers add, edit and keeps a parent until its children are gone', () => {
    const parentHtml = renderConfiguration('?scene=S0015');
    expect(buttonTags(parentHtml, '新增实例')).toHaveLength(1);
    expect(buttonTags(parentHtml, '新增子实例')).toHaveLength(1);
    expect(buttonTags(parentHtml, '编辑')).toHaveLength(1);
    const removeParent = parentHtml.match(/<button[^>]*aria-label="移除实例 S0015"[^>]*>/)![0];
    expect(removeParent).toContain('disabled');

    const leafHtml = renderConfiguration('?scene=S0019');
    const removeLeaf = leafHtml.match(/<button[^>]*aria-label="移除实例 S0019"[^>]*>/)![0];
    expect(removeLeaf).not.toContain('disabled');
  });

  it('narrows the tree by instance, type or asset while keeping ancestor branches', () => {
    const tree = treeHtml(renderConfiguration('?pq=文丘里'));
    expect(tree).toContain('S0011');
    expect(tree).toContain('S0012');
    expect(tree).toContain('S0015');
    expect(tree).toContain('S0021');
    expect(tree).toContain('S0022');
    expect(tree).not.toContain('S0019');
    expect(treeHtml(renderConfiguration('?pq=气化炉 A'))).toContain('S0019');
    expect(treeHtml(renderConfiguration('?pq=zzz'))).toContain('没有匹配的实例');
    expect(renderConfiguration('', { directory: [] })).toContain('当前驾驶舱暂无场景');
  });

  it('opens an instance read-only in the right detail pane before editing', () => {
    const html = renderConfiguration('?scene=S0019');
    expect(html).toContain('S0019 水煤浆气化炉');
    expect(buttonTags(html, '编辑')).toHaveLength(1);
    expect(buttonTags(html, '查看点位')).toHaveLength(1);
    expect(html).not.toContain('<select');
    expect(html).not.toContain('<form');
  });

  it('uses the fixed scene list when a template has no instance directory', () => {
    const fixed: BindingDraft = { draftId: 'draft-3', bindings: {
      scenes: [{ sceneKey: 'R1201', assetId: 286, parameterTemplateId: 2 }],
    } };
    const html = renderConfiguration('?tab=scenes', {
      draft: fixed, directory: null, scenes: ['R1201', 'T1301'], types: { types: [], anchors: [] },
    });
    expect(html).toContain('已映射 1 / 2');
    expect(treeHtml(html)).toContain('R1201');
    expect(treeHtml(html)).toContain('T1301');
    expect(html).toContain('R1201 水煤浆气化炉</');
    expect(html).not.toContain('水煤浆气化炉 R1201');
    expect(buttonTags(html, '编辑')).toHaveLength(1);
  });

  it('maps fixed positions without a plan', () => {
    const fixed: BindingDraft = {
      draftId: 'draft-3',
      bindings: { scenes: [{ sceneKey: 'R1201', assetId: 17, parameterTemplateId: 5 }] },
    };
    const directory: SceneDirectoryEntry[] = [
      { sceneKey: 'R1201', sceneNumber: 1201, numberLabel: 'R1201', sceneTypeKey: 'unit', inService: true },
      { sceneKey: 'T1301', sceneNumber: 1301, numberLabel: 'T1301', sceneTypeKey: 'unit', inService: true },
    ];
    const html = renderConfiguration('?tab=scenes&scene=T1301', { draft: fixed, directory, types: { types: [], anchors: [] } });
    expect(html).toContain('已映射 1 / 2');
    expect(html).toContain('待指定资产');
    expect(buttonTags(html, '新增实例')).toHaveLength(0);
    expect(buttonTags(html, '编辑')).toHaveLength(1);
    const bound = renderConfiguration('?tab=scenes&scene=R1201', { draft: fixed, directory, types: { types: [], anchors: [] } });
    expect(bound).toContain('已映射');
  });
});
