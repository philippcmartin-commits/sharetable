# 024 Sharing secrets

Whoever makes a secret decides who may use it in scripts. Before this, everybody with `script.edit` in a base could use, replace and delete every secret of it. What a secret is, and how it is kept, is decision 016.

**Three ways to share:** only the maker (every new secret begins like that), chosen people and groups, or everybody who may write scripts in the base. Secrets from before are shared with everybody, as they were. "May use" never means "may see": the value is shown to nobody, its maker included.

**Sharing gives nothing without `script.edit`** in the base. When that right goes, the use ends at once, also for the maker. What was published goes on.

| Who | May |
|---|---|
| The maker, with `script.edit` | everything: share with anybody, replace, delete, stop its use |
| With whom it is shared | name it in scripts, and allow a script to use it |
| `access.manage` in the base | see that it is there and what uses it, share it with fewer people, replace, delete, stop its use. Never use it, or give it to more people |
| Everybody else | nothing. The one hint is "this name is taken", because a name is there once per base |

People can be chosen as everywhere (002): whoever finds somebody in the base can choose them, and groups are only shown to people who manage the access.

## A script needs a permission for each secret

The name in a script gives nothing. A script gets a secret only if somebody who may use it has allowed this one script to: a row in `secret_uses` with the automation, the version, the step and the **ID** of the secret. Whoever saves a script allows it for the secrets that they may use, without noticing. The ID matters: otherwise somebody could write a script with a name that isn't there yet, publish it, and wait until somebody else makes a secret with that name. The same is true for a base that arrives from a ZIP file and for a secret that was deleted and made again. There somebody who may use the secret looks at the script and chooses "Allow".

**Whoever changes a script could send its secrets away.** So this needs the use of every secret that the script names afterwards, and of every one that it was allowed before:

- saving a script that is new or has other code, inputs, secrets or outputs. A copy is a new script. In the app a copy by somebody who may not use the secrets comes without them.
- publishing a script that differs from the one that runs. Otherwise a draft that somebody else left unfinished could be set off by a person who couldn't write it.
- testing, also a script that nobody has changed: whoever tests chooses the record and sees what comes back. The right is asked again when the test really starts.

Everything else stays as with `automation.edit` in 002: moving the step, its description, the other steps, publishing them, switching, deleting. Taking the script out and bringing it back is a new script.

Whoever has only `automation.edit` can therefore no longer test a script with a secret, or publish it for the first time. Before, they could.

**A published automation runs for everybody who sets it off.** It doesn't matter whether whoever allowed it still has an account.

## Sharing with fewer people

What runs goes on until somebody changes the script. The dialog says before which automations use the secret and who allowed it, and the list shows afterwards which of them go on although that person may not use it any more. "Stop its use" takes the permission away from the draft, from what runs and from tests that wait. The script fails then, and says why. A script that is running at this moment has the value already; one that still waits for its turn doesn't get it.

If an account is removed, its secrets go on working for what is published. Whoever manages the access sees them and can replace or delete them. Nobody inherits the use.

## Groups

Joining a group can give the use of a secret. So `exceeds` (002) refuses to add somebody to a group if a secret is shared with it that the acting person may not use, also if they manage the access. Being in the list or having made the secret isn't enough: without `script.edit` in that base they can't use it, so they can't bring anybody else to it. Otherwise a manager could put themselves into the group. Whoever manages the access of the base can take the secret away from the group first.

## Tokens, programs with an AI, extensions

No token lists, sets, shares or allows secrets. A token that may write scripts names only secrets that its owner may use, and the same rule counts through `/mcp`. Extensions (021) get no secrets.

The audit log has the ID of the secret, with whom it is shared and the automations, never a name or a value. Copies, snapshots and ZIP files have neither secrets nor permissions; backups have both.

## What this doesn't prevent

- Whoever builds automations can change the records and the steps before a script, and so what goes into it. A script that sends a secret to an address from a record trusts everybody who can write there.
- Whoever resets the password of somebody can sign in as them and use their secrets.
- Whoever decides what a script writes, for example the name of a record, and can read the history sees `[secret KEY]` if they write the whole value there. This is a yes or no only for somebody who already has all of it: a part of a secret is never hidden (016). How long a secret is can show in where a long text ends.
- A person who could once use a secret may have kept it. After sharing it with fewer people, a new value is the safe way.
