import json
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import sys
import unittest
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import publish_verified_954preview as pub


class PublicationTests(unittest.TestCase):
    def archive(self, extra=False, override=None):
        files = {name: b'ok' for name in pub.FILES}
        files[pub.EXE] = b'MZ synthetic'
        files[pub.EXE+'.sha256'] = (sha256(files[pub.EXE]).hexdigest()+'  '+pub.EXE).encode()
        files['RELEASE_ID.txt'] = pub.ID.encode()
        files['VERSION.txt'] = pub.ID.split('-')[0].encode()
        files.update(override or {})
        proof = {'tested_source': 'ok', 'files': {n: {'sha256': sha256(v).hexdigest(), 'size': len(v)}
                                                  for n, v in files.items()}}
        buf = BytesIO()
        with ZipFile(buf, 'w') as z:
            for name, data in files.items():
                z.writestr(name, data)
            if extra:
                z.writestr('extra', b'x')
        raw = buf.getvalue()
        proof['archive_sha256'] = sha256(raw).hexdigest()
        return raw, json.loads(json.dumps(proof))

    def test_exact(self):
        raw, proof = self.archive()
        self.assertEqual(pub.validate_archive(raw, proof)[pub.EXE], b'MZ synthetic')
        for invalid in [self.archive(extra=True), self.archive(override={'RELEASE_ID.txt': b'9.5.3-beta.1'}),
                        self.archive(override={'tested-source.txt': b'wrong'}),
                        self.archive(override={pub.EXE+'.sha256': b'wrong'}), (raw+b'x', proof)]:
            with self.assertRaises(RuntimeError):
                pub.validate_archive(*invalid)

    def test_receipt(self):
        raw, proof = self.archive()
        proof['files'][pub.EXE]['sha256'] = '0'*64
        with self.assertRaises(RuntimeError):
            pub.validate_archive(raw, proof)

    def test_missing_workflow(self):
        with self.assertRaises(RuntimeError):
            pub.verify({'release_id': pub.ID, 'approved_channels': ['beta'], 'runs': {}})


if __name__ == '__main__':
    unittest.main()
