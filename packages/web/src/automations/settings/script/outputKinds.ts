import { t } from '@sharetable/shared';
import type { ScriptStep } from '../../draft/scripts.ts';

export type Output = NonNullable<ScriptStep['outputs']>[number];
export const OUTPUT_KINDS: readonly (readonly [Output['type'], string])[] = [['string', t('Text')], ['number', t('Number')], ['boolean', t('Yes or no')], ['list', t('List')], ['object', t('Object')]];
export const kindName = (type: Output['type']): string => OUTPUT_KINDS.find(([one]) => one === type)?.[1] ?? type;
