import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { BindingVersion, ScreenBindings } from '@/providers/generated/early-warning-api-client';
import OpcBindingsPage from '@/workspace/OpcBindingsPage';
import {
  buttonTags, createClient, liveVersion, pageText, planDraft, renderConfiguration, screenId, themed,
} from './configuration-fixtures';

/** The second batch: the draft has put the scrubber in service, the live version has not. */
const commissioned = (source: ScreenBindings): ScreenBindings => ({
  ...source,
  plan: source.plan && {
    ...source.plan,
    instances: (source.plan.instances ?? []).map((node) => (node.sceneKey === 'S0021' ? { ...node, inService: true } : node)),
  },
});

const v1: BindingVersion = { version: 1, appliedBy: 1, appliedAt: '2026-12-11T08:00:00Z', draftId: 'draft-1' };
const secondBatch: ScreenBindings = commissioned(planDraft.bindings!);
const passing = {
  draftId: 'draft-9', canPublish: true, bindingRevision: 'checked-rev', boundPoints: 2, requiredPoints: 2,
  equipmentCoverage: { plannedCount: 3, assignedCount: 2, inServiceCount: 2 }, issues: [],
};

describe('check and publish tab', () => {
  it('lists what publishing changes against the live version and publishes a passing draft', () => {
    const html = renderConfiguration('?tab=publish', { draft: { draftId: 'draft-9', bindings: secondBatch }, published: planDraft.bindings, check: passing });
    const text = pageText(html);
    expect(text).toContain('生效版 v2，草稿有未发布变更');
    expect(text).toContain('本次发布变更（1）|实例|变更|S0021 文丘里洗涤器 A|投用|');
    expect(text).toContain('投用 2 / 已建 2，计划 3');
    expect(text).toContain('已绑定 2 / 共 2');
    expect(text).toContain('质检通过，没有待处理问题');
    expect(buttonTags(html, '发布')).toHaveLength(1);
    expect(buttonTags(html, '发布')[0]).not.toContain('disabled');
  });

  it('blocks a failing draft and sends every issue to where it is fixed', () => {
    const html = renderConfiguration('?tab=publish', {
      draft: { draftId: 'draft-9', bindings: secondBatch },
      published: planDraft.bindings,
      check: {
        draftId: 'draft-9', canPublish: false, boundPoints: 1, requiredPoints: 2,
        issues: [
          { sheet: 'Scenes', key: 'S0022', code: 'scene_asset_required' },
          { sheet: 'Points', key: 'S0021/VENTURI_DP', code: 'unbound' },
        ],
      },
    });
    const text = pageText(html);
    expect(text).toContain('待处理问题（2）');
    expect(text).toContain('2 项问题');
    expect(text).toContain('|场景|S0022|已投用的设备尚未指定资产|定位|');
    expect(text).toContain('|点位|S0021 文丘里洗涤器 A / VENTURI_DP|尚未绑定点位|定位|');
    expect(buttonTags(html, '发布')[0]).toContain('disabled');
  });

  it('treats the first publish as all new', () => {
    const text = pageText(renderConfiguration('?tab=publish', {
      draft: { draftId: 'draft-9', bindings: planDraft.bindings }, versions: [], check: passing,
    }));
    expect(text).toContain('未发布');
    expect(text).toContain('本次发布变更（6）');
    expect(text).toContain('S0011|新增实例，投用|');
    expect(text).not.toContain('没有变更');
  });

  it('calls nothing new until the live version has been read', () => {
    // The server has not answered `versions/{version}` yet, so the diff must stay empty and publishing wait.
    const html = renderToStaticMarkup(themed(createClient({ draft: { draftId: 'draft-9', bindings: secondBatch }, check: passing }),
      <MemoryRouter initialEntries={[`/screens/${screenId}?tab=publish`]}>
        <Routes><Route path="/screens/:screenId" element={<OpcBindingsPage />} /></Routes>
      </MemoryRouter>));
    const text = pageText(html);
    expect(text).toContain('本次发布变更（0）');
    expect(text).toContain('正在读取版本');
    expect(text).not.toContain('新增实例');
    expect(buttonTags(html, '发布')[0]).toContain('disabled');
  });

  it('allows a checked pending draft even when the displayed diff is empty', () => {
    const html = renderConfiguration('?tab=publish', {
      draft: { draftId: 'draft-9', bindings: planDraft.bindings }, published: planDraft.bindings, check: passing,
    });
    expect(pageText(html)).toContain('没有变更');
    expect(buttonTags(html, '发布')[0]).not.toContain('disabled');
  });

  it('has nothing to publish while the draft is the live version', () => {
    const text = pageText(renderConfiguration('?tab=publish', {
      draft: { draftId: liveVersion.draftId, bindings: planDraft.bindings }, published: planDraft.bindings,
      check: { draftId: liveVersion.draftId, canPublish: true, issues: [] },
    }));
    expect(text).toContain('与生效版一致');
    expect(text).toContain('没有待发布的变更');
    expect(text).toContain('草稿与生效版一致');
    expect(renderConfiguration('?tab=publish', { draft: { draftId: liveVersion.draftId, bindings: planDraft.bindings } }))
      .not.toContain('>发布</button>');
  });

  it('shows the live display name for an instance removed from the draft', () => {
    const pruned: ScreenBindings = {
      ...planDraft.bindings!,
      scenes: (planDraft.bindings!.scenes ?? []).filter((scene) => scene.sceneKey !== 'S0021'),
      plan: {
        ...planDraft.bindings!.plan!,
        instances: (planDraft.bindings!.plan!.instances ?? []).filter((node) => node.sceneKey !== 'S0021'),
      },
    };
    const directory = planDraft.bindings!.plan!.instances!
      .filter((node) => node.sceneKey !== 'S0021')
      .map((node) => ({ sceneKey: node.sceneKey, sceneNumber: node.sceneNumber, numberLabel: node.sceneKey, sceneTypeKey: node.sceneTypeKey, displayName: node.displayName, inService: node.inService }));
    const text = pageText(renderConfiguration('?tab=publish', {
      draft: { draftId: 'draft-9', bindings: pruned }, directory, published: planDraft.bindings, check: passing,
    }));
    expect(text).toContain('S0021 文丘里洗涤器 A|移除实例');
  });
});

describe('versions tab', () => {
  it('marks the live version and lets any older version become the draft', () => {
    const html = renderConfiguration('?tab=versions', { versions: [liveVersion, v1] });
    const [live, older] = pageText(html).split('|v1|');
    expect(html).toContain('aria-label="已发布版本"');
    expect(live).toMatch(/\|v2\|[^|]*\|用户 1\|生效中\|恢复为草稿$/);
    expect(older).toMatch(/^[^|]*\|用户 1\|—\|恢复为草稿\|/);
    expect(older).not.toContain('生效中');
    const restore = buttonTags(html, '恢复为草稿');
    expect(restore).toHaveLength(2);
    expect(restore.some((tag) => tag.includes('disabled'))).toBe(false);
  });

  it('does not restore the live version onto an in-sync draft', () => {
    const html = renderConfiguration('?tab=versions', {
      draft: { draftId: liveVersion.draftId, bindings: planDraft.bindings }, versions: [liveVersion, v1],
    });
    const restore = buttonTags(html, '恢复为草稿');
    expect(restore[0]).toContain('disabled');
    expect(restore[1]).not.toContain('disabled');
  });

  it('says so before the first publish', () => {
    expect(renderConfiguration('?tab=versions', { versions: [] })).toContain('尚未发布过版本');
  });
});
