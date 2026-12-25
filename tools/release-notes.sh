#!/bin/sh
# Описание релиза: раздел версии из CHANGELOG.md, а если его ещё нет — Unreleased.
# Запуск из корня репозитория: sh tools/release-notes.sh <версия> <коммит>
set -e

section() { awk -v h="## [$1]" 'index($0, h) == 1 {f=1; next} /^(## )?\[/ {f=0} f' CHANGELOG.md; }
body=$(section "$1")
[ -n "$body" ] || body=$(section Unreleased)

printf 'Коммит %s.\n\n' "$2"
cat <<'NOTE'
**Первый запуск приложения.** Оно пока не подписано сертификатом разработчика, поэтому система его предупредит:

- **macOS:** после установки выполните в Терминале `xattr -cr /Applications/babushkin-jam.app`.
- **Windows:** в окне SmartScreen нажмите «Подробнее» → «Выполнить в любом случае».

NOTE
printf '%s\n' "$body"
