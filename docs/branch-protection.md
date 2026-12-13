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
- It is squash-merged: one commit per pull request, titled by the pull request's title.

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

- the five tag patterns can be created, moved and deleted only by the package owner;
- `release/*` can be created, pushed to and deleted only by the package owner, who prepares a
  release there and merges it to `main` by a pull request.

A plugin's maintainer who should cut that plugin's patch release is added to the bypass list of
`release-tags-protect` for its own pattern, in a pull request that changes the file.

## The registry tokens

`OPENVSX_TOKEN` and `JETBRAINS_TOKEN` are secrets of the `release` environment, not of the repository,
so no workflow reads them without naming that environment. The environment holds:

- one required reviewer, the package owner: the publishing jobs (`openvsx`, and `publish` of
  [publish-jetbrains.yml](../.github/workflows/publish-jetbrains.yml)) wait in the run until the owner
  approves it;
- deployment refs the owner chose: the tags `v*`, `vscode-v*`, `clion-v*`, `nvim-v*` and `zed-v*`, and
  `main`, for a manual publish. A workflow on any other branch of the repository cannot name it.

A change to either workflow is in `.github/`, which is the package owner's, so a maintainer's pull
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
