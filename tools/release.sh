#!/bin/sh
# Релиз с этого компьютера, без машин GitHub. Запускает задача VS Code «git commit and push»:
#   sh tools/release.sh build    — до коммита, после git add: тесты и все сборки. Упало — коммита не будет.
#   sh tools/release.sh publish  — после пуша: релиз v<версия> на GitHub из собранных файлов.
# Номер релиза — version в extension/manifest.json. Релиз с таким номером уже есть — оба шага ничего не делают,
# поэтому правки документации и сервера коммитятся без сборки.
set -e
cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./extension/manifest.json').version")
TAG="v$VERSION"
OUT=dist/release
STAMP=dist/release.tree # из какого дерева файлов собрано: публикуем только то, что закоммичено

fail() { echo "✗ $1" >&2; exit 1; }

gh auth status >/dev/null 2>&1 || fail "gh не вошёл в GitHub или нет сети: gh auth status"

if gh release view "$TAG" >/dev/null 2>&1; then
  echo "Релиз $TAG уже есть, пропускаю. Нужен новый — поднимите version в extension/manifest.json."
  exit 0
fi

case "$1" in
  build)
    git diff --quiet || fail "есть изменения вне индекса, сначала git add"
    rm -rf "$OUT" "$STAMP"
    mkdir -p dist
    tree=$(git write-tree)
    (cd native && npm ci --no-audit --no-fund && npm run bundle && npm test) >dist/release-check.log 2>&1 \
      || { tail -n 30 dist/release-check.log; fail "зависимости или тесты: dist/release-check.log"; }
    sh tools/build-all.sh
    # Имена без версии: ссылки вида releases/latest/download/<файл> и обновление приложения ищут именно их.
    mkdir -p "$OUT"
    cp "dist/builds/babushkin-jam-extension-$VERSION.zip" "$OUT/babushkin-jam-extension.zip"
    cp "dist/builds/babushkin-jam-$VERSION-mac-apple-silicon.dmg" "$OUT/babushkin-jam-mac-apple-silicon.dmg"
    cp "dist/builds/babushkin-jam-$VERSION-mac-intel.dmg" "$OUT/babushkin-jam-mac-intel.dmg"
    cp "dist/builds/babushkin-jam-$VERSION-windows.exe" "$OUT/babushkin-jam-windows.exe"
    git diff --quiet || fail "файлы изменились во время сборки, запустите ещё раз"
    echo "$tree" >"$STAMP"
    echo "✓ $TAG собран"
    ;;
  publish)
    [ -f "$STAMP" ] || fail "нет готовой сборки: sh tools/release.sh build"
    [ "$(cat "$STAMP")" = "$(git rev-parse 'HEAD^{tree}')" ] || fail "собрано не из этого коммита: sh tools/release.sh build"
    sha=$(git rev-parse HEAD)
    gh api "repos/{owner}/{repo}/commits/$sha" --silent 2>/dev/null || fail "коммита нет на GitHub, сначала git push"
    sh tools/release-notes.sh "$VERSION" "$sha" >dist/release-notes.md
    gh release create "$TAG" "$OUT"/* --target "$sha" --title "babushkin-jam $TAG" --notes-file dist/release-notes.md --latest
    ;;
  *)
    fail "sh tools/release.sh build | publish"
    ;;
esac
