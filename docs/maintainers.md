# Maintainers

mcpp-ide is maintained mainly by [@Sunrisepeak](https://github.com/Sunrisepeak); its upkeep and
growth need more contributors and maintainers. A maintainer takes one editor plugin
(`mide-plugins/<editor>`) and looks after it with the package owner. The current maintainers are in
the table of the [README](../README.md#contributing).

## The path

Start from the simple and from what interests you, and learn the plugin as you go:

**use it → introduce and teach it → report issues → fix bugs → improve it → maintain it**

| Step | What it looks like | Where it shows |
|---|---|---|
| Use and teach | the plugin in a real project; a post, a video or a talk that helps another person start | the forum, your own channels |
| Report | an issue from a [template](https://github.com/mcpp-community/mcpp-ide/issues/new/choose), triaged first: whose problem, backend or plugin, fix or workaround ([AGENTS.md](../AGENTS.md) §3) | issues |
| Fix and improve | pull requests that follow the [contributing skill](../.agents/skills/mcpp-ide-contributing/SKILL.md), each with the test that proves it | pull requests |
| Maintain | an [application](#applying), then a CODEOWNERS row, write access and a row in the README table | the plugin's directory |

Fixes and improvements are welcome before any application.

## What a maintainer does

Two core responsibilities, and both count:

| Core | The work |
|---|---|
| Technical development | issue triage for the plugin; fixes and improvements; its tests on every system and editor version it claims; review of the pull requests that touch its directory; following its editor's API changes |
| Ecosystem building and technical outreach | technical articles, videos and tutorials for the plugin; real projects built with it; answers on the forum |

Development plus outreach is the core of the role. A maintainer keeps the rules of
[AGENTS.md](../AGENTS.md): a decision that two editors would both make is the backend's, so a plugin
changes only for how an answer is shown or for its editor's API, and a missing capability is reported
with the party responsible and the remedy.

## What a maintainer knows

The plugin's editor and its extension API, the plugin's own README
(`mide-plugins/<editor>/README.md`), and the [architecture](architecture.md): what the plugin shows and
what it never decides.

## What a maintainer has

- A CODEOWNERS row for the plugin's directory, naming the maintainer with the package owner. One
  approval of either satisfies it, so a pull request that touches only that directory is approved by
  its maintainer.
- Write access to the repository, to branch and open pull requests inside it.
- A row in the README table while active (see [Status](#status)).

The package owner keeps the backend and the other plugins' directories, `.github/` (workflows and
rulesets), `CHANGELOG.md`, the release tags and the `release/*` branches, so a release is cut by the
package owner. Who may cut a plugin's patch release is decided per maintainer, in the tag ruleset
([branch protection](branch-protection.md#what-write-access-allows)).

## Applying

Submissions go through the
[issue template](https://github.com/mcpp-community/mcpp-ide/issues/new?template=maintainer-application.yml),
one plugin per application. An application states contributions to the plugin in both categories,
technical development and ecosystem building, and a maintenance plan that covers both. A
recommendation from an existing maintainer supports it. The author of a plugin accepted into this
repository becomes its maintainer.

An acceptance is one pull request that adds the README row, the row of the table below and the CODEOWNERS row
([branch protection](branch-protection.md#who-reviews)); the package owner then grants write access.

## Status

A maintainer is **active** when, in the last six months, a pull request of theirs to the plugin was
merged, or they reviewed one, or they triaged one of its issues. Otherwise the maintainer is
**inactive**. There is no step to take to become inactive, and none to return: the first activity
makes the status active again.

- The README table lists the active maintainers, and the package owner's row.
- The table below lists every maintainer with the status, so an inactive one stays on record.
- The status is read once for each series, when its release is prepared, and the table is updated in
  the pull request that changes it.
- An inactive maintainer's CODEOWNERS row stays. One approval of either owner satisfies it, so a pull
  request to the plugin is never waiting for an inactive maintainer.

| Maintainer | Plugin | Status |
|---|---|---|
| [@Sunrisepeak](https://github.com/Sunrisepeak) | the backend and every plugin | active |
| [@helantianshen](https://github.com/helantianshen) | [`mcpp-clion`](../mide-plugins/clion/README.md) | active |
