# Moving deploys off the root login

Today GitHub Actions logs in to the VPS as `root`. This guide moves it to a
separate `deploy` account that can only log in with its own SSH key, cannot
open a terminal session, cannot forward ports and has no password. Staging
switches first, while the live store keeps deploying as root, so nothing breaks
if a step goes wrong.

You run every step yourself. The new private key only ever goes into GitHub's
secrets page: never into chat, a pull request, the changelog or the VPS.

> **What this buys, honestly.** The `deploy` account is in the `docker` group,
> and anyone who can run Docker can get root on that machine. So this is not a
> full sandbox. What it does stop: logging in as root over SSH, password
> guessing, and the deploy key being used for a shell, port forwarding or
> tunnels. Root keeps working until you close it in step 8.

You need: a root session on the VPS (your current root SSH login or the
Hostinger browser terminal) and the GitHub repository's Settings page.

## 1. Make the deploy account (on the VPS, as root)

First look at what is in the two app folders:

```bash
ls -la /docker/sir-miyaki /docker/kgosi-staging
```

You should only see `.env` and `docker-compose*.yml` files. If you see a data
folder (for example `pgdata` or `uploads`), stop and ask before going on: the
next commands must not change its owner.

```bash
adduser --disabled-password --comment "" deploy
usermod -aG docker deploy
mkdir -p /docker/sir-miyaki /docker/kgosi-staging
chown deploy:deploy /docker/sir-miyaki /docker/kgosi-staging
chmod 700 /docker/sir-miyaki /docker/kgosi-staging
chown deploy:deploy /docker/sir-miyaki/.env /docker/sir-miyaki/docker-compose*.yml \
  /docker/kgosi-staging/.env /docker/kgosi-staging/docker-compose*.yml 2>/dev/null || true
```

`--disabled-password` means the account has no password at all, so it can only
log in with a key. The running containers are not touched.

## 2. Make a new key (on your own computer)

```bash
ssh-keygen -t ed25519 -f kgosi-deploy -C "github-actions kgosi" -N ""
```

If it asks for a passphrase anyway (older Windows PowerShell does), press Enter
twice: GitHub Actions has to use the key unattended. This makes two files:
`kgosi-deploy` (private, goes only into GitHub) and `kgosi-deploy.pub`
(public, goes on the VPS).

## 3. Let the key in, with limits (on the VPS, as root)

Open `kgosi-deploy.pub` on your computer and copy its one line. Use the
`.pub` file, never `kgosi-deploy`. Then on the VPS, put that line between the
single quotes:

```bash
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
printf 'restrict %s\n' 'PASTE-THE-WHOLE-.pub-LINE-HERE' > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
```

`restrict` turns off terminal sessions, port forwarding, agent forwarding and
X11 for this key. Copying files and running the deploy commands still work.

## 4. Check it before touching GitHub

On the VPS, as root:

```bash
sudo -iu deploy sh -c 'docker ps >/dev/null && docker compose version && test -w /docker/kgosi-staging && echo OK'
```

It should end with `OK`. Then from your own computer:

```bash
ssh -i kgosi-deploy deploy@<VPS_HOST> 'docker ps'
```

It should list the running containers. If either check fails, fix that first;
GitHub is still untouched.

## 5. Point staging at the new login (GitHub)

Use **environment** secrets, not repository secrets. GitHub uses an
environment's secret in place of the repository one, so only staging changes
and the live store keeps using root.

Settings → Environments → `staging` → Environment secrets → Add:

| Secret | Value |
| --- | --- |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | the whole contents of the private file `kgosi-deploy` |

Leave `VPS_HOST` and `VPS_KNOWN_HOSTS` as they are; the server is the same.

## 6. Try it

Actions → **CI / Deploy** → open the latest run on `develop` → **Re-run all
jobs**. The **Deploy to VPS** job should pass and its smoke test should say
staging asks for its password. The yellow warning about deploying as root
should be gone for staging. (GitHub hides secret values in logs, so some words
in that run may show as `***`. That is normal.)

If it fails: delete the two `staging` environment secrets from step 5 and
re-run. Staging is back on root and nothing else changed.

## 7. Move the live store over too

Once staging has deployed as `deploy` at least once:

1. On the VPS, as root, hand over anything root made in the meantime:
   ```bash
   chown deploy:deploy /docker/sir-miyaki/.env /docker/sir-miyaki/docker-compose*.yml 2>/dev/null || true
   ```
2. In GitHub, change the **repository** secrets `VPS_USER` to `deploy` and
   `VPS_SSH_KEY` to the contents of `kgosi-deploy`. This replaces the old root
   key, so no copy of it stays in GitHub.
3. Delete the two `staging` environment secrets from step 5; the repository
   ones now say the same.

The next release to `main` deploys as `deploy` as well. Then delete
`kgosi-deploy` from your computer. If you ever need a new one, repeat steps 2,
3 and 7.

## 8. Close root SSH (only after step 7 has deployed once)

First give yourself an admin login of your own, so you are never locked out.
Replace `tshepo` with the name you want. If you don't have a personal SSH key
yet, make one on your computer with `ssh-keygen -t ed25519` and choose a
passphrase. Use that key here, not the deploy key.

```bash
adduser tshepo            # asks you to choose a password, used for sudo
usermod -aG sudo tshepo
install -d -m 700 -o tshepo -g tshepo /home/tshepo/.ssh
printf '%s\n' 'PASTE-YOUR-PERSONAL-.pub-LINE-HERE' > /home/tshepo/.ssh/authorized_keys
chown tshepo:tshepo /home/tshepo/.ssh/authorized_keys
chmod 600 /home/tshepo/.ssh/authorized_keys
```

In a **new** window, check `ssh tshepo@<VPS_HOST>` logs in with your key and
`sudo -v` accepts your password. Keep your current root session open the whole
time. Only then close root and password logins:

```bash
printf 'PermitRootLogin no\nPasswordAuthentication no\nKbdInteractiveAuthentication no\n' \
  > /etc/ssh/sshd_config.d/10-hardening.conf
sshd -t && systemctl reload-or-restart ssh
sshd -T | grep -iE 'permitrootlogin|passwordauthentication|kbdinteractive'
```

The last command must show `permitrootlogin no`, `passwordauthentication no`
and `kbdinteractiveauthentication no`. If `sshd -t` prints an error, or any
line says `yes`, delete that file, run `systemctl reload-or-restart ssh` and
stop.

Before closing the root session, check in new windows that `ssh tshepo@<VPS_HOST>`
still logs in and `ssh root@<VPS_HOST>` is refused. To undo, delete
`/etc/ssh/sshd_config.d/10-hardening.conf` and run
`systemctl reload-or-restart ssh`.

If the Hostinger browser terminal logs in as root, log in there as `tshepo`
from now on. If you are ever locked out, Hostinger's recovery mode for the VPS
lets you undo the file above.

Finally, remove the old key that GitHub used for root: open
`/root/.ssh/authorized_keys` and delete its line.

## Afterwards

- The deploy's disk report shows a little less (it can no longer read `/root`
  or inside `/var/lib/docker`). That step never fails a deploy.
- To cut off GitHub's access at any time, empty `/home/deploy/.ssh/authorized_keys`.
