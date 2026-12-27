#!/bin/sh
# exec keeps the harness's child PID and signals attached to Chrome.
case $(uname -s) in
  Darwin) default='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' ;;
  *) default=google-chrome ;;
esac
# On macOS, SIGTERM can leave Chrome's code-sign clone behind.
# There too, 19 s after its start Chrome wakes Google's updater, whose launcher can hang and outlive Chrome, and keeps Chrome's crash handler alive.
exec "${CHROME:-$default}" --use-mock-keychain --disable-features=MacAppCodeSignClone --disable-updater-scheduler "$@"
