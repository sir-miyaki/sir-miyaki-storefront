# Is the server turning GitHub away?

> **No longer needed:** the Hostinger VPS these checks were written for was
> deleted on 23 Dec 2026. Kept for a future server that shows the same drops.

Sometimes a GitHub Actions run can't reach staging at all for a few minutes,
while another run gets through and the server itself is idle. On 18 Dec 2026
(times in UTC) that happened five times:

- 01:15:37 to 01:17:37: every request from one Staging checks run timed out
  while opening the connection. A re-run on another machine passed.
- 01:19:40 to 01:20:00: the load test's first page timed out. k6 doesn't say
  whether that connection ever opened.
- 01:47:15 to 01:49:28: the staging deploy couldn't open its SSH connection
  (port 22) to copy files to the server, after a deploy at 01:09 had worked.
  So SSH connections went unanswered too, not only web requests.
- 03:10:06 to 03:12:20: another staging deploy couldn't open its SSH
  connection either, after its tests and build had passed.
- 17:30:58 to 17:33:13: a third staging deploy couldn't open its SSH
  connection, half an hour after the production deploy had reached the same
  server. A re-run at 17:34 got through.

Each GitHub run gets a different machine with its own internet address, so
this looks like the server, or the network in front of it, refusing some
GitHub addresses for a while. These checks show which, if any, it is.

**Every command here only reads.** None of them changes a setting, stops a
service, lifts a ban or prints a password or key. If one finds a block, don't
change anything from this page: fixing it is a separate step. Some output
lists other people's addresses or server details, so don't paste it anywhere
public.

You need a root session on the VPS (your SSH login or Hostinger's browser
terminal). Each step says what it shows and what result would point to a block.

## 1. Server clock

```bash
timedatectl | grep -E "Local time|Universal time|Time zone"
```

Shows the server's time zone, so you can match its log times to the UTC times
above. The Fail2ban log in step 2 uses the server's local time.

## 2. Fail2ban (bans an address after repeated failures)

```bash
systemctl is-active fail2ban
fail2ban-client status
zgrep -hE "^2026-12-1[78] .* (Ban|Unban) " /var/log/fail2ban.log* | sort
```

- `inactive`, or "command not found": Fail2ban isn't running, so it isn't the
  cause. Go to step 3.
- `active`: the second command lists its jails (sets of ban rules, one per
  service), and the last shows every ban and unban on 17 and 18 Dec (server
  time) in time order, including ones in older, rotated log files, with the
  jail name in square brackets, such as `[sshd]`.

**Points to a block:** a `Ban` line just before one of the times above, for an
address that step 6 says belongs to GitHub Actions, in a jail that covers web
traffic (ports 80 and 443, or every port). A ban in the `sshd` jail only
closes SSH: it can explain the 01:47, 03:10 and 17:31 deploy failures, but
not the web requests that timed out. So an `sshd` ban for a GitHub address
just before 01:47, 03:10 or 17:31 points to a deploy failure.

## 3. CrowdSec (blocks addresses it thinks are attacking)

```bash
systemctl is-active crowdsec
cscli decisions list --all
cscli alerts list --since 48h -l 0
```

- `inactive`, or "command not found": CrowdSec isn't installed. Go to step 4.
- Otherwise the first list shows addresses blocked right now, including the
  shared community blocklist, which can hold cloud addresses like GitHub's.
  The second shows what it reacted to in the last two days. If you run it
  after 19 Dec, raise `48h` so it reaches back to 01:00 UTC on 18 Dec.

**Points to a block:** a decision or alert for a GitHub Actions address
(step 6), around the times above.

## 4. Firewall rules on the server itself

```bash
ufw status verbose
iptables -S | grep -Ei "drop|reject" | head -n 40
nft list ruleset | grep -Ei "f2b|crowdsec|drop|reject" | head -n 40
ipset list -name 2>/dev/null
```

Shows rules that drop or refuse traffic. Ubuntu 24.04 can keep these in either
iptables or nftables, so both are listed. Hostinger's own firewall in hPanel
is separate; check its rules there.

**Points to a block:** a drop or reject rule with a source address that step 6
says is GitHub's, or a rule or set named like `f2b-...` or `crowdsec...`
(those hold the addresses from steps 2 and 3).

## 5. New connections dropped by the server

```bash
nstat -asz | grep -Ei "ListenOverflows|ListenDrops|TCPReqQFullDrop|SyncookiesSent"
sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max 2>/dev/null
journalctl _TRANSPORT=kernel --since "2026-12-18 00:00 UTC" --until "2026-12-18 17:35 UTC" | grep -Ei "conntrack|syn flooding" | tail -n 20
```

- The first command counts new connections the server had no room for since
  it started. Run it twice, a minute apart: numbers that grow mean it's
  dropping them now. These counts start again from zero when the server
  restarts, so they can't show drops from before the last restart.
- The second shows how full the connection table is. A count close to the max
  means new connections get dropped.
- The third shows kernel messages such as "nf_conntrack: table full" or
  "SYN flooding" from the start of 18 Dec to 17:35 (UTC), across restarts.
  Nothing printed can also mean the server didn't keep its logs from before
  a restart: `journalctl --list-boots` lists the restarts it kept, and if
  none covers 00:00 to 17:35 on 18 Dec, treat this check as unknown.

**Points to a block:** growing drop counts, a nearly full table, or one of
those messages near the times above. That would be the server running out of
room rather than a ban.

## 6. Is an address GitHub's?

Collect every address that steps 2 to 4 show as blocked, now or on 17 and
18 Dec, and check each one against GitHub's published list of Actions
addresses. As in step 3, raise `48h` if you run it after 19 Dec:

```bash
{ fail2ban-client banned 2>/dev/null; zgrep -hE "^2026-12-1[78] .* Ban " /var/log/fail2ban.log* 2>/dev/null; \
  cscli decisions list --all -o raw 2>/dev/null; cscli alerts list --since 48h -l 0 -o raw 2>/dev/null; \
  iptables -S 2>/dev/null | grep -Ei "drop|reject"; nft list ruleset 2>/dev/null | grep -Ei "f2b|crowdsec|drop|reject"; } \
  | grep -oE '([0-9]{1,3}\.){3}[0-9]{1,3}(/[0-9]{1,2})?' | sort -u \
  | python3 -c '
import ipaddress, json, sys, urllib.request
nets = [ipaddress.ip_network(n) for n in json.load(urllib.request.urlopen("https://api.github.com/meta"))["actions"]]
for a in sys.stdin.read().split():
    try:
        blocked = ipaddress.ip_network(a, strict=False)
    except ValueError:
        continue
    if blocked.prefixlen < 8:
        continue
    if any(blocked.version == n.version and blocked.overlaps(n) for n in nets):
        print(a, "is a GitHub Actions address")
'
```

Prints only the blocked addresses that are GitHub's, and fetches GitHub's list
once, however many addresses there are. It checks IPv4 addresses only, and it
skips very wide ranges such as `0.0.0.0/0`, which would match everything. A
Fail2ban set or CrowdSec list that nft shows by name only, without addresses,
is covered by the first two commands. To check one address by hand, send it in
on its own, for example `echo 4.148.0.1 | python3 -c '...'`, with the same
part from `python3 -c '` to the closing `'`.

**Points to a block:** any line printed here.

## 7. Traefik around those times

```bash
docker ps --format '{{.Names}}' | grep -i traefik
docker logs --since 2026-12-18T01:10:00Z --until 2026-12-18T01:55:00Z traefik 2>&1 | tail -n 200
```

The first command shows the Traefik container's name. If it isn't `traefik`
(for example `traefik-traefik-1`), use that name in the second. Traefik has
no access log, so this only shows its errors. Nothing at all around the web
failures (01:15 to 01:20) means the requests never reached it, which fits a
block in steps 2 to 5 or in front of the server. Traefik only handles web
traffic, so it shows nothing about the 01:47, 03:10 and 17:31 SSH failures
either way.

## What the results mean

- **A GitHub address in steps 2, 3, 4 or 6:** the server's own protection is
  turning GitHub away. The fix is to let GitHub's addresses through or soften
  that rule, which is a server change to decide on first.
- **Growing drops or a full table in step 5:** the server is short of room for
  new connections. The fix is a server setting, also decided first.
- **Nothing in any step:** the block is in front of the server, at Hostinger's
  network or on the way from GitHub. Hostinger support can check that with the
  times above (in UTC).
