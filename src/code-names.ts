// Which words of a line of TypeScript or JavaScript are names, before anything asks what they mean.
export const WORD = /[\p{ID_Start}$_][\p{ID_Continue}$]*/gu
const KEYWORDS = new Set('abstract as async await boolean break case catch class const continue debugger declare default delete do else enum export extends false finally for from function get if implements import in infer instanceof interface is keyof let module namespace never new null number of package private protected public readonly return satisfies set static string super switch throw true try type typeof undefined unknown var void while with yield'.split(' '))
/** Names of anything but where the language gives them a part. */
const CONTEXTUAL = new Set('abstract as async declare from get infer is keyof module namespace of package private protected public readonly satisfies set static type'.split(' '))
const CALL_LIKE = new Set('await catch for function if import new return super switch throw typeof void while yield'.split(' '))
/** Types of the language, and names a variable may have all the same. */
const TYPES = new Set('boolean never number string unknown'.split(' '))
/** Keywords TypeScript says something of. */
const TOLD = new Set('class default function new super undefined'.split(' '))
/** Whether a type stands there, as far as the line tells: `x: number`, but not `a ? b : number` or `f({ a: number })`. */
const isType = (before: string, after: string) =>
  /^\s*(export\s+)?(declare\s+)?type\s.*=/.test(before) || /^\s*\[\s*\]/.test(after) || (/\w<([^()]*[,\s|&])?$/.test(before) && /^[^()=;]*>/.test(after)) ||
  (/(:|[^|]\||[^&]&|\b(as|is|keyof|extends|satisfies)|:\s*\([^()]*\)\s*=>)\s*$/.test(before) && !/(\?\s*[^:.?\s][^:]*|([=(,[]|\|\||\?\?|\breturn)\s*\{[^{}]*):\s*$/.test(before))
/** Whether the word is the language's at that place, and not the name of a member or a variable. `file`: the text the line is in. */
export function isKeyword(text: string, at: number, word: string, file = () => text): boolean {
  if (!KEYWORDS.has(word)) return false
  const [before, after] = [text.slice(0, at), text.slice(at + word.length)]
  const type = isType(before, after)
  if (/(^|[^.])\.\s*$/.test(before) || (!type && /^\s*=\s*["'{]/.test(after))) return false
  if (CONTEXTUAL.has(word)) return /^\s+(?!(?:as|in|instanceof|satisfies)\b)[\p{ID_Start}$_'"{*[(]/u.test(after)
  // A name the file gives a variable or a parameter.
  if (TYPES.has(word) && !type && new RegExp(`\\b(const|let|var)\\s+${word}\\b|[({,]\\s*${word}\\??\\s*[,:)=}]|\\b${word}\\s*=>`).test(file())) return false
  if (!/(^|[{,;(])\s*$/.test(before)) return true
  if (/^\s*\??:/.test(after)) return word === 'default' && !before.trim()
  return !/^\??\(/.test(after) || CALL_LIKE.has(word)
}
/** Whether resting on it can show nothing. */
export const isUntold = (text: string, at: number, word: string, file?: () => string) =>
  isKeyword(text, at, word, file) && !TOLD.has(word) && !(word === 'const' && /\bas\s+$/.test(text.slice(0, at)))
