import { spawnSync } from 'node:child_process';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (process.env.VERCEL_ENV === 'production') {
  // Run the same checksum-verified, transaction-locked migration and seed
  // runners used by CI. Preview and local builds never touch production data.
  run('pnpm', ['--dir', '../..', 'db:migrate']);
  run('pnpm', ['--dir', '../..', 'db:seed']);
}

run('next', ['build']);
