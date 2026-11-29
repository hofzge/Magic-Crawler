// Minimaler Ersatz für node:fs – Dateien liegen im privaten App-Speicher (gleiches JSON-Format wie am PC).
const native = window.NativeBridge;

function enoent(file) {
  return Object.assign(new Error(`ENOENT: ${file}`), { code: 'ENOENT' });
}

export function readFileSync(file) {
  const text = native.readFile(file);
  if (text == null) throw enoent(file);
  return text;
}
export function writeFileSync(file, data) {
  if (!native.writeFile(file, String(data))) throw new Error(`Konnte ${file} nicht schreiben`);
}
export function renameSync(from, to) {
  if (!native.rename(from, to)) throw new Error(`Konnte ${from} nicht umbenennen`);
}
export function existsSync(file) {
  return native.readFile(file) != null;
}
export function mkdirSync() { /* Verzeichnisse legt die App selbst an */ }

export default { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync };
