import { describe, expect, it } from 'vitest';
import { nextIdleFrameDeadline } from '../../src/screens/coal-to-olefins/scene/core/sceneLoopAndCameras';

describe('Early Warning idle scene frame timing', () => {
  it.each([60, 120])('keeps a 30 FPS cadence on a %i Hz display with timestamp jitter', (refreshHz) => {
    const step = 1000 / refreshHz;
    const renderedFrames: number[] = [];
    let deadline = 0;

    for (let frame = 0; frame < refreshHz * 2; frame++) {
      const now = frame * step + Math.sin(frame) * 0.25;
      const next = nextIdleFrameDeadline(now, deadline);
      if (next !== null) {
        renderedFrames.push(frame);
        deadline = next;
      }
    }

    expect(renderedFrames).toEqual(Array.from({ length: 60 }, (_, frame) => frame * refreshHz / 30));
  });

  it('schedules from the current frame after a long interruption', () => {
    const next = nextIdleFrameDeadline(1000, 100);
    expect(next).toBeCloseTo(1000 + 1000 / 30);
    expect(nextIdleFrameDeadline(1016, next!)).toBeNull();
  });
});
