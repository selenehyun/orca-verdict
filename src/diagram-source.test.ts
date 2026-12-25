import { assert, test } from 'orca/testing'
import { diagramSource } from './diagram-source'

test('a diagram that brings its own config or loads something is not drawn', () => {
  for (const source of [
    '---\nconfig: {}\n---\nflowchart LR\n A', '%%{init: {}}%%\nflowchart LR\n A', 'flowchart LR\n A\n style A fill:url(https://example.com)',
    'flowchart LR\n A@{ img: "https://example.com/a.png" }', 'flowchart LR\n A@{ "img": "https://example.com/a.png", "w": 60 }',
    'flowchart LR\n A@{ "\\u0069mg": "https://example.com/a.png" }', 'flowchart LR\n A@{ label: &k img, *k : "https://example.com/a.png" }',
    `flowchart LR\n A@{ label: b, 'img':https://example.com/a.png }`,
    `flowchart LR\n A@{ label: b, ? 'img':https://example.com/a.png }`, `flowchart LR\n A@{ label: b, !!str 'img':https://example.com/a.png }`,
    `flowchart LR\n A@{ label: b, &x 'img':https://example.com/a.png }`, `flowchart LR\n A@{ label: b, ? 'x':&k img, *k :https://example.com/a.png }`,
    `flowchart LR\n A@{\n label: x # c: 'y\n "img": https://example.com/a.png #'\n }`, 'flowchart LR\n A@{"img":"https://example.com/a.png"}',
    // Other white space to YAML than to JavaScript, and `%%` lines, which Mermaid takes out before it reads the data.
    `flowchart LR\n A@{ label:\u00a0"a, 'img': https://example.com/a.png, b" }`,
    `flowchart LR\n A@{\nlabel: 'a\n%% ', x: "b\n'\n'img': https://example.com/a.png\n%% "\n}`,
    `flowchart LR\n A@{\nlabel: 'a\n%% ', x: "b\n'\n"\\u0069mg": https://example.com/a.png\n%% "\n}`,
    'sequenceDiagram\n A->>B: x; details A: md-task-3', 'sequenceDiagram\n loop x\n A->>B: y\n end properties A: {"icon":"x"}',
    'sequenceDiagram\n properties A: {"\\u0069con": "https://example.com/a.png"}', 'sequenceDiagram participant A\nPROPERTIES A: {"icon":"x"}', 'sequenceDiagram\n details A: md-task-3',
    'sequenceDiagram\n rect u\\72l(https://example.com)\n A->>B: x\n end', 'sequenceDiagram\n rect #117;rl(https://example.com)\n A->>B: x\n end'
  ]) assert.equal(diagramSource(source, false), undefined, source)
})

test('an answer’s diagram is drawn as it is, with shape data and the words that a sequence diagram may not start with', () => {
  for (const source of [
    'flowchart LR\n A@{ shape: rect, label: "Read \\"it\\"" } --> B@{\n  shape: "docs"\n  label: Read, then src/a.ts:5\n }\n style A fill:#333;',
    'sequenceDiagram\n participant A@{ "type": "boundary" }\n A->>B: x', 'flowchart LR\n A@{ "shape":"rect","label":"x" }', 'sequenceDiagram\n participant A@{"type":"boundary"}\n A->>B: x', 'pie title Labels\n "Short" : 7',
    'flowchart LR\n A[Order details]:::hot --> B', 'flowchart LR\n A[Read properties] --> B["key: value"]', 'sequenceDiagram\n Client->>Server: fetch details: all',
    'sequenceDiagram\n participant D as Details: x\n loop details: each\n A->>Order Details: ok\n Order details-->>A: ok\n end'
  ]) assert.equal(diagramSource(source, false), source)
})

test('a comment’s diagram is drawn from plain statements, without its colours and links', () => {
  for (const source of [
    'flowchart LR\nA[Read properties] --> B["key: value"]', 'sequenceDiagram\nClient->>Server: fetch details: all',
    'graph TD; A-->B; B-->C;', 'flowchart LR\n가[한글 라벨] -->|예| 나{맞나요?} -- no way --> C([src/a.ts:5]) -.-> D[(one<br/>two)] & E',
    'flowchart\nsubgraph one [The one]\ndirection TB\na.b ==> c\nend\none --> z',
    'sequenceDiagram\nautonumber\nparticipant W as Web App (v2)\nU->>+W: open #35; & wait\nloop every 5 s\nW-->>-U: ok\nend\nNote over U,W: shown <br/> now\nrect rgb(200, 220, 240)\nU-)W: details\nend',
    'flowchart LR\nsubgraph Phase 1: Build & Test / Load\nA -- re-try (x) + 🎉 --> B\nend', 'sequenceDiagram\ntitle Login\nautonumber 10 5\nOrder Details->>A: ok',
    // Colour lines of a flowchart, but messages here.
    'sequenceDiagram\nclick handler->>B: x\nclass loader->>B: x\nstyle engine->>B: x\nB->>A: y'
  ]) assert.equal(diagramSource(source, true), source)
  assert.equal(diagramSource('flowchart LR\n A --> B\n %% why\n style A fill:#333;\n classDef hot fill:red\n click A href "https://example.com"', true), 'flowchart LR\nA --> B')
  assert.equal(diagramSource('flowchart LR\nA[Order details]:::hot --> B["x:::y"]:::gh-plus', true), 'flowchart LR\nA[Order details] --> B["x:::y"]')
})

test('any other source from a comment is not drawn: it could load something or never end', () => {
  const aliases = ['flowchart LR', ' A@{', '  a0: &a0 [[]]', ...Array.from({ length: 24 }, (_, i) => `  a${i + 1}: &a${i + 1} [*a${i},*a${i}]`), '  w: *a24', ' }'].join('\n')
  for (const source of [
    aliases, 'flowchart LR\n' + 'style:#'.repeat(583), 'flowchart LR\n A@{ "img": "https://example.com/a.png" }', 'flowchart LR\n A@{ "\\u0069mg": "https://example.com/a.png" }',
    'flowchart LR\n A@{ shape: rect }', 'flowchart LR\n A; click A href "x"; B', 'flowchart LR\n A["<b onclick=x>b</b>"]', 'flowchart LR\n A["%%{init: {}}%%"]',
    'sequenceDiagram\n end properties A: {"icon":"x"}', 'sequenceDiagram\n A->>B: x; details A: md-task-3', 'pie title Labels\n "Short" : 7',
    `flowchart LR\n A["${'word '.repeat(90)}"]`, 'flowchart LR\n' + ' A["words"]\n'.repeat(350), 'flowchart LR\n' + 'A;'.repeat(201)
  ]) assert.equal(diagramSource(source, true), undefined, source)
})

test('a source that can be read in many ways is still read in no time', () => {
  for (const source of [`sequenceDiagram\nA->>B: @{ ${'a: b, '.repeat(20)}!`, `flowchart LR\nA["@{ ${'a: b, '.repeat(20)}!"]`]) assert.equal(diagramSource(source, true), source)
  assert.equal(diagramSource(`flowchart LR\n A@{ ${'a: b, '.repeat(60)}!`, false), undefined)
  assert.equal(diagramSource(`flowchart LR\n${'a---x'.repeat(76)}!`, true), undefined)
})
