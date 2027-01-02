import { FilesViewToggle } from './files-view-toggle'

export default {
  title: 'Review/Files view toggle',
  component: FilesViewToggle,
  argTypes: { toggle: { action: 'toggle' } },
}

export const List = { args: { tree: false } }
export const Tree = { args: { tree: true } }
