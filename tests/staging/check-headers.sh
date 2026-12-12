#!/usr/bin/env bash
# Kgosi — check staging's HTTPS setup and security headers. STAGING ONLY.
# Needs STAGING_PASSWORD (the staging door password) in the environment.
set -uo pipefail
HOST=staging.kgosi.shop
URL="https://$HOST/"
: "${STAGING_PASSWORD:?STAGING_PASSWORD is not set}"
fail=0
ok()  { echo "ok    $*"; }
bad() { echo "FAIL  $*"; fail=1; }

USER_NAME="${STAGING_USER:-kgosi}"
# Trim spaces and line breaks around the secret exactly as the deploy does
# before hashing it, so a pasted newline can't cause a false failure.
pass="$STAGING_PASSWORD"
pass="${pass#"${pass%%[![:space:]]*}"}"
pass="${pass%"${pass##*[![:space:]]}"}"
# Escape backslashes and double quotes for curl's config syntax.
cfg="$USER_NAME:$pass"
cfg="${cfg//\\/\\\\}"
cfg="${cfg//\"/\\\"}"
# The door password goes to curl through a config on stdin, so it never shows
# in the process list or the log.
headers=$(printf 'user = "%s"\n' "$cfg" | curl -sS --max-time 20 -D - -o /dev/null -K - "$URL")
status=$(printf '%s\n' "$headers" | head -n1 | tr -d '\r')
case "$status" in *" 200"*) ok "home page: $status" ;; *) bad "home page answered: $status" ;; esac

has() { printf '%s\n' "$headers" | grep -qi "^$1:"; }
val() { printf '%s\n' "$headers" | grep -i "^$1:" | head -n1 | cut -d: -f2- | tr -d '\r'; }

if has strict-transport-security; then ok "HSTS:$(val strict-transport-security)"; else bad "no Strict-Transport-Security"; fi
if val content-security-policy | grep -q "frame-ancestors 'none'"; then ok "CSP blocks framing"; else bad "CSP lacks frame-ancestors 'none'"; fi
if val content-security-policy | grep -q "object-src 'none'"; then ok "CSP blocks plugins"; else bad "CSP lacks object-src 'none'"; fi
if val x-content-type-options | grep -qi nosniff; then ok "nosniff"; else bad "no X-Content-Type-Options: nosniff"; fi
if val x-frame-options | grep -qi deny; then ok "X-Frame-Options DENY"; else bad "no X-Frame-Options DENY"; fi
if has referrer-policy; then ok "Referrer-Policy:$(val referrer-policy)"; else bad "no Referrer-Policy"; fi
if has x-powered-by; then bad "X-Powered-By exposed:$(val x-powered-by)"; else ok "no X-Powered-By"; fi

# Without the door password, staging must refuse.
code=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$URL")
if [ "$code" = 401 ]; then ok "staging refuses visitors without the password"; else bad "staging without the password answered $code"; fi

# Plain HTTP must send people to HTTPS.
redir=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code} %{redirect_url}' "http://$HOST/")
case "$redir" in 30[1278]\ https://*) ok "http redirects to https ($redir)" ;; *) bad "http answered: $redir" ;; esac

# TLS 1.0 and 1.1 must be refused, TLS 1.2 must work. An empty OpenSSL config
# and SECLEVEL=0 let this machine offer the old versions, so a refusal comes
# from the server. If this machine still can't offer them, the check fails
# instead of passing without asking the server.
tls() { echo | OPENSSL_CONF=/dev/null timeout 15 openssl s_client -connect "$HOST:443" -servername "$HOST" "$@" 2>&1; }
for v in tls1 tls1_1; do
  out=$(tls "-$v" -cipher 'DEFAULT@SECLEVEL=0'); rc=$?
  if printf '%s' "$out" | grep -qi "no protocols available"; then
    bad "could not offer $v from this machine, so the server was not tested"
  elif [ "$rc" -eq 124 ]; then
    bad "$v test timed out after 15s, so the server's answer is unknown"
  elif printf '%s' "$out" | grep -qiE "connect:errno|connection refused|name or service not known|getaddrinfo"; then
    bad "$v test could not reach the server"
  elif [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q "^New, TLSv1"; then
    bad "server accepts $v"
  else
    ok "server refuses $v"
  fi
done
out=$(tls -tls1_2); rc=$?
if [ "$rc" -eq 0 ] && printf '%s' "$out" | grep -q "^New, TLSv1\.2,"; then
  ok "TLS 1.2 works"
elif [ "$rc" -eq 124 ]; then
  bad "TLS 1.2 test timed out after 15s"
else
  bad "TLS 1.2 handshake failed (exit $rc)"
fi

# Certificate valid for at least 14 more days.
cert=$(echo | timeout 15 openssl s_client -connect "$HOST:443" -servername "$HOST" 2>/dev/null)
end=$(printf '%s\n' "$cert" | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
if printf '%s\n' "$cert" | openssl x509 -noout -checkend $((14 * 86400)) >/dev/null 2>&1; then
  ok "certificate valid until $end"
else
  bad "certificate missing or expiring within 14 days ($end)"
fi

exit "$fail"
