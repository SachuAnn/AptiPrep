#!/usr/bin/env bash
# For the inspected Ubuntu EC2 host with techniact's existing Caddy container.
# Run as root after transferring the release. Does not alter the existing proxy.
set -euo pipefail
test "$(id -u)" = 0
test -f /home/ubuntu/aptiprep-release.tar.gz
install -d -m 755 /opt/aptiprep /opt/aptiprep/app /opt/aptiprep/node /opt/aptiprep/bootstrap
cd /opt/aptiprep/bootstrap
if ! test -x /opt/aptiprep/node/bin/node; then
    curl -fSs --retry 2 --max-time 90 https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt -o SHASUMS256.txt
    grep -E ' node-v22\.[0-9.]+-linux-x64.tar.xz$' SHASUMS256.txt > runtime.sha256
    runtime=$(awk '{print $2}' runtime.sha256)
    test -n "$runtime"
    curl -fSs --retry 2 --max-time 180 "https://nodejs.org/dist/latest-v22.x/$runtime" -o "$runtime"
    sha256sum --check runtime.sha256
    tar -xJf "$runtime" -C /opt/aptiprep/node --strip-components=1
fi
export PATH=/opt/aptiprep/node/bin:/opt/aptiprep/tooling/node_modules/.bin:/usr/sbin:/usr/bin:/sbin:/bin
node --version
if ! id aptiprep >/dev/null 2>&1; then
    useradd --system --home-dir /var/lib/aptiprep --shell /usr/sbin/nologin aptiprep
fi
install -d -o aptiprep -g aptiprep -m 700 /var/lib/aptiprep
if ! test -x /opt/aptiprep/tooling/node_modules/.bin/pnpm; then
    npm install --prefix /opt/aptiprep/tooling --ignore-scripts pnpm@11.25.0
fi
test ! -e /var/lib/aptiprep/aptiprep.db || { echo 'Existing database detected; back it up and use an update deployment instead.' >&2; exit 1; }
tar -xzf /home/ubuntu/aptiprep-release.tar.gz -C /opt/aptiprep/app
chown -R aptiprep:aptiprep /opt/aptiprep/app
cd /opt/aptiprep/app
runuser -u aptiprep -- env HOME=/var/lib/aptiprep PATH="$PATH" pnpm install --frozen-lockfile --store-dir /var/lib/aptiprep/.pnpm-store
if ! test -f /etc/aptiprep.env; then
    umask 077
    node --input-type=module -e '
      import { randomBytes } from "node:crypto";
      import { writeFileSync } from "node:fs";
      const password = randomBytes(24).toString("hex");
      writeFileSync("/etc/aptiprep.env", ["NODE_ENV=production", "PORT=4187", "HOST=172.18.0.1", "TRUST_PROXY=172.18.0.0/16", "CLIENT_ORIGIN=https://aptiprep.13-237-209-252.sslip.io", "DATABASE_URL=file:/var/lib/aptiprep/aptiprep.db", `JWT_SECRET=${randomBytes(48).toString("hex")}`, "ADMIN_EMAIL=admin@aptiprep.com", `ADMIN_PASSWORD=${password}`, ""].join("\n"), { mode: 0o600 });
      writeFileSync("/home/ubuntu/aptiprep-admin-login.txt", `Website: https://aptiprep.13-237-209-252.sslip.io\nEmail: admin@aptiprep.com\nPassword: ${password}\n`, { mode: 0o600 });
    '
    chown ubuntu:ubuntu /home/ubuntu/aptiprep-admin-login.txt
fi
set -a
source /etc/aptiprep.env
set +a
runuser -u aptiprep -- env HOME=/var/lib/aptiprep PATH="$PATH" pnpm db:generate
runuser -u aptiprep -- env HOME=/var/lib/aptiprep PATH="$PATH" pnpm db:migrate
runuser -u aptiprep -- env HOME=/var/lib/aptiprep PATH="$PATH" pnpm db:seed
install -m 644 deploy/aptiprep.service /etc/systemd/system/aptiprep.service
systemctl daemon-reload
systemctl enable --now aptiprep
for attempt in $(seq 1 20); do
    if curl -fSs --max-time 2 http://172.18.0.1:4187/api/health; then break; fi
    sleep 1
done
curl -fSs --max-time 5 http://172.18.0.1:4187/api/health
systemctl is-active aptiprep
echo 'AptiPrep service installed. Proxy configuration and public checks are next.'
