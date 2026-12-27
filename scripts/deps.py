"""Comprueba las dependencias que cambian respecto a main: del registro oficial, con huella y publicadas hace días.
Casi todos los paquetes infectados se descubren en horas o en pocos días, así que esperar los evita: docs/seguridad.md."""
import datetime, json, pathlib, subprocess, sys, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
PARTS = ('core', 'backend', 'frontend')
REGISTRY = 'https://registry.npmjs.org/'
DAYS = 7
URGENT = {}  # {'paquete@1.2.3': 'motivo'}: solo para un arreglo de seguridad que no puede esperar


def packages(lock):
    """{(nombre, versión, huella): entrada} de un package-lock.json."""
    found = {}
    for path, entry in lock.get('packages', {}).items():
        if not path or entry.get('link'): continue
        name = entry.get('name') or path.rsplit('node_modules/', 1)[-1]
        found[(name, entry.get('version'), entry.get('integrity'))] = entry
    return found


def published(name):
    """Fecha de publicación de cada versión, según el registro."""
    with urllib.request.urlopen(REGISTRY + urllib.parse.quote(name, safe='@'), timeout=60) as r: return json.load(r)['time']


def problems(new, old, today, times=published, urgent=URGENT):
    out = []
    for (name, version, integrity), entry in sorted(packages(new).items(), key=str):
        if (name, version, integrity) in packages(old): continue
        label = f'{name}@{version}'
        if not str(entry.get('resolved', '')).startswith(REGISTRY): out.append(f'{label}: no viene del registro oficial'); continue
        if not integrity: out.append(f'{label}: sin huella'); continue
        if label in urgent: continue
        when = times(name).get(version)
        if not when: out.append(f'{label}: el registro ya no la tiene; suele ser que la han retirado'); continue
        age = (today - datetime.date.fromisoformat(when[:10])).days
        if age < DAYS: out.append(f'{label}: publicada hace {age} días; hay que esperar a que lleve {DAYS}')
    return out


def fetch_main(root=ROOT):
    """Trae main. En el CI basta con lo último; en una copia completa, pedir solo eso le recortaría el historial."""
    short = subprocess.run(['git', 'rev-parse', '--is-shallow-repository'], cwd=root, check=True, capture_output=True, text=True).stdout.strip() == 'true'
    subprocess.run(['git', 'fetch', '-q', *(['--depth', '1'] if short else []), 'origin', 'main'], cwd=root, check=True)


def on_main(path):
    r = subprocess.run(['git', 'show', f'FETCH_HEAD:{path}'], cwd=ROOT, capture_output=True, text=True)
    return json.loads(r.stdout) if r.returncode == 0 else {}


def main():
    fetch_main()
    bad = []
    for part in PARTS:
        path = f'{part}/package-lock.json'
        bad += [f'{path}: {p}' for p in problems(json.loads((ROOT / path).read_text()), on_main(path), datetime.date.today())]
    print('\n'.join(bad) or 'OK: dependencias nuevas, ninguna sospechosa')
    return bool(bad)


if __name__ == '__main__': sys.exit(main())
