# Letting other devices in

At first Toastable answers only on the computer it runs on. An admin can open it in the admin area under "Network". Others always come in over HTTPS, so nobody in the same network can read along.

## The short way: one link

1. Let others in: **Users and settings**, **First steps**, or the page **Network**.
2. Invite the person (**Users**, **Invite someone**) and send them the link. For somebody with an account who has a new computer, take the **Link to join** from the page **Network**.
3. They open it in the Toastable app, which compares the certificate with the link, installs it for their account of the computer, and opens Toastable.

**Send the link in a way you trust.** The fingerprint of the certificate is in it, and the app believes the link. Whoever could change it on the way could lead the person to a server of their own.

In a browser, the same link shows a page with what to do: open the app, or install the certificate by hand as below, for example on a phone. That page comes from the same address as everything else. So before the certificate is trusted, it proves nothing, also not with the fingerprint it shows. Compare with the person who sent the link.

If there is no such link, nobody can come in from another computer yet, and the window for inviting says so. Toastable doesn't give out a link with `localhost` as if it worked for others.

For people outside of your network, see [An address on the internet](public-address.md).

## In your own network, by hand

Choose "Own certificate" and a port, for example 4343. Toastable then shows the addresses to open, such as `https://studio-pc:4343`.

A certificate proves to a browser that it talks to the right computer. Ordinary ones are only given out for addresses on the internet, so Toastable makes its own. **Each device has to be told once that it may trust it.** Until then the browser warns, and that is right: don't get used to clicking such warnings away.

1. Download the certificate in the admin area on the computer that runs Toastable.
2. Bring the file to the other device by a way you trust: a USB stick, AirDrop, a mail to yourself.
3. Install it:

| Device | How |
|---|---|
| Windows | Double-click the file, "Install certificate", "Current user", "Place all certificates in the following store", "Trusted root certification authorities" |
| Mac | Double-click, choose the keychain "login". Then open it there and choose "Always trust" under "Trust" |
| iPhone, iPad | Open the file, then Settings, "Profile downloaded", install. Then General, About, "Certificate trust settings": switch it on |
| Android | Settings, search for "CA certificate", install anyway |
| Firefox | Usually asks the system. If not: Settings, Certificates, "View certificates", "Authorities", import |

4. Compare the fingerprint that the device shows with the one in the admin area. The window of Windows shows only a shorter one of another kind. The command `certutil -dump toastable.crt` shows the right one, in the last line with `(sha256)`.

The certificate can also be fetched from the server itself, at `/join/certificate`. Only do that if you compare the fingerprint before you install it.

This certificate can only vouch for the names of this one computer and for addresses inside private networks. Even with its secret key nobody could fake your bank with it.

**If it can't be reached:** the Windows firewall asks at the first time whether private networks may connect. If you missed that, somebody with administrator rights can allow it. Put in the port you chose:

```powershell
New-NetFirewallRule -DisplayName "Toastable" -Direction Inbound -Protocol TCP -LocalPort 4343 -Action Allow -Profile Private
```

It allows other devices to reach this one port, only in networks that Windows calls private. `Remove-NetFirewallRule -DisplayName "Toastable"` takes it back.

If you rename the computer, make a new certificate in the admin area and install it on the devices again. A new address in the network needs nothing.

## Through a private network (VPN), step by step

For a team in several places, without an address on the internet. Here with Tailscale; others work alike.

1. Install its program on the computer that runs Toastable and on the other device, and sign in on both to the same network. Somebody from outside is invited there, or you share this one computer with them.
2. In Toastable, open **Network** and choose "Own certificate", as above. If it is chosen already, there is nothing to do: the new address, `https://100.…`, shows up by itself after a moment, and the certificate gets it too.
3. Invite the person and send the link. It knows all addresses, also this one, and the app tries them in turn. On a phone, open the address from the page **Network** and install the certificate once.
4. Try it with the Wi-Fi of the phone switched off. Only then is it certain that the way leads through the VPN.

**If nothing opens:** Windows may take the connection of the VPN for a public network, and the rule above lets in only private ones. `Get-NetConnectionProfile` shows it.

Look at the terms of the service before you use it for work: free plans are often only for private use.

## From outside

Don't forward a port of your router to Toastable. Better:

- **A private network (VPN)** such as Tailscale or WireGuard: your devices see each other as if they were in the same office, and nobody else sees anything. Toastable knows the addresses that Tailscale gives out.
- **A server of your own on the internet:** see [On a rented server](on-a-server.md).

## The computer has to be on

When it sleeps, Toastable sleeps too. In the admin area you can keep it awake while Toastable runs. That is off at first, because it empties the battery of a laptop.
