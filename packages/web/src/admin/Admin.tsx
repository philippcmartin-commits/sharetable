import { t } from '@sharetable/shared';
import { usePlace } from '../state/place.ts';
import { SignInSettings } from '../sso/Settings.tsx';
import { signedInAs } from '../state/session.ts';
import { Go } from '../shell/Go.tsx';
import { Ai } from './Ai.tsx';
import { Audit } from './Audit.tsx';
import { Backups } from './Backups.tsx';
import { Email } from './Email.tsx';
import { Groups } from './Groups.tsx';
import { Managers } from './Managers.tsx';
import { Network } from './Network.tsx';
import { Roles } from './Roles.tsx';
import { Server } from './Server.tsx';
import { Settings } from './Settings.tsx';
import { Users } from './Users.tsx';
import styles from './Admin.module.css';

/** Users, groups, roles, managers, the audit log, the server and its settings. The links show only what the person may see. */
export default function Admin() {
  const place = usePlace();
  const info = signedInAs();
  const sections: readonly { name: string; title: string }[] = [
    ...(info?.canManageUsers === true ? [
      { name: 'users', title: t('Users') },
      { name: 'groups', title: t('Groups') },
      { name: 'roles', title: t('Roles') },
      { name: 'managers', title: t('Managers') },
      { name: 'audit', title: t('Audit log') },
    ] : []),
    ...(info?.canManageSettings === true ? [
      { name: 'server', title: t('This server') },
      { name: 'backups', title: t('Backups') },
      { name: 'network', title: t('Network') },
      { name: 'settings', title: t('Settings') },
      { name: 'sign-in', title: t('Signing in') },
      { name: 'email', title: t('Email') },
      { name: 'ai', title: t('AI') },
    ] : []),
  ];
  const wanted = place.page === 'admin' ? place.section : 'users';
  const section = sections.some((one) => one.name === wanted) ? wanted : sections[0]?.name ?? 'users';
  return (
    <div className={styles['page']}>
      <header>
        <h1>{t('Users and settings')}</h1>
        {info?.canManageSettings === true && <Go to={{ page: 'firstSteps', purpose: null, step: null, secret: '' }}>{t('First steps')}</Go>}
      </header>
      <nav aria-label={t('Sections')} className={styles['tabs']}>
        {sections.map((one) => (
          <Go key={one.name} to={{ page: 'admin', section: one.name }} current={one.name === section}>{one.title}</Go>
        ))}
      </nav>
      {section === 'users' && <Users />}
      {section === 'groups' && <Groups />}
      {section === 'roles' && <Roles />}
      {section === 'managers' && <Managers />}
      {section === 'server' && <Server />}
      {section === 'backups' && <Backups />}
      {section === 'network' && <Network />}
      {section === 'settings' && <Settings />}
      {section === 'sign-in' && <SignInSettings />}
      {section === 'email' && <Email />}
      {section === 'ai' && <Ai />}
      {section === 'audit' && <Audit />}
    </div>
  );
}
