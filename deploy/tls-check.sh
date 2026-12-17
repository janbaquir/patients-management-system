#!/bin/sh
# deploy/tls-check.sh: cron every 30 min. Exits 0 only if the certificate NGINX serves on :9443 is
# trusted, matches PUBLIC_IP and has more than 48 h left (a 160 h certificate renews at about 80 h).
# 127.0.0.1:9443 is NGINX's own publish: the certificate visitors get, without the NAT hairpin.
# It fails on the staging issuer (untrusted root): expected until the switch to production.
set -u
min_seconds_left=172800
ip=$(grep -m1 '^PUBLIC_IP=' "$(dirname "$0")/../.env.prod" | cut -d= -f2-)
if timeout 15 openssl s_client -connect 127.0.0.1:9443 -verify_ip "$ip" -verify_return_error </dev/null 2>/dev/null \
  | openssl x509 -noout -enddate -checkend "$min_seconds_left"; then
  exit 0
fi
logger -p user.err -t pms-tls "certificate on $ip:9443 is invalid or expires within 48 h"
exit 1
