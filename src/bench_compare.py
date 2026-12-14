"""Compare two trusted DuoType builds on a fixed UTF-8 TSV without training.

From the project root, with 64-bit Windows Python and Node.js:
    python src/bench_compare.py --cases ../blind-next.tsv --baseline ../baseline-lm --out build/compare.json

Each TSV line contains category, raw and expected separated by tabs. A target
of "-" requires no suggestions. Empty lines and lines starting with # are ignored.
The baseline and current directories must each contain DuoType.dll and browser.js.
Only aggregates go to the console. The local JSON contains raw inputs and answers.
"""
import argparse
import ctypes as c
import hashlib
import json
import math
from pathlib import Path
import statistics
import subprocess
import sys
import time


def require(ok, message):
    if not ok:
        raise ValueError(message)


def parse_cases(data):
    rows = []
    for i, line in enumerate(data.decode('utf-8-sig').splitlines(), 1):
        if not line.strip() or line.startswith('#'):
            continue
        fields = line.split('\t')
        require(len(fields) == 3 and all(fields) and '\0' not in line,
                f'Expected three nonempty TSV fields on line {i}')
        category, raw, expected = fields
        require(category not in ('all', 'conversion'), f'Reserved category on line {i}')
        rows.append(dict(category=category, raw=raw, expected=expected))
    require(rows, 'No test cases')
    return rows


def native_worker(dll_path, inputs):
    """Match the ListChoices/PlanChoice/PlanEdit API used by challenge.py."""
    require(sys.platform == 'win32' and c.sizeof(c.c_void_p) == 8, 'Requires 64-bit Windows Python')
    dll = c.CDLL(str(Path(dll_path).resolve()))
    state, string, buf, num = c.c_void_p, c.c_wchar_p, c.POINTER(c.c_wchar), c.c_int
    lookup = dll.ListChoices
    lookup.argtypes = (string, buf, num, num)
    dll.PlanChoice.argtypes = (state, state, string, num, buf, num)
    dll.PlanEdit.argtypes = (state, state, string, num, num, buf, num)
    state_size = dll.StateBytes()
    blank = c.create_string_buffer(state_size)
    rows = []
    for trial in range(4):
        for idx, raw in enumerate(inputs):
            label = f'desktop row {idx + 1} '
            flat = c.create_unicode_buffer(27 * 100)
            typed = c.c_wchar_p(raw)
            start = time.perf_counter_ns()
            count = lookup(typed, flat, 0, 0)
            ns = time.perf_counter_ns() - start
            require(0 <= count <= 27, label + 'candidate count')
            opts = [flat[i * 100:(i + 1) * 100].split('\0', 1)[0] for i in range(count)]
            require(len(set(opts)) == count and all(opts), label + 'invalid candidate list')
            if trial == 0:
                rows.append(dict(prefix=raw, choices=opts, ns=[], roundtrips=0))
                continue
            row = rows[idx]
            require(opts == row['choices'], label + 'unstable ranking')
            row['ns'].append(ns)
            if trial != 3 or not count:
                continue
            for pos in dict.fromkeys((0, count - 1)):
                after = c.create_string_buffer(state_size)
                text = c.create_unicode_buffer(320)
                removed = dll.PlanChoice(blank, after, raw, pos, text, 0)
                # The removed suffix contains ASCII letters only. This avoids
                # treating Windows UTF-16 units in a retained prefix as code points.
                suffix = raw[-removed:]
                require(0 < removed <= len(raw) and suffix.isascii() and suffix.isalpha(),
                        label + 'replacement span')
                require(text.value == opts[pos], label + 'candidate commit')
                prefix = raw[:-removed]
                if row['roundtrips']:
                    require(prefix == row['prefix'], label + 'inconsistent prefix')
                previous = c.create_string_buffer(state_size)
                undo = c.create_unicode_buffer(320)
                size = dll.PlanEdit(after, previous, prefix + text.value, 8, 0, undo, 0)
                require(size == len(text.value.encode('utf-16-le')) // 2 and prefix + undo.value == raw,
                        label + 'undo')
                row['prefix'] = prefix
                row['roundtrips'] += 1
    return rows


def grade(row, observation):
    hits = [observation['prefix'] + choice for choice in observation['choices']]
    target = row['expected']
    rank = hits.index(target) + 1 if target != '-' and target in hits else 0
    samples = [n / 1000 for n in observation['ns']]
    require(len(samples) == 3 and observation['roundtrips'] == min(2, len(hits)), 'Incomplete checks')
    return dict(first=hits[0] if hits else '', rank=rank, total=len(hits),
                ok=not hits if target == '-' else rank == 1,
                ok9=not hits if target == '-' else 1 <= rank <= 9,
                us=statistics.median(samples), samples_us=samples,
                roundtrips=observation['roundtrips'])


def compare_group(batch, app):
    old = [r['baseline'][app] for r in batch]
    new = [r['current'][app] for r in batch]

    def stats(obs):
        times = sorted(x['us'] for x in obs)
        return dict(ok=sum(x['ok'] for x in obs), ok9=sum(x['ok9'] for x in obs),
                    p50_us=round(statistics.median(times), 3),
                    p95_us=times[math.ceil(len(times) * .95) - 1],
                    roundtrips=sum(x['roundtrips'] for x in obs))

    return dict(n=len(batch), baseline=stats(old), current=stats(new),
                gained=sum(not a['ok'] and b['ok'] for a, b in zip(old, new)),
                lost=sum(a['ok'] and not b['ok'] for a, b in zip(old, new)))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--cases', type=Path, required=True)
    parser.add_argument('--baseline', type=Path, required=True)
    parser.add_argument('--current', type=Path, default=Path('build'))
    parser.add_argument('--out', type=Path, default=Path('build/compare.json'))
    parser.add_argument('--sha256', help='Abort before scoring if the sealed TSV checksum differs')
    args = parser.parse_args()
    data = args.cases.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    require(not args.sha256 or digest == args.sha256.lower(), 'Case file checksum mismatch')
    rows = parse_cases(data)
    inputs = [row['raw'] for row in rows]
    payload = json.dumps(inputs).encode('utf-8')
    hashes = {}
    artifacts = {'desktop': 'DuoType.dll', 'browser': 'browser.js'}
    print('Cases', len(rows), 'unique inputs', len(set(inputs)), 'SHA256', digest)
    for version, folder in [('baseline', args.baseline), ('current', args.current)]:
        hashes[version] = {}
        for app, name in artifacts.items():
            path = (folder / name).resolve(strict=True)
            require(args.out.resolve() not in (path, args.cases.resolve()), 'Output would overwrite input')
            hashes[version][app] = hashlib.sha256(path.read_bytes()).hexdigest()
            # Keep DLLs with identical names, JIT warmup, and temporary input
            # state isolated. Each worker receives only the unlabeled input list.
            cmd = ([sys.executable, __file__, '--native-worker', str(path)] if app == 'desktop'
                   else ['node', 'src/browser-compare.cjs', str(path)])
            result = subprocess.run(cmd, input=payload, stdout=subprocess.PIPE, check=True)
            observations = json.loads(result.stdout)
            require(len(observations) == len(rows), 'Incorrect worker result count')
            for row, observation in zip(rows, observations):
                row.setdefault(version, {})[app] = grade(row, observation)

    groups = {'all': rows, 'conversion': [r for r in rows if r['expected'] != '-']}
    for row in rows:
        groups.setdefault(row['category'], []).append(row)
    summary = {}
    for name, batch in groups.items():
        if not batch:
            continue
        summary[name] = {}
        for app in artifacts:
            result = compare_group(batch, app)
            summary[name][app] = result
            a, b = result['baseline'], result['current']
            print(f"{name} {app} n={len(batch)} ok={a['ok']}->{b['ok']} ok9={a['ok9']}->{b['ok9']} "
                  f"gained={result['gained']} lost={result['lost']} "
                  f"p50_us={a['p50_us']}->{b['p50_us']} p95_us={a['p95_us']}->{b['p95_us']}")

    meta = dict(cases_sha256=digest, artifacts_sha256=hashes, cases=len(rows), unique_inputs=len(set(inputs)),
                timing='One full warmup then median of three full passes. Lookup only, microseconds. '
                       'Group p95 uses nearest rank. No rendering, commit, or undo time.',
                checks='Stable unique candidates, list bounds, commit and undo first and last if present.',
                scoring='Full string match. A dash requires zero candidates for both ok and ok9. '
                        'The conversion group excludes these controls. Absent ranks are zero.')
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(dict(meta=meta, summary=summary, rows=rows), ensure_ascii=False, indent=2),
                        encoding='utf-8')
    print('Saved', args.out)


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--native-worker':
        observations = native_worker(sys.argv[2], json.load(sys.stdin.buffer))
        sys.stdout.buffer.write(json.dumps(observations).encode('utf-8'))
    else:
        main()
