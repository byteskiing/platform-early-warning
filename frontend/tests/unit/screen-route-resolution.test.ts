import { describe, expect, it, vi } from 'vitest';
import { resolveScreenRoute } from '@/workspace/screenNavigation';

vi.mock('@/providers/runtimeConfig', () => ({ getShellHomeUrl: () => 'http://localhost:5173' }));

const created = { id: '018a566b-413c-446f-b6cc-ec7433cff1e2', templateKey: 'coal-to-olefins' };
const second = { id: 'b0e2a0f4-3b7f-4f3f-9a2f-1f0e0ef7a111', templateKey: 'coal-to-olefins' };

describe('cockpit route resolution', () => {
  it('opens the created screen for the template-key route', () => {
    expect(resolveScreenRoute([created], 'coal-to-olefins')).toBe(created);
  });

  it('keeps the explicit screen id authoritative', () => {
    expect(resolveScreenRoute([created, second], created.id)).toBe(created);
  });

  it('leaves the template route alone while several screens share the template', () => {
    expect(resolveScreenRoute([created, second], 'coal-to-olefins')).toBeUndefined();
  });

  it('ignores unknown segments and screens without a template key', () => {
    expect(resolveScreenRoute([{ id: 'x1' }], 'coal-to-olefins')).toBeUndefined();
    expect(resolveScreenRoute([created], 'unknown-template')).toBeUndefined();
  });
});
