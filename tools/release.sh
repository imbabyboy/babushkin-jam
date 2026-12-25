#!/bin/sh
# Локальная сборка релиза, нужен macOS: тесты, все сборки и публикация v<версия> на GitHub.
# Запускать после мержа, из обновлённого main:
#   git switch main && git pull --ff-only && sh tools/release.sh
# Номер релиза — version в extension/manifest.json. Релиз с таким номером уже есть — ничего не делает,
# поэтому после мержа документации или сервера запуск безвреден.
# Упала публикация — запустить ещё раз: готовая сборка этого же коммита не пересобирается.
set -e
cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./extension/manifest.json').version")
TAG="v$VERSION"
OUT=dist/release
STAMP=dist/release.commit # из какого коммита собрано

fail() { echo "✗ $1" >&2; exit 1; }
is_clean() { [ -z "$(git status --porcelain)" ]; }

[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || fail "релиз собирается только из main: git switch main"
is_clean || fail "есть незакоммиченные изменения: git status"
git fetch --quiet origin main || fail "не удалось обновить main с GitHub"
sha=$(git rev-parse HEAD)
[ "$sha" = "$(git rev-parse origin/main)" ] || fail "main не совпадает с GitHub: git pull --ff-only"

gh auth status >/dev/null 2>&1 || fail "gh не вошёл в GitHub или нет сети: gh auth status"

if gh release view "$TAG" >/dev/null 2>&1; then
  echo "Релиз $TAG уже есть, пропускаю. Нужен новый — поднимите version в extension/manifest.json."
  exit 0
fi

if [ -f "$STAMP" ] && [ "$(cat "$STAMP")" = "$sha" ]; then
  echo "$TAG уже собран из этого коммита, только публикую"
else
  rm -rf "$OUT" "$STAMP"
  mkdir -p dist
  (cd native && npm ci --no-audit --no-fund && npm run bundle && npm test) >dist/release-check.log 2>&1 \
    || { tail -n 30 dist/release-check.log; fail "зависимости или тесты: dist/release-check.log"; }
  sh tools/build-all.sh
  # Имена без версии: ссылки вида releases/latest/download/<файл> и обновление приложения ищут именно их.
  mkdir -p "$OUT"
  cp "dist/builds/babushkin-jam-extension-$VERSION.zip" "$OUT/babushkin-jam-extension.zip"
  cp "dist/builds/babushkin-jam-$VERSION-mac-apple-silicon.dmg" "$OUT/babushkin-jam-mac-apple-silicon.dmg"
  cp "dist/builds/babushkin-jam-$VERSION-mac-intel.dmg" "$OUT/babushkin-jam-mac-intel.dmg"
  cp "dist/builds/babushkin-jam-$VERSION-windows.exe" "$OUT/babushkin-jam-windows.exe"
  { is_clean && [ "$(git rev-parse HEAD)" = "$sha" ]; } || fail "файлы изменились во время сборки, запустите ещё раз"
  echo "$sha" >"$STAMP"
fi

sh tools/release-notes.sh "$VERSION" "$sha" >dist/release-notes.md
gh release create "$TAG" "$OUT"/* --target "$sha" --title "babushkin-jam $TAG" --notes-file dist/release-notes.md --latest
echo "✓ $TAG опубликован"
