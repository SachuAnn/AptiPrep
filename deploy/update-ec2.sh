#!/usr/bin/env bash
# Apply the prepared, additive feature update to the inspected EC2 installation.
set -euo pipefail
test "$(id -u)" = 0
export PATH=/opt/aptiprep/node/bin:/opt/aptiprep/tooling/node_modules/.bin:/usr/sbin:/usr/bin:/sbin:/bin
set -a
source /etc/aptiprep.env
set +a
cd /opt/aptiprep/app
roster_file=${1:-}
if [ -n "$roster_file" ]; then
    test -f "$roster_file"
    test ! -L "$roster_file"
    roster_file=$(realpath "$roster_file")
    case "$roster_file" in /home/ubuntu/.aptiprep-roster-*/*.xlsx) ;; *) exit 2 ;; esac
    test "$(stat -c %s "$roster_file")" -le 5242880
fi
stamp=$(date -u +%Y%m%dT%H%M%SZ)
release="/opt/aptiprep/releases/$stamp"
backup="/opt/aptiprep/releases/code-before-$stamp.tar.gz"
install -d -m 755 "$release"
tar -xzf /home/ubuntu/aptiprep-release.tar.gz -C "$release"
test -f "$release/server/src/routes/feedback.js"
test -f "$release/client/dist/index.html"
manifests=(package.json pnpm-lock.yaml pnpm-workspace.yaml server/package.json client/package.json)
if [ -f "$release/landing/package.json" ]; then manifests+=(landing/package.json); fi
dependencies_changed=0
for manifest in "${manifests[@]}"; do
    if ! cmp -s "$manifest" "$release/$manifest"; then dependencies_changed=1; fi
done
previous_manifests=()
for manifest in "${manifests[@]}"; do
    if [ -f "$manifest" ]; then previous_manifests+=("$manifest"); fi
done
had_landing_manifest=0
had_landing_output=0
if [ -f landing/package.json ]; then had_landing_manifest=1; fi
if [ -d client/dist/welcome ]; then had_landing_output=1; fi
tar -czf "$backup" -C /opt/aptiprep/app "${previous_manifests[@]}" server/src client/dist prisma/schema.prisma prisma/migrations
runuser -u aptiprep -- /usr/bin/python3 /opt/aptiprep/app/deploy/backup.py
install_dependencies() {
    runuser -u aptiprep -- env HOME=/var/lib/aptiprep PATH="$PATH" pnpm --filter aptiprep --filter @aptiprep/server install --frozen-lockfile --store-dir /var/lib/aptiprep/.pnpm-store "$@"
}
restore_code() {
    trap - ERR
    if systemctl stop aptiprep &&
        { [ "$had_landing_manifest" = 1 ] || [ ! -f landing/package.json ] || mv landing/package.json "$release/failed-landing-manifest.json"; } &&
        { [ "$had_landing_output" = 1 ] || [ ! -d client/dist/welcome ] || mv client/dist/welcome "$release/failed-welcome"; } &&
        tar -xzf "$backup" -C /opt/aptiprep/app &&
        chown -R aptiprep:aptiprep /opt/aptiprep/app/server /opt/aptiprep/app/client /opt/aptiprep/app/prisma &&
        { test "$dependencies_changed" = 0 || install_dependencies --offline; } &&
        runuser -u aptiprep -- env HOME=/var/lib/aptiprep PATH="$PATH" pnpm db:generate &&
        systemctl start aptiprep; then
        echo 'Update failed; previous app code restored and restarted.' >&2
    else
        echo "Update and automatic rollback failed. Code backup: $backup. Database backups: /var/lib/aptiprep/backups." >&2
    fi
    exit 1
}
systemctl stop aptiprep
trap restore_code ERR
if [ "$dependencies_changed" = 1 ]; then
    for manifest in "${manifests[@]}"; do
        if [ "$manifest" = landing/package.json ]; then install -d -o aptiprep -g aptiprep -m 755 landing; fi
        install -o aptiprep -g aptiprep -m 644 "$release/$manifest" "$manifest"
    done
    install_dependencies
fi
cp -a "$release/server/src/." /opt/aptiprep/app/server/src/
cp -a "$release/client/dist/." /opt/aptiprep/app/client/dist/
cp -a "$release/prisma/migrations/." /opt/aptiprep/app/prisma/migrations/
cp "$release/prisma/schema.prisma" /opt/aptiprep/app/prisma/schema.prisma
chown -R aptiprep:aptiprep /opt/aptiprep/app/server /opt/aptiprep/app/client /opt/aptiprep/app/prisma
runuser -u aptiprep -- env HOME=/var/lib/aptiprep PATH="$PATH" pnpm db:generate
runuser -u aptiprep -- env HOME=/var/lib/aptiprep PATH="$PATH" pnpm db:migrate
if [ -n "$roster_file" ]; then
    runuser -u aptiprep -- env HOME=/var/lib/aptiprep PATH="$PATH" node --input-type=module -e '
        import { readFileSync } from "node:fs";
        import { db } from "./server/src/db.js";
        import { importStudentRoster } from "./server/src/routes/adminStudents.js";
        try {
            const { added, updated, unchanged, linked, issueCount } = await importStudentRoster(readFileSync(0), "students.xlsx");
            if (issueCount || added + updated + unchanged === 0) throw new Error("Roster import needs review.");
            const unlinked = await db.user.count({ where: { role: "student", student: { is: null } } });
            console.log(JSON.stringify({ added, updated, unchanged, linked, unlinked }));
        } finally { await db.$disconnect(); }
    ' < "$roster_file"
fi
systemctl start aptiprep
healthy=0
for attempt in $(seq 1 20); do
    if curl -fSs --max-time 2 "http://$HOST:$PORT/api/health"; then healthy=1; break; fi
    sleep 1
done
test "$healthy" = 1
trap - ERR
echo "Feature update healthy. Previous app code saved to $backup. No seed or user-data replacement was run."
