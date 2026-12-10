import { lazy, type ComponentType } from 'react';
import type { ScreenRuntimeView } from '../providers/screenRuntime';

export interface RegisteredScreenProps {
  screenId: string;
  screenName?: string;
  /** Resolved runtime; demo sessions receive the mock runtime. */
  runtime?: ScreenRuntimeView;
  onBack: () => void;
}

export interface ScreenTemplateEntry {
  templateKey: string;
  label: string;
  description: string;
  plantName: string;
  component: ComponentType<RegisteredScreenProps>;
}

const CoalToOlefinsScreen = lazy(() => import('./coal-to-olefins/CoalToOlefinsScreen'));

const SCREEN_TEMPLATES: Record<string, ScreenTemplateEntry> = {
  'coal-to-olefins': {
    templateKey: 'coal-to-olefins',
    label: '煤制烯烃全厂工艺智能预警驾驶舱',
    description: '涵盖全厂 25 个工艺区及水煤浆加压气化装置 6 大核心单元的三维数字孪生与智能预警驾驶舱',
    plantName: '煤制烯烃示范基地',
    component: CoalToOlefinsScreen,
  },
};

export function listScreenTemplates(): ScreenTemplateEntry[] {
  return Object.values(SCREEN_TEMPLATES);
}

export function resolveScreenComponent(
  screenId: string,
  templateKey?: string,
): ComponentType<RegisteredScreenProps> | null {
  if (templateKey && SCREEN_TEMPLATES[templateKey]) {
    return SCREEN_TEMPLATES[templateKey].component;
  }
  if (SCREEN_TEMPLATES[screenId]) {
    return SCREEN_TEMPLATES[screenId].component;
  }
  return SCREEN_TEMPLATES['coal-to-olefins']?.component ?? null;
}
