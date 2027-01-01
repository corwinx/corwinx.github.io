(function (global) {
  'use strict';

  var KC = global.KC = global.KC || {};

  /*
   * Each scenario:
   * - id: unique string
   * - role: 'peasant'|'noble'|'bishop'|'merchant'|'mason'|'captain'|'stranger'
   * - title: crisp 13th-century heading
   * - seasons: optional array e.g. ['Winter'] or ['Autumn']
   * - folklore: true if only active in Folklore Mode
   * - chain: optional chain id (chain stage 2/3 are queued via delayed events, not randomly drawn)
   * - stage: 1 | 2 | 3
   * - text: string or function(state, courtier) -> string
   * - choices: [{ label, hints: ['+Gold', '-Morale', ...], reaction: 'good'|'warn'|'bad'|'neutral',
   *              effects: { gold, food, stone, timber, manpower, morale, loyalty, favor, masonryBoost },
   *              memory: { role, key, val },
   *              setFlag: { key, val },
   *              queue: { id, delayMin, delayMax },
   *              log: string }]
   */

  var HISTORICAL_POOL = [
    // --- PEASANT DISPUTES & HARVEST ---
    {
      id: 'mill_monopoly',
      role: 'peasant',
      title: 'The Hand-Mill Ban',
      text: 'The bailiff has smashed twelve cottage querns to force the shire to pay toll at your watermill. The cottars grind rye between flat stones by night and curse your steward.',
      choices: [
        {
          label: 'Enforce the Crown Mill Monopoly',
          hints: ['+55 Gold', '-8 Morale', '+4 Loyalty'],
          reaction: 'warn',
          effects: { gold: 55, morale: -8, loyalty: 4 },
          memory: { role: 'peasant', key: 'harshTax', val: true },
          log: 'Enforced the royal mill toll; coins rose while cottages grumbled.'
        },
        {
          label: 'Allow Hand-Querns for a Modest Hearth Fee',
          hints: ['+20 Gold', '+5 Morale'],
          reaction: 'good',
          effects: { gold: 20, morale: 5 },
          log: 'Permitted village hand-querns at a penny a hearth.'
        },
        {
          label: 'Abolish the Mill Toll for One Year',
          hints: ['-20 Gold', '+11 Morale', '-4 Loyalty'],
          reaction: 'good',
          effects: { gold: -20, morale: 11, loyalty: -4 },
          memory: { role: 'peasant', key: 'kindLord', val: true },
          log: 'Suspended mill tolls; the shire sang your name at market.'
        }
      ]
    },
    {
      id: 'commons_enclosure',
      role: 'noble',
      title: 'Sheep on the Commons',
      text: 'Two barons have fenced off the eastern meadow for wool flocks. Forty peasant families now have nowhere to graze their milk-cows.',
      choices: [
        {
          label: 'Side with the Barons for a Wool Tithe',
          hints: ['+70 Gold', '+8 Loyalty', '-10 Morale'],
          reaction: 'warn',
          effects: { gold: 70, loyalty: 8, morale: -10 },
          log: 'Upheld baronial pasture enclosures in exchange for wool coin.'
        },
        {
          label: 'Tear Down the Fences by Writ',
          hints: ['+9 Morale', '-9 Loyalty', '+25 Food'],
          reaction: 'good',
          effects: { morale: 9, loyalty: -9, food: 25 },
          log: 'Restored common grazing lands over baronial protest.'
        },
        {
          label: 'Split the Meadow & Tax Both Halves',
          hints: ['+30 Gold', '-2 Loyalty', '-2 Morale'],
          reaction: 'neutral',
          effects: { gold: 30, loyalty: -2, morale: -2 },
          log: 'Partitioned the disputed meadow; neither estate cheered, neither rioted.'
        }
      ]
    },
    {
      id: 'poachers_venison',
      role: 'captain',
      title: 'Venison in the Snow',
      seasons: ['Winter', 'Autumn'],
      text: 'Forest wardens caught three cottars dressing a stag in the royal chase. By law they lose a hand, yet their hamlet has no salted pork left.',
      choices: [
        {
          label: 'Exact the Forest Law in Full',
          hints: ['+7 Loyalty', '-9 Morale', '+15 Food'],
          reaction: 'bad',
          effects: { loyalty: 7, morale: -9, food: 15 },
          log: 'Enforced Forest Law harshly on the poachers.'
        },
        {
          label: 'Sentence Them to Quarry Labor',
          hints: ['+24 Stone', '-3 Morale'],
          reaction: 'neutral',
          effects: { stone: 24, morale: -3 },
          log: 'Put the captured poachers to haul limestone for the curtain walls.'
        },
        {
          label: 'Pardon Them & Distribute Venison',
          hints: ['+9 Morale', '-6 Loyalty', '+10 Food'],
          reaction: 'good',
          effects: { morale: 9, loyalty: -6, food: 10 },
          log: 'Mercifully pardoned the starving poachers.'
        }
      ]
    },
    {
      id: 'granary_weevils',
      role: 'peasant',
      title: 'Weevils in the Lower Bin',
      text: 'Dampness from the river fog has spoiled a third of the lower barley bin. The reeve asks whether to burn the foul grain or bake it into coarse garrison bread.',
      choices: [
        {
          label: 'Burn the Spoiled Grain & Buy Fresh Rye',
          hints: ['-55 Gold', '-25 Food', '+5 Morale'],
          reaction: 'good',
          effects: { gold: -55, food: -25, morale: 5 },
          log: 'Destroyed the weevil-ridden barley and imported clean rye.'
        },
        {
          label: 'Bake It Into Garrison Hardtack',
          hints: ['-10 Food', '-8 Morale', '?Delayed Risk'],
          reaction: 'warn',
          effects: { food: -10, morale: -8 },
          queue: { id: 'flux_outbreak', delayMin: 2, delayMax: 3 },
          log: 'Ordered the damp barley milled into dark rations.'
        },
        {
          label: 'Feed It to Swine & Repair Timber Floors',
          hints: ['-35 Food', '-12 Timber', '+3 Morale'],
          reaction: 'neutral',
          effects: { food: -35, timber: -12, morale: 3 },
          log: 'Salvaged the bin floors with oak planking and fed bad grain to pigs.'
        }
      ]
    },
    {
      id: 'flux_outbreak',
      role: 'captain',
      chain: 'hidden_flux',
      stage: 2,
      title: 'Camp Flux in the Barracks',
      text: 'Men who ate the sour hardtack are doubled over in the guardhouse. Half the watch cannot stand a full shift.',
      choices: [
        {
          label: 'Summon Monastic Apothecaries',
          hints: ['-45 Gold', '+4 Favor', '-3 Manpower'],
          reaction: 'good',
          effects: { gold: -45, favor: 4, manpower: -3 },
          log: 'Monk apothecaries checked the barracks flux before it spread.'
        },
        {
          label: 'Quarantine & Sweat It Out',
          hints: ['-9 Manpower', '-6 Morale'],
          reaction: 'bad',
          effects: { manpower: -9, morale: -6 },
          log: 'Quarantined the sick watchmen; nine men were lost to the flux.'
        }
      ]
    },
    {
      id: 'bridge_collapse',
      role: 'merchant',
      title: 'The Sunken Ford Bridge',
      seasons: ['Spring', 'Autumn'],
      text: 'High water tore out two piers of the south market bridge. Wool carts are backed up half a league along the muddy verge.',
      choices: [
        {
          label: 'Rebuild in Dressed Stone',
          hints: ['-40 Gold', '-20 Stone', '-10 Timber', '+55 Gold later', '?Delayed'],
          reaction: 'good',
          effects: { gold: -40, stone: -20, timber: -10, morale: 4 },
          queue: { id: 'stone_bridge_boom', delayMin: 3, delayMax: 4 },
          log: 'Commissioned a permanent stone bridge over the south ford.'
        },
        {
          label: 'Patch with Quick Timber Planks',
          hints: ['-14 Timber', '+20 Gold'],
          reaction: 'neutral',
          effects: { timber: -14, gold: 20 },
          log: 'Cobbled together a timber bridge to keep market tolls flowing.'
        },
        {
          label: 'Levy Emergency Ferry Tolls',
          hints: ['+45 Gold', '-6 Morale'],
          reaction: 'warn',
          effects: { gold: 45, morale: -6 },
          log: 'Profited from stranded merchants via crown ferries.'
        }
      ]
    },
    {
      id: 'stone_bridge_boom',
      role: 'merchant',
      chain: 'bridge_chain',
      stage: 2,
      title: 'Caravans Cross the New Bridge',
      text: 'Flemish cloth wagons now take your stone bridge rather than the rival toll road. The guildmaster lays a heavy purse of silver pennies on your table.',
      choices: [
        {
          label: 'Claim the Crown Customs Share',
          hints: ['+115 Gold', '+4 Morale'],
          reaction: 'good',
          effects: { gold: 115, morale: 4 },
          log: 'New stone bridge drew booming caravan tolls (+115 Gold).'
        },
        {
          label: 'Reinvest in Quarry Carts',
          hints: ['+55 Gold', '+32 Stone'],
          reaction: 'good',
          effects: { gold: 55, stone: 32 },
          log: 'Used bridge tolls to fund heavy quarry haulage.'
        }
      ]
    },
    // --- CHURCH & PAPAL DEMANDS ---
    {
      id: 'sanctuary_fugitive',
      role: 'bishop',
      title: 'Sanctuary at the High Altar',
      text: 'A knight accused of murdering your tax bailiff has clutched the bronze ring of the abbey door and claimed Sanctuary. Your captain awaits orders outside.',
      choices: [
        {
          label: 'Respect Sanctuary & Let Him Abjure the Realm',
          hints: ['+10 Favor', '-7 Loyalty'],
          reaction: 'good',
          effects: { favor: 10, loyalty: -7 },
          log: 'Honored Church sanctuary; the killer fled overseas in sackcloth.'
        },
        {
          label: 'Drag Him Out in Irons',
          hints: ['-16 Favor', '+9 Loyalty', '+30 Gold'],
          reaction: 'bad',
          effects: { favor: -16, loyalty: 9, gold: 30 },
          memory: { role: 'bishop', key: 'violatedChurch', val: true },
          log: 'Broke sanctuary to hang the bailiff’s killer; the Papal State took dark note.'
        },
        {
          label: 'Starve Him Out at the Churchyard Gate',
          hints: ['-5 Favor', '+3 Loyalty'],
          reaction: 'warn',
          effects: { favor: -5, loyalty: 3 },
          log: 'Watched the abbey doors until the fugitive surrendered at dawn.'
        }
      ]
    },
    {
      id: 'papal_peter_pence',
      role: 'bishop',
      title: 'Legate Demands Peter’s Pence',
      text: function (state, courtier) {
        var extra = courtier.memory.violatedChurch
          ? ' He reminds you coldly that the Pope has not forgotten your past impiety.'
          : '';
        return 'A Roman collector arrives with sealed parchment demanding an extraordinary hearth-tax to fund the Pope’s Italian wars.' + extra;
      },
      choices: [
        {
          label: 'Pay from the Royal Treasury',
          hints: ['-85 Gold', '+12 Favor'],
          reaction: 'good',
          effects: { gold: -85, favor: 12 },
          log: 'Paid Peter’s Pence directly from the crown chest.'
        },
        {
          label: 'Collect It from the Shires',
          hints: ['+8 Favor', '-10 Morale'],
          reaction: 'warn',
          effects: { favor: 8, morale: -10 },
          log: 'Collected the Papal levy from peasant hearths.'
        },
        {
          label: 'Refuse & Send the Legate Packing',
          hints: ['-14 Favor', '+6 Loyalty', '+4 Morale'],
          reaction: 'bad',
          effects: { favor: -14, loyalty: 6, morale: 4 },
          memory: { role: 'bishop', key: 'violatedChurch', val: true },
          log: 'Refused the Papal State’s extraordinary tax.'
        }
      ]
    },
    {
      id: 'abbey_boundary',
      role: 'bishop',
      title: 'The Abbot’s Boundary Stones',
      text: 'The monastery claims forty acres of your best timberland under a faded charter signed by your grandfather. Their monks have already felled ten oaks.',
      choices: [
        {
          label: 'Confirm the Abbey Charter',
          hints: ['-22 Timber', '+11 Favor'],
          reaction: 'good',
          effects: { timber: -22, favor: 11 },
          log: 'Confirmed the monastery’s claim to the oak copse.'
        },
        {
          label: 'Confiscate the Timber & Fine the Abbot',
          hints: ['+32 Timber', '+45 Gold', '-15 Favor'],
          reaction: 'bad',
          effects: { timber: 32, gold: 45, favor: -15 },
          memory: { role: 'bishop', key: 'seizedAbbey', val: true },
          log: 'Seized the disputed oak woods from the abbey.'
        },
        {
          label: 'Buy Out the Claim Quietly',
          hints: ['-40 Gold', '+20 Timber', '+3 Favor'],
          reaction: 'neutral',
          effects: { gold: -40, timber: 20, favor: 3 },
          log: 'Purchased clear title to the monastery copse.'
        }
      ]
    },
    {
      id: 'visiting_relic_procession',
      role: 'bishop',
      title: 'Procession of Saint Cuthbert’s Mantle',
      seasons: ['Spring', 'Summer'],
      text: 'Pilgrims stream into the valley bearing a venerated banner of Saint Cuthbert. Innkeepers cheer and sick villagers line the road.',
      choices: [
        {
          label: 'Sponsor a Feast & Wax Candles',
          hints: ['-35 Gold', '-20 Food', '+10 Favor', '+8 Morale'],
          reaction: 'good',
          effects: { gold: -35, food: -20, favor: 10, morale: 8 },
          log: 'Hosted the relic procession in splendor; faith and cheer swelled.'
        },
        {
          label: 'Tax the Pilgrim Stalls Gently',
          hints: ['+60 Gold', '+3 Morale', '-2 Favor'],
          reaction: 'neutral',
          effects: { gold: 60, morale: 3, favor: -2 },
          log: 'Collected modest market dues from the pilgrim fair.'
        }
      ]
    },
    {
      id: 'simony_offer',
      role: 'noble',
      title: 'A Vacant Deanery',
      text: 'The old dean has died. Baron Humphrey offers 110 Gold to see his worldly nephew installed in the parish benefice.',
      choices: [
        {
          label: 'Accept the Baron’s Purse',
          hints: ['+110 Gold', '+6 Loyalty', '-12 Favor'],
          reaction: 'warn',
          effects: { gold: 110, loyalty: 6, favor: -12 },
          log: 'Sold the vacant deanery to Baron Humphrey’s nephew.'
        },
        {
          label: 'Let the Bishop Appoint a Scholar',
          hints: ['+10 Favor', '-5 Loyalty'],
          reaction: 'good',
          effects: { favor: 10, loyalty: -5 },
          log: 'Refused simony and honored canonical election.'
        }
      ]
    },
    // --- CASTLE MASONRY & QUARRY ---
    {
      id: 'scaffolding_accident',
      role: 'mason',
      title: 'Collapsed Crane-Hoist',
      text: function (state, courtier) {
        var grudge = courtier.memory.stiffedMason
          ? ' Master Mason glares at you: "Had you paid fair wages before, seasoned men would have checked that hemp!"'
          : '';
        return 'A frayed hoist rope snapped on the high timber frame, dropping a keystone and injuring four stonecutters.' + grudge;
      },
      choices: [
        {
          label: 'Pay Widows’ Relief & Buy Hemp Rope',
          hints: ['-45 Gold', '+6 Morale', '+18 Build Progress'],
          reaction: 'good',
          effects: { gold: -45, morale: 6, masonryBoost: 18 },
          log: 'Compensated injured masons and replaced worn tackle.'
        },
        {
          label: 'Dock the Foreman’s Pay & Push On',
          hints: ['-6 Morale', '-2 Manpower', '+8 Build Progress'],
          reaction: 'bad',
          effects: { morale: -6, manpower: -2, masonryBoost: 8 },
          memory: { role: 'mason', key: 'stiffedMason', val: true },
          log: 'Fined the crane foreman and drove the quarrymen back to work.'
        },
        {
          label: 'Halt Work for a Day of Inspection',
          hints: ['-10 Timber', '+3 Morale'],
          reaction: 'neutral',
          effects: { timber: -10, morale: 3 },
          log: 'Inspected every crane beam before resuming masonry.'
        }
      ]
    },
    {
      id: 'italian_architect',
      role: 'mason',
      title: 'Master from Savoy',
      text: 'A Savoyard master of fortifications offers his vaulted-mortar recipe and plumb-plans—for a steep retainer.',
      choices: [
        {
          label: 'Hire the Savoyard Master',
          hints: ['-95 Gold', '+38 Build Progress', '+25 Stone'],
          reaction: 'good',
          effects: { gold: -95, masonryBoost: 38, stone: 25 },
          log: 'Engaged a Savoyard master; stonework leaped ahead.'
        },
        {
          label: 'Purchase Only His Limestone Charts',
          hints: ['-35 Gold', '+22 Stone'],
          reaction: 'good',
          effects: { gold: -35, stone: 22 },
          log: 'Bought Savoyard quarry surveys.'
        },
        {
          label: 'Trust Local English Hands',
          hints: ['+4 Morale', '+10 Build Progress'],
          reaction: 'neutral',
          effects: { morale: 4, masonryBoost: 10 },
          log: 'Kept faith with local master masons.'
        }
      ]
    },
    {
      id: 'lime_kiln_boom',
      role: 'mason',
      title: 'Hot-Mixed Quicklime',
      text: 'Your lime-burners have uncovered a clean chalk seam. Burning it fresh will speed wall-laying, though it drinks oak charcoal.',
      choices: [
        {
          label: 'Fire the Kilns Round the Clock',
          hints: ['-18 Timber', '+28 Stone', '+20 Build Progress'],
          reaction: 'good',
          effects: { timber: -18, stone: 28, masonryBoost: 20 },
          log: 'Fired hot lime kilns, yielding fine mortar and dressed ashlar.'
        },
        {
          label: 'Sell the Surplus Chalk to Merchants',
          hints: ['+65 Gold'],
          reaction: 'neutral',
          effects: { gold: 65 },
          log: 'Sold white chalk loads downriver for silver.'
        }
      ]
    },
    {
      id: 'timber_rot',
      role: 'mason',
      title: 'Green Oak Warping',
      text: 'Half the beams hauled from the wet bottoms have split before seasoning. Using them risks sagging floors.',
      choices: [
        {
          label: 'Buy Dry Baltic Pine from the Coast',
          hints: ['-50 Gold', '+28 Timber'],
          reaction: 'good',
          effects: { gold: -50, timber: 28 },
          log: 'Imported dry seasoned pine for castle beams.'
        },
        {
          label: 'Use the Warped Timber Regardless',
          hints: ['+14 Timber', '-4 Loyalty'],
          reaction: 'warn',
          effects: { timber: 14, loyalty: -4 },
          log: 'Built with green oak; knights mocked the creaking joists.'
        }
      ]
    },
    // --- NOBLE INTRIGUE & POLITICS ---
    {
      id: 'baronial_scutage',
      role: 'noble',
      title: 'Shield-Money or Swords',
      text: 'Several minor knights beg to pay scutage silver instead of serving forty days in your garrison.',
      choices: [
        {
          label: 'Take Their Scutage Silver',
          hints: ['+95 Gold', '-5 Manpower', '+5 Loyalty'],
          reaction: 'good',
          effects: { gold: 95, manpower: -5, loyalty: 5 },
          log: 'Accepted scutage silver in lieu of knight-service.'
        },
        {
          label: 'Demand Their Swords on the Wall',
          hints: ['+10 Manpower', '-7 Loyalty'],
          reaction: 'warn',
          effects: { manpower: 10, loyalty: -7 },
          log: 'Held the lesser knights strictly to feudal castle-guard.'
        }
      ]
    },
    {
      id: 'whispered_treason',
      role: 'captain',
      title: 'Sealed Letter in a Saddlebag',
      text: 'Gate sentries intercepted a ciphered note between a domestic baron and a rival marcher lord complaining of your levies.',
      choices: [
        {
          label: 'Arrest the Baron & Seize His Purse',
          hints: ['+80 Gold', '-10 Loyalty', '+4 Morale'],
          reaction: 'warn',
          effects: { gold: 80, loyalty: -10, morale: 4 },
          log: 'Imprisoned a scheming baron and confiscated his silver.'
        },
        {
          label: 'Burn the Note Before Him in Private',
          hints: ['+9 Loyalty', '-20 Gold'],
          reaction: 'good',
          effects: { loyalty: 9, gold: -20 },
          log: 'Showed calculated mercy; the humbled baron swore fresh fealty.'
        },
        {
          label: 'Feed False Troop Counts Back to Him',
          hints: ['+4 Loyalty', '+6 Manpower'],
          reaction: 'good',
          effects: { loyalty: 4, manpower: 6 },
          log: 'Turned the leak into disinformation, bolstering border vigilance.'
        }
      ]
    },
    {
      id: 'noble_duel',
      role: 'noble',
      title: 'Blood-Feud in the Bailey',
      text: 'Two hot-blooded heirs have drawn blades over a hunting hound and demand trial by combat before the throne.',
      choices: [
        {
          label: 'Permit the Duel Under Crown Rules',
          hints: ['+8 Loyalty', '-6 Favor', '-1 Manpower'],
          reaction: 'warn',
          effects: { loyalty: 8, favor: -6, manpower: -1 },
          log: 'Allowed judicial combat; the Pope frowned on shedding Christian blood.'
        },
        {
          label: 'Forbid Bloodshed & Fine Both Houses',
          hints: ['+50 Gold', '+6 Favor', '-6 Loyalty'],
          reaction: 'neutral',
          effects: { gold: 50, favor: 6, loyalty: -6 },
          log: 'Upheld the King’s Peace and fined both quarreling houses.'
        },
        {
          label: 'Assign Them Joint Command of a Border Patrol',
          hints: ['+4 Loyalty', '+4 Morale'],
          reaction: 'good',
          effects: { loyalty: 4, morale: 4 },
          log: 'Forced the feuding heirs to share a watchtower until they made peace.'
        }
      ]
    },
    {
      id: 'royal_hunt',
      role: 'noble',
      title: 'The Autumn Stag Hunt',
      seasons: ['Autumn', 'Summer'],
      text: 'The weather holds crisp and dry. Your bannerets invite you to ride with hounds and falcons through the royal chase.',
      choices: [
        {
          label: 'Host a Grand Hunt & Roast',
          hints: ['-35 Gold', '+40 Food', '+10 Loyalty', '+4 Morale'],
          reaction: 'good',
          effects: { gold: -35, food: 40, loyalty: 10, morale: 4 },
          log: 'The autumn stag hunt filled the larders and warmed baronial hearts.'
        },
        {
          label: 'Send Huntsmen Only; Stay by the Ledger',
          hints: ['+25 Food', '-3 Loyalty'],
          reaction: 'neutral',
          effects: { food: 25, loyalty: -3 },
          log: 'Kept to council business while huntsmen stocked venison.'
        }
      ]
    },
    // --- MERCHANTS, COIN & DEBT ---
    {
      id: 'clipped_silver',
      role: 'merchant',
      title: 'Clipped Pennies at Market',
      text: 'Silver coins circulating in the market have been shaved thin at the rim. Foreign cloth-buyers are refusing local currency.',
      choices: [
        {
          label: 'Remint Honest Coin at Crown Expense',
          hints: ['-60 Gold', '+8 Morale', '+6 Loyalty', '?Delayed Gain'],
          reaction: 'good',
          effects: { gold: -60, morale: 8, loyalty: 6 },
          queue: { id: 'honest_coin_trade', delayMin: 3, delayMax: 4 },
          log: 'Restored sterling weight to the realm’s silver pennies.'
        },
        {
          label: 'Debase Further to Fill the Coffer',
          hints: ['+105 Gold', '-10 Morale', '-6 Loyalty'],
          reaction: 'bad',
          effects: { gold: 105, morale: -10, loyalty: -6 },
          log: 'Quietly diluted the silver alloy for quick coin.'
        }
      ]
    },
    {
      id: 'honest_coin_trade',
      role: 'merchant',
      chain: 'coin_chain',
      stage: 2,
      title: 'Sterling Reputation',
      text: 'Merchants from Bruges and Gascony now seek out your market fairs because your silver rings true.',
      choices: [
        {
          label: 'Collect Prosperous Fair Dues',
          hints: ['+120 Gold', '+5 Morale'],
          reaction: 'good',
          effects: { gold: 120, morale: 5 },
          log: 'Honest coinage drew prosperous foreign trade (+120 Gold).'
        }
      ]
    },
    {
      id: 'guild_charter',
      role: 'merchant',
      title: 'Charter for the Weavers’ Guild',
      text: 'Town weavers offer a handsome lump sum for exclusive rights to dye broadcloth within ten leagues of your keep.',
      choices: [
        {
          label: 'Grant the Guild Monopoly',
          hints: ['+90 Gold', '-5 Morale', '+3 Loyalty'],
          reaction: 'neutral',
          effects: { gold: 90, morale: -5, loyalty: 3 },
          log: 'Sealed a monopoly charter for the town weavers.'
        },
        {
          label: 'Keep the Looms Open to Rural Cottars',
          hints: ['+8 Morale', '+20 Gold'],
          reaction: 'good',
          effects: { morale: 8, gold: 20 },
          log: 'Protected rural weavers from urban monopoly.'
        }
      ]
    },
    {
      id: 'shipwreck_salvage',
      role: 'merchant',
      title: 'Cog Wrecked on the Shoals',
      text: 'A storm drove a Hanseatic merchant cog onto the coastal rocks. Barrels of dried herring, oak pitch, and silver plate wash ashore.',
      choices: [
        {
          label: 'Claim Royal Right of Wreck',
          hints: ['+85 Gold', '+45 Food', '+18 Timber', '-4 Favor'],
          reaction: 'warn',
          effects: { gold: 85, food: 45, timber: 18, favor: -4 },
          log: 'Seized rich cargo from the wrecked cog under Right of Wreck.'
        },
        {
          label: 'Return Salvage to the Surviving Crew',
          hints: ['+30 Gold', '+7 Favor', '+6 Morale'],
          reaction: 'good',
          effects: { gold: 30, favor: 7, morale: 6 },
          log: 'Sheltered the shipwrecked sailors and accepted a grateful gift.'
        }
      ]
    },
    // --- MILITARY, BANDITRY & MERCENARIES ---
    {
      id: 'flemish_crossbowmen',
      role: 'captain',
      title: 'Flemish Crossbow Company',
      text: 'Twenty-four veteran Brabant crossbowmen march up the road seeking seasonal wages. They shoot straight, though they drink deep.',
      choices: [
        {
          label: 'Take Them Into Pay',
          hints: ['-70 Gold', '-20 Food', '+18 Manpower'],
          reaction: 'good',
          effects: { gold: -70, food: -20, manpower: 18 },
          log: 'Hired seasoned Flemish crossbowmen into the garrison.'
        },
        {
          label: 'Turn Them Away at the Gate',
          hints: ['+3 Morale'],
          reaction: 'neutral',
          effects: { morale: 3 },
          log: 'Dismissed the foreign sellswords to keep the shire peaceful.'
        }
      ]
    },
    {
      id: 'deserters_camp',
      role: 'captain',
      title: 'Rival Deserters at the Ford',
      text: 'A dozen starved spearmen who fled a neighboring baron’s levy offer to swear oaths to your banner for hot pottage and boots.',
      choices: [
        {
          label: 'Enlist Them Into Your Levy',
          hints: ['-25 Food', '-15 Gold', '+12 Manpower'],
          reaction: 'good',
          effects: { food: -25, gold: -15, manpower: 12 },
          log: 'Fed and enlisted twelve rival deserters.'
        },
        {
          label: 'Put Them to Digging Moats & Stone',
          hints: ['-15 Food', '+18 Stone', '+6 Manpower'],
          reaction: 'good',
          effects: { food: -15, stone: 18, manpower: 6 },
          log: 'Employed border stragglers on earthworks and masonry.'
        }
      ]
    },
    {
      id: 'cattle_raiders',
      role: 'captain',
      title: 'Border Reivers in the Mist',
      text: 'Mounted moss-troopers crossed the northern burn before dawn and drove off forty head of valley cattle.',
      choices: [
        {
          label: 'Ride Hard in Pursuit',
          hints: ['-4 Manpower', '+45 Food', '+6 Morale', '+4 Loyalty'],
          reaction: 'good',
          effects: { manpower: -4, food: 45, morale: 6, loyalty: 4 },
          log: 'Intercepted the border reivers and recovered the herds.'
        },
        {
          label: 'Fortify the Watch-Beacons Instead',
          hints: ['-15 Timber', '-25 Food', '+12 Build Progress'],
          reaction: 'neutral',
          effects: { timber: -15, food: -25, masonryBoost: 12 },
          log: 'Lost the cattle but raised stout timber watch-beacons.'
        }
      ]
    },
    // --- JOYFUL SEASONAL PACING EVENTS ---
    {
      id: 'summer_tournament',
      role: 'noble',
      title: 'The Grand Midsummer Lists',
      seasons: ['Summer'],
      text: 'Knights from across the marches clamor for a jousting tournament beneath your walls. Tents of scarlet and blue would brighten the meadow.',
      choices: [
        {
          label: 'Sponsor the Grand Tournament',
          hints: ['-65 Gold', '-30 Food', '+12 Loyalty', '+10 Morale', '+6 Manpower'],
          reaction: 'good',
          effects: { gold: -65, food: -30, loyalty: 12, morale: 10, manpower: 6 },
          log: 'Hosted a dazzling Midsummer Tournament; squires flocked to your banner.'
        },
        {
          label: 'Hold a Modest Archery Contest',
          hints: ['-20 Gold', '+7 Morale', '+4 Manpower'],
          reaction: 'good',
          effects: { gold: -20, morale: 7, manpower: 4 },
          log: 'Sponsored a shire longbow contest with silver-tipped arrows as prize.'
        },
        {
          label: 'Forbid Jousts—The Realm Needs Stone',
          hints: ['+14 Stone', '-5 Loyalty'],
          reaction: 'neutral',
          effects: { stone: 14, loyalty: -5 },
          log: 'Cancelled the lists to keep carts hauling stone.'
        }
      ]
    },
    {
      id: 'troubadour_troupe',
      role: 'peasant',
      title: 'Troubadours from Aquitaine',
      seasons: ['Spring', 'Summer', 'Autumn'],
      text: 'Lute-players, jugglers, and a sharp-tongued chronicler ask shelter in your great hall, promising ballads that will echo from York to the Papal State.',
      choices: [
        {
          label: 'Feast Them & Commission a Song of Your House',
          hints: ['-30 Gold', '-15 Food', '+9 Morale', '+6 Loyalty', '+4 Favor'],
          reaction: 'good',
          effects: { gold: -30, food: -15, morale: 9, loyalty: 6, favor: 4 },
          log: 'Aquitaine troubadours sang the glory of your keep across the marches.'
        },
        {
          label: 'Let Them Perform for Copper Pennies in the Yard',
          hints: ['+6 Morale'],
          reaction: 'good',
          effects: { morale: 6 },
          log: 'Minstrels lifted peasant spirits in the bailey.'
        }
      ]
    },
    {
      id: 'spring_maypole_fair',
      role: 'peasant',
      title: 'The Beltane Maypole Fair',
      seasons: ['Spring'],
      text: 'After the long frost, villagers have raised a birch maypole on the green and brewed fresh ale. They ask your blessing to open three days of market.',
      choices: [
        {
          label: 'Grant Tax-Free Fair Days',
          hints: ['+11 Morale', '+20 Food', '+4 Manpower'],
          reaction: 'good',
          effects: { morale: 11, food: 20, manpower: 4 },
          log: 'Opened a joyous tax-free Spring Fair.'
        },
        {
          label: 'Collect Normal Stall Dues',
          hints: ['+50 Gold', '+4 Morale'],
          reaction: 'good',
          effects: { gold: 50, morale: 4 },
          log: 'The Spring Fair brought bright coin and warm spirits.'
        }
      ]
    },
    {
      id: 'autumn_harvest_ale',
      role: 'peasant',
      title: 'Harvest Home Ale-Feast',
      seasons: ['Autumn'],
      text: 'The last sheaf is carted from the river flats. The cottars bring a garlanded loaf and ask for barrels of small ale from the cellars.',
      choices: [
        {
          label: 'Roll Out the Barrels!',
          hints: ['-25 Gold', '+10 Morale', '+35 Food'],
          reaction: 'good',
          effects: { gold: -25, morale: 10, food: 35 },
          log: 'Celebrated Harvest Home with ale and fresh loaves.'
        },
        {
          label: 'Bless the Sheaf & Store Every Bushel',
          hints: ['+45 Food', '+2 Favor'],
          reaction: 'good',
          effects: { food: 45, favor: 2 },
          log: 'Blessed the final harvest cart and filled the granaries.'
        }
      ]
    },
    {
      id: 'winter_yule_log',
      role: 'noble',
      title: 'The Yule Hearth & Alms',
      seasons: ['Winter'],
      text: 'Snow piles against the barbican. Custom calls for a roaring Yule log in the hall and white bread alms at the postern gate.',
      choices: [
        {
          label: 'Keep Generous Yule Hospitality',
          hints: ['-35 Gold', '-20 Food', '+9 Morale', '+7 Loyalty', '+6 Favor'],
          reaction: 'good',
          effects: { gold: -35, food: -20, morale: 9, loyalty: 7, favor: 6 },
          log: 'Kept a warm Yule court; lords, priests, and commons blessed the hearth.'
        },
        {
          label: 'Observe Quiet Penance & Save Grain',
          hints: ['+4 Favor', '-5 Morale', '-3 Loyalty'],
          reaction: 'neutral',
          effects: { favor: 4, morale: -5, loyalty: -3 },
          log: 'Kept a frugal winter Yule to stretch the larder.'
        }
      ]
    },
    {
      id: 'winter_refugees',
      role: 'peasant',
      title: 'Frostbitten Wayfarers',
      seasons: ['Winter'],
      text: 'Thirty ragged families from a burned border hamlet huddle outside your gatehouse in driving sleet, begging shelter until thaw.',
      choices: [
        {
          label: 'Open the Bailey & Share Grain',
          hints: ['-40 Food', '+10 Manpower', '+8 Morale', '+7 Favor'],
          reaction: 'good',
          effects: { food: -40, manpower: 10, morale: 8, favor: 7 },
          log: 'Sheltered winter refugees; strong hands joined your shire.'
        },
        {
          label: 'Give Them Loaves & Point Them South',
          hints: ['-15 Food', '+3 Favor'],
          reaction: 'neutral',
          effects: { food: -15, favor: 3 },
          log: 'Gave bread to the wayfarers without crowding the keep.'
        },
        {
          label: 'Bar the Portcullis—Winter Is Lean',
          hints: ['-8 Morale', '-7 Favor'],
          reaction: 'bad',
          effects: { morale: -8, favor: -7 },
          log: 'Turned away freezing wayfarers from the castle gate.'
        }
      ]
    },
    {
      id: 'travelling_monk_scribe',
      role: 'bishop',
      title: 'An Illuminated Chronicle',
      text: 'A Benedictine scribe offers to illuminate a parchment history of your reign in gold leaf and lapis, sending a copy to the Papal Curia.',
      choices: [
        {
          label: 'Commission the Chronicle',
          hints: ['-50 Gold', '+9 Favor', '+5 Loyalty'],
          reaction: 'good',
          effects: { gold: -50, favor: 9, loyalty: 5 },
          log: 'Commissioned an illuminated chronicle for the Papal State and court.'
        },
        {
          label: 'Decline—Stone Speaks Louder Than Ink',
          hints: ['+12 Stone'],
          reaction: 'neutral',
          effects: { stone: 12 },
          log: 'Declined the scribe and bought ashlar blocks instead.'
        }
      ]
    },
    {
      id: 'salt_shortage',
      role: 'merchant',
      title: 'Dearth of Bay Salt',
      seasons: ['Autumn', 'Winter'],
      text: 'Without sea-salt to cure autumn pork, meat will spoil before Midwinter. A coastal factor offers three wagons at double the usual rate.',
      choices: [
        {
          label: 'Pay the Steep Salt Price',
          hints: ['-60 Gold', '+70 Food'],
          reaction: 'good',
          effects: { gold: -60, food: 70 },
          log: 'Bought costly sea-salt and preserved the winter larder.'
        },
        {
          label: 'Smoke the Meat Over Oak Hearths Instead',
          hints: ['-18 Timber', '+40 Food'],
          reaction: 'neutral',
          effects: { timber: -18, food: 40 },
          log: 'Smoked the autumn slaughter with oak logs.'
        }
      ]
    },
    {
      id: 'ward_marriage',
      role: 'noble',
      title: 'A Wealthy Ward’s Dowry',
      text: 'Two baronial houses bid for the hand of a landed orphan under your royal wardship. One brings silver, the other brings seasoned knights.',
      choices: [
        {
          label: 'Grant the Match for Silver Coin',
          hints: ['+110 Gold', '+4 Loyalty'],
          reaction: 'good',
          effects: { gold: 110, loyalty: 4 },
          log: 'Awarded the royal wardship for a rich dowry fee.'
        },
        {
          label: 'Award the Match to the Martial House',
          hints: ['+14 Manpower', '+6 Loyalty'],
          reaction: 'good',
          effects: { manpower: 14, loyalty: 6 },
          log: 'Allied the wardship with a martial knightly family.'
        },
        {
          label: 'Let the Lady Choose Her Own Husband',
          hints: ['+6 Favor', '+6 Morale', '-4 Loyalty'],
          reaction: 'good',
          effects: { favor: 6, morale: 6, loyalty: -4 },
          log: 'Honored canonical consent; the Church applauded your restraint.'
        }
      ]
    },
    {
      id: 'charcoal_burners',
      role: 'mason',
      title: 'Iron Smelters in the Wood',
      text: 'Armourers seek permission to fell deadwood for bloomery charcoal to forge steel arrowheads and gate hinges.',
      choices: [
        {
          label: 'Grant Timber Rights for Steel Arms',
          hints: ['-16 Timber', '+10 Manpower', '+10 Build Progress'],
          reaction: 'good',
          effects: { timber: -16, manpower: 10, masonryBoost: 10 },
          log: 'Forged iron portcullis chains and steel bodkins.'
        },
        {
          label: 'Charge Stumpage Fees Only',
          hints: ['+55 Gold'],
          reaction: 'neutral',
          effects: { gold: 55 },
          log: 'Collected forest stumpage silver from the charcoal-burners.'
        }
      ]
    },
    {
      id: 'market_fire',
      role: 'peasant',
      title: 'Blaze in the Thatch Row',
      seasons: ['Summer', 'Autumn'],
      text: 'A baker’s chimney sparked a fire along the town stalls. Bucket lines stopped it at the ditch, but twelve stalls lie in ash.',
      choices: [
        {
          label: 'Donate Crown Timber to Rebuild',
          hints: ['-20 Timber', '-20 Gold', '+10 Morale'],
          reaction: 'good',
          effects: { timber: -20, gold: -20, morale: 10 },
          log: 'Rebuilt the burned market stalls with crown timber.'
        },
        {
          label: 'Mandate Stone Chimneys at Guild Cost',
          hints: ['+25 Gold', '-6 Morale'],
          reaction: 'warn',
          effects: { gold: 25, morale: -6 },
          log: 'Fined the baker and ordered townsfolk to fund stone hearths.'
        }
      ]
    },
    {
      id: 'pilgrim_hospital',
      role: 'bishop',
      title: 'Almshouse by the South Road',
      text: 'Hospitaller brothers wish to build a small infirmary outside your walls for fevered travelers and wounded men-at-arms.',
      choices: [
        {
          label: 'Endow the Almshouse',
          hints: ['-45 Gold', '-14 Stone', '+12 Favor', '+7 Morale'],
          reaction: 'good',
          effects: { gold: -45, stone: -14, favor: 12, morale: 7 },
          log: 'Endowed a Hospitaller infirmary by the south gate.'
        },
        {
          label: 'Grant Land Only, No Coin',
          hints: ['+5 Favor', '+3 Morale'],
          reaction: 'neutral',
          effects: { favor: 5, morale: 3 },
          log: 'Deeded a small roadside plot to the Hospitallers.'
        }
      ]
    },
    {
      id: 'rogue_tax_collector',
      role: 'peasant',
      title: 'The Fat Bailiff’s Double Ledger',
      text: 'Peasants lay before you two tally sticks: your sheriff has been collecting a third more wheat than he records in your granary.',
      choices: [
        {
          label: 'Strip Him of Office & Seize His Stash',
          hints: ['+75 Gold', '+35 Food', '+9 Morale', '-4 Loyalty'],
          reaction: 'good',
          effects: { gold: 75, food: 35, morale: 9, loyalty: -4 },
          log: 'Exposed the corrupt bailiff and recovered his stolen silver and grain.'
        },
        {
          label: 'Quietly Split His Purse & Keep Him Useful',
          hints: ['+105 Gold', '-9 Morale'],
          reaction: 'bad',
          effects: { gold: 105, morale: -9 },
          log: 'Overlooked the bailiff’s skimming in return for quiet kickbacks.'
        }
      ]
    },
    {
      id: 'quarry_vein',
      role: 'mason',
      title: 'Vein of White Freestone',
      text: 'Quarrymen digging past a shale fault have struck a rich seam of pale freestone—easy to chisel and hard as iron once weathered.',
      choices: [
        {
          label: 'Haul Every Block to the Keep',
          hints: ['+42 Stone', '+10 Build Progress'],
          reaction: 'good',
          effects: { stone: 42, masonryBoost: 10 },
          log: 'Struck a prime seam of white freestone (+42 Stone).'
        },
        {
          label: 'Donate Finely Carved Blocks to the Cathedral',
          hints: ['+16 Stone', '+12 Favor'],
          reaction: 'good',
          effects: { stone: 16, favor: 12 },
          log: 'Gifted white freestone to the cathedral chapter.'
        }
      ]
    },
    {
      id: 'foreign_envoy_gift',
      role: 'merchant',
      title: 'Gascon Wine Casks',
      text: 'A Gascon vintner arrives with twelve casks of claret, hoping to win lower customs duties on his autumn shipments.',
      choices: [
        {
          label: 'Share the Claret with Your Barons',
          hints: ['+9 Loyalty', '+25 Gold'],
          reaction: 'good',
          effects: { loyalty: 9, gold: 25 },
          log: 'Shared Gascon claret at table; baronial spirits rose.'
        },
        {
          label: 'Auction the Casks to Innkeepers',
          hints: ['+80 Gold', '+3 Morale'],
          reaction: 'good',
          effects: { gold: 80, morale: 3 },
          log: 'Auctioned imported Gascon claret for a tidy profit.'
        }
      ]
    },
    {
      id: 'garrison_drill',
      role: 'captain',
      title: 'Archery Butts Every Sunday',
      text: 'Your captain urges a proclamation requiring every able yeomen to practice longbow shooting after Sunday Mass instead of dice.',
      choices: [
        {
          label: 'Proclaim the Archery Statute',
          hints: ['-20 Gold', '+14 Manpower', '-3 Morale'],
          reaction: 'good',
          effects: { gold: -20, manpower: 14, morale: -3 },
          log: 'Mandated Sunday archery butts across every parish.'
        },
        {
          label: 'Offer Silver Prizes Instead of Compulsion',
          hints: ['-45 Gold', '+10 Manpower', '+6 Morale'],
          reaction: 'good',
          effects: { gold: -45, manpower: 10, morale: 6 },
          log: 'Sponsored parish bow prizes; yeomen trained eagerly.'
        }
      ]
    },
    {
      id: 'wool_smugglers',
      role: 'captain',
      title: 'Night Boats on the Estuary',
      text: 'Coast watchers spotted untaxed wool sacks being loaded onto Flemish skiffs under a moonless tide.',
      choices: [
        {
          label: 'Seize the Wool & Hang the Ringleader',
          hints: ['+95 Gold', '+4 Loyalty', '-5 Morale'],
          reaction: 'warn',
          effects: { gold: 95, loyalty: 4, morale: -5 },
          log: 'Broke up the wool-smuggling cove and seized the bales.'
        },
        {
          label: 'Confiscate Half & Recruit the Sailors as Scouts',
          hints: ['+45 Gold', '+8 Manpower'],
          reaction: 'good',
          effects: { gold: 45, manpower: 8 },
          log: 'Turned coastal smugglers into crown scouts.'
        }
      ]
    },

    // =========================================================================
    // 8 MULTI-PART BRANCHING EVENT CHAINS (Stage 1 drawn from pool; 2 & 3 queued)
    // =========================================================================

    // CHAIN 1: THE QUARRYMAN'S BROTHERHOOD
    {
      id: 'chain_quarry_1',
      role: 'mason',
      chain: 'quarry_brotherhood',
      stage: 1,
      title: 'The Quarryman’s Brotherhood (I)',
      text: 'Stonecutters have laid down their mallets at the pit, swearing a secret lodge oath until wages rise by a penny a day.',
      choices: [
        {
          label: 'Grant Their Lodge Charter & Fair Wage',
          hints: ['-55 Gold', '+8 Morale', '+18 Stone', '?Branching Chain'],
          reaction: 'good',
          effects: { gold: -55, morale: 8, stone: 18 },
          setFlag: { key: 'quarry_charter', val: 'granted' },
          queue: { id: 'chain_quarry_2a', delayMin: 2, delayMax: 4 },
          log: 'Recognized the Quarrymen’s Brotherhood with fair coin.'
        },
        {
          label: 'Send Spearmen to Break the Strike',
          hints: ['+24 Stone', '-10 Morale', '?Branching Chain'],
          reaction: 'bad',
          effects: { stone: 24, morale: -10 },
          memory: { role: 'mason', key: 'stiffedMason', val: true },
          setFlag: { key: 'quarry_charter', val: 'crushed' },
          queue: { id: 'chain_quarry_2b', delayMin: 2, delayMax: 4 },
          log: 'Crushed the quarry strike with armed men.'
        }
      ]
    },
    {
      id: 'chain_quarry_2a',
      role: 'mason',
      chain: 'quarry_brotherhood',
      stage: 2,
      title: 'Master-Apprentices Arrive (II)',
      text: 'Word of your honest lodge charter has drawn journeymen stonecutters from across the shire. They offer to carve a grand ribbed vault for your keep.',
      choices: [
        {
          label: 'Sponsor Their Guild Hall in the Yard',
          hints: ['-35 Gold', '+30 Stone', '+28 Build Progress', '?Chain Continues'],
          reaction: 'good',
          effects: { gold: -35, stone: 30, masonryBoost: 28 },
          queue: { id: 'chain_quarry_3a', delayMin: 3, delayMax: 5 },
          log: 'Sponsored the brotherhood’s guild hall; stonework soared.'
        },
        {
          label: 'Keep Them Focused on Curtain Walls',
          hints: ['+22 Stone', '+18 Build Progress'],
          reaction: 'good',
          effects: { stone: 22, masonryBoost: 18 },
          log: 'Assigned the new journeymen straight to wall battlements.'
        }
      ]
    },
    {
      id: 'chain_quarry_3a',
      role: 'mason',
      chain: 'quarry_brotherhood',
      stage: 3,
      title: 'The Brotherhood’s Masterwork (III)',
      text: 'In gratitude for your steadfast patronage, the Quarrymen’s Brotherhood has cut a flawless ashlar parapet and donated a full season’s quarry surplus to your crown.',
      choices: [
        {
          label: 'Honor the Lodge with a Royal Seal',
          hints: ['+55 Stone', '+40 Build Progress', '+8 Morale', '+5 Loyalty'],
          reaction: 'good',
          effects: { stone: 55, masonryBoost: 40, morale: 8, loyalty: 5 },
          log: 'The Quarrymen’s Brotherhood delivered their royal masterwork!'
        }
      ]
    },
    {
      id: 'chain_quarry_2b',
      role: 'mason',
      chain: 'quarry_brotherhood',
      stage: 2,
      title: 'Shattered Wedges in the Pit (II)',
      text: 'Since you broke their strike, iron wedges have vanished down the quarry shaft and mortar batches have mysteriously soured.',
      choices: [
        {
          label: 'Make Peace & Raise Wages Now',
          hints: ['-65 Gold', '+5 Morale', '?Chain Continues'],
          reaction: 'neutral',
          effects: { gold: -65, morale: 5 },
          queue: { id: 'chain_quarry_3b_peace', delayMin: 2, delayMax: 4 },
          log: 'Settled bitterly with the sullen quarrymen.'
        },
        {
          label: 'Flog the Suspects & Double Guards',
          hints: ['-9 Morale', '-15 Stone', '?Chain Continues'],
          reaction: 'bad',
          effects: { morale: -9, stone: -15 },
          queue: { id: 'chain_quarry_3b_revolt', delayMin: 2, delayMax: 4 },
          log: 'Doubled guards over the hostile quarry pits.'
        }
      ]
    },
    {
      id: 'chain_quarry_3b_peace',
      role: 'mason',
      chain: 'quarry_brotherhood',
      stage: 3,
      title: 'A Grudging Truce in Stone (III)',
      text: 'The stonecutters have resumed steady hauling. No song is sung in the pit, yet the ashlar carts roll once more.',
      choices: [
        {
          label: 'Accept the Truce',
          hints: ['+24 Stone', '+4 Morale'],
          reaction: 'neutral',
          effects: { stone: 24, morale: 4 },
          log: 'Peace returned to the limestone pits.'
        }
      ]
    },
    {
      id: 'chain_quarry_3b_revolt',
      role: 'captain',
      chain: 'quarry_brotherhood',
      stage: 3,
      title: 'Sabotage on the Timber Crane! (III)',
      text: 'Bitter quarrymen cut the anchor ropes in the dead of night, collapsing the main timber gantry and fleeing into the woods.',
      choices: [
        {
          label: 'Salvage the Ruin & Hire New Labor',
          hints: ['-60 Gold', '-20 Timber', '-6 Manpower', '-6 Morale'],
          reaction: 'bad',
          effects: { gold: -60, timber: -20, manpower: -6, morale: -6 },
          log: 'Quarry sabotage ruined the gantry and cost coin, timber, and men.'
        }
      ]
    },

    // CHAIN 2: THE WANDERING RELIQUARY
    {
      id: 'chain_relic_1',
      role: 'stranger',
      chain: 'wandering_reliquary',
      stage: 1,
      title: 'The Casket of Saint Jude (I)',
      text: 'A dusty Dominican pardoner displays a gilded reliquary said to hold the knucklebone of Saint Jude—though your bishop eyes the fresh solder suspiciously.',
      choices: [
        {
          label: 'Buy the Reliquary for Your Chapel',
          hints: ['-70 Gold', '+8 Favor', '+6 Morale', '?Branching Chain'],
          reaction: 'good',
          effects: { gold: -70, favor: 8, morale: 6 },
          setFlag: { key: 'relic_bought', val: true },
          queue: { id: 'chain_relic_2a', delayMin: 3, delayMax: 5 },
          log: 'Purchased the reliquary of Saint Jude for the castle chapel.'
        },
        {
          label: 'Have the Bishop Examine It First',
          hints: ['+5 Favor', '?Branching Chain'],
          reaction: 'neutral',
          effects: { favor: 5 },
          setFlag: { key: 'relic_bought', val: false },
          queue: { id: 'chain_relic_2b', delayMin: 2, delayMax: 4 },
          log: 'Ordered a clerical inquiry into the wandering reliquary.'
        }
      ]
    },
    {
      id: 'chain_relic_2a',
      role: 'bishop',
      chain: 'wandering_reliquary',
      stage: 2,
      title: 'The Papal State Questions the Reliquary (II)',
      text: 'Pilgrims have poured silver into your chapel, yet a sharp-eyed papal auditor claims the knucklebone belongs to a sheep!',
      choices: [
        {
          label: 'Bribe the Auditor to Declare It Genuine',
          hints: ['-65 Gold', '+95 Gold Pilgrims', '?Chain Continues'],
          reaction: 'warn',
          effects: { gold: 30 },
          queue: { id: 'chain_relic_3a_scandal', delayMin: 3, delayMax: 4 },
          log: 'Quietly paid the papal auditor to seal a certificate of authenticity.'
        },
        {
          label: 'Humbly Surrender the Forgery to the Papal State',
          hints: ['+10 Favor', '-5 Morale', '?Chain Continues'],
          reaction: 'good',
          effects: { favor: 10, morale: -5 },
          queue: { id: 'chain_relic_3a_humble', delayMin: 2, delayMax: 4 },
          log: 'Confessed the pardoner’s fraud and handed over the false box.'
        }
      ]
    },
    {
      id: 'chain_relic_3a_scandal',
      role: 'bishop',
      chain: 'wandering_reliquary',
      stage: 3,
      title: 'The Scandal of the Mutton Bone (III)',
      text: 'The drunken pardoner was caught selling three identical "bones of Saint Jude" in Flanders! The Papal State is incandescent over your chapel’s mockery.',
      choices: [
        {
          label: 'Pay Public Penance',
          hints: ['-70 Gold', '-14 Favor', '-6 Morale'],
          reaction: 'bad',
          effects: { gold: -70, favor: -14, morale: -6 },
          log: 'The fake relic scandal damaged your standing with the Pope.'
        }
      ]
    },
    {
      id: 'chain_relic_3a_humble',
      role: 'bishop',
      chain: 'wandering_reliquary',
      stage: 3,
      title: 'Papal Commendation for Piety (III)',
      text: 'The Curia praised your honesty in exposing false pardoners and gifted your chapel an authentic splinter of blessed cedar.',
      choices: [
        {
          label: 'Enshrine the True Gift',
          hints: ['+14 Favor', '+8 Morale', '+40 Gold'],
          reaction: 'good',
          effects: { favor: 14, morale: 8, gold: 40 },
          log: 'The Pope rewarded your integrity with a true blessing (+14 Favor).'
        }
      ]
    },
    {
      id: 'chain_relic_2b',
      role: 'bishop',
      chain: 'wandering_reliquary',
      stage: 2,
      title: 'The Forger Flees by Night (II)',
      text: 'When your bishop demanded wax seals, the pardoner bolted over the ditch, leaving behind a mule-pack of silver bowls and bogus indulgences.',
      choices: [
        {
          label: 'Donate the Seized Silver to the Poor',
          hints: ['+10 Favor', '+9 Morale', '?Chain Continues'],
          reaction: 'good',
          effects: { favor: 10, morale: 9 },
          queue: { id: 'chain_relic_3b', delayMin: 3, delayMax: 4 },
          log: 'Distributed the fraudster’s silver as alms.'
        },
        {
          label: 'Keep the Silver for the Crown',
          hints: ['+85 Gold', '-4 Favor'],
          reaction: 'neutral',
          effects: { gold: 85, favor: -4 },
          log: 'Confiscated the fleeing forger’s silver for the treasury.'
        }
      ]
    },
    {
      id: 'chain_relic_3b',
      role: 'peasant',
      chain: 'wandering_reliquary',
      stage: 3,
      title: 'Blessings of the Alms-Shire (III)',
      text: 'Grateful parishes remember your charity with the forger’s coin and bring voluntary carts of grain and oak to the castle yard.',
      choices: [
        {
          label: 'Accept Their Gratitude',
          hints: ['+45 Food', '+22 Timber', '+6 Favor'],
          reaction: 'good',
          effects: { food: 45, timber: 22, favor: 6 },
          log: 'Grateful villagers delivered grain and oak to the keep.'
        }
      ]
    },

    // CHAIN 3: LADY ELEANOR'S INHERITANCE
    {
      id: 'chain_heiress_1',
      role: 'noble',
      chain: 'heiress_inheritance',
      stage: 1,
      title: 'The Disputed Barony of Westmarch (I)',
      text: 'Old Baron Baldwin died without a son. His sharp-witted daughter claims the fief, while his grasping cousin offers you gold to escheat it to the crown.',
      choices: [
        {
          label: 'Uphold the Daughter’s Rightful Claim',
          hints: ['+10 Loyalty', '+4 Favor', '?Branching Chain'],
          reaction: 'good',
          effects: { loyalty: 10, favor: 4 },
          queue: { id: 'chain_heiress_2a', delayMin: 3, delayMax: 4 },
          log: 'Confirmed the heiress’s succession to the barony.'
        },
        {
          label: 'Seize the Barony’s Treasury for Yourself',
          hints: ['+130 Gold', '-11 Loyalty', '?Branching Chain'],
          reaction: 'warn',
          effects: { gold: 130, loyalty: -11 },
          queue: { id: 'chain_heiress_2b', delayMin: 3, delayMax: 4 },
          log: 'Seized the disputed barony’s chest under crown escheat.'
        }
      ]
    },
    {
      id: 'chain_heiress_2a',
      role: 'noble',
      portraitOverride: './assets/portrait_noble_f.png',
      speakerNameOverride: 'Baroness Eleanor of Westmarch',
      speakerTitleOverride: 'Heiress of Westmarch',
      chain: 'heiress_inheritance',
      stage: 2,
      title: 'The Cousin Raises Sellswords (II)',
      text: 'The spurned cousin has hired hedge-knights to raid the heiress’s manors. She begs your banner for aid.',
      choices: [
        {
          label: 'Dispatch Crown Cavalry to Crush Him',
          hints: ['-5 Manpower', '+10 Loyalty', '?Chain Continues'],
          reaction: 'good',
          effects: { manpower: -5, loyalty: 10 },
          queue: { id: 'chain_heiress_3a', delayMin: 3, delayMax: 4 },
          log: 'Routed the usurping cousin’s hedge-knights.'
        },
        {
          label: 'Leave Her to Fight Her Own Quarrel',
          hints: ['-7 Loyalty'],
          reaction: 'warn',
          effects: { loyalty: -7 },
          log: 'Left the young baroness to defend her manors unaided.'
        }
      ]
    },
    {
      id: 'chain_heiress_3a',
      role: 'noble',
      portraitOverride: './assets/portrait_noble_f.png',
      speakerNameOverride: 'Baroness Eleanor of Westmarch',
      speakerTitleOverride: 'Baroness of Westmarch',
      chain: 'heiress_inheritance',
      stage: 3,
      title: 'Oath of the Staunch Banneret (III)',
      text: 'Secure in her seat, the grateful baroness rides into your courtyard with twenty mailed knights and a chest of feudal relief.',
      choices: [
        {
          label: 'Welcome Her Banner to Your Guard',
          hints: ['+20 Manpower', '+85 Gold', '+10 Loyalty'],
          reaction: 'good',
          effects: { manpower: 20, gold: 85, loyalty: 10 },
          log: 'The loyal baroness brought twenty knights and 85 Gold to your banner!'
        }
      ]
    },
    {
      id: 'chain_heiress_2b',
      role: 'captain',
      chain: 'heiress_inheritance',
      stage: 2,
      title: 'Dagger in the Cloister (II)',
      text: 'Dispossessed retainers of the late Baron Baldwin have formed a secret league. A cupbearer caught poison dust near your wine flagon!',
      choices: [
        {
          label: 'Return Half the Lands to Cool Their Wrath',
          hints: ['-60 Gold', '+8 Loyalty', '?Chain Continues'],
          reaction: 'neutral',
          effects: { gold: -60, loyalty: 8 },
          queue: { id: 'chain_heiress_3b_settled', delayMin: 2, delayMax: 4 },
          log: 'Restored half the disputed manors to end the vendetta.'
        },
        {
          label: 'Hunt Down Every Conspirator',
          hints: ['-30 Gold', '-8 Loyalty', '?Chain Continues'],
          reaction: 'bad',
          effects: { gold: -30, loyalty: -8 },
          queue: { id: 'chain_heiress_3b_blood', delayMin: 2, delayMax: 4 },
          log: 'Purged the dispossessed retainers with iron.'
        }
      ]
    },
    {
      id: 'chain_heiress_3b_settled',
      role: 'noble',
      chain: 'heiress_inheritance',
      stage: 3,
      title: 'Peace Sealed in Parchment (III)',
      text: 'The surviving kin swore an uneasy peace before the bishop. Your wine tastes safe once more.',
      choices: [
        {
          label: 'Seal the Accord',
          hints: ['+6 Loyalty', '+4 Favor'],
          reaction: 'good',
          effects: { loyalty: 6, favor: 4 },
          log: 'Ended the baronial blood-feud through mediated charter.'
        }
      ]
    },
    {
      id: 'chain_heiress_3b_blood',
      role: 'captain',
      chain: 'heiress_inheritance',
      stage: 3,
      title: 'Night Ambush on the Steward (III)',
      text: 'Fugitive kinsmen ambushed your tax train in the birch hollow, burning two wagons and scattering the escort.',
      choices: [
        {
          label: 'Bury the Dead & Absorb the Loss',
          hints: ['-75 Gold', '-6 Manpower', '-6 Loyalty'],
          reaction: 'bad',
          effects: { gold: -75, manpower: -6, loyalty: -6 },
          log: 'The baronial vendetta culminated in a bloody ambush on your tax train.'
        }
      ]
    },

    // CHAIN 4: THE FLORENTINE FACTORS
    {
      id: 'chain_florentine_1',
      role: 'merchant',
      chain: 'florentine_bank',
      stage: 1,
      title: 'Factors of the Bardi House (I)',
      text: 'Silken Florentine bankers seek a royal safe-conduct to open a wool-buying countinghouse in your bailey, promising low tariffs today for deep credit tomorrow.',
      choices: [
        {
          label: 'Grant Royal Safe-Conduct',
          hints: ['+60 Gold', '-4 Morale', '?Branching Chain'],
          reaction: 'good',
          effects: { gold: 60, morale: -4 },
          queue: { id: 'chain_florentine_2a', delayMin: 3, delayMax: 5 },
          log: 'Welcomed Florentine wool factors into the realm.'
        },
        {
          label: 'Tax Their Carts Heavily at the Gate',
          hints: ['+90 Gold', '+4 Morale', '?Branching Chain'],
          reaction: 'warn',
          effects: { gold: 90, morale: 4 },
          queue: { id: 'chain_florentine_2b', delayMin: 3, delayMax: 4 },
          log: 'Squeezed heavy entry customs from the Florentine factors.'
        }
      ]
    },
    {
      id: 'chain_florentine_2a',
      role: 'merchant',
      chain: 'florentine_bank',
      stage: 2,
      title: 'Florentine Wool Venture (II)',
      text: 'The Bardi factors invite the crown to co-invest in a fleet of wool cogs bound for Tuscany. Profit is steep if storms spare the Channel.',
      choices: [
        {
          label: 'Invest 75 Gold in the Venture',
          hints: ['-75 Gold', '?Big Return Later'],
          reaction: 'good',
          effects: { gold: -75 },
          queue: { id: 'chain_florentine_3a', delayMin: 3, delayMax: 4 },
          log: 'Co-invested 75 Gold in the Florentine wool fleet.'
        },
        {
          label: 'Collect Steady Safe-Conduct Fees Instead',
          hints: ['+55 Gold'],
          reaction: 'neutral',
          effects: { gold: 55 },
          log: 'Took safe countinghouse fees without risking royal coin at sea.'
        }
      ]
    },
    {
      id: 'chain_florentine_3a',
      role: 'merchant',
      chain: 'florentine_bank',
      stage: 3,
      title: 'Florentine Florins Pour In (III)',
      text: 'The wool fleet reached Pisa intact! Factor Matteo bows deeply and counts out gleaming gold florins plus seasoned Baltic timber.',
      choices: [
        {
          label: 'Receive the Dividend',
          hints: ['+195 Gold', '+20 Timber', '+4 Loyalty'],
          reaction: 'good',
          effects: { gold: 195, timber: 20, loyalty: 4 },
          log: 'The Tuscan wool venture returned 195 Gold in gleaming florins!'
        }
      ]
    },
    {
      id: 'chain_florentine_2b',
      role: 'merchant',
      chain: 'florentine_bank',
      stage: 2,
      title: 'Lombard Credit Boycott (II)',
      text: 'Stung by your gate tariffs, Italian bankers have steered silk and spice merchants to a rival lord’s port.',
      choices: [
        {
          label: 'Offer an Apology Charter',
          hints: ['-45 Gold', '?Chain Continues'],
          reaction: 'neutral',
          effects: { gold: -45 },
          queue: { id: 'chain_florentine_3b', delayMin: 2, delayMax: 4 },
          log: 'Reconciled with the Lombard banking houses.'
        },
        {
          label: 'Rely on Native Merchants',
          hints: ['+6 Morale', '-30 Gold'],
          reaction: 'warn',
          effects: { morale: 6, gold: -30 },
          log: 'Endured lighter customs while favoring native town guilds.'
        }
      ]
    },
    {
      id: 'chain_florentine_3b',
      role: 'merchant',
      chain: 'florentine_bank',
      stage: 3,
      title: 'Trade Resumes Along the Coast (III)',
      text: 'Lombard factors have returned to your wharf under balanced customs.',
      choices: [
        {
          label: 'Seal Balanced Duties',
          hints: ['+80 Gold', '+4 Morale'],
          reaction: 'good',
          effects: { gold: 80, morale: 4 },
          log: 'Balanced trade resumed with the Italian houses.'
        }
      ]
    },

    // CHAIN 5: THE BLACK WOLF OF THE WOLD
    {
      id: 'chain_bandit_1',
      role: 'captain',
      chain: 'black_wolf',
      stage: 1,
      title: 'The Black Wolf of the Wold (I)',
      text: 'An outlaw veteran named Wulfric the Black Wolf has been robbing abbey pack-mules and distributing half the flour to poor cottages.',
      choices: [
        {
          label: 'Send a Hunting Party Into the Wold',
          hints: ['-30 Gold', '-4 Manpower', '+6 Favor', '?Branching Chain'],
          reaction: 'warn',
          effects: { gold: -30, manpower: -4, favor: 6 },
          queue: { id: 'chain_bandit_2a', delayMin: 2, delayMax: 4 },
          log: 'Dispatched rangers to hunt Wulfric the Black Wolf.'
        },
        {
          label: 'Offer Wulfric a Royal Pardon & Forest Post',
          hints: ['-25 Gold', '+8 Morale', '-5 Favor', '?Branching Chain'],
          reaction: 'good',
          effects: { gold: -25, morale: 8, favor: -5 },
          queue: { id: 'chain_bandit_2b', delayMin: 2, delayMax: 4 },
          log: 'Sent a sealed pardon into the greenwood for the Black Wolf.'
        }
      ]
    },
    {
      id: 'chain_bandit_2a',
      role: 'captain',
      chain: 'black_wolf',
      stage: 2,
      title: 'The Outlaw’s Stockade (II)',
      text: 'Your rangers found Wulfric’s mossy timber camp. He offers to surrender peacefully if his band may march in your next war rather than hang.',
      choices: [
        {
          label: 'Accept Their Swords in Irons',
          hints: ['+14 Manpower', '+30 Gold', '?Chain Continues'],
          reaction: 'good',
          effects: { manpower: 14, gold: 30 },
          queue: { id: 'chain_bandit_3a', delayMin: 3, delayMax: 4 },
          log: 'Drafted the captured outlaws into your border watch.'
        },
        {
          label: 'Hang the Outlaws at the Crossroads',
          hints: ['+8 Loyalty', '+6 Favor', '-9 Morale'],
          reaction: 'bad',
          effects: { loyalty: 8, favor: 6, morale: -9 },
          log: 'Executed Wulfric’s band; roads grew quiet, cottages fell silent.'
        }
      ]
    },
    {
      id: 'chain_bandit_3a',
      role: 'captain',
      chain: 'black_wolf',
      stage: 3,
      title: 'The Wolf’s Scouting Coup (III)',
      text: 'Wulfric’s pardoned bowmen caught a rival spy-ring on the ridge and seized their supply cart!',
      choices: [
        {
          label: 'Reward the Rangers',
          hints: ['+60 Gold', '+40 Food', '+6 Manpower'],
          reaction: 'good',
          effects: { gold: 60, food: 40, manpower: 6 },
          log: 'Wulfric’s bowmen proved their worth, capturing rival supply carts.'
        }
      ]
    },
    {
      id: 'chain_bandit_2b',
      role: 'captain',
      chain: 'black_wolf',
      stage: 2,
      title: 'Wulfric Swears by the Oak (II)',
      text: 'The Black Wolf strides unarmed into your hall with twelve green-cloaked archers, offering to guard your timber cutters from rival reivers.',
      choices: [
        {
          label: 'Name Him Warden of the Chase',
          hints: ['+12 Manpower', '+24 Timber', '+5 Morale', '?Chain Continues'],
          reaction: 'good',
          effects: { manpower: 12, timber: 24, morale: 5 },
          queue: { id: 'chain_bandit_3a', delayMin: 3, delayMax: 5 },
          log: 'Appointed Wulfric Warden of the Royal Chase.'
        }
      ]
    },

    // CHAIN 6: THE HERETIC PREACHER OF ASHWICK
    {
      id: 'chain_heretic_1',
      role: 'bishop',
      chain: 'ashwick_preacher',
      stage: 1,
      title: 'The Barefoot Preacher of Ashwick (I)',
      text: 'A charismatic friar preaches in the market square that bishops should own no silver and tithes belong to the hungry. Hundreds gather nightly.',
      choices: [
        {
          label: 'Arrest Him & Hand Him to the Bishop',
          hints: ['+12 Favor', '-9 Morale', '?Branching Chain'],
          reaction: 'warn',
          effects: { favor: 12, morale: -9 },
          queue: { id: 'chain_heretic_2a', delayMin: 3, delayMax: 4 },
          log: 'Delivered the Ashwick preacher to episcopal jail.'
        },
        {
          label: 'Let Him Preach While Keeping Order',
          hints: ['+9 Morale', '-11 Favor', '?Branching Chain'],
          reaction: 'warn',
          effects: { morale: 9, favor: -11 },
          queue: { id: 'chain_heretic_2b', delayMin: 3, delayMax: 4 },
          log: 'Permitted the barefoot friar to preach in Ashwick.'
        }
      ]
    },
    {
      id: 'chain_heretic_2a',
      role: 'peasant',
      chain: 'ashwick_preacher',
      stage: 2,
      title: 'Chalk Crosses on the Tithe Barn (II)',
      text: 'Followers of the jailed friar have painted white crosses on the abbey tithe-barn and refuse to haul church sheaves.',
      choices: [
        {
          label: 'Commute His Sentence to Silent Cloister',
          hints: ['+7 Morale', '+4 Favor', '?Chain Continues'],
          reaction: 'good',
          effects: { morale: 7, favor: 4 },
          queue: { id: 'chain_heretic_3_calm', delayMin: 2, delayMax: 4 },
          log: 'Moved the friar to quiet monastic penance, calming the shire.'
        },
        {
          label: 'Let the Ecclesiastical Trial Proceed',
          hints: ['+10 Favor', '-8 Morale', '?Chain Continues'],
          reaction: 'bad',
          effects: { favor: 10, morale: -8 },
          queue: { id: 'chain_heretic_3_rome', delayMin: 2, delayMax: 4 },
          log: 'Stood aside for the full episcopal trial.'
        }
      ]
    },
    {
      id: 'chain_heretic_2b',
      role: 'bishop',
      chain: 'ashwick_preacher',
      stage: 2,
      title: 'Papal Inquisitor at the Gate (II)',
      text: 'News of Ashwick reached the Papal State. A Dominican inquisitor arrives demanding you silence the preacher at once or face Papal censure.',
      choices: [
        {
          label: 'Bow to the Pope & Banish the Preacher',
          hints: ['+10 Favor', '-7 Morale', '-30 Gold', '?Chain Continues'],
          reaction: 'neutral',
          effects: { favor: 10, morale: -7, gold: -30 },
          queue: { id: 'chain_heretic_3_calm', delayMin: 2, delayMax: 4 },
          log: 'Banished the friar at the Papal Inquisitor’s demand.'
        },
        {
          label: 'Defy the Inquisitor’s Writ',
          hints: ['-16 Favor', '+10 Morale', '+5 Loyalty', '?Chain Continues'],
          reaction: 'bad',
          effects: { favor: -16, morale: 10, loyalty: 5 },
          queue: { id: 'chain_heretic_3_defy', delayMin: 2, delayMax: 4 },
          log: 'Turned the Papal Inquisitor back from Ashwick.'
        }
      ]
    },
    {
      id: 'chain_heretic_3_calm',
      role: 'bishop',
      chain: 'ashwick_preacher',
      stage: 3,
      title: 'Quiet Returns to Ashwick (III)',
      text: 'With the dispute settled gently, parish tithes and crown rents flow without further tumult.',
      choices: [
        {
          label: 'Thank Providence',
          hints: ['+40 Gold', '+4 Favor', '+4 Morale'],
          reaction: 'good',
          effects: { gold: 40, favor: 4, morale: 4 },
          log: 'Order and peace returned to Ashwick.'
        }
      ]
    },
    {
      id: 'chain_heretic_3_rome',
      role: 'bishop',
      chain: 'ashwick_preacher',
      stage: 3,
      title: 'A Papal Blessing of Orthodoxy (III)',
      text: 'The Pope sends a letter praising your zeal against heresy, accompanied by a modest church subsidy.',
      choices: [
        {
          label: 'Accept the Curia’s Gift',
          hints: ['+12 Favor', '+65 Gold'],
          reaction: 'good',
          effects: { favor: 12, gold: 65 },
          log: 'The Papal State rewarded your orthodoxy with blessing and silver.'
        }
      ]
    },
    {
      id: 'chain_heretic_3_defy',
      role: 'peasant',
      chain: 'ashwick_preacher',
      stage: 3,
      title: 'The Shire Rallies to Your Banner (III)',
      text: 'Though bishops whisper darkly, common folk call you the defender of poor parishes. Young yeomen flock to serve your garrison.',
      choices: [
        {
          label: 'Welcome the Faithful Levy',
          hints: ['+16 Manpower', '+8 Morale', '-5 Favor'],
          reaction: 'good',
          effects: { manpower: 16, morale: 8, favor: -5 },
          log: 'Ashwick yeomen rallied enthusiastically to your banner.'
        }
      ]
    },

    // CHAIN 7: THE MASTER MASON'S SECRET BLUEPRINT
    {
      id: 'chain_blueprint_1',
      role: 'mason',
      chain: 'secret_blueprint',
      stage: 1,
      title: 'The Concentric Blueprint (I)',
      text: 'Your Master Mason unrolls a charcoal plan copied from Welsh border castles: sloped talus bases and murder-holes that shrug off rams, requiring extra dressed stone now.',
      choices: [
        {
          label: 'Fund the Concentric Trial',
          hints: ['-55 Gold', '-18 Stone', '?Branching Chain'],
          reaction: 'good',
          effects: { gold: -55, stone: -18 },
          queue: { id: 'chain_blueprint_2a', delayMin: 3, delayMax: 4 },
          log: 'Funded the Master Mason’s experimental concentric design.'
        },
        {
          label: 'Keep to Proven Norman Plans',
          hints: ['+15 Stone', '+10 Build Progress'],
          reaction: 'neutral',
          effects: { stone: 15, masonryBoost: 10 },
          log: 'Stuck with sturdy traditional Norman stonework.'
        }
      ]
    },
    {
      id: 'chain_blueprint_2a',
      role: 'mason',
      chain: 'secret_blueprint',
      stage: 2,
      title: 'Settling Cracks in the Talus (II)',
      text: 'Rain softened the clay beneath the new sloped footing. Extra oak pilings will steady it forever—or we can shore it cheaply.',
      choices: [
        {
          label: 'Drive Deep Oak Pilings',
          hints: ['-22 Timber', '-25 Gold', '?Chain Continues'],
          reaction: 'good',
          effects: { timber: -22, gold: -25 },
          queue: { id: 'chain_blueprint_3a', delayMin: 2, delayMax: 4 },
          log: 'Drove oak pilings deep beneath the new talus footings.'
        },
        {
          label: 'Patch with Rubble Fill',
          hints: ['-10 Stone', '?Risky'],
          reaction: 'warn',
          effects: { stone: -10 },
          queue: { id: 'chain_blueprint_3b', delayMin: 2, delayMax: 4 },
          log: 'Shored the settling footings hastily with rubble.'
        }
      ]
    },
    {
      id: 'chain_blueprint_3a',
      role: 'mason',
      chain: 'secret_blueprint',
      stage: 3,
      title: 'Unbreakable Murder-Holes (III)',
      text: 'The concentric bastion stands like living rock! Visiting knights marvel at the sloped apron, and your masons work with newfound pride.',
      choices: [
        {
          label: 'Celebrate the Masterwork',
          hints: ['+50 Build Progress', '+30 Stone', '+8 Loyalty', '+6 Morale'],
          reaction: 'good',
          effects: { masonryBoost: 50, stone: 30, loyalty: 8, morale: 6 },
          log: 'Completed the concentric stonework masterwork!'
        }
      ]
    },
    {
      id: 'chain_blueprint_3b',
      role: 'mason',
      chain: 'secret_blueprint',
      stage: 3,
      title: 'Subsided Retaining Wall (III)',
      text: 'The cheap rubble patch gave way after heavy frost. Masons spent weeks clearing slipped ashlar.',
      choices: [
        {
          label: 'Pay for Repairs',
          hints: ['-45 Gold', '-18 Stone'],
          reaction: 'bad',
          effects: { gold: -45, stone: -18 },
          log: 'Paid to rebuild the subsided talus wall.'
        }
      ]
    },

    // CHAIN 8: THE STARVING HAMLET OF HOLLOWFORD
    {
      id: 'chain_hamlet_1',
      role: 'peasant',
      chain: 'hollowford_winter',
      stage: 1,
      seasons: ['Winter', 'Autumn'],
      title: 'The Empty Barns of Hollowford (I)',
      text: 'Flooding drowned Hollowford’s oat fields before harvest. The reeve kneels in the rushes, begging fifty bushels from your castle granary.',
      choices: [
        {
          label: 'Open the Crown Granary to Hollowford',
          hints: ['-45 Food', '+10 Morale', '+5 Favor', '?Branching Chain'],
          reaction: 'good',
          effects: { food: -45, morale: 10, favor: 5 },
          queue: { id: 'chain_hamlet_2a', delayMin: 3, delayMax: 4 },
          log: 'Opened the castle granary to feed Hollowford.'
        },
        {
          label: 'Sell Them Grain on Credit',
          hints: ['-25 Food', '+35 Gold', '-3 Morale', '?Branching Chain'],
          reaction: 'neutral',
          effects: { food: -25, gold: 35, morale: -3 },
          queue: { id: 'chain_hamlet_2a', delayMin: 3, delayMax: 4 },
          log: 'Sold grain to Hollowford on modest winter credit.'
        },
        {
          label: 'Keep Every Bushel for the Garrison',
          hints: ['-11 Morale', '-5 Favor', '?Branching Chain'],
          reaction: 'bad',
          effects: { morale: -11, favor: -5 },
          queue: { id: 'chain_hamlet_2b', delayMin: 2, delayMax: 4 },
          log: 'Refused grain relief to starving Hollowford.'
        }
      ]
    },
    {
      id: 'chain_hamlet_2a',
      role: 'peasant',
      chain: 'hollowford_winter',
      stage: 2,
      title: 'Hollowford’s Spring Ploughing (II)',
      text: 'Having survived the frost thanks to your grain, Hollowford’s farmers ask only for ten logs to mend their waterwheel and drainage sluice.',
      choices: [
        {
          label: 'Send the Oak Logs',
          hints: ['-12 Timber', '+6 Morale', '?Chain Continues'],
          reaction: 'good',
          effects: { timber: -12, morale: 6 },
          queue: { id: 'chain_hamlet_3a', delayMin: 2, delayMax: 4 },
          log: 'Supplied timber to restore Hollowford’s sluice.'
        },
        {
          label: 'Wish Them Well Without Timber',
          hints: ['+25 Food'],
          reaction: 'neutral',
          effects: { food: 25 },
          log: 'Hollowford repaid a modest portion of winter grain.'
        }
      ]
    },
    {
      id: 'chain_hamlet_3a',
      role: 'peasant',
      chain: 'hollowford_winter',
      stage: 3,
      title: 'Bountiful Tithe of Hollowford (III)',
      text: 'Hollowford’s drained meadows yielded the richest wheat in the march! Wagons creak through your gatehouse piled high, with eager sons walking behind.',
      choices: [
        {
          label: 'Accept the Harvest & Volunteers',
          hints: ['+95 Food', '+12 Manpower', '+8 Morale'],
          reaction: 'good',
          effects: { food: 95, manpower: 12, morale: 8 },
          log: 'Grateful Hollowford delivered 95 Food and 12 loyal volunteers!'
        }
      ]
    },
    {
      id: 'chain_hamlet_2b',
      role: 'captain',
      chain: 'hollowford_winter',
      stage: 2,
      title: 'Pitchforks on the Causeway (II)',
      text: 'Desperate folk from Hollowford have blocked the grain road with felled birch trunks, demanding bread before a single cart passes.',
      choices: [
        {
          label: 'Distribute Emergency Bread Now',
          hints: ['-35 Food', '+4 Morale', '?Chain Continues'],
          reaction: 'neutral',
          effects: { food: -35, morale: 4 },
          queue: { id: 'chain_hamlet_3b_calm', delayMin: 2, delayMax: 3 },
          log: 'Sent bread carts to clear the Hollowford blockade.'
        },
        {
          label: 'Clear the Road with Mounted Spears',
          hints: ['-10 Morale', '-4 Manpower', '?Chain Continues'],
          reaction: 'bad',
          effects: { morale: -10, manpower: -4 },
          queue: { id: 'chain_hamlet_3b_burn', delayMin: 2, delayMax: 3 },
          log: 'Broke the starving peasant blockade by force.'
        }
      ]
    },
    {
      id: 'chain_hamlet_3b_calm',
      role: 'peasant',
      chain: 'hollowford_winter',
      stage: 3,
      title: 'Bitter Peace on the Road (III)',
      text: 'Hollowford returned to the ploughs. Carts roll again, though no hats are lifted as your riders pass.',
      choices: [
        {
          label: 'Note It in the Ledger',
          hints: ['+20 Food'],
          reaction: 'neutral',
          effects: { food: 20 },
          log: 'Grain deliveries resumed sullenly from Hollowford.'
        }
      ]
    },
    {
      id: 'chain_hamlet_3b_burn',
      role: 'captain',
      chain: 'hollowford_winter',
      stage: 3,
      title: 'Arson in the Outer Barns (III)',
      text: 'Bitter arsonists from Hollowford torched a roadside rick-yard under fog before vanishing into a rival’s border.',
      choices: [
        {
          label: 'Douse the Embers',
          hints: ['-55 Food', '-15 Timber', '-6 Morale'],
          reaction: 'bad',
          effects: { food: -55, timber: -15, morale: -6 },
          log: 'Arsonists burned the roadside grain ricks in vengeance.'
        }
      ]
    },

    // CHAIN 9: THE HAG / THE VIXEN (5-stage arc: 3 Hag visits building suspicion -> dramatic Stage 4 unmasking -> Stage 5 payoff)
    {
      id: 'chain_hag_1',
      role: 'hag',
      chain: 'hag_vixen',
      stage: 1,
      minTurn: 6,
      forbidFlag: 'vixenDeparted',
      title: 'The Bent Crone of the Postern Gate (I)',
      text: 'A hunched old wise-woman in damp grey wool slips past your bailiffs clutching dried nightshade and a bundle of wax-sealed letters. Yet beneath her tattered hood, her eyes are startlingly emerald-bright and unclouded by age—and as she leans closer, a faint scent of costly rosewater cuts clean through the ditch-mud. "Your barons whisper sweeter secrets to their mistresses than to their confessor," she rasps. "I ask no copper coin—only a private passage and a blank writ of safe-conduct. Favors and secrets outlast silver, Your Grace."',
      choices: [
        {
          label: 'Grant Quiet Passage & a Blank Safe-Conduct',
          hints: ['+75 Gold', '+6 Loyalty', '-4 Favor', '?Branching Chain'],
          reaction: 'warn',
          effects: { gold: 75, loyalty: 6, favor: -4 },
          memory: { role: 'hag', key: 'invited', val: true },
          setFlag: { key: 'hag_stance', val: 'invited' },
          queue: { id: 'chain_hag_1b', delayMin: 1, delayMax: 2 },
          outcome: 'You press your signet into soft red wax. Before dusk, her whispered tips expose two tax-skimming bailiffs and force a restless baron back into line—yet your clerk swears he saw the bent crone stride down the lane with the swiftness of a hound.',
          log: 'Granted the strange emerald-eyed crone a writ of safe-conduct in exchange for baronial whispers.'
        },
        {
          label: 'Seize Her Letters & Cast the Old Witch Into the Ditch',
          hints: ['+45 Gold', '+7 Favor', '-5 Loyalty', '?Angers Her'],
          reaction: 'bad',
          effects: { gold: 45, favor: 7, loyalty: -5 },
          memory: { role: 'hag', key: 'scorned', val: true },
          setFlag: { key: 'hag_stance', val: 'scorned' },
          incFlag: { key: 'hagAnger', delta: 1 },
          queue: { id: 'chain_hag_1b', delayMin: 1, delayMax: 2 },
          outcome: 'Your guards wrench the wax-sealed bundle from her grip and haul her through the postern mud. Cracking the seals yields 45 Gold in quiet baronial fines—and every parchment reeks of expensive Florentine rosewater rather than ditch-herbs.',
          log: 'Confiscated the hag’s blackmail letters and had the watch throw her from the gate.'
        },
        {
          label: 'Pay Her Plain Silver to Vanish From the March',
          hints: ['-45 Gold', '+5 Favor', '+4 Morale', '?Branching Chain'],
          reaction: 'neutral',
          effects: { gold: -45, favor: 5, morale: 4 },
          setFlag: { key: 'hag_stance', val: 'paid' },
          queue: { id: 'chain_hag_1b', delayMin: 1, delayMax: 2 },
          outcome: 'She catches your silver pouch without fumbling and lets out a chill, strangely musical laugh beneath her hood. "Keep your silver warm, Your Grace," she murmurs, vanishing into the mist before the gate drops.',
          log: 'Paid the ragged crone silver to leave; she pocketed the coin with a chill, strangely musical laugh.'
        }
      ]
    },
    {
      id: 'chain_hag_1b',
      role: 'hag',
      chain: 'hag_vixen',
      stage: 2,
      forbidFlag: 'vixenDeparted',
      title: 'A Silver Laugh in the Shadows (II)',
      text: function (state) {
        var opening = state.flags.hag_stance === 'scorned'
          ? 'Though your watch swore she was driven past the river, the stooped grey crone is waiting quietly beside your hearth as if walls meant nothing.'
          : state.flags.hag_stance === 'paid'
            ? 'The ragged crone returns to your hall, rolling your own silver penny smoothly over her knuckles.'
            : 'The hooded crone glides back into your chamber past doubled sentries, bearing fresh border dispatches no beggar could ever obtain.';
        return opening + ' She murmurs exact details of a rival’s supply wagons and your Bishop’s private debts—then lets out a dry cackle that slips, for half a heartbeat, into a low, silvery young woman’s laugh before she coughs to hide it. As she reaches for the embers, her patched wool sleeve slides back an inch, flashing laced crimson silk and a smooth, pale wrist bearing not a single wrinkle.';
      },
      choices: [
        {
          label: 'Say Nothing—Buy Her Intelligence & Watch Her Closely',
          hints: ['+65 Gold', '+5 Loyalty', '-4 Favor', '?Mystery Deepens'],
          reaction: 'warn',
          effects: { gold: 65, loyalty: 5, favor: -4 },
          setFlag: { key: 'hag_suspected', val: 'quiet' },
          queue: { id: 'chain_hag_1c', delayMin: 1, delayMax: 2 },
          outcome: 'You feign ignorance and collect her dispatches; by noon your reeves intercept a smuggler’s cart worth 65 Gold. As she bows out, her emerald eyes glint—she knows you spotted the crimson silk.',
          log: 'Accepted the crone’s uncanny intelligence while noting the glimpse of crimson silk beneath her rags.'
        },
        {
          label: 'Challenge Her Youthful Voice & Reach for Her Hood',
          hints: ['+5 Loyalty', '+4 Favor', '?Mystery Deepens'],
          reaction: 'neutral',
          effects: { loyalty: 5, favor: 4 },
          setFlag: { key: 'hag_suspected', val: 'challenged' },
          queue: { id: 'chain_hag_1c', delayMin: 1, delayMax: 2 },
          outcome: 'You lunge across the oak table and catch the hem of her cowl! Your fingertips brush soft, scented raven hair before she spins free with effortless grace—leaving a single thread of oxblood velvet in your palm and a mocking silver laugh echoing down the stair.',
          log: 'Reached for the crone’s hood; she slipped out of grasp with a teasing riddle, leaving a crimson silk thread in your palm.'
        },
        {
          label: 'Have the Bailiffs Whip the Impostor From the Ward',
          hints: ['+8 Favor', '-6 Loyalty', '?Angers Her'],
          reaction: 'bad',
          effects: { favor: 8, loyalty: -6 },
          setFlag: { key: 'hag_stance', val: 'scorned' },
          incFlag: { key: 'hagAnger', delta: 1 },
          queue: { id: 'chain_hag_1c', delayMin: 1, delayMax: 2 },
          outcome: 'Your bailiffs rush forward with oak staves, yet the hunched figure vaults the low courtyard balustrade like a tumbler and vanishes into the orchard—leaving the Bishop praising your vigilance while your guards stare in awe.',
          log: 'Ordered the strange crone whipped from the courtyard; your bailiff swore she vaulted the postern wall like a dancer.'
        }
      ]
    },
    {
      id: 'chain_hag_1c',
      role: 'hag',
      chain: 'hag_vixen',
      stage: 3,
      forbidFlag: 'vixenDeparted',
      title: 'Three Knocks at Dusk (III)',
      text: function (state) {
        var note = state.flags.hag_suspected === 'challenged'
          ? 'She holds up a matching spool of scarlet silk between slender fingers, no longer troubling to hide her poised grace.'
          : 'Her crooked stoop seems almost mocking now, as if she wears the beggar’s shawl like a court masque.';
        return 'Stormlight flickers across the stone arches as the crone appears a third time at dusk. ' + note + ' She sets a single crimson wax-sealed envelope upon your oak armrest—still warm, perfumed unmistakably with cloves, rosewater, and fine Florentine ink. "Three times I have knocked in rags, Your Grace," she murmurs, the raspy croak melting unmistakably into velvet. "Men confess everything to a crone they overlook. One last wager before the wool falls—meet me in the candlelight at Compline, and see whose hand has really been moving your court."';
      },
      choices: [
        {
          label: 'Grant the Midnight Audience — "End This Charade Tonight"',
          hints: ['+40 Gold', '+6 Loyalty', '-4 Favor', '✦ Happens Immediately'],
          reaction: 'warn',
          effects: { gold: 40, loyalty: 6, favor: -4 },
          setFlag: { key: 'hag_stance', val: 'invited' },
          immediateQueue: 'chain_hag_2_vixen_ally',
          outcome: 'You dismiss the clerks and order the great hall cleared at Compline. Hours later, the rain drums against the arched glass and the embers burn low—and the hooded figure steps forward into the candlelight.',
          log: 'Agreed to meet the mysterious crone in the candlelit hall at Compline to see who hides beneath the cowl.'
        },
        {
          label: 'Shout for Guards to Tear Off Her Hood on the Spot!',
          hints: ['+7 Favor', '-5 Loyalty', '✦ Happens Immediately'],
          reaction: 'bad',
          effects: { favor: 7, loyalty: -5 },
          setFlag: { key: 'hag_stance', val: 'scorned' },
          incFlag: { key: 'hagAnger', delta: 1 },
          immediateQueue: 'chain_hag_2_vixen_rival',
          outcome: 'Steel whispers from scabbards as your captains rush the dais—yet instead of fleeing, the hunched crone drops her ashwood staff with a ringing clatter and halts dead in the torchlight.',
          log: 'Called the watch to unmask the crone on the spot in the torchlit hall.'
        },
        {
          label: 'Take Her Perfumed Letter & Command Her to Return Unmasked',
          hints: ['+45 Gold', '+4 Morale', '-2 Favor', '?Unmasks Next Season'],
          reaction: 'neutral',
          effects: { gold: 45, morale: 4, favor: -2 },
          setFlag: { key: 'hag_stance', val: 'paid' },
          queue: { id: 'chain_hag_2_vixen_ally', delayMin: 1, delayMax: 1 },
          outcome: 'You break her crimson wax seal right there—inside lies a promissory note worth 45 Gold and a single line in graceful italic script: "Next season, by candlelight, without the wool."',
          log: 'Accepted the crone’s perfumed letter and commanded her to return without disguise.'
        }
      ]
    },
    {
      id: 'chain_hag_2_vixen_ally',
      role: 'vixen',
      chain: 'hag_vixen',
      stage: 4,
      forbidFlag: 'vixenDeparted',
      dramaticReveal: 'hag_to_vixen',
      preludeTitle: 'Compline in the Candlelit Hall',
      preludeText: 'The great hall empties as the Compline bells fade into the rain. Beside the crackling hearth stands the stooped grey crone one final time—until her crooked spine straightens with sudden grace, slender pale hands rise to the wooden clasp of her ragged cowl, and her raspy whisper melts into silk: "You have weighed the crone thrice, Your Grace. Now look upon whom you truly invited into your hall..."',
      revealBtnLabel: '✦ Watch the Hood Fall...',
      title: 'The Mask Falls in Candlelight (IV)',
      text: function (state, courtier) {
        var intro = state.flags.hag_stance === 'paid'
          ? 'The patched wool drops to the flagstones in a whisper of rosewater. Before you stands a breathtaking young woman—lush raven hair tumbling over bare shoulders, smoky emerald eyes gleaming above laced oxblood velvet as she tosses your silver penny between slender fingers.'
          : 'The patched wool drops to the flagstones in a whisper of rosewater. Before you stands a breathtaking young woman—lush raven hair tumbling over bare shoulders, smoky emerald eyes gleaming above laced oxblood velvet as she taps your royal wax seal against her lips.';
        return intro + ' "Did you truly think me a toothless ditch-witch, Your Grace?" purrs ' + courtier.name + ', smiling like a drawn blade. "Men confess everything to a crone they ignore—and twice as much to a woman they covet. I hold love-letters from your richest baron and a Papal clerk’s gambling debts. Coin rusts; secrets and desire rule kingdoms. Shall we deal?"';
      },
      choices: [
        {
          label: 'Make Her Your Secret Mistress of Whispers',
          hints: ['-50 Gold', '+10 Loyalty', '-8 Favor', '?Bishop Will Notice'],
          reaction: 'warn',
          effects: { gold: -50, loyalty: 10, favor: -8 },
          memory: { role: 'vixen', key: 'spymaster', val: true },
          setFlag: { key: 'vixen_pact', val: 'spymaster' },
          queue: { id: 'chain_hag_3_spymaster', delayMin: 2, delayMax: 3 },
          queueSecondary: { id: 'cross_bishop_vixen_warn', delayMin: 1, delayMax: 2 },
          outcome: 'She tucks your silver retainer neatly into her bodice and seals the pact with a velvet curtsey. Before dawn, two wavering barons hastily send fresh pledges of fealty—while the Bishop’s spies mutter darkly of your midnight guest.',
          log: 'Took the unmasked vixen into your privy confidence as Mistress of Whispers.'
        },
        {
          label: 'Wring Coin From the Barons Using Her Blackmail',
          hints: ['+140 Gold', '-10 Loyalty', '-6 Favor', '?Nobles Will React'],
          reaction: 'warn',
          effects: { gold: 140, loyalty: -10, favor: -6 },
          setFlag: { key: 'vixen_pact', val: 'extort' },
          queue: { id: 'chain_hag_3_trap', delayMin: 2, delayMax: 3 },
          queueSecondary: { id: 'cross_noble_vixen_gossip', delayMin: 1, delayMax: 2 },
          outcome: 'Before the wax cools on her blackmail packets, three pale-faced nobles rush heavy chests of silver to your treasury—glaring murderously at your throne as they depart.',
          log: 'Used the vixen’s blackmail packets to bleed silver from terrified barons.'
        },
        {
          label: 'Burn the Letters & Expel the Temptress',
          hints: ['+12 Favor', '+6 Morale', '-5 Loyalty', '?Drives Her Away'],
          reaction: 'good',
          effects: { favor: 12, morale: 6, loyalty: -5 },
          setFlag: { key: 'vixen_pact', val: 'expelled' },
          incFlag: { key: 'hagAnger', delta: 2 },
          queue: { id: 'chain_hag_3_vengeance', delayMin: 1, delayMax: 2 },
          outcome: 'You hurl her perfumed sheaf into the hearth fire. She watches the flames with cool amusement, blows a mocking kiss from the doorway, and slips into the rain—leaving the clergy singing your praises.',
          log: 'Burned the seductive temptress’s blackmail letters and barred her from court.'
        }
      ]
    },
    {
      id: 'chain_hag_2_vixen_rival',
      role: 'vixen',
      chain: 'hag_vixen',
      stage: 4,
      forbidFlag: 'vixenDeparted',
      dramaticReveal: 'hag_to_vixen',
      preludeTitle: 'Steel Drawn in the Torchlight',
      preludeText: 'Your captains fan out with naked swords around the stooped grey figure, yet she does not flinch. Instead she lets her ashwood staff clatter across the flagstones, straightens into sudden unmistakable poise, and lifts smooth white fingers to the clasp of her hood: "Put up your iron, boys—and you, Your Grace, look closer at whom you tried to cast into the mud..."',
      revealBtnLabel: '✦ Watch the Hood Fall...',
      title: 'The Mask Falls Before Your Guard (IV)',
      text: function (state, courtier) {
        return 'The grey rags fall away to reveal a ravishing raven-haired beauty in low-cut oxblood velvet and gleaming gold embroidery, a ruby resting at her throat. Two of your startled captains lower their blades without even realizing it. She steps fearlessly into the torchlight, smelling of cloves and rosewater, and holds a crimson-sealed packet near her lips. "Two of your own officers already confide in my bedchamber," murmurs ' + courtier.name + ', "and your Bishop would pay dearly for the letters tucked in my bodice. Name my price right now, Your Grace—or watch them fly."';
      },
      choices: [
        {
          label: 'Buy Her Allegiance With a Seat at Court & Favor',
          hints: ['-65 Gold', '+7 Loyalty', '-6 Favor', '?Bishop Will Notice'],
          reaction: 'warn',
          effects: { gold: -65, loyalty: 7, favor: -6 },
          memory: { role: 'vixen', key: 'spymaster', val: true },
          setFlag: { key: 'vixen_pact', val: 'spymaster' },
          queue: { id: 'chain_hag_3_spymaster', delayMin: 2, delayMax: 3 },
          queueSecondary: { id: 'cross_bishop_vixen_warn', delayMin: 1, delayMax: 2 },
          outcome: 'You wave your stunned guards back and toss her a velvet purse. She smiles like a cat in cream, slips the sealed letters back into her bodice, and takes a seat among your councillors as if she had ruled the hall for years.',
          log: 'Turned the scorned vixen from blackmailer to court whisper-broker.'
        },
        {
          label: 'Order Your Captains to Seize Her Anyway!',
          hints: ['+9 Favor', '-10 Loyalty', '-4 Manpower', '?Drives Her Away'],
          reaction: 'bad',
          effects: { favor: 9, loyalty: -10, manpower: -4 },
          setFlag: { key: 'vixen_pact', val: 'arrested' },
          incFlag: { key: 'hagAnger', delta: 2 },
          queue: { id: 'chain_hag_3_vengeance', delayMin: 1, delayMax: 2 },
          outcome: 'Your guards hesitate a heartbeat too long—bewitched by her emerald gaze—and she flings spiced ash into the torches, vanishing up the servant stair while four humiliated watchmen desert before morning.',
          log: 'Ordered the vixen seized in the hall; she vanished through a servant stair while bewitched guards hesitated.'
        },
        {
          label: 'Feed Her Rival Lords’ Secrets to Redirect Her Bite',
          hints: ['+55 Gold', '+8 Loyalty', '-8 Favor', '?Chain Continues'],
          reaction: 'warn',
          effects: { gold: 55, loyalty: 8, favor: -8 },
          setFlag: { key: 'vixen_pact', val: 'redirected' },
          queue: { id: 'chain_hag_3_trap', delayMin: 2, delayMax: 3 },
          queueSecondary: { id: 'cross_noble_vixen_gossip', delayMin: 1, delayMax: 2 },
          outcome: 'You trade her two rival barons’ customs ciphers on the spot. Her eyes sparkle with ruthless delight—she pockets the ciphers, drops 55 Gold in seized hush-coin on your table, and glides into the night.',
          log: 'Traded rival border secrets with the vixen to keep her knives aimed outward.'
        }
      ]
    },
    {
      id: 'chain_hag_3_spymaster',
      role: 'vixen',
      chain: 'hag_vixen',
      stage: 5,
      forbidFlag: 'vixenDeparted',
      title: 'The Velvet Noose (V)',
      text: function (state, courtier) {
        return courtier.name + ' lays three crimson-sealed packets across your oak desk: rival garrison maps, diverted merchant tolls, and a prelate’s indiscreet vow. Her eyes gleam in the hearthlight. "Half the borderland nobility dances on my thread now, Your Grace. Grant me a tax-free charter over the riverside manor, and every secret in seven provinces stays yours."';
      },
      choices: [
        {
          label: 'Seal Her Riverside Charter & Keep Her Web Turning',
          hints: ['+145 Gold', '+14 Manpower', '+10 Loyalty', '-8 Favor'],
          reaction: 'good',
          effects: { gold: 145, manpower: 14, loyalty: 10, favor: -8 },
          memory: { role: 'vixen', key: 'patron', val: true },
          outcome: 'You stamp her riverside charter in royal wax. Within days, diverted merchant tolls pour 145 Gold into your chest and fourteen eager border-scouts swear into your garrison.',
          log: 'Endowed the Lady of Whispers with a riverside manor; intelligence and diverted coin flooded the crown.'
        },
        {
          label: 'Take the Packets & Betray Her to the Bishop’s Court',
          hints: ['+85 Gold', '+15 Favor', '-12 Loyalty', '-5 Morale', '?She Leaves Forever'],
          reaction: 'bad',
          effects: { gold: 85, favor: 15, loyalty: -12, morale: -5 },
          setFlags: { vixenDeparted: true, vixen_pact: 'betrayed' },
          incFlag: { key: 'hagAnger', delta: 3 },
          outcome: 'You pocket her intelligence and summon the Bishop’s bailiffs—yet by dawn her iron fetters lie unlocked on the cellar floor with a single crushed rose petal and a note: "Play your game alone, Your Grace." She never returns to your court.',
          log: 'Betrayed the vixen to the Church; she slipped her irons before dawn and abandoned your court forever.'
        }
      ]
    },
    {
      id: 'chain_hag_3_trap',
      role: 'vixen',
      chain: 'hag_vixen',
      stage: 5,
      forbidFlag: 'vixenDeparted',
      title: 'The Ledger Turns on Its Master (V)',
      text: function (state, courtier) {
        return courtier.name + ' swirls spiced claret in your own silver cup, dangling a ribbon-tied sheaf of your private orders. "Did you think a hunter never notes the hand holding her leash? Your steward talks freely in the dark, darling. Pay my quiet retainer—or the Pope reads every line before Vespers."';
      },
      choices: [
        {
          label: 'Pay Her Blackmail Quietly & Burn the Copies',
          hints: ['-110 Gold', '+8 Loyalty', '+4 Favor'],
          reaction: 'warn',
          effects: { gold: -110, loyalty: 8, favor: 4 },
          outcome: 'You count out 110 Gold in cold silence. She feeds the incriminating sheets into the candle flame one by one, kisses the rim of your silver cup, and departs satisfied.',
          log: 'Paid 110 Gold to silence the vixen’s blackmail before it reached the Papal State.'
        },
        {
          label: 'Call Her Bluff & Drive Her From Your Lands',
          hints: ['-14 Favor', '-10 Loyalty', '+45 Gold', '?She Leaves Forever'],
          reaction: 'bad',
          effects: { favor: -14, loyalty: -10, gold: 45 },
          setFlags: { vixenDeparted: true, vixen_pact: 'broken' },
          incFlag: { key: 'hagAnger', delta: 2 },
          outcome: 'You refuse a single penny. By Vespers, venomous copies are nailed to the cathedral door—rattling both your barons and the Papal legate, though you seize 45 Gold from her lodgings as she rides across the border for good.',
          log: 'Refused the vixen’s blackmail; venomous letters rattled barons and the Papal State as she vanished from your realm forever.'
        }
      ]
    },
    {
      id: 'chain_hag_3_vengeance',
      role: 'vixen',
      chain: 'hag_vixen',
      stage: 5,
      title: 'Perfumed Ashes on the Throne (V)',
      text: function (state, courtier) {
        return 'A crimson silk ribbon lies pinned to your oak throne by a silver hairpin, scented with nightshade and rosewater. ' + courtier.name + ' has quit your realm for good—yet half your barons received scandalous rumors overnight and the Bishop demands an inquiry into "unholy revels" at your court.';
      },
      choices: [
        {
          label: 'Quell the Rumors With Penance & Quiet Coin',
          hints: ['-55 Gold', '-5 Favor', '-4 Loyalty', 'Vixen Departs'],
          reaction: 'warn',
          effects: { gold: -55, favor: -5, loyalty: -4 },
          setFlags: { vixenDeparted: true },
          outcome: 'Candles, alms, and discreet purses hush the loudest gossips before sunset. The Lady of Whispers has taken her trade to distant courts and troubles your hall no more.',
          log: 'Spent coin and penance to smother the scorned vixen’s parting scandal; she left your realm for good.'
        },
        {
          label: 'Laugh Off the Gossip & Double the Watch',
          hints: ['-10 Favor', '+8 Manpower', '+4 Loyalty', 'Vixen Departs'],
          reaction: 'neutral',
          effects: { favor: -10, manpower: 8, loyalty: 4 },
          setFlags: { vixenDeparted: true },
          outcome: 'You toss her ribbon into the hearth with a dry laugh and muster eight fresh men-at-arms. She will trouble your hall no more.',
          log: 'Weathered the vixen’s parting sting with steel nerves; she departed your court permanently.'
        }
      ]
    },

    // =========================================================================
    // 5 RECURRING VIXEN SCHEMES (active after Hag unmasks & while !vixenDeparted)
    // =========================================================================
    {
      id: 'vixen_midnight_solar',
      role: 'vixen',
      requiresFlag: 'vixen_unmasked',
      forbidFlag: 'vixenDeparted',
      title: 'Midnight Wine in the Solar',
      text: function (state, courtier) {
        return 'Long after your councillors retire, ' + courtier.name + ' slips unannounced into your candlelit solar in laced crimson silk, perfume of cloves and rosewater trailing behind her. She pours two goblets of spiced hippocras, leans daringly close across your oak table, and dangles a rival marshal’s brass cipher-key from a ribbon at her throat. "A lonely crown weighs heavy at midnight, Your Grace. Share my cup and my chamber until dawn—and wake to every border password in the march."';
      },
      choices: [
        {
          label: 'Indulge the Scandalous Night & Claim the Cipher',
          hints: ['+90 Gold', '+10 Manpower', '+8 Loyalty', '-10 Favor', 'Weakens Rival'],
          reaction: 'warn',
          effects: { gold: 90, manpower: 10, loyalty: 8, favor: -10, weakenRival: 10 },
          queueSecondary: { id: 'cross_bishop_vixen_warn', delayMin: 1, delayMax: 2 },
          outcome: 'The candles burn down to wax pools in a breathless, clove-scented night. At dawn she is already gone—leaving the brass cipher-key on your pillow and a rival’s border patrol completely exposed, while scandalized monks whisper in the cloister.',
          log: 'Spent a scandalous candlelit night with the Lady of Whispers; woke with rival ciphers while tongues wagged in the cloister.'
        },
        {
          label: 'Keep Your Distance & Buy the Cipher for Silver',
          hints: ['-45 Gold', '+8 Manpower', 'Weakens Rival'],
          reaction: 'good',
          effects: { gold: -45, manpower: 8, weakenRival: 8 },
          outcome: 'You slide 45 Gold across the oak table without leaving your chair. She laughs softly, drops the brass key into your palm, and praises your iron self-control as your scouts immediately exploit the rival’s codes.',
          log: 'Resisted the vixen’s midnight charms and purchased the rival marshal’s cipher cleanly.'
        },
        {
          label: 'Send Her From the Solar & Bolt the Door',
          hints: ['+11 Favor', '+4 Morale', '-4 Loyalty', '?Angers Her'],
          reaction: 'good',
          effects: { favor: 11, morale: 4, loyalty: -4 },
          incFlag: { key: 'hagAnger', delta: 1 },
          outcome: 'You throw the oak door wide and bid her leave. Her emerald eyes flash coldly before she sweeps down the corridor—and word of your iron virtue reaches the Bishop by morning mass.',
          log: 'Turned the temptress from your solar; the Bishop praised your monastic restraint.'
        }
      ]
    },
    {
      id: 'vixen_abbot_verses',
      role: 'vixen',
      requiresFlag: 'vixen_unmasked',
      forbidFlag: 'vixenDeparted',
      title: 'The Abbot’s Indiscreet Verses',
      text: function (state, courtier) {
        return courtier.name + ' fans herself with a ribboned parchment written in shaky Latin hexameters. "The proud visiting Abbot wrote forty lines praising my eyes—and signed his abbey seal at the bottom! Shall we ransom his blushes for gold, or hand the scroll quietly to the Pope’s legate to prove your pious vigilance?"';
      },
      choices: [
        {
          label: 'Ransom the Love-Poems Back to the Abbot',
          hints: ['+130 Gold', '-7 Favor'],
          reaction: 'warn',
          effects: { gold: 130, favor: -7 },
          outcome: 'A sweating abbey steward delivers 130 Gold in unmarked silver before Vespers to retrieve the parchment, though rumors of royal extortion soon reach the diocese.',
          log: 'Quietly ransomed the Abbot’s scandalous love-verses for 130 Gold.'
        },
        {
          label: 'Forward Them Discreetly to the Papal State as Pious Evidence',
          hints: ['+14 Favor', '+4 Loyalty'],
          reaction: 'good',
          effects: { favor: 14, loyalty: 4 },
          outcome: 'The Papal legate turns crimson reading the verses and immediately commends your zeal for monastic discipline in a sealed dispatch to the Papal State.',
          log: 'Delivered proof of monastic scandal to the Papal State; the Curia commended your zeal.'
        },
        {
          label: 'Burn the Scroll & Spare the Old Fool',
          hints: ['+6 Favor', '+6 Morale'],
          reaction: 'good',
          effects: { favor: 6, morale: 6 },
          outcome: 'The bad Latin curls to ash in the hearth. The relieved Abbot blesses your granaries and preaches loyalty across three parishes.',
          log: 'Tossed the Abbot’s foolish verses into the hearth fire.'
        }
      ]
    },
    {
      id: 'vixen_captain_map',
      role: 'vixen',
      requiresFlag: 'vixen_unmasked',
      forbidFlag: 'vixenDeparted',
      title: 'The Captain’s Bedchamber Map',
      text: function (state, courtier) {
        return 'Fresh from a weekend across the river border, ' + courtier.name + ' shakes rain from her dark curls and unfolds a charcoal sketch of a rival fortress’s night-watch rotations. "Their captain drinks Burgundy until midnight and talks even looser in silk sheets. Say the word and his postern watch will be fast asleep when your banners march."';
      },
      choices: [
        {
          label: 'Pay Her Informant Fee & Sabotage the Border Watch',
          hints: ['-40 Gold', 'Weakens Rival (-16 Gar)', '+6 Loyalty'],
          reaction: 'good',
          effects: { gold: -40, weakenRival: 16, loyalty: 6 },
          outcome: 'Your raiders slip through the unguarded postern that very night, spiking equipment and scattering sixteen enemy men-at-arms before the alarm bell can even ring!',
          log: 'Used the vixen’s bedchamber intelligence to cripple a bordering rival’s garrison.'
        },
        {
          label: 'Trade the Map to Merchants for Smuggling Routes',
          hints: ['+105 Gold', '-4 Favor'],
          reaction: 'neutral',
          effects: { gold: 105, favor: -4 },
          outcome: 'Border wool-runners eagerly pay 105 Gold in silver groats for the patrol schedule and run three tax-free caravans past your rival’s nose.',
          log: 'Sold the rival patrol routes to border wool-runners for silver.'
        }
      ]
    },
    {
      id: 'vixen_velvet_masquerade',
      role: 'vixen',
      requiresFlag: 'vixen_unmasked',
      forbidFlag: 'vixenDeparted',
      title: 'The Masquerade of Velvet Masks',
      text: function (state, courtier) {
        return courtier.name + ' proposes a whispered midnight masquerade in your great hall—silk dominoes, spiced wine, and dim alcoves. "Let your restless barons believe they are unseen, Your Grace. By cockcrow I will hold enough whispered indiscretions to keep every noble house kneeling for a year."';
      },
      choices: [
        {
          label: 'Host the Midnight Masquerade',
          hints: ['-45 Gold', '-15 Food', '+14 Loyalty', '-8 Favor'],
          reaction: 'warn',
          effects: { gold: -45, food: -15, loyalty: 14, favor: -8 },
          queueSecondary: { id: 'cross_noble_vixen_gossip', delayMin: 1, delayMax: 2 },
          outcome: 'Masked nobles drink deep and speak far too freely in the alcoves. By cockcrow she hands you a leather notebook that keeps half the baronage bowing low.',
          log: 'The vixen’s velvet masquerade left half the baronage bound by quiet secrets.'
        },
        {
          label: 'Hold an Open Feast Instead—No Secret Alcoves',
          hints: ['-30 Gold', '+6 Loyalty', '+6 Morale', '+4 Favor'],
          reaction: 'good',
          effects: { gold: -30, loyalty: 6, morale: 6, favor: 4 },
          outcome: 'Torches blaze brightly all night with roasted venison and honest minstrels; lords, townsfolk, and clergy alike toast your open-handed court.',
          log: 'Turned the vixen’s scheme into an open royal banquet.'
        }
      ]
    },
    {
      id: 'vixen_banker_affair',
      role: 'vixen',
      requiresFlag: 'vixen_unmasked',
      forbidFlag: 'vixenDeparted',
      title: 'The Florentine’s Silk Entanglement',
      text: function (state, courtier) {
        return courtier.name + ' taps a gilded ledger with a manicured fingernail. "The Italian guild factor has been keeping a married countess in silk—on his master’s silver. One whisper from me and he will either shave your royal debts or slip a pouch of florins straight into your chest."';
      },
      choices: [
        {
          label: 'Siphon 125 Gold Into the Royal Treasury',
          hints: ['+125 Gold', '-6 Favor', '-4 Morale'],
          reaction: 'warn',
          effects: { gold: 125, favor: -6, morale: -4 },
          outcome: 'Pale and trembling, the Florentine factor delivers 125 Gold in gleaming florins before nightfall to buy her silence.',
          log: 'The vixen squeezed 125 Gold in quiet florins from a cornered Florentine factor.'
        },
        {
          label: 'Force Him to Forgive Debt & Deliver Timber',
          hints: ['+70 Gold', '+24 Timber', '+4 Loyalty'],
          reaction: 'good',
          effects: { gold: 70, timber: 24, loyalty: 4 },
          outcome: 'Lombard wagons roll into your bailey before dusk laden with 24 carts of seasoned oak timber and 70 Gold in rebated guild dues.',
          log: 'Used the vixen’s leverage to extract silver and seasoned oak from Lombard factors.'
        }
      ]
    },

    // =========================================================================
    // 20 NEW SCENARIOS ACROSS ALL CHARACTERS (Peasant, Noble, Bishop, Merchant, Mason, Captain, Stranger)
    // =========================================================================
    // PEASANT (+3)
    {
      id: 'peasant_runaway_ox',
      role: 'peasant',
      title: 'The Runaway Ox in the Orchard',
      text: 'A tenant’s prize plough-ox broke its tether and trampled twelve young apple trees in the parish priest’s walled orchard. Both men shout for your judgment.',
      choices: [
        {
          label: 'Split the Cost & Spare the Ox for Ploughing',
          hints: ['-20 Gold', '+30 Food', '+6 Morale', '+4 Favor'],
          reaction: 'good',
          effects: { gold: -20, food: 30, morale: 6, favor: 4 },
          log: 'Kept the ox at the plough while compensating the priest’s orchard.'
        },
        {
          label: 'Award the Ox to the Parish Priest',
          hints: ['+9 Favor', '-8 Morale'],
          reaction: 'warn',
          effects: { favor: 9, morale: -8 },
          log: 'Seized the cottar’s ox for church damages; the village muttered bitterly.'
        },
        {
          label: 'Fine Both for Broken Fences',
          hints: ['+45 Gold', '-4 Morale', '-3 Favor'],
          reaction: 'neutral',
          effects: { gold: 45, morale: -4, favor: -3 },
          log: 'Fined both cottar and priest for sloppy fence-mending.'
        }
      ]
    },
    {
      id: 'peasant_wolves_sheepfold',
      role: 'peasant',
      seasons: ['Winter', 'Autumn'],
      title: 'Grey Wolves at the Sheepfold',
      text: 'Hard frost has driven a bold pack of grey wolves down from the crags. Twelve ewes were torn inside the wattled fold last night.',
      choices: [
        {
          label: 'Send Garrison Spearmen to Hunt the Pack',
          hints: ['-2 Manpower', '+35 Food', '+9 Morale'],
          reaction: 'good',
          effects: { manpower: -2, food: 35, morale: 9 },
          log: 'Your watchmen slew the grey wolf pack and saved the winter flocks.'
        },
        {
          label: 'Supply Timber for Higher Pens & Watch-Fires',
          hints: ['-14 Timber', '+20 Food', '+5 Morale'],
          reaction: 'good',
          effects: { timber: -14, food: 20, morale: 5 },
          log: 'Issued oak stakes to fortify the village sheepfolds.'
        },
        {
          label: 'Offer a Silver Penny per Wolf Pelt',
          hints: ['-35 Gold', '+25 Food', '+6 Morale'],
          reaction: 'good',
          effects: { gold: -35, food: 25, morale: 6 },
          log: 'Bounty hunters cleared the wolf dens before Midwinter.'
        }
      ]
    },
    {
      id: 'peasant_blind_balladeer',
      role: 'peasant',
      title: 'The Blind Harpist’s Satire',
      text: 'A blind harpist at the crossroads is singing hilarious verses mocking your high stone walls and fat tax-bailiffs. Crowds toss him coppers and roar with laughter.',
      choices: [
        {
          label: 'Invite Him Into Hall & Laugh Along',
          hints: ['-15 Gold', '+11 Morale', '+4 Loyalty'],
          reaction: 'good',
          effects: { gold: -15, morale: 11, loyalty: 4 },
          log: 'Won the shire’s affection by laughing heartily at the blind harpist’s wit.'
        },
        {
          label: 'Pay Him to Mock Your Rival Lords Instead',
          hints: ['-35 Gold', '+6 Morale', 'Weakens Rival'],
          reaction: 'good',
          effects: { gold: -35, morale: 6, weakenRival: 6 },
          log: 'Turned the sharp-tongued harpist loose on neighboring barons.'
        },
        {
          label: 'Break His Harp & Put Him in the Stocks',
          hints: ['+6 Loyalty', '-10 Morale'],
          reaction: 'bad',
          effects: { loyalty: 6, morale: -10 },
          log: 'Silenced the crossroads harpist; whispers grew harsher behind closed shutters.'
        }
      ]
    },

    // NOBLE (+3)
    {
      id: 'noble_bastard_claim',
      role: 'noble',
      title: 'The Bastard Knight’s Banner',
      text: 'A scarred natural son of your late uncle rides in with fifteen loyal horsemen, asking you to legitimize his coat of arms in return for sworn garrison service.',
      choices: [
        {
          label: 'Confirm His Banner & Enlist His Riders',
          hints: ['+15 Manpower', '+6 Loyalty', '-6 Favor'],
          reaction: 'good',
          effects: { manpower: 15, loyalty: 6, favor: -6 },
          log: 'Welcomed your uncle’s bastard knight and fifteen veteran horsemen.'
        },
        {
          label: 'Refuse Legitimacy to Please the Church',
          hints: ['+8 Favor', '-6 Loyalty'],
          reaction: 'neutral',
          effects: { favor: 8, loyalty: -6 },
          log: 'Upheld strict canon birthright and dismissed the bastard’s plea.'
        }
      ]
    },
    {
      id: 'noble_falconry_wager',
      role: 'noble',
      seasons: ['Spring', 'Summer', 'Autumn'],
      title: 'The Gyrfalcon Wager',
      text: 'A boastful marcher earl challenges your court to a high-stakes hawking match over the marshland—sixty gold pieces on whose white gyrfalcon strikes first.',
      choices: [
        {
          label: 'Accept the Wager With Your Best Falcon',
          hints: ['+60 Gold', '+8 Loyalty', '+4 Morale'],
          reaction: 'good',
          effects: { gold: 60, loyalty: 8, morale: 4 },
          log: 'Your snowy gyrfalcon stooped true, winning sixty gold and court acclaim!'
        },
        {
          label: 'Gift Him a Hound Instead & Discuss Border Trade',
          hints: ['+35 Gold', '+6 Loyalty'],
          reaction: 'good',
          effects: { gold: 35, loyalty: 6 },
          log: 'Turned a baronial wager into a warm trade accord.'
        }
      ]
    },
    {
      id: 'noble_salt_toll_bridge',
      role: 'noble',
      title: 'The Dowager’s Toll-Gate',
      text: 'An elderly dowager baroness has erected a private iron chain across the salt-cart road, charging double tolls and pocketing every penny.',
      choices: [
        {
          label: 'Cut the Iron Chain & Reopen the King’s Road',
          hints: ['+9 Morale', '+40 Gold Trade', '-8 Loyalty'],
          reaction: 'good',
          effects: { morale: 9, gold: 40, loyalty: -8 },
          log: 'Tore down the illegal baronial toll-chain to free salt wagons.'
        },
        {
          label: 'License Her Toll for Half the Take',
          hints: ['+85 Gold', '+6 Loyalty', '-8 Morale'],
          reaction: 'warn',
          effects: { gold: 85, loyalty: 6, morale: -8 },
          log: 'Split the dowager’s road tolls while merchants grumbled.'
        }
      ]
    },

    // BISHOP (+3)
    {
      id: 'bishop_chained_bible',
      role: 'bishop',
      title: 'The Chained Scriptorium',
      text: 'Monks at the cathedral library seek calfskin vellum and walnut timber to build a new reading-desk and copy a grand gilded Gospel book.',
      choices: [
        {
          label: 'Fund the Scriptorium Generously',
          hints: ['-40 Gold', '-12 Timber', '+14 Favor', '+4 Morale'],
          reaction: 'good',
          effects: { gold: -40, timber: -12, favor: 14, morale: 4 },
          log: 'Endowed the cathedral scriptorium; the Pope noted your devotion.'
        },
        {
          label: 'Donate Timber Only',
          hints: ['-14 Timber', '+7 Favor'],
          reaction: 'good',
          effects: { timber: -14, favor: 7 },
          log: 'Sent seasoned oak planks to the monastery scribes.'
        }
      ]
    },
    {
      id: 'bishop_weeping_statue',
      role: 'bishop',
      title: 'The Weeping Statue of St. Anne',
      text: 'Crowds pack the parish nave claiming a painted limestone statue of Saint Anne wept warm dew at Matins. Pilgrims drop silver coins by the handful.',
      choices: [
        {
          label: 'Build a Stone Shrine & Welcome Pilgrims',
          hints: ['-14 Stone', '+75 Gold', '+9 Favor', '+7 Morale'],
          reaction: 'good',
          effects: { stone: -14, gold: 75, favor: 9, morale: 7 },
          log: 'Shrine offerings surged around the miracle of Saint Anne.'
        },
        {
          label: 'Order a Dry Inspection of the Leaky Roof Above',
          hints: ['+4 Loyalty', '-5 Favor', '+20 Gold'],
          reaction: 'neutral',
          effects: { loyalty: 4, favor: -5, gold: 20 },
          log: 'Found a cracked lead gutter dripping onto Saint Anne’s cheek; pilgrims dispersed quietly.'
        }
      ]
    },
    {
      id: 'bishop_bell_tower',
      role: 'bishop',
      title: 'The Tallest Spire in the March',
      text: 'Your Bishop asks for dressed quarry ashlar to raise the abbey bell-tower higher than your own castle keep so its chimes carry seven leagues.',
      choices: [
        {
          label: 'Grant the Stone—Let the Bells Ring Far',
          hints: ['-24 Stone', '+14 Favor', '+6 Morale'],
          reaction: 'good',
          effects: { stone: -24, favor: 14, morale: 6 },
          log: 'Gifted fine quarry blocks to raise the soaring abbey belfry.'
        },
        {
          label: 'No Tower Shall Out-Top the Royal Keep!',
          hints: ['+14 Stone', '+8 Loyalty', '-8 Favor'],
          reaction: 'warn',
          effects: { stone: 14, loyalty: 8, favor: -8 },
          log: 'Forbade any spire to rise higher than the royal battlements.'
        }
      ]
    },

    // MERCHANT (+3)
    {
      id: 'merchant_venice_spices',
      role: 'merchant',
      title: 'Pepper & Cloves From Venice',
      text: 'A cog out of Bruges brings small leather chests of black pepper, cinnamon, and ginger. Buying a chest would make your winter feasts legendary.',
      choices: [
        {
          label: 'Buy Spices for Your Baronial Table',
          hints: ['-50 Gold', '+11 Loyalty', '+5 Morale', '+25 Food'],
          reaction: 'good',
          effects: { gold: -50, loyalty: 11, morale: 5, food: 25 },
          log: 'Spiced Venetian dishes delighted your court and preserved winter venison.'
        },
        {
          label: 'Buy Wholesale & Resell Inland at Profit',
          hints: ['+85 Gold'],
          reaction: 'good',
          effects: { gold: 85 },
          log: 'Flipped Venetian pepper chests inland for a brisk 85 Gold profit.'
        }
      ]
    },
    {
      id: 'merchant_glassmaker',
      role: 'merchant',
      title: 'The Lorraine Glassmaker',
      text: 'A master glass-blower from Lorraine asks for woodland charcoal and a small kiln-grant to craft stained windows for chapels and leaded panes for keeps.',
      choices: [
        {
          label: 'Grant Him Timber & a Kiln Charter',
          hints: ['-18 Timber', '+65 Gold', '+8 Favor', '+5 Loyalty'],
          reaction: 'good',
          effects: { timber: -18, gold: 65, favor: 8, loyalty: 5 },
          log: 'The Lorraine glasshouse brought stained glass and rich guild dues.'
        },
        {
          label: 'Keep the Woods Strictly for Castle Beams',
          hints: ['+20 Timber'],
          reaction: 'neutral',
          effects: { timber: 20 },
          log: 'Preserved oak timber strictly for castle hoarding and roof beams.'
        }
      ]
    },
    {
      id: 'merchant_counterfeit_florins',
      role: 'merchant',
      title: 'Brass Beneath the Gold Leaf',
      text: 'A horse-trader tried to pay harbor tolls with gilded brass florins. Your guildmaster caught the bite-mark and holds the man in irons.',
      choices: [
        {
          label: 'Seize His Horses & Banish Him Publicly',
          hints: ['+60 Gold', '+8 Manpower', '+5 Morale'],
          reaction: 'good',
          effects: { gold: 60, manpower: 8, morale: 5 },
          log: 'Confiscated the counterfeiter’s mounts for your castle cavalry.'
        },
        {
          label: 'Use His Forged Coins to Pay Rival Spies',
          hints: ['+40 Gold', 'Weakens Rival (-10 Gar)', '-5 Favor'],
          reaction: 'warn',
          effects: { gold: 40, weakenRival: 10, favor: -5 },
          log: 'Slipped counterfeit florins into rival border markets to sow confusion.'
        }
      ]
    },

    // MASON (+3)
    {
      id: 'mason_hidden_cistern',
      role: 'mason',
      title: 'Ancient Roman Cistern Found',
      text: 'While digging footings beneath the inner yard, masons broke into a vaulted Roman rain-cistern lined in waterproof tile—clean water for any siege!',
      choices: [
        {
          label: 'Restore the Cistern With Lime Mortar',
          hints: ['-30 Gold', '+22 Stone', '+24 Build Progress', '+6 Morale'],
          reaction: 'good',
          effects: { gold: -30, stone: 22, masonryBoost: 24, morale: 6 },
          log: 'Restored an ancient Roman cistern beneath your keep yard.'
        },
        {
          label: 'Strip Its Dressed Roman Tiles for the Walls',
          hints: ['+38 Stone', '+14 Build Progress'],
          reaction: 'good',
          effects: { stone: 38, masonryBoost: 14 },
          log: 'Salvaged dense Roman ashlar blocks straight into your curtain walls.'
        }
      ]
    },
    {
      id: 'mason_oxen_plague',
      role: 'mason',
      title: 'Murrain Among the Quarry Oxen',
      text: 'Hoof-rot has struck the heavy draught-oxen pulling stone sleds up from the limestone pit. Without fresh teams, hauling slows to a crawl.',
      choices: [
        {
          label: 'Buy Healthy Draught Horses From the Fair',
          hints: ['-55 Gold', '+28 Stone', '+18 Build Progress'],
          reaction: 'good',
          effects: { gold: -55, stone: 28, masonryBoost: 18 },
          log: 'Replaced sick quarry oxen with swift heavy draught horses.'
        },
        {
          label: 'Draft Peasant Carts for Corvée Labor',
          hints: ['+24 Stone', '-9 Morale'],
          reaction: 'bad',
          effects: { stone: 24, morale: -9 },
          log: 'Forced village carts to haul limestone through the mud.'
        }
      ]
    },
    {
      id: 'mason_gargoyles',
      role: 'mason',
      title: 'Carved Gargoyles for the Gatehouse',
      text: 'An eccentric master carver offers to chisel roaring stone lions and rain-spouting gargoyles along your battlements to awe both pilgrims and besiegers.',
      choices: [
        {
          label: 'Commission the Carved Battlements',
          hints: ['-35 Gold', '+16 Build Progress', '+8 Loyalty', '+5 Morale'],
          reaction: 'good',
          effects: { gold: -35, masonryBoost: 16, loyalty: 8, morale: 5 },
          log: 'Carved heraldic gargoyles crowned your battlements in pride.'
        },
        {
          label: 'Stick to Plain Thick Stone—No Frills',
          hints: ['+18 Stone'],
          reaction: 'neutral',
          effects: { stone: 18 },
          log: 'Saved coin and cut extra thick plain ashlar instead.'
        }
      ]
    },

    // CAPTAIN (+3)
    {
      id: 'captain_drunken_watch',
      role: 'captain',
      title: 'Ale-Jug on the Night Battlement',
      text: 'Your captain found two young sentries snoring beside an empty ale-keg on the north wallwalk. Discipline must be set before rivals notice.',
      choices: [
        {
          label: 'Assign Them Double Ditch-Digging Duty',
          hints: ['+18 Build Progress', '+4 Morale', '+4 Loyalty'],
          reaction: 'good',
          effects: { masonryBoost: 18, morale: 4, loyalty: 4 },
          log: 'Put the sleepy sentries to digging moat trenches—sober and wiser.'
        },
        {
          label: 'Whip Them Publicly at Dawn Roll-Call',
          hints: ['+8 Loyalty', '-7 Morale'],
          reaction: 'warn',
          effects: { loyalty: 8, morale: -7 },
          log: 'Made a harsh example on the parade ground; sentries stood rigid as iron.'
        }
      ]
    },
    {
      id: 'captain_messenger_hawk',
      role: 'captain',
      title: 'Arrow Brings Down a Rival Pigeon',
      text: 'A sharp-eyed bowman shot down a carrier pigeon flapping over the keep with a tiny wax cylinder tied to its leg—detailing a rival’s autumn grain convoy!',
      choices: [
        {
          label: 'Ambush Their Unescorted Grain Wagons',
          hints: ['+75 Food', '+45 Gold', 'Weakens Rival (-10 Gar)', '-4 Favor'],
          reaction: 'good',
          effects: { food: 75, gold: 45, weakenRival: 10, favor: -4 },
          log: 'Intercepted a rival supply train from the captured pigeon note!'
        },
        {
          label: 'Send the Pigeon On With a Forged Delay Order',
          hints: ['Weakens Rival (-14 Gar)', '+6 Loyalty'],
          reaction: 'good',
          effects: { weakenRival: 14, loyalty: 6 },
          log: 'Fed false orders to a rival garrison via their own bird.'
        }
      ]
    },
    {
      id: 'captain_sellsword_duel',
      role: 'captain',
      title: 'The Breton Champion’s Challenge',
      text: 'A giant Breton knight-errant blows a brass horn outside your gate, challenging your captain to a friendly passage of arms with blunted lances for a purse of silver.',
      choices: [
        {
          label: 'Back Your Captain & Open the Lists!',
          hints: ['+55 Gold', '+10 Manpower', '+8 Morale', '+6 Loyalty'],
          reaction: 'good',
          effects: { gold: 55, manpower: 10, morale: 8, loyalty: 6 },
          log: 'Your captain unhorsed the Breton champion; cheering yeomen enlisted on the spot!'
        },
        {
          label: 'Hire the Breton Giant Into Your Own Guard',
          hints: ['-55 Gold', '+16 Manpower', '+5 Loyalty'],
          reaction: 'good',
          effects: { gold: -55, manpower: 16, loyalty: 5 },
          log: 'Recruited the Breton champion and his retinue into your garrison.'
        }
      ]
    },

    // STRANGER (+2)
    {
      id: 'stranger_aqua_vitae',
      role: 'stranger',
      title: 'The Alchemist’s Clear Fire-Water',
      text: 'A hooded scholar displays a glass alembic dripping fiery distilled spirits that cleanse sword-wounds and chase away winter chills.',
      choices: [
        {
          label: 'Stock His Tinctures in the Garrison Infirmary',
          hints: ['-35 Gold', '+12 Manpower', '+6 Morale'],
          reaction: 'good',
          effects: { gold: -35, manpower: 12, morale: 6 },
          log: 'Stocked distilled wound-spirits; injured watchmen recovered swiftly.'
        },
        {
          label: 'License Him to Sell Elixirs at Market',
          hints: ['+70 Gold', '-4 Favor'],
          reaction: 'neutral',
          effects: { gold: 70, favor: -4 },
          log: 'Taxed the hooded apothecary’s brisk trade in warming spirits.'
        }
      ]
    },
    {
      id: 'stranger_genoese_maps',
      role: 'stranger',
      title: 'The Cartographer From Genoa',
      text: 'A soft-spoken Genoese traveler unrolls crisp portolan charts marking hidden river-fords, stone ledges, and timber ridges across the borderlands.',
      choices: [
        {
          label: 'Purchase His Quarry & Forest Surveys',
          hints: ['-45 Gold', '+32 Stone', '+32 Timber'],
          reaction: 'good',
          effects: { gold: -45, stone: 32, timber: 32 },
          log: 'Genoese surveys pinpointed rich veins of freestone and straight oak.'
        },
        {
          label: 'Buy His Secret River-Ford Routes Against Rivals',
          hints: ['-45 Gold', 'Weakens Rival (-14 Gar)', '+6 Loyalty'],
          reaction: 'good',
          effects: { gold: -45, weakenRival: 14, loyalty: 6 },
          log: 'Gained secret river-crossing charts across rival marches.'
        }
      ]
    },

    // =========================================================================
    // CHAIN 10: THE BASTARD SON (3-stage late-game arc, minTurn >= 8)
    // =========================================================================
    {
      id: 'chain_bastard_1',
      role: 'bastard',
      chain: 'bastard_son',
      stage: 1,
      minTurn: 8,
      forbidFlag: 'bastardDefected',
      title: 'The Sellsword With Familiar Eyes (I)',
      text: function (state, courtier) {
        return 'A weathered young sellsword in his early twenties steps forward in travel-stained green wool to deliver a captured border scout’s dispatch. You do not know his name—' + courtier.name + '—yet his resolute hazel eyes and sharp jaw feel uncomfortably familiar. As he bows, a gleaming aged-gold ring slips briefly from beneath his tunic collar on a leather cord. "I ask only a place in your outer watch, Your Grace," he says quietly. "My mother taught me to read beside the mill-stream at Ashford. She said your word never rusts."';
      },
      choices: [
        {
          label: 'Take the Young Man Into Your Household Watch',
          hints: ['-30 Gold', '+8 Manpower', '+4 Morale', '?Ashford Memory'],
          reaction: 'good',
          effects: { gold: -30, manpower: 8, morale: 4 },
          setFlag: { key: 'bastard_stance', val: 'welcomed' },
          queue: { id: 'chain_bastard_2', delayMin: 1, delayMax: 2 },
          outcome: 'You enroll him in the inner watch and issue fresh mail. Your Captain remarks before dusk that the lad handles a broadsword with natural, almost noble poise—yet he still says nothing more of Ashford.',
          log: 'Enrolled the unfamiliar young sellsword from Ashford into your household watch.'
        },
        {
          label: 'Pay Him Plain Silver & Ask No Questions of Ashford',
          hints: ['-20 Gold', '+4 Loyalty', '?Ashford Memory'],
          reaction: 'neutral',
          effects: { gold: -20, loyalty: 4 },
          setFlag: { key: 'bastard_stance', val: 'cautious' },
          queue: { id: 'chain_bastard_2', delayMin: 1, delayMax: 2 },
          outcome: 'He takes your silver coin without flinching, eyes lingering on your signet hand a heartbeat too long before he turns into the courtyard rain.',
          log: 'Rewarded the strange young sellsword with silver and kept your distance.'
        },
        {
          label: 'Dismiss the Presumptuous Vagabond From Your Hall',
          hints: ['+4 Favor', '-3 Morale', '?Pushes Him Away'],
          reaction: 'bad',
          effects: { favor: 4, morale: -3 },
          setFlag: { key: 'bastard_stance', val: 'cold' },
          incFlag: { key: 'bastardAnger', delta: 1 },
          queue: { id: 'chain_bastard_2', delayMin: 1, delayMax: 2 },
          outcome: 'His jaw tightens at your cold dismissal. He touches the hidden gold ring beneath his collar, bows with bitter dignity, and strides out through the gatehouse.',
          log: 'Turned away the unfamiliar young sellsword who spoke of Ashford Mill.'
        }
      ]
    },
    {
      id: 'chain_bastard_2',
      role: 'bastard',
      chain: 'bastard_son',
      stage: 2,
      forbidFlag: 'bastardDefected',
      title: 'The Signet From Ashford Mill (II)',
      text: function (state, courtier) {
        var tone = state.flags.bastard_stance === 'cold'
          ? 'He slips past your clerks after Vespers, jaw set in bruised pride.'
          : 'He requests a private word by the hearth after your councillors depart.';
        return tone + ' Slowly, ' + courtier.name + ' lifts the leather cord over his head and lays a worn royal signet ring upon your oak table—the very band you gave in secret to Lady Aveline of Ashford twenty winters ago, during a reckless summer before you wore the crown. "My mother kept your secret until fever took her last winter," he says evenly. "If court gossips and the Papal State learn of your affair with a betrothed lady, tongues will wag—yet I am your blood. Will you own me, keep me quietly at your side, or cast me into the ditch?"';
      },
      choices: [
        {
          label: 'Acknowledge Him Openly as Your Royal Bastard & Commander',
          hints: ['+16 Manpower', '+10 Morale', '-10 Favor', '-6 Loyalty', '?Court & Church React'],
          reaction: 'good',
          effects: { manpower: 16, morale: 10, favor: -10, loyalty: -6 },
          setFlags: { bastard_status: 'acknowledged', bastard_loyal: true },
          queue: { id: 'chain_bastard_3_loyal', delayMin: 2, delayMax: 3 },
          queueSecondary: { id: 'cross_bishop_bastard_scandal', delayMin: 1, delayMax: 2 },
          outcome: 'You place your hand upon his shoulder before the stunned household watch and name him your son. The soldiers erupt in cheers for their new young captain—while the Bishop turns pale and the highborn barons begin muttering behind their gloves.',
          log: 'Openly acknowledged your bastard son as a royal commander; troops cheered while churchmen and barons murmured.'
        },
        {
          label: 'Endow Him Quietly With a Private Command — Keep the Affair Hushed',
          hints: ['-75 Gold', '+12 Manpower', '+5 Loyalty', '-3 Favor', '?Barons May Whisper'],
          reaction: 'warn',
          effects: { gold: -75, manpower: 12, loyalty: 5, favor: -3 },
          setFlags: { bastard_status: 'secret', bastard_loyal: true },
          queue: { id: 'chain_bastard_3_loyal', delayMin: 2, delayMax: 3 },
          queueSecondary: { id: 'cross_noble_bastard_whispers', delayMin: 1, delayMax: 2 },
          outcome: 'He weighs your quiet offer, nods solemnly, and slips the signet back beneath his wool. "A shadow beside your throne is better than no father at all," he says—and takes command of your border outriders before dawn.',
          log: 'Quietly endowed your secret bastard son with gold and a discreet border command.'
        },
        {
          label: 'Deny His Mother, Seize the Ring & Banish Him From the Realm',
          hints: ['+8 Favor', '+4 Loyalty', '-6 Morale', '?He Will Turn to Your Enemies'],
          reaction: 'bad',
          effects: { favor: 8, loyalty: 4, morale: -6 },
          setFlags: { bastard_status: 'rejected', bastard_loyal: false },
          incFlag: { key: 'bastardAnger', delta: 2 },
          queue: { id: 'chain_bastard_3_claimant', delayMin: 1, delayMax: 2 },
          outcome: 'You call him a brazen impostor and order the watch to march him across the river. At the bridge he looks back once with eyes like cold flint: "If you have no son, Your Grace, perhaps your rivals will recognize royal blood."',
          log: 'Denied your bastard son and banished him across the border; he departed swearing bitter vengeance.'
        }
      ]
    },
    {
      id: 'chain_bastard_3_loyal',
      role: 'bastard',
      chain: 'bastard_son',
      stage: 3,
      forbidFlag: 'bastardDefected',
      title: 'Blood Proven on the Battlements (III)',
      text: function (state, courtier) {
        var intro = state.flags.bastard_status === 'acknowledged'
          ? courtier.name + ' strides in from the ramparts in polished half-plate, hailed warmly by your garrison.'
          : courtier.name + ' reports quietly from the outer curtain, mud-spattered from patrolling the marches.';
        return intro + ' "Our border watch is sharp, Father, and the young knights from three shires want to train under my banner. Grant me timber for practice butts and silver for steel caps, and I will forge a royal vanguard no rival dares test."';
      },
      choices: [
        {
          label: 'Fund His Royal Vanguard & Raise His Banner',
          hints: ['-60 Gold', '-18 Timber', '+18 Manpower', '+10 Morale', '+8 Loyalty'],
          reaction: 'good',
          effects: { gold: -60, timber: -18, manpower: 18, morale: 10, loyalty: 8 },
          setFlags: { bastard_champion: true },
          outcome: 'Crossbow bolts crack against straw butts from dawn till dusk. Eighteen eager young men-at-arms swear into your garrison beneath your son’s hawk-and-crown pennon.',
          log: 'Funded your bastard son’s royal vanguard; garrison morale and strength surged.'
        },
        {
          label: 'Keep Him Strictly on Garrison Patrol — No Personal Banner',
          hints: ['+8 Manpower', '+4 Loyalty', '?Cools His Zeal'],
          reaction: 'neutral',
          effects: { manpower: 8, loyalty: 4 },
          incFlag: { key: 'bastardAnger', delta: 1 },
          outcome: 'He salutes stiffly and returns to the outer battlements without complaint—though the warmth fades from his eyes.',
          log: 'Kept your bastard son on quiet garrison duties without his own banner.'
        },
        {
          label: 'Strip His Command to Appease Jealous Barons',
          hints: ['+10 Loyalty', '+8 Favor', '-10 Morale', '?Drives Him to Your Enemies'],
          reaction: 'bad',
          effects: { loyalty: 10, favor: 8, morale: -10 },
          setFlags: { bastard_loyal: false, bastard_status: 'rejected' },
          incFlag: { key: 'bastardAnger', delta: 2 },
          queue: { id: 'chain_bastard_3_claimant', delayMin: 1, delayMax: 2 },
          outcome: 'You take back his commission before the court. By midnight his quarters stand empty—and his horse tracks lead straight toward rival territory.',
          log: 'Stripped your bastard son of command to appease jealous lords; he rode into rival lands by night.'
        }
      ]
    },
    {
      id: 'chain_bastard_3_claimant',
      role: 'bastard',
      chain: 'bastard_son',
      stage: 3,
      forbidFlag: 'bastardDefected',
      title: 'The Claimant’s Banner at Your Gates (III)',
      text: function (state, courtier) {
        var riv = getScenarioRival(state, 'bastard_rival_id');
        var rText = riv
          ? riv.lordName + ' of ' + riv.name
          : 'a coalition of exiled border barons';
        return 'Horn blasts shatter the morning mist! Your scorned son ' + courtier.name + ' has ridden straight into the court of ' + rText + ', presenting sworn Ashford witnesses and proof of your affair. Seeing a golden weapon against your crown, ' + rText + ' has proclaimed him the "rightful neglected heir", swelled their banners with malcontent knights, and marched a Claimant Army toward your keep!';
      },
      choices: [
        {
          label: 'Man the Battlements — Break His Claimant Army at Your Walls!',
          hints: ['-6 Loyalty', '⚔ Immediate Claimant Siege', 'Son Defects Forever'],
          reaction: 'bad',
          effects: { loyalty: -6 },
          setFlags: { bastardDefected: true, bastard_loyal: false, bastard_status: 'defected' },
          rivalEffect: { mode: 'claimant_siege', targetKey: 'bastard_rival_id' },
          outcome: 'War horns answer from your towers as banners bearing your own quartered sigil march onto the field behind enemy battering rams. Your castle defenses must answer your scorned blood right now!',
          log: 'Your scorned bastard son allied with a rival lord and marched a Claimant Army against your castle walls!'
        },
        {
          label: 'Pour Gold & Papal Bribes to Discredit His Claim Before He Attacks',
          hints: ['-145 Gold', '-10 Loyalty', '+6 Favor', 'Rival Strengthened (+14 Gar)', 'Son Defects Forever'],
          reaction: 'warn',
          effects: { gold: -145, loyalty: -10, favor: 6 },
          setFlags: { bastardDefected: true, bastard_loyal: false, bastard_status: 'defected' },
          rivalEffect: { mode: 'garrison', delta: 14, targetKey: 'bastard_rival_id' },
          outcome: 'Frantic chests of silver and swift clerical affidavits halt the immediate march—yet your son remains permanently at your enemy’s right hand, swelling their border garrison with defiant knights.',
          log: 'Paid 145 Gold to stall your bastard son’s rival-backed claimant march; he defected to your enemies permanently.'
        }
      ]
    },

    // 3 RECURRING LOYAL BASTARD SON PETITIONS (active when bastard_loyal && !bastardDefected)
    {
      id: 'bastard_drill_vanguard',
      role: 'bastard',
      requiresFlag: 'bastard_loyal',
      forbidFlag: 'bastardDefected',
      title: 'Pike-and-Bow Drills in the Bailey',
      text: function (state, courtier) {
        return courtier.name + ' wipes sweat from his brow after drilling the wall-archers. "Half the shire levies draw too high when rams near the moat. Give me 35 Gold for bodkin arrowheads and extra beef rations, and our curtain walls will bristle like hedgehogs."';
      },
      choices: [
        {
          label: 'Supply Bodkin Arrows & Extra Rations',
          hints: ['-35 Gold', '-15 Food', '+12 Manpower', '+8 Morale'],
          reaction: 'good',
          effects: { gold: -35, food: -15, manpower: 12, morale: 8 },
          outcome: 'By sundown the watchmen are punching bodkins straight through oak planks at eighty paces, cheering your son’s name along the ramparts.',
          log: 'Your bastard son drilled the garrison into a sharp archer corps.'
        },
        {
          label: 'Keep the Coin — Let Them Drill With Practice Ash',
          hints: ['+4 Manpower', '+3 Loyalty'],
          reaction: 'neutral',
          effects: { manpower: 4, loyalty: 3 },
          outcome: 'He nods without argument and drills the watch steadily with blunted ash shafts.',
          log: 'Kept garrison drills modest under your bastard son’s eye.'
        }
      ]
    },
    {
      id: 'bastard_border_ambush',
      role: 'bastard',
      requiresFlag: 'bastard_loyal',
      forbidFlag: 'bastardDefected',
      requiresRival: true,
      title: 'A Daring Night Raid Across the Ford',
      text: function (state, courtier) {
        var riv = getScenarioRival(state, 'bastard_rival_id');
        var rName = riv ? (riv.lordName + '’s supply column near ' + riv.name) : 'a rival supply column';
        return courtier.name + ' spreads a charcoal sketch across your table. "My outriders spotted ' + rName + ' camped in a hollow with lax sentries. Let me take twenty riders across the ford tonight—we’ll burn their baggage, scatter their watch, and be back before Matins."';
      },
      choices: [
        {
          label: 'Authorize Your Son’s Night Raid',
          hints: ['+85 Gold', '+45 Food', 'Weakens Rival (-14 Gar)', '-4 Favor'],
          reaction: 'good',
          effects: { gold: 85, food: 45, weakenRival: 14, favor: -4 },
          outcome: 'Before dawn he rides back through your gatehouse grinning through soot, leading four captured grain wagons and a chest of enemy payroll silver!',
          log: 'Your bastard son led a brilliant night raid, seizing rival grain and payroll.'
        },
        {
          label: 'Forbid the Risk — Keep Him Safe Inside the Keep',
          hints: ['+5 Morale', '+4 Favor'],
          reaction: 'neutral',
          effects: { morale: 5, favor: 4 },
          outcome: 'He lets out a quiet breath, touched despite himself that you would not risk his neck in the dark.',
          log: 'Held your bastard son back from a risky night raid.'
        }
      ]
    },
    {
      id: 'bastard_knightly_joust',
      role: 'bastard',
      requiresFlag: 'bastard_loyal',
      forbidFlag: 'bastardDefected',
      title: 'A Sneering Baron at the Lists',
      text: function (state, courtier) {
        return 'At the seasonal tilt-yard, a haughty highborn knight sneered loudly at ' + courtier.name + '’s mother before the stands. Your son stands taut with bruised pride, gripping his lance. "Give me leave to unhorse him in fair joust, Father—not in blood, only in broken ash."';
      },
      choices: [
        {
          label: 'Let Him Ride the Lists & Defend His Mother’s Name',
          hints: ['+10 Morale', '+6 Manpower', '-4 Loyalty'],
          reaction: 'good',
          effects: { morale: 10, manpower: 6, loyalty: -4 },
          outcome: 'On the second pass your son shatters his lance squarely on the baron’s helm, sending the arrogant lord sprawling into the sawdust as the common folk roar!',
          log: 'Your bastard son unhorsed a mocking baron at the lists to roaring cheers.'
        },
        {
          label: 'Quiet the Quarrel & Fine the Insulting Baron',
          hints: ['+55 Gold', '+6 Loyalty', '+4 Favor'],
          reaction: 'good',
          effects: { gold: 55, loyalty: 6, favor: 4 },
          outcome: 'Your stern gavel forces the red-faced baron to pay a 55 Gold breach-of-peace fine, keeping order in the court while honoring your son.',
          log: 'Fined a mocking baron 55 Gold to protect court peace and your son’s honor.'
        }
      ]
    },

    // =========================================================================
    // NEW PETITIONER: THE ROYAL DIPLOMAT (Singular Envoy Relaying Foreign & Rival Offers)
    // =========================================================================
    {
      id: 'diplomat_trade_truce',
      role: 'diplomat',
      minTurn: 3,
      requiresRival: true,
      title: 'A Border Truce & Timber Compact',
      text: function (state, courtier) {
        var riv = getScenarioRival(state, 'diplomat_rival_id');
        var lord = riv ? (riv.lordName + ' of ' + riv.name) : 'a neighboring march lord';
        return courtier.name + ' returns from the border road and unrolls a wax-sealed letter from ' + lord + '. "I met with their stewards at the ford, Your Grace. They have no wish to bleed both marches this year—sign a three-season border truce and open the river toll-gates, and wagons of timber and silver will roll cleanly between our keeps."';
      },
      choices: [
        {
          label: 'Seal the 3-Season Truce & Open Border Trade',
          hints: ['+75 Gold', '+22 Timber', '+16 Rival Relation', '3-Season Truce'],
          reaction: 'good',
          effects: { gold: 75, timber: 22 },
          rivalEffect: { mode: 'truce', turns: 3, relationDelta: 16, targetKey: 'diplomat_rival_id' },
          outcome: 'Your diplomat rides back with the sealed treaty. Within the week, timber barges glide down the border river under white truce-pennants, swelling your stores and quieting the march.',
          log: 'Your Royal Diplomat sealed a three-season truce and timber compact with a neighboring realm.'
        },
        {
          label: 'Instruct Him to Demand a Heavy Toll Fee First',
          hints: ['+120 Gold', '-10 Rival Relation', '+4 Loyalty'],
          reaction: 'warn',
          effects: { gold: 120, loyalty: 4 },
          rivalEffect: { mode: 'relation', delta: -10, targetKey: 'diplomat_rival_id' },
          outcome: 'Your diplomat drives a hard bargain at the border ford, returning with 120 Gold in toll-silver—though the neighboring lord refuses to sign a lasting truce.',
          log: 'Your Royal Diplomat extracted 120 Gold in border tolls without granting a truce.'
        },
        {
          label: 'Reject Parley — Keep Your Swords Sharp for Conquest',
          hints: ['+8 Manpower', '+5 Loyalty', '-14 Rival Relation'],
          reaction: 'neutral',
          effects: { manpower: 8, loyalty: 5 },
          rivalEffect: { mode: 'relation', delta: -14, targetKey: 'diplomat_rival_id' },
          outcome: 'You hand the scroll back unsealed. Your war-eager knights cheer as your diplomat dispatches your cold refusal across the border.',
          log: 'Refused a border truce offer relayed by your Royal Diplomat.'
        }
      ]
    },
    {
      id: 'diplomat_border_ultimatum',
      role: 'diplomat',
      minTurn: 4,
      requiresRival: true,
      title: 'An Ultimatum From Across the March',
      text: function (state, courtier) {
        var riv = getScenarioRival(state, 'diplomat_rival_id');
        var lord = riv ? (riv.lordName + ' of ' + riv.name) : 'a rival border lord';
        return courtier.name + ' hurries into the hall carrying a grim ultimatum sent by ' + lord + '. "Their banners are already mustered along the river ridge, Your Grace. They demand 95 Gold as traditional march-tribute before sunset in exchange for three seasons of peace—or their outriders will test our curtain walls!"';
      },
      choices: [
        {
          label: 'Defy the Threat — "Tell Them to Meet Our Arrows!"',
          hints: ['+9 Loyalty', '+6 Morale', '-20 Rival Relation', '?Captain Alerts Watch'],
          reaction: 'good',
          effects: { loyalty: 9, morale: 6 },
          rivalEffect: { mode: 'relation', delta: -20, targetKey: 'diplomat_rival_id' },
          queueSecondary: { id: 'cross_captain_diplomat_alert', delayMin: 1, delayMax: 1 },
          outcome: 'Your hall erupts in iron-gauntleted applause. Your diplomat nods gravely and sends word of your defiance to the ridge while your Captain rushes to inspect the battlements.',
          log: 'Defied a border tribute ultimatum relayed by your Royal Diplomat; your court rallied behind your resolve.'
        },
        {
          label: 'Send 95 Gold to Buy Peace & a 3-Season Truce',
          hints: ['-95 Gold', '-6 Loyalty', '+18 Rival Relation', '3-Season Truce'],
          reaction: 'warn',
          effects: { gold: -95, loyalty: -6 },
          rivalEffect: { mode: 'truce', turns: 3, relationDelta: 18, targetKey: 'diplomat_rival_id' },
          outcome: 'Your barons scowl as your diplomat escorts the silver chests out the gate, yet enemy banners withdraw peacefully from the ridge for three full seasons.',
          log: 'Dispatched 95 Gold tribute via your Royal Diplomat to secure a three-season truce.'
        },
        {
          label: 'Have Him Offer Surplus Grain Instead of Gold',
          hints: ['-70 Food', '+10 Rival Relation', '2-Season Truce'],
          reaction: 'neutral',
          effects: { food: -70 },
          rivalEffect: { mode: 'truce', turns: 2, relationDelta: 10, targetKey: 'diplomat_rival_id' },
          outcome: 'Your shrewd diplomat convinces the rival’s quartermaster to accept seventy sacks of barley for their warhorses, securing a two-season pause along the march.',
          log: 'Appeased a threatening border lord with 70 Food negotiated by your Royal Diplomat.'
        }
      ]
    },
    {
      id: 'diplomat_alliance_offer',
      role: 'diplomat',
      minTurn: 4,
      requiresRival: true,
      title: 'A Whispered Pact Against Mutual Foes',
      text: function (state, courtier) {
        var riv = getScenarioRival(state, 'diplomat_rival_id');
        var lord = riv ? (riv.lordName + ' of ' + riv.name) : 'a rival house';
        return courtier.name + ' leans in beneath the tapestries with a coded letter slipped to him by ' + lord + '’s chamberlain. "They propose a quiet understanding, Your Grace: share border ciphers to weaken a third rival’s watch, and our two houses leave each other’s hamlets untouched."';
      },
      choices: [
        {
          label: 'Authorize the Secret Border Pact',
          hints: ['-35 Gold', 'Weakens Rival (-14 Gar)', '+16 Rival Relation', '3-Season Truce'],
          reaction: 'good',
          effects: { gold: -35, weakenRival: 14 },
          rivalEffect: { mode: 'truce', turns: 3, relationDelta: 16, targetKey: 'diplomat_rival_id' },
          outcome: 'Your diplomat exchanges maps and patrol ciphers by candlelight; joint outriders cripple a neighboring garrison while peace settles over your shared border.',
          log: 'Your Royal Diplomat brokered a secret intelligence pact, weakening a third border garrison.'
        },
        {
          label: 'Expose the Double-Dealing to the Papal State & Barons',
          hints: ['+10 Favor', '+7 Loyalty', '-16 Rival Relation'],
          reaction: 'good',
          effects: { favor: 10, loyalty: 7 },
          rivalEffect: { mode: 'relation', delta: -16, targetKey: 'diplomat_rival_id' },
          outcome: 'You read the coded letter aloud before the court and Papal clerks; your integrity shines even as furious riders carry the news back across the border.',
          log: 'Publicly exposed a rival house’s backroom scheme brought by your Royal Diplomat.'
        }
      ]
    },
    {
      id: 'diplomat_prisoner_ransom',
      role: 'diplomat',
      minTurn: 3,
      requiresRival: true,
      title: 'Ransom of Captured March Knights',
      text: function (state, courtier) {
        var riv = getScenarioRival(state, 'diplomat_rival_id');
        var lord = riv ? (riv.lordName + ' of ' + riv.name) : 'a bordering lord';
        return courtier.name + ' returns from parley under white flag with a parchment roll from ' + lord + ' listing fourteen of your border skirmishers captured in river fog. "They ask sixty Gold to return every man hale with his mail—otherwise they winter in irons."';
      },
      choices: [
        {
          label: 'Pay 60 Gold to Ransom Your Men Home',
          hints: ['-60 Gold', '+14 Manpower', '+8 Morale', '+10 Rival Relation'],
          reaction: 'good',
          effects: { gold: -60, manpower: 14, morale: 8 },
          rivalEffect: { mode: 'relation', delta: 10, targetKey: 'diplomat_rival_id' },
          outcome: 'Your diplomat delivers the ransom at dawn; fourteen battered, grateful soldiers march back through your gatehouse to cheering wives and comrades.',
          log: 'Your Royal Diplomat ransomed fourteen captured march soldiers safely home.'
        },
        {
          label: 'Seize Border Tolls & Threaten Reprisals Until Released',
          hints: ['+45 Gold', '+6 Manpower', '-15 Rival Relation', '+4 Loyalty'],
          reaction: 'warn',
          effects: { gold: 45, manpower: 6, loyalty: 4 },
          rivalEffect: { mode: 'relation', delta: -15, targetKey: 'diplomat_rival_id' },
          outcome: 'Your diplomat’s ice-cold ultimatum forces the rival to release half the captives immediately and leaves 45 Gold of seized toll-goods in your hands, though border fury rises.',
          log: 'Used stern border reprisals via your Royal Diplomat to recover half your captives.'
        }
      ]
    },
    {
      id: 'diplomat_overseas_mercenaries',
      role: 'diplomat',
      minTurn: 3,
      title: 'Dispatches From the Count of Flanders',
      text: function (state, courtier) {
        return courtier.name + ' presents a salt-stained charter bearing the black-lion seal of Flanders. "The Flemish factors at the coast sent this through me, Your Grace. Storms flooded their polders and their towns hunger for grain—ship 80 Food, and the Count will send seasoned crossbowmen and dressed stone from Ghent, or bright gold florins."';
      },
      choices: [
        {
          label: 'Trade Grain for Flemish Crossbowmen & Stone',
          hints: ['-80 Food', '+16 Manpower', '+34 Stone', '+5 Loyalty'],
          reaction: 'good',
          effects: { food: -80, manpower: 16, stone: 34, loyalty: 5 },
          outcome: 'Your diplomat arranges the quay shipment; Flemish cogs unload sixteen disciplined pavise crossbowmen and thirty-four heavy blocks of dressed Ghent stone.',
          log: 'Your Royal Diplomat traded grain with Flanders for seasoned crossbowmen and cut stone.'
        },
        {
          label: 'Sell the Grain for 140 Gold Florins',
          hints: ['-80 Food', '+140 Gold', '+4 Morale'],
          reaction: 'good',
          effects: { food: -80, gold: 140, morale: 4 },
          outcome: 'Heavy Flemish florins clink into your strongbox before the tide turns.',
          log: 'Sold 80 Food to Flanders for 140 Gold through your Royal Diplomat.'
        },
        {
          label: 'Keep Your Granaries Sealed for Your Own People',
          hints: ['+6 Morale'],
          reaction: 'neutral',
          effects: { morale: 6 },
          outcome: 'Townsfolk cheer as your diplomat sends polite regrets overseas and keeps every bushel safely inside your granaries.',
          log: 'Declined the Flemish grain trade relayed by your Royal Diplomat.'
        }
      ]
    },
    {
      id: 'diplomat_papal_nuncio',
      role: 'diplomat',
      minTurn: 4,
      title: 'A Gold-Bullated Dispatch From the Papal State',
      text: function (state, courtier) {
        return courtier.name + ' lays a gold-bullated parchment from the Papal State upon your oak table. "I spoke at length with the Pope’s couriers, Your Grace. His Holiness seeks noble patrons to endow a coastal pilgrims’ hospice—though my contacts hint a quiet secular toll-rebate could be negotiated instead, at the risk of Papal displeasure."';
      },
      choices: [
        {
          label: 'Endow the Pilgrims’ Hospice With Gold & Stone',
          hints: ['-75 Gold', '-18 Stone', '+18 Favor', '+6 Morale'],
          reaction: 'good',
          effects: { gold: -75, stone: -18, favor: 18, morale: 6 },
          outcome: 'Your diplomat seals the endowment charter; Papal couriers bless your banners before the entire court and carry glowing praise straight to the Pope.',
          log: 'Endowed a Papal State pilgrims’ hospice through your Royal Diplomat, earning high Papal favor.'
        },
        {
          label: 'Negotiate a Secular Church-Toll Rebate Instead',
          hints: ['+125 Gold', '-10 Favor', '+5 Loyalty'],
          reaction: 'warn',
          effects: { gold: 125, favor: -10, loyalty: 5 },
          outcome: 'After tense back-channel haggling by your diplomat, you retain 125 Gold in church-road tolls while the Papal couriers depart with tight-lipped frowns.',
          log: 'Kept 125 Gold in church tolls through back-channel diplomacy despite Papal displeasure.'
        }
      ]
    },

    // =========================================================================
    // 5 CROSS-PETITIONER REACTIVE PETITIONS (triggered by dealings with other courtiers)
    // =========================================================================
    {
      id: 'cross_bishop_vixen_warn',
      role: 'bishop',
      stage: 2,
      forbidFlag: 'vixenDeparted',
      title: 'The Bishop Warns of the Scarlet Temptress',
      text: function (state, courtier) {
        var vName = (state.courtiers.vixen && state.courtiers.vixen.name) || 'the Lady of Whispers';
        return courtier.name + ' shuts the solar doors with trembling hands. "Your Grace, every monk in the diocese whispers of ' + vName + ' gliding in and out of your hall in oxblood velvet! Men say she once walked your gate in beggar’s wool and traffics in blackmail and sin. Cast her out today before the Pope hears of this rot—or answer for the scandal!"';
      },
      choices: [
        {
          label: 'Heed the Bishop — Banish Her From Your Court Forever',
          hints: ['+14 Favor', '+6 Morale', '-6 Loyalty', 'Vixen Departs Forever'],
          reaction: 'good',
          effects: { favor: 14, morale: 6, loyalty: -6 },
          setFlags: { vixenDeparted: true, vixen_pact: 'banished_by_church' },
          incFlag: { key: 'hagAnger', delta: 3 },
          outcome: 'Your bailiffs bar the postern against her permanently. That night a single perfumed note slips under your door: "Enjoy the Bishop’s sermons, darling." She never troubles your hall again—while the clergy praise your virtue.',
          log: 'Heeded the Bishop’s warning and banished the Lady of Whispers permanently from your court.'
        },
        {
          label: 'Defend Her Counsel — "She Serves the Crown, Not the Cloister"',
          hints: ['+9 Loyalty', '+55 Gold', '-10 Favor'],
          reaction: 'warn',
          effects: { loyalty: 9, gold: 55, favor: -10 },
          outcome: 'The Bishop’s face darkens as he withdraws in stiff silence, while the Lady of Whispers quietly delivers 55 Gold in fresh baronial leverage that very evening.',
          log: 'Defended the Lady of Whispers against the Bishop’s warning, straining ties with the Pope.'
        },
        {
          label: 'Donate 65 Gold for Masses to Quiet the Clergy’s Tongues',
          hints: ['-65 Gold', '+6 Favor', '+3 Loyalty'],
          reaction: 'neutral',
          effects: { gold: -65, favor: 6, loyalty: 3 },
          outcome: 'Choir candles and fresh alms soothe the chapterhouse for now, letting you keep both your secrets and peace with the diocese.',
          log: 'Quietly paid 65 Gold in alms to calm the Bishop’s alarm over the Lady of Whispers.'
        }
      ]
    },
    {
      id: 'cross_noble_vixen_gossip',
      role: 'noble',
      stage: 2,
      forbidFlag: 'vixenDeparted',
      title: 'Barons Protest the Whisper-Broker',
      text: function (state, courtier) {
        var vName = (state.courtiers.vixen && state.courtiers.vixen.name) || 'that velvet spy';
        return courtier.name + ' slams a mailed gauntlet onto your council rail. "Half the shire lords swear ' + vName + ' is rummaging through their private bedchambers with your blessing! Do you rule by feudal charter, Your Grace, or by a courtesan’s blackmail?"';
      },
      choices: [
        {
          label: 'Promise to Curb Her Spies & Throw a Barons’ Hunt',
          hints: ['-45 Gold', '+12 Loyalty', '+4 Morale'],
          reaction: 'good',
          effects: { gold: -45, loyalty: 12, morale: 4 },
          outcome: 'Stag-hounds, spiced wine, and a royal promise of feudal courtesy win back the grumbling houses.',
          log: 'Pacified angry barons with a royal hunt after gossip over the Lady of Whispers.'
        },
        {
          label: 'Remind Them That Honest Barons Fear No Whispers',
          hints: ['+60 Gold', '-8 Loyalty', '+4 Favor'],
          reaction: 'warn',
          effects: { gold: 60, loyalty: -8, favor: 4 },
          outcome: 'Two suddenly nervous lords pay their overdue scutage on the spot, though the baronage leaves muttering darkly.',
          log: 'Faced down baronial protests over court whispers and collected overdue scutage.'
        }
      ]
    },
    {
      id: 'cross_bishop_bastard_scandal',
      role: 'bishop',
      stage: 2,
      title: 'Penance for the Ashford Affair',
      text: function (state, courtier) {
        var bName = (state.courtiers.bastard && state.courtiers.bastard.name) || 'your bastard son';
        return courtier.name + ' unfolds a stern parchment from the cathedral chapter. "Acknowledging ' + bName + ' before the entire court has brought your youthful affair at Ashford into full daylight, Your Grace. Endow an abbey chantry in public penance, or word of this scandal will travel straight to the Pope!"';
      },
      choices: [
        {
          label: 'Endow the Penance Chantry to Clear Your Name',
          hints: ['-75 Gold', '+15 Favor', '+4 Morale'],
          reaction: 'good',
          effects: { gold: -75, favor: 15, morale: 4 },
          outcome: 'Bells toll across the parish as your endowment quiets clerical gossip and restores warm standing with the Papal State.',
          log: 'Endowed a chantry in penance for the Ashford affair, restoring Papal Favor.'
        },
        {
          label: 'Refuse — "My Son’s Blood Needs No Apology"',
          hints: ['+10 Manpower', '+8 Morale', '-10 Favor'],
          reaction: 'warn',
          effects: { manpower: 10, morale: 8, favor: -10 },
          outcome: 'Your bold defiance wins roaring loyalty from the garrison and townsfolk alike, though the Bishop dispatches a frosty report to the Pope.',
          log: 'Refused church penance over your acknowledged bastard son; commoners cheered while clergy frowned.'
        }
      ]
    },
    {
      id: 'cross_noble_bastard_whispers',
      role: 'noble',
      stage: 2,
      title: 'Whispers Over the Secret Heir',
      text: function (state, courtier) {
        var bName = (state.courtiers.bastard && state.courtiers.bastard.name) || 'the young sellsword';
        return courtier.name + ' draws you aside after council. "Every banneret sees how swiftly ' + bName + ' rose from nowhere—and how much he wears your own brow. Confirm our baronial inheritance charters so the houses know no baseborn favorite will steal their lands."';
      },
      choices: [
        {
          label: 'Reaffirm Baronial Charters to Steady the Realm',
          hints: ['-40 Gold', '+12 Loyalty', '+4 Favor'],
          reaction: 'good',
          effects: { gold: -40, loyalty: 12, favor: 4 },
          outcome: 'Fresh royal seals calm the noble houses without costing your son his place at your side.',
          log: 'Reaffirmed baronial charters to quiet noble jealousy over your bastard son.'
        },
        {
          label: 'Remind Them the Crown Elevates Whom It Pleases',
          hints: ['+8 Manpower', '-7 Loyalty', '+6 Morale'],
          reaction: 'warn',
          effects: { manpower: 8, loyalty: -7, morale: 6 },
          outcome: 'Lowborn squires and watchmen cheer your merit-minded rule while several older earls cool toward your throne.',
          log: 'Asserted royal authority to elevate your bastard son despite noble grumbling.'
        }
      ]
    },
    {
      id: 'cross_captain_diplomat_alert',
      role: 'captain',
      stage: 2,
      title: 'Scouts Spotted After the Envoy’s Threat',
      text: function (state, courtier) {
        var riv = getScenarioRival(state, 'diplomat_rival_id');
        var rName = riv ? (riv.lordName + '’s outriders from ' + riv.name) : 'hostile border outriders';
        return courtier.name + ' hastens down from the gatehouse turret. "Since you defied that foreign envoy, ' + rName + ' have been probing our ditches after sunset! Give me timber for boiling-pitch cauldrons and double watch-pay, and we’ll send them scurrying."';
      },
      choices: [
        {
          label: 'Arm the Battlements & Double Watch Pay',
          hints: ['-35 Gold', '-15 Timber', '+12 Manpower', '+18 Build Progress'],
          reaction: 'good',
          effects: { gold: -35, timber: -15, manpower: 12, masonryBoost: 18 },
          outcome: 'Pitch cauldrons smoke along the parapets and twelve fresh watchmen man the wall-walk; enemy scouts vanish back across the ridge.',
          log: 'Captain fortified the battlements after defying a rival diplomat’s ultimatum.'
        },
        {
          label: 'Launch a Preemptive Counter-Sweep Across the Ridge',
          hints: ['-25 Gold', 'Weakens Rival (-12 Gar)', '+6 Loyalty'],
          reaction: 'good',
          effects: { gold: -25, weakenRival: 12, loyalty: 6 },
          outcome: 'Your Captain’s cavalry catches the enemy scouting camp asleep at dawn, scattering twelve border troopers!',
          log: 'Captain swept rival outriders off the border ridge after an envoy’s threat.'
        }
      ]
    },

    // =========================================================================
    // 12 MORE STANDALONE SCENARIOS ACROSS ALL EXISTING CHARACTERS
    // =========================================================================
    {
      id: 'peasant_flooded_millpond',
      role: 'peasant',
      title: 'The Burst Millpond Sluice',
      text: 'Spring thaw burst the oak sluice-gate of the royal watermill, flooding two barley crofts while halting the grindstones. The miller begs timber and silver before the grain rots.',
      choices: [
        {
          label: 'Repair the Sluice & Compensate the Crofters',
          hints: ['-25 Gold', '-14 Timber', '+55 Food', '+8 Morale'],
          reaction: 'good',
          effects: { gold: -25, timber: -14, food: 55, morale: 8 },
          outcome: 'Carpenters drive fresh oak pilings before sunset; the grindstones rumble back to life and grateful villagers fill your granary.',
          log: 'Repaired the burst millpond sluice and compensated flooded crofters.'
        },
        {
          label: 'Order Villagers to Mend It by Hand-Labor',
          hints: ['+35 Food', '-7 Morale'],
          reaction: 'bad',
          effects: { food: 35, morale: -7 },
          outcome: 'Mud-soaked tenants haul stones till midnight to plug the weir, saving the flour while grumbling bitterly.',
          log: 'Ordered peasants to mend the burst millpond sluice without pay.'
        }
      ]
    },
    {
      id: 'peasant_poacher_stag',
      role: 'peasant',
      title: 'The Poacher’s Winter Stag',
      text: 'Foresters dragged a starving woodcutter into the bailey beside a slain royal hart. His wife weeps that three children would have perished without venison.',
      choices: [
        {
          label: 'Spare Him & Enlist His Bow in Your Watch',
          hints: ['+4 Manpower', '+25 Food', '+9 Morale', '-4 Loyalty'],
          reaction: 'good',
          effects: { manpower: 4, food: 25, morale: 9, loyalty: -4 },
          outcome: 'The dead-eye woodsman swears fealty on the spot and shares half the venison with the garrison kitchen.',
          log: 'Pardoned a starving poacher and recruited his bow into your castle watch.'
        },
        {
          label: 'Enforce Forest Law & Confiscate the Stag',
          hints: ['+30 Food', '+7 Loyalty', '-8 Morale'],
          reaction: 'warn',
          effects: { food: 30, loyalty: 7, morale: -8 },
          outcome: 'The barons nod approvingly at your defense of royal forest law while the village falls hushed.',
          log: 'Upheld royal forest law against a stag poacher.'
        }
      ]
    },
    {
      id: 'noble_hunting_hawk',
      role: 'noble',
      title: 'The Stolen Gyrfalcon',
      text: 'Two rival barons are nearly drawing swords in your hall over a prized white gyrfalcon that flew from one estate’s mews into the other’s dovecote.',
      choices: [
        {
          label: 'Buy the Falcon for the Royal Mews & Compensate Both',
          hints: ['-40 Gold', '+11 Loyalty', '+4 Morale'],
          reaction: 'good',
          effects: { gold: -40, loyalty: 11, morale: 4 },
          outcome: 'Both hot-headed lords sheath their blades satisfied, and the snow-white hawk becomes the pride of your court.',
          log: 'Settled a baronial feud by purchasing a prized white gyrfalcon for the crown.'
        },
        {
          label: 'Fine Both Hotheads for Brawling in Your Presence',
          hints: ['+70 Gold', '-6 Loyalty'],
          reaction: 'warn',
          effects: { gold: 70, loyalty: -6 },
          outcome: 'Seventy Gold in court fines clinks into your coffer while both barons leave glaring.',
          log: 'Fined two feuding barons 70 Gold for brawling over a hawk.'
        }
      ]
    },
    {
      id: 'noble_orphan_wardship',
      role: 'noble',
      title: 'Wardship of the Briarwood Heiress',
      text: 'An elderly knight died without sons, leaving a rich timber manor and a young ward. Two houses bid generously for her wardship—or you may hold the manor under honest crown stewardship.',
      choices: [
        {
          label: 'Hold Honest Crown Stewardship & Harvest Fallen Timber',
          hints: ['+35 Gold', '+28 Timber', '+7 Loyalty', '+5 Favor'],
          reaction: 'good',
          effects: { gold: 35, timber: 28, loyalty: 7, favor: 5 },
          outcome: 'Your honest stewardship earns warm applause from both the Church and the shire knights while supplying 28 Timber.',
          log: 'Held the Briarwood wardship honorably under crown stewardship.'
        },
        {
          label: 'Auction the Wardship to the Highest Noble Bidder',
          hints: ['+135 Gold', '-6 Favor', '-5 Morale'],
          reaction: 'warn',
          effects: { gold: 135, favor: -6, morale: -5 },
          outcome: 'A wealthy earl pays 135 Gold on the nail, though priests mutter against trafficking in orphans.',
          log: 'Auctioned the Briarwood wardship for 135 Gold.'
        }
      ]
    },
    {
      id: 'bishop_bell_founder',
      role: 'bishop',
      title: 'Casting the Great Abbey Bell',
      text: 'A master bronze-founder has arrived to cast a deep-toned bell for the parish spire, audible across three valleys—and useful as an alarm bell if raiders cross the ford.',
      choices: [
        {
          label: 'Sponsor the Bronze Bell & Watch-Belfry',
          hints: ['-55 Gold', '+12 Favor', '+7 Morale', '+4 Loyalty'],
          reaction: 'good',
          effects: { gold: -55, favor: 12, morale: 7, loyalty: 4 },
          outcome: 'When the molten bronze cools and tolls for the first time, villagers weep with joy and your watch gains an unmistakable raid alarm.',
          log: 'Sponsored a great bronze bell for the parish spire and raid alarm.'
        },
        {
          label: 'Ask the Founder to Cast Iron Bolts & Portcullis Chains Instead',
          hints: ['-35 Gold', '+18 Build Progress', '+8 Manpower', '-5 Favor'],
          reaction: 'neutral',
          effects: { gold: -35, masonryBoost: 18, manpower: 8, favor: -5 },
          outcome: 'Your gatehouse gains heavy forged chains and iron-shod bolts, though the Bishop sighs for his silent spire.',
          log: 'Redirected the visiting bronze-founder to forge gatehouse chains and bolts.'
        }
      ]
    },
    {
      id: 'bishop_white_pilgrims',
      role: 'bishop',
      title: 'Pilgrims of the White Cross',
      text: 'Three hundred barefoot pilgrims bound for a coastal shrine ask permission to camp beside your outer bailey and draw bread from your ovens for two nights.',
      choices: [
        {
          label: 'Feed the Pilgrims & Provide Escort Guards',
          hints: ['-45 Food', '+14 Favor', '+8 Morale'],
          reaction: 'good',
          effects: { food: -45, favor: 14, morale: 8 },
          outcome: 'Hymns echo under the stars; the pilgrims spread tales of your royal charity all the way to the Papal State.',
          log: 'Sheltered and fed three hundred pilgrims beside your castle walls.'
        },
        {
          label: 'Charge a Bridge Penny & Sell Them Market Bread',
          hints: ['+80 Gold', '-4 Favor'],
          reaction: 'neutral',
          effects: { gold: 80, favor: -4 },
          outcome: 'Your toll-clerks gather 80 Gold in copper pennies while town bakers sell out every loaf.',
          log: 'Collected bridge tolls and market silver from passing pilgrims.'
        }
      ]
    },
    {
      id: 'merchant_lubeck_cog',
      role: 'merchant',
      title: 'The Amber Cog From Lübeck',
      text: 'A broad-beamed Hanseatic cog carrying Baltic amber, salted herring, and seasoned pine spars has anchored in the estuary—willing to trade at steep discount before autumn gales.',
      choices: [
        {
          label: 'Buy Salted Herring & Baltic Timber Spars',
          hints: ['-65 Gold', '+85 Food', '+32 Timber'],
          reaction: 'good',
          effects: { gold: -65, food: 85, timber: 32 },
          outcome: 'Barrels of salt herring pack your cellar and tall Baltic spars stack neatly beside the masons’ yard.',
          log: 'Purchased salt herring and Baltic timber from a Lübeck merchant cog.'
        },
        {
          label: 'Buy Carved Amber Beads for Noble Gifts',
          hints: ['-45 Gold', '+11 Loyalty', '+6 Favor'],
          reaction: 'good',
          effects: { gold: -45, loyalty: 11, favor: 6 },
          outcome: 'Honey-gold amber rosaries and brooches delight both your barons and the cathedral clergy.',
          log: 'Gifted Baltic amber from Lübeck to barons and prelates.'
        }
      ]
    },
    {
      id: 'merchant_counterfeit_groats',
      role: 'merchant',
      title: 'Lead-Core Groats in the Market',
      text: 'Your money-changers caught a silver-clipped pouch of counterfeit lead groats circulating through the market stalls. Panic threatens to stall next week’s fair.',
      choices: [
        {
          label: 'Guarantee Honest Coin & Seize the Forger’s Die',
          hints: ['-35 Gold', '+9 Morale', '+8 Loyalty', '+4 Favor'],
          reaction: 'good',
          effects: { gold: -35, morale: 9, loyalty: 8, favor: 4 },
          outcome: 'Your bailiffs smash the hidden basement mint before dusk and redeem honest merchants’ silver, restoring booming trade.',
          log: 'Smashed a counterfeit mint and backed honest royal silver.'
        },
        {
          label: 'Confiscate All Suspect Purses Into the Treasury',
          hints: ['+95 Gold', '-10 Morale', '-5 Loyalty'],
          reaction: 'bad',
          effects: { gold: 95, morale: -10, loyalty: -5 },
          outcome: 'Your taxmen sweep up 95 Gold worth of silver alongside the bad lead, leaving furious market-folk muttering.',
          log: 'Swept suspect market purses into the royal treasury.'
        }
      ]
    },
    {
      id: 'mason_secret_mortar',
      role: 'mason',
      title: 'Volcanic Ash Mortar From Naples',
      text: 'A traveling Italian mason offers two casks of red pozzolana ash that sets rock-hard even in damp moats—doubling the speed of current stone footings.',
      choices: [
        {
          label: 'Buy the Pozzolana Casks & Mix Fresh Mortar',
          hints: ['-50 Gold', '+20 Stone', '+28 Build Progress'],
          reaction: 'good',
          effects: { gold: -50, stone: 20, masonryBoost: 28 },
          outcome: 'Your builders marvel as the red mortar locks cut blocks together like solid bedrock, surging construction forward!',
          log: 'Bought Italian pozzolana ash mortar, dramatically accelerating castle masonry.'
        },
        {
          label: 'Stick to Local Lime & Hire Extra Quarrymen Instead',
          hints: ['-25 Gold', '+32 Stone'],
          reaction: 'good',
          effects: { gold: -25, stone: 32 },
          outcome: 'Fresh sleds of pale limestone pile high in the castle yard.',
          log: 'Spent 25 Gold hiring extra local quarrymen for limestone.'
        }
      ]
    },
    {
      id: 'mason_cracked_buttress',
      role: 'mason',
      title: 'Frost-Heave Under the North Footing',
      text: 'Heavy rains exposed a shifting clay seam beneath a stone buttress. Fixing it promptly takes timber shoring and cut blocks, or we can patch it cheaply with rubble.',
      choices: [
        {
          label: 'Shore Properly With Oak & Dressed Ashlar',
          hints: ['-14 Stone', '-12 Timber', '+22 Build Progress', '+5 Loyalty'],
          reaction: 'good',
          effects: { stone: -14, timber: -12, masonryBoost: 22, loyalty: 5 },
          outcome: 'Deep oak pilings lock the footing solid—your Master Mason beams with pride at your workmanship.',
          log: 'Properly shored up a shifting clay seam under the castle footings.'
        },
        {
          label: 'Fill the Seam With Loose Quarry Rubble',
          hints: ['+25 Gold', '-4 Morale'],
          reaction: 'warn',
          effects: { gold: 25, morale: -4 },
          outcome: 'A quick rubble fill saves materials for now, though the Master Mason shakes his head over the shortcut.',
          log: 'Patched a shifting castle footing cheaply with loose rubble.'
        }
      ]
    },
    {
      id: 'captain_deserter_confession',
      role: 'captain',
      title: 'The Enemy Deserter at the Postern',
      text: 'A shivering sergeant wearing a rival lord’s torn surcoat surrendered at dawn, offering to reveal his former captain’s weak gate-bolts in exchange for sanctuary and coin.',
      choices: [
        {
          label: 'Grant Sanctuary & Reward His Intelligence',
          hints: ['-30 Gold', '+6 Manpower', 'Weakens Rival (-14 Gar)'],
          reaction: 'good',
          effects: { gold: -30, manpower: 6, weakenRival: 14 },
          outcome: 'His sketches prove dead accurate—six fellow runaways follow him into your service while the rival watch scrambles to replace compromised locks.',
          log: 'Welcomed a rival deserter whose intelligence weakened an enemy garrison.'
        },
        {
          label: 'Return Him Bound to His Lord as a Gesture of Honor',
          hints: ['+8 Favor', '+8 Loyalty'],
          reaction: 'good',
          effects: { favor: 8, loyalty: 8 },
          outcome: 'Chivalric heralds across the march praise your strict knightly honor.',
          log: 'Returned a rival deserter in a display of feudal chivalry.'
        }
      ]
    },
    {
      id: 'captain_fire_arrows',
      role: 'captain',
      title: 'Tow-and-Pitch Fire Arrows',
      text: 'Your fletcher devised iron-caged fire arrows soaked in pine resin and sulfur—terrifying against enemy siege rams and wooden mantlets.',
      choices: [
        {
          label: 'Stock Every Tower Quiver With Fire Arrows',
          hints: ['-30 Gold', '-14 Timber', '+10 Manpower', '+6 Morale'],
          reaction: 'good',
          effects: { gold: -30, timber: -14, manpower: 10, morale: 6 },
          outcome: 'Flaming arcs light the dusk practice field as cheering archers stack resin-tipped sheaves in every corner tower.',
          log: 'Equipped your castle towers with iron-caged fire arrows.'
        },
        {
          label: 'Keep Plain Steel Arrows — Too Much Risk of Roof Fires',
          hints: ['+20 Timber', '+4 Loyalty'],
          reaction: 'neutral',
          effects: { timber: 20, loyalty: 4 },
          outcome: 'Your cautious ruling spares dry granary thatch and adds 20 Timber to the yard.',
          log: 'Declined fire arrows to protect dry castle roofs.'
        }
      ]
    }
  ];

  // =========================================================================
  // 10 OPTIONAL FOLKLORE SCENARIOS (active ONLY when Folklore Mode is enabled)
  // =========================================================================
  var FOLKLORE_POOL = [
    {
      id: 'folk_fey_stone',
      role: 'stranger',
      folklore: true,
      title: 'The Mossy Boundary Monolith',
      text: 'Your quarrymen unearthed a spiral-carved standing stone humming faintly in the mist. A pale hooded woman warns that breaking it wakes the old lords beneath the hill.',
      choices: [
        {
          label: 'Leave the Monolith Untouched & Lay Milk Beside It',
          hints: ['+8 Morale', '-4 Favor', '+35 Food'],
          reaction: 'good',
          effects: { morale: 8, favor: -4, food: 35 },
          log: 'Spared the fey standing stone; the valley orchards blossomed early.'
        },
        {
          label: 'Smash It Into Curtain-Wall Ashlar',
          hints: ['+38 Stone', '+6 Favor', '-8 Morale', '?Eerie Omen'],
          reaction: 'warn',
          effects: { stone: 38, favor: 6, morale: -8 },
          queue: { id: 'folk_fey_wrath', delayMin: 2, delayMax: 4 },
          log: 'Quarried the ancient standing stone; eerie fog crept over the ditch.'
        }
      ]
    },
    {
      id: 'folk_fey_wrath',
      role: 'mason',
      folklore: true,
      chain: 'fey_stone',
      stage: 2,
      title: 'Unset Mortar at Midnight',
      text: 'Every block cut from the spiral monolith was found neatly stacked back on the grass at dawn—not a single sentry heard a sound.',
      choices: [
        {
          label: 'Have the Bishop Sprinkle Holy Water & Rebuild',
          hints: ['-25 Gold', '+6 Favor', '+12 Build Progress'],
          reaction: 'neutral',
          effects: { gold: -25, favor: 6, masonryBoost: 12 },
          log: 'Blessed the stubborn stones; at last they held their mortar.'
        },
        {
          label: 'Return the Stones to the Hill',
          hints: ['-18 Stone', '+7 Morale'],
          reaction: 'good',
          effects: { stone: -18, morale: 7 },
          log: 'Returned the fey stones to the hill; the uncanny fog lifted.'
        }
      ]
    },
    {
      id: 'folk_ghost_vespers',
      role: 'stranger',
      folklore: true,
      title: 'Ghostly Vespers of St. Bede',
      text: 'Watchmen swear pale chanting monks walk in procession through the ruined chapel at midnight, carrying lanterns that cast no heat.',
      choices: [
        {
          label: 'Endow a Requiem Mass for Their Rest',
          hints: ['-35 Gold', '+12 Favor', '+7 Morale'],
          reaction: 'good',
          effects: { gold: -35, favor: 12, morale: 7 },
          log: 'Chanted a solemn requiem; the phantom vespers faded in golden peace.'
        },
        {
          label: 'Search the Ruined Crypt Beneath Their Steps',
          hints: ['+95 Gold', '-6 Favor', '-5 Morale'],
          reaction: 'warn',
          effects: { gold: 95, favor: -6, morale: -5 },
          log: 'Unearthed a forgotten silver chalice beneath the haunted chapel.'
        }
      ]
    },
    {
      id: 'folk_cursed_ring',
      role: 'mason',
      folklore: true,
      title: 'The Black Iron Signet',
      text: 'Ditch-diggers found a cold iron ring engraved with a crowned serpent. Whichever mason wears it works twice as fast—yet wakes screaming of drowning.',
      choices: [
        {
          label: 'Melt It Down in the Forge',
          hints: ['+7 Favor', '+4 Morale'],
          reaction: 'good',
          effects: { favor: 7, morale: 4 },
          log: 'Consigned the uncanny serpent ring to the smithy flames.'
        },
        {
          label: 'Lock It in the Royal Vault & Study Its Runes',
          hints: ['+75 Gold', '+22 Build Progress', '-8 Favor'],
          reaction: 'warn',
          effects: { gold: 75, masonryBoost: 22, favor: -8 },
          log: 'Kept the cold iron signet; builders worked feverishly through the dusk.'
        }
      ]
    },
    {
      id: 'folk_green_man',
      role: 'stranger',
      folklore: true,
      seasons: ['Spring', 'Summer'],
      title: 'The Green Man’s Tithe',
      text: 'Woodcutters found oak saplings twisted overnight into an arch across the logging trail, hung with antlers and fresh honeycomb.',
      choices: [
        {
          label: 'Leave the Ancient Grove Uncut',
          hints: ['-10 Timber', '+55 Food', '+8 Morale', '-3 Favor'],
          reaction: 'good',
          effects: { timber: -10, food: 55, morale: 8, favor: -3 },
          log: 'Respected the Green Man’s grove; hives and fields overflowed.'
        },
        {
          label: 'Fell the Grove & Bless the Axes',
          hints: ['+36 Timber', '+6 Favor', '-6 Morale'],
          reaction: 'warn',
          effects: { timber: 36, favor: 6, morale: -6 },
          log: 'Felled the ancient timber arch under priestly blessing.'
        }
      ]
    },
    {
      id: 'folk_weeping_well',
      role: 'peasant',
      folklore: true,
      title: 'The Weeping Well',
      text: 'Before dawn, the courtyard well-water ran clear as silver and cured a boy’s winter cough. Now folk whisper it is either a saint’s miracle or a nixie’s bargain.',
      choices: [
        {
          label: 'Build a Stone Shrine Over the Well',
          hints: ['-20 Gold', '-10 Stone', '+10 Morale', '+10 Favor'],
          reaction: 'good',
          effects: { gold: -20, stone: -10, morale: 10, favor: 10 },
          log: 'Crowned the healing well with carved ashlar; pilgrims blessed your keep.'
        },
        {
          label: 'Charge a Silver Farthing per Pitcher',
          hints: ['+75 Gold', '-6 Favor', '-6 Morale'],
          reaction: 'warn',
          effects: { gold: 75, favor: -6, morale: -6 },
          log: 'Sold water from the miraculous well; by week’s end it tasted merely of chalk.'
        }
      ]
    },
    {
      id: 'folk_phantom_knight',
      role: 'captain',
      folklore: true,
      title: 'The Grey Knight on the Causeway',
      text: 'A rider in rusted antique mail halted before the gatehouse, pointed silently toward the eastern hills, and vanished when the bell tolled prime.',
      choices: [
        {
          label: 'Heed the Omen & Drill the Watch',
          hints: ['-15 Gold', '+12 Manpower', '+6 Loyalty'],
          reaction: 'good',
          effects: { gold: -15, manpower: 12, loyalty: 6 },
          log: 'Heeded the spectral warning and sharpened the castle watch.'
        },
        {
          label: 'Dismiss It as Ale & Fog',
          hints: ['+4 Favor', '-4 Morale'],
          reaction: 'neutral',
          effects: { favor: 4, morale: -4 },
          log: 'Scolded the sentries for seeing ghosts in valley mist.'
        }
      ]
    },
    {
      id: 'folk_witch_poultice',
      role: 'stranger',
      folklore: true,
      title: 'The Wise-Woman’s Marsh Poultice',
      text: 'Marsh fever creeps through the lower cottages. Old Mother Morwen offers bitter willow-bark draughts that heal fast, though the archdeacon mutters of charms.',
      choices: [
        {
          label: 'Buy Her Poultices for the Cottages',
          hints: ['-25 Gold', '+10 Morale', '+6 Manpower', '-6 Favor'],
          reaction: 'good',
          effects: { gold: -25, morale: 10, manpower: 6, favor: -6 },
          log: 'Mother Morwen’s bitter draughts broke the marsh fever overnight.'
        },
        {
          label: 'Rely Solely on Prayer & Abbey Herbs',
          hints: ['+9 Favor', '-5 Manpower', '-4 Morale'],
          reaction: 'neutral',
          effects: { favor: 9, manpower: -5, morale: -4 },
          log: 'Refused folk charms; the abbey tended the sick as best it could.'
        }
      ]
    },
    {
      id: 'folk_red_comet',
      role: 'stranger',
      folklore: true,
      title: 'The Bearded Star Over the Keep',
      text: 'A fiery red comet trails sparks across the northern sky. Peasants kneel in the mud crying that crowns shall topple before the next harvest.',
      choices: [
        {
          label: 'Proclaim It Heaven’s Sign of Your Victory',
          hints: ['+9 Loyalty', '+8 Morale', '-5 Favor'],
          reaction: 'good',
          effects: { loyalty: 9, morale: 8, favor: -5 },
          log: 'Turned the blazing comet into a bold omen for your banners.'
        },
        {
          label: 'Lead a Fasting Procession with the Bishop',
          hints: ['+12 Favor', '+4 Morale', '+25 Food'],
          reaction: 'good',
          effects: { favor: 12, morale: 4, food: 25 },
          log: 'Led a solemn fast beneath the comet, soothing fearful hearts.'
        }
      ]
    },
    {
      id: 'folk_moat_bell',
      role: 'stranger',
      folklore: true,
      title: 'The Sunken Bell Beneath the Ford',
      text: 'Fishermen swear an ancient bronze bell rings underwater whenever treachery approaches. An abbess offers to dive for its clapper or leave it to guard your waters.',
      choices: [
        {
          label: 'Leave the Bell to Watch the Waters',
          hints: ['+6 Morale', '+6 Loyalty', '+10 Build Progress'],
          reaction: 'good',
          effects: { morale: 6, loyalty: 6, masonryBoost: 10 },
          log: 'Left the sunken bell undisturbed; sentries felt safer on the ramparts.'
        },
        {
          label: 'Dredge the Bronze & Cast It Into Coin',
          hints: ['+95 Gold', '-6 Morale', '-4 Favor'],
          reaction: 'warn',
          effects: { gold: 95, morale: -6, favor: -4 },
          log: 'Dredged the ancient river bell and melted its bronze.'
        }
      ]
    }
  ];

  // Build quick lookup by ID for delayed event chains
  var BY_ID = {};
  HISTORICAL_POOL.concat(FOLKLORE_POOL).forEach(function (ev) {
    BY_ID[ev.id] = ev;
  });

  function getLivingRivals(state) {
    if (!state || !Array.isArray(state.provinces)) return [];
    return state.provinces.filter(function (p) { return p.owner !== 'player'; });
  }

  function getScenarioRival(state, flagKey) {
    var rivals = getLivingRivals(state);
    if (!rivals.length) return null;
    if (flagKey && state.flags && state.flags[flagKey] != null) {
      var existing = state.provinces[state.flags[flagKey]];
      if (existing && existing.owner !== 'player') return existing;
    }
    var chosen = rivals[0];
    if (flagKey && state.flags) state.flags[flagKey] = chosen.id;
    return chosen;
  }

  function assignRivalForEvent(state, ev, rng) {
    var rivals = getLivingRivals(state);
    if (!rivals.length) return;
    if (ev.role === 'diplomat' && ev.requiresRival) {
      var pick = rng ? rng.pick(rivals) : rivals[0];
      state.flags.diplomat_rival_id = pick.id;
    } else if (ev.id === 'chain_bastard_3_claimant' || (ev.role === 'bastard' && ev.requiresRival)) {
      var bPick = rng ? rng.pick(rivals) : rivals[0];
      state.flags.bastard_rival_id = bPick.id;
    }
  }

  function isDrawableRandomly(ev, state) {
    // Only stage 1 (or standalone events without stage > 1) are drawn randomly
    if (ev.stage && ev.stage > 1) return false;
    if (ev.minTurn && state.turn < ev.minTurn) return false;
    if (ev.requiresFlag && !state.flags[ev.requiresFlag]) return false;
    if (ev.forbidFlag && state.flags[ev.forbidFlag]) return false;
    if (ev.requiresRival && !getLivingRivals(state).length) return false;
    if (ev.seasons && ev.seasons.indexOf(KC.WorldData.SEASONS[state.seasonIndex]) === -1) return false;
    // Prevent repeating recent events or repeating a chain
    if (ev.chain && state.flags['chain_started_' + ev.chain]) return false;
    if (state.recentEventIds.indexOf(ev.id) !== -1) return false;
    return true;
  }

  function drawSeasonPetitions(state, rng) {
    var count = rng.chance(0.45) ? 3 : 2;
    var selected = [];
    var usedIds = {};

    // 1. Pop due delayed chain events first (up to 2 per season), respecting forbidFlag exits
    var remainingQueue = [];
    for (var i = 0; i < state.delayedQueue.length; i++) {
      var item = state.delayedQueue[i];
      var qEv = BY_ID[item.id];
      if (!qEv) continue;
      // Drop queued events for departed/defected petitioners permanently
      if (qEv.forbidFlag && state.flags[qEv.forbidFlag]) continue;
      if (item.dueTurn <= state.turn && selected.length < count && !usedIds[item.id]) {
        selected.push(qEv);
        usedIds[item.id] = true;
      } else {
        remainingQueue.push(item);
      }
    }
    state.delayedQueue = remainingQueue;

    // 2. Fill remaining slots from the unified historical + folklore pool
    var allPool = HISTORICAL_POOL.concat(FOLKLORE_POOL);

    var candidates = allPool.filter(function (ev) {
      return !usedIds[ev.id] && isDrawableRandomly(ev, state);
    });

    // Fallback if recentEventIds exhausted pool
    if (candidates.length < (count - selected.length)) {
      candidates = allPool.filter(function (ev) {
        if (ev.stage && ev.stage > 1) return false;
        if (ev.minTurn && state.turn < ev.minTurn) return false;
        if (ev.requiresFlag && !state.flags[ev.requiresFlag]) return false;
        if (ev.forbidFlag && state.flags[ev.forbidFlag]) return false;
        if (ev.requiresRival && !getLivingRivals(state).length) return false;
        if (ev.chain && state.flags['chain_started_' + ev.chain]) return false;
        return !usedIds[ev.id];
      });
    }

    var shuffled = rng.shuffle(candidates);

    // Late-game Hag chain: Turn 6+ (guaranteed by Turn 9 unless departed)
    if (state.turn >= 6 && !state.flags['chain_started_hag_vixen'] && !state.flags.vixenDeparted && BY_ID.chain_hag_1 && !usedIds.chain_hag_1 && selected.length < count) {
      if (state.turn >= 9 || rng.chance(0.45)) {
        selected.push(BY_ID.chain_hag_1);
        usedIds.chain_hag_1 = true;
      }
    }

    // Late-game Bastard Son chain: Turn 8+ (guaranteed by Turn 11 unless defected)
    if (state.turn >= 8 && !state.flags['chain_started_bastard_son'] && !state.flags.bastardDefected && BY_ID.chain_bastard_1 && !usedIds.chain_bastard_1 && selected.length < count) {
      if (state.turn >= 11 || rng.chance(0.42)) {
        selected.push(BY_ID.chain_bastard_1);
        usedIds.chain_bastard_1 = true;
      }
    }

    // Once unmasked and NOT departed, let the Vixen return periodically (~24% chance per season)
    if (state.flags.vixen_unmasked && !state.flags.vixenDeparted && selected.length < count && rng.chance(0.24)) {
      var vixenCands = shuffled.filter(function (e) { return e.role === 'vixen' && !usedIds[e.id]; });
      if (vixenCands.length) {
        selected.push(vixenCands[0]);
        usedIds[vixenCands[0].id] = true;
      }
    }

    // Loyal Bastard Son recurring petitions (~22% chance per season while loyal & not defected)
    if (state.flags.bastard_loyal && !state.flags.bastardDefected && selected.length < count && rng.chance(0.22)) {
      var bastardCands = shuffled.filter(function (e) { return e.role === 'bastard' && !usedIds[e.id]; });
      if (bastardCands.length) {
        selected.push(bastardCands[0]);
        usedIds[bastardCands[0].id] = true;
      }
    }

    // Foreign / Rival Diplomat periodic arrival (~26% chance per season from Turn 3+)
    if (state.turn >= 3 && selected.length < count && rng.chance(0.26)) {
      var dipCands = shuffled.filter(function (e) { return e.role === 'diplomat' && !usedIds[e.id]; });
      if (dipCands.length) {
        selected.push(dipCands[0]);
        usedIds[dipCands[0].id] = true;
      }
    }

    // Prioritize a folklore event ~28% of the time if none selected yet
    if (rng.chance(0.28)) {
      var folkCands = shuffled.filter(function (e) { return e.folklore && !usedIds[e.id]; });
      if (folkCands.length && selected.length < count) {
        selected.push(folkCands[0]);
        usedIds[folkCands[0].id] = true;
      }
    }

    for (var j = 0; j < shuffled.length && selected.length < count; j++) {
      var ev = shuffled[j];
      if (!usedIds[ev.id]) {
        selected.push(ev);
        usedIds[ev.id] = true;
      }
    }

    // Track recent event IDs (last 20), started chains, rival targets, and vixen unmasking flag
    selected.forEach(function (ev) {
      assignRivalForEvent(state, ev, rng);
      state.recentEventIds.push(ev.id);
      if (ev.chain) {
        state.flags['chain_started_' + ev.chain] = true;
      }
      if (ev.role === 'vixen') {
        state.flags.vixen_unmasked = true;
      }
    });
    if (state.recentEventIds.length > 20) {
      state.recentEventIds = state.recentEventIds.slice(state.recentEventIds.length - 20);
    }

    return selected.map(function (ev) {
      return buildPetition(state, ev);
    });
  }

  function buildPetition(state, ev) {
    var courtier = state.courtiers[ev.role] || state.courtiers.peasant;
    var hagCourtier = state.courtiers.hag || courtier;
    var body = typeof ev.text === 'function' ? ev.text(state, courtier) : ev.text;
    var prelude = typeof ev.preludeText === 'function' ? ev.preludeText(state, hagCourtier) : (ev.preludeText || null);

    var speakerName = ev.speakerNameOverride || courtier.name;
    var speakerTitle = ev.speakerTitleOverride || courtier.title;
    var portrait = ev.portraitOverride || courtier.portrait;

    if (ev.role === 'bastard') {
      if (state.flags.bastard_status === 'acknowledged') speakerTitle = 'Acknowledged Royal Son';
      else if (state.flags.bastard_status === 'secret') speakerTitle = 'Secret Royal Son';
      else if (state.flags.bastard_status === 'rejected' || ev.id === 'chain_bastard_3_claimant') speakerTitle = 'Scorned Claimant';
    } else if (ev.role === 'diplomat') {
      // The diplomat is always one singular Royal Diplomat relaying messages on others' behalf
      speakerTitle = courtier.title || 'Royal Diplomat';
    } else if (ev.role === 'noble' && !ev.portraitOverride && KC.WorldData && KC.WorldData.isFemaleNobleName && KC.WorldData.isFemaleNobleName(speakerName)) {
      portrait = './assets/portrait_noble_f.png';
      if (speakerTitle === 'Crown Baron') speakerTitle = 'Crown Baroness';
    }

    return {
      id: ev.id,
      role: ev.role,
      title: ev.title,
      folklore: !!ev.folklore,
      chain: ev.chain || null,
      stage: ev.stage || 1,
      speakerName: speakerName,
      speakerTitle: speakerTitle,
      portrait: portrait,
      dramaticReveal: ev.dramaticReveal || null,
      preludeTitle: ev.preludeTitle || null,
      preludeText: prelude,
      revealBtnLabel: ev.revealBtnLabel || null,
      hagName: hagCourtier.name,
      hagTitle: hagCourtier.title,
      hagPortrait: hagCourtier.portrait,
      revealDone: false,
      text: body,
      choices: ev.choices,
      resolved: false,
      chosenIndex: -1
    };
  }

  function buildPetitionById(state, id) {
    var ev = BY_ID[id];
    if (!ev) return null;
    assignRivalForEvent(state, ev, null);
    state.recentEventIds.push(ev.id);
    if (ev.chain) {
      state.flags['chain_started_' + ev.chain] = true;
    }
    if (ev.role === 'vixen') {
      state.flags.vixen_unmasked = true;
    }
    return buildPetition(state, ev);
  }

  KC.Scenarios = {
    HISTORICAL_POOL: HISTORICAL_POOL,
    FOLKLORE_POOL: FOLKLORE_POOL,
    BY_ID: BY_ID,
    drawSeasonPetitions: drawSeasonPetitions,
    buildPetitionById: buildPetitionById
  };
})(window);
