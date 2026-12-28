/** Lets the browser save a text as a file, as if it had been downloaded. */
export function saveFile(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  download(url, name);
  setTimeout(() => { URL.revokeObjectURL(url); }, 0);
}
/** Without a name it is saved as the server calls it. */
export function download(address: string, name = ''): void {
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  link.click();
}
/** Nothing in it that a system could read as a folder or refuse. */
export function safeName(name: string, otherwise: string): string {
  const cleaned = name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned === '' ? otherwise : cleaned;
}
