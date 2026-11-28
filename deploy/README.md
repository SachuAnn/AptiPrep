# AptiPrep on an existing EC2 server

Deploy as a separate service behind the existing Caddy proxy. Inspect the current
Caddyfile, Node version, memory, disk space and listener ports before installation.
Do not replace another application's Node runtime, service or proxy configuration.

Deployment layout:

- `/opt/aptiprep/app`: application code and Linux-installed dependencies.
- `/var/lib/aptiprep/aptiprep.db`: persistent SQLite database, outside code releases.
- `/etc/aptiprep.env`: private production settings, owned by root with mode 600.
- `aptiprep.service`: starts on boot and restarts after application failures.
- This EC2 deployment listens on Docker's private bridge, `172.18.0.1:4187`, so
  the existing Caddy container can reach it. `TRUST_PROXY=172.18.0.0/16` matches
  that inspected network. Do not open port 4187 in the EC2 security group.
- Dedicated Node runtime: `/opt/aptiprep/node/bin/node`; the old app's runtime is unchanged.
- HTTPS hostname: `https://aptiprep.13-237-209-252.sslip.io`.
- Daily consistent SQLite backups: `aptiprep-backup.timer`, with files under
  `/var/lib/aptiprep/backups`. These are on the same disk; also maintain an off-server backup.
- Initial admin login: `/home/ubuntu/aptiprep-admin-login.txt` (mode 600),
  with a private local copy in `deploy-output/aptiprep-admin-login.txt`.

1. Transfer the release archive with SCP. It excludes local environment files,
   databases, private keys and Windows dependencies. Install the pinned workspace
   dependencies on the server and generate the Prisma client there.
2. `install-ec2.sh` creates the dedicated `aptiprep` system user and directories,
   downloads Node 22 from nodejs.org and verifies its SHA-256 checksum, then installs
   Linux dependencies with the pinned pnpm version. It never replaces the old runtime.
3. Create `/etc/aptiprep.env` from the example with the final HTTPS origin, a random
   JWT secret and a strong initial admin password. Do not reuse the development
   administrator password. Keep the database directory writable by `aptiprep` only.
4. As `aptiprep`, load the environment, run `pnpm db:generate`,
   `pnpm db:migrate`, and `pnpm db:seed`. Existing accounts and question edits are
   preserved. Migrations must be preceded by a database backup on later releases.
5. Install the systemd unit after checking its paths. Enable and start it. Verify
   `http://172.18.0.1:4187/api/health` and the built frontend.
6. Back up the existing Caddyfile. Add a distinct hostname block from the example,
   validate with `caddy validate`, and reload Caddy only after validation passes.
   The hostname must resolve to this server; public ports 80 and 443 must reach Caddy.
   Keep SSH restricted to the administrator's current IP. Do not expose port 4187.
7. Verify the new public HTTPS URL, admin login, roster enrollment, assigned tests and document import,
   then verify the pre-existing website still works. Keep a restorable, consistent
   SQLite backup and configure regular backups before class assessments.

For an existing deployment, `update-ec2.sh` backs up the live database and installs locked dependencies if the package manifests changed. After rolling out the admission-number login, sign in through `/login?mode=admin` and upload the roster before students use the new sign-in flow.

Production uses a fresh database unless migrating the local data is explicitly
chosen. Never copy a live SQLite database with ordinary file copy; use SQLite's
backup API or stop writes during the transfer.

The temporary sslip.io hostname resolves through a third-party DNS service and
depends on this public IP. A domain you control can replace it later by updating
Caddy and `CLIENT_ORIGIN`. Public TCP 443 must be allowed in addition to port 80;
adding SSH should not replace the existing HTTPS rule.

Run `publish-ec2.sh` only after the application health check passes. It validates
the combined Caddy configuration before reloading and keeps a timestamped backup
of the original file. Run `verify-ec2.mjs` on the server as root to test the private
API without printing credentials or saving demo data.

References: [EC2 SSH](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/connect-to-linux-instance.html),
[EC2 web traffic](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html),
[Express proxy settings](https://expressjs.com/en/guide/behind-proxies/).
