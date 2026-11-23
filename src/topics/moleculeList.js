// The molecules in the app, from simple to complex.
// cid = PubChem compound number. id = file name in public/data/molecules.
// To add one: find its CID on pubchem.ncbi.nlm.nih.gov, add a line, run the download script again.
export const MOLECULES = [
  { id: 'water', cid: 962, name: 'Water', formula: 'H₂O',
    fact: 'Bent shape (104.5°) makes it polar, so it dissolves many things' },
  { id: 'co2', cid: 280, name: 'Carbon dioxide', formula: 'CO₂',
    fact: 'A straight line with two double bonds. Plants use it to make food' },
  { id: 'methane', cid: 297, name: 'Methane', formula: 'CH₄',
    fact: 'A tetrahedron: 4 H atoms at 109.5° around C. Main part of natural gas' },
  { id: 'benzene', cid: 241, name: 'Benzene', formula: 'C₆H₆',
    fact: 'A flat ring of 6 carbons. Electrons are shared around the whole ring' },
  { id: 'glucose', cid: 5793, name: 'Glucose', formula: 'C₆H₁₂O₆',
    fact: 'The sugar your cells burn for energy. Its ring is NOT flat in 3D' },
  { id: 'vitamin-c', cid: 54670067, name: 'Vitamin C', formula: 'C₆H₈O₆',
    fact: 'Needed for healthy skin and gums. Found in citrus fruits' },
  { id: 'caffeine', cid: 2519, name: 'Caffeine', formula: 'C₈H₁₀N₄O₂',
    fact: 'In tea and coffee. Keeps you awake by blocking a sleep signal' },
  { id: 'aspirin', cid: 2244, name: 'Aspirin', formula: 'C₉H₈O₄',
    fact: 'A pain-relief medicine, first made from willow tree bark' },
  { id: 'dopamine', cid: 681, name: 'Dopamine', formula: 'C₈H₁₁NO₂',
    fact: 'A brain messenger for motivation and reward' },
  { id: 'cholesterol', cid: 5997, name: 'Cholesterol', formula: 'C₂₇H₄₆O',
    fact: 'Builds your cell walls. Four rings joined together' },
]
