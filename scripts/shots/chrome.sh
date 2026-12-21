#!/bin/sh
# exec keeps the harness's child PID and signals attached to Chrome.
exec "${CHROME-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}" --use-mock-keychain "$@"
