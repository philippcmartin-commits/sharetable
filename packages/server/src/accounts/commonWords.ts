/**
 * Data for passwordRules.ts: the pieces common passwords are built from. Written for this project, not copied from a list.
 * English and German, lower case. "correcthorsebatterystaple" is here because everyone knows the example.
 */
export const COMMON_WORDS: readonly string[] = `
password passwort passwd passwords pass pwd kennwort geheim geheimnis secret secrets topsecret login logon signin access zugang zugriff account konto
admin administrator administration root user username benutzer gast guest test testing tester demo default standard changeme change master server system
toastable sharetable airtable database datenbank table tabelle base computer internet windows microsoft google apple android iphone samsung facebook youtube instagram
linkedin netflix amazon website email mail office excel word laptop desktop network netzwerk router wlan wifi firewall security sicherheit
welcome willkommen hello hallo hey servus moin hi goodbye thanks danke please bitte sorry ja nein yes no okay
love liebe lover iloveyou ichliebedich ily baby babe honey schatz schatzi sweetheart darling engel angel princess prinzessin prince prinz king koenig queen
letmein openme open sesame trustno trust unbelievable incredible whatever nothing nichts something anything everything alles forever immer always never nie
my mein meine me mich you dich du your dein i ich we wir is ist the der die das and und to for fuer of von in on a an it so not nicht new neu neues neue old alt alte
spring summer autumn fall winter fruehling frühling sommer herbst sonne sunshine sun mond moon star stars sterne stern sky himmel rain regen snow schnee
january february march april may june july august september october november december januar februar maerz märz mai juni juli oktober dezember
monday tuesday wednesday thursday friday saturday sunday montag dienstag mittwoch donnerstag freitag samstag sonntag today heute tomorrow morgen
football fussball fußball soccer baseball basketball hockey tennis golf handball volleyball sport sports player spieler gamer gaming game games champion winner
liverpool manchester chelsea arsenal barcelona madrid juventus bayern muenchen münchen dortmund borussia schalke hamburg berlin koeln köln frankfurt stuttgart
leipzig dresden hannover bremen vienna wien zuerich zürich london paris newyork york america england germany deutschland austria oesterreich österreich schweiz europe europa
dragon drache monkey affe tiger lion loewe löwe bear baer bär wolf eagle adler horse pferd dog hund cat katze mouse maus bird vogel fish fisch butterfly schmetterling
bunny hase panther jaguar cobra shark dolphin delfin unicorn einhorn phoenix falcon spider penguin
superman batman spiderman pokemon pikachu starwars skywalker matrix ninja pirate zombie wizard magic magie zauber hunter jaeger jäger killer warrior ranger soldier
shadow ghost devil teufel jesus christ gott god heaven faith hope hoffnung freedom freiheit peace frieden power kraft energy energie
michael thomas andreas stefan stephan christian daniel martin peter markus marcus alexander sebastian matthias florian tobias philipp philip david robert
charlie george william james john joseph jordan ashley jessica jennifer michelle nicole amanda melanie sabrina sandra susanne claudia katharina anna maria laura julia
sarah lisa lena emma sophie marie hannah leon lukas felix max paul jonas tim tom ben alex andrew anthony matthew joshua justin robin jasmine melissa samantha hans franz fritz heidi
flower blume flowers rose rosen lily daisy garden garten cookie cookies keks chocolate schokolade cheese kaese käse pizza coffee kaffee banana banane apfel orange
cherry kirsche strawberry erdbeere pepper pfeffer ginger sugar zucker beer bier wine wein vodka whiskey pumpkin potato kartoffel butter bread brot
red rot blue blau green gruen grün yellow gelb black schwarz white weiss weiß silver silber gold golden purple lila pink rosa brown braun
mustang ferrari porsche mercedes bmw audi volkswagen golfgti corvette harley yamaha toyota honda ford truck auto car motorrad bike fahrrad
music musik guitar gitarre piano klavier metallica nirvana beatles slipknot eminem rock party dance tanzen disco
family familie mother mutter mama father vater papa brother bruder sister schwester friend freund freunde friends freundin kinder kids haus house home zuhause heimat
money geld bank dollar euro rich reich lucky glueck glück happy smile lachen crazy verrueckt verrückt cool super mega ultra best beste greatest great good gut
summerlove kitten puppy sexy hottie lovely beautiful schoen schön pretty big gross groß small klein hot heiss cold kalt
company firma business work arbeit project projekt team manager chef boss customer kunde client support service sales marketing school schule student teacher lehrer
one two three four five six seven eight nine ten eins zwei drei vier fuenf fünf sechs sieben acht neun zehn hundred hundert thousand tausend million
correct battery staple thisis letme qwert qwertz asdf yxcv zxcv abc xyz blah blabla foobar foo bar lorem ipsum
`.trim().split(/\s+/);

/** Every part of these with three or more characters counts as a run, forwards and backwards. */
export const COMMON_RUNS: readonly string[] = [
  'abcdefghijklmnopqrstuvwxyz', '01234567890',
  'qwertyuiop', 'qwertzuiopü', 'asdfghjkl', 'asdfghjklöä', 'zxcvbnm', 'yxcvbnm', 'azertyuiop', 'qsdfghjklm', 'wxcvbn',
  '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p', '1qay2wsx3edc4rfv5tgb6zhn7ujm8ik9ol0p', 'qazwsxedcrfvtgbyhnujmikolp', 'qaywsxedcrfvtgbzhnujmikolp',
  '1q2w3e4r5t6y7u8i9o0p', '1q2w3e4r5t6z7u8i9o0p', 'q1w2e3r4t5y6u7i8o9p0', 'q1w2e3r4t5z6u7i8o9p0', 'a1s2d3f4g5h6j7k8l9', 'qawsedrftgyhujikolp', 'qawsedrftgzhujikolp',
  '147258369', '159357', '2580', 'a1b2c3d4e5f6g7h8i9', '1a2b3c4d5e6f7g8h9i', '112233445566778899', 'aabbccddeeff',
];
