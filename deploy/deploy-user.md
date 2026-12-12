# Moving deploys off the root login

Today GitHub Actions logs in to the VPS as `root`. This guide moves it to a
separate `deploy` account that can only log in with its own SSH key, cannot
open a terminal session, cannot forward ports and has no password. Staging
switches first, while the live store keeps deploying as root, so nothing breaks
if a step goes wrong.

You run every step yourself. Nothing here puts a key or password in chat, a
pull request or the changelog: the private key only ever goes into GitHub's
secrets page.

> **Be honest about what this buys.** The `deploy` account is in the `docker`
> group, and anyone who can run Docker can get root on that machine. So this is
> not a full sandbox. What it does stop: logging in as root over SSH, password
> guessing on the deploy login, and the deploy key being used for a shell,
> port forwarding or tunnels. Root keeps working until you close it in step 7.

You need: the Hostinger browser terminal or your current root SSH login, and
the GitHub repository's Settings page.

## 1. Make the deploy account (on the VPS, as root)

```bash
adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy
# The two app folders the workflow writes to.
mkdir -p /docker/sir-miyaki /docker/kgosi-staging
chown -R deploy:deploy /docker/sir-miyaki /docker/kgosi-staging
chmod 700 /docker/sir-miyaki /docker/kgosi-staging
```

`--disabled-password` means the account has no password at all, so it can only
log in with a key. `chown -R` hands over the existing `.env` and compose files
too; the running containers are not touched.

## 2. Make a new key (on your own computer)

```bash
ssh-keygen -t ed25519 -f kgosi-deploy -C "github-actions kgosi" -N ""
```

This makes two files: `kgosi-deploy` (private, goes only into GitHub) and
`kgosi-deploy.pub` (public, goes on the VPS). The key has no passphrase because
GitHub Actions has to use it unattended.

## 3. Let the key in, with limits (on the VPS, as root)

```bash
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
nano /home/deploy/.ssh/authorized_keys
```

Put one line in that file: the word `restrict`, a space, then the whole single
line from `kgosi-deploy.pub`. It looks like:

```
restrict ssh-ed25519 AAAA...rest-of-the-public-key... github-actions kgosi
```

`restrict` turns off terminal sessions, port forwarding, agent forwarding and
X11 for this key. Copying files and running the deploy commands still work.
Then:

```bash
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
```

## 4. Point staging at the new login (GitHub)

Use **environment** secrets, not repository secrets. GitHub uses an
environment's secret in place of the repository one, so only staging changes
and the live store keeps using root.

Settings → Environments → `staging` → Environment secrets → Add:

| Secret | Value |
| --- | --- |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | the whole contents of the private file `kgosi-deploy` |

Leave `VPS_HOST` and `VPS_KNOWN_HOSTS` as they are; the server is the same.

## 5. Try it

Actions → **CI / Deploy** → open the latest run on `develop` → **Re-run all
jobs**. The **Deploy to VPS** job should pass and its smoke test should say
staging asks for its password. The warning "Deploying as root" should no longer
appear for staging.

If it fails: delete the two `staging` environment secrets from step 4 and
re-run. Staging is back on root and nothing else changed.

## 6. Move the live store over too

Once staging has deployed as `deploy` at least once, give the `production`
environment the same two secrets (Settings → Environments → `production`), or
change the repository secrets `VPS_USER` and `VPS_SSH_KEY` to the new values.
The next release to `main` then deploys as `deploy` as well. The live store
stays closed to visitors either way.

Then delete `kgosi-deploy` from your computer, or keep it somewhere safe like a
password manager. GitHub already has its copy.

## 7. Close root SSH (only after step 6 has deployed once)

First give yourself an admin login of your own, so you are never locked out.
Replace `tshepo` with the name you want, and use your own personal key (not
the deploy key):

```bash
adduser tshepo            # asks you to choose a password, used for sudo
usermod -aG sudo tshepo
install -d -m 700 -o tshepo -g tshepo /home/tshepo/.ssh
nano /home/tshepo/.ssh/authorized_keys   # paste your personal public key
chown tshepo:tshepo /home/tshepo/.ssh/authorized_keys
chmod 600 /home/tshepo/.ssh/authorized_keys
```

In a **new** window, check `ssh tshepo@<VPS_HOST>` logs in and `sudo -v`
accepts your password. Keep your current root session open the whole time.
Only then close root:

```bash
printf 'PermitRootLogin no\n' > /etc/ssh/sshd_config.d/10-no-root.conf
sshd -t && systemctl reload ssh
```

`sshd -t` checks the settings before they take effect; if it prints an error,
delete that file and stop. Before closing the root session, check once more in
a new window that `tshepo` still logs in. To undo, delete
`/etc/ssh/sshd_config.d/10-no-root.conf` and run `systemctl reload ssh`.

The old root key that GitHub used can now come out of
`/root/.ssh/authorized_keys`.

## Afterwards

- The deploy's disk report shows a little less (it can no longer read `/root`
  or inside `/var/lib/docker`). That step never fails a deploy.
- To revoke GitHub's access at any time, empty `/home/deploy/.ssh/authorized_keys`.
