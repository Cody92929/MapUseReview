import assert from 'node:assert/strict'
export const name = 'MapUseReview'
export const sourceFile = 'map_use_review.py'
export async function runDemo({ write, read, remember, hash }) {
  const examples = [
    ['leaflet-docs', 'tiles', 'https://github.com/Leaflet/Leaflet/blob/d15112c9e8ac339f0f74f563959d0423d291308d/docs/examples/quick-start/index.md', 43, 64, 'attribution'],
    ['geopy-docs', 'nominatim', 'https://github.com/geopy/geopy/blob/402cbba8b093e5e3f89c81b902f576d65608a123/geopy/geocoders/nominatim.py', 9, 38, 'identity'],
  ]
  for (const [label, service, permalink, first, last, documented] of examples) {
    const args = [service, permalink, first, last]
    await write(label, 'review_integration', args)
    const record = await read('get_report', hash(['mapuse/public-services/2', ...args]))
    assert.equal(record?.verdict, 'NEEDS_DETAIL')
    assert.equal(record.controls.find(control => control.id === documented)?.result, 'EVIDENCED')
    remember('reviews', record, label)
  }
}
