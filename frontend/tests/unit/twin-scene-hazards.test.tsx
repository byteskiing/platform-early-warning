// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TwinScene from '@/screens/coal-to-olefins/components/TwinScene';

vi.mock('@/screens/coal-to-olefins/components/useTwinViewport', () => ({
  useTwinViewport: () => ({ current: undefined }),
}));

afterEach(cleanup);

describe('TwinScene hazard counts', () => {
  it('aggregates hazardCounts at factory, plant and unit levels while keeping marker text pure', () => {
    const counts = { R1201: 3, V1303: 2 };
    const { rerender } = render(
      <TwinScene active inputs={{ level: 'factory', hazardCounts: counts }} />,
    );
    const plant = screen.getByLabelText('气化装置，有 5 条隐患');
    expect(plant.textContent).toBe('气化装置');
    expect(plant.getAttribute('data-hazard')).toBe('true');
    expect(plant.getAttribute('data-hazard-count')).toBe('5');

    rerender(<TwinScene active inputs={{ level: 'plant', plantId: 'gasification', hazardCounts: counts }} />);
    expect(screen.getByLabelText('气化，有 3 条隐患').getAttribute('data-hazard-count')).toBe('3');
    expect(screen.getByLabelText('闪蒸，有 2 条隐患').getAttribute('data-hazard-count')).toBe('2');

    rerender(<TwinScene active inputs={{ level: 'unit', plantId: 'gasification', unitId: 'gas', hazardCounts: counts }} />);
    const eq = screen.getByLabelText('R1201，有 3 条隐患');
    expect(eq.textContent).toBe('R1201');
    expect(eq.getAttribute('data-hazard-count')).toBe('3');
  });

  it('falls back to count 1 per equipment when only hazardEquipmentIds is provided', () => {
    render(<TwinScene active inputs={{ level: 'unit', plantId: 'gasification', unitId: 'gas', hazardEquipmentIds: ['R1201'] }} />);
    const eq = screen.getByLabelText('R1201，有 1 条隐患');
    expect(eq.getAttribute('data-hazard-count')).toBe('1');
  });
});
