// Invented source for the reach scene (where a changed export is used outside the pull request): a shop that charges tax by region and day.
export const base = {
  'src/tax.ts': `import type { Region } from './region'

/** What a region charges. */
export interface Rate {
  region: Region
  share: number
}

/** The same for everybody. */
export function flatTax(total: number): number {
  return total * 0.1
}

export function taxFor(region: string): number {
  return region === 'north' ? 0.1 : 0.19
}

export function roundTax(tax: number): number {
  return Math.round(tax)
}

export function onlyHere(tax: number): number {
  return tax
}
`,
  'src/checkout.ts': `import { taxFor } from './tax'

export function total(price: number, region: string) {
  return price * (1 + taxFor(region))
}
`,
  'src/region.ts': `export type Region = 'north' | 'south'
`,
  'src/invoice.ts': `import { roundTax, taxFor } from './tax'

export const line = (price: number) => roundTax(price * taxFor('south'))
`,
  'src/admin/report.ts': `import { taxFor, type Rate } from '../tax'

export function monthly(prices: number[], rate: Rate) {
  const net = prices.reduce((sum, price) => sum + price, 0)
  return net * taxFor(rate.region)
}
`,
  'src/legacy/export.ts': `import { flatTax } from '../tax'

export const row = (total: number) => [total, flatTax(total)].join(';')
`,
  // Another taxFor: only its name is the same.
  'src/theme.ts': `const taxFor = (label: string) => label.toUpperCase()
export const heading = taxFor('Tax')
`
}
export const head = {
  ...base,
  'src/tax.ts': `import type { Region } from './region'

/** What a region charges. */
export interface Rate {
  region: Region
  share: number
  since: Date
}

export function taxFor(region: string, date: Date): number {
  return region === 'north' && date.getFullYear() > 2025 ? 0.1 : 0.19
}

export function roundTax(tax: number): number {
  return Math.round(tax * 100) / 100
}

export function onlyHere(tax: number, share: number): number {
  return tax * share
}
`,
  'src/checkout.ts': `import { taxFor } from './tax'

export function total(price: number, region: string, date: Date) {
  return price * (1 + taxFor(region, date))
}
`
}
