#!/bin/sh
# Rebuild vendor/orca-ui: Orca's own components, unchanged, from its repository at one commit, bundled for the review frame.
# usage: scripts/vendor-orca-ui.sh  (needs npm and network)
# A newer Orca: change `commit` and the versions (its package.json), run this, and read the diff of vendor/orca-ui/src.
set -eu
commit=046d18499b434214e5cce758290d8e470704c44f
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
npm i --silent --no-save radix-ui@1.6.7 lucide-react@0.577.0 class-variance-authority@0.7.1 clsx@2.1.1 tailwind-merge@3.7.3 tailwindcss@4.3.5 @tailwindcss/cli@4.3.5 tw-animate-css@1.4.0 esbuild@0.28.2 >/dev/null
fetch() { for file; do curl -fsS --create-dirs -o "src/$file" "https://raw.githubusercontent.com/stablyai/orca/$commit/src/renderer/src/$file"; done; }
fetch \
  components/ui/ShortcutKeyCombo.tsx components/ui/button.tsx components/ui/input.tsx components/ui/popover.tsx components/ui/tooltip.tsx components/ui/select.tsx components/ui/slider.tsx components/ui/dialog.tsx components/ui/dialog-layout-context.ts components/ui/security-surface.tsx \
  components/ui/menu-surface.ts components/ui/popover-layer-context.ts components/ui/portal-container-context.ts \
  components/ui/use-overlay-focus-scope.ts components/ui/use-suppress-initial-focus-ring.ts \
  lib/class-names.ts lib/wheel-scroll-delta.ts lib/keyboard/keyboard-input-modality.ts \
  lib/text-input/ime/ime-composition-keyboard-event.ts lib/text-input/ime/ime-overlay-escape.ts lib/text-input/ime/ime-text-field.tsx
# Two parts of Orca's app that its components name and the frame has no use for: its texts (none is shown), and who gives a terminal the
# focus back once an overlay closes.
mkdir -p src/i18n src/lib/overlay-interaction
echo 'export const useTranslate = () => (_key: string, english: string) => english' > src/i18n/use-translate.ts
cat > src/lib/overlay-interaction/overlay-focus-ownership.ts <<'TS'
export const registerOverlayFocusOwner = (..._: unknown[]) => {}
export const handleOverlayCloseAutoFocus = (event: Event, handler?: (event: Event) => void) => handler?.(event)
TS
cp "$here/scripts/orca-ui.css" in.css
echo '@source "./src";' >> in.css
npx tailwindcss -i in.css -o orca-ui.css --minify 2>/dev/null
cat > entry.js <<'JS'
export { Button } from '@/components/ui/button'
export { Dialog, DialogContent } from '@/components/ui/dialog'
export { PortalContainerContext } from '@/components/ui/portal-container-context'
export { Input } from '@/components/ui/input'
export { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
export { Slider } from '@/components/ui/slider'
export { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
export { default as orcaCss } from './orca-ui.css'
JS
echo '{ "compilerOptions": { "jsx": "react-jsx", "paths": { "@/*": ["./src/*"] } } }' > tsconfig.json
# The page's one React (vendor/react), not a second one.
build() {
  npx esbuild "$1" --bundle --format=esm --minify --legal-comments=none --loader:.css=text --define:process.env.NODE_ENV='"production"' \
    --alias:react=../react/react.js --alias:react-dom=../react/react-dom.js --alias:react/jsx-runtime=../react/jsx-runtime.js '--external:../react/*' --metafile="$2.json" --outfile="$2"
}
build entry.js orca-ui.js
# The parts whose look editor/style.ts has: only the scenes load them, to compare (scripts/shots/real.mjs, controls and menus).
parts="components/ui/menu-surface.ts components/ui/button-group.tsx components/ui/checkbox.tsx components/ui/switch.tsx components/ui/radio-group.tsx components/ui/dialog.tsx components/ui/dialog-layout-context.ts \
  components/ui/dropdown-menu.tsx components/ui/menu-item.ts components/ui/menu-item-focus-guard.ts components/ui/menu-pointer-highlight.ts \
  components/ui/security-surface.tsx components/settings/form-controls/SettingsSegmentedControl.tsx"
fetch $parts
# Compiled from these files only: the page has the rest.
{
  sed -e 's#@tailwind utilities;#@tailwind utilities source(none);#' -e '/@source/d' in.css
  for file in $parts; do echo "@source \"./src/$file\";"; done
  # A filled split button, which Orca writes where it draws one (HostedReviewStateActions.tsx).
  echo '@source inline("rounded-r-none rounded-l-none border-l border-primary-foreground/20");'
  cat <<'CSS'
@theme inline { --color-menu-border: var(--orca-menu-border); }
:root { --orca-menu-border: rgb(0 0 0 / 0.07); }
.dark { --orca-menu-border: rgb(255 255 255 / 0.09); }
CSS
} > compare-in.css
npx tailwindcss -i compare-in.css -o compare.css --minify 2>/dev/null
cat > compare-entry.js <<'JS'
export { ButtonGroup } from '@/components/ui/button-group'
export { Checkbox } from '@/components/ui/checkbox'
export { Dialog, DialogContent } from '@/components/ui/dialog'
export { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
export { Switch } from '@/components/ui/switch'
export { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
export { SettingsSegmentedControl } from '@/components/settings/form-controls/SettingsSegmentedControl'
export { default as compareCss } from './compare.css'
JS
build compare-entry.js compare.js
# The notice of Orca, then of each package that is in the bundle.
{
  curl -fsS "https://raw.githubusercontent.com/stablyai/orca/$commit/LICENSE"
  node -e '
    const { readdirSync, readFileSync } = require("node:fs")
    const used = ["./orca-ui.js.json", "./compare.js.json"].flatMap((x) => Object.keys(require(x).inputs)).flatMap((path) => /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(path)?.[1] ?? [])
    const same = new Map() // Radix alone is 28 packages with one text
    for (const name of [...new Set([...used, "tailwindcss", "tw-animate-css"])].sort()) {
      const dir = `node_modules/${name}`, file = readdirSync(dir).find((x) => /^licen[cs]e/i.test(x)), { version, license } = require(`./${dir}/package.json`)
      const text = file ? readFileSync(`${dir}/${file}`, "utf8").trim() : `${license}, with no text in the package`
      same.set(text, [...(same.get(text) ?? []), `${name} ${version}`])
    }
    for (const [text, names] of same) console.log(`\n--- ${names.join(", ")} ---\n\n${text}`)'
} > LICENSE
# Every part is built: only now does the old copy go. orca-ui.d.ts is hand-written, kept.
out="$here/vendor/orca-ui"
mkdir -p "$out"
rm -rf "$out/src" "$out/orca-ui.js" "$out/compare.js"
cp -R src LICENSE orca-ui.js compare.js "$out/"
