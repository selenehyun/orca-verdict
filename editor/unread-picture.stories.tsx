/** @jsxImportSource ../vendor/react */
import type { ComponentProps } from '../vendor/react/react.js'
import { useEffect } from '../vendor/react/react.js'
import { css } from './style'
import { PictureAt, picturePlace } from './unread-picture'

const link = <a href="https://example.com/label.png">Shipping label</a>
const shared = { id: 'label', name: 'Shipping label', anchor: 'retry', failed: {}, alone: true, size: { width: 480, height: 160 } }

export default {
  title: 'Review/Picture that could not be read',
  component: PictureAt,
  argTypes: { retry: { action: 'retry' } },
  render: (args: ComponentProps<typeof PictureAt>) => <Text {...args} />,
}
function Text(args: ComponentProps<typeof PictureAt>) {
  return <><style>{css}</style><div className="md"><p>{!args.alone && 'Put the '}<PictureAt {...args}>{link}</PictureAt>{!args.alone && ' on top of the box.'}</p></div></>
}

export const CouldNotBeRead = { args: { ...shared, place: picturePlace() } }
const reading = picturePlace()
function ReadAgain(args: ComponentProps<typeof PictureAt>) {
  useEffect(() => reading.show('again'), [])
  return <Text {...args} />
}
export const BeingReadAgain = { args: { ...shared, place: reading }, render: (args: ComponentProps<typeof PictureAt>) => <ReadAgain {...args} /> }
export const InASentence = { args: { ...shared, alone: false, place: picturePlace() } }
