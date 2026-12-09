# Research project pages

The paper sites are in `samp/`, `stemmatching/`, and `motionx/`, each with a `paper.pdf`. The interactive 3D talking-head prototype is in `interactive/`. Training and baseline code is in `code/`. The current CV is served at `files/Yu_Liang_CV.pdf` through the stable `cv-links/latest-cv/` link.

The CV uses permanent paths of the form `cv-links/<name>/`. Each path serves a static redirect and a normal clickable fallback link; unassigned resources show a pending page. The target comes from the checked-in configuration. Query parameters supplied by visitors cannot change it.

The homepage links to the preprint index at `papers/`. Its titles open `papers/samp.pdf` and `papers/stemmatching.pdf` directly. To replace either manuscript, use `update_links.py set audio-encoder-pdf --file <PDF>` or `update_links.py set stemmatching-pdf --file <PDF>`. The updater keeps the project's original `paper.pdf` in sync. Commit both PDF paths when updating a manuscript.

## Update a button

Run the following commands from this directory with Python 3.8 or newer:

```sh
python3 update_links.py list
python3 update_links.py set basiskv-project --url https://alexz949.github.io/BasisKV/
python3 update_links.py set motionx-pdf --file /path/to/MotionX.pdf
python3 update_links.py set latest-cv --file /path/to/Yu_Liang_CV.pdf
```

To direct a button to another resource already in this site, use `--path` with a path relative to this directory. You can also edit `links.json` and run `python3 update_links.py build`. Commit and publish the changed files, including generated `cv-links/` pages and any new files under `files/`. The addresses printed in distributed CVs stay the same.
