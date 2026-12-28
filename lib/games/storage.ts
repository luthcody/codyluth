import fs from 'fs';
import path from 'path';

// On Azure App Service only the "home" drive survives restarts and deploys, and
// anything under site/wwwroot is replaced by a deploy, so data lives beside it.
function resolveDataDir() {
  if (process.env.GAMES_DATA_DIR) return process.env.GAMES_DATA_DIR;
  if (process.env.WEBSITE_SITE_NAME) {
    const home = process.platform === 'win32' ? process.env.HOME || 'C:\\home' : '/home';
    return path.join(home, 'data', 'games');
  }
  return path.join(process.cwd(), '.data', 'games');
}

export function dataPath(...parts: string[]) {
  return path.join(resolveDataDir(), ...parts);
}

export function readJson<T>(file: string): T | null {
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error: any) {
    // Only a missing file means "no data": treating other read errors as empty
    // could lead to real data being overwritten.
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  return JSON.parse(raw);
}

/** Write to a temporary file first so a crash can't leave a half-written one. */
export function writeFileSafely(file: string, contents: string | Buffer) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, contents);
  fs.renameSync(temporary, file);
}
