#!/usr/bin/env python3
"""Build permanent, project-relative links for a static GitHub Pages site."""
import argparse
import filecmp
import html
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
from tempfile import NamedTemporaryFile
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / 'links.json'
PREPRINTS = {'audio-encoder-pdf': 'samp', 'stemmatching-pdf': 'stemmatching'}
STYLE = """html{color-scheme:light dark}body{max-width:38rem;margin:14vh auto;padding:0 1.5rem;font:1.1rem/1.6 system-ui,sans-serif}h1{font-size:1.7rem;line-height:1.2}a{color:inherit;text-underline-offset:.2em}"""


def relative_destination(value):
    """Validate a configured target and express local targets from a link page."""
    if not isinstance(value, str) or not value or value != value.strip():
        raise ValueError('Specify an HTTP(S) URL or a path relative to the website root.')
    if any(ord(char) < 32 or ord(char) == 127 for char in value) or '\\' in value:
        raise ValueError('Invalid target.')
    parsed = urlsplit(value)
    if parsed.scheme:
        if (parsed.scheme not in ('https', 'http') or not parsed.hostname or
                parsed.username or parsed.password or any(char.isspace() for char in value)):
            raise ValueError('Enter an HTTP(S) URL without credentials or whitespace.')
        return value
    raw_path = unquote(parsed.path)
    parts = PurePosixPath(raw_path).parts
    if (parsed.netloc or not parts or raw_path.startswith('/') or
            '..' in parts or '\\' in raw_path or parts[0] == 'cv-links' or
            parsed.query or parsed.fragment or '%' in raw_path):
        raise ValueError('Local targets must be site-root-relative file or project paths.')
    return '../../' + quote(raw_path, safe='/-._~')


def render(item):
    label = html.escape(item['label'])
    head = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta name="referrer" content="no-referrer">'
            '<meta name="robots" content="noindex,follow"><title>' + label + '</title>')
    if item['target'] is None:
        head += '<style>' + STYLE + '</style></head>'
        body = '<p>A public link has not been added for this resource.</p>'
    else:
        url = html.escape(relative_destination(item['target']), quote=True)
        head += '<meta http-equiv="refresh" content="0; url=' + url + '"><style>' + STYLE + '</style></head>'
        body = '<p><a href="' + url + '">Open ' + label + '</a></p>'
    return head + '<body><main><h1>' + label + '</h1>' + body + '</main></body></html>\n'


def atomic_write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile('w', encoding='utf-8', dir=path.parent, delete=False) as handle:
        tmp = Path(handle.name)
        try:
            handle.write(text)
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
    try:
        tmp.chmod(0o644)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def build(items):
    # Validate every entry before changing any generated page.
    pages = {}
    for slug, item in items.items():
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', slug):
            raise ValueError('Invalid resource name: ' + slug)
        pages[slug] = render(item)
    for name in PREPRINTS.values():
        paper = ROOT / 'papers' / (name + '.pdf')
        project_copy = ROOT / name / 'paper.pdf'
        if not project_copy.exists() or not filecmp.cmp(paper, project_copy, shallow=False):
            copy_file(paper, project_copy)
    for slug, page in pages.items():
        path = ROOT / 'cv-links' / slug / 'index.html'
        if not path.exists() or path.read_text(encoding='utf-8') != page:
            atomic_write(path, page)


def copy_file(source, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if source != dest.resolve():
        with NamedTemporaryFile('wb', dir=dest.parent, delete=False) as out:
            tmp = Path(out.name)
            try:
                with source.open('rb') as inp:
                    shutil.copyfileobj(inp, out)
            except BaseException:
                tmp.unlink(missing_ok=True)
                raise
        try:
            tmp.chmod(0o644)
            os.replace(tmp, dest)
        finally:
            tmp.unlink(missing_ok=True)


def import_file(slug, value):
    source = Path(value).expanduser().resolve(strict=True)
    if not source.is_file() or not source.stat().st_size:
        raise ValueError('Select a nonempty file.')
    if slug == 'latest-cv' and source.suffix.lower() != '.pdf':
        raise ValueError('The CV must be a PDF.')
    name = source.name
    if name in ('.', '..') or not name or any(ord(ch) < 32 for ch in name) or any(ch in name for ch in '\\%?#'):
        raise ValueError('Use a plain filename without reserved URL characters.')
    if slug in PREPRINTS and source.suffix.lower() == '.pdf':
        dest = ROOT / 'papers' / (PREPRINTS[slug] + '.pdf')
    elif slug == 'latest-cv':
        dest = ROOT / 'files' / 'Yu_Liang_CV.pdf'
    else:
        dest = ROOT / 'files' / slug / name
    copy_file(source, dest)
    return dest.relative_to(ROOT).as_posix()


def main():
    items = json.loads(CONFIG.read_text(encoding='utf-8'))
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='cmd', required=True)
    sub.add_parser('build', help='regenerate all static redirect pages from links.json')
    sub.add_parser('list', help='list all fixed link names and their current targets')
    setting = sub.add_parser('set', help='change one target and regenerate the link pages')
    setting.add_argument('slug', choices=list(items))
    options = setting.add_mutually_exclusive_group(required=True)
    options.add_argument('--url', help='HTTP(S) destination')
    options.add_argument('--path', help='existing file or directory within the published website')
    options.add_argument('--file', help='copy a local file into the site')
    args = parser.parse_args()
    if args.cmd == 'list':
        for slug, item in items.items():
            print(f"{slug:24} {item['target'] or '(pending)'}")
        return
    if args.cmd == 'set':
        if args.url:
            if urlsplit(args.url).scheme not in ('http','https'):
                raise ValueError('--url requires a full HTTP(S) URL.')
            target = args.url
        elif args.path:
            target = args.path
            if urlsplit(target).scheme:
                raise ValueError('--path requires a path within the site.')
            relative_destination(target)
            candidate = ROOT / unquote(target)
            if not candidate.exists():
                raise ValueError('Local target does not exist.')
            if candidate.is_dir():
                if not (candidate / 'index.html').is_file():
                    raise ValueError('A directory target needs an index.html file.')
                target = target.rstrip('/') + '/'
        elif args.file:
            target = import_file(args.slug, args.file)
        else:
            raise ValueError('Specify a nonempty target.')
        relative_destination(target)
        items[args.slug]['target'] = target
        build(items)
        atomic_write(CONFIG, json.dumps(items, ensure_ascii=False, indent=2) + '\n')
        print(f"cv-links/{args.slug}/  ->  {target}")
    else:
        build(items)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError) as exc:
        raise SystemExit(str(exc)) from exc
