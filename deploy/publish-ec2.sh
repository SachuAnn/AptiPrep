#!/usr/bin/env bash
# Add AptiPrep to the already inspected Caddy container; preserve existing sites.
set -euo pipefail
test "$(id -u)" = 0
curl -fSs --max-time 5 http://172.18.0.1:4187/api/health
config=/opt/techniact/Caddyfile
candidate=/opt/aptiprep/Caddyfile.candidate
backup="/opt/techniact/Caddyfile.before-aptiprep-$(date -u +%Y%m%dT%H%M%SZ)"
if grep -Fq 'aptiprep.13-237-209-252.sslip.io' "$config"; then
    echo 'AptiPrep proxy entry already exists; inspect it before updating.' >&2
    exit 1
fi
cp -p "$config" "$backup"
cat "$config" > "$candidate"
cat >> "$candidate" <<'CADDY'

aptiprep.13-237-209-252.sslip.io {
    encode zstd gzip
    request_body {
        max_size 11MB
    }
    reverse_proxy 172.18.0.1:4187 {
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
    }
}
CADDY
docker cp "$candidate" techniact-proxy-1:/tmp/aptiprep-Caddyfile
docker exec techniact-proxy-1 caddy validate --config /tmp/aptiprep-Caddyfile --adapter caddyfile
# Keep the inode because Docker bind-mounts this specific file.
cat "$candidate" > "$config"
if ! docker exec techniact-proxy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then
    cat "$backup" > "$config"
    docker exec techniact-proxy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
    exit 1
fi
echo "AptiPrep published; existing configuration backed up to $backup"
