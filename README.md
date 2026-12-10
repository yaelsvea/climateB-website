# climateB website

This is the source of the website of climateB, a research project at the University of St.Gallen on how non-state pressures shape banks' climate-relevant decisions. The site is built with [Hugo](https://gohugo.io) and the [Clean White](https://github.com/zhaohuabing/hugo-theme-cleanwhite) theme (Apache-2.0) and is published with GitHub Pages.

## Working on the site

We edit the site in RStudio with the blogdown package. Open `climateB website.Rproj`, run `blogdown::serve_site()` and the preview shows up in the Viewer pane (or at http://localhost:4321 in a browser). It updates when you save a file.

Changes are made on the branch `website-update`. When they look right in the preview, commit and push them, then open a pull request on GitHub and merge it into `main`. Every merge into `main` rebuilds the live site; this takes a minute or two and can be followed under Actions.

If the preview stops updating, stop the server with `blogdown::stop_server()`, start it again, and reload the page with Cmd + Shift + R.

## Where to change what

- **Page texts** are in `content/`: `_index.md` is the home page, the other pages each have their own folder (`research/`, `data-insights/`, `publications/`, `team/`, `partners/`).
- **News and events**: each post is one file in `content/news-events/`. Copy an existing post, change the title, date and text. Photos for a post go into their own folder under `assets/img/news/` and are shown with `{{< photoslider dir="img/news/folder-name" >}}`; Hugo resizes them, so the originals can be used.
- **Team and partners**: each person is one card in `content/team/index.md` or `content/partners/index.md`. Photos go into `static/img/team/` or `static/img/partners/`, ideally in portrait format (4:5).
- **Charts**: the figures on Data & Insights read the CSV files in `static/climateb-data/`. Replacing a file with an updated version updates the chart; the column names have to stay the same.
- **Menu, header photo and other settings**: `config.toml`. Own styles are in `static/css/climateb.css` (raise the `?v=` number in `config.toml` after changing it, so browsers load the new version).

## Data

The repository is public. Only aggregated data, as in `static/climateb-data/`, goes in here. The climateB dataset itself and the scripts that aggregate it stay outside this repository.

## Changes to the theme

The theme is copied into `themes/` and is not updated automatically. Our changes are kept outside it, in `layouts/` (top menu, news list, home page photo and a few shortcodes) and in `static/css/climateb.css`, so the theme folder itself stays as it was.
