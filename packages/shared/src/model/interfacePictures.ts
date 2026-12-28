import { z } from 'zod';
import { INTERFACE_ICONS } from './interfaceIcons.ts';

const INTERFACE_COLORS = ['blue', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'brown', 'gray'] as const;
/** null: nobody has chosen one. */
export const interfacePictureSchema = z.strictObject({ icon: z.enum(INTERFACE_ICONS), color: z.enum(INTERFACE_COLORS) }).nullable();
export type InterfacePicture = z.infer<typeof interfacePictureSchema>;
