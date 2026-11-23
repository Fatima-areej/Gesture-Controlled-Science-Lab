// Downloads the 3D and 2D data of every molecule from PubChem into public/data/molecules.
// Run from the project folder:   node scripts/download-molecules.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { MOLECULES } from '../src/topics/moleculeList.js'

const folder = new URL('../public/data/molecules/', import.meta.url)
await mkdir(folder, { recursive: true })

for (const m of MOLECULES) {
  for (const [type, file] of [['3d', `${m.id}.json`], ['2d', `${m.id}_2d.json`]]) {
    const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${m.cid}/record/JSON?record_type=${type}`
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      await writeFile(new URL(file, folder), await response.text())
      console.log(`✓ ${m.name} (${type})`)
    } catch (err) {
      console.log(`✗ ${m.name} (${type}): ${err.message}`)
    }
    await new Promise((r) => setTimeout(r, 300)) // PubChem allows max 5 requests per second
  }
}
console.log('Done.')
