# Scripts

A step of the type **Run a script** runs JavaScript. The names are those of scripts for tables: `base`, `input.config()`, `input.secret()`, `output.set()`, `console` and `fetch`. The code is the body of an async function, so `await` and `return` work at the top. The time zone is always UTC, so a script does the same on every computer.

A script can read and change the records of its base, up to 50 at once, all or none. Its writes go through the same door as every other write: they set off automations and stand in the history. It can read files of the base and fetch addresses on the internet — 50 per run, 30 seconds each, with limits for how much goes out and comes in. This computer and the local network are refused; an exception needs somebody who manages the settings of the installation.

Secrets belong to a base: passwords and keys for its scripts, encrypted, never shown again, at least 8 characters. In the console, in errors and in saved results a secret is replaced by its name.

Whoever makes a secret decides who may use it: only they themselves, chosen people and groups, or everybody who may write scripts in the base. Using it never means seeing it. Only somebody who may use the secrets of a script can change or test it, or publish the change.

If a secret is shared with fewer people, automations that run go on. "Secrets for scripts", above the list of automations, shows them, and **Stop its use** ends it. A script that may not use a secret yet, for example after a base has moved in, needs somebody who looks at its code and chooses **Allow**.

A script is stopped after 180 seconds and 512 MB; both are settings of the installation. A script is never repeated by itself after a crash.

## Who should write them

Writing scripts is a right of its own, off for everybody but Owners of a base. Whoever has it can read and change **every** record of the base, also what rules hide, and can send what it reads anywhere on the internet.

Neither the limits nor the separate process the script runs in are a guarantee against a hostile author: they protect the computer, not the base. So give this right only to people you trust.
