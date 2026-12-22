"""Publish the exact tested Windows archive contents without altering the feed."""
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

REPO = 'cpaul1988/SurveySync'
BRANCH = 'release/verified-954-preview'
CANDIDATE = 'fix/fieldbook-preview-progress'
ID = '9.5.4-beta.4'
TAG = 'v' + ID
EXE = f'SurveySync_Setup_{ID}.exe'
ARTIFACT = f'SurveySync_{ID}_Verified_Installer'
FILES = {EXE, EXE + '.sha256', 'VERSION.txt', 'RELEASE_ID.txt', 'tested-source.txt',
         'QA_REPORT_v9_5_4.md', 'RELEASE_NOTES_v9_5_4.md'}
CHECKS = {'native-security', 'ui-validation', 'remaining-audit', 'quality', 'repair-acceptance'}
NOTES = """This Beta update shows the selected page before local OCR completes, with an elapsed timer and clear status beside the button. It reuses the project OCR cache. No page is uploaded during preview. Check the final image and local OCR status before approving any upload.

The installer is unsigned. Keep Windows protection enabled. The Stable feed remains on the previous verified build.
"""


def check(value, message):
    if not value:
        raise RuntimeError(message)


def gh(*args):
    return subprocess.check_output(['gh', *args])


def get(path):
    return json.loads(gh('api', f'repos/{REPO}/{path}'))


def validate_archive(raw, r):
    check(sha256(raw).hexdigest() == r['archive_sha256'], 'Archive digest changed')
    check(set(r['files']) == FILES, 'Unexpected receipt contents')
    with ZipFile(BytesIO(raw)) as z:
        check(sorted(z.namelist()) == sorted(FILES), 'Unexpected archive contents')
        data = {p: z.read(p) for p in FILES}
    for name, buf in data.items():
        meta = r['files'][name]
        check(len(buf) == meta['size'] > 0 and sha256(buf).hexdigest() == meta['sha256'], name)
    check(data[EXE].startswith(b'MZ'), 'Bad executable header')
    for name, expected in [('VERSION.txt', ID.split('-')[0]), ('RELEASE_ID.txt', ID),
                           ('tested-source.txt', r['tested_source'])]:
        check(data[name].decode('utf-8-sig').strip() == expected, name)
    sidecar = data[EXE + '.sha256'].decode('utf-8-sig').strip().split()
    check(sidecar == [r['files'][EXE]['sha256'], EXE], 'Unexpected checksum')
    return data


def verify(r):
    check(r['release_id'] == ID and r['approved_channels'] == ['beta'], 'Wrong receipt')
    check(set(r['runs']) == CHECKS, 'Missing required checks')
    head = r['source']
    pr = get('pulls/30')
    check(pr['merged'] and pr['head']['sha'] == head and pr['base']['ref'] == 'main', 'Unmerged source')
    for path in (get('git/ref/heads/main')['object']['sha'], r['tested_source'], head):
        check(get(f'git/commits/{path}')['tree']['sha'] == r['tree'], 'Wrong source tree')
    for name, rid in r['runs'].items():
        run = get(f'actions/runs/{rid}')
        check(run['conclusion'] == 'success' and run['status'] == 'completed'
              and run['head_sha'] == head and run['head_branch'] == CANDIDATE
              and run['event'] == 'pull_request' and run['repository']['full_name'] == REPO
              and run['path'] == f'.github/workflows/{name}.yml', name)
    art = get("actions/artifacts/" + str(r['artifact_id']))
    check(not art['expired'] and art['name'] == ARTIFACT
          and art['workflow_run']['id'] == r['runs']['repair-acceptance']
          and art['workflow_run']['head_sha'] == head
          and art['digest'] == 'sha256:' + r['archive_sha256'], 'Incorrect installer artifact')


def main():
    check(os.environ.get('GITHUB_REPOSITORY') == REPO and os.environ.get('GITHUB_EVENT_NAME') == 'push'
          and os.environ.get('GITHUB_REF') == 'refs/heads/' + BRANCH, 'Unexpected publisher context')
    check(get('git/ref/heads/' + BRANCH)['object']['sha'] == os.environ['GITHUB_SHA'], 'Branch moved')
    r = json.loads(Path('.github/release-954preview.json').read_text())
    verify(r)
    archive = gh('api', f"repos/{REPO}/actions/artifacts/{r['artifact_id']}/zip")
    data = validate_archive(archive, r)
    head = r['source']
    notes = NOTES + f"\nInstaller SHA-256: `{r['files'][EXE]['sha256']}`\n\n[Windows checks](https://github.com/{REPO}/actions/runs/{r['runs']['repair-acceptance']})"
    check(not any(x['ref'] == 'refs/tags/' + TAG for x in get('git/matching-refs/tags/' + TAG)), 'Tag exists')
    check(not any(x['tag_name'] == TAG for x in get('releases?per_page=100')), 'Release exists')
    with TemporaryDirectory() as folder:
        files = []
        for name in sorted(data):
            path = Path(folder) / name
            path.write_bytes(data[name])
            files.append(str(path))
        gh('release', 'create', TAG, *files, '--target', head, '--repo', REPO,
           '--draft', '--title', 'SurveySync 9.5.4-beta.4', '--notes', notes)
        drafts = [x for x in get('releases?per_page=100') if x['tag_name'] == TAG]
        check(len(drafts) == 1 and drafts[0]['draft'] and drafts[0]['target_commitish'] == head, 'Draft mismatch')
        path = "releases/" + str(drafts[0]['id'])
        assets = get(path)['assets']
        check(sorted(a['name'] for a in assets) == sorted(FILES), 'Draft asset mismatch')
        for item in assets:
            body = gh('api', '-H', 'Accept: application/octet-stream',
                      f"repos/{REPO}/releases/assets/{item['id']}")
            check(body == data[item['name']], 'Asset changed in transit')
        check(get('git/commits/' + get('git/ref/heads/main')['object']['sha'])['tree']['sha'] == r['tree'], 'Main moved')
        gh('api', '--method', 'PATCH', f'repos/{REPO}/{path}', '-F', 'draft=false',
           '-F', 'prerelease=true', '-f', 'make_latest=false')
        check(get('git/ref/tags/' + TAG)['object']['sha'] == head, 'Published tag mismatch')
        check(get(path)['prerelease'] and get('releases/latest')['tag_name'] == 'v9.5.4', 'Stable must remain unchanged')
        print('Verified release', TAG, r['files'][EXE]['sha256'])


if __name__ == '__main__':
    main()
