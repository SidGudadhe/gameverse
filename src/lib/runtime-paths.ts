import fs from 'fs';
import os from 'os';
import path from 'path';

function isServerlessReadOnlyEnv(): boolean {
  return (
    process.env.NETLIFY === 'true' ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(process.env.LAMBDA_TASK_ROOT)
  );
}

export function getRuntimeDataDir(): string {
  const localDir = path.resolve(process.cwd(), '.data');
  if (!isServerlessReadOnlyEnv()) {
    return localDir;
  }

  const tmpDir = path.join(os.tmpdir(), 'gameverse-data');
  try {
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
  } catch {}
  return tmpDir;
}

export function getPublicVideoUploadDir(): string {
  if (!isServerlessReadOnlyEnv()) {
    return path.join(process.cwd(), 'public', 'videos', 'uploads');
  }
  return path.join(getRuntimeDataDir(), 'video-uploads');
}
