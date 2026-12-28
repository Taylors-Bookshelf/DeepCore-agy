// The skeletons to find, and what is known about each animal. Facts are from the museums and surveys named under `from`.
export const FOSSILS = [
  {
    id: 'rex', name: 'Tyrannosaurus rex', say: 'tie-RAN-oh-sore-us', means: 'Tyrant lizard king', parts: ['Skull', 'Neck and arms', 'Ribs', 'Legs', 'Tail'],
    facts: [['Lived', '68 to 66 million years ago'], ['Size', '12 m long, about 7 tonnes'], ['Ate', 'Other animals'], ['Found in', 'Canada and the USA']],
    note: 'Sixty saw-edged teeth, and a bite three to five times as strong as a lion\'s. It crunched up bone and swallowed it too: pieces turn up in its fossil dung.',
    from: 'Natural History Museum, London',
  },
  {
    id: 'tric', name: 'Triceratops', say: 'tri-SERRA-tops', means: 'Three-horned face', parts: ['Horns and beak', 'Frill', 'Ribs', 'Legs', 'Tail'],
    facts: [['Lived', '68 to 66 million years ago'], ['Size', '9 m long, about 10 tonnes'], ['Ate', 'Tough palm fronds'], ['Found in', 'The USA']],
    note: 'One Triceratops had a horn bitten off by a Tyrannosaurus. The stump had healed over, so that one got away.',
    from: 'Natural History Museum, London',
  },
  {
    id: 'stego', name: 'Stegosaurus', say: 'STEG-oh-SORE-us', means: 'Roof lizard', parts: ['Skull and neck', 'Plates', 'Ribs', 'Legs', 'Spiked tail'],
    facts: [['Lived', '152 to 145 million years ago'], ['Size', 'Up to 9 m long'], ['Ate', 'Plants'], ['Found in', 'The USA']],
    note: 'Its plates grew in the skin and were never joined to the skeleton. Its brain was about the size of a plum.',
    from: 'Natural History Museum, London',
  },
  {
    id: 'ptero', name: 'Pteranodon', say: 'teh-RAN-oh-don', means: 'Winged and toothless', parts: ['Skull', 'Left wing', 'Right wing', 'Ribs', 'Legs'],
    facts: [['Lived', 'About 85 million years ago'], ['Size', 'Wings up to 6 m across'], ['Ate', 'Fish'], ['Found in', 'Kansas, USA']],
    note: 'A flying reptile, not a dinosaur, though the two are closely related. Males had long crests and females much shorter ones.',
    from: 'American Museum of Natural History; Kansas Geological Survey',
  },
  {
    id: 'ichthy', name: 'Ichthyosaurus', say: 'IK-thee-oh-SORE-us', means: 'Fish reptile', parts: ['Skull', 'Backbone', 'Ribs', 'Flippers', 'Tail fin'],
    facts: [['Lived', 'About 200 million years ago'], ['Size', 'Up to about 3.3 m long'], ['Ate', 'Small fish and squid'], ['Found in', 'England']],
    note: 'Neither a fish nor a dinosaur: a reptile that never left the sea, and gave birth there. One kind is named after Mary Anning, who dug its skeleton out near Lyme Regis.',
    from: 'Natural History Museum, London; University of Manchester',
  },
  {
    id: 'smilo', name: 'Smilodon', say: 'SMY-loh-don', means: 'Scalpel tooth', parts: ['Skull', 'Sabre teeth', 'Backbone and ribs', 'Front legs', 'Back legs'],
    facts: [['Lived', '400,000 to 11,000 years ago'], ['Size', 'As big as a large male lion'], ['Ate', 'Bison, camels and deer'], ['Found in', 'North America']],
    note: 'Often called a sabre-toothed tiger, but it was not close kin to tigers or any cat alive today. More than 2,000 have come out of the La Brea Tar Pits.',
    from: 'La Brea Tar Pits and Museum; US National Park Service',
  },
  {
    id: 'mammoth', name: 'Woolly mammoth', say: 'WULL-ee MAM-uth', means: 'Mammuthus primigenius', parts: ['Skull', 'Tusks', 'Ribs', 'Front legs', 'Back legs'],
    facts: [['Lived', '800,000 to 4,000 years ago'], ['Size', '3 to 3.5 m tall, 4 to 6 tonnes'], ['Ate', 'Grasses and tundra plants'], ['Found in', 'Europe, Asia and North America']],
    note: 'A tusk could be 3.7 m long and weigh 90 kg. The very last mammoths lived on Wrangel Island, off Siberia, until about 4,000 years ago.',
    from: 'Natural History Museum, London; US National Park Service',
  },
  {
    id: 'trilo', name: 'Trilobite', say: 'TRY-loh-bite', means: 'Three lobes. This kind is Elrathia kingii', parts: ['Head shield', 'Body', 'Tail shield'],
    facts: [['Lived', 'About 500 million years ago'], ['Size', 'Up to about 4 cm long'], ['Found in', 'Utah, USA']],
    note: 'The oldest thing down here. The first trilobites were crawling about 520 million years ago, 290 million years before the first dinosaur.',
    from: 'Natural History Museum, London; Utah Geological Survey',
  },
];
export const fossilById = (id) => FOSSILS.find((f) => f.id === id);
