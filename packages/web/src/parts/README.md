# parts

Pieces that every screen uses. Look here before you build a new one.

- `Button.tsx` `Button`, and `IconButton` for a picture alone.
- `TextField.tsx` an input with name, help and error; `Labelled` for the same around another control.
- `WrittenInput.tsx` a number, date or time that is saved while somebody writes, and shows what is saved after an undo.
- `Dialog.tsx` a window over everything, with a form inside. The first field in it has the focus, which goes back to where it was at the end.
  `useModal.ts` is behind it, also for windows without a form: only `onClose` closes them, however often Escape is pressed. `focusBack.ts` where the focus goes at the end, and after something was added or removed.
- `Sure.tsx` asks before something that can't be undone. `FormError.tsx` what went wrong with a form as a whole.
- `NameDialog.tsx` asks for a name, for something new or renamed.
- `Popover.tsx` a panel at something on the screen; `Menu.tsx` a list of actions in it, and the button with three dots.
- `Select.tsx` one of a few fixed values; `ChoiceList.tsx` one or several of many, with a search.
- `quoted.ts` one name or several in the quotes of the language.
- `Toasts.tsx` short messages: `say(text)`, `sayWith(done, warnings)` for what follows from it, and `tell(promise)` for work whose failure should be told. Every window needs `<Toasts within={ref} />`, because what is outside of it can't be seen or clicked.
- `Loading.tsx` `Loading`, `Failed` with "try again", `Empty` for a place with nothing in it yet.
- `Say.tsx` a sentence of the app with a link or a bold word in it, in every language.
- `RichText.tsx` formatted text to be read, with `linksBelow` for text from elsewhere and `RichBlocks` for a text whose marks were read already. Which marks there are stands in `packages/shared/src/model/marks.ts`.
- `macMenuKey.ts` Shift+F10 on a Mac, where browsers open no menu for it.
- `copyText.ts` copying to the clipboard, and selecting the text where that isn't possible.
- `saveFile.ts` saving a text or an address of the server as a file, with a name that every system takes.
- `When.tsx` how long ago something was; `Day` for a day without a time.
- `QrCode.tsx` draws a text as a QR code; `qr.ts` encodes it: byte mode, versions 1 to 10, level M.
- `useLoad.ts` fetching for a screen. `useSubmit.ts` sending a form once and showing what went wrong.
  `useMedia.ts` whether a media query fits, for what CSS alone can't do.
- `Icon.tsx` shows one of the pictures in `drawings.ts`.

Everything here works with the keyboard and tells screen readers what it is.
