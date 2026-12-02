# Research project pages

The three standalone English project sites are in `samp/`, `stemmatching/`, and `motionx/`. Publish this directory at the root of a static website or anywhere beneath it. Each project keeps its own paper at `paper.pdf`. The latest-CV entrance is reserved until its owner publishes a file or assigns a URL.

The CV uses permanent paths of the form `cv-links/<name>/`. Each path serves a static redirect and a normal clickable fallback link; unassigned resources show a pending page. The target comes from the checked-in configuration. Query parameters supplied by visitors cannot change it.

## Update a button

Run the following commands from this directory with Python 3.8 or newer:

```sh
python3 update_links.py list
python3 update_links.py set basiskv-project --url https://alexz949.github.io/BasisKV/
python3 update_links.py set motionx-pdf --file /path/to/MotionX.pdf
python3 update_links.py set latest-cv --file /path/to/Yu_Liang_CV.pdf
```

To direct a button to another resource already in this site, use `--path` with a path relative to this directory. You can also edit `links.json` and run `python3 update_links.py build`. Commit and publish the changed files, including generated `cv-links/` pages and any new files under `files/`. The addresses printed in distributed CVs stay the same.
