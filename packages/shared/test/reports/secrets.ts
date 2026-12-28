/** Invented, one or more of every kind that may never get into a report. The tests of the setup and of the app use them too. */
export const SECRETS = {
  password: 'nine-slow-trains', setupCode: 'K7QX-93MD-PLUM', linkSecret: 'fGh7_kLm2-Qw', apiToken: 'stp_9f8e7d6c5b4a', cookie: 'sid=0a1b2c3d4e', email: 'mira.okafor@kiteworks.example',
  person: 'Mira Okafor', base: 'Kiteworks Payroll', table: 'Salaries', field: 'Bonus', record: 'Dismissal of Jonas', phone: '0171 5550123', id: 'recZ81kQm42', account: 'mira.o', folder: 'Kite Files',
  computer: 'MIRA-LAPTOP', mac: 'okafors-macbook.local', macAlone: 'okafors-macbook', address: '192.168.7.23', port: '4399', host: 'tables.kiteworks.example', year: '1987',
} as const;
const pieces = Object.values(SECRETS).flatMap((secret) => [secret, ...secret.split(/[\s@=]+/)]).filter((piece) => piece.length > 2 && !['Files', 'sid'].includes(piece));
/** Which of them, or which parts of them, stand in a text. */
export const secretsIn = (text: string): string[] => pieces.filter((piece) => text.toLowerCase().includes(piece.toLowerCase()));
