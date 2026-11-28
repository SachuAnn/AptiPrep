$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$outputDirectory = Join-Path $projectRoot 'deploy-output'
if (-not (Test-Path (Join-Path $projectRoot 'client/dist/index.html')) -or
    -not (Test-Path (Join-Path $projectRoot 'client/dist/welcome/index.html'))) {
    throw 'Run pnpm build before packaging.'
}
New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
$archive = Join-Path $outputDirectory 'aptiprep-release.tar.gz'
# An explicit allowlist prevents credentials and local student data being shipped.
$files = @('package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
    'server/package.json', 'server/src', 'client/package.json', 'client/dist', 'landing/package.json',
    'prisma/schema.prisma', 'prisma/migrations', 'prisma/seed.js', 'prisma/data.js', 'deploy')
& tar.exe -czf $archive -C $projectRoot @files
if ($LASTEXITCODE -ne 0) { throw 'Release archive creation failed.' }
$entries = & tar.exe -tzf $archive
if ($LASTEXITCODE -ne 0) { throw 'Release archive validation failed.' }
if ($entries | Where-Object { $_ -match '(^|/)(\.env|node_modules)(/|$)|\.(db|pem)(-|$)' }) {
    throw 'Unexpected private or platform-specific file in release archive.'
}
Write-Output "Release prepared: $archive"
