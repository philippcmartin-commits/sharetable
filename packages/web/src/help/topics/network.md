# The network

At first ShareTable answers only this computer: **Only this computer**, "Nobody else can reach ShareTable, whatever address they try." Without HTTPS, nothing but this computer gets an answer.

The **Network** page, in the settings of the installation, offers three ways:

- **Only this computer**.
- **Devices in the same network** — over HTTPS with a certificate that ShareTable makes itself. Each device installs it once. This is also the right way for a private network (VPN) such as Tailscale.
- **Through a program in front** — for a server on the internet. A program like Caddy or nginx holds the real certificate and passes everything on; only that program can connect. If visitors come through another one before that, such as Cloudflare, enter its networks under **More programs before it**. Otherwise all its visitors count as one person, and somebody who guesses passwords locks out the others.

For the second way you choose a port; the firewall of the computer has to let it in, for private networks only. The page then shows the addresses for others, with a QR code for phones.

## The certificate

Until the certificate is installed on a device, the browser warns, and it is right to warn: the certificate is made on this computer and can only vouch for this computer. **Download the certificate**, bring it to the device, install it as a trusted root certificate, and compare the fingerprint that the device shows with the one on the page. **Make a new one** invalidates the old one at once; every device has to install the new one before it can open ShareTable again.

## Signing in with a provider

People can sign in with an account at Microsoft, Google, Okta, Keycloak or Authentik. Whoever manages the settings connects it on the page **Signing in**: save the address of this ShareTable, enter the **address for the way back** at the provider, then **Connect a provider**. It needs HTTPS. The steps for each provider are in `docs/developers/sso.md`; nobody has tried a real one yet.

## From outside

Do not open a port on the router of the installation. For reaching ShareTable from anywhere, use a private VPN such as Tailscale, and switch the network to **Devices in the same network** for it.

The long guide for other devices, with the steps for Windows, Mac, iPhone and Android, is `docs/guides/other-devices.md`.
