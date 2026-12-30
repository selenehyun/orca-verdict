import { assert, test } from 'orca/testing'
import { FileViews } from './file-views'

test('a specific file keeps its choice when the default changes', () => {
  const views = new FileViews()
  views.restore('old value', 'preview')
  assert.equal(views.of('packing.md'), 'code')
  views.setDefault('preview')
  views.pick('packing.md', 'code')
  assert.equal(views.of('packing.md'), 'code')
  assert.equal(views.of('delivery.html'), 'preview')
  views.newReview()
  assert.equal(views.of('packing.md'), 'preview')
})

test('last chosen starts a review with one choice shared by both formats', () => {
  const views = new FileViews()
  views.restore('last', 'code')
  views.last = 'preview'
  views.pick('delivery.html', 'preview')
  assert.equal(views.of('packing.md'), 'code')
  views.newReview()
  assert.equal(views.of('packing.md'), 'preview')
  assert.equal(views.of('delivery.html'), 'preview')
})
