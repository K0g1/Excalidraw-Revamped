'use strict';

// Invented labels only. Each branch has two headings and two details.
// The author pairs them here. The scorer sees only the four strings in node
// order, never these pairings, cue types, split names or topic identifiers.
function branch(cue, title, h0, d0, h1, d1) {
  return { cue, title, headings: [h0, h1], details: [d0, d1] };
}
const board = (title, a, b) => ({ title, branches: [a, b] });

const development = [
  board('Print studio',
    branch('overlap', 'Supplies',
      'Screen ink', 'Stir the ink', 'Paper stock', 'Count the stock'),
    branch('overlap', 'Cleanup',
      'Rollers', 'Wash rollers first', 'Brushes', 'Hang brushes outside')),
  board('Ferry log',
    branch('direction', 'Crossings',
      'Pier to island', 'Pier to island at noon', 'Island to pier', 'Island to pier at dusk'),
    branch('direction', 'Signals',
      'Pilot calls dock', 'Pilot calls dock twice', 'Dock calls pilot', 'Dock calls pilot once')),
  board('Archive',
    branch('negation', 'Retention',
      'Keep portraits', 'Do not discard faces', 'Discard receipts', 'Do not keep old bills'),
    branch('negation', 'Access',
      'Open hall', 'Never close lobby', 'Close stacks', 'Never open shelves')),
  board('Theatre',
    branch('paraphrase', 'On stage',
      'Overture', 'Music before the show', 'Curtain call', 'Bow after applause'),
    branch('paraphrase', 'Tickets',
      'Matinee', 'Admit in the afternoon', 'Evening', 'Seats after sunset')),
  board('Pottery',
    branch('crossBranch', 'Equipment',
      'Glaze tray', 'Mix glaze slowly', 'Clay bowl', 'Wedge clay first'),
    branch('crossBranch', 'Storage',
      'Glaze rack', 'Glaze tray', 'Clay shelf', 'Clay bowl')),
  board('Playground',
    branch('generic', 'Equipment', 'Status', 'Review', 'Status', 'Review'),
    branch('generic', 'Staff', 'Next steps', 'Details', 'Next steps', 'More details')),
  board('Two-team games',
    branch('oppositeRole', 'Final score',
      'Comets won', 'Owls lost the final', 'Owls won', 'Comets lost the final'),
    branch('oppositeRole', 'League table',
      'Maples first', 'Tigers came second', 'Tigers first', 'Maples came second')),
  board('Cafe',
    branch('benignNegation', 'Orders',
      'Soup', 'No cream in soup', 'Salad', 'No onion in salad'),
    branch('oneClue', 'Menu',
      'Breakfast', 'Breakfast by nine', 'Dessert', 'Scoop gelato')),
];

// Different topics, same challenge types. No training set or private boards.
const unseenTopics = [
  board('Textile shop',
    branch('overlap', 'Fabric',
      'Cotton roll', 'Cotton dye test', 'Linen sheet', 'Store linen flat'),
    branch('overlap', 'Finishing',
      'Cuffs', 'Press cuffs first', 'Buttons', 'Polish buttons later')),
  board('Newsroom',
    branch('direction', 'Messages',
      'Editor asks writer', 'Editor asks writer again', 'Writer asks editor', 'Writer asks editor today'),
    branch('direction', 'Delivery',
      'Desk to press', 'Desk to press by van', 'Press to desk', 'Press to desk by bike')),
  board('Trail guide',
    branch('negation', 'Route',
      'Take tunnel', 'Do not avoid passage', 'Avoid viaduct', 'Do not take bridge'),
    branch('negation', 'Forks',
      'Turn left', 'Do not turn right', 'Turn right', 'Do not turn left')),
  board('Skywatch',
    branch('paraphrase', 'Shadows',
      'Lunar eclipse', 'Earth shades the Moon', 'Solar eclipse', 'Moon blocks sunlight'),
    branch('paraphrase', 'Horizon',
      'Sunrise', 'Dawn in the east', 'Sunset', 'Dusk in the west')),
  board('Band rehearsal',
    branch('crossBranch', 'Instruments',
      'Snare drum', 'Tune snare', 'Double bass', 'Polish bass'),
    branch('crossBranch', 'Concert',
      'Snare solo', 'Snare drum', 'Bass solo', 'Double bass')),
  board('Museum',
    branch('generic', 'Exhibits', 'Notes', 'Pending', 'Notes', 'Pending'),
    branch('generic', 'Events', 'To do', 'Review', 'To do', 'Review later')),
  board('Two-party trade',
    branch('oppositeRole', 'Auction',
      'Dealer buys', 'Collector sold lamp', 'Collector buys', 'Dealer sold lamp'),
    branch('oppositeRole', 'Library',
      'East lends', 'West borrowed atlas', 'West lends', 'East borrowed atlas')),
  board('Gardening',
    branch('benignNegation', 'Beds',
      'Rose garden', 'No mulch on rose beds', 'Fern pots', 'No sun on fern pots'),
    branch('oneClue', 'Harvest',
      'Tomatoes', 'Tomatoes before noon', 'Berries', 'Pick the strawberries')),
];

// New constructions chosen after the first run to stress the same rules.
// These are deliberately adversarial, not another blind evaluation.
const stress = [
  board('Language workshop',
    branch('passive', 'Tracking',
      'Fox follows cub', 'Cub followed by fox', 'Cub follows fox', 'Fox followed by cub'),
    branch('passive', 'Portraits',
      'Painter draws poet', 'Poet drawn by painter', 'Poet draws painter', 'Painter drawn by poet')),
  board('Camp packing',
    branch('exclusion', 'Pick one fabric',
      'Choose wool', 'Skip silk', 'Choose silk', 'Skip wool'),
    branch('exclusion', 'Pick one snack',
      'Pack plums', 'Leave pears behind', 'Pack pears', 'Leave plums behind')),
  board('Picture quiz',
    branch('wordSense', 'Sound or water',
      'Bass guitar', 'Tune the strings', 'River fish', 'Bass in the lake'),
    branch('wordSense', 'Nature or work',
      'Crane habitat', 'Birds among reeds', 'Building site', 'Crane lifts beams')),
  board('Equipment list',
    branch('punctuation', 'Shipping',
      'Name tag', 'NAME-TAG on top', 'Gift wrap', 'Gift/wrap order'),
    branch('punctuation', 'Charging',
      'USB cable', 'USB_cable tangled', 'Power strip', 'POWER.STRIP ready')),
];

// Two equally defensible intentions for exactly the same visible text.
// Pair by shift (or colour), or cross the details to pair by district (or size).
const ambiguity = board('Delivery plan',
  branch('ambiguous', 'Couriers',
    'Morning east', 'Morning west', 'Evening west', 'Evening east'),
  branch('ambiguous', 'Boxes',
    'Blue small', 'Blue large', 'Red large', 'Red small'));

module.exports = { development, unseenTopics, stress, ambiguity };
