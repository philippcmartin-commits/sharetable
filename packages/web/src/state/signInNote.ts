import { tabStorage } from './storage.ts';

/** Survives that the page is loaded afresh, which happens if the person was signed in here. Says nothing about them: the next one at this computer can be somebody else. */
const NOTE = 'signInNote';
export const signInNote = {
  read: (): string => tabStorage.read(NOTE) ?? '',
  leave: (text: string): void => { tabStorage.keep(NOTE, text); },
  remove: (): void => { tabStorage.forget(NOTE); },
};
