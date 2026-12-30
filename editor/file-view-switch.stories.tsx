/** @jsxImportSource ../vendor/react */
import { useState } from '../vendor/react/react.js'
import { DefaultFileViewRow, FileViewSwitch, type FileViewChoice } from './file-view-switch'

export default { title: 'Review/File view switch', component: FileViewSwitch }

export const FileViews = {
  render() {
    const [views, setViews] = useState<[FileViewChoice['view'], FileViewChoice['view']]>(['code', 'code'])
    return <>
      <FileViewSwitch path="packing.md" view={views[0]} choose={(view, all) => setViews([view, all ? view : views[1]])} />
      <FileViewSwitch path="delivery.html" view={views[1]} choose={(view, all) => setViews([all ? view : views[0], view])} />
    </>
  },
}

export const DefaultFileView = {
  render() {
    const [view, choose] = useState<'code' | 'preview' | 'last'>('code')
    return <DefaultFileViewRow view={view} choose={choose} />
  },
}
