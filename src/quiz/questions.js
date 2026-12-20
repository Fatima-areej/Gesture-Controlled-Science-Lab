// Quiz questions for the topics that have a quiz. Each quiz picks QUIZ_SETTINGS.questions of them
// at random, so a second try is not the same quiz.
//
// Two kinds of question:
//   choice  four answers; the FIRST one in the list is the right one (they are shuffled on screen)
//   find    find the part on the 3D model (point at it and hold still, or click it).
//           answer = the part names that count (the start of the name the pointer shows)
// explain = shown after answering, right or wrong (the questions test knowledge, so the answer teaches)
//
// view = how the model is set up for the quiz:
//   variant  the start of the subtitle to show (e.g. 'carbon' for the Carbon atom, 'overview')
//   keepOpen  keep the model open (cut / pulled apart) for the whole quiz, so inner parts can be found

export const QUIZZES = {
  Cell: {
    title: 'Animal cell quiz',
    view: { variant: 'animal cell', keepOpen: true },
    questions: [
      {
        type: 'find',
        q: 'Find the part that turns food and oxygen into energy for the cell.',
        answer: ['Mitochondrion'],
        explain: 'Mitochondria release the energy in glucose as ATP. That is why they are called the powerhouses of the cell.',
      },
      {
        type: 'find',
        q: 'Find the part that holds the DNA and controls the cell.',
        answer: ['Nucleus', 'Nucleolus', 'Nuclear pore'], // the nucleolus and pores are part of the nucleus
        explain: 'The nucleus keeps the DNA, the instructions for everything the cell does.',
      },
      {
        type: 'find',
        q: 'Find the stack of flat sacs that packs proteins and sends them out.',
        answer: ['Golgi apparatus'],
        explain: "The Golgi apparatus is the cell's post office: it sorts and packs proteins into small bubbles (vesicles).",
      },
      {
        type: 'find',
        q: 'Find the folded membranes covered in ribosomes, where proteins are made.',
        answer: ['Rough ER'],
        explain: 'The rough ER is "rough" because of the ribosomes on its surface. It sits right next to the nucleus.',
      },
      {
        type: 'choice',
        q: 'What controls what goes in and out of the cell?',
        options: ['The cell membrane', 'The nucleus', 'The cytoskeleton', 'The ribosomes'],
        explain: 'The cell membrane is a thin double layer of fat molecules that lets some things through and keeps others out.',
      },
      {
        type: 'choice',
        q: 'Which part makes ribosomes?',
        options: ['The nucleolus', 'The Golgi apparatus', 'The lysosome', 'The cell membrane'],
        explain: 'The nucleolus is the dark spot inside the nucleus. It builds the parts of ribosomes.',
      },
      {
        type: 'choice',
        q: 'What does a lysosome do?',
        options: ['Breaks down waste and old cell parts', 'Makes proteins', 'Stores the DNA', 'Gives the cell its shape'],
        explain: 'A lysosome is a small bag of digestive enzymes: it recycles worn-out parts and waste.',
      },
      {
        type: 'choice',
        q: 'Which two parts help an animal cell divide into two?',
        options: ['Centrioles', 'Vesicles', 'Mitochondria', 'Lysosomes'],
        explain: 'Centrioles are two short tubes at right angles. They organize the threads that pull the copied DNA apart.',
      },
      {
        type: 'choice',
        q: 'Ribosomes are tiny factories. What do they make?',
        options: ['Proteins', 'Fats', 'Sugar', 'DNA'],
        explain: 'Ribosomes read instructions copied from the DNA and join amino acids into proteins.',
      },
      {
        type: 'choice',
        q: 'Which of these does an animal cell NOT have?',
        options: ['A cell wall', 'A cell membrane', 'Mitochondria', 'A nucleus'],
        explain: 'Only plant cells (and fungi and bacteria) have a stiff cell wall. Animal cells only have the flexible membrane.',
      },
    ],
  },

  Atom: {
    title: 'Atom quiz',
    view: { variant: 'carbon', keepOpen: false },
    questions: [
      {
        type: 'find',
        q: 'Find the part of the atom where the protons and neutrons are.',
        answer: ['Nucleus'],
        explain: 'Protons and neutrons are packed together in the tiny nucleus at the center. It holds almost all of the mass.',
      },
      {
        type: 'find',
        q: 'Find a particle with a negative charge.',
        answer: ['Electron'],
        explain: 'Electrons are negative. They move around the nucleus in shells.',
      },
      {
        type: 'choice',
        q: 'Which particle has no electric charge?',
        options: ['The neutron', 'The proton', 'The electron', 'All of them have a charge'],
        explain: 'Neutrons are neutral. Protons are positive and electrons are negative.',
      },
      {
        type: 'choice',
        q: 'What decides which element an atom is?',
        options: ['The number of protons', 'The number of neutrons', 'The size of the atom', 'The number of shells'],
        explain: 'Every carbon atom has 6 protons. An atom with 7 protons is always nitrogen.',
      },
      {
        type: 'choice',
        q: 'A neutral atom has 8 protons. How many electrons does it have?',
        options: ['8', '4', '16', '0'],
        explain: 'In a neutral atom the electrons balance the protons: 8 positive charges, 8 negative ones. That atom is oxygen.',
      },
      {
        type: 'choice',
        q: 'How many electrons fit in the first (innermost) shell?',
        options: ['2', '8', '18', '1'],
        explain: 'The first shell holds at most 2 electrons. The next one holds up to 8.',
      },
      {
        type: 'choice',
        q: 'Where is almost all the mass of an atom?',
        options: ['In the nucleus', 'In the electron shells', 'Spread evenly everywhere', 'In the empty space'],
        explain: 'A proton is about 1,800 times heavier than an electron, so the nucleus holds over 99.9% of the mass.',
      },
      {
        type: 'choice',
        q: 'What is most of an atom made of?',
        options: ['Empty space', 'Protons', 'Neutrons', 'Electrons'],
        explain: 'If the nucleus were a marble, the atom would be the size of a football stadium, and nearly all of it empty.',
      },
      {
        type: 'choice',
        q: 'An atom gains one extra electron. What does it become?',
        options: ['A negative ion', 'A positive ion', 'A different element', 'A neutron'],
        explain: 'One more electron than protons gives a charge of −1: a negative ion. The element stays the same.',
      },
      {
        type: 'choice',
        q: 'Which element has only one proton?',
        options: ['Hydrogen', 'Helium', 'Carbon', 'Oxygen'],
        explain: 'Hydrogen is element number 1: one proton and one electron. It is the most common element in the universe.',
      },
    ],
  },

  'Solar system': {
    title: 'Solar system quiz',
    view: { variant: 'overview', keepOpen: false },
    questions: [
      {
        type: 'find',
        q: 'Find the largest planet.',
        answer: ['Jupiter'],
        explain: 'Jupiter is so big that all the other planets would fit inside it. It is a gas giant.',
      },
      {
        type: 'find',
        q: 'Find the planet known for its big, bright rings.',
        answer: ['Saturn', "Saturn's rings"],
        explain: 'Saturn has the brightest rings, made of ice and rock. Jupiter, Uranus and Neptune have thin, faint ones too.',
      },
      {
        type: 'find',
        q: 'Find the red planet.',
        answer: ['Mars'],
        explain: 'Mars is red because its dust contains iron oxide: rust.',
      },
      {
        type: 'find',
        q: 'Find the star at the center of the solar system.',
        answer: ['The Sun'],
        explain: 'The Sun holds 99.8% of all the mass in the solar system. Its gravity keeps the planets in their orbits.',
      },
      {
        type: 'choice',
        q: 'Which planet is the hottest?',
        options: ['Venus', 'Mercury', 'Mars', 'Jupiter'],
        explain: 'Venus, not Mercury: its thick carbon dioxide air traps the heat (about 465 °C), even though Mercury is closer to the Sun.',
      },
      {
        type: 'choice',
        q: 'Which planet is closest to the Sun?',
        options: ['Mercury', 'Venus', 'Earth', 'Mars'],
        explain: 'Mercury is the closest and the smallest planet. A year there lasts only 88 days.',
      },
      {
        type: 'choice',
        q: 'What keeps the planets moving around the Sun?',
        options: ['Gravity', 'Magnetism', 'Wind from the Sun', 'Nothing, they float'],
        explain: "The Sun's gravity pulls on every planet. Their speed keeps them going around instead of falling in.",
      },
      {
        type: 'choice',
        q: 'How long does Earth take to go once around the Sun?',
        options: ['About 365 days', 'One day', 'About 30 days', 'About 12 years'],
        explain: 'One trip around the Sun is one year: about 365¼ days. (One day is one turn of Earth around itself.)',
      },
      {
        type: 'choice',
        q: 'Which planet spins on its side, like a rolling ball?',
        options: ['Uranus', 'Neptune', 'Saturn', 'Earth'],
        explain: 'Uranus is tilted about 98°, probably after a huge crash long ago.',
      },
      {
        type: 'choice',
        q: 'Why do we have seasons on Earth?',
        options: ["Earth's axis is tilted", 'Earth gets closer to the Sun in summer', 'The Sun gets hotter in summer', 'The Moon blocks the Sun in winter'],
        explain: "Earth's axis is tilted 23.4°. For half the year your half of Earth leans towards the Sun and gets more direct light.",
      },
    ],
  },
}
