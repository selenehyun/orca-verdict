// Invented source for the packages scene (where a package with another version is imported outside the pull request): a shop with two workspaces.
const manifest = (packages, dev) => JSON.stringify({ name: 'shop', private: true, workspaces: ['packages/*'], dependencies: packages, devDependencies: dev }, null, 2) + '\n'
export const base = {
  'package.json': manifest({ 'cart-kit': '^2.1.0', 'date-kit': '^3.6.0', slugs: '^1.4.0' }, { 'lint-kit': '^8.0.0' }),
  'src/checkout.ts': `import { addDays } from 'date-kit'

export const due = (day: Date) => addDays(day, 14)
`,
  'src/invoice.ts': `import { addDays, format } from 'date-kit'
import type { Locale } from 'date-kit/locale'

export const printed = (day: Date, locale: Locale) => format(addDays(day, 14), 'PP', { locale })
`,
  'src/report.ts': `export async function month(day: Date) {
  const { format } = await import('date-kit')
  return format(day, 'MMMM')
}
`,
  // Only its name begins the same.
  'src/picker.ts': `import { Picker } from 'date-kit-picker'

export const picker = new Picker('date-kit')
`,
  'src/product/link.ts': `import { slug } from 'slugs'

export const link = (name: string) => '/p/' + slug(name)
`,
  // One workspace has a version of its own, the other takes the root's.
  'packages/admin/package.json': '{ "name": "admin", "dependencies": { "date-kit": "^2.0.0" } }\n',
  'packages/admin/day.ts': `export { format } from 'date-kit'
`,
  'packages/mail/package.json': '{ "name": "mail" }\n',
  'packages/mail/sent.ts': `import { format } from 'date-kit'

export const sent = (day: Date) => format(day, 'PPpp')
`
}
export const head = {
  ...base,
  'package.json': manifest({ 'cart-kit': '^2.1.0', 'date-kit': '^4.0.0', 'pay-kit': '^1.0.0' }, { 'lint-kit': '^9.0.0' }),
  'src/checkout.ts': `import { addDays } from 'date-kit'

export const due = (day: Date, days = 14) => addDays(day, days)
export const slugs = ['due']
`
}
