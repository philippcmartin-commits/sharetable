import { z } from 'zod';
import { idSchema } from './ids.ts';
import { INTERFACE_ICONS } from './interfaceIcons.ts';
import { phrase } from '../language/speech.ts';

/**
 * How a form, an interface or a base looks (decision 037). What is missing looks as the app does.
 * The app makes readable colours from these; there is no other way in for styles.
 */
const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, phrase('A colour is written like #1f7a5c'));
const picture = idSchema('picture');
/** What all three have. "Take over the look of the base" copies it. */
const every = { accent: colorSchema.optional(), logo: picture.optional() };
const screen = {
  ...every, /** A wide picture on top. */ banner: picture.optional(),
  /** `soft`: a breath of the accent colour. */ background: z.union([z.enum(['plain', 'soft']), colorSchema]).optional(),
  corners: z.enum(['square', 'slight', 'round']).optional(), /** Without it: as the device. */ scheme: z.enum(['light', 'dark']).optional(),
};
export const baseLookSchema = z.strictObject({ ...every, /** Shown without a logo. */ icon: z.enum(INTERFACE_ICONS).optional() });
export const interfaceLookSchema = z.strictObject(screen);
export const lookSchema = z.strictObject({ ...screen, width: z.enum(['narrow', 'medium', 'wide']).optional(), /** Without it: left. */ logoPlace: z.enum(['left', 'middle']).optional() });
export type BaseLook = z.infer<typeof baseLookSchema>;
export type InterfaceLook = z.infer<typeof interfaceLookSchema>;
export type Look = z.infer<typeof lookSchema>;

/** Where an interface has the list of its pages. Without it: at the side in the app, on top by link. `hidden`: only links between the pages lead on. Builders always have it. */
export const interfaceNavigationSchema = z.enum(['side', 'top', 'hidden']);
export type InterfaceNavigation = z.infer<typeof interfaceNavigationSchema>;
