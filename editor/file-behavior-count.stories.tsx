/** @jsxImportSource ../vendor/react */
import { FileBehaviorCount } from './file-behavior-count'
import { css } from './style'

export default {
  title: 'Review/File changed behavior count',
  component: FileBehaviorCount,
  render: (args: Parameters<typeof FileBehaviorCount>[0]) => <>
    <style>{css}</style>
    <div className="file-head"><span className="plus">+5</span><span className="minus">−7</span><FileBehaviorCount {...args} /></div>
  </>,
  argTypes: { activate: { action: 'open changed behavior' } },
}

export const Closed = { args: { count: 2, open: false } }
export const Open = { args: { count: 1, open: true } }
