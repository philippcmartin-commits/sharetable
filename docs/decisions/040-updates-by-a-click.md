# 040 Updates by a click

An admin presses **Update**, and the newer version is downloaded, checked and put in place. It replaces the sentence "somebody downloads and starts it" of decision 023. What stays: nothing comes by itself, nobody is asked unless an admin has switched that on, the database is copied first, and a version that doesn't run goes back (decision 018).

**What makes a version ours.** Each release on GitHub has a file `Toastable-update.json`. It names the version and, for each system, the pack with its size and SHA-256. It is signed with Ed25519. The public keys stand in `updateKeys` of `package.json` and come with every installed version. Whoever gets into the GitHub account, or between it and a computer, can't make a version that an installation takes: the packs for all systems are put together on the computer with the key, from the source there and the Node that its makers publish, and nothing that GitHub has built is ever signed. The private key is never on GitHub: it lies on the computer of whoever publishes, closed by the account there, with a second copy behind a password. There can be several public keys, so that a new one can be announced by a version that is still signed with the old one.

**Lost or stolen.** If the key is lost with its copy, nobody can be updated by a click any more, and the setup file is the way. If it is stolen, a version with a new key has to come by the setup file, and the page of the project says so.

**What a signature doesn't help against:** whoever keeps GitHub from answering can hide a newer version. They can't bring an older one, because only a higher number than the one that runs is taken, and the version in the signed file must be the one that was asked for.

**Who does what.** The server downloads, because it has the safe way out (`outgoing`) and can show how far it is. The program that keeps it running (`packages/setup`) trusts nothing of that: it reads the signed file and the pack once more, checks both with the keys of its own version, unpacks what it has just checked out of its memory, and tries whether the new program runs at all. Only then does it stop the server, copy the database and choose the new version. Before that moment everything can fail without anybody noticing at work.

**The new version brings its own keeper.** The old one starts it as a program below itself and waits. So it works the same under Windows' tasks, systemd, launchd and when somebody has started it by hand, and none of them has to be asked. If the new keeper gives no sign of life, the old one sets the trial back. **Whatever cuts it off.** Until the new version has run for a moment, the file `current` still names the old one. So a power cut, a restart of the computer or a program that is broken from the first line all end the same way: the system starts the old version, it sees an update that was never decided, puts the copy of the database back and goes on. Writing `current` is the one step that decides. All files of the new version are on the disk before it is tried. (Versions that come by a setup file are chosen before they have proven themselves, because the one from before may not know any of this. There the setup watches, and after a power cut the new version goes back by itself if it isn't ready after 20 minutes.)

There are never more than two: the one below ends with a number that means "start the next one".

**Who may:** whoever manages settings, signed in themselves and with the password of the last ten minutes. No API token, no program through MCP. It is in the audit log.

**A pack is a file of our own:** a list of names and sizes and then the content, packed with gzip. It needs no library, and nothing in it can be a link, a device or a path that leads out of its folder.

**Not done:** updates at night by themselves, going back by a click, and a download that is only the difference.
