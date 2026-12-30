/** @jsxImportSource ../vendor/react */
import { FileFoldToggle } from './file-fold'

export default {
  title: 'Review/File fold toggle',
  component: FileFoldToggle,
  argTypes: { toggle: { action: 'toggle' } },
}

export const SomeFilesFolded = { args: { anyFolded: true } }
export const AllFilesOpen = { args: { anyFolded: false } }
