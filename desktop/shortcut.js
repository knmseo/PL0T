/* Puts PL0T on the desktop. Run through "Add to desktop". Running it again replaces the old icon, for example after moving this folder. */
import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { MAC, ROOT, WINDOWS } from '../core/config.js';
import { startedAs } from '../core/shared/disk.js';

const open = path.join(ROOT, 'desktop', 'open.js');
const node = steady(fs.realpathSync(process.execPath));

/* Homebrew keeps each version in its own folder and deletes it on the next update. Its opt folder always points to the installed one. */
export function steady(file, there = fs.existsSync) {
  const m = /^(.*)\/Cellar\/([^/]+)\/[^/]+\/bin\/node$/.exec(file);
  const s = m && `${m[1]}/opt/${m[2]}/bin/node`;
  return s && there(s) ? s : file;
}

if (+process.versions.node.split('.')[0] < 20) {
  console.log(
    `PL0T needs Node.js 20 or newer. This is ${process.versions.node}. Get it from https://nodejs.org, then run this again.`,
  );
  process.exit(1);
}

function windows() {
  // on the desktop, and in the Start menu
  const make =
    "$ErrorActionPreference='Stop'; $w=New-Object -ComObject WScript.Shell; foreach($d in 'Desktop','Programs'){ $s=$w.CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath($d),'PL0T.lnk')); $s.TargetPath=$env:PL_NODE; $s.Arguments='\"'+$env:PL_OPEN+'\"'; $s.WorkingDirectory=$env:PL_DIR; $s.IconLocation=$env:PL_ICON+',0'; $s.WindowStyle=7; $s.Description='PL0T'; $s.Save() }";
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', make], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env,
      PL_NODE: node,
      PL_OPEN: open,
      PL_DIR: ROOT,
      PL_ICON: path.join(ROOT, 'desktop', 'icon.ico'),
    },
  });
}

export function mac(desk = path.join(os.homedir(), 'Desktop')) {
  // a small app that only runs open.js. It keeps today's PATH, because apps opened from Finder don't get yours.
  const app = path.join(desk, 'PL0T.app');
  const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  fs.rmSync(app, { recursive: true, force: true });
  for (const d of ['MacOS', 'Resources']) fs.mkdirSync(path.join(app, 'Contents', d), { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, 'desktop', 'icon.icns'),
    path.join(app, 'Contents', 'Resources', 'icon.icns'),
  );
  fs.writeFileSync(
    path.join(app, 'Contents', 'Info.plist'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>CFBundleName</key><string>PL0T</string><key>CFBundleIdentifier</key><string>app.pl0t.open</string><key>CFBundleExecutable</key><string>PL0T</string><key>CFBundleIconFile</key><string>icon</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleVersion</key><string>1</string><key>LSUIElement</key><true/></dict></plist>\n`,
  );
  fs.writeFileSync(
    path.join(app, 'Contents', 'MacOS', 'PL0T'),
    `#!/bin/sh\nexport PATH=${q(process.env.PATH)}\nN=${q(node)}\n"$N" -v >/dev/null 2>&1 || N=$(command -v node)\n"$N" -v >/dev/null 2>&1 || exec osascript -e 'display alert "PL0T" message "Node.js is missing or broken, so PL0T can’t start. Reinstall Node.js, then run Add to desktop again."'\nexec "$N" ${q(open)}\n`,
    { mode: 0o755 },
  );
}

if (startedAs(import.meta.url)) {
  if (WINDOWS) windows();
  else if (MAC) mac();
  else {
    console.log(`Desktop icons are made on Windows and Mac. Here, run: node "${open}"`);
    process.exit(0);
  }
  console.log('\nPL0T is on your desktop. Opening it now.\nYou can close this window.\n');
  spawn(node, [open], { detached: true, windowsHide: true, stdio: 'ignore' }).unref();
}
