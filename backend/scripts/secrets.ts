// Falla si algún fichero del servidor contiene algo con forma de secreto.
import fs from 'node:fs';
const BAD = [/AKIA[0-9A-Z]{16}/, /sk-ant-[A-Za-z0-9_-]{20,}/, /gh[pousr]_[A-Za-z0-9]{30,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];
for (const d of ['src', 'test', 'scripts', 'migrations']) for (const f of fs.readdirSync(d, { recursive: true }).map(String).filter((x) => /\.(ts|sql|json)$/.test(x))) {
  if (BAD.some((r) => r.test(fs.readFileSync(`${d}/${f}`, 'utf8')))) { console.error(`posible secreto en ${d}/${f}`); process.exitCode = 1; }
}
