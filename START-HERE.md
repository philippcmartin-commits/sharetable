# Start here

For everybody who has never set up a server. You need no knowledge of programming. Take ten minutes.

## What this is, in three sentences

Toastable is a program that runs on **your** computer and stores your tables there. You use it in your browser, like a website, but nothing goes to the internet. The computer it runs on has to be on whenever somebody wants to use it.

## What you need

- A Windows computer (10 or 11) with 1 GB of free space.
- The file **`Toastable-Setup.exe`**. [Download it here](https://github.com/philippcmartin-commits/toastable/releases/latest/download/Toastable-Setup.exe).

Do you have a lot of folders called `packages`, `docs` and `tools` instead? That is the source. You can download the file above, or ask your AI: *"Follow docs/developers/setup-for-ai.md and make me the setup file."*

Mac or Linux? There is a setup file for them, too, but so far only GitHub's computers have tried it, no person. See `docs/guides/installing.md`.

## Step 1: install

1. Double-click **`Toastable-Setup.exe`**.
2. Windows may say "Windows protected your PC", because no company has signed the file. If you trust where you got it from: **More info**, then **Run anyway**.
3. A window asks what you want to do. Choose **Create a new Toastable**.
4. **What is this computer?** Three answers. If you only want to look around, take **My own, only for me**. You can change that later.
5. **Where shall your tables go?** The suggested folder is good. Two boxes below it are ticked: Toastable starts when you sign in to this computer, and it gets an icon on your desktop. Leave them, or change both later. Click **Install** and wait about a minute.

If you said that others shall join, Windows asks once for an administrator, for the firewall. **Yes** is right at home or in your own office. If the computer belongs to a company, ask there first.

Did somebody send you a link to **their** Toastable? Then choose **Connect to one that exists** in step 3 and paste the link. You don't need the rest of this page.

## Step 2: make your account

1. **Set up Toastable** opens in your browser, the one you use for websites. The setup code is filled in already. The window of the setup stays and says where it opened. You can close it.
2. Type your name, your email and a password with at least 12 characters. A few words in a row are easy to remember. The email is only your name for signing in; nothing is sent there.
3. Click **Create account**. You are the admin.

**Write the password down somewhere safe.** Nobody can look it up for you.

Now Toastable leads you through the **First steps**: letting others in, backups, the first workspace. You can leave out each one and find them again under **Users and settings**. If you do them now, you can skip step 4 of this page.

From now on Toastable starts by itself whenever you sign in to Windows, unless you took that box away. To open it, double-click **Toastable** on the desktop, or choose it in the start menu. It shows whether it is running, your last backup and the free space, and opens it.

## Step 3: your first table

1. Click **New workspace**. A workspace is a drawer for one team or topic. Call it for example "My company".
2. Click **New base** below it. A base is a folder for tables that belong together, for example "Clients".
3. On the left, click **New table**, then **Empty table**. Or **From a CSV file**, if you have a list from Excel that you saved as CSV.
4. Click into a cell and type. There is no button for saving; everything is saved at once.

Right-click the name of a column to change it. Did something go wrong? **Ctrl+Z**, or look into **Trash** on the left.

Coming from Airtable or Baserow? Use **Move a base here** instead of "New base". It only reads there and changes nothing.

## Step 4: backups. Please don't skip this

If the computer breaks, your tables are gone, unless there is a copy somewhere else.

1. Plug in a USB stick or a second disk, and make a new folder on it, for example `E:\Backups`.
2. In Toastable, click your name at the bottom left, then **Users and settings**, then **Backups**.
3. Under "Folders", type the whole path, such as `E:\Backups`, and click **Add**.
4. Click **Set a password**. Write it down, **not** on the same stick. Without it nobody can open the copies, you included.
5. Click **Back up now** and see that it worked. After that it happens every day by itself.

## Letting others in

At first only this one computer can open Toastable. That is on purpose.

1. **Open it for your network:** your name, **Users and settings**, **First steps**, and there **Let others in**.
2. **Invite somebody:** **Users**, **Invite someone**. Toastable shows a link. Send it to them in a way you trust. It brings their computer here, and they make their account with it.
3. Open the base and choose under **Access** what they may do.

**Only show somebody one page, for example a client?** Open the interface and click **Share**. You can invite people to just this interface, or make a link to look at it without an account. How each client sees only what is theirs stands in `docs/guides/client-access.md`.

**From outside your network** nobody gets in, also not with such a link. For that Toastable needs an address on the internet, see `docs/guides/on-a-server.md`. Let somebody or your AI help you, and never open a port of your router for it.

## When something doesn't work

Open **Toastable** on the desktop or in the start menu and click **Something isn't right**. It has a button for each of the usual troubles: restart, another browser, others can't get in, a forgotten password. Before a button disturbs others, it says so.

| What you see | What to do |
|---|---|
| The browser says "This site can't be reached" | Toastable isn't running. Open **Toastable** in the start menu and click **Start and open** |
| The browser stays white, says that cookies are blocked, or doesn't open | Wait 20 seconds and look at the window of the setup or of **Toastable**. It offers your other browsers, and an address to copy |
| It opens in the wrong browser | Open **Toastable** in the start menu and click **Open Toastable with**. Chrome and Edge were tried |
| You closed the window before you had an account | Open **Toastable** in the start menu and click **Finish setting up** |
| Toastable doesn't start any more, or says that a part of it is missing | Open the setup file **of the same version** again and choose **Repair**. Your tables are copied first and stay as they are. In the end it says what it did. A newer setup file updates it, and that repairs it as well |
| The setup file asks **where your tables are** | Toastable lost its settings. Your tables are still there: look for the folder with the file `toastable.db` in it, usually `Toastable data` in your user folder. If they were on a disk that isn't plugged in, plug it in first. Choose **Begin with empty tables** only if you really want to start anew |
| Toastable says that it **doesn't find your tables**, or that they are damaged | It doesn't start then, so nothing is lost. Plug in the disk they are on, or open **Toastable** in the start menu and say where the folder is now. **Bring back a backup** there shows how that works |
| You forgot the password | Open **Toastable** in the start menu, **Something isn't right**, **Get a new password**, and type your email. A page opens where you choose a new one. Everybody is disconnected for a moment |
| Toastable doesn't start by itself | Open **Toastable** in the start menu. Below **On this computer** there is a switch for it. It starts when somebody signs in, not already when the computer is switched on |
| You want to know whether there are backups | Open **Toastable** in the start menu and click **Copies of your tables**. There you only look; to bring something back you sign in to Toastable |
| Somebody else can't open the address | `localhost` always means "this computer". Send the link that Toastable makes for them, see "Letting others in" |

**Commands.** Press the **Windows key + R**, type `cmd`, press Enter. A black window opens, that is normal. Copy one of these lines into it and press Enter:

| For | Line |
|---|---|
| Is it running? | `"%LOCALAPPDATA%\Programs\Toastable\Toastable.cmd" status` |
| Start it | `"%LOCALAPPDATA%\Programs\Toastable\Toastable.cmd" start` |
| Stop it | `"%LOCALAPPDATA%\Programs\Toastable\Toastable.cmd" stop` |
| New password, as a code for `http://localhost:4300/reset` | `"%LOCALAPPDATA%\Programs\Toastable\Toastable.cmd" reset-password you@example.com` |

## Asking for help

Copy this, fill it in, and give it to your AI or to somebody who knows computers:

> I run Toastable on Windows. I followed START-HERE.md and I am at step __.
> I did: __
> I expected: __
> I saw (exact words, or a picture): __

**Don't send along:** your password, the password of the backups, and the address with `/setup#...`. Whoever has that address before you use it becomes the admin.

An AI that works on your computer finds its instructions in `docs/developers/setup-for-ai.md`.

## A newer version

In Toastable, open the admin area, then **This server**. Under **Newer versions** is the button **Update to version …** when there is one. Press it and wait about half a minute.

If that button is missing, double-click the newer `Toastable-Setup.exe`. It sees that Toastable is here. Your tables stay: they are copied first, and if the new version doesn't start, the old one comes back.

## Getting rid of it

Open **Toastable** in the start menu, then **Remove Toastable from this computer**. Your tables and files stay, and the last page says where, until you delete them yourself.

## Small dictionary

| Word | Means |
|---|---|
| Workspace | A drawer for one team or topic |
| Base | A folder with tables that belong together |
| Table, record, field | A list, one line of it, one column of it |
| View | Another way to look at the same table, for example as a calendar |
| Interface | A tidy page for people who shouldn't see the tables behind it |
| Automation | "When this happens, do that" |
| Server | The computer on which Toastable runs |
| localhost | "This computer here" |
| Port | A door number of a computer. Toastable takes 4300 |
