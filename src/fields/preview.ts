import type { Field } from 'payload'
import type { ShareKind } from '../components/admin/SharePreview'
import type { PreviewLink, SelfPage } from '../components/admin/PagePreview'

// A display-only field (nothing is stored) holding the preview buttons for the pages a tab controls.
export const previewField = (name: string, links: PreviewLink[], note?: string, self?: SelfPage): Field => ({
  name,
  type: 'ui',
  admin: {
    disableListColumn: true,
    components: { Field: { path: '/components/admin/PagePreview#PagePreview', serverProps: { links, note, self } } },
  },
})

// The "how this looks when shared" cards.
export const shareField = (kind: ShareKind): Field => ({
  name: 'sharePreview',
  type: 'ui',
  admin: {
    disableListColumn: true,
    position: 'sidebar',
    components: { Field: { path: '/components/admin/SharePreview#SharePreview', clientProps: { kind } } },
  },
})
