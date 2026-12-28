/** One plain address and nothing else: no name, no second address, no space, no line break. An address with anything more could end a line of the mail and begin another one. */
const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
export const isMailAddress = (text: string): boolean => text.length <= 254 && ADDRESS.test(text) && !text.includes('..');
