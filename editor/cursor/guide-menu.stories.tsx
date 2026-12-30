/** @jsxImportSource ../../vendor/react */
import { useState } from '../../vendor/react/react.js'
import { cursorCss } from './renderer'
import { GuideMenu } from './settings'

export default { title: 'Review/Guide menu', component: GuideMenu }

export const SomeGuidesAvailable = {
  render() {
    const [shown, setShown] = useState(true)
    return <><style>{cursorCss}</style><div className="ac-menu">
      <GuideMenu shown={shown} toggle={() => setShown(!shown)}
        available={(id) => id !== 'pending' && id !== 'definition'} choose={() => setShown(false)} />
    </div></>
  }
}
