/*
  Checks the class summary text of the Designed Tech page (src/renderer/utilities/class-summary.js and its panel src/renderer/components/designed-tech/ClassSummary.vue in the class view of src/renderer/pages/designed-tech.vue): the game's class design summary rebuilt from a saved class, in the wide and the narrow form, its Narrow switch and its Copy control.

  Run: bun scripts/check-class-summary.js [--no-mutations] [--no-browser] [--fault <name>]

  The oracle is the text of five saved classes of race 909, worked out by hand below line by line from the game's rules and the stored columns (each line's comment names the stored values it is made of), never from the module:
  - wide-warship, narrow-warship: Arethusa-B (patrol ship with a laser, a beam fire control and a reactor) of saves/AuroraDB-320-marchioness-borked.db, game 163;
  - wide-commercial, narrow-commercial: Iraq (cargo ship, commercial) of saves/AuroraDB-320-fetterkrolle-4-branch2.db, game 161;
  - wide-survey, narrow-survey: Braunschweig Mk.III (survey ship with a jump drive) of saves/AuroraDB-330-thexruler-terraforming.db, game 161;
  - wide-ordnance, narrow-ordnance: Pakistan (survey ship with a launcher, a missile fire control and an ordnance template) of the fetterkrolle save;
  - wide-carrier: Icarus (light carrier with a strike group and shields) of the marchioness save.
  - narrow-identity: the first line of each narrow text starts with the hull abbreviation and the class name the save stores (read by SQL here).
  - format-grouped, format-rounded, format-decimal: the game's number formats on worked cases (a midpoint of a grouped figure away from zero, a figure the game rounds itself half to even, a product written with the decimals of both factors).
  - null-cost-unknown, null-function-unknown, null-count-unknown, missing-race-unknown: an empty Cost, MainFunction or component count of Arethusa-B, and a missing race row under Iraq, are written unknown where they print (and in every figure worked from them), never 0 or None, and are named in the summary's unknown list; every other line stays the hand-worked one.
  In a browser over a copy of the fetterkrolle save, the class Iraq picked in the class view:
  - page-wide-shown: the panel shows the wide text worked out above;
  - copy-wide: Copy puts exactly the shown text on the system clipboard, read back;
  - page-narrow-shown: the Narrow switch shows the narrow text worked out above;
  - copy-narrow: Copy then puts exactly the shown narrow text on the clipboard.
  Planted faults (skipped with --no-mutations; `--fault <name>` runs one alone) must each fail the checks they name by a value.

  Prints `N of N checks passed`; any failed check sets exit code 1, a defect of the harness 2. The browser part needs Playwright's Chromium.
*/
const fs = require('fs')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const { assert, runChecks, judged, caughtBy, through } = require('./lib/fault-credit')
const { loadUtilities } = require('./lib/utilities')
const { patched } = require('./lib/mutant-source')
const { mutating } = require('./lib/no-mutations')
const { HarnessError } = require('./lib/browser-observe')

const root = path.resolve(__dirname, '..')
const MODULE = 'src/renderer/utilities/class-summary.js'
const PANEL = 'src/renderer/components/designed-tech/ClassSummary.vue'
const SAVES = {
  marchioness: { file: 'saves/AuroraDB-320-marchioness-borked.db', gameId: 163, raceId: 909 },
  fetterkrolle: { file: 'saves/AuroraDB-320-fetterkrolle-4-branch2.db', gameId: 161, raceId: 909, game: 'UEF', race: 'UEF' },
  thexruler: { file: 'saves/AuroraDB-330-thexruler-terraforming.db', gameId: 161, raceId: 909 },
}
const SENTINEL = `sentinel text of the class summary check ${process.pid}`

// A text as lines, each ended by the line feed the summary writes.
const lines = (...rows) => rows.map((row) => `${row}\n`).join('')

// ---------- the texts worked out by hand ----------

// Arethusa-B (class 76124). Stored: Size 149.988237000789 (7,499.4 t, ceiling 7,500), Crew 246, Cost 921.229, armour 1-34, BaseFailureChance 40.9026749792814, MaintSupplies 844, PlannedDeployment 6, CrewDesignEfficiency 0.7, MainFunction 2. Components in stored order: Bridge, 11 Engineering Spaces, fuel 10,000 + 2x250,000 + 4x50,000 + 3x1,000, armour, laser (DamageOutput 6, RangeModifier 30,000, PowerRequirement 6, RechargeRate 3, size 5, military), engine NPE (1x 1200 EP, FuelEfficiency 0.87142125289667, StealthRating 1, ExplosionChance 15), crew quarters, reactor GFR (3.06), fire control DFC (128,000 km, tracking 8,000, ECCM 1), active sensor (value 10, resolution 100, range 18,517,238.7 km, ECCM 1), passive sensor (5). Race 909 of game 163 has fire control speed 2000; ranks from Lieutenant Commander up.
const WARSHIP = {
  save: 'marchioness',
  classId: 76124,
  wide: lines(
    // Size x 50 rounded up; Cost to one decimal; TCS = Size; TH = 1200 EP x 1; EM = no shield x 30.
    'Arethusa-B class Patrol Ship      7,500 tons       246 Crew       921.2 BP       TCS 150    TH 1,200    EM 0',
    // Speed 1200 / 149.988 x 1000 = 8000.6 cut to 8000; HTK 1+11+2+2+10+4+1+1+1+6 = 39; passive cut to 5; DCR 11 engineering, instant 11 x 200 / 149.988 = 14.7 cut to 14; PPV the laser's 5 HS.
    '8000 km/s      Armour 1-34       Shields 0-0       HTK 39      Sensors 5/0/0/0      DCR 11-14      PPV 5',
    // Repair cost per failure 60,420.84 / 131 = 461.23 (damage table shares by ChanceToHit, no-failure parts left out); failures a year 0.409; supplies run out in year 3: 2 + (844 - 565.96) / 565.96 = 2.49. AFR 40.9 to 41, IFR 40.9 / 72 = 0.57 to 0.6; 1YR 188.65 to 189, 5YR x15 2,829.8 to 2,830; highest cost the engine's 600.
    'Maint Life 2.49 Years     MSP 844    AFR 41%    IFR 0.6%    1YR 189    5YR 2,830    Max Repair 600 MSP',
    // Grade 2 for a PPV above 0: the second rank. Control rating the bridge's 1.
    'Commander    Control Rating 1   BRG   ',
    // CDE (1 - 0.7) x 100 = 30; the laser is military.
    'Intended Deployment Time: 6 months    CDE 30%    Morale Check Required    ',
    '',
    // Power 1200 x 1; fuel use 87.142 to two decimals; signature 1 x 1200.
    'NPE Type 1200-150-100-10 (1)    Power 1200    Fuel Use 87.14%    Signature 1200    Exp 15%',
    // 713,000 l / (1200 x 0.87142) = 681.8 h; x 8000 km/s x 3600 = 19.64 billion km; 28 days.
    'Fuel Capacity 713,000 Litres    Range 19.6 billion km (28 days at full power)',
    '',
    // Range 6 x 30,000 = 180,000 cut to the fire control's 128,000; TS the class speed 8000 over the tech's 2000; ROF ceiling(6/3) x 5.
    '15cm Laser NUV-10-6-180 (1)    Range 128,000km     TS 8,000 km/s     Power 6-3     ROF 10       ',
    'DFC Type 4-4-128-8000S Mk I (1)     Range 128,000 km   TS 8,000 km/s    ECCM-1    ',
    'GFR Type 74-20-300 (1)     Total Power Output 3.1    Exp 10%',
    '',
    // GPS ceiling(10 x 100); 18.517 m km to one decimal.
    'Acrtive Sensor Res 100x18 Model 10.5.1 Mk 1 (1)     GPS 1000     Range 18.5m km    RES 100   ECCM-1',
    // root(5 x 1000) x 250,000 = 17.68 m km.
    'Passive IR Type 5-17 (1)     Sensitivity 5     Detect 1000  17.7m km',
    '',
    '',
    'This design is classed as a Military Vessel for maintenance purposes',
    'This design is classed as a Warship for auto-assignment purposes'
  ),
  narrow: lines(
    // Hull abbreviation first; Cost whole: 921.
    'PS Arethusa-B     7,500 tons      246 CR     921 BP     SIG 150 / 1,200 / 0',
    '8000 km/s      AR 1-34       SH 0-0      DCR 11-14      PPV 5',
    'Maint Life 2.49 Years     MSP 844    AFR 41%    IFR 0.6%    Max Repair 600 MSP',
    'Commander    Control Rating 1   BRG   ',
    'Deployment: 6 months    CDE 30%    Morale Check    ',
    '',
    // Fuel use 87.14 rounded whole.
    'NPE Type 1200-150-100-10 (1)    PW 1200    FE 87%    SIG 1200    EX 15%',
    'Fuel Capacity 713,000 Litres    Range 19.6 billion km (28 days at full power)',
    '',
    '15cm Laser NUV-10-6-180 (1)    128,000km     TS 8,000 km/s     PW 6-3     ROF 10       ',
    'DFC Type 4-4-128-8000S Mk I (1)     128,000 km   TS 8,000 km/s    ECCM-1    ',
    'GFR Type 74-20-300 (1)     PW 3    EX 10%',
    '',
    'Acrtive Sensor Res 100x18 Model 10.5.1 Mk 1 (1)     19m km    RES 100   ECCM-1',
    'Passive IR Type 5-17 (1)     SEN 5     D1K  18m km',
    ''
  ),
  hull: 'PS',
  name: 'Arethusa-B',
}

// Iraq (class 76199). Stored: Size 799.983311578115, Crew 155, Cost 578.726, armour 1-104, MaintSupplies 9, PlannedDeployment 3, CrewDesignEfficiency 0.9, MainFunction 8. Components: Bridge, 1 Engineering Spaces, active sensor AS1-R1 (value 1, resolution 1, range 1,261,564.8 km), fuel 1,000,000 + 2x10,000 + 5,000 + 3x1,000, crew quarters, armour, 6 engines of 200 EP (FuelEfficiency 0.0707106781186548, ExplosionChance 5), 2 cargo shuttle bays (value 1), a 25,000 t hold, EM and thermal sensors of 0.5. No military part, a deployment of 3 and one HS of engineering: commercial.
const COMMERCIAL = {
  save: 'fetterkrolle',
  classId: 76199,
  wide: lines(
    'Iraq class Cargo Ship      40,000 tons       155 Crew       578.7 BP       TCS 800    TH 1,200    EM 0',
    // Speed 1200 / 799.98 x 1000 = 1500.03; HTK 1+1+1+36+4+2+1 = 46; DCR 1, instant 1 x 200 / 800 = 0.25 cut to 0.
    '1500 km/s      Armour 1-104       Shields 0-0       HTK 46      Sensors 0/0/0/0      DCR 1-0      PPV 0',
    // Commercial with engineering: supplies alone; highest cost 50 (engine and hold).
    'MSP 9    Max Repair 50 MSP',
    // Shuttle strength 2 bays x 1 times the race's load modifier 1.
    'Cargo 25,000    Cargo Shuttle Multiplier 2    ',
    'Lieutenant Commander    Control Rating 1   BRG   ',
    // CDE (1 - 0.9) x 100 = 9.99999 to 10.
    'Intended Deployment Time: 3 months    CDE 10%    ',
    '',
    'Commercial Nuclear Gas-Core Engine  EP200.0 (6)    Power 1200    Fuel Use 7.07%    Signature 200    Exp 5%',
    // 1,028,000 / (1200 x 0.070711) = 12,115 h; x 1500 x 3600 = 65.42 billion km; 504 days.
    'Fuel Capacity 1,028,000 Litres    Range 65.4 billion km (504 days at full power)',
    '',
    // 1.26 m km; resolution 1: MCR 0.3^2 x 1,261,564.8 = 113,540.8 km.
    'Active Search Sensor AS1-R1 (1)     GPS 1     Range 1.3m km    MCR 113.5k km    RES 1',
    // root(0.5 x 1000) x 250,000 = 5.59 m km; EM before thermal in the stored order.
    'EM Sensor EM0.1-0.5 (1)     Sensitivity 0.5     Detect 1000  5.6m km',
    'Thermal Sensor TH0.1-0.5 (1)     Sensitivity 0.5     Detect 1000  5.6m km',
    '',
    '',
    'This design is classed as a Commercial Vessel for maintenance purposes',
    'This design is classed as a Freighter for auto-assignment purposes'
  ),
  narrow: lines(
    'FT Iraq     40,000 tons      155 CR     579 BP     SIG 800 / 1,200 / 0',
    '1500 km/s      AR 1-104       SH 0-0      DCR 1-0      PPV 0',
    'MSP 9    Max Repair 50 MSP',
    'Cargo 25,000    Cargo Shuttle Multiplier 2    ',
    'Lieutenant Commander    Control Rating 1   BRG   ',
    'Deployment: 3 months    CDE 10%    ',
    '',
    'Commercial Nuclear Gas-Core Engine  EP200.0 (6)    PW 1200    FE 7%    SIG 200    EX 5%',
    'Fuel Capacity 1,028,000 Litres    Range 65.4 billion km (504 days at full power)',
    '',
    'Active Search Sensor AS1-R1 (1)     1m km    MCR 114k km    RES 1',
    'EM Sensor EM0.1-0.5 (1)     SEN 0.5     D1K  6m km',
    'Thermal Sensor TH0.1-0.5 (1)     SEN 0.5     D1K  6m km',
    ''
  ),
  hull: 'FT',
  name: 'Iraq',
}

// Braunschweig Mk.III (class 76131). Stored: Size 259.999960167938, Crew 237, Cost 1,345.39, armour 1-49, BaseFailureChance 96.5713989818994, MaintSupplies 905, PlannedDeployment 48, CrewDesignEfficiency 0.8, MainFunction 6. Components: Bridge, 14 Engineering Spaces, fuel 2x250,000 + 3x50,000 + 7x5,000 + 3x1,000, 2 improved geological sensors (2 each, military), armour, 4 engines of 256 EP (FuelEfficiency 0.0354175097938858, ExplosionChance 4), 1 improved gravitational sensor (2), jump drive J13000 (value 260, distance 50, squadron 3), crew quarters.
const SURVEY = {
  save: 'thexruler',
  classId: 76131,
  wide: lines(
    'Braunschweig Mk.III class Survey Ship      13,000 tons       237 Crew       1,345.4 BP       TCS 260    TH 1,024    EM 0',
    // Speed 1024 / 260 x 1000 = 3938.5 cut; HTK 1+14+2+2+24+1+5+13+3 = 65; geo 2 x 2 = 4; instant 14 x 200 / 260 = 10.8 cut to 10.
    '3938 km/s    JR 3-50      Armour 1-49       Shields 0-0       HTK 65      Sensors 0/0/2/4      DCR 14-10      PPV 0',
    // Repair cost 22,090 / 239 = 92.43; failures 0.9657 a year; year 5 runs out: 4 + (905 - 892.58) / 446.29 = 4.03; AFR 96.57 to 97, IFR 1.34 to 1.3; 1YR 89.26, 5YR 1,338.9; highest cost the jump drive's 325.
    'Maint Life 4.03 Years     MSP 905    AFR 97%    IFR 1.3%    1YR 89    5YR 1,339    Max Repair 325 MSP',
    // Survey sensors and a jump drive: grade 2.
    'Fregattenkapitän    Control Rating 1   BRG   ',
    'Intended Deployment Time: 48 months    CDE 20%    Morale Check Required    ',
    '',
    // 260 x 50 tons.
    'J13000(3-50) Military Jump Drive     Max Ship Size 13000 tons    Distance 50k km     Squadron Size 3',
    'Commercial Magneto-plasma Drive  EP256.0 (4)    Power 1024    Fuel Use 3.54%    Signature 256    Exp 4%',
    // 688,000 / (1024 x 0.035418) = 18,970 h; x 3938 x 3600 = 268.94 billion km; 790 days.
    'Fuel Capacity 688,000 Litres    Range 268.9 billion km (790 days at full power)',
    '',
    'Improved Geological Sensors (2)   4 Survey Points Per Hour',
    'Improved Gravitational Sensors (1)   2 Survey Points Per Hour',
    '',
    '',
    'This design is classed as a Military Vessel for maintenance purposes',
    'This design is classed as a Grav Survey Ship for auto-assignment purposes'
  ),
  narrow: lines(
    'SS Braunschweig Mk.III     13,000 tons      237 CR     1,345 BP     SIG 260 / 1,024 / 0',
    '3938 km/s    JR 3-50      AR 1-49       SH 0-0      DCR 14-10      PPV 0',
    'Maint Life 4.03 Years     MSP 905    AFR 97%    IFR 1.3%    Max Repair 325 MSP',
    'Fregattenkapitän    Control Rating 1   BRG   ',
    'Deployment: 48 months    CDE 20%    Morale Check    ',
    '',
    'J13000(3-50) Military Jump Drive     13000 tons    Distance 50k km     Sqn Size 3',
    'Commercial Magneto-plasma Drive  EP256.0 (4)    PW 1024    FE 4%    SIG 256    EX 4%',
    'Fuel Capacity 688,000 Litres    Range 268.9 billion km (790 days at full power)',
    '',
    'Improved Geological Sensors (2)   4 Survey Points Per Hour',
    'Improved Gravitational Sensors (1)   2 Survey Points Per Hour',
    ''
  ),
  hull: 'SS',
  name: 'Braunschweig Mk.III',
}

// Pakistan (class 76210). Stored: Size 119.984652385793, Crew 162, Cost 1,066.77, armour 1-29, BaseFailureChance 52.3502429386894, MaintSupplies 611, PlannedDeployment 60, CrewDesignEfficiency 0.9. Components: Bridge, 5 + 1 small (0.5) Engineering Spaces, fuel 250,000 + 50,000 + 2x10,000 + 2x1,000, one 200 EP engine, jump drive J6000 (value 120), active AS1-R1, EM and thermal 0.5, a magazine of 30, a missile fire control (range 11,711,330 km, resolution 100), a size 1 launcher (value 1, size 0.3, rate of fire 1200), Science Department (65739) and Main Engineering (65737), 5 gravitational sensors (1). Ordnance: 31 AE Lurker (speed 1000, MaxRange 754,672,900 km, no second stage, warhead 0.5, size 1, guidance 1).
const ORDNANCE = {
  save: 'fetterkrolle',
  classId: 76210,
  wide: lines(
    'Pakistan class Gravsurvey Ship      6,000 tons       162 Crew       1,066.8 BP       TCS 120    TH 200    EM 0',
    // Speed 200 / 119.98 x 1000 = 1666.9 cut; HTK 1+5+1+6+4+11+1+1+5+1+1 = 37; DCR 5 + 0.5 cut to 0, instant 5 x 200 / 120 = 8.3 cut; PPV the launcher's 0.3 HS.
    '1666 km/s    JR 3-50      Armour 1-29       Shields 0-0       HTK 37      Sensors 0/0/5/0      DCR 5-8      PPV 0.3',
    // Repair cost 70.15; failures 0.5235 a year; 5.27 years; 1YR 36.7, 5YR 550.9; highest cost the jump drive's 150.
    'Maint Life 5.27 Years     MSP 611    AFR 52%    IFR 0.7%    1YR 37    5YR 551    Max Repair 150 MSP',
    // Magazine 30 + the launcher's 1.
    'Magazine 31 / 0    ',
    // Grade 2 (survey, jump drive, PPV), 3 for Main Engineering: the third rank. Control 1 + 1 + 1.
    'Captain    Control Rating 3   BRG   ENG   SCI   ',
    'Intended Deployment Time: 60 months    CDE 10%    Morale Check Required    ',
    '',
    'J6000(3-50) Military Jump Drive     Max Ship Size 6000 tons    Distance 50k km     Squadron Size 3',
    'Commercial Nuclear Gas-Core Engine  EP200.0 (1)    Power 200    Fuel Use 7.07%    Signature 200    Exp 5%',
    // 322,000 / (200 x 0.070711) = 22,769 h; x 1666 x 3600 = 136.56 billion km; 948 days.
    'Fuel Capacity 322,000 Litres    Range 136.6 billion km (948 days at full power)',
    '',
    'Size 1 Missile Launcher (30.0% Reduction) (1)     Missile Size: 1    ROF 1200',
    'Missile Fire Control FC11-R100 (1)     Range 11.7m km    RES 100',
    // 754.67 m km; hit speeds 1000 x 10 x 1 over 100, 50 and 25.
    'AE Lurker (31)    Speed 1,000 km/s    Range 754.7m km    WH 0.5    Size 1    TH: 100 / 200 / 400',
    '',
    'Active Search Sensor AS1-R1 (1)     GPS 1     Range 1.3m km    MCR 113.5k km    RES 1',
    'EM Sensor EM0.1-0.5 (1)     Sensitivity 0.5     Detect 1000  5.6m km',
    'Thermal Sensor TH0.1-0.5 (1)     Sensitivity 0.5     Detect 1000  5.6m km',
    'Gravitational Survey Sensors (5)   5 Survey Points Per Hour',
    '',
    '',
    'Missile to hit values are target speeds in km/s for 100% / 50% / 25% chance to hit',
    'This design is classed as a Military Vessel for maintenance purposes',
    'This design is classed as a Grav Survey Ship for auto-assignment purposes'
  ),
  narrow: lines(
    'GV Pakistan     6,000 tons      162 CR     1,067 BP     SIG 120 / 200 / 0',
    '1666 km/s    JR 3-50      AR 1-29       SH 0-0      DCR 5-8      PPV 0',
    'Maint Life 5.27 Years     MSP 611    AFR 52%    IFR 0.7%    Max Repair 150 MSP',
    'Magazine 31 / 0    ',
    'Captain    Control Rating 3   BRG   ENG   SCI   ',
    'Deployment: 60 months    CDE 10%    Morale Check    ',
    '',
    'J6000(3-50) Military Jump Drive     6000 tons    Distance 50k km     Sqn Size 3',
    'Commercial Nuclear Gas-Core Engine  EP200.0 (1)    PW 200    FE 7%    SIG 200    EX 5%',
    'Fuel Capacity 322,000 Litres    Range 136.6 billion km (948 days at full power)',
    '',
    'Size 1 Missile Launcher (30.0% Reduction) (1)     Size: 1    ROF 1200',
    'Missile Fire Control FC11-R100 (1)     12m km    RES 100',
    'AE Lurker (31)   1,000 km/s   Range 754.7m km   WH 0.5   Size 1',
    '',
    'Active Search Sensor AS1-R1 (1)     1m km    MCR 114k km    RES 1',
    'EM Sensor EM0.1-0.5 (1)     SEN 0.5     D1K  6m km',
    'Thermal Sensor TH0.1-0.5 (1)     SEN 0.5     D1K  6m km',
    'Gravitational Survey Sensors (5)   5 Survey Points Per Hour',
    ''
  ),
  hull: 'GV',
  name: 'Pakistan',
}

// Icarus (class 76125). Stored: Size 699.993, Crew 797, Cost 4,014.3, armour 6-95, BaseFailureChance 408.325, MaintSupplies 1720, PlannedDeployment 6, CrewDesignEfficiency 0.7, MainFunction 1. Components: Bridge, 24 Engineering Spaces, fuel 2x1,000,000 + 4x1,000 + 3x10,000, 4 NPE engines of 1200 EP, the active sensor of Arethusa-B, 5 hangar decks (20 HS each), passive 0.6, one shield (strength 10, recharge 300). Strike group: 5 Tartarus (Attack Craft, 10500 km/s, size 19.9996).
const CARRIER = {
  save: 'marchioness',
  classId: 76125,
  wide: lines(
    // TH 4 x 1200; EM shield 10 x 30.
    'Icarus class Light Carrier      35,000 tons       797 Crew       4,014.3 BP       TCS 700    TH 4,800    EM 300',
    // HTK 1+24+2+40+22+1+20+3 = 113; instant 24 x 200 / 700 = 6.9 cut; hangars count no PPV.
    '6857 km/s      Armour 6-95       Shields 10-300       HTK 113      Sensors 0/0/0/0      DCR 24-6      PPV 0',
    // Life 0.81; 1YR 2,136.4; 5YR 32,045.7.
    'Maint Life 0.81 Years     MSP 1,720    AFR 408%    IFR 5.7%    1YR 2,136    5YR 32,046    Max Repair 600 MSP',
    // 5 x 20 HS x 50 t.
    'Hangar Deck Capacity 5,000 tons     ',
    // A hangar deck: grade 2.
    'Commander    Control Rating 1   BRG   ',
    // Flight crew berths: the hangar value 20 x 5.
    'Intended Deployment Time: 6 months    Flight Crew Berths 100    CDE 30%    Morale Check Required    ',
    '',
    'NPE Type 1200-150-100-10 (4)    Power 4800    Fuel Use 87.14%    Signature 1200    Exp 15%',
    // 2,034,000 / (4800 x 0.87142) = 486.3 h; x 6857 x 3600 = 12.004 billion km; 20 days.
    'Fuel Capacity 2,034,000 Litres    Range 12 billion km (20 days at full power)',
    // 10 / 300 x 1 = 0.03 to one decimal.
    'Defense Grid Type A-10-10-1 (1)     Strength 10     Recharge 300 seconds (0 per second)',
    '',
    'Acrtive Sensor Res 100x18 Model 10.5.1 Mk 1 (1)     GPS 1000     Range 18.5m km    RES 100   ECCM-1',
    // root(600) x 250,000 = 6.12 m km.
    'Passive IR Type 6-6 (1)     Sensitivity 0.6     Detect 1000  6.1m km',
    '',
    '',
    'Strike Group',
    // Size 19.9996 to two decimals.
    '5x Tartarus Attack Craft   Speed: 10500 km/s    Size: 20',
    '',
    '',
    'This design is classed as a Military Vessel for maintenance purposes',
    'This design is classed as a Carrier for auto-assignment purposes'
  ),
}

const SPECIMENS = { warship: WARSHIP, commercial: COMMERCIAL, survey: SURVEY, ordnance: ORDNANCE, carrier: CARRIER }

// ---------- the saves ----------

const open = (file) => new Promise((resolve, reject) => {
  const raw = new sqlite3.Database(path.join(root, file), sqlite3.OPEN_READONLY, (error) => (error ? reject(error) : resolve(raw)))
})
const close = (raw) => new Promise((resolve) => raw.close(resolve))
const all = (raw, sql, parameters = {}) => new Promise((resolve, reject) => raw.all(sql, parameters, (error, rows) => (error ? reject(error) : resolve(rows))))

// The application's database object over a sqlite handle: `query(sql, { replacements })` resolves [rows], with the named replacements the statement uses bound.
const databaseOf = (raw) => ({ query: async (sql, options = {}) => [await all(raw, sql, Object.fromEntries(Object.entries(options.replacements || {}).filter(([name]) => sql.includes(`:${name}`)).map(([name, value]) => [`:${name}`, value])))] })

// The text the module builds for a specimen, read through the module's own loader over the save.
const built = async (ctx, specimen, narrow, change = (inputs) => inputs) => {
  const save = SAVES[specimen.save]
  const database = databaseOf(ctx.handles[specimen.save])
  const inputs = await through('loadClassSummaryInputs', () => ctx.cs.loadClassSummaryInputs(database, save.gameId, save.raceId, specimen.classId))

  return through('classSummaryText', () => ctx.cs.classSummaryText(change(inputs), { narrow }))
}

// A hand-worked text with some of its lines (by index from 0) replaced by the hand-worked lines given.
const withLines = (text, replaced) => text.split('\n').map((line, index) => (index in replaced ? replaced[index] : line)).join('\n')

// The inputs with an empty cell planted: `table` 'shipClass' or a component ID.
const emptied = (table, column) => (inputs) => (table === 'shipClass' ? { ...inputs, shipClass: { ...inputs.shipClass, [column]: null } } : { ...inputs, components: inputs.components.map((part) => (part.ComponentID === table ? { ...part, [column]: null } : part)) })

const namesColumn = (unknown, column) => assert.ok(unknown.some((entry) => entry.includes(column)), `the unknown list names ${column}: ${JSON.stringify(unknown)}`)

const LASER = 175494

// The first line that differs, for a message a reader can act on.
const firstDifference = (actual, expected) => {
  const a = actual.split('\n')
  const b = expected.split('\n')
  const at = a.findIndex((line, index) => line !== b[index])
  const index = at < 0 ? Math.min(a.length, b.length) : at

  return `line ${index + 1}: ${JSON.stringify(a[index])} is not ${JSON.stringify(b[index])}`
}

const sameText = (actual, expected, what) => assert.ok(actual === expected, `${what}: ${actual === expected ? '' : firstDifference(String(actual), expected)}`)

const pureChecks = () => [
  ...Object.entries(SPECIMENS).flatMap(([kind, specimen]) => [
    { id: `wide-${kind}`, name: `the wide text of ${kind === 'carrier' ? 'Icarus' : specimen.name} is the text worked out by hand`, run: async (ctx) => sameText((await built(ctx, specimen, false)).text, specimen.wide, 'wide') },
    ...(specimen.narrow ? [{ id: `narrow-${kind}`, name: `the narrow text of ${specimen.name} is the text worked out by hand`, run: async (ctx) => sameText((await built(ctx, specimen, true)).text, specimen.narrow, 'narrow') }] : []),
  ]),
  {
    id: 'narrow-identity',
    name: 'each narrow text starts with the stored hull abbreviation and class name',
    run: async (ctx) => {
      for (const specimen of Object.values(SPECIMENS).filter((entry) => entry.narrow)) {
        const save = SAVES[specimen.save]
        const [row] = await all(ctx.handles[specimen.save], `select FCT_HullDescription.HullAbbr, FCT_ShipClass.ClassName from FCT_ShipClass left join FCT_HullDescription on FCT_HullDescription.HullDescriptionID = FCT_ShipClass.HullDescriptionID where FCT_ShipClass.ShipClassID = ${specimen.classId} and FCT_ShipClass.GameID = ${save.gameId}`)
        const first = (await built(ctx, specimen, true)).text.split('\n')[0]

        assert.ok(first.startsWith(`${row.HullAbbr} ${row.ClassName} `), `${specimen.name}: ${JSON.stringify(first)}`)
      }
    },
  },
  {
    id: 'null-cost-unknown',
    name: 'an empty Cost of the class is written unknown in the head, not 0',
    run: async (ctx) => {
      const result = await built(ctx, WARSHIP, false, emptied('shipClass', 'Cost'))

      sameText(result.text, withLines(WARSHIP.wide, { 0: 'Arethusa-B class Patrol Ship      7,500 tons       246 Crew       unknown BP       TCS 150    TH 1,200    EM 0' }), 'wide')
      namesColumn(result.unknown, 'Cost')
    },
  },
  {
    id: 'null-function-unknown',
    name: 'an empty MainFunction of the class is written unknown in the classed-as line, not None',
    run: async (ctx) => {
      const result = await built(ctx, WARSHIP, false, emptied('shipClass', 'MainFunction'))
      const lines = WARSHIP.wide.split('\n')

      sameText(result.text, withLines(WARSHIP.wide, { [lines.length - 2]: 'This design is classed as a unknown for auto-assignment purposes' }), 'wide')
      namesColumn(result.unknown, 'MainFunction')
    },
  },
  {
    id: 'null-count-unknown',
    name: 'an empty count of the laser is written unknown in its line and in the HTK, PPV and rank it feeds',
    run: async (ctx) => {
      const result = await built(ctx, WARSHIP, false, emptied(LASER, 'NumComponent'))

      sameText(result.text, withLines(WARSHIP.wide, {
        1: '8000 km/s      Armour 1-34       Shields 0-0       HTK unknown      Sensors 5/0/0/0      DCR 11-14      PPV unknown',
        3: 'unknown    Control Rating 1   BRG   ',
        9: '15cm Laser NUV-10-6-180 (unknown)    Range 128,000km     TS 8,000 km/s     Power 6-3     ROF 10       ',
      }), 'wide')
      namesColumn(result.unknown, 'NumComponent')
    },
  },
  {
    id: 'missing-race-unknown',
    name: 'a missing race row leaves the race-rate figure unknown, not 0',
    run: async (ctx) => {
      const result = await built(ctx, COMMERCIAL, false, (inputs) => ({ ...inputs, race: null }))

      sameText(result.text, withLines(COMMERCIAL.wide, { 3: 'Cargo 25,000    Cargo Shuttle Multiplier unknown    ' }), 'wide')
      namesColumn(result.unknown, 'race')
    },
  },
  {
    id: 'format-grouped',
    name: 'a grouped figure rounds a midpoint away from zero and sets thousands apart',
    run: (ctx) => {
      const grouped = (...args) => through('grouped', () => ctx.cs.grouped(...args))

      assert.equal(grouped(2.5), '3')
      assert.equal(grouped(1234.45, 1), '1,234.5')
      assert.equal(grouped(0.125, 2), '0.13')
      assert.equal(grouped(1234567.04, 1), '1,234,567')
      assert.equal(grouped(999.96, 1), '1,000')
    },
  },
  {
    id: 'format-rounded',
    name: 'the game\'s own rounding takes a midpoint to the even neighbour',
    run: (ctx) => {
      const text = (value, digits) => through('rounded', () => ctx.cs.plain(ctx.cs.rounded(ctx.cs.decimal(value), digits)))

      assert.equal(text(2.5, 0), '2')
      assert.equal(text(3.5, 0), '4')
      assert.equal(text(0.125, 2), '0.12')
      assert.equal(text(25.04, 1), '25.0')
    },
  },
  {
    id: 'format-decimal',
    name: 'a product is written with the decimals of both factors',
    run: (ctx) => {
      const product = (a, b) => through('times', () => ctx.cs.plain(ctx.cs.times(ctx.cs.decimal(a), ctx.cs.decimal(b))))

      assert.equal(product(0.75, 100), '75.00')
      assert.equal(product(12.5, 2), '25.0')
      assert.equal(product(260, 50), '13000')
    },
  },
]

// ---------- the page ----------

const BROWSER_SPECIMEN = COMMERCIAL

const plantedSave = () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-class-summary-'))
  const file = path.join(folder, 'save.db')

  fs.copyFileSync(path.join(root, SAVES.fetterkrolle.file), file)

  return { folder, file }
}

const shownText = (page) => page.locator('[data-class-summary-text]').first().evaluate((node) => node.textContent)

// The text the clipboard holds, its line breaks as the page wrote them (the system clipboard of Windows stores a line feed as a carriage return and a line feed).
const clipboardText = async (page) => (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')

const copied = async (page) => {
  await page.evaluate((text) => navigator.clipboard.writeText(text), SENTINEL)
  await page.locator('[data-class-summary-copy]').first().click()
  await page.locator('[data-class-summary-message]').first().waitFor({ timeout: 30000 })

  return clipboardText(page)
}

const prepared = async (context, server) => {
  const { openRoute } = require('./lib/app-page')
  const save = SAVES.fetterkrolle
  const { page } = await openRoute(context, server.url, { game: save.game, race: save.race, GameID: save.gameId, RaceID: save.raceId, route: '/designed-tech' })
  const picker = page.locator('[data-class-panel] [data-class-picker]').first()

  await picker.click({ timeout: 60000 })
  await picker.fill(BROWSER_SPECIMEN.name)
  await page.locator('.v-menu__content.menuable__content__active .v-list-item').filter({ hasText: BROWSER_SPECIMEN.name }).first().click({ timeout: 60000 })
  await page.locator('[data-class-summary-text]').first().waitFor({ timeout: 60000 })

  return page
}

const pageChecks = () => [
  {
    id: 'page-wide-shown',
    name: 'the panel shows the wide text of the picked class',
    run: async ({ page }) => sameText(await shownText(page), BROWSER_SPECIMEN.wide, 'shown'),
  },
  {
    id: 'copy-wide',
    name: 'Copy puts exactly the shown wide text on the clipboard',
    run: async ({ page }) => {
      const shown = await shownText(page)

      sameText(await copied(page), shown, 'clipboard')
    },
  },
  {
    id: 'page-narrow-shown',
    name: 'the Narrow switch shows the narrow text',
    run: async ({ page }) => {
      await page.locator('[data-class-summary] .v-input--switch .v-input--selection-controls__ripple').first().click()

      try {
        await page.waitForFunction(() => {
          const node = document.querySelector('[data-class-summary-text]')

          return node && !node.textContent.includes(' class ')
        }, null, { timeout: 15000 })
      } catch (_error) {
        // The text did not change: the comparison below says how it differs.
      }

      sameText(await shownText(page), BROWSER_SPECIMEN.narrow, 'shown')
    },
  },
  {
    id: 'copy-narrow',
    name: 'Copy puts exactly the shown narrow text on the clipboard',
    run: async ({ page }) => {
      const shown = await shownText(page)

      sameText(await copied(page), shown, 'clipboard')
    },
  },
]

// ---------- the planted faults ----------

// [name, file, from, to, the checks that must fail]
const FAULTS = [
  { name: 'grouped midpoint toward zero', file: MODULE, from: 'Number(fraction[decimals]) >= 5', to: 'Number(fraction[decimals]) > 5', fails: ['format-grouped'] },
  { name: 'narrow head in the wide form', file: MODULE, from: 'const title = narrow ?', to: 'const title = false ?', fails: ['narrow-identity', 'narrow-warship'] },
  { name: 'maintenance life a year long', file: MODULE, from: 'return { life: (year - 1) + (supplies - spent) / repair, average }', to: 'return { life: year + (supplies - spent) / repair, average }', fails: ['wide-warship', 'wide-survey'] },
  { name: 'weapon tracking speed of the tech alone', file: MODULE, from: '} else if (maxSpeed > trackingSpeed) {', to: '} else if (maxSpeed > trackingSpeed * 1e9) {', fails: ['wide-warship', 'narrow-warship'] },
  { name: 'missile range in thousands of km', file: MODULE, from: 'grouped(missile.TotalRange / 1000000, 1)', to: 'grouped(missile.TotalRange / 1000, 1)', fails: ['wide-ordnance', 'narrow-ordnance'] },
  { name: 'an empty cell read as 0', file: MODULE, from: '    return NaN\n  }\n\n  return Number(value)', to: '    return 0\n  }\n\n  return Number(value)', fails: ['null-cost-unknown', 'null-count-unknown', 'missing-race-unknown'] },
  { name: 'copy of the wide text whatever is shown', file: PANEL, from: 'await navigator.clipboard.writeText(this.summary.text)', to: 'await navigator.clipboard.writeText(classSummaryText(this.inputs).text)', fails: ['copy-narrow'] },
  { name: 'Narrow switch ignored', file: PANEL, from: 'classSummaryText(this.inputs, { narrow: this.narrow })', to: 'classSummaryText(this.inputs, { narrow: false })', fails: ['page-narrow-shown'] },
]

// ---------- the run ----------

const argument = (name) => {
  const at = process.argv.indexOf(name)

  return at < 0 ? null : process.argv[at + 1]
}

const runPure = async (handles, sources = {}) => {
  const { 'class-summary': cs } = await loadUtilities(['class-summary', 'design-rules'], { sources })

  return runChecks(pureChecks(), { cs, handles })
}

const main = async () => {
  const only = argument('--fault')
  const withBrowser = !process.argv.includes('--no-browser')
  const faults = only ? FAULTS.filter((fault) => fault.name === only) : mutating() ? FAULTS : []

  if (only && !faults.length) {
    throw new HarnessError(`no planted fault is named ${only}`)
  }

  const handles = {}
  let total = 0
  let failed = 0
  const report = (ok, line) => {
    total += 1
    failed += ok ? 0 : 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${line}`)
  }

  for (const [key, save] of Object.entries(SAVES)) {
    handles[key] = await open(save.file)
  }

  try {
    const moduleText = fs.readFileSync(path.join(root, MODULE), 'utf8')

    if (!only) {
      ;(await runPure(handles)).forEach((result) => report(result.ok, `${result.id}: ${result.name}${result.ok ? '' : ` (${result.detail})`}`))
    }

    for (const fault of faults.filter((entry) => entry.file === MODULE)) {
      const results = await runPure(handles, { 'class-summary': patched(MODULE, moduleText, fault.from, fault.to) })

      report(caughtBy(judged(results, fault.name), fault.fails, fault), `fault caught: ${fault.name}`)
    }

    const panelFaults = faults.filter((entry) => entry.file === PANEL)

    if (withBrowser && (!only || panelFaults.length)) {
      const { startPageServer } = require('./lib/page-server')
      const copy = plantedSave()
      const server = await startPageServer({ save: copy.file })
      const chrome = await require('playwright').chromium.launch()
      const panelText = fs.readFileSync(path.join(root, PANEL), 'utf8')
      const observe = async () => {
        const context = await chrome.newContext({ viewport: { width: 1920, height: 1080 }, permissions: ['clipboard-read', 'clipboard-write'] })

        try {
          return await runChecks(pageChecks(), { page: await prepared(context, server) })
        } finally {
          await context.close()
        }
      }

      try {
        await server.warm(chrome, { routes: ['/designed-tech'] })

        if (!only) {
          ;(await observe()).forEach((result) => report(result.ok, `${result.id}: ${result.name}${result.ok ? '' : ` (${result.detail})`}`))
        }

        for (const fault of panelFaults) {
          server.replace(PANEL, patched(PANEL, panelText, fault.from, fault.to))

          const results = await observe()

          report(caughtBy(judged(results, fault.name), fault.fails, fault), `fault caught: ${fault.name}`)
          server.replace(PANEL, null)
          await server.reset()
        }
      } finally {
        await chrome.close()
        await server.stop()
        fs.rmSync(copy.folder, { recursive: true, force: true })
      }
    }
  } finally {
    for (const raw of Object.values(handles)) {
      await close(raw)
    }
  }

  console.log(`${total - failed} of ${total} checks passed`)
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(2)
})
