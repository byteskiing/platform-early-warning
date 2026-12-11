// @vitest-environment jsdom
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataSourceUserMenu } from '@/components/DataSourceUserMenu';

vi.mock('lucide-react', () => ({ UserRound: () => null }));
vi.mock('@/providers/runtimeConfig', () => ({ isMockMode: false }));
afterEach(cleanup);

describe('data source settings', () => {
  it('selects mock only through the user settings menu', () => {
    const onSwitchSource = vi.fn();
    render(<DataSourceUserMenu onSwitchSource={onSwitchSource} />);
    expect(screen.queryByRole('radio', { name: '模拟数据' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '用户菜单' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '设置' }));
    expect(screen.getByRole('radio', { name: '真实数据' })).toHaveProperty('checked', true);
    fireEvent.click(screen.getByRole('radio', { name: '模拟数据' }));
    fireEvent.click(screen.getByRole('button', { name: '应用' }));
    expect(onSwitchSource).toHaveBeenCalledOnce();
  });
});
