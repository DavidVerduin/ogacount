"""La cadena con la que se construye Ogacount: nada sin versión exacta y nada que se ejecute al instalar. Por qué: docs/seguridad.md."""
import datetime, json, pathlib, re, subprocess, sys, tempfile, unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import deps

WORKFLOWS = sorted((ROOT / '.github/workflows').glob('*.y*ml'))
TODAY = datetime.date(2026, 6, 20)
URL = deps.REGISTRY + 'a/-/a-1.0.0.tgz'


def lock(**entry): return {'packages': {'': {}, 'node_modules/x/node_modules/@s/a': {'version': '1.0.0', 'resolved': URL, 'integrity': 'sha512-a', **entry}}}


def times(when): return lambda name: {'1.0.0': when} if name == '@s/a' else {}


class Pinned(unittest.TestCase):
    def test_acciones_con_version_exacta(self):
        self.assertTrue(WORKFLOWS)
        for f in WORKFLOWS:
            for use in re.findall(r'\buses:\s*["\']?([^\s"\'#]+)', f.read_text()):
                self.assertRegex(use, r'^\./|@[0-9a-f]{40}$', f'{f.name}: {use} tiene que ir con el commit completo')
            for line in f.read_text().splitlines():
                if 'repository:' in line: self.assertRegex(line, r'\bref: [0-9a-f]{40}\b', f'{f.name}: otro repositorio, siempre en un commit concreto')
            for image in re.findall(r'\b(?:container|image):\s*["\']?([^\s"\'#{]+)', f.read_text()):
                self.assertRegex(image, r'@sha256:[0-9a-f]{64}$', f'{f.name}: {image} tiene que ir con su huella')

    def test_permisos_minimos(self):
        for f in WORKFLOWS: self.assertRegex(f.read_text(), r'(?m)^permissions: \{contents: read\}$', f.name)
        writes = [l.strip() for f in WORKFLOWS for l in f.read_text().splitlines() if ': write' in l]
        self.assertEqual(sorted(re.sub(r'\s*#.*', '', w) for w in writes), ['permissions: {contents: read, packages: write}', 'permissions: {contents: write}'], 'solo escriben los trabajos que publican la imagen y la aplicación de Android')

    def test_misma_imagen_del_navegador(self):
        images = {m for f in (ROOT / 'scripts/dev.sh', ROOT / '.github/workflows/ci.yml') for m in re.findall(r'mcr\.microsoft\.com/playwright:\S+', f.read_text())}
        self.assertEqual(len(images), 1, images)
        version = json.loads((ROOT / 'frontend/package.json').read_text())['devDependencies']['@playwright/test']
        self.assertIn(f':v{version}-', images.pop())

    def test_nada_se_ejecuta_al_instalar(self):
        for part in deps.PARTS: self.assertIn('ignore-scripts=true', (ROOT / part / '.npmrc').read_text().splitlines(), part)
        docker = (ROOT / 'Dockerfile').read_text()
        self.assertEqual(len(re.findall(r'^COPY .*/\.npmrc ', docker, re.M)), len(re.findall(r'^RUN npm ci', docker, re.M)))


class Fresh(unittest.TestCase):
    def check(self, new, old=None, when='2026-01-01T00:00:00Z', **kw): return deps.problems(new, old or {}, TODAY, times(when), **kw)

    def test_antigua(self): self.assertEqual(self.check(lock()), [])

    def test_recien_publicada(self):
        self.assertIn('hace 6 días', self.check(lock(), when='2026-06-14T10:00:00Z')[0])
        self.assertEqual(self.check(lock(), when='2026-06-13T10:00:00Z'), [])

    def test_solo_mira_lo_que_cambia(self): self.assertEqual(self.check(lock(), lock(), when='2026-06-19T00:00:00Z'), [])

    def test_misma_version_con_otro_contenido(self): self.assertEqual(len(self.check(lock(integrity='sha512-b'), lock(), when='2026-06-19T00:00:00Z')), 1)

    def test_retirada(self): self.assertIn('retirado', self.check(lock(version='2.0.0'))[0])

    def test_otro_origen(self): self.assertIn('registro oficial', self.check(lock(resolved='git+ssh://git@example.org/a.git'))[0])

    def test_sin_huella(self): self.assertIn('sin huella', self.check(lock(integrity=None))[0])

    def test_urgente(self): self.assertEqual(self.check(lock(), when='2026-06-19T00:00:00Z', urgent={'@s/a@1.0.0': 'arreglo'}), [])


class History(unittest.TestCase):
    def test_no_recorta_la_copia_local(self):
        with tempfile.TemporaryDirectory() as tmp:
            git = lambda *a, at=tmp: subprocess.run(['git', '-c', 'user.name=x', '-c', 'user.email=x@example.org', *a], cwd=at, check=True, capture_output=True, text=True).stdout.strip()
            git('init', '-q', '-b', 'main', 'origen'); origin = f'{tmp}/origen'
            for n in range(3): git('commit', '-q', '--allow-empty', '-m', str(n), at=origin)
            for name, extra, commits in (('completa', [], '3'), ('recortada', ['--depth', '1'], '1')): # la segunda es como la del CI
                git('clone', '-q', *extra, f'file://{origin}', name); deps.fetch_main(f'{tmp}/{name}')
                self.assertEqual(git('rev-list', '--count', 'FETCH_HEAD', at=f'{tmp}/{name}'), commits, name)


if __name__ == '__main__': unittest.main()
