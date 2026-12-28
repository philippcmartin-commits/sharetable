import type { PeopleAnswer, RoleSummary } from '@sharetable/shared';
import { Select } from '../parts/Select.tsx';
import { grantPrincipalOptions, rulePrincipalOptions } from './principals.ts';

/** Chooses a person, group, role or everyone, depending on `onlyPeople`. */
export function PrincipalSelect({ label, value, people, roles, onlyPeople = false, placeholder, onChange }: {
  label: string; value: string; people: PeopleAnswer; roles: readonly RoleSummary[]; onlyPeople?: boolean;
  placeholder?: string; onChange: (value: string) => void;
}) {
  const choices = onlyPeople ? grantPrincipalOptions(people) : rulePrincipalOptions(people, roles);
  const options: readonly (readonly [string, string])[] = placeholder === undefined
    ? choices
    : [['', placeholder], ...choices];
  return <Select label={label} value={value} options={options} onChange={onChange} />;
}
