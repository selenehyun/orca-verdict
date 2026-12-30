/** @jsxImportSource ../vendor/react */
import { useState } from '../vendor/react/react.js'
import { FileFoldToggle } from './file-fold'

export default { title: 'Review/File fold toggle', component: FileFoldToggle }

function Sample({ folded }: { folded: boolean }) {
  const [anyFolded, setAnyFolded] = useState(folded)
  return <FileFoldToggle anyFolded={anyFolded} toggle={() => setAnyFolded(!anyFolded)} />
}

export const SomeFilesFolded = { render: () => <Sample folded /> }
export const AllFilesOpen = { render: () => <Sample folded={false} /> }
