import { createContext, useContext } from 'react';

/** Set around the pages that somebody opened by link. Nothing in there may tell who is signed in on this computer, also when they only try the link out. */
const Stranger = createContext(false);
export const StrangerProvider = Stranger.Provider;
export const useIsStranger = (): boolean => useContext(Stranger);
