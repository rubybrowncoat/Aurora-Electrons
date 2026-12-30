/*
  Checks the reading of the game log's combat events (src/renderer/utilities/saturation-events.js): the text of an event in, a typed record out.

  bun scripts/check-saturation-events.js [--no-mutations]

  - fixtures: a hand-worked text for each form of each event type of a list written by hand, with the figures it states, the zeroes it says by leaving a clause out, and what it does not say. Each fixture is a text of a played save or, where none holds the form, one written from the game's rule for it (marked `written`). Every one keeps its raw text;
  - lines, cuts and variants: a text broken over lines, a text cut anywhere, several messages in one text, a form this version does not know, a name that holds a word the text is cut at;
  - totals and rates: added inside one kind, a figure that is missing never 0, no rate without the attempts, rows a loss kept out of the log said, reports never added, a rounded figure never a lower bound;
  - identity: overlapping captures reconciled by the event archive count once, identical rows of one save each count;
  - saves: the totals over the log of a race equal those SQLite adds from the same texts with its own string functions, and those of two consecutive saves of one campaign equal SQLite's union of the two. Read only, skipped where a save is not there.

  It plants no fault, so `--no-mutations` is accepted and ignored. Prints `N of N checks passed`; any failed check sets exit code 1.
*/
const fs = require('fs')
const path = require('path')
const { Database } = require('bun:sqlite')
const assert = require('./lib/bounded-assert')
const { requireExports } = require('./lib/exports')
const { loadUtilities } = require('./lib/utilities')

const root = path.resolve(__dirname, '..')

requireExports()

const checks = []
const check = (name, run, files = []) => checks.push({ name, run, files })

// ---------- fixtures ----------

// The event types of the report with the name the game's own table gives them and the forms of text each is written in, listed by hand: the reader must cover this list and no more.
const TYPES = {
  15: ['Missile Launch', 'launch', 'launch-held'],
  16: ['Out of Ammo', 'no-missiles', 'no-decoys'],
  27: ['Ship Destroyed', 'destroyed'],
  28: ['Damage Report', 'ship-report', 'target-report'],
  52: ['Target Lost', 'self-destruct', 'target-lost'],
  181: ['New Hostile Contact', 'contact'],
  182: ['New Neutral Contact', 'contact'],
  183: ['New Friendly Contact', 'contact'],
  184: ['New Allied Contact', 'contact'],
  191: ['Civilian Contact', 'contact'],
  200: ['Missile Self-destruct', 'stranded'],
  206: ['Hostile Contact Update', 'contact'],
  207: ['Neutral Contact Update', 'contact'],
  208: ['Friendly Contact Update', 'contact'],
  209: ['Allied Contact Update', 'contact'],
  210: ['Civilian Contact Update', 'contact'],
  285: ['New Combat Contact', 'impact', 'secondary'],
  294: ['Acid Burn', 'acid', 'acid-armour'],
  326: ['Incorrect Ordnance', 'wrong-ordnance'],
  331: ['Energy Point Defence', 'beam-salvo'],
  332: ['STO Point Defence', 'ground-salvo'],
  333: ['AMM Point Defence', 'interceptor', 'interceptor-alone'],
  334: ['Ship Combat - Energy', 'beam-ship', 'beam-colony'],
  335: ['Ship Combat - Missile', 'missile-ship', 'missile-colony'],
  336: ['STO Combat', 'beam-ship'],
  337: ['Missile vs Ship', 'missile-ship', 'missile-colony'],
  338: ['Attacked by STO', 'received-ground'],
  339: ['Attacked By Energy Weapons', 'received-ship', 'received-ship-unknown', 'received-colony', 'received-colony-unknown'],
  340: ['Attacked By Missiles', 'received-missile-ship', 'received-missile-colony'],
  341: ['Attacked By AA Fire', 'received-flak'],
  342: ['Boarding Damage', 'boarding'],
  344: ['Collaterall Damage', 'collateral'],
  345: ['Damage Summary', 'lost-ship', 'lost-ground', 'lost-missile', 'lost-unknown', 'lost-ram', 'lost-unstated'],
  346: ['Fighter Point Defence', 'beam-salvo'],
  347: ['Fighter Combat - Energy', 'beam-ship', 'beam-colony'],
  348: ['Fighter Combat - Missile', 'missile-ship', 'missile-colony'],
  349: ['Fleet PD Summary', 'fleet'],
  352: ['Bombardment Summary', 'bombardment'],
  354: ['Population PD Summary', 'colony'],
  355: ['', 'summary'],
  362: ['Neutral Contact Update - AC', 'contact'],
  363: ['Friendly Contact Update - AC', 'contact'],
  364: ['Allied Contact Update - AC', 'contact'],
  365: ['Successful Ramming Attack', 'ram'],
  366: ['Ship Rammed', 'rammed-back', 'rammed', 'ramming'],
}

// Each: the type, the text, and what a reader finds in it: the kind, the counts, the figures it does not give and the names, all worked by hand.
const FIXTURES = {
  launch: { type: 15, text: 'CS-02 Geoddyn 002 has launched 41x Arrow Anti-Ship Missile from Size 12 Missile Launcher (30.0% Reduction) targeted on XX Hong Kong 002.   Range 27,747,044 km   Estimated Chance to Hit 65%', kind: 'launch', counts: { missilesLaunched: 41 }, names: { actor: 'CS-02 Geoddyn 002', weapon: 'Arrow Anti-Ship Missile', launcher: 'Size 12 Missile Launcher (30.0% Reduction)', target: 'XX Hong Kong 002' } },
  interceptorLaunch: { type: 15, text: 'CLE-01 Careonyc 001 has launched 10x Lance AMM from Size 1 Missile Launcher targeted on Salvo ID 418.   Range 911,597 km   Estimated Chance to Hit 31%', kind: 'launch-interceptor', counts: { missilesLaunched: 10 }, salvo: 418 },
  held: { type: 15, written: true, text: 'Careonyc 001 did not launch Lance AMM as there was no chance to hit the target', kind: 'launch-held', counts: {}, names: { actor: 'Careonyc 001', weapon: 'Lance AMM' } },
  empty: { type: 16, text: 'Longsword 001 cannot lauch a Shuriken Anti-Ship Missile as no missiles of the required type are available in the ship\'s magazines.', kind: 'no-missiles', counts: {}, names: { actor: 'Longsword 001', weapon: 'Shuriken Anti-Ship Missile' } },
  noDecoys: { type: 16, written: true, text: 'Longsword 001 cannot launch a Python Ship Decoy as no decoys of the required type are available', kind: 'no-decoys', counts: {}, names: { actor: 'Longsword 001', weapon: 'Python Ship Decoy' } },
  tooLarge: { type: 326, written: true, text: 'Longsword 001 cannot lauch a Shuriken Anti-Ship Missile as the ordnance is too large for the launcher.', kind: 'wrong-ordnance', counts: {} },
  contact: { type: 181, text: 'New Hostile Salvo contact:  [PRE] Size 12 Missile x5  (Salvo ID563)  Thermal 21  35,200 km/s', kind: 'salvo-contact', counts: { missilesSeen: 5 }, salvo: 563, names: { actor: '[PRE]' } },
  contactThermal: { type: 181, text: 'New Hostile Salvo contact:  [PRE] 6x Thermal 21  35,200 km/s', kind: 'salvo-contact', counts: { missilesSeen: 6 }, salvo: null },
  contactAgain: { type: 206, text: 'Updated Hostile Salvo contact:  [LOC] Size 1 Missile x1  (Salvo ID64)  Thermal 0  Active Sensor S0.12/R100  0 km/s', kind: 'salvo-contact', counts: { missilesSeen: 1 }, salvo: 64 },
  contactBare: { type: 182, written: true, text: 'New Neutral Salvo contact:  [PRE]   35,200 km/s', kind: 'salvo-contact', counts: {}, unavailable: ['missilesSeen'], salvo: null },
  beam: { type: 331, text: 'DD DronkyT 001 attacked Salvo ID 2086 with 10cm Railgun V10/C3.    Range 10,000 km    Chance to Hit 28%    Shots 10   Missiles Destroyed 4', kind: 'pd-beam', counts: { shots: 10, missilesDestroyed: 4, missileDecoyHits: 0 }, salvo: 2086, names: { actor: 'DD DronkyT 001', target: 'Salvo ID 2086', weapon: '10cm Railgun V10/C3' } },
  beamDecoys: { type: 331, text: 'BC-01 Unmerciful attacked Salvo ID 7361 with Quad Gauss Cannon R600-100 Turret.    Range 10,000 km    Chance to Hit 72%    Shots 48   Missiles Destroyed 8   Decoys Destroyed 16', kind: 'pd-beam', counts: { shots: 48, missilesDestroyed: 8, missileDecoyHits: 16 } },
  beamMissed: { type: 331, text: 'CC-01 OCS Beijing attacked Salvo ID 1 with Forge ADS Acris Radius-5 Laser Cannon.    Range 471,895 km    Chance to Hit 2%    Shots 12   Missiles Destroyed 0', kind: 'pd-beam', counts: { shots: 12, missilesDestroyed: 0, missileDecoyHits: 0 } },
  beamOrdered: { type: 331, text: 'SC-01 La Villedieu-Les-Maurepas 001 attacked Salvo ID64 with Particle Beam-4.    Range 0 km    Chance to Hit 108%    Shots 6   Missiles Destroyed 6', kind: 'fire-at-salvo', counts: { shots: 6, missilesHit: 6, missileDecoyHits: 0 }, unavailable: ['missilesDestroyed'], salvo: 64 },
  fighter: { type: 346, written: true, text: 'FTR-05 Katana 005 attacked Salvo ID 12 with Gauss Cannon R300-100.    Range 10,000 km    Chance to Hit 31%    Shots 3   Missiles Destroyed 1', kind: 'pd-fighter', counts: { shots: 3, missilesDestroyed: 1, missileDecoyHits: 0 } },
  ground: { type: 332, text: '9x STO-PD of 1st Shayou-A III Planetary Defence Regiment attacked Salvo ID 418.    Range 10,000 km    Chance to Hit 73%    Shots 3   Missiles Destroyed 0   Decoys Destroyed 1', kind: 'pd-ground', counts: { shots: 3, missilesDestroyed: 0, missileDecoyHits: 1 }, names: { weapon: 'STO-PD', actor: '1st Shayou-A III Planetary Defence Regiment', target: 'Salvo ID 418' } },
  interceptor: { type: 333, text: '15x Lance AMM from MDB-03 Duran 003 attacked Salvo ID422.    Chance to Hit 31%   Missiles Hit 0   Missiles Destroyed 0   Decoys Destroyed 6', kind: 'pd-interceptor', counts: { interceptors: 15, warheads: 15, missilesHit: 0, missilesDestroyed: 0, missileDecoyHits: 6 }, salvo: 422 },
  interceptorWarheads: { type: 333, written: true, text: '6x Trident AMM attacked Salvo ID422.    Chance to Hit 31%    Warheads 18   Missiles Hit 5   Missiles Destroyed 4', kind: 'pd-interceptor', counts: { interceptors: 6, warheads: 18, missilesHit: 5, missilesDestroyed: 4, missileDecoyHits: 0 }, attribution: 'partial' },
  fleet: { type: 349, text: '7th Fleet "Pilgrim\'s Guard"', kind: 'pd-holder', counts: {}, names: { actor: '7th Fleet "Pilgrim\'s Guard"' } },
  colony: { type: 354, text: 'Shayou-A III', kind: 'pd-holder', counts: {} },
  summary: { type: 355, text: '10cm Railgun V10/C1:    Shots 256    Missile Kills 9    Decoy Hits 0    Overkill 213    Avg CTH 25.8%    Hit 3.5%    Kill 3.5%', kind: 'pd-summary', counts: { shots: 256, reportedKills: 9, missileDecoyHits: 0, overkillShots: 213 } },
  missile: { type: 335, text: '47x Dagger Anti-Ship Missile from CS-15 Tordön 015 attacked XX Choker 004.    Chance to Hit 14%     Damage per Hit 3.212    Shield Hits 7    New Target Speed 5,820 km/s', kind: 'fire-missile', counts: { warheads: 47, shieldHits: 7, armourHits: 0, penetratingHits: 0, shipDecoyHits: 0 }, unavailable: ['hits'], names: { weapon: 'Dagger Anti-Ship Missile', actor: 'CS-15 Tordön 015', target: 'XX Choker 004' } },
  missileMissed: { type: 335, text: '116x Pilum AMM from CLE-02 Kaarlo Juho Stahlberg 002 attacked XX Galdsheim 002.    Chance to Hit 2%     Damage per Hit 1.008    No hits    New Target Speed 75,040 km/s', kind: 'fire-missile', counts: { warheads: 116, hits: 0, shieldHits: 0, armourHits: 0, penetratingHits: 0, shipDecoyHits: 0 } },
  missileDecoyed: { type: 337, text: '10x Sword Anti-Ship Missile attacked XX Rychard Bouwens 003.    Chance to Hit 42%     Damage per Hit 6    Armour Hits 1    Ship Decoy Hits 1    New Target Speed 2,136 km/s', kind: 'fire-missile', counts: { warheads: 10, shieldHits: 0, armourHits: 1, penetratingHits: 0, shipDecoyHits: 1 }, unavailable: ['hits'], attribution: 'partial' },
  fireBeam: { type: 334, text: 'RD-01 Branthor 001 attacked XX Aragon 001 with 20cm C3.5 Ultraviolet Laser.    Range 0 km    Chance to Hit 122%    Shots 3    Damage per Hit 10    The target was destroyed by 3 hits    New Target Speed 1 km/s', kind: 'fire-beam', counts: { shots: 3, hits: 3, shipDecoyHits: 0 }, unavailable: ['armourHits', 'penetratingHits', 'shieldHits'], destroyed: true },
  fireColony: { type: 334, text: 'CLE-89 Okinawa V 022 attacked La Rieuse IV  [BUC] STO Ground Forces with Twin Gauss Cannon R500-100 Turret.    Shots 228    Damage per Hit 1    Chance to Hit: 5.3%    Ground Units Hit 8    Ground Units Destroyed 6    Estimated Civilian deaths 0.176m    Destroyed Installations: 36', kind: 'fire-beam', counts: { shots: 228, groundUnitsHit: 8, groundUnitsDestroyed: 6, civilianDeaths: 176000, installationsDestroyed: 36 }, targetKind: 'colony' },
  fireYard: { type: 334, written: true, text: 'DD-08 OCS Paez attacked Kiev II  [ACH] Shipyard with 20cm Railgun V40/C4.    Shots 16    Damage per Hit 2    Shipyard Destroyed', kind: 'fire-beam', counts: { shots: 16 }, unavailable: ['slipwaysDestroyed'], destroyed: true },
  receivedMissile: { type: 340, text: 'DD-74 Daiku IV 052 attacked by missiles.   Damage per Hit 9    Shield Hits 2    Ship Decoy Hits 1', kind: 'received-missile', counts: { shieldHits: 2, armourHits: 0, penetratingHits: 0, shipDecoyHits: 1 }, unavailable: ['hits', 'missiles'], attribution: 'partial' },
  receivedColony: { type: 339, text: 'Achille II attacked by XX George B. McClellan 002 using energy weapons.    Range 0 km    Hits 20    Damage per Hit 10    Ground Units Hit  2    Ground Units Destroyed 2    Civilian deaths 100,000    Destroyed Installations:    Infrastructure 4    Mine 1', kind: 'received-beam', counts: { shots: 20, groundUnitsHit: 2, groundUnitsDestroyed: 2, civilianDeaths: 100000, installationsDestroyed: 5 } },
  receivedUnknown: { type: 339, text: 'TT-01 CS Hecate attacked by unknown energy weapons.   Damage per Hit 4    Penetrating Hits 17', written: true, kind: 'received-beam', counts: { shieldHits: 0, armourHits: 0, penetratingHits: 17, shipDecoyHits: 0 }, unavailable: ['hits', 'shots'], attribution: 'partial' },
  receivedGround: { type: 338, text: 'CC-01 OCS Beijing attacked by surface-based energy weapons based on Smolensk II.    Range 150,000 km    Shots 60    Damage per Hit 1    Shield Hits 2', kind: 'received-ground', counts: { shots: 60, shieldHits: 2, armourHits: 0, penetratingHits: 0, shipDecoyHits: 0 }, unavailable: ['hits'], names: { target: 'CC-01 OCS Beijing', actor: 'Smolensk II' } },
  lost: { type: 345, text: 'CLE-112 Okinawa V 045 attacked by XX Judas Maccabeus 001 using energy weapons.    Range 4,106 km    Shots 100    Damage per Hit 6    Armour Hits 1    Penetrating Hits 10', kind: 'destroyed-ship-attack', counts: { shots: 100, armourHits: 1, penetratingHits: 10 }, least: ['armourHits', 'penetratingHits'], unavailable: ['shieldHits'], destroyed: true },
  report: { type: 28, text: 'DN Eagle MKI 001 Damage Report:    Total Hits 49    Shield Hits 45    Armour Hits 2    Penetrating Hits 2    Shield Damage 200    Armour Damage 13    Components Hit 2     Components Destroyed:    1x (2077) - MFC16EM8 - T250 Res950 Mr76mkm   Crew Casualties 5    Current Shields 0%    Current Armour 86%    Maximum Speed 7,200 km/s', kind: 'ship-report', counts: { hits: 49, shieldHits: 45, armourHits: 2, penetratingHits: 2, shipDecoyHits: 0, shieldDamage: 200, armourDamage: 13, componentsHit: 2, crewCasualties: 5 } },
  reportDestroyed: { type: 28, text: 'MDB-03 Castell Nedd 003 Damage Report:   Ship Destroyed', kind: 'ship-report', counts: {}, unavailable: ['armourDamage', 'armourHits', 'componentsHit', 'crewCasualties', 'hits', 'penetratingHits', 'shieldDamage', 'shieldHits', 'shipDecoyHits'], destroyed: true },
  targetDestroyed: { type: 28, text: 'XX Locust 001 Attack Report:    Total Hits 48    Armour Hits 36    Penetrating Hits 12   Target Destroyed', kind: 'target-report', counts: { hits: 48, armourHits: 36, penetratingHits: 12 }, least: ['armourHits', 'hits', 'penetratingHits'], unavailable: ['shieldHits', 'shipDecoyHits'], destroyed: true },
  impact: { type: 285, text: 'New Combat Contact:  34x Energy Weapon Impact: Strength 4', kind: 'seen-impact', counts: { impacts: 34 }, attribution: 'none' },
  bombardment: { type: 352, text: 'The bombardment of Bremen IV resulted in civilian deaths of 0m and the destruction of 1 installations', kind: 'bombardment', counts: { installationsDestroyed: 1 }, unavailable: ['civilianDeaths'] },
  collateral: { type: 344, text: 'Achille II suffered collateral damage.   Total Damage 6    Civilian deaths 12,000    Destroyed Installations:    Infrastructure 2    Mine 1', kind: 'side-damage', counts: { damage: 6, groundUnitsHit: 0, groundUnitsDestroyed: 0, civilianDeaths: 12000, installationsDestroyed: 3 } },
  selfDestruct: { type: 52, text: '5x Apex AMM has no target and no onboard sensors and will therefore self-destruct', kind: 'self-destruct', counts: { missilesLost: 5 } },
  searching: { type: 52, written: true, text: '5x Apex AMM cannot locate its target. it will continue to the last known target location and use onboard sensors to search for a new target', kind: 'target-lost', counts: { missilesSearching: 5 } },
  stranded: { type: 200, written: true, text: 'A salvo with 4x Apex AMM has no sensors, no second stage and no method of movement. Therefore it has self-destructed', kind: 'self-destruct', counts: { missilesLost: 4 } },
  exploded: { type: 27, text: 'JCS-01 Vyrlith 001 has suffered a catastrophic failure and exploded!', kind: 'ship-destroyed', counts: {}, destroyed: true },
  explodedCargo: { type: 27, text: 'FT-09 Class 5 Cargo Barge 001 has suffered a catastrophic failure and exploded!   Loss of Cargo:   691x Duranium   592x Corbomite   99x Vendarite   692x Uridium', kind: 'ship-destroyed', counts: {}, names: { target: 'FT-09 Class 5 Cargo Barge 001' }, destroyed: true },
  secondary: { type: 285, text: 'New Combat Contact:  Secondary Power System Explosion: Strength 171', kind: 'seen-explosion', counts: {}, attribution: 'none' },
  acid: { type: 294, written: true, text: 'CS-02 Geoddyn 002 suffered internal damage as a result of previous acid-based attacks.   Total Damage 12.5', kind: 'side-damage', counts: { damage: 12.5 }, names: { target: 'CS-02 Geoddyn 002' } },
  acidArmour: { type: 294, written: true, text: 'CS-02 Geoddyn 002 has suffered 7 armour damage as a result of previous attacks from acid-based weapons.', kind: 'side-damage', counts: { armourDamage: 7 }, names: { target: 'CS-02 Geoddyn 002' } },
  missileColony: { type: 335, text: '1x ASM-55 XX-DR from DD-07 OCS Valmy attacked Dague II - Moon 15 population STO Ground Forces.    Damage per Hit 16    Chance to Hit: 20.8%    Ground Units Hit 1', kind: 'fire-missile', counts: { missiles: 1, groundUnitsHit: 1, groundUnitsDestroyed: 0, civilianDeaths: 0, installationsDestroyed: 0 }, targetKind: 'colony' },
  missileYard: { type: 337, written: true, text: '3x Sword Anti-Ship Missile attacked Kiev II  [ACH] Shipyard.    Damage per Hit 6    Slipways Destroyed: 2', kind: 'fire-missile', counts: { missiles: 3, slipwaysDestroyed: 2 }, unavailable: [], targetKind: 'colony' },
  fighterMissile: { type: 348, written: true, text: '4x Dart ASM from FTR-05 Katana 005 attacked XX Choker 004.    Chance to Hit 40%     Damage per Hit 4    Armour Hits 2    New Target Speed 5,820 km/s', kind: 'fire-missile', counts: { warheads: 4, shieldHits: 0, armourHits: 2, penetratingHits: 0 }, unavailable: ['hits'], targetKind: 'ship' },
  fighterMissileColony: { type: 348, written: true, text: '4x Dart ASM from FTR-05 Katana 005 attacked Kiev II population.    Damage per Hit 4    Estimated Civilian deaths 0.02m    Destroyed Installations: 1', kind: 'fire-missile', counts: { missiles: 4, civilianDeaths: 20000, installationsDestroyed: 1 }, targetKind: 'colony' },
  fireGround: { type: 336, text: '6th 18.75cm STO Regiment attacked XX Kitakami 001 with 18.750cm C3 Near Ultraviolet Laser.    Range 28,542 km    Chance to Hit 25%    Shots 11    Damage per Hit 9    Penetrating Hits 4    New Target Speed 1 km/s', kind: 'fire-ground', counts: { shots: 11, shieldHits: 0, armourHits: 0, penetratingHits: 4 }, unavailable: ['hits'], names: { actor: '6th 18.75cm STO Regiment', target: 'XX Kitakami 001', weapon: '18.750cm C3 Near Ultraviolet Laser' } },
  fireFighter: { type: 347, text: 'FTR-54 Katana 054 attacked XX Achilles 018 with Petri Weapon Systems Fulgor-5 Plasma Cannon.    Range 0 km    Chance to Hit 112%    Shots 1    Damage per Hit 6    Penetrating Hits 1    New Target Speed 1,514 km/s', kind: 'fire-fighter', counts: { shots: 1, penetratingHits: 1 }, targetKind: 'ship' },
  fireFighterColony: { type: 347, text: 'FTR-01 Katana 001 attacked Luna  [ACH] STO Ground Forces with Petri Weapon Systems Fulgor-5 Plasma Cannon.    Shots 1    Damage per Hit 2    Chance to Hit: 3.8%    No Ground Units Hit', kind: 'fire-fighter', counts: { shots: 1, groundUnitsHit: 0, groundUnitsDestroyed: 0 }, targetKind: 'colony' },
  receivedShip: { type: 339, text: 'GE-01 Ark Royal 001 attacked by XX Apollo 001 using energy weapons.    Range 0 km    Shots 3    Damage per Hit 10    Penetrating Hits 3', kind: 'received-beam', counts: { shots: 3, shieldHits: 0, armourHits: 0, penetratingHits: 3 }, unavailable: ['hits'], names: { target: 'GE-01 Ark Royal 001', actor: 'XX Apollo 001' } },
  receivedColonyUnknown: { type: 339, written: true, text: 'Achille II attacked by unknown ship using energy weapons.   Hits 20    Damage per Hit 10    Civilian deaths 100,000', kind: 'received-beam', counts: { shots: 20, groundUnitsHit: 0, civilianDeaths: 100000 }, targetKind: 'colony', attribution: 'partial' },
  receivedMissileColony: { type: 340, text: 'Dague II - Moon 15 attacked by missiles.   Hits 1    Damage per Hit 16    Ground Units Hit  1', kind: 'received-missile', counts: { missiles: 1, groundUnitsHit: 1 }, unavailable: [], targetKind: 'colony' },
  receivedFlak: { type: 341, written: true, text: 'FTR-54 Katana 054 was attacked by AA fire.   Damage per Hit 1    Armour Hits 2', kind: 'received-flak', counts: { shieldHits: 0, armourHits: 2, penetratingHits: 0 }, unavailable: ['hits'], names: { target: 'FTR-54 Katana 054' } },
  boarding: { type: 342, text: 'CS-76 Munchnit 076 suffered collateral damage as a result of boarding combat.   Total Damage 1', kind: 'side-damage', counts: { damage: 1 }, targetKind: 'ship' },
  lostGround: { type: 345, text: 'RD-03 Branthor 003 attacked by surface-based energy weapons based on Adeopapposaurus III.    Range 28,542 km    Shots 11    Damage per Hit 9    Penetrating Hits 4', kind: 'destroyed-ship-attack', counts: { shots: 11, penetratingHits: 4 }, least: ['penetratingHits'], unavailable: ['armourHits', 'shieldHits'], names: { target: 'RD-03 Branthor 003', actor: 'Adeopapposaurus III' }, destroyed: true },
  lostMissile: { type: 345, text: 'GV-04 Faisalabad attacked by missiles.   Damage per Hit 6    Penetrating Hits 7', kind: 'destroyed-ship-attack', counts: { penetratingHits: 7 }, unavailable: ['armourHits', 'shieldHits'], attribution: 'partial', destroyed: true },
  lostUnknown: { type: 345, text: 'TT-01 CS Hecate attacked by unknown ship using energy weapons.   Damage per Hit 4    Penetrating Hits 17', kind: 'destroyed-ship-attack', counts: { penetratingHits: 17 }, attribution: 'partial', destroyed: true },
  lostRam: { type: 345, written: true, text: 'GV-04 Faisalabad rammed by enemy ship.   Damage received 80    Armour Hits 1', kind: 'destroyed-ship-attack', counts: { damage: 80, armourHits: 1 }, least: ['armourHits'], names: { target: 'GV-04 Faisalabad' }, destroyed: true },
  lostRamming: { type: 345, written: true, text: 'GV-04 Faisalabad rammed enemy ship. Self-inflicted damage 80', kind: 'destroyed-ship-attack', counts: { damage: 80 }, names: { target: 'GV-04 Faisalabad' }, destroyed: true },
  lostUnstated: { type: 345, written: true, text: '', kind: 'destroyed-ship-attack', counts: {}, unavailable: ['armourHits', 'penetratingHits', 'shieldHits'], names: {}, attribution: 'none', destroyed: true },
  ram: { type: 365, written: true, text: 'CS-02 Geoddyn 002 rammed XX Choker 004.    Chance to Hit 60%     Damage Caused 120    Shield Hits 1    New Target Speed 5,820 km/s', kind: 'ram', counts: { damage: 120, shieldHits: 1, armourHits: 0 }, unavailable: ['hits'], names: { actor: 'CS-02 Geoddyn 002', target: 'XX Choker 004' } },
  rammedBack: { type: 366, written: true, text: 'CS-02 Geoddyn 002 was rammed by XX Choker 004. Damage caused to Ramming Ship 60    Armour Hits 1    New Target Speed 0 km/s', kind: 'ram', counts: { damage: 60, armourHits: 1 }, names: { actor: 'CS-02 Geoddyn 002', target: 'XX Choker 004' } },
  rammed: { type: 366, written: true, text: 'CS-02 Geoddyn 002 rammed by XX Choker 004    Damage caused 90    Penetrating Hits 1', kind: 'received-ram', counts: { damage: 90, penetratingHits: 1 }, names: { target: 'CS-02 Geoddyn 002', actor: 'XX Choker 004' } },
  ramming: { type: 366, written: true, text: 'CS-02 Geoddyn 002 rammed XX Choker 004 receiving 45 damage as a result.    Penetrating Hits 1', kind: 'received-ram', counts: { damage: 45, penetratingHits: 1 }, names: { target: 'CS-02 Geoddyn 002', actor: 'XX Choker 004' } },
  // Every kind of contact is one text in the game's code, whatever the type.
  ...Object.fromEntries([183, 184, 191, 207, 208, 209, 210, 362, 363, 364].map((type) => [`contact${type}`, { type, written: true, text: `${type < 200 ? 'New' : 'Updated'} Neutral Salvo contact:  [PRE] Size 12 Missile x5  (Salvo ID563)  Thermal 21  35,200 km/s`, kind: 'salvo-contact', counts: { missilesSeen: 5 }, salvo: 563 }])),
}

const eventOf = ({ type, text }) => ({ EventType: type, MessageText: text, SMOnly: 0 })
const sorted = (list) => [...list].sort()

check('each form of text gives the kind, the counts, the zeroes said by silence and the figures it does not give, worked by hand', ({ s }) => {
  Object.entries(FIXTURES).forEach(([name, fixture]) => {
    const record = s.parseEvent(eventOf(fixture))

    assert.equal(record.state, 'read', `${name} is read`)
    assert.equal(record.kind, fixture.kind, name)
    assert.equal(record.version, s.PARSER_VERSION, name)
    Object.entries(fixture.counts).forEach(([metric, value]) => assert.equal(record.counts[metric], value, `${name} ${metric}`))
    fixture.unavailable && assert.deepEqual(sorted(record.unavailable), fixture.unavailable, `${name} what is not given`)
    fixture.least && assert.deepEqual(sorted(record.least), fixture.least, `${name} least values`)
    fixture.salvo !== undefined && assert.equal(record.salvo, fixture.salvo, `${name} salvo`)
    fixture.names && assert.deepEqual(record.names, fixture.names, `${name} names`)
    fixture.attribution && assert.equal(record.attribution, fixture.attribution, `${name} attribution`)
    fixture.targetKind && assert.equal(record.targetKind, fixture.targetKind, `${name} target`)
    assert.equal(record.destroyed, Boolean(fixture.destroyed), `${name} destroyed`)
  })
})

check('a figure the text does not give has no value, each count has a unit, and a kind adds only counts that have one', ({ s }) => {
  Object.entries(FIXTURES).forEach(([name, fixture]) => {
    const record = s.parseEvent(eventOf(fixture))

    record.unavailable.forEach((metric) => assert.ok(!(metric in record.counts), `${name} ${metric} has no value`))
    ;[...Object.keys(record.counts), ...record.unavailable].forEach((metric) => assert.equal(typeof s.METRICS[metric], 'string', `${name} ${metric} has a unit`))
  })
  Object.entries(s.KINDS).forEach(([id, kind]) => {
    kind.sums.forEach((metric) => assert.ok(metric in s.METRICS, `${id} ${metric}`))
    kind.restates.forEach((other) => assert.ok(other in s.KINDS && other !== id, `${id} restates ${other}`))
  })
})

check('the reader covers the listed types and no other, each type is the one the game\'s table names so, and each form of each type has a fixture', ({ s }) => {
  const known = new Map(fs.readFileSync(path.join(root, '.github', 'exports', 'DIM_EventType.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map((line) => line.split(',')).map(([type, name]) => [Number(type), name.trim()]))
  const forms = new Set(Object.values(FIXTURES).map((fixture) => `${fixture.type} ${s.parseEvent(eventOf(fixture)).shape}`))

  assert.deepEqual([...s.SATURATION_TYPES], Object.keys(TYPES).map(Number))
  Object.entries(TYPES).forEach(([type, [name]]) => assert.equal(known.get(Number(type)), name, `type ${type}`))
  assert.deepEqual(sorted(forms), sorted(Object.entries(TYPES).flatMap(([type, [, ...ids]]) => ids.map((id) => `${type} ${id}`))))
})

// ---------- lines, cuts and variants ----------

const WRAPPED = 'BC-01 Unmerciful attacked Salvo ID 7361\r\nwith Quad Gauss Cannon R600-100 Turret.\n    Range 10,000 km    Chance to\nHit 72%\n    Shots 48   Missiles Destroyed 8\n   Decoys Destroyed 16'

check('a text broken over lines gives the figures of the whole one and keeps its line breaks in the raw text', ({ s }) => {
  const record = s.parseEvent(eventOf({ type: 331, text: WRAPPED }))

  assert.equal(record.raw, WRAPPED)
  assert.equal(record.kind, 'pd-beam')
  assert.deepEqual(record.counts, { shots: 48, missilesDestroyed: 8, missileDecoyHits: 16 })
  assert.equal(record.names.weapon, 'Quad Gauss Cannon R600-100 Turret')
})

check('a text cut short is unparsed with its raw text, wherever it is cut before its last clause', ({ s }) => {
  // The last place of each text before which nothing can be complete: the start of the last figure a whole message must have.
  const ENDS = { launch: 'Estimated Chance to Hit 65%', beam: '4', beamDecoys: '8   Decoys', interceptor: '0   Decoys', summary: 'Kill 3.5%', missile: '5,820 km/s', fireBeam: '1 km/s', receivedMissile: '9    Shield', report: '7,200 km/s', contact: '35,200 km/s', bombardment: 'installations' }

  Object.entries(ENDS).forEach(([name, end]) => {
    const { type, text } = FIXTURES[name]
    const last = text.lastIndexOf(end) + (end.endsWith('%') || end.endsWith('km/s') || end === 'installations' ? end.length - 1 : 0)

    for (let length = 0; length <= last; length++) {
      const cut = text.slice(0, length)
      const record = s.parseEvent(eventOf({ type, text: cut }))

      // Cut before it says it is a salvo contact, a contact's text is that of any contact.
      if (record === null) {
        assert.equal(name, 'contact')
        assert.ok(!cut.includes('Salvo contact:'))
      } else {
        assert.equal(record.state, 'unparsed', `${name} cut at ${length}`)
        assert.equal(record.raw, cut)
        assert.ok(!('counts' in record))
      }
    }

    assert.equal(s.parseEvent(eventOf({ type, text: text.slice(0, last) })).reason, 'unfinished', name)
  })
})

check('an empty text, a form no version wrote, a clause that was not there and several messages in one are unparsed, each with its reason and raw text', ({ s }) => {
  const cases = [
    [331, null, 'empty'],
    [331, '', 'empty'],
    // Only the rows of a lost ship are written with no words, and never without a text.
    [345, null, 'empty'],
    // A list that is opened and holds nothing.
    [344, 'Achille II suffered collateral damage.   Total Damage 6    Civilian deaths 12,000    Destroyed Installations:', 'unfinished'],
    [27, `${FIXTURES.exploded.text}   Loss of Cargo:`, 'unfinished'],
    [28, 'DN Eagle MKI 001 Damage Report:    Total Hits 49    Components Destroyed:    Crew Casualties 5    Current Armour 86%    Maximum Speed 7,200 km/s', 'unfinished'],
    // Two salvos in the names, one written as an ordered shot's and one as point defence's.
    [331, 'CS-01 Fury attacked Salvo ID 5 with Lance attacked Salvo ID7 with Gauss Cannon.    Range 10,000 km    Chance to Hit 61%    Shots 16   Missiles Destroyed 2', 'conflicting'],
    [331, 'The defence grid engaged the enemy', 'unknown'],
    [331, `${FIXTURES.beam.text}   Missiles Diverted 3`, 'unfinished'],
    [331, FIXTURES.beam.text.replace('10,000', '10.000'), 'unfinished'],
    [333, `${FIXTURES.interceptor.text}   Lasers 2`, 'unfinished'],
    [355, '10cm Railgun V10/C1:    Shots 256    Missile Kills 9', 'unfinished'],
    [181, 'New Hostile Salvo contact:  something else', 'unfinished'],
    [331, `${FIXTURES.beam.text}\n${FIXTURES.beamMissed.text}`, 'several'],
    [331, `${FIXTURES.beam.text}\n${WRAPPED}`, 'several'],
    [331, `${WRAPPED}\n\n${FIXTURES.beam.text}`, 'several'],
    [331, `${FIXTURES.beam.text.slice(0, 80)}\n${FIXTURES.beam.text}`, 'several'],
    // The text of one type under another is no form of that type.
    [334, FIXTURES.interceptor.text, 'unfinished'],
  ]

  cases.forEach(([type, text, reason]) => {
    const record = s.parseEvent(eventOf({ type, text }))

    assert.equal(record.state, 'unparsed', String(text))
    assert.equal(record.reason, reason, String(text))
    assert.equal(record.raw, text)
  })
})

check('names that hold the words between them are withheld where they can be cut in more than one way, and the counts stand', ({ s }) => {
  const twice = s.parseEvent(eventOf({ type: 334, text: 'CS-01 Armed with Fury attacked XX Dance with Death with 20cm Railgun V40/C4.    Range 10,000 km    Chance to Hit 61%    Shots 16    Damage per Hit 1    No hits    New Target Speed 8,254 km/s' }))

  assert.equal(twice.attribution, 'ambiguous')
  assert.deepEqual(twice.names, { actor: 'CS-01 Armed with Fury', target: null, weapon: null })
  assert.equal(twice.counts.shots, 16)
  assert.equal(twice.counts.hits, 0)

  // Two salvos in the names: the counts are the same in both readings, and neither number is the message's.
  const salvos = s.parseEvent(eventOf({ type: 331, text: 'CS-01 Fury attacked Salvo ID 5 with Lance attacked Salvo ID 7 with Gauss Cannon.    Range 10,000 km    Chance to Hit 61%    Shots 16   Missiles Destroyed 2' }))

  assert.deepEqual([salvos.state, salvos.attribution, salvos.salvo, salvos.names.target], ['read', 'ambiguous', null, null])
  assert.deepEqual(salvos.counts, { shots: 16, missilesDestroyed: 2, missileDecoyHits: 0 })

  // A salvo's name is a fixed form, so it settles the cut.
  const settled = s.parseEvent(eventOf({ type: 331, text: 'CS-01 Fury attacked by None attacked Salvo ID 7 with Gauss Cannon.    Range 10,000 km    Chance to Hit 61%    Shots 16   Missiles Destroyed 2' }))

  assert.equal(settled.attribution, 'named')
  assert.equal(settled.names.actor, 'CS-01 Fury attacked by None')
  assert.equal(settled.salvo, 7)

  const unnamed = s.parseEvent(eventOf({ type: 335, text: FIXTURES.missile.text.replace('XX Choker 004', 'Unknown') }))

  assert.equal(unnamed.attribution, 'partial')
})

check('an interceptor text that may or may not name a ship keeps its counts, and its names only where there is one way to read it', ({ s }) => {
  const TAIL = ' attacked Salvo ID422.    Chance to Hit 31%   Missiles Hit 7   Missiles Destroyed 6'
  const read = (head) => s.parseEvent(eventOf({ type: 333, text: `${head}${TAIL}` }))
  const EXPECTED = { interceptors: 15, warheads: 15, missilesHit: 7, missilesDestroyed: 6, missileDecoyHits: 0 }
  const above = read('15x Death from Above')

  assert.deepEqual(above.counts, EXPECTED)
  // "Above" is no ship's name: a ship's stands behind its hull's abbreviation.
  assert.deepEqual([above.attribution, above.names], ['partial', { weapon: 'Death from Above', target: 'Salvo ID422' }])
  // A missile and its ship, or a missile called so whose ship is gone: a hull number proves neither.
  ;['15x Lance AMM from MDB Duran', '15x Lance from DD-01 Fury'].map(read).forEach((record) => {
    assert.deepEqual(record.counts, EXPECTED)
    assert.deepEqual([record.attribution, record.names], ['ambiguous', { weapon: null, actor: null, target: 'Salvo ID422' }])
  })
})

check('another type, a contact that is no salvo and an event only the game master sees are no part of the report', ({ s }) => {
  assert.equal(s.parseEvent({ EventType: 60, MessageText: 'Research into Arrow Anti-Ship Missile completed', SMOnly: 0 }), null)
  assert.equal(s.parseEvent({ EventType: 181, MessageText: 'New Hostile Ship contact:  [PRE] XX Choker 004', SMOnly: 0 }), null)
  assert.equal(s.parseEvent({ ...eventOf(FIXTURES.beam), SMOnly: 1 }), null)
  assert.deepEqual(s.recordsOf([{ ...eventOf(FIXTURES.beam), IncrementID: 1, Time: 1, SMOnly: 1 }]), [])
})

// ---------- totals ----------

// A metric's entry in a total: how many events do not give the figure and how many losses may hide a part of it are 0 where not named.
const sumOf = (value, reading = 'exact', rest = {}) => ({ value, reading, without: 0, hidden: 0, ...rest })

// The totals of a whole window with no gap in its log.
const wholeOf = (s, records) => s.totalsOf(records, { partial: false, losses: records })

const rowOf = (fixture, IncrementID = 1, extra = {}) => ({ ...eventOf(fixture), IncrementID, Time: IncrementID * 100 + 1, SystemID: 5, PopulationID: 0, Xcor: 1, Ycor: 2, IDType: 0, ...extra })

check('totals are taken inside a kind: a summary of the same shots stays apart, an unread text goes to its own list, and a missing figure is counted as missing', ({ s }) => {
  const total = wholeOf(s, s.recordsOf([rowOf(FIXTURES.beam), rowOf(FIXTURES.beamDecoys), rowOf(FIXTURES.beamMissed), rowOf(FIXTURES.summary), rowOf(FIXTURES.ground), rowOf(FIXTURES.interceptor), rowOf(FIXTURES.interceptorWarheads), rowOf(FIXTURES.receivedMissile), rowOf(FIXTURES.reportDestroyed), rowOf({ type: 28, text: 'CS-02 Geoddyn 002 Damage Report:    Total Hits 7    Shield Hits 7   Ship Destroyed' }), rowOf({ type: 331, text: 'nothing known' })]))

  assert.equal(total.kinds.get('pd-beam').events, 3)
  assert.deepEqual(total.kinds.get('pd-beam').counts, { shots: sumOf(70), missilesDestroyed: sumOf(12), missileDecoyHits: sumOf(16) })
  assert.deepEqual(total.kinds.get('pd-beam').records.map(({ raw }) => raw), [FIXTURES.beam.text, FIXTURES.beamDecoys.text, FIXTURES.beamMissed.text])
  assert.equal(total.kinds.get('pd-summary').counts.shots.value, 256)
  assert.equal(total.kinds.get('pd-interceptor').counts.warheads.value, 33)
  assert.deepEqual(total.kinds.get('received-missile').counts.missiles, sumOf(null, 'unknown', { without: 1 }))
  // The one salvo that missed every decoy is a measured zero.
  assert.deepEqual(total.kinds.get('pd-ground').counts.missilesDestroyed, sumOf(0))
  assert.equal(total.kinds.has('launch'), false)
  assert.equal(total.unparsed.events, 1)
  assert.equal(total.unparsed.records[0].raw, 'nothing known')

  assert.equal(s.rateOf('pd-beam', total.kinds.get('pd-beam')), 12 / 70)
  assert.equal(s.rateOf('pd-ground', total.kinds.get('pd-ground')), 0)
  assert.equal(s.rateOf('pd-interceptor', total.kinds.get('pd-interceptor')), 4 / 33)
})

check('every figure an attack, launch or defence text states is in the total of its kind, and the kinds that state a condition or repeat an attack have none', ({ s }) => {
  const STATES = ['salvo-contact', 'ship-report', 'target-report', 'destroyed-ship-attack']

  Object.entries(FIXTURES).forEach(([name, fixture]) => {
    const [record] = s.recordsOf([rowOf(fixture)])
    const { counts } = wholeOf(s, [record]).kinds.get(fixture.kind)
    // An attack states its plain hits only when there were none or the target was destroyed, so they are no total.
    const stated = Object.keys(record.counts).filter((metric) => metric !== 'hits')

    assert.deepEqual(STATES.includes(fixture.kind) ? Object.keys(counts) : stated.filter((metric) => !(metric in counts)), [], name)
  })
})

check('no rate where the attempts are not in the message, where nothing was fired, or where the kind has no such pair', ({ s }) => {
  const total = wholeOf(s, s.recordsOf([rowOf(FIXTURES.receivedMissile), rowOf(FIXTURES.missile), rowOf(FIXTURES.launch), rowOf(FIXTURES.summary), rowOf({ type: 331, text: FIXTURES.beamMissed.text.replace('Shots 12', 'Shots 0') })]))

  ;['received-missile', 'fire-missile', 'launch', 'pd-summary', 'pd-beam'].forEach((kind) => {
    assert.ok(total.kinds.has(kind), kind)
    assert.equal(s.rateOf(kind, total.kinds.get(kind)), null, kind)
  })
  assert.equal(s.rateOf('pd-fighter', total.kinds.get('pd-fighter')), null)
  assert.equal(s.rateOf('pd-beam', { events: 2, counts: { shots: sumOf(10, 'at-least', { without: 1 }), missilesDestroyed: sumOf(4) } }), null)
})

check('a report is a state as observed: it keeps its ship, time and counters, and no window of reports gives a figure', ({ s }) => {
  const SHIP = 'CS-02 Geoddyn 002'
  const report = (hits, decoys = 0) => ({ type: 28, text: `${SHIP} Damage Report:    Total Hits ${hits}    Armour Hits ${hits}${decoys ? `    Decoy Hits ${decoys}` : ''}    Armour Damage 20    Current Armour 97%    Maximum Speed 5,433 km/s` })
  const decoyed = { type: 340, text: `${SHIP} attacked by missiles.   Damage per Hit 9    Ship Decoy Hits 3` }
  const totalOf = (...rows) => wholeOf(s, s.recordsOf(rows)).kinds
  const reportsIn = (kinds) => ({ counts: kinds.get('ship-report').counts, seen: kinds.get('ship-report').records.map(({ Time, names, counts }) => [Time, names.target, counts.hits, counts.shipDecoyHits]) })

  // Three hits went to decoys in one subpulse of an increment, before the window, and wrote no report. The report of a later subpulse of the same increment, alone in the window, still counts them: they are none of the window's.
  assert.deepEqual(reportsIn(totalOf(rowOf(report(1, 3), 3))), { counts: {}, seen: [[301, SHIP, 1, 3]] })

  // The window holds a report with no decoy hit and then an attack that only decoys took, which writes no report: the attack rows alone say three.
  const after = totalOf(rowOf(report(1), 1), rowOf(decoyed, 2))

  assert.deepEqual(reportsIn(after), { counts: {}, seen: [[101, SHIP, 1, 0]] })
  assert.deepEqual(after.get('received-missile').counts.shipDecoyHits, sumOf(3))

  // Two ships of one name with counters at 3 and 5, reported in turn: nothing is added and nothing taken from another.
  assert.deepEqual(reportsIn(totalOf(rowOf(report(3), 1), rowOf(report(5), 2), rowOf(report(3), 3))), { counts: {}, seen: [[101, SHIP, 3, 0], [201, SHIP, 5, 0], [301, SHIP, 3, 0]] })

  ;['ship-report', 'target-report', 'salvo-contact'].forEach((kind) => {
    assert.deepEqual([...s.KINDS[kind].sums], [], kind)
    assert.equal(typeof s.KINDS[kind].asOf, 'string', kind)
  })
})

check('a salvo contact gives its missiles as a state: the same salvo seen three times is never added up, nor taken from the launches', ({ s }) => {
  const contact = wholeOf(s, s.recordsOf([rowOf(FIXTURES.contact, 1), rowOf(FIXTURES.contact, 2), rowOf(FIXTURES.contact, 3), rowOf(FIXTURES.launch, 1)])).kinds.get('salvo-contact')

  assert.equal(contact.events, 3)
  assert.deepEqual(contact.counts, {})
  assert.deepEqual(contact.records.map(({ counts }) => counts.missilesSeen), [5, 5, 5])
})

check('an attack report is what was seen on a target under everyone\'s fire, never the race\'s own', ({ s }) => {
  // The race's three hits and an ally's seven on one target, as both races are told: ten.
  const total = wholeOf(s, s.recordsOf([rowOf({ type: 334, text: 'CS-01 Fury attacked XX Choker 004 with 20cm Railgun V40/C4.    Range 10,000 km    Chance to Hit 61%    Shots 16    Damage per Hit 1    Armour Hits 3    New Target Speed 8,254 km/s' }), rowOf({ type: 28, text: 'XX Choker 004 Attack Report:    Total Hits 10    Armour Hits 10' })]))

  assert.deepEqual(total.kinds.get('fire-beam').counts.armourHits, sumOf(3))
  assert.equal(total.kinds.get('target-report').records[0].counts.hits, 10)
  assert.equal(s.KINDS['target-report'].side, 'seen')
  assert.equal(s.KINDS['fire-beam'].side, 'out')
})

check('a loss that keeps attacks out of the log leaves no total of them complete, on the side of the ship lost and of its attacker, and says so where no row is left', ({ s }) => {
  const totalOf = (...fixtures) => wholeOf(s, s.recordsOf(fixtures.map((fixture) => rowOf(fixture))))
  const hiddenOf = (...fixtures) => Object.fromEntries(totalOf(...fixtures).hidden)
  const FIRED = { 'fire-beam': 1, 'fire-fighter': 1, 'fire-ground': 1, 'fire-missile': 1, ram: 1 }

  // Fire at one ship and the loss of another: 3 shots seen, more may have been.
  const own = totalOf(FIXTURES.receivedShip, FIXTURES.receivedColony, FIXTURES.lost)

  assert.deepEqual(own.kinds.get('received-beam').counts.shots, sumOf(23, 'at-least', { hidden: 1 }))
  assert.deepEqual(own.kinds.get('received-beam').counts.shieldHits, sumOf(null, 'unknown', { hidden: 1 }))
  // A lost ship hides nothing done to a colony.
  assert.deepEqual(own.kinds.get('received-beam').counts.groundUnitsDestroyed, sumOf(2))
  assert.equal(own.kinds.has('received-missile'), false)

  // Each sort of attack has its own rows, and one with no row left is named all the same.
  assert.deepEqual(hiddenOf(FIXTURES.lostMissile), { 'received-missile': 1 })
  assert.deepEqual(hiddenOf(FIXTURES.lostGround, FIXTURES.lostGround), { 'received-ground': 2 })
  assert.deepEqual(hiddenOf(FIXTURES.lostUnknown), { 'received-beam': 1 })
  assert.deepEqual(hiddenOf(FIXTURES.lostRam), { 'received-ram': 1 })
  assert.deepEqual(hiddenOf(FIXTURES.lostUnstated), { 'received-flak': 1, 'side-damage': 1 })

  // The attacker: the rest of the pass on a target already destroyed is written for nobody.
  assert.deepEqual(hiddenOf(FIXTURES.fireBeam), FIRED)
  assert.deepEqual(hiddenOf(FIXTURES.targetDestroyed), FIRED)
  assert.deepEqual(hiddenOf(FIXTURES.missile, FIXTURES.beam, FIXTURES.receivedShip), {})

  const fired = totalOf(FIXTURES.missile, FIXTURES.targetDestroyed).kinds.get('fire-missile').counts

  assert.deepEqual(fired.warheads, sumOf(47, 'at-least', { hidden: 1 }))

  // A shipyard gone hides fire at colonies, and nothing of the fire at ships.
  const yard = totalOf(FIXTURES.fireYard, FIXTURES.fireGround).kinds

  assert.deepEqual(yard.get('fire-ground').counts.penetratingHits, sumOf(4))
  assert.equal(yard.get('fire-beam').counts.shots.reading, 'at-least')
})

check('a part of a window takes the losses of the whole, point defence is never touched by one, and a partial log makes every figure a lower bound', ({ s }) => {
  const all = s.recordsOf([rowOf(FIXTURES.fireBeam), rowOf(FIXTURES.missile), rowOf(FIXTURES.beam), rowOf(FIXTURES.ground)])
  const part = all.filter(({ kind }) => kind !== 'fire-beam')
  const warheads = (options) => s.totalsOf(part, options).kinds.get('fire-missile').counts.warheads

  // The group alone does not show that a target was destroyed beside it, so nothing is totalled before the caller has said what the whole window and its log are.
  ;[undefined, {}, { partial: false }, { losses: all }].forEach((options) => assert.throws(() => s.totalsOf(part, options), TypeError))
  assert.deepEqual(warheads({ partial: false, losses: all }), sumOf(47, 'at-least', { hidden: 1 }))
  assert.deepEqual(s.totalsOf(part, { partial: false, losses: all }).kinds.get('pd-beam').counts.shots, sumOf(10))

  const cut = s.totalsOf(part, { partial: true, losses: part }).kinds

  assert.deepEqual(cut.get('pd-beam').counts.shots, sumOf(10, 'at-least'))
  // No missile destroyed in the rows there are says nothing of the rows that are not.
  assert.deepEqual(cut.get('pd-ground').counts.missilesDestroyed, sumOf(null, 'unknown'))
  assert.equal(s.rateOf('pd-beam', cut.get('pd-beam')), null)
})

check('what the summary calls kills is a count of its own, since ordered fire can hit a salvo more often than it has missiles', ({ s }) => {
  const total = wholeOf(s, s.recordsOf([rowOf(FIXTURES.beamOrdered), rowOf({ type: 355, text: 'Particle Beam-4:    Shots 6    Missile Kills 6    Decoy Hits 0    Overkill 0    Avg CTH 108%    Hit 100%    Kill 100%' })]))

  assert.deepEqual(Object.keys(total.kinds.get('pd-summary').counts), ['shots', 'reportedKills', 'missileDecoyHits', 'overkillShots'])
  assert.equal(total.kinds.get('pd-summary').counts.reportedKills.value, 6)
  assert.equal('missilesDestroyed' in total.kinds.get('fire-at-salvo').counts, false)
  assert.equal(s.rateOf('fire-at-salvo', total.kinds.get('fire-at-salvo')), 1)
})

check('a rounded figure stays approximate in every sum and is never a lower bound, and one written whole is exact', ({ s }) => {
  const rows = s.recordsOf([rowOf(FIXTURES.fireColony), rowOf(FIXTURES.fireColony), rowOf(FIXTURES.receivedColony), rowOf(FIXTURES.bombardment)])
  const deaths = (records, partial = false) => s.totalsOf(records, { partial, losses: records }).kinds.get('fire-beam').counts.civilianDeaths
  const total = wholeOf(s, rows).kinds

  assert.deepEqual(deaths(rows), sumOf(352000, 'about'))
  assert.deepEqual(total.get('fire-beam').counts.installationsDestroyed, sumOf(72))
  assert.deepEqual(total.get('received-beam').counts.civilianDeaths, sumOf(100000))
  assert.deepEqual(total.get('bombardment').counts.civilianDeaths, sumOf(null, 'unknown', { without: 1 }))

  // 0.176m may be 175,600, so 176,000 and a loss below the rounding are not "at least 176,000". The same in a partial log, and beside a shipyard destroyed.
  const below = rowOf({ type: 334, text: FIXTURES.fireColony.text.replace('0.176m', '0m') })

  assert.deepEqual(deaths(s.recordsOf([rowOf(FIXTURES.fireColony), below])), sumOf(176000, 'about-partial', { without: 1 }))
  assert.deepEqual(deaths(rows, true), sumOf(352000, 'about-partial'))
  assert.deepEqual(deaths(s.recordsOf([rowOf(FIXTURES.fireColony), rowOf(FIXTURES.fireYard)])), sumOf(176000, 'about-partial', { hidden: 1 }))
})

// ---------- identity ----------

const windowOf = (from, to) => ({ first: from, ledger: new Map(Array.from({ length: to - from + 1 }, (_value, index) => [from + index, [from + index, (from + index) * 100, 100]])) })

check('two captures that overlap count what both hold once, and identical rows of one capture each count', ({ s, a }) => {
  // Three identical volleys in increment 2, one of them written after the first capture; increment 1 lies in the first capture alone, 3 in the second.
  const first = [rowOf(FIXTURES.beam, 1), rowOf(FIXTURES.beamDecoys, 2), rowOf(FIXTURES.beamDecoys, 2)]
  const second = [rowOf(FIXTURES.beamDecoys, 2), rowOf(FIXTURES.beamDecoys, 2), rowOf(FIXTURES.beamDecoys, 2), rowOf(FIXTURES.beamMissed, 3)]
  const merge = (record, rows, from, to) => a.mergeCapture(record, a.captureOf(rows, windowOf(from, to), to * 100 + 100), { now: () => 1 }).record
  const once = merge(null, first, 1, 2)
  const both = merge(once, second, 2, 3)
  const again = merge(both, second, 2, 3)

  ;[both, again].forEach((record) => {
    const records = s.recordsOf(a.archiveRows(record))
    const { events, counts } = wholeOf(s, records).kinds.get('pd-beam')

    assert.equal(records.length, 3)
    assert.equal(records.find((entry) => entry.IncrementID === 2).copies, 3)
    assert.equal(events, 5)
    assert.equal(counts.shots.value, 10 + 3 * 48 + 12)
    assert.equal(counts.missilesDestroyed.value, 4 + 3 * 8)
  })
  s.recordsOf(a.archiveRows(both)).forEach((record) => assert.equal(record.key, a.rowFingerprint([...first, ...second].find((row) => row.MessageText === record.raw))))
})

// ---------- the saves ----------

const saveOf = (file) => path.join(root, file)
const FALRYX = (time) => `artifacts/falryx-sequential-and-rollback/AuroraDB-${time}.db`

// The number behind a label in SQLite's own terms: the text after it, without thousands separators, cast, which reads the digits it begins with. A label missing from the text gives 0, as the game leaves it out at zero.
const after = (label, type = 'integer') => `(case when instr(MessageText, '${label}') > 0 then cast(replace(substr(MessageText, instr(MessageText, '${label}') + ${label.length}), ',', '') as ${type}) else 0 end)`
const has = (text) => `instr(MessageText, '${text}') > 0`

// A figure as SQLite finds it: the number, the texts of the kind that are about it at all, those of them that do not give it, and whether the game rounds it.
const figure = (sum, { of = '1', absent = '0', about = false } = {}) => ({ sum, of, absent, about })
const figures = (labels, options) => Object.fromEntries(Object.entries(labels).map(([metric, label]) => [metric, figure(after(label), options)]))

// The race's fire at a ship gives the ship's new speed, and fire at a colony does not. An attack on a colony puts "Hits" before the damage per hit.
const AT_SHIP = has('    New Target Speed ')
const ON_COLONY = '(instr(MessageText, \' Hits \') between 1 and instr(MessageText, \'Damage per Hit\'))'
const YARD = `(${has('Slipways Destroyed: ')} or ${has('Shipyard Destroyed')})`
// An attack that destroyed its target names the hits and no layer.
const LETHAL = has('The target was destroyed by ')
const layers = (of) => ({ ...figures({ shieldHits: '    Shield Hits ', armourHits: '    Armour Hits ', penetratingHits: '    Penetrating Hits ' }, { of, absent: LETHAL }), ...figures({ shipDecoyHits: '    Ship Decoy Hits ' }, { of }) })
const MILLIONS = 'Estimated Civilian deaths '
const slipways = (of) => figures({ slipwaysDestroyed: 'Slipways Destroyed: ' }, { of: `${of} and ${YARD}`, absent: has('Shipyard Destroyed') })
const fired = { ...layers(AT_SHIP), ...figures({ groundUnitsHit: 'Ground Units Hit ', groundUnitsDestroyed: 'Ground Units Destroyed ', installationsDestroyed: 'Destroyed Installations: ' }, { of: `not ${AT_SHIP} and not ${YARD}` }), civilianDeaths: figure(`round(${after(MILLIONS, 'real')} * 1000000)`, { of: `not ${AT_SHIP} and not ${YARD}`, absent: `${has(MILLIONS)} and ${after(MILLIONS, 'real')} = 0`, about: true }), ...slipways(`not ${AT_SHIP}`) }
const received = { ...layers(`not ${ON_COLONY}`), ...figures({ groundUnitsHit: 'Ground Units Hit ', groundUnitsDestroyed: 'Ground Units Destroyed ', civilianDeaths: 'Civilian deaths ' }, { of: `${ON_COLONY} and not ${YARD}` }), ...slipways(ON_COLONY) }
const salvo = (rest) => figures({ missilesDestroyed: '   Missiles Destroyed ', missileDecoyHits: '   Decoys Destroyed ', ...rest })

// The losses that may hide rows of a kind: a target destroyed for the race's fire, and the attacks written at the loss of its own ship, by their sort. A shipyard's loss hides fire at colonies.
const FIRE_TYPES = 'EventType in (334, 335, 336, 337, 347, 348)'
const TARGET_LOST = `((${FIRE_TYPES} and ${LETHAL}) or (EventType = 28 and MessageText like '%   Target Destroyed'))`
const FIRE_LOSS = { ship: TARGET_LOST, colony: `(${FIRE_TYPES} and ${has('Shipyard Destroyed')})` }
const lossOf = (text) => ({ ship: `(EventType = 345 and ${text})`, colony: `(EventType in (339, 340) and ${has('Shipyard Destroyed')})` })
const COLONY_METRICS = ['groundUnitsHit', 'groundUnitsDestroyed', 'civilianDeaths', 'installationsDestroyed', 'slipwaysDestroyed', 'missiles']
const SHIP_METRICS = ['shieldHits', 'armourHits', 'penetratingHits', 'shipDecoyHits', 'warheads']

// What SQLite adds up for each kind: its rows, its figures, and the losses that may hide some of them. A kind with no figure must have none on the other side either.
const ORACLE = [
  ['launch', 'EventType = 15 and MessageText like \'% has launched %\' and MessageText not like \'% targeted on Salvo ID%\'', figures({ missilesLaunched: ' has launched ' })],
  ['launch-interceptor', 'EventType = 15 and MessageText like \'% targeted on Salvo ID%\'', figures({ missilesLaunched: ' has launched ' })],
  ['pd-beam', 'EventType = 331 and MessageText like \'% attacked Salvo ID _% with %\' and MessageText like \'%Salvo ID %\'', salvo({ shots: '    Shots ' })],
  ['fire-at-salvo', 'EventType in (331, 346) and MessageText like \'% attacked Salvo ID_% with %\' and MessageText not like \'%Salvo ID %\'', figures({ shots: '    Shots ', missilesHit: '   Missiles Destroyed ', missileDecoyHits: '   Decoys Destroyed ' })],
  ['pd-ground', 'EventType = 332', salvo({ shots: '    Shots ' })],
  ['pd-interceptor', 'EventType = 333', { ...salvo({ missilesHit: '   Missiles Hit ' }), interceptors: figure('cast(MessageText as integer)'), warheads: figure(`case when ${has('    Warheads ')} then ${after('    Warheads ')} else cast(MessageText as integer) end`) }],
  ['pd-holder', 'EventType in (349, 354)', {}],
  ['pd-summary', 'EventType = 355', figures({ shots: ':    Shots ', reportedKills: '    Missile Kills ', missileDecoyHits: '    Decoy Hits ', overkillShots: '    Overkill ' })],
  ['fire-beam', 'EventType = 334', { ...fired, ...figures({ shots: '    Shots ' }) }, FIRE_LOSS],
  ['fire-fighter', 'EventType = 347', { ...fired, ...figures({ shots: '    Shots ' }) }, FIRE_LOSS],
  ['fire-ground', 'EventType = 336', { ...fired, ...figures({ shots: '    Shots ' }) }, FIRE_LOSS],
  ['fire-missile', 'EventType in (335, 337, 348)', { ...fired, warheads: figure('cast(MessageText as integer)', { of: AT_SHIP }), missiles: figure('cast(MessageText as integer)', { of: `not ${AT_SHIP}` }) }, FIRE_LOSS],
  ['bombardment', 'EventType = 352', { ...figures({ installationsDestroyed: ' and the destruction of ' }), civilianDeaths: figure(`round(${after('civilian deaths of ', 'real')} * 1000000)`, { absent: `${after('civilian deaths of ', 'real')} = 0`, about: true }) }],
  ['received-missile', 'EventType = 340', { ...received, missiles: figure(after('   Hits '), { absent: `not ${ON_COLONY}` }) }, lossOf(has(' attacked by missiles.'))],
  ['received-beam', 'EventType = 339', { ...received, shots: figure(`case when ${ON_COLONY} then ${after(' Hits ')} else ${after('    Shots ')} end`, { absent: has(' attacked by unknown energy weapons.') }) }, lossOf(`${has(' energy weapons.')} and not ${has(' surface-based ')}`)],
  ['received-ground', 'EventType = 338', { ...layers('1'), ...figures({ shots: '    Shots ' }) }, lossOf(has(' surface-based '))],
  ['destroyed-ship-attack', 'EventType = 345', {}],
  ['ship-report', 'EventType = 28 and MessageText like \'% Damage Report:%\'', {}],
  ['target-report', 'EventType = 28 and MessageText like \'% Attack Report:%\'', {}],
  ['seen-impact', 'EventType = 285 and MessageText not like \'%Contact:  Secondary%\'', figures({ impacts: 'New Combat Contact:  ' })],
  ['seen-explosion', 'EventType = 285 and MessageText like \'%Contact:  Secondary%\'', {}],
  ['no-missiles', 'EventType = 16', {}],
  ['self-destruct', 'EventType = 52 and MessageText like \'% will therefore self-destruct\'', { missilesLost: figure('cast(MessageText as integer)') }],
  ['salvo-contact', 'MessageText like \'% Salvo contact:%\' and EventType in (181, 182, 183, 184, 206, 207, 208, 209)', {}],
  ['ship-destroyed', 'EventType = 27', {}],
]

// The list of installations destroyed is a sum inside a text, which SQLite's string functions do not take apart: the fixtures alone hold it.
const LISTED = ['received-beam installationsDestroyed', 'received-missile installationsDestroyed']

// The counters of the reports, in the text's words. They are compared as the records state them, since no total gives them.
const COUNTERS = { hits: '    Total Hits ', shieldHits: '    Shield Hits ', armourHits: '    Armour Hits ', penetratingHits: '    Penetrating Hits ', armourDamage: '    Armour Damage ', componentsHit: '    Components Hit ', crewCasualties: '   Crew Casualties ' }

// The parser's totals of a list of records against SQLite's over the same source of rows (a table or a subquery with a `copies` column): that both have the same kinds and the same figures, what each adds to, how many events do not give it, how many losses may hide a part of it, and whether it is unknown or zero. No event is left over. Returns how many events and figures were compared.
const compare = (s, records, query, source, label) => {
  const total = wholeOf(s, records)
  let events = 0
  let compared = 0
  let kinds = 0

  ORACLE.forEach(([kind, where, found, losses = {}]) => {
    const columns = Object.entries(found).map(([metric, { sum, of, absent }]) => `, total(copies * (${of}) * (${sum})) as ${metric}, total(copies * (${of})) as ${metric}Of, total(copies * ((${of}) and (${absent}))) as ${metric}Absent`)
    const [row] = query(`select total(copies) as events${columns.join('')} from (${source}) where ${where}`)
    const [lost] = query(`select total(copies * (${losses.ship || 0})) as ship, total(copies * (${losses.colony || 0})) as colony from (${source})`)
    const own = total.kinds.get(kind)

    assert.equal(own ? own.events : 0, row.events, `${label} ${kind} events`)

    if (!own) {
      return
    }

    const given = Object.keys(found).filter((metric) => row[`${metric}Of`] > 0)

    assert.deepEqual(sorted(Object.keys(own.counts).filter((metric) => !LISTED.includes(`${kind} ${metric}`))), sorted(given), `${label} ${kind} has the figures its texts give, and no other`)
    given.forEach((metric) => {
      const without = row[`${metric}Absent`]
      const hidden = (COLONY_METRICS.includes(metric) ? 0 : lost.ship) + (SHIP_METRICS.includes(metric) ? 0 : lost.colony)
      const open = without > 0 || hidden > 0
      const value = Math.round(row[metric] * 1000) / 1000
      const reading = open && !value ? 'unknown' : found[metric].about && value ? (open ? 'about-partial' : 'about') : open ? 'at-least' : 'exact'

      assert.deepEqual(own.counts[metric], { value: reading === 'unknown' ? null : value, reading, without, hidden }, `${label} ${kind} ${metric}`)
      compared++
    })
    events += row.events
    kinds++
  })

  ;[...total.kinds.keys()].forEach((kind) => assert.ok(ORACLE.some(([id]) => id === kind), `${label} ${kind} is compared`))

  // A destroyed ship's report says nothing by leaving a counter out; any other says zero.
  const reports = records.filter((record) => record.type === 28)
  const [stated] = query(`select ${Object.entries(COUNTERS).map(([metric, text]) => `total(copies * ${after(text)}) as ${metric}, total(copies * (${has(text)} or MessageText not like '% Destroyed')) as ${metric}Given`).join(', ')} from (${source}) where EventType = 28`)

  Object.keys(COUNTERS).forEach((metric) => {
    const given = reports.filter((record) => metric in record.counts)

    assert.equal(given.reduce((sum, record) => sum + record.counts[metric] * record.copies, 0), stated[metric], `${label} reports ${metric}`)
    // An attack report has no counter but the hits.
    ;['hits', 'shieldHits', 'armourHits', 'penetratingHits'].includes(metric) && assert.equal(given.reduce((sum, record) => sum + record.copies, 0), stated[`${metric}Given`], `${label} reports that give ${metric}`)
  })

  const [{ rows }] = query(`select total(copies) as rows from (${source}) where SMOnly = 0 and (EventType not in (${CONTACTS.join(', ')}) or MessageText like '% Salvo contact:%')`)

  assert.equal(events, rows, `${label} every event of the listed types is in one kind`)

  return { events, figures: compared, kinds }
}

const opened = (file) => {
  const db = new Database(saveOf(file), { readonly: true })

  return { all: (sql) => db.query(sql).all(), close: () => db.close(), db }
}

const CONTACTS = Object.keys(TYPES).filter((type) => TYPES[type][1] === 'contact')
const familyOf = (GameID, RaceID, table = 'FCT_GameLog') => `select IncrementID, Time, EventType, MessageText, SystemID, PopulationID, Xcor, Ycor, IDType, SMOnly from ${table} where GameID = ${GameID} and RaceID = ${RaceID} and EventType in (${Object.keys(TYPES).join(', ')})`

const HAZZARY = 'saves/AuroraDB-320-hazzary453-recovered.db'

// The logs read. Races 909, 779 and 791 are the players'. Race 912 is a computer race, whose log no player sees: it holds the only rows of interceptor and ground point defence there are, and is read for the form of their texts alone.
const LOGS = [
  { file: HAZZARY, game: 163, race: 909, needs: ['launch', 'fire-missile', 'received-missile'] },
  { file: HAZZARY, game: 163, race: 912, needs: ['launch-interceptor', 'pd-beam', 'pd-ground', 'pd-interceptor', 'pd-summary', 'fire-missile'] },
  { file: 'saves/AuroraDB_26Simple.db', game: 139, race: 779, needs: ['pd-beam', 'pd-summary', 'received-missile'] },
  { file: FALRYX('2930673230'), game: 141, race: 791, needs: ['pd-beam', 'pd-summary', 'fire-beam', 'received-beam', 'received-ground', 'received-missile', 'ship-report', 'target-report', 'ship-destroyed'] },
]

LOGS.forEach(({ file, game, race, needs }) => {
  check(`the totals over the log of race ${race} in ${path.basename(file)} are those SQLite adds from the same texts, and no text is unread`, ({ s }) => {
    const { all, close } = opened(file)

    try {
      const rows = all(familyOf(game, race))
      const records = s.recordsOf(rows)
      const total = wholeOf(s, records)

      needs.forEach((kind) => assert.ok(total.kinds.has(kind), `the save holds ${kind}`))
      assert.equal(total.unparsed.events, 0)

      const seen = compare(s, records, all, `select *, 1 as copies from (${familyOf(game, race)})`, path.basename(file))

      return `${rows.length} rows, ${seen.events} events and ${seen.figures} figures compared in ${seen.kinds} kinds`
    } finally {
      close()
    }
  }, [file])
})

check('every name a record gives stands in the text of the player\'s own row, and every raw text is the row\'s', ({ s }) => {
  const { all, close } = opened(HAZZARY)

  try {
    const rows = all(familyOf(163, 909))
    let names = 0

    rows.forEach((row) => {
      const record = s.parseEvent(row)

      if (record) {
        assert.equal(record.raw, row.MessageText)
        Object.values(record.names).filter((name) => name !== null).forEach((name) => {
          assert.ok(row.MessageText.includes(name))
          names++
        })
      }
    })
    assert.ok(names > 0)

    return `${names} names`
  } finally {
    close()
  }
}, [HAZZARY])

// Two consecutive saves of one campaign and branch: the pair whose second holds all of the first, and the pair a reload cut.
const PAIRS = [['2794985390', '2810693885'], ['2713949950', '2740177930']]

PAIRS.forEach(([older, newer]) => {
  check(`the captures of the consecutive saves ${older} and ${newer}, merged by the archive, total what SQLite adds over the union of the two`, async ({ s, a }) => {
    const captures = []
    let naive = 0

    for (const time of [older, newer]) {
      const { all, close } = opened(FALRYX(time))

      try {
        const window = await a.readLogWindow({ query: async (sql) => [all(sql)] }, 141)
        const rows = all(familyOf(141, 791))

        naive += rows.length
        captures.push(a.captureOf(rows, window, Number(time)))
      } finally {
        close()
      }
    }

    const record = captures.reduce((held, capture) => a.mergeCapture(held, capture, { now: () => 1 }).record, null)
    const records = s.recordsOf(a.archiveRows(record))
    const { db, all, close } = opened(FALRYX(older))

    try {
      db.run(`attach database '${saveOf(FALRYX(newer)).replace(/'/g, '\'\'')}' as later`)

      const columns = 'IncrementID, Time, EventType, MessageText, SystemID, PopulationID, Xcor, Ycor, IDType, SMOnly'
      const grouped = (table) => `select ${columns}, count(*) as n from (${familyOf(141, 791, table)}) group by ${columns}`

      db.run('pragma temp_store = memory')
      db.run(`create temp table united as select ${columns}, max(n) as copies from (${grouped('main.FCT_GameLog')} union all ${grouped('later.FCT_GameLog')}) group by ${columns}`)

      const united = all('select sum(copies) as rows from united')[0].rows
      const seen = compare(s, records, all, 'select * from united', `${older} and ${newer}`)

      assert.ok(united < naive, 'the two saves overlap')

      return `${naive} rows listed, ${united} distinct, ${seen.events} events in ${seen.kinds} kinds`
    } finally {
      close()
    }
  }, [FALRYX(older), FALRYX(newer)])
})

check('the point defence summary counts the shots of the attack rows again: at every time of the log both add to the same', ({ s }) => {
  const { all, close } = opened(HAZZARY)

  try {
    const passes = new Map()

    s.recordsOf(all(familyOf(163, 912))).filter((record) => ['pd-beam', 'pd-ground', 'pd-summary'].includes(record.kind)).forEach((record) => {
      const pass = passes.get(record.Time) || { rows: [0, 0, 0], summary: [0, 0, 0] }
      const side = record.kind === 'pd-summary' ? pass.summary : pass.rows

      ;['shots', record.kind === 'pd-summary' ? 'reportedKills' : 'missilesDestroyed', 'missileDecoyHits'].forEach((metric, index) => { side[index] += record.counts[metric] * record.copies })
      passes.set(record.Time, pass)
    })
    assert.ok(passes.size > 0)
    passes.forEach((pass, time) => assert.deepEqual(pass.rows, pass.summary, `time ${time}`))
    assert.ok(s.KINDS['pd-summary'].restates.includes('pd-beam') && s.KINDS['pd-summary'].restates.includes('pd-ground'))

    return `${passes.size} times`
  } finally {
    close()
  }
}, [HAZZARY])

const main = async () => {
  const loaded = await loadUtilities(['saturation-events', 'event-archive'])
  const modules = { s: loaded['saturation-events'], a: loaded['event-archive'] }
  let passed = 0
  let ran = 0

  for (const { name, run, files } of checks) {
    const missing = files.find((file) => !fs.existsSync(saveOf(file)))

    if (missing) {
      console.log(`SKIP ${name}: ${missing} is not here`)
      continue
    }

    ran++

    try {
      const note = await run(modules)

      passed++
      console.log(`ok   ${name}${typeof note === 'string' ? ` (${note})` : ''}`)
    } catch (error) {
      console.log(`FAIL ${name}\n     ${error.message}`)
    }
  }

  console.log(`${passed} of ${ran} checks passed`)
  process.exitCode = ran && passed === ran ? 0 : 1
}

main()
