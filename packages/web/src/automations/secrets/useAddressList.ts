import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { AllowedAddresses } from '@sharetable/shared';
import { say } from '../../parts/Toasts.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { useSubmit } from '../../parts/useSubmit.ts';
import { addressText, isSameAddress, portFrom } from './addresses.ts';
import type { Address } from './addresses.ts';

/** One of the lists of addresses in the own network. The server only takes a whole one. */
interface AddressSource { key: string; read(): Promise<AllowedAddresses>; write(addresses: Address[]): Promise<AllowedAddresses>; /** What is said about a new one. */ added(address: string): string }
export type AddressListState = ReturnType<typeof useAddressList>;

/** A list of addresses, and the form for another one. */
export function useAddressList(source: AddressSource, mayChange: boolean) {
  const loaded = useLoad(source.key, () => source.read());
  const [saved, setSaved] = useState<AllowedAddresses | null>(null);
  const [host, setHost] = useState('');
  const [port, setPort] = useState('');
  const [tried, setTried] = useState(false);
  /** The change is made in the newest list, because somebody else can have changed it. */
  const change = async (next: (now: Address[]) => Address[]): Promise<{ before: Address[]; after: Address[] }> => {
    const { addresses: before } = await source.read();
    const answer = await source.write(next(before));
    setSaved(answer);
    return { before, after: answer.addresses };
  };
  const number = portFrom(port);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    setTried(true);
    if (!mayChange || !host.trim() || number === null) return;
    const { before, after } = await change((now) => [...now, { host: host.trim(), port: number }]);
    const added = after.find((one) => !before.some((other) => isSameAddress(one, other)));
    say(added ? source.added(addressText(added)) : t('This address was in the list already.'));
    setHost(''); setPort(''); setTried(false);
  });
  return {
    mayChange, loaded, all: (saved ?? loaded.data)?.addresses, busy, submit, error,
    host: { value: host, onChange: setHost, error: errorAt('host') ?? (tried && !host.trim() ? t('Enter a name or an address.') : null) },
    port: { value: port, onChange: setPort, error: (tried || port !== '') && number === null ? t('From 1 to 65535.') : null },
    remove: (address: Address) => change((now) => now.filter((one) => !isSameAddress(one, address))),
  };
}
