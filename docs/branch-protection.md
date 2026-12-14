# Branch protection and review

How a change reaches `main`, who reviews it, and what the repository enforces. The enforcement is
three GitHub rulesets whose definitions are files in [`.github/rulesets/`](../.github/rulesets), reviewed
like any other file.

| Ruleset | Covers | Definition |
|---|---|---|
| `main-branch-protect` | `main` | [main.json](../.github/rulesets/main.json) |
| `release-tags-protect` | the tags `v*`, `vscode-v*`, `clion-v*`, `nvim-v*`, `zed-v*` | [tags.json](../.github/rulesets/tags.json) |
| `release-branches-protect` | the branches `release/*` | [release-branches.json](../.github/rulesets/release-branches.json) |

## The path of a change

A change is a pull request against `main`. It merges when all of these hold:

- The check `ci` passes. It is the one required check: the jobs a change does not reach are
  skipped, so only `ci`, which fails when any job that ran failed, can be required
  ([ci.yml](../.github/workflows/ci.yml)).
- A code owner of the changed paths has approved it. An author does not approve their own pull request.
- Every review conversation is resolved.
- It goes through the merge queue, which squash-merges it: one commit per pull request, titled by the
  pull request's title.

The check `ci` of a pull request is the partial one: it runs the components the change reaches. The merge
queue closes that gap. It builds the pull request merged onto the head of `main` and runs `ci` on it
(`merge_group` in [ci.yml](../.github/workflows/ci.yml)), where every component runs, as on a push; the
pull request merges only when that run passes. A pull request that breaks a component it did not reach,
or that conflicts in effect with one merged after it was opened, leaves the queue and `main` stays green.
Only the bypass below merges around the queue.

A push after an approval dismisses the approval. `main` takes no direct push, no force push and no
deletion; its history is linear, and the commit GitHub makes for a squash merge is signed.

## Who reviews

[`.github/CODEOWNERS`](../.github/CODEOWNERS) routes review. The default row and the rows of
`/.github/` and `/CHANGELOG.md` name the package owner. A plugin's row names the package owner and the
plugin's maintainer for the plugin's directory:

```
/mide-plugins/clion/            @Sunrisepeak @helantianshen
```

The last matching row wins, so a plugin row follows the rows above it and repeats the package owner.
One approval from any owner a row names satisfies that row, so a pull request that touches only a
plugin's directory is approved by its maintainer, and one that also touches `CHANGELOG.md` needs the
package owner for that file. A CODEOWNERS entry counts only for an owner with write access to the
repository; GitHub reports any other as an unknown owner.

## What write access allows

A maintainer has the Write role: branches and pull requests inside the repository, and review. The
Maintain and Admin roles are the package owner's. A tag starts a release, which holds the registry
tokens, so the tags and the `release/*` branches are the package owner's alone:

- the five tag patterns can be created, moved and deleted only by the package owner; a maintainer asks
  for a tag from the web instead (below);
- `release/*` can be created, pushed to and deleted only by the package owner, who prepares a
  release there and merges it to `main` by a pull request.

A plugin's maintainer who should cut that plugin's patch release does it from the web, with no change
of these rules:

1. A pull request bumps the plugin's version statements and the CHANGELOG, and merges through the queue.
2. Actions, **Release from the web**, Run workflow on `main`, names the component: `series` (every
   component, `vX.Y.0`), `vscode`, `clion` or `nvim`. The workflow reads the tag from the version
   statements, refuses a tag that exists, a commit of `main` whose `ci` has not passed, and a patch after
   a change of the backend ([release-plan.sh](../.github/scripts/release-plan.sh)).
3. The job that creates the tag waits for the package owner's approval of the `release` environment.
   It creates the tag with `RELEASE_TAG_TOKEN`; the tag starts [release.yml](../.github/workflows/release.yml),
   which runs CI on the commit and publishes as for any tag.

A registry that refused a release that exists is published again with **Publish Open VSX** or
**Publish JetBrains** (Run workflow on `main`, naming the release's tag): the same jobs `release.yml`
calls, over the published file and its `SHA256SUMS`.

## The registry tokens

`OPENVSX_TOKEN`, `JETBRAINS_TOKEN` and `RELEASE_TAG_TOKEN` are secrets of the `release` environment, not
of the repository, so no workflow reads them without naming that environment. `RELEASE_TAG_TOKEN` is a
fine-grained token of the package owner for this repository alone, with Contents read and write: the
owner's identity is what the tag ruleset lets create these tags, and a token the workflow's own identity
holds would not pass it. The environment holds:

- one required reviewer, the package owner: the jobs that name it (`tag` of
  [release-from-web.yml](../.github/workflows/release-from-web.yml), and `publish` of
  [publish-openvsx.yml](../.github/workflows/publish-openvsx.yml) and
  [publish-jetbrains.yml](../.github/workflows/publish-jetbrains.yml)) wait in the run until the owner
  approves it;
- deployment refs the owner chose: the tags `v*`, `vscode-v*`, `clion-v*`, `nvim-v*` and `zed-v*`, and
  `main`, for a manual publish. A workflow on any other branch of the repository cannot name it.

A change to any of these workflows is in `.github/`, which is the package owner's, so a maintainer's pull
request cannot reach the tokens through a workflow change. The environment is settings of the
repository, not a file; to rebuild it:

```sh
repo=mcpp-community/mcpp-ide
echo '{"prevent_self_review":false,"reviewers":[{"type":"User","id":38786181}],
  "deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' |
  gh api repos/$repo/environments/release --method PUT --input -
for t in v vscode-v clion-v nvim-v zed-v; do
  echo "{\"name\":\"$t*\",\"type\":\"tag\"}" |
    gh api repos/$repo/environments/release/deployment-branch-policies --method POST --input -
done
echo '{"name":"main","type":"branch"}' |
  gh api repos/$repo/environments/release/deployment-branch-policies --method POST --input -
gh secret set OPENVSX_TOKEN --env release
gh secret set JETBRAINS_TOKEN --env release
gh secret set RELEASE_TAG_TOKEN --env release
```

## Bypass

[@Sunrisepeak](https://github.com/Sunrisepeak) may merge a pull request without the approval and the
check above; the package owner's own pull requests have no other approver. The bypass applies to pull
requests only: a direct push to `main` stays refused for everyone.

## Changing the rulesets

A change to the rules is a change to a file of `.github/rulesets/`, in a pull request the package
owner approves (`/.github/` is the package owner's). GitHub does not read the files; an administrator
applies them after the merge.

```sh
repo=mcpp-community/mcpp-ide

# create
gh api repos/$repo/rulesets --method POST --input .github/rulesets/main.json

# update: the id is the one `rulesets` lists for the name
id=$(gh api repos/$repo/rulesets --jq '.[] | select(.name == "main-branch-protect") | .id')
gh api repos/$repo/rulesets/$id --method PUT --input .github/rulesets/main.json
```

The required check is the job name `ci` in [ci.yml](../.github/workflows/ci.yml); renaming that job
changes the list, and `main.json` changes in the same pull request.
