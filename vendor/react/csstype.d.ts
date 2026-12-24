// Hand-written: what @types/react takes from csstype, whose own types are 940 KB. Any string or number is a value.
export type Properties<Length = string | number, Time = string> = {
  [Name in keyof CSSStyleDeclaration as CSSStyleDeclaration[Name] extends string ? Name : never]?: string | number | Length | Time
}
