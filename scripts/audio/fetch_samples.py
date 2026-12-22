"""Downloads the orchestra samples used by render_score.py (about 1 GB) into a folder OUTSIDE the project.

    python scripts/audio/fetch_samples.py <samples-dir>

Only needed to re-render the music; the app itself ships the finished files in public/audio.
Both libraries are CC0 1.0 (see public/audio/LICENSES.md) and pinned to the commits that were checked.
Deliberately not used: VSCO 2's "OldTrombone", "Miscellania Raw" and "VSCO 1 Percussion" folders.
"""
import concurrent.futures as cf
import json
import os
import re
import sys
import urllib.parse
import urllib.request

PINS = {
    'VSCO-2-CE': '440300901dfe9275fd84e0b7763af1f8443ae62e',
    'VCSL': 'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e',
}
IDIO = 'Idiophones/Struck Idiophones/'
WANTED = {
    'VSCO-2-CE': [
        r'Strings/Violin Section/(Spic|Trem|susVib)/', r'Strings/Viola Section/(spic|trem|susvib)/',
        r'Strings/Cello Section/(spic|trem|susvib)/', r'Strings/Solo Contrabass/(Spic|SusVib)/', r'Strings/Harp/',
        r'Brass/F Horn/sus/', r'Brass/Tenor Trombone/sus/', r'Brass/Trumpet/(sus|stac)/',
        r'Brass/Tuba/sus/.*_v[23]_rr[12]_Mid', r'Percussion/Timpani/', r'Percussion/Glock/', r'Woodwinds/Flute/susvib/',
    ],
    'VCSL': [
        IDIO + 'Tubular Bells 2/', IDIO + r'Suspended Cymbal 1/susCymb1_cresc', IDIO + 'Clash Cymbals 1/',
        IDIO + 'Bell Tree/', 'Membranophones/Struck Membranophones/Bass Drum 1/',
    ],
}


def main(out):
    jobs = []
    for repo, sha in PINS.items():
        url = f'https://api.github.com/repos/sgossner/{repo}/git/trees/{sha}?recursive=1'
        for x in json.load(urllib.request.urlopen(url))['tree']:
            p = x['path']
            if x['type'] == 'blob' and p.endswith('.wav') and any(re.match(w, p) for w in WANTED[repo]):
                jobs.append((repo, sha, p, x['size']))
    print(f'{len(jobs)} samples, {sum(j[3] for j in jobs) / 1e6:.0f} MB')

    def get(job):
        repo, sha, p, size = job
        dst = os.path.join(out, repo, p)
        if os.path.exists(dst) and os.path.getsize(dst) == size:
            return None
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        error = ''
        for _ in range(4):
            try:
                url = f'https://raw.githubusercontent.com/sgossner/{repo}/{sha}/' + urllib.parse.quote(p)
                data = urllib.request.urlopen(url, timeout=60).read()
                if len(data) == size:
                    with open(dst, 'wb') as f:
                        f.write(data)
                    return None
                error = 'incomplete download'
            except OSError as e:
                error = str(e)
        return f'{p}: {error}'

    with cf.ThreadPoolExecutor(12) as pool:
        failed = [f for f in pool.map(get, jobs) if f]
    print('FAILED:\n' + '\n'.join(failed) if failed else 'done')
    return 1 if failed else 0


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
