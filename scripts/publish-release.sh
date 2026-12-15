#!/usr/bin/env bash
# Only called after the release marker is committed on main. Do not run from PR builds.
set -euo pipefail
: "${GITHUB_REPOSITORY:?}" "${GITHUB_SHA:?}" "${RUNNER_TEMP:?}" "${GH_TOKEN:?}"
[[ "$GITHUB_REPOSITORY" == 'K0g1/Excalidraw-Revamped' ]] || { printf 'Refusing other repositories.\n' >&2; exit 1; }
[[ "${GITHUB_REF:-}" == 'refs/heads/main' ]] || { printf 'main only.\n' >&2; exit 1; }
python3 scripts/release-gate.py --check-only
expected_visibility=$(python3 -c 'import json; print(json.load(open(".github/release-request.json")).get("repository_visibility", "PRIVATE"))')
[[ "$(gh repo view "$GITHUB_REPOSITORY" --json visibility --jq .visibility)" == "$expected_visibility" ]] || { printf 'Repository visibility differs from the explicit release request; nothing published.\n' >&2; exit 1; }
version=$(python3 -c 'import json; print(json.load(open("extension/manifest.json"))["version"])')
tag="v${version}"
zip="excalidraw-revamped-${tag}.zip"
# Never delete, overwrite assets on, or retarget a pre-existing tag / release.
if gh release view "$tag" --repo "$GITHUB_REPOSITORY" >/dev/null 2>&1; then
  printf 'Release %s already exists; inspect it before retrying.\n' "$tag" >&2; exit 1
fi
# Auth errors do not qualify as an absent tag. Preserve any pre-existing tag.
existing_refs=$(gh api "repos/$GITHUB_REPOSITORY/git/matching-refs/tags/$tag" --jq '.[].ref')
if grep -Fxq "refs/tags/$tag" <<< "$existing_refs"; then
  printf 'Tag %s already exists; release not created.\n' "$tag" >&2; exit 1
fi
# Keep the installer checksum sidecar compatible. Only attach training
# records when the marker approves their exact independent digest.
assets=("dist/$zip" dist/SHA256SUMS.txt)
patterns=(--pattern "$zip" --pattern SHA256SUMS.txt)
training_sha=$(python3 -c 'import json; print(json.load(open(".github/release-request.json")).get("training_sha256",""))')
if [[ -n "$training_sha" ]]; then
  training="organize-training-v$version.zip"
  checksum="$(mktemp -d "$RUNNER_TEMP/rev-data.XXXXXX")/TRAINING-SHA256SUMS.txt"
  printf '%s  %s\n' "$training_sha" "$training" >"$checksum"
  assets+=("dist/$training" "$checksum")
  patterns+=(--pattern "$training" --pattern TRAINING-SHA256SUMS.txt)
fi
verify_download() {
  local target=$1
  gh release download "$tag" --repo "$GITHUB_REPOSITORY" --dir "$target" "${patterns[@]}"
  for file in "${assets[@]}"; do cmp "$file" "$target/${file##*/}"; done
  (cd "$target" && sha256sum -c SHA256SUMS.txt)
  if [[ -n "$training_sha" ]]; then
    (cd "$target" && sha256sum -c TRAINING-SHA256SUMS.txt)
  fi
}
gh release create "$tag" "${assets[@]}" --repo "$GITHUB_REPOSITORY" --draft --prerelease --latest=false --target "$GITHUB_SHA" --title "Excalidraw Revamped $tag beta" --notes-file "docs/releases/$version.md"
verify=$(mktemp -d "$RUNNER_TEMP/rev-release.XXXXXX")
verify_download "$verify"
[[ $(gh release view "$tag" --repo "$GITHUB_REPOSITORY" --json isDraft,targetCommitish --jq '[.isDraft,.targetCommitish] | @tsv') == "true"$'\t'"$GITHUB_SHA" ]]
gh release edit "$tag" --repo "$GITHUB_REPOSITORY" --draft=false --prerelease --latest=false
[[ $(gh release view "$tag" --repo "$GITHUB_REPOSITORY" --json isDraft,isPrerelease,tagName --jq '[.isDraft,.isPrerelease,.tagName] | @tsv') == "false"$'\t'"true"$'\t'"$tag" ]]
actual=$(gh api "repos/$GITHUB_REPOSITORY/git/ref/tags/$tag" --jq '.object.sha')
[[ "$actual" == "$GITHUB_SHA" ]] || { printf 'Published tag mismatch; inspect release.\n' >&2; exit 1; }
published=$(mktemp -d "$RUNNER_TEMP/rev-published.XXXXXX")
verify_download "$published"
printf 'Published install asset matches audited SHA-256: %s\n' "$(sha256sum "$published/$zip" | cut -d' ' -f1)"
gh release view "$tag" --repo "$GITHUB_REPOSITORY" --json url,tagName,assets --jq '{url,tagName,assets:[.assets[]|{name,size,digest}]}'
