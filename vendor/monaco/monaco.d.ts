// Hand-written: only the parts of monaco-editor 0.55.1 this plugin uses (the package's split .d.ts does not resolve once copied).
export type IDisposable = { dispose(): void }
export declare class Range {
  constructor(startLineNumber: number, startColumn: number, endLineNumber: number, endColumn: number)
}
export declare const Uri: { parse(value: string): Uri }
export type Uri = { toString(): string }

export declare namespace editor {
  type BuiltinTheme = 'vs' | 'vs-dark' | 'hc-black' | 'hc-light'
  type IStandaloneThemeData = { base: BuiltinTheme; inherit: boolean; rules: { token: string; foreground?: string; fontStyle?: string }[]; colors: Record<string, string> }
  type ITextModel = IDisposable & {
    readonly uri: Uri
    readonly tokenization: { forceTokenization(line: number): void }
    setValue(value: string): void
    getValue(): string
    getVersionId(): number
    getLinesContent(): string[]
    isDisposed(): boolean
    applyEdits(edits: { range: Range; text: string }[]): void
    getLineCount(): number
    getLanguageId(): string
    getLineMaxColumn(line: number): number
    getLineDecorations(line: number): { options: { glyphMarginClassName?: string | null } }[]
    getLineContent(line: number): string
    getLineFirstNonWhitespaceColumn(line: number): number
    getOffsetAt(position: { lineNumber: number; column: number }): number
    getPositionAt(offset: number): { lineNumber: number; column: number }
    getValueInRange(range: IRange): string
    getWordAtPosition(position: { lineNumber: number; column: number }): { word: string; startColumn: number; endColumn: number } | null
  }
  type IRange = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }
  /** Where a selection starts and where its caret is. */
  type Directed = { selectionStartLineNumber: number; selectionStartColumn: number; positionLineNumber: number; positionColumn: number }
  type ISelection = IRange & Directed & { isEmpty(): boolean }
  type IModelDecorationOptions = {
    isWholeLine?: boolean
    className?: string
    zIndex?: number
    inlineClassName?: string
    glyphMarginClassName?: string
    marginClassName?: string
    glyphMarginHoverMessage?: { value: string }
    hoverMessage?: { value: string }
    linesDecorationsClassName?: string
    lineNumberClassName?: string
    stickiness?: number
  }
  type IModelDeltaDecoration = { range: Range; options: IModelDecorationOptions }
  type IEditorDecorationsCollection = { set(decorations: IModelDeltaDecoration[]): void; clear(): void }
  type IViewZone = {
    afterLineNumber: number
    heightInPx?: number
    domNode: HTMLElement
    marginDomNode?: HTMLElement
    onDomNodeTop?: (top: number) => void
    suppressMouseDown?: boolean
    showInHiddenAreas?: boolean
    ordinal?: number
  }
  type IViewZoneChangeAccessor = { addZone(zone: IViewZone): string; removeZone(id: string): void; layoutZone(id: string): void }
  type IMouseTarget = { type: number; position: { lineNumber: number; column: number } | null }
  type IEditorMouseEvent = { target: IMouseTarget; event: { browserEvent: MouseEvent } }
  type IEditorOptions = {
    tabIndex?: number
    ariaLabel?: string
    smoothScrolling?: boolean
    readOnly?: boolean
    domReadOnly?: boolean
    fontFamily?: string
    fontSize?: number
    lineHeight?: number
    fontLigatures?: boolean | string
    wordWrap?: 'on' | 'off'
    lineNumbers?: 'on' | 'off' | ((lineNumber: number) => string)
    glyphMargin?: boolean
    folding?: boolean
    minimap?: { enabled: boolean }
    scrollBeyondLastLine?: boolean
    scrollbar?: { vertical?: 'auto' | 'hidden' | 'visible'; horizontal?: 'auto' | 'hidden' | 'visible'; alwaysConsumeMouseWheel?: boolean; handleMouseWheel?: boolean; ignoreHorizontalScrollbarInContentHeight?: boolean; useShadows?: boolean }
    overviewRulerLanes?: number
    renderLineHighlight?: 'none' | 'line' | 'gutter' | 'all'
    contextmenu?: boolean
    hover?: { above?: boolean }
    stickyScroll?: { enabled: boolean }
    occurrencesHighlight?: 'off' | 'singleFile'
    selectionHighlight?: boolean
    matchBrackets?: 'never' | 'near' | 'always'
    guides?: { indentation?: boolean }
    lineDecorationsWidth?: number
    automaticLayout?: boolean
    fixedOverflowWidgets?: boolean
    overflowWidgetsDomNode?: HTMLElement
    padding?: { top?: number; bottom?: number }
  }
  type IDiffEditorOptions = IEditorOptions & {
    originalAriaLabel?: string
    modifiedAriaLabel?: string
    renderSideBySide?: boolean
    useInlineViewWhenSpaceIsLimited?: boolean
    renderSideBySideInlineBreakpoint?: number
    enableSplitViewResizing?: boolean
    renderOverviewRuler?: boolean
    renderGutterMenu?: boolean
    renderIndicators?: boolean
    renderMarginRevertIcon?: boolean
    originalEditable?: boolean
    ignoreTrimWhitespace?: boolean
    maxComputationTime?: number
    compactMode?: boolean
    diffWordWrap?: 'off' | 'on' | 'inherit'
    hideUnchangedRegions?: { enabled?: boolean; contextLineCount?: number; minimumLineCount?: number; revealLineCount?: number }
  }
  type IContentWidgetPosition = { position: { lineNumber: number; column: number } | null; preference: number[] }
  type IContentWidget = { getId(): string; getDomNode(): HTMLElement; getPosition(): IContentWidgetPosition | null }
  const ContentWidgetPositionPreference: { EXACT: 0; ABOVE: 1; BELOW: 2 }
  const GlyphMarginLane: { Left: 1; Center: 2; Right: 3 }
  type IGlyphMarginWidget = { getId(): string; getDomNode(): HTMLElement; getPosition(): { lane: number; range: IRange; zIndex: number } }
  type ICodeEditor = {
    addGlyphMarginWidget(widget: IGlyphMarginWidget): void
    removeGlyphMarginWidget(widget: IGlyphMarginWidget): void
    addContentWidget(widget: IContentWidget): void
    layoutContentWidget(widget: IContentWidget): void
    removeContentWidget(widget: IContentWidget): void
    getDomNode(): HTMLElement | null
    getContainerDomNode(): HTMLElement
    getScrolledVisiblePosition(position: { lineNumber: number; column: number }): { top: number; left: number; height: number } | null
    getTargetAtClientPoint(clientX: number, clientY: number): IMouseTarget | null
    onDidScrollChange(listener: (e: { scrollLeftChanged: boolean }) => void): IDisposable
    onDidLayoutChange(listener: () => void): IDisposable
    onDidChangeModel(listener: () => void): IDisposable
    onDidChangeModelDecorations(listener: () => void): IDisposable
    onDidChangeViewZones(listener: () => void): IDisposable
    onDidChangeHiddenAreas(listener: () => void): IDisposable
    setHiddenAreas(ranges: Range[]): void
    getContentHeight(): number
    getOption(id: typeof EditorOption.fontInfo): { fontWeight: string; fontSize: number; fontFamily: string }
    getOption(id: typeof EditorOption.padding): { top: number; bottom: number }
    getOption(id: typeof EditorOption.scrollbar): { horizontalScrollbarSize: number }
    getLayoutInfo(): { width: number; height: number; decorationsLeft: number; contentLeft: number; glyphMarginLeft: number; glyphMarginWidth: number; contentWidth: number; viewportColumn: number; verticalScrollbarWidth: number }
    getContribution<T>(id: string): T
    trigger(source: string, handlerId: string, payload: unknown): void
    getTopForLineNumber(line: number): number
    getVisibleRanges(): { startLineNumber: number }[]
    getTopForPosition(line: number, column: number): number
    getPosition(): { lineNumber: number; column: number } | null
    getLineDecorations(line: number): { range: IRange; options: IModelDecorationOptions }[] | null
    focus(): void
    getBottomForLineNumber(line: number, includeViewZones?: boolean): number
    render(forceRedraw?: boolean): void
    setScrollTop(top: number): void
    getScrollTop(): number
    setScrollLeft(left: number): void
    getScrollLeft(): number
    onDidContentSizeChange(listener: () => void): IDisposable
    onMouseDown(listener: (e: IEditorMouseEvent) => void): IDisposable
    onMouseUp(listener: (e: IEditorMouseEvent) => void): IDisposable
    onMouseMove(listener: (e: IEditorMouseEvent) => void): IDisposable
    onMouseLeave(listener: (e: IEditorMouseEvent) => void): IDisposable
    /** `source`: 'mouse', 'keyboard', 'api', … */
    onDidChangeCursorSelection(listener: (e: { selection: ISelection; oldSelections: ISelection[] | null; source: string }) => void): IDisposable
    getSelection(): ISelection | null
    getSelections(): ISelection[] | null
    onDidFocusEditorText(listener: () => void): IDisposable
    onDidBlurEditorText(listener: () => void): IDisposable
    hasTextFocus(): boolean
    focus(): void
    createDecorationsCollection(decorations?: IModelDeltaDecoration[]): IEditorDecorationsCollection
    changeViewZones(callback: (accessor: IViewZoneChangeAccessor) => void): void
    updateOptions(options: IEditorOptions): void
    setSelection(selection: Directed, source?: string): void
    getModel(): ITextModel | null
    setModel(model: ITextModel | null): void
    saveViewState(): unknown
    restoreViewState(state: unknown): void
    revealLinesInCenter(startLine: number, endLine: number, scrollType?: 0 | 1): void
    revealLineInCenterIfOutsideViewport(lineNumber: number, scrollType?: 0 | 1): void
    setPosition(position: { lineNumber: number; column: number }): void
    layout(dimension?: { width: number; height: number }): void
  }
  type IDiffEditorViewModel = IDisposable & { waitForDiff(): Promise<void> }
  type IStandaloneDiffEditor = IDisposable & {
    /** Verdict's vendor patch: apply queued view zone alignment and report whether it ran. */
    flushViewZoneAlignment(): boolean
    createViewModel(model: { original: ITextModel; modified: ITextModel }): IDiffEditorViewModel
    setModel(model: { original: ITextModel; modified: ITextModel } | IDiffEditorViewModel | null): void
    getOriginalEditor(): ICodeEditor
    getModifiedEditor(): ICodeEditor
    updateOptions(options: IDiffEditorOptions): void
    layout(dimension?: { width: number; height: number }): void
    onDidUpdateDiff(listener: () => void): IDisposable
    getLineChanges(): import('../../src/diff-model').LineChange[] | null
    /** `collapsedRegions`: what hideUnchangedRegions folds, as [first line, the one after the last] of the modified side. */
    saveViewState(): { modelState?: { collapsedRegions: { range: [number, number] }[] } } | null
    restoreViewState(state: unknown): void
  }
  function create(domElement: HTMLElement, options?: IEditorOptions & { value?: string; language?: string }): ICodeEditor & IDisposable
  function createDiffEditor(domElement: HTMLElement, options?: IDiffEditorOptions & { theme?: string }): IStandaloneDiffEditor
  function createModel(value: string, language?: string, uri?: Uri): ITextModel
  function getModel(uri: Uri): ITextModel | null
  function defineTheme(name: string, data: IStandaloneThemeData): void
  function setTheme(name: string): void
  function colorize(text: string, languageId: string, options?: { tabSize?: number }): Promise<string>
  const EditorOption: { readonly fontInfo: unique symbol; readonly padding: unique symbol; readonly scrollbar: unique symbol }
  /** MouseTargetType values used here. */
  const MouseTargetType: { GUTTER_GLYPH_MARGIN: 2; GUTTER_LINE_NUMBERS: 3; CONTENT_TEXT: 6; CONTENT_EMPTY: 7 }
}

export declare namespace languages {
  function register(language: { id: string; extensions?: string[] }): void
  type Location = { uri: Uri; range: editor.IRange }
  type CancellationToken = { onCancellationRequested(listener: () => void): unknown }
  type Provided<T> = T | undefined | Promise<T | undefined>
  function registerDefinitionProvider(languages: string, provider: { provideDefinition(model: editor.ITextModel, position: { lineNumber: number; column: number }, token: CancellationToken): Provided<Location | Location[]> }): IDisposable
  function registerHoverProvider(languages: string, provider: { provideHover(model: editor.ITextModel, position: { lineNumber: number; column: number }, token: CancellationToken): Provided<{ range: editor.IRange; contents: { value: string }[] }> }): IDisposable
  function registerReferenceProvider(languages: string, provider: { provideReferences(model: editor.ITextModel): Provided<Location[]> }): IDisposable
  function getLanguages(): { id: string; aliases?: string[]; extensions?: string[] }[]
}
