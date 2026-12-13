# Maintainers

mcpp-ide is maintained mainly by [@Sunrisepeak](https://github.com/Sunrisepeak); its upkeep and
growth need more contributors and maintainers.

## The path

Start from the simple and from what interests you, and learn a component as you go:

**use it → introduce and teach it → report issues → fix bugs → improve it → maintain a plugin**

## What a maintainer does

Two core responsibilities, and both count:

| Core | The work |
|---|---|
| Technical development | issue triage, fixes and tests of the plugin on every system and editor version it claims, review of its pull requests |
| Ecosystem building and technical outreach | technical articles, videos, tutorials, and real projects built with the plugin |

A maintainer holds the rules of [AGENTS.md](../AGENTS.md): a decision both editors would make is the
backend's, so a plugin changes only for how an answer is shown or for its editor's API.

## What a maintainer knows

The plugin's editor and its extension API, and the plugin's README
(`mide-plugins/<editor>/README.md`). The [architecture](architecture.md) states what the plugin may
decide, which is nothing.

## Applying

Submissions go through the
[issue template](https://github.com/mcpp-community/mcpp-ide/issues/new?template=maintainer-application.yml),
one plugin per application. An application states contributions to the plugin in both categories,
and a maintenance plan that covers both. A recommendation from an existing maintainer supports it.
The author of a plugin accepted into this repository becomes its maintainer; fixes and improvements
are welcome before any application.

A maintainer's acceptance adds a row to the Maintainers table of the
[README](../README.md#maintainers) and a CODEOWNERS row for the plugin's directory, with write access
to the repository ([branch protection](branch-protection.md#who-reviews)). The maintainer then reviews
changes to the plugin together with the package owner.
