import { t } from '@toastable/shared';
import type { Look } from '@toastable/shared';

/** Looks to begin with. They leave the pictures alone. */
export const READY: readonly { id: string; name: string; look: Pick<Look, 'accent' | 'background' | 'corners' | 'scheme'> }[] = [
  { id: 'meadow', name: t('Meadow'), look: { accent: '#2f7d4f', background: 'soft', corners: 'slight' } },
  { id: 'harbour', name: t('Harbour'), look: { accent: '#1f5fa8', background: 'soft', corners: 'round' } },
  { id: 'brick', name: t('Brick'), look: { accent: '#a8452c', background: 'plain', corners: 'square' } },
  { id: 'plum', name: t('Plum'), look: { accent: '#7a3b8f', background: 'soft', corners: 'round' } },
  { id: 'sunflower', name: t('Sunflower'), look: { accent: '#d99a00', background: '#fff3cf', corners: 'slight' } },
  { id: 'slate', name: t('Slate'), look: { accent: '#47566b', background: '#dfe5ec', corners: 'square' } },
  { id: 'rose', name: t('Rose'), look: { accent: '#c2406f', background: 'soft', corners: 'round' } },
  { id: 'night', name: t('Night'), look: { accent: '#7fb0ff', background: '#141d33', corners: 'slight', scheme: 'dark' } },
];
